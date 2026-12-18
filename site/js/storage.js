// Spielstände und Einstellungen im localStorage – mit Fallback im Speicher,
// falls localStorage gesperrt ist (privater Modus, Datenschutz-Einstellungen).
//
// Aufbau:
// { v: 1,
//   welt: { 'JJJJ-MM-TT': { g: [[lng, lat]…], d: [Meter…], p: [Punkte…], live, done } },
//   spur: { 'JJJJ-MM-TT': { g: [[lng, lat] | null…], d: [Meter | null…], live, done, won } },
//   prefs: { helpSeen, mode } }
// null in der Spurensuche = Tipp genommen statt geraten.
// live = am eigentlichen Spieltag begonnen (nur solche Spiele zählen zur Statistik).

const KEY = 'erdle:v1';
let memoryCopy = null;

const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

export function normalizeStore(raw) {
  const src = isObject(raw) ? raw : {};
  return {
    v: 1,
    welt: isObject(src.welt) ? src.welt : {},
    spur: isObject(src.spur) ? src.spur : {},
    prefs: {
      helpSeen: Boolean(src.prefs?.helpSeen),
      mode: src.prefs?.mode === 'spur' ? 'spur' : 'welt',
    },
  };
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeStore(JSON.parse(raw));
  } catch {
    /* gesperrt oder kaputt → frisch anfangen */
  }
  return normalizeStore(memoryCopy);
}

export function saveStore(store) {
  memoryCopy = store;
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* Spiel läuft trotzdem weiter, nur ohne Speichern */
  }
}
