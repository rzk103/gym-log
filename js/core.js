/**
 * App core shared by all screens: the state object, saving, navigation, event delegation,
 * bottom sheets and the toast (with Undo).
 *
 * Event delegation: elements carry data-act="name" (click), data-input="name" (input) or
 * data-change="name" (change); screens register handlers in the matching registry.
 * Listeners are on document so sheets (outside #app) work the same way.
 */

import { loadState, saveState } from './store.js';
import { esc } from './util.js';

export const app = {
  state: loadState(),
  ui: {},            // screen-local UI state that should survive re-renders
};

export const actions = {};
export const inputs = {};
export const changes = {};

let renderFn = () => {};
/** Registered by app.js: re-render the current route. */
export function setRender(fn) { renderFn = fn; }
export function rerender() { renderFn(); }

export function commit() { saveState(app.state); }
export const exById = (id) => app.state.exercises.find((e) => e.id === id);
export const go = (hash) => { location.hash = hash; };

/* ---------- delegation ---------- */

let clickSuppressed = false;
/** Swipe gestures call this so the click that ends a swipe does nothing. */
export function suppressNextClick() { clickSuppressed = true; setTimeout(() => { clickSuppressed = false; }, 400); }

document.addEventListener('click', (ev) => {
  if (clickSuppressed) { clickSuppressed = false; ev.preventDefault(); ev.stopPropagation(); return; }
  const el = ev.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) { ev.preventDefault(); actions[el.dataset.act](el, ev); }
}, true);
document.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-input]');
  if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, ev);
});
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el, ev);
});

/* ---------- haptics ---------- */

export function haptic(pattern = 10) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported (iOS) */ }
}

/* ---------- toast with optional Undo ---------- */

let toastTimer;
let undoFn = null;

export function toast(message, { undo = null, ms = 3000 } = {}) {
  const t = document.getElementById('toast');
  undoFn = undo;
  t.innerHTML = `<span>${esc(message)}</span>${undo ? '<button class="toast-undo" data-act="toast-undo">Undo</button>' : ''}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? Math.max(ms, 5000) : ms);
}
function hideToast() { document.getElementById('toast').hidden = true; undoFn = null; }
actions['toast-undo'] = () => { const fn = undoFn; hideToast(); fn?.(); };

/**
 * Run a destructive change with an Undo toast instead of a confirm dialog.
 * The whole state is snapshotted, so any change (even cascading ones) can be undone.
 */
export function withUndo(message, mutate) {
  const snapshot = JSON.stringify(app.state);
  mutate();
  commit();
  rerender();
  haptic(10);
  toast(message, {
    undo: () => { app.state = JSON.parse(snapshot); commit(); rerender(); },
  });
}

/* ---------- bottom sheet ---------- */

let sheetClose = null;
let sheetGen = 0; // so a close animation never hides a sheet opened right after it

/**
 * Open a bottom sheet with the given inner HTML.
 * @param {string} html
 * @param {{ onClose?: Function, label?: string, backdrop?: boolean, tall?: boolean, numpad?: boolean }} opts
 *   backdrop: false -> no dimming (the number pad: the row being edited stays visible above it)
 *   tall: the sheet starts 58 px from the top (Log cardio)
 *   numpad: the page gets room at the bottom so the row being edited can scroll above the pad
 */
export function openSheet(html, { onClose = null, label = 'Panel', backdrop = true, tall = false, numpad = false } = {}) {
  const root = document.getElementById('sheet');
  root.innerHTML = `<div class="sheet-backdrop" data-act="sheet-close"></div>
    <div class="sheet-panel${tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(label)}">
      <div class="sheet-handle" aria-hidden="true"></div>${html}</div>`;
  root.classList.toggle('no-backdrop', !backdrop);
  document.body.classList.toggle('np-open', numpad);
  root.hidden = false;
  sheetGen++;
  sheetClose = onClose;
  requestAnimationFrame(() => root.classList.add('open'));
}

export function updateSheet(html) {
  const panel = document.querySelector('#sheet .sheet-panel');
  if (panel) panel.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div>${html}`;
}

export function closeSheet() {
  const root = document.getElementById('sheet');
  if (root.hidden) return;
  root.classList.remove('open');
  document.body.classList.remove('np-open');
  document.querySelectorAll('.cell.is-editing').forEach((c) => c.classList.remove('is-editing'));
  const cb = sheetClose;
  sheetClose = null;
  const gen = sheetGen;
  setTimeout(() => { if (gen === sheetGen) { root.hidden = true; root.innerHTML = ''; } }, 180);
  cb?.();
}
export const sheetIsOpen = () => !document.getElementById('sheet').hidden;

actions['sheet-close'] = () => closeSheet();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

/* ---------- clipboard ---------- */

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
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
