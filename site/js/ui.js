// Kleine DOM-Helfer. Texte aus den Daten werden immer als Textknoten eingefügt (nie als HTML).
import { formatCountdown, msUntilLocalMidnight } from './day.js';
import { formatPoints } from './geo.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** h('div', { class: 'x', onclick: fn, style: { '--i': 2 } }, 'Text', kind) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [name, v] of Object.entries(value)) el.style.setProperty(name, String(v));
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Wie el.replaceChildren(), überspringt aber null/false. */
export function fill(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false));
}

const ICONS = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8M12 17.2v.1"/>',
  stats: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  lightbulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
};

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

let toastTimer = 0;
export function toast(message, ms = 2400) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  el.classList.add('toast--show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('toast--show'), ms);
}

/** Punkte hochzählen. Endet garantiert beim Zielwert (auch wenn rAF im Hintergrund pausiert). */
export function countUp(el, to, ms = 700) {
  let done = false;
  const finish = () => {
    done = true;
    el.textContent = formatPoints(to);
  };
  if (REDUCED_MOTION || document.hidden || to === 0) return finish();
  const t0 = performance.now();
  const step = (now) => {
    if (done) return;
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = formatPoints(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
    else finish();
  };
  el.textContent = '0';
  requestAnimationFrame(step);
  setTimeout(() => !done && finish(), ms + 120);
}

/** Fortschrittsbalken (clip-path, wie im Prototyp). */
export function meter(share) {
  const bar = h('span');
  const el = h('div', { class: 'meter', 'aria-hidden': 'true' }, bar);
  bar.style.clipPath = 'inset(0 100% 0 0)';
  requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.clipPath = `inset(0 ${100 - share * 100}% 0 0)`)));
  return el;
}

// ---------- Countdown bis Mitternacht ----------

const countdowns = new Set();
let newDayReady = false;

function paintCountdown(el) {
  if (newDayReady) {
    if (el.dataset.ready) return;
    el.dataset.ready = '1';
    el.replaceChildren(
      h('span', null, 'Neue Orte sind da!'),
      h('button', { class: 'link-btn', type: 'button', onclick: () => location.reload() }, 'Jetzt laden')
    );
    return;
  }
  const text = formatCountdown(msUntilLocalMidnight());
  if (!el.firstChild) el.append(h('span', null, 'Neue Orte in '), h('strong', null, text));
  else el.lastChild.textContent = text;
}

export function countdownEl() {
  const el = h('p', { class: 'countdown', role: 'timer' });
  countdowns.add(el);
  paintCountdown(el);
  return el;
}

export function tickCountdowns() {
  for (const el of countdowns) {
    if (!el.isConnected) countdowns.delete(el);
    else paintCountdown(el);
  }
}

export function markNewDay() {
  newDayReady = true;
  tickCountdowns();
}
