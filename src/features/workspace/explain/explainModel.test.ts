import { describe, expect, it } from "vitest";
import {
  detectExplain,
  explainCategory,
  explainLines,
  explainSettingsFor,
  isExplainResult,
  parseExplain,
  timeShare,
} from "./explainModel";

// Captured from ClickHouse 25.8; ANALYZE from the 26.7 documentation and from a 26.9 server.
const PLAN = `Expression (Projection)
  Limit (preliminary LIMIT (without OFFSET))
    Sorting (Sorting for ORDER BY)
      Expression (Before ORDER BY)
        Aggregating
          Expression (Before GROUP BY)
            Filter (WHERE)
              ReadFromSystemTables`;
const PLAN_ACTIONS = `Expression (Projection)
Header: database String
        c UInt64
Actions: INPUT :: 0 -> database String : 0
         INPUT : 1 -> count() UInt64 : 1
         ALIAS count() :: 1 -> c UInt64 : 2
Positions: 0 2
  Limit (preliminary LIMIT (without OFFSET))
  Header: database String
          count() UInt64
  Limit 3
  Offset 0
    Sorting (Sorting for ORDER BY)
    Header: database String
            count() UInt64
    Sort description: count() DESC
    Limit 3
      Expression (Before ORDER BY)
      Header: database String
              count() UInt64
      Actions: INPUT :: 0 -> database String : 0
               INPUT :: 1 -> count() UInt64 : 1
      Positions: 0 1
        Aggregating
        Header: database String
                count() UInt64
        Keys: database
        Aggregates:
            count()
              Function: count() → UInt64
              Arguments: none
        Skip merging: 0
          Expression (Before GROUP BY)
          Header: database String
          Actions: INPUT :: 0 -> database String : 0
          Positions: 0
            Filter (WHERE)
            Header: database String
            Filter column: in(database, ('system', 'default')) (removed)
            Actions: INPUT : 0 -> database String : 0
                     COLUMN Const(Set) -> __set Set : 1
                     FUNCTION in(database : 0, __set :: 1) -> in(database, ('system', 'default')) UInt8 : 2
            Positions: 0 2
              ReadFromSystemTables
              Header: database String`;
const PLAN_INDEXES = `Expression ((Projection + Before ORDER BY))
  Aggregating
    Expression (Before GROUP BY)
      Filter (WHERE)
        ReadFromMergeTree (reports.experiments)
        Indexes:
          PrimaryKey
            Keys:
              job_uuid
            Condition: (job_uuid in ['d4e2bd55-41da-45ee-856e-4f2ddf3d45ed', 'd4e2bd55-41da-45ee-856e-4f2ddf3d45ed'])
            Parts: 1/1
            Granules: 1/1
            Search Algorithm: binary search
            Ranges: 1`;
const PLAN_JOIN = `Expression ((Projection + Before ORDER BY))
  Aggregating
    Expression (Before GROUP BY)
      Join (JOIN FillRightFirst)
        Expression (Before JOIN)
          ReadFromSystemTables
        Expression ((Joined actions + (Rename joined columns + (Projection + Before ORDER BY))))
          ReadFromSystemOneBlock`;
const PIPELINE = `(Expression)
ExpressionTransform
  (Limit)
  Limit
    (Sorting)
    MergingSortedTransform 8 → 1
      MergeSortingTransform × 8
        LimitsCheckingTransform × 8
          PartialSortingTransform × 8
            (Expression)
            ExpressionTransform × 8
              (Aggregating)
              Resize 1 → 8
                AggregatingTransform
                  (Expression)
                  ExpressionTransform
                    (Filter)
                    FilterTransform
                      (ReadFromSystemTables)`;
