import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeSecret, secretSalt } from '../site/js/codec.js';
import { addDays } from '../site/js/day.js';
import { fromPublicDay, hintsFor, pickDay, refreshNames, toPublicDay, updateSchedule } from '../scripts/lib/plan.mjs';

const KONTINENTE = ['Europa', 'Asien', 'Afrika', 'Nordamerika', 'Südamerika', 'Ozeanien'];

/** Künstliche Ortsliste: 36 Weltreise-Orte (je 12 pro Stufe, 12 Länder) und 12 Spurensuche-Orte. */
function sampleOrte() {
  const orte = [];
  for (let i = 0; i < 36; i++) {
    orte.push({
      id: `W${i}`,
      name: `Welt ${i}`,
      art: 'Turm',
      pool: 'welt',
      stufe: 1 + Math.floor(i / 12),
      cc: `C${i % 12}`,
      land: `Land ${i % 12}`,
      kontinent: KONTINENTE[i % 6],
      wo: `Ort ${i}, Land ${i % 12}`,
      form: { c: [i, i / 2], r: 50 },
    });
  }
  for (let i = 0; i < 12; i++) {
    orte.push({
      id: `S${i}`,
      name: `Spur ${i}`,
      art: 'Burg',
      pool: 'spur',
      cc: `C${i}`,
      land: `Land ${i}`,
      kontinent: KONTINENTE[i % 6],
      region: `Region ${i}`,
      ort: `Stadt ${i}`,
      wo: `Stadt ${i}, Land ${i}`,
      form: { c: [-i, i], r: 80 },
      zonen: [
        { c: [-i, i], r: 2_500_000 },
        { c: [-i, i], r: 600_000 },
        { c: [-i, i], r: 120_000 },
        { c: [-i, i], r: 12_000 },
      ],
    });
  }
  return orte;
}

const CFG = { launchDate: '2026-12-18', bufferDays: 7, freezeDays: 2, weltCount: 3, reuseAfterDays: 365 };

test('Tipps gehen vom Groben ins Feine und sind immer vier', () => {
  const full = hintsFor({ kontinent: 'Europa', land: 'Österreich', region: 'Steiermark', ort: 'Graz', art: 'Uhrturm' });
  assert.deepEqual(
    full.map((h) => h.k),
    ['Kontinent', 'Land', 'Region', 'Ort']
  );
  assert.equal(full[3].t, 'Graz');

  // Vatikan: Land = Region = Ort → Beschreibung und Art füllen auf
  const small = hintsFor({ kontinent: 'Europa', land: 'Vatikanstadt', region: 'Vatikanstadt', ort: 'Vatikanstadt', art: 'Kirche', beschreibung: 'Papstkirche' });
  assert.equal(small.length, 4);
  assert.deepEqual(
    small.map((h) => h.t),
    ['Europa', 'Vatikanstadt', 'Papstkirche', 'Kirche']
  );

  const withTip = hintsFor({ kontinent: 'Asien', land: 'Japan', region: 'Kyōto', ort: 'Kyōto', art: 'Tempel', tipp: 'Goldener Pavillon' });
  assert.deepEqual(withTip.at(-1), { k: 'Tipp', t: 'Goldener Pavillon' });
});

test('Tagesauswahl ist reproduzierbar, je Stufe ein Ort, keine doppelten Länder', () => {
  const orte = sampleOrte();
  const a = pickDay('2026-12-20', orte, new Map(), CFG);
  const b = pickDay('2026-12-20', orte, new Map(), CFG);
  assert.deepEqual(a, b);
  const byId = new Map(orte.map((o) => [o.id, o]));
  const welt = a.welt.map((id) => byId.get(id));
  assert.deepEqual(
    welt.map((o) => o.stufe),
    [1, 2, 3]
  );
  assert.equal(new Set(welt.map((o) => o.cc)).size, 3, 'drei Länder');
  assert.equal(new Set(welt.map((o) => o.kontinent)).size, 3, 'drei Kontinente');
  const spur = byId.get(a.spur);
  assert.equal(spur.pool, 'spur');
  assert.ok(!welt.some((o) => o.cc === spur.cc), 'Spurensuche in einem anderen Land');
  assert.notDeepEqual(pickDay('2026-12-21', orte, new Map(), CFG), a, 'anderer Tag, andere Orte');
});

