/**
 * Rest timer sounds. The built-in ones are made with the Web Audio API (no audio files);
 * "My own sound" is a file picked from the phone, kept in IndexedDB.
 *
 * iPhone:
 *  - Audio may only start from a tap. The AudioContext is created on the first tap and resumed
 *    on every later tap (iOS suspends it when the app goes to the background).
 *  - The ring / silent switch mutes web audio by default. navigator.audioSession.type = 'playback'
 *    (Safari 17+) makes the sounds play like music, so they are heard with the switch on silent.
 *    Older Safari: a silent <audio> element started from a tap does the same where it can.
 *  - Timers don't run while the screen is locked, so the sound plays when the app is open.
 */

export const SOUNDS = {
  chime: 'Soft chime',
  double: 'Double beep',
  bell: 'Bell',
  wood: 'Wood block',
  rising: 'Rising tone',
  silent: 'Silent',
};

let ctx = null;
let primed = false;

/** The shared AudioContext (null when the browser has none). */
export function audioContext() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
  }
  return ctx;
}

/** Call from a tap: makes audio allowed (and audible with the silent switch on, where the browser allows it). */
export function unlockAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
  } catch { /* not supported */ }
  const ac = audioContext();
  if (!ac) return;
  if (ac.state !== 'running') ac.resume().catch(() => {});
  if (primed) return;
  primed = true;
  try {
    // Some iOS versions only unlock once a sound has been started inside the tap.
    const src = ac.createBufferSource();
    src.buffer = ac.createBuffer(1, 1, 22050);
    src.connect(ac.destination);
    src.start(0);
  } catch { /* ignore */ }
  if (!navigator.audioSession) playSilentElement();
}

/** Older iOS: playing an <audio> element switches the page to "playback" audio (ignores the silent switch). */
function playSilentElement() {
  try {
    const a = new Audio(silentWavURL());
    a.setAttribute('playsinline', '');
    a.volume = 0.01;
    a.play().catch(() => {});
  } catch { /* ignore */ }
}

function silentWavURL() {
  const n = 800; // 0.1 s at 8 kHz, 8-bit mono
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const str = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);
  let s = '';
  b.forEach((x) => { s += String.fromCharCode(x); });
  return `data:audio/wav;base64,${btoa(s)}`;
}

if (typeof document !== 'undefined') {
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) {
    document.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  }
}

/* ------------------------------------------------------------------ */
/* Built-in sounds                                                     */
/* ------------------------------------------------------------------ */

/** A note with a quick attack and an exponential fade. */
function tone(ac, out, { freq, type = 'sine', t, peak, decay, attack = 0.01, glideTo = null, glide = 0 }) {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + glide);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

/** Short burst of filtered noise (the "knock" of a wood block). */
function knock(ac, out, t, freq) {
  const len = Math.floor(ac.sampleRate * 0.06);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 6;
  const g = ac.createGain();
  g.gain.value = 1.6;
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  tone(ac, out, { freq: freq * 0.55, t, peak: 0.5, decay: 0.07, attack: 0.002 });
}

