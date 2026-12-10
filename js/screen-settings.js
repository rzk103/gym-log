/**
 * Settings (#settings), exercise library (#settings/exercises), exercise form (#exercise/<id|new>).
 */

import { app, actions, changes, commit, rerender, go, exById, toast, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head, fmtRest, groupOptions, saveFile } from './ui.js';
import { GROUPS, EQUIPMENT } from './library.js';
import { exportJSON, importJSON, exportFileName, defaultState, latestBackupKey } from './store.js';
import { parseNumber } from './parser.js';
import { today, fmtNum, esc, uid } from './util.js';

const REST_CHOICES = [0, 60, 90, 120, 150, 180, 240];

export function renderSettings(arg) {
  if (arg === 'exercises') return renderExercises();
  const { profile: p, settings: s } = app.state;
  const preKey = latestBackupKey();
  const restOpts = (sel, withDefault = false) => (withDefault ? `<option value=""${sel == null ? ' selected' : ''}>Default (${fmtRest(s.restDefault)})</option>` : '') +
    REST_CHOICES.map((r) => `<option value="${r}"${r === sel ? ' selected' : ''}>${fmtRest(r)}</option>`).join('');

  document.getElementById('app').innerHTML = `${head({ title: 'Settings', back: { href: '#train', label: 'Train' } })}
    <div class="list">
      <a class="li" href="#settings/exercises"><span class="li-icon">${icon('list')}</span><div class="li-main"><div class="li-title">Exercises</div>
        <div class="li-sub">Rep ranges, bar weights, rest times, names for pasting</div></div>
        <span class="li-end">${app.state.exercises.length}<span class="chev">${icon('chevronRight', 20)}</span></span></a>
    </div>

    <div class="section-title">Training</div>
    <div style="border-top:1px solid var(--line)">
      <div class="field-row"><label for="st-rest">Default rest</label><select id="st-rest" data-change="setting" data-k="settings.restDefault">${restOpts(s.restDefault)}</select></div>
      <div class="field-row"><label for="st-ws">Weight step (kg)</label><input id="st-ws" inputmode="decimal" data-change="setting" data-k="settings.weightStep" value="${fmtNum(s.weightStep, 2)}"></div>
      <div class="field-row"><label for="st-ds">Dumbbell jump (kg)</label><input id="st-ds" inputmode="decimal" data-change="setting" data-k="settings.dumbbellStep" value="${fmtNum(s.dumbbellStep, 2)}"></div>
      <div class="field-row"><label for="st-ss">Plates per side step (kg)</label><input id="st-ss" inputmode="decimal" data-change="setting" data-k="settings.sideStep" value="${fmtNum(s.sideStep, 2)}"></div>
    </div>

    <div class="section-title">Profile<span class="count">Shown in copied reports</span></div>
    <div style="border-top:1px solid var(--line)">
      <div class="field-row"><label for="pf-age">Age</label><input id="pf-age" inputmode="numeric" data-change="setting" data-k="profile.age" value="${esc(p.age)}"></div>
      <div class="field-row"><label for="pf-sex">Sex</label><input id="pf-sex" data-change="setting" data-k="profile.sex" value="${esc(p.sex)}"></div>
      <div class="field-row"><label for="pf-w">Body weight (kg)</label><input id="pf-w" inputmode="decimal" data-change="setting" data-k="profile.weightKg" value="${esc(p.weightKg)}"></div>
      <div class="field-row"><label for="pf-goal">Goal</label><input id="pf-goal" data-change="setting" data-k="profile.goal" value="${esc(p.goal)}"></div>
    </div>

    <div class="section-title">Data<span class="count">${app.state.sessions.length} workouts · ${app.state.cardio.length} cardio · ${app.state.bodyweights.length} weigh-ins</span></div>
    <div class="list">
      <button class="li" data-act="export"><span class="li-icon">${icon('download')}</span><div class="li-main"><div class="li-title">Export</div>
        <div class="li-sub">Everything in one file: ${exportFileName(today())}</div></div></button>
      <button class="li" data-act="import"><span class="li-icon">${icon('upload')}</span><div class="li-main"><div class="li-title">Import</div>
        <div class="li-sub">Replaces the data on this phone. Old and new files work.</div></div></button>
      ${preKey ? `<button class="li" data-act="export-pre"><span class="li-icon">${icon('history')}</span><div class="li-main"><div class="li-title">Copy from before the update</div>
        <div class="li-sub">Your data exactly as it was before the last update</div></div></button>` : ''}
      <button class="li" data-act="erase"><span class="li-icon down">${icon('trash')}</span><div class="li-main"><div class="li-title down">Erase all data</div></div></button>
    </div>
    <input type="file" id="import-file" accept="application/json,.json" hidden data-change="import-file">
    <p class="small faint" style="margin-top:16px">Your data is stored only on this phone. Export now and then.</p>`;
}

