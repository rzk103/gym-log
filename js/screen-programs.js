/**
 * Programs (#programs): the active program, My workouts (templates), My programs and the
 * built-in library. Program detail (#program/b:<id> built-in, #program/u:<id> yours).
 * Also the "Next up" card shown on Train, and starting a program session.
 *
 * Built-in programs are read-only: any change goes into a copy in My programs (Customize).
 */

import { app, actions, commit, rerender, go, toast, haptic, withUndo, openSheet, closeSheet } from './core.js';
import { icon } from './icons.js';
import { head } from './ui.js';
import { openCardioLog } from './screen-cardio.js';
import { RUN_TYPES } from './cardio.js';
import {
  loadLibrary, libraryNow, programOf, sessionOf, nextSession, startProgram, stopProgram, skipNext, chooseNext,
  sessionPrescriptions, forkProgram, rxName, rxSetsText, fmtRestShort, weeklyTarget,
} from './programs.js';
import { workoutFromPrescriptions } from './workout.js';
import { today, esc } from './util.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FILTERS = { all: 'All', d23: '2–3 d', d4: '4 d', d56: '5–6 d', mobility: 'Mobility' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** "b:reddit-ppl" / "u:<id>" <-> { source, id } */
export const progKey = (source, id) => `${source === 'user' ? 'u' : 'b'}:${id}`;
const parseKey = (k = '') => ({ source: k.startsWith('u:') ? 'user' : 'builtin', id: k.slice(2) });

/** Render with the library loaded (it is fetched once; offline it comes from the app's cache). */
function withLibrary(render) {
  const lib = libraryNow();
  if (lib) return render(lib);
  document.getElementById('app').innerHTML = `${head({ title: 'Programs', back: { href: '#train', label: 'Train' } })}<p class="empty">Loading programs…</p>`;
  loadLibrary().then(() => rerender()).catch(() => {
    document.getElementById('app').innerHTML = `${head({ title: 'Programs', back: { href: '#train', label: 'Train' } })}
      <p class="empty">The program library could not be loaded. Check your connection and try again.</p>`;
  });
  return null;
}

/* ================================================================== */
/* Text helpers                                                        */
/* ================================================================== */

const shortName = (s) => String(s?.name || '').split(' · ')[0];
const daysText = (p) => (p.daysPerWeek ? `${p.daysPerWeek} d/week` : 'Any day');

/** "6 exercises · ~60 min" / "Easy Run · 30–45 min · Easy". */
export function sessionLine(s) {
  if (!s) return '';
  if (s.type === 'cardio') {
    const c = s.cardio;
    return [`${c.durationMin[0]}–${c.durationMin[1]} min`, c.sessionType, c.rpe ? `RPE ${c.rpe[0]}–${c.rpe[1]}` : ''].filter(Boolean).join(' · ');
  }
  return `${plural(s.exercises?.length || 0, 'exercise')}${s.minutes ? ` · ~${s.minutes} min` : ''}`;
}

/** Cardio preset for the Log cardio sheet. */
function cardioPreset(source, p, s) {
  const c = s.cardio;
  return {
    sessionType: String(c.sessionType || 'Easy').toLowerCase(),
    programRef: { source, programId: p.id, sessionId: s.id },
    title: `${s.name} · ${sessionLine(s)}`,
    note: c.note || '',
  };
}

/* ================================================================== */
/* Starting sessions                                                   */
/* ================================================================== */

/** Start a session of a program (built-in or yours): a workout, or the cardio sheet for a run. */
export async function startProgramSession(source, programId, sessionId) {
  const lib = await loadLibrary().catch(() => null);
  const p = programOf(app.state, lib, source, programId);
  const s = sessionOf(p, sessionId);
  if (!s) return toast('This session is no longer in the program');
  if (s.type === 'cardio') return openCardioLog(null, cardioPreset(source, p, s));
  if (app.state.draft) { toast('Finish or discard your current workout first'); return go('#train'); }
  const rxs = sessionPrescriptions(app.state, lib, source, s);
  app.state.draft = workoutFromPrescriptions(app.state, rxs, today(), {
    programRef: { source, programId: p.id, sessionId: s.id }, programName: p.name, sessionName: s.name, sessionType: s.type,
  });
  commit();
  haptic(10);
  if (location.hash === '#train') rerender(); else go('#train');
}

