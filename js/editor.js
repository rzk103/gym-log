/**
 * Editor for "Paste from notes" (preview) and "Edit session". It uses the same exercise /
 * set blocks as the live workout (see workout.js), so sets are added, edited, removed and
 * undone the same way everywhere. Pure functions over the state object (no DOM).
 *
 * Doc = { kind: 'paste' | 'edit', sessionId?, date, skipped: [], exercises: [Block] }
 * Block = { key, exId ('' | id | '__new'), kind, newName, newGroup, perSide, raw, parseIssues: [],
 *           sets: [{ key, kg: number|null, reps: number|null, sec: number|null, done: true }] }
 * kind = the exercise's kind (see library.js KINDS); for '__new' it is the kind the new exercise gets.
 * kg is per side for per-side lifts, added kg for bodyweight / timed (same as the live workout).
 * Sets without reps (timed: without a time) are not saved.
 */

import { emptySet, savedSet } from './workout.js';
import { kindOf } from './library.js';
import { uid } from './util.js';

const pos = (n) => (Number.isFinite(n) && n > 0 ? n : null);
const setOf = (kg, reps, sec = null) => ({ key: uid(), kg: kg ?? null, reps: pos(reps), sec: pos(sec), done: true });

/** Parser rows -> blocks. Rows of one line for the same exercise (pyramids) share a block. */
export function blocksFromParsed(rows) {
  const blocks = [];
  for (const r of rows) {
    const exId = r.exerciseId || '__new';
    const kind = r.kind || 'weight_reps';
    const last = blocks[blocks.length - 1];
    let sets;
    if (kind === 'timed') sets = r.times?.length ? r.times.map((t) => setOf(r.load, null, t)) : [setOf(r.load, null, null)];
    else sets = r.reps.length ? r.reps.map((reps) => setOf(r.load, reps)) : [setOf(r.load, null)];
    if (last && last.raw === r.raw && last.exId === exId && exId !== '__new') {
      last.sets.push(...sets);
      last.parseIssues.push(...r.issues.filter((i) => !last.parseIssues.includes(i)));
      continue;
    }
    blocks.push({
      key: uid(), exId, kind, newName: r.exerciseId ? '' : r.nameText, newGroup: '', perSide: !!r.perSide,
      raw: r.raw, parseIssues: [...r.issues], sets,
    });
  }
  return blocks;
}

/** Saved session -> blocks (one per entry). */
export function blocksFromSession(state, session) {
  return session.entries.map((e) => {
    const ex = state.exercises.find((x) => x.id === e.exId);
    return {
      key: uid(), exId: ex ? e.exId : '', kind: ex ? kindOf(ex) : e.sets.some((s) => s.t != null) ? 'timed' : 'weight_reps',
      newName: '', newGroup: '', perSide: ex ? !!ex.perSide : e.sets.some((s) => s.side != null),
      raw: '', parseIssues: ex ? [] : ['Exercise was deleted. Choose one.'],
      sets: e.sets.map((s) => setOf(s.side ?? s.w ?? 0, s.r, s.t)),
    };
  });
}

/** New editor block for an exercise picked from the list. */
export function newBlock(state, exId, nSets = 1) {
  const ex = state.exercises.find((x) => x.id === exId);
  return {
    key: uid(), exId, kind: kindOf(ex), newName: '', newGroup: '', perSide: !!ex?.perSide, raw: '', parseIssues: [],
    sets: Array.from({ length: nSets }, () => ({ ...emptySet(), done: true })),
  };
}

const filledFor = (kind) => (kind === 'timed' ? (s) => s.sec > 0 : (s) => s.reps != null && s.reps > 0);

/**
 * Problems with a block. level 'error' blocks saving; 'warn' is shown but saves.
 * @returns { issues: [string], level: 'ok' | 'warn' | 'error' }
 */
export function validateBlock(block) {
  const errors = [];
  const warns = [];
  if (!block.exId) errors.push('Choose an exercise');
  if (block.exId === '__new') {
    if (!block.newName.trim()) errors.push('Name the new exercise');
    if (!block.newGroup) errors.push('Choose a muscle group');
  }
  const kind = block.kind || 'weight_reps';
  const filled = filledFor(kind);
  const what = kind === 'timed' ? 'time' : 'reps';
  const noReps = block.sets.map((s, i) => (!filled(s) && s.kg != null && (kind === 'weight_reps' || s.kg !== 0) ? `Set ${i + 1}: no ${what}` : null)).filter(Boolean);
  errors.push(...noReps);
  if (!block.sets.some(filled) && !noReps.length) errors.push(kind === 'timed' ? 'No time' : 'No reps');
  else if (kind === 'weight_reps' && block.sets.some((s) => filled(s) && s.kg == null)) warns.push('No weight (bodyweight?)');
  if (errors.length) return { issues: errors, level: 'error' };
  const all = [...block.parseIssues, ...warns];
  return { issues: all, level: all.length ? 'warn' : 'ok' };
}

/**
 * Blocks -> session entries, creating new exercises in state as needed.
 * @returns { entries } or { errors: number } when some blocks can't be saved
 */
export function blocksToEntries(state, blocks) {
  const errors = blocks.filter((b) => validateBlock(b).level === 'error').length;
  if (errors) return { errors };
  const entries = [];
  for (const b of blocks) {
    let exId = b.exId;
    if (exId === '__new') {
      const name = b.newName.trim();
      const existing = state.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
      if (existing) exId = existing.id;
      else {
        const kind = b.kind || 'weight_reps';
        const ex = kind === 'weight_reps'
          ? { id: uid(), name, group: b.newGroup, equip: b.perSide ? 'barbell' : 'machine', perSide: b.perSide, bar: b.perSide ? 20 : 0, repMin: 8, repMax: 12, aliases: [] }
          : { id: uid(), name, group: b.newGroup, kind, equip: 'bodyweight', perSide: false, bar: 0, repMin: 5, repMax: 12, aliases: [],
            ...(kind === 'timed' ? { holdMin: 30, holdMax: 60, eachSide: !!b.eachSide } : {}) };
        state.exercises.push(ex);
        exId = ex.id;
      }
      b.exId = exId; // a second save must not create it twice
    }
    const ex = state.exercises.find((e) => e.id === exId) || { perSide: b.perSide, kind: b.kind };
    const sets = b.sets.filter(filledFor(kindOf(ex))).map((s) => savedSet(ex, s));
    const entry = entries.find((e) => e.exId === exId);
    if (entry) entry.sets.push(...sets);
    else entries.push({ exId, sets });
  }
  return { entries };
}
