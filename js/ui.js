/**
 * Small UI building blocks shared by several screens.
 */

import { GROUPS, EQUIPMENT, KINDS, kindOf, holdRange } from './library.js';
import { app, actions, inputs, commit, openSheet, closeSheet, updateSheet, exById, toast } from './core.js';
import { exerciseHistory, fmtHold } from './stats.js';
import { icon } from './icons.js';
import { esc, fmtDate, fmtNum, normalizeText, uid } from './util.js';

/** Screen header: optional back link row, large left-aligned title, optional right-hand actions. */
export function head({ title, sub = '', back = null, right = '' }) {
  return `${back ? `<div class="nav-row"><a class="nav-back" href="${back.href}">${icon('chevronLeft', 24)}${esc(back.label)}</a></div>` : ''}
    <header class="head"><div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    ${right ? `<div class="head-actions">${right}</div>` : ''}</header>`;
}

/**
 * Date picker that reads like the rest of the app ("Thu 10 Dec") on every phone locale.
 * The native <input type="date"> sits invisibly on top, so a tap still opens the system picker.
 */
export function datePick(value, attrs = '', cls = '') {
  return `<span class="date-pick ${cls}"><span class="date-show">${esc(fmtDate(value))}</span>${icon('calendar', 18)}` +
    `<input type="date" value="${value}" ${attrs}></span>`;
}
if (typeof document !== 'undefined') {
  const sync = (e) => {
    const el = e.target;
    if (el.matches?.('.date-pick input') && el.value) el.parentElement.querySelector('.date-show').textContent = fmtDate(el.value);
  };
  document.addEventListener('input', sync, true);
  document.addEventListener('change', sync, true);
}

export const fmtRest = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Off');

/** Load as shown in the set table: "2 × 30" for per-side lifts, "70" otherwise. */
export function fmtLoadValue(kg, ex) {
  if (kg == null) return '–';
  return ex?.perSide ? `2 × ${fmtNum(kg, 2)}` : fmtNum(kg, 2);
}
export const totalOf = (kg, ex) => (ex?.perSide ? 2 * kg + (ex.bar || 0) : kg);

/** One-line description of an exercise: "Machine · 8–12 reps", "Bodyweight × reps · 5–12 reps", "Timed hold · 0:30–1:00 each side". */
export function exerciseSummary(e) {
  const kind = kindOf(e);
  if (kind === 'timed') {
    const [lo, hi] = holdRange(e);
    return `Timed hold · ${fmtHold(lo)}–${fmtHold(hi)}${e.eachSide ? ' each side' : ''}`;
  }
  if (kind === 'bodyweight_reps') return `Bodyweight × reps · ${e.repMin}–${e.repMax} reps`;
  return `${EQUIPMENT[e.equip] || e.equip} · ${e.repMin}–${e.repMax} reps${e.perSide ? ` · bar ${fmtNum(e.bar)} kg` : ''}`;
}

