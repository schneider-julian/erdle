import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { orte } = JSON.parse(readFileSync(new URL('../data/orte.json', import.meta.url), 'utf8'));
// Ohne Groß- und Kleinschreibung, aber mit Akzenten: „Pantheon“ (Rom) und „Panthéon“ (Paris) dürfen nebeneinander stehen
const plain = (s) => s.normalize('NFC').toLowerCase().trim();

test('Ortsliste: jeder Ort hat einen Namen und eine Art', () => {
  const ohne = orte.filter((o) => typeof o.name !== 'string' || !o.name.trim() || typeof o.art !== 'string' || !o.art.trim());
  assert.deepEqual(ohne.map((o) => o.id), []);
});

test('Ortsliste: kein Name kommt zweimal vor', () => {
  const seen = new Map();
  const doppelt = [];
  for (const o of orte) {
    const key = plain(o.name);
    if (seen.has(key)) doppelt.push(`${o.name} (${seen.get(key)}, ${o.id})`);
    else seen.set(key, o.id);
  }
  assert.deepEqual(doppelt, []);
});

test('Ortsliste: kein Name ist nur eine Gattung wie „Parlamentsgebäude“', () => {
  const gattung = orte.filter((o) => plain(o.name) === plain(o.art));
  assert.deepEqual(gattung.map((o) => `${o.name} (${o.id})`), []);
});