test('Plan: Tage bis heute + Puffer, ohne Wiederholung solange genug Orte da sind', () => {
  const orte = sampleOrte();
  const today = '2026-12-20';
  const { days, last } = updateSchedule({ cfg: CFG, today, existing: new Map(), orte });
  assert.equal(last, addDays(today, CFG.bufferDays));
  assert.equal(days.size, 10, '18. bis 27. Dezember');
  const seenWelt = new Set();
  const seenSpur = new Set();
  for (const { day, action } of days.values()) {
    assert.equal(action, 'neu');
    for (const id of day.welt) {
      assert.ok(!seenWelt.has(id), `${id} doppelt`);
      seenWelt.add(id);
    }
    assert.ok(!seenSpur.has(day.spur), `${day.spur} doppelt`);
    seenSpur.add(day.spur);
  }
});

test('Plan: eingefrorene Tage bleiben, gestrichene Orte werden später ersetzt', () => {
  const orte = sampleOrte();
  const today = '2026-12-20';
  const first = updateSchedule({ cfg: CFG, today, existing: new Map(), orte });
  const existing = new Map([...first.days].map(([d, { day }]) => [d, day]));

  // Einen Ort von morgen und einen von übermorgen streichen
  const tomorrow = existing.get(addDays(today, 1));
  const later = existing.get(addDays(today, 3));
  const removed = new Set([tomorrow.welt[0], later.welt[1]]);
  const fewer = orte.filter((o) => !removed.has(o.id));

  const second = updateSchedule({ cfg: CFG, today, existing, orte: fewer });
  assert.equal(second.days.get(today).action, 'eingefroren');
  assert.deepEqual(second.days.get(addDays(today, 1)).day, tomorrow, 'morgen ist eingefroren (freezeDays 2)');
  const replaced = second.days.get(addDays(today, 3)).day;
  assert.ok(!replaced.welt.includes(later.welt[1]), 'gestrichener Ort ersetzt');
  assert.deepEqual(second.days.get(addDays(today, 2)).day, existing.get(addDays(today, 2)), 'unberührter Tag bleibt gleich');
});

test('Eingefrorene Tage: nur Name und Art werden nachgezogen, Lösung und Orte bleiben', () => {
  const orte = sampleOrte();
  const byId = new Map(orte.map((o) => [o.id, o]));
  const day = pickDay('2026-12-21', orte, new Map(), CFG);
  const json = toPublicDay(day, byId);
  const text = JSON.stringify(json, null, 1);
  assert.equal(JSON.stringify(refreshNames(json, byId), null, 1), text, 'unverändert, wenn sich nichts geändert hat');

  const [first] = day.welt;
  const renamed = new Map(byId);
  renamed.set(first, { ...byId.get(first), name: 'Neuer Name (Stadt)', art: 'Palast', form: { c: [0, 0], r: 1 } });
  renamed.delete(day.spur); // gestrichener Ort: alter Name bleibt
  const out = refreshNames(json, renamed);
  assert.equal(out.welt[0].name, 'Neuer Name (Stadt)');
  assert.equal(out.welt[0].art, 'Palast');
  assert.equal(out.welt[0].x, json.welt[0].x, 'Lösung (Umriss) bleibt, auch wenn sich der Umriss in der Liste ändert');
  assert.deepEqual(Object.keys(out.welt[0]), Object.keys(json.welt[0]), 'gleiche Reihenfolge der Felder');
  assert.deepEqual(out.spur, json.spur);
  assert.deepEqual(out.welt.slice(1), json.welt.slice(1));
  assert.deepEqual(fromPublicDay(out), day);
});

test('Öffentliche Tagesdatei verrät die Lösung nicht im Klartext und lässt sich lesen', () => {
  const orte = sampleOrte();
  const byId = new Map(orte.map((o) => [o.id, o]));
  const day = pickDay('2026-12-22', orte, new Map(), CFG);
  const json = toPublicDay(day, byId);
  const text = JSON.stringify(json);
  for (const id of [...day.welt, day.spur]) assert.ok(!text.includes(byId.get(id).wo), 'wo verschleiert');
  assert.deepEqual(fromPublicDay(json), day);

  const spur = decodeSecret(json.spur.x, secretSalt(json.date, json.spur.id));
  assert.equal(spur.wo, byId.get(day.spur).wo);
  assert.equal(spur.tipps.length, 4);
  assert.equal(spur.zonen.length, 4);
  const welt = decodeSecret(json.welt[0].x, secretSalt(json.date, json.welt[0].id));
  assert.deepEqual(welt.form, byId.get(day.welt[0]).form);
  assert.equal(welt.tipps, undefined, 'Weltreise braucht keine Tipps');
});
