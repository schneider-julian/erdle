import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance } from '../site/js/geo.js';
import { ZONE_RADII_KM, continentFor, limitSpur, makeZones, placeParts } from '../scripts/ortsliste.mjs';
import { typeFor, isBlocked } from '../scripts/lib/klassen.mjs';
import { buildShape, parseWkt, splitGeometry } from '../scripts/lib/umriss.mjs';

const STEPHANSDOM = [16.3731, 48.2085];

test('Zonen der Spurensuche: verschachtelt, nicht mittig, Ziel immer drin', () => {
  for (const [q, target] of [
    ['Q5943', STEPHANSDOM],
    ['Q243', [2.2945, 48.8584]],
    ['Q9202', [-74.0445, 40.6892]],
    ['Q213360', [18.4034, -33.9628]],
    ['Q177', [179.9, -16.5]], // an der Datumsgrenze
  ]) {
    const zones = makeZones(q, target);
    assert.deepEqual(
      zones.map((z) => z.r),
      ZONE_RADII_KM.map((km) => km * 1000)
    );
    assert.deepEqual(makeZones(q, target), zones, 'reproduzierbar');
    for (let i = 0; i < zones.length; i++) {
      assert.ok(distance(zones[i].c, target) <= zones[i].r - 0.4 * zones.at(-1).r, `${q}: Ziel in Zone ${i + 1}`);
      if (i > 0) {
        const gap = distance(zones[i - 1].c, zones[i].c) + zones[i].r;
        assert.ok(gap <= zones[i - 1].r + 50, `${q}: Zone ${i + 1} liegt in Zone ${i}`);
      }
    }
    assert.ok(distance(zones.at(-1).c, target) > 1, `${q}: kleinste Zone nicht genau mittig`);
  }
});

test('Kontinente: Länder auf zwei Kontinenten nach Lage', () => {
  const laender = { AT: { kontinente: ['Europa'] }, BR: { kontinente: ['Südamerika'] }, AU: { kontinente: ['Australien'] } };
  assert.equal(continentFor('AT', STEPHANSDOM, laender), 'Europa');
  assert.equal(continentFor('AU', [151.2, -33.86], laender), 'Ozeanien');
  assert.equal(continentFor('RU', [37.6, 55.75], laender), 'Europa', 'Moskau');
  assert.equal(continentFor('RU', [104.3, 52.3], laender), 'Asien', 'Irkutsk');
  assert.equal(continentFor('TR', [28.97, 41.0], laender), 'Europa', 'Istanbul, europäische Seite');
  assert.equal(continentFor('TR', [32.85, 39.93], laender), 'Asien', 'Ankara');
  assert.equal(continentFor('US', [-157.8, 21.3], laender), 'Ozeanien', 'Hawaii');
  assert.equal(continentFor('ES', [-16.25, 28.47], laender), 'Afrika', 'Teneriffa');
  assert.equal(continentFor('EG', [33.97, 28.55], laender), 'Asien', 'Sinai');
  assert.equal(continentFor('XX', [0, 0], laender), null);
});

test('Ortsangaben aus Nominatim', () => {
  assert.deepEqual(placeParts({ city: 'Wien', state: 'Wien', country: 'Österreich', country_code: 'at' }), {
    land: 'Österreich',
    region: null,
    ort: 'Wien',
    cc: 'AT',
  });
  assert.deepEqual(placeParts({ town: 'Melk', county: 'Bezirk Melk', state: 'Niederösterreich', country: 'Österreich', country_code: 'at' }), {
    land: 'Österreich',
    region: 'Niederösterreich',
    ort: 'Melk',
    cc: 'AT',
  });
});

