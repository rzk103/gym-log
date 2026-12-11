/**
 * Progress › Cardio: this week per type, then for runs or swims the average pace over the last
 * 4 weeks (against the 4 before), distance per week for 8 weeks, the pace trend and a table.
 * Golf: rounds, holes and time, and a table.
 */

import { app, actions, rerender } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { lineChart, CHART_INK } from './chart.js';
import { CARDIO_TYPES, RUN_TYPES, sortedCardio, cardioDate, fmtPace, fmtDuration, easyRunTooHard } from './cardio.js';
import { TYPE_ICON } from './screen-cardio.js';
import { today, fmtDate, fmtNum, fmtInt, esc, weekStart, addDays } from './util.js';

const shortDate = (iso) => fmtDate(iso).replace(/^\w+ /, '');
const kmText = (km) => fmtNum(km, 1);

/** Distance and seconds of the runs / swims in [from, to]. */
function totals(list, from, to) {
  const inRange = list.filter((c) => cardioDate(c) >= from && cardioDate(c) <= to);
  const dist = (c) => (c.type === 'run' ? c.run?.distanceKm : c.swim?.distanceM) || 0;
  const paced = inRange.filter((c) => dist(c) > 0 && c.durationSec > 0);
  return {
    count: inRange.length,
    dist: inRange.reduce((a, c) => a + dist(c), 0),
    sec: inRange.reduce((a, c) => a + (c.durationSec || 0), 0),
    pacedDist: paced.reduce((a, c) => a + dist(c), 0),
    pacedSec: paced.reduce((a, c) => a + c.durationSec, 0),
  };
}

function thisWeekHTML(all) {
  const from = weekStart(today()), to = addDays(from, 6);
  return `<div class="section-title">This week</div><div class="list">${Object.entries(CARDIO_TYPES).map(([t, label]) => {
    const list = all.filter((c) => c.type === t && cardioDate(c) >= from && cardioDate(c) <= to);
    const sec = list.reduce((a, c) => a + (c.durationSec || 0), 0);
    const dist = t === 'run' ? `${kmText(list.reduce((a, c) => a + (c.run?.distanceKm || 0), 0))} km`
      : t === 'swim' ? `${fmtInt(list.reduce((a, c) => a + (c.swim?.distanceM || 0), 0))} m`
        : `${list.reduce((a, c) => a + (c.golf?.holes || 0), 0)} holes`;
    return `<div class="li"><span class="li-icon">${icon(TYPE_ICON[t], 24)}</span>
      <div class="li-main"><div class="li-title">${label}</div><div class="li-sub">${list.length ? `${dist} · ${fmtDuration(sec)}` : 'None yet'}</div></div>
      <span class="count-v${list.length ? '' : ' zero'}">${list.length}</span></div>`;
  }).join('')}</div>`;
}

/** 8 weeks of distance, Monday labels, the current week in ink. */
function weekBarsHTML(list, type) {
  const thisWeek = weekStart(today());
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const from = addDays(thisWeek, -7 * (7 - i));
    return { from, v: totals(list, from, addDays(from, 6)).dist };
  });
  const max = Math.max(...weeks.map((w) => w.v), 0) || 1;
  const fmt = (v) => (type === 'run' ? kmText(v) : fmtInt(v));
  return `<div class="chart-box"><div class="chart-title">${type === 'run' ? 'Kilometres' : 'Metres'} per week</div>
    <div class="week-bars">${weeks.map((w, i) => `<div class="wb${i === 7 ? ' now' : ''}${w.v ? '' : ' zero'}">${w.v ? fmt(w.v) : ''}<i style="height:${Math.round((w.v / max) * 110)}px"></i></div>`).join('')}</div>
    <div class="week-labels">${weeks.map((w, i) => `<span>${i === 7 ? 'Now' : esc(shortDate(w.from).replace(/ \w+$/, ''))}</span>`).join('')}</div></div>`;
}

function tableHTML(list, type) {
  const rows = [...list].reverse().slice(0, 30);
  const headCols = type === 'run' ? ['Date', 'km', '/km', 'HR'] : type === 'swim' ? ['Date', 'm', '/100', 'SWOLF'] : ['Date', 'Holes', 'Time', 'Steps'];
  return `<div class="section-title">${type === 'run' ? 'Runs' : type === 'swim' ? 'Swims' : 'Rounds'}</div>
    <div class="list cardio-table">
      <div class="c-row t-head">${headCols.map((h) => `<span>${h}</span>`).join('')}</div>
      ${rows.map((c) => {
        const cols = type === 'run'
          ? [c.run.distanceKm != null ? fmtNum(c.run.distanceKm, 2) : '–', c.run.paceSecPerKm != null ? fmtPace(c.run.paceSecPerKm) : '–',
            c.avgHr != null ? `<span class="${easyRunTooHard(c) ? 'warn-text' : ''}">${c.avgHr}</span>` : '–']
          : type === 'swim'
            ? [c.swim.distanceM != null ? fmtInt(c.swim.distanceM) : '–', c.swim.paceSecPer100m != null ? fmtPace(c.swim.paceSecPer100m) : '–', c.swim.swolf ?? '–']
            : [c.golf.holes ?? '–', c.durationSec ? fmtDuration(c.durationSec).replace(/:\d\d$/, '') : '–', c.golf.steps != null ? fmtInt(c.golf.steps) : '–'];
        const sub = type === 'run' ? RUN_TYPES[c.run.sessionType] || '' : type === 'swim' ? (c.swim.poolLengthM ? `${c.swim.poolLengthM} m pool` : '') : c.golf.walked == null ? '' : c.golf.walked ? 'Walked' : 'Cart';
        return `<a class="c-row" href="#cardio/${c.id}"><span class="c-date">${fmtDate(cardioDate(c))}<small>${esc(sub)}</small></span>${cols.map((v) => `<span>${v}</span>`).join('')}</a>`;
      }).join('')}
    </div>`;
}

