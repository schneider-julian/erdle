// Der Satelliten-Globus: MapLibre mit Esri-Bildern, ohne Ortsnamen, Grenzen oder Straßen.
import { MapLibreMap, Marker } from '../vendor/maplibre-gl/maplibre-gl.mjs';
import { circle, destination, distance, greatCircle, normalizeLng } from './geo.js';
import { shapeBounds } from './shape.js';
import { MIN_REMAINING_MS, SESSION_ZOOM, forgetSession, initialAccess, playAccess } from './imagery.js';

// Die Pflichtangaben für Esri („Powered by Esri“ und die Bildquellen aus dem copyrightText des Dienstes)
// stehen als eigene Fußzeile in index.html. MapLibres Attributions-Knopf würde am Handy die Karte überdecken.
const ESRI_SOURCES = 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community';
const EMPTY = { type: 'FeatureCollection', features: [] };
const GOAL_COLOR = '#3ddc97';
const ZONE_COLOR = '#ffb547';

/**
 * Fehlende Kachel (keine scharfen Bilder in der Gegend)? Mit Schlüssel übergeht MapLibre Esris 404 still.
 * Nur der offene Dienst schickt die 404 ohne CORS-Header, MapLibre meldet sie dann mit Status 0.
 */
export function isMissingTile(event) {
  return event.sourceId === 'imagery' && Boolean(event.tile) && [0, 404].includes(event.error?.status);
}

/**
 * Zoomstufe, bei der der ganze Globus in den sichtbaren Bereich passt.
 * MapLibre zeichnet den Globus mit dem Radius worldSize / 2π / cos(Breite), worldSize = 512 · 2^zoom.
 */
export function globeZoom(width, height, centerLat = 0, fill = 0.9) {
  const diameter = Math.max(160, Math.min(width, height) * fill);
  return Math.log2((diameter * Math.PI * Math.cos((centerLat * Math.PI) / 180)) / 512);
}

/** Zoomstufe, bei der ein Gebiet mit `meters` Durchmesser etwa `px` Pixel breit ist. */
function zoomForMeters(meters, lat, px) {
  return Math.log2((40_075_016.7 * Math.cos((lat * Math.PI) / 180) * px) / (512 * meters));
}

function pinElement() {
  const el = document.createElement('div');
  el.className = 'pin';
  el.innerHTML =
    '<svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true">' +
    '<path d="M14 37s12-13.5 12-23a12 12 0 0 0-24 0c0 9.5 12 23 12 23Z"/><circle cx="14" cy="14" r="4.5"/></svg>';
  return el;
}

function goalElement() {
  const el = document.createElement('div');
  el.className = 'goal';
  return el;
}

function missElement(n) {
  const el = document.createElement('div');
  el.className = 'miss';
  el.textContent = String(n);
  return el;
}

/** GeoJSON-Features eines Umrisses: Flächen, Linien – oder ein Kreis, wenn es keinen Umriss gibt. */
export function shapeFeatures(shape) {
  const out = [];
  for (const ring of shape.a ?? []) {
    const closed = ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring : [...ring, ring[0]];
    out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [closed] } });
  }
  for (const line of shape.l ?? []) {
    out.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
  }
  if (out.length === 0) {
    out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(shape.c, shape.r)] } });
  }
  return out;
}

