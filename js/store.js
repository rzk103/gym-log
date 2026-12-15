/**
 * Persistence: the whole app state lives in ONE localStorage key as JSON.
 *
 * The key is still 'gymlog.v1' on purpose: it is where existing data lives. The schema
 * version is stored inside the data (state.version) and upgraded by migrate().
 *
 * State shape (schema version 5):
 * {
 *   version: 5,
 *   profile:   { age, sex, weightKg, goal }            // printed at the top of the copied report
 *   settings:  { dumbbellStep, weightStep, sideStep, restDefault, poolLengthM,
 *                restByType: { compound, isolation, timed } (seconds),
 *                restSound: { sound, volume 0–1, vibrate, warn10, customName } }
 *   exercises: [Exercise]                              // see library.js (kind, rest, …)
 *   sessions:  [{ id, date:'YYYY-MM-DD', createdAt, startedAt?, finishedAt?, kind: 'gym'|'mobility',
 *                 programRef: null | { source, programId, sessionId }, programName?, sessionName?,
 *                 entries:[{ exId, sets:[Set] }] }]
 *              Set (weight × reps)     = { w, r }    total kg (or per-dumbbell kg) × reps
 *                                      | { side, r } plates per side × reps (total = 2×side + bar)
 *              Set (bodyweight × reps) = { w, r }    w = added kg (0 none, negative = assisted)
 *              Set (timed)             = { t, w }    t = seconds held (per side for "each side"), w = added kg
 *   bodyweights: [{ date, kg }]                        // one per day
 *   cardio:    [CardioRecord]                          // see cardio.js
 *   draft:     null | Workout                          // workout in progress (see workout.js)
 *   templates: [Template], programs: [Program], activeProgram: null | ActiveProgram   // see programs.js
 * }
 *
 * Upgrades (all additive: no field is ever removed or renamed):
 *   v1 -> v2  settings.restDefault; sessions may carry startedAt / finishedAt;
 *             the quick-log draft became a Workout (see migrateDraft)
 *   v2 -> v3  cardio: [] and settings.poolLengthM (last pool length used)
 *   v3 -> v4  exercise types: the bodyweight / timed defaults are added to the library (unless one
 *             with the same name exists), settings.restByType and settings.restSound
 *   v4 -> v5  programs: exercises get catalogId (null), gym sessions kind ('gym') and programRef (null),
 *             cardio programRef (null); new templates: [], programs: [], activeProgram: null
 *
 * Safety: before an upgrade, the raw JSON is copied untouched to 'gymlog.backup.preV<new>'
 * (v1 data -> gymlog.backup.preV2, …, v4 data -> gymlog.backup.preV5), never overwritten, and
 * unreadable data is copied aside instead of being overwritten.
 */

import { defaultExercises, bodyweightDefaults, kindOf } from './library.js';
import { normalizeCardio, normalizeProgramRef } from './cardio.js';
import { uid, localDateTime, parseLocalDateTime, normalizeText } from './util.js';

export const STORAGE_KEY = 'gymlog.v1';
export const SCHEMA_VERSION = 5;
/** Untouched copy of the data as it was before an upgrade to version n. */
export const backupKey = (n) => `gymlog.backup.preV${n}`;
export const PRE_UPGRADE_KEY = backupKey(2); // kept for the v1 -> v2 upgrade tests
/** Newest pre-upgrade copy present on this phone (for "Copy from before the update"). */
export function latestBackupKey(storage = globalThis.localStorage) {
  for (let n = SCHEMA_VERSION; n >= 2; n--) if (storage.getItem(backupKey(n))) return backupKey(n);
  return null;
}

/** Version of the export file format (independent of the storage schema above). */
export const EXPORT_SCHEMA_VERSION = 3;

/** Default rest per exercise group, seconds (Settings → Rest timer). */
export const DEFAULT_REST_BY_TYPE = { compound: 120, isolation: 60, timed: 60 };
/** End-of-rest sound (see sound.js). */
export const DEFAULT_REST_SOUND = { sound: 'chime', volume: 0.8, vibrate: true, warn10: true, customName: null };

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: { age: 23, sex: 'M', weightKg: 71, goal: 'Recomposition (beginner)' },
    settings: {
      dumbbellStep: 2.5, weightStep: 2.5, sideStep: 2.5, restDefault: 90, poolLengthM: 25,
      restByType: { ...DEFAULT_REST_BY_TYPE },
      restSound: { ...DEFAULT_REST_SOUND },
    },
    exercises: defaultExercises().map((e) => ({ ...e, catalogId: null })),
    sessions: [],
    bodyweights: [],
    cardio: [],
    draft: null,
    templates: [],
    programs: [],
    activeProgram: null,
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

