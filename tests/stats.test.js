// Analytics tests: loads, PRs, progression advice, weekly check, body weight rule, report text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../js/store.js';
import {
  setLoad, e1rm, findPRs, progressionAdvice, historyBefore, weeklyCheck, bodyweightAnalysis, compareVolume,
} from '../js/stats.js';
import { buildReport, reportText } from '../js/report.js';
import { addDays } from '../js/util.js';

const st = defaultState();
const ex = (id) => st.exercises.find((e) => e.id === id);
const S = (date, entries, createdAt = 0) => ({ id: date + createdAt, date, createdAt, entries });

test('per-side load = 2 × plates + bar', () => {
  assert.equal(setLoad({ side: 30, r: 8 }, ex('smith-squat')), 75);      // bar 15
  assert.equal(setLoad({ side: 20, r: 6 }, ex('hex-bar-deadlift')), 60); // bar 20
  assert.equal(setLoad({ w: 70, r: 10 }, ex('lat-machine')), 70);
  assert.equal(Math.round(e1rm(70, 10) * 10) / 10, 93.3);                // Epley
});

test('double progression advice', () => {
  const lat = ex('lat-machine');      // 8–12
  const squat = ex('smith-squat');    // 5–8
  const hex = ex('hex-bar-deadlift');
  const brachi = ex('brachi-hammer');  // dumbbell
  const s = st.settings;
  assert.match(progressionAdvice({ sets: [{ w: 70, r: 12 }, { w: 70, r: 12 }, { w: 70, r: 12 }] }, lat, [], s).text, /\+2\.5 kg → 72\.5 kg/);
  assert.match(progressionAdvice({ sets: [{ side: 30, r: 8 }, { side: 30, r: 8 }] }, squat, [], s).text, /\+2\.5 kg per side → 2×32\.5 \(80 kg\)/);
  assert.match(progressionAdvice({ sets: [{ side: 20, r: 8 }, { side: 20, r: 8 }] }, hex, [], s).text, /\+5 kg per side → 2×25/);
  assert.match(progressionAdvice({ sets: [{ side: 45, r: 8 }, { side: 45, r: 8 }] }, hex, [], s).text, /\+2\.5 kg per side/);
  assert.match(progressionAdvice({ sets: [{ w: 22.5, r: 12 }, { w: 22.5, r: 12 }] }, brachi, [], s).text, /next dumbbell up → 25 kg/);
  assert.equal(progressionAdvice({ sets: [{ w: 70, r: 12 }, { w: 70, r: 11 }] }, lat, [], s).kind, 'add-reps');
  // below range twice in a row -> drop 10 %
  const prev = [{ session: S('2026-12-01', []), entry: { sets: [{ w: 80, r: 6 }, { w: 80, r: 6 }] } }];
  const adv = progressionAdvice({ sets: [{ w: 80, r: 7 }, { w: 80, r: 6 }] }, lat, prev, s);
  assert.equal(adv.kind, 'drop');
  assert.match(adv.text, /72\.5 kg/);
  // below range only once -> add reps
  assert.equal(progressionAdvice({ sets: [{ w: 80, r: 7 }, { w: 80, r: 6 }] }, lat, [], s).kind, 'add-reps');
});

test('PRs and volume comparison', () => {
  const state = { ...st, sessions: [
    S('2026-12-01', [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 9 }] }]),
    S('2026-12-04', [{ exId: 'lat-machine', sets: [{ w: 70, r: 11 }, { w: 75, r: 8 }] }]),
  ] };
  const cur = state.sessions[1];
  const prior = historyBefore(state, 'lat-machine', cur);
  assert.equal(prior.length, 1);
  const prs = findPRs(cur.entries[0], ex('lat-machine'), prior);
  assert.equal(prs.firstTime, false);
  assert.ok(prs.list.some((p) => p.startsWith('Heaviest weight: 75')));
  assert.ok(prs.list.some((p) => p.startsWith('Most reps at 70 kg: 11')));
  assert.ok(prs.list.some((p) => p.startsWith('Est. 1RM')));
  const cmp = compareVolume(cur.entries[0], ex('lat-machine'), prior);
  assert.equal(cmp.trend, 'up'); // 1370 vs 1330
  assert.equal(findPRs(state.sessions[0].entries[0], ex('lat-machine'), []).firstTime, true);
});

