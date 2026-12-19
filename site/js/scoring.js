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

/** Weltreise: Treffer heißt auf dem Bauwerk (höchstens HIT_M daneben), dafür gibt es die vollen Punkte. */
export const isHit = (meters) => meters != null && meters <= HIT_M;

/**
 * Spurensuche: Gefunden ist der Ort schon, wenn der Tipp höchstens so viele Meter neben dem Umriss liegt.
 * Wer das Bauwerk nicht kennt, soll sich auch freuen dürfen, wenn er in der richtigen Ecke landet.
 */
export const SPUR_HIT_M = 200;
export const isSpurHit = (meters) => meters != null && meters <= SPUR_HIT_M;

/**
 * Emoji für einen Versuch der Spurensuche: null = Tipp genommen, `found` = der Versuch, der den Ort gefunden hat.
 * Ob gefunden, steht im Spielstand und wird nicht aus der Entfernung neu berechnet: Bis 18.12.2026 galten 30 m.
 */
export function spurEmoji(meters, found = false) {
  if (meters == null) return '⬜';
  if (found) return '🎯';
  if (meters <= 10_000) return '🟩';
  if (meters <= 100_000) return '🟨';
  if (meters <= 1_000_000) return '🟧';
  return '🟥';
}
