/**
 * Session report: everything computed for one saved session, plus a plain-text
 * version for the "Copy report" button (designed to paste into an AI coach chat).
 */

import { GROUPS, kindOf, holdRange } from './library.js';
import {
  entryStats, fmtEntrySets, bestSet, historyBefore, findPRs, progressionAdvice,
  compareVolume, setsPerGroup, weeklyCheck, bodyweightAnalysis, bodyWeightOn, fmtHold,
} from './stats.js';
import { fmtDate, fmtNum, fmtInt } from './util.js';
import { programWeek, programWeekText, libraryNow } from './programs.js';

/**
 * Build the report data for a session.
 * Entries for the same exercise are merged so each exercise appears once.
 */
export function buildReport(state, session) {
  const exById = Object.fromEntries(state.exercises.map((e) => [e.id, e]));
  const bw = bodyWeightOn(state, session.date); // for bodyweight volume

  // Merge entries per exercise, keep first-seen order
  const merged = [];
  for (const e of session.entries) {
    const found = merged.find((m) => m.exId === e.exId);
    if (found) found.sets.push(...e.sets);
    else merged.push({ exId: e.exId, sets: [...e.sets] });
  }

  const exercises = merged.filter((e) => e.sets.length).map((entry) => {
    const ex = exById[entry.exId] || { id: entry.exId, name: '(deleted exercise)', group: 'Other', repMin: 8, repMax: 12, bar: 0 };
    const prior = historyBefore(state, entry.exId, session);
    return {
      ex,
      entry,
      setsText: fmtEntrySets(entry, ex),
      kind: kindOf(ex),
      stats: entryStats(entry, ex, bw),
      cmp: compareVolume(entry, ex, prior, state, session.date),
      prs: findPRs(entry, ex, prior),
      advice: progressionAdvice(entry, ex, prior, state.settings),
      best: bestSet(entry, ex),
    };
  });

  const perGroup = setsPerGroup([session], exById);
  const groupSets = [...GROUPS, 'Other'].filter((g) => perGroup[g]).map((g) => ({ group: g, sets: perGroup[g] }));

  const totalSets = exercises.reduce((a, x) => a + x.stats.sets, 0);
  return {
    session,
    mobility: session.kind === 'mobility',
    setsPlanned: Math.max(session.setsPlanned ?? totalSets, totalSets),
    exercises,
    groupSets,
    totalSets,
    prCount: exercises.reduce((a, x) => a + x.prs.list.length, 0),
    durationMin: session.startedAt && session.finishedAt ? Math.max(1, Math.round((session.finishedAt - session.startedAt) / 60000)) : null,
    totalVolume: exercises.reduce((a, x) => a + x.stats.volume, 0),
    totalTut: exercises.reduce((a, x) => a + x.stats.tut, 0),
    bodyWeight: bw,
    weekly: weeklyCheck(state, session.date),
    bw: bodyweightAnalysis(state.bodyweights, session.date),
  };
}

const ARROW = { up: '↑', same: '=', down: '↓' };

/** Signed number: +1.2 / -0.4 */
export function signed(x, d = 1) {
  const s = fmtNum(x, d);
  return x > 0 ? `+${s}` : s;
}

/** "Program: Reddit PPL, 4 of 6 sessions this week" for the week of the session ('' if none). */
function programLine(state, date) {
  return state.activeProgram ? programWeekText(programWeek(state, libraryNow(), date)) : '';
}

/** Plain-text report for a mobility session: what was done, no PRs or advice. */
function mobilityText(report, state) {
  const { session, exercises } = report;
  const L = [`MOBILITY SESSION — ${fmtDate(session.date, true)}${session.sessionName ? ` · ${session.sessionName}` : ''}`];
  L.push([report.durationMin ? `${report.durationMin} min` : null, `holds and drills ${report.totalSets} of ${report.setsPlanned} done`].filter(Boolean).join(' · '));
  L.push('');
  exercises.forEach((x, i) => L.push(`${i + 1}. ${x.ex.name} — ${x.setsText}`));
  const pl = programLine(state, session.date);
  if (pl) { L.push(''); L.push(pl); }
  return L.join('\n');
}

