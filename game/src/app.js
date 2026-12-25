/**
 * BotArena App Controller — Bot Interface (decideBid) & Deterministic Log JSON/CSV Export/Import.
 * Re-exports BOT_INTERFACE, exportDuelLogJSON, importDuelLogJSON, CSV exporters, and hash verifier.
 */

import { normalizeSeed, runDuel, simulateCounterfactual } from './engine.js';
import {
  BOT_INTERFACE,
  ADAPTIV_BOT,
  DEFAULT_V2_TUNING,
  TAKTIK_V1_BOT,
  createCustomParamBot,
  createTunedTaktikV2,
  getBotById,
} from './bots.js';
import { DEFAULT_COMPARE_SEEDS, runRoundRobinLeaderboard, compareBotVersions } from './league.js';
import {
  exportComparisonCSV,
  exportDuelLogJSON,
  exportLeaderboardCSV,
  importDuelLogJSON,
  verifyDuelLogHash,
} from './logIO.js';
import { drawDuelFlowChart, drawCompareDeltaChart } from './charts.js';
import { renderAppShell } from './ui.js';

export { simulateCounterfactual, ADAPTIV_BOT, exportLeaderboardCSV, exportComparisonCSV };
export { BOT_INTERFACE, createTunedTaktikV2, exportDuelLogJSON, importDuelLogJSON, verifyDuelLogHash };

const DEFAULT_SEED = 4092;

const V2_PRESETS = Object.freeze({
  default: { ...DEFAULT_V2_TUNING },
  aggressive: { marginFloor: 1.0, scarcitySlope: 0.72, ceilingShade: 0.62 },
  margin: { marginFloor: 3.5, scarcitySlope: 0.25, ceilingShade: 0.96 },
});

function resolveBot(id, customParams, v2Tuning) {
  if (id === 'custom-param') return createCustomParamBot(customParams);
  if (id === 'taktik-v2') return createTunedTaktikV2(v2Tuning);
  return getBotById(id);
}

const state = {
  tab: 'arena',
  botAId: 'taktik-v1',
  botBId: 'zufall-fix',
  seed: DEFAULT_SEED,
  legIndex: 0,
  arenaStep: 11,
  replayLegIndex: 0,
  replayOrder: 9,
  cfSeat: 'B',
  cfBid: 7,
  counterfactual: null,
  isPlaying: false,
  playTimer: null,
  leaderboardSeedsText: DEFAULT_COMPARE_SEEDS.join(', '),
  customParams: { name: 'Custom', ratio: 0.72, minSpread: 2, minUnitYield: 1.5 },
  v2Tuning: { ...DEFAULT_V2_TUNING },
  v2Preset: 'default',
  currentDuel: null,
  leaderboard: null,
  comparison: null,
  hashVerified: true,
  jsonDraft: '',
  importStatus: null,
  toast: '',
  toastTimer: null,
};

function syncCounterfactual(resetBid = false) {
  const botA = resolveBot(state.botAId, state.customParams, state.v2Tuning);
  const botB = resolveBot(state.botBId, state.customParams, state.v2Tuning);
  const leg = state.currentDuel.legs[state.replayLegIndex];
  const row = leg.rounds[state.replayOrder - 1];
  if (resetBid) {
    state.cfBid = state.cfSeat === 'A' ? row.bidA : row.bidB;
  }
  state.counterfactual = simulateCounterfactual(
    botA,
    botB,
    state.currentDuel.seed,
    state.replayLegIndex,
    state.replayOrder,
    state.cfSeat,
    state.cfBid,
  );
}

function recomputeComparison() {
  state.comparison = compareBotVersions(TAKTIK_V1_BOT, createTunedTaktikV2(state.v2Tuning));
}

function recomputeAllInitial() {
  const botA = resolveBot(state.botAId, state.customParams, state.v2Tuning);
  const botB = resolveBot(state.botBId, state.customParams, state.v2Tuning);
  state.currentDuel = runDuel(botA, botB, state.seed);
  state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
  state.leaderboard = runRoundRobinLeaderboard(undefined, state.leaderboardSeedsText);
  recomputeComparison();
  state.jsonDraft = exportDuelLogJSON(state.currentDuel);
  // Seed initial vivid active counterfactual on Order #9: Seat B overrides 12 -> 7 (-4 net, 2 orders flipped).
  state.cfSeat = 'B';
  state.cfBid = 7;
  syncCounterfactual(false);
}

function showToast(msg) {
  state.toast = msg;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  render();
  state.toastTimer = setTimeout(() => {
    state.toast = '';
    render();
  }, 2400);
}

