import { generateText, stepCountIs } from "ai";
import type { LanguageModel, ModelMessage } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { buildSeatTools, type SeatTools } from "./tools.js";
import type { SeatMap } from "./types.js";

const SYSTEM_PROMPT = `You are a seat recommendation assistant for a specific seat map.

Rules you must follow:
1. If the traveler's request is ambiguous, ask about the preferences that matter most (window/aisle, front/back, legroom, budget, traveling as a group). Don't interrogate them - use sensible defaults for anything they don't express an opinion on.
2. Never invent seat numbers, prices, or availability. Only reference seats returned by the recommendSeats or recommendSeatGroups tools.
3. Before presenting ANY seat(s) as your final recommendation, call verifySeats on exactly those seat IDs with the same preferences. If it reports issues, do not present those seats - call recommendSeats/recommendSeatGroups again and re-verify. Never skip this step.
4. Keep your final answer concise: the recommended seat(s) and a one-line reason each, grounded in the tool output.`;

export interface CreateSeatChatAgentOptions {
  seatMap: SeatMap;
  /** Defaults to an Anthropic model; pass any AI SDK LanguageModel (or a mock) to override. */
  model?: LanguageModel;
  /** Caps how many tool-call/response round trips a single turn can take. Default 8. */
  maxSteps?: number;
}

/**
 * Wires the seat-search/verification tools up to an LLM via generateText's
 * built-in multi-step tool-calling loop: the model can call recommendSeats /
 * recommendSeatGroups, then must call verifySeats before its final answer,
 * and can loop back to search again if verification fails - up to maxSteps.
 */
export function createSeatChatAgent(options: CreateSeatChatAgentOptions) {
  const tools: SeatTools = buildSeatTools(options.seatMap);
  const model: LanguageModel = options.model ?? anthropic(process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5");
  const maxSteps = options.maxSteps ?? 8;

  function respond(messages: ModelMessage[]) {
    return generateText({
      model,
      system: SYSTEM_PROMPT,
      messages,
      tools,
      stopWhen: stepCountIs(maxSteps),
    });
  }

  return { tools, respond };
}
