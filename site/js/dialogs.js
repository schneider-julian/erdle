// Dialoge: Spielanleitung, Statistik, Archiv.
import { addDays, dayNumber, formatDateDE } from './day.js';
import { formatPoints } from './geo.js';
import { SPUR_HIT_M, SPUR_TRIES, WELT_COUNT, WELT_MAX, WELT_RANKS, weltRankIndex } from './scoring.js';
import { spurStats, weltStats, weltTotal } from './stats.js';
import { $, fill, h, icon } from './ui.js';

export function setupDialogs() {
  for (const dlg of document.querySelectorAll('dialog.sheet')) {
    // Klick auf den abgedunkelten Hintergrund schließt
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }
}

function sheet(dlg, title, ...body) {
  return h(
    'div',
    { class: 'sheet-inner' },
    h(
      'div',
      { class: 'sheet-head' },
      h('h2', { class: 'sheet-title', id: `${dlg.id}-title` }, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Schließen', onclick: () => dlg.close() }, icon('close', 22))
    ),
    ...body
  );
}

function show(dlg) {
  if (!dlg.open) dlg.showModal();
}

// ---------- Spielanleitung ----------

export function openHelp() {
  const dlg = $('#dlg-help');
  const ranks = WELT_RANKS.map((r, i) =>
    h(
      'li',
      null,
      h('span', null, `${r.emoji} ${r.title}`),
      h('span', null, r.min === 0 ? `unter ${formatPoints(WELT_RANKS[i - 1].min)}` : `ab ${formatPoints(r.min)}`)
    )
  );
  dlg.replaceChildren(
    sheet(
      dlg,
      'So geht’s',
      h('p', null, 'Finde berühmte Orte auf dem Satelliten-Globus – ganz ohne Ortsnamen, Straßen oder Grenzen. Um Mitternacht gibt’s neue.'),
      h('h3', null, `🌍 Weltreise · ${WELT_COUNT} Orte, je 1 Versuch`),
      h(
        'p',
        null,
        'Dreh den Globus, zoom hinein und tippe dorthin, wo du den Ort vermutest. Liegt dein Tipp auf dem Bauwerk, gibt’s die vollen 5.000 Punkte. Sonst zählt die Entfernung: Jedes Mal zehnmal näher bringt gleich viel mehr. Die richtige Stadt ist also schon viel wert.'
      ),
      h('ol', { class: 'rank-list' }, ...ranks),
      h('h3', null, `🔎 Spurensuche · 1 Ort, ${SPUR_TRIES} Versuche`),
      h(
        'p',
        null,
        `Ein kniffligerer Ort. Gefunden hast du ihn, wenn dein Tipp höchstens ${SPUR_HIT_M} m danebenliegt. Nach jedem Fehlversuch erfährst du, wie weit und in welche Richtung du danebenlagst, das Suchgebiet (orange) wird kleiner und es gibt einen Tipp: Kontinent, Land, Region, Ort. Mit „Tipp holen“ bekommst du ihn auch ohne zu raten – das kostet aber einen Versuch.`
      ),
      h('h3', null, 'Steuerung'),
      h(
        'ul',
        { class: 'help-list' },
        h('li', null, 'Ziehen dreht den Globus, Mausrad oder zwei Finger zoomen.'),
        h('li', null, 'Tippen setzt die Markierung, „Hier ist es!“ bestätigt.'),
        h('li', null, 'Mit der Tastatur: Pfeiltasten verschieben, + und − zoomen, Enter markiert die Mitte.')
      ),
      h('h3', null, 'Quellen'),
      h(
        'p',
        { class: 'small' },
        'Satellitenbilder: Esri World Imagery (Esri, Vantor, Earthstar Geographics und die GIS User Community). Orte: Wikidata. Umrisse: © OpenStreetMap-Mitwirkende (ODbL). Ortsangaben: Nominatim.'
      ),
      h(
        'p',
        { class: 'small legal-links' },
        h('a', { href: 'impressum.html' }, 'Impressum'),
        ' · ',
        h('a', { href: 'datenschutz.html' }, 'Datenschutz')
      ),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Los geht’s'))
    )
  );
  show(dlg);
}

// ---------- Statistik ----------

function statBox(value, label) {
  return h('div', null, h('div', { class: 'stat-num' }, value), h('div', { class: 'stat-label' }, label));
}

function distRows(labels, counts, todayIndex, wide = false) {
  const max = Math.max(1, ...counts);
  return h(
    'div',
    { class: `dist${wide ? ' dist--wide' : ''}` },
    ...labels.map((label, i) =>
      h(
        'div',
        { class: 'dist-row' },
        h('span', null, label),
        h(
          'span',
          {
            class: `dist-bar${i === todayIndex ? ' dist-bar--today' : ''}`,
            style: { '--w': Math.max(7, Math.round((counts[i] / max) * 100)) },
          },
          counts[i]
        )
      )
    )
  );
}

function weltView(store, today) {
  const s = weltStats(store, today);
  const t = store.welt[today];
  const todayIndex = t?.live && t.done ? weltRankIndex(weltTotal(t)) : -1;
  return [
    h(
      'div',
      { class: 'stat-grid' },
      statBox(s.played, 'Gespielt'),
      statBox(s.avg == null ? '–' : formatPoints(s.avg), 'Ø Punkte'),
      statBox(s.bestTotal == null ? '–' : formatPoints(s.bestTotal), 'Bestwert'),
      statBox(s.current, 'Serie')
    ),
    h('h3', null, 'Deine Ränge'),
    distRows(
      WELT_RANKS.map((r) => `${r.emoji} ${r.title}`),
      s.dist,
      todayIndex,
      true
    ),
    s.played ? null : h('p', { class: 'empty-note' }, 'Noch keine Weltreise gemacht – auf geht’s!'),
  ];
}

function spurView(store, today) {
  const s = spurStats(store, today);
  const t = store.spur[today];
  const todayIndex = t?.live && t.done ? (t.won ? t.g.length - 1 : SPUR_TRIES) : -1;
  const labels = [...Array.from({ length: SPUR_TRIES }, (_, i) => String(i + 1)), '✗'];
  return [
    h(
      'div',
      { class: 'stat-grid' },
      statBox(s.played, 'Gespielt'),
      statBox(`${s.winPct}%`, 'Gefunden'),
      statBox(s.current, 'Serie'),
      statBox(s.best, 'Beste Serie')
    ),
    h('h3', null, 'Versuche bis zum Fund'),
    distRows(labels, s.dist, todayIndex),
    s.played ? null : h('p', { class: 'empty-note' }, 'Noch keine Spurensuche gespielt – auf geht’s!'),
  ];
}

export function openStats({ store, today, mode }) {
  const dlg = $('#dlg-stats');
  const modes = ['welt', 'spur'];
  let current = mode === 'spur' ? 'spur' : 'welt';
  const body = h('div');
  const buttons = modes.map((m) =>
    h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(m === current),
        onclick: () => {
          current = m;
          buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i] === m)));
          render();
        },
      },
      m === 'welt' ? 'Weltreise' : 'Spurensuche'
    )
  );
  const render = () => fill(body, ...(current === 'spur' ? spurView(store, today) : weltView(store, today)));
  dlg.replaceChildren(sheet(dlg, 'Statistik', h('div', { class: 'seg', role: 'group', 'aria-label': 'Modus' }, ...buttons), body));
  render();
  show(dlg);
}

