/**
 * Persistence: the whole app state lives in ONE localStorage key as JSON.
 *
 * The key is still 'gymlog.v1' on purpose: it is where existing data lives. The schema
 * version is stored inside the data (state.version) and upgraded by migrate().
 *
 * State shape (schema version 3):
 * {
 *   version: 3,
 *   profile:   { age, sex, weightKg, goal }            // printed at the top of the copied report
 *   settings:  { dumbbellStep, weightStep, sideStep, restDefault, poolLengthM }
 *   exercises: [Exercise]                              // see library.js (+ optional rest: seconds, 0 = off)
 *   sessions:  [{ id, date:'YYYY-MM-DD', createdAt, startedAt?, finishedAt?, entries:[{ exId, sets:[Set] }] }]
 *              Set = { w, r }    total kg (or per-dumbbell kg) × reps
 *                  | { side, r } plates per side × reps (per-side lifts; total = 2×side + bar)
 *   bodyweights: [{ date, kg }]                        // one per day
 *   cardio:    [CardioRecord]                          // see cardio.js
 *   draft:     null | Workout                          // workout in progress (see workout.js)
 * }
 *
 * Upgrades (all additive: no field is ever removed or renamed):
 *   v1 -> v2  settings.restDefault; sessions may carry startedAt / finishedAt;
 *             the quick-log draft became a Workout (see migrateDraft)
 *   v2 -> v3  cardio: [] and settings.poolLengthM (last pool length used)
 *
 * Safety: before an upgrade, the raw JSON is copied untouched to 'gymlog.backup.preV<new>'
 * (v1 data -> gymlog.backup.preV2, v2 data -> gymlog.backup.preV3), never overwritten, and
 * unreadable data is copied aside instead of being overwritten.
 */

import { defaultExercises } from './library.js';
import { normalizeCardio } from './cardio.js';
import { uid, localDateTime, parseLocalDateTime } from './util.js';

export const STORAGE_KEY = 'gymlog.v1';
export const SCHEMA_VERSION = 3;
/** Untouched copy of the data as it was before an upgrade to version n. */
export const backupKey = (n) => `gymlog.backup.preV${n}`;
export const PRE_UPGRADE_KEY = backupKey(2); // kept for the v1 -> v2 upgrade tests
/** Newest pre-upgrade copy present on this phone (for "Copy from before the update"). */
export function latestBackupKey(storage = globalThis.localStorage) {
  for (let n = SCHEMA_VERSION; n >= 2; n--) if (storage.getItem(backupKey(n))) return backupKey(n);
  return null;
}

/** Version of the export file format (independent of the storage schema above). */
export const EXPORT_SCHEMA_VERSION = 2;

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: { age: 23, sex: 'M', weightKg: 71, goal: 'Recomposition (beginner)' },
    settings: { dumbbellStep: 2.5, weightStep: 2.5, sideStep: 2.5, restDefault: 90, poolLengthM: 25 },
    exercises: defaultExercises(),
    sessions: [],
    bodyweights: [],
    cardio: [],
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
  const from = data.version || 1;
  if (from < SCHEMA_VERSION) {
    const key = backupKey(from + 1);
    if (!storage.getItem(key)) storage.setItem(key, raw); // untouched copy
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
 * Bring any saved state (v1, v2 or v3, possibly partial) up to the current schema.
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
    cardio: Array.isArray(s.cardio) ? s.cardio : [],
    draft: migrateDraft(s.draft),
    version: SCHEMA_VERSION,
  };
}

/* ------------------------------------------------------------------ */
/* Export file (one file, everything)                                  */
/* ------------------------------------------------------------------ */

/** Short explanation written into every export, so the file reads on its own. */
export const FIELD_GUIDE = {
  times: 'All times are local (the phone\'s time zone, see "timeZone"), ISO 8601 without offset. exportedAt includes the offset.',
  nulls: 'Empty optional values are null. Numbers are always numbers.',
  gymSessions: 'One per workout. date = YYYY-MM-DD; startLocal/endLocal = when the live workout was started/finished (null if typed in later). entries[].sets[]: {"w": kg, "r": reps} for normal lifts (kg = total, or per dumbbell for dumbbell lifts); {"side": kg per side, "r": reps} for plate-loaded lifts, total = 2 × side + the exercise\'s bar (exercises[].bar, kg).',
  bodyWeight: 'Morning weigh-ins: {"date": YYYY-MM-DD, "kg": number}.',
  cardio: 'One per activity. type = run | swim | golf; only the matching sub-object (run / swim / golf) is filled, the others are null. startLocal = start time as on the watch (match it to the Huawei Health screenshot). durationSec = moving time in seconds. avgHr/maxHr in bpm, calories in kcal, rpe = effort 1–10. run.paceSecPerKm, run.speedKmh, swim.laps and swim.paceSecPer100m are calculated from distance and duration.',
  exercises: 'Exercise library: id (used in gymSessions), name, muscle group, rep range (repMin–repMax), bar weight in kg for per-side lifts.',
};

