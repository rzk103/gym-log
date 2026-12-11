/**
 * Rest timer: a slim bar above the tab bar. Starts when a set is ticked.
 * Tap the bar for +15 s, "Skip" to stop. When it ends: the chosen sound + vibration (Android),
 * with an optional short warning beep 10 s before (Settings → Rest timer).
 *
 * The end time is stored in the workout (state.draft.rest.endAt), so the timer survives
 * a reload or the phone going to sleep; it is recomputed from the clock, never counted down.
 * Settings → "Test with a 5 s rest" runs the same timer without a workout (app.ui.testRest).
 */

import { app, actions, commit, haptic, toast } from './core.js';
import { playSound } from './sound.js';

let ticker = null;
let endTimer = null; // fires right at the end, so the sound isn't up to a second late
const listeners = new Set();

/** Called every second while the app is open (also drives the workout clock). */
export function onTick(fn) { listeners.add(fn); }

const soundSettings = () => app.state.settings.restSound || {};

/** The rest running now: the workout's, or a test rest from Settings. */
function current() {
  if (app.state.draft?.rest) return { rest: app.state.draft.rest, save: commit, clear: () => { app.state.draft.rest = null; commit(); } };
  if (app.ui.testRest) return { rest: app.ui.testRest, save: () => {}, clear: () => { app.ui.testRest = null; } };
  return null;
}

/** End of rest: sound + vibration. */
export function restEnded() {
  const st = soundSettings();
  if (st.vibrate !== false) haptic([250, 120, 250]);
  playSound(st.sound || 'chime', st.volume ?? 0.8);
  toast('Rest over');
}

export function startRest(seconds, exId) {
  const w = app.state.draft;
  if (!w || !(seconds > 0)) return;
  app.ui.testRest = null;
  w.rest = { endAt: Date.now() + seconds * 1000, total: seconds, exId };
  commit();
  update();
}

/** A rest without a workout (Settings → test the sound). */
export function startTestRest(seconds) {
  if (app.state.draft?.rest) { app.state.draft.rest = null; commit(); }
  app.ui.testRest = { endAt: Date.now() + seconds * 1000, total: seconds, exId: null };
  update();
}

export function stopRest() {
  if (app.state.draft?.rest) { app.state.draft.rest = null; commit(); }
  app.ui.testRest = null;
  update();
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function update() {
  const bar = document.getElementById('restbar');
  const cur = current();
  clearTimeout(endTimer);
  if (!cur) { bar.hidden = true; document.body.classList.remove('resting'); return; }
  const { rest } = cur;
  const left = Math.ceil((rest.endAt - Date.now()) / 1000);
  if (left <= 0) {
    const late = Date.now() - rest.endAt;
    cur.clear();
    bar.hidden = true;
    document.body.classList.remove('resting');
    if (late < 30000) restEnded(); // don't buzz for a timer that ended long ago (app was closed)
    return;
  }
  // Short warning beep 10 s before the end (once per rest, only for rests longer than that).
  if (left <= 10 && !rest.warned && rest.total > 10 && soundSettings().warn10 !== false) {
    rest.warned = true;
    cur.save();
    const st = soundSettings();
    if (st.sound !== 'silent') playSound('warn', st.volume ?? 0.8);
  }
  endTimer = setTimeout(update, Math.min(rest.endAt - Date.now(), 1000) + 5);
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
  const cur = current();
  if (!cur) return;
  const { rest } = cur;
  rest.endAt += 15000;
  rest.total += 15;
  if (Math.ceil((rest.endAt - Date.now()) / 1000) > 10) rest.warned = false;
  cur.save();
  haptic(5);
  update();
};
actions['rest-skip'] = () => stopRest();
