import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeSecret, encodeSecret, secretSalt } from '../site/js/codec.js';
import { hash32, mulberry32, rngFor, shuffle } from '../site/js/zufall.js';

test('Verschleierte Lösung kommt unverändert zurück (auch mit Umlauten)', () => {
  const secret = {
    wo: 'Wien, Österreich',
    form: { c: [16.37, 48.21], r: 63, a: [[[16.37, 48.2], [16.38, 48.2], [16.38, 48.21]]] },
    tipps: [{ k: 'Kontinent', t: 'Europa' }],
  };
  const salt = secretSalt('2026-12-18', 'Q5943');
  const text = encodeSecret(secret, salt);
  assert.match(text, /^[A-Za-z0-9+/=]+$/, 'nur Base64');
  assert.ok(!text.includes('Wien'), 'Klartext nicht lesbar');
  assert.deepEqual(decodeSecret(text, salt), secret);
});

test('Gleicher Inhalt sieht an anderen Tagen anders aus', () => {
  const secret = { wo: 'Paris, Frankreich' };
  const a = encodeSecret(secret, secretSalt('2026-12-18', 'Q243'));
  const b = encodeSecret(secret, secretSalt('2026-12-19', 'Q243'));
  assert.notEqual(a, b);
  assert.throws(() => decodeSecret(a, secretSalt('2026-12-19', 'Q243')));
});

test('Zufall ist reproduzierbar', () => {
  assert.equal(hash32('erdle'), hash32('erdle'));
  assert.notEqual(hash32('erdle'), hash32('Erdle'));
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  const list = Array.from({ length: 20 }, (_, i) => i);
  const s1 = shuffle(list, rngFor('x'));
  const s2 = shuffle(list, rngFor('x'));
  assert.deepEqual(s1, s2);
  assert.deepEqual([...s1].sort((x, y) => x - y), list, 'nichts verloren');
  assert.notDeepEqual(s1, list, 'tatsächlich gemischt');
});
