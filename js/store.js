/**
 * Persistence: the whole app state lives in one localStorage key as JSON.
 * Small data (a few years of sessions is well under 1 MB), so localStorage is plenty.
 *
 * State shape:
 * {
 *   version: 1,
 *   profile:   { age, sex, weightKg, goal }        // printed at the top of the copied report
 *   settings:  { dumbbellStep, weightStep, sideStep }
 *   exercises: [Exercise]                          // see library.js
 *   sessions:  [{ id, date:'YYYY-MM-DD', createdAt, entries:[{ exId, sets:[Set] }] }]
 *              Set = { w, r }   total kg (or per-dumbbell kg) × reps
 *                  | { side, r } plates per side × reps (per-side lifts; total = 2×side + bar)
 *   bodyweights: [{ date, kg }]                    // one per day
 *   draft:     null | { date, entries }            // quick-log session in progress
 * }
 */

import { defaultExercises } from './library.js';

const KEY = 'gymlog.v1';

export function defaultState() {
  return {
    version: 1,
    profile: { age: 23, sex: 'M', weightKg: 71, goal: 'Recomposition (beginner)' },
    settings: { dumbbellStep: 2.5, weightStep: 2.5, sideStep: 2.5 },
    exercises: defaultExercises(),
    sessions: [],
    bodyweights: [],
    draft: null,
  };
}

/** Load state from localStorage (or defaults on first launch / corrupt data). */
export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    return migrate(JSON.parse(raw));
  } catch (e) {
    console.error('Could not read saved data, starting fresh', e);
    return defaultState();
  }
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

/** Fill in any missing fields so older backups keep working. */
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
    draft: s.draft || null,
    version: 1,
  };
}

/** Serialize for the backup file. */
export function exportJSON(state) {
  return JSON.stringify({ app: 'gym-log', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

/** Parse and validate a backup file. Throws a readable error if it isn't one. */
export function importJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!data || !Array.isArray(data.sessions) || !Array.isArray(data.exercises)) {
    throw new Error('This does not look like a Gym Log backup (missing sessions/exercises).');
  }
  delete data.app; delete data.exportedAt;
  return migrate(data);
}