const nameKey = (n) => normalizeText(n).replace(/[^a-z0-9]+/g, '');

/**
 * v3 -> v4: add the bodyweight and timed default exercises. One is skipped when the library
 * already has an exercise with that name (or one of its other names), e.g. a custom "Pull ups".
 * Such a custom exercise becomes "bodyweight × reps" only if every set logged for it has no
 * weight (so its history reads exactly the same); otherwise it is left as it is.
 */
export function addBodyweightDefaults(exercises, sessions = []) {
  const out = [...exercises];
  for (const def of bodyweightDefaults()) {
    if (out.some((e) => e.id === def.id)) continue;
    const keys = new Set([def.name, ...def.aliases].map(nameKey));
    const same = out.find((e) => keys.has(nameKey(e.name)));
    if (!same) { out.push(def); continue; }
    if (def.kind === 'bodyweight_reps' && !same.kind) {
      const sets = sessions.flatMap((s) => s.entries.filter((e) => e.exId === same.id).flatMap((e) => e.sets));
      if (sets.every((x) => x.side == null && !x.w)) {
        const i = out.indexOf(same);
        out[i] = { ...same, kind: 'bodyweight_reps' };
      }
    }
  }
  return out;
}

/**
 * Bring any saved state (v1 to v5, possibly partial) up to the current schema.
 * Unknown fields are kept; body weights are never altered, sessions and cardio only gain fields.
 * Exercises are only added to (v4 upgrade, see addBodyweightDefaults) and gain catalogId (v5).
 */
