/**
 * Cardio: the "Log cardio" bottom sheet (run / swim / golf, every number on the number pad)
 * and the cardio report (#cardio/<id>).
 */

import { app, actions, inputs, commit, rerender, go, toast, haptic, withUndo, openSheet, closeSheet, updateSheet } from './core.js';
import { icon } from './icons.js';
import { openNumpad } from './numpad.js';
import { head, datePick } from './ui.js';
import {
  CARDIO_TYPES, RUN_TYPES, SWIM_STYLES, normalizeCardio, cardioMissing, cardioWarnings, easyRunTooHard, compareCardio,
  fmtDuration, fmtPace, paceSecPerKm, speedKmh, swimLaps, pacePer100m, startLocalOf, minutesOfDay, cardioDate, cardioTime,
  LIMITS, weeklyLoad,
} from './cardio.js';
import { weekLoadHTML } from './week-ui.js';
import { advanceAfter, libraryNow } from './programs.js';
import { today, fmtDate, fmtNum, esc } from './util.js';

export const TYPE_ICON = { run: 'run', swim: 'swim', golf: 'golf' };

/* ================================================================== */
/* Form state                                                          */
/* ================================================================== */

const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

function blankForm(type = app.ui.lastCardioType || 'run') {
  return {
    id: null, type, date: today(), startMin: nowMinutes(), durationSec: null,
    avgHr: null, maxHr: null, calories: null, rpe: null, notes: '', more: false,
    run: { distanceKm: null, sessionType: 'easy', ivReps: null, ivBy: 'distance', ivDistM: null, ivTimeSec: null, ivRestSec: null, cadenceSpm: null, strideCm: null },
    swim: { distanceM: null, poolLengthM: app.state.settings.poolLengthM || 25, style: 'freestyle', strokes: null, swolf: null },
    golf: { holes: 18, walked: true, steps: null },
  };
}

function formFromRecord(c) {
  const f = blankForm(c.type);
  Object.assign(f, {
    id: c.id, type: c.type, date: cardioDate(c), startMin: minutesOfDay(c.startLocal), durationSec: c.durationSec,
    avgHr: c.avgHr, maxHr: c.maxHr, calories: c.calories, rpe: c.rpe, notes: c.notes || '', programRef: c.programRef || null,
  });
  if (c.run) {
    const iv = c.run.intervals || {};
    Object.assign(f.run, {
      distanceKm: c.run.distanceKm, sessionType: c.run.sessionType, cadenceSpm: c.run.cadenceSpm, strideCm: c.run.strideCm,
      ivReps: iv.reps ?? null, ivBy: iv.repTimeSec && !iv.repDistanceM ? 'time' : 'distance',
      ivDistM: iv.repDistanceM ?? null, ivTimeSec: iv.repTimeSec ?? null, ivRestSec: iv.restSec ?? null,
    });
    f.more = !!(c.run.cadenceSpm || c.run.strideCm);
  }
  if (c.swim) { Object.assign(f.swim, c.swim); f.more = !!(c.swim.strokes || c.swim.swolf); }
  if (c.golf) Object.assign(f.golf, c.golf);
  return f;
}

/** Form -> record input for normalizeCardio. */
function formToRecord(f) {
  const r = {
    id: f.id || undefined, type: f.type, startLocal: startLocalOf(f.date, f.startMin), durationSec: f.durationSec,
    avgHr: f.avgHr, maxHr: f.maxHr, calories: f.calories, rpe: f.rpe, notes: f.notes, programRef: f.programRef || null,
  };
  if (f.type === 'run') {
    r.run = {
      distanceKm: f.run.distanceKm, sessionType: f.run.sessionType, cadenceSpm: f.run.cadenceSpm, strideCm: f.run.strideCm,
      intervals: { reps: f.run.ivReps, repDistanceM: f.run.ivBy === 'distance' ? f.run.ivDistM : null, repTimeSec: f.run.ivBy === 'time' ? f.run.ivTimeSec : null, restSec: f.run.ivRestSec },
    };
  } else if (f.type === 'swim') r.swim = { ...f.swim };
  else r.golf = { ...f.golf };
  return r;
}

