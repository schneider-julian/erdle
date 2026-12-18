// Leichte Verschleierung der Lösungen in den Tagesdateien (Ort, Umriss, Tipps, Zonen).
// Das ist KEIN Schutz gegen Schummeln – der Schlüssel steht ja hier im Code. Es verhindert nur,
// dass man die Tipps der Spurensuche zufällig im Netzwerk-Tab liest.
import { hash32, mulberry32 } from './zufall.js';

function keystream(salt, length) {
  const rng = mulberry32(hash32(`erdle|${salt}`));
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.floor(rng() * 256);
  return out;
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const secretSalt = (date, id) => `${date}|${id}`;

export function encodeSecret(value, salt) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const key = keystream(salt, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= key[i];
  return toBase64(bytes);
}

export function decodeSecret(text, salt) {
  const bytes = fromBase64(text);
  const key = keystream(salt, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= key[i];
  return JSON.parse(new TextDecoder().decode(bytes));
}
