import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { createSeatChatAgent } from "../src/chatAgent.js";
import { generateSeatMap } from "../src/seatMap.js";

function buildTestSeatMap() {
  return generateSeatMap({
    id: "test-flight",
    rows: 10,
    columns: ["A", "B", "C", "D", "E", "F"],
    windowColumns: ["A", "F"],
    aisleColumns: ["C", "D"],
    basePrice: 50,
    unavailableSeatIds: ["3A"],
  });
}

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};

function toolCallResult(toolCallId: string, toolName: string, input: unknown): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) }],
    finishReason: { unified: "tool-calls", raw: "tool_use" },
    usage,
  };
}

function textResult(text: string): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: "end_turn" },
    usage,
  };
}

describe("createSeatChatAgent (mocked model)", () => {
  it("runs the search -> verify loop, self-corrects on a bad pick, and only presents a verified seat", async () => {
    // Simulates a model that: searches, then proposes an invalid seat first
    // (as if hallucinating/reusing a stale seat ID), sees verification fail,
    // then verifies a genuinely valid seat before answering.
    const model = new MockLanguageModelV4({
      doGenerate: [
        toolCallResult("call-1", "recommendSeats", { preferences: { seatType: "window" }, limit: 3 }),
        toolCallResult("call-2", "verifySeats", { seatIds: ["3A"], preferences: { seatType: "window" } }),
        toolCallResult("call-3", "verifySeats", { seatIds: ["1A"], preferences: { seatType: "window" } }),
        textResult("I recommend seat 1A - a window seat that passed verification."),
      ],
    });

    const agent = createSeatChatAgent({ seatMap: buildTestSeatMap(), model, maxSteps: 8 });
    const result = await agent.respond([{ role: "user", content: "I'd like a window seat" }]);

    expect(result.text).toContain("1A");

    const toolCalls = result.steps.flatMap((s) => s.toolCalls);
    expect(toolCalls.map((c) => c.toolName)).toEqual(["recommendSeats", "verifySeats", "verifySeats"]);

    const toolResults = result.steps.flatMap((s) => s.toolResults);
    const verifyResults = toolResults.filter((r) => r.toolName === "verifySeats");
    expect(verifyResults[0].output).toMatchObject({ valid: false });
    expect(verifyResults[1].output).toMatchObject({ valid: true });
  });

  it("passes the configured tools to the model on every call", async () => {
    const model = new MockLanguageModelV4({ doGenerate: [textResult("no seats needed")] });
    const agent = createSeatChatAgent({ seatMap: buildTestSeatMap(), model });
    await agent.respond([{ role: "user", content: "never mind" }]);

    const call = model.doGenerateCalls[0] as LanguageModelV4CallOptions;
    const toolNames = call.tools?.map((t) => ("name" in t ? t.name : undefined));
    expect(toolNames).toEqual(expect.arrayContaining(["recommendSeats", "recommendSeatGroups", "verifySeats"]));
  });
});
