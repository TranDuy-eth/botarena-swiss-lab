[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/TranDuy-eth/botarena-swiss-lab/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/TranDuy-eth/botarena-swiss-lab/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena — Swiss Precision Telemetry Lab

A complete, offline, zero-dependency, replayable duel arena for autonomous sealed-bid delivery-order bots. Runs directly from static ES modules in desktop Chrome with **zero network requests**, **zero external fonts**, and **zero `eval` / `new Function`**.

## How to Open

Because modern browsers restrict ES module imports over `file://`, serve `game/` with any static HTTP server:

```bash
# Option 1 — Included Node 22 server (stdlib only)
node serve.ts
# Open http://127.0.0.1:8080

# Option 2 — Python static server
python3 -m http.server 8080 --directory game
```

To build the make.fun dossier:

```bash
MAKEFUN_OUTPUT_DIR=./out node main.ts
```

## Exact Rules (Sealed-Bid Delivery Orders)

- **30 orders per leg:** integer `size` in `[1, 5]`, integer `ceiling` in `[8, 28]`, `cost = 3 * size`.
- **24 capacity units** per bot, reset fresh at the start of **both** legs.
- **Bid validity:** integer `bid` strictly above cost (`bid > 3 * size`), at or below ceiling (`bid <= ceiling`), and `ownCapacityRemaining >= size`. Invalid or unprofitable orders go to **nobody**.
- **Resolution:** lowest valid bid wins; equal valid bids go to **Seat A** (fixed and explicitly labeled across all screens).
- **Accounting:** winner spends `size` capacity and earns `bid - 3 * size` points.
- **Seat-swap symmetry:** Leg 1 (`Bot A = Seat A, Bot B = Seat B`) and Leg 2 (`Bot B = Seat A, Bot A = Seat B`) replay the exact same 30 orders with 24 capacity reset on both bots. Higher 2-leg total wins; equal totals draw.

## Built-in Screens

1. **Arena (Live Duel):** Bot A/B & seed selectors, Play/Pause/Step Back/Step Forward, Leg 1 / Leg 2 (Swap) toggle, huge `54px` Seed & Log Hash strip, dual-leg 60-order cumulative chart with `SEAT SWAP · 24c RESET` divider, and live order ledger.
2. **Replay:** Reopen any duel from its seed, step through every order with timeline scrubber, explicit *Why Won / Lost* forensic breakdown, huge `54px` Seed & Log Hash, and Developer API quick-bar (`Export JSON`, `Import JSON`, `FNV-64` hash verification).
3. **Leaderboard:** Multi-seed round-robin of all 4 built-in bots (`Sprint`, `Marge`, `Taktik v1`, `Zufall-fix`) across seeds `[4092, 7183, 9521]` (**18 full 2-leg seat-swapped duels**), reporting `W–D–L`, League Points (`3W + 1D`), Avg Score, Total Score, Differential, and clickable aggregate pairwise matrix.
4. **Version Comparison:** Runs `Taktik v1` vs `Taktik v2` against the exact same 3 opponents (`Sprint`, `Marge`, `Zufall-fix`) on identical seeds `[4092, 7183, 9521]`, showing score delta, win delta, grouped opponent bar chart, and the exact list of changed orders.
5. **Developer Page:** Documents `decideBid(state) => integer | null`, includes a safe parameterized bot sandbox (no `eval`), and provides full duel-log JSON download, copy, file upload, paste import, and deterministic FNV-64 hash verification.

## Bot Interface (`game/src/bots.js`)

Each bot implements `decideBid(state) => integer | null`:

```js
export const MY_BOT = Object.freeze({
  id: 'my-bot',
  name: 'MyBot',
  version: '1.0',
  tag: 'Custom',
  color: '#0F766E',
  description: 'Balances unit yield against remaining capacity.',
  decideBid(state) {
    // Visible state ONLY (never opponent current bid):
    // state.orderIndex (1..30), state.totalOrders (30)
    // state.orderSize (1..5), state.priceCeiling (8..28), state.cost (3 * size)
    // state.ownCapacityRemaining (0..24), state.seat ('A' | 'B')
    // state.legIndex (1 | 2), state.seed (uint32), state.history (public past outcomes)
    if (state.ownCapacityRemaining < state.orderSize) return null;
    if (state.priceCeiling <= state.cost) return null;
    return state.cost + Math.ceil((state.priceCeiling - state.cost) * 0.7);
  },
});
```

## How to Add a Bot

1. Define a deterministic bot object in `game/src/bots.js` (use `createSeededPrng` from `./engine.js` if randomness is needed — never `Math.random()`).
2. Add your bot to `ALL_BOTS` (and `BUILT_IN_BOTS` if it should appear in the round-robin leaderboard).
3. Reload the app — it automatically appears in Arena, Replay, Leaderboard, and Compare.

## Architecture

- `game/index.html` — static entry point (inline SVG favicon, zero external assets)
- `game/src/engine.js` — `SEALED_BID_RULES`, `createSeededPrng`, `generateOrders`, `validateBid`, `resolveOrder`, `runLeg`, `runDuel`, `hashDuelLog`
- `game/src/bots.js` — `BOT_INTERFACE`, `SPRINT_BOT`, `MARGE_BOT`, `TAKTIK_V1_BOT`, `TAKTIK_V2_BOT`, `ZUFALL_FIX_BOT`, `createCustomParamBot`
- `game/src/league.js` — `runRoundRobinLeaderboard`, `compareBotVersions`
- `game/src/logIO.js` — `exportDuelLogJSON`, `importDuelLogJSON`, `verifyDuelLogHash`
- `game/src/charts.js` — DPR-aware offline HTML5 `<canvas>` charts
- `game/src/ui.js` — pure HTML renderers for all 5 functional screens
- `game/src/app.js` — app controller (also re-exports `BOT_INTERFACE`, `exportDuelLogJSON`, `importDuelLogJSON`, `verifyDuelLogHash`)

## License

MIT License — see [LICENSE](./LICENSE). No third-party runtime libraries are used.
