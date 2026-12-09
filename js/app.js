/**
 * Gym Log — UI layer.
 *
 * Hash routes:
 *   #log            paste notes / quick log
 *   #history        list of sessions
 *   #report/<id>    session report (copy, edit, delete)
 *   #edit/<id>      edit a saved session
 *   #progress       charts per exercise
 *   #body           body weight
 *   #library        exercises + settings + backup
 *   #exercise/<id>  edit one exercise ("new" to add)
 *
 * Rendering is plain template strings (always escaped with esc()) and
 * event delegation via data-act / data-field attributes.
 */

import { GROUPS, EQUIPMENT } from './library.js';
import { loadState, saveState, exportJSON, importJSON, defaultState } from './store.js';
import { parseWorkoutText, parseRepsText, parseNumber } from './parser.js';
import {
  exerciseHistory, entryStats, groupSets, fmtEntrySets, setLoad, sortedSessions,
  bodyweightAnalysis, rollingAverage,
} from './stats.js';
import { buildReport, reportText, signed, weekInProgress } from './report.js';
import { lineChart, SERIES_COLORS } from './chart.js';
import { today, fmtDate, fmtNum, esc, uid, addDays, weekStart } from './util.js';

/* ================================================================== */
/* State & helpers                                                     */
/* ================================================================== */

let state = loadState();

/** UI-only state (not saved, except where noted). */
const ui = {
  logMode: localStorage.getItem('gymlog.mode') || 'paste', // 'paste' | 'quick'
  editor: null,        // row editor for paste preview / session edit (see newEditor)
  progressEx: null,    // exercise id shown in Progress
  qlSearch: '',        // quick-log exercise filter
};

const $app = document.getElementById('app');
const $title = document.getElementById('title');
const $back = document.getElementById('back');

function commit() { saveState(state); }
const exById = (id) => state.exercises.find((e) => e.id === id);
const go = (hash) => { location.hash = hash; };

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/** <option>s for an exercise <select>, grouped by muscle. */
function exerciseOptions(selected, { allowNew = false, newName = '' } = {}) {
  let html = selected ? '' : '<option value="" selected>— choose —</option>';
  const groups = [...new Set([...GROUPS, ...state.exercises.map((e) => e.group)])];
  for (const g of groups) {
    const exs = state.exercises.filter((e) => e.group === g);
    if (!exs.length) continue;
    html += `<optgroup label="${esc(g)}">` +
      exs.map((e) => `<option value="${e.id}"${e.id === selected ? ' selected' : ''}>${esc(e.name)}</option>`).join('') +
      '</optgroup>';
  }
  if (allowNew) {
    html += `<option value="__new"${selected === '__new' ? ' selected' : ''}>＋ New exercise${newName ? `: ${esc(newName)}` : ''}</option>`;
  }
  return html;
}

function groupOptions(selected, placeholder = true) {
  return (placeholder && !selected ? '<option value="">— muscle group —</option>' : '') +
    GROUPS.map((g) => `<option${g === selected ? ' selected' : ''}>${esc(g)}</option>`).join('');
}

/** Save a new session, offering to merge into an existing one on the same date. */
function storeSession(date, entries) {
  const same = state.sessions.find((s) => s.date === date);
  if (same && confirm(`You already have a session on ${fmtDate(date)}.\n\nOK = add these exercises to it\nCancel = save as a separate session`)) {
    same.entries.push(...entries);
    commit();
    return same;
  }
  const s = { id: uid(), date, createdAt: Date.now(), entries };
  state.sessions.push(s);
  commit();
  return s;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for older browsers / non-secure contexts
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/* ================================================================== */
/* Router                                                              */
/* ================================================================== */

const ROUTES = {
  log: { title: 'Log workout', tab: 'log', render: renderLog },
  history: { title: 'History', tab: 'history', render: renderHistory },
  report: { title: 'Session report', tab: 'history', render: renderReport, back: '#history' },
  edit: { title: 'Edit session', tab: 'history', render: renderEditSession, back: null },
  progress: { title: 'Progress', tab: 'progress', render: renderProgress },
  body: { title: 'Body weight', tab: 'body', render: renderBody },
  library: { title: 'Library & settings', tab: 'library', render: renderLibrary },
  exercise: { title: 'Exercise', tab: 'library', render: renderExerciseForm, back: '#library' },
};

function render() {
  const [name, arg] = (location.hash.slice(1) || 'log').split('/');
  const route = ROUTES[name] || ROUTES.log;
  $title.textContent = route.title;
  $back.hidden = route.back === undefined;
  $back.onclick = () => (route.back ? go(route.back) : history.back());
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === route.tab));
  route.render(arg ? decodeURIComponent(arg) : undefined);
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ================================================================== */
/* Event delegation                                                    */
/* ================================================================== */

const actions = {};   // data-act="name" -> handler(el, event)
const inputs = {};    // data-input="name" -> handler(el, event) on 'input'
const changes = {};   // data-change="name" -> handler(el, event) on 'change'

$app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el, ev);
});
$app.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-input]');
  if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, ev);
});
$app.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el, ev);
});

/* ================================================================== */
/* Shared row editor (paste preview + session edit)                    */
/* ================================================================== */
/*
 * Editor row = one exercise at one load:
 *   { key, raw, exId ('' | id | '__new'), newName, newGroup, perSide, loadText, repsText, issues[], level, touched }
 */

function newEditor(kind, date, rows, extra = {}) {
  return { kind, date, rows, skipped: [], ...extra };
}

/** Parser row -> editor row. */
function rowFromParsed(r) {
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
    touched: false,
  };
}

/** Saved entry -> editor rows (one per load group). */
function rowsFromEntry(entry) {
  const ex = exById(entry.exId);
  return groupSets(entry, ex).map((g) => ({
    key: uid(),
    raw: '',
    exId: ex ? entry.exId : '',
    newName: '', newGroup: '',
    perSide: g.set.side != null,
    loadText: fmtNum(g.set.side != null ? g.set.side : (g.set.w || 0), 2),
    repsText: g.reps.join(', '),
    issues: ex ? [] : ['exercise was deleted — choose one'],
    level: ex ? 'ok' : 'error',
    touched: false,
  }));
}

