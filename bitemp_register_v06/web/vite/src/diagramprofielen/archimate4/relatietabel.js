// @ts-check
/**
 * archimate4/relatietabel — welke relaties ArchiMate 4 tussen twee concepten toestaat (fase 2 van
 * het plan "2026-12-03 ArchiMate 4 als M2").
 *
 * Overgenomen uit de relatietabellen van de specificatie (bijlage B.5; 42 × 42 cellen). Die staan
 * daar als figuur; ze zijn met een script uit het beeld gelezen (raster, cellen, lettervormen; de
 * vormen één keer met de hand benoemd) en gecontroleerd: elke cel heeft een O, de letters staan
 * in de volgorde van de tabel (hoofdletters eerst, elk alfabetisch) en een steekproef klopt met de
 * metamodel-figuren. Alleen de feiten (welke relatie mag), geen tekst of beeld uit het document.
 *
 * Per cel de letters van de tabel:
 *   (a) toegang · (f) stroom · (g) aggregatie en compositie · (i) toewijzing · (n) beïnvloeding ·
 *   (o) associatie · (r) realisatie · (s) specialisatie · (t) trigger · (v) bediening.
 * Een hoofdletter is een directe relatie (uit het metamodel), een kleine letter een afgeleide
 * (uit de afleidingsregels). Beide zijn toegestaan.
 */

/** De 42 concepten, in de volgorde van de tabel (per domein, zoals de specificatie). */
export const ORDE = [
  "collaboratie", "event", "functie", "grouping", "locatie", "pad",
  "proces", "rol", "service", "assessment", "driver", "goal",
  "betekenis", "outcome", "principle", "requirement", "stakeholder", "waarde",
  "capability", "koers", "resource", "waardestroom", "business-actor", "business-interface",
  "business-object", "product", "app-component", "app-interface", "data-object", "artifact",
  "communicatienetwerk", "device", "distributienetwerk", "equipment", "facility", "materiaal",
  "node", "systeemsoftware", "tech-interface", "deliverable", "plateau", "werkpakket",
];

/** Letter → de relatietypen (connector-ids) die zij toestaat. */
export const LETTER = {
  a: ["toegang"],
  f: ["stroom"],
  g: ["aggregatie", "compositie"],
  i: ["toewijzing"],
  n: ["beinvloeding"],
  o: ["associatie"],
  r: ["realisatie"],
  s: ["specialisatie"],
  t: ["trigger"],
  v: ["bediening"],
};

/**
 * Van → per doel (in de volgorde van ORDE) de letters van de cel.
 * @type {Record<string, string>}
 */