/* ================================================================== */
/* Next up (Train) and the active program card                         */
/* ================================================================== */

/** Train: "NEXT UP · Reddit PPL / Pull B · Row / 6 exercises · ~60 min / Start". '' when no program. */
export function nextUpHTML() {
  if (!app.state.activeProgram) return '';
  const lib = libraryNow();
  if (!lib) { loadLibrary().then(() => rerender()).catch(() => {}); return ''; }
  const nx = nextSession(app.state, lib);
  if (!nx?.session) return '';
  const { program: p, session: s } = nx;
  const cardio = s.type === 'cardio';
  return `<section class="card next-up" aria-label="Next up">
      <div class="card-cap">Next up · ${esc(p.name)}</div>
      <div class="card-title">${esc(s.name)}</div>
      <div class="card-sub">${esc(sessionLine(s))}</div>
      <div class="btn-row card-actions">
        <button class="btn btn-secondary" data-act="next-start">${icon(cardio ? 'run' : 'play', 20)}${cardio ? 'Log run' : 'Start'}</button>
        <button class="icon-btn" data-act="prog-menu" aria-label="Program options">${icon('more', 24)}</button>
      </div>
    </section>`;
}

/** Train's Programs row subtitle. */
export function programsRowSub() {
  if (!app.state.activeProgram) return 'Ready-made plans, your workouts';
  const nx = nextSession(app.state, libraryNow());
  if (!nx?.session) return 'Ready-made plans, your workouts';
  return `${nx.program.name} · Next: ${shortName(nx.session)}`;
}

actions['next-start'] = () => {
  const a = app.state.activeProgram;
  const nx = nextSession(app.state, libraryNow());
  if (a && nx?.session) startProgramSession(a.source, a.programId, nx.session.id);
};

actions['prog-menu'] = () => {
  const a = app.state.activeProgram;
  if (!a) return;
  const row = (attrs, ic, title, cls = '') => `<button class="li${cls}" ${attrs}><span class="li-icon">${icon(ic, 24)}</span>
    <div class="li-main"><div class="li-title">${title}</div></div></button>`;
  openSheet(`<div class="sheet-title">${esc(nextSession(app.state, libraryNow())?.program.name || 'Program')}</div>
    <div class="list">
      ${row('data-act="prog-skip"', 'skip', 'Skip to next')}
      ${row('data-act="prog-choose"', 'calendar', 'Choose another day')}
      ${row('data-act="prog-edit"', 'pencil', 'Edit program')}
    </div>
    <div class="list" style="margin-top:12px">${row('data-act="prog-stop"', 'stopCircle', 'Stop program', ' danger')}</div>`, { label: 'Program options' });
};

actions['prog-skip'] = () => {
  closeSheet();
  const skipped = nextSession(app.state, libraryNow())?.session;
  withUndo(`Skipped ${shortName(skipped)}`, () => skipNext(app.state, libraryNow()));
};

actions['prog-choose'] = () => {
  const nx = nextSession(app.state, libraryNow());
  if (!nx) return;
  const { program: p, index } = nx;
  openSheet(`<div class="sheet-title">Choose another day</div>
    <div class="list">${p.rotation.map((sid, i) => {
      const s = sessionOf(p, sid);
      return `<button class="li${i === index ? ' sel' : ''}" data-act="prog-choose-set" data-i="${i}">
        <span class="li-icon">${icon(s?.type === 'cardio' ? 'run' : s?.type === 'mobility' ? 'mobility' : 'dumbbell', 24)}</span>
        <div class="li-main"><div class="li-title">${esc(s?.name || sid)}</div><div class="li-sub">${esc(sessionLine(s))}</div></div>
        ${i === index ? `<span class="li-end">Next</span>` : ''}</button>`;
    }).join('')}</div>`, { label: 'Choose another day' });
};
actions['prog-choose-set'] = (el) => {
  closeSheet();
  const i = Number(el.dataset.i);
  const p = nextSession(app.state, libraryNow())?.program;
  withUndo(`Next: ${shortName(sessionOf(p, p?.rotation[i]))}`, () => chooseNext(app.state, i));
};

