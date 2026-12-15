/**
 * The prescription list editor shared by the template editor and the program session editor:
 * one row per exercise ("Bench Press / 5 × 5 · rest 3:00"); tapping a row opens a sheet with
 * sets, reps (one number or a range) or seconds, rest, each side, last-set AMRAP and a note,
 * plus Move up / Move down / Remove (with Undo).
 *
 * The screen sets app.ui.rxList to the array it is editing (a working copy) before rendering.
 * Nothing is saved until the screen's own Save.
 */

import { app, actions, changes, rerender, toast, openSheet, updateSheet, closeSheet, exById } from './core.js';
import { icon } from './icons.js';
import { openExercisePicker, fmtRest } from './ui.js';
import { rxLine, rxForExercise } from './programs.js';
import { restFor } from './workout.js';
import { parseNumber } from './parser.js';
import { esc } from './util.js';

const REST_CHOICES = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
const list = () => app.ui.rxList || [];
const nameOf = (rx) => exById(rx.exId)?.name || 'Exercise';

/** The rows + "Add exercise". */
export function rxListHTML() {
  const rxs = list();
  return `<div class="list">
      ${rxs.map((rx, i) => `<button class="li" data-act="rx-open" data-i="${i}">
        <span class="li-num num">${i + 1}</span>
        <div class="li-main"><div class="li-title">${esc(nameOf(rx))}</div>
          <div class="li-sub">${esc(rxLine(rx))}${rx.note ? ` · ${esc(rx.note)}` : ''}</div></div>
        <span class="chev">${icon('chevronRight')}</span></button>`).join('')}
      <button class="li" data-act="rx-add"><span class="li-icon">${icon('plus', 24)}</span>
        <div class="li-main"><div class="li-title">Add exercise</div></div></button>
    </div>`;
}

actions['rx-add'] = () => openExercisePicker({
  exclude: list().map((r) => r.exId),
  onPick: (id) => {
    app.ui.rxList.push(rxForExercise(app.state, id, 3, restFor(app.state, id)));
    rerender();
  },
});

/* ---------- the edit sheet ---------- */

function sheetHTML(i) {
  const rx = list()[i];
  const timed = rx.seconds != null;
  const [lo, hi] = Array.isArray(rx.reps) ? rx.reps : [rx.reps ?? '', ''];
  const rests = REST_CHOICES.includes(rx.rest) ? REST_CHOICES : [...REST_CHOICES, rx.rest].sort((a, b) => a - b);
  const f = (attrs) => `data-change="rx-f" data-i="${i}" ${attrs}`;
  return `<div class="sheet-title">${esc(nameOf(rx))}</div>
    <div class="list">
      <div class="field-row"><label for="rx-sets">Sets</label><input id="rx-sets" inputmode="numeric" ${f('data-f="sets"')} value="${rx.sets}"></div>
      ${timed
        ? `<div class="field-row"><label for="rx-sec">Time per set (s)</label><input id="rx-sec" inputmode="numeric" ${f('data-f="seconds"')} value="${rx.seconds}"></div>`
        : `<div class="field-row"><label for="rx-lo">Reps</label>
            <input id="rx-lo" class="rx-num" inputmode="numeric" ${f('data-f="repsLo"')} value="${lo}" aria-label="Reps (or the bottom of a range)">
            <span class="muted" aria-hidden="true">–</span>
            <input id="rx-hi" class="rx-num" inputmode="numeric" ${f('data-f="repsHi"')} value="${hi === lo ? '' : hi}" placeholder="max" aria-label="Top of the range (optional)"></div>`}
      <div class="field-row"><label for="rx-rest">Rest</label><select id="rx-rest" ${f('data-f="rest"')}>
        ${rests.map((r) => `<option value="${r}"${r === rx.rest ? ' selected' : ''}>${fmtRest(r)}</option>`).join('')}</select></div>
      <div class="field-row"><label for="rx-side">Each side</label><input type="checkbox" id="rx-side" ${f('data-f="perSide"')}${rx.perSide ? ' checked' : ''}></div>
      ${timed ? '' : `<div class="field-row"><label for="rx-amrap">Last set: as many reps as you can</label><input type="checkbox" id="rx-amrap" ${f('data-f="amrapLast"')}${rx.amrapLast ? ' checked' : ''}></div>`}
    </div>
    <label class="section-title" for="rx-note">Note</label>
    <input class="input" id="rx-note" ${f('data-f="note"')} value="${esc(rx.note || '')}" placeholder="e.g. pause at the bottom" autocomplete="off">
    <div class="btn-row" style="margin-top:16px">
      <button class="btn btn-secondary" data-act="rx-move" data-i="${i}" data-d="-1"${i === 0 ? ' disabled' : ''}>${icon('chevronUp', 20)}Move up</button>
      <button class="btn btn-secondary" data-act="rx-move" data-i="${i}" data-d="1"${i === list().length - 1 ? ' disabled' : ''}>${icon('chevronDown', 20)}Move down</button>
    </div>
    <div class="list" style="margin-top:16px"><button class="li danger" data-act="rx-remove" data-i="${i}">
      <span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Remove exercise</div></div></button></div>
    <button class="btn btn-primary" style="margin-top:16px" data-act="sheet-close">Done</button>`;
}

actions['rx-open'] = (el) => openSheet(sheetHTML(Number(el.dataset.i)), { label: 'Edit exercise', onClose: () => rerender() });

const posInt = (v) => { const n = parseNumber(v); return n > 0 ? Math.round(n) : null; };

changes['rx-f'] = (el) => {
  const rx = list()[Number(el.dataset.i)];
  if (!rx) return;
  const k = el.dataset.f;
  if (k === 'sets') { const n = posInt(el.value); if (n && n <= 20) rx.sets = n; else { el.value = rx.sets; toast('Sets: 1 to 20'); } }
  if (k === 'seconds') { const n = posInt(el.value); if (n) rx.seconds = n; else { el.value = rx.seconds; toast('Enter the seconds'); } }
  if (k === 'repsLo' || k === 'repsHi') {
    const lo = posInt(document.getElementById('rx-lo').value);
    const hi = posInt(document.getElementById('rx-hi').value);
    if (!lo) { toast('Enter the reps'); return; }
    if (hi && hi < lo) { toast('The top of the range must be at least the bottom'); return; }
    rx.reps = hi && hi !== lo ? [lo, hi] : lo;
  }
  if (k === 'rest') rx.rest = Number(el.value);
  if (k === 'perSide') { if (el.checked) rx.perSide = true; else delete rx.perSide; }
  if (k === 'amrapLast') { if (el.checked) rx.amrapLast = true; else delete rx.amrapLast; }
  if (k === 'note') { const v = el.value.trim(); if (v) rx.note = v; else delete rx.note; }
};

actions['rx-move'] = (el) => {
  const i = Number(el.dataset.i), j = i + Number(el.dataset.d);
  const rxs = list();
  if (j < 0 || j >= rxs.length) return;
  [rxs[i], rxs[j]] = [rxs[j], rxs[i]];
  updateSheet(sheetHTML(j));
  rerender();
};

actions['rx-remove'] = (el) => {
  const i = Number(el.dataset.i);
  const rxs = list();
  const [gone] = rxs.splice(i, 1);
  closeSheet();
  toast(`Removed ${nameOf(gone)}`, { undo: () => { rxs.splice(i, 0, gone); rerender(); } });
};
