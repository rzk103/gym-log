/**
 * Progress: per-exercise chart (top set + estimated 1RM) and session list.
 */

import { app, actions, rerender, exById } from './core.js';
import { icon } from './icons.js';
import { head, openExercisePicker } from './ui.js';
import { lineChart, CHART_ACCENT, CHART_GREY } from './chart.js';
import { exerciseHistory, entryStats, sortedSessions, bestSet, fmtSetShort } from './stats.js';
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
        <div class="li-sub">Best ${esc(fmtSetShort(p.best))} · ${p.sets} sets · ${Math.round(p.volume)} kg</div></div>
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

actions['progress-pick'] = () => openExercisePicker({
  title: 'Exercise',
  only: trainedIds(),
  allowNew: false,
  onPick: (id) => { app.ui.progressEx = id; rerender(); },
});
