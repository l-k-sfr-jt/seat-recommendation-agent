#!/usr/bin/env node
import * as readline from "node:readline/promises";
import type { ModelMessage } from "ai";
import { createSeatChatAgent } from "./chatAgent.js";
import { generateSeatMap } from "./seatMap.js";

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

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("Set ANTHROPIC_API_KEY to chat with the agent (see .env.example).");
    process.exitCode = 1;
    return;
  }

  const agent = createSeatChatAgent({ seatMap: demoSeatMap() });
  const messages: ModelMessage[] = [];
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('Seat recommendation chat. Type your request, or "exit" to quit.\n');

  for (;;) {
    const input = await rl.question("You: ");
    if (input.trim().toLowerCase() === "exit") break;

    messages.push({ role: "user", content: input });
    const result = await agent.respond(messages);
    messages.push(...result.response.messages);

    console.log(`\nAgent: ${result.text}\n`);
  }

  rl.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
