/**
 * BotArena Round-Robin Leaderboard & Version Comparison Runner.
 * Runs deterministic 2-leg seat-swapped duels across identical seed suites.
 */

import { SEALED_BID_RULES, canonicalJson, hashStringPair, normalizeSeed, runDuel } from './engine.js';
import { BUILT_IN_BOTS, MARGE_BOT, SPRINT_BOT, TAKTIK_V1_BOT, TAKTIK_V2_BOT, ZUFALL_FIX_BOT } from './bots.js';

export const DEFAULT_COMPARE_SEEDS = Object.freeze([4092, 7183, 9521]);
export const DEFAULT_REFERENCE_OPPONENTS = Object.freeze([SPRINT_BOT, MARGE_BOT, ZUFALL_FIX_BOT]);

export function normalizeSeedList(seedInput) {
  if (Array.isArray(seedInput) && seedInput.length > 0) {
    return seedInput.map(normalizeSeed);
  }
  if (typeof seedInput === 'string') {
    const parsed = seedInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map(normalizeSeed);
    if (parsed.length > 0) return parsed;
  }
  if (Number.isFinite(Number(seedInput))) {
    return [normalizeSeed(seedInput)];
  }
  return [...DEFAULT_COMPARE_SEEDS];
}

function classifyChangeReason(rx, ry, subjectSeat, xBid, yBid, xWon, yWon, xDelta, yDelta) {
  const xInvalid = subjectSeat === 'A' ? rx.invalidReasonA : rx.invalidReasonB;
  const yInvalid = subjectSeat === 'A' ? ry.invalidReasonA : ry.invalidReasonB;
  if (xInvalid === 'INSUFFICIENT_CAPACITY' && yWon) return 'CAP SAVED';
  if (yInvalid === 'INSUFFICIENT_CAPACITY' && xWon) return 'CAP SAVED';
  if ((ry.reason === 'TIE_SEAT_A' && yWon) || (rx.reason === 'TIE_SEAT_A' && xWon && !yWon)) return 'TIE→A';
  if (xWon && yWon && yDelta !== xDelta) return 'MARGIN+';
  if (!yWon && yBid === null && xBid !== null) return 'PASSED';
  if (yWon && !xWon) return 'OUTBID';
  if (xWon && !yWon) return yInvalid === 'PASS' ? 'PASSED' : 'OUTBID';
  return yDelta >= xDelta ? 'MARGIN+' : 'OUTBID';
}

