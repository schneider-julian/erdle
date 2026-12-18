// Umrisse der Spielziele: Flächen (Gebäude, Stadien, Inseln), Linien (Brücken, Mauern) oder ein Kreis.
// Gewertet wird die Entfernung zum Umriss selbst – wer auf das Bauwerk tippt, liegt 0 m daneben.
//
// Format (kompakt, so steht es auch in den Tagesdateien):
//   { c: [lng, lat],   Mittelpunkt (für Kamera und Zonen)
//     r: Meter,        größte Entfernung vom Mittelpunkt zum Rand (ohne Umriss: Kreisradius)
//     a: [Ring, …],    Außenringe der Flächen, je [[lng, lat], …] (Innenhöfe zählen mit)
//     l: [Linie, …] }  Linien, je [[lng, lat], …]
import { EARTH_RADIUS_M, distance, normalizeLng } from './geo.js';

const RAD = Math.PI / 180;

/** Flache Näherung um einen Bezugspunkt: [lng, lat] → [x, y] in Metern. Genau genug für einige Dutzend km. */
export function projector([lng0, lat0]) {
  const kx = EARTH_RADIUS_M * RAD * Math.cos(lat0 * RAD);
  const ky = EARTH_RADIUS_M * RAD;
  return ([lng, lat]) => [normalizeLng(lng - lng0) * kx, (lat - lat0) * ky];
}

/** Gegenstück zu projector: [x, y] in Metern → [lng, lat]. */
export function unprojector([lng0, lat0]) {
  const kx = EARTH_RADIUS_M * RAD * Math.cos(lat0 * RAD);
  const ky = EARTH_RADIUS_M * RAD;
  return ([x, y]) => [normalizeLng(lng0 + x / kx), lat0 + y / ky];
}

/** Liegt (x, y) im Ring? (Strahlverfahren, Ring als [[x, y], …]) */
export function insideRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentDistance(x, y, [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2)) : 0;
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** Kürzeste Entfernung von (x, y) zu einer Linie [[x, y], …]. */
export function polylineDistance(x, y, line) {
  if (line.length === 1) return Math.hypot(x - line[0][0], y - line[0][1]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segmentDistance(x, y, line[i - 1], line[i]));
  return best;
}

const NEAR_M = 60_000;

/** Entfernung in Metern vom Punkt zum Umriss; 0, wenn der Punkt auf der Fläche liegt. */
export function distanceToShape(point, shape) {
  const dc = distance(point, shape.c);
  const rings = shape.a ?? [];
  const lines = shape.l ?? [];
  if (rings.length === 0 && lines.length === 0) return Math.max(0, dc - shape.r);
  // Weit weg spielt der genaue Umriss keine Rolle mehr (und die flache Näherung wäre zu ungenau).
  if (dc > shape.r + NEAR_M) return dc - shape.r;
  const proj = projector(shape.c);
  const [x, y] = proj(point);
  let best = Infinity;
  for (const ring of rings) {
    const pts = ring.map(proj);
    if (insideRing(x, y, pts)) return 0;
    best = Math.min(best, polylineDistance(x, y, pts));
  }
  for (const line of lines) best = Math.min(best, polylineDistance(x, y, line.map(proj)));
  return best;
}

/** [west, süd, ost, nord] des Umrisses (bei Kreisen: des Kreises). */
export function shapeBounds(shape) {
  const pts = [...(shape.a ?? []).flat(), ...(shape.l ?? []).flat()];
  if (pts.length === 0) {
    const dLat = shape.r / (EARTH_RADIUS_M * RAD);
    const dLng = dLat / Math.max(0.01, Math.cos(shape.c[1] * RAD));
    return [shape.c[0] - dLng, shape.c[1] - dLat, shape.c[0] + dLng, shape.c[1] + dLat];
  }
  // Längen relativ zum Mittelpunkt, damit Umrisse an der Datumsgrenze nicht die halbe Welt umspannen
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of pts) {
    const x = shape.c[0] + normalizeLng(lng - shape.c[0]);
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return [w, s, e, n];
}
