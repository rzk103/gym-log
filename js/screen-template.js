/**
 * Templates (My workouts, spec B8) and the "You changed this session" sheet (spec B7).
 *
 *   #template-edit/<id|new>  the template editor (name + exercises, see rx-editor.js)
 *   tpl-open                  preview sheet: Start, Rename, Edit, Duplicate, Delete (Undo)
 *   tpl-from-program          save a program session as a template
 *   report-template           save a finished workout as a template
 *
 * Nothing changes a program or a template silently: every change comes from a button.
 */

import { app, actions, inputs, commit, rerender, go, toast, haptic, withUndo, openSheet, updateSheet, closeSheet, exById } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { rxListHTML } from './rx-editor.js';
import {
  loadLibrary, libraryNow, programOf, sessionOf, sessionPrescriptions, newTemplate, templateRxFromSession,
  rxSetsText, fmtRestShort, sourceOf, updateSource, saveToCopy,
} from './programs.js';
import { workoutFromPrescriptions, restFor } from './workout.js';
import { uid, today, localDateTime, esc } from './util.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const tplById = (id) => app.state.templates.find((t) => t.id === id);
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ================================================================== */
/* Asking for a name                                                   */
/* ================================================================== */

/** A small sheet with one text field. onSave(name) runs with a non-empty name. */
export function askName(title, value, button, onSave) {
  app.ui.askName = onSave;
  openSheet(`<div class="sheet-title">${esc(title)}</div>
    <label class="label" for="ask-name">Name</label>
    <input class="input" id="ask-name" value="${esc(value)}" autocomplete="off" enterkeyhint="done">
    <button class="btn btn-primary" style="margin-top:16px" data-act="ask-name-save">${esc(button)}</button>`, { label: title });
  const el = document.getElementById('ask-name');
  el.focus();
  el.select();
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') actions['ask-name-save'](); });
}
actions['ask-name-save'] = () => {
  const name = document.getElementById('ask-name')?.value.trim();
  if (!name) return toast('Enter a name');
  const cb = app.ui.askName;
  app.ui.askName = null;
  closeSheet();
  cb?.(name);
};

/* ================================================================== */
/* Starting a template                                                 */
/* ================================================================== */

export function startTemplate(id) {
  const t = tplById(id);
  if (!t) return;
  if (app.state.draft) { toast('Finish or discard your current workout first'); return go('#train'); }
  const rxs = t.exercises.filter((rx) => exById(rx.exId));
  if (!rxs.length) return toast('This workout has no exercises');
  app.state.draft = workoutFromPrescriptions(app.state, rxs, today(), {
    programRef: { source: 'template', programId: t.id, sessionId: null }, programName: null, sessionName: t.name, sessionType: 'strength',
  });
  commit();
  haptic(10);
  if (location.hash === '#train') rerender(); else go('#train');
}

/** Start workout → Empty workout / From template (only asked when you have templates). */
export function chooseStartSheet(startEmpty) {
  app.ui.startEmpty = startEmpty;
  openSheet(`<div class="sheet-title">Start workout</div>
    <div class="list">
      <button class="li" data-act="start-empty"><span class="li-icon">${icon('plus', 24)}</span>
        <div class="li-main"><div class="li-title">Empty workout</div><div class="li-sub">Add exercises as you go</div></div></button>
    </div>
    <div class="section-title">From template</div>
    <div class="list">${app.state.templates.map((t) => `<button class="li" data-act="tpl-start" data-id="${t.id}">
      <span class="li-icon">${icon('template', 24)}</span>
      <div class="li-main"><div class="li-title">${esc(t.name)}</div><div class="li-sub">${esc(tplSummary(t))}</div></div></button>`).join('')}</div>`,
  { label: 'Start workout' });
}
actions['start-empty'] = () => { closeSheet(); app.ui.startEmpty?.(); };

const tplSummary = (t) => {
  const names = t.exercises.map((rx) => exById(rx.exId)?.name).filter(Boolean);
  return `${plural(t.exercises.length, 'exercise')}${names.length ? ` · ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}` : ''}`;
};

/* ================================================================== */
/* My workouts: preview and ⋯                                          */
/* ================================================================== */

