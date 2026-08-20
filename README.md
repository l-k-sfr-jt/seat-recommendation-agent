# seat-recommendation-agent

A small TypeScript agent that recommends seats from a seat map based on a
user's stated preferences. Built for airline-style seat maps (rows +
column letters) but the model generalizes to any grid of bookable seats
(theaters, trains, stadiums).

## How it works

1. **Hard filters** narrow the seat map down to seats that can actually be
   booked: `available`, within `maxPrice`, matching `cabinClass`, and
   `wheelchairAccessible` if required.
2. **Scoring** ranks the remaining candidates. Each preference the user
   actually expresses (window/aisle, front/back of cabin, extra legroom,
   near/avoid exit row, avoid middle seat, avoid restroom/galley, price)
   becomes a weighted axis from 0-1; the weighted average becomes a 0-100
   score. Preferences left unset don't affect the score, so results stay
   comparable across different preference sets. Price is always a light
   tiebreaker, and takes on full weight once the user sets `maxPrice`.
3. **Reasons** are returned alongside every score, e.g. `"A is a window
   seat as requested"`, so the recommendation is explainable, not a black
   box.
4. **Group recommendations** find contiguous blocks of available seats in
   the same row (sized to `groupSize`) and rank them by the average score
   of the seats in the block, so a family/party is kept together.

## Usage

```ts
import { SeatRecommendationAgent, generateSeatMap } from "seat-recommendation-agent";

const seatMap = generateSeatMap({
  id: "flight-101",
  rows: 20,
  columns: ["A", "B", "C", "D", "E", "F"],
  windowColumns: ["A", "F"],
  aisleColumns: ["C", "D"],
  exitRows: [12, 13],
  extraLegroomRows: [1, 12, 13],
});

const agent = new SeatRecommendationAgent(seatMap);

// Individual recommendation
const top5 = agent.recommend({
  seatType: "window",
  cabinPosition: "front",
  extraLegroom: true,
  maxPrice: 90,
});

// Group recommendation (e.g. a family of 3 who want to sit together)
const groupOptions = agent.recommendForGroup({
  groupSize: 3,
  avoidMiddleSeat: false,
  maxPrice: 70,
});
```

Or bring your own seat map instead of `generateSeatMap` — anything
matching the `Seat`/`SeatMap` shape in `src/types.ts` works.

### Preferences

| Field                  | Type                                  | Effect |
|-------------------------|----------------------------------------|--------|
| `seatType`              | `"window" \| "aisle" \| "middle"`      | Prefer a column type |
| `cabinPosition`         | `"front" \| "middle" \| "back"`        | Prefer where in the cabin |
| `cabinClass`            | `"economy" \| "premium-economy" \| "business" \| "first"` | Hard filter |
| `extraLegroom`          | `boolean`                              | Prefer extra-legroom seats |
| `nearExit`               | `boolean`                              | Prefer exit-row seats |
| `avoidExitRow`           | `boolean`                              | Penalize exit-row seats |
| `wheelchairAccessible`   | `boolean`                              | Hard filter |
| `avoidMiddleSeat`        | `boolean`                              | Penalize middle seats |
| `avoidRestroom`          | `boolean`                              | Penalize restroom-adjacent seats |
| `avoidGalley`            | `boolean`                              | Penalize galley-adjacent seats |
| `maxPrice`               | `number`                               | Hard filter + activates full-weight price scoring |
| `groupSize`              | `number`                               | Number of seats needed together (`recommendForGroup`) |
| `weights`                | `Partial<ScoringWeights>`              | Override the default importance of any axis (0 disables it) |

## Chat agent (tools + verification loop)

On top of the deterministic `SeatRecommendationAgent` there's an LLM-facing
layer (built on the [Vercel AI SDK](https://ai-sdk.dev), Anthropic provider)
that lets a model handle free-form conversation while staying grounded in
real seat data:

- **`buildSeatTools(seatMap)`** (`src/tools.ts`) exposes three tools to the
  model: `recommendSeats`, `recommendSeatGroups`, and `verifySeats`. The
  model can only learn about seats by calling these - it has no other way
  to "see" the seat map.
- **`verifySeatSelection`** (`src/verify.ts`) is the guardrail: given the
  exact seat ID(s) the model is about to present, it independently re-runs
  the same hard-constraint filtering used for candidate search (existence,
  availability, budget, cabin class, accessibility, group adjacency) and
  reports pass/fail with specific issues. It doesn't trust anything the
  model claims about its own pick.
- **`createSeatChatAgent(seatMap)`** (`src/chatAgent.ts`) wires this up via
  `generateText`'s multi-step tool-calling loop (`stopWhen: stepCountIs(n)`)
  and a system prompt that requires calling `verifySeats` on the final
  seat(s) before answering - if verification fails, the model must search
  again rather than presenting an unverified seat. `tests/chatAgent.test.ts`
  exercises this end-to-end against a mocked model: search → an invalid
  pick gets caught by `verifySeats` → the model self-corrects → a verified
  seat is presented.

```ts
import { createSeatChatAgent, generateSeatMap } from "seat-recommendation-agent";

const agent = createSeatChatAgent({ seatMap: generateSeatMap({ /* ... */ }) });
const result = await agent.respond([{ role: "user", content: "aisle seat near the front, budget $80" }]);
console.log(result.text);
```

Run `npm run chat` for an interactive terminal chat against the demo seat
map (requires `ANTHROPIC_API_KEY`; copy `.env.example` to `.env` and set it,
or export it directly). The programmatic tools/verification logic itself is
fully unit-tested without needing an API key.

## Development

```bash
npm install
npm run build     # type-check + emit to dist/
npm test          # run the vitest suite
npm run dev        # run the CLI demo against a generated seat map
```

## Project layout

```
src/
  types.ts       Seat, SeatMap, UserPreferences, and scoring result types
  scoring.ts     Per-seat scoring against a set of preferences
  agent.ts       SeatRecommendationAgent: filtering + ranking + grouping
  seatMap.ts     generateSeatMap() helper for building test/demo seat maps
  verify.ts      Deterministic re-check of proposed seat IDs (the guardrail)
  tools.ts       AI SDK tools (recommendSeats/recommendSeatGroups/verifySeats)
  chatAgent.ts   LLM tool-calling + verification loop (generateText)
  cli.ts         Runnable demo of the deterministic agent
  chat-cli.ts    Interactive terminal chat against the LLM agent
tests/
  agent.test.ts       Scoring/filtering/grouping behavior
  tools.test.ts       Tool wrappers + verification logic, no network needed
  chatAgent.test.ts   Full tool-call + verification loop against a mocked model
```
