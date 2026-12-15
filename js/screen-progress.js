/**
 * Progress › Strength: one exercise's headline number, chart, records and recent sessions, then all exercises.
 */

import { app, actions, rerender, exById } from './core.js';
import { head, openExercisePicker } from './ui.js';
import { lineChart, CHART_INK, CHART_MUTE } from './chart.js';
import { exerciseHistory, entryStats, sortedSessions, bestSet, fmtSetShort, fmtHold, bodyWeightOn, setLoad } from './stats.js';
import { kindOf, isMobility } from './library.js';
import { renderCardioProgress } from './progress-cardio.js';
import { fmtDate, fmtNum, esc, today, addDays } from './util.js';

// Stretches and drills have no strength chart (spec B10).
const trainedIds = () => app.state.exercises.filter((e) => !isMobility(e) && exerciseHistory(app.state, e.id).length).map((e) => e.id);

const VIEWS = { strength: 'Strength', cardio: 'Cardio' };
const viewSeg = (view) => `<div class="seg" role="radiogroup" aria-label="Progress view">${Object.entries(VIEWS).map(([k, l]) =>
  `<button class="${k === view ? 'on' : ''}" role="radio" aria-checked="${k === view}" data-act="progress-view" data-v="${k}">${l}</button>`).join('')}</div>`;
actions['progress-view'] = (el) => { app.ui.progressView = el.dataset.v; rerender(); };

const fix1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const RANGES = { '3M': 91, '6M': 182, '1Y': 365 };

/** What we track per exercise type: the headline number, how to show it, and the records. */
function metricOf(ex) {
  const kind = kindOf(ex);
  if (kind === 'timed') return { kind, cap: 'Longest hold', key: 'bestHold', unit: '', fmt: fmtHold, chartFmt: fmtHold, time: true, step: (d) => fmtHold(Math.abs(d)) };
  if (kind === 'bodyweight_reps') return { kind, cap: 'Best reps', key: 'bestReps', unit: 'reps', fmt: (v) => String(v), chartFmt: (v) => fmtNum(v, 0), integer: true, step: (d) => String(Math.abs(d)) };
  return { kind, cap: 'Estimated 1RM', key: 'bestE1rm', unit: 'kg', fmt: (v) => fix1(v), chartFmt: (v) => fmtNum(v), step: (d) => fix1(Math.abs(d)) };
}

function pointsOf(ex) {
  return exerciseHistory(app.state, ex.id).map((h) => ({
    date: h.session.date, id: h.session.id, entry: h.entry, best: bestSet(h.entry, ex),
    ...entryStats(h.entry, ex, bodyWeightOn(app.state, h.session.date)),
  }));
}

/** One point per day (two sessions on one day would draw a vertical jump): keep the day's best. */
function perDay(pts, key, better = Math.max) {
  const days = new Map();
  for (const p of pts) days.set(p.date, days.has(p.date) ? better(days.get(p.date), p[key]) : p[key]);
  return [...days].map(([x, y]) => ({ x, y }));
}

const deltaSpan = (d, m) => (d == null ? '' : Math.abs(d) < 1e-9
  ? '<span class="delta same">= 0</span>'
  : `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${esc(m.step(d))}</span>`);

/** 64 × 24 sparkline (no axes), ink stroke. */
function sparkline(values) {
  if (values.length < 2) return '<svg class="spark" viewBox="0 0 64 24" aria-hidden="true"></svg>';
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 62 + 1},${22 - ((v - lo) / span) * 20}`).join(' ');
  return `<svg class="spark" viewBox="0 0 64 24" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function allExercisesHTML(ids, selected) {
  const since = addDays(today(), -91);
  const rows = ids.map((id) => {
    const ex = exById(id), m = metricOf(ex), pts = pointsOf(ex);
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    return { ex, m, last, prev, spark: pts.filter((p) => p.date >= since).map((p) => p[m.key]) };
  }).sort((a, b) => (a.last.date < b.last.date ? 1 : a.last.date > b.last.date ? -1 : 0));
  return `<div class="section-title">All exercises</div>
    <div class="list">${rows.map(({ ex, m, last, prev, spark }) => `
      <button class="li ex-row${ex.id === selected ? ' sel' : ''}" data-act="progress-select" data-id="${ex.id}">
        <div class="li-main"><div class="li-title">${esc(ex.name)}</div><div class="li-sub">${esc(ex.group || '')}</div></div>
        ${sparkline(spark)}
        <span class="ex-val"><span class="v">${esc(m.fmt(last[m.key]))}</span>${deltaSpan(prev ? last[m.key] - prev[m.key] : null, m)}</span>
      </button>`).join('')}</div>`;
}

