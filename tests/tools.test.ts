import { describe, expect, it } from "vitest";
import { buildSeatTools } from "../src/tools.js";
import { verifySeatSelection } from "../src/verify.js";
import { generateSeatMap } from "../src/seatMap.js";
import type { SeatMap } from "../src/types.js";

function buildTestSeatMap(): SeatMap {
  return generateSeatMap({
    id: "test-flight",
    rows: 10,
    columns: ["A", "B", "C", "D", "E", "F"],
    windowColumns: ["A", "F"],
    aisleColumns: ["C", "D"],
    basePrice: 50,
    exitRows: [5],
    extraLegroomRows: [1, 5],
    unavailableSeatIds: ["3A", "3B", "3C"],
  });
}

// The execute() functions AI SDK's `tool()` returns aren't guaranteed
// present in the type (some Tool variants omit it), so tests narrow first.
function getExecute<T extends { execute?: unknown }>(t: T) {
  const execute = t.execute;
  if (typeof execute !== "function") throw new Error("tool has no execute function");
  return execute as (input: unknown, options?: unknown) => Promise<unknown>;
}

describe("buildSeatTools", () => {
  it("recommendSeats returns ranked seats matching preferences", async () => {
    const tools = buildSeatTools(buildTestSeatMap());
    const result = (await getExecute(tools.recommendSeats)(
      { preferences: { seatType: "window" }, limit: 3 },
      {} as never
    )) as { results: { seatId: string; columnType: string }[] };

    expect(result.results.length).toBe(3);
    expect(result.results.every((r) => r.columnType === "window")).toBe(true);
  });

  it("recommendSeatGroups returns adjacent seat blocks", async () => {
    const tools = buildSeatTools(buildTestSeatMap());
    const result = (await getExecute(tools.recommendSeatGroups)(
      { preferences: { groupSize: 3 }, limit: 1 },
      {} as never
    )) as { results: { seatIds: string[] }[] };

    expect(result.results[0].seatIds.length).toBe(3);
  });

  it("verifySeats flags a seat that doesn't satisfy the stated preferences", async () => {
    const tools = buildSeatTools(buildTestSeatMap());
    // 3A is unavailable - simulates the model hallucinating or reusing a stale seat ID.
    const result = (await getExecute(tools.verifySeats)(
      { seatIds: ["3A"], preferences: {} },
      {} as never
    )) as { valid: boolean; issues: string[] };

    expect(result.valid).toBe(false);
    expect(result.issues[0]).toMatch(/3A/);
  });

  it("verifySeats passes a genuinely valid seat", async () => {
    const tools = buildSeatTools(buildTestSeatMap());
    const result = (await getExecute(tools.verifySeats)(
      { seatIds: ["1A"], preferences: { seatType: "window" } },
      {} as never
    )) as { valid: boolean; issues: string[] };

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });
});

describe("verifySeatSelection", () => {
  it("rejects a seat ID that does not exist on the map", () => {
    const result = verifySeatSelection(buildTestSeatMap(), ["99Z"], {});
    expect(result.valid).toBe(false);
    expect(result.issues[0]).toMatch(/does not exist/);
  });

  it("rejects a group that is not actually adjacent", () => {
    const seatMap = buildTestSeatMap();
    // 1A and 1C are both valid seats individually, but not adjacent (1B sits between them).
    const result = verifySeatSelection(seatMap, ["1A", "1C"], { groupSize: 2 });
    expect(result.valid).toBe(false);
    expect(result.issues.join(" ")).toMatch(/adjacent/);
  });

  it("accepts a genuinely adjacent, valid group", () => {
    const seatMap = buildTestSeatMap();
    const result = verifySeatSelection(seatMap, ["2A", "2B"], { groupSize: 2 });
    expect(result.valid).toBe(true);
  });
});
