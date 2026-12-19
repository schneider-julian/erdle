# Erdle

Finde berühmte Orte von oben: ein Satelliten-Globus ohne Ortsnamen, Grenzen oder Straßen. Dreh, zoom hinein und tipp
auf die Stelle. Jeden Tag um Mitternacht (Gerätezeit) gibt es neue Orte.

## Spielmodi

- **Weltreise**: 3 Orte, je 1 Versuch, vom bekannten zum schwierigen. Bis 5.000 Punkte pro Ort, gewertet wird die
  Entfernung zum *Umriss* des Bauwerks (aus OpenStreetMap): Wer darauf tippt, liegt 0 m daneben. Bis 30 m daneben zählt
  als Treffer. Sonst bringt jedes Mal zehnmal näher gleich viel mehr (1 km ≈ 3.840, 100 m ≈ 4.730 Punkte).
- **Spurensuche**: 1 schwierigerer Ort, 5 Versuche. Gefunden ist er, wenn der Tipp höchstens 200 m neben dem Umriss
  liegt (`SPUR_HIT_M` in `site/js/scoring.js`; bis 18.12.2026 galten wie in der Weltreise 30 m). Ob ein altes Spiel
  gewonnen war, steht im Spielstand und wird nicht neu berechnet. Nach jedem Fehlversuch: Entfernung und Richtung, ein kleineres
  Suchgebiet (Kreise mit 2.500, 600, 120 und 12 km, nicht mittig) und ein Tipp (Kontinent → Land → Region → Ort).
  „Tipp holen“ gibt den nächsten Tipp ohne zu raten, kostet aber einen Versuch.

Dazu: Statistik (nur am Spieltag begonnene Spiele zählen), Archiv aller bisherigen Tage, spoilerfreier Teilen-Text.
Spielstände liegen nur im Browser (`localStorage`, Eintrag `erdle:v1`).

## Lokal

Voraussetzung: Node.js 20 oder neuer (getestet mit 24). MapLibre liegt fertig in `site/vendor/`, kein Build-Schritt.

```sh
npm test                              # Tests (node:test)
npm run serve                         # Spiel unter http://localhost:5191
node scripts/update.mjs               # Tagesdateien in site/data auf Stand bringen
node scripts/ortsliste.mjs liste      # Ortsliste aus den Zwischenständen neu bauen (siehe unten)
npm run vendor                        # nur nach einem MapLibre-Update
```

- `?debug` zeigt Zoom, Kachelzähler und den Bilderzugang. In der Konsole gibt es dazu `window.erdle`.
- `?datum=2026-12-24` spielt einen bestimmten Tag (nur auf localhost), `?modus=spur` öffnet die Spurensuche.

## Tagesrätsel

Wie bei Billadle: Die Orte jedes Tages stehen als eigene Datei in `site/data/days/JJJJ-MM-TT.json`,
`site/data/index.json` nennt Starttag und letzten Tag. `scripts/update.mjs` (Einstellungen in `erdle.config.json`):

- lost fehlende Tage bis heute + 7 aus, reproduzierbar aus dem Datum (`scripts/lib/plan.mjs`);
- Weltreise: je ein Ort aus den drei Bekanntheits-Stufen, verschiedene Länder und möglichst Kontinente;
  Spurensuche: ein Ort aus einem anderen Land; Orte kommen frühestens nach 365 Tagen wieder (solange es reicht);
- heute und morgen sind eingefroren (dort spielt schon jemand); spätere Tage mit gestrichenen Orten werden neu gelost.
  An eingefrorenen und vergangenen Tagen zieht das Skript nur Name und Art nach, wenn sie sich in der Ortsliste ändern
  (Orte, Lösung und Tipps bleiben).

Lösung, Umriss, Tipps und Suchgebiete stehen leicht verschleiert in der Datei (XOR + Base64, `site/js/codec.js`).
Das schützt nicht vor Schummeln, verhindert aber, dass man die Tipps zufällig im Netzwerk-Tab liest.

## Ortsliste

`scripts/ortsliste.mjs` baut `data/orte.json` in Schritten, die Zwischenstände liegen in `.cache/ortsliste/`
(nicht im Repo):

