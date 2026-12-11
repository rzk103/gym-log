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

// One accent + one neutral (no rainbow). The grey series is also dashed, so colour is never the only cue.
export const CHART_ACCENT = '#FF6A1A';
export const CHART_GREY = '#8E8E93';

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

export function lineChart(container, { series, unit = 'kg', format = (v) => fmtNum(v), time = false, invert = false, integer = false }) {
  container.innerHTML = '';
  const all = series.flatMap((s) => s.points);
  if (!all.length) {
    container.innerHTML = '<p class="muted small">No data yet.</p>';
    return;
  }

  const W = Math.max(container.clientWidth || 340, 280);
  const H = 220;
  const pad = { l: 40, r: 56, t: 12, b: 26 }; // right padding leaves room for end labels

  const xs = all.map((p) => parseISODate(p.x).getTime());
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  const ticks = niceTicks(Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)), 4, time, integer);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];

  const sx = (d) => pad.l + ((parseISODate(d).getTime() - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const frac = (v) => (v - y0) / (y1 - y0);
  const sy = (v) => pad.t + (invert ? frac(v) : 1 - frac(v)) * (H - pad.t - pad.b);

  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.appendChild(n);
    return n;
  };

  // Legend (HTML, above the plot) — only when there are 2+ series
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

  const wrap = document.createElement('div');
  wrap.className = 'chart-wrap';
  container.appendChild(wrap);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': series.map((s) => s.name).join(' and ') + ' over time' }, wrap);

  // Recessive grid + y labels
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: sy(t), y2: sy(t), class: 'grid' }, svg);
    el('text', { x: pad.l - 6, y: sy(t) + 4, class: 'axis', 'text-anchor': 'end' }, svg).textContent = format(t);
  }
  // x labels: first and last date (and middle if wide enough)
  const dates = [...new Set(all.map((p) => p.x))].sort();
  const xl = dates.length > 2 && W > 360 ? [dates[0], dates[Math.floor(dates.length / 2)], dates[dates.length - 1]] : [dates[0], dates[dates.length - 1]];
  [...new Set(xl)].forEach((d, i, arr) => {
    const anchor = arr.length === 1 ? 'middle' : i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle';
    el('text', { x: sx(d), y: H - 6, class: 'axis', 'text-anchor': anchor }, svg).textContent = fmtDate(d).replace(/^\w+ /, '');
  });

  // Series
  const endLabels = [];
  series.forEach((s) => {
    const pts = [...s.points].sort((a, b) => (a.x < b.x ? -1 : 1));
    if (s.line !== false && pts.length > 1) {
      el('polyline', {
        points: pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' '),
        fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        ...(s.dash ? { 'stroke-dasharray': '5 4' } : {}),
      }, svg);
    }
    if (s.dots !== false) {
      for (const p of pts) {
        el('circle', { cx: sx(p.x), cy: sy(p.y), r: s.dotRadius || 4, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 }, svg);
      }
    }
    const last = pts[pts.length - 1];
    if (last) endLabels.push({ y: sy(last.y), x: sx(last.x), text: format(last.y), color: s.color });
  });

  // Direct value labels at line ends, nudged apart if they collide
  endLabels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 14) endLabels[i].y = endLabels[i - 1].y + 14;
  }
  for (const l of endLabels) {
    el('text', { x: l.x + 8, y: l.y + 4, class: 'end-label' }, svg).textContent = l.text;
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
