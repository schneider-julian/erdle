// Umrisse aus OpenStreetMap aufbereiten: WKT lesen, vereinfachen, zu einem Spiel-Umriss zusammenfassen.
import { distance } from '../../site/js/geo.js';
import { distanceToShape, insideRing, polylineDistance, projector, unprojector } from '../../site/js/shape.js';

/** Teilt "A(…),B(…)" an den Kommas der obersten Ebene. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** WKT → { type, coords } mit verschachtelten [x, y]-Listen; GEOMETRYCOLLECTION → { type, parts }. */
export function parseWkt(text) {
  const m = /^\s*([A-Z]+)\s*(?:Z\s*)?(\(.*\))\s*$/s.exec(text ?? '');
  if (!m) return null;
  if (m[1] === 'GEOMETRYCOLLECTION') {
    return { type: m[1], parts: splitTopLevel(m[2].slice(1, -1)).map(parseWkt).filter(Boolean) };
  }
  const json = m[2]
    .replace(/(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s+-?\d+(?:\.\d+)?)?/g, '[$1,$2]')
    .replace(/\(/g, '[')
    .replace(/\)/g, ']');
  try {
    return { type: m[1], coords: JSON.parse(json) };
  } catch {
    return null;
  }
}

/** Zerlegt eine Geometrie in Außenringe, Linien und Punkte. Innenringe (Höfe) fallen weg: Sie zählen als Treffer. */
export function splitGeometry(g) {
  const out = { rings: [], lines: [], points: [] };
  if (!g) return out;
  switch (g.type) {
    case 'GEOMETRYCOLLECTION':
      for (const part of g.parts) {
        const sub = splitGeometry(part);
        out.rings.push(...sub.rings);
        out.lines.push(...sub.lines);
        out.points.push(...sub.points);
      }
      break;
    case 'POINT':
      out.points.push(g.coords[0]);
      break;
    case 'MULTIPOINT':
      for (const p of g.coords) out.points.push(Array.isArray(p[0]) ? p[0] : p);
      break;
    case 'LINESTRING':
      out.lines.push(g.coords);
      break;
    case 'MULTILINESTRING':
      out.lines.push(...g.coords);
      break;
    case 'POLYGON':
      out.rings.push(g.coords[0]);
      break;
    case 'MULTIPOLYGON':
      for (const poly of g.coords) out.rings.push(poly[0]);
      break;
    default:
      break;
  }
  return out;
}

