/**
 * Workout in progress (Strong/Hevy style): exercises with set rows that are filled in and ticked.
 * Pure logic over the state object (no DOM) so it can be unit-tested.
 *
 * Workout = {
 *   date: 'YYYY-MM-DD', startedAt: ms | null,
 *   rest: null | { endAt: ms, total: seconds, exId },
 *   stopwatch: null | { blockKey, setKey, startAt: ms }   // a timed set being held right now
 *   exercises: [{ key, exId, sets: [{ key, kg: number|null, reps: number|null, sec: number|null, done: boolean }],
 *                 rx?: Prescription (started from a program or template: the target, see programs.js),
 *                 rest?: seconds for this workout only (the prescription's rest, or changed in the ⋯ menu),
 *                 replacedFrom?: exId the block had in the plan before "Replace exercise" }]
 *   // Started from a program session or template (all absent otherwise):
 *   programRef?: { source, programId, sessionId }, programName?, sessionName?, sessionType?,
 *   plan?: [{ exId, sets }]   // the structure it started with, for "You changed this session"
 * }
 * kg is plates per side for per-side exercises, otherwise total (or per-dumbbell) kg.
 * Bodyweight and timed exercises: kg = ADDED kg (0 = bodyweight only, negative = assisted).
 * reps is used by rep exercises, sec (seconds held) by timed exercises.
 * null kg / reps / sec = not typed yet: the UI shows a suggestion (last time's set) and ticking uses it.
 */

import { exerciseHistory, setLoad, progressionAdvice } from './stats.js';
import { kindOf, holdRange, restGroupOf, isMobility } from './library.js';
import { uid } from './util.js';

export const DEFAULT_SETS = 3;

/** The number shown in the kg column for a saved set. */
export const loadOf = (set) => set.side ?? set.w ?? 0;

export const emptySet = () => ({ key: uid(), kg: null, reps: null, sec: null, done: false });

const exOf = (state, exId) => state.exercises.find((e) => e.id === exId);

export function newWorkout(date, now = Date.now()) {
  return { date, startedAt: now, rest: null, exercises: [] };
}

/** Rep range of a prescription: [min, max] (a single number n -> [n, n]), or null. */
export const rxRange = (rx) => (!rx || rx.reps == null ? null : Array.isArray(rx.reps) ? rx.reps : [rx.reps, rx.reps]);

/**
 * New workout from prescriptions (a program session or a template). Each exercise gets the
 * prescribed number of empty sets, its target (rx) and its rest for this workout.
 * meta: { programRef, programName, sessionName, sessionType }
 */
export function workoutFromPrescriptions(state, rxs, date, meta = {}, now = Date.now()) {
  const w = newWorkout(date, now);
  for (const rx of rxs) {
    if (!state.exercises.some((x) => x.id === rx.exId)) continue;
    w.exercises.push({ key: uid(), exId: rx.exId, sets: Array.from({ length: rx.sets || DEFAULT_SETS }, emptySet), rx: { ...rx }, rest: rx.rest ?? null });
  }
  Object.assign(w, {
    programRef: meta.programRef || null, programName: meta.programName || null, sessionName: meta.sessionName || null,
    sessionType: meta.sessionType || null, plan: w.exercises.map((b) => ({ exId: b.exId, sets: b.sets.length })),
  });
  return w;
}

/** Sets from the most recent saved session containing the exercise ([] if never done). */
export function previousSets(state, exId) {
  const h = exerciseHistory(state, exId);
  return h.length ? h[h.length - 1].entry.sets : [];
}

/** Add an exercise with as many empty sets as last time (3 if new). */
export function addExercise(state, w, exId) {
  const n = previousSets(state, exId).length || DEFAULT_SETS;
  const block = { key: uid(), exId, sets: Array.from({ length: n }, emptySet) };
  w.exercises.push(block);
  return block;
}

export function addSet(w, blockKey) {
  const block = w.exercises.find((b) => b.key === blockKey);
  const set = emptySet();
  block.sets.push(set);
  return set;
}

