import { describe, expect, it } from "vitest";
import { SeatRecommendationAgent } from "../src/agent.js";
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
    restroomAdjacentRows: [1, 10],
    galleyAdjacentRows: [1],
    wheelchairAccessibleRows: [1],
    unavailableSeatIds: ["3A", "3B", "3C"],
  });
}

describe("SeatRecommendationAgent", () => {
  it("filters out unavailable seats entirely", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const candidates = agent.candidateSeats({});
    expect(candidates.find((s) => s.id === "3A")).toBeUndefined();
  });

  it("filters out seats over budget", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const candidates = agent.candidateSeats({ maxPrice: 55 });
    expect(candidates.every((s) => s.price <= 55)).toBe(true);
    expect(candidates.some((s) => s.isExitRow)).toBe(false);
  });

  it("filters to wheelchair accessible seats when required", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const candidates = agent.candidateSeats({ wheelchairAccessible: true });
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((s) => s.wheelchairAccessible)).toBe(true);
  });

  it("ranks window seats above others when window is preferred", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ seatType: "window" }, { limit: 3 });
    expect(results.length).toBe(3);
    for (const result of results) {
      expect(result.seat.columnType).toBe("window");
    }
  });

  it("ranks aisle seats above others when aisle is preferred", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ seatType: "aisle" }, { limit: 3 });
    for (const result of results) {
      expect(result.seat.columnType).toBe("aisle");
    }
  });

  it("prefers extra legroom seats when requested", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ extraLegroom: true }, { limit: 1 });
    expect(results[0].seat.extraLegroom).toBe(true);
  });

  it("penalizes exit rows when avoidExitRow is set", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ avoidExitRow: true, seatType: "window" }, { limit: 5 });
    expect(results.every((r) => !r.seat.isExitRow)).toBe(true);
  });

  it("rewards exit rows when nearExit is set", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ nearExit: true }, { limit: 1 });
    expect(results[0].seat.isExitRow).toBe(true);
  });

  it("avoids middle seats when requested", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ avoidMiddleSeat: true }, { limit: 5 });
    expect(results.every((r) => r.seat.columnType !== "middle")).toBe(true);
  });

  it("prefers cheaper seats all else equal", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({}, { limit: 1 });
    // With no other preferences, price is the only active axis by default.
    const candidates = agent.candidateSeats({});
    const minPrice = Math.min(...candidates.map((s) => s.price));
    expect(results[0].seat.price).toBe(minPrice);
  });

  it("avoids restroom-adjacent seats when requested", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ avoidRestroom: true }, { limit: 5 });
    expect(results.every((r) => !r.seat.nearRestroom)).toBe(true);
  });

  it("returns an empty list when no seats satisfy hard constraints", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const results = agent.recommend({ maxPrice: 1 });
    expect(results).toEqual([]);
  });

  it("finds a block of adjacent seats for a group", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const groups = agent.recommendForGroup({ groupSize: 3 }, { limit: 1 });
    expect(groups.length).toBe(1);
    const [group] = groups;
    expect(group.seats.length).toBe(3);
    expect(group.seats.every((s) => s.row === group.seats[0].row)).toBe(true);

    const columns = group.seats.map((s) => s.column.charCodeAt(0)).sort((a, b) => a - b);
    for (let i = 1; i < columns.length; i++) {
      expect(columns[i]).toBe(columns[i - 1] + 1);
    }
  });

  it("does not split a group across unavailable seats", () => {
    // Row 3 has A, B, C unavailable, leaving D, E, F as the only possible
    // block of 3 in that row.
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const groups = agent.recommendForGroup({ groupSize: 3 }, { limit: 50 });
    const row3Group = groups.find((g) => g.seats[0].row === 3);
    expect(row3Group?.seats.map((s) => s.column)).toEqual(["D", "E", "F"]);
  });

  it("falls back to single-seat recommendations when groupSize is 1", () => {
    const agent = new SeatRecommendationAgent(buildTestSeatMap());
    const groups = agent.recommendForGroup({ groupSize: 1, seatType: "window" }, { limit: 2 });
    expect(groups.every((g) => g.seats.length === 1)).toBe(true);
  });
});
