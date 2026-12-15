// Migration tests against REAL data written by the v1 app (tests/fixtures/v1-localStorage.json,
// captured by driving the v1 UI in a browser: 3 pasted sessions, a custom exercise, an edited
// bar weight, body weights, an unfinished quick-log session and leftover paste text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadState, saveState, migrate, importJSON, exportJSON, STORAGE_KEY, PRE_UPGRADE_KEY, SCHEMA_VERSION } from '../js/store.js';
import { buildReport, reportText } from '../js/report.js';
import { finishWorkout } from '../js/workout.js';

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/v1-localStorage.json', import.meta.url), 'utf8'));

/** The fields an older version had, read from the upgraded data (new fields may be added, none changed). */
const keep = (actual, expected) => (Array.isArray(expected) ? expected.map((e, i) => keep(actual?.[i], e))
  : expected && typeof expected === 'object' ? Object.fromEntries(Object.keys(expected).map((k) => [k, keep(actual?.[k], expected[k])])) : actual);

/** Minimal in-memory localStorage. */
function memoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
}

const V1 = JSON.parse(FIXTURE[STORAGE_KEY]);

test('fixture really is v1 data with history and an unfinished quick-log draft', () => {
  assert.equal(V1.version, 1);
  assert.equal(V1.sessions.length, 3);
  assert.ok(V1.draft.entries.length > 0);
});

test('v1 -> v2: same key, every session/exercise/weigh-in/profile/setting kept as-is', () => {
  const storage = memoryStorage(FIXTURE);
  const st = loadState(storage);
  assert.equal(st.version, SCHEMA_VERSION);
  assert.deepEqual(keep(st.sessions, V1.sessions), V1.sessions);
  assert.deepEqual(keep(st.exercises.slice(0, V1.exercises.length), V1.exercises), V1.exercises); // only added to (v4 defaults)
  assert.deepEqual(st.bodyweights, V1.bodyweights);
  assert.deepEqual(st.profile, V1.profile);
  for (const [k, v] of Object.entries(V1.settings)) assert.equal(st.settings[k], v);
  assert.equal(st.settings.restDefault, 90);
  assert.equal(st.exercises.find((e) => e.id === 'smith-squat').bar, 10);            // edited in v1
  assert.ok(st.exercises.some((e) => e.name === 'Bulgarian split squat'));            // created in v1
  // upgraded data written back under the SAME key, other keys untouched
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).version, SCHEMA_VERSION);
  assert.equal(storage.getItem('gymlog.pasteText'), FIXTURE['gymlog.pasteText']);
});

test('the untouched v1 JSON is kept under a backup key (and never overwritten later)', () => {
  const storage = memoryStorage(FIXTURE);
  loadState(storage);
  assert.equal(storage.getItem(PRE_UPGRADE_KEY), FIXTURE[STORAGE_KEY]);
  // the backup is a valid importable file that restores the same data
  const restored = importJSON(storage.getItem(PRE_UPGRADE_KEY));
  assert.deepEqual(keep(restored.sessions, V1.sessions), V1.sessions);
  // second launch: already v2, backup stays the original v1 copy
  const again = loadState(storage);
  saveState(again, storage);
  assert.equal(storage.getItem(PRE_UPGRADE_KEY), FIXTURE[STORAGE_KEY]);
});

test('unfinished v1 quick-log session becomes a v2 workout with the same ticked sets', () => {
  const st = loadState(memoryStorage(FIXTURE));
  const w = st.draft;
  assert.equal(w.date, V1.draft.date);
  assert.deepEqual(w.exercises.map((b) => b.exId), V1.draft.entries.map((e) => e.exId));
  assert.deepEqual(
    w.exercises.map((b) => b.sets.map((s) => [s.kg, s.reps, s.done])),
    V1.draft.entries.map((e) => e.sets.map((s) => [s.side ?? s.w, s.r, true])),
  );
  // finishing it saves exactly the sets logged in v1 (per-side preserved)
  const { session } = finishWorkout(st, w, 1);
  assert.deepEqual(session.entries, V1.draft.entries);
});

test('migrate is idempotent and reports still build on migrated data', () => {
  const st = loadState(memoryStorage(FIXTURE));
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(st))), st);
  for (const s of st.sessions) assert.match(reportText(buildReport(st, s), st), /GYM SESSION/);
});

test('v1 backup files still import', () => {
  // Exactly what the v1 app's "Export JSON" wrote.
  const v1File = JSON.stringify({ app: 'gym-log', exportedAt: '2026-12-07T10:00:00.000Z', ...V1 }, null, 2);
  const fromV1File = importJSON(v1File);
  assert.equal(fromV1File.version, SCHEMA_VERSION);
  assert.deepEqual(keep(fromV1File.sessions, V1.sessions), V1.sessions);
  assert.deepEqual(fromV1File.bodyweights, V1.bodyweights);
  assert.deepEqual(fromV1File.cardio, []);
});

test('unreadable data is parked, not overwritten', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{broken' });
  const st = loadState(storage);
  assert.equal(st.sessions.length, 0);
  const parked = storage.keys().find((k) => k.startsWith('gymlog.unreadable.'));
  assert.equal(storage.getItem(parked), '{broken');
});
