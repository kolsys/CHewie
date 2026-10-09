import { describe, expect, it } from "vitest";
import { parseQueryResponse } from "./queryResponse";

const json = (type = "application/json; charset=UTF-8", format = "JSON") => ({
  "content-type": type,
  "x-clickhouse-format": format,
});
const text = (type: string, format?: string) => ({
  "content-type": type,
  ...(format ? { "x-clickhouse-format": format } : {}),
});

const empty = {
  meta: [],
  data: [],
  statistics: { elapsed: 0, rows_read: 0, bytes_read: 0 },
  rows: 0,
  error: null,
};

// ClickHouse 25.8, REPLACE DICTIONARY ... ON CLUSTER with default_format=JSON.
const hostTable = JSON.stringify({
  meta: [
    { name: "host", type: "String" },
    { name: "port", type: "UInt16" },
    { name: "status", type: "Int64" },
    { name: "error", type: "String" },
    { name: "num_hosts_remaining", type: "UInt64" },
    { name: "num_hosts_active", type: "UInt64" },
  ],
  data: [
    { host: "localhost", port: 9000, status: 0, error: "", num_hosts_remaining: 0, num_hosts_active: 0 },
  ],
  rows: 1,
  statistics: { elapsed: 0.065, rows_read: 1, bytes_read: 51 },
});

