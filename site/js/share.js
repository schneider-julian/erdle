// Teilen-Text (spoilerfrei, wie bei Wordle) und Teilen/Kopieren.
import { formatPoints } from './geo.js';
import { SPUR_TRIES, WELT_MAX, spurEmoji, weltEmoji, weltRank } from './scoring.js';

export function buildWeltShare({ number, points, url }) {
  const sum = points.reduce((a, b) => a + b, 0);
  const rank = weltRank(sum);
  return [
    `Erdle #${number} · Weltreise 🌍`,
    `${points.map(weltEmoji).join('')} ${formatPoints(sum)}/${formatPoints(WELT_MAX)}`,
    `${rank.emoji} ${rank.title}`,
    '',
    url,
  ].join('\n');
}

export function buildSpurShare({ number, meters, won, url }) {
  const score = `${won ? meters.length : 'X'}/${SPUR_TRIES}`;
  const emojis = meters.map((m, i) => spurEmoji(m, won && i === meters.length - 1)).join('');
  return [`Erdle #${number} · Spurensuche 🔎 ${score}`, emojis, '', url].join('\n');
}

export function pageUrl() {
  return location.origin + location.pathname;
}

function copySync(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  Object.assign(ta.style, { position: 'fixed', top: '0', left: '-9999px', opacity: '0' });
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/**
 * Am Handy: Teilen-Menü. Sonst: in die Zwischenablage (synchron zuerst, damit es
 * noch innerhalb des Klicks passiert). Ergebnis: 'shared' | 'copied' | 'aborted' | 'failed'
 */
export async function shareText(text) {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'aborted';
    }
  }
  if (copySync(text)) return 'copied';
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
