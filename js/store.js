/**
 * Persistence: the whole app state lives in ONE localStorage key as JSON.
 *
 * The key is still 'gymlog.v1' on purpose: it is where existing data lives. The schema
 * version is stored inside the data (state.version) and upgraded by migrate().
 *
 * State shape (schema version 2):
 * {
 *   version: 2,
 *   profile:   { age, sex, weightKg, goal }            // printed at the top of the copied report
 *   settings:  { dumbbellStep, weightStep, sideStep, restDefault }
 *   exercises: [Exercise]                              // see library.js (+ optional rest: seconds, 0 = off)
 *   sessions:  [{ id, date:'YYYY-MM-DD', createdAt, startedAt?, finishedAt?, entries:[{ exId, sets:[Set] }] }]
 *              Set = { w, r }    total kg (or per-dumbbell kg) × reps
 *                  | { side, r } plates per side × reps (per-side lifts; total = 2×side + bar)
 *   bodyweights: [{ date, kg }]                        // one per day
 *   draft:     null | Workout                          // workout in progress (see workout.js)
 * }
 *
 * v1 -> v2 changes (all additive, no field removed or renamed):
 *   - settings.restDefault (90 s) added
 *   - sessions may carry startedAt / finishedAt (for duration)
 *   - draft (quick-log in progress) changed from { date, entries, current, load, reps }
 *     to a Workout { date, startedAt, exercises:[{ key, exId, sets:[{ key, kg, reps, done }] }], rest }
 *
 * Safety: before the first upgrade, the raw v1 JSON is copied untouched to PRE_UPGRADE_KEY,
 * and unreadable data is copied aside instead of being overwritten.
 */

import { defaultExercises } from './library.js';
import { uid } from './util.js';

export const STORAGE_KEY = 'gymlog.v1';
export const PRE_UPGRADE_KEY = 'gymlog.backup.preV2';
export const SCHEMA_VERSION = 2;

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: { age: 23, sex: 'M', weightKg: 71, goal: 'Recomposition (beginner)' },
    settings: { dumbbellStep: 2.5, weightStep: 2.5, sideStep: 2.5, restDefault: 90 },
    exercises: defaultExercises(),
    sessions: [],
    bodyweights: [],
    draft: null,
  };
}

/**
 * Load state (or defaults on first launch).
 * @param {Storage} storage localStorage, injectable for tests
 */
export function loadState(storage = globalThis.localStorage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return defaultState();
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    // Never silently overwrite data we can't read: park it under another key first.
    storage.setItem(`gymlog.unreadable.${Date.now()}`, raw);
    console.error('Saved data could not be read; a copy was kept', e);
    return defaultState();
  }
  if ((data.version || 1) < SCHEMA_VERSION) {
    if (!storage.getItem(PRE_UPGRADE_KEY)) storage.setItem(PRE_UPGRADE_KEY, raw); // untouched copy
    const upgraded = migrate(data);
    storage.setItem(STORAGE_KEY, JSON.stringify(upgraded));
    return upgraded;
  }
  return migrate(data);
}

export function saveState(state, storage = globalThis.localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/** Convert a v1 quick-log draft into a v2 workout (its logged sets become ticked sets). */
export function migrateDraft(old) {
  if (!old || Array.isArray(old.exercises)) return old || null;
  if (!Array.isArray(old.entries) || !old.entries.length) return null;
  return {
    date: old.date,
    startedAt: null,
    rest: null,
    exercises: old.entries.map((e) => ({
      key: uid(),
      exId: e.exId,
      sets: e.sets.map((s) => ({ key: uid(), kg: s.side ?? s.w ?? 0, reps: s.r, done: true })),
    })),
  };
}

/**
 * Bring any saved state (v1 or v2, possibly partial) up to the current schema.
 * Unknown fields are kept; sessions, exercises and body weights are never altered.
 */
export function migrate(s) {
  const d = defaultState();
  return {
    ...d,
    ...s,
    profile: { ...d.profile, ...(s.profile || {}) },
    settings: { ...d.settings, ...(s.settings || {}) },
    exercises: Array.isArray(s.exercises) && s.exercises.length ? s.exercises : d.exercises,
    sessions: Array.isArray(s.sessions) ? s.sessions : [],
    bodyweights: Array.isArray(s.bodyweights) ? s.bodyweights : [],
    draft: migrateDraft(s.draft),
    version: SCHEMA_VERSION,
  };
}

/** Serialize for the backup file. */
export function exportJSON(state) {
  return JSON.stringify({ app: 'gym-log', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

/** Parse and validate a backup file (v1 or v2). Throws a readable error if it isn't one. */
export function importJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!data || !Array.isArray(data.sessions) || !Array.isArray(data.exercises)) {
    throw new Error('This does not look like a Gym Log backup (missing sessions/exercises).');
  }
  delete data.app; delete data.exportedAt;
  return migrate(data);
}