export function migrate(s) {
  const d = defaultState();
  const from = s.version || 1;
  const sessions = Array.isArray(s.sessions) ? s.sessions : [];
  let exercises = Array.isArray(s.exercises) && s.exercises.length ? s.exercises : d.exercises;
  if (from < 4 && exercises !== d.exercises) exercises = addBodyweightDefaults(exercises, sessions);
  const set = s.settings || {};
  // Before v4 there was one "Default rest" (90 s). If it was changed, keep it for lifts.
  const keptRest = from < 4 && !set.restByType && set.restDefault > 0 && set.restDefault !== 90
    ? { compound: set.restDefault, isolation: set.restDefault } : {};
  return {
    ...d,
    ...s,
    profile: { ...d.profile, ...(s.profile || {}) },
    settings: {
      ...d.settings, ...set,
      restByType: { ...d.settings.restByType, ...keptRest, ...(set.restByType || {}) },
      restSound: { ...d.settings.restSound, ...(set.restSound || {}) },
    },
    exercises: exercises.map((e) => ('catalogId' in e ? e : { ...e, catalogId: null })),
    sessions: sessions.map((x) => ({ ...x, kind: x.kind === 'mobility' ? 'mobility' : 'gym', programRef: x.programRef ?? null })),
    bodyweights: Array.isArray(s.bodyweights) ? s.bodyweights : [],
    cardio: (Array.isArray(s.cardio) ? s.cardio : []).map((c) => ('programRef' in c ? c : { ...c, programRef: null })),
    draft: migrateDraft(s.draft),
    templates: Array.isArray(s.templates) ? s.templates : [],
    programs: Array.isArray(s.programs) ? s.programs : [],
    activeProgram: s.activeProgram && s.activeProgram.programId ? s.activeProgram : null,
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
  gymSessions: 'One per workout. date = YYYY-MM-DD; startLocal/endLocal = when the live workout was started/finished (null if typed in later). Each entry has "kind" (weight_reps | bodyweight_reps | timed) and sets[] shaped by kind. weight_reps: {"w": kg, "r": reps} (kg = total, or per dumbbell for dumbbell lifts), or {"side": kg per side, "r": reps} for plate-loaded lifts, total = 2 × side + the exercise\'s bar (exercises[].bar, kg). bodyweight_reps: {"reps": n, "addedKg": kg added with a belt / vest, negative = assisted (machine or band), null = bodyweight only}. timed: {"durationSec": seconds held, "addedKg": kg or null}; when "eachSide" is true the time is per side.',
  bodyWeight: 'Morning weigh-ins: {"date": YYYY-MM-DD, "kg": number}.',
  cardio: 'One per activity. type = run | swim | golf; only the matching sub-object (run / swim / golf) is filled, the others are null. startLocal = start time as on the watch (match it to the Huawei Health screenshot). durationSec = moving time in seconds. avgHr/maxHr in bpm, calories in kcal, rpe = effort 1–10. run.paceSecPerKm, run.speedKmh, swim.laps and swim.paceSecPer100m are calculated from distance and duration.',
  exercises: 'Exercise library: id (used in gymSessions), name, kind, muscle group (group "Mobility" = stretches and drills), rep range (repMin–repMax), target hold in seconds for timed exercises (holdMin–holdMax), bar weight in kg for per-side lifts. catalogId = the built-in program exercise it was created from or linked to (null if none).',
  sessionKind: 'gymSessions[].kind: "gym", or "mobility" for a stretch / mobility session (left out of volume, PRs and hard sets). setsPlanned (mobility only) = holds and drills in the plan, so done / planned can be shown.',
  programRef: 'gymSessions[].programRef and cardio[].programRef: what the session was started from, or null. {"source": "builtin" | "user" | "template", "programId": id, "sessionId": id or null for a template}. Built-in programs are not in this file (they ship with the app); user programs and templates are below. programName and sessionName are copied into gym sessions so the file reads on its own.',
  templates: 'My workouts: {"id", "name", "createdLocal", "updatedLocal", "exercises": [Prescription]}.',
  prescription: 'Prescription: {"exId", "sets", "reps": n or [min, max] (rep exercises), "seconds": n (timed holds), "perSide": true if reps/seconds are per side, "amrapLast": true if the last set is as many reps as possible, "rir": reps to leave in reserve, "rest": seconds, "note"}.',
  programs: 'My programs (made or customized): {"id", "name", "basedOn": built-in program id or null, "daysPerWeek", "rotation": [sessionId] (the order Next up follows), "week": [sessionId or null × 7, Monday first] or null, "sessions": [{"id", "name", "type": "strength" | "mobility" | "cardio", "minutes", "exercises": [Prescription]} or for cardio {"cardio": {"type": "run", "sessionType", "durationMin": [min, max], "note"}}]}.',
  activeProgram: 'The program being followed, or null: {"source": "builtin" | "user", "programId", "rotationIndex": position of the next session in its rotation, "startedLocal"}.',
};

/** One saved set -> export shape for its exercise kind. */
export function exportSet(set, kind) {
  if (kind === 'bodyweight_reps') return { reps: set.r, addedKg: set.w ? set.w : null };
  if (kind === 'timed') return { durationSec: set.t, addedKg: set.w ? set.w : null };
  return set.side != null ? { side: set.side, r: set.r } : { w: set.w ?? 0, r: set.r };
}

/** Export set -> saved set (any kind, old files too). */
export function importSet(set) {
  if (set.durationSec != null) return { t: Number(set.durationSec), w: Number(set.addedKg ?? 0) };
  if (set.reps != null) return { w: Number(set.addedKg ?? 0), r: Number(set.reps) };
  return set.side != null ? { side: Number(set.side), r: Number(set.r) } : { w: Number(set.w ?? 0), r: Number(set.r) };
}

/** Gym session -> export shape: same fields, but times as local ISO strings and the exercise name added. */
function exportSession(state, s) {
  return {
    id: s.id,
    date: s.date,
    startLocal: s.startedAt ? localDateTime(s.startedAt) : null,
    endLocal: s.finishedAt ? localDateTime(s.finishedAt) : null,
    createdLocal: s.createdAt ? localDateTime(s.createdAt) : null,
    kind: s.kind === 'mobility' ? 'mobility' : 'gym',
    programRef: s.programRef || null,
    programName: s.programName || null,
    sessionName: s.sessionName || null,
    ...(s.setsPlanned != null ? { setsPlanned: s.setsPlanned } : {}),
    entries: s.entries.map((e) => {
      const ex = state.exercises.find((x) => x.id === e.exId);
      const kind = ex ? kindOf(ex) : e.sets.some((x) => x.t != null) ? 'timed' : 'weight_reps';
      return {
        exId: e.exId,
        exercise: ex?.name ?? null,
        kind,
        eachSide: kind === 'timed' ? !!ex?.eachSide : null,
        sets: e.sets.map((set) => exportSet(set, kind)),
      };
    }),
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
      sets: (e.sets || []).map(importSet),
    })),
  };
  const st = parseLocalDateTime(s.startLocal), en = parseLocalDateTime(s.endLocal);
  if (st) out.startedAt = st;
  if (en) out.finishedAt = en;
  // v3 files: where the session came from (v2 files have none: gym, no program).
  out.kind = s.kind === 'mobility' ? 'mobility' : 'gym';
  out.programRef = normalizeProgramRef(s.programRef);
  if (out.programRef) { out.programName = s.programName ?? null; out.sessionName = s.sessionName ?? null; }
  if (Number.isFinite(s.setsPlanned)) out.setsPlanned = s.setsPlanned;
  return out;
}

