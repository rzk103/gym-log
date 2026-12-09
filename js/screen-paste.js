/**
 * Paste from notes (full screen) → Preview (editable parsed table) → Save session.
 * The same table edits a saved session (#edit/<id>).
 */

import { app, actions, inputs, changes, commit, rerender, go, exById, toast, openSheet, closeSheet, haptic } from './core.js';
import { icon } from './icons.js';
import { head, exerciseOptions, fmtLoadValue, totalOf } from './ui.js';
import { parseWorkoutText } from './parser.js';
import { rowFromParsed, rowsFromEntry, validateRow, rowValues, rowsToEntries, blankRow } from './editor.js';
import { GROUPS } from './library.js';
import { today, fmtDate, fmtNum, esc, uid } from './util.js';

const PASTE_KEY = 'gymlog.pasteText';
const PLACEHOLDER = `Lat machine : 70 → 10, 10, 8
Smith squat: 2×30 → 8, 8, 7
Hex bar 2x20 6 6 6
Incline bench press 26kg 3x10
Brachi 22,5 : 12 10 9`;

/** #paste and #paste/preview */
export function renderPaste(arg) {
  if (arg === 'preview' && app.ui.editor?.kind === 'paste') return renderTable();
  document.getElementById('app').innerHTML = `
    <div class="nav-row"><a class="nav-back" href="#train">${icon('chevronLeft', 24)}Train</a>
      <button class="btn-text" data-act="paste-clipboard">${icon('clipboard', 18)}Paste</button></div>
    <header class="head" style="min-height:0;padding-top:0"><h1>Paste from notes</h1></header>
    <textarea class="paste-area" id="paste-text" data-input="paste-text" placeholder="${esc(PLACEHOLDER)}" spellcheck="false" autocapitalize="sentences" aria-label="Workout notes">${esc(localStorage.getItem(PASTE_KEY) || '')}</textarea>
    <div class="action-bar"><div class="btn-row"><button class="btn btn-primary" data-act="paste-preview">Preview</button></div></div>`;
}

inputs['paste-text'] = (el) => localStorage.setItem(PASTE_KEY, el.value);

actions['paste-clipboard'] = async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t) return toast('Clipboard is empty');
    localStorage.setItem(PASTE_KEY, t);
    document.getElementById('paste-text').value = t;
  } catch {
    toast('Long-press the text area and choose Paste');
  }
};

actions['paste-preview'] = () => {
  const text = document.getElementById('paste-text').value;
  if (!text.trim()) return toast('Paste your notes first');
  const res = parseWorkoutText(text, app.state.exercises, { refDate: today() });
  app.ui.editor = {
    kind: 'paste',
    date: res.date || today(),
    rows: res.rows.map(rowFromParsed),
    skipped: res.skipped.filter((s) => !s.reason.startsWith('date')),
  };
  go('#paste/preview');
};

/** #edit/<sessionId> */
export function renderEditSession(id) {
  const session = app.state.sessions.find((s) => s.id === id);
  if (!session) { document.getElementById('app').innerHTML = `${head({ title: 'Not found', back: { href: '#history', label: 'History' } })}`; return; }
  if (app.ui.editor?.kind !== 'edit' || app.ui.editor.sessionId !== id) {
    app.ui.editor = { kind: 'edit', sessionId: id, date: session.date, rows: session.entries.flatMap((e) => rowsFromEntry(app.state, e)), skipped: [] };
  }
  renderTable();
}

/* ------------------------------------------------------------------ */
/* Editable table                                                      */
/* ------------------------------------------------------------------ */

function rowHTML(r, i) {
  const { ex, load, reps, total } = rowValues(app.state, r);
  const name = r.exId === '__new' ? `New: ${r.newName || '?'}` : ex?.name || 'Choose exercise';
  const flag = r.level !== 'ok';
  const kg = load == null ? '–' : r.perSide ? fmtLoadValue(load, { perSide: true }) : fmtNum(load, 2);
  return `<button class="prev-row${flag ? ' flag' : ''}" data-act="row-edit" data-i="${i}">
    <div class="c-name"><div class="t">${esc(name)}</div>
      ${r.raw ? `<div class="raw">${esc(r.raw)}</div>` : ''}
      ${flag ? `<div class="fix">${r.level === 'error' ? 'Fix: ' : 'Check: '}${esc(r.issues.join(' · '))}</div>` : ''}</div>
    <div class="c-num">${esc(kg)}${r.perSide && total != null ? `<small>≈ ${fmtNum(total)} kg</small>` : ''}</div>
    <div class="c-num">${reps.length ? esc(reps.join(', ')) : '–'}<small>${reps.length ? `${reps.length} set${reps.length > 1 ? 's' : ''}` : ''}</small></div>
    <span class="faint">${icon('chevronRight', 18)}</span>
  </button>`;
}

