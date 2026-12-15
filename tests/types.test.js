// Exercise types: bodyweight × reps and timed holds.
// Parser, stats (volume, PRs, advice, formatting), workout stopwatch, editor, v3 -> v4 upgrade, export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWorkoutText, parseTimes, parseBodyweight } from '../js/parser.js';
import { defaultExercises, kindOf, restGroupOf } from '../js/library.js';
import {
  fmtHold, fmtAdded, fmtSetShort, entryStats, findPRs, progressionAdvice, compareVolume, bodyWeightOn, fmtEntrySets, setsPerGroup,
} from '../js/stats.js';
import {
  newWorkout, addExercise, suggestion, toggleSet, finishWorkout, startStopwatch, stopStopwatch, stopwatchSeconds, restFor, workoutCounts,
} from '../js/workout.js';
import { blocksFromParsed, blocksToEntries, validateBlock } from '../js/editor.js';
import {
  defaultState, loadState, exportData, exportJSON, importJSON, STORAGE_KEY, SCHEMA_VERSION, backupKey,
} from '../js/store.js';
import { buildReport, reportText } from '../js/report.js';

const LIB = defaultExercises();
const ex = (id) => LIB.find((e) => e.id === id);
const parse = (text) => parseWorkoutText(text, LIB, { refDate: '2026-12-11' }).rows
  .map((r) => ({ id: r.exerciseId, kind: r.kind, load: r.load, reps: r.reps, times: r.times, level: r.level }));

/* ---------------- library ---------------- */

test('library: pre-loaded bodyweight and timed exercises, old ones stay weight × reps', () => {
  for (const id of ['pull-up', 'chin-up', 'dips', 'push-up', 'hanging-knee-raise']) assert.equal(kindOf(ex(id)), 'bodyweight_reps', id);
  for (const id of ['plank', 'side-plank', 'dead-hang', 'hollow-hold']) assert.equal(kindOf(ex(id)), 'timed', id);
  assert.equal(ex('side-plank').eachSide, true);
  assert.equal(ex('pull-up').repMin, 5);
  assert.equal(ex('pull-up').repMax, 12);
  assert.equal(kindOf(ex('lat-machine')), 'weight_reps');
  assert.equal(ex('lat-machine').kind, undefined); // stored data unchanged
  assert.equal(restGroupOf(ex('plank')), 'timed');
  assert.equal(restGroupOf(ex('pull-up')), 'compound');
  assert.equal(restGroupOf(ex('hanging-knee-raise')), 'isolation');
});

/* ---------------- parser ---------------- */

test('parser: the bodyweight lines from the spec', () => {
  assert.deepEqual(parse('Pull-ups: 8, 7, 6'), [{ id: 'pull-up', kind: 'bodyweight_reps', load: null, reps: [8, 7, 6], times: [], level: 'ok' }]);
  assert.deepEqual(parse('Pull ups +5kg: 6 5 5')[0].load, 5);
  assert.deepEqual(parse('Pull ups +5kg: 6 5 5')[0].reps, [6, 5, 5]);
  const a = parse('Chin-ups assisted 20: 8, 8')[0];
  assert.equal(a.id, 'chin-up');
  assert.equal(a.load, -20);
  assert.deepEqual(a.reps, [8, 8]);
  assert.deepEqual(parse('Dips 3x10')[0].reps, [10, 10, 10]);
});

test('parser: the timed lines from the spec (45s, 45, 0:45, 1:00, x3, each)', () => {
  assert.deepEqual(parse('Plank: 45s, 40s, 0:35')[0].times, [45, 40, 35]);
  assert.deepEqual(parse('Plank 1:00 x3')[0].times, [60, 60, 60]);
  assert.deepEqual(parse('Plank: 45, 40')[0].times, [45, 40]); // bare numbers = seconds
  const sp = parse('Side plank 30s each')[0];
  assert.equal(sp.id, 'side-plank');
  assert.deepEqual(sp.times, [30]);
  const wall = parse('Wall sit 1:30, 1:10')[0];
  assert.equal(wall.id, null);
  assert.equal(wall.kind, 'timed'); // unknown name, but the times say "timed"
  assert.deepEqual(wall.times, [90, 70]);
});

