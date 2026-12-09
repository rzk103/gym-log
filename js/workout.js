/**
 * Workout in progress (Strong/Hevy style): exercises with set rows that are filled in and ticked.
 * Pure logic over the state object (no DOM) so it can be unit-tested.
 *
 * Workout = {
 *   date: 'YYYY-MM-DD', startedAt: ms | null,
 *   rest: null | { endAt: ms, total: seconds, exId },
 *   exercises: [{ key, exId, sets: [{ key, kg: number|null, reps: number|null, done: boolean }] }]
 * }
 * kg is plates per side for per-side exercises, otherwise total (or per-dumbbell) kg.
 * null kg / reps = not typed yet: the UI shows a suggestion (last time's set) and ticking uses it.
 */

import { exerciseHistory, setLoad } from './stats.js';
import { uid } from './util.js';

export const DEFAULT_SETS = 3;

/** The number shown in the kg column for a saved set. */
export const loadOf = (set) => set.side ?? set.w ?? 0;

export const emptySet = () => ({ key: uid(), kg: null, reps: null, done: false });

export function newWorkout(date, now = Date.now()) {
  return { date, startedAt: now, rest: null, exercises: [] };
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
  const ex = state.exercises.find((e) => e.id === block.exId);
  const prev = previousSets(state, block.exId);
  if (prev[index]) return { kg: loadOf(prev[index]), reps: prev[index].r };
  for (let i = index - 1; i >= 0; i--) {
    const s = block.sets[i];
    if (s.kg != null || s.reps != null) {
      const sug = suggestion(state, block, i);
      return { kg: s.kg ?? sug.kg, reps: s.reps ?? sug.reps };
    }
  }
  const last = prev[prev.length - 1];
  if (last) return { kg: loadOf(last), reps: last.r };
  return { kg: null, reps: ex?.repMin ?? 8 };
}

/** Effective values of a set: typed values, falling back to the suggestion. */
export function effective(state, block, index) {
  const s = block.sets[index];
  const sug = suggestion(state, block, index);
  return { kg: s.kg ?? sug.kg, reps: s.reps ?? sug.reps, typedKg: s.kg != null, typedReps: s.reps != null };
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
  if (!(eff.reps > 0)) return { error: 'Enter reps first' };
  set.kg = eff.kg ?? 0;
  set.reps = eff.reps;
  set.done = true;
  return { done: true };
}

/** Rest time (s) for an exercise: its own setting, else the default. 0 = no timer. */
export function restFor(state, exId) {
  const ex = state.exercises.find((e) => e.id === exId);
  return ex?.rest ?? state.settings.restDefault ?? 90;
}

/** Counts for the header. */
export function workoutCounts(state, w) {
  let done = 0, total = 0, volume = 0;
  for (const b of w.exercises) {
    const ex = state.exercises.find((e) => e.id === b.exId);
    for (const s of b.sets) {
      total++;
      if (!s.done) continue;
      done++;
      const load = setLoad(ex?.perSide ? { side: s.kg } : { w: s.kg }, ex);
      volume += load > 0 ? load * s.reps : s.reps;
    }
  }
  return { done, total, volume };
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
      sets.push(ex?.perSide ? { side: s.kg ?? 0, r: s.reps } : { w: s.kg ?? 0, r: s.reps });
    }
    const existing = entries.find((e) => e.exId === b.exId);
    if (existing) existing.sets.push(...sets);
    else if (sets.length) entries.push({ exId: b.exId, sets });
  }
  if (!entries.length) return { session: null, unticked };
  return {
    session: {
      id: uid(), date: w.date, createdAt: now,
      ...(w.startedAt ? { startedAt: w.startedAt, finishedAt: now } : {}),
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
