#!/usr/bin/env node
// Bringt die Tagesdateien in site/data auf Stand (Orte aus data/orte.json).
//
//   node scripts/update.mjs                      normaler Lauf (so läuft er auch in der GitHub Action)
//   node scripts/update.mjs --dry-run            nur anzeigen, nichts schreiben
//   node scripts/update.mjs --today=2026-12-24   „heute“ überschreiben (zum Testen)
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidISODate, isoInTimeZone } from '../site/js/day.js';
import { fromPublicDay, refreshNames, toPublicDay, updateSchedule } from './lib/plan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAYS_DIR = join(ROOT, 'site', 'data', 'days');
const INDEX_FILE = join(ROOT, 'site', 'data', 'index.json');

function parseArgs(argv) {
  const args = { dryRun: false, today: null };
  for (const a of argv) {
    if (a === '--dry-run') args.dryRun = true;
    else if (a.startsWith('--today=')) args.today = a.slice(8);
    else throw new Error(`Unbekannte Option: ${a}`);
  }
  if (args.today && !isValidISODate(args.today)) throw new Error(`--today braucht JJJJ-MM-TT, nicht „${args.today}“`);
  return args;
}

async function loadExistingDays() {
  const days = new Map();
  let files = [];
  try {
    files = (await readdir(DAYS_DIR)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  } catch {
    return days;
  }
  for (const f of files) {
    const json = JSON.parse(await readFile(join(DAYS_DIR, f), 'utf8'));
    days.set(json.date, fromPublicDay(json));
  }
  return days;
}

/** Schreibt nur, wenn sich der Inhalt wirklich ändert. */
async function writeJsonIfChanged(file, data) {
  const text = JSON.stringify(data, null, 1) + '\n';
  try {
    if ((await readFile(file, 'utf8')) === text) return false;
  } catch {
    /* Datei existiert noch nicht */
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = JSON.parse(await readFile(join(ROOT, 'erdle.config.json'), 'utf8'));
  const { orte } = JSON.parse(await readFile(join(ROOT, 'data', 'orte.json'), 'utf8'));
  const today = args.today ?? isoInTimeZone(new Date(), cfg.timeZone);
  const count = (p) => orte.filter((o) => o.pool === p).length;
  console.log(`Ortsliste: ${count('welt')} Weltreise, ${count('spur')} Spurensuche`);
  if (count('welt') < 30 || count('spur') < 10) throw new Error('Zu wenige Orte – Abbruch.');

  const existing = await loadExistingDays();
  const { days, last, log } = updateSchedule({ cfg, today, existing, orte });
  console.log(`\nHeute (${cfg.timeZone}): ${today}`);
  log.forEach((line) => console.log('  ' + line));
  if (args.dryRun) {
    console.log('\n--dry-run: nichts geschrieben.');
    return;
  }

  const byId = new Map(orte.map((o) => [o.id, o]));
  let written = 0;
  const renamed = [];
  for (const [date, { day, action }] of days) {
    const file = join(DAYS_DIR, `${date}.json`);
    if (action === 'eingefroren') {
      // Orte, Lösung und Tipps bleiben, wie sie sind; nur geänderte Namen und Arten werden nachgezogen
      const json = JSON.parse(await readFile(file, 'utf8'));
      if (await writeJsonIfChanged(file, refreshNames(json, byId))) renamed.push(date);
      continue;
    }
    if (await writeJsonIfChanged(file, toPublicDay(day, byId))) written++;
  }
  if (renamed.length) console.log(`Namen nachgezogen (eingefrorene Tage): ${renamed.join(', ')}`);
  const allDates = [...new Set([...existing.keys(), ...days.keys()])].sort();
  const lastDate = allDates.filter((d) => d <= last).at(-1) ?? last;
  const index = { v: 1, launch: cfg.launchDate, last: lastDate };
  const indexChanged = await writeJsonIfChanged(INDEX_FILE, index);
  console.log(`\n${written} Tagesdatei(en) geschrieben, letzter Spieltag: ${lastDate}${indexChanged ? ' (index.json neu)' : ''}`);
}

main().catch((err) => {
  console.error(`\nFEHLER: ${err.message}`);
  process.exit(1);
});