export function renderCardioProgress(viewSeg) {
  const all = sortedCardio(app.state);
  const counts = Object.fromEntries(Object.keys(CARDIO_TYPES).map((t) => [t, all.filter((c) => c.type === t).length]));
  let type = app.ui.progressCardio;
  if (!CARDIO_TYPES[type]) type = Object.keys(CARDIO_TYPES).find((t) => counts[t]) || 'run';
  const list = all.filter((c) => c.type === type);
  const types = Object.keys(CARDIO_TYPES).filter((t) => t !== 'golf' || counts.golf || type === 'golf');
  const filter = `<div class="filter-row plain" role="radiogroup" aria-label="Activity">${types.map((k) =>
    `<button class="${k === type ? 'on' : ''}" role="radio" aria-checked="${k === type}" data-act="progress-cardio" data-v="${k}">${CARDIO_TYPES[k]}</button>`).join('')}</div>`;

  let body = '';
  let chart = null;
  if (!list.length) {
    body = `<p class="empty">No ${CARDIO_TYPES[type].toLowerCase()} logged yet. Use “Log cardio” on the Train tab.</p>`;
  } else if (type === 'run' || type === 'swim') {
    const per = type === 'run' ? 1 : 100; // pace per km, or per 100 m
    const t = today();
    const now = totals(list, addDays(t, -27), t), before = totals(list, addDays(t, -55), addDays(t, -28));
    const pace = (x) => (x.pacedDist > 0 ? Math.round(x.pacedSec / (x.pacedDist / per)) : null);
    const p = pace(now), q = pace(before);
    const unit = type === 'run' ? '/km' : '/100 m';
    const badge = p == null || q == null || p === q
      ? `<span class="badge neutral">${p == null ? 'No paced sessions in the last 4 weeks' : q == null ? 'Not enough data to compare yet' : '= same as the 4 weeks before'}</span>`
      : p < q ? `<span class="badge better">▲ ${fmtPace(q - p)} faster than the 4 weeks before</span>`
        : `<span class="badge worse">▼ ${fmtPace(p - q)} slower than the 4 weeks before</span>`;
    const key = type === 'run' ? (c) => c.run.paceSecPerKm : (c) => c.swim.paceSecPer100m;
    const paced = list.filter((c) => key(c) != null);
    body = `<div class="t-caption hero-cap">Average pace · last 4 weeks</div>
      <div class="hero"><span class="big">${p != null ? fmtPace(p) : '–'}</span><span class="unit">${unit}</span></div>
      <div class="hero-badge">${badge}</div>
      ${weekBarsHTML(list, type)}
      ${paced.length > 1 ? `<div class="section-title">Pace<span class="count">faster is higher</span></div><div class="chart-box" id="c-pace"></div>` : ''}
      ${tableHTML(list, type)}`;
    if (paced.length > 1) {
      const days = new Map();
      for (const c of paced) { const d = cardioDate(c); days.set(d, Math.min(days.get(d) ?? Infinity, key(c))); }
      chart = ['c-pace', [...days].map(([x, y]) => ({ x, y })), { name: 'Pace', unit, format: fmtPace, time: true, invert: true }];
    }
  } else {
    const holes = list.reduce((a, c) => a + (c.golf.holes || 0), 0);
    const time = list.reduce((a, c) => a + (c.durationSec || 0), 0);
    body = `<div class="t-caption hero-cap">Rounds · all time</div>
      <div class="hero"><span class="big">${list.length}</span><span class="unit">${holes} holes${time ? ` · ${fmtDuration(time).replace(/:\d\d$/, '')} h` : ''}</span></div>
      ${tableHTML(list, type)}`;
  }

  document.getElementById('app').innerHTML = `${head({ title: 'Progress' })}${viewSeg}
    ${thisWeekHTML(all)}
    ${filter}
    ${body}`;
  if (chart) {
    const [id, points, opts] = chart;
    lineChart(document.getElementById(id), { series: [{ name: opts.name, color: CHART_INK, points }], ...opts });
  }
}

actions['progress-cardio'] = (el) => { app.ui.progressCardio = el.dataset.v; rerender(); };
