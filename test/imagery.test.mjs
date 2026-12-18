import assert from 'node:assert/strict';
import test from 'node:test';

import { MIN_REMAINING_MS, forgetSession, initialAccess, playAccess, readSession } from '../site/js/imagery.js';

const KEY = 'AAPTtest-schluessel-0123456789abcdef';
const OTHER_KEY = 'AAPTanderer-schluessel-fedcba9876543210';
const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

/** Speichert eine Sitzung so, wie startSession es tut: über einen gefälschten Esri-Aufruf. */
async function storeSession(storage, { token = 'AASTsitzung', endTime = NOW + 12 * HOUR, apiKey = KEY } = {}) {
  await playAccess({ apiKey, storage, now: NOW, fetchImpl: fakeFetch({ body: { sessionToken: token, endTime } }) });
}

function fakeFetch({ ok = true, status = 200, body = {}, fail = false } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    if (fail) throw new TypeError('Failed to fetch');
    return { ok, status, json: async () => body };
  };
  impl.calls = calls;
  return impl;
}

test('Ohne Schlüssel: lokal der offene Dienst, online ein klarer Fehler', () => {
  const local = initialAccess({ apiKey: '', isLocal: true, storage: memoryStorage(), now: NOW });
  assert.equal(local.kind, 'open');
  assert.match(local.tiles[0], /^https:\/\/server\.arcgisonline\.com\/.*World_Imagery.*\?blankTile=false$/);
  assert.throws(() => initialAccess({ apiKey: '', isLocal: false, storage: memoryStorage(), now: NOW }), /Schlüssel/);
});

test('Start ohne gespeicherte Sitzung: Abrechnung pro Kachel mit dem Schlüssel', () => {
  const access = initialAccess({ apiKey: KEY, storage: memoryStorage(), now: NOW });
  assert.equal(access.kind, 'key');
  assert.ok(access.tiles[0].startsWith('https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/'));
  assert.ok(access.tiles[0].includes(`blankTile=false&token=${encodeURIComponent(KEY)}`));
});

test('Neue Sitzung: richtige Anfrage an Esri, wird gespeichert und beim nächsten Start benutzt', async () => {
  const storage = memoryStorage();
  const fetchImpl = fakeFetch({ body: { sessionToken: 'AASTneu', endTime: NOW + 12 * HOUR, startTime: NOW } });
  const access = await playAccess({ apiKey: KEY, storage, fetchImpl, now: NOW });

  assert.equal(access.kind, 'session');
  assert.equal(access.endTime, NOW + 12 * HOUR);
  assert.ok(access.tiles[0].endsWith('token=AASTneu'));
  assert.equal(fetchImpl.calls.length, 1);
  const url = new URL(fetchImpl.calls[0]);
  assert.equal(url.origin + url.pathname, 'https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/sessions/start');
  assert.equal(url.searchParams.get('styleFamily'), 'arcgis');
  assert.equal(url.searchParams.get('durationSeconds'), '43200');
  assert.equal(url.searchParams.get('token'), KEY);

  // Neu laden eine Stunde später: gespeicherte Sitzung, keine neue Anfrage
  const later = initialAccess({ apiKey: KEY, storage, now: NOW + HOUR });
  assert.equal(later.kind, 'session');
  const again = fakeFetch();
  assert.equal((await playAccess({ apiKey: KEY, storage, fetchImpl: again, now: NOW + HOUR })).kind, 'session');
  assert.equal(again.calls.length, 0);
});

test('Gespeicherte Sitzung, die bald abläuft oder zu einem anderen Schlüssel gehört, wird nicht benutzt', async () => {
  const storage = memoryStorage();
  await storeSession(storage, { endTime: NOW + HOUR });
  assert.equal(readSession(storage, KEY, NOW + HOUR - MIN_REMAINING_MS).kind, 'session');
  assert.equal(readSession(storage, KEY, NOW + HOUR - MIN_REMAINING_MS + 1), null);
  assert.equal(readSession(storage, OTHER_KEY, NOW), null);
  assert.equal(initialAccess({ apiKey: OTHER_KEY, storage, now: NOW }).kind, 'key');
});

test('Kaputter oder gesperrter Speicher stört nicht', async () => {
  const broken = memoryStorage({ 'erdle.esri-sitzung': '{kein json' });
  assert.equal(initialAccess({ apiKey: KEY, storage: broken, now: NOW }).kind, 'key');

  const locked = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(initialAccess({ apiKey: KEY, storage: locked, now: NOW }).kind, 'key');
  const access = await playAccess({
    apiKey: KEY,
    storage: locked,
    now: NOW,
    fetchImpl: fakeFetch({ body: { sessionToken: 'AASTx', endTime: NOW + 12 * HOUR } }),
  });
  assert.equal(access.kind, 'session');
  assert.doesNotThrow(() => forgetSession(locked));
});

test('Lehnt Esri ab, bleibt es beim Schlüssel und nichts wird gespeichert', async () => {
  const cases = [
    fakeFetch({ ok: false, status: 401, body: { error: { code: 498, message: 'Token Invalid.' } } }),
    fakeFetch({ body: { error: { code: 403, message: 'Kontingent erschöpft' } } }), // Fehler mit HTTP 200
    fakeFetch({ body: { sessionToken: 'AASTohneEnde' } }),
    fakeFetch({ fail: true }),
  ];
  for (const fetchImpl of cases) {
    const storage = memoryStorage();
    const access = await playAccess({ apiKey: KEY, storage, fetchImpl, now: NOW });
    assert.equal(access.kind, 'key');
    assert.ok(access.tiles[0].includes(`token=${encodeURIComponent(KEY)}`));
    assert.equal(typeof access.error, 'string');
    assert.equal(storage.data.size, 0);
  }
});

test('Sitzung vergessen: danach wieder Schlüssel; ohne Schlüssel gibt es keine Sitzungen', async () => {
  const storage = memoryStorage();
  await storeSession(storage);
  assert.equal(initialAccess({ apiKey: KEY, storage, now: NOW }).kind, 'session');
  forgetSession(storage);
  assert.equal(initialAccess({ apiKey: KEY, storage, now: NOW }).kind, 'key');
  assert.equal(await playAccess({ apiKey: '', storage, fetchImpl: fakeFetch(), now: NOW }), null);
});