/* ================================================================== */
/* Sheet                                                               */
/* ================================================================== */

/**
 * Open the sheet: a new activity, or an existing record to edit. An unsaved new one is kept.
 * preset (a program's run): { sessionType, programRef, title, note } -> Run with that session type,
 * the prescription shown above the fields.
 */
export function openCardioLog(record = null, preset = null) {
  if (record) app.ui.cardioForm = formFromRecord(record);
  else if (preset) {
    const fm = blankForm('run');
    fm.run.sessionType = RUN_TYPES[preset.sessionType] ? preset.sessionType : 'easy';
    Object.assign(fm, { programRef: preset.programRef || null, planTitle: preset.title || '', planNote: preset.note || '' });
    app.ui.cardioForm = fm;
  } else if (!app.ui.cardioForm || app.ui.cardioForm.id) app.ui.cardioForm = blankForm();
  openSheet(formHTML(), { label: 'Log cardio', tall: true });
}

const f = () => app.ui.cardioForm;
let scrollY = 0;
function back() {
  updateSheet(formHTML());
  const panel = document.querySelector('#sheet .sheet-panel');
  if (panel) panel.scrollTop = scrollY;
}

function seg(name, options, current, act = 'cf-set', icons = null) {
  return `<div class="seg" role="radiogroup">${Object.entries(options).map(([v, label]) =>
    `<button class="${String(v) === String(current) ? 'on' : ''}" role="radio" aria-checked="${String(v) === String(current)}" data-act="${act}" data-f="${name}" data-v="${esc(v)}">${icons ? icon(icons[v], 20) : ''}${esc(label)}</button>`).join('')}</div>`;
}
/** A tappable row that opens the number pad. `help` is a second line under the label. */
function numRow(field, label, value, { unit = '', required = false, optional = false, help = '', helpWarn = false } = {}) {
  const empty = value == null || value === '';
  return `<button class="fr" data-act="cf-num" data-f="${field}">
    <span class="fr-l">${esc(label)}${help ? `<small class="${helpWarn ? 'warn' : ''}">${esc(help)}</small>` : ''}</span>
    <span class="fr-v${empty ? ' faint' : ''}">${empty ? (required ? '0:00:00' : optional ? 'Optional' : '–') : esc(value)}${unit && !(empty && optional) ? `<small>${unit}</small>` : ''}</span></button>`;
}
/** A worked-out value: read-only, label in `body`. */
const calcRow = (label, value, unit) => `<div class="fr calc-row"><span class="fr-l">${label}</span><span class="fr-v${value == null ? ' faint' : ''}">${value ?? '–'}<small>${unit}</small></span></div>`;

function calcRows(fm) {
  if (fm.type === 'run') {
    const p = paceSecPerKm(fm.durationSec, fm.run.distanceKm);
    const v = speedKmh(fm.durationSec, fm.run.distanceKm);
    return calcRow('Pace', p != null ? fmtPace(p) : null, '/km') + calcRow('Speed', v != null ? v.toFixed(1) : null, 'km/h');
  }
  if (fm.type === 'swim') {
    const laps = swimLaps(fm.swim.distanceM, fm.swim.poolLengthM);
    const p = pacePer100m(fm.durationSec, fm.swim.distanceM);
    return calcRow('Laps', laps != null ? fmtNum(laps, 2) : null, '') + calcRow('Pace', p != null ? fmtPace(p) : null, '/100 m');
  }
  return '';
}

const SECTION = { run: 'Run', swim: 'Swim', golf: 'Golf' };

