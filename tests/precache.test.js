// Offline: every script and the program library must be in the service worker's precache list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('sw.js precaches every js file and data/programs.json', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const files = readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `./js/${f}`);
  for (const f of [...files, './data/programs.json', './css/app.css', './index.html']) {
    assert.ok(sw.includes(`'${f}'`), `${f} is missing from the sw.js precache list`);
  }
});
