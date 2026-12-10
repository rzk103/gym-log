/**
 * Progress → Cardio: this week's load, then per type (run / swim / golf) the trends:
 * pace (faster = higher on the chart), distance, heart rate or SWOLF, and weekly running km.
 */

import { app, actions, rerender } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { lineChart, CHART_ACCENT } from './chart.js';
import { weekLoadHTML } from './week-ui.js';
import { CARDIO_TYPES, sortedCardio, cardioDate, cardioTime, fmtPace, fmtDuration, weeklyRunKm, cardioSummary, distanceText } from './cardio.js';
import { TYPE_ICON } from './screen-cardio.js';
import { today, fmtDate, fmtNum, esc } from './util.js';

/** One value per day (best of the day), oldest first. */
function perDay(list, value, better = Math.max) {
  const days = new Map();
  for (const c of list) {
    const v = value(c);
    if (v == null) continue;
    const d = cardioDate(c);
    days.set(d, days.has(d) ? better(days.get(d), v) : v);
  }
  return [...days].map(([x, y]) => ({ x, y }));
}

const chartBlock = (id, title, note = '') => `<div class="section-title">${title}${note ? `<span class="count">${note}</span>` : ''}</div><div class="chart" id="${id}"></div>`;

function draw(id, points, opts) {
  const el = document.getElementById(id);
  if (el) lineChart(el, { series: [{ name: opts.name, color: CHART_ACCENT, points }], ...opts });
}

function listHTML(list) {
  return `<div class="section-title">All ${list.length}</div><div class="list">${[...list].reverse().slice(0, 30).map((c) => `
    <a class="li" href="#cardio/${c.id}"><div class="li-main"><div class="li-title">${fmtDate(cardioDate(c))} <span class="li-time">${cardioTime(c)}</span></div>
      <div class="li-sub">${esc(cardioSummary(c))}</div></div>
      <span class="li-end">${esc(distanceText(c) || '')}<span class="chev">${icon('chevronRight', 20)}</span></span></a>`).join('')}</div>`;
}