const PIPELINE_JOIN = `(Expression)
ExpressionTransform × 8
  (Aggregating)
  Resize 8 → 8
    AggregatingTransform × 8
      (Expression)
      ExpressionTransform × 8
        (Join)
        JoiningTransform × 8 2 → 1
          Resize 1 → 8
            (Expression)
            ExpressionTransform
              (ReadFromSystemTables)
            (Expression)
            Resize × 2 8 → 1
              FillingRightJoinSide
                SimpleSquashingTransform
                  FillingRightJoinSide
                    SimpleSquashingTransform
                      FillingRightJoinSide
                        SimpleSquashingTransform
                          FillingRightJoinSide
                            SimpleSquashingTransform
                              FillingRightJoinSide
                                SimpleSquashingTransform
                                  FillingRightJoinSide
                                    SimpleSquashingTransform
                                      FillingRightJoinSide
                                        SimpleSquashingTransform
                                          FillingRightJoinSide
                                            SimpleSquashingTransform
                                              Resize 1 → 8
                                                ExpressionTransform
                                                  (ReadFromSystemOneBlock)`;
const AST = `SelectWithUnionQuery (children 1)
 ExpressionList (children 1)
  SelectQuery (children 6)
   ExpressionList (children 2)
    Identifier database
    Function count (alias c) (children 1)
     ExpressionList
   TablesInSelectQuery (children 1)
    TablesInSelectQueryElement (children 1)
     TableExpression (children 1)
      TableIdentifier system.tables
   Function in (children 1)
    ExpressionList (children 2)
     Identifier database
     Literal Tuple_('system', 'default')
   ExpressionList (children 1)
    Identifier database
   ExpressionList (children 1)
    OrderByElement (children 1)
     Identifier c
   Literal UInt64_3`;
const ANALYZE = `Query summary:
  Time:        22.65 ms (planning 7.98 ms · execution 14.66 ms)
  Execution:   in steps 3.46 ms (23.60%) · outside steps 16.60 us (0.11%) · idle 11.19 ms (76.29%)
  Read:        1.00 million rows, 8.00 MB (68.20 million rows/s., 545.59 MB/s.)
  Peak memory: 16.00 KiB

Output: number MOD 10, count()

Expression ((Project names + Projection))
│  I/O: rows 10 → 10 · 90 B → 90 B
│  Time: step 12.09 us (0.08%) · branch 3.46 ms (23.60%)
│  Concurrency: step 1.00/16 · branch 4.96/16
│    time 12.36 us (0.08%) · parallelism 0.98/1
└──Aggregating
   │  Keys: number MOD 10
   │  Aggregates: count()
   │  Skip merging: 0
   │  I/O: rows 1.00 million → 10 (0.00%) · 1.00 MB → 90 B
   │  Time: step 2.03 ms (13.85%) · branch 3.45 ms (23.52%)
   │  Concurrency: step 5.93/16 · branch 4.97/16
   │    Stage (partial aggregation): time 1.69 ms (11.50%) · parallelism 1.80/15
   │    Stage (final aggregation): time 351.39 us (2.40%) · parallelism 1.10/16
   └──Expression ((Before GROUP BY + Change column names to column identifiers))
      │  I/O: rows 1.00 million → 1.00 million · 8.00 MB → 1.00 MB
      │  Time: step 2.02 ms (13.78%) · branch 2.76 ms (18.81%)
      │  Concurrency: step 7.13/16 · branch 5.87/16
      │    time 2.02 ms (13.81%) · parallelism 2.26/11
      └──ReadFromSystemNumbers
            Output: number
            I/O: rows 0 → 1.00 million · 0 B → 8.00 MB
            Time: step 2.58 ms (17.57%) · branch 2.58 ms (17.57%)
            Concurrency: step 5.98/16 · branch 5.98/16
              time 2.58 ms (17.58%) · parallelism 3.55/15`;
