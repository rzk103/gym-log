/**
 * My programs (spec B9): create, customize and edit your own programs.
 *
 *   #program-edit/<id|new>         name, days per week, sessions, order (rotation), suggested week
 *   #session-edit/<programId>:<sessionId>   one session: name, type, minutes, then its exercises
 *                                  (the shared prescription editor) or, for a run, type/duration/note
 *
 * Edits go to a working copy (app.ui.progEdit) and are saved only by Save. Leaving the editor
 * drops unsaved edits, with an Undo toast that brings them back (app.js). Built-in programs are never edited: Customize copies them first.
 */

import { app, actions, inputs, changes, commit, rerender, go, toast, haptic, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { rxListHTML } from './rx-editor.js';
import { duplicateProgram, deleteProgram, sessionOf } from './programs.js';
import { sessionLine, progKey } from './screen-programs.js';
import { askName } from './screen-template.js';
import { RUN_TYPES } from './cardio.js';
import { parseNumber } from './parser.js';
import { uid, localDateTime, esc } from './util.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TYPES = { strength: 'Strength', mobility: 'Mobility', cardio: 'Run' };
const TYPE_ICON = { strength: 'dumbbell', mobility: 'mobility', cardio: 'run' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const clone = (o) => JSON.parse(JSON.stringify(o));

/** The working copy for program `id` ('new' for a new one). */
function working(id) {
  let ed = app.ui.progEdit;
  if (ed && ed.id === id) return ed;
  if (id === 'new') {
    ed = { id, isNew: true, p: { id: uid(), name: '', basedOn: null, daysPerWeek: null, rotation: [], week: null, sessions: [] } };
  } else {
    const p = app.state.programs.find((x) => x.id === id);
    if (!p) return null;
    ed = { id, isNew: false, p: clone(p) };
  }
  ed.orig = JSON.stringify(ed.p); // to tell whether anything was changed (see app.js)
  app.ui.progEdit = ed;
  return ed;
}

/* ================================================================== */
/* Program editor                                                      */
/* ================================================================== */

export function renderProgramEdit(id = 'new') {
  const ed = working(id);
  if (!ed) { go('#programs'); return; }
  const p = ed.p;
  const backHref = ed.isNew ? '#programs' : `#program/${progKey('user', p.id)}`;
  const name = (sid) => sessionOf(p, sid)?.name || 'Removed session';
  const dayOpts = (v) => [['', 'Any'], ...[1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), String(n)])]
    .map(([k, l]) => `<option value="${k}"${String(v ?? '') === k ? ' selected' : ''}>${l}</option>`).join('');

  document.getElementById('app').innerHTML = `
    ${head({ title: ed.isNew ? 'New program' : 'Edit program', back: { href: backHref, label: ed.isNew ? 'Programs' : 'Program' } })}
    <div class="list" style="margin-top:24px">
      <div class="field-row"><label for="pe-name">Name</label>
        <input id="pe-name" data-input="pe-name" value="${esc(p.name)}" placeholder="e.g. My split" style="width:60%" autocomplete="off"></div>
      <div class="field-row"><label for="pe-days">Days per week</label><select id="pe-days" data-change="pe-days">${dayOpts(p.daysPerWeek)}</select></div>
    </div>

    <div class="section-title">Sessions<span class="count">${plural(p.sessions.length, 'session')}</span></div>
    <div class="list">
      ${p.sessions.map((s) => `<a class="li" href="#session-edit/${encodeURIComponent(`${id}:${s.id}`)}">
        <span class="li-icon">${icon(TYPE_ICON[s.type] || 'dumbbell', 24)}</span>
        <div class="li-main"><div class="li-title">${esc(s.name)}</div><div class="li-sub">${esc(TYPES[s.type] || '')} · ${esc(sessionLine(s))}</div></div>
        <span class="chev">${icon('chevronRight')}</span></a>`).join('')}
      <button class="li" data-act="pe-add-session"><span class="li-icon">${icon('plus', 24)}</span>
        <div class="li-main"><div class="li-title">Add session</div></div></button>
    </div>

    <div class="section-title">Order<span class="count">Next up follows this order, then starts again</span></div>
    <div class="list">
      ${p.rotation.map((sid, i) => `<div class="li rot-row">
        <span class="li-num num">${i + 1}</span>
        <div class="li-main"><div class="li-title">${esc(name(sid))}</div></div>
        <button class="icon-btn" data-act="pe-rot-move" data-i="${i}" data-d="-1" aria-label="Move up"${i === 0 ? ' disabled' : ''}>${icon('chevronUp', 20)}</button>
        <button class="icon-btn" data-act="pe-rot-move" data-i="${i}" data-d="1" aria-label="Move down"${i === p.rotation.length - 1 ? ' disabled' : ''}>${icon('chevronDown', 20)}</button>
        <button class="icon-btn" data-act="pe-rot-remove" data-i="${i}" aria-label="Remove from the order">${icon('x', 20)}</button>
      </div>`).join('')}
      ${p.sessions.length ? `<button class="li" data-act="pe-rot-add"><span class="li-icon">${icon('plus', 24)}</span>
        <div class="li-main"><div class="li-title">Add to the order</div><div class="li-sub">A session can come more than once</div></div></button>` : ''}
    </div>

    <div class="section-title">Suggested week</div>
    <div class="list">
      <div class="field-row"><label for="pe-week">Plan the days of the week</label><input type="checkbox" id="pe-week" data-change="pe-week"${p.week ? ' checked' : ''}></div>
      ${p.week ? p.week.map((sid, d) => `<div class="field-row"><label for="pe-day-${d}">${DAYS[d]}</label>
        <select id="pe-day-${d}" data-change="pe-day" data-d="${d}">
          <option value=""${sid ? '' : ' selected'}>Rest</option>
          ${p.sessions.map((s) => `<option value="${esc(s.id)}"${s.id === sid ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select></div>`).join('') : ''}
    </div>
    <p class="foot-note">Optional. Shown as Mon–Sun on the program page; the weekly count uses its training days.</p>
    <div class="action-bar"><button class="btn btn-primary" data-act="pe-save">Save</button></div>`;
}

inputs['pe-name'] = (el) => { if (app.ui.progEdit) app.ui.progEdit.p.name = el.value; };
changes['pe-days'] = (el) => { if (app.ui.progEdit) app.ui.progEdit.p.daysPerWeek = el.value ? Number(el.value) : null; };
changes['pe-week'] = (el) => {
  const p = app.ui.progEdit?.p;
  if (!p) return;
  p.week = el.checked ? DAYS.map((_, d) => p.rotation[d] ?? null) : null;
  rerender();
};
changes['pe-day'] = (el) => { const p = app.ui.progEdit?.p; if (p?.week) p.week[Number(el.dataset.d)] = el.value || null; };

/* ---------- sessions ---------- */

actions['pe-add-session'] = () => {
  openSheet(`<div class="sheet-title">Add session</div>
    <div class="list">${Object.entries(TYPES).map(([k, l]) => `<button class="li" data-act="pe-add-type" data-t="${k}">
      <span class="li-icon">${icon(TYPE_ICON[k], 24)}</span>
      <div class="li-main"><div class="li-title">${l}</div><div class="li-sub">${{
        strength: 'Exercises with sets and reps', mobility: 'Stretches and drills, timed holds', cardio: 'A run: type, duration and a note' }[k]}</div></div></button>`).join('')}
    </div>`, { label: 'Add session' });
};

actions['pe-add-type'] = (el) => {
  const ed = app.ui.progEdit;
  if (!ed) return;
  const type = el.dataset.t;
  const n = ed.p.sessions.length + 1;
  askName(`New ${TYPES[type].toLowerCase()} session`, type === 'cardio' ? 'Easy run' : `Day ${n}`, 'Add', (name) => {
    const s = { id: uid(), name, type, minutes: null };
    if (type === 'cardio') s.cardio = { type: 'run', sessionType: 'Easy', durationMin: [30, 45] };
    else s.exercises = [];
    ed.p.sessions.push(s);
    ed.p.rotation.push(s.id);
    go(`#session-edit/${encodeURIComponent(`${ed.id}:${s.id}`)}`);
  });
};