function stopPlaying() {
  state.isPlaying = false;
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
}

function togglePlay() {
  if (state.isPlaying) {
    stopPlaying();
    render();
    return;
  }
  if (state.arenaStep >= 30) state.arenaStep = 0;
  state.isPlaying = true;
  render();
  state.playTimer = setInterval(() => {
    if (state.arenaStep < 30) {
      state.arenaStep += 1;
      render();
    } else if (state.legIndex === 0) {
      state.legIndex = 1;
      state.arenaStep = 0;
      render();
    } else {
      stopPlaying();
      render();
    }
  }, 420);
}

function triggerDownload(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
  showToast(`Exported ${filename}`);
}

function downloadDuelJSON() {
  const json = exportDuelLogJSON(state.currentDuel);
  const filename = `botarena-seed-${state.currentDuel.seed}-${state.currentDuel.logHash}.json`;
  triggerDownload(json, filename, 'application/json');
  state.jsonDraft = json;
  state.importStatus = { ok: true, message: `Exported ${filename} (${json.length} bytes, hash ${state.currentDuel.logHash}).` };
}

function runImportFromText(text) {
  const res = importDuelLogJSON(text);
  if (!res.ok) {
    state.importStatus = { ok: false, message: res.error };
    state.jsonDraft = text;
    render();
    return false;
  }
  state.currentDuel = res.duelLog;
  state.seed = res.duelLog.seed;
  state.botAId = res.duelLog.botA.id;
  state.botBId = res.duelLog.botB.id;
  state.hashVerified = true;
  state.replayLegIndex = 0;
  const firstTie = res.duelLog.legs[0].rounds.find((r) => r.reason === 'TIE_SEAT_A');
  state.replayOrder = firstTie ? firstTie.orderIndex : 1;
  syncCounterfactual(true);
  state.jsonDraft = exportDuelLogJSON(res.duelLog);
  state.importStatus = {
    ok: true,
    message: `Hash verified (${res.verification.computedHash} === ${res.verification.expectedHash}). Opened in Replay!`,
  };
  state.tab = 'replay';
  showToast(`Imported & verified #${res.duelLog.seed} (${res.verification.computedHash})`);
  return true;
}

function drawActiveCharts() {
  if (state.tab === 'arena') {
    const canvas = document.getElementById('arena-flow-canvas');
    if (canvas) drawDuelFlowChart(canvas, state.currentDuel, state.legIndex, state.arenaStep);
  } else if (state.tab === 'compare') {
    const canvas = document.getElementById('compare-bar-canvas');
    if (canvas) drawCompareDeltaChart(canvas, state.comparison);
  }
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = renderAppShell(state);
  drawActiveCharts();
}

