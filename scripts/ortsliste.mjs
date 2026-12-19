#!/usr/bin/env node
// Baut die Ortsliste für Erdle aus offenen Daten.
//
//   node scripts/ortsliste.mjs kandidaten   Bauwerke & Co. aus Wikidata (über QLever)   → .cache/ortsliste/wikidata.json
//                                           (--klassen=Q8502,Q8072: nur diese Klassen abfragen und dazulegen)
//   node scripts/ortsliste.mjs extras       Orte aus data/auswahl.json dazuholen, die die Abfrage nicht findet
//   node scripts/ortsliste.mjs umrisse      Umrisse aus OpenStreetMap (über QLever)     → .cache/ortsliste/osm.json
//   node scripts/ortsliste.mjs laender      Länder und Kontinente (Wikidata)            → .cache/ortsliste/laender.json
//   node scripts/ortsliste.mjs liste        zusammenführen, Ortsangaben über Nominatim  → data/orte.json
//                                           (--ohne-orte: nur die Kandidaten-Datei bauen, ohne Nominatim)
//                                           (alle Kandidaten zum Prüfen: .cache/ortsliste/kandidaten.json)
//   node scripts/ortsliste.mjs alles        alle Schritte; schon Geholtes wird wiederverwendet (--neu: alles neu holen)
//
// Von Hand entschieden wird in data/auswahl.json:
//   { "Q243": { "pool": "welt" | "spur" | "raus", "name": "…", "art": "…", "radius": 150, "kreis": true, "c": [lng, lat],
//               "wo": "…", "region": "…", "ort": "…", "tipp": "…", "notiz": "…" } }
// Namen müssen eindeutig sein, ohne mehr zu verraten als nötig: Stadt, Region oder Land kommt nur dazu, wenn ein
// anderer bekannter Ort derselben Art auf Deutsch genau gleich heißt – „Frauenkirche (Dresden)“ und „Frauenkirche
// (München)“, „Heldenplatz (Budapest)“ wegen Wien, „Ungarisches Parlamentsgebäude“ (bei Staatsbauten das Land).
// Ein anderer Buchstabe reicht als Unterschied: „Pantheon“ und „Panthéon“ bleiben ohne Zusatz.
// Quellen: Wikidata (CC0), OpenStreetMap (ODbL, © OpenStreetMap-Mitwirkende), Nominatim.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distance, destination } from '../site/js/geo.js';
import { isBlocked, typeFor } from './lib/klassen.mjs';
import { buildShape } from './lib/umriss.mjs';
import { rngFor } from '../site/js/zufall.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.cache', 'ortsliste');
const FILES = {
  wikidata: join(CACHE, 'wikidata.json'),
  osm: join(CACHE, 'osm.json'),
  laender: join(CACHE, 'laender.json'),
  nominatim: join(CACHE, 'nominatim.json'),
  kandidaten: join(CACHE, 'kandidaten.json'),
  auswahl: join(ROOT, 'data', 'auswahl.json'),
  orte: join(ROOT, 'data', 'orte.json'),
};

// Ohne Projektnamen oder Kontaktdaten: Die Dienste sehen nur, dass ein Skript fragt.
const UA = 'ortsliste-skript/0.1 (Node.js)';
const QLEVER_WIKIDATA = 'https://qlever.dev/api/wikidata';
const QLEVER_OSM = 'https://qlever.dev/api/osm-planet';
// Für kleine Einzelabfragen: schont das Stundenkontingent von QLever
const WDQS = 'https://query.wikidata.org/sparql';
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';

/** Ab so vielen Wikipedia-Sprachversionen ist ein Ort Kandidat. */
const MIN_SITELINKS = 25;

/** Regeln für die Vorauswahl. Was hier durchfällt, kann data/auswahl.json trotzdem hereinholen. */
export const RULES = {
  welt: { minSitelinks: 55, minRadius: 12, maxRadius: 3000 },
  // Spurensuche: von oben gut erkennbar (mindestens ~80 m groß), sonst hilft auch das kleinste Suchgebiet nicht
  spur: { minSitelinks: 30, minRadius: 40, maxRadius: 1500 },
};

