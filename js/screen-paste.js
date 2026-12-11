/**
 * Paste from notes (full screen) → Preview (editable exercise / set blocks) → Save session.
 * The same editor edits a saved session (#edit/<id>).
 */

import { app, actions, inputs, changes, commit, rerender, go, toast, haptic } from './core.js';
import { icon } from './icons.js';
import { head, openExercisePicker, datePick } from './ui.js';
import { blocksHTML } from './sets-ui.js';
import { parseWorkoutText } from './parser.js';
import { blocksFromParsed, blocksFromSession, newBlock, validateBlock, blocksToEntries } from './editor.js';
import { today, fmtDate, esc, uid } from './util.js';

const PASTE_KEY = 'gymlog.pasteText';
const PLACEHOLDER = `Lat machine : 70 → 10, 10, 8
Smith squat: 2×30 → 8, 8, 7
Hex bar 2x20 6 6 6
Incline bench press 26kg 3x10
Brachi 22,5 : 12 10 9`;

/** #paste and #paste/preview */
export function renderPaste(arg) {
  if (arg === 'preview' && app.ui.editor?.kind === 'paste') return renderEditor();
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
    exercises: blocksFromParsed(res.rows),
    skipped: res.skipped.filter((s) => !s.reason.startsWith('date')),
  };
  go('#paste/preview');
};

/** #edit/<sessionId> */
export function renderEditSession(id) {
  const session = app.state.sessions.find((s) => s.id === id);
  if (!session) { document.getElementById('app').innerHTML = `${head({ title: 'Not found', back: { href: '#history', label: 'History' } })}`; return; }
  if (app.ui.editor?.kind !== 'edit' || app.ui.editor.sessionId !== id) {
    app.ui.editor = { kind: 'edit', sessionId: id, date: session.date, exercises: blocksFromSession(app.state, session), skipped: [] };
  }
  renderEditor();
}

/* ------------------------------------------------------------------ */
/* Editor: same exercise / set blocks as the live workout              */
/* ------------------------------------------------------------------ */

function renderEditor() {
  const ed = app.ui.editor;
  const isPaste = ed.kind === 'paste';
  const flagged = ed.exercises.filter((b) => validateBlock(b).level !== 'ok').length;
  const sets = ed.exercises.reduce((a, b) => a + b.sets.filter((x) => (b.kind === 'timed' ? x.sec > 0 : x.reps > 0)).length, 0);
  document.getElementById('app').innerHTML = `
    ${head({
      title: isPaste ? 'Preview' : 'Edit workout',
      sub: `${ed.exercises.length} exercise${ed.exercises.length === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}${flagged ? ` · <span class="warn">${flagged} to check</span>` : ''}`,
      back: isPaste ? { href: '#paste', label: 'Edit text' } : { href: `#report/${ed.sessionId}`, label: 'Report' },
    })}
    <div class="list" style="margin-top:16px"><div class="field-row"><label for="ed-date">Date</label>
      ${datePick(ed.date, `id="ed-date" data-change="ed-date" max="${today()}"`)}</div></div>
    <div class="editor-blocks">${blocksHTML(ed, 'editor')}</div>
    <button class="btn btn-secondary" data-act="ed-add-exercise" style="margin-top:16px">${icon('plus', 20)}Add exercise</button>
    ${ed.skipped.length ? `<div class="section-title">Ignored lines</div>${ed.skipped.map((s) =>
      `<div class="ignored">Line ${s.lineNo} · ${esc(s.line)} <span class="faint">— ${esc(s.reason)}</span></div>`).join('')}` : ''}
    <div class="action-bar"><div class="btn-row">
      <button class="btn btn-primary" data-act="table-save">${isPaste ? 'Save session' : 'Save changes'}</button></div></div>`;
}

changes['ed-date'] = (el) => { if (el.value) app.ui.editor.date = el.value; };

actions['ed-add-exercise'] = () => openExercisePicker({
  onPick: (id) => {
    const block = newBlock(app.state, id);
    app.ui.editor.exercises.push(block);
    rerender();
    document.querySelector(`.ex-block[data-b="${block.key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
});

actions['table-save'] = () => {
  const ed = app.ui.editor;
  if (!ed.exercises.length) return toast(ed.kind === 'paste' ? 'Nothing to save' : 'No exercises left. To remove the workout, delete it from its report.');
  const res = blocksToEntries(app.state, ed.exercises);
  if (res.errors) {
    rerender();
    document.querySelector('.ex-block.flag')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return toast(`Fix ${res.errors} highlighted exercise${res.errors > 1 ? 's' : ''} first`);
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
