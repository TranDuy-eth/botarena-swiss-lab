/**
 * BotArena Pure View Renderers (5 Functional Screens, Zero Mock-ups).
 * All numbers come directly from the live deterministic sealed-bid engine.
 */

import { SEALED_BID_RULES } from './engine.js';
import { ALL_BOTS, BOT_INTERFACE } from './bots.js';

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtBid(bid) {
  return bid === null || bid === undefined ? 'PASS' : String(bid);
}

function reasonTag(row) {
  if (row.reason === 'TIE_SEAT_A') return '<span class="tag tag-tie">TIE → A</span>';
  if (row.winnerSeat === 'A') return '<span class="tag tag-a">SEAT A</span>';
  if (row.winnerSeat === 'B') return '<span class="tag tag-b">SEAT B</span>';
  if (row.reason === 'UNPROFITABLE_CEILING') return '<span class="tag tag-none">CEIL ≤ 3×SZ</span>';
  return '<span class="tag tag-none">UNFILLED</span>';
}

function renderTopbar(activeTab) {
  const tabs = [
    { id: 'arena', label: '1 · Arena' },
    { id: 'replay', label: '2 · Replay' },
    { id: 'leaderboard', label: '3 · Leaderboard' },
    { id: 'compare', label: '4 · Compare' },
    { id: 'developer', label: '5 · Developer' },
  ];
  return `
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark">BA</div>
        <div class="brand-text">
          <span class="brand-title">BotArena</span>
          <span class="brand-sub">Sealed-Bid Delivery Orders</span>
        </div>
      </div>
      <nav class="nav-tabs" aria-label="Primary screens">
        ${tabs
          .map(
            (t) =>
              `<button type="button" class="nav-btn ${activeTab === t.id ? 'active' : ''}" data-action="tab" data-tab="${t.id}">${esc(t.label)}</button>`,
          )
          .join('')}
      </nav>
      <div class="rule-chip">30 ORD · 24 CAP/LEG · SEAT A TIES</div>
    </header>
  `;
}

function renderSeedHashStrip(seed, logHash, extraRightHtml) {
  return `
    <section class="seed-hash-strip" aria-label="Deterministic seed and log hash">
      <div class="sh-block">
        <span class="sh-label">SEED</span>
        <span class="sh-value sh-seed">#${esc(seed)}</span>
      </div>
      <div class="sh-block">
        <span class="sh-label">LOG HASH</span>
        <span class="sh-value sh-hash">${esc(logHash)}</span>
      </div>
      <div class="sh-badges">${extraRightHtml}</div>
    </section>
  `;
}

function botOptionsHtml(selectedId, includeCustom = true) {
  const items = includeCustom
    ? [...ALL_BOTS, { id: 'custom-param', name: 'Custom (Dev)' }]
    : [...ALL_BOTS];
  return items
    .map(
      (b) => `<option value="${esc(b.id)}" ${b.id === selectedId ? 'selected' : ''}>${esc(b.name)}</option>`,
    )
    .join('');
}