test('parser helpers', () => {
  assert.deepEqual(parseTimes('45s, 0:40, 1 min').times, [45, 40, 60]);
  assert.equal(parseTimes('+10kg 0:45').added, 10);
  assert.deepEqual(parseBodyweight('20: 8, 8', { assisted: true }), { reps: [8, 8], added: -20 });
  assert.equal(parseBodyweight('-10: 8 8').added, -10);
});

test('parser: weight × reps lines are unchanged', () => {
  const r = parse('Lat machine : 70 → 10, 10, 8')[0];
  assert.equal(r.kind, 'weight_reps');
  assert.equal(r.load, 70);
  assert.deepEqual(r.reps, [10, 10, 8]);
});

/* ---------------- formatting ---------------- */

test('formatting: BW, +kg, assisted, holds', () => {
  assert.equal(fmtHold(45), '0:45');
  assert.equal(fmtHold(90), '1:30');
  assert.equal(fmtAdded(0), 'BW');
  assert.equal(fmtAdded(10), 'BW +10 kg');
  assert.equal(fmtAdded(-20), 'Assisted 20 kg');
  assert.equal(fmtSetShort({ w: 0, r: 8 }, ex('pull-up')), 'BW × 8');
  assert.equal(fmtSetShort({ w: 10, r: 6 }, ex('pull-up')), 'BW +10 × 6');
  assert.equal(fmtSetShort({ w: -20, r: 8 }, ex('chin-up')), 'Assisted 20 × 8');
  assert.equal(fmtSetShort({ t: 45, w: 0 }, ex('plank')), '0:45');
  assert.match(fmtEntrySets({ exId: 'side-plank', sets: [{ t: 30, w: 0 }, { t: 25, w: 0 }] }, ex('side-plank')), /0:30, 0:25 each side/);
});

/* ---------------- stats ---------------- */

test('bodyweight volume = (body weight + added) × reps; timed = time under tension', () => {
  const bw = entryStats({ exId: 'pull-up', sets: [{ w: 0, r: 8 }, { w: 10, r: 5 }, { w: -20, r: 10 }] }, ex('pull-up'), 70);
  assert.equal(bw.volume, 70 * 8 + 80 * 5 + 50 * 10);
  assert.equal(bw.bestReps, 10);
  const pl = entryStats({ exId: 'plank', sets: [{ t: 45, w: 0 }, { t: 40, w: 0 }] }, ex('plank'));
  assert.equal(pl.volume, 0);
  assert.equal(pl.tut, 85);
  assert.equal(pl.bestHold, 45);
  const sp = entryStats({ exId: 'side-plank', sets: [{ t: 30, w: 0 }] }, ex('side-plank'));
  assert.equal(sp.tut, 60); // each side
});

test('body weight on a date: latest weigh-in on or before it', () => {
  const st = defaultState();
  st.profile.weightKg = 75;
  assert.equal(bodyWeightOn(st, '2026-12-01'), 75);
  st.bodyweights = [{ date: '2026-11-01', kg: 72 }, { date: '2026-12-05', kg: 71 }];
  assert.equal(bodyWeightOn(st, '2026-12-01'), 72);
  assert.equal(bodyWeightOn(st, '2026-12-09'), 71);
  assert.equal(bodyWeightOn(st, '2026-10-01'), 72); // before any weigh-in: the first one
});

const prior = (...entries) => entries.map((e, i) => ({ session: { date: `2026-11-0${i + 1}` }, entry: e }));

