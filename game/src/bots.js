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

export const DEFAULT_V2_TUNING = Object.freeze({
  marginFloor: 2,
  scarcitySlope: 0.42,
  ceilingShade: 0.88,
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

function seededOrderRng(state, salt) {
  const seatBit = state.seat === 'A' ? 101 : 211;
  const mixed = (state.seed ^ Math.imul(state.legIndex, 7919) ^ Math.imul(state.orderIndex, 104729) ^ seatBit ^ salt) >>> 0;
  return createSeededPrng(mixed);
}

/** Reads ONLY public completed orders to infer opponent spend and winning clearing ratios. */
function observePublicRival(state) {
  let oppSpent = 0;
  let ewmaRatio = 0.68;
  let oppWins = 0;
  for (const h of state.history) {
    if (h.winningSeat !== null && h.winningSeat !== state.seat) {
      oppSpent += h.orderSize;
      if (h.priceCeiling > h.cost) {
        const obs = (h.winningBid - h.cost) / (h.priceCeiling - h.cost);
        ewmaRatio = oppWins === 0 ? obs : ewmaRatio * 0.55 + obs * 0.45;
        oppWins += 1;
      }
    }
  }
  return { oppSpent, oppCapEst: Math.max(0, 24 - oppSpent), oppEwma: ewmaRatio, oppWins };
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
 * Adaptiv: online deterministic opponent-shading learner using ONLY public state.history.
 * Tracks EWMA of rival winning bid ratios and rival inferred remaining capacity.
 */
export const ADAPTIV_BOT = Object.freeze({
  id: 'adaptiv',
  name: 'Adaptiv',
  version: '1.0',
  tag: 'Learner',
  color: '#7C3AED',
  description: 'Online opponent-shading learner using EWMA of public clearing ratios.',
  decideBid(state) {
    if (!canAfford(state)) return null;
    const spread = state.priceCeiling - state.cost;
    const unitYield = spread / state.orderSize;
    const ordersLeft = Math.max(1, state.totalOrders - state.orderIndex + 1);
    const cap = state.ownCapacityRemaining;
    const { oppCapEst, oppEwma, oppWins } = observePublicRival(state);

    if (oppCapEst < state.orderSize) {
      return clampValidBid(state.priceCeiling, state);
    }

    const yieldGate = ordersLeft > 15 ? 2.1 : ordersLeft > 7 ? 1.4 : 0.7;
    if (unitYield < yieldGate && cap <= 20) return null;

    let shadeRatio;
    if (oppWins >= 2 && oppEwma >= 0.58) {
      shadeRatio = Math.max(0.56, oppEwma - 0.06);
    } else if (oppWins >= 2 && oppEwma < 0.36) {
      // Hold premium margin against volume sprinters instead of racing to cost+1.
      shadeRatio = unitYield >= 3.5 ? 0.86 : 0.92;
    } else {
      shadeRatio = 0.68 + (1 - cap / 24) * 0.14;
    }

    if (oppCapEst <= 7 && ordersLeft >= 4) shadeRatio = Math.max(shadeRatio, 0.93);
    if (state.seat === 'A' && oppWins >= 1 && spread >= 6 && shadeRatio > 0.62) {
      // Seat A wins ties, so shade slightly firmer only when rival bids high.
      shadeRatio = Math.min(0.95, shadeRatio + 0.02);
    }
    return clampValidBid(state.cost + Math.round(spread * shadeRatio), state);
  },
});

/** Tunable Taktik v2 factory driving both default comparison and the What-If Tuning Lab. */
export function createTunedTaktikV2(params = DEFAULT_V2_TUNING) {
  const marginFloor = Math.max(0, Math.min(6, Number(params?.marginFloor ?? DEFAULT_V2_TUNING.marginFloor)));
  const scarcitySlope = Math.max(0, Math.min(1, Number(params?.scarcitySlope ?? DEFAULT_V2_TUNING.scarcitySlope)));
  const ceilingShade = Math.max(0.4, Math.min(1, Number(params?.ceilingShade ?? DEFAULT_V2_TUNING.ceilingShade)));

  return Object.freeze({
    id: 'taktik-v2',
    name: 'Taktik v2',
    version: '2.0',
    tag: 'Yield v2',
    color: '#B45309',
    tuning: Object.freeze({ marginFloor, scarcitySlope, ceilingShade }),
    description: `Capacity-economics v2 (floor ${marginFloor.toFixed(1)}, slope ${scarcitySlope.toFixed(2)}, shade ${Math.round(ceilingShade * 100)}%).`,
    decideBid(state) {
      if (!canAfford(state)) return null;
      const spread = state.priceCeiling - state.cost;
      const unitYield = spread / state.orderSize;
      const ordersLeft = Math.max(1, state.totalOrders - state.orderIndex + 1);
      const cap = state.ownCapacityRemaining;
      const { oppCapEst } = observePublicRival(state);

      if (oppCapEst < state.orderSize) {
        return clampValidBid(state.priceCeiling, state);
      }

      const scale = Math.max(0, marginFloor / 2);
      const yieldFloor = (ordersLeft > 14 ? 2.6 : ordersLeft > 7 ? 1.8 : 0.8) * scale;
      if (unitYield < yieldFloor && cap <= 18) {
        return null;
      }

      const oppWins = state.history.filter(
        (h) => h.winningSeat !== null && h.winningSeat !== state.seat && h.priceCeiling > h.cost,
      );
      const recent = oppWins.slice(-4);
      let oppAvgRatio = 0.72;
      if (recent.length > 0) {
        let sum = 0;
        for (const h of recent) {
          sum += (h.winningBid - h.cost) / Math.max(1, h.priceCeiling - h.cost);
        }
        oppAvgRatio = sum / recent.length;
      }

      let targetRatio;
      if (oppAvgRatio >= 0.62) {
        const undercut = 0.08 + (scarcitySlope - 0.42) * 0.25;
        targetRatio = Math.max(0.45, Math.min(0.96, oppAvgRatio - undercut));
      } else if (unitYield >= 4.0) {
        targetRatio = ceilingShade;
      } else {
        targetRatio = Math.min(0.98, ceilingShade + 0.06);
      }

      const drainBoost = Math.max(0, (1 - cap / 24) - 0.5) * (scarcitySlope - 0.42) * 0.4;
      targetRatio = Math.max(0.35, Math.min(1.0, targetRatio + drainBoost));

      if (oppCapEst <= 6 && ordersLeft >= 5) {
        targetRatio = Math.max(targetRatio, 0.95);
      }
      if (cap <= 5 && ordersLeft >= 6 && unitYield < 3.5 * Math.max(0.5, scale)) {
        return null;
      }

      return clampValidBid(state.cost + Math.round(spread * targetRatio), state);
    },
  });
}

export const TAKTIK_V2_BOT = createTunedTaktikV2(DEFAULT_V2_TUNING);

/** Zufall-fix: deterministic seeded PRNG bot (reproducible per seed/order/seat). */
export const ZUFALL_FIX_BOT = Object.freeze({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: '1.0',
  tag: 'Seeded PRNG',
  color: '#475569',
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
  ADAPTIV_BOT,
  ZUFALL_FIX_BOT,
]);

export const ALL_BOTS = Object.freeze([
  SPRINT_BOT,
  MARGE_BOT,
  TAKTIK_V1_BOT,
  TAKTIK_V2_BOT,
  ADAPTIV_BOT,
  ZUFALL_FIX_BOT,
]);

export function getBotById(id) {
  return ALL_BOTS.find((b) => b.id === id) || TAKTIK_V1_BOT;
}
