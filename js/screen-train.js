/**
 * Train: start / repeat / paste when idle; the live workout (set table, number pad, rest timer)
 * when a workout is running.
 */

import { app, actions, commit, rerender, go, exById, toast, haptic, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { stopRest, onTick } from './rest.js';
import { head, openExercisePicker, saveFile, datePick } from './ui.js';
import { blocksHTML } from './sets-ui.js';
import { newWorkout, addExercise, workoutCounts, finishWorkout, workoutFromSession, elapsedSec, fmtElapsed, restFor } from './workout.js';
import { sortedSessions, weeklyCheck, bodyWeightOn } from './stats.js';
import { buildReport, sessionTitle, sessionSummary } from './report.js';
import { openCardioLog } from './screen-cardio.js';
import { latestBackupKey } from './store.js';
import { nextUpHTML, programsRowSub } from './screen-programs.js';
import { loadLibrary, libraryNow, advanceAfter, structureDiff, changeLines, rxsFromBlocks } from './programs.js';
import { chooseStartSheet } from './screen-template.js';
import { weeklyLoad, fmtDuration } from './cardio.js';
import { today, fmtDate, esc } from './util.js';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One dismissable "app updated" notice per upgrade (its key follows the backup key). */
const noticeKey = (backup) => `gymlog.notice.${backup.split('.').pop()}`;

export function renderTrain() {
  if (app.state.draft) renderActive(app.state.draft);
  else renderIdle();
}

/* ================================================================== */
/* Idle                                                                */
/* ================================================================== */

function renderIdle() {
  const st = app.state;
  const sessions = sortedSessions(st);
  const last = sessions[sessions.length - 1];
  const backup = latestBackupKey();
  const showNotice = backup && !localStorage.getItem(noticeKey(backup));
  const lastReport = last ? buildReport(st, last) : null;
  const row = (attrs, ic, title, sub, cls = '') => `<${attrs.startsWith('href') ? 'a' : 'button'} class="li${cls}" ${attrs}>
      <span class="li-icon">${icon(ic, 24)}</span>
      <div class="li-main"><div class="li-title">${title}</div><div class="li-sub">${sub}</div></div>
      <span class="chev">${icon('chevronRight')}</span></${attrs.startsWith('href') ? 'a' : 'button'}>`;

  document.getElementById('app').innerHTML = `
    <div class="screen-head"><span class="t-footnote">${fmtDate(today())}</span>
      <a class="btn-icon" href="#settings" aria-label="Settings">${icon('settings', 24)}</a></div>
    ${head({ title: 'Train' })}
    ${nextUpHTML()}
    ${showNotice ? `<div class="notice">${icon('download', 20)}
      <div style="flex:1">App updated. All your data was kept. A copy of your data from before the update is saved on this phone.
        <div class="btn-row" style="margin-top:8px"><button class="btn-text" data-act="notice-download">Save copy</button>
        <button class="btn-text muted" data-act="notice-dismiss">Dismiss</button></div></div></div>` : ''}
    <div class="list" style="margin-top:24px">
      ${row('data-act="log-cardio"', 'run', 'Log cardio', 'Run · Swim · Golf')}
      ${row('href="#programs"', 'programs', 'Programs', esc(programsRowSub()))}
      ${row(`data-act="repeat-last"${last ? '' : ' disabled'}`, 'repeat', 'Repeat last session',
        last ? `${esc(sessionTitle(st, last))} · ${fmtDate(last.date)} · ${plural(new Set(last.entries.map((e) => e.exId)).size, 'exercise')}` : 'No sessions yet', last ? '' : ' disabled')}
      ${row('href="#paste"', 'clipboard', 'Paste from notes', 'Check the preview, then save')}
    </div>
    ${thisWeekHTML(st)}
    ${last ? `<div class="section-title">Last session</div>
    <div class="list"><a class="li" href="#report/${last.id}">
      <div class="li-main"><div class="li-title">${esc(sessionTitle(st, last))} · ${fmtDate(last.date)}</div>
        <div class="li-sub">${esc(sessionSummary(lastReport))}</div></div>
      ${lastReport.prCount ? `<span class="badge better">▲ ${lastReport.prCount} PR</span>` : ''}
      <span class="chev">${icon('chevronRight')}</span></a></div>` : ''}
    <div class="action-bar"><button class="btn btn-primary" data-act="start">Start workout</button></div>`;
}

/** THIS WEEK: sessions (gym + cardio, total time) and hard sets per muscle against the 8–12 target. */
function thisWeekHTML(st) {
  const wk = weeklyCheck(st, today());
  const load = weeklyLoad(st, today());
  const gymSec = st.sessions.filter((x) => x.date >= wk.from && x.date <= wk.to && x.startedAt && x.finishedAt)
    .reduce((a, x) => a + (x.finishedAt - x.startedAt) / 1000, 0);
  const cardioSec = (st.cardio || []).filter((c) => { const d = c.startLocal.slice(0, 10); return d >= wk.from && d <= wk.to; })
    .reduce((a, c) => a + (c.durationSec || 0), 0);
  const parts = [
    wk.sessions ? `${wk.sessions} gym` : '',
    wk.mobility ? `${wk.mobility} mobility` : '',
    ...Object.entries(load.byType).filter(([, v]) => v.count).map(([k, v]) => `${v.count} ${k}`),
    gymSec + cardioSec ? fmtDuration(gymSec + cardioSec) : '',
  ].filter(Boolean);
  const total = wk.sessions + wk.mobility + load.cardioCount;
  const max = Math.max(12, ...wk.groups.map((g) => g.sets));
  const muscles = wk.sessions ? `<div class="wk-muscles">
      <div class="t-caption">Hard sets per muscle</div>
      ${wk.groups.map((g) => `<div class="muscle-row${g.status === 'low' ? ' low' : ''}"><span class="m">${esc(g.group)}</span>
        <span class="mbar"><i style="width:${Math.round((g.sets / max) * 100)}%"></i></span>
        <span class="n">${g.status === 'low' ? '⚠ ' : ''}${g.sets}</span></div>`).join('')}
    </div>
    ${wk.legWarning ? `<div class="warn-note">${icon('alert', 20)}<span>Legs: ${wk.groups.find((g) => g.group === 'Legs')?.sets || 0} hard sets, ${wk.legDays} leg day${wk.legDays === 1 ? '' : 's'} this week. Aim for 2 leg days.</span></div>` : ''}` : '';
  return `<div class="section-title">This week</div>
    <div class="list">
      <div class="wk-sessions"><span class="n">${total}</span>
        <span class="li-main"><span class="li-title">Session${total === 1 ? '' : 's'}</span>
        <span class="li-sub">${parts.length ? esc(parts.join(' · ')) : 'Nothing logged yet'} · target 3–4 gym</span></span></div>
      ${muscles}
    </div>`;
}

actions['notice-dismiss'] = () => { localStorage.setItem(noticeKey(latestBackupKey()), 'dismissed'); rerender(); };
actions['notice-download'] = async () => {
  const key = latestBackupKey();
  await saveFile(`gym-log-before-update-${today()}.json`, localStorage.getItem(key));
  localStorage.setItem(noticeKey(key), 'saved');
  rerender();
};
actions['log-cardio'] = () => openCardioLog();

actions.start = () => {
  if (app.state.templates.length) chooseStartSheet(startEmpty);
  else startEmpty();
};

function startEmpty() {
  app.state.draft = newWorkout(today());
  commit();
  rerender();
  openExercisePicker({ onPick: pickIntoWorkout });
}

actions['repeat-last'] = () => {
  const last = sortedSessions(app.state).pop();
  if (!last) return;
  app.state.draft = workoutFromSession(app.state, last, today());
  commit();
  rerender();
  toast(`Loaded ${app.state.draft.exercises.length} exercises from ${fmtDate(last.date)}`);
};

/* ================================================================== */
/* Active workout                                                      */
/* ================================================================== */

// The clock in the sticky bar: recomputed from the start time every second and when the app comes back.
const tickClock = () => {
  const el = document.getElementById('clock');
  if (el && app.state.draft) el.textContent = fmtElapsed(elapsedSec(app.state.draft));
};
onTick(tickClock);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tickClock(); });