test('PRs: most reps, most added weight, least assistance, longest hold', () => {
  const pu = ex('pull-up');
  const p1 = prior({ exId: 'pull-up', sets: [{ w: 0, r: 8 }, { w: 0, r: 7 }] });
  assert.deepEqual(findPRs({ exId: 'pull-up', sets: [{ w: 0, r: 9 }] }, pu, p1).list, ['Most reps: 9 (was 8)']);
  assert.deepEqual(findPRs({ exId: 'pull-up', sets: [{ w: 5, r: 6 }] }, pu, p1).list, ['Most added weight: +5 kg (was bodyweight)']);
  const p2 = prior({ exId: 'chin-up', sets: [{ w: -20, r: 8 }] });
  assert.deepEqual(findPRs({ exId: 'chin-up', sets: [{ w: -15, r: 8 }] }, ex('chin-up'), p2).list, ['Least assistance: 15 kg (was 20 kg)']);
  const p3 = prior({ exId: 'plank', sets: [{ t: 45, w: 0 }] });
  assert.deepEqual(findPRs({ exId: 'plank', sets: [{ t: 50, w: 0 }] }, ex('plank'), p3).list, ['Longest hold: 0:50 (was 0:45)']);
  assert.deepEqual(findPRs({ exId: 'plank', sets: [{ t: 40, w: 0 }] }, ex('plank'), p3).list, []);
});

test('advice: bodyweight top of 5–12 → add 2.5 kg, or reduce assistance by 5 kg', () => {
  const pu = ex('pull-up');
  assert.equal(progressionAdvice({ sets: [{ w: 0, r: 12 }, { w: 0, r: 12 }] }, pu, [], {}).short, 'Add 2.5 kg');
  assert.equal(progressionAdvice({ sets: [{ w: 5, r: 12 }, { w: 5, r: 13 }] }, pu, [], {}).short, 'Add 2.5 kg');
  assert.equal(progressionAdvice({ sets: [{ w: -20, r: 12 }, { w: -20, r: 12 }] }, ex('chin-up'), [], {}).short, 'Reduce assistance by 5 kg');
  assert.equal(progressionAdvice({ sets: [{ w: -3, r: 12 }] }, ex('chin-up'), [], {}).short, 'Reduce assistance by 3 kg');
  assert.equal(progressionAdvice({ sets: [{ w: 0, r: 9 }, { w: 0, r: 12 }] }, pu, [], {}).short, 'Add reps');
  const low = { sets: [{ w: 10, r: 3 }, { w: 10, r: 4 }] };
  assert.equal(progressionAdvice(low, pu, prior(low), {}).short, 'Drop 2.5 kg');
});

test('advice: timed top of 30–60 s → add 10 s or harder; below → easier variation', () => {
  const pl = ex('plank');
  const top = progressionAdvice({ sets: [{ t: 60 }, { t: 65 }] }, pl, [], {});
  assert.equal(top.short, 'Add 10 s');
  assert.match(top.text, /add weight \/ a harder variation/);
  assert.equal(progressionAdvice({ sets: [{ t: 45 }, { t: 60 }] }, pl, [], {}).short, 'Hold longer');
  const low = { sets: [{ t: 20 }, { t: 15 }] };
  assert.equal(progressionAdvice(low, pl, prior(low), {}).short, 'Easier variation');
});

test('compare: holds compare time under tension; bodyweight uses body weight', () => {
  const c = compareVolume({ sets: [{ t: 60 }, { t: 60 }] }, ex('plank'), prior({ sets: [{ t: 45 }, { t: 45 }] }));
  assert.equal(c.metric, 'tut');
  assert.ok(c.pct > 30);
  const st = defaultState();
  st.bodyweights = [{ date: '2026-11-01', kg: 80 }, { date: '2026-12-01', kg: 70 }];
  const bw = compareVolume({ sets: [{ w: 0, r: 8 }] }, ex('pull-up'), prior({ sets: [{ w: 0, r: 8 }] }), st, '2026-12-10');
  assert.equal(bw.metric, 'volume');
  assert.equal(bw.prevVolume, 640); // 80 kg that day
  assert.equal(bw.pct, -12.5); // 560 vs 640
  // timed holds are not counted as hard sets per muscle group
  const lib = Object.fromEntries(LIB.map((e) => [e.id, e]));
  const groups = setsPerGroup([{ entries: [{ exId: 'plank', sets: [{ t: 30 }] }, { exId: 'pull-up', sets: [{ w: 0, r: 8 }] }] }], lib);
  assert.equal(groups['Abs/core'] || 0, 0);
  assert.equal(groups.Back, 1);
});

