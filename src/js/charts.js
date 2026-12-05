// Hand-drawn <canvas> charts with hover tooltips (no chart library needed).
//   lineChart(canvas, { series, hLines, yFmt, xFmt, tip })
//   barChart(canvas,  { bars, hLines, tip })
// Each canvas sits in a .chart-wrap next to a .chart-tip element.

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function setup(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  return { ctx, w, h };
}

function emptyMessage(canvas, msg) {
  const { ctx, w, h } = setup(canvas);
  ctx.fillStyle = cssVar('--muted');
  ctx.textAlign = 'center';
  ctx.font = '13px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(msg, w / 2, h / 2);
  canvas._chart = null;
  hideTip(canvas);
}

// Pick "nice" round tick values for the y-axis.
function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

function drawGrid(ctx, ticks, y, L, R, w, fmt) {
  ctx.strokeStyle = cssVar('--border');
  ctx.fillStyle = cssVar('--muted');
  ctx.lineWidth = 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.setLineDash([]);
  for (const v of ticks) {
    const yy = Math.round(y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(w - R, yy); ctx.stroke();
    ctx.fillText(fmt(v), L - 8, yy);
  }
}

function drawHLines(ctx, hLines, y, L, R, w) {
  for (const hl of hLines || []) {
    if (hl.v == null) continue;
    const c = cssVar(hl.color || '--goal');
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(L, y(hl.v)); ctx.lineTo(w - R, y(hl.v)); ctx.stroke();
    ctx.setLineDash([]);
    if (hl.label) {
      ctx.fillStyle = c;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(hl.label, w - R, y(hl.v) - 4);
    }
  }
}

/* ---------- Tooltip ---------- */
function tipEl(canvas) { return canvas.parentElement.querySelector('.chart-tip'); }
function hideTip(canvas) { const t = tipEl(canvas); if (t) t.hidden = true; }
function showTip(canvas, x, y, html) {
  const t = tipEl(canvas);
  if (!t) return;
  t.innerHTML = html;
  t.hidden = false;
  // keep the tooltip inside the chart horizontally
  const half = t.offsetWidth / 2;
  t.style.left = `${Math.min(Math.max(x, half), canvas.clientWidth - half)}px`;
  t.style.top = `${Math.max(y, t.offsetHeight + 12)}px`;
}

function attachHover(canvas) {
  if (canvas._hoverAttached) return;
  canvas._hoverAttached = true;
  canvas.addEventListener('mousemove', (e) => {
    const c = canvas._chart;
    if (!c) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let best = -1, bestD = Infinity;
    c.hitXs.forEach((x, i) => { const d = Math.abs(x - mx); if (d < bestD) { bestD = d; best = i; } });
    if (best !== c.hover) { c.hover = best; c.redraw(); }
  });
  canvas.addEventListener('mouseleave', () => {
    const c = canvas._chart;
    if (c && c.hover !== -1) { c.hover = -1; c.redraw(); }
    hideTip(canvas);
  });
}

/* ---------- Line chart ---------- */
export function lineChart(canvas, opts) {
  const main = opts.series[0]?.points || [];
  if (main.length < 2) return emptyMessage(canvas, opts.empty || 'Not enough data yet');
  const prevHover = canvas._chart?.hover ?? -1;
  canvas._chart = { hover: prevHover < main.length ? prevHover : -1, hitXs: [], redraw: () => draw() };
  attachHover(canvas);

  function draw() {
    const { ctx, w, h } = setup(canvas);
    if (w < 80 || h < 60) return; // not visible / too small to draw
    const c = canvas._chart;
    const yFmt = opts.yFmt || ((v) => v);
    const allPts = opts.series.flatMap((s) => s.points);
    const vals = allPts.map((p) => p.v).concat((opts.hLines || []).map((l) => l.v).filter((v) => v != null));
    let min = Math.min(...vals), max = Math.max(...vals);
    const pad = (max - min) * 0.1 || 1;
    const ticks = niceTicks(min - pad, max + pad);
    min = ticks[0]; max = ticks[ticks.length - 1];

    const t0 = Math.min(...allPts.map((p) => p.t));
    let t1 = Math.max(...allPts.map((p) => p.t));
    if (t1 === t0) t1 = t0 + 1;

    const L = 48, R = 16, T = 14, B = 28;
    const x = (t) => L + ((t - t0) / (t1 - t0)) * (w - L - R);
    const y = (v) => T + ((max - v) / (max - min)) * (h - T - B);

    drawGrid(ctx, ticks, y, L, R, w, yFmt);

    // x-axis labels: up to 5 evenly spaced dates
    ctx.fillStyle = cssVar('--muted');
    ctx.textBaseline = 'alphabetic';
    const nLabels = Math.min(5, main.length);
    for (let i = 0; i < nLabels; i++) {
      const p = main[Math.round((i * (main.length - 1)) / Math.max(1, nLabels - 1))];
      ctx.textAlign = i === 0 ? 'left' : i === nLabels - 1 ? 'right' : 'center';
      ctx.fillText(opts.xFmt(p), x(p.t), h - 8);
    }

    drawHLines(ctx, opts.hLines, y, L, R, w);

    for (const s of opts.series) {
      if (s.points.length < 1) continue;
      const color = cssVar(s.color);
      if (s.area) {
        const grad = ctx.createLinearGradient(0, T, 0, h - B);
        grad.addColorStop(0, color + '40');
        grad.addColorStop(1, color + '00');
        ctx.beginPath();
        ctx.moveTo(x(s.points[0].t), h - B);
        s.points.forEach((p) => ctx.lineTo(x(p.t), y(p.v)));
        ctx.lineTo(x(s.points[s.points.length - 1].t), h - B);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = s.width || 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      s.points.forEach((p, i) => (i ? ctx.lineTo(x(p.t), y(p.v)) : ctx.moveTo(x(p.t), y(p.v))));
      ctx.stroke();
      if (s.dots && s.points.length <= 90) {
        ctx.fillStyle = color;
        s.points.forEach((p) => { ctx.beginPath(); ctx.arc(x(p.t), y(p.v), 2.6, 0, Math.PI * 2); ctx.fill(); });
      }
    }

    c.hitXs = main.map((p) => x(p.t));

    // Hover crosshair + highlighted point + tooltip
    if (c.hover >= 0) {
      const p = main[c.hover];
      const hx = x(p.t);
      ctx.strokeStyle = cssVar('--muted');
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hx, T); ctx.lineTo(hx, h - B); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = cssVar('--panel');
      ctx.strokeStyle = cssVar(opts.series[0].color);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(hx, y(p.v), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      showTip(canvas, hx, y(p.v), opts.tip(c.hover));
    } else {
      hideTip(canvas);
    }
  }
  draw();
}

/* ---------- Bar chart ---------- */
export function barChart(canvas, opts) {
  const bars = opts.bars;
  if (!bars.length || bars.every((b) => !b.v)) return emptyMessage(canvas, opts.empty || 'Nothing logged yet');
  canvas._chart = { hover: -1, hitXs: [], redraw: () => draw() };
  attachHover(canvas);

  function draw() {
    const { ctx, w, h } = setup(canvas);
    if (w < 80 || h < 60) return; // not visible / too small to draw
    const c = canvas._chart;
    const vals = bars.map((b) => b.v || 0).concat((opts.hLines || []).map((l) => l.v).filter((v) => v != null));
    const ticks = niceTicks(0, Math.max(...vals) * 1.1);
    const max = ticks[ticks.length - 1];
    const L = 48, R = 16, T = 14, B = 28;
    const y = (v) => T + ((max - v) / max) * (h - T - B);
    drawGrid(ctx, ticks, y, L, R, w, (v) => v.toLocaleString());

    const slot = Math.max(0, w - L - R) / bars.length;
    const bw = Math.max(1, Math.min(34, slot * 0.62));
    c.hitXs = bars.map((_, i) => L + slot * i + slot / 2);

    bars.forEach((b, i) => {
      const cx = c.hitXs[i];
      if (c.hover === i) {
        ctx.fillStyle = cssVar('--panel-2');
        ctx.fillRect(cx - slot / 2, T, slot, h - T - B);
      }
      if (b.v) {
        const top = y(b.v), r = Math.max(0, Math.min(6, bw / 2, (h - B - top) / 2));
        ctx.fillStyle = cssVar(b.color || '--accent');
        ctx.beginPath();
        ctx.roundRect(cx - bw / 2, top, bw, h - B - top, [r, r, 0, 0]);
        ctx.fill();
      }
      ctx.fillStyle = cssVar('--muted');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      if (bars.length <= 16 || i % 2 === 0) ctx.fillText(b.label, cx, h - 8);
    });

    drawHLines(ctx, opts.hLines, y, L, R, w);

    if (c.hover >= 0) showTip(canvas, c.hitXs[c.hover], y(bars[c.hover].v || 0), opts.tip(c.hover));
    else hideTip(canvas);
  }
  draw();
}

/* ---------- Progress ring (SVG) ---------- */
export function ring(pct, { color = 'var(--accent)', center = '', sub = '', label = '' } = {}) {
  const r = 42, circ = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct || 0));
  return `<div>
    <div class="ring">
      <svg viewBox="0 0 100 100">
        <circle class="track" cx="50" cy="50" r="${r}" fill="none" stroke-width="9"/>
        <circle class="bar" cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="9"
          stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - p)}"/>
      </svg>
      <div class="ring-center"><b>${center}</b><span>${sub}</span></div>
    </div>
    <div class="ring-label">${label}</div>
  </div>`;
}