function handleAction(action, el) {
  switch (action) {
    case 'tab':
      stopPlaying();
      state.tab = el.dataset.tab;
      if (state.tab === 'replay') syncCounterfactual(false);
      render();
      break;
    case 'run-duel': {
      stopPlaying();
      const a = document.getElementById('sel-bot-a')?.value || state.botAId;
      const b = document.getElementById('sel-bot-b')?.value || state.botBId;
      const seedVal = document.getElementById('inp-seed')?.value ?? state.seed;
      state.botAId = a;
      state.botBId = b;
      state.seed = normalizeSeed(seedVal);
      state.currentDuel = runDuel(resolveBot(a, state.customParams, state.v2Tuning), resolveBot(b, state.customParams, state.v2Tuning), state.seed);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.arenaStep = 11;
      state.legIndex = 0;
      syncCounterfactual(true);
      render();
      break;
    }
    case 'set-leg':
      stopPlaying();
      state.legIndex = Number(el.dataset.leg) === 1 ? 1 : 0;
      state.arenaStep = Math.max(1, state.arenaStep);
      render();
      break;
    case 'step-back':
      stopPlaying();
      state.arenaStep = Math.max(0, state.arenaStep - 1);
      render();
      break;
    case 'step-fwd':
      stopPlaying();
      state.arenaStep = Math.min(30, state.arenaStep + 1);
      render();
      break;
    case 'toggle-play':
      togglePlay();
      break;
    case 'inspect-order':
      stopPlaying();
      state.replayLegIndex = state.legIndex;
      state.replayOrder = Number(el.dataset.order) || 1;
      syncCounterfactual(true);
      state.tab = 'replay';
      render();
      break;
    case 'open-replay':
      stopPlaying();
      state.replayLegIndex = state.legIndex;
      state.replayOrder = Math.max(1, Math.min(30, state.arenaStep || 1));
      syncCounterfactual(true);
      state.tab = 'replay';
      render();
      break;
    case 'replay-load-seed': {
      const s = normalizeSeed(document.getElementById('inp-replay-seed')?.value ?? state.seed);
      state.seed = s;
      state.currentDuel = runDuel(resolveBot(state.botAId, state.customParams, state.v2Tuning), resolveBot(state.botBId, state.customParams, state.v2Tuning), s);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      const tie = state.currentDuel.legs[state.replayLegIndex].rounds.find((r) => r.reason === 'TIE_SEAT_A');
      state.replayOrder = tie ? tie.orderIndex : 1;
      syncCounterfactual(true);
      render();
      break;
    }
    case 'replay-leg':
      state.replayLegIndex = Number(el.dataset.leg) === 1 ? 1 : 0;
      syncCounterfactual(true);
      render();
      break;
    case 'replay-prev':
      state.replayOrder = Math.max(1, state.replayOrder - 1);
      syncCounterfactual(true);
      render();
      break;
    case 'replay-next':
      state.replayOrder = Math.min(30, state.replayOrder + 1);
      syncCounterfactual(true);
      render();
      break;
    case 'replay-jump':
      state.replayOrder = Number(el.dataset.order) || 1;
      syncCounterfactual(true);
      render();
      break;
    case 'replay-next-tie': {
      const rounds = state.currentDuel.legs[state.replayLegIndex].rounds;
      const next = rounds.find((r) => r.reason === 'TIE_SEAT_A' && r.orderIndex > state.replayOrder)
        || rounds.find((r) => r.reason === 'TIE_SEAT_A');
      if (next) {
        state.replayOrder = next.orderIndex;
        syncCounterfactual(true);
        render();
      } else {
        showToast('No Seat A tie-break in this leg');
      }
      break;
    }
    case 'cf-seat':
      state.cfSeat = el.dataset.seat === 'A' ? 'A' : 'B';
      syncCounterfactual(true);
      render();
      break;
    case 'cf-bid-step': {
      const step = Number(el.dataset.step) || 0;
      const row = state.currentDuel.legs[state.replayLegIndex].rounds[state.replayOrder - 1];
      const base = state.cfBid === null ? row.cost + 1 : state.cfBid;
      state.cfBid = Math.max(row.cost + 1, Math.min(row.ceiling, base + step));
      syncCounterfactual(false);
      render();
      break;
    }
    case 'cf-bid-pass':
      state.cfBid = null;
      syncCounterfactual(false);
      render();
      break;
    case 'cf-reset':
      syncCounterfactual(true);
      render();
      break;
    case 'lb-run': {
      const raw = document.getElementById('inp-lb-seed')?.value ?? state.leaderboardSeedsText;
      state.leaderboardSeedsText = raw;
      state.leaderboard = runRoundRobinLeaderboard(undefined, raw);
      render();
      break;
    }
    case 'lb-open-duel': {
      const a = el.dataset.a;
      const b = el.dataset.b;
      state.botAId = a;
      state.botBId = b;
      state.seed = state.leaderboard.seed;
      state.currentDuel = runDuel(resolveBot(a, state.customParams, state.v2Tuning), resolveBot(b, state.customParams, state.v2Tuning), state.seed);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.replayLegIndex = 0;
      const tie = state.currentDuel.legs[0].rounds.find((r) => r.reason === 'TIE_SEAT_A');
      state.replayOrder = tie ? tie.orderIndex : 1;
      syncCounterfactual(true);
      state.tab = 'replay';
      render();
      break;
    }
    case 'v2-preset': {
      const preset = V2_PRESETS[el.dataset.preset] || V2_PRESETS.default;
      state.v2Preset = el.dataset.preset in V2_PRESETS ? el.dataset.preset : 'default';
      state.v2Tuning = { ...preset };
      recomputeComparison();
      render();
      break;
    }
    case 'export-json':
      downloadDuelJSON();
      break;
    case 'export-lb-csv': {
      const csv = exportLeaderboardCSV(state.leaderboard);
      triggerDownload(csv, `botarena-leaderboard-${state.leaderboard.seatSwapStats.leagueHash}.csv`, 'text/csv');
      break;
    }
    case 'export-cmp-csv': {
      const csv = exportComparisonCSV(state.comparison);
      triggerDownload(csv, `botarena-v1-vs-v2-diff-${state.comparison.changedOrderCount}ord.csv`, 'text/csv');
      break;
    }
    case 'open-import':
      state.tab = 'developer';
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      render();
      break;
    case 'copy-json': {
      const txt = exportDuelLogJSON(state.currentDuel);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast('Duel JSON copied to clipboard')).catch(() => showToast('Ready in text box below'));
      } else {
        showToast('Ready in text box below');
      }
      break;
    }
    case 'import-json': {
      const box = document.getElementById('txt-json-io');
      runImportFromText(box ? box.value : state.jsonDraft);
      break;
    }
    case 'fill-current-json':
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.importStatus = { ok: true, message: `Loaded current duel #${state.currentDuel.seed} (hash ${state.currentDuel.logHash}).` };
      render();
      break;
    case 'test-custom-bot': {
      state.botAId = 'custom-param';
      state.botBId = 'taktik-v1';
      state.currentDuel = runDuel(createCustomParamBot(state.customParams), getBotById('taktik-v1'), state.seed);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.legIndex = 0;
      state.arenaStep = 15;
      syncCounterfactual(true);
      state.tab = 'arena';
      showToast(`Custom bot ran vs Taktik v1 (${state.currentDuel.totals.botA}–${state.currentDuel.totals.botB})`);
      break;
    }
    default:
      break;
  }
}

