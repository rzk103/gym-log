/**
 * Settings (#settings), exercise library (#settings/exercises), exercise form (#exercise/<id|new>).
 */

import { app, actions, changes, commit, rerender, go, exById, toast, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head, fmtRest, groupOptions, saveFile, exerciseSummary } from './ui.js';
import { GROUPS, EQUIPMENT, KINDS, REST_GROUPS, kindOf, holdRange, restGroupOf } from './library.js';
import { restFor } from './workout.js';
import { SOUNDS, playSound, saveCustomSound, removeCustomSound, unlockAudio } from './sound.js';
import { startTestRest } from './rest.js';
import { DEFAULT_REST_SOUND } from './store.js';
import { exportJSON, importJSON, exportFileName, defaultState, latestBackupKey } from './store.js';
import { parseNumber } from './parser.js';
import { today, fmtNum, esc, uid } from './util.js';

const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240];

export function renderSettings(arg) {
  if (arg === 'exercises') return renderExercises();
  const { profile: p, settings: s } = app.state;
  const preKey = latestBackupKey();

  document.getElementById('app').innerHTML = `${head({ title: 'Settings', back: { href: '#train', label: 'Train' } })}
    <div class="list">
      <a class="li" href="#settings/exercises"><span class="li-icon">${icon('list')}</span><div class="li-main"><div class="li-title">Exercises</div>
        <div class="li-sub">Rep ranges, bar weights, rest times, names for pasting</div></div>
        <span class="li-end">${app.state.exercises.length}<span class="chev">${icon('chevronRight', 20)}</span></span></a>
    </div>

    ${restTimerHTML()}

    <div class="section-title">Training</div>
    <div class="list">
      <div class="field-row"><label for="st-ws">Weight step (kg)</label><input id="st-ws" inputmode="decimal" data-change="setting" data-k="settings.weightStep" value="${fmtNum(s.weightStep, 2)}"></div>
      <div class="field-row"><label for="st-ds">Dumbbell jump (kg)</label><input id="st-ds" inputmode="decimal" data-change="setting" data-k="settings.dumbbellStep" value="${fmtNum(s.dumbbellStep, 2)}"></div>
      <div class="field-row"><label for="st-ss">Plates per side step (kg)</label><input id="st-ss" inputmode="decimal" data-change="setting" data-k="settings.sideStep" value="${fmtNum(s.sideStep, 2)}"></div>
    </div>

    <div class="section-title">Profile<span class="count">Shown in copied reports</span></div>
    <div class="list">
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

/* ------------------------------------------------------------------ */
/* Rest timer: default rest per exercise type, end sound               */
/* ------------------------------------------------------------------ */

const snd = () => {
  const st = app.state.settings;
  // Fill missing fields in place: callers hold on to this object, so never swap it for a copy.
  if (!st.restSound) st.restSound = {};
  for (const [k, v] of Object.entries(DEFAULT_REST_SOUND)) if (!(k in st.restSound)) st.restSound[k] = v;
  return st.restSound;
};

function restTimerHTML() {
  const st = app.state.settings;
  const by = st.restByType;
  const so = snd();
  const row = (id, title, sub = '') => `<div class="snd-row${so.sound === id ? ' on' : ''}">
      <button class="snd-pick" data-act="snd-pick" data-id="${id}" role="radio" aria-checked="${so.sound === id}">
        <span class="snd-dot">${icon('check', 16)}</span>
        <span class="li-main"><span class="li-title">${esc(title)}</span>${sub ? `<span class="li-sub">${esc(sub)}</span>` : ''}</span></button>
      ${id === 'silent' || (id === 'custom' && !so.customName) ? '<span></span>'
        : `<button class="icon-btn snd-play" data-act="snd-play" data-id="${id}" aria-label="Play ${esc(title)}">${icon('play', 18)}</button>`}
    </div>`;
  return `<div class="section-title">Rest timer</div>
    <div class="list">
      ${Object.entries(REST_GROUPS).map(([g, label]) => `<div class="field-row"><label for="st-rest-${g}">${esc(label)}</label>
        <select id="st-rest-${g}" data-change="rest-type" data-g="${g}">${REST_CHOICES.filter(Boolean).map((r) => `<option value="${r}"${r === by[g] ? ' selected' : ''}>${fmtRest(r)}</option>`).join('')}</select></div>`).join('')}
    </div>
    <p class="foot-note">Default rest for each type of exercise. An exercise's own rest time (its ⋯ menu) comes first.</p>
    <div class="section-title">Sound when rest is over</div>
    <div class="snd-list" role="radiogroup" aria-label="Rest sound">
      ${Object.entries(SOUNDS).map(([id, title]) => row(id, title)).join('')}
      ${row('custom', 'My own sound', so.customName || 'Choose a sound file from your phone')}
    </div>
    ${so.customName ? `<div class="btn-row" style="margin-top:8px"><button class="btn btn-secondary" data-act="snd-file">Change file</button>
      <button class="btn btn-secondary" data-act="snd-remove">Remove</button></div>` : ''}
    <input type="file" id="snd-file" accept="audio/*" hidden data-change="snd-file">
    <div class="list" style="margin-top:12px">
      <div class="field-row"><label for="snd-vol">${icon('volume', 20)} Volume</label>
        <input type="range" id="snd-vol" class="range" min="0" max="100" step="5" value="${Math.round((so.volume ?? 0.8) * 100)}" data-change="snd-volume" aria-label="Volume"></div>
      <div class="field-row"><label for="snd-vib">Vibrate<span class="small muted" style="display:block">Android only: iPhone browsers can't vibrate</span></label>
        <input type="checkbox" id="snd-vib" data-change="snd-flag" data-k="vibrate"${so.vibrate ? ' checked' : ''}></div>
      <div class="field-row"><label for="snd-warn">Warning beep at 10 s left</label>
        <input type="checkbox" id="snd-warn" data-change="snd-flag" data-k="warn10"${so.warn10 ? ' checked' : ''}></div>
    </div>
    <button class="btn btn-secondary" style="margin-top:16px" data-act="snd-test">${icon('timer', 20)}Test with a 5 s rest</button>`;
}

changes['rest-type'] = (el) => {
  app.state.settings.restByType = { ...app.state.settings.restByType, [el.dataset.g]: Number(el.value) };
  commit();
  toast(`${REST_GROUPS[el.dataset.g]}: rest ${fmtRest(Number(el.value))}`);
};
actions['snd-pick'] = (el) => {
  const id = el.dataset.id;
  if (id === 'custom' && !snd().customName) return actions['snd-file']();
  snd().sound = id;
  commit();
  rerender();
  if (id !== 'silent') playSound(id, snd().volume);
};
actions['snd-play'] = (el) => { unlockAudio(); playSound(el.dataset.id, snd().volume); };
actions['snd-file'] = () => document.getElementById('snd-file').click();
changes['snd-file'] = async (el) => {
  const file = el.files[0];
  el.value = '';
  if (!file) return;
  try {
    const res = await saveCustomSound(file);
    Object.assign(snd(), { sound: 'custom', customName: res.name });
    commit();
    rerender();
    playSound('custom', snd().volume);
    toast(`Sound saved: ${res.name}`);
  } catch (e) { toast(e.message); }
};
actions['snd-remove'] = async () => {
  await removeCustomSound().catch(() => {});
  Object.assign(snd(), { customName: null, ...(snd().sound === 'custom' ? { sound: 'chime' } : {}) });
  commit();
  rerender();
  toast('Your sound was removed');
};
changes['snd-volume'] = (el) => {
  snd().volume = Number(el.value) / 100;
  commit();
  playSound(snd().sound === 'silent' ? 'chime' : snd().sound, snd().volume);
};
changes['snd-flag'] = (el) => { snd()[el.dataset.k] = el.checked; commit(); };
actions['snd-test'] = () => {
  unlockAudio();
  startTestRest(5);
  toast('Rest test: 5 s');
};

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
    <div class="btn-row" style="margin-top:16px"><button class="btn btn-secondary" data-act="sheet-close">Cancel</button>
    <button class="btn btn-primary" data-act="import-confirm">Replace</button></div>`, { label: 'Import backup' });
};
actions['import-confirm'] = () => {
  const next = app.ui.pendingImport;
  closeSheet();
  withUndo('Data imported', () => { app.state = next; });
};

