/**
 * Train: start / repeat / paste when idle; the live workout (set table, number pad, rest timer)
 * when a workout is running.
 */

import { app, actions, commit, rerender, go, exById, toast, haptic, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { openNumpad } from './numpad.js';
import { startRest, stopRest, onTick } from './rest.js';
import { head, fmtRest, fmtLoadValue, totalOf, openExercisePicker, saveFile } from './ui.js';
import {
  newWorkout, addExercise, addSet, previousSets, effective, toggleSet, restFor, workoutCounts,
  finishWorkout, workoutFromSession, loadOf,
} from './workout.js';
import { sortedSessions, weeklyCheck } from './stats.js';
import { PRE_UPGRADE_KEY } from './store.js';
import { EQUIPMENT } from './library.js';
import { today, fmtDate, fmtNum, esc } from './util.js';

const NOTICE_KEY = 'gymlog.notice.preV2';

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
  const weekSets = wk.groups.reduce((a, g) => a + g.sets, 0) + wk.otherGroups.reduce((a, g) => a + g.sets, 0);
  const showNotice = localStorage.getItem(PRE_UPGRADE_KEY) && !localStorage.getItem(NOTICE_KEY);
  const lastNames = last ? [...new Set(last.entries.map((e) => exById(e.exId)?.name).filter(Boolean))] : [];

  document.getElementById('app').innerHTML = `
    ${head({
      title: 'Train',
      sub: `This week: ${wk.sessions} of 3–4 sessions · ${weekSets} sets`,
      right: `<a class="icon-btn" href="#settings" aria-label="Settings">${icon('settings', 24)}</a>`,
    })}
    ${showNotice ? `<div class="notice"><span class="accent">${icon('download', 20)}</span>
      <div style="flex:1">App updated. All your data was kept. A copy of your data from before the update is saved on this phone.
        <div class="btn-row" style="margin-top:8px"><button class="btn btn-sm" data-act="notice-download">Save copy</button>
        <button class="btn-text" data-act="notice-dismiss">Dismiss</button></div></div></div>` : ''}
    <button class="btn btn-primary btn-lg start" data-act="start">Start workout</button>
    <div class="list">
      <a class="li" href="#paste"><span class="li-icon">${icon('clipboard')}</span>
        <div class="li-main"><div class="li-title">Paste from notes</div></div><span class="li-end chev">${icon('chevronRight', 20)}</span></a>
      <button class="li${last ? '' : ' disabled'}" data-act="repeat-last"><span class="li-icon">${icon('repeat')}</span>
        <div class="li-main"><div class="li-title">Repeat last session</div>
        <div class="li-sub">${last ? `${fmtDate(last.date)} · ${esc(lastNames.slice(0, 3).join(', '))}${lastNames.length > 3 ? ` +${lastNames.length - 3}` : ''}` : 'No sessions yet'}</div></div>
        <span class="li-end chev">${icon('chevronRight', 20)}</span></button>
    </div>
    ${sessions.length ? `<div class="section-title">Recent</div><div class="list">${sessions.slice(-3).reverse().map((s) => {
      const n = s.entries.reduce((a, e) => a + e.sets.length, 0);
      return `<a class="li" href="#report/${s.id}"><div class="li-main"><div class="li-title">${fmtDate(s.date)}</div>
        <div class="li-sub">${esc([...new Set(s.entries.map((e) => exById(e.exId)?.group).filter(Boolean))].join(' · '))}</div></div>
        <span class="li-end">${n} sets<span class="chev">${icon('chevronRight', 20)}</span></span></a>`;
    }).join('')}</div>` : ''}`;
}

actions['notice-dismiss'] = () => { localStorage.setItem(NOTICE_KEY, 'dismissed'); rerender(); };
actions['notice-download'] = async () => {
  await saveFile('gym-log-backup-before-update.json', localStorage.getItem(PRE_UPGRADE_KEY));
  localStorage.setItem(NOTICE_KEY, 'saved');
  rerender();
};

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
  const c = workoutCounts(app.state, w);
  document.getElementById('app').innerHTML = `
    <header class="head">
      <div><div class="clock" id="clock">${elapsed(w) ?? 'Workout'}</div>
        <div class="sub">${w.date === today() ? 'Today' : fmtDate(w.date)} · ${c.done} of ${c.total} sets · ${Math.round(c.volume)} kg</div></div>
      <button class="btn btn-primary btn-sm" data-act="finish">Finish</button>
    </header>
    ${w.exercises.map((b) => blockHTML(w, b)).join('')}
    <button class="btn" data-act="add-exercise" style="margin-top:16px">${icon('plus', 20)}Add exercise</button>
    <div class="btn-row" style="justify-content:space-between;margin-top:8px">
      <button class="btn-text" data-act="workout-date">${icon('calendar', 18)}${w.date === today() ? 'Change date' : fmtDate(w.date)}</button>
      <button class="btn-text" data-act="discard">Discard workout</button>
    </div>`;
}