const ANALYZE_REAL = `Query summary:
  Time:        4.52 ms (planning 2.99 ms · execution 1.53 ms)
  Read:        8.19 thousand rows, 32.78 KB (5.37 million rows/s., 21.48 MB/s.)
  Peak memory: 152.75 KiB

Output: count()

Expression ((Project names + Projection))
│  I/O: rows 1 → 1 · 8 B → 8 B
│    time 3.08 us (0.2%) · parallelism 0.99/1
└──AggregatingProjection
   │  I/O: rows 8.19 thousand → 1 (0.01%) · 16 B → 8 B
   │    Stage (partial aggregation): time 366.67 us (24.0%) · parallelism 1.00/1
   │    Stage (final aggregation): time 135.96 us (8.9%) · parallelism 1.00/1
   ├──Expression (Before GROUP BY)
   │  │  I/O: rows 8.19 thousand → 8.19 thousand
   │  │    time 1.71 us (0.1%) · parallelism 0.95/1
   │  └──Filter ((WHERE + Change column names to column identifiers))
   │     │  Filter column: x > 5
   │     │  I/O: rows 8.19 thousand → 8.19 thousand (99.93%) · 32.77 KB → 0 B
   │     │    time 15.08 us (1.0%) · parallelism 1.00/1
   │     └──ReadFromMergeTree (default.__chewie_probe)
   │           Read type: Default
   │           Parts: 1 | Granules: 12
   │           Output: x
   │           Indexes:
   │             PrimaryKey
   │               Keys:
   │                 x
   │               Condition: (x in [6, +Inf))
   │               Parts: 1/1
   │               Granules: 12/12
   │               Search Algorithm: binary search
   │             Ranges: 1
   │           I/O: rows 0 → 8.19 thousand · 0 B → 32.77 KB
   │             time 799.46 us (52.4%) · parallelism 1.00/1
   └──ReadFromPreparedSource (_exact_count_projection)
         I/O: rows 0 → 1 · 0 B → 16 B
           time 4.29 us (0.3%) · parallelism 0.99/1`;

const lines = (text: string) => text.split("\n");
const names = (nodes: { name: string }[]) => nodes.map((n) => n.name);
const chain = (node: any): string[] => [node.name, ...(node.children.length ? chain(node.children[0]) : [])];

describe("detectExplain", () => {
  it("recognises every EXPLAIN kind and defaults to PLAN", () => {
    expect(detectExplain("SELECT 1")).toBeNull();
    expect(detectExplain("EXPLAIN SELECT 1")).toEqual({ kind: "plan", json: false, graph: false });
    expect(detectExplain("explain ast select 1")!.kind).toBe("ast");
    expect(detectExplain("EXPLAIN SYNTAX SELECT 1")!.kind).toBe("syntax");
    expect(detectExplain("EXPLAIN QUERY TREE SELECT 1")!.kind).toBe("query_tree");
    expect(detectExplain("EXPLAIN PIPELINE SELECT 1")!.kind).toBe("pipeline");
    expect(detectExplain("EXPLAIN ANALYZE SELECT 1")!.kind).toBe("analyze");
    expect(detectExplain("EXPLAIN ESTIMATE SELECT 1")!.kind).toBe("estimate");
    expect(detectExplain("EXPLAIN TABLE OVERRIDE mysql(...)")!.kind).toBe("other");
  });

  it("reads json and graph settings from the header only", () => {
    expect(detectExplain("EXPLAIN json = 1, indexes = 1 SELECT 1")).toEqual({ kind: "plan", json: true, graph: false });
    expect(detectExplain("EXPLAIN PIPELINE graph=1 SELECT 1")).toEqual({ kind: "pipeline", json: false, graph: true });
    expect(detectExplain("EXPLAIN SELECT json = 1")!.json).toBe(false);
  });

  it("skips leading comments and is not fooled by EXPLAIN inside a query", () => {
    expect(detectExplain("-- plan\n/* x */ EXPLAIN SYNTAX SELECT 1")!.kind).toBe("syntax");
    expect(detectExplain("SELECT 'EXPLAIN'")).toBeNull();
  });
});