/** Full round-robin across seeds (5 bots × 3 seeds = 30 two-leg duels, 1,800 orders). */
export function runRoundRobinLeaderboard(bots = BUILT_IN_BOTS, seedInput = DEFAULT_COMPARE_SEEDS) {
  const seeds = normalizeSeedList(seedInput);
  const stats = new Map();
  const matrix = {};

  for (const bot of bots) {
    stats.set(bot.id, {
      id: bot.id,
      name: bot.name,
      tag: bot.tag,
      color: bot.color,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      leaguePoints: 0,
      totalScore: 0,
      totalAllowed: 0,
      avgScore: 0,
      legWins: 0,
      totalMargin: 0,
    });
    matrix[bot.id] = {};
  }

  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i];
      const b = bots[j];
      matrix[a.id][b.id] = { myScore: 0, oppScore: 0, wins: 0, draws: 0, losses: 0, result: 'D', seed: seeds[0], logHash: '' };
      matrix[b.id][a.id] = { myScore: 0, oppScore: 0, wins: 0, draws: 0, losses: 0, result: 'D', seed: seeds[0], logHash: '' };
    }
  }

  let seatALegWins = 0;
  let seatBLegWins = 0;
  let legTies = 0;
  let tieBreakToA = 0;
  let unfilledOrders = 0;
  let totalOrders = 0;

  const matches = [];
  for (const seed of seeds) {
    for (let i = 0; i < bots.length; i++) {
      for (let j = i + 1; j < bots.length; j++) {
        const botA = bots[i];
        const botB = bots[j];
        const duel = runDuel(botA, botB, seed);
        const sA = stats.get(botA.id);
        const sB = stats.get(botB.id);
        const mAB = matrix[botA.id][botB.id];
        const mBA = matrix[botB.id][botA.id];

        sA.played += 1;
        sB.played += 1;
        sA.totalScore += duel.totals.botA;
        sB.totalScore += duel.totals.botB;
        sA.totalAllowed += duel.totals.botB;
        sB.totalAllowed += duel.totals.botA;

        mAB.myScore += duel.totals.botA;
        mAB.oppScore += duel.totals.botB;
        mBA.myScore += duel.totals.botB;
        mBA.oppScore += duel.totals.botA;
        if (!mAB.logHash) {
          mAB.logHash = duel.logHash;
          mBA.logHash = duel.logHash;
        }

        for (const leg of duel.legs) {
          totalOrders += leg.rounds.length;
          tieBreakToA += leg.tiesSeatA;
          unfilledOrders += leg.unfilled;
          if (leg.scoreSeatA > leg.scoreSeatB) seatALegWins += 1;
          else if (leg.scoreSeatB > leg.scoreSeatA) seatBLegWins += 1;
          else legTies += 1;
        }

        if (duel.legs[0].scoreSeatA > duel.legs[0].scoreSeatB) sA.legWins += 1;
        else if (duel.legs[0].scoreSeatB > duel.legs[0].scoreSeatA) sB.legWins += 1;
        if (duel.legs[1].scoreSeatB > duel.legs[1].scoreSeatA) sA.legWins += 1;
        else if (duel.legs[1].scoreSeatA > duel.legs[1].scoreSeatB) sB.legWins += 1;

        if (duel.winner === 'A') {
          sA.wins += 1;
          sB.losses += 1;
          mAB.wins += 1;
          mBA.losses += 1;
          sA.leaguePoints += SEALED_BID_RULES.leagueWinPoints;
        } else if (duel.winner === 'B') {
          sB.wins += 1;
          sA.losses += 1;
          mBA.wins += 1;
          mAB.losses += 1;
          sB.leaguePoints += SEALED_BID_RULES.leagueWinPoints;
        } else {
          sA.draws += 1;
          sB.draws += 1;
          mAB.draws += 1;
          mBA.draws += 1;
          sA.leaguePoints += SEALED_BID_RULES.leagueDrawPoints;
          sB.leaguePoints += SEALED_BID_RULES.leagueDrawPoints;
        }

        matches.push({
          botAId: botA.id,
          botAName: botA.name,
          botBId: botB.id,
          botBName: botB.name,
          scoreA: duel.totals.botA,
          scoreB: duel.totals.botB,
          winner: duel.winner,
          seed: duel.seed,
          logHash: duel.logHash,
        });
      }
    }
  }

  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const mAB = matrix[bots[i].id][bots[j].id];
      const mBA = matrix[bots[j].id][bots[i].id];
      mAB.result = mAB.wins > mAB.losses ? 'W' : mAB.losses > mAB.wins ? 'L' : 'D';
      mBA.result = mBA.wins > mBA.losses ? 'W' : mBA.losses > mBA.wins ? 'L' : 'D';
    }
  }

  const standings = [...stats.values()].map((row) => ({
    ...row,
    avgScore: row.played > 0 ? Number((row.totalScore / row.played).toFixed(1)) : 0,
    scoreDiff: row.totalScore - row.totalAllowed,
  }));

  standings.sort((a, b) => {
    if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    if (b.scoreDiff !== a.scoreDiff) return b.scoreDiff - a.scoreDiff;
    return a.name.localeCompare(b.name);
  });
  standings.forEach((row, idx) => { row.rank = idx + 1; });

  const totalLegs = matches.length * 2;
  const decisiveLegs = Math.max(1, seatALegWins + seatBLegWins);
  const leagueHash = hashStringPair(canonicalJson({
    seeds,
    standings: standings.map((s) => [s.id, s.wins, s.draws, s.losses, s.totalScore]),
    matches: matches.map((m) => m.logHash),
    seatALegWins,
    seatBLegWins,
    tieBreakToA,
    unfilledOrders,
  })).shortHash;

  const seatSwapStats = {
    totalDuels: matches.length,
    totalLegs,
    totalOrders,
    seatALegWins,
    seatBLegWins,
    legTies,
    tieBreakToA,
    unfilledOrders,
    seatAWinPct: Number(((seatALegWins / decisiveLegs) * 100).toFixed(1)),
    seatBWinPct: Number(((seatBLegWins / decisiveLegs) * 100).toFixed(1)),
    leagueHash,
  };

  return {
    seed: seeds[0],
    seeds,
    rules: { ...SEALED_BID_RULES },
    botCount: bots.length,
    duelCount: matches.length,
    standings,
    matrix,
    matches,
    seatSwapStats,
  };
}

