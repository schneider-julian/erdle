// Statistik – wird immer frisch aus den gespeicherten Spielen berechnet.
// Es zählen nur Spiele, die am eigentlichen Spieltag begonnen wurden (live).
import { addDays, daysBetween } from './day.js';
import { SPUR_TRIES, WELT_RANKS, weltRankIndex } from './scoring.js';

const total = (e) => (e?.p ?? []).reduce((a, b) => a + b, 0);

function streaks(map, today, ok) {
  // Aktuelle Serie: endet heute – oder gestern, wenn heute noch offen ist.
  let day = map[today]?.done ? today : addDays(today, -1);
  let current = 0;
  while (ok(map[day])) {
    current++;
    day = addDays(day, -1);
  }
  let best = 0;
  let run = 0;
  let prev = null;
  for (const date of Object.keys(map).sort()) {
    if (!ok(map[date])) {
      run = 0;
      prev = null;
      continue;
    }
    run = prev && daysBetween(prev, date) === 1 ? run + 1 : 1;
    prev = date;
    best = Math.max(best, run);
  }
  return { current, best: Math.max(best, current) };
}

export function weltStats(store, today) {
  const map = store.welt;
  const totals = Object.values(map)
    .filter((e) => e?.live && e.done)
    .map(total);
  const dist = Array(WELT_RANKS.length).fill(0);
  for (const t of totals) dist[weltRankIndex(t)]++;
  const { current, best } = streaks(map, today, (e) => Boolean(e?.live && e.done));
  return {
    played: totals.length,
    avg: totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
    bestTotal: totals.length ? Math.max(...totals) : null,
    current,
    best,
    dist,
  };
}

export function spurStats(store, today) {
  const map = store.spur;
  const games = Object.values(map).filter((e) => e?.live && e.done);
  const wins = games.filter((e) => e.won).length;
  const dist = Array(SPUR_TRIES + 1).fill(0); // [1, 2, …, 5, nicht gefunden]
  for (const e of games) dist[e.won ? Math.min(e.g.length, SPUR_TRIES) - 1 : SPUR_TRIES]++;
  const { current, best } = streaks(map, today, (e) => Boolean(e?.live && e.done && e.won));
  return {
    played: games.length,
    winPct: games.length ? Math.round((wins / games.length) * 100) : 0,
    current,
    best,
    dist,
  };
}

export { total as weltTotal };