actions.erase = () => openSheet(`<div class="sheet-title">Erase all data?</div>
  <p class="muted">Deletes every workout, cardio activity, weigh-in and custom exercise on this phone. Export a backup first.</p>
  <div class="btn-row" style="margin-top:16px"><button class="btn btn-secondary" data-act="sheet-close">Cancel</button>
  <button class="btn btn-secondary" style="color:var(--danger)" data-act="erase-confirm">Erase</button></div>`, { label: 'Erase all data' });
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
          <div class="li-sub">${esc(exerciseSummary(e))}${e.rest != null ? ` · rest ${fmtRest(e.rest)}` : ''}</div></div>
          <span class="li-end chev">${icon('chevronRight', 20)}</span></a>`).join('')}</div>`;
    }).join('')}`;
}

/* ------------------------------------------------------------------ */
/* Exercise form                                                       */
/* ------------------------------------------------------------------ */

export function renderExerciseForm(id) {
  const isNew = id === 'new';
  const ex = isNew ? { name: '', group: '', equip: 'machine', perSide: false, bar: 0, repMin: 8, repMax: 12, aliases: [], rest: null } : exById(id);
  const kind = kindOf(ex);
  const [hMin, hMax] = holdRange(ex);
  const byType = app.state.settings.restByType;
  const $app = document.getElementById('app');
  if (!ex) { $app.innerHTML = head({ title: 'Not found', back: { href: '#settings/exercises', label: 'Exercises' } }); return; }
  const used = isNew ? 0 : app.state.sessions.filter((s) => s.entries.some((e) => e.exId === id)).length;

  $app.innerHTML = `${head({ title: isNew ? 'New exercise' : ex.name, back: { href: '#settings/exercises', label: 'Exercises' } })}
    <form id="ex-form" autocomplete="off"${isNew ? "" : ` data-id="${esc(ex.id)}"`}>
      <div class="list" style="margin-top:24px">
      <div class="field-row"><label for="f-name">Name</label><input id="f-name" name="name" value="${esc(ex.name)}" style="width:60%" placeholder="Required"></div>
      <div class="field-row"><label for="f-group">Muscle group</label><select id="f-group" name="group">${groupOptions(ex.group)}</select></div>
      <div class="field-row"><label for="f-kind">Type</label><select id="f-kind" name="kind" data-change="ex-kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
      </div>
      <p class="foot-note kind-note" id="kind-note">${esc(KIND_NOTE[kind])}</p>
      <div class="list" data-kinds="weight_reps">
        <div class="field-row"><label for="f-equip">Equipment</label><select id="f-equip" name="equip" data-change="ex-equip">${Object.entries(EQUIPMENT).filter(([k]) => k !== 'bodyweight').map(([k, v]) => `<option value="${k}"${k === ex.equip ? ' selected' : ''}>${esc(v.replace(/ \(plates per side\)/, ''))}</option>`).join('')}</select></div>
        <div class="field-row"><label for="f-ps">Log plates per side (2 × 30)</label><input type="checkbox" id="f-ps" name="perSide"${ex.perSide ? ' checked' : ''} data-change="ex-perside"></div>
        <div class="field-row" id="bar-row"${ex.perSide ? '' : ' hidden'}><label for="f-bar">Bar weight (kg)</label><input id="f-bar" name="bar" inputmode="decimal" value="${fmtNum(ex.bar, 2)}"></div>
      </div>
      <div class="list" data-kinds="weight_reps bodyweight_reps">
        <div class="field-row"><label for="f-min">Rep range: min</label><input id="f-min" name="repMin" inputmode="numeric" value="${ex.repMin}"></div>
        <div class="field-row"><label for="f-max">Rep range: max</label><input id="f-max" name="repMax" inputmode="numeric" value="${ex.repMax}"></div>
        <div class="field-row"><label for="f-cmp">Default rest</label><select id="f-cmp" name="compound">
          ${['compound', 'isolation'].map((g) => `<option value="${g}"${restGroupOf({ ...ex, kind: 'weight_reps' }) === g ? ' selected' : ''}>${REST_GROUPS[g]} (${fmtRest(byType[g])})</option>`).join('')}</select></div>
      </div>
      <div class="list" data-kinds="timed">
        <div class="field-row"><label for="f-hmin">Target hold: min (s)</label><input id="f-hmin" name="holdMin" inputmode="numeric" value="${hMin}"></div>
        <div class="field-row"><label for="f-hmax">Target hold: max (s)</label><input id="f-hmax" name="holdMax" inputmode="numeric" value="${hMax}"></div>
        <div class="field-row"><label for="f-each">Each side (time is per side)</label><input type="checkbox" id="f-each" name="eachSide"${ex.eachSide ? ' checked' : ''}></div>
      </div>
      <div class="list"><div class="field-row"><label for="f-rest">Rest timer</label><select id="f-rest" name="rest">
        <option value=""${ex.rest == null ? ' selected' : ''}>Default (${fmtRest(restFor(app.state, ex.id))})</option>
        ${REST_CHOICES.map((r) => `<option value="${r}"${r === ex.rest ? ' selected' : ''}>${fmtRest(r)}</option>`).join('')}</select></div></div>
      <label class="section-title" for="f-alias">Other names for “Paste from notes” (comma separated)</label>
      <input class="input" id="f-alias" name="aliases" value="${esc((ex.aliases || []).join(', '))}" placeholder="e.g. tirage vertical, lat pull">
      <button class="btn btn-primary" type="submit" style="margin-top:24px">Save</button>
    </form>
    ${isNew ? '' : `<div class="list" style="margin-top:24px"><button class="li danger" data-act="ex-delete" data-id="${id}">
      <span class="li-icon">${icon('trash', 20)}</span><div class="li-main"><div class="li-title">Delete exercise</div>
      ${used ? `<div class="li-sub">Also removes its sets from ${used} workout${used > 1 ? 's' : ''}</div>` : ''}</div></button></div>`}`;

  showKindFields(document.getElementById('ex-form'));
  document.getElementById('ex-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const name = String(f.get('name')).trim();
    const newKind = f.get('kind');
    const repMin = parseNumber(f.get('repMin')), repMax = parseNumber(f.get('repMax'));
    const holdMin = parseNumber(f.get('holdMin')), holdMax = parseNumber(f.get('holdMax'));
    if (!name) return toast('Name is required');
    if (!f.get('group')) return toast('Choose a muscle group');
    if (newKind !== 'timed' && !(repMin > 0 && repMax >= repMin)) return toast('Rep range: min must be ≤ max');
    if (newKind === 'timed' && !(holdMin > 0 && holdMax >= holdMin)) return toast('Target hold: min must be ≤ max');
    // Logged sets are reps or times: an exercise with history can't switch between the two.
    if (used && (newKind === 'timed') !== (kind === 'timed')) return toast(`Logged in ${used} workout${used > 1 ? 's' : ''}: can't switch between reps and time`);
    const data = {
      name, group: f.get('group'),
      repMin: Math.round(repMin ?? ex.repMin ?? 8), repMax: Math.round(repMax ?? ex.repMax ?? 12),
      aliases: String(f.get('aliases')).split(',').map((a) => a.trim().toLowerCase()).filter(Boolean),
    };
    if (newKind === 'weight_reps') Object.assign(data, { equip: f.get('equip'), perSide: f.get('perSide') === 'on', bar: parseNumber(f.get('bar')) ?? 0 });
    else Object.assign(data, { kind: newKind, equip: 'bodyweight', perSide: false, bar: 0 });
    if (newKind === 'timed') Object.assign(data, { holdMin: Math.round(holdMin), holdMax: Math.round(holdMax), eachSide: f.get('eachSide') === 'on' });
    else data.compound = f.get('compound') === 'compound';
    const rest = f.get('rest');
    if (isNew) app.state.exercises.push({ id: uid(), ...data, ...(rest === '' ? {} : { rest: Number(rest) }) });
    else {
      if (newKind === 'weight_reps') delete ex.kind;
      if (newKind !== 'timed') { delete ex.holdMin; delete ex.holdMax; delete ex.eachSide; }
      if (newKind === 'timed') delete ex.compound;
      Object.assign(ex, data);
      if (rest === '') delete ex.rest; else ex.rest = Number(rest);
    }
    commit();
    toast('Exercise saved');
    history.length > 1 ? history.back() : go('#settings/exercises');
  });
}

const KIND_NOTE = {
  weight_reps: 'Weight × reps for every set.',
  bodyweight_reps: 'Reps, with optional added weight (belt) or assistance (machine, band: type it as −20).',
  timed: 'A time per set (m:ss), with a stopwatch on the row and optional added weight.',
};

/** Show the fields of the chosen type only. */
function showKindFields(form) {
  const k = form.kind.value;
  form.querySelectorAll('[data-kinds]').forEach((d) => { d.hidden = !d.dataset.kinds.split(' ').includes(k); });
  document.getElementById('kind-note').textContent = KIND_NOTE[k];
}
changes['ex-kind'] = (el) => {
  const f = el.form;
  // New exercise: bodyweight moves default to a wider 5–12 rep target (and back), unless already edited.
  if (!f.dataset.id && f.repMin && f.repMax) {
    const bw = f.kind.value === 'bodyweight_reps';
    if (bw && f.repMin.value === '8' && f.repMax.value === '12') f.repMin.value = '5';
    if (!bw && f.repMin.value === '5' && f.repMax.value === '12') f.repMin.value = '8';
  }
  showKindFields(f);
};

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
