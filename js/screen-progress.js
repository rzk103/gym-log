/**
 * Progress: per-exercise chart (top set + estimated 1RM) and session list.
 */

import { app, actions, rerender, exById } from './core.js';
import { icon } from './icons.js';
import { head, openExercisePicker } from './ui.js';
import { lineChart, CHART_ACCENT, CHART_GREY } from './chart.js';
import { exerciseHistory, entryStats, sortedSessions, bestSet, fmtSetShort, fmtHold, bodyWeightOn } from './stats.js';
import { kindOf } from './library.js';
import { renderCardioProgress } from './progress-cardio.js';
import { fmtDate, fmtNum, esc } from './util.js';

const trainedIds = () => app.state.exercises.filter((e) => exerciseHistory(app.state, e.id).length).map((e) => e.id);

const VIEWS = { strength: 'Strength', cardio: 'Cardio' };
const viewSeg = (view) => `<div class="seg" role="radiogroup" aria-label="Progress view">${Object.entries(VIEWS).map(([k, l]) =>
  `<button class="${k === view ? 'on' : ''}" role="radio" aria-checked="${k === view}" data-act="progress-view" data-v="${k}">${l}</button>`).join('')}</div>`;
actions['progress-view'] = (el) => { app.ui.progressView = el.dataset.v; rerender(); };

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
  const ex = exById(app.ui.progressEx);
  const hist = exerciseHistory(app.state, ex.id);
  const kind = kindOf(ex);
  if (kind !== 'weight_reps') return renderTypedProgress($app, view, ex, hist, kind);
  const pts = hist.map((h) => ({ date: h.session.date, id: h.session.id, ...entryStats(h.entry, ex), best: bestSet(h.entry, ex) }));
  const best = pts.reduce((a, p) => (p.bestE1rm > a.bestE1rm ? p : a), pts[0]);
  const heaviest = pts.reduce((a, p) => (p.topLoad > a.topLoad ? p : a), pts[0]);
  const first = pts[0], last = pts[pts.length - 1];
  const change = pts.length > 1 && first.bestE1rm ? ((last.bestE1rm - first.bestE1rm) / first.bestE1rm) * 100 : null;

  $app.innerHTML = `${head({ title: 'Progress' })}${viewSeg(view)}
    <button class="picker-btn" data-act="progress-pick" aria-label="Choose exercise">
      <span>${esc(ex.name)}</span><span class="faint">${icon('chevronDown', 22)}</span></button>
    <div class="kpis">
      <div><div class="big">${fmtNum(best.bestE1rm)}<small>kg</small></div><div class="small muted">Best est. 1RM · ${fmtDate(best.date)}</div></div>
      <div><div class="big">${fmtNum(heaviest.topLoad)}<small>kg</small></div><div class="small muted">Heaviest set${ex.perSide ? ' (total)' : ''}</div></div>
    </div>
    <div class="small muted">${pts.length} session${pts.length === 1 ? '' : 's'}${change != null ? ` · est. 1RM <span class="${change > 0 ? 'up' : change < 0 ? 'down' : 'same'}">${change > 0 ? '▲' : change < 0 ? '▼' : '='} ${fmtNum(Math.abs(change), 0)} %</span> since ${fmtDate(first.date)}` : ''}</div>
    <div class="chart" id="chart"></div>
    <div class="section-title">Sessions</div>
    <div class="list">${[...pts].reverse().map((p) => `
      <a class="li" href="#report/${p.id}"><div class="li-main"><div class="li-title">${fmtDate(p.date)}</div>
        <div class="li-sub">Best ${esc(fmtSetShort(p.best, ex))} · ${p.sets} sets · ${Math.round(p.volume)} kg</div></div>
        <span class="li-end">${fmtNum(p.bestE1rm)}<span class="small faint">e1RM</span></span></a>`).join('')}</div>`;

  // Two sessions on one day would draw a vertical jump: keep the day's best.
  const days = new Map();
  for (const p of pts) {
    const d = days.get(p.date);
    days.set(p.date, d ? { topLoad: Math.max(d.topLoad, p.topLoad), e1rm: Math.max(d.e1rm, p.bestE1rm) } : { topLoad: p.topLoad, e1rm: p.bestE1rm });
  }
  const daily = [...days].map(([date, d]) => ({ date, ...d }));
  lineChart(document.getElementById('chart'), {
    series: [
      { name: 'Heaviest set', color: CHART_ACCENT, points: daily.map((p) => ({ x: p.date, y: p.topLoad })) },
      { name: 'Est. 1RM', color: CHART_GREY, dash: true, dotRadius: 3, points: daily.map((p) => ({ x: p.date, y: Math.round(p.e1rm * 10) / 10 })) },
    ],
  });
}

const pickerBtn = (ex) => `<button class="picker-btn" data-act="progress-pick" aria-label="Choose exercise">
  <span>${esc(ex.name)}</span><span class="faint">${icon('chevronDown', 22)}</span></button>`;