describe("explainSettingsFor", () => {
  it("asks 26.7+ servers for the legacy indented plan, and nothing else", () => {
    expect(explainSettingsFor("EXPLAIN SELECT 1", "26.7.1.1")).toEqual({ explain_query_plan_default: "legacy" });
    expect(explainSettingsFor("EXPLAIN SELECT 1", "27.1.2.3")).toEqual({ explain_query_plan_default: "legacy" });
    expect(explainSettingsFor("EXPLAIN SELECT 1", "26.6.9.9")).toEqual({});
    expect(explainSettingsFor("EXPLAIN SELECT 1", "25.8.28.1")).toEqual({});
    expect(explainSettingsFor("EXPLAIN SELECT 1", "")).toEqual({});
    expect(explainSettingsFor("SELECT 1", "26.7.1.1")).toEqual({});
  });
});

describe("isExplainResult / explainLines", () => {
  it("accepts only a single `explain` column", () => {
    expect(isExplainResult([{ name: "explain" }])).toBe(true);
    expect(isExplainResult([])).toBe(false);
    expect(isExplainResult([{ name: "explain" }, { name: "x" }])).toBe(false);
    expect(isExplainResult([{ name: "database" }])).toBe(false);
  });

  it("splits a multi-line json=1 row into lines", () => {
    expect(explainLines([{ explain: "a" }, { explain: "b" }])).toEqual(["a", "b"]);
    expect(explainLines([{ explain: "[\n  {\n" }])).toEqual(["[", "  {", ""]);
  });
});

describe("parseExplain: PLAN", () => {
  it("nests steps by indentation and splits name from description", () => {
    const { roots, summary } = parseExplain(lines(PLAN), "plan");
    expect(summary).toBeNull();
    expect(roots.length).toBe(1);
    expect(chain(roots[0])).toEqual([
      "Expression", "Limit", "Sorting", "Expression", "Aggregating", "Expression", "Filter", "ReadFromSystemTables",
    ]);
    expect(roots[0].desc).toBe("Projection");
    expect(roots[0].children[0].desc).toBe("preliminary LIMIT (without OFFSET)");
    expect(roots[0].isKV).toBe(false);
  });

  it("keeps JOIN branches as siblings", () => {
    const { roots } = parseExplain(lines(PLAN_JOIN), "plan");
    const join = roots[0].children[0].children[0].children[0];
    expect(join.name).toBe("Join");
    expect(join.desc).toBe("JOIN FillRightFirst");
    expect(names(join.children)).toEqual(["Expression", "Expression"]);
    expect(join.children[1].desc).toBe("(Joined actions + (Rename joined columns + (Projection + Before ORDER BY)))");
    expect(names(join.children[1].children)).toEqual(["ReadFromSystemOneBlock"]);
  });

  it("attaches header/actions lines to their step, with continuation lines", () => {
    const { roots } = parseExplain(lines(PLAN_ACTIONS), "plan");
    const root = roots[0];
    expect(root.attrs.map((a) => a.key)).toEqual(["Header", "Actions", "Positions"]);
    expect(root.attrs[0]).toEqual({ key: "Header", value: "database String", lines: ["        c UInt64"] });
    expect(root.attrs[1].lines.length).toBe(2);
    const limit = root.children[0];
    expect(limit.name).toBe("Limit");
    expect(limit.attrs.map((a) => [a.key, a.value])).toEqual([["Header", "database String"], ["Limit", "3"], ["Offset", "0"]]);
    const aggregating = limit.children[0].children[0].children[0];
    expect(aggregating.name).toBe("Aggregating");
    expect(aggregating.attrs.map((a) => a.key)).toEqual(["Header", "Keys", "Aggregates", "Skip merging"]);
    expect(aggregating.attrs[2].lines).toEqual(["    count()", "      Function: count() → UInt64", "      Arguments: none"]);
    expect(names(aggregating.children)).toEqual(["Expression"]);
    expect(chain(root).length).toBe(8);
  });

  it("renders an Indexes block as key/value rows under PrimaryKey", () => {
    const { roots } = parseExplain(lines(PLAN_INDEXES), "plan");
    const read = roots[0].children[0].children[0].children[0].children[0];
    expect(read.name).toBe("ReadFromMergeTree");
    expect(read.desc).toBe("reports.experiments");
    expect(read.attrs.map((a) => a.key)).toEqual(["Indexes"]);
    const pk = read.children[0];
    expect(pk.name).toBe("PrimaryKey");
    expect(names(pk.children)).toEqual(["Keys", "Condition", "Parts", "Granules", "Search Algorithm", "Ranges"]);
    expect(pk.children.every((c) => c.isKV)).toBe(true);
    expect(names(pk.children[0].children)).toEqual(["job_uuid"]);
    expect(pk.children[2].desc).toBe("1/1");
    expect(pk.children[1].attrs).toEqual([]);
  });
});

