// Parser tests. Run with: npm test   (or: node --test tests/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkoutText, parseRepsText, parseNumber, matchExercise, detectDate } from '../js/parser.js';
import { defaultExercises } from '../js/library.js';

const LIB = defaultExercises();
const REF = '2026-12-09';

/** Parse one line and return its rows in a compact, comparable form. */
function rowsOf(line) {
  return parseWorkoutText(line, LIB, { refDate: REF }).rows.map((r) => ({
    ex: r.exerciseId, perSide: r.perSide, load: r.load, reps: r.reps, level: r.level,
  }));
}

/* ---------- The examples from the brief ---------- */

test('Lat machine : 70 → 10, 10, 8', () => {
  assert.deepEqual(rowsOf('Lat machine : 70 → 10, 10, 8'),
    [{ ex: 'lat-machine', perSide: false, load: 70, reps: [10, 10, 8], level: 'ok' }]);
});

test('Smith squat: 2×30 → 8, 8, 7  (plates per side)', () => {
  assert.deepEqual(rowsOf('Smith squat: 2×30 → 8, 8, 7'),
    [{ ex: 'smith-squat', perSide: true, load: 30, reps: [8, 8, 7], level: 'ok' }]);
});

test('Hex bar 2x20 6 6 6', () => {
  assert.deepEqual(rowsOf('Hex bar 2x20 6 6 6'),
    [{ ex: 'hex-bar-deadlift', perSide: true, load: 20, reps: [6, 6, 6], level: 'ok' }]);
});

test('Incline bench press 26kg 3x10  (sets × reps)', () => {
  assert.deepEqual(rowsOf('Incline bench press 26kg 3x10'),
    [{ ex: 'incline-bench-press', perSide: false, load: 26, reps: [10, 10, 10], level: 'ok' }]);
});

test('Brachi 22,5 : 12 10 9  (decimal comma)', () => {
  assert.deepEqual(rowsOf('Brachi 22,5 : 12 10 9'),
    [{ ex: 'brachi-hammer', perSide: false, load: 22.5, reps: [12, 10, 9], level: 'ok' }]);
});

test('Pec deck (fly) : 15 → 12,12,12  (commas between reps, not reverse pec deck)', () => {
  assert.deepEqual(rowsOf('Pec deck (fly) : 15 → 12,12,12'),
    [{ ex: 'pec-deck-fly', perSide: false, load: 15, reps: [12, 12, 12], level: 'ok' }]);
});

test('Triceps extension cable 15 x 12 / 11 / 10  (load × reps list)', () => {
  assert.deepEqual(rowsOf('Triceps extension cable 15 x 12 / 11 / 10'),
    [{ ex: 'triceps-extension-cable', perSide: false, load: 15, reps: [12, 11, 10], level: 'ok' }]);
});

test('whole pasted note, with blank lines', () => {
  const text = `Lat machine : 70 → 10, 10, 8
Smith squat: 2×30 → 8, 8, 7

Hex bar 2x20 6 6 6
Incline bench press 26kg 3x10
Brachi 22,5 : 12 10 9
Pec deck (fly) : 15 → 12,12,12
Triceps extension cable 15 x 12 / 11 / 10`;
  const { rows, skipped } = parseWorkoutText(text, LIB, { refDate: REF });
  assert.equal(rows.length, 7);
  assert.equal(skipped.length, 0);
  assert.ok(rows.every((r) => r.level === 'ok'), rows.filter((r) => r.level !== 'ok').map((r) => r.raw).join('\n'));
});

/* ---------- Variants and robustness ---------- */

