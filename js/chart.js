/**
 * Minimal SVG line chart for dark backgrounds, with a touch/hover crosshair tooltip.
 * One y-axis only (all series share the same unit).
 *
 * lineChart(container, {
 *   series: [{ name, color, points: [{ x: 'YYYY-MM-DD', y: number }], line: true, dots: true, dash: false }],
 *   unit: 'kg',
 *   format: (y) => string,   // tick / label / tooltip text (default: number)
 *   time: false,             // y is seconds: ticks on whole 5 s / 10 s / 30 s / 1 min steps
 *   invert: false,           // lower is better (pace): small values at the top
 * })
 */

import { parseISODate, fmtDate, fmtNum, esc } from './util.js';

// Charts never use the accent: the main series is an ink line, the secondary one mute dots.
export const CHART_INK = '#F4F4F6';
export const CHART_MUTE = '#9C9C9D';
// Older names, kept so nothing breaks.
export const CHART_ACCENT = CHART_INK;
export const CHART_GREY = CHART_MUTE;

const NS = 'http://www.w3.org/2000/svg';

/** "Nice" tick values covering [min, max]. */
function niceTicks(min, max, count = 4, time = false, integer = false) {
  if (min === max) { min -= time ? 10 : 1; max += time ? 10 : 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = time
    ? [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800, 3600].find((s) => s >= raw) || 3600
    : [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && (!integer || s >= 1 && Number.isInteger(s))) || Math.max(1, Math.ceil(raw));
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function lineChart(container, { series, unit = 'kg', format = (v) => fmtNum(v), time = false, invert = false, integer = false, height = 180 }) {
  container.innerHTML = '';
  const all = series.flatMap((s) => s.points);
  if (!all.length) {
    container.innerHTML = '<p class="muted small">No data yet.</p>';
    return;
  }

  const W = Math.max(container.clientWidth - 24 || 330, 260);
  const H = height;
  const pad = { l: 4, r: 44, t: 10, b: 26 }; // the scale sits on the right

  const xs = all.map((p) => parseISODate(p.x).getTime());
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  const ticks = niceTicks(Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)), 2, time, integer);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];

  const sxT = (t) => pad.l + ((t - x0) / (x1 - x0)) * (W - pad.l - pad.r - 8);
  const sx = (d) => sxT(parseISODate(d).getTime());
  const frac = (v) => (v - y0) / (y1 - y0);
  const sy = (v) => pad.t + (invert ? frac(v) : 1 - frac(v)) * (H - pad.t - pad.b);

  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.appendChild(n);
    return n;
  };

  const wrap = document.createElement('div');
  wrap.className = 'chart-wrap';
  container.appendChild(wrap);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': series.map((s) => s.name).join(' and ') + ' over time' }, wrap);

  // Hairline grid, labels on the right
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: sy(t), y2: sy(t), class: 'grid' }, svg);
    el('text', { x: W - pad.r + 8, y: sy(t) + 4, class: 'axis', 'text-anchor': 'start' }, svg).textContent = format(t);
  }
  // x labels: month starts when the range is long, otherwise first / middle / last date
  const dates = [...new Set(all.map((p) => p.x))].sort();
  const spanDays = (x1 - x0) / 86400000;
  if (spanDays > 50) {
    const d = new Date(x0); d.setDate(1); d.setMonth(d.getMonth() + 1);
    const every = spanDays > 240 ? 2 : 1;
    let lastX = -99;
    for (let i = 0; d.getTime() <= x1; d.setMonth(d.getMonth() + 1), i++) {
      const x = sxT(d.getTime());
      if (i % every || x - lastX < 30 || x > W - pad.r - 10) continue;
      el('text', { x, y: H - 6, class: 'axis', 'text-anchor': 'middle' }, svg).textContent = MONTHS[d.getMonth()];
      lastX = x;
    }
  } else {
    const xl = dates.length > 2 ? [dates[0], dates[Math.floor(dates.length / 2)], dates[dates.length - 1]] : [dates[0], dates[dates.length - 1]];
    let keep = [...new Set(xl)];
    if (keep.length === 3 && (sx(keep[1]) - sx(keep[0]) < 60 || sx(keep[2]) - sx(keep[1]) < 60)) keep = [keep[0], keep[2]];
    if (keep.length === 2 && sx(keep[1]) - sx(keep[0]) < 70) keep = [keep[1]];
    keep.forEach((d, i, arr) => {
      const anchor = arr.length === 1 ? 'end' : i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle';
      el('text', { x: sx(d), y: H - 6, class: 'axis', 'text-anchor': anchor }, svg).textContent = fmtDate(d).replace(/^\w+ /, '');
    });
  }

  // Series: lines first, then dots; the last point of a line gets a bigger dot with a surface ring
  series.forEach((s) => {
    const pts = [...s.points].sort((a, b) => (a.x < b.x ? -1 : 1));
    const isLine = s.line !== false;
    if (isLine && pts.length > 1) {
      el('polyline', {
        points: pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' '),
        fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        ...(s.dash ? { 'stroke-dasharray': '5 4' } : {}),
      }, svg);
    }
    if (!isLine || (s.dots === true)) {
      for (const p of pts) el('circle', { cx: sx(p.x), cy: sy(p.y), r: s.dotRadius || 2.3, fill: s.color }, svg);
    }
    const last = pts[pts.length - 1];
    if (isLine && last) el('circle', { cx: sx(last.x), cy: sy(last.y), r: 4.5, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2 }, svg);
  });

  // Legend underneath, only with 2+ series
  if (series.length > 1) {
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    legend.innerHTML = series.map((s) => {
      const kind = s.line === false ? 'dot' : s.dash ? 'dash' : '';
      const style = kind === 'dot' ? `background:${s.color}` : `border-color:${s.color}`;
      return `<span><span class="sw ${kind}" style="${style}"></span>${esc(s.name)}</span>`;
    }).join('');
    container.appendChild(legend);
  }

  // Crosshair + tooltip (pointer events work for both touch and mouse)
  const cross = el('line', { y1: pad.t, y2: H - pad.b, class: 'crosshair', visibility: 'hidden' }, svg);
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  wrap.appendChild(tip);

  const show = (evt) => {
    const rect = svg.getBoundingClientRect();
    const px = ((evt.clientX - rect.left) / rect.width) * W;
    const nearest = dates.reduce((best, d) => (Math.abs(sx(d) - px) < Math.abs(sx(best) - px) ? d : best), dates[0]);
    const x = sx(nearest);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    const rows = series.map((s) => {
      const p = s.points.find((q) => q.x === nearest);
      return p ? `<div><span class="sw" style="background:${s.color}"></span>${esc(s.name)} <b>${esc(format(p.y))} ${esc(unit)}</b></div>` : '';
    }).join('');
    tip.innerHTML = `<div class="tip-date">${fmtDate(nearest, true)}</div>${rows}`;
    tip.hidden = false;
    const left = (x / W) * rect.width;
    tip.style.left = `${Math.min(Math.max(left - tip.offsetWidth / 2, 0), rect.width - tip.offsetWidth)}px`;
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', hide);
}
