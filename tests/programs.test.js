// Programs: the built-in library, the v4 -> v5 upgrade, catalog -> library, rotation, the
// "You changed this session" check, Customize, and workouts started from a prescription.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validatePrograms } from '../tools/validate-programs.mjs';
import { loadState, defaultState, STORAGE_KEY, SCHEMA_VERSION, backupKey, latestBackupKey } from '../js/store.js';
import {
  setLibrary, builtinProgram, findCatalogMatch, resolveCatalog, startProgram, nextSession, advanceAfter, skipNext,
  chooseNext, stopProgram, structureDiff, changeLines, forkProgram, sessionPrescriptions, planOf, programWeek,
  programWeekText, prescriptionsFromWorkout, deleteProgram, rxLine, HIDDEN_PROGRAMS, weeklyTarget,
  rxsFromBlocks, sourceOf, updateSource, saveToCopy, newTemplate, templateRxFromSession, newProgram,
} from '../js/programs.js';
import { workoutFromPrescriptions, suggestion, toggleSet, finishWorkout, restFor, elapsedSec } from '../js/workout.js';
import { isLegHeavySession, weeklyLoad, normalizeCardio } from '../js/cardio.js';

const DOC = JSON.parse(readFileSync(new URL('../data/programs.json', import.meta.url), 'utf8'));
const V4FIX = JSON.parse(readFileSync(new URL('./fixtures/v4-localStorage.json', import.meta.url), 'utf8'));
const lib = setLibrary(JSON.parse(JSON.stringify(DOC)));

function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const keep = (actual, expected) => (Array.isArray(expected) ? expected.map((e, i) => keep(actual?.[i], e))
  : expected && typeof expected === 'object' ? Object.fromEntries(Object.keys(expected).map((k) => [k, keep(actual?.[k], expected[k])])) : actual);
const fresh = () => { const st = defaultState(); return st; };

/* ---------- library ---------- */

test('data/programs.json passes validatePrograms()', () => {
  const { errors, warnings } = validatePrograms(DOC);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test('Golf mobility is kept out of the app for now; the file itself is unchanged', () => {
  assert.ok(DOC.programs.some((p) => p.id === 'golf-mobility'));
  assert.ok(HIDDEN_PROGRAMS.has('golf-mobility'));
  assert.equal(builtinProgram(lib, 'golf-mobility'), null);
  assert.equal(lib.programs.length, DOC.programs.length - 1);
});

/* ---------- storage v4 -> v5 ---------- */

test('v4 -> v5: real data upgrades with nothing lost, preV5 written, workout in progress kept', () => {
  const storage = memoryStorage(V4FIX);
  const before = JSON.parse(V4FIX[STORAGE_KEY]);
  assert.equal(before.version, 4);
  assert.ok(before.draft?.startedAt, 'fixture has a live workout');
  const st = loadState(storage);
  assert.equal(st.version, SCHEMA_VERSION);
  assert.equal(SCHEMA_VERSION, 5);
  assert.equal(storage.getItem(backupKey(5)), V4FIX[STORAGE_KEY], 'untouched copy');
  assert.equal(storage.getItem(backupKey(4)), V4FIX[backupKey(4)], 'older backups left alone');
  assert.equal(latestBackupKey(storage), backupKey(5));
  for (const k of ['sessions', 'cardio', 'exercises', 'bodyweights', 'profile', 'settings']) assert.deepEqual(keep(st[k], before[k]), before[k], k);
  assert.deepEqual(st.draft, before.draft, 'the unfinished workout is exactly as it was');
  assert.equal(elapsedSec(st.draft, before.draft.startedAt + 42 * 60000), 42 * 60, 'and keeps its timer');
  // new fields
  assert.ok(st.sessions.every((s) => s.kind === 'gym' && s.programRef === null));
  assert.ok(st.cardio.every((c) => c.programRef === null));
  assert.ok(st.exercises.every((e) => e.catalogId === null));
  assert.deepEqual([st.templates, st.programs, st.activeProgram], [[], [], null]);
  // saved under the same key; loading again changes nothing and the backup is never overwritten
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), st);
  assert.deepEqual(loadState(storage), st);
  assert.equal(storage.getItem(backupKey(5)), V4FIX[STORAGE_KEY]);
});

