import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPUR_HIT_M,
  SPUR_TRIES,
  WELT_MAX,
  isHit,
  isSpurHit,
  spurEmoji,
  weltEmoji,
  weltRank,
  weltRankIndex,
} from '../site/js/scoring.js';
import { buildSpurShare, buildWeltShare } from '../site/js/share.js';
import { spurStats, weltStats } from '../site/js/stats.js';
import { normalizeStore } from '../site/js/storage.js';

test('Ränge und Emojis der Weltreise', () => {
  assert.equal(WELT_MAX, 15000);
  assert.equal(weltRank(15000).title, 'Satellit');
  assert.equal(weltRank(14000).title, 'Satellit');
  assert.equal(weltRank(13999).title, 'Navigator');
  assert.equal(weltRank(0).title, 'Orientierungslos');
  assert.equal(weltRankIndex(5999), 4);
  assert.deepEqual([5000, 4200, 3100, 2500, 100].map(weltEmoji), ['🎯', '🟩', '🟨', '🟧', '🟥']);
});

test('Emojis der Spurensuche und Treffer', () => {
  // Weltreise: Treffer nur auf dem Bauwerk
  assert.equal(isHit(0), true);
  assert.equal(isHit(30), true);
  assert.equal(isHit(31), false);
  assert.equal(isHit(null), false);
  // Spurensuche: gefunden auch knapp daneben
  assert.equal(SPUR_HIT_M, 200);
  assert.equal(isSpurHit(0), true);
  assert.equal(isSpurHit(150), true);
  assert.equal(isSpurHit(200), true);
  assert.equal(isSpurHit(201), false);
  assert.equal(isSpurHit(null), false);
  // 🎯 nur für den Versuch, der gewonnen hat – nie aus der Entfernung allein
  assert.deepEqual(
    [null, 10, 5_000, 50_000, 500_000, 5_000_000].map((m) => spurEmoji(m)),
    ['⬜', '🟩', '🟩', '🟨', '🟧', '🟥']
  );
  assert.equal(spurEmoji(150, true), '🎯');
  assert.equal(spurEmoji(0, true), '🎯');
});

test('Teilen-Text verrät keine Orte', () => {
  const welt = buildWeltShare({ number: 3, points: [5000, 3838, 120], url: 'https://example.org/erdle/' });
  assert.equal(welt, 'Erdle #3 · Weltreise 🌍\n🎯🟨🟥 8.958/15.000\n🎒 Rucksacktourist\n\nhttps://example.org/erdle/');
  const won = buildSpurShare({ number: 3, meters: [800_000, null, 12], won: true, url: 'u' });
  assert.equal(won, `Erdle #3 · Spurensuche 🔎 3/${SPUR_TRIES}\n🟧⬜🎯\n\nu`);
  const lost = buildSpurShare({ number: 4, meters: [9e6, 9e5, 9e4, 9e3, 900], won: false, url: 'u' });
  assert.match(lost, /X\/5\n🟥🟧🟨🟩🟩/);
  // Gefunden mit 150 m Abstand: 🎯 am Ende
  const near = buildSpurShare({ number: 5, meters: [9e5, 4_000, 150], won: true, url: 'u' });
  assert.match(near, /3\/5\n🟧🟩🎯/);
  // Altes Spiel nach der 30-m-Regel: 120 m war ein Fehlversuch und bleibt einer
  const old = buildSpurShare({ number: 1, meters: [9e6, 9e5, 9e4, 120, 9e3], won: false, url: 'u' });
  assert.match(old, /X\/5\n🟥🟧🟨🟩🟩/);
});

test('Statistik zählt nur am Spieltag begonnene Spiele, Serien über Lücken hinweg', () => {
  const store = normalizeStore({
    welt: {
      '2026-12-18': { g: [], d: [], p: [5000, 5000, 4000], live: true, done: true },
      '2026-12-19': { g: [], d: [], p: [1000, 1000, 1000], live: true, done: true },
      '2026-12-20': { g: [], d: [], p: [5000, 5000, 5000], live: false, done: true }, // Archiv
      '2026-12-21': { g: [], d: [], p: [3000, 3000, 3000], live: true, done: true },
      '2026-12-22': { g: [], d: [], p: [3000], live: true, done: false }, // läuft noch
    },
    spur: {
      '2026-12-18': { g: [[0, 0]], d: [10], live: true, done: true, won: true },
      '2026-12-19': { g: [[0, 0], null, [1, 1]], d: [9e5, null, 5], live: true, done: true, won: true },
      '2026-12-20': { g: [1, 2, 3, 4, 5].map(() => [0, 0]), d: [9, 9, 9, 9, 9].map((x) => x * 1e5), live: true, done: true, won: false },
      '2026-12-21': { g: [[0, 0], [0, 1]], d: [2e5, 0], live: true, done: true, won: true },
    },
  });
  const w = weltStats(store, '2026-12-22');
  assert.equal(w.played, 3);
  assert.equal(w.avg, Math.round((14000 + 3000 + 9000) / 3));
  assert.equal(w.bestTotal, 14000);
  assert.equal(w.current, 1, 'heute offen → Serie bis gestern; der 20. war Archiv');
  assert.equal(w.best, 2);
  assert.deepEqual(w.dist, [1, 0, 1, 0, 1, 0]);

  const s = spurStats(store, '2026-12-22');
  assert.equal(s.played, 4);
  assert.equal(s.winPct, 75);
  assert.equal(s.current, 1);
  assert.equal(s.best, 2);
  assert.deepEqual(s.dist, [1, 1, 1, 0, 0, 1]);
});

test('Kaputter Speicher wird zu einem leeren Spielstand', () => {
  for (const raw of [null, 42, 'x', [], { welt: [], prefs: { mode: 'quatsch' } }]) {
    const store = normalizeStore(raw);
    assert.deepEqual(store, { v: 1, welt: {}, spur: {}, prefs: { helpSeen: false, mode: 'welt' } });
  }
  assert.equal(normalizeStore({ prefs: { mode: 'spur', helpSeen: 1 } }).prefs.mode, 'spur');
});