function renderTable() {
  const ed = app.ui.editor;
  const isPaste = ed.kind === 'paste';
  const flagged = ed.rows.filter((r) => r.level !== 'ok').length;
  document.getElementById('app').innerHTML = `
    ${head({
      title: isPaste ? 'Preview' : 'Edit session',
      sub: `${ed.rows.length} line${ed.rows.length === 1 ? '' : 's'}${flagged ? ` · <span class="warn">${flagged} to check</span>` : ''}`,
      back: isPaste ? { href: '#paste', label: 'Edit text' } : { href: `#report/${ed.sessionId}`, label: 'Report' },
    })}
    <div class="field-row" style="border-top:1px solid var(--line)"><label for="ed-date">Date</label>
      <input type="date" id="ed-date" data-change="ed-date" value="${ed.date}" max="${today()}"></div>
    <div class="prev-table" style="margin-top:16px">
      <div class="prev-head"><span>Exercise</span><span>kg</span><span>Reps</span><span></span></div>
      ${ed.rows.map(rowHTML).join('')}
    </div>
    <button class="btn-text" data-act="row-add">${icon('plus', 18)}Add line</button>
    ${ed.skipped.length ? `<div class="section-title">Ignored lines</div>${ed.skipped.map((s) =>
      `<div class="ignored">Line ${s.lineNo} · ${esc(s.line)} <span class="faint">— ${esc(s.reason)}</span></div>`).join('')}` : ''}
    <div class="action-bar"><div class="btn-row">
      <button class="btn btn-primary" data-act="table-save">${isPaste ? 'Save session' : 'Save changes'}</button></div></div>`;
}

changes['ed-date'] = (el) => { if (el.value) app.ui.editor.date = el.value; };

actions['row-add'] = () => {
  app.ui.editor.rows.push(blankRow());
  rerender();
  actions['row-edit']({ dataset: { i: String(app.ui.editor.rows.length - 1) } });
};

/* Row editor sheet (system keyboard is fine here: this isn't the between-sets flow). */
function rowSheetHTML(i) {
  const r = app.ui.editor.rows[i];
  const isNew = r.exId === '__new';
  return `<div class="sheet-title">${r.raw ? 'Fix line' : 'Line'}</div>
    ${r.raw ? `<div class="raw small faint" style="font-family:ui-monospace,Menlo,monospace;margin-bottom:8px">${esc(r.raw)}</div>` : ''}
    <label class="label" for="re-ex">Exercise</label>
    <select class="input" id="re-ex" data-change="re-ex" data-i="${i}">${exerciseOptions(r.exId, { allowNew: true, newName: r.newName })}</select>
    ${isNew ? `<label class="label" for="re-name">New exercise name</label>
      <input class="input" id="re-name" data-input="re-field" data-f="newName" data-i="${i}" value="${esc(r.newName)}">
      <div class="label">Muscle group</div>
      <div class="chips">${GROUPS.map((g) => `<button class="chip${g === r.newGroup ? ' on' : ''}" data-act="re-group" data-i="${i}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">
      <div><label class="label" for="re-kg">${r.perSide ? 'kg per side' : 'kg'}</label>
        <input class="input" id="re-kg" inputmode="decimal" data-input="re-field" data-f="loadText" data-i="${i}" value="${esc(r.loadText)}" placeholder="Bodyweight"></div>
      <div><label class="label" for="re-reps">Reps per set</label>
        <input class="input" id="re-reps" inputmode="decimal" data-input="re-field" data-f="repsText" data-i="${i}" value="${esc(r.repsText)}" placeholder="10, 10, 8"></div>
    </div>
    <p class="small warn" id="re-issues" style="margin-top:8px;min-height:18px">${esc(r.issues.join(' · '))}</p>
    <div class="btn-row"><button class="btn" data-act="row-remove" data-i="${i}">${icon('trash', 18)}Remove</button>
      <button class="btn btn-primary" data-act="row-done">Done</button></div>`;
}

actions['row-edit'] = (el) => {
  const i = Number(el.dataset.i);
  openSheet(rowSheetHTML(i), { label: 'Edit line', onClose: () => rerender() });
};

function revalidate(i) {
  const r = app.ui.editor.rows[i];
  Object.assign(r, validateRow(r));
  const el = document.getElementById('re-issues');
  if (el) el.textContent = r.issues.join(' · ');
}

changes['re-ex'] = (el) => {
  const i = Number(el.dataset.i);
  const r = app.ui.editor.rows[i];
  r.exId = el.value;
  const ex = exById(r.exId);
  if (ex) r.perSide = !!ex.perSide;
  revalidate(i);
  const panel = document.querySelector('#sheet .sheet-panel');
  if (panel) panel.innerHTML = `<div class="sheet-handle"></div>${rowSheetHTML(i)}`;
};
inputs['re-field'] = (el) => {
  const i = Number(el.dataset.i);
  app.ui.editor.rows[i][el.dataset.f] = el.value;
  revalidate(i);
};
actions['re-group'] = (el) => {
  const i = Number(el.dataset.i);
  app.ui.editor.rows[i].newGroup = el.dataset.g;
  el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
  revalidate(i);
};
actions['row-done'] = () => closeSheet();
actions['row-remove'] = (el) => {
  const i = Number(el.dataset.i);
  const ed = app.ui.editor;
  const [removed] = ed.rows.splice(i, 1);
  closeSheet();
  haptic(10);
  toast('Line removed', { undo: () => { ed.rows.splice(i, 0, removed); rerender(); } });
};

actions['table-save'] = () => {
  const ed = app.ui.editor;
  if (!ed.rows.length) return toast('Nothing to save');
  const res = rowsToEntries(app.state, ed.rows);
  if (res.errors) {
    rerender();
    return toast(`Fix ${res.errors} highlighted line${res.errors > 1 ? 's' : ''} first`);
  }
  let id;
  if (ed.kind === 'paste') {
    const s = { id: uid(), date: ed.date, createdAt: Date.now(), entries: res.entries };
    app.state.sessions.push(s);
    id = s.id;
    localStorage.removeItem(PASTE_KEY);
  } else {
    const s = app.state.sessions.find((x) => x.id === ed.sessionId);
    s.entries = res.entries;
    s.date = ed.date;
    id = s.id;
  }
  commit();
  app.ui.editor = null;
  haptic(10);
  toast(ed.kind === 'paste' ? `Saved · ${fmtDate(ed.date)}` : 'Changes saved');
  go(`#report/${id}`);
};

export { totalOf };