/* ---------- catalog -> library ---------- */

test('catalog -> library: by name, by other names, case-insensitive; a missing one is created once', () => {
  const st = fresh();
  const n = st.exercises.length;
  assert.equal(findCatalogMatch(st.exercises, lib, 'hex-bar-deadlift').id, 'hex-bar-deadlift');    // name, "(per side)" ignored
  assert.equal(findCatalogMatch(st.exercises, lib, 'lat-pulldown').id, 'lat-pulldown-cable');      // your other name "lat pulldown"
  assert.equal(findCatalogMatch(st.exercises, lib, 'hammer-curl').id, 'brachi-hammer');
  st.exercises.push({ id: 'mine', name: '  FACE pull ', group: 'Delts', equip: 'cable', repMin: 12, repMax: 20, aliases: [] });
  assert.equal(findCatalogMatch(st.exercises, lib, 'face-pull').id, 'mine');                       // trimmed, case-insensitive
  const a = resolveCatalog(st, lib, 'bench-press', { reps: 5, sets: 5 });
  assert.equal(a.created, true);
  const ex = st.exercises.find((e) => e.id === a.exId);
  assert.deepEqual([ex.name, ex.group, ex.equip, ex.catalogId, ex.repMin, ex.repMax], ['Bench Press', 'Chest', 'barbell', 'bench-press', 5, 5]);
  const b = resolveCatalog(st, lib, 'bench-press');
  assert.deepEqual(b, { exId: a.exId, created: false }, 'not created twice');
  const cossackId = resolveCatalog(st, lib, 'cossack-squat').exId;
  const stretch = st.exercises.find((e) => e.id === cossackId);
  assert.equal(stretch.group, 'Mobility');
  assert.equal(stretch.kind, 'bodyweight_reps');
  const holdId = resolveCatalog(st, lib, 'hamstring-stretch', { seconds: 30, perSide: true }).exId;
  const hold = st.exercises.find((e) => e.id === holdId);
  assert.deepEqual([hold.kind, hold.holdMin, hold.eachSide, hold.group], ['timed', 30, true, 'Mobility']);
  assert.equal(st.exercises.length, n + 1 + 3); // 'mine' + bench, cossack, hamstring stretch
});

test('nothing is added to the library until a session is started or copied', () => {
  const st = fresh();
  const n = st.exercises.length;
  startProgram(st, 'builtin', 'reddit-ppl');
  nextSession(st, lib);
  assert.equal(st.exercises.length, n);
  const ns = nextSession(st, lib);
  const rxs = sessionPrescriptions(st, lib, 'builtin', ns.session);
  assert.equal(rxs.length, 6);
  assert.ok(st.exercises.length > n);
});

/* ---------- rotation ---------- */

test('rotation: finishing X moves to X+1 and wraps; a repeated session (PPL legs) keeps its place', () => {
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  const rot = builtinProgram(lib, 'reddit-ppl').rotation; // pull-a push-a legs pull-b push-b legs
  assert.equal(nextSession(st, lib).session.id, 'pull-a');
  const ref = (sessionId) => ({ source: 'builtin', programId: 'reddit-ppl', sessionId });
  advanceAfter(st, lib, ref('pull-a'));
  advanceAfter(st, lib, ref('push-a'));
  advanceAfter(st, lib, ref('legs'));
  assert.equal(nextSession(st, lib).session.id, 'pull-b');
  advanceAfter(st, lib, ref('pull-b'));
  advanceAfter(st, lib, ref('push-b'));
  assert.equal(st.activeProgram.rotationIndex, 5);
  advanceAfter(st, lib, ref('legs')); // the second "legs": wraps to the start, not back to pull-b
  assert.equal(st.activeProgram.rotationIndex, 0);
  assert.equal(rot.length, 6);
  // another program's session doesn't move this one
  assert.equal(advanceAfter(st, lib, { source: 'builtin', programId: 'phul', sessionId: 'upper-power' }), false);
});