/** Sticky bar: date · timer · sets done / total, and a 2 px progress line. */
function workoutBarHTML(w, c) {
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  return `<div class="wbar" id="wbar">
      <div class="wbar-row">
        <span class="wbar-date">${fmtDate(w.date)}</span>
        <span id="clock" class="wbar-time num" aria-hidden="true">${fmtElapsed(elapsedSec(w))}</span>
        <span class="wbar-sets num" role="status" aria-live="polite">${c.done} / ${c.total} sets</span>
      </div>
      <div class="wbar-line" aria-hidden="true"><i style="width:${pct}%"></i></div>
    </div>`;
}

function renderActive(w) {
  const c = workoutCounts(app.state, w, bodyWeightOn(app.state, w.date));
  const title = w.sessionName || (w.exercises.length ? sessionTitle(app.state, { entries: w.exercises.map((b) => ({ exId: b.exId, sets: b.sets })) }) : 'Workout');
  document.getElementById('app').innerHTML = `
    ${workoutBarHTML(w, c)}
    ${head({ title })}
    ${blocksHTML(w, 'draft')}
    <div class="workout-actions">
      <button class="btn btn-secondary" data-act="add-exercise">${icon('plus', 20)}Add exercise</button>
      <div class="btn-row">
        <button class="btn-text muted" data-act="workout-date">${icon('calendar', 20)}${w.date === today() ? 'Change date' : fmtDate(w.date)}</button>
        <button class="btn-text muted" data-act="discard">Discard workout</button>
      </div>
    </div>
    <div class="action-bar"><button class="btn btn-primary" data-act="finish">Finish</button></div>`;
}

