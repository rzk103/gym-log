// Workout-in-progress logic + row editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/store.js';
import {
  newWorkout, addExercise, addSet, suggestion, toggleSet, finishWorkout, workoutFromSession, restFor, workoutCounts,
} from '../js/workout.js';
import { blocksFromParsed, blocksToEntries, blocksFromSession, validateBlock } from '../js/editor.js';
import { parseWorkoutText } from '../js/parser.js';

function stateWithHistory() {
  const st = defaultState();
  st.sessions.push({ id: 's1', date: '2026-12-02', createdAt: 1, entries: [
    { exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 8 }, { w: 65, r: 9 }] },
    { exId: 'smith-squat', sets: [{ side: 30, r: 8 }, { side: 30, r: 7 }] },
  ] });
  return st;
}

test('adding an exercise creates as many sets as last time; suggestions follow last session', () => {
  const st = stateWithHistory();
  const w = newWorkout('2026-12-09', 1000);
  const lat = addExercise(st, w, 'lat-machine');
  assert.equal(lat.sets.length, 4);
  assert.deepEqual(suggestion(st, lat, 2), { kg: 70, reps: 8, sec: null });
  assert.deepEqual(suggestion(st, lat, 3), { kg: 65, reps: 9, sec: null });
  const extra = addSet(w, lat.key);
  assert.deepEqual(suggestion(st, lat, 4), { kg: 65, reps: 9, sec: null });   // falls back to previous set
  const curl = addExercise(st, w, 'prone-leg-curl');                // never done
  assert.equal(curl.sets.length, 3);
  assert.deepEqual(suggestion(st, curl, 0), { kg: null, reps: 8, sec: null });
  curl.sets[0].kg = 40; curl.sets[0].reps = 12;
  assert.deepEqual(suggestion(st, curl, 1), { kg: 40, reps: 12, sec: null });  // copies the set above
  assert.ok(extra.key);
});

test('ticking freezes values, unticking keeps them; finish saves ticked sets only', () => {
  const st = stateWithHistory();
  const w = newWorkout('2026-12-09', 1000);
  const lat = addExercise(st, w, 'lat-machine');
  const sq = addExercise(st, w, 'smith-squat');
  lat.sets[0].kg = 72.5;                                           // typed weight, suggested reps
  assert.deepEqual(toggleSet(st, w, lat.key, lat.sets[0].key), { done: true });
  assert.deepEqual([lat.sets[0].kg, lat.sets[0].reps], [72.5, 10]);
  toggleSet(st, w, lat.key, lat.sets[1].key);
  toggleSet(st, w, sq.key, sq.sets[0].key);
  assert.deepEqual(toggleSet(st, w, lat.key, lat.sets[1].key), { done: false });
  toggleSet(st, w, lat.key, lat.sets[1].key);
  assert.deepEqual(workoutCounts(st, w), { done: 3, total: 6, volume: 72.5 * 10 + 70 * 10 + (2 * 30 + 15) * 8 });
  const { session, unticked } = finishWorkout(st, w, 61000 + 1000);
  assert.equal(unticked, 3);
  assert.deepEqual(session.entries, [
    { exId: 'lat-machine', sets: [{ w: 72.5, r: 10 }, { w: 70, r: 10 }] },
    { exId: 'smith-squat', sets: [{ side: 30, r: 8 }] },
  ]);
  assert.equal(session.finishedAt - session.startedAt, 61000);
  assert.equal(finishWorkout(st, newWorkout('2026-12-09'), 1).session, null);
});

test('ticking without reps is refused', () => {
  const st = defaultState();
  const w = newWorkout('2026-12-09');
  const b = addExercise(st, w, 'leg-extension');
  b.sets[0].reps = 0;
  st.exercises.find((e) => e.id === 'leg-extension').repMin = 0;
  assert.ok(toggleSet(st, w, b.key, b.sets[0].key).error);
});

test('repeat last session and rest time', () => {
  const st = stateWithHistory();
  const w = workoutFromSession(st, st.sessions[0], '2026-12-09', 5);
  assert.deepEqual(w.exercises.map((b) => [b.exId, b.sets.length, b.sets.every((s) => s.kg == null && !s.done)]),
    [['lat-machine', 4, true], ['smith-squat', 2, true]]);
  assert.equal(restFor(st, 'lat-machine'), 120);        // heavy compound default
  assert.equal(restFor(st, 'cable-lateral-raise'), 60); // isolation default
  assert.equal(restFor(st, 'plank'), 60);               // timed hold default
  st.exercises.find((e) => e.id === 'smith-squat').rest = 180;
  assert.equal(restFor(st, 'smith-squat'), 180);
});

test('editor: parse → blocks → entries, new exercise created, errors block', () => {
  const st = defaultState();
  const { rows } = parseWorkoutText('Smith squat: 2×30 → 8, 8, 7\nBulgarian split squat 12 → 10 10 8\nLat machine : 70', st.exercises, { refDate: '2026-12-09' });
  const blocks = blocksFromParsed(rows);
  assert.equal(blocksToEntries(st, blocks).errors, 2);       // new exercise w/o group + lat w/o reps
  blocks[1].newGroup = 'Legs';
  blocks[2].sets[0].reps = 10;
  const { entries } = blocksToEntries(st, blocks);
  assert.deepEqual(entries[0], { exId: 'smith-squat', sets: [{ side: 30, r: 8 }, { side: 30, r: 8 }, { side: 30, r: 7 }] });
  const bulg = st.exercises.find((e) => e.name === 'Bulgarian split squat');
  assert.equal(bulg.group, 'Legs');
  assert.deepEqual(entries[1].sets, [{ w: 12, r: 10 }, { w: 12, r: 10 }, { w: 12, r: 8 }]);
  assert.deepEqual(entries[2].sets, [{ w: 70, r: 10 }]);
  // Saving twice does not create the new exercise twice
  blocksToEntries(st, blocks);
  assert.equal(st.exercises.filter((e) => e.name === 'Bulgarian split squat').length, 1);
  // round trip saved session -> blocks (per-side load stays per side)
  const back = blocksFromSession(st, { entries: [entries[0]] });
  assert.deepEqual(back[0].sets.map((x) => [x.kg, x.reps]), [[30, 8], [30, 8], [30, 7]]);
  assert.equal(back[0].perSide, true);
  assert.equal(validateBlock(back[0]).level, 'ok');
});
