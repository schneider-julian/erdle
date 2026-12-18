// Esri-API-Schlüssel (ArcGIS Location Platform, Privileg „Basemaps“).
//
// Der Schlüssel steht nicht im Git-Repo, sondern in config.local.js (von Git ignoriert):
//   export const ESRI_API_KEY = '…';
// Beim Veröffentlichen schreibt die GitHub-Action diese Datei aus einem Repository-Secret.
//
// Online steht der Schlüssel zwangsläufig offen im Seitencode. Bei Esri ist er auf https://schneider-julian.github.io
// und http://localhost:5191 beschränkt und darf nur Basiskarten laden. Bei Kacheln ist das keine harte Sperre (README);
// vor Kosten schützt, dass Pay-as-you-go aus ist. Schlimmstenfalls ist das Gratis-Kontingent früher leer.
// Er läuft nach spätestens einem Jahr ab und muss dann im Esri-Portal neu erzeugt werden.
//
// Ohne Schlüssel lädt die Seite nur auf localhost Bilder, aus Esris offenem Dienst (nur zum Entwickeln).
let local = {};
try {
  local = await import('./config.local.js');
} catch {
  // keine lokale Datei: weiter ohne Schlüssel
}

export const ESRI_API_KEY = local.ESRI_API_KEY ?? '';