const CASES = [
  // [line, expected exercise, perSide, load, reps]
  ['lat machine 70 10 10 8', 'lat-machine', false, 70, [10, 10, 8]],
  ['Lat machine: 70kg → 10/10/8', 'lat-machine', false, 70, [10, 10, 8]],
  ['Lat machine - 70 - 10 10 8', 'lat-machine', false, 70, [10, 10, 8]],
  ['- Lat machine 70 -> 10-10-8', 'lat-machine', false, 70, [10, 10, 8]],
  ['• Brachi 22.5 : 12 10 9', 'brachi-hammer', false, 22.5, [12, 10, 9]],
  ['Brachi 22,5kg 12,10,9', 'brachi-hammer', false, 22.5, [12, 10, 9]],
  ['Smith squat 2x30 3x8', 'smith-squat', true, 30, [8, 8, 8]],
  ['Smith squat 2 x 32,5 → 8 7 6', 'smith-squat', true, 32.5, [8, 7, 6]],
  ['squat smith 30/side 8 8 7', 'smith-squat', true, 30, [8, 8, 7]],
  ['Smith squat 30 par côté : 8 8 7', 'smith-squat', true, 30, [8, 8, 7]],
  ['Smith squat 30 → 8 8 7', 'smith-squat', true, 30, [8, 8, 7]],          // plain number = per side for per-side lifts
  ['Trap bar 2×20 → 6/6/6', 'hex-bar-deadlift', true, 20, [6, 6, 6]],
  ['Incline bench press 26 kg 3 x 10', 'incline-bench-press', false, 26, [10, 10, 10]],
  ['Développé incliné 26kg 3 séries de 10', 'incline-bench-press', false, 26, [10, 10, 10]],
  ['Incline bench 3 sets of 10 @ 26', 'incline-bench-press', false, 26, [10, 10, 10]],
  ['Leg curl 3x12 à 40kg', 'prone-leg-curl', false, 40, [12, 12, 12]],
  ['Leg extension 10 10 8 @ 45', 'leg-extension', false, 45, [10, 10, 8]],
  ['Pec deck 15 → 12, 12, 12', 'pec-deck-fly', false, 15, [12, 12, 12]],
  ['Reverse pec deck 20 → 15 15 14', 'reverse-pec-deck', false, 20, [15, 15, 14]],
  ['Peck dek : 15 → 12 12 12', 'pec-deck-fly', false, 15, [12, 12, 12]],    // typos
  ['Tricpes extention cable 15x12/11/10', 'triceps-extension-cable', false, 15, [12, 11, 10]],
  ['Triceps pushdown 25 x 12, 12, 10', 'triceps-pushdown', false, 25, [12, 12, 10]],
  ['Lateral raise 7,5 → 15 15 13', 'cable-lateral-raise', false, 7.5, [15, 15, 13]],
  ['Élévations latérales 7.5kg 3x15', 'cable-lateral-raise', false, 7.5, [15, 15, 15]],
  ['Tirage horizontal 55 : 12 11 10', 'low-row-machine', false, 55, [12, 11, 10]],
  ['Adducteurs 60 12 12 12 (easy)', 'adductor', false, 60, [12, 12, 12]],
  ['Abdos machine 40kg 15 15 12 RPE 8', 'total-abs-machine', false, 40, [15, 15, 12]],
  ['Chest press 50*10, 10, 9', 'chest-press-machine', false, 50, [10, 10, 9]],
  ['EZ bar curl 3x10x25', 'ez-bar-curl', false, 25, [10, 10, 10]],
];

for (const [line, ex, perSide, load, reps] of CASES) {
  test(`variant: ${line}`, () => {
    const rows = rowsOf(line);
    assert.equal(rows.length, 1, JSON.stringify(rows));
    assert.deepEqual(rows[0], { ex, perSide, load, reps, level: 'ok' });
  });
}

test('pyramid: one row per load', () => {
  assert.deepEqual(rowsOf('Lat machine 70x10, 75x8, 80x6').map((r) => [r.load, r.reps]),
    [[70, [10]], [75, [8]], [80, [6]]]);
  assert.deepEqual(rowsOf('Lat machine 70 → 10 10 / 65 → 8 8').map((r) => [r.load, r.reps]),
    [[70, [10, 10]], [65, [8, 8]]]);
});

test('exercise name on one line, numbers on the next', () => {
  const { rows } = parseWorkoutText('Lat machine\n70 → 10, 10, 8\n65 → 9', LIB, { refDate: REF });
  assert.deepEqual(rows.map((r) => [r.exerciseId, r.load, r.reps]),
    [['lat-machine', 70, [10, 10, 8]], ['lat-machine', 65, [9]]]);
});

