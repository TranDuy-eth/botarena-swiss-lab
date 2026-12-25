/**
 * BotArena Offline Canvas Telemetry Renderer.
 * Renders crisp DPR-scaled dual-leg seat-swapped score progression and v1-vs-v2 comparison bars.
 */

export function drawDuelFlowChart(canvas, duel, legIdx, step, cA = '#D9381E', cB = '#0F766E') {
  if (!canvas || !duel?.legs?.length) return;
  const { ctx, width, height } = setupCanvas(canvas, 158);
  const activeLegIndex = legIdx;
  const currentStep = step;
  const colorA = cA;
  const colorB = cB;

  const leg1 = duel.legs[0];
  const leg2 = duel.legs[1];
  const totalOrders = leg1.rounds.length + leg2.rounds.length;
  const pad = { top: 24, right: 82, bottom: 28, left: 42 };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = Math.max(60, height - pad.top - pad.bottom);

  const ptsA = [0];
  const ptsB = [0];
  const ties = [];
  const unfilled = [];

  for (const r of leg1.rounds) {
    ptsA.push(r.scoreAAfter);
    ptsB.push(r.scoreBAfter);
    if (r.reason === 'TIE_SEAT_A') ties.push({ x: r.orderIndex, y: r.scoreAAfter });
    if (r.winnerSeat === null) unfilled.push(r.orderIndex);
  }
  const l1A = leg1.scoreSeatA;
  const l1B = leg1.scoreSeatB;
  for (const r of leg2.rounds) {
    const gIdx = leg1.rounds.length + r.orderIndex;
    ptsA.push(l1A + r.scoreBAfter);
    ptsB.push(l1B + r.scoreAAfter);
    if (r.reason === 'TIE_SEAT_A') ties.push({ x: gIdx, y: l1B + r.scoreAAfter });
    if (r.winnerSeat === null) unfilled.push(gIdx);
  }

  const maxScore = Math.max(40, ptsA[ptsA.length - 1], ptsB[ptsB.length - 1]);
  const yMax = Math.ceil(maxScore / 40) * 40;
  const globalStep = activeLegIndex === 0
    ? Math.max(0, Math.min(leg1.rounds.length, currentStep))
    : leg1.rounds.length + Math.max(0, Math.min(leg2.rounds.length, currentStep));

  const xOf = (idx) => pad.left + (idx / totalOrders) * plotW;
  const yOf = (val) => pad.top + plotH - (val / yMax) * plotH;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle shaded tint on Leg 2 (swapped half)
  const swapX = xOf(leg1.rounds.length);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.09)';
  ctx.fillRect(swapX, pad.top, pad.left + plotW - swapX, plotH);

  // Horizontal gridlines
  ctx.strokeStyle = '#E2DDD2';
  ctx.lineWidth = 1;
  ctx.font = '700 10px "Cascadia Mono", Consolas, ui-monospace, monospace';
  ctx.fillStyle = '#4B525E';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = Math.round((yMax / 4) * i);
    const y = Math.round(yOf(v)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillText(String(v), pad.left - 7, y);
  }

  // X-axis ticks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const [idx, label] of [[0, '0'], [10, 'L1 #10'], [20, 'L1 #20'], [30, 'SWAP'], [40, 'L2 #10'], [50, 'L2 #20'], [60, 'L2 #30']]) {
    ctx.fillStyle = idx === 30 ? '#92400E' : '#4B525E';
    ctx.font = idx === 30
      ? '900 10px "Cascadia Mono", Consolas, ui-monospace, monospace'
      : '700 10px "Cascadia Mono", Consolas, ui-monospace, monospace';
    ctx.fillText(label, xOf(idx), pad.top + plotH + 6);
  }

  // Unfilled ticks along bottom
  for (const ux of unfilled) {
    ctx.fillStyle = ux <= globalStep ? '#64748B' : '#DDD6C9';
    ctx.fillRect(xOf(ux) - 1.5, pad.top + plotH - 5, 3, 5);
  }

  // Vertical Leg 2 Seat Swap / 24-cap reset divider
  ctx.save();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.moveTo(swapX, pad.top);
  ctx.lineTo(swapX, pad.top + plotH);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#FEF3C7';
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 1.2;
  const badgeW = 148;
  ctx.fillRect(swapX - badgeW / 2, pad.top + 5, badgeW, 16);
  ctx.strokeRect(swapX - badgeW / 2, pad.top + 5, badgeW, 16);
  ctx.fillStyle = '#92400E';
  ctx.font = '900 9px "Cascadia Mono", Consolas, ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⇄ SEAT SWAP · 24c RESET', swapX, pad.top + 13);

  const drawSeries = (arr, color, dashed, upTo) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 1.8 : 3.2;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(xOf(0), yOf(arr[0]));
    for (let i = 1; i <= upTo; i++) ctx.lineTo(xOf(i), yOf(arr[i]));
    ctx.stroke();
    ctx.restore();
  };

  drawSeries(ptsA, 'rgba(217,56,30,0.28)', true, totalOrders);
  drawSeries(ptsB, 'rgba(15,118,110,0.28)', true, totalOrders);
  drawSeries(ptsA, colorA, false, globalStep);
  drawSeries(ptsB, colorB, false, globalStep);

  // Seat A tie-break diamonds
  for (const t of ties) {
    if (t.x > globalStep) continue;
    const x = xOf(t.x);
    const y = yOf(t.y);
    ctx.fillStyle = '#FBBF24';
    ctx.strokeStyle = '#14161B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y - 5);
    ctx.lineTo(x + 5, y);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x - 5, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Exact live step cursor needle aligned to globalStep
  const curX = Math.round(xOf(globalStep)) + 0.5;
  ctx.save();
  ctx.strokeStyle = '#14161B';
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(curX, pad.top);
  ctx.lineTo(curX, pad.top + plotH);
  ctx.stroke();
  ctx.restore();

  // Crisp active step pill anchored at cursor top
  const stepTag = activeLegIndex === 0 ? `L1 #${currentStep}` : `L2 #${currentStep}`;
  ctx.font = '900 9.5px "Cascadia Mono", Consolas, ui-monospace, monospace';
  const tagW = Math.max(46, ctx.measureText(stepTag).width + 10);
  const tagX = Math.max(pad.left, Math.min(pad.left + plotW - tagW, curX - tagW / 2));
  ctx.fillStyle = '#14161B';
  ctx.fillRect(tagX, pad.top + 3, tagW, 15);
  ctx.fillStyle = '#FBBF24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stepTag, tagX + tagW / 2, pad.top + 10.5);

  const drawDot = (x, y, fill) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#14161B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  drawDot(curX, yOf(ptsA[globalStep]), colorA);
  drawDot(curX, yOf(ptsB[globalStep]), colorB);

  // Right-edge direct final 2-leg total labels
  const finA = ptsA[totalOrders];
  const finB = ptsB[totalOrders];
  let la = yOf(finA);
  let lb = yOf(finB);
  if (Math.abs(la - lb) < 18) {
    const mid = (la + lb) / 2;
    la = mid - 9;
    lb = mid + 9;
  }
  ctx.font = '900 11px "Cascadia Mono", Consolas, ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colorA;
  ctx.fillText(`A→ ${finA}`, pad.left + plotW + 7, la);
  ctx.fillStyle = colorB;
  ctx.fillText(`B→ ${finB}`, pad.left + plotW + 7, lb);

  // Header legend
  ctx.fillStyle = '#14161B';
  ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`DUAL-LEG MATCH  ·  ${duel.botA.name} vs ${duel.botB.name}  (${stepTag}: ${ptsA[globalStep]}–${ptsB[globalStep]})`, pad.left, 5);

  ctx.fillStyle = '#4B525E';
  ctx.font = '800 10px "Cascadia Mono", Consolas, ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText('◆ TIE→A', width - 8, 5);

  // Crisp axes
  ctx.strokeStyle = '#14161B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + plotH);
  ctx.lineTo(pad.left + plotW, pad.top + plotH);
  ctx.stroke();
}