/** Live validation once the user has edited a row. */
function validateRow(row) {
  const issues = [];
  let level = 'ok';
  const err = (m) => { issues.push(m); level = 'error'; };
  const warn = (m) => { issues.push(m); if (level === 'ok') level = 'warn'; };
  if (!row.exId) err('choose an exercise');
  if (row.exId === '__new') {
    if (!row.newName.trim()) err('name the new exercise');
    if (!row.newGroup) err('choose a muscle group');
  }
  const load = row.loadText.trim() === '' ? null : parseNumber(row.loadText);
  if (row.loadText.trim() !== '' && load == null) err('weight is not a number');
  else if (load == null) warn('no weight (bodyweight?)');
  if (!parseRepsText(row.repsText).length) err('no reps');
  return { issues, level };
}

function rowSummary(row) {
  const load = parseNumber(row.loadText);
  const reps = parseRepsText(row.repsText);
  const ex = exById(row.exId);
  const parts = [`${reps.length} set${reps.length === 1 ? '' : 's'}`];
  if (row.perSide && load != null) {
    const bar = ex?.bar || 0;
    parts.push(`2×${fmtNum(load, 2)} + ${fmtNum(bar)} bar = ${fmtNum(2 * load + bar)} kg`);
  }
  if (load != null && reps.length) {
    const total = row.perSide ? 2 * load + (ex?.bar || 0) : load;
    parts.push(`volume ${Math.round(total * reps.reduce((a, b) => a + b, 0))} kg`);
  }
  return parts.join(' · ');
}

function rowHTML(row, i) {
  const isNew = row.exId === '__new';
  return `
  <div class="prow ${row.level}" data-i="${i}">
    <div class="spread">
      <div class="raw">${row.raw ? esc(row.raw) : '&nbsp;'}</div>
      <button class="del" data-act="row-del" data-i="${i}" aria-label="Remove row">✕</button>
    </div>
    <div class="fields">
      <div class="ex-field"><label>Exercise</label>
        <select data-change="row-ex" data-i="${i}">${exerciseOptions(row.exId, { allowNew: true, newName: row.newName })}</select></div>
      <div><label>${row.perSide ? 'kg / side' : 'kg'}</label>
        <input data-input="row-field" data-f="loadText" data-i="${i}" inputmode="decimal" value="${esc(row.loadText)}" placeholder="BW"></div>
      <div><label>Reps / set</label>
        <input data-input="row-field" data-f="repsText" data-i="${i}" inputmode="decimal" value="${esc(row.repsText)}" placeholder="10, 10, 8"></div>
    </div>
    ${isNew ? `
    <div class="grid2" style="margin-top:8px">
      <div><label>New exercise name</label><input data-input="row-field" data-f="newName" data-i="${i}" value="${esc(row.newName)}"></div>
      <div><label>Muscle group</label><select data-change="row-group" data-i="${i}">${groupOptions(row.newGroup)}</select></div>
    </div>` : ''}
    <div class="total" data-summary="${i}">${esc(rowSummary(row))}</div>
    <div class="issues" data-issues="${i}">${row.issues.map(esc).join(' · ')}</div>
  </div>`;
}

function editorRowsHTML(ed) {
  return ed.rows.map(rowHTML).join('') +
    `<button class="btn-block" data-act="row-add">＋ Add exercise row</button>`;
}

/** Re-render a single row in place (after a select change). */
function refreshRow(i) {
  const el = $app.querySelector(`.prow[data-i="${i}"]`);
  if (el) el.outerHTML = rowHTML(ui.editor.rows[i], i);
  refreshEditorCounts();
}

/** Update the class/issue/summary of a row without re-rendering (keeps keyboard focus). */
function touchRow(i) {
  const row = ui.editor.rows[i];
  row.touched = true;
  Object.assign(row, validateRow(row));
  const el = $app.querySelector(`.prow[data-i="${i}"]`);
  if (!el) return;
  el.className = `prow ${row.level}`;
  el.querySelector(`[data-issues="${i}"]`).textContent = row.issues.join(' · ');
  el.querySelector(`[data-summary="${i}"]`).textContent = rowSummary(row);
  refreshEditorCounts();
}

function refreshEditorCounts() {
  const el = document.getElementById('ed-counts');
  if (!el || !ui.editor) return;
  const c = { ok: 0, warn: 0, error: 0 };
  ui.editor.rows.forEach((r) => { c[r.level]++; });
  el.innerHTML = `<span><span class="dot" style="background:var(--good)"></span>${c.ok} ok</span>
    <span><span class="dot" style="background:var(--warn)"></span>${c.warn} to check</span>
    <span><span class="dot" style="background:var(--bad)"></span>${c.error} unreadable</span>`;
}

changes['row-ex'] = (el) => {
  const i = +el.dataset.i;
  const row = ui.editor.rows[i];
  row.exId = el.value;
  const ex = exById(row.exId);
  if (ex) row.perSide = !!ex.perSide;
  row.touched = true;
  Object.assign(row, validateRow(row));
  refreshRow(i);
};
changes['row-group'] = (el) => {
  const i = +el.dataset.i;
  ui.editor.rows[i].newGroup = el.value;
  touchRow(i);
};
inputs['row-field'] = (el) => {
  const i = +el.dataset.i;
  ui.editor.rows[i][el.dataset.f] = el.value;
  touchRow(i);
};
actions['row-del'] = (el) => {
  ui.editor.rows.splice(+el.dataset.i, 1);
  render();
};
actions['row-add'] = () => {
  ui.editor.rows.push({ key: uid(), raw: '', exId: '', newName: '', newGroup: '', perSide: false, loadText: '', repsText: '', issues: ['choose an exercise'], level: 'error', touched: true });
  render();
};

/**
 * Convert editor rows into session entries (creating new exercises as needed).
 * Returns null (and tells the user) when some rows are not valid.
 */
function editorToEntries(ed) {
  ed.rows.forEach((r) => Object.assign(r, validateRow(r)));
  const bad = ed.rows.filter((r) => r.level === 'error');
  if (bad.length) {
    render();
    toast(`Fix or remove ${bad.length} red row${bad.length > 1 ? 's' : ''} first`);
    return null;
  }
  if (!ed.rows.length) { toast('Nothing to save'); return null; }

  const entries = [];
  for (const r of ed.rows) {
    let exId = r.exId;
    if (exId === '__new') {
      // Reuse a just-created exercise with the same name
      const existing = state.exercises.find((e) => e.name.toLowerCase() === r.newName.trim().toLowerCase());
      if (existing) exId = existing.id;
      else {
        const ex = {
          id: uid(), name: r.newName.trim(), group: r.newGroup,
          equip: r.perSide ? 'barbell' : 'machine', perSide: r.perSide, bar: r.perSide ? 20 : 0,
          repMin: 8, repMax: 12, aliases: [],
        };
        state.exercises.push(ex);
        exId = ex.id;
      }
    }
    const load = parseNumber(r.loadText) ?? 0;
    const perSide = exById(exId)?.perSide ?? r.perSide;
    const sets = parseRepsText(r.repsText).map((reps) => (perSide ? { side: load, r: reps } : { w: load, r: reps }));
    const entry = entries.find((e) => e.exId === exId);
    if (entry) entry.sets.push(...sets);
    else entries.push({ exId, sets });
  }
  return entries;
}

