/**
 * Programs and templates: pure logic over the state (no DOM), so it can be unit-tested.
 *
 * Built-in programs ship in data/programs.json (read-only, see its "about"). They name exercises
 * by catalog key ("bench-press"); user data names them by library id (exId). resolveCatalog()
 * links the two, lazily: only when a program session is started or copied.
 *
 * User data (storage v5, see store.js):
 *   templates[]   { id, name, createdLocal, updatedLocal, exercises: [Prescription] }
 *   programs[]    { id, name, basedOn, daysPerWeek, rotation:[sessionId], week:[sessionId|null ×7]|null,
 *                   sessions:[Session], createdLocal, updatedLocal }
 *   activeProgram { source: 'builtin'|'user', programId, rotationIndex, startedLocal } | null
 *   Session       { id, name, type: 'strength'|'mobility'|'cardio', minutes, exercises?: [Prescription],
 *                   cardio?: { type: 'run', sessionType, durationMin: [a,b], rpe?: [a,b], note? } }
 *   Prescription  { exId, sets, reps?: n | [min,max], seconds?: n, perSide?, amrapLast?, rir?, rest, note? }
 *   programRef    { source: 'builtin'|'user'|'template', programId, sessionId } (on sessions, cardio, the draft)
 */

import { kindOf, isMobility } from './library.js';
import { uid, normalizeText, localDateTime, today, weekStart, addDays } from './util.js';

/** Programs the owner asked to keep out of the app for now (still in programs.json, untouched). */
export const HIDDEN_PROGRAMS = new Set(['golf-mobility']);

/* ------------------------------------------------------------------ */
/* Built-in library                                                    */
/* ------------------------------------------------------------------ */

let library = null;
let loading = null;

/** The library once loaded, else null (screens call loadLibrary() and re-render). */
export const libraryNow = () => library;

/** Use a parsed programs.json (also used by the tests). Hidden programs are dropped here. */
export function setLibrary(doc) {
  library = doc ? { ...doc, programs: doc.programs.filter((p) => !HIDDEN_PROGRAMS.has(p.id)) } : null;
  return library;
}