/** Each built-in sound: schedules its notes on `out`, starting at time t. Returns its length in seconds. */
const SYNTH = {
  chime(ac, out, t) {
    [[1046.5, 0], [1318.5, 0.16], [1568, 0.32]].forEach(([f, d]) => {
      tone(ac, out, { freq: f, t: t + d, peak: 0.45, decay: 1.4 });
      tone(ac, out, { freq: f * 2, t: t + d, peak: 0.06, decay: 0.6 });
    });
    return 1.9;
  },
  double(ac, out, t) {
    [0, 0.24].forEach((d) => tone(ac, out, { freq: 880, type: 'square', t: t + d, peak: 0.22, decay: 0.15, attack: 0.005 }));
    return 0.5;
  },
  bell(ac, out, t) {
    const f = 784;
    [[1, 0.5, 2.6], [2, 0.22, 1.8], [2.76, 0.28, 1.3], [5.4, 0.12, 0.7], [8.93, 0.06, 0.35]].forEach(([m, a, dec]) =>
      tone(ac, out, { freq: f * m, t, peak: a, decay: dec, attack: 0.004 }));
    return 2.7;
  },
  wood(ac, out, t) {
    knock(ac, out, t, 1500);
    knock(ac, out, t + 0.16, 1500);
    knock(ac, out, t + 0.32, 1900);
    return 0.5;
  },
  rising(ac, out, t) {
    tone(ac, out, { freq: 440, type: 'triangle', t, peak: 0.4, decay: 0.75, attack: 0.03, glideTo: 1320, glide: 0.5 });
    tone(ac, out, { freq: 1320, type: 'sine', t: t + 0.55, peak: 0.3, decay: 0.5 });
    return 1.2;
  },
  silent() { return 0; },
  /** The short tick 10 s before the end. */
  warn(ac, out, t) {
    tone(ac, out, { freq: 1200, t, peak: 0.25, decay: 0.08, attack: 0.004 });
    return 0.1;
  },
};

/** Schedule a built-in sound on any (also offline) context; used by play() and by the tests. */
export function synth(id, ac, out, t = ac.currentTime) {
  return (SYNTH[id] || SYNTH.chime)(ac, out, t);
}

/** Output chain: volume, then a limiter so loud settings don't distort. */
function output(ac, volume) {
  const g = ac.createGain();
  g.gain.value = Math.max(0, Math.min(1, volume ?? 0.8)) * 1.6;
  const lim = ac.createDynamicsCompressor();
  lim.threshold.value = -6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.2;
  g.connect(lim).connect(ac.destination);
  return g;
}

/* ------------------------------------------------------------------ */
/* My own sound (IndexedDB)                                            */
/* ------------------------------------------------------------------ */

const DB_NAME = 'gymlog-files';
const STORE = 'files';
const KEY = 'rest-sound';
export const MAX_SOUND_BYTES = 3 * 1024 * 1024;
let customBuffer = null; // decoded, cached

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

const decode = (ac, data) => new Promise((resolve, reject) => ac.decodeAudioData(data.slice(0), resolve, reject));

/** Keep a sound file picked by the user. Throws a readable error when it can't be used. */
export async function saveCustomSound(file) {
  if (file.size > MAX_SOUND_BYTES) throw new Error('That file is too big. Pick a short sound (under 3 MB).');
  const data = await file.arrayBuffer();
  const ac = audioContext();
  if (!ac) throw new Error('This browser can\'t play sounds.');
  let buf;
  try { buf = await decode(ac, data); } catch { throw new Error('That file can\'t be played. Try an MP3, M4A or WAV.'); }
  await idb('readwrite', (s) => s.put({ name: file.name, type: file.type, data }, KEY));
  customBuffer = buf;
  return { name: file.name, seconds: buf.duration };
}

export async function removeCustomSound() {
  customBuffer = null;
  await idb('readwrite', (s) => s.delete(KEY));
}

async function customSound(ac) {
  if (customBuffer) return customBuffer;
  const rec = await idb('readonly', (s) => s.get(KEY)).catch(() => null);
  if (!rec?.data) return null;
  customBuffer = await decode(ac, rec.data).catch(() => null);
  return customBuffer;
}

/* ------------------------------------------------------------------ */
/* Playing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Play a rest sound now. id: one of SOUNDS, 'custom' or 'warn'.
 * "My own sound" falls back to the soft chime if the file is gone.
 */
export async function playSound(id, volume = 0.8) {
  if (id === 'silent') return false;
  const ac = audioContext();
  if (!ac) return false;
  if (ac.state !== 'running') { try { await ac.resume(); } catch { /* needs a tap */ } }
  const out = output(ac, volume);
  if (id === 'custom') {
    const buf = await customSound(ac);
    if (buf) {
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(out);
      src.start();
      return true;
    }
    id = 'chime';
  }
  synth(id, ac, out, ac.currentTime + 0.02);
  return true;
}