/** Gym session -> export shape: same fields, but times as local ISO strings and the exercise name added. */
function exportSession(state, s) {
  return {
    id: s.id,
    date: s.date,
    startLocal: s.startedAt ? localDateTime(s.startedAt) : null,
    endLocal: s.finishedAt ? localDateTime(s.finishedAt) : null,
    createdLocal: s.createdAt ? localDateTime(s.createdAt) : null,
    entries: s.entries.map((e) => ({
      exId: e.exId,
      exercise: state.exercises.find((x) => x.id === e.exId)?.name ?? null,
      sets: e.sets.map((set) => (set.side != null ? { side: set.side, r: set.r } : { w: set.w ?? 0, r: set.r })),
    })),
  };
}

/** Export shape -> stored session. */
function importSession(s) {
  const out = {
    id: s.id || uid(),
    date: s.date,
    createdAt: parseLocalDateTime(s.createdLocal) ?? parseLocalDateTime(s.startLocal) ?? parseLocalDateTime(`${s.date}T12:00`),
    entries: (s.entries || []).map((e) => ({
      exId: e.exId,
      sets: (e.sets || []).map((set) => (set.side != null ? { side: Number(set.side), r: Number(set.r) } : { w: Number(set.w ?? 0), r: Number(set.r) })),
    })),
  };
  const st = parseLocalDateTime(s.startLocal), en = parseLocalDateTime(s.endLocal);
  if (st) out.startedAt = st;
  if (en) out.finishedAt = en;
  return out;
}

const byDateTime = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The export object (schemaVersion 2): gym, body weight and cardio in one file. */
export function exportData(state, now = Date.now()) {
  const sessions = [...state.sessions].sort((a, b) => byDateTime(a.date, b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    app: 'gym-log',
    exportedAt: localDateTime(now, true),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    fieldGuide: FIELD_GUIDE,
    gymSessions: sessions.map((s) => exportSession(state, s)),
    bodyWeight: [...state.bodyweights].sort((a, b) => byDateTime(a.date, b.date)).map((b) => ({ date: b.date, kg: Number(b.kg) })),
    cardio: [...(state.cardio || [])].sort((a, b) => byDateTime(a.startLocal, b.startLocal)).map(normalizeCardio),
    exercises: state.exercises,
    profile: state.profile,
    settings: state.settings,
    workoutInProgress: state.draft || null,
  };
}

/** Serialize for the backup file. */
export function exportJSON(state, now = Date.now()) {
  return JSON.stringify(exportData(state, now), null, 2);
}

/** File name for an export made on a given day: gym-log-YYYY-MM-DD.json */
export const exportFileName = (isoDate) => `gym-log-${isoDate}.json`;

/**
 * Parse and validate a backup file. Accepts:
 *   - exports with schemaVersion 2 (gymSessions / bodyWeight / cardio)
 *   - older backups (no schemaVersion; app state with version 1 or 2: sessions / exercises)
 * Throws a readable error if it isn't one.
 */
export function importJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!data || typeof data !== 'object') throw new Error('This does not look like a Gym Log backup.');

  if (data.schemaVersion != null) {
    if (data.schemaVersion > EXPORT_SCHEMA_VERSION) throw new Error('This backup was made by a newer version of the app. Update the app first.');
    if (!Array.isArray(data.gymSessions)) throw new Error('This does not look like a Gym Log backup (missing gymSessions).');
    const exercises = Array.isArray(data.exercises) && data.exercises.length ? data.exercises : defaultExercises();
    // Sessions that point at exercises not in the file get a placeholder, so nothing is lost.
    for (const s of data.gymSessions) {
      for (const e of s.entries || []) {
        if (!exercises.some((x) => x.id === e.exId)) {
          exercises.push({ id: e.exId, name: e.exercise || e.exId, group: 'Other', equip: 'machine', perSide: (e.sets || []).some((x) => x.side != null), bar: 0, repMin: 8, repMax: 12, aliases: [] });
        }
      }
    }
    const cardio = [];
    for (const c of data.cardio || []) {
      try { cardio.push(normalizeCardio(c)); } catch (e) { throw new Error(`A cardio entry could not be read (${e.message}).`); }
    }
    return migrate({
      version: SCHEMA_VERSION,
      profile: data.profile,
      settings: data.settings,
      exercises,
      sessions: data.gymSessions.map(importSession),
      bodyweights: (data.bodyWeight || []).map((b) => ({ date: b.date, kg: Number(b.kg) })),
      cardio,
      draft: data.workoutInProgress || null,
    });
  }

  if (!Array.isArray(data.sessions) || !Array.isArray(data.exercises)) {
    throw new Error('This does not look like a Gym Log backup (missing sessions/exercises).');
  }
  delete data.app; delete data.exportedAt;
  return migrate(data);
}