actions['prog-stop'] = () => {
  closeSheet();
  withUndo('Program stopped', () => stopProgram(app.state));
};

actions['prog-edit'] = () => {
  closeSheet();
  const a = app.state.activeProgram;
  if (!a) return;
  if (a.source === 'user') return go(`#program-edit/${a.programId}`);
  customize(a.programId, true);
};

/** Customize a built-in: copy it to My programs (keeping your place if it is the active one). */
function customize(programId, keepActive = false) {
  const lib = libraryNow();
  if (!lib) return;
  const wasActive = app.state.activeProgram?.source === 'builtin' && app.state.activeProgram.programId === programId;
  let copy;
  withUndo('Copied to My programs', () => {
    copy = forkProgram(app.state, lib, programId);
    if (wasActive || keepActive) app.state.activeProgram = { ...app.state.activeProgram, source: 'user', programId: copy.id };
  });
  go(`#program-edit/${copy.id}`);
}

/* ================================================================== */
/* Programs screen                                                     */
/* ================================================================== */

export function renderPrograms() {
  app.ui.progEdit = null; // leaving an editor drops its unsaved edits
  app.ui.tplEdit = null;
  withLibrary((lib) => {
    const st = app.state;
    const filter = FILTERS[app.ui.progFilter] ? app.ui.progFilter : 'all';
    const show = (p) => filter === 'all'
      || (filter === 'mobility' && p.category === 'mobility')
      || (filter === 'd23' && [2, 3].includes(p.daysPerWeek))
      || (filter === 'd4' && p.daysPerWeek === 4)
      || (filter === 'd56' && [5, 6].includes(p.daysPerWeek));
    const progRow = (source, p) => `<a class="li" href="#program/${progKey(source, p.id)}">
        <div class="li-main"><div class="li-title">${esc(p.name)}</div>
        <div class="li-sub">${esc([daysText(p), p.minutesPerSession ? `${p.minutesPerSession} min` : `${plural(p.sessions.length, 'session')}`, p.level || (p.basedOn ? 'Customized' : 'Yours')].join(' · '))}</div></div>
        ${isActive(source, p.id) ? '<span class="badge neutral">Active</span>' : ''}
        <span class="chev">${icon('chevronRight')}</span></a>`;
    const cats = Object.entries(lib.categories).map(([key, label]) => {
      const list = lib.programs.filter((p) => p.category === key && show(p));
      return list.length ? `<div class="section-title">${esc(label)}</div><div class="list">${list.map((p) => progRow('builtin', p)).join('')}</div>` : '';
    }).join('');

    document.getElementById('app').innerHTML = `
      ${head({ title: 'Programs', back: { href: '#train', label: 'Train' } })}
      ${activeCardHTML(lib)}
      <div class="section-title">My workouts</div>
      <div class="list">
        ${st.templates.map((t) => `<button class="li" data-act="tpl-open" data-id="${t.id}">
          <span class="li-icon">${icon('template', 24)}</span>
          <div class="li-main"><div class="li-title">${esc(t.name)}</div><div class="li-sub">${plural(t.exercises.length, 'exercise')}</div></div>
          <span class="chev">${icon('chevronRight')}</span></button>`).join('')}
        <a class="li" href="#template-edit/new"><span class="li-icon">${icon('plus', 24)}</span><div class="li-main"><div class="li-title">New workout</div></div></a>
      </div>
      <div class="section-title">My programs</div>
      <div class="list">
        ${st.programs.map((p) => progRow('user', p)).join('')}
        <a class="li" href="#program-edit/new"><span class="li-icon">${icon('plus', 24)}</span><div class="li-main"><div class="li-title">New program</div></div></a>
      </div>
      <div class="section-title">Library</div>
      <div class="filter-row" role="radiogroup" aria-label="Show">${Object.entries(FILTERS).map(([k, label]) =>
        `<button class="${k === filter ? 'on' : ''}" role="radio" aria-checked="${k === filter}" data-act="prog-filter" data-v="${k}">${label}</button>`).join('')}</div>
      ${cats || '<p class="empty">No programs match this filter.</p>'}
      <p class="foot-note">Built-in programs can't be changed. Customize one to make your own copy.</p>`;
  });
}

