/**
 * BotArena Deterministic Reference Bots & Public Bot Interface.
 * Zero Math.random(). Every bot implements decideBid(state) -> integer | null.
 */

import { createSeededPrng } from './engine.js';

export const BOT_INTERFACE = Object.freeze({
  signature: '(state) => integer | null',
  visibleFields: [
    'orderIndex (1..30)',
    'totalOrders (30)',
    'orderSize (1..5)',
    'priceCeiling (8..28)',
    'cost (3 * orderSize)',
    'ownCapacityRemaining (0..24)',
    'seat ("A" | "B")',
    'legIndex (1 | 2)',
    'seed (uint32)',
    'history (public completed orders)',
  ],
  returnContract: 'Integer bid with cost < bid <= priceCeiling and ownCapacityRemaining >= orderSize, or null to pass.',
});

function canAfford(state) {
  return state.ownCapacityRemaining >= state.orderSize && state.priceCeiling > state.cost;
}

function clampValidBid(rawBid, state) {
  const minBid = state.cost + 1;
  const maxBid = state.priceCeiling;
  if (minBid > maxBid) return null;
  return Math.max(minBid, Math.min(maxBid, Math.round(rawBid)));
}

/** Deterministic PRNG derived solely from public state (seed, leg, orderIndex, seat). */
function seededOrderRng(state, salt) {
  const seatBit = state.seat === 'A' ? 101 : 211;
  const mixed = (state.seed ^ Math.imul(state.legIndex, 7919) ^ Math.imul(state.orderIndex, 104729) ^ seatBit ^ salt) >>> 0;
  return createSeededPrng(mixed);
}

/** Sprint: aggressive volume bidder that bids close to cost+1 to capture orders early. */
export const SPRINT_BOT = Object.freeze({
  id: 'sprint',
  name: 'Sprint',
  version: '1.0',
  tag: 'Volume',
  color: '#D9381E',
  description: 'Bids aggressively near cost+1 to win maximum order volume early.',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const headroom = state.priceCeiling - state.cost;
    const bump = headroom >= 8 ? 2 : 1;
    return clampValidBid(state.cost + bump, state);
  },
});

/** Marge: margin-focused bidder targeting a high share of the available ceiling spread. */
export const MARGE_BOT = Object.freeze({
  id: 'marge',
  name: 'Marge',
  version: '1.0',
  tag: 'Margin',
  color: '#0F766E',
  description: 'Protects unit profit by bidding near 75% of the ceiling spread; skips thin margins.',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const spread = state.priceCeiling - state.cost;
    if (spread < 3 && state.orderIndex < 24) return null;
    const target = state.cost + Math.ceil(spread * 0.75);
    return clampValidBid(target, state);
  },
});

/** Taktik v1: baseline adaptive bot scaling aggressiveness with remaining capacity and orders left. */
export const TAKTIK_V1_BOT = Object.freeze({
  id: 'taktik-v1',
  name: 'Taktik v1',
  version: '1.0',
  tag: 'Adaptive',
  color: '#1D4ED8',
  description: 'Adapts bid ratio by remaining capacity vs remaining order count.',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const spread = state.priceCeiling - state.cost;
    const ordersLeft = Math.max(1, state.totalOrders - state.orderIndex + 1);
    const capRatio = state.ownCapacityRemaining / 24;
    const urgency = 1 - ordersLeft / state.totalOrders;
    let ratio = 0.56 - urgency * 0.24 + (1 - capRatio) * 0.22;
    ratio = Math.max(0.24, Math.min(0.84, ratio));
    return clampValidBid(state.cost + Math.round(spread * ratio), state);
  },
});

/**
 * Taktik v2: upgraded capacity-economics bidder that values the 24-unit budget carefully.
 * Lets aggressive rivals burn capacity on thin spreads, tracks inferred opponent spend
 * strictly from public history, and captures high-ceiling orders at premium margin.
 */