// ---------- Archiv ----------

export function openArchive({ launch, last, today, store, onPick }) {
  const dlg = $('#dlg-archive');
  const end = last < today ? last : today;
  const rows = [];
  for (let d = end; d >= launch; d = addDays(d, -1)) {
    const w = store.welt[d];
    const s = store.spur[d];
    const wLabel = w?.done ? `🌍 ${formatPoints(weltTotal(w))}` : w?.g?.length ? `▶ ${w.g.length}/${WELT_COUNT}` : 'Weltreise';
    const sLabel = s?.done
      ? s.won
        ? `🔎 ${s.g.length}/${SPUR_TRIES}`
        : `🔎 X/${SPUR_TRIES}`
      : s?.g?.length
        ? `▶ ${s.g.length}/${SPUR_TRIES}`
        : 'Spurensuche';
    // Vorlesetext ohne Emojis (Screenreader lesen 🌍 und ▶ sonst als Bildbeschreibung vor)
    const wSpoken = w?.done
      ? `${formatPoints(weltTotal(w))} Punkte`
      : w?.g?.length
        ? `angefangen, ${w.g.length} von ${WELT_COUNT} Orten`
        : 'noch nicht gespielt';
    const sSpoken = s?.done
      ? s.won
        ? `gefunden im ${s.g.length}. Versuch`
        : 'nicht gefunden'
      : s?.g?.length
        ? `angefangen, ${s.g.length} von ${SPUR_TRIES} Versuchen`
        : 'noch nicht gespielt';
    const pick = (mode) => () => {
      dlg.close();
      onPick(d, mode);
    };
    rows.push(
      h(
        'li',
        { class: 'arch-item' },
        h('div', { class: 'arch-date' }, h('strong', null, `#${dayNumber(launch, d)}${d === today ? ' · heute' : ''}`), formatDateDE(d)),
        h(
          'button',
          {
            class: `arch-btn${w?.done ? ' arch-btn--done' : ''}`,
            type: 'button',
            'aria-label': `Weltreise vom ${formatDateDE(d)}: ${wSpoken}`,
            onclick: pick('welt'),
          },
          wLabel
        ),
        h(
          'button',
          {
            class: `arch-btn${s?.done ? (s.won ? ' arch-btn--done' : ' arch-btn--lost') : ''}`,
            type: 'button',
            'aria-label': `Spurensuche vom ${formatDateDE(d)}: ${sSpoken}`,
            onclick: pick('spur'),
          },
          sLabel
        )
      )
    );
  }
  dlg.replaceChildren(
    sheet(
      dlg,
      'Archiv',
      h('p', { class: 'small' }, `Verpasste Tage nachspielen. Archiv-Runden zählen nicht zur Statistik. Höchstens ${formatPoints(WELT_MAX)} Punkte pro Weltreise.`),
      h('ul', { class: 'arch-list' }, ...rows)
    )
  );
  show(dlg);
}
