/**
 * Bottom-sheet number pad: big keys, steppers, no system keyboard.
 *
 * openNumpad({
 *   title, label,          // e.g. "Smith squat · Set 2", "kg per side" (shown under the value when there's no hint)
 *   unit,                  // shown next to the value: "kg", "reps"
 *   doneLabel,             // primary button when there's no `next` (default "Done"; "Save" for a weigh-in)
 *   cancel: false,         // top-right button reads "Cancel" and closes without saving (else "Done" saves)
 *   value,                 // current number or null
 *   placeholder,           // suggestion shown greyed when value is null
 *   mode: 'number',        // 'number' | 'duration' (seconds, typed as h mm ss) | 'clock' (minutes after midnight, typed as hh mm)
 *   steps: [-2.5, 2.5],    // stepper buttons (seconds for 'duration', minutes for 'clock')
 *   decimals: true,        // allow "." ('number' mode); a number = max decimals kept
 *   allowNegative: false,  // 'number' mode: adds a ± key (assisted bodyweight = negative kg)
 *   hint: (n) => string,   // live sub-line, e.g. "≈ 75 kg total"
 *   next: { label, run, primary },  // optional: the primary button becomes "Next: reps" (or `primary`) and runs it
 *   onCommit: (n|null) => void,
 *   inline: { back },      // open inside the current sheet; Done returns there with back()
 * })
 * The first key press replaces the shown value (like a calculator). Time modes fill from the
 * right like a microwave: 2 5 1 0 -> 25:10.
 */

import { actions, openSheet, updateSheet, closeSheet, haptic } from './core.js';
import { icon } from './icons.js';
import { esc, fmtNum } from './util.js';

let pad = null;

const p2 = (n) => String(n).padStart(2, '0');
const MAXLEN = { number: 5, duration: 6, clock: 4 };

/* ---------- time modes: digits <-> value ---------- */

function digitsToValue(d) {
  if (pad.mode === 'duration') {
    const s = d.padStart(6, '0');
    return Number(s.slice(0, 2)) * 3600 + Number(s.slice(2, 4)) * 60 + Number(s.slice(4, 6));
  }
  const s = d.padStart(4, '0');
  const h = Number(s.slice(0, 2)), m = Number(s.slice(2, 4));
  return h < 24 && m < 60 ? h * 60 + m : NaN;
}
function valueToDigits(v) {
  if (pad.mode === 'duration') {
    const h = Math.min(99, Math.floor(v / 3600)), m = Math.floor((v % 3600) / 60), s = v % 60;
    return `${h}${p2(m)}${p2(s)}`.replace(/^0+/, '');
  }
  return `${p2(Math.floor(v / 60))}${p2(v % 60)}`.replace(/^0+/, '');
}
function fmtValue(v) {
  if (v == null || Number.isNaN(v)) return '–';
  if (pad.mode === 'duration') {
    const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = v % 60;
    return h ? `${h}:${p2(m)}:${p2(s)}` : `${m}:${p2(s)}`;
  }
  if (pad.mode === 'clock') return `${p2(Math.floor(v / 60))}:${p2(v % 60)}`;
  const t = fmtNum(Math.abs(v), typeof pad.decimals === 'number' ? pad.decimals : 2);
  return v < 0 ? `−${t}` : t;
}
/** What the typed digits look like while typing: "25:10", "1:02:05", "17:05". */
function fmtTyped() {
  if (pad.mode === 'number') return `${pad.neg ? '−' : ''}${pad.text}`;
  if (pad.mode === 'duration') {
    const s = pad.text.padStart(6, '0');
    const h = Number(s.slice(0, 2));
    return h ? `${h}:${s.slice(2, 4)}:${s.slice(4, 6)}` : `${Number(s.slice(2, 4))}:${s.slice(4, 6)}`;
  }
  const s = pad.text.padStart(4, '0');
  return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
}

/* ---------- state ---------- */

const typedValue = () => (pad.mode === 'number' ? (pad.neg ? -1 : 1) * parseFloat(pad.text) : digitsToValue(pad.text));
const current = () => {
  if (pad.text !== '') { const v = typedValue(); if (Number.isFinite(v)) return v; }
  return pad.value ?? pad.placeholder ?? 0;
};

function displayHTML() {
  const typed = pad.text !== '' || pad.value != null;
  const shown = pad.text !== '' ? fmtTyped() : fmtValue(pad.value ?? pad.placeholder ?? 0);
  return `<span class="np-value${typed ? '' : ' is-suggested'}">${esc(shown)}</span>${pad.unit ? `<span class="unit">${esc(pad.unit)}</span>` : ''}`;
}
function hintHTML() {
  const invalid = pad.text !== '' && !Number.isFinite(typedValue());
  const hint = invalid ? (pad.mode === 'clock' ? 'Not a valid time' : '') : (pad.hint ? pad.hint(current()) : '') || (pad.label !== pad.unit ? pad.label : '') || '';
  return { cls: invalid ? 'np-hint warn' : 'np-hint', html: esc(hint || '') };
}

function refreshDisplay() {
  const el = document.getElementById('np-display');
  if (el) el.innerHTML = displayHTML();
  const h = document.getElementById('np-hint');
  if (h) { const { cls, html } = hintHTML(); h.className = cls; h.innerHTML = html; }
}