actions['tpl-open'] = (el) => {
  const t = tplById(el.dataset.id);
  if (!t) return;
  const row = (act, ic, title, cls = '') => `<button class="li${cls}" data-act="${act}" data-id="${t.id}"><span class="li-icon">${icon(ic, 20)}</span>
    <div class="li-main"><div class="li-title">${title}</div></div></button>`;
  openSheet(`<div class="sheet-title">${esc(t.name)}</div>
    <div class="tpl-preview">${t.exercises.map((rx) => `<div class="rx-line"><b>${esc(exById(rx.exId)?.name || 'Exercise')}</b> · ${esc(rxSetsText(rx))} · rest ${fmtRestShort(rx.rest)}</div>
      ${rx.note ? `<div class="rx-note">${esc(rx.note)}</div>` : ''}`).join('') || '<p class="muted">No exercises yet.</p>'}</div>
    <button class="btn btn-primary" style="margin-top:16px" data-act="tpl-start" data-id="${t.id}">${icon('play', 20)}Start</button>
    <div class="list" style="margin-top:16px">
      ${row('tpl-rename', 'pencil', 'Rename')}
      ${row('tpl-edit', 'sliders', 'Edit')}
      ${row('tpl-dup', 'copy', 'Duplicate')}
      ${row('tpl-del', 'trash', 'Delete', ' danger')}
    </div>`, { label: t.name });
};

actions['tpl-start'] = (el) => { closeSheet(); startTemplate(el.dataset.id); };
actions['tpl-edit'] = (el) => { closeSheet(); go(`#template-edit/${el.dataset.id}`); };
actions['tpl-rename'] = (el) => {
  const t = tplById(el.dataset.id);
  askName('Rename workout', t.name, 'Rename', (name) => withUndo(`Renamed to ${name}`, () => {
    const x = tplById(t.id);
    x.name = name;
    x.updatedLocal = localDateTime();
  }));
};
actions['tpl-dup'] = (el) => {
  closeSheet();
  const t = tplById(el.dataset.id);
  withUndo(`Duplicated ${t.name}`, () => {
    app.state.templates.push({ ...clone(t), id: uid(), name: `${t.name} (copy)`, createdLocal: localDateTime(), updatedLocal: localDateTime() });
  });
};
actions['tpl-del'] = (el) => {
  closeSheet();
  const t = tplById(el.dataset.id);
  withUndo(`Deleted ${t.name}`, () => { app.state.templates = app.state.templates.filter((x) => x.id !== t.id); });
};

/* ================================================================== */
/* Making templates from a program session and from a workout          */
/* ================================================================== */

actions['tpl-from-program'] = async (el) => {
  const { src, id, sid } = el.dataset;
  const lib = await loadLibrary().catch(() => null);
  const p = programOf(app.state, lib, src, id);
  const s = sessionOf(p, sid);
  if (!s) return;
  askName('Save as template', s.name, 'Save', (name) => {
    // Catalog keys become your exercises only now (spec B11: lazily).
    const rxs = sessionPrescriptions(app.state, lib, src, s);
    withUndo(`Saved to My workouts: ${name}`, () => newTemplate(app.state, name, rxs));
  });
};

actions['report-template'] = (el) => {
  const session = app.state.sessions.find((s) => s.id === el.dataset.id);
  if (!session) return;
  askName('Save as template', session.sessionName || 'My workout', 'Save', (name) => {
    const rxs = templateRxFromSession(app.state, session, (exId) => restFor(app.state, exId));
    withUndo(`Saved to My workouts: ${name}`, () => newTemplate(app.state, name, rxs));
  });
};

/* ================================================================== */
/* Template editor                                                     */
/* ================================================================== */

export function renderTemplateEdit(id = 'new') {
  const isNew = id === 'new';
  let ed = app.ui.tplEdit;
  if (!ed || ed.id !== id) {
    const t = isNew ? null : tplById(id);
    if (!isNew && !t) { go('#programs'); return; }
    ed = app.ui.tplEdit = { id, name: t?.name || '', exercises: clone(t?.exercises || []) };
    ed.orig = JSON.stringify({ name: ed.name, exercises: ed.exercises }); // to tell whether anything was changed (see app.js)
  }
  app.ui.rxList = ed.exercises;
  document.getElementById('app').innerHTML = `
    ${head({ title: isNew ? 'New workout' : 'Edit workout', back: { href: '#programs', label: 'Programs' } })}
    <div class="list" style="margin-top:24px">
      <div class="field-row"><label for="tpl-name">Name</label>
        <input id="tpl-name" data-input="tpl-name" value="${esc(ed.name)}" placeholder="e.g. Upper A" style="width:60%" autocomplete="off"></div>
    </div>
    <div class="section-title">Exercises<span class="count">${plural(ed.exercises.length, 'exercise')}</span></div>
    ${rxListHTML()}
    <p class="foot-note">Tap an exercise to set its sets, reps or time, rest and note.</p>
    <div class="action-bar"><button class="btn btn-primary" data-act="tpl-save">Save</button></div>`;
}