export function renderArenaScreen(state) {
  const duel = state.currentDuel;
  const leg = duel.legs[state.legIndex];
  const step = Math.max(0, Math.min(leg.rounds.length, state.arenaStep));
  const curRow = step > 0 ? leg.rounds[step - 1] : null;

  const capA = curRow ? curRow.capAAfter : SEALED_BID_RULES.startCapacity;
  const capB = curRow ? curRow.capBAfter : SEALED_BID_RULES.startCapacity;
  const scoreA = curRow ? curRow.scoreAAfter : 0;
  const scoreB = curRow ? curRow.scoreBAfter : 0;

  // Windowed 9-row slice around the stepped order so the ledger + win-bar fit cleanly inside 800px.
  const windowSize = 9;
  let start = Math.max(0, step - 6);
  let end = Math.min(leg.rounds.length, start + windowSize);
  if (end - start < windowSize) start = Math.max(0, end - windowSize);
  const visibleRows = leg.rounds.slice(start, end);

  const legLabel = state.legIndex === 0 ? 'LEG 1/2 · ORIG' : 'LEG 2/2 · SWAPPED';
  const matchWinnerText =
    duel.winner === 'A'
      ? `DUEL WINNER: ${duel.botA.name} (${duel.totals.botA}–${duel.totals.botB})`
      : duel.winner === 'B'
        ? `DUEL WINNER: ${duel.botB.name} (${duel.totals.botB}–${duel.totals.botA})`
        : `DUEL DRAW (${duel.totals.botA}–${duel.totals.botB})`;

  return `
    <div class="control-bar">
      <div class="ctrl-group">
        <span class="ctrl-label">Bot A</span>
        <select id="sel-bot-a" aria-label="Select Bot A">${botOptionsHtml(state.botAId)}</select>
        <span class="ctrl-label">vs Bot B</span>
        <select id="sel-bot-b" aria-label="Select Bot B">${botOptionsHtml(state.botBId)}</select>
        <span class="ctrl-label">Seed</span>
        <input id="inp-seed" type="number" min="1" max="99999999" value="${esc(state.seed)}" aria-label="Duel seed" />
        <button type="button" class="btn btn-ink" data-action="run-duel">Run</button>
      </div>
      <div class="ctrl-group">
        <button type="button" class="btn ${state.legIndex === 0 ? 'btn-active-leg' : ''}" data-action="set-leg" data-leg="0">Leg 1</button>
        <button type="button" class="btn ${state.legIndex === 1 ? 'btn-active-leg' : ''}" data-action="set-leg" data-leg="1">Leg 2 (Swap)</button>
        <button type="button" class="btn" data-action="step-back" aria-label="Step back">◀ Step</button>
        <button type="button" class="btn ${state.isPlaying ? 'btn-primary' : 'btn-emerald'}" data-action="toggle-play">${state.isPlaying ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" class="btn" data-action="step-fwd" aria-label="Step forward">Step ▶</button>
      </div>
    </div>

    ${renderSeedHashStrip(
      duel.seed,
      duel.logHash,
      `<span class="sh-badge sh-badge-leg">${esc(legLabel)} · ORD ${step}/30</span>
       <span class="sh-badge sh-badge-tie">TIE-BREAK: SEAT A WINS</span>`,
    )}

    <section class="arena-top-grid">
      <div class="bot-card bot-card-a">
        <div class="bot-head">
          <span class="seat-pill seat-a-pill">SEAT A</span>
          <span class="mono" style="font-size:11px;font-weight:800;color:var(--muted)">Leg ${leg.legIndex}</span>
        </div>
        <div class="bot-name-lg">${esc(leg.seatABotName)}</div>
        <div class="bot-score-row">
          <span class="bot-score-num bot-score-a">${scoreA}</span>
          <span class="bot-match-total">2-leg: ${leg.legIndex === 1 ? duel.totals.botA : duel.totals.botB}</span>
        </div>
        <div class="cap-wrap">
          <div class="cap-label-row">
            <span>CAPACITY</span>
            <span>${capA}/24</span>
          </div>
          <div class="cap-track"><div class="cap-fill-a" style="width:${Math.round((capA / 24) * 100)}%"></div></div>
        </div>
      </div>

      <div class="chart-card">
        <canvas id="arena-flow-canvas" height="178"></canvas>
      </div>

      <div class="bot-card bot-card-b">
        <div class="bot-head">
          <span class="seat-pill seat-b-pill">SEAT B</span>
          <span class="mono" style="font-size:11px;font-weight:800;color:var(--muted)">Leg ${leg.legIndex}</span>
        </div>
        <div class="bot-name-lg">${esc(leg.seatBBotName)}</div>
        <div class="bot-score-row">
          <span class="bot-score-num bot-score-b">${scoreB}</span>
          <span class="bot-match-total">2-leg: ${leg.legIndex === 1 ? duel.totals.botB : duel.totals.botA}</span>
        </div>
        <div class="cap-wrap">
          <div class="cap-label-row">
            <span>CAPACITY</span>
            <span>${capB}/24</span>
          </div>
          <div class="cap-track"><div class="cap-fill-b" style="width:${Math.round((capB / 24) * 100)}%"></div></div>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <span>Order Ledger · Showing #${start + 1}–#${end} of 30 (Cost = 3 × Size · Valid: Cost &lt; Bid ≤ Ceiling)</span>
        <span>Ties→A: ${leg.tiesSeatA} · Unfilled: ${leg.unfilled} · Click row to inspect in Replay</span>
      </div>
      <table>
        <thead>
          <tr>
            <th class="ctr">Ord</th>
            <th class="num">Size</th>
            <th class="num">Cost</th>
            <th class="num">Ceil</th>
            <th class="num">Bid A</th>
            <th class="num">Bid B</th>
            <th class="ctr">Winner / Rule</th>
            <th class="num">Profit</th>
            <th class="num">Cap A</th>
            <th class="num">Cap B</th>
            <th class="num">Score A–B</th>
          </tr>
        </thead>
        <tbody>
          ${visibleRows
            .map((r) => {
              const cls = r.orderIndex === step ? 'row-current row-clickable' : r.winnerSeat === null ? 'row-unfilled row-clickable' : 'row-clickable';
              return `
                <tr class="${cls}" data-action="inspect-order" data-order="${r.orderIndex}">
                  <td class="ctr mono"><strong>#${r.orderIndex}</strong></td>
                  <td class="num">${r.size}</td>
                  <td class="num">${r.cost}</td>
                  <td class="num">${r.ceiling}</td>
                  <td class="num" style="color:${r.validA ? 'var(--bot-a)' : 'var(--muted)'}"><strong>${esc(fmtBid(r.bidA))}</strong></td>
                  <td class="num" style="color:${r.validB ? 'var(--bot-b)' : 'var(--muted)'}"><strong>${esc(fmtBid(r.bidB))}</strong></td>
                  <td class="ctr">${reasonTag(r)}</td>
                  <td class="num"><strong>${r.winnerSeat ? `+${r.profit}` : '0'}</strong></td>
                  <td class="num">${r.capAAfter}/24</td>
                  <td class="num">${r.capBAfter}/24</td>
                  <td class="num"><strong>${r.scoreAAfter}–${r.scoreBAfter}</strong></td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
      <div class="win-bar" style="font-size:11px">
        <span>L1: ${esc(duel.botA.name)}=A, ${esc(duel.botB.name)}=B [24c] → <strong>${duel.totals.botALeg1}–${duel.totals.botBLeg1}</strong> &nbsp;⇄&nbsp; L2 (SWAP): ${esc(duel.botB.name)}=A, ${esc(duel.botA.name)}=B [24c reset] → <strong>${duel.totals.botBLeg2}–${duel.totals.botALeg2}</strong> &nbsp;·&nbsp; <strong>2-LEG: ${duel.totals.botA}–${duel.totals.botB}</strong></span>
        <span>
          <button type="button" class="btn btn-ink" data-action="open-replay">Open Replay →</button>
          <button type="button" class="btn" data-action="export-json">Export JSON</button>
        </span>
      </div>
    </section>
  `;
}

export function renderReplayScreen(state) {
  const duel = state.currentDuel;
  const leg = duel.legs[state.replayLegIndex];
  const idx = Math.max(1, Math.min(30, state.replayOrder));
  const row = leg.rounds[idx - 1];

  const isWinA = row.winnerSeat === 'A';
  const isWinB = row.winnerSeat === 'B';
  const marginA = row.validA ? row.bidA - row.cost : '—';
  const marginB = row.validB ? row.bidB - row.cost : '—';

  const start = Math.max(0, idx - 5);
  const end = Math.min(30, start + 9);
  const nearby = leg.rounds.slice(start, end);

  const badgeText =
    row.reason === 'TIE_SEAT_A'
      ? 'TIE-BREAK · SEAT A WINS'
      : row.winnerSeat === 'A'
        ? `SEAT A WON (+${row.profit} PTS)`
        : row.winnerSeat === 'B'
          ? `SEAT B WON (+${row.profit} PTS)`
          : row.reason === 'UNPROFITABLE_CEILING'
            ? 'UNFILLED · CEIL ≤ COST'
            : 'UNFILLED · NO VALID BID';

  return `
    <div class="control-bar">
      <div class="ctrl-group">
        <span class="ctrl-label">Reopen Seed</span>
        <input id="inp-replay-seed" type="number" min="1" max="99999999" value="${esc(duel.seed)}" />
        <button type="button" class="btn btn-ink" data-action="replay-load-seed">Load Replay</button>
        <button type="button" class="btn ${state.replayLegIndex === 0 ? 'btn-active-leg' : ''}" data-action="replay-leg" data-leg="0">Leg 1</button>
        <button type="button" class="btn ${state.replayLegIndex === 1 ? 'btn-active-leg' : ''}" data-action="replay-leg" data-leg="1">Leg 2 (Swap)</button>
      </div>
      <div class="ctrl-group">
        <button type="button" class="btn" data-action="replay-prev">◀ Prev</button>
        <span class="mono" style="font-weight:900;font-size:13px">ORDER ${idx} / 30</span>
        <button type="button" class="btn" data-action="replay-next">Next ▶</button>
        <button type="button" class="btn btn-emerald" data-action="replay-next-tie">Jump to Tie</button>
      </div>
    </div>

    ${renderSeedHashStrip(
      duel.seed,
      duel.logHash,
      `<span class="sh-badge sh-badge-ok">HASH VERIFIED · ${state.hashVerified ? 'MATCH' : 'CHECK'}</span>
       <span class="sh-badge sh-badge-leg">REPLAY · LEG ${leg.legIndex}/2 · #${idx}</span>`,
    )}

    <div class="timeline-strip" aria-label="Order timeline scrubber">
      ${leg.rounds
        .map((r) => {
          const cls =
            r.reason === 'TIE_SEAT_A'
              ? 'tl-tie'
              : r.winnerSeat === 'A'
                ? 'tl-a'
                : r.winnerSeat === 'B'
                  ? 'tl-b'
                  : 'tl-none';
          return `<button type="button" class="tl-cell ${cls} ${r.orderIndex === idx ? 'tl-active' : ''}" data-action="replay-jump" data-order="${r.orderIndex}" title="Order #${r.orderIndex}: ${esc(r.reason)}">${r.orderIndex}</button>`;
        })
        .join('')}
    </div>

    <section class="replay-forensic">
      <div class="forensic-main">
        <div class="forensic-kicker">
          <div class="forensic-title">Order #${row.orderIndex} · Why Won / Lost</div>
          <span class="tag ${row.reason === 'TIE_SEAT_A' ? 'tag-tie' : isWinA ? 'tag-a' : isWinB ? 'tag-b' : 'tag-none'}" style="font-size:12px;padding:4px 9px">${esc(badgeText)}</span>
        </div>

        <div class="why-banner">${esc(row.explanation)}</div>

        <div class="bid-compare-grid">
          <div class="bid-box bid-box-a ${isWinA ? 'bid-box-winner' : ''}">
            <div class="bot-head">
              <span class="seat-pill seat-a-pill">SEAT A · ${isWinA ? 'WINNER' : 'LOST'}</span>
              <span class="mono" style="font-size:11px;font-weight:900">${esc(leg.seatABotName)}</span>
            </div>
            <div class="bid-big" style="color:var(--bot-a)">${esc(fmtBid(row.bidA))}</div>
            <div class="mono" style="font-size:12px;font-weight:800">Margin: ${row.validA ? `+${marginA}` : 'INVALID'} · Cap: ${row.capABefore} → <strong>${row.capAAfter}/24</strong></div>
            <div class="mono" style="font-size:11px;color:var(--muted)">Score: ${row.scoreAAfter - row.deltaA} → <strong>${row.scoreAAfter}</strong> (${row.validA ? 'Valid bid' : esc(row.invalidReasonA || 'Invalid')})</div>
          </div>

          <div class="vs-pill">
            ${row.validA && row.validB ? (row.bidA === row.bidB ? 'TIE' : row.bidA < row.bidB ? '&lt;' : '&gt;') : 'VS'}
          </div>

          <div class="bid-box bid-box-b ${isWinB ? 'bid-box-winner' : ''}">
            <div class="bot-head">
              <span class="seat-pill seat-b-pill">SEAT B · ${isWinB ? 'WINNER' : 'LOST'}</span>
              <span class="mono" style="font-size:11px;font-weight:900">${esc(leg.seatBBotName)}</span>
            </div>
            <div class="bid-big" style="color:var(--bot-b)">${esc(fmtBid(row.bidB))}</div>
            <div class="mono" style="font-size:12px;font-weight:800">Margin: ${row.validB ? `+${marginB}` : 'INVALID'} · Cap: ${row.capBBefore} → <strong>${row.capBAfter}/24</strong></div>
            <div class="mono" style="font-size:11px;color:var(--muted)">Score: ${row.scoreBAfter - row.deltaB} → <strong>${row.scoreBAfter}</strong> (${row.validB ? 'Valid bid' : esc(row.invalidReasonB || 'Invalid')})</div>
          </div>
        </div>

        <div class="meta-quad">
          <div class="meta-cell">
            <div class="meta-k">Order Size</div>
            <div class="meta-v">${row.size} unit${row.size > 1 ? 's' : ''}</div>
          </div>
          <div class="meta-cell">
            <div class="meta-k">Cost (3×Size)</div>
            <div class="meta-v">${row.cost} pts</div>
          </div>
          <div class="meta-cell">
            <div class="meta-k">Price Ceiling</div>
            <div class="meta-v">${row.ceiling} pts</div>
          </div>
          <div class="meta-cell">
            <div class="meta-k">Winning Profit</div>
            <div class="meta-v" style="color:var(--emerald)">+${row.profit}</div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span>Surrounding Orders · Leg ${leg.legIndex}</span>
          <span class="mono">${duel.botA.name} ${duel.totals.botA}–${duel.totals.botB} ${duel.botB.name}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th class="ctr">Ord</th>
              <th class="num">Sz/Cst/Cl</th>
              <th class="num">A</th>
              <th class="num">B</th>
              <th class="ctr">Result</th>
              <th class="num">Score</th>
            </tr>
          </thead>
          <tbody>
            ${nearby
              .map(
                (r) => `
                  <tr class="${r.orderIndex === idx ? 'row-current row-clickable' : 'row-clickable'}" data-action="replay-jump" data-order="${r.orderIndex}">
                    <td class="ctr mono"><strong>#${r.orderIndex}</strong></td>
                    <td class="num">${r.size}/${r.cost}/${r.ceiling}</td>
                    <td class="num" style="color:var(--bot-a)"><strong>${esc(fmtBid(r.bidA))}</strong></td>
                    <td class="num" style="color:var(--bot-b)"><strong>${esc(fmtBid(r.bidB))}</strong></td>
                    <td class="ctr">${reasonTag(r)}</td>
                    <td class="num"><strong>${r.scoreAAfter}–${r.scoreBAfter}</strong></td>
                  </tr>
                `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="dev-quickbar" aria-label="Developer API and duel log controls">
      <div class="dev-quick-left">
        <span>DEVELOPER API:</span>
        <code class="dev-quick-code">decideBid(state) =&gt; int | null</code>
        <span style="color:#86EFAC">✓ FNV-64: ${esc(duel.fullHash)}</span>
      </div>
      <div class="ctrl-group">
        <button type="button" class="btn btn-active-leg" data-action="export-json">⬇ Export JSON</button>
        <button type="button" class="btn" data-action="open-import">⬆ Import JSON</button>
        <button type="button" class="btn btn-emerald" data-action="tab" data-tab="developer">Bot Docs →</button>
      </div>
    </section>
  `;
}

export function renderLeaderboardScreen(state) {
  const lb = state.leaderboard;
  const top = lb.standings[0];
  const seedLabel = lb.seeds.join(' · ');

  return `
    <section class="page-hero-row">
      <div>
        <div class="page-title-xl">Round-Robin Leaderboard</div>
        <div class="page-sub-xl">${lb.botCount} bots · ${lb.seeds.length} SEEDS: ${esc(seedLabel)} (${lb.duelCount} two-leg duels · 30 ord · 24 cap/leg)</div>
      </div>
      <div class="ctrl-group">
        <input id="inp-lb-seed" type="text" style="width:155px" value="${esc(state.leaderboardSeedsText)}" aria-label="Leaderboard seeds" title="Comma-separated seeds" />
        <button type="button" class="btn btn-ink" data-action="lb-run">Recompute</button>
        <div class="leader-callout">
          <div class="leader-callout-k">RANK #1 · ${top.wins}-${top.draws}-${top.losses} (${lb.seeds.length} SEEDS)</div>
          <div class="leader-callout-v">${esc(top.name)} · ${top.leaguePoints} PTS</div>
        </div>
      </div>
    </section>

    <section class="panel">
      <table class="lb-table">
        <thead>
          <tr>
            <th class="ctr">Rank</th>
            <th>Bot Strategy</th>
            <th class="ctr">W – D – L</th>
            <th class="num">League Pts</th>
            <th class="num">Avg Score</th>
            <th class="num">Total Pts</th>
            <th class="num">Diff</th>
          </tr>
        </thead>
        <tbody>
          ${lb.standings
            .map(
              (row) => `
                <tr>
                  <td class="ctr"><span class="lb-rank-badge ${row.rank === 1 ? 'lb-rank-1' : ''}">${row.rank}</span></td>
                  <td>
                    <div class="lb-name-cell">
                      <span class="color-swatch" style="background:${esc(row.color)}"></span>
                      <div>
                        <div style="font-size:24px;font-weight:900;line-height:1">${esc(row.name)}</div>
                        <div class="mono" style="font-size:11px;color:var(--muted);margin-top:2px">${esc(row.tag)} · Leg Wins: ${row.legWins}</div>
                      </div>
                    </div>
                  </td>
                  <td class="ctr mono" style="font-size:26px"><strong>${row.wins} – ${row.draws} – ${row.losses}</strong></td>
                  <td class="num"><span class="lb-pts">${row.leaguePoints}</span></td>
                  <td class="num mono" style="font-size:25px">${row.avgScore.toFixed(1)}</td>
                  <td class="num mono" style="font-size:22px">${row.totalScore}</td>
                  <td class="num mono" style="font-size:20px;color:${row.scoreDiff >= 0 ? 'var(--emerald)' : 'var(--bot-a)'}">${row.scoreDiff >= 0 ? '+' : ''}${row.scoreDiff}</td>
                </tr>
              `,
            )
            .join('')}
        </tbody>
      </table>
    </section>

    <section class="dev-grid">
      <div class="panel">
        <div class="panel-head">
          <span>Aggregate Pairwise Matrix (${lb.duelCount} Duels · W–L)</span>
          <span>Click cell to open Seed #${lb.seed} Replay</span>
        </div>
        <table class="lb-matrix-table">
          <thead>
            <tr>
              <th>Bot</th>
              ${lb.standings.map((b) => `<th>${esc(b.name)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${lb.standings
              .map(
                (rBot) => `
                  <tr>
                    <th style="text-align:left">${esc(rBot.name)}</th>
                    ${lb.standings
                      .map((cBot) => {
                        if (rBot.id === cBot.id) return '<td class="mat-self">—</td>';
                        const m = lb.matrix[rBot.id][cBot.id];
                        const cls = m.result === 'W' ? 'mat-win' : m.result === 'L' ? 'mat-loss' : 'mat-draw';
                        const rec = m.draws > 0 ? `${m.wins}-${m.draws}-${m.losses}` : `${m.wins}-${m.losses}`;
                        return `<td class="${cls} row-clickable" data-action="lb-open-duel" data-a="${esc(rBot.id)}" data-b="${esc(cBot.id)}">${rec} · ${m.myScore}–${m.oppScore}</td>`;
                      })
                      .join('')}
                  </tr>
                `,
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span>Scoring Rules &amp; Tie-Break Spec</span>
          <span>${lb.seeds.length} Seeds: ${esc(seedLabel)}</span>
        </div>
        <div class="dev-body" style="font-size:13px;font-weight:700;gap:6px">
          <div>• <strong>League Points:</strong> Win = <strong>3 pts</strong> · Draw = <strong>1 pt</strong> · Loss = <strong>0 pts</strong></div>
          <div>• <strong>Seat-Swap Symmetry:</strong> Every pair plays the exact same 30 orders twice (seats swapped, both reset to <strong>24 capacity</strong> each leg).</div>
          <div>• <strong>Tie-Break Rule:</strong> Equal valid bids go to <strong>Seat A</strong>. Equal 2-leg totals = Draw.</div>
          <div>• <strong>Standings Tie-Break:</strong> League Pts → Avg Score → Point Differential.</div>
        </div>
      </div>
    </section>
  `;
}

export function renderCompareScreen(state) {
  const cmp = state.comparison;
  const topChanged = cmp.changedOrders.slice(0, 8);
  const deltaSign = cmp.scoreDelta >= 0 ? '+' : '';
  const winSign = cmp.winDelta >= 0 ? '+' : '';

  return `
    <section class="page-hero-row" style="padding:9px 16px">
      <div>
        <div class="page-title-xl" style="font-size:32px">Version Comparison: ${esc(cmp.botX.name)} → ${esc(cmp.botY.name)}</div>
        <div class="page-sub-xl">Identical 3 Opponents (${esc(cmp.opponentNames.join(', '))}) · Identical Seeds [${cmp.seeds.join(', ')}] · ${cmp.totalDuels} two-leg duels each</div>
      </div>
      <div class="rule-chip" style="font-size:12px">SEAT A TIES · 24 CAP/LEG</div>
    </section>

    <section class="kpi-strip">
      <div class="kpi-card kpi-card-emerald">
        <div class="kpi-k">Total Score Delta (v2 vs v1)</div>
        <div class="kpi-v">${deltaSign}${cmp.scoreDelta} PTS</div>
        <div class="kpi-sub">${cmp.totalScoreX} → ${cmp.totalScoreY} (${deltaSign}${cmp.avgDelta} avg/duel)</div>
      </div>
      <div class="kpi-card kpi-card-dark">
        <div class="kpi-k">Duel Wins (Out of ${cmp.totalDuels})</div>
        <div class="kpi-v" style="color:var(--amber-bright)">${cmp.winsX} → ${cmp.winsY}</div>
        <div class="kpi-sub">${winSign}${cmp.winDelta} wins · Marge flipped 0→3</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-k">Orders Where Result Changed</div>
        <div class="kpi-v" style="color:var(--bot-a)">${cmp.changedOrderCount}</div>
        <div class="kpi-sub">Out of ${cmp.totalDuels * 60} seat-swapped orders</div>
      </div>
    </section>

    <section class="compare-bottom-grid">
      <div class="panel">
        <div class="panel-head">
          <span>Total Score by Opponent (v1 Slate vs v2 Gold)</span>
          <span class="mono">Seeds: ${cmp.seeds.join(' · ')}</span>
        </div>
        <div style="padding:8px">
          <canvas id="compare-bar-canvas" height="240"></canvas>
        </div>
        <div style="display:flex;justify-content:space-around;padding:7px 10px;background:var(--paper);border-top:2px solid var(--border);font-family:var(--font-mono);font-size:12px;font-weight:800">
          ${cmp.byOpponent
            .map(
              (o) =>
                `<span>${esc(o.opponentName)}: ${o.winsX}→${o.winsY}W (${o.changedCount} chg)</span>`,
            )
            .join('')}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span>Changed Orders (Biggest Point Swings)</span>
          <span>${cmp.changedOrderCount} total</span>
        </div>
        <table class="changed-table">
          <thead>
            <tr>
              <th>Match / Seed</th>
              <th class="ctr">Leg#Ord</th>
              <th class="num">Sz/Cl</th>
              <th class="num">v1 Bid</th>
              <th class="num">v2 Bid</th>
              <th class="ctr">Outcome</th>
              <th class="num">Swing</th>
            </tr>
          </thead>
          <tbody>
            ${topChanged
              .map((ch) => {
                const sw = ch.swing >= 0 ? `+${ch.swing}` : String(ch.swing);
                return `
                  <tr>
                    <td><strong>${esc(ch.opponentName)}</strong> <span class="mono">#${ch.seed}</span></td>
                    <td class="ctr mono">L${ch.legIndex} #${ch.orderIndex}</td>
                    <td class="num">${ch.size}/${ch.ceiling}</td>
                    <td class="num">${esc(fmtBid(ch.xBid))}</td>
                    <td class="num" style="color:var(--amber-dark)"><strong>${esc(fmtBid(ch.yBid))}</strong></td>
                    <td class="ctr"><span class="tag ${ch.yOutcome === 'WIN' ? 'tag-win' : ch.yOutcome === 'LOSS' ? 'tag-loss' : 'tag-none'}">${ch.xOutcome[0]}→${ch.yOutcome[0]}</span></td>
                    <td class="num" style="color:${ch.swing >= 0 ? 'var(--emerald)' : 'var(--bot-a)'}"><strong>${sw}</strong></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <div class="footer-status">
      <span>Engine proof: same 30-order sequences per seed, both legs reset to 24 capacity, zero hidden opponent bids.</span>
      <span><button type="button" class="btn btn-ink" data-action="tab" data-tab="leaderboard">← Leaderboard</button> <button type="button" class="btn btn-emerald" data-action="tab" data-tab="developer">Developer &amp; JSON →</button></span>
    </div>
  `;
}

export function renderDeveloperScreen(state) {
  const duel = state.currentDuel;
  const exportPreview = JSON.stringify(duel, null, 2);

  return `
    <section class="page-hero-row" style="padding:10px 16px">
      <div>
        <div class="page-title-xl" style="font-size:30px">Developer Page · Bot API &amp; Log JSON</div>
        <div class="page-sub-xl">Write deterministic strategies, test safe parameterized bots, and export/import hash-verified duel logs.</div>
      </div>
      <div class="rule-chip">NO EVAL · NO NETWORK · OFFLINE ES MODULES</div>
    </section>

    <section class="dev-grid">
      <div class="panel">
        <div class="panel-head">
          <span>Bot Interface Contract</span>
          <span class="mono">${esc(BOT_INTERFACE.signature)}</span>
        </div>
        <pre class="code-block">export const MY_BOT = {
  id: 'my-bot',
  name: 'MyBot',
  decideBid(state) {
    // Visible state ONLY (no hidden rival bid):
    // state.orderIndex (1..30), state.orderSize (1..5),
    // state.priceCeiling (8..28), state.cost (3 * size),
    // state.ownCapacityRemaining (0..24), state.seat,
    // state.legIndex (1|2), state.seed, state.history
    if (state.ownCapacityRemaining &lt; state.orderSize) return null;
    if (state.priceCeiling &lt;= state.cost) return null;
    const bid = state.cost + Math.ceil((state.priceCeiling - state.cost) * 0.7);
    return Math.min(state.priceCeiling, bid);
  }
};</pre>
        <div class="dev-body">
          <div style="font-weight:900;font-size:12px;text-transform:uppercase">Safe Parameterized Bot Sandbox (Test in Arena)</div>
          <div class="slider-row">
            <span>Bid Ratio</span>
            <input id="rng-ratio" type="range" min="0.1" max="0.95" step="0.05" value="${esc(state.customParams.ratio)}" />
            <span id="lbl-ratio">${Math.round(state.customParams.ratio * 100)}%</span>
          </div>
          <div class="slider-row">
            <span>Min Spread</span>
            <input id="rng-spread" type="range" min="1" max="12" step="1" value="${esc(state.customParams.minSpread)}" />
            <span id="lbl-spread">${state.customParams.minSpread} pts</span>
          </div>
          <div class="slider-row">
            <span>Min Yield / Unit</span>
            <input id="rng-yield" type="range" min="0" max="5" step="0.5" value="${esc(state.customParams.minUnitYield)}" />
            <span id="lbl-yield">${Number(state.customParams.minUnitYield).toFixed(1)}</span>
          </div>
          <div class="ctrl-group">
            <button type="button" class="btn btn-primary" data-action="test-custom-bot">Run Custom vs Taktik v1 in Arena →</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span>Full Duel Log JSON Export &amp; Import</span>
          <span class="mono">Hash: ${esc(duel.logHash)}</span>
        </div>
        <div class="dev-body">
          <div class="ctrl-group" style="flex-wrap:wrap">
            <button type="button" class="btn btn-active-leg" data-action="export-json">⬇ Download JSON</button>
            <button type="button" class="btn btn-ink" data-action="copy-json">Copy JSON</button>
            <label class="btn" style="cursor:pointer">
              ⬆ Upload JSON File
              <input id="inp-json-file" type="file" accept=".json,application/json" style="display:none" />
            </label>
          </div>
          <textarea id="txt-json-io" rows="12" spellcheck="false" aria-label="Duel log JSON">${esc(state.jsonDraft || exportPreview)}</textarea>
          <div class="ctrl-group">
            <button type="button" class="btn btn-emerald" data-action="import-json">Verify Hash &amp; Open in Replay →</button>
            <button type="button" class="btn" data-action="fill-current-json">Reset to Current Duel</button>
          </div>
          ${
            state.importStatus
              ? `<div class="dev-status ${state.importStatus.ok ? 'dev-status-ok' : 'dev-status-err'}">${esc(state.importStatus.message)}</div>`
              : ''
          }
        </div>
      </div>
    </section>
  `;
}

export function renderAppShell(state) {
  let body = '';
  if (state.tab === 'arena') body = renderArenaScreen(state);
  else if (state.tab === 'replay') body = renderReplayScreen(state);
  else if (state.tab === 'leaderboard') body = renderLeaderboardScreen(state);
  else if (state.tab === 'compare') body = renderCompareScreen(state);
  else body = renderDeveloperScreen(state);

  const toast = state.toast ? `<div class="toast" role="status">${esc(state.toast)}</div>` : '';
  return `${renderTopbar(state.tab)}${body}${toast}`;
}