function formHTML() {
  const fm = f();
  let rec = null;
  try { rec = normalizeCardio(formToRecord(fm)); } catch { /* incomplete */ }
  const warns = rec ? cardioWarnings(rec) : [];
  if (rec && easyRunTooHard(rec)) warns.push(`Avg HR ${rec.avgHr} is above ${LIMITS.easyHrMax} for an easy run`);
  const r = fm.run, s = fm.swim, g = fm.golf;

  const typeFields = fm.type === 'run' ? `
      ${numRow('run.distanceKm', 'Distance', r.distanceKm != null ? fmtNum(r.distanceKm, 2) : null, { unit: 'km' })}
      <div class="fr-block"><div class="fr-l">Session</div>${seg('run.sessionType', RUN_TYPES, r.sessionType)}</div>
      ${r.sessionType === 'intervals' ? `
        ${numRow('run.ivReps', 'Reps', r.ivReps, { unit: '×' })}
        <div class="fr-block"><div class="fr-l">Each rep by</div>${seg('run.ivBy', { distance: 'Distance', time: 'Time' }, r.ivBy)}</div>
        ${r.ivBy === 'distance' ? numRow('run.ivDistM', 'Rep distance', r.ivDistM, { unit: 'm' }) : numRow('run.ivTimeSec', 'Rep time', r.ivTimeSec ? fmtDuration(r.ivTimeSec) : null)}
        ${numRow('run.ivRestSec', 'Rest', r.ivRestSec ? fmtDuration(r.ivRestSec) : null)}` : ''}
      ${calcRows(fm)}`
    : fm.type === 'swim' ? `
      ${numRow('swim.distanceM', 'Distance', s.distanceM, { unit: 'm' })}
      <div class="fr-block"><div class="fr-l">Pool</div>${seg('swim.poolLengthM', { 25: '25 m', 50: '50 m' }, s.poolLengthM)}</div>
      <div class="fr-block"><div class="fr-l">Main style</div>${seg('swim.style', { freestyle: 'Free', breaststroke: 'Breast', backstroke: 'Back', medley: 'Medley' }, s.style)}</div>
      ${calcRows(fm)}`
      : `
      <div class="fr-block"><div class="fr-l">Holes</div>${seg('golf.holes', { 9: '9', 18: '18' }, g.holes)}</div>
      <div class="fr-block"><div class="fr-l">Got around</div>${seg('golf.walked', { true: 'Walked', false: 'Cart' }, g.walked)}</div>
      ${numRow('golf.steps', 'Steps', g.steps, { optional: true })}`;

  const moreFields = fm.type === 'run'
    ? `${numRow('run.cadenceSpm', 'Cadence', r.cadenceSpm, { unit: 'steps/min', optional: true })}${numRow('run.strideCm', 'Avg stride', r.strideCm, { unit: 'cm', optional: true })}`
    : fm.type === 'swim'
      ? `${numRow('swim.strokes', 'Strokes', s.strokes, { optional: true })}${numRow('swim.swolf', 'SWOLF', s.swolf, { optional: true })}`
      : '';
  const dur = fm.durationSec ? fmtDuration(fm.durationSec) : null;

  return `
    <div class="sheet-title-row"><button class="btn-text" data-act="cf-cancel">Cancel</button>
      <div class="t">${fm.id ? 'Edit cardio' : 'Log cardio'}</div><span></span></div>
    ${seg('type', CARDIO_TYPES, fm.type, 'cf-type', TYPE_ICON)}
    ${fm.planTitle && !fm.id ? `<div class="plan-note"><div class="t">${esc(fm.planTitle)}</div>${fm.planNote ? `<div class="s">${esc(fm.planNote)}</div>` : ''}</div>` : ''}
    <div class="section-title">When</div>
    <div class="frs">
      <div class="fr"><span class="fr-l">Date</span>${datePick(fm.date, `data-input="cf-date" max="${today()}" aria-label="Date"`, 'fr-v')}</div>
      ${numRow('startMin', 'Start time', fmtClock(fm.startMin))}
      ${numRow('durationSec', 'Duration', dur, { required: true, help: dur || (fm.triedSave ? 'Add a duration to save' : 'Required'), helpWarn: !dur && fm.triedSave })}
    </div>
    <div class="section-title">${SECTION[fm.type]}</div>
    <div class="frs">${typeFields}</div>
    ${fm.type !== 'golf' ? `<p class="foot-note">${fm.type === 'run' ? 'Pace and speed are' : 'Laps and pace are'} worked out for you.</p>` : ''}
    <div class="section-title">How it felt · optional</div>
    <div class="frs">
      ${numRow('avgHr', 'Average HR', fm.avgHr, { unit: 'bpm', optional: true })}
      ${numRow('maxHr', 'Max HR', fm.maxHr, { unit: 'bpm', optional: true })}
      ${numRow('calories', 'Calories', fm.calories, { unit: 'kcal', optional: true })}
      <div class="fr-block"><div class="fr-l">Effort <small class="inline">RPE 1–10</small></div>
        <div class="rpe" role="radiogroup" aria-label="Effort, 1 to 10">${Array.from({ length: 10 }, (_, i) => i + 1).map((n) =>
          `<button class="${fm.rpe === n ? 'on' : ''}" role="radio" aria-checked="${fm.rpe === n}" data-act="cf-rpe" data-v="${n}">${n}</button>`).join('')}</div></div>
      ${moreFields ? (fm.more ? moreFields : `<button class="fr" data-act="cf-more"><span class="fr-l">More details</span><span class="fr-v faint">${fm.type === 'run' ? 'Cadence, stride' : 'Strokes, SWOLF'} ${icon('chevronDown', 18)}</span></button>`) : ''}
    </div>
    <label class="section-title" for="cf-notes">Notes</label>
    <textarea class="input" id="cf-notes" rows="2" data-input="cf-notes" placeholder="Optional">${esc(fm.notes)}</textarea>
    <div class="sheet-foot">${warns.length ? `<div class="warns">${warns.map((w) => `<div class="warn-note rounded">${icon('alert', 18)}<span>${esc(w)}</span></div>`).join('')}</div>` : ''}
      <button class="btn btn-primary" data-act="cf-save">${fm.id ? 'Save changes' : 'Save'}</button></div>`;
}