function stepLabel(d) {
  const a = Math.abs(d);
  const txt = pad.mode === 'duration' ? (a >= 60 ? `${a / 60} min` : `${a} s`) : pad.mode === 'clock' ? `${a} min` : fmtNum(a, 2);
  return `${d > 0 ? '+' : '−'}${txt}`;
}

export function openNumpad(opts) {
  pad = { text: '', fresh: true, steps: [-1, 1], decimals: false, mode: 'number', allowNegative: false, ...opts };
  pad.neg = pad.allowNegative && (pad.value ?? pad.placeholder ?? 0) < 0;
  const dot = pad.mode === 'number' && pad.decimals ? '.' : '';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', dot, '0', 'back'];
  const neg = pad.steps.filter((d) => d < 0), pos = pad.steps.filter((d) => d > 0);
  const step = (d) => `<button class="np-step" data-act="np-step" data-d="${d}">${stepLabel(d)}</button>`;
  const hint = hintHTML();
  const primary = pad.next ? pad.next.primary || `Next: ${pad.next.label.toLowerCase()}` : pad.doneLabel || 'Done';
  const html = `
    <div class="np">
      <div class="np-head">
        <div class="np-title">${esc(pad.title)}</div>
        <button class="btn-text" data-act="${pad.cancel ? 'np-cancel' : 'np-done'}">${pad.cancel ? 'Cancel' : 'Done'}</button>
      </div>
      <div class="np-steps">
        <div class="np-side">${pad.allowNegative && pad.mode === 'number' ? '<button class="np-step" data-act="np-sign" aria-label="Plus or minus">±</button>' : ''}${neg.map(step).join('')}</div>
        <div id="np-display" class="np-display" aria-live="polite">${displayHTML()}</div>
        <div class="np-side">${pos.map(step).join('')}</div>
      </div>
      <div id="np-hint" class="${hint.cls}">${hint.html}</div>
      <div class="np-keys">
        ${keys.map((k) => (k === ''
          ? '<button class="np-key" disabled aria-hidden="true" tabindex="-1">.</button>'
          : `<button class="np-key" data-act="np-key" data-k="${k}" aria-label="${k === 'back' ? 'Delete' : k}">${k === 'back' ? icon('backspace', 28) : k}</button>`)).join('')}
      </div>
      <div class="np-foot">
        <button class="btn btn-primary" data-act="${pad.next ? 'np-next' : 'np-done'}">${esc(primary)}</button>
      </div>
    </div>`;
  if (pad.inline) updateSheet(html);
  else openSheet(html, { label: pad.title, backdrop: false, numpad: true });
}

/** Value to save: null if cleared; the old value if nothing valid was typed. */
function result() {
  if (pad.fresh) return pad.value;
  if (pad.text === '' || pad.text === '.') return null;
  const n = typedValue();
  if (!Number.isFinite(n)) return pad.value; // e.g. 25:70 as a clock time
  if (pad.mode === 'duration' && n === 0) return null;
  if (n === 0) return 0; // never -0
  return typeof pad.decimals === 'number' ? Math.round(n * 10 ** pad.decimals) / 10 ** pad.decimals : n;
}

actions['np-key'] = (el) => {
  const k = el.dataset.k;
  haptic(5);
  // After opening or after a stepper, the next digit starts a new number (like a calculator).
  if (pad.fresh || pad.replaceNext) { pad.text = ''; pad.fresh = false; pad.replaceNext = false; }
  if (k === 'back') pad.text = pad.text.slice(0, -1);
  else if (k === '.') { if (!pad.text.includes('.')) pad.text = (pad.text || '0') + '.'; }
  else if (pad.mode !== 'number') { if (pad.text.length < MAXLEN[pad.mode]) pad.text = (pad.text + k).replace(/^0+/, ''); }
  else if (pad.text.replace('.', '').length < MAXLEN.number) pad.text = pad.text === '0' ? k : pad.text + k;
  refreshDisplay();
};

actions['np-step'] = (el) => {
  haptic(5);
  const d = Number(el.dataset.d);
  if (pad.mode === 'number') {
    let v = Math.round((current() + d) * 100) / 100;
    if (!pad.allowNegative) v = Math.max(0, v);
    pad.neg = v < 0;
    pad.text = String(Math.abs(v));
  } else {
    let v = current() + d;
    v = pad.mode === 'clock' ? ((v % 1440) + 1440) % 1440 : Math.max(0, v);
    pad.text = valueToDigits(v) || '0';
  }
  pad.fresh = false;
  pad.replaceNext = true;
  refreshDisplay();
};

/** ± : flip the sign of the shown number (assisted ↔ added); digits typed next keep the sign. */
actions['np-sign'] = () => {
  haptic(5);
  const v = current();
  pad.neg = v === 0 ? !pad.neg : v > 0;
  pad.text = String(Math.abs(v));
  pad.fresh = false;
  pad.replaceNext = true;
  refreshDisplay();
};

actions['np-done'] = () => {
  const v = result();
  const { onCommit, inline } = pad;
  if (inline) { onCommit?.(v); inline.back(); return; }
  closeSheet();
  onCommit?.(v);
};

actions['np-cancel'] = () => {
  const { inline } = pad;
  if (inline) { inline.back(); return; }
  closeSheet();
};

actions['np-next'] = () => {
  const v = result();
  const { onCommit, next } = pad;
  onCommit?.(v);
  next.run();
};