/* ---------- order ---------- */

actions['pe-rot-move'] = (el) => {
  const rot = app.ui.progEdit?.p.rotation;
  const i = Number(el.dataset.i), j = i + Number(el.dataset.d);
  if (!rot || j < 0 || j >= rot.length) return;
  [rot[i], rot[j]] = [rot[j], rot[i]];
  rerender();
};
actions['pe-rot-remove'] = (el) => {
  const rot = app.ui.progEdit?.p.rotation;
  const i = Number(el.dataset.i);
  const [gone] = rot.splice(i, 1);
  rerender();
  toast('Removed from the order', { undo: () => { rot.splice(i, 0, gone); rerender(); } });
};
actions['pe-rot-add'] = () => {
  const p = app.ui.progEdit?.p;
  if (!p) return;
  openSheet(`<div class="sheet-title">Add to the order</div>
    <div class="list">${p.sessions.map((s) => `<button class="li" data-act="pe-rot-pick" data-sid="${esc(s.id)}">
      <span class="li-icon">${icon(TYPE_ICON[s.type] || 'dumbbell', 24)}</span>
      <div class="li-main"><div class="li-title">${esc(s.name)}</div></div></button>`).join('')}</div>`, { label: 'Add to the order' });
};
actions['pe-rot-pick'] = (el) => { app.ui.progEdit?.p.rotation.push(el.dataset.sid); closeSheet(); rerender(); };