inputs['tpl-name'] = (el) => { if (app.ui.tplEdit) app.ui.tplEdit.name = el.value; };

actions['tpl-save'] = () => {
  const ed = app.ui.tplEdit;
  if (!ed) return;
  const name = ed.name.trim();
  if (!name) { toast('Give the workout a name'); document.getElementById('tpl-name')?.focus(); return; }
  if (!ed.exercises.length) return toast('Add at least one exercise');
  if (ed.id === 'new') newTemplate(app.state, name, ed.exercises);
  else {
    const t = tplById(ed.id);
    if (!t) return;
    Object.assign(t, { name, exercises: clone(ed.exercises), updatedLocal: localDateTime() });
  }
  commit();
  haptic(10);
  app.ui.tplEdit = null;
  toast(`Saved ${name}`);
  go('#programs');
};

/* ================================================================== */
/* "You changed this session" (spec B7)                                */
/* ================================================================== */

/**
 * Shown over the report after Finish when the workout's structure differs from its program
 * session or template. The workout is already saved; this only decides what happens to the source.
 * app.ui.pendingChange = { sessionId, ref, sessionName, rxs, lines }
 */
export function openChangeSheet() {
  const pc = app.ui.pendingChange;
  if (!pc || pc.shown) return;
  pc.shown = true;
  const lib = libraryNow();
  const src = sourceOf(app.state, lib, pc.ref);
  const btn = (act, label, cls = 'btn-secondary') => `<button class="btn ${cls}" data-act="${act}">${esc(label)}</button>`;
  const lines = pc.lines.length > 6 ? [...pc.lines.slice(0, 5), `and ${pc.lines.length - 5} more`] : pc.lines;
  openSheet(`<div class="sheet-title">You changed this session</div>
    <ul class="bullets change-list">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="small muted">Your workout is saved. Keep these changes for next time?</p>
    <div class="sheet-buttons">
      ${src && pc.ref.source !== 'builtin' ? btn('chg-update', `Update "${src.name}"`, 'btn-primary') : ''}
      ${src && pc.ref.source === 'builtin' ? btn('chg-copy', `Save to my copy of ${src.name}`, 'btn-primary') : ''}
      ${btn('chg-template', 'Save as new workout template')}
      <button class="btn-text muted" data-act="chg-once">Just this once</button>
    </div>`, { label: 'You changed this session', onClose: () => { app.ui.pendingChange = null; } });
}

actions['chg-update'] = () => {
  const pc = app.ui.pendingChange;
  closeSheet();
  if (!pc) return;
  const name = sourceOf(app.state, libraryNow(), pc.ref)?.name || 'program';
  withUndo(`Updated ${name}`, () => updateSource(app.state, pc.ref, pc.rxs));
};

actions['chg-copy'] = async () => {
  const pc = app.ui.pendingChange;
  closeSheet();
  if (!pc) return;
  const lib = await loadLibrary().catch(() => null);
  if (!lib) return toast('The program library could not be loaded');
  const name = `My ${sourceOf(app.state, lib, pc.ref)?.name || 'program'}`;
  withUndo(`Saved to ${name}, now your active program`, () => saveToCopy(app.state, lib, pc.ref, pc.rxs));
};

actions['chg-template'] = () => {
  const pc = app.ui.pendingChange;
  if (!pc) return;
  updateSheet(`<div class="sheet-title">Save as new workout template</div>
    <label class="label" for="ask-name">Name</label>
    <input class="input" id="ask-name" value="${esc(pc.sessionName || 'My workout')}" autocomplete="off" enterkeyhint="done">
    <button class="btn btn-primary" style="margin-top:16px" data-act="chg-template-save">Save</button>`);
  const el = document.getElementById('ask-name');
  el.focus();
  el.select();
};
actions['chg-template-save'] = () => {
  const pc = app.ui.pendingChange;
  const name = document.getElementById('ask-name')?.value.trim();
  if (!name) return toast('Enter a name');
  closeSheet();
  if (!pc) return;
  withUndo(`Saved to My workouts: ${name}`, () => newTemplate(app.state, name, pc.rxs));
};

actions['chg-once'] = () => closeSheet();
