/**
 * Gym Log — entry point: routing between screens and boot.
 *
 * Tabs: Train · History · Progress · Body. Settings and the exercise library live under Train.
 * Routes (hash):
 *   #train                  start / live workout
 *   #paste, #paste/preview  paste from notes → editable preview
 *   #settings, #settings/exercises, #exercise/<id|new>
 *   #programs, #program/b:<id> (built-in) | u:<id> (yours), #template-edit/<id|new>
 *   #program-edit/<id|new>, #session-edit/<programId>:<sessionId>
 *   #history, #report/<id>, #edit/<id>, #cardio/<id>
 *   #progress, #body
 * Old v1 links (#log, #library, #weight) are redirected.
 */

import { app, setRender, closeSheet, sheetIsOpen, toast, go } from './core.js';
import { initSwipe } from './swipe.js';
import { initRest } from './rest.js';
import { renderTrain } from './screen-train.js';
import { renderPaste, renderEditSession } from './screen-paste.js';
import { renderHistory, renderReport } from './screen-history.js';
import { renderCardio } from './screen-cardio.js';
import { renderProgress } from './screen-progress.js';
import { renderBody } from './screen-body.js';
import { renderSettings, renderExerciseForm } from './screen-settings.js';
import { renderPrograms, renderProgram } from './screen-programs.js';
import { renderTemplateEdit } from './screen-template.js';
import { renderProgramEdit, renderSessionEdit } from './screen-program-edit.js';

const ROUTES = {
  train: { tab: 'train', title: 'Train', render: renderTrain },
  paste: { tab: 'train', title: 'Paste from notes', render: renderPaste, full: true },
  settings: { tab: 'train', title: 'Settings', render: renderSettings },
  exercise: { tab: 'train', title: 'Exercise', render: renderExerciseForm },
  programs: { tab: 'train', title: 'Programs', render: renderPrograms },
  program: { tab: 'train', title: 'Program', render: renderProgram },
  'template-edit': { tab: 'train', title: 'Workout template', render: renderTemplateEdit },
  'program-edit': { tab: 'train', title: 'Edit program', render: renderProgramEdit },
  'session-edit': { tab: 'train', title: 'Edit session', render: renderSessionEdit },
  history: { tab: 'history', title: 'History', render: renderHistory },
  report: { tab: 'history', title: 'Workout report', render: renderReport },
  edit: { tab: 'history', title: 'Edit workout', render: renderEditSession, full: true },
  cardio: { tab: 'history', title: 'Cardio', render: renderCardio },
  progress: { tab: 'progress', title: 'Progress', render: renderProgress },
  body: { tab: 'body', title: 'Body', render: renderBody },
};
const ALIASES = { log: 'train', library: 'settings/exercises', weight: 'body', '': 'train' };

function parseHash() {
  let h = location.hash.slice(1);
  if (h in ALIASES) { h = ALIASES[h]; history.replaceState(null, '', `#${h}`); }
  const [name, arg] = h.split('/');
  return { name: ROUTES[name] ? name : 'train', arg: arg ? decodeURIComponent(arg) : undefined };
}

/**
 * The template and program editors keep a working copy until Save. Leaving one for any other
 * screen drops the copy; if it had changes, an Undo toast brings them back (no confirm dialog).
 */
const EDITORS = [
  { key: 'tplEdit', routes: ['template-edit'], changed: (ed) => JSON.stringify({ name: ed.name, exercises: ed.exercises }) !== ed.orig,
    href: (ed) => `#template-edit/${ed.id}`, name: (ed) => ed.name.trim() || 'the new workout' },
  { key: 'progEdit', routes: ['program-edit', 'session-edit'], changed: (ed) => JSON.stringify(ed.p) !== ed.orig,
    href: (ed) => `#program-edit/${ed.id}`, name: (ed) => ed.p.name.trim() || 'the new program' },
];
function leaveEditors(name) {
  const lost = [];
  for (const e of EDITORS) {
    const ed = app.ui[e.key];
    if (!ed || e.routes.includes(name)) continue;
    app.ui[e.key] = null;
    if (e.changed(ed)) lost.push([e, ed]);
  }
  if (!lost.length) return;
  const [e, ed] = lost[0];
  toast(`Changes to ${e.name(ed)} not saved`, {
    undo: () => { for (const [x, d] of lost) app.ui[x.key] = d; go(e.href(ed)); },
  });
}

function render() {
  const { name, arg } = parseHash();
  leaveEditors(name);
  const route = ROUTES[name];
  document.title = `${route.title} · Gym Log`;
  document.body.classList.toggle('fullscreen', !!route.full);
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.tab === route.tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  route.render(arg);
}

setRender(render);
window.addEventListener('hashchange', () => {
  if (sheetIsOpen()) closeSheet();
  render();
  window.scrollTo(0, 0);
});

initSwipe(document);
initRest();
render();

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

// Tells the start-up guard in index.html that the app is running.
window.gymBooted?.();
