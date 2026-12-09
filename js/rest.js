/**
 * Rest timer: a slim bar above the tab bar. Starts when a set is ticked.
 * Tap the bar for +15 s, "Skip" to stop. When it ends: vibration (Android) + two beeps.
 *
 * The end time is stored in the workout (state.draft.rest.endAt), so the timer survives
 * a reload or the phone going to sleep; it is recomputed from the clock, never counted down.
 */

import { app, actions, commit, haptic, toast } from './core.js';

let audio = null;
let ticker = null;
const listeners = new Set();

/** Called every second while the app is open (also drives the workout clock). */
export function onTick(fn) { listeners.add(fn); }

// Audio may only start after a user gesture: unlock it on the first tap.
document.addEventListener('pointerdown', () => {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* no audio */ }
}, { passive: true });

function beep() {
  if (!audio) return;
  const t0 = audio.currentTime;
  [0, 0.22].forEach((offset) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, t0 + offset);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.16);
    osc.connect(gain).connect(audio.destination);
    osc.start(t0 + offset);
    osc.stop(t0 + offset + 0.18);
  });
}

export function startRest(seconds, exId) {
  const w = app.state.draft;
  if (!w || !(seconds > 0)) return;
  w.rest = { endAt: Date.now() + seconds * 1000, total: seconds, exId };
  commit();
  update();
}

export function stopRest() {
  if (app.state.draft?.rest) { app.state.draft.rest = null; commit(); }
  update();
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function update() {
  const bar = document.getElementById('restbar');
  const rest = app.state.draft?.rest;
  if (!rest) { bar.hidden = true; document.body.classList.remove('resting'); return; }
  const left = Math.ceil((rest.endAt - Date.now()) / 1000);
  if (left <= 0) {
    const late = Date.now() - rest.endAt;
    app.state.draft.rest = null;
    commit();
    bar.hidden = true;
    document.body.classList.remove('resting');
    if (late < 30000) {         // don't buzz for a timer that ended long ago (app was closed)
      haptic([250, 120, 250]);
      beep();
      toast('Rest over');
    }
    return;
  }
  bar.hidden = false;
  document.body.classList.add('resting');
  bar.querySelector('.rest-time').textContent = fmt(left);
  bar.querySelector('.rest-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, left / rest.total))})`;
}

export function initRest() {
  clearInterval(ticker);
  ticker = setInterval(() => { update(); listeners.forEach((fn) => fn()); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  update();
}

actions['rest-add'] = () => {
  const rest = app.state.draft?.rest;
  if (!rest) return;
  rest.endAt += 15000;
  rest.total += 15;
  commit();
  haptic(5);
  update();
};
actions['rest-skip'] = () => stopRest();
