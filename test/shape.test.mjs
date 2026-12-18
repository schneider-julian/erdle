import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destination, distance } from '../site/js/geo.js';
import { distanceToShape, insideRing, polylineDistance, projector, shapeBounds, unprojector } from '../site/js/shape.js';

const WIEN = [16.3725, 48.2083];

const near = (actual, expected, tolerance, message = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message} ${actual} ≉ ${expected} (±${tolerance})`);

/** Quadrat mit halber Kantenlänge `half` Meter um `c`, als Umriss im Spielformat. */
function square(c, half) {
  const un = unprojector(c);
  const ring = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
    [-half, -half],
  ].map(un);
  return { c, r: Math.round(half * Math.SQRT2), a: [ring] };
}

test('Projektion hin und zurück bleibt auf wenige Millimeter genau', () => {
  const proj = projector(WIEN);
  const un = unprojector(WIEN);
  for (const p of [WIEN, [16.4, 48.25], [16.2, 48.1]]) {
    const back = un(proj(p));
    near(distance(p, back), 0, 0.01, 'Rückweg');
  }
  const [x, y] = proj(destination(WIEN, 1000, 90));
  near(x, 1000, 2, 'x nach Osten');
  near(y, 0, 2, 'y nach Osten');
});

test('Punkt-im-Ring und Abstand zur Linie', () => {
  const ring = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.equal(insideRing(5, 5, ring), true);
  assert.equal(insideRing(15, 5, ring), false);
  assert.equal(polylineDistance(5, -3, [[0, 0], [10, 0]]), 3);
  assert.equal(polylineDistance(13, 4, [[0, 0], [10, 0]]), 5);
});

test('Auf der Fläche ist die Entfernung 0, daneben zählt der Abstand zum Rand', () => {
  const shape = square(WIEN, 100);
  assert.equal(distanceToShape(WIEN, shape), 0);
  assert.equal(distanceToShape(destination(WIEN, 90, 0), shape), 0, 'knapp innen');
  near(distanceToShape(destination(WIEN, 150, 0), shape), 50, 1, '50 m nördlich des Randes');
  near(distanceToShape(destination(WIEN, 600, 90), shape), 500, 2, '500 m östlich');
});

test('Weit weg: Entfernung zur Mitte minus Radius', () => {
  const shape = square(WIEN, 100);
  const graz = [15.4395, 47.0707];
  near(distanceToShape(graz, shape), distance(graz, WIEN) - shape.r, 1);
});

test('Ohne Umriss gilt der Kreis, bei Linien der Abstand zur Linie', () => {
  const circle = { c: WIEN, r: 400 };
  assert.equal(distanceToShape(destination(WIEN, 300, 45), circle), 0);
  near(distanceToShape(destination(WIEN, 1000, 45), circle), 600, 1);

  const bridge = { c: WIEN, r: 500, l: [[destination(WIEN, 500, 270), destination(WIEN, 500, 90)]] };
  near(distanceToShape(destination(WIEN, 80, 0), bridge), 80, 1, 'neben der Brücke');
  near(distanceToShape(destination(WIEN, 200, 90), bridge), 0, 0.5, 'auf der Brücke');
});

test('Begrenzung eines Umrisses und eines Kreises', () => {
  const [w, s, e, n] = shapeBounds(square(WIEN, 100));
  assert.ok(w < WIEN[0] && e > WIEN[0] && s < WIEN[1] && n > WIEN[1]);
  near(distance([w, WIEN[1]], [e, WIEN[1]]), 200, 2, 'Breite');

  const [cw, cs, ce, cn] = shapeBounds({ c: WIEN, r: 1000 });
  near(distance([cw, WIEN[1]], [ce, WIEN[1]]), 2000, 20, 'Kreis-Breite');
  near(distance([WIEN[0], cs], [WIEN[0], cn]), 2000, 20, 'Kreis-Höhe');
});
