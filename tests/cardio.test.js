// Cardio: derived numbers, validation, comparisons and the weekly load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCardio, cardioWarnings, cardioMissing, paceSecPerKm, speedKmh, swimLaps, pacePer100m,
  fmtPace, fmtDuration, easyRunTooHard, isHardRun, compareCardio, weeklyLoad, weeklyRunKm, startLocalOf, minutesOfDay,
} from '../js/cardio.js';
import { defaultState } from '../js/store.js';

const run = (o = {}) => normalizeCardio({
  type: 'run', startLocal: '2026-12-03T17:57', durationSec: 905, avgHr: 158, maxHr: 180, rpe: 7,
  ...o, run: { distanceKm: 3.03, sessionType: 'easy', ...(o.run || {}) },
});
const swim = (o = {}) => normalizeCardio({
  type: 'swim', startLocal: '2026-12-05T08:10', durationSec: 3555,
  ...o, swim: { distanceM: 1500, poolLengthM: 50, style: 'medley', strokes: 988, swolf: 147, ...(o.swim || {}) },
});

test('run pace and speed (the example from the spec)', () => {
  assert.equal(paceSecPerKm(905, 3.03), 299);
  assert.equal(speedKmh(905, 3.03), 12.05);
  const r = run();
  assert.equal(r.run.paceSecPerKm, 299);
  assert.equal(r.run.speedKmh, 12.05);
  assert.equal(fmtPace(299), '4:59');
  assert.equal(fmtDuration(905), '15:05');
  assert.equal(fmtDuration(3725), '1:02:05');
});

test('swim laps and pace per 100 m', () => {
  assert.equal(swimLaps(1500, 50), 30);
  assert.equal(swimLaps(1500, 25), 60);
  assert.equal(swimLaps(1010, 25), 40.4);
  assert.equal(pacePer100m(3555, 1500), 237);
  const s = swim();
  assert.equal(s.swim.laps, 30);
  assert.equal(s.swim.paceSecPer100m, 237);
  assert.equal(fmtPace(237), '3:57');
});

test('no distance or no duration -> no pace (null, never NaN or Infinity)', () => {
  const r = normalizeCardio({ type: 'run', startLocal: '2026-12-03T17:57', durationSec: 905, run: { distanceKm: '' } });
  assert.equal(r.run.paceSecPerKm, null);
  assert.equal(r.run.speedKmh, null);
  const s = normalizeCardio({ type: 'swim', startLocal: '2026-12-03T17:57', durationSec: null, swim: { distanceM: 1000, poolLengthM: 25 } });
  assert.equal(s.swim.paceSecPer100m, null);
  assert.equal(s.swim.laps, 40);
});

test('normalize: numbers as numbers, empty -> null, only the matching sub-object', () => {
  const r = normalizeCardio({
    type: 'run', startLocal: '2026-12-03T17:57:41', durationSec: '905', avgHr: '', maxHr: '180', calories: '0', rpe: 11, notes: '  ',
    run: { distanceKm: '3,034', sessionType: 'intervals', intervals: { reps: '4', repDistanceM: 500, restSec: 90 }, cadenceSpm: '' },
    swim: { distanceM: 100 }, golf: { holes: 18 },
  });
  assert.equal(r.startLocal, '2026-12-03T17:57');
  assert.equal(r.durationSec, 905);
  assert.equal(r.avgHr, null);
  assert.equal(r.maxHr, 180);
  assert.equal(r.calories, null);
  assert.equal(r.rpe, null, 'RPE outside 1–10 is dropped');
  assert.equal(r.notes, null);
  assert.equal(r.run.distanceKm, 3.03);
  assert.deepEqual(r.run.intervals, { reps: 4, repDistanceM: 500, repTimeSec: null, restSec: 90 });
  assert.equal(r.run.cadenceSpm, null);
  assert.equal(r.swim, null);
  assert.equal(r.golf, null);
  // Not intervals -> no interval details kept
  assert.equal(run({ run: { sessionType: 'easy', intervals: { reps: 4 } } }).run.intervals, null);
  for (const k of ['durationSec', 'avgHr', 'maxHr', 'calories', 'rpe']) assert.ok(r[k] === null || typeof r[k] === 'number', k);
  for (const [k, v] of Object.entries(r.run)) if (k !== 'sessionType') assert.notEqual(typeof v, 'string', k);
});

test('golf: holes 9/18, walked or cart, steps optional', () => {
  const g = normalizeCardio({ type: 'golf', startLocal: '2026-12-06T09:00', durationSec: 14400, golf: { holes: 18, walked: true, steps: '' } });
  assert.deepEqual(g.golf, { holes: 18, walked: true, steps: null });
  assert.equal(g.run, null);
  assert.equal(normalizeCardio({ type: 'golf', startLocal: '2026-12-06T09:00', golf: { holes: 12 } }).golf.holes, null);
});

test('bad type or start time throws', () => {
  assert.throws(() => normalizeCardio({ type: 'bike', startLocal: '2026-12-06T09:00' }));
  assert.throws(() => normalizeCardio({ type: 'run', startLocal: '6 Dec' }));
});

