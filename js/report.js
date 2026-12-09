/**
 * Session report: everything computed for one saved session, plus a plain-text
 * version for the "Copy report" button (designed to paste into an AI coach chat).
 */

import { GROUPS } from './library.js';
import {
  entryStats, fmtEntrySets, bestSet, historyBefore, findPRs, progressionAdvice,
  compareVolume, setsPerGroup, weeklyCheck, bodyweightAnalysis,
} from './stats.js';
import { fmtDate, fmtNum } from './util.js';

/**
 * Build the report data for a session.
 * Entries for the same exercise are merged so each exercise appears once.
 */
export function buildReport(state, session) {
  const exById = Object.fromEntries(state.exercises.map((e) => [e.id, e]));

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
      stats: entryStats(entry, ex),
      cmp: compareVolume(entry, ex, prior),
      prs: findPRs(entry, ex, prior),
      advice: progressionAdvice(entry, ex, prior, state.settings),
      best: bestSet(entry, ex),
    };
  });

  const perGroup = setsPerGroup([session], exById);
  const groupSets = [...GROUPS, 'Other'].filter((g) => perGroup[g]).map((g) => ({ group: g, sets: perGroup[g] }));

  return {
    session,
    exercises,
    groupSets,
    totalSets: exercises.reduce((a, x) => a + x.stats.sets, 0),
    prCount: exercises.reduce((a, x) => a + x.prs.list.length, 0),
    durationMin: session.startedAt && session.finishedAt ? Math.max(1, Math.round((session.finishedAt - session.startedAt) / 60000)) : null,
    totalVolume: exercises.reduce((a, x) => a + x.stats.volume, 0),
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

/** Plain-text report for copy/paste. */
export function reportText(report, state) {
  const { session, exercises, groupSets, weekly, bw } = report;
  const p = state.profile;
  const L = [];

  L.push(`GYM SESSION — ${fmtDate(session.date, true)}`);
  L.push(`Me: ${p.age} y, ${p.sex}, ${p.weightKg} kg · ${p.goal}`);
  if (bw.avg7 != null) {
    L.push(`Body weight: 7-day avg ${fmtNum(bw.avg7)} kg` + (bw.change != null ? ` (${signed(bw.change)} kg vs previous week)` : ''));
  }
  L.push(`Total: ${exercises.length} exercises, ${report.totalSets} sets, volume ${Math.round(report.totalVolume)} kg` +
    (report.durationMin ? `, ${report.durationMin} min` : ''));
  L.push('');
  L.push('EXERCISES');
  exercises.forEach((x, i) => {
    L.push(`${i + 1}. ${x.ex.name} [${x.ex.repMin}–${x.ex.repMax}] — ${x.setsText}`);
    let vol = `   Volume ${Math.round(x.stats.volume)} kg`;
    if (x.cmp) vol += ` ${ARROW[x.cmp.trend]} ${x.cmp.trend === 'same' ? 'same' : `${signed(x.cmp.pct, 0)}%`} vs ${fmtDate(x.cmp.prevDate)} (${x.cmp.prevSets})`;
    else vol += ' (first time logged)';
    L.push(vol);
    x.prs.list.forEach((pr) => L.push(`   PR: ${pr}`));
    L.push(`   Next: ${x.advice.text}`);
  });
  L.push('');
  L.push('SETS PER MUSCLE GROUP (this session)');
  L.push(groupSets.map((g) => `${g.group} ${g.sets}`).join(' · '));
  L.push('');
  L.push(`WEEK ${fmtDate(weekly.from)} – ${fmtDate(weekly.to)}`);
  L.push(`Training days: ${weekly.sessions} (target 3–4)`);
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