/* ---------------- live workout ---------------- */

test('workout: timed suggestion, stopwatch fills the time, set saved as {t, w}', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-11', 0);
  const b = addExercise(st, w, 'plank');
  assert.deepEqual(suggestion(st, b, 0), { kg: 0, reps: null, sec: 30 });
  const s = b.sets[0];
  startStopwatch(w, b.key, s.key, 1000);
  assert.equal(stopwatchSeconds(w, 48_400), 47);
  const res = stopStopwatch(w, 48_600);
  assert.equal(res.sec, 48);
  assert.equal(s.sec, 48);
  assert.equal(w.stopwatch, null);
  assert.ok(!toggleSet(st, w, b.key, s.key).error);
  assert.equal(restFor(st, 'plank'), 60);
  const pu = addExercise(st, w, 'pull-up');
  pu.sets[0].reps = 8; pu.sets[0].kg = -10;
  toggleSet(st, w, pu.key, pu.sets[0].key);
  const counts = workoutCounts(st, w, 70);
  assert.equal(counts.volume, 60 * 8); // the plank adds no volume
  const { session } = finishWorkout(st, w, 100_000);
  const saved = Object.fromEntries(session.entries.map((e) => [e.exId, e.sets]));
  assert.deepEqual(saved.plank, [{ t: 48, w: 0 }]);
  assert.deepEqual(saved['pull-up'], [{ w: -10, r: 8 }]);
});

test('workout: a timed set without a time cannot be completed', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-11', 0);
  const b = addExercise(st, w, 'plank');
  b.sets[0].kg = 0;
  b.sets[0].sec = 0;
  assert.equal(toggleSet(st, w, b.key, b.sets[0].key).error, 'Enter a time first');
});

/* ---------------- editor (paste preview) ---------------- */

test('editor: pasted holds become timed blocks and save as {t, w}', () => {
  const st = defaultState();
  const parsed = parseWorkoutText('Plank: 45s, 40s\nChin-ups assisted 20: 8, 8\nWall sit 1:30', st.exercises, { refDate: '2026-12-11' });
  const blocks = blocksFromParsed(parsed.rows);
  assert.deepEqual(blocks.map((b) => b.kind), ['timed', 'bodyweight_reps', 'timed']);
  blocks[2].newGroup = 'Legs';
  for (const b of blocks.slice(0, 2)) assert.equal(validateBlock(b).level, 'ok');
  const { entries } = blocksToEntries(st, blocks);
  assert.deepEqual(entries[0].sets, [{ t: 45, w: 0 }, { t: 40, w: 0 }]);
  assert.deepEqual(entries[1].sets, [{ w: -20, r: 8 }, { w: -20, r: 8 }]);
  const wall = st.exercises.find((e) => e.id === entries[2].exId);
  assert.equal(kindOf(wall), 'timed');
  assert.deepEqual(entries[2].sets, [{ t: 90, w: 0 }]);
});

/* ---------------- storage: v3 -> v4 ---------------- */

const V3FIX = JSON.parse(readFileSync(new URL('./fixtures/v3-localStorage.json', import.meta.url), 'utf8'));
function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** The fields an older version had, read from the upgraded data (new fields may be added, none changed). */
const keep = (actual, expected) => (Array.isArray(expected) ? expected.map((e, i) => keep(actual?.[i], e))
  : expected && typeof expected === 'object' ? Object.fromEntries(Object.keys(expected).map((k) => [k, keep(actual?.[k], expected[k])])) : actual);