/**
 * Automatische Spurensuche-Vorschläge begrenzen, damit nicht ein Land oder eine Art die Liste füllt
 * (sonst wären es hunderte englische und russische Fußballstadien). Von Hand gewählte Orte kommen zusätzlich dazu.
 */
export const SPUR_LIMITS = { perCountry: 14, perType: 24 };
/** Arten, die fürs Kontingent als eine zählen. */
const TYPE_GROUPS = { Fußballstadion: 'Stadion', Olympiastadion: 'Stadion', Rugbystadion: 'Stadion', Baseballstadion: 'Stadion' };

/** Ziele, die in OpenStreetMap nur ein Punkt sind: Trefferkreis in Metern nach Art (sonst nur mit Radius aus der Auswahl). */
const DEFAULT_POINT_RADIUS = { Berg: 400, Vulkan: 600, Hügel: 250, Gletscher: 1500 };

/** Zonen der Spurensuche in km: nach dem 1., 2., 3. und 4. Fehlversuch. */
export const ZONE_RADII_KM = [2500, 600, 120, 12];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data, pretty = false) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, pretty ? 1 : 0) + '\n');
}

async function sparql(endpoint, query) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        Accept: 'application/sparql-results+json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ query }),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* kein JSON */
    }
    if (res.ok && json?.results) return json.results.bindings;
    if (attempt >= 3) throw new Error(`${endpoint}: HTTP ${res.status} ${json?.exception ?? text.slice(0, 300)}`);
    await sleep(4000 * attempt);
  }
}

const val = (b, k) => b[k]?.value;
const qid = (uri) => uri?.split('/').pop();