test('Spurensuche-Kontingent: höchstens n pro Land, Handverlesenes bleibt', () => {
  const k = (q, cc, art, n, pool = 'spur') => ({ q, cc: [cc], art, n, pool, flags: [] });
  const list = [
    k('Q1', 'GB', 'Fußballstadion', 90),
    k('Q2', 'GB', 'Stadion', 80),
    k('Q3', 'GB', 'Kirche', 70),
    k('Q4', 'GB', 'Burg', 60),
    k('Q5', 'AT', 'Burg', 40),
    k('Q6', 'AT', 'Kirche', 30),
  ];
  limitSpur(list, { Q6: { pool: 'spur' } }, { perCountry: 2, perType: 1 });
  const pools = Object.fromEntries(list.map((x) => [x.q, x.pool]));
  assert.equal(pools.Q1, 'spur');
  assert.equal(pools.Q2, null, 'Stadion zählt mit Fußballstadion zusammen');
  assert.equal(pools.Q3, 'spur');
  assert.equal(pools.Q4, null, 'GB voll');
  assert.equal(pools.Q5, 'spur', 'Burg ist noch frei, weil Q4 verworfen wurde');
  assert.equal(pools.Q6, 'spur', 'von Hand gewählt');
  assert.ok(list.find((x) => x.q === 'Q2').flags.includes('spur-kontingent'));
});

test('Klassen: Art nach Rang, Sperrliste', () => {
  assert.equal(typeFor(['Q853854']), 'Uhrturm');
  assert.equal(typeFor(['Q2319498', 'Q170980']), 'Obelisk', 'spezifischere Art gewinnt');
  assert.equal(typeFor(['Q5']), null);
  assert.equal(isBlocked(['Q473972']), true, 'Schutzgebiet');
});

test('WKT lesen: Flächen, Linien, Punkte, Sammlungen', () => {
  assert.deepEqual(splitGeometry(parseWkt('POINT(16.37 48.2)')).points, [[16.37, 48.2]]);
  assert.equal(parseWkt('kein WKT'), null);
  const poly = splitGeometry(parseWkt('POLYGON((0 0,1 0,1 1,0 1,0 0),(0.2 0.2,0.4 0.2,0.4 0.4,0.2 0.2))'));
  assert.equal(poly.rings.length, 1, 'Innenhof zählt nicht als eigener Ring');
  const multi = splitGeometry(parseWkt('MULTIPOLYGON(((0 0,1 0,1 1,0 0)),((2 2,3 2,3 3,2 2)))'));
  assert.equal(multi.rings.length, 2);
  const coll = splitGeometry(parseWkt('GEOMETRYCOLLECTION(LINESTRING(0 0,1 1),POINT(5 5),POLYGON((0 0,1 0,1 1,0 0)))'));
  assert.deepEqual([coll.rings.length, coll.lines.length, coll.points.length], [1, 1, 1]);
});

function squareWkt([lng, lat], d) {
  const pts = [
    [lng - d, lat - d],
    [lng + d, lat - d],
    [lng + d, lat + d],
    [lng - d, lat + d],
    [lng - d, lat - d],
  ];
  return `POLYGON((${pts.map((p) => p.join(' ')).join(',')}))`;
}

test('Umriss bauen: Hauptfläche behalten, Fernes und Überlanges weglassen', () => {
  const near = { id: 'way/1', wkt: squareWkt(STEPHANSDOM, 0.0005) };
  const far = { id: 'way/2', wkt: squareWkt([STEPHANSDOM[0] + 0.2, STEPHANSDOM[1]], 0.0005) };
  const route = { id: 'relation/3', wkt: `LINESTRING(${STEPHANSDOM.join(' ')},${STEPHANSDOM[0] + 0.3} ${STEPHANSDOM[1]})` };
  const { shape, form, flags, osm } = buildShape(STEPHANSDOM, [near, far, route]);
  assert.equal(form, 'flaeche');
  assert.deepEqual(osm, ['way/1', 'relation/3']);
  assert.ok(flags.includes('teil-weit-weg'));
  assert.ok(flags.includes('teil-zu-lang'));
  assert.equal(shape.l, undefined, 'Route weggelassen');
  assert.deepEqual(shape.c, STEPHANSDOM, 'Wikidata-Punkt liegt drin → bleibt Mittelpunkt');
  assert.ok(shape.r > 40 && shape.r < 80, `Radius ${shape.r}`);

  const point = buildShape(STEPHANSDOM, [{ id: 'node/9', wkt: 'POINT(16.3735 48.2086)' }]);
  assert.equal(point.shape, null);
  assert.equal(point.form, 'punkt');
  assert.deepEqual(point.point, [16.3735, 48.2086]);
});
