/**
 * Cardio (run, swim, golf): the stored record, derived numbers (pace, speed, laps),
 * plausibility warnings, comparisons and weekly totals. Pure functions, no DOM.
 *
 * Record (stored as-is in state.cardio and written as-is to the export):
 * {
 *   id, type: 'run' | 'swim' | 'golf',
 *   startLocal: 'YYYY-MM-DDTHH:mm'      local time, no zone (matches the watch screenshot)
 *   durationSec, avgHr, maxHr, calories, rpe (1–10), notes,
 *   run:  { distanceKm, sessionType: 'easy'|'tempo'|'intervals'|'long',
 *           intervals: null | { reps, repDistanceM, repTimeSec, restSec },
 *           cadenceSpm, strideCm, paceSecPerKm, speedKmh } | null,
 *   swim: { distanceM, poolLengthM, laps, style, strokes, swolf, paceSecPer100m } | null,
 *   golf: { holes, walked, steps } | null,
 * }
 * Only the sub-object matching `type` is filled. Every unknown or empty optional value is null,
 * numbers are always numbers. Derived fields (pace, speed, laps) are recomputed by normalizeCardio.
 */

import { uid, addDays, weekStart } from './util.js';
import { isMobility } from './library.js';

export const CARDIO_TYPES = { run: 'Run', swim: 'Swim', golf: 'Golf' };
export const RUN_TYPES = { easy: 'Easy', tempo: 'Tempo', intervals: 'Intervals', long: 'Long' };
export const SWIM_STYLES = { freestyle: 'Freestyle', breaststroke: 'Breaststroke', backstroke: 'Backstroke', medley: 'Medley' };

/** Thresholds for the plausibility warnings and the easy-run check. */
export const LIMITS = { paceFastest: 150, paceSlowest: 720, hrMin: 40, hrMax: 220, easyHrMax: 150 };

/* ---------- numbers ---------- */

const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** Anything (number, "3,03", "", null) -> finite number or null. */
export function toNum(v, decimals = null) {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return decimals == null ? n : round(n, decimals);
}
const toInt = (v) => { const n = toNum(v); return n == null ? null : Math.round(n); };
const positive = (n) => (n != null && n > 0 ? n : null);

export const paceSecPerKm = (sec, km) => (sec > 0 && km > 0 ? Math.round(sec / km) : null);
export const speedKmh = (sec, km) => (sec > 0 && km > 0 ? round(km / (sec / 3600), 2) : null);
export const swimLaps = (m, pool) => (m > 0 && pool > 0 ? round(m / pool, 2) : null);
export const pacePer100m = (sec, m) => (sec > 0 && m > 0 ? Math.round(sec / (m / 100)) : null);

/* ---------- formatting ---------- */