export const TAKTIK_V2_BOT = Object.freeze({
  id: 'taktik-v2',
  name: 'Taktik v2',
  version: '2.0',
  tag: 'Yield v2',
  color: '#B45309',
  description: 'Protects scarce capacity for high-yield orders and prices up as rival capacity drains.',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const spread = state.priceCeiling - state.cost;
    const unitYield = spread / state.orderSize;
    const ordersLeft = Math.max(1, state.totalOrders - state.orderIndex + 1);
    const cap = state.ownCapacityRemaining;

    // Infer rival capacity spent strictly from public past outcomes (no hidden state).
    let oppSpent = 0;
    for (const h of state.history) {
      if (h.winningSeat !== null && h.winningSeat !== state.seat) {
        oppSpent += h.orderSize;
      }
    }
    const oppCapEst = Math.max(0, 24 - oppSpent);

    // If rival appears exhausted on this order size, extract full ceiling margin!
    if (oppCapEst < state.orderSize) {
      return clampValidBid(state.priceCeiling, state);
    }

    // Reserve capacity early for lucrative profit-per-unit orders.
    const yieldFloor = ordersLeft > 14 ? 2.6 : ordersLeft > 7 ? 1.8 : 0.8;
    if (unitYield < yieldFloor && cap <= 18) {
      return null;
    }

    // Estimate rival clearing pace from public history to undercut only when high-margin.
    const oppWins = state.history.filter((h) => h.winningSeat !== null && h.winningSeat !== state.seat && h.priceCeiling > h.cost);
    const recent = oppWins.slice(-4);
    let oppAvgRatio = 0.72;
    if (recent.length > 0) {
      let sum = 0;
      for (const h of recent) {
        sum += (h.winningBid - h.cost) / Math.max(1, h.priceCeiling - h.cost);
      }
      oppAvgRatio = sum / recent.length;
    }

    // Against high-margin rivals, undercut lightly on big yields; against sprinters, hold high margin.
    let targetRatio;
    if (oppAvgRatio >= 0.62) {
      targetRatio = Math.max(0.58, oppAvgRatio - 0.08);
    } else if (unitYield >= 4.0) {
      targetRatio = 0.88;
    } else {
      targetRatio = 0.94;
    }

    if (oppCapEst <= 6 && ordersLeft >= 5) {
      targetRatio = Math.max(targetRatio, 0.95);
    }
    if (cap <= 5 && ordersLeft >= 6 && unitYield < 3.5) {
      return null;
    }

    return clampValidBid(state.cost + Math.round(spread * targetRatio), state);
  },
});

/** Zufall-fix: deterministic seeded PRNG bot (reproducible per seed/order/seat). */
export const ZUFALL_FIX_BOT = Object.freeze({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: '1.0',
  tag: 'Seeded PRNG',
  color: '#6D28D9',
  description: 'Deterministic seeded pseudo-random bidder (zero Math.random()).',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const rng = seededOrderRng(state, 0x51a7);
    const passRoll = rng();
    if (passRoll < 0.12) return null;
    const spread = state.priceCeiling - state.cost;
    const ratio = 0.15 + rng() * 0.75;
    return clampValidBid(state.cost + Math.round(spread * ratio), state);
  },
});

/** Safe parameterized custom bot factory (NO eval / NO new Function). */
export function createCustomParamBot({ name = 'Custom', ratio = 0.45, minSpread = 2, minUnitYield = 1.0 } = {}) {
  const safeRatio = Math.max(0.05, Math.min(0.95, Number(ratio) || 0.45));
  const safeMinSpread = Math.max(1, Math.min(20, Math.round(Number(minSpread) || 1)));
  const safeMinYield = Math.max(0, Math.min(10, Number(minUnitYield) || 0));
  return Object.freeze({
    id: 'custom-param',
    name: String(name || 'Custom').slice(0, 18),
    version: 'custom',
    tag: 'Sandbox',
    color: '#334155',
    description: `Parameterized safe bot (ratio ${Math.round(safeRatio * 100)}%, min spread ${safeMinSpread}, min yield ${safeMinYield.toFixed(1)}).`,
    decideBid(state) {
      if (!canAfford(state)) return null;
      const spread = state.priceCeiling - state.cost;
      if (spread < safeMinSpread) return null;
      if (spread / state.orderSize < safeMinYield) return null;
      return clampValidBid(state.cost + Math.round(spread * safeRatio), state);
    },
  });
}

export const BUILT_IN_BOTS = Object.freeze([
  SPRINT_BOT,
  MARGE_BOT,
  TAKTIK_V1_BOT,
  ZUFALL_FIX_BOT,
]);

export const ALL_BOTS = Object.freeze([
  SPRINT_BOT,
  MARGE_BOT,
  TAKTIK_V1_BOT,
  TAKTIK_V2_BOT,
  ZUFALL_FIX_BOT,
]);

export function getBotById(id) {
  return ALL_BOTS.find((b) => b.id === id) || TAKTIK_V1_BOT;
}