/** Compares Version X vs Version Y against the same 3 reference opponents on identical seeds. */
export function compareBotVersions(
  botX = TAKTIK_V1_BOT,
  botY = TAKTIK_V2_BOT,
  opponents = DEFAULT_REFERENCE_OPPONENTS,
  seeds = DEFAULT_COMPARE_SEEDS,
) {
  const byOpponent = [];
  const changedOrders = [];

  let totalScoreX = 0;
  let totalScoreY = 0;
  let winsX = 0;
  let winsY = 0;
  let drawsX = 0;
  let drawsY = 0;
  let totalDuels = 0;

  for (const opp of opponents) {
    let oppScoreX = 0;
    let oppScoreY = 0;
    let oppWinsX = 0;
    let oppWinsY = 0;
    let oppChanged = 0;

    for (const seed of seeds) {
      totalDuels += 1;
      const duelX = runDuel(botX, opp, seed);
      const duelY = runDuel(botY, opp, seed);

      oppScoreX += duelX.totals.botA;
      oppScoreY += duelY.totals.botA;
      totalScoreX += duelX.totals.botA;
      totalScoreY += duelY.totals.botA;

      if (duelX.winner === 'A') { winsX += 1; oppWinsX += 1; }
      else if (duelX.winner === 'DRAW') drawsX += 1;

      if (duelY.winner === 'A') { winsY += 1; oppWinsY += 1; }
      else if (duelY.winner === 'DRAW') drawsY += 1;

      for (let legIdx = 0; legIdx < 2; legIdx++) {
        const legX = duelX.legs[legIdx];
        const legY = duelY.legs[legIdx];
        const subjectSeat = legIdx === 0 ? 'A' : 'B';

        for (let rIdx = 0; rIdx < legX.rounds.length; rIdx++) {
          const rx = legX.rounds[rIdx];
          const ry = legY.rounds[rIdx];

          const xBid = subjectSeat === 'A' ? rx.bidA : rx.bidB;
          const yBid = subjectSeat === 'A' ? ry.bidA : ry.bidB;
          const xWon = rx.winnerSeat === subjectSeat;
          const yWon = ry.winnerSeat === subjectSeat;
          const xDelta = subjectSeat === 'A' ? rx.deltaA : rx.deltaB;
          const yDelta = subjectSeat === 'A' ? ry.deltaA : ry.deltaB;

          const outcomeChanged = rx.winnerSeat !== ry.winnerSeat || rx.profit !== ry.profit || xDelta !== yDelta;
          if (outcomeChanged) {
            oppChanged += 1;
            const reasonTag = classifyChangeReason(rx, ry, subjectSeat, xBid, yBid, xWon, yWon, xDelta, yDelta);
            changedOrders.push({
              opponentId: opp.id,
              opponentName: opp.name,
              seed,
              legIndex: legIdx + 1,
              subjectSeat,
              orderIndex: rx.orderIndex,
              size: rx.size,
              cost: rx.cost,
              ceiling: rx.ceiling,
              xBid,
              yBid,
              xOutcome: xWon ? 'WIN' : rx.winnerSeat ? 'LOSS' : 'UNFILLED',
              yOutcome: yWon ? 'WIN' : ry.winnerSeat ? 'LOSS' : 'UNFILLED',
              xDelta,
              yDelta,
              swing: yDelta - xDelta,
              reasonTag,
              xReason: rx.reason,
              yReason: ry.reason,
            });
          }
        }
      }
    }

    byOpponent.push({
      opponentId: opp.id,
      opponentName: opp.name,
      opponentColor: opp.color,
      duels: seeds.length,
      scoreX: oppScoreX,
      scoreY: oppScoreY,
      delta: oppScoreY - oppScoreX,
      avgX: Number((oppScoreX / seeds.length).toFixed(1)),
      avgY: Number((oppScoreY / seeds.length).toFixed(1)),
      winsX: oppWinsX,
      winsY: oppWinsY,
      changedCount: oppChanged,
    });
  }

  const featuredChanged = [...changedOrders].sort(
    (a, b) => Math.abs(b.swing) - Math.abs(a.swing) || a.seed - b.seed || a.orderIndex - b.orderIndex,
  );

  return {
    botX: { id: botX.id, name: botX.name, version: botX.version },
    botY: { id: botY.id, name: botY.name, version: botY.version },
    seeds: [...seeds],
    opponentNames: opponents.map((o) => o.name),
    totalDuels,
    totalScoreX,
    totalScoreY,
    scoreDelta: totalScoreY - totalScoreX,
    avgDelta: totalDuels > 0 ? Number(((totalScoreY - totalScoreX) / totalDuels).toFixed(1)) : 0,
    winsX,
    winsY,
    drawsX,
    drawsY,
    winDelta: winsY - winsX,
    byOpponent,
    changedOrderCount: changedOrders.length,
    changedOrders: featuredChanged,
  };
}
