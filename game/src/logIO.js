/**
 * BotArena Duel Log JSON Export, Import & Deterministic Hash Verification.
 */

import { SEALED_BID_RULES, hashDuelLog } from './engine.js';

export function exportDuelLogJSON(duelLog) {
  return JSON.stringify(duelLog, null, 2);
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