describe("parseExplain: PIPELINE", () => {
  it("turns step labels into tags and parallelism/ports into chips", () => {
    const { roots } = parseExplain(lines(PIPELINE), "pipeline");
    const root = roots[0];
    expect(root.name).toBe("ExpressionTransform");
    expect(root.label).toBe("Expression");
    const limit = root.children[0];
    expect([limit.name, limit.label]).toEqual(["Limit", "Limit"]);
    const merging = limit.children[0];
    expect([merging.name, merging.label, merging.chips]).toEqual(["MergingSortedTransform", "Sorting", ["8 → 1"]]);
    expect(merging.children[0].chips).toEqual(["× 8"]);
    const leaf = chain(root).length;
    expect(leaf).toBe(12);
    let node = root;
    while (node.children.length) node = node.children[0];
    expect(node.isLabelOnly).toBe(true);
    expect(node.name).toBe("ReadFromSystemTables");
  });

  it("keeps both JOIN inputs under the Resize", () => {
    const { roots } = parseExplain(lines(PIPELINE_JOIN), "pipeline");
    const joining = roots[0].children[0].children[0].children[0].children[0];
    expect([joining.name, joining.label, joining.chips]).toEqual(["JoiningTransform", "Join", ["× 8", "2 → 1"]]);
    const resize = joining.children[0];
    expect(names(resize.children)).toEqual(["ExpressionTransform", "Resize"]);
    expect(resize.children[1].chips).toEqual(["× 2", "8 → 1"]);
    expect(resize.children[1].label).toBe("Expression");
  });
});

describe("parseExplain: AST", () => {
  it("uses one-space indentation and strips the children counter", () => {
    const { roots } = parseExplain(lines(AST), "ast");
    const root = roots[0];
    expect([root.name, root.desc]).toEqual(["SelectWithUnionQuery", ""]);
    const select = root.children[0].children[0];
    expect(select.name).toBe("SelectQuery");
    expect(select.children.length).toBe(6);
    const count = select.children[0].children[1];
    expect([count.name, count.desc, count.chips, count.children.length]).toEqual(["Function", "count", ["alias c"], 1]);
    const all: any[] = [];
    const walk = (n: any) => { all.push(n); n.children.forEach(walk); };
    walk(root);
    expect(all.some((n) => /children \d+/.test(n.desc))).toBe(false);
    expect(all.length).toBe(21);
  });
});