test('Skip, Choose another day, Stop and Undo', () => {
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  const snap = JSON.stringify(st.activeProgram);
  skipNext(st, lib);
  assert.equal(nextSession(st, lib).session.id, 'push-a');
  st.activeProgram = JSON.parse(snap); // Undo restores the snapshot
  assert.equal(nextSession(st, lib).session.id, 'pull-a');
  chooseNext(st, 3);
  assert.equal(nextSession(st, lib).session.id, 'pull-b');
  // finishing a session chosen out of order: next is the one after it
  advanceAfter(st, lib, { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-b' });
  assert.equal(nextSession(st, lib).session.id, 'push-b');
  stopProgram(st);
  assert.equal(st.activeProgram, null);
});

test('weekly program count: week days, else daysPerWeek, else no target', () => {
  assert.equal(weeklyTarget(builtinProgram(lib, 'reddit-ppl')), 6);
  assert.equal(weeklyTarget(builtinProgram(lib, 'runner-strength')), 2);
  assert.equal(weeklyTarget(builtinProgram(lib, 'post-workout-stretch')), null);
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  const ref = { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' };
  st.sessions.push({ id: 'a', date: '2026-12-14', createdAt: 1, kind: 'gym', programRef: ref, entries: [] });
  st.sessions.push({ id: 'b', date: '2026-12-15', createdAt: 1, kind: 'gym', programRef: { ...ref, sessionId: 'push-a' }, entries: [] });
  st.sessions.push({ id: 'c', date: '2026-12-07', createdAt: 1, kind: 'gym', programRef: ref, entries: [] }); // last week
  st.cardio.push(normalizeCardio({ type: 'run', startLocal: '2026-12-15T07:00', durationSec: 1800, run: { sessionType: 'easy' } }));
  assert.equal(programWeekText(programWeek(st, lib, '2026-12-16')), 'Program: Push Pull Legs (Reddit PPL), 2 of 6 sessions this week');
  startProgram(st, 'builtin', 'post-workout-stretch');
  assert.match(programWeekText(programWeek(st, lib, '2026-12-16')), /^Program: Post-workout stretch · 0 sessions this week$/i);
});

/* ---------- "You changed this session" ---------- */

test('structure diff: weights and reps are not a change; add, remove, replace, reorder and set count are', () => {
  const plan = [{ exId: 'a', sets: 3 }, { exId: 'b', sets: 3 }, { exId: 'c', sets: 4 }];
  const sets = (n, kg = 50) => Array.from({ length: n }, (_, i) => ({ kg: kg + i, reps: 8, done: true }));
  const same = [{ exId: 'a', sets: sets(3, 90) }, { exId: 'b', sets: sets(3, 10) }, { exId: 'c', sets: sets(4) }];
  assert.equal(structureDiff(plan, same).changed, false);
  const types = (blocks) => structureDiff(plan, blocks).changes.map((c) => c.type);
  assert.deepEqual(types([same[0], same[1], same[2], { exId: 'd', sets: sets(3) }]), ['added']);
  assert.deepEqual(types([same[0], same[2]]), ['removed']);
  assert.deepEqual(types([same[0], { exId: 'x', replacedFrom: 'b', sets: sets(3) }, same[2]]), ['replaced']);
  assert.deepEqual(types([same[1], same[0], same[2]]), ['reordered']);
  assert.deepEqual(types([same[0], same[1], { exId: 'c', sets: sets(5) }]), ['sets']);
  const names = { a: 'Lat Pulldown', x: 'Pull-Up', d: 'Face Pull', b: 'Row' };
  const d = structureDiff(plan, [same[0], { exId: 'x', replacedFrom: 'b', sets: sets(3) }, same[2], { exId: 'd', sets: sets(2) }]);
  assert.deepEqual(changeLines(d, (id) => names[id]), ['Replaced Row → Pull-Up', 'Added Face Pull']);
});

test('applying the changes keeps each kept exercise\'s prescription', () => {
  const st = fresh();
  const rxs = [{ exId: 'lat-machine', sets: 3, reps: [8, 12], rest: 90, note: 'slow' }, { exId: 'leg-extension', sets: 3, reps: [10, 15], rest: 60 }];
  const blocks = [{ exId: 'pull-up', replacedFrom: 'lat-machine', sets: [{}, {}, {}, {}] }, { exId: 'plank', sets: [{}, {}] }];
  const out = prescriptionsFromWorkout(st, rxs, blocks, () => 75);
  assert.deepEqual(out[0], { exId: 'pull-up', sets: 4, reps: [8, 12], rest: 90, note: 'slow' });
  assert.deepEqual(out[1], { exId: 'plank', sets: 2, rest: 75, seconds: 30 });
});

/* ---------- Customize ---------- */

test('Customize: a copy in My programs with basedOn and library ids; the built-in is unchanged', () => {
  const st = fresh();
  const before = JSON.stringify(builtinProgram(lib, 'reddit-ppl'));
  const copy = forkProgram(st, lib, 'reddit-ppl');
  assert.equal(st.programs.length, 1);
  assert.equal(copy.basedOn, 'reddit-ppl');
  assert.equal(copy.name, 'My Push Pull Legs (Reddit PPL)');
  assert.deepEqual(copy.rotation, builtinProgram(lib, 'reddit-ppl').rotation);
  const ids = new Set(st.exercises.map((e) => e.id));
  for (const s of copy.sessions) for (const p of s.exercises) { assert.ok(ids.has(p.exId), p.exId); assert.equal(p.ex, undefined); }
  assert.equal(copy.sessions[0].exercises[1].exId, 'lat-pulldown-cable');
  copy.sessions[0].exercises.pop();
  assert.equal(JSON.stringify(builtinProgram(lib, 'reddit-ppl')), before);
  // Hybrid keeps its cardio sessions
  const hy = forkProgram(st, lib, 'hybrid-week');
  assert.equal(hy.sessions.find((s) => s.id === 'hy-easy').cardio.sessionType, 'Easy');
  // deleting the active program stops it first
  startProgram(st, 'user', hy.id);
  deleteProgram(st, hy.id);
  assert.equal(st.activeProgram, null);
});

/* ---------- live workout from a prescription ---------- */

test('workout from a program session: sets, rest, targets, reps from last time only inside the range', () => {
  const st = fresh();
  st.sessions.push({ id: 'h', date: '2026-12-01', createdAt: 1, kind: 'gym', programRef: null, entries: [
    { exId: 'lat-pulldown-cable', sets: [{ w: 60, r: 10 }, { w: 60, r: 14 }, { w: 60, r: 9 }] },
  ] });
  const session = builtinProgram(lib, 'reddit-ppl').sessions.find((s) => s.id === 'pull-a');
  const rxs = sessionPrescriptions(st, lib, 'builtin', session);
  const w = workoutFromPrescriptions(st, rxs, '2026-12-15', { programRef: { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' }, sessionName: session.name, sessionType: 'strength' }, 0);
  assert.equal(w.exercises.length, 6);
  assert.deepEqual(w.plan.map((p) => p.sets), [1, 3, 3, 5, 4, 4]);
  const dl = w.exercises[0];
  assert.equal(restFor(st, dl.exId, dl), 180);
  assert.equal(rxLine(dl.rx), '1 × 5 (last set 5+) · rest 3:00');
  const lat = w.exercises[1];
  assert.equal(lat.exId, 'lat-pulldown-cable');
  assert.deepEqual([0, 1, 2].map((i) => suggestion(st, lat, i)), [
    { kg: 60, reps: 10, sec: null }, // last time, inside 8–12
    { kg: 60, reps: 8, sec: null },  // 14 is outside the range -> bottom
    { kg: 60, reps: 9, sec: null },
  ]);
  assert.equal(suggestion(st, dl, 0).reps, 5, 'AMRAP set: the target');
  toggleSet(st, w, lat.key, lat.sets[0].key);
  const { session: saved } = finishWorkout(st, w, 1000);
  assert.deepEqual(saved.programRef, { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' });
  assert.equal(saved.kind, 'gym');
  assert.equal(saved.sessionName, 'Pull A · Deadlift');
});

test('mobility: a stretch session is saved as mobility; timed holds default to the target', () => {
  const st = fresh();
  const session = builtinProgram(lib, 'post-workout-stretch').sessions[0];
  const rxs = sessionPrescriptions(st, lib, 'builtin', session);
  const w = workoutFromPrescriptions(st, rxs, '2026-12-15', { sessionType: session.type }, 0);
  const timed = w.exercises.find((b) => b.rx.seconds);
  assert.equal(suggestion(st, timed, 0).sec, timed.rx.seconds);
  for (const b of w.exercises) { const r = toggleSet(st, w, b.key, b.sets[0].key); assert.ok(!r.error, r.error); }
  assert.equal(finishWorkout(st, w).session.kind, 'mobility');
});

test('the hard-run flag ignores mobility drills: a Cossack squat is not a leg day', () => {
  const st = fresh();
  const cossack = resolveCatalog(st, lib, 'cossack-squat').exId;
  st.sessions.push({ id: 'm', date: '2026-12-16', createdAt: 1, kind: 'mobility', programRef: null, entries: [{ exId: cossack, sets: [{ w: 0, r: 8 }] }] });
  st.cardio.push(normalizeCardio({ type: 'run', startLocal: '2026-12-15T07:00', durationSec: 1800, run: { sessionType: 'tempo' } }));
  assert.equal(isLegHeavySession(st, st.sessions[0]), false);
  assert.deepEqual(weeklyLoad(st, '2026-12-16').hardRunFlags, []);
  st.sessions.push({ id: 'g', date: '2026-12-16', createdAt: 2, kind: 'gym', programRef: null, entries: [{ exId: 'smith-squat', sets: [{ side: 30, r: 8 }] }] });
  assert.equal(weeklyLoad(st, '2026-12-16').hardRunFlags.length, 1);
});

test('the plan of a workout is its starting structure', () => {
  assert.deepEqual(planOf([{ exId: 'a', sets: 3, reps: 5 }]), [{ exId: 'a', sets: 3 }]);
});

/* ---------- live workout helpers (B5, B6) ---------- */
import { suggestedIncrement, applyIncrement, replaceExercise, startCountdown, advanceCountdown, countdownLeft, effective } from '../js/workout.js';

test('"↑ 2.5 kg suggested" uses the program\'s rep range and is only applied when asked', () => {
  const st = fresh();
  st.sessions.push({ id: 'h', date: '2026-12-01', createdAt: 1, entries: [{ exId: 'lat-machine', sets: [{ w: 60, r: 10 }, { w: 60, r: 10 }, { w: 60, r: 10 }] }] });
  const mk = (reps) => workoutFromPrescriptions(st, [{ exId: 'lat-machine', sets: 3, reps, rest: 90 }], '2026-12-15', {}, 0).exercises[0];
  assert.equal(suggestedIncrement(st, mk([8, 12])), null, '10 is not the top of 8–12');
  const b = mk([6, 10]);
  assert.deepEqual(suggestedIncrement(st, b), { inc: 2.5, perSide: false }, 'top of 6–10 reached on every set');
  assert.equal(effective(st, b, 0).kg, 60, 'nothing applied by itself');
  b.sets[0].done = true; b.sets[0].kg = 60; b.sets[0].reps = 10;
  applyIncrement(st, b, 2.5);
  assert.deepEqual(b.sets.map((s) => s.kg), [60, 62.5, 62.5], 'unticked sets only');
  // per side
  st.sessions.push({ id: 'h2', date: '2026-12-02', createdAt: 2, entries: [{ exId: 'smith-squat', sets: [{ side: 30, r: 5 }, { side: 30, r: 5 }] }] });
  const sq = workoutFromPrescriptions(st, [{ exId: 'smith-squat', sets: 2, reps: 5, rest: 180 }], '2026-12-15', {}, 0).exercises[0];
  assert.deepEqual(suggestedIncrement(st, sq), { inc: 2.5, perSide: true });
});

test('Replace exercise keeps sets and rest, clears values, switches reps <-> time, and is a structure change', () => {
  const st = fresh();
  const w = workoutFromPrescriptions(st, [{ exId: 'lat-machine', sets: 4, reps: [8, 12], rest: 75, note: 'x' }], '2026-12-15', {}, 0);
  const b = w.exercises[0];
  b.sets[0].kg = 50; b.sets[0].done = true;
  replaceExercise(st, w, b.key, 'pull-up');
  assert.deepEqual([b.exId, b.replacedFrom, b.sets.length, b.rest], ['pull-up', 'lat-machine', 4, 75]);
  assert.ok(b.sets.every((s) => s.kg == null && s.reps == null && !s.done));
  assert.deepEqual(structureDiff(w.plan, w.exercises).changes.map((c) => c.type), ['replaced']);
  replaceExercise(st, w, b.key, 'plank');
  assert.equal(b.replacedFrom, 'lat-machine', 'still the original');
  assert.equal(b.rx.seconds, 30);
  assert.equal(b.rx.reps, undefined);
  replaceExercise(st, w, b.key, 'lat-machine');
  assert.equal(b.replacedFrom, undefined, 'back to the original: no change');
  assert.deepEqual(b.rx.reps, [8, 12]);
  assert.equal(structureDiff(w.plan, w.exercises).changed, false);
});

test('countdown: per side runs twice, then ticks the set with the target time', () => {
  const st = fresh();
  const w = workoutFromPrescriptions(st, [{ exId: 'side-plank', sets: 2, seconds: 30, perSide: true, rest: 30 }], '2026-12-15', {}, 0);
  const b = w.exercises[0];
  startCountdown(w, b.key, b.sets[0].key, 30, 2, 1000);
  assert.equal(countdownLeft(w, 11_000), 20);
  assert.equal(advanceCountdown(st, w, 20_000), null);
  assert.equal(advanceCountdown(st, w, 31_000), 'switch');
  assert.equal(w.countdown.side, 2);
  assert.equal(advanceCountdown(st, w, 50_000), null);
  assert.equal(advanceCountdown(st, w, 61_500), 'done');
  assert.equal(w.countdown, null);
  assert.deepEqual([b.sets[0].sec, b.sets[0].done, b.sets[1].done], [30, true, false]);
});

/* ---------- "You changed this session" buttons (B7) and templates (B8) ---------- */

test('B7: the new prescriptions come from the workout as it is now', () => {
  const st = fresh();
  const w = workoutFromPrescriptions(st, [
    { exId: 'lat-machine', sets: 3, reps: [8, 12], rest: 90, rir: 2, note: 'slow' },
    { exId: 'leg-extension', sets: 3, reps: [10, 15], rest: 60 },
  ], '2026-12-15', {}, 0);
  replaceExercise(st, w, w.exercises[0].key, 'pull-up');
  w.exercises[1].sets.pop();
  w.exercises.push({ key: 'k', exId: 'plank', sets: [{}, {}] });
  w.exercises.push({ key: 'e', exId: 'chest-press-machine', sets: [] }); // all its sets removed: dropped
  const rxs = rxsFromBlocks(st, w.exercises, (b) => restFor(st, b.exId, b));
  assert.deepEqual(rxs, [
    { exId: 'pull-up', sets: 3, reps: [8, 12], rest: 90, rir: 2, note: 'slow' },
    { exId: 'leg-extension', sets: 2, reps: [10, 15], rest: 60 },
    { exId: 'plank', sets: 2, rest: restFor(st, 'plank'), seconds: 30 },
  ]);
});

test('B7: Update changes only your program session or template; a built-in is never changed', () => {
  const st = fresh();
  const p = newProgram(st, 'My PPL');
  p.sessions.push({ id: 's1', name: 'Push', type: 'strength', exercises: [{ exId: 'bench', sets: 3, reps: 5, rest: 180 }] });
  p.rotation.push('s1');
  const rxs = [{ exId: 'incline-bench-press', sets: 4, reps: [8, 12], rest: 120 }];
  assert.equal(sourceOf(st, lib, { source: 'user', programId: p.id, sessionId: 's1' }).name, 'My PPL');
  assert.ok(updateSource(st, { source: 'user', programId: p.id, sessionId: 's1' }, rxs));
  assert.deepEqual(p.sessions[0].exercises, rxs);
  rxs[0].sets = 9;
  assert.equal(p.sessions[0].exercises[0].sets, 4, 'a copy, not shared');
  const t = newTemplate(st, 'Upper', [{ exId: 'bench', sets: 3, reps: 5, rest: 180 }]);
  assert.ok(updateSource(st, { source: 'template', programId: t.id, sessionId: null }, rxs));
  assert.equal(t.exercises[0].exId, 'incline-bench-press');
  const before = JSON.stringify(builtinProgram(lib, 'reddit-ppl'));
  assert.equal(updateSource(st, { source: 'builtin', programId: 'reddit-ppl', sessionId: 'push-a' }, rxs), false);
  assert.equal(JSON.stringify(builtinProgram(lib, 'reddit-ppl')), before);
  assert.equal(sourceOf(st, lib, { source: 'template', programId: 'gone', sessionId: null }), null);
});

test('B7: Save to my copy forks the built-in, applies the change, makes it active and keeps your place', () => {
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  const ref = { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' };
  st.activeProgram.rotationIndex = 0;
  advanceAfter(st, lib, ref); // finishing Pull A (first in the rotation) -> next is Push A
  const next = nextSession(st, lib).session.id;
  const rxs = [{ exId: 'pull-up', sets: 4, reps: [6, 10], rest: 120 }];
  const before = JSON.stringify(builtinProgram(lib, 'reddit-ppl'));
  const copy = saveToCopy(st, lib, ref, rxs);
  assert.equal(copy.name, 'My Push Pull Legs (Reddit PPL)');
  assert.deepEqual(copy.sessions.find((s) => s.id === 'pull-a').exercises, rxs);
  assert.deepEqual(st.activeProgram, { ...st.activeProgram, source: 'user', programId: copy.id });
  assert.equal(nextSession(st, lib).session.id, next, 'same place in the rotation');
  assert.equal(JSON.stringify(builtinProgram(lib, 'reddit-ppl')), before, 'the built-in is unchanged');
  // From a session started without the program being active: the copy becomes active, after that session.
  const st2 = fresh();
  const c2 = saveToCopy(st2, lib, { source: 'builtin', programId: 'phul', sessionId: builtinProgram(lib, 'phul').rotation[1] }, rxs);
  assert.equal(st2.activeProgram.programId, c2.id);
  assert.equal(st2.activeProgram.rotationIndex, 2 % c2.rotation.length);
});

test('weekly count: sessions logged before you customized the program still count for the copy', () => {
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  st.sessions.push({ id: 'a', date: '2026-12-14', entries: [], kind: 'gym', programRef: { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' } });
  const copy = forkProgram(st, lib, 'reddit-ppl');
  st.activeProgram = { ...st.activeProgram, source: 'user', programId: copy.id };
  st.sessions.push({ id: 'b', date: '2026-12-15', entries: [], kind: 'gym', programRef: { source: 'user', programId: copy.id, sessionId: 'push-a' } });
  assert.equal(programWeek(st, lib, '2026-12-15').done, 2);
});

test('templates: from a finished workout (its exercises and set counts) and started like a program session', () => {
  const st = fresh();
  const session = { id: 's', date: '2026-12-15', entries: [{ exId: 'chest-press-machine', sets: [{}, {}, {}, {}] }, { exId: 'plank', sets: [{}, {}] }] };
  const rxs = templateRxFromSession(st, session, (id) => restFor(st, id));
  const t = newTemplate(st, '  Upper A ', rxs);
  assert.equal(t.name, 'Upper A');
  assert.deepEqual(t.exercises.map((r) => [r.exId, r.sets, r.reps ?? r.seconds]), [['chest-press-machine', 4, [8, 12]], ['plank', 2, 30]]);
  const w = workoutFromPrescriptions(st, t.exercises, '2026-12-15', { programRef: { source: 'template', programId: t.id, sessionId: null }, sessionName: t.name });
  assert.deepEqual(w.plan, [{ exId: 'chest-press-machine', sets: 4 }, { exId: 'plank', sets: 2 }]);
  w.exercises.forEach((b) => b.sets.forEach((x) => { x.done = true; x.kg = 50; x.reps = 8; x.t = 30; }));
  const { session: saved } = finishWorkout(st, w);
  assert.deepEqual(saved.programRef, { source: 'template', programId: t.id, sessionId: null });
  assert.equal(saved.sessionName, 'Upper A');
  // a template session never moves a program on
  startProgram(st, 'builtin', 'reddit-ppl');
  assert.equal(advanceAfter(st, lib, saved.programRef), false);
});

/* ---------- B10: mobility out of the strength numbers ---------- */

import { entryStats, findPRs, setsPerGroup, weeklyCheck, progressionAdvice } from '../js/stats.js';
import { buildReport, reportText } from '../js/report.js';

test('B10: mobility drills and timed holds stay out of volume, 1RM, PRs, hard sets and the gym count', () => {
  const st = fresh();
  const cossack = resolveCatalog(st, lib, 'cossack-squat').exId; // a reps-based mobility drill
  const cx = st.exercises.find((e) => e.id === cossack);
  assert.equal(cx.group, 'Mobility');
  const big = { exId: cossack, sets: [{ w: 20, r: 10 }, { w: 20, r: 10 }] };
  assert.equal(entryStats(big, cx, 80).volume, 0);
  assert.equal(entryStats(big, cx, 80).bestE1rm, 0);
  assert.deepEqual(findPRs(big, cx, [{ entry: { exId: cossack, sets: [{ w: 0, r: 5 }] } }]).list, []);
  assert.equal(progressionAdvice(big, cx, [], st.settings).kind, 'mobility');
  const byId = Object.fromEntries(st.exercises.map((e) => [e.id, e]));
  const gym = { id: 'g', date: '2026-12-15', kind: 'gym', entries: [big, { exId: 'plank', sets: [{ t: 60 }] }, { exId: 'leg-extension', sets: [{ w: 40, r: 10 }] }] };
  assert.deepEqual(setsPerGroup([gym], byId), { Legs: 1 });
  st.sessions.push(gym, { id: 'm', date: '2026-12-16', kind: 'mobility', setsPlanned: 4, entries: [{ exId: cossack, sets: [{ w: 0, r: 8 }] }] });
  const wk = weeklyCheck(st, '2026-12-16');
  assert.equal(wk.sessions, 1, 'the mobility session is not a gym session');
  assert.equal(wk.mobility, 1);
  assert.equal(weeklyLoad(st, '2026-12-16').gymDays, 1);
  const rep = buildReport(st, gym);
  assert.equal(rep.totalVolume, 400);
});

test('B10: mobility report: holds and drills done out of the total, no PR or advice; finish records the total', () => {
  const st = fresh();
  const session = builtinProgram(lib, 'post-workout-stretch').sessions[0];
  const rxs = sessionPrescriptions(st, lib, 'builtin', session);
  const w = workoutFromPrescriptions(st, rxs, '2026-12-15', { sessionType: session.type, sessionName: session.name, programRef: { source: 'builtin', programId: 'post-workout-stretch', sessionId: session.id } }, 0);
  const total = w.exercises.reduce((a, b) => a + b.sets.length, 0);
  w.exercises.slice(0, 3).forEach((b) => toggleSet(st, w, b.key, b.sets[0].key));
  const saved = finishWorkout(st, w).session;
  assert.equal(saved.kind, 'mobility');
  assert.equal(saved.setsPlanned, total);
  st.sessions.push(saved);
  startProgram(st, 'builtin', 'post-workout-stretch');
  const rep = buildReport(st, saved);
  assert.ok(rep.mobility);
  assert.equal(rep.totalSets, 3);
  assert.equal(rep.prCount, 0);
  const text = reportText(rep, st);
  assert.match(text, /^MOBILITY SESSION/);
  assert.match(text, new RegExp(`holds and drills 3 of ${total} done`));
  assert.doesNotMatch(text, /PR:|Next:|Volume/);
  assert.match(text, /Program: Post-Workout Stretch · 1 session this week/);
});

test('gym report text has the weekly program line', () => {
  const st = fresh();
  startProgram(st, 'builtin', 'reddit-ppl');
  const s = { id: 'g', date: '2026-12-15', kind: 'gym', programRef: { source: 'builtin', programId: 'reddit-ppl', sessionId: 'pull-a' }, entries: [{ exId: 'leg-extension', sets: [{ w: 40, r: 10 }] }] };
  st.sessions.push(s);
  assert.match(reportText(buildReport(st, s), st), /Program: Push Pull Legs \(Reddit PPL\), 1 of 6 sessions this week/);
});
