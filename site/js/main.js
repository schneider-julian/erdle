// Erdle – Einstieg: Tagesrätsel laden, zwischen Weltreise und Spurensuche schalten, Archiv und Statistik.
import { decodeSecret, secretSalt } from './codec.js';
import { dayNumber, formatDateDE, isValidISODate, localISODate } from './day.js';
import { openArchive, openHelp, openStats, setupDialogs } from './dialogs.js';
import { createGlobe, globeZoom } from './map.js';
import { mountSpur } from './spur.js';
import { loadStore, saveStore } from './storage.js';
import { $, fill, h, markNewDay, tickCountdowns, toast } from './ui.js';
import { mountWelt } from './welt.js';

const params = new URLSearchParams(location.search);
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const DEBUG = params.has('debug');
const HOME_CENTER = [12, 28];

const store = loadStore();
const app = {
  index: null, // { launch, last }
  today: null,
  date: null,
  mode: store.prefs.mode,
  days: new Map(),
  current: null, // laufender Modus: { pick, wantsHome }
  seq: 0,
  newDayNotified: false,
  debugDate: null,
};

const panel = $('#panel'); // Glas-Karte unten: Modus-Umschalter und Inhalt
const card = $('#card'); // Inhalt, den Weltreise und Spurensuche füllen
const topbar = $('#topbar');
const banner = $('#archive-banner');
const notice = $('#imagery-notice');

// ---------- Globus und Layout ----------

/** Bereich, den Kopfzeile, Archiv-Hinweis und Karte verdecken: Der Globus soll in der freien Mitte stehen. */
function mapPadding() {
  const topEl = banner.hidden ? topbar : banner;
  const top = topEl.getBoundingClientRect().bottom + 8;
  const bottom = innerHeight - panel.getBoundingClientRect().top + 8;
  return { top, bottom, left: 16, right: 16 };
}

function homeView() {
  const padding = mapPadding();
  const zoom = globeZoom(innerWidth - padding.left - padding.right, innerHeight - padding.top - padding.bottom, HOME_CENTER[1]);
  return { center: HOME_CENTER, zoom, padding };
}

/** Hinweis oben, solange keine Satellitenbilder ankommen (Kontingent leer, Schlüssel abgelaufen, offline). */
function imageryNotice(ok) {
  notice.hidden = ok;
  if (ok) return;
  $('#imagery-notice-text').textContent = navigator.onLine
    ? 'Die Satellitenbilder laden gerade nicht. Versuch es bitte später nochmal.'
    : 'Keine Internetverbindung – ohne sie kommen keine Satellitenbilder.';
}

const start = homeView();
const globe = createGlobe($('#map'), {
  center: start.center,
  zoom: start.zoom,
  onPick: (lngLat) => app.current?.pick(lngLat),
  onImagery: imageryNotice,
});
globe.map.setPadding(start.padding);

// Solange niemand den Globus bewegt hat, passt er sich der Fenstergröße an (z. B. Handy drehen).
let atHome = true;
let homing = false;
globe.map.on('movestart', () => {
  if (!homing) atHome = false;
});

function goHome() {
  const view = homeView();
  homing = true;
  globe.map.setPadding(view.padding);
  globe.map.jumpTo(view);
  homing = false;
  atHome = true;
}

// setPadding springt sofort (jumpTo) und würde eine laufende Kamerafahrt abbrechen – dann erst danach anpassen.
let fitPending = false;
function fitLayout() {
  if (globe.map.isMoving()) {
    if (!fitPending) {
      fitPending = true;
      globe.map.once('moveend', () => {
        fitPending = false;
        fitLayout();
      });
    }
    return;
  }
  if (atHome && app.current?.wantsHome()) goHome();
  else globe.map.setPadding(mapPadding());
}

new ResizeObserver(fitLayout).observe(panel);
addEventListener('resize', fitLayout);

// Die Karte unten sitzt über der Quellenangabe (CSS --credits-h). Die ist am Handy 2–3 Zeilen hoch, je nach Breite.
const credits = $('.credits');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--credits-h', `${Math.ceil(credits.getBoundingClientRect().height)}px`);
  fitLayout(); // die Karte rückt dabei nur, ihre Größe bleibt: Das meldet der Beobachter oben nicht
}).observe(credits);

globe.map.on('error', (event) => {
  // Fehler der Satellitenbilder behandelt map.js: fehlende Kacheln sind normal, kaputte Tokens werden ersetzt.
  if (event.sourceId === 'imagery') return;
  console.warn('[Erdle] Kartenfehler:', event.error?.message ?? event);
});

// ---------- Daten ----------

async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

function openPlace(p, date) {
  return { id: p.id, name: p.name, art: p.art, ...decodeSecret(p.x, secretSalt(date, p.id)) };
}

async function loadDay(date) {
  if (!app.days.has(date)) {
    const json = await fetchJSON(`data/days/${date}.json`);
    app.days.set(date, {
      date: json.date,
      welt: json.welt.map((p) => openPlace(p, json.date)),
      spur: openPlace(json.spur, json.date),
    });
  }
  return app.days.get(date);
}

// ---------- Ansicht ----------

function setTabs(mode) {
  for (const tab of document.querySelectorAll('.mode')) {
    tab.setAttribute('aria-selected', String(tab.dataset.mode === mode));
  }
}