/** <option>s for an exercise select, grouped by muscle. */
export function exerciseOptions(selected, { allowNew = false, newName = '' } = {}) {
  let html = selected ? '' : '<option value="" selected>Choose…</option>';
  const groups = [...new Set([...GROUPS, ...app.state.exercises.map((e) => e.group)])];
  for (const g of groups) {
    const exs = app.state.exercises.filter((e) => e.group === g);
    if (!exs.length) continue;
    html += `<optgroup label="${esc(g)}">${exs.map((e) => `<option value="${e.id}"${e.id === selected ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`;
  }
  if (allowNew) html += `<option value="__new"${selected === '__new' ? ' selected' : ''}>New exercise${newName ? `: ${esc(newName)}` : ''}</option>`;
  return html;
}

export function groupOptions(selected) {
  return (selected ? '' : '<option value="">Choose…</option>') +
    GROUPS.map((g) => `<option${g === selected ? ' selected' : ''}>${esc(g)}</option>`).join('');
}

/** Save a text file: share sheet on phones (to Files/Drive), download elsewhere. */
export async function saveFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (/Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Saved ${name}`);
}

/* ------------------------------------------------------------------ */
/* Exercise picker (bottom sheet with search)                          */
/* ------------------------------------------------------------------ */

/**
 * @param {{ title?: string, onPick: (id) => void, only?: string[]|null, allowNew?: boolean, exclude?: string[] }} opts
 */
export function openExercisePicker(opts) {
  app.ui.picker = { title: 'Add exercise', only: null, allowNew: true, exclude: [], q: '', ...opts };
  openSheet(pickerHTML(), { label: app.ui.picker.title });
}

function lastLabel(exId) {
  const h = exerciseHistory(app.state, exId);
  return h.length ? `Last: ${fmtDate(h[h.length - 1].session.date)}` : '';
}

function pickerListHTML() {
  const { q, only, exclude } = app.ui.picker;
  const nq = normalizeText(q);
  const list = app.state.exercises.filter((e) => (!only || only.includes(e.id)) &&
    (!nq || normalizeText(e.name).includes(nq) || (e.aliases || []).some((a) => normalizeText(a).includes(nq))));
  const groups = [...new Set([...GROUPS, ...list.map((e) => e.group)])];
  const html = groups.map((g) => {
    const exs = list.filter((e) => e.group === g);
    if (!exs.length) return '';
    return `<div class="section-title">${esc(g)}</div><div class="list">${exs.map((e) => `
      <button class="li" data-act="pick-ex" data-id="${e.id}">
        <div class="li-main"><div class="li-title">${esc(e.name)}</div>
        <div class="li-sub">${exclude.includes(e.id) ? 'In this workout' : esc(lastLabel(e.id)) || esc(exerciseSummary(e))}</div></div>
      </button>`).join('')}</div>`;
  }).join('');
  return html || `<p class="empty">No exercise matches “${esc(q)}”.</p>`;
}

function pickerHTML() {
  const p = app.ui.picker;
  return `<div class="sheet-title">${esc(p.title)}</div>
    <input class="input" type="search" placeholder="Search" data-input="pick-search" value="${esc(p.q)}" aria-label="Search exercises" autocomplete="off">
    ${p.allowNew ? `<div class="list" style="margin-top:8px"><button class="li" data-act="pick-new"><span class="li-icon">${icon('plus')}</span>
      <div class="li-main"><div class="li-title">New exercise</div></div></button></div>` : ''}
    <div id="pick-list">${pickerListHTML()}</div>`;
}

inputs['pick-search'] = (el) => {
  app.ui.picker.q = el.value;
  document.getElementById('pick-list').innerHTML = pickerListHTML();
};
actions['pick-ex'] = (el) => {
  const cb = app.ui.picker.onPick;
  closeSheet();
  cb(el.dataset.id);
};

/* New exercise straight from the picker: name + muscle group, everything else default. */
actions['pick-new'] = () => {
  const name = app.ui.picker.q.trim();
  app.ui.picker.newGroup = '';
  app.ui.picker.newKind = 'weight_reps';
  updateSheet(`<div class="sheet-title">New exercise</div>
    <label class="label" for="new-ex-name">Name</label>
    <input class="input" id="new-ex-name" value="${esc(name)}" autocomplete="off">
    <div class="label">Muscle group</div>
    <div class="chips" id="new-ex-groups">${GROUPS.map((g) => `<button class="chip" data-act="new-ex-group" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
    <div class="label">Type</div>
    <div class="chips" id="new-ex-kinds">${Object.entries(KINDS).map(([k, l]) => `<button class="chip${k === 'weight_reps' ? ' on' : ''}" data-act="new-ex-kind" data-k="${k}">${esc(l)}</button>`).join('')}</div>
    <p class="small muted" style="margin-top:16px" id="new-ex-note">${NEW_NOTE.weight_reps}</p>
    <button class="btn btn-primary" data-act="new-ex-create" style="margin-top:8px">Add exercise</button>`);
  document.getElementById('new-ex-name').focus();
};
actions['new-ex-group'] = (el) => {
  app.ui.picker.newGroup = el.dataset.g;
  document.querySelectorAll('#new-ex-groups .chip').forEach((c) => c.classList.toggle('on', c === el));
};
const NEW_NOTE = {
  weight_reps: 'Rep range 8–12. Change it later in Settings → Exercises.',
  bodyweight_reps: 'Reps with optional added weight (or assistance). Rep range 5–12.',
  timed: 'Time per set, with a stopwatch. Target hold 0:30–1:00.',
};
actions['new-ex-kind'] = (el) => {
  app.ui.picker.newKind = el.dataset.k;
  document.querySelectorAll('#new-ex-kinds .chip').forEach((c) => c.classList.toggle('on', c === el));
  document.getElementById('new-ex-note').textContent = NEW_NOTE[el.dataset.k];
};

/** A new exercise with the defaults for its kind. */
export function newExercise(name, group, kind = 'weight_reps') {
  if (kind === 'weight_reps') return { id: uid(), name, group, equip: 'machine', perSide: false, bar: 0, repMin: 8, repMax: 12, aliases: [] };
  return {
    id: uid(), name, group, kind, equip: 'bodyweight', perSide: false, bar: 0, repMin: 5, repMax: 12, aliases: [],
    ...(kind === 'timed' ? { holdMin: 30, holdMax: 60, eachSide: false } : {}),
  };
}

actions['new-ex-create'] = () => {
  const name = document.getElementById('new-ex-name').value.trim();
  const group = app.ui.picker.newGroup;
  if (!name) return toast('Enter a name');
  if (!group) return toast('Choose a muscle group');
  const ex = newExercise(name, group, app.ui.picker.newKind);
  app.state.exercises.push(ex);
  commit();
  const cb = app.ui.picker.onPick;
  closeSheet();
  cb(ex.id);
};

export { exById };
