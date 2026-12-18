// Weltreise: drei Orte, je ein Versuch, Punkte nach Nähe (bekannt → schwierig).
import { MAX_POINTS, formatDistance, formatPoints, score } from './geo.js';
import { WELT_COUNT, WELT_MAX, isHit, weltEmoji, weltRank } from './scoring.js';
import { buildWeltShare, pageUrl, shareText } from './share.js';
import { distanceToShape } from './shape.js';
import { countUp, countdownEl, fill, h, icon, meter, toast } from './ui.js';

const round6 = (n) => Math.round(n * 1e6) / 1e6;

function pipClass(points) {
  if (points >= MAX_POINTS) return 'pip--hit';
  if (points >= 4000) return 'pip--good';
  if (points >= 2000) return 'pip--mid';
  return 'pip--bad';
}

/**
 * @param ctx { card, globe, day, date, number, dateLabel, isToday, store, save, padding, goHome,
 *              switchMode, onFinish, isDone }
 */
export function mountWelt(ctx) {
  const { card, globe, day, date, store } = ctx;
  const places = day.welt;
  let entry = store.welt[date] ?? null;
  let index = entry ? Math.min(entry.g.length, WELT_COUNT) : 0;
  let phase = 'searching'; // searching → placed → resolved; am Ende summary
  let guess = null;

  const ensureEntry = () => (entry ??= store.welt[date] = { g: [], d: [], p: [], live: ctx.isToday, done: false });

  function pips() {
    return h(
      'div',
      { class: 'pips', role: 'img', 'aria-label': `Ort ${Math.min(index + 1, WELT_COUNT)} von ${WELT_COUNT}` },
      places.map((_, i) => {
        const p = entry?.p[i];
        const cls = p != null ? pipClass(p) : i === index && phase !== 'summary' ? 'pip--now' : '';
        return h('span', { class: `pip ${cls}` });
      })
    );
  }

  const head = (label, right = pips()) => h('div', { class: 'card-head' }, h('p', { class: 'eyebrow' }, label), right);

  function renderSearching() {
    const p = places[index];
    fill(
      card,
      head(`Ort ${index + 1} von ${WELT_COUNT}`),
      h('h1', { class: 'target' }, p.name),
      h('p', { class: 'sub' }, p.art),
      h(
        'p',
        { class: 'hint' },
        phase === 'placed' ? 'Passt das? Sonst tipp einfach woanders hin.' : 'Dreh den Globus, zoom hinein und tippe auf die Stelle.'
      ),
      h('button', { class: 'btn', type: 'button', id: 'action', disabled: phase !== 'placed', onclick: resolve }, 'Hier ist es!')
    );
  }

  function startRound() {
    phase = 'searching';
    guess = null;
    globe.reset();
    renderSearching();
    ctx.goHome(); // erst jetzt messen: Die Karte ist wieder klein, der Globus bekommt den vollen Platz
  }

  function pick(lngLat) {
    if (phase !== 'searching' && phase !== 'placed') return;
    guess = lngLat.map(round6);
    globe.setGuess(guess);
    if (phase === 'searching') {
      phase = 'placed';
      renderSearching();
      card.querySelector('#action')?.focus({ preventScroll: true });
    }
  }

  function renderResolved(i, animate) {
    const p = places[i];
    const meters = entry.d[i];
    const points = entry.p[i];
    const hit = isHit(meters);
    const last = i + 1 >= WELT_COUNT;
    const pts = h('strong', null, formatPoints(points));
    fill(
      card,
      head('Gesucht'),
      h('h1', { class: 'target' }, p.name),
      h('p', { class: 'where' }, p.wo),
      h(
        'div',
        { class: 'result' },
        h('p', { class: `verdict${hit ? ' hit' : ''}` }, hit ? 'Treffer!' : `${formatDistance(meters)} daneben`),
        h('p', { class: 'score' }, pts, ' von 5.000 Punkten'),
        meter(points / MAX_POINTS)
      ),
      h('button', { class: 'btn', type: 'button', id: 'action', onclick: next }, last ? 'Zum Ergebnis' : 'Nächster Ort')
    );
    if (animate) countUp(pts, points);
    card.querySelector('#action')?.focus({ preventScroll: true });
  }

  function resolve() {
    if (phase !== 'placed') return;
    const p = places[index];
    const meters = distanceToShape(guess, p.form);
    const points = score(meters);
    const e = ensureEntry();
    e.g[index] = guess;
    e.d[index] = Math.round(meters);
    e.p[index] = points;
    if (e.g.length >= WELT_COUNT) e.done = true;
    ctx.save();
    phase = 'resolved';
    renderResolved(index, true);
    globe.showTarget(p.form);
    if (!isHit(meters)) globe.showRoutes([[guess, p.form.c]]);
    globe.frameResult(guess, p.form, meters, ctx.padding());
    console.info(`[Erdle] ${p.name}: ${formatDistance(meters)}, ${points} Punkte`);
    if (e.done) ctx.onFinish();
  }

  function next() {
    index += 1;
    if (index >= WELT_COUNT) renderSummary();
    else startRound();
  }

  async function share() {
    const text = buildWeltShare({ number: ctx.number, points: entry.p, url: pageUrl() });
    const result = await shareText(text);
    if (result === 'copied') toast('Ergebnis kopiert – jetzt einfügen und teilen!');
    else if (result === 'failed') toast('Kopieren hat nicht geklappt.');
  }

  function focusLeg(i) {
    globe.focusShape(places[i].form, ctx.padding());
  }

  function renderSummary() {
    phase = 'summary';
    const sum = entry.p.reduce((a, b) => a + b, 0);
    const rank = weltRank(sum);
    const legs = places.map((p, i) =>
      h(
        'li',
        null,
        h(
          'button',
          { class: 'leg', type: 'button', onclick: () => focusLeg(i), 'aria-label': `${p.name} auf dem Globus zeigen` },
          h('span', { class: 'leg-emoji', 'aria-hidden': 'true' }, weltEmoji(entry.p[i])),
          h('span', { class: 'leg-name' }, p.name),
          h('span', { class: 'leg-dist' }, isHit(entry.d[i]) ? 'Treffer' : formatDistance(entry.d[i])),
          h('span', { class: 'leg-pts' }, formatPoints(entry.p[i]))
        )
      )
    );
    const other = ctx.isDone('spur');
    fill(
      card,
      head(`Weltreise #${ctx.number}`, h('p', { class: 'counter' }, ctx.dateLabel)),
      h('p', { class: 'total' }, h('strong', null, formatPoints(sum)), ` von ${formatPoints(WELT_MAX)} Punkten`),
      h('p', { class: 'rank' }, `${rank.emoji} ${rank.title}`),
      h('ol', { class: 'legs' }, legs),
      h(
        'div',
        { class: 'btn-row' },
        h('button', { class: `btn${other ? '' : ' btn-ghost'}`, type: 'button', onclick: share }, icon('share', 18), 'Teilen'),
        other
          ? null
          : h('button', { class: 'btn', type: 'button', onclick: () => ctx.switchMode('spur') }, 'Zur Spurensuche', icon('arrow', 18))
      ),
      ctx.isToday ? countdownEl() : null
    );
    globe.reset();
    places.forEach((p) => globe.showTarget(p.form));
    places.forEach((_, i) => globe.addMiss(entry.g[i], i + 1));
    globe.showRoutes(places.map((p, i) => [entry.g[i], p.form.c]).filter((_, i) => !isHit(entry.d[i])));
    globe.fitPoints([...entry.g, ...places.map((p) => p.form.c)], ctx.padding());
  }

  // Einstieg: fertig → Zusammenfassung, sonst beim nächsten offenen Ort weitermachen
  if (entry?.done) renderSummary();
  else startRound();

  return {
    pick,
    /** Darf sich der Globus bei Größenänderungen neu einpassen? */
    wantsHome: () => phase === 'searching',
  };
}
