import { tool } from "ai";
import { z } from "zod";
import { SeatRecommendationAgent } from "./agent.js";
import { verifySeatSelection } from "./verify.js";
import type { SeatMap, UserPreferences } from "./types.js";

const preferencesSchema = z.object({
  seatType: z.enum(["window", "aisle", "middle", "no-preference"]).optional(),
  cabinPosition: z.enum(["front", "middle", "back", "no-preference"]).optional(),
  cabinClass: z.enum(["economy", "premium-economy", "business", "first"]).optional(),
  extraLegroom: z.boolean().optional(),
  nearExit: z.boolean().optional(),
  avoidExitRow: z.boolean().optional(),
  wheelchairAccessible: z.boolean().optional(),
  avoidMiddleSeat: z.boolean().optional(),
  avoidRestroom: z.boolean().optional(),
  avoidGalley: z.boolean().optional(),
  maxPrice: z.number().optional(),
  groupSize: z.number().int().min(1).optional().describe("Seats needed together, if traveling as a group"),
});

/**
 * Builds the AI SDK tool set an LLM uses to search and validate seats
 * against a given seat map. `verifySeats` is the deterministic guardrail:
 * the model is instructed (see chatAgent.ts) to call it on every seat ID
 * it's about to present, so a hallucinated or stale seat gets caught
 * before it reaches the user instead of being trusted at face value.
 */
export function buildSeatTools(seatMap: SeatMap) {
  const agent = new SeatRecommendationAgent(seatMap);

  const recommendSeats = tool({
    description:
      "Find individual seats that best match the given preferences, ranked best first. Call this to get candidates before recommending anything to the user.",
    inputSchema: z.object({
      preferences: preferencesSchema,
      limit: z.number().int().min(1).max(10).optional().describe("How many ranked results to return (default 5)"),
    }),
    execute: async ({ preferences, limit }) => {
      const results = agent.recommend(preferences as UserPreferences, { limit });
      return {
        results: results.map((r) => ({
          seatId: r.seat.id,
          row: r.seat.row,
          column: r.seat.column,
          columnType: r.seat.columnType,
          price: r.seat.price,
          score: r.score,
          reasons: r.reasons,
        })),
      };
    },
  });

  const recommendSeatGroups = tool({
    description:
      "Find blocks of adjacent seats (same row, consecutive columns) for a party traveling together. Set preferences.groupSize to the party size.",
    inputSchema: z.object({
      preferences: preferencesSchema.extend({ groupSize: z.number().int().min(2) }),
      limit: z.number().int().min(1).max(10).optional(),
    }),
    execute: async ({ preferences, limit }) => {
      const results = agent.recommendForGroup(preferences as UserPreferences, { limit });
      return {
        results: results.map((r) => ({
          seatIds: r.seats.map((s) => s.id),
          row: r.seats[0]?.row,
          score: r.score,
          reasons: r.reasons,
        })),
      };
    },
  });

  const verifySeats = tool({
    description:
      "Verify specific seat IDs against the user's preferences before presenting them as a final recommendation. Always call this on the exact seat IDs you're about to tell the user about. If it reports issues, do not present those seats - search again instead.",
    inputSchema: z.object({
      seatIds: z.array(z.string()).min(1),
      preferences: preferencesSchema,
    }),
    execute: async ({ seatIds, preferences }) =>
      verifySeatSelection(seatMap, seatIds, preferences as UserPreferences),
  });

  return { recommendSeats, recommendSeatGroups, verifySeats };
}

export type SeatTools = ReturnType<typeof buildSeatTools>;