/** Fetch data/programs.json once (the service worker serves it offline). */
export function loadLibrary(fetchFn = globalThis.fetch) {
  if (library) return Promise.resolve(library);
  if (!loading) {
    loading = fetchFn('data/programs.json')
      .then((r) => { if (!r.ok) throw new Error(`programs.json: ${r.status}`); return r.json(); })
      .then(setLibrary)
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

export const builtinProgram = (lib, id) => lib?.programs.find((p) => p.id === id) || null;

/** A program by reference: built-in (from the library) or one of the user's. */
export function programOf(state, lib, source, id) {
  if (source === 'user') return state.programs.find((p) => p.id === id) || null;
  return builtinProgram(lib, id);
}

export const sessionOf = (program, sessionId) => program?.sessions.find((s) => s.id === sessionId) || null;

/* ------------------------------------------------------------------ */
/* Catalog -> exercise library (spec B11)                              */
/* ------------------------------------------------------------------ */

/** Catalog muscles -> the app's muscle groups (library.js GROUPS). */
export const MUSCLE_GROUP = {
  chest: 'Chest', back: 'Back', shoulders: 'Delts', biceps: 'Biceps', triceps: 'Triceps',
  quads: 'Legs', hamstrings: 'Legs', glutes: 'Legs', calves: 'Legs', adductors: 'Legs',
  core: 'Abs/core', mobility: 'Mobility',
};
const MODE_KIND = { weight_reps: 'weight_reps', reps: 'bodyweight_reps', time: 'timed' };
const EQUIP = { barbell: 'barbell', 'ez bar': 'barbell', 'hex bar': 'barbell', dumbbell: 'dumbbell', kettlebell: 'dumbbell', cable: 'cable', machine: 'machine' };

/** Name key for matching: case, accents, punctuation, plurals ("Pull ups" = "Pull-Up") and
 *  "(per side)"-style notes ignored. */
export const nameKey = (n) => normalizeText(String(n || '').replace(/\([^)]*\)/g, ' '))
  .split(/[^a-z0-9]+/).map((w) => (w.length >= 3 ? w.replace(/s$/, '') : w)).join('');

/**
 * Find the library exercise for a catalog key, or null. In order:
 *   an exercise created from it (catalogId), the catalog name or aliases against library names,
 *   then against the library's other names (aliases), then the same id.
 */
export function findCatalogMatch(exercises, lib, key) {
  const c = lib.exercises[key];
  if (!c) return exercises.find((e) => e.id === key) || null;
  const keys = new Set([c.name, ...(c.aliases || [])].map(nameKey));
  return exercises.find((e) => e.catalogId === key)
    || exercises.find((e) => keys.has(nameKey(e.name)))
    || exercises.find((e) => (e.aliases || []).some((a) => keys.has(nameKey(a))))
    || exercises.find((e) => e.id === key)
    || null;
}

/** New library exercise from a catalog entry (and the prescription that first uses it). */
export function exerciseFromCatalog(key, c, rx = {}) {
  const kind = MODE_KIND[c.mode] || 'weight_reps';
  const [lo, hi] = Array.isArray(rx.reps) ? rx.reps : rx.reps ? [rx.reps, rx.reps] : kind === 'bodyweight_reps' ? [5, 12] : [8, 12];
  return {
    id: uid(), name: c.name, group: MUSCLE_GROUP[c.muscles?.[0]] || 'Other',
    ...(kind === 'weight_reps' ? {} : { kind }),
    equip: kind === 'weight_reps' ? EQUIP[c.equipment] || 'machine' : 'bodyweight',
    perSide: false, bar: 0, repMin: lo, repMax: hi,
    ...(kind === 'timed' ? { holdMin: rx.seconds || 30, holdMax: rx.seconds || 60, eachSide: !!rx.perSide } : {}),
    aliases: [...(c.aliases || [])],
    catalogId: key,
  };
}

/**
 * exId for a catalog key. Creates the library exercise when there is no match (mutates
 * state.exercises), so a second call returns the same one. Returns { exId, created }.
 */
export function resolveCatalog(state, lib, key, rx = {}) {
  const found = findCatalogMatch(state.exercises, lib, key);
  if (found) return { exId: found.id, created: false };
  const c = lib.exercises[key];
  if (!c) throw new Error(`Unknown catalog exercise ${key}`);
  const ex = exerciseFromCatalog(key, c, rx);
  state.exercises.push(ex);
  return { exId: ex.id, created: true };
}

/** Catalog prescription { ex, … } -> user prescription { exId, … } (resolving the exercise). */
export function rxToUser(state, lib, p) {
  const { ex, ...rest } = p;
  return { exId: resolveCatalog(state, lib, ex, p).exId, ...clone(rest) };
}

const clone = (o) => JSON.parse(JSON.stringify(o));

/** Display name for a prescription (built-in: catalog name; user: library name). */
export function rxName(state, lib, rx) {
  if (rx.exId) return state.exercises.find((e) => e.id === rx.exId)?.name || 'Exercise';
  return lib?.exercises[rx.ex]?.name || rx.ex;
}

/** Catalog entry behind a prescription or a library exercise, if any. */
export function catalogOf(state, lib, rx) {
  if (!lib) return null;
  if (rx.ex) return lib.exercises[rx.ex] || null;
  const ex = state.exercises.find((e) => e.id === rx.exId);
  if (ex?.catalogId) return lib.exercises[ex.catalogId] || null;
  for (const [, c] of Object.entries(lib.exercises)) {
    const keys = new Set([c.name, ...(c.aliases || [])].map(nameKey));
    if (ex && (keys.has(nameKey(ex.name)) || (ex.aliases || []).some((a) => keys.has(nameKey(a))))) return c;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Prescription text                                                   */
/* ------------------------------------------------------------------ */

export const fmtSec = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`);
export const fmtRestShort = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const repsText = (r) => (Array.isArray(r) ? `${r[0]}–${r[1]}` : String(r));

/** "4 × 8–12" / "5 × 5 (last set 5+)" / "2 × 30 s each side". */
export function rxSetsText(rx) {
  const amount = rx.seconds ? fmtSec(rx.seconds) : repsText(rx.reps);
  const side = rx.perSide ? ' each side' : '';
  const amrap = rx.amrapLast ? ` (last set ${Array.isArray(rx.reps) ? rx.reps[0] : rx.reps}+)` : '';
  return `${rx.sets} × ${amount}${side}${amrap}`;
}

/** Target line under an exercise: "4 × 8–12 · rest 1:30 · leave 2 in reserve". */
export function rxLine(rx) {
  return [rxSetsText(rx), rx.rest ? `rest ${fmtRestShort(rx.rest)}` : '', rx.rir != null ? `leave ${rx.rir} in reserve` : '']
    .filter(Boolean).join(' · ');
}

/* ------------------------------------------------------------------ */
/* Starting a session                                                  */
/* ------------------------------------------------------------------ */

/** Prescriptions of a session in user form (resolves catalog keys; creates missing exercises). */
export function sessionPrescriptions(state, lib, source, session) {
  return (session.exercises || []).map((p) => (source === 'builtin' ? rxToUser(state, lib, p) : clone(p)));
}

/** Structure of a plan, for the "You changed this session" check: [{ exId, sets }]. */
export const planOf = (rxs) => rxs.map((r) => ({ exId: r.exId, sets: r.sets }));

/* ------------------------------------------------------------------ */
/* Active program and rotation (spec B4)                               */
/* ------------------------------------------------------------------ */

export function startProgram(state, source, programId, now = Date.now()) {
  state.activeProgram = { source, programId, rotationIndex: 0, startedLocal: localDateTime(now) };
  return state.activeProgram;
}

export function stopProgram(state) { state.activeProgram = null; }

/** The active program object (built-in or user), or null. */
export function activeProgramOf(state, lib) {
  const a = state.activeProgram;
  return a ? programOf(state, lib, a.source, a.programId) : null;
}

/** The session that is next up in the active program. */
export function nextSession(state, lib) {
  const a = state.activeProgram;
  const p = activeProgramOf(state, lib);
  if (!a || !p || !p.rotation?.length) return null;
  const i = ((a.rotationIndex % p.rotation.length) + p.rotation.length) % p.rotation.length;
  return { program: p, session: sessionOf(p, p.rotation[i]), index: i };
}

/**
 * Move on after finishing session `sessionId` of the active program: rotationIndex = its position
 * in the rotation + 1 (wrapping). A session can appear twice in a rotation (PPL's "legs"), so its
 * position is looked for from the current place onwards. Does nothing for other programs.
 */
export function advanceAfter(state, lib, ref) {
  const a = state.activeProgram;
  if (!a || !ref || ref.source !== a.source || ref.programId !== a.programId) return false;
  const p = activeProgramOf(state, lib);
  const rot = p?.rotation || [];
  if (!rot.length) return false;
  const n = rot.length;
  for (let k = 0; k < n; k++) {
    const i = (a.rotationIndex + k) % n;
    if (rot[i] === ref.sessionId) { a.rotationIndex = (i + 1) % n; return true; }
  }
  return false;
}

/** Skip the next session without logging anything. */
export function skipNext(state, lib) {
  const p = activeProgramOf(state, lib);
  const a = state.activeProgram;
  if (!p || !a) return false;
  a.rotationIndex = (a.rotationIndex + 1) % p.rotation.length;
  return true;
}

/** Make a given rotation position the next session ("Choose another day"). */
export function chooseNext(state, index) {
  if (!state.activeProgram) return false;
  state.activeProgram.rotationIndex = index;
  return true;
}

/** Training days per week a program asks for: days in `week`, else daysPerWeek, else null. */
export function weeklyTarget(program) {
  if (Array.isArray(program?.week)) return program.week.filter(Boolean).length || null;
  return program?.daysPerWeek || null;
}

/** Sessions (gym + cardio) logged from the active program this week (Monday–Sunday). */
export function programWeek(state, lib, date = today()) {
  const a = state.activeProgram;
  const p = activeProgramOf(state, lib);
  if (!a || !p) return null;
  const from = weekStart(date), to = addDays(from, 6);
  // Sessions logged from the built-in before you customized it count for your copy.
  const mine = (r) => r && ((r.source === a.source && r.programId === a.programId)
    || (a.source === 'user' && p.basedOn && r.source === 'builtin' && r.programId === p.basedOn));
  const gym = state.sessions.filter((s) => s.date >= from && s.date <= to && mine(s.programRef)).length;
  const cardio = (state.cardio || []).filter((c) => { const d = c.startLocal.slice(0, 10); return d >= from && d <= to && mine(c.programRef); }).length;
  return { program: p, done: gym + cardio, target: weeklyTarget(p) };
}

/** "Program: Reddit PPL, 4 of 6 sessions this week" (or "· 2 sessions this week" with no target). */
export function programWeekText(pw) {
  if (!pw) return '';
  const name = pw.program.name;
  return pw.target
    ? `Program: ${name}, ${pw.done} of ${pw.target} sessions this week`
    : `Program: ${name} · ${pw.done} session${pw.done === 1 ? '' : 's'} this week`;
}

/* ------------------------------------------------------------------ */
/* "You changed this session" (spec B7)                                */
/* ------------------------------------------------------------------ */

/**
 * Compare a finished workout's structure with its plan. Weights and reps don't count.
 * blocks: the workout's exercises [{ exId, sets:[…], replacedFrom? }].
 * @returns { changed, changes: [{ type: 'replaced'|'added'|'removed'|'reordered'|'sets', … }] }
 */
export function structureDiff(plan, blocks) {
  const changes = [];
  // Each block maps to the plan entry it came from (its own exId, or the one it replaced).
  const used = new Set();
  const origin = blocks.map((b) => {
    const want = b.replacedFrom || b.exId;
    const i = plan.findIndex((p, k) => !used.has(k) && p.exId === want);
    if (i >= 0) used.add(i);
    return i;
  });
  blocks.forEach((b, k) => {
    const i = origin[k];
    if (i < 0) { changes.push({ type: 'added', exId: b.exId }); return; }
    if (b.replacedFrom && b.replacedFrom !== b.exId) changes.push({ type: 'replaced', from: b.replacedFrom, to: b.exId });
    if (b.sets.length !== plan[i].sets) changes.push({ type: 'sets', exId: b.exId, from: plan[i].sets, to: b.sets.length });
  });
  plan.forEach((p, i) => { if (!used.has(i)) changes.push({ type: 'removed', exId: p.exId }); });
  const order = origin.filter((i) => i >= 0);
  if (order.some((v, k) => k > 0 && v < order[k - 1])) changes.push({ type: 'reordered' });
  return { changed: changes.length > 0, changes };
}

/** One line per change, for the sheet. nameOf(exId) -> name. */
export function changeLines(diff, nameOf) {
  return diff.changes.map((c) => {
    if (c.type === 'replaced') return `Replaced ${nameOf(c.from)} → ${nameOf(c.to)}`;
    if (c.type === 'added') return `Added ${nameOf(c.exId)}`;
    if (c.type === 'removed') return `Removed ${nameOf(c.exId)}`;
    if (c.type === 'sets') return `${nameOf(c.exId)}: ${c.from} → ${c.to} sets`;
    return 'Changed the order';
  });
}

/**
 * New prescriptions from a workout: kept exercises keep their prescription (with the new exercise
 * and set count), added ones get the exercise's own range and rest. restOf(block) -> seconds.
 */
export function prescriptionsFromWorkout(state, rxs, blocks, restOf) {
  const used = new Set();
  return blocks.map((b) => {
    const want = b.replacedFrom || b.exId;
    const i = rxs.findIndex((p, k) => !used.has(k) && p.exId === want);
    if (i >= 0) {
      used.add(i);
      const keep = clone(rxs[i]);
      if (b.exId !== keep.exId) {
        // Replaced: a timed exercise needs seconds, a rep exercise needs reps.
        const ex = state.exercises.find((e) => e.id === b.exId);
        if (kindOf(ex) === 'timed' && !keep.seconds) { delete keep.reps; delete keep.amrapLast; keep.seconds = ex?.holdMin ?? 30; }
        if (kindOf(ex) !== 'timed' && keep.seconds) { delete keep.seconds; keep.reps = [ex?.repMin ?? 8, ex?.repMax ?? 12]; }
      }
      return { ...keep, exId: b.exId, sets: b.sets.length };
    }
    return rxForExercise(state, b.exId, b.sets.length, restOf(b));
  });
}

/**
 * Prescriptions from the live workout's blocks as they are now: program blocks keep their
 * prescription (with the current exercise, set count and rest); added exercises get their own
 * range. Used by "Update", "Save to my copy" and "Save as new workout template".
 */
export function rxsFromBlocks(state, blocks, restOf) {
  return blocks.filter((b) => b.sets.length && state.exercises.some((e) => e.id === b.exId)).map((b) => (b.rx
    ? { ...clone(b.rx), exId: b.exId, sets: b.sets.length, rest: b.rest ?? b.rx.rest ?? restOf(b) }
    : rxForExercise(state, b.exId, b.sets.length, restOf(b))));
}

/** Name of what a workout came from: "My PPL" / "Push A" template; null if it no longer exists. */
export function sourceOf(state, lib, ref) {
  if (!ref) return null;
  if (ref.source === 'template') {
    const t = state.templates.find((x) => x.id === ref.programId);
    return t ? { kind: 'template', name: t.name, item: t } : null;
  }
  const p = programOf(state, lib, ref.source, ref.programId);
  const s = sessionOf(p, ref.sessionId);
  return p && s ? { kind: ref.source, name: p.name, item: p, session: s } : null;
}

/** "Update <name>": your program session or template takes the workout's structure. */
export function updateSource(state, ref, rxs, now = Date.now()) {
  if (ref?.source === 'template') {
    const t = state.templates.find((x) => x.id === ref.programId);
    if (!t) return false;
    t.exercises = clone(rxs);
    t.updatedLocal = localDateTime(now);
    return true;
  }
  if (ref?.source !== 'user') return false;
  const p = state.programs.find((x) => x.id === ref.programId);
  const s = sessionOf(p, ref.sessionId);
  if (!s) return false;
  s.exercises = clone(rxs);
  p.updatedLocal = localDateTime(now);
  return true;
}

/**
 * "Save to my copy of <built-in>": fork it, apply the change to that session, and make the copy
 * the active program, keeping your place in the rotation.
 */
export function saveToCopy(state, lib, ref, rxs, now = Date.now()) {
  const copy = forkProgram(state, lib, ref.programId, now);
  const s = sessionOf(copy, ref.sessionId);
  if (s) s.exercises = clone(rxs);
  const a = state.activeProgram;
  if (a?.source === 'builtin' && a.programId === ref.programId) {
    state.activeProgram = { ...a, source: 'user', programId: copy.id };
  } else {
    startProgram(state, 'user', copy.id, now);
    const i = copy.rotation.indexOf(ref.sessionId);
    if (i >= 0) state.activeProgram.rotationIndex = (i + 1) % copy.rotation.length;
  }
  return copy;
}

/** A default prescription for a library exercise. */
export function rxForExercise(state, exId, sets = 3, rest = 90) {
  const ex = state.exercises.find((e) => e.id === exId);
  const rx = { exId, sets, rest };
  if (kindOf(ex) === 'timed') { rx.seconds = ex?.holdMin ?? 30; if (ex?.eachSide) rx.perSide = true; } else rx.reps = [ex?.repMin ?? 8, ex?.repMax ?? 12];
  return rx;
}

/* ------------------------------------------------------------------ */
/* Copies: Customize, templates                                        */
/* ------------------------------------------------------------------ */

/**
 * Customize a built-in program: a user copy with basedOn set and catalog keys converted to
 * library ids. The built-in is never changed.
 */
export function forkProgram(state, lib, programId, now = Date.now()) {
  const src = builtinProgram(lib, programId);
  if (!src) throw new Error(`Unknown program ${programId}`);
  const copy = {
    id: uid(), name: `My ${src.name}`, basedOn: src.id,
    daysPerWeek: src.daysPerWeek ?? null,
    rotation: [...src.rotation],
    week: src.week ? [...src.week] : null,
    sessions: src.sessions.map((s) => ({
      id: s.id, name: s.name, type: s.type, minutes: s.minutes, ...(s.focus ? { focus: s.focus } : {}),
      ...(s.type === 'cardio' ? { cardio: clone(s.cardio) } : { exercises: s.exercises.map((p) => rxToUser(state, lib, p)) }),
    })),
    createdLocal: localDateTime(now), updatedLocal: localDateTime(now),
  };
  state.programs.push(copy);
  return copy;
}

/** Copy a user program (Duplicate). */
export function duplicateProgram(state, programId, now = Date.now()) {
  const src = state.programs.find((p) => p.id === programId);
  const copy = { ...clone(src), id: uid(), name: `${src.name} (copy)`, createdLocal: localDateTime(now), updatedLocal: localDateTime(now) };
  state.programs.push(copy);
  return copy;
}

/** Delete a user program; deleting the active one stops it first. */
export function deleteProgram(state, programId) {
  if (state.activeProgram?.source === 'user' && state.activeProgram.programId === programId) state.activeProgram = null;
  state.programs = state.programs.filter((p) => p.id !== programId);
}

export function newTemplate(state, name, exercises, now = Date.now()) {
  const t = { id: uid(), name: name.trim() || 'My workout', createdLocal: localDateTime(now), updatedLocal: localDateTime(now), exercises: clone(exercises) };
  state.templates.push(t);
  return t;
}

/** Template from a saved gym session: same exercises and set counts, the exercises' own ranges. */
export function templateRxFromSession(state, session, restOf) {
  return session.entries.map((e) => rxForExercise(state, e.exId, e.sets.length, restOf(e.exId)));
}

/** A new empty user program. */
export function newProgram(state, name = 'My program', now = Date.now()) {
  const p = {
    id: uid(), name, basedOn: null, daysPerWeek: null, rotation: [], week: null, sessions: [],
    createdLocal: localDateTime(now), updatedLocal: localDateTime(now),
  };
  state.programs.push(p);
  return p;
}

/* ------------------------------------------------------------------ */
/* Session kind (spec B10)                                             */
/* ------------------------------------------------------------------ */

/** 'mobility' when every exercise is a mobility exercise (or the program session is a mobility one). */
export function sessionKind(state, entries, sessionType = null) {
  if (sessionType === 'mobility') return 'mobility';
  if (!entries.length) return 'gym';
  return entries.every((e) => isMobility(state.exercises.find((x) => x.id === e.exId))) ? 'mobility' : 'gym';
}
