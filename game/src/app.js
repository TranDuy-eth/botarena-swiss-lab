/**
 * BotArena App Controller — Bot Interface (decideBid) & Deterministic Log JSON Export/Import.
 * Re-exports BOT_INTERFACE, exportDuelLogJSON, importDuelLogJSON, and verifyDuelLogHash.
 */

import { normalizeSeed, runDuel } from './engine.js';
import { BOT_INTERFACE, createCustomParamBot, getBotById } from './bots.js';
import { DEFAULT_COMPARE_SEEDS, runRoundRobinLeaderboard, compareBotVersions } from './league.js';
import { exportDuelLogJSON, importDuelLogJSON, verifyDuelLogHash } from './logIO.js';
import { drawDuelFlowChart, drawCompareDeltaChart } from './charts.js';
import { renderAppShell } from './ui.js';

export { BOT_INTERFACE, exportDuelLogJSON, importDuelLogJSON, verifyDuelLogHash };

const DEFAULT_SEED = 4092;

function resolveBot(id, customParams) {
  if (id === 'custom-param') return createCustomParamBot(customParams);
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
  isPlaying: false,
  playTimer: null,
  leaderboardSeedsText: DEFAULT_COMPARE_SEEDS.join(', '),
  customParams: { name: 'Custom', ratio: 0.72, minSpread: 2, minUnitYield: 1.5 },
  currentDuel: null,
  leaderboard: null,
  comparison: null,
  hashVerified: true,
  jsonDraft: '',
  importStatus: null,
  toast: '',
  toastTimer: null,
};

function recomputeAllInitial() {
  const botA = resolveBot(state.botAId, state.customParams);
  const botB = resolveBot(state.botBId, state.customParams);
  state.currentDuel = runDuel(botA, botB, state.seed);
  state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
  state.leaderboard = runRoundRobinLeaderboard(undefined, state.leaderboardSeedsText);
  state.comparison = compareBotVersions();
  state.jsonDraft = exportDuelLogJSON(state.currentDuel);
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

function downloadDuelJSON() {
  const json = exportDuelLogJSON(state.currentDuel);
  const filename = `botarena-seed-${state.currentDuel.seed}-${state.currentDuel.logHash}.json`;
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
  state.jsonDraft = json;
  state.importStatus = { ok: true, message: `Exported ${filename} (${json.length} bytes, hash ${state.currentDuel.logHash}).` };
  showToast(`Exported ${filename}`);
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
    if (canvas) {
      drawDuelFlowChart(canvas, state.currentDuel, state.legIndex, state.arenaStep);
    }
  } else if (state.tab === 'compare') {
    const canvas = document.getElementById('compare-bar-canvas');
    if (canvas) {
      drawCompareDeltaChart(canvas, state.comparison);
    }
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
      state.currentDuel = runDuel(resolveBot(a, state.customParams), resolveBot(b, state.customParams), state.seed);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.arenaStep = 11;
      state.legIndex = 0;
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
      state.tab = 'replay';
      render();
      break;
    case 'open-replay':
      stopPlaying();
      state.replayLegIndex = state.legIndex;
      state.replayOrder = Math.max(1, Math.min(30, state.arenaStep || 1));
      state.tab = 'replay';
      render();
      break;
    case 'replay-load-seed': {
      const s = normalizeSeed(document.getElementById('inp-replay-seed')?.value ?? state.seed);
      state.seed = s;
      state.currentDuel = runDuel(resolveBot(state.botAId, state.customParams), resolveBot(state.botBId, state.customParams), s);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      const tie = state.currentDuel.legs[state.replayLegIndex].rounds.find((r) => r.reason === 'TIE_SEAT_A');
      state.replayOrder = tie ? tie.orderIndex : 1;
      render();
      break;
    }
    case 'replay-leg':
      state.replayLegIndex = Number(el.dataset.leg) === 1 ? 1 : 0;
      render();
      break;
    case 'replay-prev':
      state.replayOrder = Math.max(1, state.replayOrder - 1);
      render();
      break;
    case 'replay-next':
      state.replayOrder = Math.min(30, state.replayOrder + 1);
      render();
      break;
    case 'replay-jump':
      state.replayOrder = Number(el.dataset.order) || 1;
      render();
      break;
    case 'replay-next-tie': {
      const rounds = state.currentDuel.legs[state.replayLegIndex].rounds;
      const next = rounds.find((r) => r.reason === 'TIE_SEAT_A' && r.orderIndex > state.replayOrder)
        || rounds.find((r) => r.reason === 'TIE_SEAT_A');
      if (next) {
        state.replayOrder = next.orderIndex;
        render();
      } else {
        showToast('No Seat A tie-break in this leg');
      }
      break;
    }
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
      state.currentDuel = runDuel(resolveBot(a, state.customParams), resolveBot(b, state.customParams), state.seed);
      state.hashVerified = verifyDuelLogHash(state.currentDuel).valid;
      state.jsonDraft = exportDuelLogJSON(state.currentDuel);
      state.replayLegIndex = 0;
      const tie = state.currentDuel.legs[0].rounds.find((r) => r.reason === 'TIE_SEAT_A');
      state.replayOrder = tie ? tie.orderIndex : 1;
      state.tab = 'replay';
      render();
      break;
    }
    case 'export-json':
      downloadDuelJSON();
      break;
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
    if (evt.target.id === 'rng-ratio') {
      state.customParams.ratio = Number(evt.target.value);
      const lbl = document.getElementById('lbl-ratio');
      if (lbl) lbl.textContent = `${Math.round(state.customParams.ratio * 100)}%`;
    } else if (evt.target.id === 'rng-spread') {
      state.customParams.minSpread = Number(evt.target.value);
      const lbl = document.getElementById('lbl-spread');
      if (lbl) lbl.textContent = `${state.customParams.minSpread} pts`;
    } else if (evt.target.id === 'rng-yield') {
      state.customParams.minUnitYield = Number(evt.target.value);
      const lbl = document.getElementById('lbl-yield');
      if (lbl) lbl.textContent = Number(state.customParams.minUnitYield).toFixed(1);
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

  // Safe read-only diagnostic hook for automated testing (no eval / no mutation shortcuts)
  window.__BOTARENA_STATE__ = () => ({
    tab: state.tab,
    seed: state.currentDuel.seed,
    logHash: state.currentDuel.logHash,
    totals: state.currentDuel.totals,
    winner: state.currentDuel.winner,
    leaderboardTop: state.leaderboard.standings[0].name,
    compareDelta: state.comparison.scoreDelta,
    hashVerified: state.hashVerified,
  });

  render();
}

initBotArena();
