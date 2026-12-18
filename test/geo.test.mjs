import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIT_M,
  MAX_DISTANCE_M,
  arrowFor,
  MAX_POINTS,
  bearing,
  circle,
  destination,
  distance,
  formatDistance,
  formatPoints,
  greatCircle,
  normalizeLng,
  score,
  unwrap,
} from '../site/js/geo.js';

const WIEN = [16.3725, 48.2083];
const GRAZ = [15.4395, 47.0707];
const NEW_YORK = [-74.006, 40.7128];

const near = (actual, expected, tolerance, message) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} ${actual} ≉ ${expected} (±${tolerance})`);

test('Entfernung Wien–Graz und Wien–New York stimmen', () => {
  near(distance(WIEN, GRAZ), 145_000, 3_000, 'Wien–Graz');
  near(distance(WIEN, NEW_YORK), 6_800_000, 60_000, 'Wien–New York');
  assert.equal(distance(GRAZ, GRAZ), 0);
});

test('Entfernung ist symmetrisch und höchstens ein halber Erdumfang', () => {
  assert.equal(distance(WIEN, NEW_YORK), distance(NEW_YORK, WIEN));
  near(distance([0, 0], [180, 0]), MAX_DISTANCE_M, 1, 'Antipode');
});

test('Richtung: Norden, Osten, Süden, Westen', () => {
  near(bearing([0, 0], [0, 10]), 0, 1e-9);
  near(bearing([0, 0], [10, 0]), 90, 1e-9);
  near(bearing([0, 10], [0, 0]), 180, 1e-9);
  near(bearing([10, 0], [0, 0]), 270, 1e-9);
});

test('Zielpunkt liegt in der richtigen Entfernung', () => {
  for (const b of [0, 45, 90, 180, 270, 333]) {
    near(distance(GRAZ, destination(GRAZ, 1234, b)), 1234, 0.01, `Richtung ${b}`);
  }
  assert.ok(destination([179.9, 0], 50_000, 90)[0] < -179, 'über die Datumsgrenze normalisiert');
});

test('Längen normalisieren und stetig machen', () => {
  assert.equal(normalizeLng(190), -170);
  assert.equal(normalizeLng(-190), 170);
  assert.equal(normalizeLng(180), -180);
  assert.deepEqual(unwrap([[179, 0], [-179, 1], [-177, 2]]), [[179, 0], [181, 1], [183, 2]]);
  assert.deepEqual(unwrap([]), []);
});

test('Trefferkreis ist geschlossen und hat überall den Radius', () => {
  const ring = circle(GRAZ, 150, 32);
  assert.equal(ring.length, 33);
  assert.deepEqual(ring[0], ring.at(-1));
  for (const p of ring) near(distance(GRAZ, p), 150, 0.01);
});

test('Großkreis beginnt und endet exakt und bleibt stetig über die Datumsgrenze', () => {
  const tokyo = [139.69, 35.69];
  const sf = [-122.42, 37.77];
  const line = greatCircle(tokyo, sf, 50);
  assert.equal(line.length, 51);
  assert.deepEqual(line[0], tokyo);
  near(line.at(-1)[0] - 360, sf[0], 1e-9, 'Ende (um 360° verschoben)');
  for (let i = 1; i < line.length; i++) assert.ok(Math.abs(line[i][0] - line[i - 1][0]) < 20, 'keine Sprünge');
  // Der Großkreis Tokio–San Francisco führt weit nach Norden (über die Aleuten).
  assert.ok(Math.max(...line.map((p) => p[1])) > 47);
  // Gesamtlänge der Teilstücke = Großkreis-Entfernung
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distance(line[i - 1], line[i]);
  near(sum, distance(tokyo, sf), 1);
});

test('Großkreis mit gleichem Start und Ziel', () => {
  assert.deepEqual(greatCircle(GRAZ, GRAZ), [GRAZ, GRAZ]);
});

test('Wertung: voll auf dem Umriss und knapp daneben, 0 am anderen Ende der Welt', () => {
  assert.equal(score(0), MAX_POINTS);
  assert.equal(score(HIT_M), MAX_POINTS);
  assert.equal(score(HIT_M + 0.001), MAX_POINTS - 1, 'knapp daneben ist nie volle Punktzahl');
  assert.ok(score(100) > 4700);
  assert.equal(score(MAX_DISTANCE_M), 0);
  assert.equal(score(-1), 0);
  assert.equal(score(NaN), 0);
});

test('Wertung: jedes Mal 10-mal näher bringt gleich viel', () => {
  const steps = [1_000, 10_000, 100_000, 1_000_000].map((m) => score(m));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] < steps[i - 1], 'weiter weg = weniger');
  const gains = steps.slice(1).map((s, i) => steps[i] - s);
  for (const g of gains) near(g, gains[0], 1, 'gleicher Abstand pro Zehnerpotenz');
  // Richtige Stadt (2 km daneben) ist ordentlich, aber deutlich unter voll
  const city = score(2_000);
  assert.ok(city > 3400 && city < 3800, `Stadt: ${city}`);
});

test('Richtungspfeile', () => {
  assert.equal(arrowFor(0), '⬆️');
  assert.equal(arrowFor(359), '⬆️');
  assert.equal(arrowFor(44), '↗️');
  assert.equal(arrowFor(90), '➡️');
  assert.equal(arrowFor(-90), '⬅️');
  assert.equal(arrowFor(200), '⬇️');
});

test('Entfernungen und Punkte lesbar formatieren', () => {
  assert.equal(formatDistance(0), '0 m');
  assert.equal(formatDistance(8.4), '8 m');
  assert.equal(formatDistance(343), '340 m');
  assert.equal(formatDistance(996), '1,0 km');
  assert.equal(formatDistance(1234), '1,2 km');
  assert.equal(formatDistance(9949), '9,9 km');
  assert.equal(formatDistance(9950), '10 km');
  assert.equal(formatDistance(1_234_567), '1.235 km');
  assert.equal(formatPoints(4123), '4.123');
  assert.equal(formatPoints(5000), '5.000');
});
