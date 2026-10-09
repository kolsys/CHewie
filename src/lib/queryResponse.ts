import type { QueryResult } from "@/types/common";

type ResponseHeaders = Record<string, string | string[] | undefined>;

const header = (headers: ResponseHeaders, name: string): string => {
  const value = headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? "";
};

const zeroStatistics = () => ({ elapsed: 0, rows_read: 0, bytes_read: 0 });

/**
 * Turns the HTTP body of a statement run with `default_format=JSON` into a QueryResult,
 * dispatching on the response content-type (ClickHouse sets it per output format).
 */
export function parseQueryResponse(
  body: string,
  headers: ResponseHeaders
): QueryResult {
  if (body.trim() === "") {
    return { meta: [], data: [], statistics: zeroStatistics(), rows: 0, error: null };
  }

  const mime = header(headers, "content-type").split(";")[0].trim().toLowerCase();
  const format = header(headers, "x-clickhouse-format");

  if (mime === "application/octet-stream") {
    throw new Error(
      `Binary output (${format || mime}) can't be displayed; use the download dialog instead.`
    );
  }

  if (mime === "application/json") {
    const json = JSON.parse(body);
    // A query that failed after output had started still answers 200; the error is in the document.
    if (json.exception) throw new Error(json.exception);
    if (Array.isArray(json.data)) return fromJsonDocument(json);
  }

  if (mime === "application/x-ndjson") {
    const last = lastLine(body);
    if (last.startsWith('{"exception"')) throw new Error(JSON.parse(last).exception);
  }

  return fromText(body, format || mime);
}

// JSON / JSONCompact / JSONStrings documents. JSONCompact rows are arrays, zipped with meta.
function fromJsonDocument(json: any): QueryResult {
  const meta: { name: string }[] = json.meta || [];
  const toRow = (row: any) =>
    Array.isArray(row)
      ? Object.fromEntries(meta.map((column, i) => [column.name, row[i]]))
      : row;
  const data = json.data.map(toRow);
  return {
    meta,
    data,
    statistics: json.statistics || zeroStatistics(),
    rows: json.rows ?? data.length,
    totals: json.totals ? toRow(json.totals) : undefined,
    error: null,
  };
}

// Any other output format is shown as-is: one String column, one row per line.
function fromText(body: string, column: string): QueryResult {
  const lines = body.replace(/\n$/, "").split("\n");
  // Text formats append the error after this marker when a query fails mid-stream.
  const marker = lines.indexOf("__exception__");
  if (marker !== -1) throw new Error(lines.slice(marker + 1).join("\n"));
  const name = column || "output";
  return {
    meta: [{ name, type: "String" }],
    data: lines.map((line) => ({ [name]: line })),
    statistics: zeroStatistics(),
    rows: lines.length,
    error: null,
  };
}

const lastLine = (body: string) => body.trimEnd().split("\n").pop() ?? "";