/**
 * What a set would be if ticked without typing: last session's matching set, else the
 * previous set in this workout, else last session's last set, else (no kg, bottom of rep range).
 */
export function suggestion(state, block, index) {
  const base = baseSuggestion(state, block, index);
  const rx = block.rx;
  if (!rx) return base;
  // From a program or template: reps from last time when inside the range, else the bottom of it;
  // timed sets default to the target time.
  const range = rxRange(rx);
  if (range && kindOf(exOf(state, block.exId)) !== 'timed') {
    const inRange = base.reps != null && base.reps >= range[0] && base.reps <= range[1];
    return { ...base, reps: inRange && !(rx.amrapLast && index === block.sets.length - 1) ? base.reps : range[0] };
  }
  if (rx.seconds) return { ...base, sec: rx.seconds };
  return base;
}

function baseSuggestion(state, block, index) {
  const ex = exOf(state, block.exId);
  const kind = kindOf(ex);
  const fromSaved = (p) => ({ kg: loadOf(p), reps: p.r ?? null, sec: p.t ?? null });
  const prev = previousSets(state, block.exId);
  if (prev[index]) return fromSaved(prev[index]);
  for (let i = index - 1; i >= 0; i--) {
    const s = block.sets[i];
    if (s.kg != null || s.reps != null || s.sec != null) {
      const sug = baseSuggestion(state, block, i);
      return { kg: s.kg ?? sug.kg, reps: s.reps ?? sug.reps, sec: s.sec ?? sug.sec };
    }
  }
  const last = prev[prev.length - 1];
  if (last) return fromSaved(last);
  if (kind === 'timed') return { kg: 0, reps: null, sec: holdRange(ex)[0] };
  return { kg: kind === 'bodyweight_reps' ? 0 : null, reps: ex?.repMin ?? 8, sec: null };
}

/** Effective values of a set: typed values, falling back to the suggestion. */
export function effective(state, block, index) {
  const s = block.sets[index];
  const sug = suggestion(state, block, index);
  return {
    kg: s.kg ?? sug.kg, reps: s.reps ?? sug.reps, sec: s.sec ?? sug.sec,
    typedKg: s.kg != null, typedReps: s.reps != null, typedSec: s.sec != null,
  };
}

/**
 * Tick / untick a set. Ticking freezes the effective values into the set.
 * @returns { done: boolean } or { error: string }
 */
export function toggleSet(state, w, blockKey, setKey) {
  const block = w.exercises.find((b) => b.key === blockKey);
  const i = block.sets.findIndex((s) => s.key === setKey);
  const set = block.sets[i];
  if (set.done) { set.done = false; return { done: false }; }
  const eff = effective(state, block, i);
  set.kg = eff.kg ?? 0;
  if (kindOf(exOf(state, block.exId)) === 'timed') {
    if (!(eff.sec > 0)) return { error: 'Enter a time first' };
    set.sec = eff.sec;
  } else {
    if (!(eff.reps > 0)) return { error: 'Enter reps first' };
    set.reps = eff.reps;
  }
  set.done = true;
  return { done: true };
}

/**
 * Rest time (s) for an exercise: this workout's (block.rest: a program's prescription), else its own setting, else the default for its group
 * (heavy compound / isolation / timed hold, Settings → Rest timer). 0 = no timer.
 */
export function restFor(state, exId, block = null) {
  if (block?.rest != null) return block.rest;
  const ex = exOf(state, exId);
  if (ex?.rest != null) return ex.rest;
  const byType = state.settings.restByType;
  const g = restGroupOf(ex);
  return byType?.[g] ?? state.settings.restDefault ?? 90;
}

/* ------------------------------------------------------------------ */
/* Stopwatch for timed sets                                            */
/* ------------------------------------------------------------------ */