changes.setting = (el) => {
  const [obj, key] = el.dataset.k.split('.');
  const text = ['sex', 'goal'].includes(key);
  const v = text ? el.value.trim() : parseNumber(el.value);
  if (!text && (v == null || v < 0)) { toast('Enter a number'); rerender(); return; }
  app.state[obj][key] = v;
  commit();
  toast('Saved');
};

actions.export = () => saveFile(exportFileName(today()), exportJSON(app.state));
actions['export-pre'] = () => {
  const key = latestBackupKey();
  if (key) saveFile(`gym-log-before-update-${today()}.json`, localStorage.getItem(key));
};
actions.import = () => document.getElementById('import-file').click();

changes['import-file'] = async (el) => {
  const file = el.files[0];
  el.value = '';
  if (!file) return;
  let next;
  try { next = importJSON(await file.text()); } catch (e) { toast(e.message); return; }
  app.ui.pendingImport = next;
  openSheet(`<div class="sheet-title">Replace all data?</div>
    <p class="muted">The file has ${next.sessions.length} workouts, ${next.cardio.length} cardio activities, ${next.bodyweights.length} weigh-ins and ${next.exercises.length} exercises. It replaces everything on this phone.</p>
    <div class="btn-row" style="margin-top:16px"><button class="btn" data-act="sheet-close">Cancel</button>
    <button class="btn btn-primary" data-act="import-confirm">Replace</button></div>`, { label: 'Import backup' });
};
actions['import-confirm'] = () => {
  const next = app.ui.pendingImport;
  closeSheet();
  withUndo('Data imported', () => { app.state = next; });
};

actions.erase = () => openSheet(`<div class="sheet-title">Erase all data?</div>
  <p class="muted">Deletes every workout, cardio activity, weigh-in and custom exercise on this phone. Export a backup first.</p>
  <div class="btn-row" style="margin-top:16px"><button class="btn" data-act="sheet-close">Cancel</button>
  <button class="btn" style="color:var(--down)" data-act="erase-confirm">Erase</button></div>`, { label: 'Erase all data' });
actions['erase-confirm'] = () => {
  closeSheet();
  withUndo('All data erased', () => { app.state = defaultState(); });
};

/* ------------------------------------------------------------------ */
/* Exercise library                                                    */
/* ------------------------------------------------------------------ */

function renderExercises() {
  const groups = [...new Set([...GROUPS, ...app.state.exercises.map((e) => e.group)])];
  document.getElementById('app').innerHTML = `${head({
    title: 'Exercises', back: { href: '#settings', label: 'Settings' },
    right: `<a class="icon-btn" href="#exercise/new" aria-label="New exercise">${icon('plus', 26)}</a>`,
  })}
    ${groups.map((g) => {
      const exs = app.state.exercises.filter((e) => e.group === g);
      if (!exs.length) return '';
      return `<div class="section-title">${esc(g)}</div><div class="list">${exs.map((e) => `
        <a class="li" href="#exercise/${e.id}"><div class="li-main"><div class="li-title">${esc(e.name)}</div>
          <div class="li-sub">${e.repMin}–${e.repMax} reps · ${esc(EQUIPMENT[e.equip] || e.equip)}${e.perSide ? ` · bar ${fmtNum(e.bar)} kg` : ''}${e.rest != null ? ` · rest ${fmtRest(e.rest)}` : ''}</div></div>
          <span class="li-end chev">${icon('chevronRight', 20)}</span></a>`).join('')}</div>`;
    }).join('')}`;
}

/* ------------------------------------------------------------------ */
/* Exercise form                                                       */
/* ------------------------------------------------------------------ */