test('weekly check: sessions, sets per group, legs warning', () => {
  const state = { ...st, sessions: [
    S('2026-12-07', [{ exId: 'smith-squat', sets: [{ side: 30, r: 8 }, { side: 30, r: 8 }, { side: 30, r: 7 }] },
                     { exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 8 }] }]),
    S('2026-12-09', [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 8 }] },
                     { exId: 'low-row-machine', sets: [{ w: 55, r: 12 }, { w: 55, r: 11 }, { w: 55, r: 10 }] }]),
    S('2026-12-14', [{ exId: 'leg-extension', sets: [{ w: 40, r: 12 }] }]), // next week
  ] };
  const w = weeklyCheck(state, '2026-12-09');
  assert.equal(w.from, '2026-12-07');
  assert.equal(w.sessions, 2);
  assert.equal(w.sessionsStatus, 'low');
  assert.equal(w.groups.find((g) => g.group === 'Back').sets, 9);
  assert.equal(w.groups.find((g) => g.group === 'Back').status, 'ok');
  assert.equal(w.groups.find((g) => g.group === 'Legs').sets, 3);
  assert.equal(w.legDays, 1);
  assert.equal(w.legWarning, true);
});

test('body weight: averages, calorie rule, stuck scale', () => {
  const today = '2026-12-21';
  const mk = (start, kgs) => kgs.map((kg, i) => ({ date: addDays(start, i), kg }));
  // three weeks, each ~0.3 kg higher than the previous
  let bw = [...mk('2026-12-01', [70, 70, 70.1, 70, 70.1, 70, 70]),
            ...mk('2026-12-08', [70.3, 70.4, 70.3, 70.3, 70.4, 70.3, 70.3]),
            ...mk('2026-12-15', [70.7, 70.6, 70.7, 70.6, 70.7, 70.6, 70.7])];
  let a = bodyweightAnalysis(bw, today);
  assert.equal(a.n7, 7);
  assert.ok(a.change > 0.2);
  assert.equal(a.rule.kind, 'cut');
  assert.match(a.rule.text, /cut 150 kcal/);
  assert.equal(a.stuck, null);
  // losing weight
  bw = bw.map((e) => ({ ...e, kg: 141 - e.kg }));
  assert.equal(bodyweightAnalysis(bw, today).rule.kind, 'add');
  // not enough data
  assert.equal(bodyweightAnalysis(mk('2026-12-15', [71, 71.2]), today).rule.kind, 'none');
  // same reading 3 days in a row
  a = bodyweightAnalysis(mk('2026-12-17', [71.2, 71.4, 71.4, 71.4, 71.1]), today);
  assert.deepEqual(a.stuck, { kg: 71.4, from: '2026-12-18', to: '2026-12-20', days: 3 });
});

test('report text contains the key sections', () => {
  const state = { ...st, sessions: [
    S('2026-12-02', [{ exId: 'lat-machine', sets: [{ w: 70, r: 10 }, { w: 70, r: 10 }, { w: 70, r: 8 }] }]),
    S('2026-12-09', [{ exId: 'lat-machine', sets: [{ w: 70, r: 12 }, { w: 70, r: 12 }, { w: 70, r: 12 }] },
                     { exId: 'smith-squat', sets: [{ side: 30, r: 8 }, { side: 30, r: 8 }, { side: 30, r: 7 }] }]),
  ] };
  const txt = reportText(buildReport(state, state.sessions[1]), state);
  assert.match(txt, /GYM SESSION/);
  assert.match(txt, /Lat machine \[8–12\] — 70 kg × 12, 12, 12/);
  assert.match(txt, /Volume 2520 kg ↑ \+29% vs/);
  assert.match(txt, /Smith squat \(per side\) \[5–8\] — 2×30 \(75 kg\) × 8, 8, 7/);
  assert.match(txt, /Next: Add weight next time: \+2\.5 kg → 72\.5 kg/);
  assert.match(txt, /Legs trained 1× this week/);
});