1. **kandidaten**: Bauwerke, Ausgrabungsstätten, Denkmäler, Wasserfälle, Plätze, Berge … aus Wikidata mit mindestens
   25 Wikipedia-Sprachversionen (über [QLever](https://qlever.dev), rund 3.700 Kandidaten). Klassen und Sperrliste:
   `scripts/lib/klassen.mjs`.
2. **extras**: Orte aus der Auswahl, die die Klassen-Abfrage nicht findet (z. B. Mount Rushmore), über den
   Wikidata-Abfragedienst.
3. **umrisse**: die Flächen bzw. Linien aus OpenStreetMap mit passendem `wikidata=`-Tag (über QLever). Vereinfacht,
   ohne weit entfernte Teile (`scripts/lib/umriss.mjs`). Ohne Umriss gibt es einen Kreis (Berge, Statuen).
4. **laender**: Länder und Kontinente aus Wikidata.
5. **liste**: Vorauswahl nach Regeln (`RULES`, `SPUR_LIMITS`), dann die Entscheidungen aus `data/auswahl.json`,
   Ortsangaben über Nominatim (1 Anfrage pro Sekunde, zwischengespeichert), Suchgebiete der Spurensuche.

Stand 19.12.2026: 218 Orte für die Weltreise (73/73/72 je Stufe) und 676 für die Spurensuche, alle mit Kontinent
und Land. Das reicht für knapp zweieinhalb Monate ohne Wiederholung in der Weltreise und knapp zwei Jahre in der
Spurensuche.

`data/auswahl.json` ist die Handarbeit: `"pool": "welt" | "spur" | "raus"`, dazu bei Bedarf `name`, `art`,
`radius`, `kreis` (Kreis statt Umriss erzwingen), `c` (Kreismitte), `wo`, `region`, `ort`, `tipp`, `notiz`.
Der Name ist das Rätsel: Er muss genau einen Ort meinen, soll aber nicht mehr verraten als nötig. Stadt, Region
oder Land kommt nur dazu, wenn ein anderer bekannter Ort derselben Art auf Deutsch genau gleich heißt – „Frauenkirche
(Dresden)“ und „Frauenkirche (München)“, „Heldenplatz (Budapest)“ wegen Wien, „Ungarisches Parlamentsgebäude“ (bei
Staatsbauten das Land). Ein anderer Buchstabe reicht als Unterschied: „Pantheon“ und „Panthéon“ bleiben ohne Zusatz.
`test/orte.test.mjs` prüft, dass kein Name fehlt, doppelt vorkommt oder nur die Art wiederholt.
Bewusst draußen: Doppelte (Parthenon neben Akropolis …), zu viele Stadien, kaum Sichtbares, und Orte, bei denen schon
die Länderangabe politisch wäre (Jerusalem, Westjordanland, Krim) sowie Mekka/Medina, Lager und Gefängnisse.

QLever erlaubt 600 s Abfragezeit pro Stunde; die volle Kandidaten-Abfrage plus Umrisse braucht einen guten Teil davon.
Alle Anfragen gehen mit einem neutralen User-Agent ohne Projekt- oder Personennamen hinaus.

**Quellen und Lizenzen**: Orte und Namen aus Wikidata (CC0), Umrisse © OpenStreetMap-Mitwirkende (ODbL, Hinweis in der
Fußzeile, in der Anleitung und im Impressum), Ortsangaben über Nominatim (ebenfalls OSM-Daten). Weil Umrisse und
Ortsangaben aus OSM stammen, stehen `data/orte.json` und die Tagesdateien in `site/data/` unter der
[ODbL](https://opendatacommons.org/licenses/odbl/). MapLibre GL JS (BSD-3-Clause) bringt seinen Lizenztext in
`site/vendor/maplibre-gl/LICENSE.txt` mit; er wird mit veröffentlicht und ist im Impressum verlinkt.

## Esri-Schlüssel anlegen

Konto: [ArcGIS Location Platform](https://location.arcgis.com), kostenlos, ohne Kreditkarte. **Pay-as-you-go bleibt
aus.** Dann gilt eine harte Grenze statt einer Rechnung: Ist das Gratis-Kontingent verbraucht, liefert Esri bis zum
nächsten Abrechnungsmonat keine Kacheln mehr.

1. Anmelden → *My portal* → *Content* → *My content* → *New item* → *Developer credentials*.
2. *API key credentials* → *Next*.
3. *Where will you use these credentials?* → **Public application**.
4. *Privileges*: nur **Location services → Basemaps**. Kein Zugriff auf Elemente (*item access*).
5. *Expiration date*: höchstens 1 Jahr. Den Termin notieren, danach braucht es einen neuen Schlüssel.
6. *Referrers*: `https://schneider-julian.github.io` und `http://localhost:5191`. Wer die Liste später ändert, muss den
   Schlüssel neu erzeugen.
7. Titel `Erdle`, mit *Next* bis zum Punkt *Generate the API key and go to item details page. I am ready to copy and
   save the key* weiterklicken und den Schlüssel erzeugen. **Er wird nur einmal angezeigt.**
8. Den Schlüssel in `site/js/config.local.js` eintragen: `export const ESRI_API_KEY = '…';`. Die Datei ignoriert Git,
   `site/js/config.js` lädt sie.

Der Schlüssel steht später offen im Seitenquelltext. Das ist bei Esri so vorgesehen: Er soll nur auf den eingetragenen
Adressen funktionieren und darf nur Basiskarten laden.

Beobachtet am 18.12.2026: Kacheln kamen auch über `http://127.0.0.2:5191` an, das nicht in der Liste steht, und sogar
mit einem erfundenen Token. Nur ganz ohne Token antwortet Esri mit „Token Required“. Bei Kacheln ist die
Herkunftsprüfung also keine harte Sperre. Vor Kosten schützt das ausgeschaltete Pay-as-you-go: Schlimmstenfalls ist das
Gratis-Kontingent früher leer, dann zeigt Erdle den Hinweis „Die Satellitenbilder laden gerade nicht“.

Der aktuelle Schlüssel ist seit 18.12.2026 eingetragen und läuft spätestens nach einem Jahr ab. Das genaue Datum steht
im Esri-Portal beim Element „Erdle“. Er kommt nicht ins Git-Repo. Online kommt er als Repository-Secret
`ESRI_API_KEY` in die Action, die daraus `config.local.js` schreibt (siehe „Veröffentlichen“).

## Abrechnung: Schlüssel und Sitzungen

Esri rechnet wahlweise pro Kachel ab (2 Mio. im Monat gratis) oder pro Sitzung. Bei Sitzungen sind 1.000 im Monat
gratis, und jede gilt bis zu 12 Stunden mit beliebig vielen Kacheln. Eine Sitzung lohnt sich nur für Leute, die
wirklich suchen. Deshalb wählt `site/js/imagery.js` den Zugang so:

1. **Start**: mit einer noch laufenden Sitzung aus dem Browser-Speicher (`localStorage`, Eintrag
   `erdle.esri-sitzung`), sonst mit dem Schlüssel. Der Globus beim Start kostet so nur 10–40 Kacheln, auch bei
   Besuchern, die gleich wieder gehen.
2. **Ab Zoom 4**: Die Seite startet eine Sitzung (`sessions/start`, 12 Stunden) und speichert sie. Ab dann laufen
   alle Kacheln über die Sitzung, auch nach dem Neuladen. Der Wechsel kostet einmal 30–70 Kacheln über den Schlüssel.
3. **Erneuern**: 30 Minuten vor Ablauf holt die Seite eine neue Sitzung. Das passiert auch, wenn ein Tab nach einer
   langen Pause wieder sichtbar wird.
4. **Rückfall**: Lehnt Esri die Sitzung ab (Kontingent leer, Netzfehler), bleibt es beim Schlüssel.
5. **Ungültiges Token**: Esri schickt dann HTTP 200 mit JSON statt eines Bildes. MapLibre meldet einen Bildfehler, und
   die Seite holt höchstens einmal pro Minute einen neuen Zugang.
6. **Gar keine Bilder** (Kontingent ganz leer, Schlüssel abgelaufen, offline): Scheitern 8 Kacheln hintereinander und
   kommt danach 4 Sekunden lang kein Bild, zeigt die Seite oben den Hinweis „Die Satellitenbilder laden gerade nicht“
   mit einem Knopf zum Neuladen. Sobald wieder eine Kachel ankommt, verschwindet er. Fehlt online der Schlüssel ganz,
   bleibt der Globus dunkel und der Hinweis steht sofort da, statt dass die Seite beim Laden hängen bleibt.

Gratis reicht das für etwa 33 Spieler am Tag über Sitzungen, egal wie viel jemand zoomt. Das Kachel-Kontingent bleibt
als Reserve für Kurzbesucher und den Rückfall, zusammen sind es etwa 45 Spieler am Tag.

Im Browser getestet am 18.12.2026:
- Beim Hineinzoomen wechselt die Seite vom Schlüssel zur Sitzung.
- Nach dem Neuladen nutzt sie die gespeicherte Sitzung, ohne eine neue zu starten.
- Mit einem kaputten Token holt sie sich selbst eine neue Sitzung.

Die Tests haben 4 Sitzungen verbraucht.

## Pflichtangaben

Esri verlangt „Powered by Esri“ (mit Link auf esri.com) und die Bildquellen aus dem `copyrightText` des Dienstes,
sichtbar und von nichts verdeckt. Beides steht als Fußzeile in `site/index.html`.

Impressum (`site/impressum.html`) und Datenschutz (`site/datenschutz.html`) tragen dieselben Angaben wie bei Billadle
und Pixel Ski. Verlinkt sind sie in der Fußzeile und unten in der Anleitung. Die Datenschutzerklärung nennt:
- GitHub Pages als Hoster;
- Esri, das beim Laden der Kacheln IP-Adresse, Browser, Herkunft (Erdle) und Bildausschnitte sieht;
- das technisch nötige Esri-Sitzungs-Token, das bis zu 12 Stunden in `localStorage` liegt.

Wer neue Dienste einbindet (Schriften, Statistik, weitere Bildquellen), muss beide Seiten nachziehen.

## Veröffentlichen

Wie Billadle: öffentliches Repo `schneider-julian/erdle`, GitHub Pages mit Quelle **GitHub Actions**, Adresse
https://schneider-julian.github.io/erdle/. Der Workflow `.github/workflows/daily.yml` („Tagesupdate“):

- läuft täglich um 20:23 UTC: Tests, `node scripts/update.mjs`, neue Tagesdateien als Commit von `github-actions[bot]`;
- bei jedem Push, der etwas unter `site/` außer `site/data/` ändert: nur Tests und Veröffentlichen;
- lässt sich im Tab *Actions* jederzeit von Hand starten (*Run workflow*);
- schreibt vor dem Veröffentlichen `site/js/config.local.js` aus dem Secret `ESRI_API_KEY`. Fehlt das Secret, bricht
  der Lauf mit einer klaren Meldung ab, statt eine Seite ohne Bilder zu veröffentlichen.

Secret anlegen: im Repo *Settings → Secrets and variables → Actions → New repository secret*, Name `ESRI_API_KEY`,
Wert der Schlüssel. Oder im Ordner `erdle` mit der GitHub-CLI, ohne den Schlüssel abzutippen:

```powershell
gh secret set ESRI_API_KEY --repo schneider-julian/erdle --body (node --input-type=module -e "const m = await import('./site/js/config.local.js'); process.stdout.write(m.ESRI_API_KEY)")
```

Weil der Bot jeden Tag committet: vor lokaler Arbeit `git pull`.

**Neuer Schlüssel** (spätestens nach einem Jahr): im Esri-Portal neu erzeugen (siehe oben), in `config.local.js`
eintragen, das Secret überschreiben und den Workflow von Hand starten.

**Starttag**: `erdle.config.json` → `launchDate` ist Tag #1. Vor dem öffentlichen Start darf man ihn verschieben und
`site/data` neu erzeugen (`rm -rf site/data && node scripts/update.mjs`), danach nie mehr: Sonst ändern sich Orte, die
schon jemand gespielt hat.

GitHub pausiert geplante Läufe in Repos, in denen 60 Tage lang nichts passiert. Dann im Tab *Actions* beim Workflow
„Tagesupdate“ wieder *Enable workflow* drücken. Ohne Läufe reichen die vorhandenen Tagesdateien noch 7 Tage.

## Kachelverbrauch (gemessen am 18.12.2026)

Gezählt werden verschiedene Kachel-Adressen pro Runde. Mit `?debug` gibt es einen Zähler, und die Konsole schreibt
nach jeder Runde eine Zeile.

Nachgestellte Abläufe (Skript, Ziel Kolosseum):

| Ablauf | Handy 375 × 812 | PC 1280 × 800 |
| --- | ---: | ---: |
| Globus beim Start | 11 | 11 |
| Gezielt Stufe für Stufe hineinzoomen bis Zoom 17 | 193 | – |
| Suchen: Italien → Rom → 3 × 3 Bildschirme auf Zoom 14 → 4 Stellen auf Zoom 15 → Ziel | 197 | 502 |
| Ein Kameraflug vom Globus bis Zoom 17 | 308 | 695 |

Echte Runden, von Hand gespielt im großen Fenster (1110 × 1249):

| Ort | Ergebnis | verschiedene Kacheln | Anfragen gesamt |
| --- | --- | ---: | ---: |
| Kolosseum | 28 m, 5.000 Punkte | ca. 1.600 | ca. 3.800 |
| Eiffelturm | 28 m, 5.000 Punkte | 616 | 1.250 |
| Opernhaus Sydney | 17 km, 3.041 Punkte | 2.902 | 4.723 |

Beim Kolosseum ist ein Skript-Test von ca. 300 Kacheln schon abgezogen. Wiederholte Anfragen zählen nicht: Esri
erlaubt, jede Kachel einen Tag im Browser-Cache zu halten (`Cache-Control: max-age=86400`).

Echte Runden kosten 3- bis 6-mal so viel wie die nachgestellten, weil man öfter hinein- und hinauszoomt und länger
sucht. Realistisch braucht ein Ort am PC 600–2.900 Kacheln, im Mittel etwa 1.700. Am Handy sind es geschätzt
2,5-mal weniger, etwa 700. Eine Kachel hat 2–25 KB, in der Wüste wenig, in der Stadt viel.

Grobe Rechnung für 3 Orte (Weltreise) plus 1 schweren Ort mit 5 Versuchen (Spurensuche). Zusammen ist das etwa der
Aufwand von 5 Orten:

- Pro Spieler und Tag sind das ca. 3.500 Kacheln am Handy und 8.500 am PC. Bei 70 % Handy ergibt das im Mittel etwa
  5.000.
- Nur pro Kachel abgerechnet: Das Gratis-Kontingent von 2 Mio. Kacheln im Monat sind ca. 66.000 am Tag. Das reicht für
  etwa 10–20 Spieler am Tag.
- Am Handy sind das grob 50–80 MB Daten pro Tag.

Erdle rechnet deshalb pro Sitzung ab (umgesetzt, siehe „Abrechnung: Schlüssel und Sitzungen“). So reicht es gratis
für etwa 45 Spieler am Tag. Mit Kreditkarte kosten weitere Sitzungen 4 $ pro 1.000, weitere Kacheln 0,15 $ pro 1.000.

Was zusätzlich helfen würde, noch nicht umgesetzt:

- **Höchste Bildstufe 18 statt 19**: Die letzte Stufe wird dann nur vergrößert. Ganz nah wird das Bild etwas
  weicher, dafür braucht jeder Bildschirm auf der tiefsten Stufe 4-mal weniger Kacheln. Das spart Daten am Handy und
  Kacheln im Rückfall.
- **Gemeinfreie NASA-Bilder** für den groben Globus (Zoom 0–7).

## Fehlende Bilder

In Wüsten, der Taiga oder auf dem Meer hat Esri ab Zoom ~18 keine schärferen Bilder.

- **Mit Schlüssel** (`ibasemaps-api`): Der Dienst antwortet immer mit 404 und CORS-Headern, auch ohne
  `blankTile=false`. MapLibre übergeht das still und zeigt das gröbere Bild darüber weiter.
- **Ohne Schlüssel** (`server.arcgisonline.com`): Der Dienst liefert eine graue Kachel „Map data not yet available“.
  Mit `blankTile=false` kommt stattdessen eine 404, allerdings ohne CORS-Header. Deshalb stehen in der Konsole
  CORS-Fehler, und MapLibre meldet Status 0. `isMissingTile()` in `site/js/map.js` filtert diese Meldungen.