function parsePoint(wkt) {
  // QLever schreibt POINT(…), der Wikidata-Dienst Point(…)
  const m = /POINT\(\s*(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s*\)/i.exec(wkt ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// ---------- 1. Kandidaten aus Wikidata ----------

const ROOT_CLASSES = [
  'Q811979', // Bauwerk
  'Q839954', // archäologische Stätte
  'Q4989906', // Denkmal
  'Q570116', // Sehenswürdigkeit
  'Q34038', // Wasserfall
  'Q22698', // Park
  'Q1107656', // Garten
  'Q23442', // Insel
  'Q8502', // Berg
  'Q8072', // Vulkan
];

const SELECT_ITEM = `
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX schema: <http://schema.org/>
SELECT ?item (SAMPLE(?de) AS ?labelDe) (SAMPLE(?en) AS ?labelEn) (SAMPLE(?desc) AS ?descDe)
  (SAMPLE(?c) AS ?coord) (MAX(?n) AS ?sitelinks)
  (GROUP_CONCAT(DISTINCT STR(?cls); separator=" ") AS ?classes)
  (GROUP_CONCAT(DISTINCT ?cc; separator=" ") AS ?countries)
  (SAMPLE(?dw) AS ?dewiki) (SAMPLE(?g) AS ?gone) (SAMPLE(?w) AS ?whs)`;

const ITEM_FIELDS = `
  ?item wdt:P625 ?c ; wikibase:sitelinks ?n .
  OPTIONAL { ?item wdt:P31 ?cls . }
  OPTIONAL { ?item rdfs:label ?de . FILTER(LANG(?de) = "de") }
  OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "de") }
  OPTIONAL { ?item wdt:P17 ?country . ?country wdt:P297 ?cc . }
  OPTIONAL { ?dw schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> . }
  OPTIONAL { ?item wdt:P576 ?g . }
  OPTIONAL { ?item wdt:P1435 ?w . FILTER(?w = wd:Q9259) }`;

function toItem(b) {
  return {
    q: qid(val(b, 'item')),
    de: val(b, 'labelDe') ?? null,
    en: val(b, 'labelEn') ?? null,
    desc: val(b, 'descDe') ?? null,
    n: Number(val(b, 'sitelinks')),
    classes: (val(b, 'classes') ?? '').split(' ').map(qid).filter(Boolean),
    cc: (val(b, 'countries') ?? '').split(' ').filter(Boolean),
    dewiki: val(b, 'dewiki') ?? null,
    gone: Boolean(val(b, 'gone')),
    whs: Boolean(val(b, 'whs')),
    coord: parsePoint(val(b, 'coord')),
  };
}

/** `classes`: nur diese Wurzelklassen abfragen und zu den vorhandenen Kandidaten dazulegen (spart Abfragezeit). */
async function stepKandidaten({ classes = null } = {}) {
  const roots = classes ?? ROOT_CLASSES;
  const unions = roots.map((c) => `{ ?item wdt:P31/wdt:P279* wd:${c} . }`).join(' UNION ');
  const query = `${SELECT_ITEM}
WHERE {
  ${unions}
  ${ITEM_FIELDS}
  FILTER(?n >= ${MIN_SITELINKS})
}
GROUP BY ?item`;
  console.log(`Wikidata: frage Kandidaten ab (${classes ? roots.join(', ') : 'alle Klassen'}) …`);
  let items = (await sparql(QLEVER_WIKIDATA, query)).map(toItem).filter((it) => it.coord);
  if (classes) {
    const { items: old } = await readJson(FILES.wikidata, { items: [] });
    const fresh = new Set(items.map((it) => it.q));
    items = [...old.filter((it) => !fresh.has(it.q)), ...items];
  }
  await saveItems(items);
  await stepExtras();
}

/** Orte aus data/auswahl.json, die die Klassen-Abfrage nicht findet (z. B. Mount Rushmore), einzeln dazuholen. */
async function stepExtras() {
  const { items } = await readJson(FILES.wikidata, { items: [] });
  const auswahl = await readJson(FILES.auswahl, {});
  const known = new Set(items.map((it) => it.q));
  const extra = Object.keys(auswahl).filter((q) => /^Q\d+$/.test(q) && !known.has(q) && auswahl[q].pool !== 'raus');
  if (!extra.length) return;
  console.log(`Wikidata: ${extra.length} Orte aus der Auswahl dazuholen …`);
  const query = `${SELECT_ITEM}
WHERE {
  VALUES ?item { ${extra.map((q) => 'wd:' + q).join(' ')} }
  ${ITEM_FIELDS}
}
GROUP BY ?item`;
  const more = (await sparql(WDQS, query)).map(toItem).filter((it) => it.coord);
  const missing = extra.filter((q) => !more.some((it) => it.q === q));
  if (missing.length) console.log(`  ohne Koordinate oder unbekannt: ${missing.join(', ')}`);
  await saveItems([...items, ...more]);
}

async function saveItems(items) {
  const sorted = items.sort((a, b) => b.n - a.n || (a.q < b.q ? -1 : 1));
  await writeJson(FILES.wikidata, { geholt: new Date().toISOString(), items: sorted });
  console.log(`  ${sorted.length} Kandidaten gespeichert`);
}

/**
 * Kandidaten, die als Spielziel überhaupt in Frage kommen. Abgerissenes fällt später von selbst heraus:
 * Es hat keinen Umriss mehr in OpenStreetMap. (P576 „aufgelöst“ taugt nicht: Machu Picchu hat es auch.)
 */
function eligible(items, auswahl = {}) {
  return items.filter((it) => {
    const pick = auswahl[it.q];
    if (pick) return pick.pool !== 'raus' || Boolean(typeFor(it.classes));
    return !isBlocked(it.classes) && typeFor(it.classes);
  });
}

// ---------- 2. Umrisse aus OpenStreetMap ----------

async function stepUmrisse({ fresh }) {
  const { items } = await readJson(FILES.wikidata, { items: [] });
  if (!items.length) throw new Error('Erst „kandidaten“ ausführen.');
  const cache = fresh ? {} : await readJson(FILES.osm, {});
  const auswahl = await readJson(FILES.auswahl, {});
  // Einträge mit wkt: null stammen aus einer älteren Abfrage, die Punkte verschluckt hat → neu holen
  const todo = eligible(items, auswahl)
    .map((it) => it.q)
    .filter((q) => !(q in cache) || cache[q].some((g) => g.wkt === null && !(g.len > 0)));
  console.log(`OpenStreetMap: ${todo.length} Umrisse zu holen (${Object.keys(cache).length} schon da)`);
  const BATCH = 400;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const query = `
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
SELECT ?qid ?osm ?len (IF(?len < 400000, STR(?wkt), "") AS ?geom) WHERE {
  VALUES ?qid { ${batch.map((q) => `"${q}"`).join(' ')} }
  ?osm osmkey:wikidata ?qid .
  ?osm geo:hasGeometry/geo:asWKT ?wkt .
  BIND(STRLEN(STR(?wkt)) AS ?len)
}`;
    const rows = await sparql(QLEVER_OSM, query);
    for (const q of batch) cache[q] = [];
    for (const b of rows) {
      const id = val(b, 'osm').replace('https://www.openstreetmap.org/', '');
      const wkt = val(b, 'geom');
      cache[val(b, 'qid')].push(wkt ? { id, wkt } : { id, wkt: null, len: Number(val(b, 'len')) });
    }
    console.log(`  ${Math.min(i + BATCH, todo.length)} / ${todo.length}`);
    await writeJson(FILES.osm, cache);
    await sleep(1000);
  }
}

// ---------- 3. Länder und Kontinente ----------

async function stepLaender() {
  const query = `
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?iso (SAMPLE(?name) AS ?land) (GROUP_CONCAT(DISTINCT ?kname; separator="|") AS ?kontinente) WHERE {
  ?c wdt:P297 ?iso .
  OPTIONAL { ?c rdfs:label ?name . FILTER(LANG(?name) = "de") }
  OPTIONAL { ?c wdt:P30 ?k . ?k rdfs:label ?kname . FILTER(LANG(?kname) = "de") }
} GROUP BY ?iso`;
  console.log('Wikidata: frage Länder ab …');
  const rows = await sparql(QLEVER_WIKIDATA, query);
  const out = {};
  for (const b of rows) {
    out[val(b, 'iso')] = {
      land: val(b, 'land') ?? null,
      kontinente: (val(b, 'kontinente') ?? '').split('|').filter(Boolean),
    };
  }
  await writeJson(FILES.laender, out, true);
  console.log(`  ${Object.keys(out).length} Länder gespeichert`);
}

// Länder auf mehreren Kontinenten: nach Lage entscheiden. Mittelamerika und Karibik zählen zu Nordamerika.
const CONTINENT_NAMES = {
  Europa: 'Europa',
  Asien: 'Asien',
  Afrika: 'Afrika',
  Nordamerika: 'Nordamerika',
  Südamerika: 'Südamerika',
  Australien: 'Ozeanien',
  'Australien und Ozeanien': 'Ozeanien',
  Ozeanien: 'Ozeanien',
  Antarktika: 'Antarktika',
  Antarktis: 'Antarktika',
  Mittelamerika: 'Nordamerika',
  Amerika: 'Nordamerika',
};

export function continentFor(cc, [lng, lat], laender) {
  switch (cc) {
    case 'RU':
      return lng < 60 && lng > 0 ? 'Europa' : 'Asien';
    case 'TR':
      return lng < 29.2 && lat > 40.6 ? 'Europa' : 'Asien';
    case 'EG':
      return lng > 32.35 && lat > 27.5 ? 'Asien' : 'Afrika';
    case 'ID':
      return lng > 135 ? 'Ozeanien' : 'Asien';
    case 'US':
      return lng < -150 && lat < 30 ? 'Ozeanien' : 'Nordamerika';
    case 'ES':
      return lat < 30 ? 'Afrika' : 'Europa';
    case 'PT':
      return lat < 34 ? 'Afrika' : 'Europa';
    case 'FR':
      if (lng < -40) return 'Südamerika';
      if (lat < 0 && lng > 40) return 'Afrika';
      return 'Europa';
    case 'CY':
    case 'GR':
      return 'Europa';
    case 'GE':
    case 'AM':
    case 'AZ':
    case 'KZ':
      return 'Asien';
    case 'PA':
      return 'Nordamerika';
    default: {
      const list = (laender[cc]?.kontinente ?? []).map((k) => CONTINENT_NAMES[k]).filter(Boolean);
      return list[0] ?? null;
    }
  }
}

// ---------- 4. Ortsangaben über Nominatim ----------

async function nominatim(cache, q, [lng, lat]) {
  if (cache[q]) return cache[q];
  const url = `${NOMINATIM}?format=jsonv2&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1&accept-language=de`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.ok) {
      const json = await res.json();
      cache[q] = { address: json.address ?? {}, name: json.name ?? null };
      await sleep(1100); // Nominatim erlaubt höchstens eine Anfrage pro Sekunde
      return cache[q];
    }
    if (attempt >= 3) throw new Error(`Nominatim ${res.status} für ${q}`);
    await sleep(5000 * attempt);
  }
}

