import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as monaco from "monaco-editor";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ExplainAttr,
  ExplainInfo,
  ExplainKind,
  ExplainNode,
  ExplainSummary,
  explainCategory,
  parseExplain,
  timeShare,
} from "./explainModel";

interface ExplainViewProps {
  lines: string[];
  info: ExplainInfo;
}

/** "Results" tab body for an EXPLAIN result: a step tree, or highlighted code for SYNTAX / json / graph. */
const ExplainView: React.FC<ExplainViewProps> = ({ lines, info }) => {
  const text = useMemo(() => lines.join("\n"), [lines]);
  if (info.kind === "syntax") return <CodeBlock text={text} language="sql" />;
  if (info.json) return <CodeBlock text={text} language="json" />;
  if (info.graph) return <CodeBlock text={text} language="plaintext" />;
  return <ExplainTree lines={lines} kind={info.kind} text={text} />;
};

export default ExplainView;

const MONO = "font-mono text-[13px] leading-relaxed";

const CodeBlock: React.FC<{ text: string; language: string }> = ({ text, language }) => {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    monaco.editor
      .colorize(text, language, { tabSize: 4 })
      .then((h) => alive && setHtml(h))
      .catch(() => alive && setHtml(null));
    return () => {
      alive = false;
    };
  }, [text, language]);
  const className = cn("h-full m-0 overflow-auto p-3 whitespace-pre", MONO);
  // Monaco escapes the text itself; the markup is only its token spans.
  return html ? (
    <pre className={className} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <pre className={className}>{text}</pre>
  );
};

const branchIds = (nodes: ExplainNode[], prefix = "", out: string[] = []): string[] => {
  nodes.forEach((n, i) => {
    const id = prefix ? `${prefix}.${i}` : String(i);
    if (n.children.length) {
      out.push(id);
      branchIds(n.children, id, out);
    }
  });
  return out;
};

const countNodes = (nodes: ExplainNode[]): number =>
  nodes.reduce((sum, n) => sum + 1 + countNodes(n.children), 0);

const ExplainTree: React.FC<{ lines: string[]; kind: ExplainKind; text: string }> = ({
  lines,
  kind,
  text,
}) => {
  const tree = useMemo(() => parseExplain(lines, kind), [lines, kind]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  useEffect(() => setCollapsed(new Set()), [tree]);

  const toggle = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Clipboard is not available");
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-1 px-2 py-1 border-b text-xs text-muted-foreground">
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setCollapsed(new Set())}>
          <ChevronsUpDown size={14} className="mr-1" /> Expand all
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setCollapsed(new Set(branchIds(tree.roots)))}>
          <ChevronsDownUp size={14} className="mr-1" /> Collapse all
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={copy}>
          <Copy size={14} className="mr-1" /> Copy as text
        </Button>
        <span className="ml-auto pr-1">
          {countNodes(tree.roots)} nodes · {lines.length} lines
        </span>
      </div>
      <div className={cn("flex-1 overflow-auto p-3", MONO)}>
        {tree.summary && <Summary summary={tree.summary} />}
        {tree.roots.map((node, i) => (
          <NodeRow key={i} node={node} id={String(i)} collapsed={collapsed} onToggle={toggle} />
        ))}
      </div>
    </div>
  );
};

const DOT: Record<string, string> = {
  read: "bg-emerald-500",
  join: "bg-violet-400",
  agg: "bg-orange-400",
  sort: "bg-sky-400",
  filter: "bg-yellow-400",
  expr: "bg-muted-foreground/40",
  "": "bg-muted-foreground",
};

const Chip: React.FC<{ outline?: boolean; children: React.ReactNode }> = ({ outline, children }) => (
  <span
    className={cn(
      "self-center rounded-full px-1.5 font-sans text-[11px] leading-4 text-muted-foreground",
      outline ? "border" : "bg-muted"
    )}
  >
    {children}
  </span>
);

interface NodeRowProps {
  node: ExplainNode;
  id: string;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
}

const NodeRow: React.FC<NodeRowProps> = ({ node, id, collapsed, onToggle }) => {
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(id);
  return (
    <div>
      <div className="flex items-baseline gap-1.5 rounded px-1 py-0.5 whitespace-nowrap hover:bg-accent">
        <button
          type="button"
          className={cn("w-3.5 self-center text-muted-foreground", !hasChildren && "invisible")}
          onClick={() => hasChildren && onToggle(id)}
          aria-label={isCollapsed ? "Expand" : "Collapse"}
        >
          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        </button>
        <span className={cn("h-1.5 w-1.5 shrink-0 self-center rounded-full", DOT[explainCategory(node.name)])} />
        {node.isLabelOnly ? (
          <Chip outline>{node.name}</Chip>
        ) : node.isKV ? (
          <>
            <span className="text-muted-foreground">{node.name}:</span>
            {node.desc && <span>{node.desc}</span>}
          </>
        ) : (
          <>
            <span className="font-semibold">{node.name}</span>
            {node.desc && <span className="text-muted-foreground">{node.desc}</span>}
          </>
        )}
        {node.label && <Chip outline>{node.label}</Chip>}
        {node.chips.map((chip) => (
          <Chip key={chip}>{chip}</Chip>
        ))}
        {hasChildren && isCollapsed && <Chip>{node.children.length}</Chip>}
      </div>
      {!isCollapsed && node.attrs.length > 0 && <Attrs attrs={node.attrs} />}
      {!isCollapsed && hasChildren && (
        <div className="ml-2 border-l border-border pl-3">
          {node.children.map((child, i) => (
            <NodeRow key={i} node={child} id={`${id}.${i}`} collapsed={collapsed} onToggle={onToggle} />
          ))}
        </div>
      )}
    </div>
  );
};

// Continuation lines keep their indentation relative to the key, as in clickhouse-client.
const Attrs: React.FC<{ attrs: ExplainAttr[] }> = ({ attrs }) => (
  <div className="mb-0.5 ml-6 border-l-2 border-muted pl-2 text-xs text-foreground/80 whitespace-pre">
    {attrs.map((attr, i) => {
      const share = timeShare(attr);
      return (
        <div key={i}>
          <span className="text-muted-foreground">{attr.key}:</span>
          {attr.value && ` ${attr.value}`}
          {share !== null && (
            <span
              className="relative ml-2 inline-block h-1.5 w-20 overflow-hidden rounded-sm bg-muted align-middle"
              title={`${share}% of execution`}
            >
              <span className="absolute inset-y-0 left-0 rounded-sm bg-sky-500" style={{ width: `${Math.min(100, share)}%` }} />
            </span>
          )}
          {attr.lines.length > 0 && "\n" + attr.lines.join("\n")}
        </div>
      );
    })}
  </div>
);

const Summary: React.FC<{ summary: ExplainSummary }> = ({ summary }) => (
  <div className="mb-3 font-sans">
    {summary.kpis.length > 0 && (
      <div className="mb-2 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {summary.kpis.map((kpi) => (
          <div key={kpi.key} className="min-w-0 rounded-md border px-2.5 py-1.5">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{kpi.key}</div>
            <div className={cn("whitespace-pre-wrap", MONO)}>{kpi.value.replace(/ · /g, "\n")}</div>
          </div>
        ))}
      </div>
    )}
    {summary.notes.map((note) => (
      <div key={note} className="text-xs text-muted-foreground">
        {note}
      </div>
    ))}
  </div>
);