/** One point per day (two sessions on one day would draw a vertical jump): keep the day's best. */
function perDay(pts, key, better = Math.max) {
  const days = new Map();
  for (const p of pts) days.set(p.date, days.has(p.date) ? better(days.get(p.date), p[key]) : p[key]);
  return [...days].map(([x, y]) => ({ x, y }));
}

/**
 * Bodyweight × reps: best reps per session (+ added weight when any was used).
 * Timed: best hold per session.
 */
function renderTypedProgress($app, view, ex, hist, kind) {
  const pts = hist.map((h) => ({
    date: h.session.date, id: h.session.id, best: bestSet(h.entry, ex),
    ...entryStats(h.entry, ex, bodyWeightOn(app.state, h.session.date)),
  }));
  const first = pts[0], last = pts[pts.length - 1];
  const list = (fmtEnd) => `<div class="section-title">Sessions</div>
    <div class="list">${[...pts].reverse().map((p) => `
      <a class="li" href="#report/${p.id}"><div class="li-main"><div class="li-title">${fmtDate(p.date)}</div>
        <div class="li-sub">Best ${esc(fmtSetShort(p.best, ex))} · ${p.sets} sets${kind === 'timed' ? ` · ${fmtHold(p.tut)} under tension` : ` · ${p.reps} reps`}</div></div>
        <span class="li-end">${fmtEnd(p)}</span></a>`).join('')}</div>`;

  if (kind === 'timed') {
    const best = pts.reduce((a, p) => (p.bestHold > a.bestHold ? p : a), pts[0]);
    const change = pts.length > 1 ? last.bestHold - first.bestHold : null;
    $app.innerHTML = `${head({ title: 'Progress' })}${viewSeg(view)}${pickerBtn(ex)}
      <div class="kpis">
        <div><div class="big">${fmtHold(best.bestHold)}</div><div class="small muted">Longest hold${ex.eachSide ? ' per side' : ''} · ${fmtDate(best.date)}</div></div>
        <div><div class="big">${fmtHold(last.tut)}</div><div class="small muted">Under tension last time</div></div>
      </div>
      <div class="small muted">${pts.length} session${pts.length === 1 ? '' : 's'}${change ? ` · best hold <span class="${change > 0 ? 'up' : 'down'}">${change > 0 ? '▲' : '▼'} ${fmtHold(Math.abs(change))}</span> since ${fmtDate(first.date)}` : ''}</div>
      <div class="section-title">Best hold<span class="count">m:ss${ex.eachSide ? ' per side' : ''}</span></div>
      <div class="chart" id="chart"></div>
      ${list((p) => fmtHold(p.bestHold))}`;
    lineChart(document.getElementById('chart'), { series: [{ name: 'Best hold', color: CHART_ACCENT, points: perDay(pts, 'bestHold') }], unit: '', time: true, format: fmtHold });
    return;
  }

  const best = pts.reduce((a, p) => (p.bestReps > a.bestReps ? p : a), pts[0]);
  const heaviest = pts.reduce((a, p) => (p.topLoad > a.topLoad ? p : a), pts[0]);
  const anyAdded = pts.some((p) => p.topLoad !== 0);
  $app.innerHTML = `${head({ title: 'Progress' })}${viewSeg(view)}${pickerBtn(ex)}
    <div class="kpis">
      <div><div class="big">${best.bestReps}<small>reps</small></div><div class="small muted">Most reps · ${fmtDate(best.date)}</div></div>
      <div><div class="big">${heaviest.topLoad > 0 ? `+${fmtNum(heaviest.topLoad)}<small>kg</small>` : heaviest.topLoad < 0 ? `${fmtNum(-heaviest.topLoad)}<small>kg</small>` : 'BW'}</div>
        <div class="small muted">${heaviest.topLoad > 0 ? 'Most added weight' : heaviest.topLoad < 0 ? 'Least assistance' : 'Bodyweight only'}</div></div>
    </div>
    <div class="section-title">Best reps<span class="count">most reps in one set</span></div>
    <div class="chart" id="chart"></div>
    ${anyAdded ? `<div class="section-title">Added weight<span class="count">kg · below 0 = assisted</span></div>
    <div class="chart" id="chart-kg"></div>` : ''}
    ${list((p) => `${p.bestReps}<span class="small faint">reps</span>`)}`;
  lineChart(document.getElementById('chart'), { series: [{ name: 'Best reps', color: CHART_ACCENT, points: perDay(pts, 'bestReps') }], unit: 'reps', integer: true, format: (v) => fmtNum(v, 0) });
  if (anyAdded) {
    lineChart(document.getElementById('chart-kg'), {
      series: [{ name: 'Added weight', color: CHART_ACCENT, points: perDay(pts, 'topLoad') }], unit: 'kg',
      format: (v) => (v > 0 ? `+${fmtNum(v)}` : fmtNum(v)),
    });
  }
}

actions['progress-pick'] = () => openExercisePicker({
  title: 'Exercise',
  only: trainedIds(),
  allowNew: false,
  onPick: (id) => { app.ui.progressEx = id; rerender(); },
});
