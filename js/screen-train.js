/**
 * Train: start / repeat / paste when idle; the live workout (set table, number pad, rest timer)
 * when a workout is running.
 */

import { app, actions, commit, rerender, go, exById, toast, haptic, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { stopRest, onTick } from './rest.js';
import { head, openExercisePicker, saveFile, datePick } from './ui.js';
import { blocksHTML } from './sets-ui.js';
import { newWorkout, addExercise, workoutCounts, finishWorkout, workoutFromSession } from './workout.js';
import { sortedSessions, weeklyCheck, bodyWeightOn } from './stats.js';
import { timelineHTML } from './screen-history.js';
import { openCardioLog } from './screen-cardio.js';
import { latestBackupKey } from './store.js';
import { weeklyLoad } from './cardio.js';
import { today, fmtDate, esc } from './util.js';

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
  const wk = weeklyCheck(st, today());
  const load = weeklyLoad(st, today());
  const weekSets = wk.groups.reduce((a, g) => a + g.sets, 0) + wk.otherGroups.reduce((a, g) => a + g.sets, 0);
  const backup = latestBackupKey();
  const showNotice = backup && !localStorage.getItem(noticeKey(backup));
  const lastNames = last ? [...new Set(last.entries.map((e) => exById(e.exId)?.name).filter(Boolean))] : [];

  document.getElementById('app').innerHTML = `
    ${head({
      title: 'Train',
      sub: `This week: ${wk.sessions} of 3–4 sessions · ${weekSets} sets${load.cardioCount ? ` · ${load.cardioCount} cardio` : ''}`,
      right: `<a class="icon-btn" href="#settings" aria-label="Settings">${icon('settings', 24)}</a>`,
    })}
    ${showNotice ? `<div class="notice"><span class="accent">${icon('download', 20)}</span>
      <div style="flex:1">App updated. All your data was kept. A copy of your data from before the update is saved on this phone.
        <div class="btn-row" style="margin-top:8px"><button class="btn btn-sm" data-act="notice-download">Save copy</button>
        <button class="btn-text" data-act="notice-dismiss">Dismiss</button></div></div></div>` : ''}
    <div class="btn-row start">
      <button class="btn btn-primary btn-lg" data-act="start">Start workout</button>
      <button class="btn btn-lg" data-act="log-cardio">Log cardio</button>
    </div>
    <div class="list">
      <a class="li" href="#paste"><span class="li-icon">${icon('clipboard')}</span>
        <div class="li-main"><div class="li-title">Paste from notes</div></div><span class="li-end chev">${icon('chevronRight', 20)}</span></a>
      <button class="li${last ? '' : ' disabled'}" data-act="repeat-last"><span class="li-icon">${icon('repeat')}</span>
        <div class="li-main"><div class="li-title">Repeat last session</div>
        <div class="li-sub">${last ? `${fmtDate(last.date)} · ${esc(lastNames.slice(0, 3).join(', '))}${lastNames.length > 3 ? ` +${lastNames.length - 3}` : ''}` : 'No sessions yet'}</div></div>
        <span class="li-end chev">${icon('chevronRight', 20)}</span></button>
    </div>
    ${timelineHTML(3, 'Recent')}`;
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
  app.state.draft = newWorkout(today());
  commit();
  rerender();
  openExercisePicker({ onPick: pickIntoWorkout });
};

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

const elapsed = (w) => {
  if (!w.startedAt) return null;
  const s = Math.max(0, Math.floor((Date.now() - w.startedAt) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

onTick(() => {
  const el = document.getElementById('clock');
  if (el && app.state.draft) el.textContent = elapsed(app.state.draft) ?? 'Workout';
});

function renderActive(w) {
  const c = workoutCounts(app.state, w, bodyWeightOn(app.state, w.date));
  document.getElementById('app').innerHTML = `
    <header class="head">
      <div><div class="clock" id="clock">${elapsed(w) ?? 'Workout'}</div>
        <div class="sub">${w.date === today() ? 'Today' : fmtDate(w.date)} · ${c.done} of ${c.total} sets · ${Math.round(c.volume)} kg</div></div>
      <button class="btn btn-primary btn-sm" data-act="finish">Finish</button>
    </header>
    ${blocksHTML(w, 'draft')}
    <button class="btn" data-act="add-exercise" style="margin-top:16px">${icon('plus', 20)}Add exercise</button>
    <div class="btn-row" style="justify-content:space-between;margin-top:8px">
      <button class="btn-text" data-act="workout-date">${icon('calendar', 18)}${w.date === today() ? 'Change date' : fmtDate(w.date)}</button>
      <button class="btn-text" data-act="discard">Discard workout</button>
    </div>`;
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

function finishNow() {
  const { session } = finishWorkout(app.state, app.state.draft);
  app.state.sessions.push(session);
  app.state.draft = null;
  commit();
  stopRest();
  haptic([10, 60, 10]);
  go(`#report/${session.id}`);
}
