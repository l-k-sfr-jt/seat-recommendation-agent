import { SeatRecommendationAgent } from "./agent.js";
import type { Seat, SeatMap, UserPreferences } from "./types.js";

export interface VerificationResult {
  valid: boolean;
  issues: string[];
  seats: { id: string; row: number; column: string }[];
}

/**
 * Deterministically re-checks a set of seat IDs against the same hard
 * constraints used for candidate filtering (availability, budget, cabin
 * class, accessibility) and, for groups, adjacency. This is the guardrail
 * that catches a model hallucinating a seat ID, reusing a stale/unavailable
 * seat, or proposing a "group" that isn't actually sitting together -
 * independent of anything the model claims about its own answer.
 */
export function verifySeatSelection(
  seatMap: SeatMap,
  seatIds: string[],
  preferences: UserPreferences
): VerificationResult {
  const issues: string[] = [];
  const agent = new SeatRecommendationAgent(seatMap);
  const candidateIds = new Set(agent.candidateSeats(preferences).map((s) => s.id));
  const seatsById = new Map(seatMap.seats.map((s) => [s.id, s]));

  const resolvedSeats: Seat[] = [];
  for (const id of seatIds) {
    const seat = seatsById.get(id);
    if (!seat) {
      issues.push(`${id} does not exist in this seat map`);
      continue;
    }
    if (!candidateIds.has(id)) {
      issues.push(
        `${id} does not satisfy the requested constraints (unavailable, over budget, wrong cabin class, or not accessible)`
      );
      continue;
    }
    resolvedSeats.push(seat);
  }

  if (preferences.groupSize && preferences.groupSize > 1) {
    if (resolvedSeats.length !== preferences.groupSize) {
      issues.push(`Requested ${preferences.groupSize} seats together but only ${resolvedSeats.length} were valid`);
    } else if (!resolvedSeats.every((s) => s.row === resolvedSeats[0].row)) {
      issues.push("Seats are not all in the same row");
    } else {
      const codes = resolvedSeats.map((s) => s.column.charCodeAt(0)).sort((a, b) => a - b);
      for (let i = 1; i < codes.length; i++) {
        if (codes[i] !== codes[i - 1] + 1) {
          issues.push("Seats are not adjacent (consecutive columns)");
          break;
        }
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    seats: resolvedSeats.map((s) => ({ id: s.id, row: s.row, column: s.column })),
  };
}
