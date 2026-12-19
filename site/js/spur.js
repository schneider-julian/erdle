// Spurensuche: ein kniffliger Ort, fünf Versuche. Nach jedem Fehlversuch ein Tipp und ein kleineres Suchgebiet.
import { arrowFor, bearing, formatDistance } from './geo.js';
import { SPUR_TRIES, isSpurHit, spurEmoji } from './scoring.js';
import { buildSpurShare, pageUrl, shareText } from './share.js';
import { distanceToShape } from './shape.js';
import { countdownEl, fill, h, icon, toast } from './ui.js';

const round6 = (n) => Math.round(n * 1e6) / 1e6;
const HINT_ICONS = { Kontinent: '🌍', Land: '🏳️', Region: '🗺️', Ort: '📍', Tipp: '💡' };

/**
 * @param ctx { card, globe, day, date, number, dateLabel, isToday, store, save, padding, goHome,
 *              switchMode, onFinish, isDone }
 */
export function mountSpur(ctx) {
  const { card, globe, day, date, store } = ctx;
  const place = day.spur;
  let entry = store.spur[date] ?? null;
  let phase = 'searching'; // searching → placed; am Ende done
  let guess = null;
  let feedback = null; // Rückmeldung zum letzten Fehlversuch

  const ensureEntry = () => (entry ??= store.spur[date] = { g: [], d: [], live: ctx.isToday, done: false, won: false });
  const tries = () => entry?.g.length ?? 0;
  const zone = () => (tries() > 0 ? place.zonen[Math.min(tries(), place.zonen.length) - 1] : null);
  // Der Versuch, der den Ort gefunden hat, ist immer der letzte eines gewonnenen Spiels. Aus dem Spielstand,
  // nicht aus der Entfernung: Alte Spiele mit der früheren 30-m-Regel sollen so bleiben, wie sie ausgingen.
  const isFoundTry = (i) => Boolean(entry?.won) && i === entry.d.length - 1;

  function tryChips(withEmoji) {
    if (!tries()) return null;
    return h(
      'ol',
      { class: 'tries', 'aria-label': 'Bisherige Versuche' },
      entry.d.map((m, i) => {
        const g = entry.g[i];
        let text;
        if (m == null) text = 'Tipp geholt';
        else if (isFoundTry(i)) text = 'Gefunden!';
        else text = `${formatDistance(m)} ${arrowFor(bearing(g, place.form.c))}`;
        return h(
          'li',
          { class: `try${m == null ? ' try--skip' : ''}` },
          withEmoji ? `${spurEmoji(m, isFoundTry(i))} ` : `${i + 1} · `,
          text
        );
      })
    );
  }

  function clueList() {
    const shown = place.tipps.slice(0, Math.min(tries(), place.tipps.length));
    if (!shown.length) return null;
    return h(
      'ul',
      { class: 'clues', 'aria-label': 'Tipps' },
      shown.map((c, i) =>
        h(
          'li',
          { class: `clue${i === shown.length - 1 && feedback ? ' clue--new' : ''}` },
          h('span', { class: 'clue-k' }, `${HINT_ICONS[c.k] ?? '💡'} ${c.k}`),
          h('span', { class: 'clue-t' }, c.t)
        )
      )
    );
  }

  function renderSearching() {
    const n = tries();
    const last = n >= SPUR_TRIES - 1;
    let hint;
    if (phase === 'placed') hint = 'Passt das? Sonst tipp einfach woanders hin.';
    else if (feedback?.skipped) hint = 'Neuer Tipp! Das Suchgebiet ist orange eingekreist.';
    else if (feedback) hint = `Leider daneben: ${formatDistance(feedback.meters)} ${arrowFor(feedback.bearing)}. Das Suchgebiet ist jetzt kleiner.`;
    else hint = 'Ein kniffliger Ort. Jeder Fehlversuch bringt einen Tipp und ein kleineres Suchgebiet.';
    if (last && phase !== 'placed') hint = 'Letzter Versuch – jetzt gilt’s!';
    fill(
      card,
      h(
        'div',
        { class: 'card-head' },
        h('p', { class: 'eyebrow' }, `Versuch ${n + 1} von ${SPUR_TRIES}`),
        h('p', { class: 'counter' }, `#${ctx.number}`)
      ),
      h('h1', { class: 'target' }, place.name),
      h('p', { class: 'sub' }, place.art),
      clueList(),
      tryChips(false),
      h('p', { class: 'hint' }, hint),
      h(
        'div',
        { class: 'btn-row' },
        last
          ? null
          : h(
              'button',
              { class: 'btn btn-ghost', type: 'button', onclick: skip, title: 'Kostet einen Versuch' },
              icon('lightbulb', 18),
              'Tipp holen'
            ),
        h('button', { class: 'btn', type: 'button', id: 'action', disabled: phase !== 'placed', onclick: submit }, 'Hier ist es!')
      )
    );
  }

  function pick(lngLat) {
    if (phase !== 'searching' && phase !== 'placed') return;
    guess = lngLat.map(round6);
    globe.setGuess(guess);
    if (phase === 'searching') {
      phase = 'placed';
      renderSearching();
    }
  }

  function afterMiss() {
    phase = 'searching';
    guess = null;
    globe.clearGuess();
    renderSearching();
    globe.showZone(zone(), ctx.padding(), { fly: true });
  }

  function submit() {
    if (phase !== 'placed') return;
    const meters = distanceToShape(guess, place.form);
    const e = ensureEntry();
    e.g.push(guess);
    e.d.push(Math.round(meters));
    if (isSpurHit(meters)) e.won = e.done = true;
    else if (e.g.length >= SPUR_TRIES) e.done = true;
    ctx.save();
    if (e.done) return finish();
    globe.addMiss(guess, e.g.length);
    feedback = { meters, bearing: bearing(guess, place.form.c) };
    afterMiss();
  }

  function skip() {
    if (tries() >= SPUR_TRIES - 1) return;
    const e = ensureEntry();
    e.g.push(null);
    e.d.push(null);
    ctx.save();
    feedback = { skipped: true };
    afterMiss();
  }

  async function share() {
    const text = buildSpurShare({ number: ctx.number, meters: entry.d, won: entry.won, url: pageUrl() });
    const result = await shareText(text);
    if (result === 'copied') toast('Ergebnis kopiert – jetzt einfügen und teilen!');
    else if (result === 'failed') toast('Kopieren hat nicht geklappt.');
  }

  function renderDone() {
    const won = entry.won;
    const other = ctx.isDone('welt');
    const lastMeters = entry.d.at(-1);
    fill(
      card,
      h(
        'div',
        { class: 'card-head' },
        h('p', { class: `eyebrow${won ? ' eyebrow--win' : ''}` }, won ? 'Gefunden!' : 'Nicht gefunden'),
        h('p', { class: 'counter' }, `Spurensuche #${ctx.number}`)
      ),
      h('h1', { class: 'target' }, place.name),
      h('p', { class: 'where' }, place.wo),
      h(
        'p',
        { class: `verdict${won ? ' hit' : ''}` },
        won ? (tries() === 1 ? 'Gleich im ersten Versuch!' : `Im ${tries()}. Versuch`) : 'Diesmal nicht – hier hätte es sein sollen.'
      ),
      won && lastMeters > 0 ? h('p', { class: 'score' }, `${formatDistance(lastMeters)} daneben – nah genug!`) : null,
      tryChips(true),
      h(
        'div',
        { class: 'btn-row' },
        h('button', { class: `btn${other ? '' : ' btn-ghost'}`, type: 'button', onclick: share }, icon('share', 18), 'Teilen'),
        other
          ? null
          : h('button', { class: 'btn', type: 'button', onclick: () => ctx.switchMode('welt') }, 'Zur Weltreise', icon('arrow', 18))
      ),
      ctx.isToday ? countdownEl() : null
    );
  }

  function finish() {
    phase = 'done';
    renderDone();
    globe.reset();
    entry.g.forEach((g, i) => {
      if (!g) return;
      if (entry.won && i === entry.g.length - 1) globe.setGuess(g);
      else globe.addMiss(g, i + 1);
    });
    globe.showTarget(place.form);
    // Gefunden, aber neben dem Umriss (bis 200 m): die Markierung mit ins Bild nehmen
    const found = entry.won ? entry.g.at(-1) : null;
    globe.focusShape(place.form, ctx.padding(), { with: found && entry.d.at(-1) > 0 ? [found] : [] });
    ctx.onFinish();
  }

  // Einstieg: fertig → Auflösung; sonst Fehlversuche und Suchgebiet wiederherstellen
  if (entry?.done) finish();
  else {
    globe.reset();
    entry?.g.forEach((g, i) => g && globe.addMiss(g, i + 1));
    renderSearching();
    if (zone()) globe.showZone(zone(), ctx.padding(), { fly: true });
    else ctx.goHome();
  }

  return {
    pick,
    wantsHome: () => phase !== 'done' && !zone(),
  };
}
