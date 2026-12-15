// Export file (schemaVersion 3, import of 2 and 3) and the v2 -> v3 storage upgrade, on real data from earlier versions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  loadState, exportData, exportJSON, importJSON, exportFileName, migrate, STORAGE_KEY, SCHEMA_VERSION, EXPORT_SCHEMA_VERSION,
  backupKey, latestBackupKey,
} from '../js/store.js';
import { normalizeCardio } from '../js/cardio.js';

const V2_FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/v2-localStorage.json', import.meta.url), 'utf8'));
const V1_FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/v1-localStorage.json', import.meta.url), 'utf8'));

/** The fields an older version had, read from the upgraded data (new fields may be added, none changed). */
const keep = (actual, expected) => (Array.isArray(expected) ? expected.map((e, i) => keep(actual?.[i], e))
  : expected && typeof expected === 'object' ? Object.fromEntries(Object.keys(expected).map((k) => [k, keep(actual?.[k], expected[k])])) : actual);

function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), keys: () => [...m.keys()] };
}

const CARDIO = [
  normalizeCardio({ id: 'c-run', type: 'run', startLocal: '2026-12-03T17:57', durationSec: 905, avgHr: 158, maxHr: 180, calories: 200, rpe: 7,
    run: { distanceKm: 3.03, sessionType: 'intervals', intervals: { reps: 4, repDistanceM: 500, restSec: 90 }, cadenceSpm: 162, strideCm: 123 } }),
  normalizeCardio({ id: 'c-swim', type: 'swim', startLocal: '2026-12-05T08:10', durationSec: 3555, avgHr: 130,
    swim: { distanceM: 1500, poolLengthM: 50, style: 'medley', strokes: 988, swolf: 147 } }),
  normalizeCardio({ id: 'c-golf', type: 'golf', startLocal: '2026-12-06T09:00', durationSec: 14400, notes: 'Windy', golf: { holes: 18, walked: true } }),
];

function v3State() {
  const st = loadState(memoryStorage(V2_FIXTURE));
  st.cardio = CARDIO.map((c) => ({ ...c }));
  return st;
}

test('v2 data (as stored by an older app) upgrades with nothing lost', () => {
  const storage = memoryStorage(V2_FIXTURE);
  const before = JSON.parse(V2_FIXTURE[STORAGE_KEY]);
  assert.equal(before.version, 2);
  const st = loadState(storage);
  assert.equal(st.version, SCHEMA_VERSION);
  for (const k of ['sessions', 'bodyweights', 'profile', 'draft']) assert.deepEqual(keep(st[k], before[k]), before[k], k);
  // Existing exercises untouched; the bodyweight / timed defaults added after them.
  assert.deepEqual(keep(st.exercises.slice(0, before.exercises.length), before.exercises), before.exercises);
  assert.deepEqual(st.exercises.slice(before.exercises.length).map((e) => e.id),
    ['pull-up', 'chin-up', 'dips', 'push-up', 'hanging-knee-raise', 'plank', 'side-plank', 'dead-hang', 'hollow-hold']);
  assert.deepEqual(st.cardio, []);
  assert.equal(st.settings.restDefault, 120, 'existing settings kept');
  assert.deepEqual(st.settings.restByType, { compound: 120, isolation: 120, timed: 60 }, 'a changed default rest is kept for lifts');
  assert.equal(st.settings.poolLengthM, 25, 'new setting added');
  // Untouched copy of the v2 data; the older v1 copy is left alone.
  assert.equal(storage.getItem(backupKey(3)), V2_FIXTURE[STORAGE_KEY]);
  assert.equal(storage.getItem(backupKey(2)), V2_FIXTURE['gymlog.backup.preV2']);
  assert.equal(latestBackupKey(storage), backupKey(3));
  // Saved back under the SAME key, and loading again changes nothing.
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), st);
  assert.deepEqual(loadState(storage), st);
  assert.equal(storage.getItem(backupKey(3)), V2_FIXTURE[STORAGE_KEY], 'backup never overwritten');
});

test('v1 data still upgrades straight to the current version', () => {
  const storage = memoryStorage(V1_FIXTURE);
  const st = loadState(storage);
  assert.equal(st.version, SCHEMA_VERSION);
  assert.equal(st.sessions.length, 3);
  assert.equal(storage.getItem(backupKey(2)), V1_FIXTURE[STORAGE_KEY]);
  assert.equal(storage.getItem(backupKey(3)), null);
});


