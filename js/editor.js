/**
 * Row editor shared by "Paste from notes" (preview) and "Edit session".
 * One row = one exercise at one load. Pure functions over the state object.
 *
 * Row = { key, raw, exId ('' | id | '__new'), newName, newGroup, perSide,
 *         loadText, repsText, issues[], level: 'ok'|'warn'|'error' }
 */

import { parseRepsText, parseNumber } from './parser.js';
import { groupSets } from './stats.js';
import { fmtNum, uid } from './util.js';

/** Parser row -> editor row. */
export function rowFromParsed(r) {
  return {
    key: uid(),
    raw: r.raw,
    exId: r.exerciseId || '__new',
    newName: r.exerciseId ? '' : r.nameText,
    newGroup: '',
    perSide: r.perSide,
    loadText: r.load != null ? fmtNum(r.load, 2) : '',
    repsText: r.reps.join(', '),
    issues: r.issues,
    level: r.level,
  };
}

/** Saved entry -> editor rows (one per load). */
export function rowsFromEntry(state, entry) {
  const ex = state.exercises.find((e) => e.id === entry.exId);
  return groupSets(entry, ex).map((g) => ({
    key: uid(),
    raw: '',
    exId: ex ? entry.exId : '',
    newName: '', newGroup: '',
    perSide: g.set.side != null,
    loadText: fmtNum(g.set.side != null ? g.set.side : (g.set.w || 0), 2),
    repsText: g.reps.join(', '),
    issues: ex ? [] : ['Exercise was deleted. Choose one.'],
    level: ex ? 'ok' : 'error',
  }));
}

export function blankRow() {
  return { key: uid(), raw: '', exId: '', newName: '', newGroup: '', perSide: false, loadText: '', repsText: '', issues: ['Choose an exercise'], level: 'error' };
}

/** Validation after the user edits a row. */
export function validateRow(row) {
  const issues = [];
  let level = 'ok';
  const err = (m) => { issues.push(m); level = 'error'; };
  const warn = (m) => { issues.push(m); if (level === 'ok') level = 'warn'; };
  if (!row.exId) err('Choose an exercise');
  if (row.exId === '__new') {
    if (!row.newName.trim()) err('Name the new exercise');
    if (!row.newGroup) err('Choose a muscle group');
  }
  const load = row.loadText.trim() === '' ? null : parseNumber(row.loadText);
  if (row.loadText.trim() !== '' && load == null) err('Weight is not a number');
  else if (load == null) warn('No weight (bodyweight?)');
  if (!parseRepsText(row.repsText).length) err('No reps');
  return { issues, level };
}

/** Values the row would save, for display. */
export function rowValues(state, row) {
  const ex = state.exercises.find((e) => e.id === row.exId);
  const load = parseNumber(row.loadText);
  const reps = parseRepsText(row.repsText);
  const total = row.perSide && load != null ? 2 * load + (ex?.bar || 0) : load;
  return { ex, load, reps, total };
}

/**
 * Rows -> session entries, creating new exercises in state as needed.
 * @returns { entries } or { errors: number } when red rows remain
 */
export function rowsToEntries(state, rows) {
  rows.forEach((r) => Object.assign(r, validateRow(r)));
  const errors = rows.filter((r) => r.level === 'error').length;
  if (errors) return { errors };

  const entries = [];
  for (const r of rows) {
    let exId = r.exId;
    if (exId === '__new') {
      const name = r.newName.trim();
      const existing = state.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
      if (existing) exId = existing.id;
      else {
        const ex = {
          id: uid(), name, group: r.newGroup,
          equip: r.perSide ? 'barbell' : 'machine', perSide: r.perSide, bar: r.perSide ? 20 : 0,
          repMin: 8, repMax: 12, aliases: [],
        };
        state.exercises.push(ex);
        exId = ex.id;
      }
    }
    const load = parseNumber(r.loadText) ?? 0;
    const perSide = state.exercises.find((e) => e.id === exId)?.perSide ?? r.perSide;
    const sets = parseRepsText(r.repsText).map((reps) => (perSide ? { side: load, r: reps } : { w: load, r: reps }));
    const entry = entries.find((e) => e.exId === exId);
    if (entry) entry.sets.push(...sets);
    else entries.push({ exId, sets });
  }
  return { entries };
}
