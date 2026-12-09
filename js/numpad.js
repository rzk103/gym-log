/**
 * Bottom-sheet number pad: big keys, steppers, no system keyboard.
 *
 * openNumpad({
 *   title, label,          // e.g. "Set 2 · Smith squat", "kg per side"
 *   value,                 // current number or null
 *   placeholder,           // suggestion shown greyed when value is null
 *   steps: [-2.5, 2.5],    // stepper buttons
 *   decimals: true,        // allow "."
 *   hint: (n) => string,   // live sub-line, e.g. "≈ 75 kg total"
 *   next: { label, run },  // optional second button (e.g. "Reps")
 *   onCommit: (n|null) => void,
 * })
 * The first key press replaces the shown value (like a calculator).
 */

import { actions, openSheet, closeSheet, haptic } from './core.js';
import { icon } from './icons.js';
import { esc, fmtNum } from './util.js';

let pad = null;

const current = () => {
  if (pad.text !== '') return parseFloat(pad.text);
  return pad.value ?? pad.placeholder ?? 0;
};

function displayHTML() {
  const typed = pad.text !== '' || pad.value != null;
  const shown = pad.text !== '' ? pad.text : fmtNum(pad.value ?? pad.placeholder ?? 0, 2);
  const n = current();
  return `<div class="np-value${typed ? '' : ' is-suggested'}">${esc(shown)}</div>
    <div class="np-hint">${esc(pad.hint ? pad.hint(n) : '') || '&nbsp;'}</div>`;
}

function refreshDisplay() {
  const el = document.getElementById('np-display');
  if (el) el.innerHTML = displayHTML();
}

export function openNumpad(opts) {
  pad = { text: '', fresh: true, steps: [-1, 1], decimals: false, ...opts };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', pad.decimals ? '.' : '', '0', 'back'];
  openSheet(`
    <div class="np">
      <div class="np-head">
        <div><div class="np-title">${esc(pad.title)}</div><div class="np-label">${esc(pad.label)}</div></div>
        <div id="np-display" class="np-display" aria-live="polite">${displayHTML()}</div>
      </div>
      <div class="np-steps">
        ${pad.steps.map((d) => `<button class="np-step" data-act="np-step" data-d="${d}">${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d), 2)}</button>`).join('')}
      </div>
      <div class="np-keys">
        ${keys.map((k) => (k === ''
          ? '<span></span>'
          : `<button class="np-key" data-act="np-key" data-k="${k}" aria-label="${k === 'back' ? 'Delete' : k}">${k === 'back' ? icon('backspace', 26) : k}</button>`)).join('')}
      </div>
      <div class="np-foot">
        ${pad.next ? `<button class="btn" data-act="np-next">${esc(pad.next.label)}</button>` : ''}
        <button class="btn btn-primary" data-act="np-done">Done</button>
      </div>
    </div>`, { label: pad.title });
}

/** Value to save: null if nothing was typed or stepped. */
function result() {
  if (pad.fresh) return pad.value;
  if (pad.text === '' || pad.text === '.') return null;
  const n = parseFloat(pad.text);
  return Number.isFinite(n) ? n : null;
}

actions['np-key'] = (el) => {
  const k = el.dataset.k;
  haptic(5);
  // After opening or after a stepper, the next digit starts a new number (like a calculator).
  if (pad.fresh || pad.replaceNext) { pad.text = ''; pad.fresh = false; pad.replaceNext = false; }
  if (k === 'back') { pad.text = pad.text.slice(0, -1); }
  else if (k === '.') { if (!pad.text.includes('.')) pad.text = (pad.text || '0') + '.'; }
  else if (pad.text.replace('.', '').length < 5) pad.text = pad.text === '0' ? k : pad.text + k;
  refreshDisplay();
};

actions['np-step'] = (el) => {
  haptic(5);
  const n = Math.max(0, Math.round((current() + Number(el.dataset.d)) * 100) / 100);
  pad.text = String(n);
  pad.fresh = false;
  pad.replaceNext = true;
  refreshDisplay();
};

actions['np-done'] = () => {
  const v = result();
  const cb = pad.onCommit;
  closeSheet();
  cb?.(v);
};

actions['np-next'] = () => {
  const v = result();
  const { onCommit, next } = pad;
  onCommit?.(v);
  next.run();
};