/** Mittelpunkt mehrerer Punkte auf der Kugel. */
function sphericalMean(points) {
  let [x, y, z] = [0, 0, 0];
  for (const [lng, lat] of points) {
    const φ = (lat * Math.PI) / 180;
    const λ = (lng * Math.PI) / 180;
    x += Math.cos(φ) * Math.cos(λ);
    y += Math.cos(φ) * Math.sin(λ);
    z += Math.sin(φ);
  }
  return [(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
}

/** So viele Kacheln hintereinander ohne Bild, und danach noch so lange keines: Dann gibt es einen Hinweis. */
const OUTAGE_FAILS = 8;
const OUTAGE_WAIT_MS = 4000;

/**
 * Erzeugt den Globus.
 * @param {HTMLElement} container
 * @param {{
 *   center: [number, number],
 *   zoom: number,
 *   onPick: (lngLat: [number, number]) => void,
 *   onImagery?: (ok: boolean) => void,
 * }} options `onImagery(false)`, wenn keine Satellitenbilder mehr ankommen, `onImagery(true)`, sobald wieder welche da sind.
 */
export function createGlobe(container, { center, zoom, onPick, onImagery = () => {} }) {
  // Zählt Kachel-Anfragen. `unique` ist die bessere Schätzung für die Abrechnung,
  // weil Esri die Kacheln einen Tag lang cachen lässt und Wiederholungen aus dem Browser-Cache kommen.
  const stats = { total: 0, unique: 0, missing: 0 };
  const seen = new Set();
  // Online ohne Schlüssel (Secret fehlt beim Veröffentlichen) gibt es keine Bilder: Globus ohne Bild plus Hinweis,
  // statt dass die ganze Seite beim Laden hängen bleibt.
  let imagery;
  try {
    imagery = initialAccess();
  } catch (error) {
    console.warn('[Erdle]', error.message);
    imagery = { kind: 'none', tiles: [] };
  }
  const hasImagery = imagery.kind !== 'none';

  const map = new MapLibreMap({
    container,
    center,
    zoom,
    // Unter 0: Bei einem Blick auf die Pole braucht der ganze Globus Zoom < 0 (MapLibre skaliert mit 1/cos(Breite)).
    // Mit 0 als Untergrenze würde MapLibre die Kamera beim nächsten jumpTo auf den Äquator zurückschieben.
    minZoom: -2,
    maxZoom: 19,
    maxPitch: 0,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
    transformRequest(url, type) {
      if (type === 'Tile') {
        stats.total += 1;
        const tile = url.replace(/[?&]token=[^&]*/, ''); // Wechsel Schlüssel → Sitzung macht keine neue Kachel
        if (!seen.has(tile)) {
          seen.add(tile);
          stats.unique += 1;
        }
      }
      return undefined;
    },
    style: {
      version: 8,
      projection: { type: 'globe' },
      sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] },
      sources: {
        ...(hasImagery && {
          imagery: { type: 'raster', tiles: imagery.tiles, tileSize: 256, maxzoom: 19, attribution: ESRI_SOURCES },
        }),
        zone: { type: 'geojson', data: EMPTY },
        target: { type: 'geojson', data: EMPTY },
        route: { type: 'geojson', data: EMPTY },
      },
      layers: [
        ...(hasImagery ? [{ id: 'imagery', type: 'raster', source: 'imagery', paint: { 'raster-fade-duration': 120 } }] : []),
        { id: 'zone-fill', type: 'fill', source: 'zone', paint: { 'fill-color': ZONE_COLOR, 'fill-opacity': 0.1 } },
        {
          id: 'zone-line',
          type: 'line',
          source: 'zone',
          paint: { 'line-color': ZONE_COLOR, 'line-width': 2.5, 'line-opacity': 0.95 },
        },
        {
          id: 'target-fill',
          type: 'fill',
          source: 'target',
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': GOAL_COLOR, 'fill-opacity': 0.28 },
        },
        {
          id: 'target-line',
          type: 'line',
          source: 'target',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': GOAL_COLOR,
            'line-width': ['case', ['==', ['geometry-type'], 'LineString'], 6, 2.5],
          },
        },
        {
          id: 'route',
          type: 'line',
          source: 'route',
          layout: { 'line-cap': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 2.5, 'line-dasharray': [0.1, 2] },
        },
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // --- Bilderzugang: Schlüssel oder Sitzung, siehe imagery.js ---

  function useImagery(next) {
    if (!next) return;
    if (next.error) console.warn('[Erdle]', next.error, '– weiter mit Abrechnung pro Kachel.');
    const changed = next.tiles[0] !== imagery.tiles[0];
    imagery = next;
    if (changed) {
      const source = map.getSource('imagery');
      if (source) source.setTiles(next.tiles);
      else map.once('load', () => map.getSource('imagery').setTiles(next.tiles));
    }
    planRenewal();
  }

  let sessionTried = false;
  let pending = null;
  /** Holt eine Sitzung. `renew`: auch wenn schon eine läuft oder ein Versuch scheiterte. */
  function upgrade(renew = false) {
    if (!['key', 'session'].includes(imagery.kind) || pending) return;
    if (!renew && (sessionTried || imagery.kind === 'session')) return;
    sessionTried = true;
    pending = playAccess()
      .then(useImagery)
      .finally(() => (pending = null));
  }

  map.on('zoom', () => {
    if (map.getZoom() >= SESSION_ZOOM) upgrade();
  });

  // Rechtzeitig vor Ablauf eine neue Sitzung holen. playAccess nimmt die alte dann nicht mehr, sie läuft zu kurz.
  let renewTimer = 0;
  function planRenewal() {
    clearTimeout(renewTimer);
    if (imagery.kind !== 'session') return;
    const delay = imagery.endTime - Date.now() - MIN_REMAINING_MS + 60_000;
    renewTimer = setTimeout(() => upgrade(true), Math.max(0, delay));
  }
  planRenewal();

  // Im Hintergrund (Tab versteckt, Handy gesperrt) laufen Timer verspätet: beim Zurückkommen nachsehen.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && imagery.kind === 'session' && imagery.endTime - Date.now() < MIN_REMAINING_MS) upgrade(true);
  });

  // Kommen gar keine Bilder mehr (Kontingent leer, Schlüssel abgelaufen, keine Verbindung), sagt onImagery Bescheid.
  // Einzelne Fehler sind normal, etwa ein abgelaufenes Token, das gleich ersetzt wird. Darum erst nach mehreren
  // gescheiterten Kacheln hintereinander und ein paar Sekunden ohne ein einziges Bild.
  let failStreak = 0;
  let outage = false;
  let outageTimer = 0;
  function setOutage(next) {
    if (next === outage) return;
    outage = next;
    onImagery(!next);
  }
  function tileFailed() {
    failStreak += 1;
    if (failStreak === OUTAGE_FAILS) outageTimer = setTimeout(() => setOutage(true), OUTAGE_WAIT_MS);
  }
  map.on('sourcedata', (event) => {
    if (event.sourceId !== 'imagery' || event.tile?.state !== 'loaded') return;
    failStreak = 0;
    clearTimeout(outageTimer);
    setOutage(false);
  });
  if (!hasImagery) map.once('load', () => setOutage(true));

  // Bei ungültigem oder abgelaufenem Token schickt Esri HTTP 200 mit JSON statt Bild. MapLibre meldet dann einen
  // Bildfehler ohne Status. Darauf höchstens einmal pro Minute reagieren: Sitzung vergessen, neuen Zugang holen.
  let lastRescue = -Infinity;
  map.on('error', (event) => {
    if (event.sourceId !== 'imagery') return;
    if (imagery.kind === 'open') {
      if (isMissingTile(event)) stats.missing += 1;
      else if (event.tile) tileFailed();
      return;
    }
    if (event.tile) tileFailed();
    // Status 0 heißt mit Schlüssel: keine Verbindung (fehlende Kacheln kommen hier gar nicht als Fehler an).
    // Dagegen hilft kein neuer Zugang, und eine gültige Sitzung soll nicht verloren gehen.
    if (event.error?.status === 0) return;
    if (performance.now() - lastRescue < 60_000) return;
    lastRescue = performance.now();
    console.warn('[Erdle] Satellitenbild nicht lesbar, Token ungültig oder abgelaufen? Hole neuen Zugang.');
    if (imagery.kind === 'session') forgetSession();
    upgrade(true);
  });

  let pin = null;
  let goals = [];
  let misses = [];
  let targetFeatures = [];

  function setGuess(lngLat) {
    if (!pin) pin = new Marker({ element: pinElement(), anchor: 'bottom' }).setLngLat(lngLat).addTo(map);
    else pin.setLngLat(lngLat);
  }

  function clearGuess() {
    pin?.remove();
    pin = null;
  }

  map.on('click', (event) => onPick([normalizeLng(event.lngLat.lng), event.lngLat.lat]));
  // Tastatur: Pfeiltasten verschieben den Globus, Enter setzt die Markierung in die Mitte.
  map.getCanvas().addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const c = map.getCenter();
    onPick([normalizeLng(c.lng), c.lat]);
  });

  const setData = (id, data) => map.getSource(id)?.setData(data);
  const collection = (features) => ({ type: 'FeatureCollection', features });
  const routeFeature = (from, to) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: greatCircle(from, to, 128) },
  });

  /** Sichtbarer Bereich (ohne Kopfzeile und Karte) in Pixeln. */
  function visibleSize(padding) {
    const box = map.getContainer().getBoundingClientRect();
    return {
      width: Math.max(120, box.width - padding.left - padding.right),
      height: Math.max(120, box.height - padding.top - padding.bottom),
    };
  }

  // MapLibre-Eigenheit (Globus): Ab Zoom 12 zeichnet MapLibre flach (Mercator). Beginnt dort ein Flug, begrenzt es
  // das Ziel wie auf einer flachen Karte – ein Blick auf den ganzen Globus landet dann am Äquator und zu nah.
  // Deshalb aus der Nähe zuerst an Ort und Stelle auf Zoom 10 (sicher Globus) und erst dann zum Ziel fliegen.
  const FLAT_ZOOM = 11;
  let flight = 0; // jede neue Kamerafahrt zählt hoch; ein zweistufiger Flug bricht ab, wenn inzwischen etwas anderes kam

  function globeView(center, padding, duration = 1800) {
    const id = ++flight;
    const { width, height } = visibleSize(padding);
    const lat = Math.max(-85, Math.min(85, center[1]));
    const zoom = Math.max(map.getMinZoom(), globeZoom(width, height, lat));
    const target = { center: [normalizeLng(center[0]), lat], zoom, padding };
    if (map.getZoom() <= FLAT_ZOOM) {
      map.flyTo({ ...target, duration });
      return;
    }
    const step = FLAT_ZOOM - 1;
    const onward = () => {
      // Abgebrochen (andere Kamerafahrt, jemand zieht am Globus)? Dann nicht weiterfliegen.
      if (id !== flight || Math.abs(map.getZoom() - step) > 0.05) return;
      map.flyTo({ ...target, duration: Math.round(duration * 0.75) });
    };
    map.easeTo({ zoom: step, padding, duration: Math.round(duration * 0.45) });
    // Ohne Animation („Bewegung reduzieren“) ist easeTo sofort fertig. MapLibre wechselt aber erst beim Zeichnen
    // auf den Globus – deshalb das nächste Bild abwarten.
    if (map.isMoving()) map.once('moveend', onward);
    else map.once('render', onward);
  }

  /**
   * Kamera so, dass alle Punkte zu sehen sind – bei weit verstreuten Punkten der ganze Globus.
   * Ausschnitt selbst berechnet (statt fitBounds): Mitte der Punkte in die Mitte des freien Bereichs,
   * Zoom so, dass die Ausdehnung mit etwas Rand hineinpasst. flyTo bekommt die Ränder (Kopfzeile, Karte) mit.
   */
  function fitPoints(points, padding, { maxZoom = 17, duration = 1600 } = {}) {
    let spread = 0;
    for (const a of points) for (const b of points) spread = Math.max(spread, distance(a, b));
    if (spread > 2_500_000) return globeView(sphericalMean(points), padding, duration);
    flight++;
    const ref = points[0];
    const lngs = points.map(([lng]) => ref[0] + normalizeLng(lng - ref[0]));
    const lats = points.map(([, lat]) => lat);
    const [w, e, s, n] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
    const center = [normalizeLng((w + e) / 2), (s + n) / 2];
    const widthM = Math.max(60, distance([w, center[1]], [e, center[1]]));
    const heightM = Math.max(60, distance([center[0], s], [center[0], n]));
    const { width, height } = visibleSize(padding);
    const margin = 140; // Rand um die Punkte, damit Markierungen (die Nadel ist 38 px hoch) nicht am Rand kleben
    const zoom = Math.min(
      maxZoom,
      zoomForMeters(widthM, center[1], Math.max(60, width - margin)),
      zoomForMeters(heightM, center[1], Math.max(60, height - margin))
    );
    map.flyTo({ center, zoom, padding, duration });
  }

  function focusShape(shape, padding, { duration = 1400, with: extra = [] } = {}) {
    flight++;
    const [w, s, e, n] = shapeBounds(shape);
    const { width, height } = visibleSize(padding);
    // Das Bauwerk soll etwa ein Drittel des sichtbaren Bereichs füllen
    const meters = Math.max(shape.r * 2, 120) * 3;
    const zoom = Math.min(18, zoomForMeters(meters, shape.c[1], Math.min(width, height)));
    if (extra.length === 0) {
      map.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom, padding, duration });
    } else {
      fitPoints([[w, s], [e, n], ...extra], padding, { maxZoom: zoom, duration });
    }
  }

  return {
    map,
    stats,
    ready: new Promise((resolve) => map.once('load', resolve)),
    /** Aktueller Bilderzugang: `{ kind: 'session' | 'key' | 'open', endTime? }` */
    imagery: () => imagery,

    setGuess,
    clearGuess,
    focusShape,
    fitPoints,
    globeView,

    /** Markierung eines Fehlversuchs (Spurensuche) mit Nummer. */
    addMiss(lngLat, n) {
      misses.push(new Marker({ element: missElement(n) }).setLngLat(lngLat).addTo(map));
    },

    /** Eingrenzung der Spurensuche zeigen (null: keine). `fly`: Kamera auf die Zone. */
    showZone(zone, padding, { fly = false } = {}) {
      if (!zone) return setData('zone', EMPTY);
      const ring = circle(zone.c, zone.r, zone.r > 500_000 ? 180 : 96);
      setData('zone', collection([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]));
      if (fly) {
        if (zone.r > 1_200_000) globeView(zone.c, padding, 1600);
        else fitPoints([0, 90, 180, 270].map((b) => destination(zone.c, zone.r, b)), padding, { duration: 1600 });
      }
    },

    /** Umriss eines Ziels (grün) und ein pulsierender Punkt in der Mitte; mehrere Ziele sammeln sich an. */
    showTarget(shape) {
      targetFeatures = [...targetFeatures, ...shapeFeatures(shape)];
      setData('target', collection(targetFeatures));
      goals.push(new Marker({ element: goalElement() }).setLngLat(shape.c).addTo(map));
    },

    /** Gestrichelte Linien vom Tipp zum Ziel. */
    showRoutes(pairs) {
      setData('route', collection(pairs.map(([from, to]) => routeFeature(from, to))));
    },

    /** Kamera nach einem Tipp: nah ans Bauwerk, auf die Strecke oder zurück auf den Globus. */
    frameResult(guess, shape, meters, padding) {
      if (meters <= Math.max(500, shape.r * 4)) focusShape(shape, padding, { with: meters > 0 ? [guess] : [] });
      else if (meters < 2_500_000) fitPoints([guess, shape.c], padding);
      else globeView(sphericalMean([guess, shape.c]), padding);
    },

    /** Räumt alles ab und springt zurück auf den ganzen Globus. */
    reset(view) {
      clearGuess();
      for (const m of [...goals, ...misses]) m.remove();
      goals = [];
      misses = [];
      targetFeatures = [];
      setData('route', EMPTY);
      setData('target', EMPTY);
      setData('zone', EMPTY);
      if (view) {
        flight++;
        map.jumpTo(view);
      }
    },
  };
}