const fmtClock = (m) => (m == null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

/* ---------- field access by path ("run.distanceKm") ---------- */

function getF(path) { return path.split('.').reduce((o, k) => o?.[k], f()); }
function setF(path, v) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], f())[last] = v;
}

/** Number pad settings per field. */
const PADS = {
  startMin: { label: 'Start time (as on the watch)', mode: 'clock', steps: [-15, -5, 5, 15] },
  durationSec: { label: 'Duration · h mm ss', mode: 'duration', steps: [-60, -10, 10, 60] },
  'run.distanceKm': { label: 'Distance · km', decimals: 2, steps: [-0.1, -0.01, 0.01, 0.1] },
  'run.ivReps': { label: 'Interval reps', steps: [-1, 1] },
  'run.ivDistM': { label: 'Distance per rep · m', steps: [-100, -50, 50, 100] },
  'run.ivTimeSec': { label: 'Time per rep · mm ss', mode: 'duration', steps: [-15, 15] },
  'run.ivRestSec': { label: 'Rest between reps · mm ss', mode: 'duration', steps: [-15, 15] },
  'run.cadenceSpm': { label: 'Cadence · steps/min', steps: [-1, 1] },
  'run.strideCm': { label: 'Avg stride · cm', steps: [-1, 1] },
  'swim.distanceM': { label: 'Distance · m', stepsFn: () => [-f().swim.poolLengthM * 2, -f().swim.poolLengthM, f().swim.poolLengthM, f().swim.poolLengthM * 2] },
  'swim.strokes': { label: 'Strokes', steps: [-10, 10] },
  'swim.swolf': { label: 'Avg SWOLF', steps: [-1, 1] },
  'golf.steps': { label: 'Steps', steps: [-1000, 1000] },
  avgHr: { label: 'Avg heart rate · bpm', steps: [-5, -1, 1, 5] },
  maxHr: { label: 'Max heart rate · bpm', steps: [-5, -1, 1, 5] },
  calories: { label: 'Calories · kcal', steps: [-10, 10] },
};
const PLACEHOLDER = { durationSec: 1800, 'run.distanceKm': 5, 'swim.distanceM': 1000, avgHr: 140, maxHr: 170, 'run.ivReps': 4, 'run.ivDistM': 400, 'run.ivRestSec': 90, 'run.ivTimeSec': 120 };

