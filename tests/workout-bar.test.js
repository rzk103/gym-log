// Sticky workout bar maths: elapsed time and done / total sets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/store.js';
import {
  newWorkout, addExercise, addSet, toggleSet, workoutCounts, removeSet, restoreSet, removeBlock, restoreBlock,
  elapsedSec, fmtElapsed,
} from '../js/workout.js';

test('elapsed time: m:ss under an hour, h:mm:ss after', () => {
  assert.equal(fmtElapsed(0), '0:00');
  assert.equal(fmtElapsed(65), '1:05');
  assert.equal(fmtElapsed(59 * 60 + 59), '59:59');
  assert.equal(fmtElapsed(3600), '1:00:00');
  assert.equal(fmtElapsed(2 * 3600 + 5 * 60 + 7), '2:05:07');
  assert.equal(fmtElapsed(null), '');
});

test('elapsed time comes from the stored start, not from ticks (survives the phone sleeping)', () => {
  const w = newWorkout('2026-12-15', 1_000_000);
  assert.equal(elapsedSec(w, 1_000_000 + 120_400), 120);
  assert.equal(elapsedSec({ ...w, startedAt: null }), null); // old quick-log drafts have no start
  assert.equal(elapsedSec(w, 999_000), 0);                    // clock skew never goes negative
});

test('done / total follows tick, untick, add, delete and Undo', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-15', 0);
  const a = addExercise(st, w, 'lat-machine');
  const b = addExercise(st, w, 'leg-extension');
  const c = () => { const x = workoutCounts(st, w); return `${x.done}/${x.total}`; };
  assert.equal(c(), '0/6');
  a.sets[0].kg = 50;
  toggleSet(st, w, a.key, a.sets[0].key);
  toggleSet(st, w, a.key, a.sets[1].key);
  assert.equal(c(), '2/6');
  toggleSet(st, w, a.key, a.sets[1].key); // untick
  assert.equal(c(), '1/6');
  addSet(w, b.key);
  assert.equal(c(), '1/7');
  const undo = removeSet(w, a.key, a.sets[0].key); // delete a ticked set
  assert.equal(c(), '0/6');
  restoreSet(w, undo);
  assert.equal(c(), '1/7');
  const ub = removeBlock(w, b.key);
  assert.equal(c(), '1/3');
  restoreBlock(w, ub);
  assert.equal(c(), '1/7');
});
