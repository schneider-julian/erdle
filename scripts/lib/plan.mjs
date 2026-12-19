// Tagesplan: welche Orte an welchem Tag dran sind. Ohne Datei- und Netzwerkzugriffe → testbar.
import { addDays, daysBetween } from '../../site/js/day.js';
import { encodeSecret, secretSalt } from '../../site/js/codec.js';
import { rngFor, shuffle } from '../../site/js/zufall.js';

export const DAY_FILE_VERSION = 1;

// ---------- Format der Tagesdateien ----------

/** Die vier Tipps der Spurensuche, vom groben zum feinen. Fehlendes wird mit dem Nächstfeineren aufgefüllt. */
export function hintsFor(o) {
  const raw = [
    ['Kontinent', o.kontinent],
    ['Land', o.land],
    ['Region', o.region && o.region !== o.land ? o.region : null],
    ['Ort', o.ort && o.ort !== o.region && o.ort !== o.land ? o.ort : null],
  ];
  const hints = [];
  for (const [label, text] of raw) if (text) hints.push({ k: label, t: text });
  // Kleine Länder (Vatikan, Monaco …) haben keine Region oder keinen eigenen Ort: Beschreibung nachschieben
  if (o.tipp) hints.push({ k: 'Tipp', t: o.tipp });
  else if (o.beschreibung && hints.length < 4) hints.push({ k: 'Tipp', t: o.beschreibung });
  while (hints.length < 4) hints.push({ k: 'Tipp', t: o.art });
  return hints.slice(0, 4);
}

function publicPlace(o, date, mode) {
  const secret = { wo: o.wo, form: o.form };
  if (mode === 'spur') {
    secret.tipps = hintsFor(o);
    secret.zonen = o.zonen;
  }
  return { id: o.id, name: o.name, art: o.art, x: encodeSecret(secret, secretSalt(date, o.id)) };
}

/** Interner Tag { date, welt: [id…], spur: id } → öffentliche Tagesdatei. */
export function toPublicDay(day, byId) {
  return {
    v: DAY_FILE_VERSION,
    date: day.date,
    welt: day.welt.map((id) => publicPlace(byId.get(id), day.date, 'welt')),
    spur: publicPlace(byId.get(day.spur), day.date, 'spur'),
  };
}

export function fromPublicDay(json) {
  return { date: json.date, welt: json.welt.map((p) => p.id), spur: json.spur.id };
}

/**
 * Für eingefrorene Tage: Name und Art aus der aktuellen Ortsliste übernehmen. Orte, Lösung, Tipps und Zonen
 * (alles in `x`) bleiben unberührt – nur so wird z. B. ein mehrdeutiger Name auch am laufenden Tag klarer.
 * Orte, die nicht mehr in der Liste stehen, behalten ihren alten Namen.
 */
export function refreshNames(json, byId) {
  const fix = (p) => {
    const o = byId.get(p.id);
    return o ? { ...p, name: o.name, art: o.art } : p;
  };
  return { ...json, welt: json.welt.map(fix), spur: fix(json.spur) };
}

// ---------- Auswahl ----------

/** Nie gespielte Orte zuerst (in Zufallsreihenfolge), dann die am längsten nicht mehr gespielten. */
function byStaleness(list, lastUsed) {
  return list
    .map((o, i) => [o, lastUsed.get(o.id) ?? '', i])
    .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2]))
    .map(([o]) => o);
}

export function stufeFor(index, count) {
  return 1 + Math.min(2, Math.floor((index * 3) / count));
}

/**
 * Wählt die Orte eines Tages, deterministisch aus dem Datum.
 * Weltreise: je ein Ort pro Stufe (bekannt → schwierig), möglichst verschiedene Kontinente, nie ein Land doppelt.
 * Spurensuche: ein Ort aus einem anderen Land als die Weltreise.
 * `lastUsed`: Map id → Datum, an dem der Ort zuletzt dran war (andere Tage).
 */