actions['cf-num'] = (el) => {
  const field = el.dataset.f;
  const cfg = PADS[field];
  const label = el.querySelector('.fr-l')?.textContent || '';
  scrollY = document.querySelector('#sheet .sheet-panel')?.scrollTop || 0;
  openNumpad({
    title: `${CARDIO_TYPES[f().type]} · ${label}`,
    label: cfg.label,
    mode: cfg.mode || 'number',
    value: getF(field),
    placeholder: PLACEHOLDER[field] ?? 0,
    steps: cfg.stepsFn ? cfg.stepsFn() : cfg.steps,
    decimals: cfg.decimals ?? false,
    onCommit: (v) => setF(field, v == null ? null : field === 'run.distanceKm' ? Math.round(v * 100) / 100 : Math.round(v)),
    inline: { back },
  });
};

actions['cf-type'] = (el) => { f().type = el.dataset.v; app.ui.lastCardioType = f().type; keepScroll(); };
actions['cf-set'] = (el) => {
  const field = el.dataset.f;
  let v = el.dataset.v;
  if (field === 'swim.poolLengthM' || field === 'golf.holes') v = Number(v);
  if (field === 'golf.walked') v = v === 'true';
  setF(field, v);
  keepScroll();
};
actions['cf-rpe'] = (el) => { const n = Number(el.dataset.v); f().rpe = f().rpe === n ? null : n; haptic(5); keepScroll(); };
actions['cf-more'] = () => { f().more = true; keepScroll(); };
inputs['cf-notes'] = (el) => { f().notes = el.value; };
inputs['cf-date'] = (el) => { if (el.value) f().date = el.value; };

function keepScroll() {
  scrollY = document.querySelector('#sheet .sheet-panel')?.scrollTop || 0;
  back();
}

actions['cf-cancel'] = () => { app.ui.cardioForm = null; closeSheet(); };

actions['cf-save'] = () => {
  const fm = f();
  let rec;
  try { rec = normalizeCardio(formToRecord(fm)); } catch (e) { return toast(e.message); }
  const missing = cardioMissing(rec);
  if (missing) { fm.triedSave = true; keepScroll(); return toast(missing); }
  const list = app.state.cardio;
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.push(rec);
  if (i < 0 && rec.programRef) advanceAfter(app.state, libraryNow(), rec.programRef); // the program moves on
  if (rec.swim?.poolLengthM) app.state.settings.poolLengthM = rec.swim.poolLengthM; // remember the pool
  app.ui.lastCardioType = rec.type;
  commit();
  app.ui.cardioForm = null;
  closeSheet();
  haptic([10, 60, 10]);
  if (i >= 0) {
    if (location.hash === `#cardio/${rec.id}`) rerender(); else go(`#cardio/${rec.id}`);
    toast('Changes saved');
  } else {
    rerender();
    openCardioReport(rec);
  }
};

/* ================================================================== */
/* Report                                                              */
/* ================================================================== */

export function cardioTitle(c) {
  if (c.type === 'run') return `${RUN_TYPES[c.run?.sessionType] || ''} run`.trim();
  return CARDIO_TYPES[c.type];
}