export function renderProgress() {
  const view = app.ui.progressView === 'cardio' ? 'cardio' : 'strength';
  if (view === 'cardio') return renderCardioProgress(viewSeg(view));
  const $app = document.getElementById('app');
  const ids = trainedIds();
  if (!ids.length) {
    $app.innerHTML = `${head({ title: 'Progress' })}${viewSeg(view)}<p class="empty">Log a few workouts to see your progress here.</p>`;
    return;
  }
  if (!ids.includes(app.ui.progressEx)) {
    const last = sortedSessions(app.state).pop();
    app.ui.progressEx = last.entries.find((e) => ids.includes(e.exId))?.exId || ids[0];
  }
  const range = RANGES[app.ui.progressRange] ? app.ui.progressRange : '6M';
  const ex = exById(app.ui.progressEx);
  const m = metricOf(ex);
  const pts = pointsOf(ex);
  const since = addDays(today(), -RANGES[range]);
  const shown = pts.filter((p) => p.date >= since);
  const last = pts[pts.length - 1];
  const base = shown.length > 1 ? shown[0] : null;
  const change = base ? last[m.key] - base[m.key] : null;
  const badge = change == null ? ''
    : Math.abs(change) < 1e-9 ? `<span class="badge neutral">= same as ${fmtDate(base.date)}</span>`
      : `<span class="badge ${change > 0 ? 'better' : 'worse'}">${change > 0 ? '▲' : '▼'} ${esc(m.step(change))}${m.unit && m.kind !== 'timed' ? ` ${m.unit}` : ''} since ${fmtDate(base.date).replace(/^\w+ /, '')}</span>`;

  // Records
  const by = (key) => pts.reduce((a, p) => (p[key] > a[key] ? p : a), pts[0]);
  let records;
  if (m.kind === 'weight_reps') {
    const h = by('topLoad'), b = by('bestE1rm');
    const heavySet = h.entry.sets.reduce((a, x) => (setLoad(x, ex) > setLoad(a, ex) ? x : a), h.entry.sets[0]);
    records = [['Heaviest set', fmtSetShort(heavySet, ex).replace(/^([\d.,]+) ×/, '$1 kg ×'), h.date], ['Best estimated 1RM', `${fix1(b.bestE1rm)} kg`, b.date]];
  } else if (m.kind === 'bodyweight_reps') {
    const r = by('bestReps'), w = by('topLoad');
    records = [['Most reps', fmtSetShort(r.best, ex), r.date]];
    if (w.topLoad !== 0) records.push([w.topLoad > 0 ? 'Most added weight' : 'Least assistance', `${fmtNum(Math.abs(w.topLoad))} kg`, w.date]);
  } else {
    const hl = by('bestHold'), t = by('tut');
    records = [['Longest hold', fmtHold(hl.bestHold) + (ex.eachSide ? ' /side' : ''), hl.date], ['Most under tension', fmtHold(t.tut), t.date]];
  }
  const anyAdded = m.kind === 'bodyweight_reps' && pts.some((p) => p.topLoad !== 0);

  $app.innerHTML = `${head({ title: 'Progress' })}${viewSeg(view)}
    <button class="hero-cap t-caption cap-btn" data-act="progress-pick" aria-label="Choose exercise">${m.cap} · ${esc(ex.name)}</button>
    <div class="hero"><span class="big">${esc(m.fmt(last[m.key]))}</span>${m.unit ? `<span class="unit">${m.unit}</span>` : ''}</div>
    ${badge ? `<div class="hero-badge">${badge}</div>` : ''}
    <div class="filter-row plain" role="radiogroup" aria-label="Range">${Object.keys(RANGES).map((k) =>
      `<button class="${k === range ? 'on' : ''}" role="radio" aria-checked="${k === range}" data-act="progress-range" data-v="${k}">${k}</button>`).join('')}</div>
    <div class="chart-box" id="chart"></div>
    ${anyAdded ? `<div class="section-title">Added weight<span class="count">kg · below 0 = assisted</span></div><div class="chart-box" id="chart-kg"></div>` : ''}
    <div class="section-title">Records</div>
    <div class="list">${records.map(([k, v, d]) => `<div class="li rec-row"><div class="li-main"><div class="li-title t-body">${k}</div></div>
      <span class="rec-v"><span class="v">${esc(v)}</span><span class="t-footnote">${fmtDate(d)}</span></span></div>`).join('')}</div>
    <div class="section-title">Recent sessions</div>
    <div class="list">${pts.slice(-4).reverse().map((p) => {
      const i = pts.indexOf(p), prev = pts[i - 1];
      return `<a class="li recent-row" href="#report/${p.id}"><span class="r-date">${fmtDate(p.date)}</span><span class="r-top">${esc(fmtSetShort(p.best, ex))}</span>
        <span class="r-v">${esc(m.fmt(p[m.key]))}</span>${deltaSpan(prev ? p[m.key] - prev[m.key] : null, m) || '<span class="delta same">–</span>'}</a>`;
    }).join('')}</div>
    ${allExercisesHTML(ids, ex.id)}`;

  const chartEl = document.getElementById('chart');
  if (!shown.length) { chartEl.innerHTML = `<p class="muted small">No sessions in the last ${range}.</p>`; return; }
  const series = [{ name: m.cap, color: CHART_INK, points: perDay(shown, m.key).map((p) => ({ x: p.x, y: m.kind === 'weight_reps' ? Math.round(p.y * 10) / 10 : p.y })) }];
  if (m.kind === 'weight_reps') series.push({ name: 'Heaviest set', color: CHART_MUTE, line: false, points: perDay(shown, 'topLoad') });
  lineChart(chartEl, { series, unit: m.unit, format: m.chartFmt, time: !!m.time, integer: !!m.integer });
  if (anyAdded) {
    lineChart(document.getElementById('chart-kg'), {
      series: [{ name: 'Added weight', color: CHART_INK, points: perDay(shown, 'topLoad') }], unit: 'kg',
      format: (v) => (v > 0 ? `+${fmtNum(v)}` : fmtNum(v)),
    });
  }
}

actions['progress-range'] = (el) => { app.ui.progressRange = el.dataset.v; rerender(); };
actions['progress-select'] = (el) => { app.ui.progressEx = el.dataset.id; rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

actions['progress-pick'] = () => openExercisePicker({
  title: 'Exercise',
  only: trainedIds(),
  allowNew: false,
  onPick: (id) => { app.ui.progressEx = id; rerender(); },
});