const byDateTime = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The export object (schemaVersion 3): gym, body weight, cardio, your templates and programs in one file. */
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
    exercises: state.exercises.map((e) => ({ ...e, kind: kindOf(e) })),
    templates: state.templates || [],
    programs: state.programs || [],
    activeProgram: state.activeProgram || null,
    profile: state.profile,
    settings: state.settings,
    workoutInProgress: state.draft || null,
  };
}

/** Templates, programs and the active program from a v3 file (bad entries are dropped, not guessed). */
function importPrograms(data) {
  const ok = (x) => x && typeof x === 'object' && x.id != null && typeof x.name === 'string';
  const templates = (Array.isArray(data.templates) ? data.templates : [])
    .filter((t) => ok(t) && Array.isArray(t.exercises));
  const programs = (Array.isArray(data.programs) ? data.programs : [])
    .filter((p) => ok(p) && Array.isArray(p.sessions) && Array.isArray(p.rotation));
  const a = data.activeProgram;
  const activeProgram = a && a.programId && ['builtin', 'user'].includes(a.source)
    && (a.source === 'builtin' || programs.some((p) => p.id === a.programId))
    ? { source: a.source, programId: String(a.programId), rotationIndex: Number(a.rotationIndex) || 0, startedLocal: a.startedLocal ?? null }
    : null;
  return { templates, programs, activeProgram };
}

/** Serialize for the backup file. */
export function exportJSON(state, now = Date.now()) {
  return JSON.stringify(exportData(state, now), null, 2);
}

/** File name for an export made on a given day: gym-log-YYYY-MM-DD.json */
export const exportFileName = (isoDate) => `gym-log-${isoDate}.json`;

/**
 * Parse and validate a backup file. Accepts:
 *   - exports with schemaVersion 3 (+ templates / programs / activeProgram, session programRef)
 *   - exports with schemaVersion 2 (gymSessions / bodyWeight / cardio): no templates or programs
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
    // "kind" is written for every exercise in the file; weight × reps is the default, so it isn't stored.
    const exercises = Array.isArray(data.exercises) && data.exercises.length
      ? data.exercises.map(({ kind, ...e }) => (kind && kind !== 'weight_reps' ? { ...e, kind } : e))
      : defaultExercises();
    // Sessions that point at exercises not in the file get a placeholder, so nothing is lost.
    for (const s of data.gymSessions) {
      for (const e of s.entries || []) {
        if (!exercises.some((x) => x.id === e.exId)) {
          const kind = ['bodyweight_reps', 'timed'].includes(e.kind) ? e.kind : 'weight_reps';
          exercises.push({
            id: e.exId, name: e.exercise || e.exId, group: 'Other', equip: kind === 'weight_reps' ? 'machine' : 'bodyweight',
            perSide: (e.sets || []).some((x) => x.side != null), bar: 0, repMin: 8, repMax: 12, aliases: [],
            ...(kind === 'weight_reps' ? {} : { kind }), ...(kind === 'timed' ? { eachSide: !!e.eachSide } : {}),
          });
        }
      }
    }
    const cardio = [];
    for (const c of data.cardio || []) {
      try { cardio.push(normalizeCardio(c)); } catch (e) { throw new Error(`A cardio entry could not be read (${e.message}).`); }
    }
    // A file from before exercise types (no "kind" anywhere) gets the v4 upgrade like stored data.
    const typed = data.exercises?.some?.((x) => x.kind) || data.gymSessions.some((s) => (s.entries || []).some((e) => e.kind));
    return migrate({
      version: typed ? SCHEMA_VERSION : 3,
      profile: data.profile,
      settings: data.settings,
      exercises,
      sessions: data.gymSessions.map(importSession),
      bodyweights: (data.bodyWeight || []).map((b) => ({ date: b.date, kg: Number(b.kg) })),
      cardio,
      draft: data.workoutInProgress || null,
      ...(data.schemaVersion >= 3 ? importPrograms(data) : {}),
    });
  }

  if (!Array.isArray(data.sessions) || !Array.isArray(data.exercises)) {
    throw new Error('This does not look like a Gym Log backup (missing sessions/exercises).');
  }
  delete data.app; delete data.exportedAt;
  return migrate(data);
}