/* ================================================================== */
/* Log: paste mode & quick-log mode                                    */
/* ================================================================== */

function renderLog() {
  $app.innerHTML = `
    <div class="seg" role="tablist">
      <button data-act="mode" data-mode="paste" class="${ui.logMode === 'paste' ? 'on' : ''}">Paste notes</button>
      <button data-act="mode" data-mode="quick" class="${ui.logMode === 'quick' ? 'on' : ''}">Quick log${state.draft?.entries?.length ? ' •' : ''}</button>
    </div>
    <div id="log-body"></div>`;
  if (ui.logMode === 'paste') renderPaste();
  else renderQuick();
}

actions.mode = (el) => {
  ui.logMode = el.dataset.mode;
  localStorage.setItem('gymlog.mode', ui.logMode);
  renderLog();
};

/* ---------- Paste ---------- */

const PLACEHOLDER = `Paste your notes, e.g.
Lat machine : 70 → 10, 10, 8
Smith squat: 2×30 → 8, 8, 7
Hex bar 2x20 6 6 6
Incline bench press 26kg 3x10
Brachi 22,5 : 12 10 9`;

function renderPaste() {
  const ed = ui.editor?.kind === 'paste' ? ui.editor : null;
  const body = document.getElementById('log-body');
  body.innerHTML = `
    <div class="card">
      <div class="field"><label for="paste-text">Workout notes</label>
        <textarea id="paste-text" data-input="paste-text" placeholder="${esc(PLACEHOLDER)}" autocapitalize="sentences" spellcheck="false">${esc(localStorage.getItem('gymlog.pasteText') || '')}</textarea></div>
      <div class="btn-row" style="margin-top:10px">
        <button data-act="paste-clipboard">Paste from clipboard</button>
        <button class="btn-primary" data-act="parse">Read notes</button>
      </div>
    </div>
    ${ed ? `
    <div class="card">
      <div class="spread"><h2>Preview</h2><span class="muted small">${ed.rows.length} row${ed.rows.length === 1 ? '' : 's'}</span></div>
      <div class="field"><label for="ed-date">Session date</label>
        <input type="date" id="ed-date" data-change="ed-date" value="${ed.date}" max="${addDays(today(), 1)}"></div>
      <p class="legend-dots" id="ed-counts"></p>
      <p class="muted tiny" style="margin:0">Check each row, fix anything orange or red, then save. "kg / side" rows are plates per side; the total adds the bar weight set in the Library.</p>
    </div>
    ${editorRowsHTML(ed)}
    ${ed.skipped.length ? `<div class="card"><h3>Lines ignored</h3>${ed.skipped.map((s) =>
      `<div class="small"><span class="muted">L${s.lineNo}</span> ${esc(s.line)} <span class="muted">— ${esc(s.reason)}</span></div>`).join('')}</div>` : ''}
    <div class="btn-row" style="margin-top:12px">
      <button data-act="paste-cancel">Discard</button>
      <button class="btn-primary btn-big" data-act="paste-save">Save session</button>
    </div>` : ''}`;
  refreshEditorCounts();
}

inputs['paste-text'] = (el) => localStorage.setItem('gymlog.pasteText', el.value);

actions['paste-clipboard'] = async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t) return toast('Clipboard is empty');
    localStorage.setItem('gymlog.pasteText', t);
    document.getElementById('paste-text').value = t;
    actions.parse();
  } catch {
    toast('Clipboard blocked: long-press the box and choose Paste');
  }
};