function blockHTML(w, b) {
  const ex = exById(b.exId) || { name: '(deleted exercise)', repMin: 8, repMax: 12 };
  const prev = previousSets(app.state, b.exId);
  const done = b.sets.filter((s) => s.done).length;
  const sub = [
    `${ex.repMin}–${ex.repMax} reps`,
    `Rest ${fmtRest(restFor(app.state, b.exId))}`,
    ex.perSide ? `2 × plates + ${fmtNum(ex.bar)} kg bar` : '',
    b.collapsed ? `${done}/${b.sets.length} sets` : '',
  ].filter(Boolean).join(' · ');
  const kgHead = ex.perSide ? 'kg/side' : 'kg';

  return `<section class="ex-block" data-b="${b.key}">
    <div class="ex-head swipe" data-swipe="ex-del" data-b="${b.key}">
      <div class="swipe-bg">Remove</div>
      <div class="swipe-fg">
        <button class="ex-name" data-act="ex-collapse" data-b="${b.key}" aria-expanded="${!b.collapsed}">
          <span class="t">${esc(ex.name)}</span><span class="s">${esc(sub)}</span></button>
        <button class="icon-btn" data-act="ex-menu" data-b="${b.key}" aria-label="Options for ${esc(ex.name)}">${icon('more', 24)}</button>
      </div>
    </div>
    ${b.collapsed ? '' : `<div class="sets">
      <div class="set-grid sets-head"><span>Set</span><span>Previous</span><span>${kgHead}</span><span>Reps</span><span style="display:flex;justify-content:center">${icon('check', 16)}</span></div>
      ${b.sets.map((s, i) => setRowHTML(b, s, i, ex, prev[i])).join('')}
      <button class="btn-text add-set" data-act="add-set" data-b="${b.key}">${icon('plus', 18)}Add set</button>
    </div>`}
  </section>`;
}

function setRowHTML(b, s, i, ex, prev) {
  const eff = effective(app.state, b, i);
  const kgShown = fmtLoadValue(eff.kg, ex);
  const total = ex.perSide && eff.kg != null ? `≈ ${fmtNum(totalOf(eff.kg, ex))} kg` : '';
  // Per-side lifts show the per-side load, the same unit as the "kg/side" column.
  const prevTxt = prev ? `${loadOf(prev) ? fmtNum(loadOf(prev), 2) : 'BW'} × ${prev.r}` : '–';
  return `<div class="swipe" data-swipe="set-del" data-b="${b.key}" data-s="${s.key}">
    <div class="swipe-bg">Delete</div>
    <div class="swipe-fg set-grid set-row${s.done ? ' done' : ''}">
      <span class="set-num">${i + 1}</span>
      <button class="set-prev" data-act="copy-prev" data-b="${b.key}" data-s="${s.key}" ${prev ? '' : 'disabled'} aria-label="Copy previous: ${esc(prevTxt)}">${esc(prevTxt)}</button>
      <button class="cell" data-act="edit-kg" data-b="${b.key}" data-s="${s.key}" aria-label="Weight, set ${i + 1}">
        <span class="v${eff.typedKg || s.done ? '' : ' sug'}" style="${ex.perSide ? 'font-size:18px' : ''}">${esc(kgShown)}</span>${total ? `<span class="t">${total}</span>` : ''}</button>
      <button class="cell" data-act="edit-reps" data-b="${b.key}" data-s="${s.key}" aria-label="Reps, set ${i + 1}">
        <span class="v${eff.typedReps || s.done ? '' : ' sug'}">${eff.reps ?? '–'}</span></button>
      <button class="tick" data-act="tick" data-b="${b.key}" data-s="${s.key}" aria-pressed="${s.done}" aria-label="Complete set ${i + 1}">${icon('check', 22)}</button>
    </div></div>`;
}

/* ---------- lookups ---------- */

function find(el) {
  const w = app.state.draft;
  const b = w?.exercises.find((x) => x.key === el.dataset.b);
  const i = b ? b.sets.findIndex((x) => x.key === el.dataset.s) : -1;
  return { w, b, i, s: b?.sets[i], ex: b && exById(b.exId) };
}

