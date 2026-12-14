import { describe, expect, it } from "vitest";
import { interpolateQuery } from "./queryInterpolation";

const range = {
  from: new Date("2026-11-14T00:00:00Z"),
  to: new Date("2026-12-14T00:00:00Z"),
};

describe("interpolateQuery", () => {
  it("expands $__timeGrid clipped to the oldest row of the given table", () => {
    const sql = interpolateQuery("SELECT * FROM ($__timeGrid(system.query_log)) AS g", range);
    expect(sql).not.toContain("$__");
    expect(sql).toContain("FROM numbers(");
    expect(sql).toContain(
      "FROM system.query_log ORDER BY event_date, event_time LIMIT 1"
    );
  });
});
