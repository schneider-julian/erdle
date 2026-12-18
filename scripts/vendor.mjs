// Kopiert MapLibre GL JS aus node_modules nach site/vendor/, damit die Seite ohne CDN und ohne Build-Schritt läuft.
// Aufruf nach jedem Versionswechsel in package.json: npm install && npm run vendor
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const from = new URL('../node_modules/maplibre-gl/', import.meta.url);
const to = new URL('../site/vendor/maplibre-gl/', import.meta.url);
const files = ['dist/maplibre-gl.mjs', 'dist/maplibre-gl-worker.mjs', 'dist/maplibre-gl.css', 'LICENSE.txt'];

const { version } = JSON.parse(await readFile(new URL('package.json', from), 'utf8'));
await mkdir(to, { recursive: true });
for (const file of files) {
  const name = file.split('/').pop();
  await copyFile(new URL(file, from), new URL(name, to));
  console.log(`${name} → ${fileURLToPath(new URL(name, to))}`);
}
console.log(`MapLibre GL JS ${version} kopiert.`);