function updateBadges() {
  for (const mode of ['welt', 'spur']) {
    $(`#tab-${mode} .mode-badge`).textContent = store[mode][app.date]?.done ? '✓' : '';
  }
}

function renderMessage(title, text, ...extra) {
  globe.reset();
  app.current = null;
  fill(card, h('div', { class: 'message' }, h('h1', { class: 'target' }, title), h('p', { class: 'hint' }, text), ...extra));
  goHome();
}

async function show(date, mode) {
  const seq = ++app.seq;
  app.date = date;
  app.mode = mode;
  store.prefs.mode = mode;
  saveStore(store);
  setTabs(mode);
  updateBadges();

  const isToday = date === app.today;
  banner.hidden = isToday;
  if (!isToday) {
    $('#archive-banner-text').textContent = `Archiv · #${dayNumber(app.index.launch, date)} vom ${formatDateDE(date, { weekday: false })}`;
  }

  if (date < app.index.launch) {
    renderMessage('Noch etwas Geduld!', `Erdle startet am ${formatDateDE(app.index.launch, { weekday: 'long' })}.`);
    return;
  }
  if (date > app.index.last) {
    renderMessage(
      'Heute noch keine Orte',
      'Die Orte für heute sind noch nicht da. Schau bald wieder vorbei – oder spiel inzwischen im Archiv.',
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ghost', type: 'button', onclick: openArchiveDialog }, 'Zum Archiv'))
    );
    return;
  }

  let day;
  try {
    day = await loadDay(date);
  } catch (err) {
    console.warn('[Erdle]', err);
    if (seq === app.seq) renderMessage('Orte nicht lesbar', 'Die Spieldaten konnten nicht geladen werden. Bitte später nochmal probieren.');
    return;
  }
  if (seq !== app.seq) return; // inzwischen wurde etwas anderes gewählt

  const ctx = {
    card,
    globe,
    day,
    date,
    number: dayNumber(app.index.launch, date),
    dateLabel: formatDateDE(date, { year: false }),
    isToday,
    store,
    save: () => saveStore(store),
    padding: mapPadding,
    goHome,
    switchMode: (m) => show(date, m),
    onFinish: updateBadges,
    isDone: (m) => Boolean(store[m][date]?.done),
  };
  app.current = (mode === 'spur' ? mountSpur : mountWelt)(ctx);
}

function openArchiveDialog() {
  if (!app.index) return;
  openArchive({ launch: app.index.launch, last: app.index.last, today: app.today, store, onPick: (d, m) => show(d, m) });
}

function tick() {
  tickCountdowns();
  if (!app.debugDate && !app.newDayNotified && app.today && localISODate() !== app.today) {
    app.newDayNotified = true;
    markNewDay();
    toast('Neue Orte sind da – Seite neu laden!', 6000);
  }
}

// ---------- Debug ----------

function accessLabel({ kind, endTime }) {
  if (kind === 'session') {
    return `Sitzung bis ${new Date(endTime).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (kind === 'none') return 'keiner (Schlüssel fehlt)';
  return kind === 'key' ? 'Schlüssel (pro Kachel)' : 'offen (nur lokal)';
}

function setupDebug() {
  const el = $('#debug');
  el.hidden = false;
  const render = () => {
    el.textContent =
      `Zoom ${globe.map.getZoom().toFixed(1)}\nKacheln ${globe.stats.total} (eindeutig ${globe.stats.unique})\n` +
      `Ohne Bild ${globe.stats.missing}\nZugang ${accessLabel(globe.imagery())}`;
  };
  globe.map.on('move', render);
  setInterval(render, 500);
  window.erdle = { map: globe.map, globe, stats: globe.stats, imagery: globe.imagery, app, store };
}

// ---------- Start ----------

async function boot() {
  setupDialogs();
  $('#btn-help').addEventListener('click', openHelp);
  $('#btn-stats').addEventListener('click', () => openStats({ store, today: app.today, mode: app.mode }));
  $('#btn-archive').addEventListener('click', openArchiveDialog);
  $('#btn-back-today').addEventListener('click', () => show(app.today, app.mode));
  $('#btn-reload').addEventListener('click', () => location.reload()); // Spielstand ist nach jedem Tipp gespeichert
  for (const tab of document.querySelectorAll('.mode')) {
    tab.addEventListener('click', () => {
      if (app.index && (tab.dataset.mode !== app.mode || !app.current)) show(app.date, tab.dataset.mode);
    });
  }
  if (DEBUG) setupDebug();

  // ?datum=JJJJ-MM-TT – nur lokal, zum Testen
  const d = params.get('datum');
  app.debugDate = IS_LOCAL && d && isValidISODate(d) ? d : null;
  app.today = app.debugDate ?? localISODate();
  app.date = app.today;
  if (app.debugDate) document.body.append(h('div', { class: 'debug-badge' }, `DATUM ${app.debugDate}`));

  await globe.ready;
  try {
    app.index = await fetchJSON('data/index.json');
  } catch {
    renderMessage('Orte nicht lesbar', 'Die Spieldaten konnten nicht geladen werden. Bitte später nochmal probieren.');
    return;
  }
  const mode = params.get('modus') === 'spur' ? 'spur' : params.get('modus') === 'welt' ? 'welt' : app.mode;
  await show(app.today, mode);

  if (!store.prefs.helpSeen) {
    store.prefs.helpSeen = true;
    saveStore(store);
    openHelp();
  }

  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
}

boot();