actions.parse = () => {
  const text = document.getElementById('paste-text').value;
  if (!text.trim()) return toast('Paste your notes first');
  const res = parseWorkoutText(text, state.exercises, { refDate: today() });
  ui.editor = newEditor('paste', res.date || today(), res.rows.map(rowFromParsed));
  ui.editor.skipped = res.skipped.filter((s) => !s.reason.startsWith('date'));
  if (res.date) toast(`Date found in notes: ${fmtDate(res.date)}`);
  renderPaste();
  document.querySelector('.prow')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

changes['ed-date'] = (el) => { if (el.value) ui.editor.date = el.value; };

actions['paste-cancel'] = () => { ui.editor = null; renderPaste(); };

actions['paste-save'] = () => {
  const entries = editorToEntries(ui.editor);
  if (!entries) return;
  const s = storeSession(ui.editor.date, entries);
  ui.editor = null;
  localStorage.removeItem('gymlog.pasteText');
  toast('Session saved');
  go(`#report/${s.id}`);
};

/* ---------- Quick log ---------- */

function draft() {
  if (!state.draft) state.draft = { date: today(), entries: [], current: null, load: 0, reps: 10 };
  return state.draft;
}

function weightStep(ex) {
  if (ex.perSide) return state.settings.sideStep || 2.5;
  if (ex.equip === 'dumbbell') return state.settings.dumbbellStep || 2.5;
  return state.settings.weightStep || 2.5;
}

/** Last time this exercise was done (from saved sessions). */
function lastTime(exId) {
  const h = exerciseHistory(state, exId);
  return h[h.length - 1] || null;
}

/** Pre-fill steppers from the last session: same load, reps of the matching set. */
function prefill(d, ex) {
  const done = d.entries.find((e) => e.exId === ex.id)?.sets || [];
  const last = lastTime(ex.id);
  const loadOf = (s) => (s.side != null ? s.side : s.w || 0);
  if (done.length) {
    d.load = loadOf(done[done.length - 1]);
    d.reps = last?.entry.sets[done.length]?.r ?? done[done.length - 1].r;
  } else if (last) {
    const top = Math.max(...last.entry.sets.map((s) => setLoad(s, ex)));
    const first = last.entry.sets.find((s) => setLoad(s, ex) === top);
    d.load = loadOf(first);
    d.reps = last.entry.sets[0].r;
  } else {
    d.load = 0;
    d.reps = ex.repMin;
  }
}

function renderQuick() {
  const d = draft();
  const body = document.getElementById('log-body');
  const nSets = d.entries.reduce((a, e) => a + e.sets.length, 0);
  const header = `
    <div class="card">
      <div class="row">
        <div class="grow"><label for="ql-date">Session date</label>
          <input type="date" id="ql-date" data-change="ql-date" value="${d.date}"></div>
      </div>
      <p class="small muted" style="margin:8px 0 0">${d.entries.length} exercise${d.entries.length === 1 ? '' : 's'} · ${nSets} set${nSets === 1 ? '' : 's'} so far</p>
      ${nSets ? `<div class="btn-row" style="margin-top:10px">
        <button class="btn-danger" data-act="ql-discard">Discard</button>
        <button class="btn-primary" data-act="ql-finish">Finish &amp; report</button></div>` : ''}
    </div>`;

  const ex = d.current && exById(d.current);
  if (!ex) {
    // Exercise picker
    const q = ui.qlSearch.toLowerCase();
    const list = state.exercises.filter((e) => !q || e.name.toLowerCase().includes(q) || e.aliases?.some((a) => a.includes(q)));
    const groups = [...new Set([...GROUPS, ...list.map((e) => e.group)])];
    body.innerHTML = header + `
      <input type="search" placeholder="Search exercise…" data-input="ql-search" value="${esc(ui.qlSearch)}" aria-label="Search exercise">
      ${groups.map((g) => {
        const exs = list.filter((e) => e.group === g);
        if (!exs.length) return '';
        return `<div class="group-title">${esc(g)}</div>` + exs.map((e) => {
          const doneSets = d.entries.find((en) => en.exId === e.id)?.sets.length || 0;
          const last = lastTime(e.id);
          return `<button class="ex-pick" data-act="ql-pick" data-id="${e.id}">
            <span>${doneSets ? '✓ ' : ''}${esc(e.name)}</span>
            <span class="muted tiny">${doneSets ? `${doneSets} sets today` : last ? fmtDate(last.session.date) : ''}</span></button>`;
        }).join('');
      }).join('')}`;
    if (ui.qlSearch) {
      const s = body.querySelector('input[type=search]');
      s.focus(); s.setSelectionRange(s.value.length, s.value.length);
    }
    return;
  }

  // Logging sets for the current exercise
  const last = lastTime(ex.id);
  const done = d.entries.find((e) => e.exId === ex.id)?.sets || [];
  const total = ex.perSide ? 2 * d.load + (ex.bar || 0) : d.load;
  body.innerHTML = header + `
    <div class="card">
      <div class="spread"><h2 style="margin:0">${esc(ex.name)}</h2><span class="muted small">target ${ex.repMin}–${ex.repMax}</span></div>
      <div class="last-box">${last
        ? `<span class="muted">Last time (${fmtDate(last.session.date)}):</span><br>${esc(fmtEntrySets(last.entry, ex))}`
        : '<span class="muted">First time — pick a weight you can do for ' + ex.repMin + '–' + ex.repMax + ' clean reps.</span>'}</div>

      <div class="stepper">
        <button data-act="ql-step" data-f="load" data-d="-1" aria-label="Less weight">−</button>
        <input id="ql-load" data-input="ql-val" data-f="load" inputmode="decimal" value="${fmtNum(d.load, 2)}" aria-label="Weight">
        <button data-act="ql-step" data-f="load" data-d="1" aria-label="More weight">+</button>
      </div>
      <div class="stepper-label" id="ql-load-label">${ex.perSide ? `kg per side · total ${fmtNum(total)} kg (bar ${fmtNum(ex.bar)})` : ex.equip === 'dumbbell' ? 'kg per dumbbell' : 'kg'}</div>

      <div class="stepper">
        <button data-act="ql-step" data-f="reps" data-d="-1" aria-label="Fewer reps">−</button>
        <input id="ql-reps" data-input="ql-val" data-f="reps" inputmode="numeric" value="${d.reps}" aria-label="Reps">
        <button data-act="ql-step" data-f="reps" data-d="1" aria-label="More reps">+</button>
      </div>
      <div class="stepper-label">reps</div>

      <button class="btn-primary btn-block btn-big" data-act="ql-add">Add set ${done.length + 1}</button>

      ${done.length ? `<hr><ul class="set-list">${done.map((s, i) => `
        <li><span>Set ${i + 1}: <b>${s.side != null ? `2×${fmtNum(s.side, 2)}` : `${fmtNum(s.w, 2)} kg`}</b> × <b>${s.r}</b></span>
        <button class="del icon-btn" data-act="ql-del" data-i="${i}" aria-label="Delete set" style="font-size:18px">✕</button></li>`).join('')}</ul>` : ''}
    </div>
    <button class="btn-block" data-act="ql-change">← Choose another exercise</button>`;
}

changes['ql-date'] = (el) => { if (el.value) { draft().date = el.value; commit(); } };
inputs['ql-search'] = (el) => { ui.qlSearch = el.value; renderQuick(); };

actions['ql-pick'] = (el) => {
  const d = draft();
  d.current = el.dataset.id;
  prefill(d, exById(d.current));
  ui.qlSearch = '';
  commit();
  renderLog();
  window.scrollTo(0, 0);
};
actions['ql-change'] = () => { draft().current = null; commit(); renderLog(); };

actions['ql-step'] = (el) => {
  const d = draft();
  const ex = exById(d.current);
  if (el.dataset.f === 'load') d.load = Math.max(0, +(d.load + (+el.dataset.d) * weightStep(ex)).toFixed(2));
  else d.reps = Math.max(1, d.reps + (+el.dataset.d));
  commit();
  renderQuick();
};
inputs['ql-val'] = (el) => {
  const d = draft();
  const v = parseNumber(el.value);
  if (v == null) return;
  d[el.dataset.f] = el.dataset.f === 'reps' ? Math.round(v) : v;
  commit();
  const ex = exById(d.current);
  if (ex?.perSide && el.dataset.f === 'load') {
    document.getElementById('ql-load-label').textContent = `kg per side · total ${fmtNum(2 * d.load + (ex.bar || 0))} kg (bar ${fmtNum(ex.bar)})`;
  }
};

actions['ql-add'] = () => {
  const d = draft();
  const ex = exById(d.current);
  if (!(d.reps > 0)) return toast('Reps must be at least 1');
  let entry = d.entries.find((e) => e.exId === ex.id);
  if (!entry) { entry = { exId: ex.id, sets: [] }; d.entries.push(entry); }
  entry.sets.push(ex.perSide ? { side: d.load, r: d.reps } : { w: d.load, r: d.reps });
  prefill(d, ex);
  commit();
  if (navigator.vibrate) navigator.vibrate(30);
  toast(`Set ${entry.sets.length} saved`);
  renderLog();
};
actions['ql-del'] = (el) => {
  const d = draft();
  const entry = d.entries.find((e) => e.exId === d.current);
  entry.sets.splice(+el.dataset.i, 1);
  if (!entry.sets.length) d.entries = d.entries.filter((e) => e !== entry);
  commit();
  renderLog();
};
actions['ql-discard'] = () => {
  if (!confirm('Discard this quick-log session?')) return;
  state.draft = null;
  commit();
  renderLog();
};
actions['ql-finish'] = () => {
  const d = draft();
  const entries = d.entries.filter((e) => e.sets.length);
  if (!entries.length) return toast('No sets logged yet');
  const s = storeSession(d.date, entries);
  state.draft = null;
  commit();
  go(`#report/${s.id}`);
};

/* ================================================================== */
/* History & report                                                    */
/* ================================================================== */

function renderHistory() {
  const sessions = sortedSessions(state).reverse();
  if (!sessions.length) {
    $app.innerHTML = `<div class="card"><p>No sessions yet.</p><a class="btn btn-primary" href="#log">Log your first workout</a></div>`;
    return;
  }
  let lastWeek = '';
  $app.innerHTML = sessions.map((s) => {
    const sets = s.entries.reduce((a, e) => a + e.sets.length, 0);
    const names = [...new Set(s.entries.map((e) => exById(e.exId)?.name || '?'))];
    const wk = fmtDate(weekStart(s.date));
    const head = wk !== lastWeek ? `<div class="group-title">Week of ${wk}</div>` : '';
    lastWeek = wk;
    return `${head}<button class="list-item" data-act="open-report" data-id="${s.id}">
      <span><b>${fmtDate(s.date)}</b><br><span class="sub">${esc(names.slice(0, 4).join(', '))}${names.length > 4 ? ` +${names.length - 4}` : ''}</span></span>
      <span class="sub">${names.length} ex · ${sets} sets ›</span></button>`;
  }).join('');
}
actions['open-report'] = (el) => go(`#report/${el.dataset.id}`);

const TREND = { up: ['↑', 'up'], same: ['=', 'same'], down: ['↓', 'down'] };
const STATUS = {
  ok: ['✓', 'on target', 'ok-c'],
  low: ['▼', 'below', 'warn-c'],
  high: ['▲', 'above', 'warn-c'],
};

function renderReport(id) {
  const session = state.sessions.find((s) => s.id === id);
  if (!session) { $app.innerHTML = '<div class="card">Session not found.</div>'; return; }
  const rep = buildReport(state, session);
  const wk = rep.weekly;
  const soFar = weekInProgress(wk, today()) ? ' so far' : '';

  $app.innerHTML = `
    <div class="card">
      <div class="spread"><div><h2 style="margin:0">${fmtDate(session.date, true)}</h2>
        <div class="muted small">${rep.exercises.length} exercises · ${rep.totalSets} sets · ${Math.round(rep.totalVolume)} kg volume</div></div></div>
      <button class="btn-primary btn-block" style="margin-top:12px" data-act="copy-report" data-id="${id}">Copy report</button>
    </div>

    ${rep.exercises.map((x) => {
      const t = x.cmp && TREND[x.cmp.trend];
      return `<div class="card">
        <div class="spread"><h3 style="margin:0">${esc(x.ex.name)}</h3><span class="muted tiny">${x.ex.repMin}–${x.ex.repMax} reps</span></div>
        <div style="margin-top:4px">${esc(x.setsText)}</div>
        <div class="spread small" style="margin-top:6px">
          <span class="muted">Volume <b style="color:var(--text)">${Math.round(x.stats.volume)} kg</b></span>
          ${t ? `<span class="badge ${t[1]}">${t[0]} ${x.cmp.trend === 'same' ? 'same' : `${signed(x.cmp.pct, 0)}%`} vs ${fmtDate(x.cmp.prevDate)}</span>` : '<span class="badge same">first time</span>'}
        </div>
        ${x.cmp ? `<div class="muted tiny" style="margin-top:2px">Last time: ${esc(x.cmp.prevSets)}</div>` : ''}
        ${x.prs.list.map((p) => `<div class="pr">🏆 ${esc(p)}</div>`).join('')}
        <div class="advice ${x.advice.kind}">${esc(x.advice.text)}</div>
      </div>`;
    }).join('')}

    <div class="card">
      <h3>Sets per muscle group (this session)</h3>
      <div class="chips">${rep.groupSets.map((g) => `<span class="chip">${esc(g.group)} <b>${g.sets}</b></span>`).join('')}</div>
    </div>

    <div class="card">
      <h3>Week ${fmtDate(wk.from)} – ${fmtDate(wk.to)}${soFar}</h3>
      <div class="spread"><span>Sessions</span>
        <span class="${STATUS[wk.sessionsStatus][2]}"><b>${wk.sessions}</b> / 3–4 ${STATUS[wk.sessionsStatus][0]}</span></div>
      <p class="muted small" style="margin:10px 0 0">Hard sets per muscle group (target 8–12)</p>
      <table class="wk-table">
        ${wk.groups.map((g) => `<tr><td>${esc(g.group)}</td><td>${g.sets}</td>
          <td class="${STATUS[g.status][2]} small">${STATUS[g.status][0]} ${STATUS[g.status][1]}</td></tr>`).join('')}
        ${wk.otherGroups.map((g) => `<tr><td class="muted">${esc(g.group)}</td><td>${g.sets}</td><td class="muted small">no target</td></tr>`).join('')}
      </table>
      ${wk.legWarning ? `<div class="alert warn">⚠ Legs trained ${wk.legDays}× this week${soFar} — aim for at least 2 leg sessions.</div>` : ''}
    </div>

    ${rep.bw.avg7 != null ? `<div class="card"><h3>Body weight</h3>
      <div>7-day average <b>${fmtNum(rep.bw.avg7)} kg</b>${rep.bw.change != null ? ` <span class="muted">(${signed(rep.bw.change)} vs previous week)</span>` : ''}</div>
      <div class="muted small" style="margin-top:4px">${esc(rep.bw.rule.text)}</div></div>` : ''}

    <div class="btn-row">
      <button data-act="edit-session" data-id="${id}">Edit</button>
      <button class="btn-danger" data-act="delete-session" data-id="${id}">Delete</button>
    </div>`;
}

actions['copy-report'] = async (el) => {
  const session = state.sessions.find((s) => s.id === el.dataset.id);
  await copyText(reportText(buildReport(state, session), state));
  toast('Report copied — paste it to your coach');
};
actions['delete-session'] = (el) => {
  if (!confirm('Delete this session? This cannot be undone.')) return;
  state.sessions = state.sessions.filter((s) => s.id !== el.dataset.id);
  commit();
  toast('Session deleted');
  go('#history');
};
actions['edit-session'] = (el) => go(`#edit/${el.dataset.id}`);

/* ---------- Edit a saved session ---------- */

function renderEditSession(id) {
  const session = state.sessions.find((s) => s.id === id);
  if (!session) { $app.innerHTML = '<div class="card">Session not found.</div>'; return; }
  if (ui.editor?.kind !== 'edit' || ui.editor.sessionId !== id) {
    ui.editor = newEditor('edit', session.date, session.entries.flatMap(rowsFromEntry), { sessionId: id });
  }
  const ed = ui.editor;
  $app.innerHTML = `
    <div class="card">
      <div class="field"><label for="ed-date">Session date</label>
        <input type="date" id="ed-date" data-change="ed-date" value="${ed.date}"></div>
      <p class="legend-dots" id="ed-counts"></p>
    </div>
    ${editorRowsHTML(ed)}
    <div class="btn-row" style="margin-top:12px">
      <button data-act="edit-cancel">Cancel</button>
      <button class="btn-primary btn-big" data-act="edit-save">Save changes</button>
    </div>`;
  refreshEditorCounts();
}

actions['edit-cancel'] = () => { const id = ui.editor.sessionId; ui.editor = null; go(`#report/${id}`); };
actions['edit-save'] = () => {
  const entries = editorToEntries(ui.editor);
  if (!entries) return;
  const s = state.sessions.find((x) => x.id === ui.editor.sessionId);
  s.entries = entries;
  s.date = ui.editor.date;
  commit();
  ui.editor = null;
  toast('Session updated');
  go(`#report/${s.id}`);
};

/* ================================================================== */
/* Progress                                                            */
/* ================================================================== */

function renderProgress() {
  const trained = state.exercises.filter((e) => exerciseHistory(state, e.id).length);
  if (!trained.length) {
    $app.innerHTML = '<div class="card">Log a few sessions to see your progress charts.</div>';
    return;
  }
  if (!trained.some((e) => e.id === ui.progressEx)) {
    // Default: the most recently trained exercise
    const last = sortedSessions(state).pop();
    ui.progressEx = last.entries.find((e) => trained.some((t) => t.id === e.exId))?.exId || trained[0].id;
  }
  const ex = exById(ui.progressEx);
  const hist = exerciseHistory(state, ex.id);
  const points = hist.map((h) => ({ date: h.session.date, ...entryStats(h.entry, ex), text: fmtEntrySets(h.entry, ex) }));
  const best = points.reduce((a, p) => (p.bestE1rm > a.bestE1rm ? p : a), points[0]);
  const opts = GROUPS.map((g) => {
    const exs = trained.filter((e) => e.group === g);
    return exs.length ? `<optgroup label="${esc(g)}">${exs.map((e) => `<option value="${e.id}"${e.id === ex.id ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>` : '';
  }).join('') + trained.filter((e) => !GROUPS.includes(e.group)).map((e) => `<option value="${e.id}"${e.id === ex.id ? ' selected' : ''}>${esc(e.name)}</option>`).join('');

  $app.innerHTML = `
    <select data-change="progress-ex" aria-label="Exercise" style="margin-bottom:12px">${opts}</select>
    <div class="card">
      <div class="spread"><h3 style="margin:0">Top set &amp; est. 1RM (kg)</h3><span class="muted tiny">${points.length} session${points.length === 1 ? '' : 's'}</span></div>
      ${ex.perSide ? '<p class="muted tiny" style="margin:2px 0 0">Total kg (2 × plates + bar)</p>' : ''}
      <div id="chart" style="margin-top:8px"></div>
      <p class="muted tiny" style="margin:6px 0 0">Tap the chart to see values. Best est. 1RM: <b>${fmtNum(best.bestE1rm)} kg</b> on ${fmtDate(best.date)}.</p>
    </div>
    <div class="card">
      <h3>Sessions</h3>
      <table class="data-table">
        <tr><th>Date</th><th>Sets</th><th>Top</th><th>e1RM</th></tr>
        ${[...points].reverse().map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.text)}</td><td>${fmtNum(p.topLoad)}</td><td>${fmtNum(p.bestE1rm)}</td></tr>`).join('')}
      </table>
    </div>`;
  lineChart(document.getElementById('chart'), {
    series: [
      { name: 'Top set', color: SERIES_COLORS[0], points: points.map((p) => ({ x: p.date, y: p.topLoad })) },
      { name: 'Est. 1RM', color: SERIES_COLORS[1], points: points.map((p) => ({ x: p.date, y: Math.round(p.bestE1rm * 10) / 10 })) },
    ],
  });
}
changes['progress-ex'] = (el) => { ui.progressEx = el.value; renderProgress(); };

/* ================================================================== */
/* Body weight                                                         */
/* ================================================================== */

function renderBody() {
  const t = today();
  const a = bodyweightAnalysis(state.bodyweights, t);
  const sorted = [...state.bodyweights].sort((x, y) => (x.date < y.date ? 1 : -1));
  const todays = state.bodyweights.find((b) => b.date === t);
  const ruleClass = { cut: 'warn', add: 'warn', keep: 'ok', none: '' }[a.rule.kind];
  const stuckDates = new Set();
  if (a.stuck) for (let d = a.stuck.from; d <= a.stuck.to; d = addDays(d, 1)) stuckDates.add(d);

  $app.innerHTML = `
    <div class="card">
      <h3>Morning weigh-in</h3>
      <div class="grid2">
        <div><label for="bw-date">Date</label><input type="date" id="bw-date" value="${t}" max="${t}"></div>
        <div><label for="bw-kg">Weight (kg)</label><input id="bw-kg" inputmode="decimal" placeholder="${sorted[0] ? fmtNum(sorted[0].kg, 2) : '71.0'}" value="${todays ? fmtNum(todays.kg, 2) : ''}"></div>
      </div>
      <button class="btn-primary btn-block" style="margin-top:10px" data-act="bw-save">${todays ? 'Update' : 'Save'}</button>
    </div>

    ${a.stuck ? `<div class="alert bad" role="alert">⚠ Same reading (${fmtNum(a.stuck.kg, 2)} kg) ${a.stuck.days} days in a row, ${fmtDate(a.stuck.from)} – ${fmtDate(a.stuck.to)}.
      Your scale may be repeating the last reading; tap it to reset before stepping on.</div>` : ''}

    <div class="card">
      <div class="grid2">
        <div><div class="muted small">7-day average</div><div class="big-num">${a.avg7 != null ? fmtNum(a.avg7) : '–'}<span class="small muted"> kg</span></div>
          <div class="muted tiny">${a.n7} weigh-in${a.n7 === 1 ? '' : 's'} this week</div></div>
        <div><div class="muted small">vs previous 7 days</div>
          <div class="big-num ${a.change == null ? '' : a.change > 0.2 ? 'warn-c' : a.change < -0.2 ? 'warn-c' : 'ok-c'}">${a.change != null ? signed(a.change) : '–'}<span class="small muted"> kg</span></div>
          <div class="muted tiny">${a.prevAvg7 != null ? `prev. avg ${fmtNum(a.prevAvg7)} kg` : 'need last week\'s data'}</div></div>
      </div>
      <div class="alert ${ruleClass}" style="${ruleClass ? '' : 'color:var(--muted);border-color:var(--line)'}">${a.rule.kind === 'keep' ? '✓ ' : a.rule.kind === 'none' ? 'ℹ ' : '⚠ '}${esc(a.rule.text)}</div>
      <p class="muted tiny" style="margin:8px 0 0">Rule: 7-day average up more than 0.2 kg/week for 2 weeks → cut 150 kcal/day; down more than 0.2 kg/week for 2 weeks → add 150 kcal/day; otherwise no change.</p>
    </div>

    ${sorted.length >= 2 ? `<div class="card"><h3>Trend</h3><div id="bw-chart"></div></div>` : ''}

    ${sorted.length ? `<div class="card"><h3>Entries</h3>
      <table class="data-table">${sorted.slice(0, 60).map((b) => `
        <tr><td>${fmtDate(b.date)}</td><td><b>${fmtNum(b.kg, 2)} kg</b>${stuckDates.has(b.date) ? ' <span class="bad-c tiny">repeat?</span>' : ''}</td>
        <td style="text-align:right"><button class="del icon-btn" style="font-size:16px;min-height:36px" data-act="bw-del" data-date="${b.date}" aria-label="Delete">✕</button></td></tr>`).join('')}
      </table></div>` : ''}`;

  if (sorted.length >= 2) {
    const since = addDays(t, -90);
    const recent = state.bodyweights.filter((b) => b.date >= since);
    lineChart(document.getElementById('bw-chart'), {
      series: [
        { name: 'Daily', color: SERIES_COLORS[0], line: false, dotRadius: 3, points: recent.map((b) => ({ x: b.date, y: b.kg })) },
        { name: '7-day average', color: SERIES_COLORS[1], dots: false, points: rollingAverage(state.bodyweights).filter((p) => p.date >= since).map((p) => ({ x: p.date, y: Math.round(p.avg * 100) / 100 })) },
      ],
    });
  }
}

actions['bw-save'] = () => {
  const date = document.getElementById('bw-date').value || today();
  const kg = parseNumber(document.getElementById('bw-kg').value);
  if (kg == null || kg < 30 || kg > 250) return toast('Enter a weight in kg, e.g. 71.2');
  const existing = state.bodyweights.find((b) => b.date === date);
  if (existing) existing.kg = kg;
  else state.bodyweights.push({ date, kg });
  commit();
  toast(`Saved ${fmtNum(kg, 2)} kg for ${fmtDate(date)}`);
  renderBody();
};
actions['bw-del'] = (el) => {
  if (!confirm(`Delete the weigh-in of ${fmtDate(el.dataset.date)}?`)) return;
  state.bodyweights = state.bodyweights.filter((b) => b.date !== el.dataset.date);
  commit();
  renderBody();
};

/* ================================================================== */
/* Library, settings & backup                                          */
/* ================================================================== */

function renderLibrary() {
  const p = state.profile, s = state.settings;
  const groups = [...new Set([...GROUPS, ...state.exercises.map((e) => e.group)])];
  $app.innerHTML = `
    <a class="btn btn-block" href="#exercise/new" style="margin-bottom:6px">＋ Add exercise</a>
    ${groups.map((g) => {
      const exs = state.exercises.filter((e) => e.group === g);
      if (!exs.length) return '';
      return `<div class="group-title">${esc(g)}</div>` + exs.map((e) => `
        <a class="btn list-item" href="#exercise/${e.id}">
          <span>${esc(e.name)}<br><span class="sub">${e.repMin}–${e.repMax} reps · ${esc(EQUIPMENT[e.equip] || e.equip)}${e.perSide ? ` · bar ${fmtNum(e.bar)} kg` : ''}</span></span>
          <span class="sub">›</span></a>`).join('');
    }).join('')}

    <div class="group-title">Settings</div>
    <div class="card">
      <h3>Profile (shown in copied reports)</h3>
      <div class="grid2">
        <div><label>Age</label><input inputmode="numeric" data-change="set" data-k="profile.age" value="${esc(p.age)}"></div>
        <div><label>Sex</label><input data-change="set" data-k="profile.sex" value="${esc(p.sex)}"></div>
        <div><label>Weight (kg)</label><input inputmode="decimal" data-change="set" data-k="profile.weightKg" value="${esc(p.weightKg)}"></div>
        <div><label>Goal</label><input data-change="set" data-k="profile.goal" value="${esc(p.goal)}"></div>
      </div>
      <h3 style="margin-top:14px">Weight steps (kg)</h3>
      <div class="grid2">
        <div><label>Machines / barbell</label><input inputmode="decimal" data-change="set" data-k="settings.weightStep" value="${s.weightStep}"></div>
        <div><label>Dumbbell jump</label><input inputmode="decimal" data-change="set" data-k="settings.dumbbellStep" value="${s.dumbbellStep}"></div>
        <div><label>Plates per side</label><input inputmode="decimal" data-change="set" data-k="settings.sideStep" value="${s.sideStep}"></div>
      </div>
      <p class="muted tiny">Bar weights for Smith squat and hex bar are set on each exercise (tap it above).</p>
    </div>

    <div class="card">
      <h3>Backup</h3>
      <p class="muted small" style="margin-top:0">Your data lives only on this phone. Export a backup now and then (e.g. to Files / Google Drive).</p>
      <div class="btn-row">
        <button data-act="export">Export JSON</button>
        <button data-act="import">Import JSON</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" hidden data-change="import-file">
      <p class="muted tiny">${state.sessions.length} sessions · ${state.bodyweights.length} weigh-ins · ${state.exercises.length} exercises</p>
      <button class="btn-danger btn-block" data-act="reset">Erase all data…</button>
    </div>
    <p class="muted tiny" style="text-align:center">Gym Log · works offline · data stored on this device</p>`;
}

changes.set = (el) => {
  const [obj, key] = el.dataset.k.split('.');
  const numeric = !['sex', 'goal'].includes(key);
  const v = numeric ? parseNumber(el.value) : el.value.trim();
  if (numeric && (v == null || v < 0)) { toast('Enter a number'); el.value = state[obj][key]; return; }
  state[obj][key] = v;
  commit();
  toast('Saved');
};

actions.export = async () => {
  const json = exportJSON(state);
  const name = `gym-log-backup-${today()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  // On phones, the share sheet is the easiest way to save to Files/Drive
  if (/Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Backup downloaded');
};
actions.import = () => document.getElementById('import-file').click();
changes['import-file'] = async (el) => {
  const file = el.files[0];
  if (!file) return;
  try {
    const next = importJSON(await file.text());
    if (!confirm(`Replace ALL current data with this backup?\n\n${next.sessions.length} sessions, ${next.bodyweights.length} weigh-ins, ${next.exercises.length} exercises.`)) return;
    state = next;
    commit();
    toast('Backup restored');
    render();
  } catch (e) {
    alert(e.message);
  } finally {
    el.value = '';
  }
};
actions.reset = () => {
  if (!confirm('Erase ALL sessions, weigh-ins and custom exercises? Export a backup first!')) return;
  if (!confirm('Really erase everything? This cannot be undone.')) return;
  state = defaultState();
  commit();
  toast('All data erased');
  render();
};

/* ---------- Exercise form ---------- */

function renderExerciseForm(id) {
  const isNew = id === 'new';
  const ex = isNew ? { name: '', group: '', equip: 'machine', perSide: false, bar: 0, repMin: 8, repMax: 12, aliases: [] } : exById(id);
  if (!ex) { $app.innerHTML = '<div class="card">Exercise not found.</div>'; return; }
  const used = isNew ? 0 : state.sessions.filter((s) => s.entries.some((e) => e.exId === id)).length;
  $title.textContent = isNew ? 'New exercise' : ex.name;
  $app.innerHTML = `
    <form class="card" id="ex-form" autocomplete="off">
      <div class="field"><label>Name</label><input name="name" required value="${esc(ex.name)}"></div>
      <div class="grid2" style="margin-top:10px">
        <div><label>Muscle group</label><select name="group" required>${groupOptions(ex.group)}</select></div>
        <div><label>Equipment</label><select name="equip" data-change="ex-equip">${Object.entries(EQUIPMENT).map(([k, v]) => `<option value="${k}"${k === ex.equip ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
      </div>
      <div class="grid2" style="margin-top:10px">
        <div><label>Rep range: min</label><input name="repMin" inputmode="numeric" value="${ex.repMin}"></div>
        <div><label>max</label><input name="repMax" inputmode="numeric" value="${ex.repMax}"></div>
      </div>
      <label class="check" style="margin-top:6px"><input type="checkbox" name="perSide"${ex.perSide ? ' checked' : ''} data-change="ex-perside"> Log plates per side (2×30)</label>
      <div class="field" id="bar-field"${ex.perSide ? '' : ' hidden'}><label>Bar weight (kg) — total = 2 × plates + bar</label>
        <input name="bar" inputmode="decimal" value="${fmtNum(ex.bar, 2)}"></div>
      <div class="field"><label>Other names for the paste parser (comma separated)</label>
        <input name="aliases" value="${esc((ex.aliases || []).join(', '))}" placeholder="e.g. tirage vertical, lat pull"></div>
      <button class="btn-primary btn-block" style="margin-top:14px" type="submit">Save</button>
    </form>
    ${isNew ? '' : `<button class="btn-danger btn-block" data-act="ex-delete" data-id="${id}">Delete exercise${used ? ` (used in ${used} session${used > 1 ? 's' : ''})` : ''}</button>`}`;

  document.getElementById('ex-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const repMin = parseNumber(f.get('repMin')), repMax = parseNumber(f.get('repMax'));
    const name = String(f.get('name')).trim();
    if (!name) return toast('Name is required');
    if (!f.get('group')) return toast('Choose a muscle group');
    if (!(repMin > 0 && repMax >= repMin)) return toast('Rep range: min must be ≤ max');
    const data = {
      name, group: f.get('group'), equip: f.get('equip'),
      perSide: f.get('perSide') === 'on',
      bar: parseNumber(f.get('bar')) ?? 0,
      repMin: Math.round(repMin), repMax: Math.round(repMax),
      aliases: String(f.get('aliases')).split(',').map((a) => a.trim().toLowerCase()).filter(Boolean),
    };
    if (isNew) state.exercises.push({ id: uid(), ...data });
    else Object.assign(ex, data);
    commit();
    toast('Exercise saved');
    go('#library');
  });
}
changes['ex-equip'] = (el) => {
  const perSide = el.value === 'smith' || el.value === 'hexbar';
  const cb = el.form.perSide;
  if (perSide !== cb.checked) { cb.checked = perSide; changes['ex-perside'](cb); }
};
changes['ex-perside'] = (el) => { document.getElementById('bar-field').hidden = !el.checked; };
actions['ex-delete'] = (el) => {
  const id = el.dataset.id;
  const used = state.sessions.filter((s) => s.entries.some((e) => e.exId === id)).length;
  const msg = used
    ? `This exercise is used in ${used} session(s). Deleting it removes those sets from your history. Continue?`
    : 'Delete this exercise?';
  if (!confirm(msg)) return;
  state.exercises = state.exercises.filter((e) => e.id !== id);
  state.sessions.forEach((s) => { s.entries = s.entries.filter((e) => e.exId !== id); });
  state.sessions = state.sessions.filter((s) => s.entries.length);
  commit();
  toast('Exercise deleted');
  go('#library');
};

/* ================================================================== */
/* Boot                                                                */
/* ================================================================== */

render();

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

// Offline support (service workers need https or localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW registration failed', e)));
}