function pickIntoWorkout(id) {
  const block = addExercise(app.state, app.state.draft, id);
  commit();
  rerender();
  document.querySelector(`.ex-block[data-b="${block.key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- workout actions ---------- */

actions['add-exercise'] = () => openExercisePicker({
  onPick: pickIntoWorkout,
  exclude: app.state.draft.exercises.map((b) => b.exId),
});

actions['ex-collapse'] = (el) => {
  const { b } = find(el);
  b.collapsed = !b.collapsed;
  commit();
  rerender();
};

actions['add-set'] = (el) => {
  addSet(app.state.draft, el.dataset.b);
  commit();
  haptic(5);
  rerender();
};

actions['copy-prev'] = (el) => {
  const { b, s, i } = find(el);
  const prev = previousSets(app.state, b.exId)[i];
  if (!prev) return;
  s.kg = loadOf(prev);
  s.reps = prev.r;
  commit();
  haptic(5);
  rerender();
};

actions.tick = (el) => {
  const { w, b, s, ex } = find(el);
  const res = toggleSet(app.state, w, b.key, s.key);
  if (res.error) return toast(res.error);
  commit();
  if (res.done) {
    haptic(10);
    startRest(restFor(app.state, b.exId), b.exId);
  } else if (w.rest?.exId === b.exId) stopRest();
  rerender();
  if (res.done && ex && b.sets.every((x) => x.done)) toast(`${ex.name} done`);
};

function openKgPad(el) {
  const { b, s, i, ex } = find(el);
  const eff = effective(app.state, b, i);
  const step = ex.perSide ? app.state.settings.sideStep : ex.equip === 'dumbbell' ? app.state.settings.dumbbellStep : app.state.settings.weightStep;
  openNumpad({
    title: `Set ${i + 1} · ${ex.name}`,
    label: ex.perSide ? `kg per side (bar ${fmtNum(ex.bar)} kg)` : ex.equip === 'dumbbell' ? 'kg per dumbbell' : 'kg',
    value: s.kg, placeholder: eff.kg ?? 0,
    steps: [-(step || 2.5), step || 2.5],
    decimals: true,
    hint: ex.perSide ? (n) => `2 × ${fmtNum(n, 2)} kg ≈ ${fmtNum(totalOf(n, ex))} kg total` : null,
    onCommit: (v) => { if (v !== s.kg) { s.kg = v; commit(); rerender(); } },
    next: { label: 'Reps', run: () => openRepsPad(el) },
  });
}

function openRepsPad(el) {
  const { b, s, i, ex } = find(el);
  const eff = effective(app.state, b, i);
  openNumpad({
    title: `Set ${i + 1} · ${ex.name}`,
    label: `reps (target ${ex.repMin}–${ex.repMax})`,
    value: s.reps, placeholder: eff.reps ?? ex.repMin,
    steps: [-1, 1],
    decimals: false,
    onCommit: (v) => { if (v !== s.reps) { s.reps = v == null ? null : Math.round(v); commit(); rerender(); } },
    next: s.done ? null : { label: 'Complete set', run: () => { closeSheet(); actions.tick(document.querySelector(`.tick[data-s="${s.key}"]`)); } },
  });
}

actions['edit-kg'] = openKgPad;
actions['edit-reps'] = openRepsPad;

actions['set-del'] = (row) => {
  const { b, i } = find(row);
  if (i < 0) return;
  withUndo(`Set ${i + 1} deleted`, () => { b.sets.splice(i, 1); });
};

actions['ex-del'] = (row) => {
  const { w, b, ex } = find(row);
  withUndo(`${ex?.name || 'Exercise'} removed`, () => { w.exercises = w.exercises.filter((x) => x !== b); });
};

/* Exercise options: rest timer, reorder, settings, remove */
actions['ex-menu'] = (el) => {
  const { b, ex } = find(el);
  const rest = restFor(app.state, b.exId);
  openSheet(`<div class="sheet-title">${esc(ex.name)}</div>
    <div class="label">Rest timer for this exercise</div>
    <div class="chips">${[0, 60, 90, 120, 150, 180, 240].map((s) => `<button class="chip${s === rest ? ' on' : ''}" data-act="ex-rest" data-b="${b.key}" data-sec="${s}">${fmtRest(s)}</button>`).join('')}</div>
    <div class="list" style="margin-top:16px">
      <button class="li" data-act="ex-move" data-b="${b.key}" data-d="-1"><div class="li-main"><div class="li-title">Move up</div></div></button>
      <button class="li" data-act="ex-move" data-b="${b.key}" data-d="1"><div class="li-main"><div class="li-title">Move down</div></div></button>
      <a class="li" href="#exercise/${ex.id}" data-act="sheet-nav"><div class="li-main"><div class="li-title">Exercise settings</div>
        <div class="li-sub">${esc(EQUIPMENT[ex.equip] || ex.equip)} · ${ex.repMin}–${ex.repMax} reps${ex.perSide ? ` · bar ${fmtNum(ex.bar)} kg` : ''}</div></div></a>
      <button class="li" data-act="ex-remove" data-b="${b.key}"><div class="li-main"><div class="li-title down">Remove from workout</div></div></button>
    </div>`, { label: `${ex.name} options` });
};
actions['sheet-nav'] = (el) => { closeSheet(); go(el.getAttribute('href')); };
actions['ex-rest'] = (el) => {
  const { ex } = find(el);
  ex.rest = Number(el.dataset.sec);
  commit();
  closeSheet();
  rerender();
  toast(`Rest for ${ex.name}: ${fmtRest(ex.rest)}`);
};
actions['ex-move'] = (el) => {
  const w = app.state.draft;
  const i = w.exercises.findIndex((x) => x.key === el.dataset.b);
  const j = i + Number(el.dataset.d);
  if (j < 0 || j >= w.exercises.length) return closeSheet();
  [w.exercises[i], w.exercises[j]] = [w.exercises[j], w.exercises[i]];
  commit();
  closeSheet();
  rerender();
};
actions['ex-remove'] = (el) => { closeSheet(); actions['ex-del'](el); };

actions['workout-date'] = () => {
  openSheet(`<div class="sheet-title">Workout date</div>
    <input class="input" type="date" id="w-date" value="${app.state.draft.date}" max="${today()}">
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
  const c = workoutCounts(app.state, w);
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