const RIJEN = {
  "collaboratie": "GOSftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv GIOfrtv Ofirtv On On Onr On Onr Onr NOR Oin On Or Or OR Or GOfitv Ofgirtv Oai Oftv GOfrtv Ofgirtv Oai Oai Oftv GOfirtv Oftv GOfirtv GOfitv Oai GOfitv GOfirtv Ofgirtv O O Oi",
  "event": "Oftv GOSftv FOTv Oafgnrstv Oftv Oftv FOTv Oftv FOTv On On Onr On Onr Onr NOR On On O O O O Oftv Oftv AO Oftv Oftv Oftv AO AO Oftv Oftv Oftv Oftv Oftv AO Oftv Oftv Oftv AO OT FOT",
  "functie": "Oftv FOTv FGOSTv Oafgnrstv Oftv Oftv FGOTv Oftv ORftv On On Onr On Onr Onr NOR On On OR OR O OR Oftv Oftv AO Oftv Oftv Oftv AO AO Oftv Oftv Oftv Oftv Oftv AO Oftv Oftv Oftv O O O",
  "grouping": "GOfrstv GOfirstv GOfirstv GOSafinrtv GOfrstv GOfrstv GOfirstv GOfirstv GOfirstv GOns GOns GOnrs GOns GOnrs GOnrs GNORs GOinrs GOns GOfirstv GOfirstv GOfrstv GOfirstv GOfirstv GOfirstv GOairs GOfrstv GOfrstv GOfirstv GOairs GOairs GOfrstv GOfirstv GOfrstv GOfirstv GOfirstv GOairs GOfirstv GOfirstv GOfirstv GOars GOfrst GOfist",
  "locatie": "GOftv GOfirtv GOfirtv GOafinrstv GOSftv GOfrtv GOfirtv GOfirtv GOfirtv GOn GOn GOnr GOn GOnr GOnr GNOR GOin GOn GOr GOr GOR GOr GOfitv GOfirtv GOai GOftv GOfrtv GOfirtv GOai GOai GOftv GOfirtv GOftv GOfirtv GOfitv GOai GOfitv GOfirtv GOfirtv GO GO GOi",
  "pad": "Oftv Oftv Oftv Oafgnrstv Oftv GORSftv Oftv Oftv Oftv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Oftv Oa Oftv Oftv Oftv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv Oftv O O O",
  "proces": "Oftv FOTv FGOTv Oafgnrstv Oftv Oftv FGOSTv Oftv ORftv On On Onr On Onr Onr NOR On On OR OR O OR Oftv Oftv AO Oftv Oftv Oftv AO AO Oftv Oftv Oftv Oftv Oftv AO Oftv Oftv Oftv O O O",
  "rol": "Oftv IOftv IOftv Oafginrstv Oftv ORftv IOftv GIOSftv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv GOfirtv Oa Oftv Oftv GOfirtv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv GOfitv O O IO",
  "service": "OVft FOTv OVft Oafgnrstv Oftv OVft OVft OVft FGOSTv On On Onr On Onr Onr NOR On On OR OR O OR OVft OVft AO Oftv OVft OVft AO AO OVft OVft OVft OVft OVft AO OVft OVft OVft O O O",
  "assessment": "O O O Ogns O O O O O GNOS NO NO NO NO NO NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "driver": "O O O Ogns O O O O O NO GNOS NO NO NO NO NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "goal": "O O O Ogns O O O O O NO NO GNOS NO NO NO NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "betekenis": "O O O Ogns O O O O O NO NO NO GNOS NO NO NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "outcome": "O O O Ognrs O O O O O NO NO NOR NO GNOS NO NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "principle": "O O O Ognrs O O O O O NO NO NOr NO NOR GNOS NO NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "requirement": "O O O Ognrs O O O O O NO NO NOr NO NOR NOR GNOS NO NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "stakeholder": "O O O Ogns O O O O O NO NO NO NO NO NO NO GNOS NO O O O O O O O O O O O O O O O O O O O O O O O O",
  "waarde": "O O O Ogns O O O O O NO NO NO NO NO NO NO NO GNOS O O O O O O O O O O O O O O O O O O O O O O O O",
  "capability": "O O O Ofgnrstv O O O O O On On Onr On Onr Onr NOR On On FGOSTV FORTV Oftv FOTV O O O O O O O O O O O O O O O O O O O O",
  "koers": "O O O Ofgnrstv O O O O O On On Onr On NOR Onr NOR On On FOTV FGOSTV Oftv FOTV O O O O O O O O O O O O O O O O O O O O",
  "resource": "O O O Ofginrstv O O O O O On On Onr On Onr Onr NOR On On IOftv IOfrtv GOSftv IOftv O O O O O O O O O O O O O O O O O O O O",
  "waardestroom": "O O O Ofgnrstv O O O O O On On Onr On Onr Onr NOR On On FOTV FORTV Oftv FGOSTV O O O O O O O O O O O O O O O O O O O O",
  "business-actor": "Oftv Ofitv Ofitv Oafginrstv Oftv ORftv Ofitv IOftv Ofirtv On On Onr On Onr Onr NOR IOn On Or Or OR Or GOSftv GOfirtv IOa Oftv Oftv Ofirtv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv Ofitv O O Oi",
  "business-interface": "Oftv Oftv Oftv Oafginrstv Oftv ORftv Oftv Oftv IOftv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv GOSftv Oa Oftv Oftv Oftv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv Oftv O O O",
  "business-object": "O O O Ognrs O O O O O On On Onr On Onr Onr NOR On On Or Or OR Or O O GOS O O O O O O O O O O O O O O OS O O",
  "product": "Oftv Ofrtv Ofrtv Oafgnrstv Oftv Ofrtv Ofrtv Ofrtv GOfrtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofrtv GOa GOSftv Ofrtv Ofrtv GOa GOa Oftv Ofrtv Oftv Ofrtv Oftv GOa Oftv Ofrtv Ofrtv O O O",
  "app-component": "Oftv Ofitv Ofitv Oafginrstv Oftv ORftv Ofitv IOftv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofirtv Oa Oftv GOSftv GOfirtv IOa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv Ofitv O O Oi",
  "app-interface": "Oftv Oftv Oftv Oafginrstv Oftv ORftv Oftv Oftv IOfrtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv ORftv Oa Oftv Oftv GOSftv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv Oftv O O O",
  "data-object": "O O O Ognrs O O O O O On On Onr On Onr Onr NOR On On Or Or OR Or O O OR O O O GOS O O O O O O O O O O OS O O",
  "artifact": "O Or Or Ognrs O Or Or Or Or On On Onr On Onr Onr NOR On On Or Or OR Or O Or OSr O OR Or ORS GOSr O OR O O O OS O OR Or OS O O",
  "communicatienetwerk": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv Ofirtv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofirtv Oa Oftv Ofrtv Ofirtv Oa Oai GOSftv GOfrtv Oftv Oftv Oftv Oa Oftv GOfirtv Ofgirtv O O Oi",
  "device": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv IOfrtv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofirtv Oa Oftv Ofrtv Ofirtv Oa IOa Oftv GOSfrtv Oftv Oftv Oftv Oa Oftv IOfrtv GOfirtv O O Oi",
  "distributienetwerk": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv Ofirtv Ofirtv On On Onr On Onr Onr NOR Oin On Or Or OR Or GOfitv Ofgirtv Oai Oftv Ofrtv Ofirtv Oa Oai Oftv Ofgirtv GOSftv GOfirtv GOfitv Oai Ofgitv Ofgirtv Ofgirtv O O Oi",
  "equipment": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv IOfrtv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofirtv Oa Oftv Ofrtv Ofirtv Oa Oai Oftv GOfrtv Oftv GOSfrtv Oftv IOa Oftv Ofirtv GOfirtv O O Oi",
  "facility": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv IOfrtv Ofirtv On On Onr On Onr Onr NOR Oin On Or Or OR Or IOftv Ofirtv Oai Oftv Ofrtv Ofirtv Oa Oai Oftv Ofgirtv Oftv GOfirtv GOSfitv Oai GIOftv Ofgirtv GOfirtv O O Oi",
  "materiaal": "O Or Or Ognrs O Or Or Or Or On On Onr On Onr Onr NOR On On Or Or OR Or O Or ORS O Or Or OSr OSr O OR O OR O GOSr O Or Or OS O O",
  "node": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv IOfrtv Ofirtv On On Onr On Onr Onr NOR Oin On Or Or OR Or Ofitv Ofirtv Oai Oftv Ofrtv Ofirtv Oa Oai Oftv GOfirtv Oftv GOfirtv GOfitv Oai GOSfitv GOfirtv GOfirtv O O Oi",
  "systeemsoftware": "Oftv Ofirtv Ofirtv Oafginrstv Oftv ORftv Ofirtv IOfrtv Ofirtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofirtv Oa Oftv Ofrtv Ofirtv Oa IOa Oftv Ofrtv Oftv Oftv Oftv Oa Oftv GIOSfrtv GOfirtv O O Oi",
  "tech-interface": "Oftv Oftv Oftv Oafginrstv Oftv ORftv Oftv Oftv IOfrtv On On Onr On Onr Onr NOR On On Or Or OR Or Oftv Ofrtv Oa Oftv Oftv ORftv Oa Oa Oftv Oftv Oftv Oftv Oftv Oa Oftv Oftv GOSftv O O O",
  "deliverable": "OR OR OR Ognrs OR OR OR OR OR On On Onr On Onr Onr NOR Onr On OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR GOS OR O",
  "plateau": "GOR GORT GOR Oafginrst GOR GOR GOR GOR GOR On On GOnr On GOnr Onr GNOR Oinr On GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR GOR Oa GOSTf Oft",
  "werkpakket": "OR FORT OR Oafgnrst OR OR OR OR OR On On Onr On Onr Onr NOR Onr On OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR OR AOR Ofrt FGOST",
};

