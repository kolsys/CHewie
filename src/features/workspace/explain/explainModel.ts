export type ExplainKind =
  | "ast"
  | "syntax"
  | "query_tree"
  | "plan"
  | "pipeline"
  | "analyze"
  | "estimate"
  | "other";

export interface ExplainInfo {
  kind: ExplainKind;
  /** `json = 1`: the plan comes back as one JSON document */
  json: boolean;
  /** `graph = 1`: DOT graph text instead of a tree */
  graph: boolean;
}

export interface ExplainAttr {
  key: string;
  value: string;
  /** Continuation lines (multi-line Header, Actions, Indexes, ...), indented relative to the key */
  lines: string[];
}

export interface ExplainNode {
  /** Original line without indentation */
  text: string;
  name: string;
  desc: string;
  /** Small badges: `× 8`, `8 → 1`, `alias c` */
  chips: string[];
  /** PIPELINE step label `(Sorting)` shown before the processor */
  label: string | null;
  /** `Key: value` row inside an Indexes block */
  isKV: boolean;
  /** PIPELINE step label with no processor line after it */
  isLabelOnly: boolean;
  attrs: ExplainAttr[];
  children: ExplainNode[];
}

export interface ExplainSummary {
  /** `Query summary` block of EXPLAIN ANALYZE */
  kpis: { key: string; value: string }[];
  /** Other header lines, e.g. `Output: ...` */
  notes: string[];
}

export interface ExplainTree {
  roots: ExplainNode[];
  summary: ExplainSummary | null;
}

const stripLeadingComments = (query: string) =>
  query.replace(/^(?:\s*(?:--[^\n]*|\/\*[\s\S]*?\*\/))*\s*/, "");

const KINDS: [RegExp, ExplainKind][] = [
  [/^ast\b/i, "ast"],
  [/^syntax\b/i, "syntax"],
  [/^query\s+tree\b/i, "query_tree"],
  [/^plan\b/i, "plan"],
  [/^pipeline\b/i, "pipeline"],
  [/^analyze\b/i, "analyze"],
  [/^estimate\b/i, "estimate"],
  [/^(?:table\s+override|current\s+transaction|whatif)\b/i, "other"],
];