function detailRows(c) {
  const rows = [
    ['Start', `${fmtDate(cardioDate(c), true)} · ${cardioTime(c)}`],
    ['Duration', c.durationSec ? fmtDuration(c.durationSec) : null],
  ];
  if (c.run) {
    rows.push(['Speed', c.run.speedKmh != null ? `${fmtNum(c.run.speedKmh, 2)} km/h` : null]);
    const iv = c.run.intervals;
    if (iv) {
      const rep = iv.repDistanceM ? `${iv.repDistanceM} m` : iv.repTimeSec ? fmtDuration(iv.repTimeSec) : '?';
      rows.push(['Intervals', `${iv.reps ?? '?'} × ${rep}${iv.restSec ? ` · rest ${fmtDuration(iv.restSec)}` : ''}`]);
    }
    rows.push(['Cadence', c.run.cadenceSpm != null ? `${c.run.cadenceSpm} steps/min` : null], ['Avg stride', c.run.strideCm != null ? `${c.run.strideCm} cm` : null]);
  }
  if (c.swim) {
    rows.push(['Pool', c.swim.poolLengthM ? `${c.swim.poolLengthM} m` : null], ['Main style', SWIM_STYLES[c.swim.style] || null],
      ['Strokes', c.swim.strokes], ['Avg SWOLF', c.swim.swolf]);
  }
  if (c.golf) rows.push(['Getting around', c.golf.walked == null ? null : c.golf.walked ? 'Walked' : 'Cart']);
  rows.push(['Max HR', c.maxHr != null ? `${c.maxHr} bpm` : null], ['Avg HR', c.avgHr != null ? `${c.avgHr} bpm` : null],
    ['Calories', c.calories != null ? `${c.calories} kcal` : null], ['Effort', c.rpe != null ? `RPE ${c.rpe}` : null]);
  return rows.filter(([, v]) => v != null && v !== '');
}

const WORDS = { Pace: ['slower', 'faster'], Distance: ['longer', 'shorter'], Duration: ['longer', 'shorter'] };
function deltaHTML(row) {
  if (row.dir === 'same') return '<span class="delta same">= same</span>';
  const cls = row.good == null ? 'muted' : row.good ? 'up' : 'down';
  const [upW, downW] = WORDS[row.label] || ['higher', 'lower'];
  const glyph = row.good == null ? (row.dir === 'up' ? '▲' : '▼') : row.good ? '▲' : '▼';
  return `<span class="delta ${cls}">${glyph} ${esc(row.diff)} ${row.dir === 'up' ? upW : downW}</span>`;
}

/** The hero figure: pace for a run or swim, the duration for golf (or when there's no pace). */
function heroHTML(c) {
  const [v, unit] = c.type === 'run' && c.run.paceSecPerKm != null ? [fmtPace(c.run.paceSecPerKm), '/km']
    : c.type === 'swim' && c.swim.paceSecPer100m != null ? [fmtPace(c.swim.paceSecPer100m), '/100 m']
      : [c.durationSec ? fmtDuration(c.durationSec) : '–', ''];
  return `<div class="hero"><span class="big">${esc(v)}</span>${unit ? `<span class="unit">${unit}</span>` : ''}</div>`;
}

const capOf = (c) => [CARDIO_TYPES[c.type], c.type === 'run' ? RUN_TYPES[c.run?.sessionType] : c.type === 'golf' && c.golf?.holes ? `${c.golf.holes} holes` : null, fmtDate(cardioDate(c))].filter(Boolean).join(' · ');

