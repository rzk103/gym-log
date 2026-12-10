// Removing sets and exercises (live workout, paste preview, saved-session editor) and Undo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/store.js';
import {
  newWorkout, addExercise, toggleSet, finishWorkout, removeSet, restoreSet, removeBlock, restoreBlock, moveBlock,
} from '../js/workout.js';
import { blocksFromSession, blocksFromParsed, blocksToEntries, validateBlock } from '../js/editor.js';
import { parseWorkoutText } from '../js/parser.js';
import { buildReport } from '../js/report.js';
import { exerciseHistory } from '../js/stats.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Live workout: Lat machine with 4 typed sets 70×10, 72.5×9, 75×8, 77.5×6 (first three ticked). */
function liveWorkout() {
  const st = defaultState();
  const w = newWorkout('2026-12-10', 1000);
  const b = addExercise(st, w, 'lat-machine');
  b.sets.push({ key: 'extra', kg: null, reps: null, done: false });
  [[70, 10], [72.5, 9], [75, 8], [77.5, 6]].forEach(([kg, reps], i) => Object.assign(b.sets[i], { kg, reps }));
  for (const s of b.sets.slice(0, 3)) toggleSet(st, w, b.key, s.key);
  st.draft = w;
  return { st, w, b };
}

test('delete a middle set: rows renumber and the saved workout is correct', () => {
  const { st, w, b } = liveWorkout();
  const middle = b.sets[1];
  const undo = removeSet(w, b.key, middle.key);
  assert.equal(undo.index, 1);
  // Remaining rows are 1, 2, 3 (numbering = position)
  assert.deepEqual(b.sets.map((s, i) => [i + 1, s.kg, s.reps]), [[1, 70, 10], [2, 75, 8], [3, 77.5, 6]]);
  const { session, unticked } = finishWorkout(st, w, 2000);
  assert.deepEqual(session.entries, [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 75, r: 8 }] }]);
  assert.equal(unticked, 1);
});

test('Undo puts the set back in the same position with the same values', () => {
  const { w, b } = liveWorkout();
  const before = clone(w);
  const undo = removeSet(w, b.key, b.sets[1].key);
  assert.ok(restoreSet(w, undo));
  assert.deepEqual(w, before);
  // Also for the first and the last set
  for (const i of [0, 3]) {
    const u = removeSet(w, b.key, b.sets[i].key);
    restoreSet(w, u);
    assert.deepEqual(w, before);
  }
});

test('a ticked set can be deleted too', () => {
  const { w, b } = liveWorkout();
  assert.equal(b.sets[0].done, true);
  removeSet(w, b.key, b.sets[0].key);
  assert.equal(b.sets.length, 3);
});

test('deleting the last set keeps the exercise with one empty row; Undo removes that row again', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-10');
  const b = addExercise(st, w, 'lat-machine');
  b.sets.splice(1);
  Object.assign(b.sets[0], { kg: 70, reps: 10, done: true });
  const before = clone(w);
  const undo = removeSet(w, b.key, b.sets[0].key);
  assert.equal(w.exercises.length, 1, 'exercise kept');
  assert.equal(b.sets.length, 1);
  assert.deepEqual([b.sets[0].kg, b.sets[0].reps, b.sets[0].done], [null, null, false]);
  restoreSet(w, undo);
  assert.deepEqual(w, before);
});

test('remove / restore / move exercises', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-10');
  const a = addExercise(st, w, 'lat-machine');
  const b = addExercise(st, w, 'smith-squat');
  const c = addExercise(st, w, 'incline-bench-press');
  const before = clone(w);
  const undo = removeBlock(w, b.key);
  assert.deepEqual(w.exercises.map((x) => x.key), [a.key, c.key]);
  restoreBlock(w, undo);
  assert.deepEqual(w, before);
  assert.equal(moveBlock(w, a.key, -1), false, 'first cannot move up');
  assert.ok(moveBlock(w, a.key, 1));
  assert.deepEqual(w.exercises.map((x) => x.key), [b.key, a.key, c.key]);
});

test('deleting a set in a saved session updates its report, PRs and progress', () => {
  const st = defaultState();
  st.sessions = [
    { id: 's1', date: '2026-12-01', createdAt: 1, entries: [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 8 }] }] },
    { id: 's2', date: '2026-12-08', createdAt: 2, entries: [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 75, r: 8 }, { w: 70, r: 9 }] }] },
  ];
  const before = buildReport(st, st.sessions[1]);
  assert.equal(before.totalSets, 3);
  assert.ok(before.prCount >= 1, '75 kg is a weight PR');

  // Edit workout -> delete the 75 kg set (the middle one) -> Save changes
  const doc = { exercises: blocksFromSession(st, st.sessions[1]) };
  const blk = doc.exercises[0];
  removeSet(doc, blk.key, blk.sets[1].key);
  const res = blocksToEntries(st, doc.exercises);
  st.sessions[1].entries = res.entries;

  assert.deepEqual(st.sessions[1].entries, [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 9 }] }]);
  const after = buildReport(st, st.sessions[1]);
  assert.equal(after.totalSets, 2);
  assert.equal(after.totalVolume, 70 * 10 + 70 * 9);
  assert.ok(!after.exercises[0].prs.list.some((p) => /75/.test(p)), 'the 75 kg PR is gone');
  const hist = exerciseHistory(st, 'lat-machine');
  assert.equal(Math.max(...hist[1].entry.sets.map((s) => s.w)), 70, 'progress chart data updated');
});

test('editor: an exercise left with only its empty row cannot be saved until fixed or removed', () => {
  const st = defaultState();
  const s = { id: 's', date: '2026-12-08', createdAt: 1, entries: [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }] }, { exId: 'smith-squat', sets: [{ side: 30, r: 8 }] }] };
  const doc = { exercises: blocksFromSession(st, s) };
  const [lat, squat] = doc.exercises;
  removeSet(doc, lat.key, lat.sets[0].key);
  assert.equal(lat.sets.length, 1);
  assert.equal(validateBlock(lat).level, 'error');
  assert.deepEqual(blocksToEntries(st, doc.exercises), { errors: 1 });
  removeBlock(doc, lat.key);
  assert.deepEqual(blocksToEntries(st, doc.exercises).entries, [{ exId: 'smith-squat', sets: [{ side: 30, r: 8 }] }]);
  assert.equal(squat.sets[0].kg, 30, 'per-side values stay per side');
});

test('paste preview: parsed lines become set rows; deleting one changes what is saved', () => {
  const st = defaultState();
  const res = parseWorkoutText('Lat machine : 70 → 10, 10, 8\nLat machine 70x10, 75x8\nCable lateral raise 7,5', st.exercises, { refDate: '2026-12-10' });
  const doc = { exercises: blocksFromParsed(res.rows) };
  assert.equal(doc.exercises.length, 3);
  assert.deepEqual(doc.exercises[0].sets.map((s) => [s.kg, s.reps]), [[70, 10], [70, 10], [70, 8]]);
  assert.deepEqual(doc.exercises[1].sets.map((s) => [s.kg, s.reps]), [[70, 10], [75, 8]], 'a pyramid line is one exercise');
  const raise = doc.exercises[2];
  assert.equal(validateBlock(raise).level, 'error', 'no reps found');
  const first = doc.exercises[0];
  removeSet(doc, first.key, first.sets[2].key);
  removeBlock(doc, raise.key);
  const out = blocksToEntries(st, doc.exercises);
  assert.deepEqual(out.entries, [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 10 }, { w: 75, r: 8 }] }]);
});