export function renderCardioProgress(viewSeg) {
  const all = sortedCardio(app.state);
  const counts = Object.fromEntries(Object.keys(CARDIO_TYPES).map((t) => [t, all.filter((c) => c.type === t).length]));
  let type = app.ui.progressCardio;
  if (!CARDIO_TYPES[type]) type = Object.keys(CARDIO_TYPES).find((t) => counts[t]) || 'run';
  const list = all.filter((c) => c.type === type);
  const typeSeg = `<div class="seg seg-sm" role="radiogroup" aria-label="Activity">${Object.entries(CARDIO_TYPES).map(([k, l]) =>
    `<button class="${k === type ? 'on' : ''}" role="radio" aria-checked="${k === type}" data-act="progress-cardio" data-v="${k}">${icon(TYPE_ICON[k], 16)}${l}</button>`).join('')}</div>`;

  let body = '';
  const charts = [];
  if (!list.length) {
    body = `<p class="empty">No ${CARDIO_TYPES[type].toLowerCase()} logged yet. Use “Log cardio” on the Train tab.</p>`;
  } else if (type === 'run') {
    const paced = list.filter((c) => c.run.paceSecPerKm != null);
    const best = paced.reduce((a, c) => (!a || c.run.paceSecPerKm < a.run.paceSecPerKm ? c : a), null);
    const longest = list.reduce((a, c) => ((c.run.distanceKm || 0) > (a?.run.distanceKm || 0) ? c : a), null);
    const weeks = weeklyRunKm(app.state, today(), 8);
    const maxKm = Math.max(1, ...weeks.map((w) => w.km));
    body = `<div class="kpis">
        <div><div class="big">${best ? fmtPace(best.run.paceSecPerKm) : '–'}<small>/km</small></div><div class="small muted">Best pace${best ? ` · ${fmtDate(cardioDate(best))}` : ''}</div></div>
        <div><div class="big">${longest?.run.distanceKm != null ? fmtNum(longest.run.distanceKm, 1) : '–'}<small>km</small></div><div class="small muted">Longest run</div></div>
      </div>
      ${chartBlock('c-pace', 'Pace', 'min:ss per km · faster is higher')}
      ${chartBlock('c-dist', 'Distance', 'km')}
      ${list.some((c) => c.avgHr) ? chartBlock('c-hr', 'Avg heart rate', 'bpm per run') : ''}
      <div class="section-title">Running per week<span class="count">km</span></div>
      ${weeks.map((w, i) => `<div class="bar-row km"><span class="muted">${fmtDate(w.from).replace(/^\w+ /, '')}</span>
        <span class="bar-track"><span class="fill${i === weeks.length - 1 ? ' ok' : ''}" style="width:${(w.km / maxKm) * 100}%"></span></span>
        <span class="num" style="text-align:right">${w.km ? fmtNum(w.km, 1) : '–'}</span></div>`).join('')}
      ${listHTML(list)}`;
    charts.push(['c-pace', perDay(paced, (c) => c.run.paceSecPerKm, Math.min), { name: 'Pace', unit: '/km', format: fmtPace, time: true, invert: true }]);
    charts.push(['c-dist', perDay(list, (c) => c.run.distanceKm, (a, b) => a + b), { name: 'Distance', unit: 'km', format: (v) => fmtNum(v, 1) }]);
    charts.push(['c-hr', perDay(list, (c) => c.avgHr), { name: 'Avg HR', unit: 'bpm' }]);
  } else if (type === 'swim') {
    const paced = list.filter((c) => c.swim.paceSecPer100m != null);
    const best = paced.reduce((a, c) => (!a || c.swim.paceSecPer100m < a.swim.paceSecPer100m ? c : a), null);
    const longest = list.reduce((a, c) => ((c.swim.distanceM || 0) > (a?.swim.distanceM || 0) ? c : a), null);
    body = `<div class="kpis">
        <div><div class="big">${best ? fmtPace(best.swim.paceSecPer100m) : '–'}<small>/100 m</small></div><div class="small muted">Best pace${best ? ` · ${fmtDate(cardioDate(best))}` : ''}</div></div>
        <div><div class="big">${longest?.swim.distanceM ?? '–'}<small>m</small></div><div class="small muted">Longest swim</div></div>
      </div>
      ${chartBlock('c-pace', 'Pace', 'min:ss per 100 m · faster is higher')}
      ${chartBlock('c-dist', 'Distance', 'm')}
      ${list.some((c) => c.swim.swolf) ? chartBlock('c-swolf', 'SWOLF', 'lower is better · shown higher') : ''}
      ${listHTML(list)}`;
    charts.push(['c-pace', perDay(paced, (c) => c.swim.paceSecPer100m, Math.min), { name: 'Pace', unit: '/100 m', format: fmtPace, time: true, invert: true }]);
    charts.push(['c-dist', perDay(list, (c) => c.swim.distanceM, (a, b) => a + b), { name: 'Distance', unit: 'm' }]);
    charts.push(['c-swolf', perDay(list, (c) => c.swim.swolf, Math.min), { name: 'SWOLF', unit: '', invert: true }]);
  } else {
    const holes = list.reduce((a, c) => a + (c.golf.holes || 0), 0);
    const time = list.reduce((a, c) => a + (c.durationSec || 0), 0);
    body = `<div class="kpis">
        <div><div class="big">${list.length}</div><div class="small muted">Rounds · ${holes} holes</div></div>
        <div><div class="big">${time ? fmtDuration(time).replace(/:\d\d$/, '') : '–'}<small>h</small></div><div class="small muted">Total time</div></div>
      </div>${listHTML(list)}`;
  }

  document.getElementById('app').innerHTML = `${head({ title: 'Progress' })}${viewSeg}
    ${weekLoadHTML(today())}
    <div style="margin-top:24px">${typeSeg}</div>
    ${body}`;
  for (const [id, pts, opts] of charts) draw(id, pts, opts);
}

actions['progress-cardio'] = (el) => { app.ui.progressCardio = el.dataset.v; rerender(); };