const isActive = (source, id) => app.state.activeProgram?.source === source && app.state.activeProgram.programId === id;

function activeCardHTML(lib) {
  const nx = nextSession(app.state, lib);
  if (!nx?.session) return '';
  const { program: p, session: s } = nx;
  return `<section class="card" aria-label="Active program">
      <div class="card-cap">Active program</div>
      <div class="card-title">${esc(p.name)}</div>
      <div class="card-sub">Next: ${esc(s.name)} · ${esc(sessionLine(s))}</div>
      <div class="btn-row card-actions">
        <button class="btn btn-primary" data-act="next-start">${s.type === 'cardio' ? 'Log run' : 'Start'}</button>
        <button class="icon-btn" data-act="prog-menu" aria-label="Program options">${icon('more', 24)}</button>
      </div>
    </section>`;
}

actions['prog-filter'] = (el) => { app.ui.progFilter = el.dataset.v; rerender(); };

/* ================================================================== */
/* Program detail                                                      */
/* ================================================================== */

export function renderProgram(arg) {
  app.ui.progEdit = null;
  withLibrary((lib) => {
    const { source, id } = parseKey(arg);
    const p = programOf(app.state, lib, source, id);
    if (!p) { go('#programs'); return; }
    const user = source === 'user';
    const active = isActive(source, id);
    const open = app.ui.progOpen || {};
    const facts = [p.goal, p.level, p.daysPerWeek ? `${p.daysPerWeek} days a week` : 'Any day', p.minutesPerSession ? `${p.minutesPerSession} min` : '']
      .filter(Boolean).join(' · ');
    const nameOf = (rx) => rxName(app.state, lib, rx);
    const sessHTML = p.sessions.map((s) => {
      const isOpen = !!open[`${arg}/${s.id}`];
      const body = s.type === 'cardio'
        ? `<div class="rx-line">${esc(RUN_TYPES[String(s.cardio.sessionType).toLowerCase()] || s.cardio.sessionType)} run · ${esc(sessionLine(s))}</div>
           ${s.cardio.note ? `<div class="rx-note">${esc(s.cardio.note)}</div>` : ''}`
        : (s.exercises || []).map((rx) => `<div class="rx-line"><b>${esc(nameOf(rx))}</b> · ${esc(rxSetsText(rx))} · rest ${fmtRestShort(rx.rest)}${rx.rir != null ? ` · ${rx.rir} in reserve` : ''}</div>
            ${rx.note ? `<div class="rx-note">${esc(rx.note)}</div>` : ''}`).join('');
      const d = `data-src="${source}" data-id="${esc(id)}" data-sid="${esc(s.id)}"`;
      return `<div class="sess${isOpen ? ' open' : ''}">
        <button class="li" data-act="prog-sess-toggle" data-k="${esc(`${arg}/${s.id}`)}" aria-expanded="${isOpen}">
          <span class="li-icon">${icon(s.type === 'cardio' ? 'run' : s.type === 'mobility' ? 'mobility' : 'dumbbell', 24)}</span>
          <div class="li-main"><div class="li-title">${esc(s.name)}</div><div class="li-sub">${esc(s.focus ? `${s.focus} · ` : '')}${esc(sessionLine(s))}</div></div>
          <span class="chev">${icon(isOpen ? 'chevronUp' : 'chevronDown')}</span></button>
        ${isOpen ? `<div class="sess-body">${body}
          <div class="btn-row sess-actions">
            <button class="btn btn-secondary" data-act="prog-session-start" ${d}>${s.type === 'cardio' ? 'Log this run' : 'Start this session now'}</button>
            ${s.type === 'cardio' ? '' : `<button class="btn btn-secondary" data-act="tpl-from-program" ${d}>Save as template</button>`}
          </div></div>` : ''}
      </div>`;
    }).join('');

    const week = Array.isArray(p.week) ? `<div class="section-title">Suggested week</div>
      <div class="week-chips">${p.week.map((sid, i) => {
        const s = sid ? sessionOf(p, sid) : null;
        return `<div class="wk-chip${s ? '' : ' rest'}"><span class="d">${DAYS[i]}</span><span class="s">${esc(s ? shortName(s) : 'Rest')}</span></div>`;
      }).join('')}</div>` : '';

    const more = user ? `<button class="icon-btn" data-act="prog-user-menu" data-id="${esc(id)}" aria-label="Program options">${icon('more', 24)}</button>` : '';
    document.getElementById('app').innerHTML = `
      ${head({ title: p.name, sub: esc(user ? (p.basedOn ? `Your copy of ${lib.programs.find((x) => x.id === p.basedOn)?.name || p.basedOn}` : 'Your program') : facts), back: { href: '#programs', label: 'Programs' }, right: more })}
      ${p.summary ? `<p class="prog-summary">${esc(p.summary)}</p>` : ''}
      ${p.howToProgress?.length ? `<div class="section-title">How to progress</div><ul class="bullets">${p.howToProgress.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${p.warmup ? `<div class="section-title">Warm-up</div><p class="prog-text">${esc(p.warmup)}</p>` : ''}
      ${p.notes?.length ? `<div class="section-title">Notes</div><ul class="bullets">${p.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${week}
      <div class="section-title">Sessions<span class="count">${plural(p.sessions.length, 'session')}${weeklyTarget(p) ? ` · ${weeklyTarget(p)} a week` : ''}</span></div>
      <div class="list sess-list">${sessHTML}</div>
      ${p.source ? `<div class="section-title">Source</div>
        <div class="list"><a class="li" href="${esc(p.source.url)}" target="_blank" rel="noopener noreferrer">
          <div class="li-main"><div class="li-sub wrap">${esc(p.source.label)}</div></div><span class="li-icon">${icon('external', 20)}</span></a></div>` : ''}
      ${user ? '' : `<button class="btn btn-secondary" style="margin-top:24px" data-act="prog-customize" data-id="${esc(id)}">${icon('pencil', 20)}Customize</button>
        <p class="foot-note">Makes your own copy in My programs. This one stays as it is.</p>`}
      ${user ? `<button class="btn btn-secondary" style="margin-top:24px" data-act="prog-open-edit" data-id="${esc(id)}">${icon('pencil', 20)}Edit program</button>` : ''}
      <div class="action-bar">${active
        ? '<button class="btn" disabled>Active program</button>'
        : `<button class="btn btn-primary" data-act="prog-start" data-src="${source}" data-id="${esc(id)}">Start program</button>`}</div>`;
  });
}

actions['prog-sess-toggle'] = (el) => {
  app.ui.progOpen = app.ui.progOpen || {};
  app.ui.progOpen[el.dataset.k] = !app.ui.progOpen[el.dataset.k];
  rerender();
};

actions['prog-session-start'] = (el) => startProgramSession(el.dataset.src, el.dataset.id, el.dataset.sid);

actions['prog-start'] = (el) => {
  const { src, id } = el.dataset;
  const p = programOf(app.state, libraryNow(), src, id);
  if (!p) return;
  const replacing = app.state.activeProgram && !isActive(src, id);
  const start = () => startProgram(app.state, src, id);
  if (replacing) withUndo(`Started ${p.name}`, start);
  else { start(); commit(); haptic(10); toast(`Started ${p.name}`); }
  go('#train');
};

actions['prog-customize'] = (el) => customize(el.dataset.id);
actions['prog-open-edit'] = (el) => go(`#program-edit/${el.dataset.id}`);