const LOCALITY_KEYS = ['city', 'town', 'village', 'municipality', 'hamlet', 'suburb', 'city_district', 'county'];
const REGION_KEYS = ['state', 'region', 'province', 'state_district', 'county'];

/** Land, Region und Ort aus der Nominatim-Adresse. */
export function placeParts(address) {
  const locality = LOCALITY_KEYS.map((k) => address[k]).find(Boolean) ?? null;
  const region = REGION_KEYS.map((k) => address[k]).find((r) => r && r !== locality) ?? null;
  return { land: address.country ?? null, region, ort: locality, cc: address.country_code?.toUpperCase() ?? null };
}

// ---------- 5. Liste bauen ----------

/** Vier ineinander liegende Kreise um das Ziel, nicht mittig, für alle gleich (Zufall aus der Wikidata-Nummer). */
export function makeZones(q, center, radiiKm = ZONE_RADII_KM) {
  const rng = rngFor(`erdle:zonen:${q}`);
  const radii = radiiKm.map((km) => km * 1000);
  const zones = new Array(radii.length);
  // Vom kleinsten Kreis nach außen: Jeder größere Kreis enthält den kleineren ganz.
  let c = destination(center, radii.at(-1) * 0.55 * Math.sqrt(rng()), rng() * 360);
  zones[radii.length - 1] = { c, r: radii.at(-1) };
  for (let i = radii.length - 2; i >= 0; i--) {
    c = destination(c, (radii[i] - radii[i + 1]) * 0.55 * Math.sqrt(rng()), rng() * 360);
    zones[i] = { c, r: radii[i] };
  }
  return zones.map(({ c: [lng, lat], r }) => ({ c: [Math.round(lng * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4], r }));
}

function autoPool(k) {
  if (!k.shape || k.flags.includes('kreis')) return null;
  const r = k.shape.r;
  if (k.flags.includes('wikidata-punkt-weit-weg')) return null;
  if (k.n >= RULES.welt.minSitelinks && r >= RULES.welt.minRadius && r <= RULES.welt.maxRadius) return 'welt';
  if (k.n >= RULES.spur.minSitelinks && r >= RULES.spur.minRadius && r <= RULES.spur.maxRadius) return 'spur';
  return null;
}

/** Kappt automatische Spurensuche-Vorschläge pro Land und Art (bekanntere zuerst). */
export function limitSpur(kandidaten, auswahl = {}, limits = SPUR_LIMITS) {
  const perCountry = new Map();
  const perType = new Map();
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  // Von Hand gewählte kommen immer dazu; die automatischen nach Bekanntheit, bis das Kontingent voll ist
  const auto = kandidaten.filter((k) => k.pool === 'spur' && auswahl[k.q]?.pool !== 'spur').sort((a, b) => b.n - a.n);
  for (const k of auto) {
    const cc = k.cc[0] ?? '?';
    const type = TYPE_GROUPS[k.art] ?? k.art;
    if ((perCountry.get(cc) ?? 0) >= limits.perCountry || (perType.get(type) ?? 0) >= limits.perType) {
      k.pool = null;
      k.flags.push('spur-kontingent');
      continue;
    }
    count(perCountry, cc);
    count(perType, type);
  }
}

/**
 * `ohneOrte`: nur kandidaten.json schreiben. `nurCache`: keine neuen Nominatim-Anfragen, fehlende Ortsangaben bleiben leer
 * (Land kommt dann aus der Länderliste) – zum schnellen Testen, während die Ortsangaben noch laden.
 */
async function stepListe({ ohneOrte = false, nurCache = false } = {}) {
  const { items } = await readJson(FILES.wikidata, { items: [] });
  const osm = await readJson(FILES.osm, {});
  const laender = await readJson(FILES.laender, {});
  const auswahl = await readJson(FILES.auswahl, {});
  const nomCache = await readJson(FILES.nominatim, {});
  if (!items.length || !Object.keys(osm).length) throw new Error('Erst „kandidaten“ und „umrisse“ ausführen.');

  const kandidaten = [];
  for (const it of eligible(items, auswahl)) {
    const pick = auswahl[it.q];
    const geoms = (osm[it.q] ?? []).filter((g) => g.wkt);
    const big = (osm[it.q] ?? []).some((g) => !g.wkt);
    const built = buildShape(it.coord, geoms);
    const { form, flags, osm: ids } = built;
    let shape = built.shape;
    // Nur als Punkt eingetragen (Gipfel, Statuen …): Kreis mit festem Radius, von Hand oder nach Art
    // "kreis": true in der Auswahl erzwingt den Kreis (z. B. wenn der OSM-Umriss ein ganzes Schutzgebiet ist),
    // "c": [lng, lat] verschiebt seinen Mittelpunkt.
    const pointRadius = pick?.radius ?? DEFAULT_POINT_RADIUS[typeFor(it.classes)];
    if (pointRadius && (pick?.kreis || !shape)) {
      const c = (pick?.c ?? built.point ?? it.coord).map((n) => Math.round(n * 1e6) / 1e6);
      shape = { c, r: pointRadius };
      flags.push('kreis');
    } else if (pick?.radius && shape) flags.push('radius-ignoriert');
    if (it.gone) flags.push('aufgeloest');
    if (big) flags.push('riesig');
    if (!it.de) flags.push('kein-deutscher-name');
    if (shape && shape.r < 12) flags.push('winzig');
    if (shape && shape.r > 3000) flags.push('sehr-gross');
    const k = {
      q: it.q,
      name: it.de ?? it.en,
      en: it.en,
      desc: it.desc,
      art: typeFor(it.classes),
      n: it.n,
      cc: it.cc,
      whs: it.whs,
      coord: it.coord,
      form,
      osm: ids,
      flags,
      shape,
    };
    k.vorschlag = autoPool(k);
    k.pool = pick?.pool ?? k.vorschlag;
    if (pick?.pool === 'raus') k.pool = null;
    if (pick?.name) k.name = pick.name;
    if (pick?.art) k.art = pick.art;
    kandidaten.push(k);
  }
  limitSpur(kandidaten, auswahl);
  await writeJson(FILES.kandidaten, { erstellt: new Date().toISOString(), kandidaten });
  const nameless = kandidaten.filter((k) => k.pool && k.shape && !k.name?.trim());
  if (nameless.length) console.log(`  ohne Namen übersprungen (in data/auswahl.json benennen): ${nameless.map((k) => k.q).join(', ')}`);
  const chosen = kandidaten.filter((k) => k.pool && k.shape && k.name?.trim());
  console.log(`${kandidaten.length} Kandidaten, davon im Spiel: ${chosen.length}`);
  if (ohneOrte) return;

  // Ortsangaben (nur für die gewählten Orte, Nominatim ist langsam)
  const missing = nurCache ? [] : chosen.filter((k) => !nomCache[k.q]);
  if (nurCache) console.log(`Nur Zwischenstand: ${chosen.filter((k) => !nomCache[k.q]).length} Orte ohne Ortsangaben`);
  if (missing.length) console.log(`Nominatim: ${missing.length} Ortsangaben zu holen (~${Math.ceil(missing.length * 1.2 / 60)} min)`);
  let done = 0;
  for (const k of missing) {
    await nominatim(nomCache, k.q, k.shape.c);
    if (++done % 25 === 0 || done === missing.length) {
      await writeJson(FILES.nominatim, nomCache);
      console.log(`  ${done} / ${missing.length}`);
    }
  }

  const orte = [];
  for (const k of chosen) {
    const parts = placeParts(nomCache[k.q]?.address ?? {});
    const cc = parts.cc ?? k.cc[0] ?? null;
    const kontinent = continentFor(cc, k.shape.c, laender);
    const pick = auswahl[k.q] ?? {};
    const land = parts.land ?? laender[cc]?.land ?? null;
    const wo = pick.wo ?? [parts.ort, land].filter(Boolean).join(', ');
    const ort = {
      id: k.q,
      name: k.name,
      art: k.art,
      pool: k.pool,
      n: k.n,
      wo,
      land,
      cc,
      kontinent,
      region: pick.region ?? parts.region,
      ort: pick.ort ?? parts.ort,
      beschreibung: k.desc,
      form: k.shape,
    };
    if (pick.tipp) ort.tipp = pick.tipp;
    if (k.pool === 'spur') ort.zonen = makeZones(k.q, k.shape.c);
    orte.push(ort);
  }

  // Stufen der Weltreise: das bekannteste, mittlere und schwierigste Drittel
  const welt = orte.filter((o) => o.pool === 'welt').sort((a, b) => b.n - a.n);
  welt.forEach((o, i) => (o.stufe = 1 + Math.min(2, Math.floor((i * 3) / welt.length))));

  orte.sort((a, b) => (a.pool === b.pool ? b.n - a.n : a.pool === 'welt' ? -1 : 1));
  await writeJson(FILES.orte, { v: 1, erstellt: new Date().toISOString().slice(0, 10), orte });
  const count = (p) => orte.filter((o) => o.pool === p).length;
  console.log(`data/orte.json: ${count('welt')} Weltreise, ${count('spur')} Spurensuche`);
  const noContinent = orte.filter((o) => !o.kontinent).map((o) => `${o.name} (${o.cc})`);
  if (noContinent.length) console.log(`  ohne Kontinent: ${noContinent.join(', ')}`);
  // Der Name ist das Rätsel: Er muss genau einen Ort meinen (test/orte.test.mjs prüft dasselbe).
  // Verglichen wird ohne Groß- und Kleinschreibung, aber mit Akzenten: „Pantheon“ und „Panthéon“ sind zwei Namen.
  const plain = (s) => s.normalize('NFC').toLowerCase().trim();
  const seen = new Map();
  const twins = [];
  for (const o of orte) {
    if (seen.has(plain(o.name))) twins.push(`${o.name} (${seen.get(plain(o.name))}, ${o.id})`);
    else seen.set(plain(o.name), o.id);
  }
  if (twins.length) console.log(`  WARNUNG – doppelte Namen, in data/auswahl.json eindeutig benennen: ${twins.join(', ')}`);
  const generic = orte.filter((o) => plain(o.name) === plain(o.art)).map((o) => `${o.name} (${o.id})`);
  if (generic.length) console.log(`  WARNUNG – Name ist nur die Gattung, Ort oder Land dazuschreiben: ${generic.join(', ')}`);
}

// ---------- Aufruf ----------

async function main() {
  const [step = 'alles', ...rest] = process.argv.slice(2);
  const fresh = rest.includes('--neu');
  const classesArg = rest.find((a) => a.startsWith('--klassen='));
  if (step === 'kandidaten') await stepKandidaten({ classes: classesArg ? classesArg.slice(10).split(',') : null });
  else if (step === 'umrisse') await stepUmrisse({ fresh });
  else if (step === 'extras') await stepExtras();
  else if (step === 'laender') await stepLaender();
  else if (step === 'liste') await stepListe({ ohneOrte: rest.includes('--ohne-orte'), nurCache: rest.includes('--nur-cache') });
  else if (step === 'alles') {
    if (fresh || !(await readJson(FILES.wikidata, null))) await stepKandidaten();
    else await stepExtras();
    await stepUmrisse({ fresh });
    if (fresh || !(await readJson(FILES.laender, null))) await stepLaender();
    await stepListe();
  } else throw new Error(`Unbekannter Schritt: ${step}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\nFEHLER: ${err.message}`);
    process.exit(1);
  });
}
