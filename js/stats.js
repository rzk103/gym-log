/**
 * Training analytics: loads, volume, PRs, double-progression advice, weekly check,
 * and the body-weight calorie rule. Pure functions over the state object (no DOM).
 */

import { MAJOR_GROUPS, kindOf, holdRange, isMobility } from './library.js';
import { addDays, daysBetween, weekStart, roundTo, fmtNum } from './util.js';

/* ------------------------------------------------------------------ */
/* Exercise types                                                      */
/* ------------------------------------------------------------------ */
// weight_reps:     { w, r } / { side, r }      (see library.js KINDS)
// bodyweight_reps: { w: added kg, r }          w > 0 belt / vest, w < 0 assisted (machine, band)
// timed:           { t: seconds, w: added kg }

/** "0:45", "1:05". */
export function fmtHold(sec) {
  const s = Math.round(sec || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Added weight in words: "BW", "BW +10 kg", "Assisted 20 kg" (kg left out with unit = false). */
export function fmtAdded(w, unit = true) {
  const kg = unit ? ' kg' : '';
  if (w > 0) return `BW +${fmtNum(w, 2)}${kg}`;
  if (w < 0) return `Assisted ${fmtNum(-w, 2)}${kg}`;
  return 'BW';
}

/** Body weight to use for a date: the latest weigh-in on or before it, else the first one after, else the profile. */
export function bodyWeightOn(state, date) {
  const list = [...(state?.bodyweights || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const before = list.filter((b) => !date || b.date <= date).pop();
  return Number(before?.kg ?? list[0]?.kg ?? state?.profile?.weightKg ?? 0) || 0;
}

/** Seconds a set counts for time under tension (both sides for "each side" holds). */
const tutOf = (set, ex) => (set.t || 0) * (ex?.eachSide ? 2 : 1);

/* ------------------------------------------------------------------ */
/* Loads                                                               */
/* ------------------------------------------------------------------ */

/**
 * Total kg moved in one set (per-side sets: 2 × plates + bar).
 * Bodyweight sets: body weight + added kg (bw = body weight, 0 if unknown).
 */
export function setLoad(set, ex, bw = 0) {
  if (kindOf(ex) !== 'weight_reps') return bw + (set.w || 0);
  if (set.side != null) return 2 * set.side + (ex?.bar || 0);
  return set.w || 0;
}

/** Display a set's load: "2×30 (75 kg)" or "70 kg" or "BW" / "BW +10 kg" / "Assisted 20 kg". */
export function fmtLoad(set, ex) {
  if (kindOf(ex) !== 'weight_reps') return fmtAdded(set.w);
  if (set.side != null) return `2×${fmtNum(set.side, 2)} (${fmtNum(setLoad(set, ex))} kg)`;
  return set.w ? `${fmtNum(set.w, 2)} kg` : 'BW';
}

/** Epley estimated 1RM. */
export function e1rm(load, reps) {
  return load > 0 && reps > 0 ? load * (1 + reps / 30) : 0;
}

/**
 * Group consecutive sets with the same load: "70 kg × 10, 10, 8"
 * @returns [{ set (first of group), load, reps:[...] }]
 */
export function groupSets(entry, ex) {
  const out = [];
  const timed = kindOf(ex) === 'timed';
  for (const s of entry.sets) {
    const last = out[out.length - 1];
    const sameLoad = last && (s.side != null
      ? last.set.side === s.side
      : last.set.side == null && (last.set.w || 0) === (s.w || 0));
    const v = timed ? s.t : s.r;
    if (sameLoad) last.reps.push(v);
    else out.push({ set: s, load: setLoad(s, ex), reps: [v] });
  }
  return out;
}

/** "2×30 (75 kg) × 8, 8, 7 · 65 kg × 6" · "BW × 8, 7 · BW +5 kg × 6" · "0:45, 0:40 each side" · "+10 kg: 0:45" */
export function fmtEntrySets(entry, ex) {
  if (kindOf(ex) === 'timed') {
    const side = ex?.eachSide ? ' each side' : '';
    return groupSets(entry, ex).map((g) => `${g.set.w ? `${fmtAdded(g.set.w)}: ` : ''}${g.reps.map(fmtHold).join(', ')}${side}`).join(' · ');
  }
  return groupSets(entry, ex).map((g) => `${fmtLoad(g.set, ex)} × ${g.reps.join(', ')}`).join(' · ');
}

/**
 * Summary numbers for one exercise entry.
 *   volume: kg × reps (bodyweight sets: (body weight + added) × reps, bw = body weight; timed: 0)
 *   tut: seconds under tension (timed sets; both sides for "each side")
 *   topLoad: heaviest kg (bodyweight / timed: most added kg, negative = assisted)
 */
export function entryStats(entry, ex, bw = 0) {
  const kind = kindOf(ex);
  let volume = 0, topLoad = -Infinity, bestE1rm = 0, reps = 0, tut = 0, bestHold = 0, bestReps = 0;
  for (const s of entry.sets) {
    if (kind === 'timed') {
      tut += tutOf(s, ex);
      bestHold = Math.max(bestHold, s.t || 0);
      topLoad = Math.max(topLoad, s.w || 0);
      continue;
    }
    reps += s.r;
    bestReps = Math.max(bestReps, s.r);
    if (kind === 'bodyweight_reps') {
      volume += Math.max(0, bw + (s.w || 0)) * s.r;
      topLoad = Math.max(topLoad, s.w || 0);
      continue;
    }
    const load = setLoad(s, ex);
    volume += load > 0 ? load * s.r : s.r;
    topLoad = Math.max(topLoad, load);
    bestE1rm = Math.max(bestE1rm, e1rm(load, s.r));
  }
  if (topLoad === -Infinity) topLoad = 0;
  // Stretches and drills are not strength work: no volume, no estimated 1RM.
  if (isMobility(ex)) { volume = 0; bestE1rm = 0; }
  return { kind, volume, topLoad, bestE1rm, reps, tut, bestHold, bestReps, sets: entry.sets.length };
}

/**
 * Best set of an entry: highest estimated 1RM; bodyweight: most reps, ties -> most added kg;
 * timed: longest hold, ties -> most added kg.
 */
export function bestSet(entry, ex) {
  const kind = kindOf(ex);
  let best = null, score = -Infinity;
  for (const s of entry.sets) {
    let sc;
    if (kind === 'timed') sc = (s.t || 0) * 1000 + (s.w || 0);
    else if (kind === 'bodyweight_reps') sc = s.r * 1000 + (s.w || 0);
    else { const load = setLoad(s, ex); sc = load > 0 ? e1rm(load, s.r) : s.r / 1000; }
    if (sc > score) { score = sc; best = s; }
  }
  return best;
}

/** Compact set label: "70 × 10", "2 × 30 × 8", "BW × 12", "BW +10 × 6", "Assisted 20 × 8", "0:45", "+10 kg · 0:45". */
export function fmtSetShort(set, ex) {
  const kind = ex ? kindOf(ex) : set.t != null ? 'timed' : 'weight_reps';
  if (kind === 'timed') return `${set.w ? `${fmtAdded(set.w)} · ` : ''}${fmtHold(set.t)}${ex?.eachSide ? ' /side' : ''}`;
  if (kind === 'bodyweight_reps') return `${fmtAdded(set.w, false)} × ${set.r}`;
  if (set.side != null) return `2 × ${fmtNum(set.side, 2)} × ${set.r}`;
  return set.w ? `${fmtNum(set.w, 2)} × ${set.r}` : `BW × ${set.r}`;
}

/* ------------------------------------------------------------------ */
/* History lookup                                                      */
/* ------------------------------------------------------------------ */

/** Chronological order: by date, then by creation time. */
export function compareSessions(a, b) {
  return a.date === b.date ? (a.createdAt || 0) - (b.createdAt || 0) : (a.date < b.date ? -1 : 1);
}

export function sortedSessions(state) {
  return [...state.sessions].sort(compareSessions);
}

/** All {session, entry} for an exercise, oldest first (merging duplicates within a session). */
export function exerciseHistory(state, exId) {
  const out = [];
  for (const session of sortedSessions(state)) {
    const sets = session.entries.filter((e) => e.exId === exId).flatMap((e) => e.sets);
    if (sets.length) out.push({ session, entry: { exId, sets } });
  }
  return out;
}

/** History strictly before a given session. */
export function historyBefore(state, exId, session) {
  return exerciseHistory(state, exId).filter((h) => compareSessions(h.session, session) < 0 && h.session.id !== session.id);
}

/* ------------------------------------------------------------------ */
/* Personal records                                                    */
/* ------------------------------------------------------------------ */

/**
 * New PRs in this entry compared with everything logged before it.
 * @returns { firstTime, list: [string] }
 */
export function findPRs(entry, ex, prior) {
  if (!prior.length) return { firstTime: true, list: [] };
  if (isMobility(ex)) return { firstTime: false, list: [] }; // no records for stretches and drills
  const kind = kindOf(ex);
  if (kind !== 'weight_reps') return { firstTime: false, list: typedPRs(entry, ex, prior, kind) };
  const list = [];
  const cur = entryStats(entry, ex);
  let prevTop = 0, prevE1rm = 0;
  const prevRepsAt = new Map(); // load -> best reps
  for (const { entry: p } of prior) {
    const st = entryStats(p, ex);
    prevTop = Math.max(prevTop, st.topLoad);
    prevE1rm = Math.max(prevE1rm, st.bestE1rm);
    for (const s of p.sets) {
      const k = setLoad(s, ex).toFixed(2);
      prevRepsAt.set(k, Math.max(prevRepsAt.get(k) || 0, s.r));
    }
  }
  if (cur.topLoad > prevTop && cur.topLoad > 0) {
    list.push(`Heaviest weight: ${fmtNum(cur.topLoad)} kg (was ${fmtNum(prevTop)})`);
  }
  const bestAt = new Map();
  for (const s of entry.sets) {
    const k = setLoad(s, ex).toFixed(2);
    bestAt.set(k, Math.max(bestAt.get(k) || 0, s.r));
  }
  for (const [k, r] of bestAt) {
    const prev = prevRepsAt.get(k);
    if (prev != null && r > prev) {
      list.push(+k > 0 ? `Most reps at ${fmtNum(+k)} kg: ${r} (was ${prev})` : `Most reps: ${r} (was ${prev})`);
    }
  }
  if (cur.bestE1rm > prevE1rm + 0.05 && prevE1rm > 0) {
    list.push(`Est. 1RM: ${fmtNum(cur.bestE1rm)} kg (was ${fmtNum(prevE1rm)})`);
  }
  return { firstTime: false, list };
}

/** Bodyweight: most reps and most added weight (less assistance counts). Timed: longest hold. */
function typedPRs(entry, ex, prior, kind) {
  const list = [];
  const prevSets = prior.flatMap((p) => p.entry.sets);
  if (kind === 'timed') {
    const cur = Math.max(...entry.sets.map((s) => s.t || 0));
    const prev = Math.max(...prevSets.map((s) => s.t || 0));
    if (cur > prev) list.push(`Longest hold: ${fmtHold(cur)}${ex?.eachSide ? ' per side' : ''} (was ${fmtHold(prev)})`);
    const curW = Math.max(...entry.sets.map((s) => s.w || 0));
    const prevW = Math.max(...prevSets.map((s) => s.w || 0));
    if (curW > prevW && curW > 0) list.push(`Most added weight: +${fmtNum(curW, 2)} kg (was ${prevW > 0 ? `+${fmtNum(prevW, 2)} kg` : 'none'})`);
    return list;
  }
  const curR = Math.max(...entry.sets.map((s) => s.r));
  const prevR = Math.max(...prevSets.map((s) => s.r));
  if (curR > prevR) list.push(`Most reps: ${curR} (was ${prevR})`);
  const curW = Math.max(...entry.sets.map((s) => s.w || 0));
  const prevW = Math.max(...prevSets.map((s) => s.w || 0));
  if (curW > prevW) {
    list.push(curW > 0
      ? `Most added weight: +${fmtNum(curW, 2)} kg (was ${prevW > 0 ? `+${fmtNum(prevW, 2)} kg` : prevW < 0 ? `assisted ${fmtNum(-prevW, 2)} kg` : 'bodyweight'})`
      : `Least assistance: ${curW < 0 ? `${fmtNum(-curW, 2)} kg` : 'none'} (was ${fmtNum(-prevW, 2)} kg)`);
  }
  return list;
}

/* ------------------------------------------------------------------ */
/* Double progression advice                                           */
/* ------------------------------------------------------------------ */

/** Sets done at the heaviest load of the entry (the "working sets"). */
function workingSets(entry, ex) {
  const top = Math.max(...entry.sets.map((s) => setLoad(s, ex)));
  return entry.sets.filter((s) => setLoad(s, ex) === top);
}

/** Session counts as "below range" when most working sets are under the bottom of the range. */
export function belowRange(entry, ex) {
  const ws = workingSets(entry, ex);
  return ws.filter((s) => s.r < ex.repMin).length > ws.length / 2;
}

/**
 * Double progression:
 *  - every working set at the top of the range  -> add weight
 *  - below the bottom of the range 2 sessions in a row -> drop 10 %
 *  - otherwise -> add reps at the same weight
 * @returns { kind: 'add-weight'|'drop'|'add-reps', text }
 */
export function progressionAdvice(entry, ex, prior, settings) {
  if (isMobility(ex)) return { kind: 'mobility', short: '', text: 'Mobility: hold or repeat as prescribed' };
  const kind = kindOf(ex);
  if (kind === 'timed') return holdAdvice(entry, ex, prior);
  if (kind === 'bodyweight_reps') return bodyweightAdvice(entry, ex, prior);
  const ws = workingSets(entry, ex);
  const top = ws[0];
  const isSide = top.side != null;
  const loadTxt = isSide ? `2×${fmtNum(top.side, 2)}` : (top.w ? `${fmtNum(top.w, 2)} kg` : 'bodyweight');
  const range = `${ex.repMin}–${ex.repMax}`;

  if (ws.every((s) => s.r >= ex.repMax)) {
    if (isSide) {
      const inc = ex.equip === 'hexbar' ? (top.side < 40 ? 5 : 2.5) : (settings?.sideStep || 2.5);
      const next = top.side + inc;
      return { kind: 'add-weight', short: `Add ${fmtNum(inc)} kg / side`, text: `Add weight next time: +${fmtNum(inc)} kg per side → 2×${fmtNum(next, 2)} (${fmtNum(2 * next + (ex.bar || 0))} kg)` };
    }
    if (!top.w) return { kind: 'add-weight', short: 'Add load', text: 'Top of the range on every set: add load (or a harder variation) next time' };
    if (ex.equip === 'dumbbell') {
      const next = top.w + (settings?.dumbbellStep || 2.5);
      return { kind: 'add-weight', short: `Next dumbbell (${fmtNum(next, 2)} kg)`, text: `Add weight next time: next dumbbell up → ${fmtNum(next, 2)} kg` };
    }
    const inc = settings?.weightStep || 2.5;
    return { kind: 'add-weight', short: `Add ${fmtNum(inc)} kg`, text: `Add weight next time: +${fmtNum(inc)} kg → ${fmtNum(top.w + inc, 2)} kg` };
  }

  const prev = prior[prior.length - 1];
  if (belowRange(entry, ex) && prev && belowRange(prev.entry, ex)) {
    const txt = isSide
      ? `2×${fmtNum(roundTo(top.side * 0.9, 1.25), 2)}`
      : top.w ? `${fmtNum(roundTo(top.w * 0.9, ex.equip === 'dumbbell' ? (settings?.dumbbellStep || 2.5) : 2.5), 2)} kg` : 'an easier variation';
    return { kind: 'drop', short: 'Drop 10 %', text: `Below ${ex.repMin} reps two sessions in a row: drop 10 % → ${txt}, build back up` };
  }

  const low = Math.min(...ws.map((s) => s.r));
  const goal = low < ex.repMin ? `get every set to at least ${ex.repMin}` : `push towards ${ex.repMax} on every set`;
  return { kind: 'add-reps', short: 'Add reps', text: `Add reps: stay at ${loadTxt}, ${goal} (range ${range})` };
}

/** Bodyweight steps: +2.5 kg added, or 5 kg less assistance. */
export const BW_ADD_STEP = 2.5;
export const BW_ASSIST_STEP = 5;

/**
 * Bodyweight × reps (target range, default 5–12):
 *  - every set at the top -> add 2.5 kg (or reduce assistance by 5 kg when assisted)
 *  - below the bottom two sessions in a row -> 2.5 kg less added / 5 kg more assistance
 *  - otherwise -> add reps
 */
function bodyweightAdvice(entry, ex, prior) {
  const top = Math.max(...entry.sets.map((s) => s.w || 0));
  const ws = entry.sets.filter((s) => (s.w || 0) === top);
  const range = `${ex.repMin}–${ex.repMax}`;
  const at = fmtAdded(top);
  if (ws.every((s) => s.r >= ex.repMax)) {
    if (top < 0) {
      const next = Math.min(0, top + BW_ASSIST_STEP);
      return { kind: 'add-weight', short: `Reduce assistance by ${fmtNum(Math.min(BW_ASSIST_STEP, -top))} kg`,
        text: `Every set reached ${ex.repMax}: reduce assistance by ${fmtNum(Math.min(BW_ASSIST_STEP, -top))} kg → ${next < 0 ? `assisted ${fmtNum(-next, 2)} kg` : 'bodyweight only'}` };
    }
    return { kind: 'add-weight', short: `Add ${fmtNum(BW_ADD_STEP)} kg`,
      text: `Every set reached ${ex.repMax}: add ${fmtNum(BW_ADD_STEP)} kg (belt or vest) → BW +${fmtNum(top + BW_ADD_STEP, 2)} kg` };
  }
  const below = (e) => {
    const t = Math.max(...e.sets.map((s) => s.w || 0));
    const w = e.sets.filter((s) => (s.w || 0) === t);
    return w.filter((s) => s.r < ex.repMin).length > w.length / 2;
  };
  const prev = prior[prior.length - 1];
  if (below(entry) && prev && below(prev.entry)) {
    return top > 0
      ? { kind: 'drop', short: `Drop ${fmtNum(BW_ADD_STEP)} kg`, text: `Below ${ex.repMin} reps two sessions in a row: take off ${fmtNum(BW_ADD_STEP)} kg → ${fmtAdded(Math.max(0, top - BW_ADD_STEP))}, build back up` }
      : { kind: 'drop', short: `Add ${BW_ASSIST_STEP} kg assistance`, text: `Below ${ex.repMin} reps two sessions in a row: use ${BW_ASSIST_STEP} kg more assistance (assisted ${fmtNum(BW_ASSIST_STEP - top, 2)} kg) or an easier variation, build back up` };
  }
  const low = Math.min(...ws.map((s) => s.r));
  const goal = low < ex.repMin ? `get every set to at least ${ex.repMin}` : `push towards ${ex.repMax} on every set`;
  return { kind: 'add-reps', short: 'Add reps', text: `Add reps: stay at ${at}, ${goal} (range ${range})` };
}

/** Extra time per step for holds. */
export const HOLD_STEP = 10;

/**
 * Timed holds (target, default 0:30–1:00):
 *  - every hold at the top -> add 10 s, or add weight / a harder variation
 *  - below the bottom two sessions in a row -> easier variation
 *  - otherwise -> hold longer
 */
function holdAdvice(entry, ex, prior) {
  const [lo, hi] = holdRange(ex);
  const side = ex.eachSide ? ' per side' : '';
  const ts = entry.sets.map((s) => s.t || 0);
  if (ts.every((t) => t >= hi)) {
    const longest = Math.max(...ts);
    return { kind: 'add-weight', short: `Add ${HOLD_STEP} s`,
      text: `Every hold reached ${fmtHold(hi)}${side}: add ${HOLD_STEP} s (→ ${fmtHold(longest + HOLD_STEP)}), or add weight / a harder variation and start again at ${fmtHold(lo)}` };
  }
  const below = (e) => e.sets.filter((s) => (s.t || 0) < lo).length > e.sets.length / 2;
  const prev = prior[prior.length - 1];
  if (below(entry) && prev && below(prev.entry)) {
    return { kind: 'drop', short: 'Easier variation', text: `Under ${fmtHold(lo)} two sessions in a row: use an easier variation (or less weight), build back up to ${fmtHold(hi)}` };
  }
  const goal = Math.min(...ts) < lo ? `get every hold to at least ${fmtHold(lo)}` : `push towards ${fmtHold(hi)} on every hold`;
  return { kind: 'add-reps', short: 'Hold longer', text: `Hold longer: ${goal}${side} (target ${fmtHold(lo)}–${fmtHold(hi)})` };
}

/* ------------------------------------------------------------------ */
/* Volume comparison                                                   */
/* ------------------------------------------------------------------ */

/**
 * Compare with the previous session of the exercise. ±1 % counts as "same".
 * Volume for lifts (bodyweight lifts use the body weight of each day, from `state`);
 * time under tension for timed holds (metric: 'tut').
 */
export function compareVolume(entry, ex, prior, state = null, date = null) {
  const prev = prior[prior.length - 1];
  if (!prev || isMobility(ex)) return null;
  const timed = kindOf(ex) === 'timed';
  const key = timed ? 'tut' : 'volume';
  const a = entryStats(entry, ex, bodyWeightOn(state, date))[key];
  const b = entryStats(prev.entry, ex, bodyWeightOn(state, prev.session.date))[key];
  const pct = b ? ((a - b) / b) * 100 : 0;
  return { metric: key, prevDate: prev.session.date, prevVolume: b, pct, trend: pct > 1 ? 'up' : pct < -1 ? 'down' : 'same', prevSets: fmtEntrySets(prev.entry, ex) };
}

/* ------------------------------------------------------------------ */
/* Sets per muscle group & weekly check                                */
/* ------------------------------------------------------------------ */

/** Sets that count as strength work: not timed holds, not mobility drills. */
export const countsForStrength = (ex) => !isMobility(ex) && kindOf(ex) !== 'timed';

/** Hard sets per muscle group. Timed holds (plank, dead hang…) and mobility drills are not hard sets. */
export function setsPerGroup(sessions, exById) {
  const out = {};
  for (const s of sessions) {
    for (const e of s.entries) {
      if (!countsForStrength(exById[e.exId])) continue;
      const g = exById[e.exId]?.group || 'Other';
      out[g] = (out[g] || 0) + e.sets.length;
    }
  }
  return out;
}

/**
 * Weekly check for the Monday–Sunday week containing `date`.
 * Every logged set is counted as a hard set (log warm-ups separately or not at all).
 */
export function weeklyCheck(state, date) {
  const exById = Object.fromEntries(state.exercises.map((e) => [e.id, e]));
  const from = weekStart(date);
  const to = addDays(from, 6);
  const all = state.sessions.filter((s) => s.date >= from && s.date <= to);
  // Mobility sessions are counted on their own, not as gym sessions.
  const sessions = all.filter((s) => s.kind !== 'mobility');
  const perGroup = setsPerGroup(sessions, exById);
  // Count training DAYS: two sessions logged on the same date are one session for the targets.
  const legDays = new Set(sessions.filter((s) => s.entries.some((e) => exById[e.exId]?.group === 'Legs')).map((s) => s.date)).size;

  const groups = MAJOR_GROUPS.map((g) => {
    const n = perGroup[g] || 0;
    return { group: g, sets: n, status: n < 8 ? 'low' : n > 12 ? 'high' : 'ok' };
  });
  const n = new Set(sessions.map((s) => s.date)).size;
  return {
    from, to,
    sessions: n,
    mobility: all.length - sessions.length,
    sessionsStatus: n < 3 ? 'low' : n > 4 ? 'high' : 'ok',
    groups,
    otherGroups: Object.entries(perGroup).filter(([g]) => !MAJOR_GROUPS.includes(g)).map(([group, sets]) => ({ group, sets })),
    legDays,
    legWarning: legDays < 2,
  };
}

/* ------------------------------------------------------------------ */
/* Body weight                                                         */
/* ------------------------------------------------------------------ */

/** Average of entries with date in [from, to]; null if fewer than minCount. */
function windowAvg(entries, from, to, minCount = 1) {
  const xs = entries.filter((e) => e.date >= from && e.date <= to).map((e) => e.kg);
  return xs.length >= minCount ? { avg: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length } : null;
}

/**
 * Body-weight analysis as of `today`.
 *  - avg7: mean of the last 7 days; change vs the 7 days before
 *  - calorie rule: weekly change > +0.2 kg two weeks running -> cut 150 kcal/day;
 *                  < -0.2 kg two weeks running -> add 150 kcal/day; else no change.
 *    Each 7-day window needs at least 3 weigh-ins to be trusted.
 *  - stuck scale: the same exact reading on 3+ consecutive days.
 */
export function bodyweightAnalysis(bodyweights, today) {
  const entries = [...bodyweights].sort((a, b) => (a.date < b.date ? -1 : 1));
  const w0 = windowAvg(entries, addDays(today, -6), today);
  const w1 = windowAvg(entries, addDays(today, -13), addDays(today, -7));
  const w2 = windowAvg(entries, addDays(today, -20), addDays(today, -14));

  let rule = { kind: 'none', text: 'Not enough data yet: the rule needs 3 weeks with at least 3 weigh-ins each.' };
  const trusted = [w0, w1, w2].every((w) => w && w.n >= 3);
  if (trusted) {
    const c1 = w0.avg - w1.avg, c2 = w1.avg - w2.avg;
    if (c1 > 0.2 && c2 > 0.2) rule = { kind: 'cut', text: 'Up more than 0.2 kg/week for 2 weeks → cut 150 kcal/day' };
    else if (c1 < -0.2 && c2 < -0.2) rule = { kind: 'add', text: 'Down more than 0.2 kg/week for 2 weeks → add 150 kcal/day' };
    else rule = { kind: 'keep', text: 'Weight stable within ±0.2 kg/week → no change to calories' };
  }

  // Runs of identical readings on consecutive days
  const runs = [];
  let run = [];
  for (const e of entries) {
    const last = run[run.length - 1];
    if (last && e.kg === last.kg && daysBetween(last.date, e.date) === 1) run.push(e);
    else { if (run.length >= 3) runs.push(run); run = [e]; }
  }
  if (run.length >= 3) runs.push(run);
  const recentRun = runs.filter((r) => daysBetween(r[r.length - 1].date, today) <= 14).pop() || null;

  return {
    avg7: w0?.avg ?? null,
    n7: w0?.n ?? 0,
    prevAvg7: w1?.avg ?? null,
    change: w0 && w1 ? w0.avg - w1.avg : null,
    weeks: [w0, w1, w2],
    rule,
    stuck: recentRun ? { kg: recentRun[0].kg, from: recentRun[0].date, to: recentRun[recentRun.length - 1].date, days: recentRun.length } : null,
  };
}

/** 7-day rolling average at each logged date (for the chart). */
export function rollingAverage(bodyweights) {
  const entries = [...bodyweights].sort((a, b) => (a.date < b.date ? -1 : 1));
  return entries.map((e) => ({ date: e.date, avg: windowAvg(entries, addDays(e.date, -6), e.date).avg }));
}
