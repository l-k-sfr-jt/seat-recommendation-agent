#!/usr/bin/env node
import { SeatRecommendationAgent } from "./agent.js";
import { generateSeatMap } from "./seatMap.js";
import type { UserPreferences } from "./types.js";

function demoSeatMap() {
  return generateSeatMap({
    id: "demo-flight-101",
    rows: 20,
    columns: ["A", "B", "C", "D", "E", "F"],
    windowColumns: ["A", "F"],
    aisleColumns: ["C", "D"],
    basePrice: 45,
    exitRows: [12, 13],
    extraLegroomRows: [1, 12, 13],
    restroomAdjacentRows: [1, 20],
    galleyAdjacentRows: [1],
    wheelchairAccessibleRows: [1, 2],
    unavailableSeatIds: ["5A", "5B", "5C", "10D"],
  });
}

function printScored(title: string, entries: { seats?: unknown[]; seat?: unknown; score: number; reasons: string[] }[]) {
  console.log(`\n${title}`);
  console.log("=".repeat(title.length));
  if (entries.length === 0) {
    console.log("No seats match the given preferences.");
    return;
  }
  entries.forEach((entry, i) => {
    const label = "seats" in entry && entry.seats
      ? (entry.seats as { id: string }[]).map((s) => s.id).join(", ")
      : (entry.seat as { id: string }).id;
    console.log(`${i + 1}. ${label} — score ${entry.score.toFixed(1)}`);
    for (const reason of entry.reasons) {
      console.log(`   - ${reason}`);
    }
  });
}

function main() {
  const seatMap = demoSeatMap();
  const agent = new SeatRecommendationAgent(seatMap);

  const soloPreferences: UserPreferences = {
    seatType: "window",
    cabinPosition: "front",
    extraLegroom: true,
    avoidExitRow: false,
    maxPrice: 90,
  };
  printScored("Solo traveler recommendations", agent.recommend(soloPreferences));

  const familyPreferences: UserPreferences = {
    seatType: "no-preference",
    avoidMiddleSeat: false,
    groupSize: 3,
    maxPrice: 70,
  };
  printScored("Family of 3 recommendations", agent.recommendForGroup(familyPreferences));
}

main();