/** 905 -> "15:05", 3725 -> "1:02:05". */
export function fmtDuration(sec) {
  if (sec == null) return '–';
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
/** Pace in seconds -> "4:59". */
export function fmtPace(sec) {
  if (sec == null) return '–';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
/** Whole minutes, at least 1 for any duration. */
export const minutesOf = (sec) => (sec ? Math.max(1, Math.round(sec / 60)) : 0);

/* ---------- dates ---------- */

const START_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/;
export const cardioDate = (c) => c.startLocal.slice(0, 10);
export const cardioTime = (c) => c.startLocal.slice(11, 16);
/** "2026-12-03" + 1077 (minutes after midnight) -> "2026-12-03T17:57". */
export function startLocalOf(date, minutes) {
  const m = Math.max(0, Math.min(1439, Math.round(minutes)));
  return `${date}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function minutesOfDay(startLocal) {
  const m = START_RE.exec(startLocal);
  return m ? Number(m[2]) * 60 + Number(m[3]) : null;
}

/* ---------- the record ---------- */

/**
 * Clean any input (form state, imported file) into a valid record: numbers as numbers,
 * empty -> null, derived values recomputed, only the sub-object of `type` kept.
 */
/** { source, programId, sessionId } or null. */
export function normalizeProgramRef(r) {
  if (!r || typeof r !== 'object' || !r.programId) return null;
  return { source: ['builtin', 'user', 'template'].includes(r.source) ? r.source : 'builtin', programId: String(r.programId), sessionId: r.sessionId == null ? null : String(r.sessionId) };
}

export function normalizeCardio(c) {
  if (!c || !CARDIO_TYPES[c.type]) throw new Error(`Unknown cardio type: ${c?.type}`);
  const m = START_RE.exec(c.startLocal || '');
  if (!m) throw new Error(`Bad start time: ${c.startLocal}`);
  const rpe = toInt(c.rpe);
  const durationSec = positive(toInt(c.durationSec));
  const notes = typeof c.notes === 'string' && c.notes.trim() ? c.notes.trim() : null;
  const out = {
    id: c.id || uid(),
    type: c.type,
    startLocal: `${m[1]}T${m[2]}:${m[3]}`,
    durationSec,
    avgHr: positive(toInt(c.avgHr)),
    maxHr: positive(toInt(c.maxHr)),
    calories: positive(toInt(c.calories)),
    rpe: rpe != null && rpe >= 1 && rpe <= 10 ? rpe : null,
    notes,
    programRef: normalizeProgramRef(c.programRef),
    run: null,
    swim: null,
    golf: null,
  };
  if (c.type === 'run') {
    const r = c.run || {};
    const distanceKm = positive(toNum(r.distanceKm, 2));
    const sessionType = RUN_TYPES[r.sessionType] ? r.sessionType : 'easy';
    const iv = r.intervals || {};
    out.run = {
      distanceKm,
      sessionType,
      intervals: sessionType === 'intervals' ? {
        reps: positive(toInt(iv.reps)),
        repDistanceM: positive(toInt(iv.repDistanceM)),
        repTimeSec: positive(toInt(iv.repTimeSec)),
        restSec: positive(toInt(iv.restSec)),
      } : null,
      cadenceSpm: positive(toInt(r.cadenceSpm)),
      strideCm: positive(toInt(r.strideCm)),
      paceSecPerKm: paceSecPerKm(durationSec, distanceKm),
      speedKmh: speedKmh(durationSec, distanceKm),
    };
  } else if (c.type === 'swim') {
    const s = c.swim || {};
    const distanceM = positive(toInt(s.distanceM));
    const poolLengthM = positive(toInt(s.poolLengthM));
    out.swim = {
      distanceM,
      poolLengthM,
      laps: swimLaps(distanceM, poolLengthM),
      style: SWIM_STYLES[s.style] ? s.style : null,
      strokes: positive(toInt(s.strokes)),
      swolf: positive(toInt(s.swolf)),
      paceSecPer100m: pacePer100m(durationSec, distanceM),
    };
  } else {
    const g = c.golf || {};
    const holes = toInt(g.holes);
    out.golf = {
      holes: holes === 9 || holes === 18 ? holes : null,
      walked: typeof g.walked === 'boolean' ? g.walked : null,
      steps: positive(toInt(g.steps)),
    };
  }
  return out;
}

/** What must be there before saving (blocking). Everything else only warns. */
export function cardioMissing(c) {
  if (!c.durationSec) return 'Enter the duration';
  return null;
}

/** Impossible or unlikely values (shown, never blocking). */
export function cardioWarnings(c) {
  const w = [];
  const hr = (v, name) => {
    if (v != null && (v < LIMITS.hrMin || v > LIMITS.hrMax)) w.push(`${name} ${v} bpm is outside ${LIMITS.hrMin}–${LIMITS.hrMax}`);
  };
  hr(c.avgHr, 'Avg HR');
  hr(c.maxHr, 'Max HR');
  if (c.avgHr != null && c.maxHr != null && c.maxHr < c.avgHr) w.push('Max HR is lower than avg HR');
  if (c.run?.paceSecPerKm != null) {
    const p = c.run.paceSecPerKm;
    if (p < LIMITS.paceFastest) w.push(`Pace ${fmtPace(p)} /km is faster than ${fmtPace(LIMITS.paceFastest)}. Check distance and time`);
    if (p > LIMITS.paceSlowest) w.push(`Pace ${fmtPace(p)} /km is slower than ${fmtPace(LIMITS.paceSlowest)}. Check distance and time`);
  }
  if (c.swim?.laps != null && !Number.isInteger(c.swim.laps)) {
    w.push(`${c.swim.distanceM} m is ${c.swim.laps} laps of ${c.swim.poolLengthM} m, not a whole number`);
  }
  return w;
}

/** Easy run with avg HR above the easy ceiling. */
export const easyRunTooHard = (c) => c.type === 'run' && c.run?.sessionType === 'easy' && c.avgHr != null && c.avgHr > LIMITS.easyHrMax;

/** Tempo / intervals, or any run at RPE 8+. */
export const isHardRun = (c) => c.type === 'run' && (['tempo', 'intervals'].includes(c.run?.sessionType) || (c.rpe ?? 0) >= 8);

/** Distance in the type's own unit, for lists. */
export function distanceText(c) {
  if (c.type === 'run') return c.run?.distanceKm != null ? `${c.run.distanceKm} km` : null;
  if (c.type === 'swim') return c.swim?.distanceM != null ? `${c.swim.distanceM} m` : null;
  return c.golf?.holes ? `${c.golf.holes} holes` : null;
}
/** Pace in the type's own unit: "4:59 /km", "2:05 /100 m". */
export function paceText(c) {
  if (c.type === 'run' && c.run?.paceSecPerKm != null) return `${fmtPace(c.run.paceSecPerKm)} /km`;
  if (c.type === 'swim' && c.swim?.paceSecPer100m != null) return `${fmtPace(c.swim.paceSecPer100m)} /100 m`;
  return null;
}
/** Second line for lists: "Easy · 5.02 km · 25:10 · 5:01 /km". */
export function cardioSummary(c) {
  const kind = c.type === 'run' ? RUN_TYPES[c.run?.sessionType]
    : c.type === 'swim' ? SWIM_STYLES[c.swim?.style]
      : c.golf?.walked == null ? null : c.golf.walked ? 'Walked' : 'Cart';
  return [kind, distanceText(c), fmtDuration(c.durationSec), paceText(c)].filter(Boolean).join(' · ');
}

/* ---------- history ---------- */

export const sortedCardio = (state) => [...(state.cardio || [])].sort((a, b) => (a.startLocal < b.startLocal ? -1 : a.startLocal > b.startLocal ? 1 : 0));

/** Most recent activity of the same type that started before this one. */
export function lastOfType(state, c) {
  return sortedCardio(state).filter((x) => x.type === c.type && x.id !== c.id && x.startLocal < c.startLocal).pop() || null;
}

/**
 * Comparison rows with the previous activity of the same type.
 * dir: 'up' | 'down' | 'same' (direction of the number), good: true | false | null (colour).
 */
export function compareCardio(state, c) {
  const prev = lastOfType(state, c);
  if (!prev) return { prev: null, rows: [] };
  const rows = [];
  const row = (label, cur, old, fmt, lowerIsBetter, unit) => {
    if (cur == null || old == null) return;
    const diff = cur - old;
    const dir = Math.abs(diff) < 1e-9 ? 'same' : diff > 0 ? 'up' : 'down';
    const good = dir === 'same' ? null : (diff < 0) === lowerIsBetter;
    rows.push({ label, cur: fmt(cur), prev: fmt(old), diff: fmt(Math.abs(diff)), dir, good, unit });
  };
  const km = (v) => String(round(v, 2));
  if (c.type === 'run') {
    row('Pace', c.run.paceSecPerKm, prev.run?.paceSecPerKm, fmtPace, true, '/km');
    row('Distance', c.run.distanceKm, prev.run?.distanceKm, km, false, 'km');
  } else if (c.type === 'swim') {
    row('Pace', c.swim.paceSecPer100m, prev.swim?.paceSecPer100m, fmtPace, true, '/100 m');
    row('Distance', c.swim.distanceM, prev.swim?.distanceM, String, false, 'm');
    row('SWOLF', c.swim.swolf, prev.swim?.swolf, String, true, '');
  } else {
    row('Duration', c.durationSec, prev.durationSec, fmtDuration, null, '');
  }
  row('Avg HR', c.avgHr, prev.avgHr, String, true, 'bpm');
  return { prev, rows };
}

/* ---------- weeks ---------- */

/** Squat or hex bar day: any exercise whose name or id says squat / hex (mobility drills such as
 *  the Cossack squat don't count). */
export function isLegHeavySession(state, session) {
  return session.entries.some((e) => {
    const ex = state.exercises.find((x) => x.id === e.exId);
    if (isMobility(ex)) return false;
    return /squat|hex/i.test(`${e.exId} ${ex?.name || ''} ${ex?.equip || ''}`);
  });
}

/**
 * The whole week's load (Monday–Sunday): gym days, cardio per type, and hard runs logged the
 * day before a squat / hex bar session.
 */
export function weeklyLoad(state, date) {
  const from = weekStart(date);
  const to = addDays(from, 6);
  const inWeek = (d) => d >= from && d <= to;
  const sessions = state.sessions.filter((s) => inWeek(s.date));
  const cardio = sortedCardio(state).filter((c) => inWeek(cardioDate(c)));
  const byType = {};
  for (const t of Object.keys(CARDIO_TYPES)) {
    const list = cardio.filter((c) => c.type === t);
    byType[t] = {
      count: list.length,
      minutes: list.reduce((a, c) => a + minutesOf(c.durationSec), 0),
      km: t === 'run' ? round(list.reduce((a, c) => a + (c.run?.distanceKm || 0), 0), 2) : null,
      m: t === 'swim' ? list.reduce((a, c) => a + (c.swim?.distanceM || 0), 0) : null,
      holes: t === 'golf' ? list.reduce((a, c) => a + (c.golf?.holes || 0), 0) : null,
    };
  }
  // Hard run on day D, squat/hex session on D+1 (the run may be the Sunday before the week).
  const hardRunFlags = [];
  for (const run of (state.cardio || []).filter(isHardRun)) {
    const next = addDays(cardioDate(run), 1);
    if (!inWeek(next)) continue;
    const s = state.sessions.find((x) => x.date === next && isLegHeavySession(state, x));
    if (s) hardRunFlags.push({ run, session: s });
  }
  hardRunFlags.sort((a, b) => (a.run.startLocal < b.run.startLocal ? -1 : 1));
  return {
    from, to,
    gymDays: new Set(sessions.filter((s) => s.kind !== 'mobility').map((s) => s.date)).size,
    mobility: sessions.filter((s) => s.kind === 'mobility').length,
    cardioCount: cardio.length,
    cardioMinutes: cardio.reduce((a, c) => a + minutesOf(c.durationSec), 0),
    byType,
    hardRunFlags,
  };
}

/** Running km per week for the last n weeks (oldest first), for the weekly bars. */
export function weeklyRunKm(state, todayIso, n = 8) {
  const thisWeek = weekStart(todayIso);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const from = addDays(thisWeek, -7 * i);
    const to = addDays(from, 6);
    const km = (state.cardio || []).filter((c) => c.type === 'run' && cardioDate(c) >= from && cardioDate(c) <= to)
      .reduce((a, c) => a + (c.run?.distanceKm || 0), 0);
    out.push({ from, km: round(km, 2) });
  }
  return out;
}

