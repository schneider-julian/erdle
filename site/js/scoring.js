// Regeln, Ränge und Emojis der beiden Modi. Ohne DOM → in Node testbar.
import { HIT_M, MAX_POINTS } from './geo.js';

export const WELT_COUNT = 3;
export const WELT_MAX = WELT_COUNT * MAX_POINTS;
export const SPUR_TRIES = 5;

/** Ränge der Weltreise nach Gesamtpunkten (von oben nach unten geprüft). */
export const WELT_RANKS = [
  { min: 14000, emoji: '🛰️', title: 'Satellit' },
  { min: 12000, emoji: '🧭', title: 'Navigator' },
  { min: 9000, emoji: '✈️', title: 'Vielflieger' },
  { min: 6000, emoji: '🎒', title: 'Rucksacktourist' },
  { min: 3000, emoji: '🗺️', title: 'Sonntagsausflug' },
  { min: 0, emoji: '🌀', title: 'Orientierungslos' },
];

export function weltRankIndex(total) {
  const i = WELT_RANKS.findIndex((r) => total >= r.min);
  return i < 0 ? WELT_RANKS.length - 1 : i;
}

export const weltRank = (total) => WELT_RANKS[weltRankIndex(total)];

/** Emoji für einen Weltreise-Tipp nach Punkten. */
export function weltEmoji(points) {
  if (points >= MAX_POINTS) return '🎯';
  if (points >= 4000) return '🟩';
  if (points >= 3000) return '🟨';
  if (points >= 2000) return '🟧';
  return '🟥';
}

export const isHit = (meters) => meters != null && meters <= HIT_M;

/** Emoji für einen Versuch der Spurensuche: null = Tipp genommen. */
export function spurEmoji(meters) {
  if (meters == null) return '⬜';
  if (isHit(meters)) return '🎯';
  if (meters <= 10_000) return '🟩';
  if (meters <= 100_000) return '🟨';
  if (meters <= 1_000_000) return '🟧';
  return '🟥';
}