test('export has the documented shape: one file, schema version, units in names', () => {
  const st = v3State();
  const d = exportData(st, new Date(2026, 11, 10, 9, 15).getTime());
  assert.equal(d.schemaVersion, EXPORT_SCHEMA_VERSION);
  assert.equal(d.schemaVersion, 3);
  assert.deepEqual([d.templates, d.programs, d.activeProgram], [[], [], null]);
  for (const k of ['sessionKind', 'programRef', 'templates', 'prescription', 'programs', 'activeProgram']) assert.ok(d.fieldGuide[k], `fieldGuide.${k}`);
  assert.match(d.exportedAt, /^2026-12-10T09:15:00[+-]\d{2}:\d{2}$/);
  assert.ok(Array.isArray(d.gymSessions) && Array.isArray(d.bodyWeight) && Array.isArray(d.cardio));
  assert.equal(d.gymSessions.length, st.sessions.length);
  assert.equal(d.bodyWeight.length, st.bodyweights.length);
  // Cardio: only the matching sub-object, others null; numbers are numbers
  const [r, s, g] = d.cardio;
  assert.deepEqual(Object.keys(r), ['id', 'type', 'startLocal', 'durationSec', 'avgHr', 'maxHr', 'calories', 'rpe', 'notes', 'programRef', 'run', 'swim', 'golf']);
  assert.equal(r.type, 'run');
  assert.equal(r.swim, null); assert.equal(r.golf, null);
  assert.deepEqual(r.run, { distanceKm: 3.03, sessionType: 'intervals', intervals: { reps: 4, repDistanceM: 500, repTimeSec: null, restSec: 90 },
    cadenceSpm: 162, strideCm: 123, paceSecPerKm: 299, speedKmh: 12.05 });
  assert.deepEqual(s.swim, { distanceM: 1500, poolLengthM: 50, laps: 30, style: 'medley', strokes: 988, swolf: 147, paceSecPer100m: 237 });
  assert.equal(s.run, null);
  assert.deepEqual(g.golf, { holes: 18, walked: true, steps: null });
  assert.equal(g.notes, 'Windy');
  assert.equal(r.notes, null);
  // Gym sessions: local ISO times, exercise name, sets unchanged
  const gs = d.gymSessions.find((x) => x.id === 'v2sess1');
  assert.match(gs.startLocal, /^2025-12-08T\d{2}:\d{2}:\d{2}$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.equal(gs.entries[0].exercise, 'Smith squat (per side)');
  assert.deepEqual(gs.entries[0].sets, [{ side: 30, r: 8 }, { side: 30, r: 8 }]);
  assert.deepEqual([gs.kind, gs.programRef, gs.programName, gs.sessionName], ['gym', null, null, null]);
  // No number written as a string anywhere in cardio
  const walk = (o) => { for (const v of Object.values(o)) { if (v && typeof v === 'object') walk(v); else if (typeof v === 'string') assert.ok(!/^-?\d+(\.\d+)?$/.test(v), `numeric string ${v}`); } };
  walk(d.cardio);
  assert.equal(exportFileName('2026-12-10'), 'gym-log-2026-12-10.json');
});

test('export -> import round trip keeps everything', () => {
  const st = v3State();
  const back = importJSON(exportJSON(st));
  assert.deepEqual(back.cardio, st.cardio);
  assert.deepEqual(back.bodyweights, st.bodyweights);
  assert.deepEqual(back.exercises, st.exercises);
  assert.deepEqual(back.profile, st.profile);
  assert.deepEqual(back.settings, st.settings);
  assert.deepEqual(back.draft, st.draft);
  assert.deepEqual(back.sessions.map((s) => [s.id, s.date, s.entries]), st.sessions.map((s) => [s.id, s.date, s.entries]));
  // Times survive to the second
  const sec = (ms) => (ms == null ? null : Math.floor(ms / 1000));
  assert.deepEqual(back.sessions.map((s) => [sec(s.startedAt), sec(s.finishedAt), sec(s.createdAt)]),
    st.sessions.map((s) => [sec(s.startedAt), sec(s.finishedAt), sec(s.createdAt)]));
  // A second round trip gives the identical file (apart from exportedAt)
  const now = Date.now();
  assert.equal(exportJSON(importJSON(exportJSON(st, now)), now), exportJSON(back, now));
});

test('old backup files (no schemaVersion; version 1 or 2 state) still import', () => {
  const v2File = JSON.stringify({ app: 'gym-log', exportedAt: '2026-12-09T10:00:00.000Z', ...JSON.parse(V2_FIXTURE[STORAGE_KEY]) });
  const st = importJSON(v2File);
  assert.equal(st.version, SCHEMA_VERSION);
  assert.equal(st.sessions.length, 4);
  assert.deepEqual(st.cardio, []);
});

test('new-format file without an exercise library keeps every session (placeholder exercises)', () => {
  const d = exportData(v3State());
  delete d.exercises;
  d.gymSessions[0].entries.push({ exId: 'mystery', exercise: 'Sled push', sets: [{ w: 40, r: 10 }] });
  const st = importJSON(JSON.stringify(d));
  assert.equal(st.exercises.find((e) => e.id === 'mystery').name, 'Sled push');
  assert.ok(st.exercises.some((e) => e.id === 'lat-machine'));
});

test('import rejects files it cannot read, with a clear message', () => {
  assert.throws(() => importJSON('nope'), /not valid JSON/);
  assert.throws(() => importJSON('{"hello":1}'), /does not look like/);
  assert.throws(() => importJSON('{"schemaVersion":9,"gymSessions":[]}'), /newer version/);
  assert.throws(() => importJSON('{"schemaVersion":2,"gymSessions":[],"cardio":[{"type":"run","startLocal":"x"}]}'), /cardio entry/);
});

test('migrate is idempotent on v3 data', () => {
  const st = v3State();
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(st))), st);
});