describe("parseExplain: box-drawing format", () => {
  it("parses EXPLAIN ANALYZE with its summary, per-step metrics and continuation lines", () => {
    const { roots, summary } = parseExplain(lines(ANALYZE), "analyze");
    expect(summary!.kpis.map((k) => k.key)).toEqual(["Time", "Execution", "Read", "Peak memory"]);
    expect(summary!.kpis[3].value).toBe("16.00 KiB");
    expect(summary!.notes).toEqual(["Output: number MOD 10, count()"]);
    expect(chain(roots[0])).toEqual(["Expression", "Aggregating", "Expression", "ReadFromSystemNumbers"]);
    expect(roots[0].desc).toBe("(Project names + Projection)");
    expect(roots[0].attrs.map((a) => a.key)).toEqual(["I/O", "Time", "Concurrency"]);
    expect(roots[0].attrs[2].lines).toEqual(["  time 12.36 us (0.08%) · parallelism 0.98/1"]);
    const aggregating = roots[0].children[0];
    expect(aggregating.attrs.map((a) => a.key)).toEqual(["Keys", "Aggregates", "Skip merging", "I/O", "Time", "Concurrency"]);
    expect(aggregating.attrs[5].lines.length).toBe(2);
    expect(timeShare(aggregating.attrs[4])).toBe(13.85);
    expect(timeShare(aggregating.attrs[0])).toBeNull();
    const leaf = aggregating.children[0].children[0];
    expect(leaf.attrs.map((a) => a.key)).toEqual(["Output", "I/O", "Time", "Concurrency"]);
  });

  it("parses a real 26.9 ANALYZE: ├── siblings, nested Indexes block, time share from a continuation line", () => {
    const { roots, summary } = parseExplain(lines(ANALYZE_REAL), "analyze");
    expect(summary!.kpis.map((k) => k.key)).toEqual(["Time", "Read", "Peak memory"]);
    expect(summary!.notes).toEqual(["Output: count()"]);
    const projection = roots[0].children[0];
    expect(projection.name).toBe("AggregatingProjection");
    expect(names(projection.children)).toEqual(["Expression", "ReadFromPreparedSource"]);
    expect(projection.attrs[0].lines.length).toBe(2);
    const filter = projection.children[0].children[0];
    expect(filter.name).toBe("Filter");
    expect(filter.attrs.map((a) => a.key)).toEqual(["Filter column", "I/O"]);
    expect(timeShare(filter.attrs[1])).toBe(1.0);
    const read = filter.children[0];
    expect(read.desc).toBe("default.__chewie_probe");
    expect(read.attrs.map((a) => a.key)).toEqual(["Read type", "Parts", "Output", "Indexes", "I/O"]);
    expect(read.attrs[3].lines).toEqual([
      "  PrimaryKey", "    Keys:", "      x", "    Condition: (x in [6, +Inf))", "    Parts: 1/1",
      "    Granules: 12/12", "    Search Algorithm: binary search", "  Ranges: 1",
    ]);
    expect(timeShare(read.attrs[4])).toBe(52.4);
    expect(timeShare(read.attrs[3])).toBeNull();
    expect(projection.children[1].desc).toBe("_exact_count_projection");
    expect(projection.children[1].attrs.map((a) => a.key)).toEqual(["I/O"]);
  });

  it("keeps ├── siblings and attaches attributes to the right branch", () => {
    const text = [
      "Join (JOIN FillRightFirst)",
      "├──Expression (left)",
      "│  │  Header: a String",
      "│  └──ReadFromMergeTree (t1)",
      "└──Expression (right)",
      "   └──ReadFromMergeTree (t2)",
    ].join("\n");
    const { roots, summary } = parseExplain(lines(text), "plan");
    expect(summary).toBeNull();
    expect(roots[0].name).toBe("Join");
    expect(roots[0].children.map((c) => c.desc)).toEqual(["left", "right"]);
    expect(roots[0].children[0].attrs).toEqual([{ key: "Header", value: "a String", lines: [] }]);
    expect(roots[0].children[1].attrs).toEqual([]);
    expect(roots[0].children[1].children[0].desc).toBe("t2");
  });
});

describe("explainCategory", () => {
  it("groups steps by what they do", () => {
    expect(["ReadFromMergeTree", "ReadFromSystemTables", "SystemNumbersSource"].map(explainCategory)).toEqual(["read", "read", "read"]);
    expect(["Join", "JoiningTransform", "FillingRightJoinSide"].map(explainCategory)).toEqual(["join", "join", "join"]);
    expect(["Aggregating", "MergingAggregatedTransform"].map(explainCategory)).toEqual(["agg", "agg"]);
    expect(["Sorting", "Limit", "PartialSortingTransform"].map(explainCategory)).toEqual(["sort", "sort", "sort"]);
    expect(["Filter", "FilterTransform"].map(explainCategory)).toEqual(["filter", "filter"]);
    expect(["Expression", "ExpressionTransform", "Resize"].map(explainCategory)).toEqual(["expr", "expr", "expr"]);
    expect(explainCategory("Identifier")).toBe("");
  });
});