/** Caption, title, hero, comparison with the last one and the notes. Shared by the sheet after Save and the page. */
function reportCore(c, title) {
  const cmp = compareCardio(app.state, c);
  const warns = cardioWarnings(c);
  const label = CARDIO_TYPES[c.type].toLowerCase();
  const notes = [
    ...(easyRunTooHard(c) ? [`Average HR ${c.avgHr} on an easy run. This was harder than easy; slow down next time.`] : []),
    ...warns.map((w) => `Check: ${w}`),
  ];
  return `
    <div class="sheet-cap">${esc(capOf(c))}</div>
    <div class="sheet-title">${esc(title)}</div>
    ${heroHTML(c)}
    <div class="section-title">${cmp.prev ? `Against your last ${label} · ${esc(fmtDate(cardioDate(cmp.prev)))}` : `Against your last ${label}`}</div>
    ${cmp.prev ? (cmp.rows.length ? `<div class="list">${cmp.rows.map((r) => `
      <div class="cmp-row"><span class="cmp-l">${esc(r.label === 'Avg HR' ? 'Average HR' : r.label)}<small>Last time: ${esc(r.prev)}${r.unit ? ` ${esc(r.unit)}` : ''}</small></span>
        <span class="cmp-v">${esc(r.cur)}${r.unit ? ` ${esc(r.unit)}` : ''}</span>${deltaHTML(r)}</div>`).join('')}</div>`
      : '<p class="foot-note">Not enough numbers in both to compare.</p>')
      : `<p class="foot-note">First ${label} logged. The next one will be compared with this.</p>`}
    ${notes.map((w) => `<div class="warn-note rounded">${icon('alert', 18)}<span>${esc(w)}</span></div>`).join('')}`;
}

/** Shown after saving a new activity. */
export function openCardioReport(c) {
  openSheet(`${reportCore(c, `${CARDIO_TYPES[c.type]} saved`)}
    ${weekFlagHTML(c)}
    <div class="sheet-foot"><button class="btn btn-primary" data-act="sheet-close">Done</button></div>`, { label: `${CARDIO_TYPES[c.type]} saved` });
}

/** The weekly flag: this run was hard and squats / hex bar came the next day. */
function weekFlagHTML(c) {
  return weeklyLoad(app.state, cardioDate(c)).hardRunFlags.filter((x) => x.run.id === c.id).map(({ session }) =>
    `<div class="warn-note rounded">${icon('alert', 18)}<span>Hard run, then squats / hex bar ${esc(fmtDate(session.date))}. Keep a day between them.</span></div>`).join('');
}

export function renderCardio(id) {
  const $app = document.getElementById('app');
  const c = app.state.cardio.find((x) => x.id === id);
  if (!c) { $app.innerHTML = head({ title: 'Not found', back: { href: '#history', label: 'History' } }); return; }

  $app.innerHTML = `
    <div class="nav-row"><a class="nav-back" href="#history">${icon('chevronLeft', 24)}History</a></div>
    <div class="cardio-page">${reportCore(c, cardioTitle(c))}</div>

    <div class="section-title">Details</div>
    <div class="list">${detailRows(c).map(([k, v]) => `<div class="kv"><span class="muted">${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}
      ${c.notes ? `<div class="kv notes"><span class="muted">Notes</span><span>${esc(c.notes)}</span></div>` : ''}</div>

    ${weekLoadHTML(cardioDate(c))}

    <div class="list" style="margin-top:24px">
      <button class="li" data-act="cardio-edit" data-id="${c.id}"><span class="li-icon">${icon('pencil', 20)}</span><div class="li-main"><div class="li-title">Edit</div></div></button>
      <button class="li danger" data-act="cardio-delete" data-id="${c.id}"><span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Delete</div></div></button>
    </div>`;
}

actions['cardio-edit'] = (el) => {
  const c = app.state.cardio.find((x) => x.id === el.dataset.id);
  if (c) openCardioLog(c);
};

export function deleteCardio(id) {
  const c = app.state.cardio.find((x) => x.id === id);
  if (!c) return;
  withUndo('Session removed', () => {
    app.state.cardio = app.state.cardio.filter((x) => x.id !== id);
  });
}
actions['cardio-delete'] = (el) => { go('#history'); deleteCardio(el.dataset.id); };
actions['cardio-del'] = (row) => deleteCardio(row.dataset.id);