test('v3 file: templates, programs, the active program and where each session came from survive a round trip', () => {
  const st = v3State();
  const rx = { exId: 'lat-machine', sets: 3, reps: [8, 12], rest: 90, note: 'slow' };
  st.templates = [{ id: 't1', name: 'Upper A', createdLocal: '2026-12-01T10:00', updatedLocal: '2026-12-01T10:00', exercises: [rx] }];
  st.programs = [{ id: 'p1', name: 'My PPL', basedOn: 'reddit-ppl', daysPerWeek: 6, rotation: ['pull-a'], week: null,
    sessions: [{ id: 'pull-a', name: 'Pull A', type: 'strength', minutes: 60, exercises: [rx] }], createdLocal: '2026-12-01T10:00', updatedLocal: '2026-12-01T10:00' }];
  st.activeProgram = { source: 'user', programId: 'p1', rotationIndex: 0, startedLocal: '2026-12-01T10:00' };
  Object.assign(st.sessions[0], { kind: 'gym', programRef: { source: 'user', programId: 'p1', sessionId: 'pull-a' }, programName: 'My PPL', sessionName: 'Pull A' });
  Object.assign(st.sessions[1], { kind: 'mobility', setsPlanned: 9, programRef: { source: 'builtin', programId: 'post-workout-stretch', sessionId: 'full' }, programName: 'Post-Workout Stretch', sessionName: 'Full-Body Stretch' });
  st.cardio[0].programRef = { source: 'builtin', programId: 'hybrid-week', sessionId: 'hy-quality' };
  const file = exportData(st);
  assert.equal(file.gymSessions.find((x) => x.id === st.sessions[0].id).sessionName, 'Pull A');
  const back = importJSON(JSON.stringify(file));
  assert.deepEqual(back.templates, st.templates);
  assert.deepEqual(back.programs, st.programs);
  assert.deepEqual(back.activeProgram, st.activeProgram);
  assert.deepEqual(back.cardio, st.cardio);
  const pick = (s) => [s.id, s.kind, s.programRef, s.programName ?? null, s.sessionName ?? null, s.setsPlanned ?? null];
  const byId = (arr) => [...arr].sort((a, b) => (a.id < b.id ? -1 : 1)).map(pick);
  assert.deepEqual(byId(back.sessions), byId(st.sessions));
  const now = Date.now();
  assert.equal(exportJSON(importJSON(exportJSON(st, now)), now), exportJSON(back, now), 'second round trip is identical');
});

test('v2 file (before programs): no templates or programs, programRef null everywhere', () => {
  const d = exportData(v3State());
  d.schemaVersion = 2;
  for (const k of ['templates', 'programs', 'activeProgram']) delete d[k];
  for (const s of d.gymSessions) for (const k of ['kind', 'programRef', 'programName', 'sessionName']) delete s[k];
  for (const c of d.cardio) delete c.programRef;
  d.templates = [{ id: 'x', name: 'ignored', exercises: [] }]; // a v2 file has none: anything there is ignored
  const st = importJSON(JSON.stringify(d));
  assert.deepEqual([st.templates, st.programs, st.activeProgram], [[], [], null]);
  assert.ok(st.sessions.every((s) => s.kind === 'gym' && s.programRef === null));
  assert.ok(st.cardio.every((c) => c.programRef === null));
});

test('v3 import drops an active program that points at a program not in the file', () => {
  const d = exportData(v3State());
  d.activeProgram = { source: 'user', programId: 'gone', rotationIndex: 2 };
  assert.equal(importJSON(JSON.stringify(d)).activeProgram, null);
  d.activeProgram = { source: 'builtin', programId: 'phul', rotationIndex: 2 };
  assert.deepEqual(importJSON(JSON.stringify(d)).activeProgram, { source: 'builtin', programId: 'phul', rotationIndex: 2, startedLocal: null });
});