export function renderExerciseForm(id) {
  const isNew = id === 'new';
  const ex = isNew ? { name: '', group: '', equip: 'machine', perSide: false, bar: 0, repMin: 8, repMax: 12, aliases: [], rest: null } : exById(id);
  const $app = document.getElementById('app');
  if (!ex) { $app.innerHTML = head({ title: 'Not found', back: { href: '#settings/exercises', label: 'Exercises' } }); return; }
  const used = isNew ? 0 : app.state.sessions.filter((s) => s.entries.some((e) => e.exId === id)).length;
  const rd = app.state.settings.restDefault;

  $app.innerHTML = `${head({ title: isNew ? 'New exercise' : ex.name, back: { href: '#settings/exercises', label: 'Exercises' } })}
    <form id="ex-form" autocomplete="off" style="border-top:1px solid var(--line)">
      <div class="field-row"><label for="f-name">Name</label><input id="f-name" name="name" value="${esc(ex.name)}" style="width:60%" placeholder="Required"></div>
      <div class="field-row"><label for="f-group">Muscle group</label><select id="f-group" name="group">${groupOptions(ex.group)}</select></div>
      <div class="field-row"><label for="f-equip">Equipment</label><select id="f-equip" name="equip" data-change="ex-equip">${Object.entries(EQUIPMENT).map(([k, v]) => `<option value="${k}"${k === ex.equip ? ' selected' : ''}>${esc(v.replace(/ \(plates per side\)/, ''))}</option>`).join('')}</select></div>
      <div class="field-row"><label for="f-min">Rep range: min</label><input id="f-min" name="repMin" inputmode="numeric" value="${ex.repMin}"></div>
      <div class="field-row"><label for="f-max">Rep range: max</label><input id="f-max" name="repMax" inputmode="numeric" value="${ex.repMax}"></div>
      <div class="field-row"><label for="f-rest">Rest timer</label><select id="f-rest" name="rest">
        <option value=""${ex.rest == null ? ' selected' : ''}>Default (${fmtRest(rd)})</option>
        ${REST_CHOICES.map((r) => `<option value="${r}"${r === ex.rest ? ' selected' : ''}>${fmtRest(r)}</option>`).join('')}</select></div>
      <div class="field-row"><label for="f-ps">Log plates per side (2 × 30)</label><input type="checkbox" id="f-ps" name="perSide"${ex.perSide ? ' checked' : ''} data-change="ex-perside"></div>
      <div class="field-row" id="bar-row"${ex.perSide ? '' : ' hidden'}><label for="f-bar">Bar weight (kg)</label><input id="f-bar" name="bar" inputmode="decimal" value="${fmtNum(ex.bar, 2)}"></div>
      <label class="label" for="f-alias">Other names for “Paste from notes” (comma separated)</label>
      <input class="input" id="f-alias" name="aliases" value="${esc((ex.aliases || []).join(', '))}" placeholder="e.g. tirage vertical, lat pull">
      <button class="btn btn-primary" type="submit" style="margin-top:24px">Save</button>
    </form>
    ${isNew ? '' : `<div class="list" style="margin-top:24px"><button class="li" data-act="ex-delete" data-id="${id}">
      <span class="li-icon down">${icon('trash', 20)}</span><div class="li-main"><div class="li-title down">Delete exercise</div>
      ${used ? `<div class="li-sub">Also removes its sets from ${used} workout${used > 1 ? 's' : ''}</div>` : ''}</div></button></div>`}`;

  document.getElementById('ex-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const name = String(f.get('name')).trim();
    const repMin = parseNumber(f.get('repMin')), repMax = parseNumber(f.get('repMax'));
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
    const rest = f.get('rest');
    if (isNew) app.state.exercises.push({ id: uid(), ...data, ...(rest === '' ? {} : { rest: Number(rest) }) });
    else {
      Object.assign(ex, data);
      if (rest === '') delete ex.rest; else ex.rest = Number(rest);
    }
    commit();
    toast('Exercise saved');
    history.length > 1 ? history.back() : go('#settings/exercises');
  });
}

changes['ex-equip'] = (el) => {
  const perSide = el.value === 'smith' || el.value === 'hexbar';
  const cb = el.form.perSide;
  if (perSide !== cb.checked) { cb.checked = perSide; changes['ex-perside'](cb); }
};
changes['ex-perside'] = (el) => { document.getElementById('bar-row').hidden = !el.checked; };

actions['ex-delete'] = (el) => {
  const id = el.dataset.id;
  const name = exById(id).name;
  go('#settings/exercises');
  withUndo(`${name} deleted`, () => {
    const st = app.state;
    st.exercises = st.exercises.filter((e) => e.id !== id);
    st.sessions.forEach((s) => { s.entries = s.entries.filter((e) => e.exId !== id); });
    st.sessions = st.sessions.filter((s) => s.entries.length);
    if (st.draft) st.draft.exercises = st.draft.exercises.filter((b) => b.exId !== id);
  });
};