describe("parseQueryResponse", () => {
  describe("application/json", () => {
    it("parses the JSON document", () => {
      const result = parseQueryResponse(hostTable, json());
      expect(result.rows).toBe(1);
      expect(result.meta.map((m) => m.name)).toEqual([
        "host", "port", "status", "error", "num_hosts_remaining", "num_hosts_active",
      ]);
      expect(result.data[0].host).toBe("localhost");
      expect(result.statistics).toEqual({ elapsed: 0.065, rows_read: 1, bytes_read: 51 });
      expect(result.totals).toBeUndefined();
      expect(result.error).toBeNull();
    });

    it("keeps totals", () => {
      const body = JSON.stringify({
        meta: [{ name: "c", type: "UInt64" }],
        data: [{ c: "3" }],
        totals: { c: "3" },
        rows: 1,
        statistics: { elapsed: 0.01, rows_read: 3, bytes_read: 24 },
      });
      expect(parseQueryResponse(body, json()).totals).toEqual({ c: "3" });
    });

    it("zips JSONCompact array rows and totals with meta", () => {
      const body = JSON.stringify({
        meta: [{ name: "a", type: "UInt8" }, { name: "b", type: "String" }],
        data: [[1, "x"], [2, "y"]],
        totals: [3, ""],
        rows: 2,
        statistics: { elapsed: 0.001, rows_read: 2, bytes_read: 4 },
      });
      const result = parseQueryResponse(body, json(undefined, "JSONCompact"));
      expect(result.data).toEqual([{ a: 1, b: "x" }, { a: 2, b: "y" }]);
      expect(result.totals).toEqual({ a: 3, b: "" });
    });

    it("fills defaults for missing fields", () => {
      const result = parseQueryResponse('{"data":[{"x":1}]}', json());
      expect(result.meta).toEqual([]);
      expect(result.rows).toBe(1);
      expect(result.statistics).toEqual({ elapsed: 0, rows_read: 0, bytes_read: 0 });
    });

    it("throws the embedded exception of a query that failed mid-stream", () => {
      const body = JSON.stringify({
        meta: [{ name: "n", type: "UInt64" }],
        data: [{ n: "1" }],
        rows: 60000,
        exception: "Code: 395. DB::Exception: Value passed to 'throwIf' function is non-zero.",
      });
      expect(() => parseQueryResponse(body, json())).toThrow(/Code: 395\. DB::Exception/);
    });

    it("shows a JSON document without row data (JSONColumns) as text", () => {
      const body = '{\n\t"a": [1],\n\t"b": ["b"]\n}\n';
      const result = parseQueryResponse(body, json(undefined, "JSONColumns"));
      expect(result.meta).toEqual([{ name: "JSONColumns", type: "String" }]);
      expect(result.rows).toBe(4);
      expect(result.data[1]).toEqual({ JSONColumns: '\t"a": [1],' });
    });
  });

  describe("empty body", () => {
    it("is an empty result regardless of content-type", () => {
      expect(parseQueryResponse("", text("text/plain; charset=UTF-8"))).toEqual(empty);
      expect(parseQueryResponse("\n", text("text/plain; charset=UTF-8"))).toEqual(empty);
      expect(parseQueryResponse("  ", {})).toEqual(empty);
    });
  });

  describe("text formats", () => {
    it("shows TSV as one row per line in a column named after the format", () => {
      const result = parseQueryResponse(
        "localhost\t9000\t0\t\t0\t0\n",
        text("text/tab-separated-values; charset=UTF-8", "TSV")
      );
      expect(result.meta).toEqual([{ name: "TSV", type: "String" }]);
      expect(result.data).toEqual([{ TSV: "localhost\t9000\t0\t\t0\t0" }]);
      expect(result.rows).toBe(1);
      expect(result.error).toBeNull();
    });

    it("keeps Pretty output lines, including blank ones", () => {
      const body = "   ┌─a─┬─b─┐\n1. │ 1 │ b │\n   └───┴───┘\n\n";
      const result = parseQueryResponse(body, text("text/plain; charset=UTF-8", "Pretty"));
      expect(result.rows).toBe(4);
      expect(result.data[3]).toEqual({ Pretty: "" });
    });

    it("falls back to the mime type, then to 'output', for the column name", () => {
      expect(parseQueryResponse("1,2\n", text("text/csv; charset=UTF-8; header=absent")).meta)
        .toEqual([{ name: "text/csv", type: "String" }]);
      expect(parseQueryResponse("1,2\n", {}).meta).toEqual([{ name: "output", type: "String" }]);
    });

    it("accepts array-valued headers", () => {
      const result = parseQueryResponse("x\n", {
        "content-type": ["text/plain"],
        "x-clickhouse-format": ["Vertical"],
      });
      expect(result.meta).toEqual([{ name: "Vertical", type: "String" }]);
    });

    it("throws the error written after the __exception__ marker", () => {
      const body = "0\txxx\n1\txxx\n__exception__\nCode: 395. DB::Exception: boom. (FUNCTION_THROW_IF_VALUE_IS_NON_ZERO)\n";
      expect(() =>
        parseQueryResponse(body, text("text/tab-separated-values; charset=UTF-8", "TSV"))
      ).toThrow(/^Code: 395\. DB::Exception: boom/);
    });
  });

  describe("application/x-ndjson", () => {
    it("shows JSONEachRow lines as text", () => {
      const result = parseQueryResponse(
        '{"a":1,"b":"b"}\n{"a":2,"b":"c"}\n',
        text("application/x-ndjson; charset=UTF-8", "JSONEachRow")
      );
      expect(result.rows).toBe(2);
      expect(result.data[0]).toEqual({ JSONEachRow: '{"a":1,"b":"b"}' });
    });

    it("throws the exception object written as the last line", () => {
      const body = '{"a":1}\n{"exception": "Code: 395. DB::Exception: boom."}\n';
      expect(() =>
        parseQueryResponse(body, text("application/x-ndjson; charset=UTF-8", "JSONEachRow"))
      ).toThrow(/^Code: 395\. DB::Exception: boom\.$/);
    });
  });

  describe("application/octet-stream", () => {
    it("refuses to display binary output and names the format", () => {
      expect(() =>
        parseQueryResponse("\u0001aUInt8", text("application/octet-stream", "Native"))
      ).toThrow(/Binary output \(Native\)/);
      expect(() => parseQueryResponse("PAR1", text("application/octet-stream"))).toThrow(
        /Binary output \(application\/octet-stream\)/
      );
    });
  });
});
