// Geo-Rechnungen und Wertung. Ohne DOM, damit alles auch in Node getestet werden kann.
// Koordinaten sind immer [Länge, Breite] in Grad, wie in GeoJSON und MapLibre.

export const EARTH_RADIUS_M = 6_371_008.8;
export const MAX_POINTS = 5000;
/** Halber Erdumfang: Weiter weg kann ein Tipp nicht liegen. */
export const MAX_DISTANCE_M = Math.PI * EARTH_RADIUS_M;

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Bringt eine Länge in den Bereich [-180, 180). */
export function normalizeLng(lng) {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Großkreis-Entfernung in Metern (Haversine). */
export function distance([lng1, lat1], [lng2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Anfangsrichtung von a nach b in Grad: 0 = Norden, 90 = Osten. */
export function bearing([lng1, lat1], [lng2, lat2]) {
  const φ1 = rad(lat1);
  const φ2 = rad(lat2);
  const dλ = rad(lng2 - lng1);
  const y = Math.sin(dλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Punkt, der `meters` Meter in Richtung `bearingDeg` von `from` entfernt liegt. */
export function destination([lng, lat], meters, bearingDeg) {
  const δ = meters / EARTH_RADIUS_M;
  const θ = rad(bearingDeg);
  const φ1 = rad(lat);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = rad(lng) + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [normalizeLng(deg(λ2)), deg(φ2)];
}

/**
 * Macht aufeinanderfolgende Längen stetig (z. B. 179 → 181 statt 179 → -179),
 * damit Linien über die Datumsgrenze nicht quer über die ganze Welt gezeichnet werden.
 */
export function unwrap(points) {
  if (points.length === 0) return [];
  const out = [[points[0][0], points[0][1]]];
  for (let i = 1; i < points.length; i++) {
    let [lng, lat] = points[i];
    const prev = out[i - 1][0];
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    out.push([lng, lat]);
  }
  return out;
}

/** Kreis mit `meters` Radius als geschlossener Polygon-Ring. */
export function circle(center, meters, steps = 64) {
  const ring = [];
  for (let i = 0; i < steps; i++) ring.push(destination(center, meters, (i * 360) / steps));
  ring.push(ring[0]);
  return unwrap(ring);
}

/** Punkte entlang des kürzesten Wegs auf der Kugel (Großkreis), inklusive Start und Ziel. */
export function greatCircle(a, b, steps = 64) {
  const d = distance(a, b) / EARTH_RADIUS_M;
  if (d < 1e-9 || Math.abs(Math.sin(d)) < 1e-9) return unwrap([a, b]);
  const [λ1, φ1] = [rad(a[0]), rad(a[1])];
  const [λ2, φ2] = [rad(b[0]), rad(b[1])];
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    points.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  points[0] = [a[0], a[1]];
  points[steps] = [b[0], b[1]];
  return unwrap(points);
}

/** So nah am Umriss zählt ein Tipp noch als Treffer (Bildversatz, ungenauer Finger). */
export const HIT_M = 30;
/** Bezugsgröße der Wertung in Metern. */
const SCALE_M = 50;

/**
 * Punkte für einen Tipp. `meters` ist die Entfernung zum Umriss des Ziels (0 = auf dem Bauwerk).
 * Treffer gibt die vollen 5.000. Sonst zählt die Entfernung logarithmisch: Jedes Mal 10-mal näher
 * bringt gleich viele Punkte mehr. So zählt die richtige Stadt etwas, richtig gut wird es aber erst,
 * wenn man das Bauwerk selbst findet.
 */
export function score(meters) {
  if (!(meters >= 0)) return 0;
  if (meters <= HIT_M) return MAX_POINTS;
  const share = 1 - Math.log10(meters / SCALE_M) / Math.log10(MAX_DISTANCE_M / SCALE_M);
  return Math.max(0, Math.min(MAX_POINTS - 1, Math.round(MAX_POINTS * share)));
}

/** Richtung als Pfeil (8 Himmelsrichtungen), 0° = Norden. */
export function arrowFor(bearingDeg) {
  return ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'][Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8];
}

const whole = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Entfernung lesbar: „8 m“, „340 m“, „1,2 km“, „1.234 km“. */
export function formatDistance(meters) {
  const m = Math.max(0, meters);
  if (m < 995) {
    const step = m < 100 ? 1 : 10;
    return `${whole.format(Math.round(m / step) * step)} m`;
  }
  if (m < 9950) return `${oneDecimal.format(m / 1000)} km`;
  return `${whole.format(Math.round(m / 1000))} km`;
}

/** Punkte mit Tausenderpunkt: „4.123“. */
export function formatPoints(points) {
  return whole.format(points);
}