/* ---------- save ---------- */

/** Problems that stop a save, or ''. */
export function programProblem(p) {
  if (!p.name.trim()) return 'Give the program a name';
  if (!p.sessions.length) return 'Add at least one session';
  if (p.sessions.some((s) => !s.name.trim())) return 'Every session needs a name';
  const empty = p.sessions.find((s) => s.type !== 'cardio' && !s.exercises?.length);
  if (empty) return `${empty.name} has no exercises yet`;
  if (!p.rotation.length) return 'Put at least one session in the order';
  return '';
}

actions['pe-save'] = () => {
  const ed = app.ui.progEdit;
  if (!ed) return;
  const p = ed.p;
  const problem = programProblem(p);
  if (problem) return toast(problem);
  p.name = p.name.trim();
  const now = localDateTime();
  if (ed.isNew) app.state.programs.push({ ...clone(p), createdLocal: now, updatedLocal: now });
  else {
    const i = app.state.programs.findIndex((x) => x.id === p.id);
    if (i < 0) return toast('This program was deleted');
    app.state.programs[i] = { ...clone(p), createdLocal: app.state.programs[i].createdLocal, updatedLocal: now };
    const a = app.state.activeProgram;
    if (a?.source === 'user' && a.programId === p.id) a.rotationIndex %= p.rotation.length;
  }
  commit();
  haptic(10);
  app.ui.progEdit = null;
  toast(`Saved ${p.name}`);
  go(`#program/${progKey('user', p.id)}`);
};

/* ---------- ⋯ on your program's page: Edit, Duplicate, Delete ---------- */

actions['prog-user-menu'] = (el) => {
  const id = el.dataset.id;
  const p = app.state.programs.find((x) => x.id === id);
  if (!p) return;
  const row = (act, ic, title, cls = '') => `<button class="li${cls}" data-act="${act}" data-id="${esc(id)}"><span class="li-icon">${icon(ic, 20)}</span>
    <div class="li-main"><div class="li-title">${title}</div></div></button>`;
  openSheet(`<div class="sheet-title">${esc(p.name)}</div>
    <div class="list">${row('prog-open-edit', 'pencil', 'Edit')}${row('prog-dup', 'copy', 'Duplicate')}</div>
    <div class="list" style="margin-top:12px">${row('prog-del', 'trash', 'Delete program', ' danger')}</div>`, { label: p.name });
};
actions['prog-dup'] = (el) => {
  closeSheet();
  let copy;
  withUndo('Duplicated', () => { copy = duplicateProgram(app.state, el.dataset.id); });
  go(`#program/${progKey('user', copy.id)}`);
};
actions['prog-del'] = (el) => {
  closeSheet();
  const p = app.state.programs.find((x) => x.id === el.dataset.id);
  const wasActive = app.state.activeProgram?.source === 'user' && app.state.activeProgram.programId === p.id;
  go('#programs');
  withUndo(`Deleted ${p.name}${wasActive ? '. Program stopped' : ''}`, () => deleteProgram(app.state, p.id));
};

/* ================================================================== */
/* Session editor                                                      */
/* ================================================================== */

