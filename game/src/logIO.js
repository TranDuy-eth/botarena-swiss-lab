/**
 * BotArena Duel Log JSON & CSV Export, Import & Deterministic Hash Verification.
 */

import { SEALED_BID_RULES, hashDuelLog } from './engine.js';

export function exportDuelLogJSON(duelLog) {
  return JSON.stringify(duelLog, null, 2);
}

/** Exports round-robin standings and league hash metadata as RFC-4180 CSV. */
export function exportLeaderboardCSV(leaderboard) {
  const seeds = (leaderboard?.seeds || []).join(' ');
  const leagueHash = leaderboard?.seatSwapStats?.leagueHash || '';
  const headers = ['rank', 'bot_id', 'bot_name', 'tag', 'played', 'wins', 'draws', 'losses', 'league_pts', 'avg_score', 'total_score', 'score_diff', 'leg_wins', 'seeds', 'league_hash'];
  const rows = (leaderboard?.standings || []).map((r) => [
    r.rank, r.id, r.name, r.tag, r.played, r.wins, r.draws, r.losses,
    r.leaguePoints, r.avgScore.toFixed(1), r.totalScore, r.scoreDiff, r.legWins, seeds, leagueHash,
  ]);
  return toCsv(headers, rows);
}

/** Exports every changed order in a version comparison as RFC-4180 CSV. */
export function exportComparisonCSV(comparison) {
  const headers = ['opponent', 'seed', 'leg', 'order_index', 'subject_seat', 'size', 'cost', 'ceiling', 'v1_bid', 'v2_bid', 'v1_outcome', 'v2_outcome', 'v1_delta', 'v2_delta', 'swing', 'reason_tag'];
  const rows = (comparison?.changedOrders || []).map((c) => [
    c.opponentName, c.seed, c.legIndex, c.orderIndex, c.subjectSeat,
    c.size, c.cost, c.ceiling,
    c.xBid === null ? 'PASS' : c.xBid,
    c.yBid === null ? 'PASS' : c.yBid,
    c.xOutcome, c.yOutcome, c.xDelta, c.yDelta, c.swing, c.reasonTag || '',
  ]);
  return toCsv(headers, rows);
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return lines.join('\n') + '\n';
}

export function verifyDuelLogHash(duelLog) {
  if (!duelLog || typeof duelLog !== 'object') {
    return { valid: false, expectedHash: null, computedHash: null, error: 'Log is not an object.' };
  }
  if (!Array.isArray(duelLog.legs) || duelLog.legs.length !== 2) {
    return { valid: false, expectedHash: null, computedHash: null, error: 'Duel log must contain exactly 2 legs.' };
  }
  if (!Array.isArray(duelLog.orders) || duelLog.orders.length !== SEALED_BID_RULES.orderCount) {
    return {
      valid: false,
      expectedHash: null,
      computedHash: null,
      error: `Duel log must contain exactly ${SEALED_BID_RULES.orderCount} orders.`,
    };
  }
  const { shortHash, fullHash } = hashDuelLog(duelLog);
  const expectedHash = duelLog.logHash || null;
  const match = expectedHash === shortHash && (!duelLog.fullHash || duelLog.fullHash === fullHash);
  return {
    valid: match,
    expectedHash,
    computedHash: shortHash,
    fullHash,
    error: match ? null : `Hash mismatch: expected ${expectedHash}, recomputed ${shortHash}.`,
  };
}

export function importDuelLogJSON(jsonText) {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    return { ok: false, error: 'Empty JSON input.', duelLog: null, verification: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, error: `Invalid JSON syntax: ${err.message}`, duelLog: null, verification: null };
  }
  if (parsed.schema !== 'botarena/duel-log/v1') {
    return { ok: false, error: `Unsupported schema "${parsed.schema}". Expected "botarena/duel-log/v1".`, duelLog: null, verification: null };
  }
  if (!parsed.botA?.id || !parsed.botB?.id || !Number.isInteger(parsed.seed)) {
    return { ok: false, error: 'Missing required botA, botB, or integer seed.', duelLog: null, verification: null };
  }
  const verification = verifyDuelLogHash(parsed);
  if (!verification.valid) {
    return { ok: false, error: verification.error, duelLog: null, verification };
  }
  return { ok: true, error: null, duelLog: parsed, verification };
}
