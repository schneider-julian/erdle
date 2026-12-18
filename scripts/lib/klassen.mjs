// Welche Wikidata-Klassen (P31 „ist ein(e)“) als Spielziel taugen – und wie die Art im Spiel heißt.
// Kriterium: von oben auf dem Satellitenbild erkennbar und ein fester Ort (kein Ort, keine Region, nichts Unterirdisches).
//
// TYPES: Klasse → [Bezeichnung im Spiel, Rang]. Hat ein Ort mehrere Klassen, gewinnt der kleinste Rang
// (1 = genau, 9 = allgemein). Allgemeine Klassen wie „Wahrzeichen“ lassen einen Ort zu, benennen ihn aber nur notfalls.

const T = (name, rank = 3) => [name, rank];

export const TYPES = {
  // Hochhäuser und Türme
  Q11303: T('Wolkenkratzer', 2),
  Q18142: T('Hochhaus', 3),
  Q1021645: T('Bürogebäude', 5),
  Q12518: T('Turm', 3),
  Q1440300: T('Aussichtsturm', 2),
  Q11166728: T('Fernsehturm', 2),
  Q2319498: T('Wahrzeichen', 9),
  Q853854: T('Uhrturm', 2),
  Q72926449: T('Kirchturm', 2),
  Q200334: T('Glockenturm', 2),
  Q797765: T('schiefer Turm', 1),
  Q170980: T('Obelisk', 2),
  Q202570: T('Riesenrad', 1),
  // Brücken und Dämme
  Q12280: T('Brücke', 3),
  Q537127: T('Brücke', 3),
  Q12570: T('Hängebrücke', 2),
  Q12042110: T('Brücke', 3),
  Q3397526: T('Steinbrücke', 2),
  Q158438: T('Bogenbrücke', 2),
  Q14276458: T('Bogenbrücke', 2),
  Q158555: T('Schrägseilbrücke', 2),
  Q6636777: T('Brücke', 3),
  Q7814330: T('Brücke', 3),
  Q1068842: T('Fußgängerbrücke', 2),
  Q1210334: T('Eisenbahnbrücke', 2),
  Q25297630: T('Grenzbrücke', 2),
  Q158218: T('Fachwerkbrücke', 2),
  Q1223230: T('Römerbrücke', 2),
  Q474: T('Aquädukt', 2),
  Q12323: T('Staudamm', 2),
  Q15911738: T('Wasserkraftwerk', 4),
  Q134447: T('Kernkraftwerk', 3),
  // Sport
  Q483110: T('Stadion', 2),
  Q1154710: T('Fußballstadion', 2),
  Q1049757: T('Stadion', 2),
  Q589481: T('Olympiastadion', 1),
  Q15303456: T('Rugbystadion', 2),
  Q45290083: T('Rugbystadion', 2),
  Q595452: T('Baseballstadion', 2),
  Q641226: T('Arena', 2),
  Q1763828: T('Mehrzweckhalle', 3),
  Q2338524: T('Rennstrecke', 2),
  Q1076486: T('Sportstätte', 6),
  // Paläste, Burgen, Festungen
  Q16560: T('Palast', 2),
  Q53536964: T('Königspalast', 1),
  Q751876: T('Schloss', 2),
  Q15848826: T('Stadtpalais', 2),
  Q2651004: T('Palazzo', 2),
  Q1802963: T('Herrenhaus', 3),
  Q1343246: T('Landsitz', 3),
  Q23413: T('Burg', 2),
  Q92026: T('Burg', 2),
  Q57831: T('Festung', 2),
  Q1785071: T('Fort', 2),
  Q57821: T('Festungsanlage', 3),
  Q88291: T('Zitadelle', 2),
  Q82117: T('Stadttor', 2),
  Q677678: T('Festungsstadt', 4),
  // Kirchen, Moscheen, Tempel, Gräber
  Q16970: T('Kirche', 3),
  Q1088552: T('Kirche', 3),
  Q2031836: T('Kirche', 3),
  Q317557: T('Kirche', 3),
  Q120560: T('Basilika', 2),
  Q163687: T('Basilika', 2),
  Q2977: T('Kathedrale', 2),
  Q56242215: T('Kathedrale', 2),
  Q56242225: T('Kathedrale', 2),
  Q56242250: T('Kathedrale', 2),
  Q56242235: T('Kathedrale', 2),
  Q32815: T('Moschee', 2),
  Q1454820: T('Moschee', 2),
  Q71974: T('Moscheekomplex', 2),
  Q44539: T('Tempel', 2),
  Q5393308: T('Tempel', 2),
  Q842402: T('Tempel', 2),
  Q867143: T('Tempel', 2),
  Q267596: T('Tempel', 2),
  Q44613: T('Kloster', 2),
  Q11784935: T('Kloster', 2),
  Q54074585: T('Kloster', 2),
  Q160742: T('Abtei', 2),
  Q845945: T('Schrein', 2),
  Q337986: T('Sikh-Tempel', 2),
  Q427287: T('Tempel', 2),
  Q125866682: T('Nekropole', 3),
  Q131668: T('Akropolis', 2),
  Q697295: T('Heiligtum', 3),
  Q34627: T('Synagoge', 2),
  Q162875: T('Mausoleum', 2),
  Q381885: T('Grabmal', 3),
  Q12516: T('Pyramide', 1),
  Q175582: T('Pyramide', 1),
  Q4363262: T('Pyramide', 1),
  Q180987: T('Stupa', 2),
  // Denkmäler
  Q4989906: T('Denkmal', 4),
  Q1967454: T('Nationaldenkmal', 3),
  Q29168169: T('Christusstatue', 1),
  Q5003624: T('Gedenkstätte', 4),
  Q575759: T('Kriegerdenkmal', 3),
  Q143912: T('Triumphbogen', 1),
  Q1930585: T('Siegessäule', 2),
  Q1779653: T('Kolossalstatue', 2),
  Q179700: T('Statue', 3),
  Q860861: T('Skulptur', 4),
  Q483453: T('Brunnen', 2),
  // Altertum
  Q839954: T('Ausgrabungsstätte', 5),
  Q109607: T('Ruine', 4),
  Q14752696: T('römisches Bauwerk', 4),
  Q21752084: T('römische Ausgrabung', 4),
  Q93342462: T('antike Stätte', 4),
  Q3363945: T('archäologischer Park', 4),
  Q200141: T('Nekropole', 3),
  Q755017: T('Siedlungshügel', 3),
  Q2202509: T('römische Stadt', 3),
  Q148837: T('antike Stadt', 4),
  Q15661340: T('antike Stadt', 5),
  Q54831: T('Amphitheater', 1),
  // Kultur und Staat
  Q33506: T('Museum', 4),
  Q207694: T('Kunstmuseum', 3),
  Q24699794: T('Museum', 4),
  Q17431399: T('Museum', 4),
  Q153562: T('Opernhaus', 1),
  Q24354: T('Theater', 3),
  Q1060829: T('Konzerthaus', 2),
  Q1254933: T('Sternwarte', 2),
  Q7138926: T('Parlamentsgebäude', 2),
  Q481289: T('Amtssitz', 3),
  Q25550691: T('Rathaus', 2),
  Q543654: T('Rathaus', 2),
  Q7075: T('Bibliothek', 3),
  Q27686: T('Hotel', 3),
  Q40357: T('Gefängnis', 2),
  Q35112127: T('historisches Gebäude', 6),
  Q41176: T('Gebäude', 7),
  Q811979: T('Bauwerk', 8),
  Q1497375: T('Bauensemble', 6),
  Q1497364: T('Gebäudekomplex', 6),
  // Plätze, Parks, Gärten
  Q174782: T('Platz', 2),
  Q22698: T('Park', 3),
  Q22746: T('Park', 3),
  Q1107656: T('Garten', 3),
  Q167346: T('botanischer Garten', 2),
  Q43501: T('Zoo', 2),
  Q2416723: T('Freizeitpark', 2),
  Q194195: T('Freizeitpark', 2),
  Q39614: T('Friedhof', 3),
  // Verkehr
  Q55488: T('Bahnhof', 3),
  Q18543139: T('Bahnhof', 3),
  Q55485: T('Bahnhof', 3),
  Q1339195: T('Bahnhof', 3),
  Q44782: T('Hafen', 3),
  // Natur
  Q34038: T('Wasserfall', 1),
  Q2270442: T('Wasserfall', 1),
  Q8072: T('Vulkan', 2),
  Q169358: T('Vulkan', 2),
  Q212057: T('Vulkan', 2),
  Q35666: T('Gletscher', 2),
  Q23442: T('Insel', 2),
  Q13691: T('künstliche Insel', 1),
  Q8502: T('Berg', 3),
  Q54050: T('Hügel', 3),
  // Sehr allgemein: lassen zu, benennen nur notfalls
  Q570116: T('Sehenswürdigkeit', 9),
  Q1200957: T('Sehenswürdigkeit', 9),
  Q1081138: T('historische Stätte', 8),
  Q358: T('Kulturerbe', 9),
  Q2065736: T('Kulturdenkmal', 9),
  Q811165: T('Baudenkmal', 9),
  Q210272: T('Kulturerbe', 9),
  Q9259: T('Welterbe', 9),
};

