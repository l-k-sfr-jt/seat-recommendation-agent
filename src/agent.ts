import type {
  GroupRecommendation,
  Seat,
  SeatMap,
  ScoredSeat,
  UserPreferences,
} from "./types.js";
import { buildScoringContext, scoreSeat } from "./scoring.js";

export interface RecommendOptions {
  /** Max number of recommendations to return. Default 5. */
  limit?: number;
}

/**
 * Recommends seats from a seat map based on a passenger's stated
 * preferences. Hard constraints (availability, budget, accessibility,
 * cabin class) filter the candidate pool; everything else is scored and
 * ranked so the best-matching seats surface first.
 */
export class SeatRecommendationAgent {
  private readonly seatMap: SeatMap;

  constructor(seatMap: SeatMap) {
    this.seatMap = seatMap;
  }

  /** Seats that satisfy the preferences' hard constraints. */
  candidateSeats(preferences: UserPreferences): Seat[] {
    return this.seatMap.seats.filter((seat) => this.satisfiesHardConstraints(seat, preferences));
  }

  private satisfiesHardConstraints(seat: Seat, preferences: UserPreferences): boolean {
    if (!seat.available) return false;
    if (preferences.maxPrice !== undefined && seat.price > preferences.maxPrice) return false;
    if (preferences.wheelchairAccessible && !seat.wheelchairAccessible) return false;
    if (preferences.cabinClass && seat.cabinClass !== preferences.cabinClass) return false;
    return true;
  }

  /**
   * Ranks individual seats by fit to the given preferences.
   * Scoring is relative to the full candidate pool (e.g. price is judged
   * against the cheapest/most expensive available seat), not the whole map.
   */
  recommend(preferences: UserPreferences, options: RecommendOptions = {}): ScoredSeat[] {
    const limit = options.limit ?? 5;
    const candidates = this.candidateSeats(preferences);
    if (candidates.length === 0) return [];

    const context = buildScoringContext(candidates);
    const scored = candidates.map((seat) => {
      const { score, reasons } = scoreSeat(seat, preferences, context);
      return { seat, score, reasons };
    });

    return scored.sort((a, b) => b.score - a.score || a.seat.row - b.seat.row).slice(0, limit);
  }

  /**
   * Finds groups of adjacent, available seats (same row, consecutive
   * columns) big enough to seat a party together, ranked by average fit.
   */
  recommendForGroup(preferences: UserPreferences, options: RecommendOptions = {}): GroupRecommendation[] {
    const groupSize = preferences.groupSize ?? 1;
    if (groupSize <= 1) {
      return this.recommend(preferences, options).map((s) => ({
        seats: [s.seat],
        score: s.score,
        reasons: s.reasons,
      }));
    }

    const limit = options.limit ?? 5;
    const candidates = this.candidateSeats(preferences);
    if (candidates.length === 0) return [];

    const context = buildScoringContext(candidates);
    const byRow = new Map<number, Seat[]>();
    for (const seat of candidates) {
      const list = byRow.get(seat.row) ?? [];
      list.push(seat);
      byRow.set(seat.row, list);
    }

    const groups: GroupRecommendation[] = [];
    for (const seats of byRow.values()) {
      seats.sort((a, b) => a.column.localeCompare(b.column));
      for (let i = 0; i + groupSize <= seats.length; i++) {
        const window = seats.slice(i, i + groupSize);
        if (!areConsecutiveColumns(window)) continue;

        const scoredSeats = window.map((seat) => scoreSeat(seat, preferences, context));
        const avgScore = scoredSeats.reduce((sum, s) => sum + s.score, 0) / scoredSeats.length;
        const reasons = [
          `${window.length} adjacent seats together in row ${window[0].row} (${window.map((s) => s.column).join(", ")})`,
          ...new Set(scoredSeats.flatMap((s) => s.reasons)),
        ];

        groups.push({
          seats: window,
          score: Math.round(avgScore * 100) / 100,
          reasons,
        });
      }
    }

    return groups.sort((a, b) => b.score - a.score || a.seats[0].row - b.seats[0].row).slice(0, limit);
  }
}

function areConsecutiveColumns(seats: Seat[]): boolean {
  const codes = seats.map((s) => s.column.charCodeAt(0)).sort((a, b) => a - b);
  for (let i = 1; i < codes.length; i++) {
    if (codes[i] !== codes[i - 1] + 1) return false;
  }
  return true;
}