/** Fläche eines Rings in m² (Gaußsche Trapezformel, Ring bereits projiziert). */
export function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(a / 2);
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = -1;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const d = polylineDistance(points[i][0], points[i][1], [points[a], points[b]]);
      if (d > max) {
        max = d;
        index = i;
      }
    }
    if (max > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Vereinfacht eine Linie oder einen Ring (projiziert, Meter), bis höchstens `maxPoints` Punkte übrig sind. */
export function simplify(points, { tolerance = 1.5, maxPoints = 80, closed = false } = {}) {
  let tol = tolerance;
  let out = douglasPeucker(points, tol);
  while (out.length > maxPoints) {
    tol *= 1.6;
    out = douglasPeucker(points, tol);
  }
  if (closed && out.length < 4) return null; // zu einem Strich zusammengefallen
  return out;
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/**
 * Macht aus allen OSM-Geometrien eines Wikidata-Objekts einen Spiel-Umriss.
 * Geometrien weit weg vom Wikidata-Punkt (falsch verknüpft oder Zweigstellen) fallen weg.
 * @returns {{ shape, form, flags, osm }} – shape null, wenn nichts Brauchbares da ist.
 */
export function buildShape(coord, geometries, { maxAwayM = 3000 } = {}) {
  const flags = [];
  const rings = [];
  const lines = [];
  const points = [];
  const osm = [];
  for (const { id, wkt } of geometries) {
    const parts = splitGeometry(parseWkt(wkt));
    const all = [...parts.rings.flat(), ...parts.lines.flat(), ...parts.points];
    if (all.length === 0) continue;
    const nearest = Math.min(...all.map((p) => distance(coord, p)));
    if (nearest > maxAwayM) {
      flags.push('teil-weit-weg');
      continue;
    }
    osm.push(id);
    rings.push(...parts.rings);
    lines.push(...parts.lines);
    points.push(...parts.points);
  }
  // Teile, die weit hinausreichen (Wanderwege, Buslinien mit dem Bauwerk als Mitglied), weglassen –
  // außer es bliebe sonst nichts übrig
  const reach = (pts) => Math.max(...pts.map((p) => distance(coord, p)));
  const nearRings = rings.filter((r) => reach(r) <= maxAwayM);
  const nearLines = lines.filter((l) => reach(l) <= maxAwayM);
  if ((nearRings.length || nearLines.length) && nearRings.length + nearLines.length < rings.length + lines.length) {
    flags.push('teil-zu-lang');
    rings.splice(0, rings.length, ...nearRings);
    lines.splice(0, lines.length, ...nearLines);
  }
  if (rings.length === 0 && lines.length === 0) {
    const form = points.length ? 'punkt' : 'keine';
    // Nächstgelegener OSM-Punkt (oft genauer als Wikidata) – für Ziele, die nur als Punkt eingetragen sind
    const point = points.length ? points.reduce((a, b) => (distance(coord, a) <= distance(coord, b) ? a : b)) : null;
    return { shape: null, form, flags, osm, point };
  }

  // Projektion um den Wikidata-Punkt, dort vereinfachen
  const proj = projector(coord);
  const unproj = unprojector(coord);
  let pRings = rings.map((r) => r.map(proj));
  const pLines = lines.map((l) => l.map(proj));

  // Winzige Nebenflächen (Kioske, Pfeiler) weglassen, wenn es eine große Hauptfläche gibt
  if (pRings.length > 1) {
    const areas = pRings.map(ringArea);
    const biggest = Math.max(...areas);
    pRings = pRings.filter((_, i) => areas[i] >= biggest * 0.02);
  }
  if (pRings.length > 40) {
    flags.push('viele-teile');
    const areas = pRings.map(ringArea);
    pRings = pRings
      .map((r, i) => [r, areas[i]])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([r]) => r);
  }

  // Mittelpunkt: der Wikidata-Punkt, wenn er auf dem Umriss liegt, sonst die Mitte der größten Fläche
  const insideAny = pRings.some((r) => insideRing(0, 0, r));
  const nearAny = Math.min(...[...pRings, ...pLines].map((l) => polylineDistance(0, 0, l)));
  let center = coord;
  if (!insideAny && nearAny > 40) {
    flags.push('wikidata-punkt-daneben');
    if (pRings.length) {
      const big = pRings.reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
      const cx = big.reduce((s, p) => s + p[0], 0) / big.length;
      const cy = big.reduce((s, p) => s + p[1], 0) / big.length;
      center = unproj([cx, cy]);
    } else {
      const all = pLines.flat();
      center = unproj([all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length]);
    }
  }

  const maxPoints = pRings.length + pLines.length > 6 ? 30 : 80;
  const sRings = pRings.map((r) => simplify(r, { closed: true, maxPoints })).filter(Boolean);
  const sLines = pLines.map((l) => simplify(l, { maxPoints }));
  const toLngLat = (list) => list.map((p) => unproj(p).map(round6));
  const shape = {
    c: center.map(round6),
    r: 0,
    a: sRings.map(toLngLat),
    l: sLines.map(toLngLat),
  };
  if (shape.a.length === 0) delete shape.a;
  if (shape.l.length === 0) delete shape.l;
  if (!shape.a && !shape.l) return { shape: null, form: 'keine', flags: [...flags, 'zerfallen'], osm };
  const vertices = [...(shape.a ?? []).flat(), ...(shape.l ?? []).flat()];
  shape.r = Math.round(Math.max(...vertices.map((p) => distance(shape.c, p))));
  const form = shape.a ? 'flaeche' : 'linie';
  if (distanceToShape(coord, shape) > 150) flags.push('wikidata-punkt-weit-weg');
  return { shape, form, flags, osm };
}