// Hat ein Kandidat eine dieser Klassen, fliegt er raus: Orte, Regionen, Flughäfen, Schutzgebiete,
// Organisationen, Unterirdisches, Straßen – und Gedenkorte von Verbrechen, die kein Spielziel sein sollen.
export const BLOCKED = new Set([
  // Siedlungen und Verwaltungseinheiten
  'Q486972', 'Q515', 'Q3957', 'Q1549591', 'Q1637706', 'Q200250', 'Q42744322', 'Q116457956', 'Q484170', 'Q747074',
  'Q532', 'Q134626', 'Q133442', 'Q133997300', 'Q7930989', 'Q89487741', 'Q902814', 'Q13539802', 'Q1852859',
  'Q125366925', 'Q16127605', 'Q498162', 'Q17343829', 'Q707813', 'Q2264924', 'Q253019', 'Q64953083', 'Q1115575',
  'Q22674925', 'Q3024240', 'Q15303838', 'Q123705', 'Q3257686', 'Q5119', 'Q1093829', 'Q15284', 'Q2039348',
  'Q1187811', 'Q26714626', 'Q1500350', 'Q15127012', 'Q2989398', 'Q3191695', 'Q1907114', 'Q174844', 'Q1867183',
  // Kurorte
  'Q4946461', 'Q6882870', 'Q1021711', 'Q2264955', 'Q12350930', 'Q1595408', 'Q990488', 'Q1526889', 'Q100341898',
  // Flughäfen
  'Q94993988', 'Q1248784', 'Q644371', 'Q106643740', 'Q695850', 'Q62447', 'Q21836433', 'Q55612991',
  // Schutzgebiete und große Naturräume
  'Q46169', 'Q34918903', 'Q473972', 'Q158454', 'Q1959314', 'Q1896949', 'Q1317754', 'Q15069452', 'Q393259',
  'Q1316973', 'Q21815132', 'Q1969226', 'Q943017', 'Q6974775', 'Q46831', 'Q23397', 'Q131681', 'Q130003',
  'Q179049', 'Q759421', 'Q2616791', 'Q194188', 'Q12284',
  // Organisationen, Hochschulen
  'Q163740', 'Q43229', 'Q708676', 'Q31855', 'Q3152824', 'Q3918', 'Q209465', 'Q2581649', 'Q4830453',
  // Unterirdisches, Straßen, Wracks
  'Q22808403', 'Q928830', 'Q14562709', 'Q55491', 'Q22808404', 'Q55490', 'Q1147171', 'Q34442', 'Q79007',
  'Q2354973', 'Q852190', 'Q35509', 'Q2232001', 'Q11269813', 'Q665247', 'Q926439',
  // Militär, Zerstörtes, Stillgelegtes
  'Q245016', 'Q19860854', 'Q74539696',
  // Konzentrations- und Vernichtungslager, Gedenkorte von Massenverbrechen
  'Q328468', 'Q152081', 'Q153813', 'Q1520311', 'Q20899246',
]);

/** Bezeichnung im Spiel für eine Liste von Klassen, oder null, wenn keine zugelassen ist. */
export function typeFor(classes) {
  let best = null;
  for (const c of classes) {
    const t = TYPES[c];
    if (t && (!best || t[1] < best[1])) best = t;
  }
  return best ? best[0] : null;
}

export const isBlocked = (classes) => classes.some((c) => BLOCKED.has(c));
