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

## 5 Built-in Deterministic Bots (`game/src/bots.js`)

- **`Sprint` (Volume):** aggressive bidder near `cost + 1` to win early order volume.
- **`Marge` (Margin):** protects unit margin near `75%` of the ceiling spread; skips thin orders.
- **`Taktik v1` (Adaptive):** scales bid ratio dynamically by remaining capacity and orders left.
- **`Adaptiv` (Learner):** online deterministic opponent-shading learner using an EWMA of **public** completed-order clearing ratios (`state.history` only — zero hidden opponent bids, zero `Math.random()`).
- **`Zufall-fix` (Seeded PRNG):** fully reproducible Mulberry32 bidder keyed by seed, leg, order index, and seat.
- Plus **`Taktik v2` (Yield v2):** tunable capacity-economics upgrade (`createTunedTaktikV2`) evaluated against `Sprint`, `Marge`, and `Zufall-fix` in Version Comparison.

## Built-in Screens (Round 2)

1. **Arena (Live Duel):** Bot A/B & seed selectors, Play/Pause/Step Back/Step Forward, Leg 1 / Leg 2 (Swap) toggle, huge `52px` Seed & Log Hash strip, dual-leg 60-order cumulative chart with exact active step cursor & `SEAT SWAP · 24c RESET` divider, proportional **Seat-Swap Leg 1 / Leg 2 Balance Pill**, and 10-row live order ledger.
2. **Replay + Counterfactual Bid Lab:** Reopen any duel from its seed, step through the 30-order strip, inspect *Why Won / Lost*, **override either seat's bid on any order (`−1`, `+1`, `PASS`, `Reset`) via `simulateCounterfactual(...)`** to watch downstream capacity cascades and flipped orders without mutating the actual duel, plus huge Seed & Log Hash and Developer API quick-bar (`Export JSON`, `Import JSON`, `FNV-64` hash verification).
3. **Leaderboard + Seat-Swap Diagnostics:** Full 5-bot round-robin (`Adaptiv`, `Marge`, `Taktik v1`, `Zufall-fix`, `Sprint`) across seeds `[4092, 7183, 9521]` (**30 two-leg duels, 60 legs, 1,800 orders**), 5×5 clickable pairwise matrix, live **Seat-Swap Fairness & Tie-Break Diagnostics** (Seat A vs Seat B leg wins, `TIE→A`, unfilled orders, league hash), and **`Export CSV` / `Export JSON`**.
4. **Version Comparison + What-If V2 Tuning Lab:** Runs `Taktik v1` vs `Taktik v2` against the exact same 3 opponents (`Sprint`, `Marge`, `Zufall-fix`) on identical seeds `[4092, 7183, 9521]`, with live **`Margin Floor`, `Scarcity Slope`, and `Ceiling Shade` sliders** + `Default` / `Aggressive` / `Margin-Lock` presets, grouped bar chart, **`REASON` badge column** (`CAP SAVED`, `OUTBID`, `TIE→A`, `MARGIN+`, `PASSED`), and **`Export CSV Diff`**.
5. **Developer Page:** Documents `decideBid(state) => integer | null`, safe parameterized bot sandbox (zero `eval`), JSON export/import with FNV-64 hash verification, and CSV report downloads (`exportLeaderboardCSV`, `exportComparisonCSV`).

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
- `game/src/engine.js` — `SEALED_BID_RULES`, `createSeededPrng`, `generateOrders`, `validateBid`, `resolveOrder`, `runLeg`, `runDuel`, `simulateCounterfactual`, `hashDuelLog`
- `game/src/bots.js` — `BOT_INTERFACE`, `DEFAULT_V2_TUNING`, `SPRINT_BOT`, `MARGE_BOT`, `TAKTIK_V1_BOT`, `TAKTIK_V2_BOT`, `ADAPTIV_BOT`, `ZUFALL_FIX_BOT`, `createTunedTaktikV2`, `createCustomParamBot`
- `game/src/league.js` — `runRoundRobinLeaderboard` (with `seatSwapStats`), `compareBotVersions` (with `reasonTag`)
- `game/src/logIO.js` — `exportDuelLogJSON`, `exportLeaderboardCSV`, `exportComparisonCSV`, `importDuelLogJSON`, `verifyDuelLogHash`
- `game/src/charts.js` — DPR-aware offline HTML5 `<canvas>` charts
- `game/src/ui.js` — pure HTML renderers for all 5 functional screens
- `game/src/app.js` — app controller (also re-exports bot & I/O helpers)
- `game/src/styles.css` — Swiss Precision Lab cream/charcoal editorial stylesheet

## License

MIT License — see [LICENSE](./LICENSE). No third-party runtime libraries are used.