/** @type {Record<string, Record<string, string>>} */
export const RELATIETABEL = Object.fromEntries(
  Object.entries(RIJEN).map(([van, rij]) => [van, Object.fromEntries(rij.split(" ").map((cel, i) => [ORDE[i], cel]))])
);

/** De letters van één cel ("" als een van beide geen concept van de tabel is). */
export const cel = (van, naar) => RELATIETABEL[van]?.[naar] || "";

/**
 * Mag dit relatietype van `van` naar `naar`? `direct: true` telt alleen de directe relaties.
 * @param {string} relatie - connector-id, bv. "realisatie"
 */
export function magRelatie(relatie, van, naar, { direct = false } = {}) {
  return [...cel(van, naar)].some((ch) => (!direct || ch === ch.toUpperCase()) && LETTER[ch.toLowerCase()]?.includes(relatie));
}

/**
 * De verbindingsregels van één relatietype: bronnen met dezelfde doelen delen een regel
 * (bron × doel), zodat het er tientallen zijn en geen duizenden.
 * @param {string} relatie
 * @returns {{bron: {elementTypes: string[]}, doel: {elementTypes: string[]}}[]}
 */
export function regelsVoor(relatie) {
  /** @type {Map<string, {bron: string[], doel: string[]}>} */
  const perDoelen = new Map();
  for (const van of ORDE) {
    const doel = ORDE.filter((naar) => magRelatie(relatie, van, naar));
    if (!doel.length) continue;
    const sleutel = doel.join(",");
    if (!perDoelen.has(sleutel)) perDoelen.set(sleutel, { bron: [], doel });
    perDoelen.get(sleutel).bron.push(van);
  }
  return [...perDoelen.values()].map(({ bron, doel }) => ({ bron: { elementTypes: bron }, doel: { elementTypes: doel } }));
}
