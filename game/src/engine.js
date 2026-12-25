/**
 * BotArena Sealed-Bid Delivery Orders Engine (100% deterministic, zero dependencies).
 * Implements exact contest rules: 30 orders, size 1..5, ceiling 8..28,
 * 24 start capacity per bot per leg, cost = 3 * size, lowest valid bid wins,
 * fixed Seat A tie-break, 2-leg seat-swapped duels, and counterfactual replay.
 */

export const SEALED_BID_RULES = Object.freeze({
  version: '1.0',
  discipline: 'sealed-bid-delivery-orders',
  orderCount: 30,
  minSize: 1,
  maxSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  startCapacity: 24,
  costPerUnit: 3,
  tieBreak: 'SEAT_A',
  legsPerDuel: 2,
  leagueWinPoints: 3,
  leagueDrawPoints: 1,
  leagueLossPoints: 0,
});

export function normalizeSeed(seed) {
  const n = Number(seed);
  if (!Number.isFinite(n)) return 4092;
  return (Math.trunc(Math.abs(n)) >>> 0) || 1;
}

export function createSeededPrng(seed) {
  let state = normalizeSeed(seed);
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringPair(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + ((h2 << 6) >>> 0) + (h2 >>> 2);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const p1 = h1.toString(16).toUpperCase().padStart(8, '0');
  const p2 = h2.toString(16).toUpperCase().padStart(8, '0');
  return { shortHash: p1, fullHash: `${p1}${p2}` };
}

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** Generates the exact 30-order sequence for a seed. */
export function generateOrders(seed) {
  const rng = createSeededPrng(seed);
  const { orderCount, minSize, maxSize, minCeiling, maxCeiling, costPerUnit } = SEALED_BID_RULES;
  const sizeSpan = maxSize - minSize + 1;
  const ceilSpan = maxCeiling - minCeiling + 1;
  const orders = [];
  for (let i = 1; i <= orderCount; i++) {
    const size = minSize + Math.floor(rng() * sizeSpan);
    const ceiling = minCeiling + Math.floor(rng() * ceilSpan);
    orders.push({
      orderIndex: i,
      size,
      ceiling,
      cost: costPerUnit * size,
    });
  }
  return orders;
}

/** Validates one sealed bid: integer cost < bid <= ceiling and capacity >= size. */
export function validateBid(bid, order, capacityRemaining) {
  if (capacityRemaining < order.size) {
    return { valid: false, reason: 'INSUFFICIENT_CAPACITY', label: `Cap ${capacityRemaining} < size ${order.size}` };
  }
  if (order.ceiling <= order.cost) {
    return { valid: false, reason: 'UNPROFITABLE_CEILING', label: `Ceiling ${order.ceiling} <= cost ${order.cost}` };
  }
  if (bid === null || bid === undefined) {
    return { valid: false, reason: 'PASS', label: 'Passed (null)' };
  }
  if (!Number.isInteger(bid)) {
    return { valid: false, reason: 'NOT_INTEGER', label: `Non-integer bid (${String(bid)})` };
  }
  if (bid <= order.cost) {
    return { valid: false, reason: 'AT_OR_BELOW_COST', label: `Bid ${bid} <= cost ${order.cost}` };
  }
  if (bid > order.ceiling) {
    return { valid: false, reason: 'ABOVE_CEILING', label: `Bid ${bid} > ceiling ${order.ceiling}` };
  }
  return { valid: true, reason: 'VALID', label: `Valid (+${bid - order.cost} margin)` };
}

/** Resolves a single sealed-bid order with explicit human-readable reasoning. */
export function resolveOrder(order, rawBidA, capA, rawBidB, capB) {
  const checkA = validateBid(rawBidA, order, capA);
  const checkB = validateBid(rawBidB, order, capB);

  if (!checkA.valid && !checkB.valid) {
    const reason = order.ceiling <= order.cost ? 'UNPROFITABLE_CEILING' : 'NO_VALID_BID';
    const explanation =
      reason === 'UNPROFITABLE_CEILING'
        ? `Unfilled: ceiling (${order.ceiling}) is at or below cost (${order.cost} = 3×${order.size}). No profitable valid bid exists.`
        : `Unfilled: neither seat submitted a valid bid (A: ${checkA.label}; B: ${checkB.label}).`;
    return { winnerSeat: null, winningBid: null, profit: 0, reason, checkA, checkB, explanation };
  }

  if (checkA.valid && !checkB.valid) {
    const profit = rawBidA - order.cost;
    return {
      winnerSeat: 'A',
      winningBid: rawBidA,
      profit,
      reason: 'ONLY_SEAT_A_VALID',
      checkA,
      checkB,
      explanation: `Seat A won uncontested at ${rawBidA} (profit ${profit} = ${rawBidA}−${order.cost}). Seat B invalid: ${checkB.label}.`,
    };
  }

  if (!checkA.valid && checkB.valid) {
    const profit = rawBidB - order.cost;
    return {
      winnerSeat: 'B',
      winningBid: rawBidB,
      profit,
      reason: 'ONLY_SEAT_B_VALID',
      checkA,
      checkB,
      explanation: `Seat B won uncontested at ${rawBidB} (profit ${profit} = ${rawBidB}−${order.cost}). Seat A invalid: ${checkA.label}.`,
    };
  }

  if (rawBidA < rawBidB) {
    const profit = rawBidA - order.cost;
    return {
      winnerSeat: 'A',
      winningBid: rawBidA,
      profit,
      reason: 'LOWER_BID',
      checkA,
      checkB,
      explanation: `Seat A won by lower bid (${rawBidA} < ${rawBidB}), earning ${profit} pts (${rawBidA}−${order.cost}) and spending ${order.size} cap.`,
    };
  }

  if (rawBidB < rawBidA) {
    const profit = rawBidB - order.cost;
    return {
      winnerSeat: 'B',
      winningBid: rawBidB,
      profit,
      reason: 'LOWER_BID',
      checkA,
      checkB,
      explanation: `Seat B won by lower bid (${rawBidB} < ${rawBidA}), earning ${profit} pts (${rawBidB}−${order.cost}) and spending ${order.size} cap.`,
    };
  }

  const profit = rawBidA - order.cost;
  return {
    winnerSeat: 'A',
    winningBid: rawBidA,
    profit,
    reason: 'TIE_SEAT_A',
    checkA,
    checkB,
    explanation: `Tie at ${rawBidA} vs ${rawBidB}: fixed Seat A priority breaks the tie. Seat A earns ${profit} pts (${rawBidA}−${order.cost}) and spends ${order.size} cap.`,
  };
}

function safeCallBot(bot, state) {
  try {
    const out = bot.decideBid(state);
    return out === undefined ? null : out;
  } catch {
    return null;
  }
}

/** Runs one 30-order leg (optional single-order seat bid override for counterfactuals). */
export function runLeg(seed, legIndex, seatABot, seatBBot, orders, override = null) {
  const s = normalizeSeed(seed);
  const seq = orders || generateOrders(s);
  let capA = SEALED_BID_RULES.startCapacity;
  let capB = SEALED_BID_RULES.startCapacity;
  let scoreA = 0;
  let scoreB = 0;
  const publicHistory = [];
  const rounds = [];

  for (const order of seq) {
    const sharedHistory = publicHistory.map((h) => ({ ...h }));
    const stateA = {
      orderIndex: order.orderIndex,
      totalOrders: seq.length,
      orderSize: order.size,
      priceCeiling: order.ceiling,
      cost: order.cost,
      ownCapacityRemaining: capA,
      seat: 'A',
      legIndex,
      seed: s,
      history: sharedHistory,
    };
    const stateB = {
      orderIndex: order.orderIndex,
      totalOrders: seq.length,
      orderSize: order.size,
      priceCeiling: order.ceiling,
      cost: order.cost,
      ownCapacityRemaining: capB,
      seat: 'B',
      legIndex,
      seed: s,
      history: sharedHistory,
    };

    let bidA = safeCallBot(seatABot, stateA);
    let bidB = safeCallBot(seatBBot, stateB);
    if (override && order.orderIndex === override.orderIndex) {
      if (override.seat === 'A') bidA = override.bid;
      else if (override.seat === 'B') bidB = override.bid;
    }

    const res = resolveOrder(order, bidA, capA, bidB, capB);
    const capABefore = capA;
    const capBBefore = capB;
    let deltaA = 0;
    let deltaB = 0;

    if (res.winnerSeat === 'A') {
      capA -= order.size;
      scoreA += res.profit;
      deltaA = res.profit;
    } else if (res.winnerSeat === 'B') {
      capB -= order.size;
      scoreB += res.profit;
      deltaB = res.profit;
    }

    rounds.push({
      orderIndex: order.orderIndex,
      size: order.size,
      cost: order.cost,
      ceiling: order.ceiling,
      bidA: bidA === null || typeof bidA === 'number' ? bidA : null,
      bidB: bidB === null || typeof bidB === 'number' ? bidB : null,
      validA: res.checkA.valid,
      validB: res.checkB.valid,
      invalidReasonA: res.checkA.valid ? null : res.checkA.reason,
      invalidReasonB: res.checkB.valid ? null : res.checkB.reason,
      winnerSeat: res.winnerSeat,
      winningBid: res.winningBid,
      profit: res.profit,
      deltaA,
      deltaB,
      reason: res.reason,
      explanation: res.explanation,
      capABefore,
      capBBefore,
      capAAfter: capA,
      capBAfter: capB,
      scoreAAfter: scoreA,
      scoreBAfter: scoreB,
    });

    publicHistory.push({
      orderIndex: order.orderIndex,
      orderSize: order.size,
      priceCeiling: order.ceiling,
      cost: order.cost,
      winningSeat: res.winnerSeat,
      winningBid: res.winningBid,
      reason: res.reason,
    });
  }

  return {
    legIndex,
    seatABotId: seatABot.id,
    seatABotName: seatABot.name,
    seatBBotId: seatBBot.id,
    seatBBotName: seatBBot.name,
    startCapacity: SEALED_BID_RULES.startCapacity,
    scoreSeatA: scoreA,
    scoreSeatB: scoreB,
    capLeftSeatA: capA,
    capLeftSeatB: capB,
    winsSeatA: rounds.filter((r) => r.winnerSeat === 'A').length,
    winsSeatB: rounds.filter((r) => r.winnerSeat === 'B').length,
    tiesSeatA: rounds.filter((r) => r.reason === 'TIE_SEAT_A').length,
    unfilled: rounds.filter((r) => r.winnerSeat === null).length,
    rounds,
  };
}

function hashSingleLeg(seed, leg) {
  return hashStringPair(canonicalJson({
    seed,
    legIndex: leg.legIndex,
    seatABotId: leg.seatABotId,
    seatBBotId: leg.seatBBotId,
    scoreSeatA: leg.scoreSeatA,
    scoreSeatB: leg.scoreSeatB,
    rounds: leg.rounds.map((r) => [r.orderIndex, r.bidA, r.bidB, r.winnerSeat, r.profit, r.capAAfter, r.capBAfter]),
  })).shortHash;
}

/**
 * Deterministically replays legIndex (0|1) overriding one seat's bid on orderIndex (1..30).
 * Propagates exact capacity & public history through order 30 with zero mutation of input duel.
 */
export function simulateCounterfactual(botA, botB, seed, legIndex, orderIndex, seat, overrideBid) {
  const s = normalizeSeed(seed);
  const legIdx = legIndex === 1 ? 1 : 0;
  const targetSeat = seat === 'B' ? 'B' : 'A';
  const targetOrder = Math.max(1, Math.min(SEALED_BID_RULES.orderCount, Math.round(Number(orderIndex) || 1)));
  const cleanBid = overrideBid === null || overrideBid === undefined || overrideBid === ''
    ? null
    : Number.isInteger(Number(overrideBid)) ? Number(overrideBid) : overrideBid;

  const orders = generateOrders(s);
  const seatABot = legIdx === 0 ? botA : botB;
  const seatBBot = legIdx === 0 ? botB : botA;

  const origLeg = runLeg(s, legIdx + 1, seatABot, seatBBot, orders);
  const cfLeg = runLeg(s, legIdx + 1, seatABot, seatBBot, orders, {
    orderIndex: targetOrder,
    seat: targetSeat,
    bid: cleanBid,
  });

  const originalRow = origLeg.rounds[targetOrder - 1];
  const cfRow = cfLeg.rounds[targetOrder - 1];
  const targetOrderObj = orders[targetOrder - 1];
  const seatCapBefore = targetSeat === 'A' ? originalRow.capABefore : originalRow.capBBefore;
  const check = validateBid(cleanBid, targetOrderObj, seatCapBefore);
  const originalBid = targetSeat === 'A' ? originalRow.bidA : originalRow.bidB;

  const flippedOrders = [];
  for (let i = 0; i < origLeg.rounds.length; i++) {
    const r0 = origLeg.rounds[i];
    const r1 = cfLeg.rounds[i];
    if (r0.winnerSeat !== r1.winnerSeat || r0.profit !== r1.profit || r0.winningBid !== r1.winningBid) {
      flippedOrders.push({
        orderIndex: r1.orderIndex,
        origWinner: r0.winnerSeat,
        cfWinner: r1.winnerSeat,
        origProfit: r0.profit,
        cfProfit: r1.profit,
        deltaA: r1.deltaA - r0.deltaA,
        deltaB: r1.deltaB - r0.deltaB,
        origBidA: r0.bidA,
        origBidB: r0.bidB,
        cfBidA: r1.bidA,
        cfBidB: r1.bidB,
      });
    }
  }

  const origSeatScore = targetSeat === 'A' ? origLeg.scoreSeatA : origLeg.scoreSeatB;
  const cfSeatScore = targetSeat === 'A' ? cfLeg.scoreSeatA : cfLeg.scoreSeatB;
  const origOppScore = targetSeat === 'A' ? origLeg.scoreSeatB : origLeg.scoreSeatA;
  const cfOppScore = targetSeat === 'A' ? cfLeg.scoreSeatB : cfLeg.scoreSeatA;

  return {
    valid: check.valid,
    reason: check.reason,
    seat: targetSeat,
    orderIndex: targetOrder,
    legIndex: legIdx,
    originalBid,
    overrideBid: cleanBid,
    originalLegScoreA: origLeg.scoreSeatA,
    originalLegScoreB: origLeg.scoreSeatB,
    cfLegScoreA: cfLeg.scoreSeatA,
    cfLegScoreB: cfLeg.scoreSeatB,
    seatDelta: cfSeatScore - origSeatScore,
    oppDelta: cfOppScore - origOppScore,
    originalRow,
    cfRow,
    flippedOrders,
    flippedCount: flippedOrders.length,
    cfLegHash: hashSingleLeg(s, cfLeg),
  };
}

/** Canonical payload used for deterministic duel-log hashing and JSON verification. */
export function buildHashablePayload(duelLog) {
  return {
    rules: SEALED_BID_RULES,
    seed: duelLog.seed,
    botAId: duelLog.botA.id,
    botBId: duelLog.botB.id,
    orders: duelLog.orders,
    legs: duelLog.legs.map((leg) => ({
      legIndex: leg.legIndex,
      seatABotId: leg.seatABotId,
      seatBBotId: leg.seatBBotId,
      scoreSeatA: leg.scoreSeatA,
      scoreSeatB: leg.scoreSeatB,
      rounds: leg.rounds.map((r) => [
        r.orderIndex,
        r.size,
        r.cost,
        r.ceiling,
        r.bidA,
        r.bidB,
        r.winnerSeat,
        r.profit,
        r.reason,
        r.capAAfter,
        r.capBAfter,
        r.scoreAAfter,
        r.scoreBAfter,
      ]),
    })),
    totals: duelLog.totals,
    winner: duelLog.winner,
  };
}

export function hashDuelLog(duelLog) {
  const canonical = canonicalJson(buildHashablePayload(duelLog));
  return hashStringPair(canonical);
}

/** Runs a full 2-leg seat-swapped duel and attaches deterministic hash metadata. */
export function runDuel(botA, botB, seed) {
  const normalizedSeed = normalizeSeed(seed);
  const orders = generateOrders(normalizedSeed);
  const leg1 = runLeg(normalizedSeed, 1, botA, botB, orders);
  const leg2 = runLeg(normalizedSeed, 2, botB, botA, orders);

  const botAScore = leg1.scoreSeatA + leg2.scoreSeatB;
  const botBScore = leg1.scoreSeatB + leg2.scoreSeatA;
  const winner = botAScore > botBScore ? 'A' : botBScore > botAScore ? 'B' : 'DRAW';

  const duelLog = {
    schema: 'botarena/duel-log/v1',
    rules: { ...SEALED_BID_RULES },
    seed: normalizedSeed,
    botA: { id: botA.id, name: botA.name, version: botA.version || '1.0', tag: botA.tag || '' },
    botB: { id: botB.id, name: botB.name, version: botB.version || '1.0', tag: botB.tag || '' },
    orders,
    legs: [leg1, leg2],
    totals: {
      botA: botAScore,
      botB: botBScore,
      botALeg1: leg1.scoreSeatA,
      botBLeg1: leg1.scoreSeatB,
      botALeg2: leg2.scoreSeatB,
      botBLeg2: leg2.scoreSeatA,
      margin: Math.abs(botAScore - botBScore),
    },
    winner,
    logHash: '',
    fullHash: '',
  };

  const { shortHash, fullHash } = hashDuelLog(duelLog);
  duelLog.logHash = shortHash;
  duelLog.fullHash = fullHash;
  return duelLog;
}