/** What kind of EXPLAIN a statement is, or null when it isn't one. */
export function detectExplain(query: string): ExplainInfo | null {
  const text = stripLeadingComments(query);
  const head = text.match(/^explain\b\s*/i);
  if (!head) return null;
  let rest = text.slice(head[0].length);
  let kind: ExplainKind = "plan";
  for (const [re, k] of KINDS) {
    const m = rest.match(re);
    if (m) {
      kind = k;
      rest = rest.slice(m[0].length);
      break;
    }
  }
  // settings sit between the kind and the explained statement
  const at = rest.search(/\b(?:select|with|insert|create|alter|table)\b|\(/i);
  const header = at === -1 ? rest : rest.slice(0, at);
  return {
    kind,
    json: /\bjson\s*=\s*1\b/i.test(header),
    graph: /\bgraph\s*=\s*1\b/i.test(header),
  };
}

/** 26.7+ draws EXPLAIN PLAN with box-drawing glyphs by default; `legacy` restores the indented form of older servers. */
export function explainSettingsFor(query: string, serverVersion: string): Record<string, string> {
  if (!detectExplain(query)) return {};
  const [major, minor] = serverVersion.split(".").map(Number);
  const supported = major > 26 || (major === 26 && minor >= 7);
  return supported ? { explain_query_plan_default: "legacy" } : {};
}

/** Every EXPLAIN kind except ESTIMATE answers with a single `explain` column. */
export const isExplainResult = (meta: { name: string }[]): boolean =>
  meta.length === 1 && meta[0].name === "explain";

/** Result rows → text lines (`json = 1` returns one multi-line row). */
export const explainLines = (data: { explain?: unknown }[]): string[] =>
  data.flatMap((row) => String(row.explain ?? "").split("\n"));

export type ExplainCategory = "read" | "join" | "agg" | "sort" | "filter" | "expr" | "";

export function explainCategory(name: string): ExplainCategory {
  if (/^Read|Source$|^From/.test(name)) return "read";
  if (/Join/i.test(name)) return "join";
  if (/^Aggregat|^Merging|Distinct|Totals|Rollup|Cube/.test(name)) return "agg";
  if (/Sort|^Limit|Offset|TopN/.test(name)) return "sort";
  if (/^Filter/.test(name)) return "filter";
  if (/^Expression|Transform$|^Resize|^Squash/.test(name)) return "expr";
  return "";
}

/** Step's share of execution time in EXPLAIN ANALYZE: `Time: step 2.03 ms (13.85%)` or a `time 799 us (52.4%)` line. */
export function timeShare(attr: ExplainAttr): number | null {
  const m = [attr.value, ...attr.lines].join("\n").match(/(?:^|\s)(?:step|time) [^(\n]*\((\d+(?:\.\d+)?)%\)/);
  return m ? Number(m[1]) : null;
}

const ATTR_RE = /^(?:[A-Z][A-Za-z /()-]*:(?:\s|$)|(?:Limit|Offset) \d+$)/;
const UNIT: Partial<Record<ExplainKind, number>> = { ast: 1 };

const makeAttr = (text: string): ExplainAttr => {
  const m = text.match(/^([^:]+):\s*(.*)$/) ?? text.match(/^(Limit|Offset)\s+(\d+)$/);
  return m ? { key: m[1], value: m[2], lines: [] } : { key: text, value: "", lines: [] };
};

function makeNode(text: string, kind: ExplainKind): ExplainNode {
  const node: ExplainNode = {
    text, name: text, desc: "", chips: [], label: null, isKV: false, isLabelOnly: false, attrs: [], children: [],
  };
  if (kind === "pipeline") {
    const m = text.match(/^(\S+)(?:\s+×\s*(\d+))?(?:\s+(\d+)\s*→\s*(\d+))?$/);
    if (m) {
      node.name = m[1];
      if (m[2]) node.chips.push(`× ${m[2]}`);
      if (m[3]) node.chips.push(`${m[3]} → ${m[4]}`);
    }
    return node;
  }
  if (kind === "ast") {
    let rest = text;
    const children = rest.match(/\s*\(children \d+\)$/);
    if (children) rest = rest.slice(0, children.index);
    const alias = rest.match(/\s*\(alias ([^)]+)\)$/);
    if (alias) {
      node.chips.push(`alias ${alias[1]}`);
      rest = rest.slice(0, alias.index);
    }
    const sp = rest.indexOf(" ");
    node.name = sp === -1 ? rest : rest.slice(0, sp);
    node.desc = sp === -1 ? "" : rest.slice(sp + 1);
    return node;
  }
  // "Keys:", "Condition: (...)", "Parts: 1/1" inside an Indexes block are key/value rows, not steps
  const kv = text.match(/^([A-Z][A-Za-z /()-]*):\s*(.*)$/);
  if (kv) {
    node.isKV = true;
    node.name = kv[1];
    node.desc = kv[2];
    return node;
  }
  const m = text.match(/^([A-Za-z]\w*)\s*(.*)$/);
  if (m) {
    node.name = m[1];
    const rest = m[2];
    node.desc = rest.startsWith("(") && rest.endsWith(")") ? rest.slice(1, -1) : rest;
  }
  return node;
}

// Plain-indentation format (ClickHouse <= 25.8, or pretty=0): depth by indent, attributes at the
// node's own indent, continuation lines indented deeper than a child would be.
function parseIndented(lines: string[], kind: ExplainKind): ExplainTree {
  const unit = UNIT[kind] ?? 2;
  const roots: ExplainNode[] = [];
  const stack: { node: ExplainNode | null; indent: number }[] = [{ node: null, indent: -1 }];
  // Mutated from push(), so kept in an object rather than narrowed locals
  const state: { cur: ExplainNode | null; indent: number; lastAttr: ExplainAttr | null } = {
    cur: null, indent: -1, lastAttr: null,
  };
  let pendingLabel: { text: string; indent: number } | null = null;

  const push = (text: string, indent: number): ExplainNode => {
    while (stack[stack.length - 1].indent >= indent) stack.pop();
    const node = makeNode(text, kind);
    const parent = stack[stack.length - 1].node;
    (parent ? parent.children : roots).push(node);
    stack.push({ node, indent });
    state.cur = node;
    state.indent = indent;
    state.lastAttr = null;
    return node;
  };
  const pushLabel = (label: { text: string; indent: number }) => {
    const node = push(label.text, label.indent);
    node.isLabelOnly = true;
    node.name = label.text.slice(1, -1);
  };

  for (const raw of lines) {
    if (!raw.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    const text = raw.trim();
    const { cur, lastAttr } = state;
    if (cur) {
      // a key/value line at the node's own indent is its attribute, unless the node is a key/value row itself
      if (indent === state.indent && !cur.isKV && ATTR_RE.test(text)) {
        state.lastAttr = makeAttr(text);
        cur.attrs.push(state.lastAttr);
        continue;
      }
      if (indent > state.indent + unit && lastAttr) {
        lastAttr.lines.push(raw.slice(state.indent).trimEnd());
        continue;
      }
    }
    if (kind === "pipeline" && /^\(.+\)$/.test(text)) {
      if (pendingLabel) pushLabel(pendingLabel);
      pendingLabel = { text, indent };
      continue;
    }
    if (pendingLabel && pendingLabel.indent !== indent) {
      pushLabel(pendingLabel);
      pendingLabel = null;
    }
    const node = push(text, indent);
    if (pendingLabel) {
      node.label = pendingLabel.text.slice(1, -1);
      pendingLabel = null;
    }
  }
  if (pendingLabel) pushLabel(pendingLabel);
  return { roots, summary: null };
}

const GLYPH_NODE = /^(?:│  |   )*[├└]──/;

// Box-drawing format (pretty=1 in 26.x, EXPLAIN ANALYZE): every 3-char prefix group is one level;
// "├──"/"└──" opens a node, "│  " or spaces continue an ancestor; lines before the tree are a summary.
function parsePretty(lines: string[], kind: ExplainKind): ExplainTree {
  const roots: ExplainNode[] = [];
  // The root step has no glyph: it is the last plain line before the first "├──"/"└──" line.
  let rootIdx = lines.findIndex((l) => GLYPH_NODE.test(l)) - 1;
  while (rootIdx > 0 && (!lines[rootIdx].trim() || /^(?:│  |   )/.test(lines[rootIdx]))) rootIdx--;
  const summary = parseSummary(lines.slice(0, rootIdx));

  const byDepth: (ExplainNode | null)[] = [null];
  let seenNode = false;
  let lastAttr: ExplainAttr | null = null;
  let lastAttrOwner: ExplainNode | null = null;

  for (const raw of lines.slice(rootIdx)) {
    let rest = raw;
    let groups = 0;
    let isNode = false;
    for (;;) {
      const g = rest.slice(0, 3);
      if (g === "│  " || g === "   ") {
        groups++;
        rest = rest.slice(3);
        continue;
      }
      if (g === "├──" || g === "└──") {
        groups++;
        rest = rest.slice(3);
        isNode = true;
      }
      break;
    }
    if (!rest.trim()) continue;
    if (isNode || !seenNode) {
      seenNode = true;
      const depth = isNode ? groups : 0;
      const node = makeNode(rest.trim(), kind);
      const parent = byDepth[depth];
      (parent ? parent.children : roots).push(node);
      byDepth.length = depth + 1;
      byDepth.push(node);
      lastAttr = null;
      lastAttrOwner = node;
      continue;
    }
    // Indentation past the deepest open step is continuation spacing, not more levels
    const ownerDepth = Math.min(groups, byDepth.length - 1);
    const owner = byDepth[ownerDepth];
    if (!owner) continue;
    rest = raw.slice(3 * ownerDepth);
    if (rest.startsWith(" ") && lastAttr && lastAttrOwner === owner) {
      lastAttr.lines.push(rest.trimEnd());
      continue;
    }
    lastAttr = makeAttr(rest.trim());
    lastAttrOwner = owner;
    owner.attrs.push(lastAttr);
  }
  return { roots, summary };
}

function parseSummary(lines: string[]): ExplainSummary | null {
  const kpis: ExplainSummary["kpis"] = [];
  const notes: string[] = [];
  let inSummary = false;
  for (const line of lines) {
    if (/^Query summary:/.test(line)) {
      inSummary = true;
      continue;
    }
    const m = line.match(/^\s+([A-Za-z ]+):\s+(.*)$/);
    if (inSummary && m) {
      kpis.push({ key: m[1], value: m[2] });
      continue;
    }
    if (line.trim()) {
      inSummary = false;
      notes.push(line.trim());
    }
  }
  return kpis.length || notes.length ? { kpis, notes } : null;
}

export function parseExplain(lines: string[], kind: ExplainKind): ExplainTree {
  const pretty = lines.some((l) => GLYPH_NODE.test(l));
  return pretty ? parsePretty(lines, kind) : parseIndented(lines, kind);
}