function setupCanvas(canvas, cssHeight) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(300, Math.round(rect.width || canvas.clientWidth || 720));
  const height = Math.round(cssHeight || canvas.height || 186);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

/**
 * Draws a high-impact grouped bar chart comparing Version X (v1) vs Version Y (v2)
 * total scores against the 3 shared opponents across identical seeds.
 */
export function drawCompareDeltaChart(canvas, compareData) {
  if (!canvas || !compareData) return;
  const { ctx, width, height } = setupCanvas(canvas, 290);

  const pad = { top: 64, right: 22, bottom: 42, left: 52 };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = Math.max(80, height - pad.top - pad.bottom);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const groups = compareData.byOpponent;
  const maxVal = Math.max(100, ...groups.flatMap((g) => [g.scoreX, g.scoreY]));
  const yMax = Math.ceil(maxVal / 200) * 200;
  const yOf = (val) => pad.top + plotH - (val / yMax) * plotH;

  ctx.strokeStyle = '#E2DDD2';
  ctx.lineWidth = 1;
  ctx.font = '700 12px "Cascadia Mono", Consolas, ui-monospace, monospace';
  ctx.fillStyle = '#4B525E';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = Math.round((yMax / 4) * i);
    const y = Math.round(yOf(v)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillText(String(v), pad.left - 8, y);
  }

  const groupSpan = plotW / groups.length;
  const barW = Math.min(72, Math.max(32, Math.floor(groupSpan * 0.28)));
  const gap = 12;

  groups.forEach((g, idx) => {
    const cx = pad.left + groupSpan * idx + groupSpan / 2;
    const x1 = cx - barW - gap / 2;
    const x2 = cx + gap / 2;
    const h1 = (g.scoreX / yMax) * plotH;
    const h2 = (g.scoreY / yMax) * plotH;

    ctx.fillStyle = '#64748B';
    ctx.fillRect(x1, pad.top + plotH - h1, barW, h1);
    ctx.strokeStyle = '#14161B';
    ctx.lineWidth = 2;
    ctx.strokeRect(x1, pad.top + plotH - h1, barW, h1);

    ctx.fillStyle = '#D97706';
    ctx.fillRect(x2, pad.top + plotH - h2, barW, h2);
    ctx.strokeStyle = '#14161B';
    ctx.lineWidth = 2;
    ctx.strokeRect(x2, pad.top + plotH - h2, barW, h2);

    ctx.font = '800 15px "Cascadia Mono", Consolas, ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#334155';
    ctx.fillText(String(g.scoreX), x1 + barW / 2, pad.top + plotH - h1 - 5);
    ctx.fillStyle = '#14161B';
    ctx.fillText(String(g.scoreY), x2 + barW / 2, pad.top + plotH - h2 - 5);

    const sign = g.delta >= 0 ? '+' : '';
    const pillBg = g.delta >= 0 ? '#15803D' : '#D9381E';
    const label = `${sign}${g.delta} PTS`;
    ctx.font = '800 13px "Cascadia Mono", Consolas, ui-monospace, monospace';
    const tw = ctx.measureText(label).width + 14;
    ctx.fillStyle = pillBg;
    ctx.fillRect(cx - tw / 2, 6, tw, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, 18);

    ctx.fillStyle = '#14161B';
    ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(`vs ${g.opponentName}`, cx, pad.top + plotH + 10);
  });

  ctx.strokeStyle = '#14161B';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + plotH);
  ctx.lineTo(pad.left + plotW, pad.top + plotH);
  ctx.stroke();
}
