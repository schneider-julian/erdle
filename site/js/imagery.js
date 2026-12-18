// Zugang zu Esris Satellitenbildern (World Imagery).
//
// Esri rechnet wahlweise pro Kachel ab (2 Mio. im Monat gratis) oder pro Sitzung (1.000 im Monat gratis, je bis zu
// 12 Stunden mit beliebig vielen Kacheln). Eine Sitzung lohnt sich nur für jemanden, der wirklich sucht: Der Globus
// beim Start kostet mit dem Schlüssel nur 10–40 Kacheln, eine Suche Hunderte bis Tausende. Darum:
//   1. Start mit einer noch laufenden, im Browser gespeicherten Sitzung, sonst mit dem Schlüssel (pro Kachel).
//   2. Sobald jemand hineinzoomt, eine Sitzung starten und speichern. Sie gilt bis zu 12 Stunden, auch nach Neuladen.
//   3. Klappt keine Sitzung (Kontingent leer, Netzfehler), bleibt es beim Schlüssel.
// Ohne Schlüssel gibt es nur lokal Esris offenen Dienst, zum Entwickeln.
import { ESRI_API_KEY } from './config.js';

const TILES = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OPEN_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SESSION_START = 'https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/sessions/start';
const STORAGE_KEY = 'erdle.esri-sitzung';

export const SESSION_SECONDS = 12 * 60 * 60;
/** Eine gespeicherte Sitzung wird nur übernommen, wenn sie noch mindestens so lange läuft. */
export const MIN_REMAINING_MS = 30 * 60 * 1000;
/** Ab dieser Zoomstufe wird gesucht statt geschaut: Dann lohnt sich eine Sitzung. */
export const SESSION_ZOOM = 4;

const IS_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname);

function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // z. B. bei gesperrten Cookies: dann eben bei jedem Besuch eine neue Sitzung
  }
}

// blankTile=false: Fehlende Kacheln kommen als 404 statt als graue „Map data not yet available“-Kachel (siehe README).
function tilesFor(token) {
  return [`${TILES}?blankTile=false&token=${encodeURIComponent(token)}`];
}

/** Eine gespeicherte Sitzung gilt nur für den Schlüssel, mit dem sie gestartet wurde. */
function keyId(apiKey) {
  return apiKey.slice(-12);
}

function sessionAccess(session) {
  return { kind: 'session', endTime: session.endTime, tiles: tilesFor(session.token) };
}

/** Gespeicherte Sitzung, falls sie zum Schlüssel passt und noch lange genug läuft. */
export function readSession(storage, apiKey, now) {
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    const usable =
      typeof saved?.token === 'string' &&
      Number.isFinite(saved.endTime) &&
      saved.keyId === keyId(apiKey) &&
      saved.endTime - now >= MIN_REMAINING_MS;
    return usable ? sessionAccess(saved) : null;
  } catch {
    return null; // kaputter Eintrag oder gesperrter Speicher: wie keine Sitzung
  }
}

export function forgetSession(storage = browserStorage()) {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // nichts zu tun
  }
}

/** Startet eine Sitzung bei Esri und speichert sie. Wirft, wenn Esri ablehnt. */
export async function startSession({ apiKey, storage, fetchImpl }) {
  const url = `${SESSION_START}?styleFamily=arcgis&durationSeconds=${SESSION_SECONDS}&token=${encodeURIComponent(apiKey)}`;
  const response = await fetchImpl(url);
  const body = await response.json().catch(() => ({}));
  // Esri meldet Fehler teils mit HTTP 200 und einem error-Objekt im JSON.
  if (!response.ok || body.error || typeof body.sessionToken !== 'string' || !Number.isFinite(body.endTime)) {
    throw new Error(`Esri lehnt die Sitzung ab: ${body.error?.message ?? `HTTP ${response.status}`}`);
  }
  const session = { token: body.sessionToken, endTime: body.endTime, keyId: keyId(apiKey) };
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Speicher voll oder gesperrt: Die Sitzung gilt dann nur für diesen Seitenaufruf.
  }
  return sessionAccess(session);
}

/** Zugang für den Start: laufende Sitzung, sonst der Schlüssel. Ohne Schlüssel nur lokal der offene Dienst. */
export function initialAccess({
  apiKey = ESRI_API_KEY,
  isLocal = IS_LOCAL,
  storage = browserStorage(),
  now = Date.now(),
} = {}) {
  if (!apiKey) {
    if (isLocal) return { kind: 'open', tiles: [`${OPEN_TILES}?blankTile=false`] };
    throw new Error('Kein Esri-API-Schlüssel in site/js/config.js eingetragen.');
  }
  return readSession(storage, apiKey, now) ?? { kind: 'key', tiles: tilesFor(apiKey) };
}

/**
 * Zugang fürs Suchen: laufende Sitzung oder eine neue. Lehnt Esri ab, bleibt es beim Schlüssel,
 * der Grund steht dann in `error`. Ohne Schlüssel `null` (offener Dienst, keine Sitzungen).
 */
export async function playAccess({
  apiKey = ESRI_API_KEY,
  storage = browserStorage(),
  fetchImpl = globalThis.fetch,
  now = Date.now(),
} = {}) {
  if (!apiKey) return null;
  const saved = readSession(storage, apiKey, now);
  if (saved) return saved;
  try {
    return await startSession({ apiKey, storage, fetchImpl });
  } catch (error) {
    return { kind: 'key', tiles: tilesFor(apiKey), error: error.message };
  }
}