function pickIntoWorkout(id) {
  const block = addExercise(app.state, app.state.draft, id);
  commit();
  rerender();
  document.querySelector(`.ex-block[data-b="${block.key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

actions['add-exercise'] = () => openExercisePicker({
  onPick: pickIntoWorkout,
  exclude: app.state.draft.exercises.map((b) => b.exId),
});

actions['workout-date'] = () => {
  openSheet(`<div class="sheet-title">Workout date</div>
    ${datePick(app.state.draft.date, `id="w-date" max="${today()}" aria-label="Date"`, 'input')}
    <button class="btn btn-primary" style="margin-top:16px" data-act="workout-date-save">Done</button>`, { label: 'Workout date' });
};
actions['workout-date-save'] = () => {
  const v = document.getElementById('w-date').value;
  if (v) { app.state.draft.date = v; commit(); }
  closeSheet();
  rerender();
};

actions.discard = () => withUndo('Workout discarded', () => { app.state.draft = null; });

actions.finish = () => {
  const w = app.state.draft;
  const c = workoutCounts(app.state, w, bodyWeightOn(app.state, w.date));
  if (!c.done) return toast('Tick at least one set first');
  const left = c.total - c.done;
  if (!left) return finishNow();
  openSheet(`<div class="sheet-title">Finish workout?</div>
    <p class="muted">${left} set${left > 1 ? 's are' : ' is'} not ticked and won't be saved.</p>
    <div class="btn-row" style="margin-top:16px"><button class="btn" data-act="sheet-close">Keep training</button>
    <button class="btn btn-primary" data-act="finish-now">Finish</button></div>`, { label: 'Finish workout' });
};
actions['finish-now'] = () => { closeSheet(); finishNow(); };

async function finishNow() {
  const w = app.state.draft;
  const { session } = finishWorkout(app.state, w);
  // Started from a program session or template and its structure changed: ask over the report (B7).
  app.ui.pendingChange = null;
  if (w.plan && w.programRef) {
    const diff = structureDiff(w.plan, w.exercises.filter((b) => b.sets.length));
    if (diff.changed) {
      app.ui.pendingChange = {
        sessionId: session.id, ref: w.programRef, sessionName: w.sessionName,
        rxs: rxsFromBlocks(app.state, w.exercises, (b) => restFor(app.state, b.exId, b)),
        lines: changeLines(diff, (id) => exById(id)?.name || 'exercise'),
      };
    }
  }
  // A session from the active program moves it on (the built-in library may still be loading).
  const lib = session.programRef?.source === 'builtin' ? await loadLibrary().catch(() => null) : libraryNow();
  advanceAfter(app.state, lib, session.programRef);
  app.state.sessions.push(session);
  app.state.draft = null;
  commit();
  stopRest();
  haptic([10, 60, 10]);
  go(`#report/${session.id}`);
}
