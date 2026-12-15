#!/usr/bin/env node
// Validates data/programs.json. No dependencies.
// Usage:  node tools/validate-programs.mjs [path/to/programs.json]
// Exit code 1 on errors. Warnings are printed but don't fail.
//
// Also exported as validatePrograms(doc) so the unit tests can call it.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const MODES = new Set(['weight_reps', 'reps', 'time']);
const KINDS = new Set(['strength', 'plyo', 'core', 'mobility']);
const SESSION_TYPES = new Set(['strength', 'mobility', 'cardio']);
const RUN_TYPES = new Set(['Easy', 'Tempo', 'Intervals', 'Long']);
// Same rule the app uses for its weekly flag: "squat" or "hex" in the name.
const heavyLegs = (name) => /squat|hex/i.test(name);

export function validatePrograms(doc) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  if (!doc || typeof doc !== 'object') return { errors: ['file is not an object'], warnings };
  if (doc.units !== 'kg') err('units must be "kg"');
  const cats = doc.categories || {};
  const ex = doc.exercises || {};
  const progs = Array.isArray(doc.programs) ? doc.programs : (err('programs must be an array'), []);

  // Exercises ---------------------------------------------------------------
  const names = new Map();
  const byPattern = new Map();
  for (const [id, e] of Object.entries(ex)) {
    if (!/^[a-z0-9-]+$/.test(id)) err(`exercise id "${id}" must be kebab-case`);
    if (!e.name) err(`exercise ${id}: missing name`);
    if (!MODES.has(e.mode)) err(`exercise ${id}: bad mode "${e.mode}"`);
    if (!KINDS.has(e.kind)) err(`exercise ${id}: bad kind "${e.kind}"`);
    if (!e.pattern) err(`exercise ${id}: missing pattern`);
    if (!Array.isArray(e.muscles) || !e.muscles.length) err(`exercise ${id}: muscles must be a non-empty array`);
    const key = (e.name || '').toLowerCase();
    if (names.has(key)) err(`exercise name "${e.name}" used by both ${names.get(key)} and ${id}`);
    names.set(key, id);
    for (const a of e.aliases || []) {
      const k = a.toLowerCase();
      if (names.has(k) && names.get(k) !== id) err(`alias "${a}" of ${id} clashes with ${names.get(k)}`);
      names.set(k, id);
    }
    if (!byPattern.has(e.pattern)) byPattern.set(e.pattern, []);
    byPattern.get(e.pattern).push(id);
  }

  // Programs ----------------------------------------------------------------
  const progIds = new Set();
  const usedEx = new Set();
  for (const p of progs) {
    const where = `program ${p.id}`;
    if (!p.id || progIds.has(p.id)) err(`${where}: missing or duplicate id`);
    progIds.add(p.id);
    for (const f of ['name', 'short', 'category', 'summary', 'goal', 'level']) if (!p[f]) err(`${where}: missing ${f}`);
    if (!(p.category in cats)) err(`${where}: category "${p.category}" not in categories`);
    if (!p.source || !/^https:\/\//.test(p.source.url || '')) err(`${where}: source.url must be https`);
    if (!Array.isArray(p.howToProgress) || !p.howToProgress.length) err(`${where}: howToProgress must be a non-empty array`);
    if (!Array.isArray(p.sessions) || !p.sessions.length) { err(`${where}: no sessions`); continue; }

    const sessIds = new Set();
    const sessById = new Map();
    for (const s of p.sessions) {
      const sw = `${where} / session ${s.id}`;
      if (!s.id || sessIds.has(s.id)) err(`${sw}: missing or duplicate id`);
      sessIds.add(s.id); sessById.set(s.id, s);
      if (!s.name) err(`${sw}: missing name`);
      if (!SESSION_TYPES.has(s.type)) err(`${sw}: bad type "${s.type}"`);
      if (!(s.minutes > 0)) err(`${sw}: minutes must be > 0`);

      if (s.type === 'cardio') {
        const c = s.cardio || {};
        if (c.type !== 'run') err(`${sw}: cardio.type must be "run" (only runs are prescribed for now)`);
        if (!RUN_TYPES.has(c.sessionType)) err(`${sw}: cardio.sessionType "${c.sessionType}" must match the app's run types`);
        if (!Array.isArray(c.durationMin) || c.durationMin.length !== 2 || c.durationMin[0] > c.durationMin[1]) err(`${sw}: cardio.durationMin must be [min, max]`);
        if (s.exercises) err(`${sw}: cardio sessions must not have exercises`);
        continue;
      }

      if (!Array.isArray(s.exercises) || !s.exercises.length) { err(`${sw}: no exercises`); continue; }
      for (const [i, e] of s.exercises.entries()) {
        const ew = `${sw} / #${i + 1} ${e.ex}`;
        const def = ex[e.ex];
        if (!def) { err(`${ew}: unknown exercise`); continue; }
        usedEx.add(e.ex);
        if (!Number.isInteger(e.sets) || e.sets < 1 || e.sets > 10) err(`${ew}: sets must be 1–10`);
        if (!Number.isInteger(e.rest) || e.rest < 0 || e.rest > 600) err(`${ew}: rest must be 0–600 s`);
        if (def.mode === 'time') {
          if (!(e.seconds > 0)) err(`${ew}: time exercise needs seconds`);
          if ('reps' in e) err(`${ew}: time exercise must not have reps`);
        } else {
          if ('seconds' in e) err(`${ew}: rep exercise must not have seconds`);
          const r = e.reps;
          const ok = (Number.isInteger(r) && r > 0) ||
            (Array.isArray(r) && r.length === 2 && r.every(Number.isInteger) && r[0] > 0 && r[0] < r[1]);
          if (!ok) err(`${ew}: reps must be a positive integer or [min, max] with min < max`);
        }
        if (e.amrapLast && def.mode === 'time') err(`${ew}: amrapLast makes no sense on a timed exercise`);
        if (e.rir != null && !(e.rir >= 0 && e.rir <= 4)) err(`${ew}: rir must be 0–4`);
        if (s.type === 'mobility' && def.kind === 'strength' && def.equipment !== 'bodyweight') warn(`${ew}: strength exercise inside a mobility session`);
      }
    }

    for (const r of p.rotation || []) if (!sessIds.has(r)) err(`${where}: rotation references unknown session "${r}"`);
    if (!Array.isArray(p.rotation) || !p.rotation.length) err(`${where}: rotation must be a non-empty array`);
    if (p.week != null) {
      if (!Array.isArray(p.week) || p.week.length !== 7) err(`${where}: week must be null or 7 entries (Mon–Sun)`);
      else {
        for (const w of p.week) if (w !== null && !sessIds.has(w)) err(`${where}: week references unknown session "${w}"`);
        const trainDays = p.week.filter(Boolean).length;
        if (p.daysPerWeek && trainDays !== p.daysPerWeek) err(`${where}: daysPerWeek ${p.daysPerWeek} but week has ${trainDays} training days`);
        // App rule: a hard run (Tempo, Intervals, or RPE >= 8) must not be the day before squats or hex bar.
        for (let d = 0; d < 7; d++) {
          const today = sessById.get(p.week[d]);
          const tomorrow = sessById.get(p.week[(d + 1) % 7]);
          if (!today || !tomorrow || today.type !== 'cardio' || tomorrow.type !== 'strength') continue;
          const c = today.cardio;
          const hard = c.sessionType === 'Tempo' || c.sessionType === 'Intervals' || (c.rpe && c.rpe[1] >= 8);
          const legs = tomorrow.exercises.some((e) => heavyLegs(ex[e.ex]?.name || ''));
          if (hard && legs) err(`${where}: hard run "${today.id}" is the day before "${tomorrow.id}", which has squats or hex bar`);
        }
      }
    }
  }

  // Swaps: every strength exercise used should have at least one alternative.
  for (const id of usedEx) {
    const e = ex[id];
    if (e.kind === 'mobility') continue;
    if ((byPattern.get(e.pattern) || []).length < 2) warn(`no swap alternative for ${id} (pattern ${e.pattern})`);
  }
  // Catalog entries nobody uses and that aren't swaps for anything used.
  const usedPatterns = new Set([...usedEx].map((i) => ex[i].pattern));
  for (const id of Object.keys(ex)) if (!usedEx.has(id) && !usedPatterns.has(ex[id].pattern)) warn(`exercise ${id} is never used`);

  return { errors, warnings };
}

// CLI ------------------------------------------------------------------------
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = resolve(process.argv[2] || resolve(here, '../data/programs.json'));
  let doc;
  try { doc = JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { console.error(`✗ cannot read ${file}: ${e.message}`); process.exit(1); }
  const { errors, warnings } = validatePrograms(doc);
  for (const w of warnings) console.warn(`! ${w}`);
  for (const e of errors) console.error(`✗ ${e}`);
  const n = doc.programs?.length ?? 0;
  const s = doc.programs?.reduce((a, p) => a + p.sessions.length, 0) ?? 0;
  console.log(`${errors.length ? '✗' : '✓'} ${n} programs, ${s} sessions, ${Object.keys(doc.exercises || {}).length} exercises — ${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