/** Plain-text report for copy/paste. */
export function reportText(report, state) {
  if (report.mobility) return mobilityText(report, state);
  const { session, exercises, groupSets, weekly, bw } = report;
  const p = state.profile;
  const L = [];

  L.push(`GYM SESSION — ${fmtDate(session.date, true)}`);
  L.push(`Me: ${p.age} y, ${p.sex}, ${p.weightKg} kg · ${p.goal}`);
  if (bw.avg7 != null) {
    L.push(`Body weight: 7-day avg ${fmtNum(bw.avg7)} kg` + (bw.change != null ? ` (${signed(bw.change)} kg vs previous week)` : ''));
  }
  L.push(`Total: ${exercises.length} exercises, ${report.totalSets} sets, volume ${Math.round(report.totalVolume)} kg` +
    (report.totalTut ? `, time under tension ${fmtHold(report.totalTut)}` : '') +
    (report.durationMin ? `, ${report.durationMin} min` : ''));
  L.push('');
  L.push('EXERCISES');
  exercises.forEach((x, i) => {
    const target = x.kind === 'timed'
      ? `hold ${fmtHold(holdRange(x.ex)[0])}–${fmtHold(holdRange(x.ex)[1])}${x.ex.eachSide ? ' each side' : ''}`
      : `${x.ex.repMin}–${x.ex.repMax}${x.kind === 'bodyweight_reps' ? ' reps, bodyweight' : ''}`;
    L.push(`${i + 1}. ${x.ex.name} [${target}] — ${x.setsText}`);
    let vol = x.kind === 'timed'
      ? `   Time under tension ${fmtHold(x.stats.tut)}`
      : `   Volume ${Math.round(x.stats.volume)} kg${x.kind === 'bodyweight_reps' ? ` (body weight ${fmtNum(report.bodyWeight)} kg + added)` : ''}`;
    if (x.cmp) vol += ` ${ARROW[x.cmp.trend]} ${x.cmp.trend === 'same' ? 'same' : `${signed(x.cmp.pct, 0)}%`} vs ${fmtDate(x.cmp.prevDate)} (${x.cmp.prevSets})`;
    else vol += ' (first time logged)';
    L.push(vol);
    x.prs.list.forEach((pr) => L.push(`   PR: ${pr}`));
    if (x.advice.kind !== 'mobility') L.push(`   Next: ${x.advice.text}`);
  });
  L.push('');
  L.push('SETS PER MUSCLE GROUP (this session)');
  L.push(groupSets.map((g) => `${g.group} ${g.sets}`).join(' · '));
  L.push('');
  L.push(`WEEK ${fmtDate(weekly.from)} – ${fmtDate(weekly.to)}`);
  L.push(`Training days: ${weekly.sessions} (target 3–4)${weekly.mobility ? ` + ${weekly.mobility} mobility` : ''}`);
  const pl = programLine(state, session.date);
  if (pl) L.push(pl);
  L.push('Hard sets: ' + weekly.groups.map((g) => `${g.group} ${g.sets}${g.status === 'ok' ? ' ✓' : g.status === 'low' ? ' (low)' : ' (high)'}`).join(', ') + ' — target 8–12');
  if (weekly.otherGroups.length) L.push('Other: ' + weekly.otherGroups.map((g) => `${g.group} ${g.sets}`).join(', '));
  if (weekly.legWarning) L.push(`⚠ Legs trained ${weekly.legDays}× this week (target 2+)`);
  if (bw.rule.kind !== 'none') L.push(`Calories: ${bw.rule.text}`);
  return L.join('\n');
}

/** True while the report's week is not over yet (weekly targets are "so far"). */
export function weekInProgress(weekly, today) {
  return today >= weekly.from && today <= weekly.to;
}

/**
 * A short name for a gym session from its muscle groups, most sets first: "Back & Legs",
 * "Chest & Triceps +1". A session started from a program or template keeps that name ("Pull A · Deadlift").
 */
export function sessionTitle(state, session) {
  if (session.sessionName) return session.sessionName;
  const n = new Map();
  for (const e of session.entries) {
    const g = state.exercises.find((x) => x.id === e.exId)?.group;
    if (g) n.set(g, (n.get(g) || 0) + e.sets.length);
  }
  const gs = [...n].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  if (!gs.length) return 'Workout';
  return gs.slice(0, 2).join(' & ') + (gs.length > 2 ? ` +${gs.length - 2}` : '');
}

/** One line for lists: "52 min · 14 sets · 5,960 kg" (or time under tension for holds only). */
export function sessionSummary(report) {
  return [
    report.durationMin ? `${report.durationMin} min` : null,
    `${report.totalSets} set${report.totalSets === 1 ? '' : 's'}`,
    report.totalVolume ? `${fmtInt(report.totalVolume)} kg` : report.totalTut ? `${fmtHold(report.totalTut)} under tension` : null,
  ].filter(Boolean).join(' · ');
}
