// Datumshilfen. Ein Spieltag ist ein Kalenderdatum im Format JJJJ-MM-TT.
// Wie bei Wordle zählt das lokale Datum des Geräts – neue Orte um Mitternacht.

const MS_PER_DAY = 86400000;
export const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

const pad = (n) => String(n).padStart(2, '0');

export function isoDate(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function isoToUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function utcToISO(ms) {
  const t = new Date(ms);
  return isoDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function addDays(iso, n) {
  return utcToISO(isoToUTC(iso) + n * MS_PER_DAY);
}

/** Tage von a nach b (b − a). */
export function daysBetween(a, b) {
  return Math.round((isoToUTC(b) - isoToUTC(a)) / MS_PER_DAY);
}

/** Spielnummer: der Starttag ist #1. */
export function dayNumber(launchISO, iso) {
  return daysBetween(launchISO, iso) + 1;
}

export function localISODate(date = new Date()) {
  return isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Kalenderdatum in einer bestimmten Zeitzone, z. B. Europe/Vienna. */
export function isoInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function weekdayIndex(iso) {
  return new Date(isoToUTC(iso)).getUTCDay();
}

/** „Mi, 02.12.2026“ – mit weekday: 'long' | 'short' | false und year: true | false. */
export function formatDateDE(iso, { weekday = 'short', year = true } = {}) {
  const [y, m, d] = iso.split('-');
  const date = `${d}.${m}.${year ? y : ''}`;
  if (!weekday) return date;
  const names = weekday === 'long' ? WEEKDAYS_LONG : WEEKDAYS_SHORT;
  return `${names[weekdayIndex(iso)]}, ${date}`;
}

export function msUntilLocalMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, next - now);
}

export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