/** Start holding a set: one stopwatch at a time (starting another stops the first, keeping its time). */
export function startStopwatch(w, blockKey, setKey, now = Date.now()) {
  if (w.stopwatch) stopStopwatch(w, now);
  w.stopwatch = { blockKey, setKey, startAt: now };
}

/** Stop the stopwatch: the held time (whole seconds) goes into the set. Returns { set, sec } or null. */
export function stopStopwatch(w, now = Date.now()) {
  const sw = w.stopwatch;
  if (!sw) return null;
  w.stopwatch = null;
  const set = w.exercises.find((b) => b.key === sw.blockKey)?.sets.find((x) => x.key === sw.setKey);
  if (!set) return null;
  const sec = Math.max(1, Math.round((now - sw.startAt) / 1000));
  set.sec = sec;
  return { set, sec };
}

export const stopwatchSeconds = (w, now = Date.now()) => (w?.stopwatch ? Math.max(0, Math.floor((now - w.stopwatch.startAt) / 1000)) : 0);

/** Seconds since the workout started (from the stored start time, so it is right after the phone sleeps). */
export const elapsedSec = (w, now = Date.now()) => (w?.startedAt ? Math.max(0, Math.floor((now - w.startedAt) / 1000)) : null);

/** Workout clock: m:ss under an hour, then h:mm:ss. */
export function fmtElapsed(sec) {
  if (sec == null) return '';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Counts for the sticky bar: done = ticked sets, total = every set row. */
export function workoutCounts(state, w, bw = null) {
  let done = 0, total = 0, volume = 0;
  for (const b of w.exercises) {
    const ex = state.exercises.find((e) => e.id === b.exId);
    for (const s of b.sets) {
      total++;
      if (!s.done) continue;
      done++;
      const kind = kindOf(ex);
      if (kind === 'timed') continue;
      if (kind === 'bodyweight_reps') { volume += Math.max(0, (bw ?? 0) + (s.kg || 0)) * s.reps; continue; }
      const load = setLoad(ex?.perSide ? { side: s.kg } : { w: s.kg }, ex);
      volume += load > 0 ? load * s.reps : s.reps;
    }
  }
  return { done, total, volume };
}

/** Draft / editor set -> saved set for the exercise's kind. */
export function savedSet(ex, s) {
  const kind = kindOf(ex);
  if (kind === 'timed') return { t: s.sec, w: s.kg ?? 0 };
  if (kind === 'bodyweight_reps') return { w: s.kg ?? 0, r: s.reps };
  return ex?.perSide ? { side: s.kg ?? 0, r: s.reps } : { w: s.kg ?? 0, r: s.reps };
}

/**
 * Turn the workout into a saved session (ticked sets only).
 * @returns { session, unticked } (session is null if nothing was ticked)
 */
export function finishWorkout(state, w, now = Date.now()) {
  let unticked = 0;
  const entries = [];
  for (const b of w.exercises) {
    const ex = state.exercises.find((e) => e.id === b.exId);
    const sets = [];
    for (const s of b.sets) {
      if (!s.done) { unticked++; continue; }
      sets.push(savedSet(ex, s));
    }
    const existing = entries.find((e) => e.exId === b.exId);
    if (existing) existing.sets.push(...sets);
    else if (sets.length) entries.push({ exId: b.exId, sets });
  }
  if (!entries.length) return { session: null, unticked };
  const mobility = w.sessionType === 'mobility'
    || entries.every((e) => isMobility(state.exercises.find((x) => x.id === e.exId)));
  return {
    session: {
      id: uid(), date: w.date, createdAt: now,
      ...(w.startedAt ? { startedAt: w.startedAt, finishedAt: now } : {}),
      kind: mobility ? 'mobility' : 'gym',
      // Mobility report: "holds and drills done out of the total" needs the total.
      ...(mobility ? { setsPlanned: entries.reduce((a, e) => a + e.sets.length, 0) + unticked } : {}),
      programRef: w.programRef || null,
      ...(w.programRef ? { programName: w.programName || null, sessionName: w.sessionName || null } : {}),
      entries,
    },
    unticked,
  };
}

/** New workout with the same exercises and set counts as a saved session (values left empty). */
export function workoutFromSession(state, session, date, now = Date.now()) {
  const w = newWorkout(date, now);
  for (const e of session.entries) {
    if (!state.exercises.some((x) => x.id === e.exId)) continue;
    const block = w.exercises.find((b) => b.exId === e.exId);
    if (block) block.sets.push(...e.sets.map(emptySet));
    else w.exercises.push({ key: uid(), exId: e.exId, sets: e.sets.map(emptySet) });
  }
  return w;
}

/* ------------------------------------------------------------------ */
/* Removing and moving (shared by the live workout and the editors)    */
/* ------------------------------------------------------------------ */

const blockOf = (w, blockKey) => w.exercises.find((b) => b.key === blockKey);

/**
 * Remove one set (ticked or not). An exercise always keeps at least one row: removing its
 * last set leaves one empty set. Returns what restoreSet needs to put it back exactly.
 */
export function removeSet(w, blockKey, setKey) {
  const block = blockOf(w, blockKey);
  const index = block ? block.sets.findIndex((s) => s.key === setKey) : -1;
  if (index < 0) return null;
  const [set] = block.sets.splice(index, 1);
  let placeholderKey = null;
  if (!block.sets.length) {
    const blank = emptySet();
    block.sets.push(blank);
    placeholderKey = blank.key;
  }
  return { blockKey, index, set, placeholderKey };
}

/** Undo removeSet: same position, same values (the empty placeholder row goes away again). */
export function restoreSet(w, undo) {
  const block = undo && blockOf(w, undo.blockKey);
  if (!block) return false;
  if (undo.placeholderKey) {
    const i = block.sets.findIndex((s) => s.key === undo.placeholderKey);
    const p = block.sets[i];
    if (p && p.kg == null && p.reps == null && p.sec == null && !p.done) block.sets.splice(i, 1);
  }
  block.sets.splice(Math.min(undo.index, block.sets.length), 0, undo.set);
  return true;
}

/** Remove a whole exercise; returns what restoreBlock needs. */
export function removeBlock(w, blockKey) {
  const index = w.exercises.findIndex((b) => b.key === blockKey);
  if (index < 0) return null;
  const [block] = w.exercises.splice(index, 1);
  return { index, block };
}

export function restoreBlock(w, undo) {
  if (!undo) return false;
  w.exercises.splice(Math.min(undo.index, w.exercises.length), 0, undo.block);
  return true;
}

/** Move an exercise up (-1) or down (+1). Returns false at the ends. */
export function moveBlock(w, blockKey, d) {
  const i = w.exercises.findIndex((b) => b.key === blockKey);
  const j = i + d;
  if (i < 0 || j < 0 || j >= w.exercises.length) return false;
  [w.exercises[i], w.exercises[j]] = [w.exercises[j], w.exercises[i]];
  return true;
}

/* ------------------------------------------------------------------ */
/* Programs and templates: suggested weight, replacing, countdown      */
/* ------------------------------------------------------------------ */

/**
 * "↑ 2.5 kg suggested": when the advice engine says add weight (every working set reached the
 * top of the PROGRAM's rep range last time). Returns { inc, perSide } in the block's kg units, or
 * null. Only for blocks started from a program or template, and never applied by itself.
 */
export function suggestedIncrement(state, block) {
  const rx = block.rx;
  const range = rxRange(rx);
  if (!range) return null;
  const ex = exOf(state, block.exId);
  const kind = kindOf(ex);
  if (!ex || kind === 'timed' || isMobility(ex)) return null;
  const h = exerciseHistory(state, block.exId);
  if (!h.length) return null;
  const { entry } = h[h.length - 1];
  const adv = progressionAdvice(entry, { ...ex, repMin: range[0], repMax: range[1] }, h.slice(0, -1), state.settings);
  if (adv.kind !== 'add-weight') return null;
  const st = state.settings || {};
  if (kind === 'bodyweight_reps') {
    const top = Math.max(...entry.sets.map((x) => x.w || 0));
    return { inc: top < 0 ? Math.min(5, -top) : 2.5, perSide: false };
  }
  const top = entry.sets.reduce((a, x) => (setLoad(x, ex) > setLoad(a, ex) ? x : a), entry.sets[0]);
  if (top.side != null) return { inc: ex.equip === 'hexbar' ? (top.side < 40 ? 5 : 2.5) : st.sideStep || 2.5, perSide: true };
  if (!top.w) return null; // "add load": no number to suggest
  return { inc: ex.equip === 'dumbbell' ? st.dumbbellStep || 2.5 : st.weightStep || 2.5, perSide: false };
}

/** Apply the suggestion: add inc to every unticked set (on top of what it would be). */
export function applyIncrement(state, block, inc) {
  block.sets.forEach((s, i) => {
    if (s.done) return;
    const base = effective(state, block, i).kg ?? 0;
    s.kg = Math.round((base + inc) * 100) / 100;
  });
  block.bumped = true;
}

/**
 * Replace exercise: same number of sets and the same rest, weight and reps cleared. The block
 * remembers the exercise it had in the plan (replacedFrom) for "You changed this session".
 * A timed <-> reps change switches the target too.
 */
export function replaceExercise(state, w, blockKey, exId) {
  const b = w.exercises.find((x) => x.key === blockKey);
  if (!b || b.exId === exId) return false;
  if (w.stopwatch?.blockKey === b.key) w.stopwatch = null;
  if (w.countdown?.blockKey === b.key) w.countdown = null;
  const from = b.replacedFrom || b.exId;
  if (from === exId) delete b.replacedFrom; else b.replacedFrom = from;
  b.exId = exId;
  b.sets = b.sets.map(() => emptySet());
  delete b.bumped;
  if (b.rx) {
    const ex = exOf(state, exId);
    const timed = kindOf(ex) === 'timed';
    const rx = { ...b.rx, exId };
    if (timed && !rx.seconds) { delete rx.reps; delete rx.amrapLast; rx.seconds = ex?.holdMin ?? 30; }
    if (!timed && rx.seconds) { delete rx.seconds; rx.reps = [ex?.repMin ?? 8, ex?.repMax ?? 12]; }
    b.rx = rx;
  }
  return true;
}

/**
 * Countdown for a prescribed hold (▶ on a program's timed set). Per side: it runs twice, with a
 * "Switch sides" cue in between. Times are absolute, so it survives the phone sleeping.
 * w.countdown = { blockKey, setKey, total: s, endAt: ms, side: 1|2, sides: 1|2 }
 */
export function startCountdown(w, blockKey, setKey, total, sides = 1, now = Date.now()) {
  if (w.stopwatch) stopStopwatch(w, now);
  w.countdown = { blockKey, setKey, total, endAt: now + total * 1000, side: 1, sides };
}

export const countdownLeft = (w, now = Date.now()) => (w?.countdown ? Math.max(0, Math.ceil((w.countdown.endAt - now) / 1000)) : 0);

/**
 * Move the countdown on. Returns 'switch' (first side over), 'done' (the set is ticked with the
 * target time), or null. Never more than one step per call.
 */
export function advanceCountdown(state, w, now = Date.now()) {
  const cd = w.countdown;
  if (!cd || now < cd.endAt) return null;
  if (cd.side < cd.sides) { cd.side += 1; cd.endAt = Math.max(cd.endAt, now - 1000) + cd.total * 1000; return 'switch'; }
  w.countdown = null;
  const b = w.exercises.find((x) => x.key === cd.blockKey);
  const set = b?.sets.find((x) => x.key === cd.setKey);
  if (!set) return null;
  set.sec = cd.total;
  if (!set.done) toggleSet(state, w, b.key, set.key);
  return 'done';
}