export function renderSessionEdit(arg = '') {
  const [pid, sid] = arg.split(':');
  const ed = working(pid);
  const s = ed && sessionOf(ed.p, sid);
  if (!s) { go(ed ? `#program-edit/${pid}` : '#programs'); return; }
  const back = `#program-edit/${pid}`;
  const i = ed.p.sessions.indexOf(s);
  const c = s.cardio;
  const body = s.type === 'cardio'
    ? `<div class="section-title">Run</div>
      <div class="list">
        <div class="field-row"><label for="se-rt">Run type</label><select id="se-rt" data-change="se-cardio" data-f="sessionType" data-sid="${esc(s.id)}">
          ${Object.values(RUN_TYPES).map((l) => `<option${l.toLowerCase() === String(c.sessionType).toLowerCase() ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field-row"><label for="se-d1">Duration (min)</label>
          <input id="se-d1" class="rx-num" inputmode="numeric" data-change="se-cardio" data-f="d1" data-sid="${esc(s.id)}" value="${c.durationMin[0]}" aria-label="Shortest">
          <span class="muted" aria-hidden="true">–</span>
          <input id="se-d2" class="rx-num" inputmode="numeric" data-change="se-cardio" data-f="d2" data-sid="${esc(s.id)}" value="${c.durationMin[1]}" aria-label="Longest"></div>
      </div>
      <label class="section-title" for="se-note">Note</label>
      <textarea class="input" id="se-note" data-change="se-cardio" data-f="note" data-sid="${esc(s.id)}" placeholder="e.g. conversational pace, nose breathing">${esc(c.note || '')}</textarea>`
    : `<div class="section-title">Exercises<span class="count">${plural(s.exercises.length, 'exercise')}</span></div>
      ${(app.ui.rxList = s.exercises, rxListHTML())}`;

  document.getElementById('app').innerHTML = `
    ${head({ title: s.name || 'Session', sub: esc(ed.p.name || 'New program'), back: { href: back, label: 'Program' } })}
    <div class="list" style="margin-top:24px">
      <div class="field-row"><label for="se-name">Name</label>
        <input id="se-name" data-input="se-name" data-sid="${esc(s.id)}" value="${esc(s.name)}" style="width:60%" autocomplete="off"></div>
      ${s.type === 'cardio' ? '' : `<div class="field-row"><label for="se-type">Type</label><select id="se-type" data-change="se-type" data-sid="${esc(s.id)}">
        ${['strength', 'mobility'].map((t) => `<option value="${t}"${t === s.type ? ' selected' : ''}>${TYPES[t]}</option>`).join('')}</select></div>`}
      <div class="field-row"><label for="se-min">About (min)</label>
        <input id="se-min" inputmode="numeric" data-change="se-min" data-sid="${esc(s.id)}" value="${s.minutes ?? ''}" placeholder="Optional"></div>
    </div>
    ${body}
    <div class="btn-row" style="margin-top:24px">
      <button class="btn btn-secondary" data-act="se-move" data-sid="${esc(s.id)}" data-d="-1"${i === 0 ? ' disabled' : ''}>${icon('chevronUp', 20)}Move up</button>
      <button class="btn btn-secondary" data-act="se-move" data-sid="${esc(s.id)}" data-d="1"${i === ed.p.sessions.length - 1 ? ' disabled' : ''}>${icon('chevronDown', 20)}Move down</button>
    </div>
    <div class="list" style="margin-top:16px"><button class="li danger" data-act="se-delete" data-sid="${esc(s.id)}">
      <span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Delete session</div></div></button></div>
    <div class="action-bar"><a class="btn btn-primary" href="${back}">Done</a></div>`;
}

const edSession = (el) => sessionOf(app.ui.progEdit?.p, el.dataset.sid);
inputs['se-name'] = (el) => { const s = edSession(el); if (s) s.name = el.value; };
changes['se-name'] = (el) => { const s = edSession(el); if (s && !el.value.trim()) { toast('Give the session a name'); } };
changes['se-type'] = (el) => { const s = edSession(el); if (s) s.type = el.value; };
changes['se-min'] = (el) => { const s = edSession(el); if (!s) return; const n = parseNumber(el.value); s.minutes = n > 0 ? Math.round(n) : null; };
changes['se-cardio'] = (el) => {
  const c = edSession(el)?.cardio;
  if (!c) return;
  const f = el.dataset.f;
  if (f === 'sessionType') c.sessionType = el.value;
  if (f === 'note') { const v = el.value.trim(); if (v) c.note = v; else delete c.note; }
  if (f === 'd1' || f === 'd2') {
    const a = parseNumber(document.getElementById('se-d1').value), b = parseNumber(document.getElementById('se-d2').value);
    if (!(a > 0 && b >= a)) { toast('Duration: shortest must be at most the longest'); return; }
    c.durationMin = [Math.round(a), Math.round(b)];
  }
};

actions['se-move'] = (el) => {
  const ss = app.ui.progEdit?.p.sessions;
  const i = ss.findIndex((x) => x.id === el.dataset.sid), j = i + Number(el.dataset.d);
  if (i < 0 || j < 0 || j >= ss.length) return;
  [ss[i], ss[j]] = [ss[j], ss[i]];
  rerender();
};

actions['se-delete'] = (el) => {
  const ed = app.ui.progEdit;
  if (!ed) return;
  const before = clone(ed.p);
  const sid = el.dataset.sid;
  const name = sessionOf(ed.p, sid)?.name || 'Session';
  ed.p.sessions = ed.p.sessions.filter((s) => s.id !== sid);
  ed.p.rotation = ed.p.rotation.filter((x) => x !== sid);
  if (ed.p.week) ed.p.week = ed.p.week.map((x) => (x === sid ? null : x));
  go(`#program-edit/${ed.id}`);
  toast(`Deleted ${name}`, { undo: () => { if (app.ui.progEdit === ed) { ed.p = before; rerender(); } } });
};