export function pickDay(date, orte, lastUsed, { weltCount = 3, reuseAfterDays = 365 } = {}) {
  const fresh = (o) => !lastUsed.has(o.id) || daysBetween(lastUsed.get(o.id), date) >= reuseAfterDays;
  const welt = [];
  for (let i = 0; i < weltCount; i++) {
    const stufe = stufeFor(i, weltCount);
    const pool = orte.filter((o) => o.pool === 'welt' && o.stufe === stufe && !welt.includes(o));
    const cands = byStaleness(shuffle(pool, rngFor(`erdle:${date}:welt:${i}`)), lastUsed);
    if (!cands.length) throw new Error(`Keine Weltreise-Orte der Stufe ${stufe}`);
    const countries = new Set(welt.map((o) => o.cc));
    const continents = new Set(welt.map((o) => o.kontinent));
    const pick =
      cands.find((o) => fresh(o) && !countries.has(o.cc) && !continents.has(o.kontinent)) ??
      cands.find((o) => fresh(o) && !countries.has(o.cc)) ??
      cands.find((o) => !countries.has(o.cc)) ??
      cands[0];
    welt.push(pick);
  }
  const spurPool = orte.filter((o) => o.pool === 'spur');
  if (!spurPool.length) throw new Error('Keine Orte für die Spurensuche');
  const spurCands = byStaleness(shuffle(spurPool, rngFor(`erdle:${date}:spur`)), lastUsed);
  const weltCountries = new Set(welt.map((o) => o.cc));
  const spur =
    spurCands.find((o) => fresh(o) && !weltCountries.has(o.cc)) ?? spurCands.find(fresh) ?? spurCands[0];
  return { date, welt: welt.map((o) => o.id), spur: spur.id };
}

// ---------- Planung ----------

/**
 * Bringt den Tagesplan auf Stand.
 * - Fehlende Tage zwischen launchDate und heute+bufferDays werden neu ausgelost.
 * - Heute und die Tage bis heute+freezeDays−1 bleiben unverändert (eingefroren): Dort spielt schon jemand.
 *   (Nur Name und Art zieht update.mjs dort nach, siehe refreshNames.)
 * - Spätere Tage werden aus der aktuellen Ortsliste neu geschrieben; gestrichene Orte werden ersetzt.
 *
 * @param existing Map<datum, { date, welt: [id…], spur: id }>
 * @returns { days: Map<datum, { day, action: 'neu' | 'eingefroren' | 'aktualisiert' }>, last, log }
 */
export function updateSchedule({ cfg, today, existing, orte }) {
  const byId = new Map(orte.map((o) => [o.id, o]));
  const result = new Map();
  /** Wann war jeder Ort zuletzt dran – an allen Tagen außer `date` (schon geplante und neu ausgeloste). */
  const usedExcept = (date) => {
    const map = new Map();
    const note = (d, day) => {
      for (const id of [...day.welt, day.spur]) if (!map.has(id) || map.get(id) < d) map.set(id, d);
    };
    for (const [d, day] of existing) if (d !== date && !result.has(d)) note(d, day);
    for (const [d, { day }] of result) if (d !== date) note(d, day);
    return map;
  };
  const log = [];
  const end = addDays(today, cfg.bufferDays);
  for (let date = cfg.launchDate; date <= end; date = addDays(date, 1)) {
    const day = existing.get(date);
    const frozen = daysBetween(today, date) < cfg.freezeDays;
    if (!day) {
      const created = pickDay(date, orte, usedExcept(date), cfg);
      result.set(date, { day: created, action: 'neu' });
      log.push(`${date}: neu ausgelost – ${[...created.welt, created.spur].map((id) => byId.get(id).name).join(', ')}`);
      continue;
    }
    if (frozen) {
      result.set(date, { day, action: 'eingefroren' });
      continue;
    }
    // Zukünftiger Tag: Sind alle Orte noch in der Liste und im selben Modus?
    const ok = day.welt.every((id) => byId.get(id)?.pool === 'welt') && byId.get(day.spur)?.pool === 'spur';
    if (ok) {
      result.set(date, { day, action: 'aktualisiert' });
      continue;
    }
    const replaced = pickDay(date, orte, usedExcept(date), cfg);
    result.set(date, { day: replaced, action: 'aktualisiert' });
    log.push(`${date}: Ort gestrichen, neu ausgelost`);
  }
  return { days: result, last: end, log };
}