test('v3 -> v4: nothing lost, backup kept, defaults added, matching custom exercise converted', () => {
  const storage = memoryStorage(V3FIX);
  const before = JSON.parse(V3FIX[STORAGE_KEY]);
  assert.equal(before.version, 3);
  const st = loadState(storage);
  assert.equal(st.version, SCHEMA_VERSION);
  assert.equal(storage.getItem(backupKey(4)), V3FIX[STORAGE_KEY]); // exact pre-upgrade copy
  assert.equal(storage.getItem(backupKey(3)), V3FIX[backupKey(3)]); // older backups untouched
  assert.deepEqual(keep(st.sessions, before.sessions), before.sessions);
  assert.deepEqual(keep(st.cardio, before.cardio), before.cardio);
  assert.deepEqual(st.bodyweights, before.bodyweights);
  assert.deepEqual(st.profile, before.profile);
  // existing exercises are kept in order; the custom "Pull ups" became bodyweight (its sets had no weight)
  const mine = st.exercises.find((e) => e.id === 'my-pullups');
  assert.equal(mine.kind, 'bodyweight_reps');
  assert.equal(mine.name, 'Pull ups');
  for (const e of before.exercises.filter((x) => x.id !== 'my-pullups')) assert.deepEqual(keep(st.exercises.find((x) => x.id === e.id), e), e);
  // new defaults, but no second "Pull-up" next to the custom one
  for (const id of ['chin-up', 'dips', 'push-up', 'hanging-knee-raise', 'plank', 'side-plank', 'dead-hang', 'hollow-hold']) assert.ok(st.exercises.some((e) => e.id === id), id);
  assert.ok(!st.exercises.some((e) => e.id === 'pull-up'));
  assert.deepEqual(st.settings.restByType, { compound: 120, isolation: 120, timed: 60 }); // its old 120 s default rest is kept
  assert.equal(st.settings.restSound.sound, 'chime');
  // loading again changes nothing
  assert.deepEqual(loadState(storage), st);
});

test('export: kind, reps or durationSec, addedKg (null if none); import round trip', () => {
  const st = defaultState();
  st.sessions.push({ id: 's1', date: '2026-12-10', createdAt: Date.parse('2026-12-10T18:00:00'), entries: [
    { exId: 'pull-up', sets: [{ w: 0, r: 8 }, { w: 5, r: 6 }, { w: -20, r: 8 }] },
    { exId: 'side-plank', sets: [{ t: 30, w: 0 }, { t: 45, w: 10 }] },
    { exId: 'lat-machine', sets: [{ w: 70, r: 10 }] },
  ] });
  const data = exportData(st, Date.parse('2026-12-11T10:00:00Z'));
  const [pu, sp, lat] = data.gymSessions[0].entries;
  assert.equal(pu.kind, 'bodyweight_reps');
  assert.deepEqual(pu.sets.map((s) => [s.reps, s.addedKg]), [[8, null], [6, 5], [8, -20]]);
  assert.equal(sp.kind, 'timed');
  assert.equal(sp.eachSide, true);
  assert.deepEqual(sp.sets.map((s) => [s.durationSec, s.addedKg]), [[30, null], [45, 10]]);
  assert.equal(lat.kind, 'weight_reps');
  assert.equal(data.exercises.find((e) => e.id === 'plank').kind, 'timed');
  const back = importJSON(exportJSON(st, 0));
  assert.deepEqual(back.sessions, st.sessions.map((x) => ({ ...x, kind: 'gym', programRef: null })));
  assert.deepEqual(back.exercises, st.exercises);
});

test('report: bodyweight and timed lines', () => {
  const st = defaultState();
  st.bodyweights = [{ date: '2026-12-01', kg: 70 }];
  st.sessions.push({ id: 's1', date: '2026-12-10', createdAt: 1, entries: [
    { exId: 'chin-up', sets: [{ w: -20, r: 8 }, { w: -20, r: 8 }] },
    { exId: 'plank', sets: [{ t: 45, w: 0 }, { t: 40, w: 0 }] },
  ] });
  const txt = reportText(buildReport(st, st.sessions[0]), st);
  assert.match(txt, /Chin-up \[5–12 reps, bodyweight\] — Assisted 20 kg × 8, 8/);
  assert.match(txt, /Volume 800 kg \(body weight 70 kg \+ added\)/);
  assert.match(txt, /Plank \[hold 0:30–1:00\] — 0:45, 0:40/);
  assert.match(txt, /Time under tension 1:25/);
});