test('reps only (no weight) → warning, not error', () => {
  const [r] = rowsOf('Leg extension 10, 10, 8');
  assert.equal(r.load, null);
  assert.deepEqual(r.reps, [10, 10, 8]);
  assert.equal(r.level, 'warn');
});

test('unknown exercise is flagged as new', () => {
  const { rows } = parseWorkoutText('Bulgarian split squat 12 → 10 10 8', LIB, { refDate: REF });
  assert.equal(rows[0].exerciseId, null);
  assert.equal(rows[0].level, 'warn');
  assert.equal(rows[0].nameText, 'Bulgarian split squat');
  assert.deepEqual(rows[0].reps, [10, 10, 8]);
});

test('unreadable lines are flagged or skipped', () => {
  const { rows, skipped } = parseWorkoutText('Séance push\nLat machine : 70\nblabla 12', LIB, { refDate: REF });
  assert.equal(skipped[0].reason.startsWith('no numbers'), true);  // heading
  const lat = rows.find((r) => r.exerciseId === 'lat-machine');
  assert.equal(lat.level, 'error');                                // weight but no reps
  assert.ok(lat.issues.includes('no reps found'));
});

test('date line sets the session date; rep lists are not dates', () => {
  let res = parseWorkoutText('Lundi 07/12\nLat machine 70 → 10 10 8', LIB, { refDate: REF });
  assert.equal(res.date, '2026-12-07');
  assert.equal(res.rows.length, 1);
  res = parseWorkoutText('2026-12-08\nBrachi 22,5 : 12 10 9', LIB, { refDate: REF });
  assert.equal(res.date, '2026-12-08');
  res = parseWorkoutText('Lat machine\n70 → 10/10/8', LIB, { refDate: REF });
  assert.equal(res.date, null);
  assert.deepEqual(res.rows[0].reps, [10, 10, 8]);
  assert.equal(detectDate('9 décembre', REF), '2026-12-09');
  assert.equal(detectDate('28/12', '2027-01-03'), '2026-12-28');   // year rollover
  assert.equal(detectDate('12/11/10', REF), null);
});

test('"2×20" on a lift not set up as per-side → converted with a warning', () => {
  const [r] = rowsOf('Incline bench press 2x20 → 10 10 8');
  assert.equal(r.perSide, false);
  assert.equal(r.load, 40);
  assert.equal(r.level, 'warn');
});

/* ---------- Fuzzy matching & small helpers ---------- */

test('fuzzy matching', () => {
  const m = (s) => matchExercise(s, LIB)?.exercise.id ?? null;
  assert.equal(m('lat machine'), 'lat-machine');
  assert.equal(m('Lat pulldown machine'), 'lat-machine');
  assert.equal(m('brachi'), 'brachi-hammer');
  assert.equal(m('hammer curl'), 'brachi-hammer');
  assert.equal(m('curl marteau'), 'brachi-hammer');
  assert.equal(m('hex bar'), 'hex-bar-deadlift');
  assert.equal(m('pec deck'), 'pec-deck-fly');
  assert.equal(m('reverse pec deck'), 'reverse-pec-deck');
  assert.equal(m('triceps seated ext'), 'triceps-seated-extension');
  assert.equal(m('rotary torso'), 'rotary-torso');
  assert.equal(m('biceps curl'), 'dumbbell-curl');
  assert.equal(m('Bulgarian split squat'), null);
  assert.equal(m('zzz'), null);
});

test('parseRepsText / parseNumber', () => {
  assert.deepEqual(parseRepsText('10, 10, 8'), [10, 10, 8]);
  assert.deepEqual(parseRepsText('10 10 8'), [10, 10, 8]);
  assert.deepEqual(parseRepsText('10/10/8'), [10, 10, 8]);
  assert.deepEqual(parseRepsText('3x10'), [10, 10, 10]);
  assert.deepEqual(parseRepsText(''), []);
  assert.equal(parseNumber('22,5'), 22.5);
  assert.equal(parseNumber(' 70 '), 70);
  assert.equal(parseNumber('abc'), null);
});