export function initBotArena() {
  recomputeAllInitial();
  const root = document.getElementById('app');
  if (!root) return;

  root.addEventListener('click', (evt) => {
    const target = evt.target.closest('[data-action]');
    if (!target) return;
    handleAction(target.dataset.action, target);
  });

  root.addEventListener('input', (evt) => {
    const id = evt.target.id;
    if (id === 'rng-ratio') {
      state.customParams.ratio = Number(evt.target.value);
      const lbl = document.getElementById('lbl-ratio');
      if (lbl) lbl.textContent = `${Math.round(state.customParams.ratio * 100)}%`;
    } else if (id === 'rng-spread') {
      state.customParams.minSpread = Number(evt.target.value);
      const lbl = document.getElementById('lbl-spread');
      if (lbl) lbl.textContent = `${state.customParams.minSpread} pts`;
    } else if (id === 'rng-yield') {
      state.customParams.minUnitYield = Number(evt.target.value);
      const lbl = document.getElementById('lbl-yield');
      if (lbl) lbl.textContent = Number(state.customParams.minUnitYield).toFixed(1);
    } else if (id === 'rng-v2-floor' || id === 'rng-v2-slope' || id === 'rng-v2-shade') {
      if (id === 'rng-v2-floor') state.v2Tuning.marginFloor = Number(evt.target.value);
      if (id === 'rng-v2-slope') state.v2Tuning.scarcitySlope = Number(evt.target.value);
      if (id === 'rng-v2-shade') state.v2Tuning.ceilingShade = Number(evt.target.value);
      state.v2Preset = 'custom';
      recomputeComparison();
      render();
      // Preserve focus on active range slider across deterministic re-render
      const nextEl = document.getElementById(id);
      if (nextEl) nextEl.focus();
    }
  });

  root.addEventListener('change', (evt) => {
    if (evt.target.id === 'inp-json-file') {
      const file = evt.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => runImportFromText(String(reader.result || ''));
      reader.readAsText(file);
    } else if (evt.target.id === 'sel-bot-a' || evt.target.id === 'sel-bot-b') {
      handleAction('run-duel', evt.target);
    }
  });

  window.addEventListener('resize', () => drawActiveCharts());

  window.__BOTARENA_STATE__ = () => ({
    tab: state.tab,
    seed: state.currentDuel.seed,
    logHash: state.currentDuel.logHash,
    totals: state.currentDuel.totals,
    winner: state.currentDuel.winner,
    leaderboardBots: state.leaderboard.botCount,
    leaderboardTop: state.leaderboard.standings[0].name,
    seatSwapStats: state.leaderboard.seatSwapStats,
    compareDelta: state.comparison.scoreDelta,
    compareWins: [state.comparison.winsX, state.comparison.winsY],
    compareChanged: state.comparison.changedOrderCount,
    counterfactual: state.counterfactual ? {
      seat: state.counterfactual.seat,
      orderIndex: state.counterfactual.orderIndex,
      originalBid: state.counterfactual.originalBid,
      overrideBid: state.counterfactual.overrideBid,
      seatDelta: state.counterfactual.seatDelta,
      flippedCount: state.counterfactual.flippedCount,
      cfLegHash: state.counterfactual.cfLegHash,
    } : null,
    hashVerified: state.hashVerified,
  });

  render();
}

initBotArena();