test('validation warns on impossible values but never blocks', () => {
  assert.deepEqual(cardioWarnings(run()), []);
  // 3.03 km in 6 min = 1:59 /km
  assert.match(cardioWarnings(run({ durationSec: 360 })).join(), /faster than 2:30/);
  // 3.03 km in 40 min = 13:12 /km
  assert.match(cardioWarnings(run({ durationSec: 2400 })).join(), /slower than 12:00/);
  // Exactly on the limits: no warning
  assert.deepEqual(cardioWarnings(run({ durationSec: 150, run: { distanceKm: 1 } })), []);
  assert.deepEqual(cardioWarnings(run({ durationSec: 720, run: { distanceKm: 1 } })), []);
  assert.match(cardioWarnings(run({ avgHr: 30 })).join(), /Avg HR 30 bpm is outside 40–220/);
  assert.match(cardioWarnings(run({ maxHr: 230 })).join(), /Max HR 230/);
  assert.match(cardioWarnings(run({ avgHr: 170, maxHr: 160 })).join(), /lower than avg/);
  assert.match(cardioWarnings(swim({ swim: { distanceM: 1010, poolLengthM: 25 } })).join(), /40.4 laps/);
  assert.deepEqual(cardioWarnings(swim()), []);
  assert.equal(cardioMissing(run()), null);
  assert.equal(cardioMissing(run({ durationSec: null })), 'Enter the duration');
});

test('easy-run check and hard runs', () => {
  assert.equal(easyRunTooHard(run({ avgHr: 158 })), true);
  assert.equal(easyRunTooHard(run({ avgHr: 150 })), false);
  assert.equal(easyRunTooHard(run({ avgHr: 165, run: { sessionType: 'tempo' } })), false);
  assert.equal(isHardRun(run({ run: { sessionType: 'tempo' } })), true);
  assert.equal(isHardRun(run({ run: { sessionType: 'intervals' } })), true);
  assert.equal(isHardRun(run({ rpe: 8 })), true);
  assert.equal(isHardRun(run({ rpe: 7 })), false);
});

test('start time helpers', () => {
  assert.equal(startLocalOf('2026-12-03', 17 * 60 + 57), '2026-12-03T17:57');
  assert.equal(minutesOfDay('2026-12-03T17:57'), 1077);
});

test('comparison with the last activity of the same type (direction + good/bad colour)', () => {
  const st = defaultState();
  const a = run({ id: 'a', startLocal: '2026-12-01T18:00', durationSec: 1500, avgHr: 160, run: { distanceKm: 5 } }); // 5:00 /km
  const b = run({ id: 'b', startLocal: '2026-12-03T18:00', durationSec: 1440, avgHr: 155, run: { distanceKm: 5 } }); // 4:48 /km
  const s = swim({ id: 's', startLocal: '2026-12-02T08:00' });
  st.cardio = [b, s, a];
  assert.equal(compareCardio(st, a).prev, null);
  const cmp = compareCardio(st, b);
  assert.equal(cmp.prev.id, 'a', 'the swim in between is ignored');
  const pace = cmp.rows.find((r) => r.label === 'Pace');
  assert.deepEqual([pace.dir, pace.good, pace.diff], ['down', true, '0:12']);
  const hr = cmp.rows.find((r) => r.label === 'Avg HR');
  assert.deepEqual([hr.dir, hr.good, hr.diff], ['down', true, '5']);
  const dist = cmp.rows.find((r) => r.label === 'Distance');
  assert.deepEqual([dist.dir, dist.good], ['same', null]);
});

test('weekly load: gym days + cardio per type, hard run the day before squats is flagged', () => {
  const st = defaultState();
  st.sessions = [
    { id: 'g1', date: '2026-12-08', createdAt: 1, entries: [{ exId: 'smith-squat', sets: [{ side: 30, r: 8 }] }] },
    { id: 'g2', date: '2026-12-10', createdAt: 2, entries: [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }] }] },
    { id: 'g3', date: '2026-12-12', createdAt: 3, entries: [{ exId: 'hex-bar-deadlift', sets: [{ side: 20, r: 6 }] }] },
  ];
  st.cardio = [
    run({ id: 'r0', startLocal: '2026-12-07T18:00', run: { sessionType: 'intervals' } }), // Mon, day before squats (Tue) -> flag
    run({ id: 'r1', startLocal: '2026-12-09T18:00', run: { sessionType: 'tempo' } }), // Wed, next day is lat only -> no flag
    run({ id: 'r2', startLocal: '2026-12-11T18:00', rpe: 9 }), // Fri easy but RPE 9, next day hex bar -> flag
    swim({ id: 's1', startLocal: '2026-12-13T08:00' }),
    run({ id: 'old', startLocal: '2026-11-30T18:00', run: { distanceKm: 10 } }), // previous week
  ];
  const wk = weeklyLoad(st, '2026-12-10');
  assert.equal(wk.from, '2026-12-07');
  assert.equal(wk.gymDays, 3);
  assert.equal(wk.cardioCount, 4);
  assert.equal(wk.byType.run.count, 3);
  assert.equal(wk.byType.run.km, 9.09);
  assert.equal(wk.byType.swim.m, 1500);
  assert.equal(wk.cardioMinutes, 15 * 3 + 59);
  assert.deepEqual(wk.hardRunFlags.map((f) => [f.run.id, f.session.id]), [['r0', 'g1'], ['r2', 'g3']]);
  // A hard run on Sunday flags Monday's squat session in the NEXT week
  st.sessions.push({ id: 'g4', date: '2026-12-14', createdAt: 4, entries: [{ exId: 'smith-squat', sets: [{ side: 30, r: 8 }] }] });
  st.cardio.push(run({ id: 'sun', startLocal: '2026-12-13T10:00', run: { sessionType: 'tempo' } }));
  assert.deepEqual(weeklyLoad(st, '2026-12-14').hardRunFlags.map((f) => f.run.id), ['sun']);
  const km = weeklyRunKm(st, '2026-12-10', 3);
  assert.deepEqual(km.map((w) => w.km), [0, 10, 12.12], 'includes the Sunday tempo run added above');
});
