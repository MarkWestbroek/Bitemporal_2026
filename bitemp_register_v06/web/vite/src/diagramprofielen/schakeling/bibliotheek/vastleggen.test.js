// vastleggen.test.js — een getekend onderdeel vastleggen in de bibliotheek (1.12.0), en bijwerken
// van een onderdeel uit KiCad zonder zijn tekening te overschrijven.
// Het KiCad-symbool hieronder is zelf geschreven in het formaat van KiCad (niet uit KiCad overgenomen).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/vastleggen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { vastleggen, bronInhoudVan, pootjesVanOnderdeel } from "./vastleggen.js";
import { werkBij, isBij, uitKicadIngelezen, controleerOnderdeelTegenDefinitie } from "./bijwerken.js";
import { DEFINITIE_TYPE, pootjesVan, symboolVanDefinitie, controleerDefinitie } from "./definitie.js";
import { onderdeelMetDelen, standaardSymbool } from "../plaats.js";
import { elementTypes } from "../descriptor.js";

let teller = 0;
const maakUuid = () => `uuid-${++teller}`;

/** Een hier geplaatst onderdeel met zijn pootjes, als elements. */
function geplaatst(id, elementType, data = {}) {
  const g = /** @type {any} */ (onderdeelMetDelen({ id, elementType, data }, { x: 100, y: 100 }, {}));
  return { [id]: g.element, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
}

test("hier getekend: een opamp wordt een definitie met zijn pootjes en het opamp-symbool, en verwijst er meteen naar", () => {
  const elements = geplaatst("U1", "opamp", { waarde: "TL071" });
  const pootjes = pootjesVanOnderdeel(elements.U1, elements);
  // De gebruiker gaf een pootje een functie; die gaat mee.
  elements[pootjes[0].id] = { ...pootjes[0], data: { ...pootjes[0].data, functie: "niet-inverterende ingang" } };
  const uit = /** @type {any} */ (vastleggen(elements.U1, { elements }, { maakUuid }));
  assert.ok(uit?.nieuw);
  assert.equal(uit.definitieId, "def_tl071");
  const def = uit.zet.def_tl071;
  assert.equal(def.elementType, DEFINITIE_TYPE);
  assert.equal(def.naam, "TL071");
  assert.equal(def.data.onderdeeltype, "opamp");
  assert.deepEqual(pootjesVan(def).map((p) => p.nummer), pootjes.map((p) => String(p.data.nummer)));
  assert.equal(pootjesVan(def)[0].functie, "niet-inverterende ingang");
  // De tekening is het opamp-symbool: zelfde pennen (plek en richting), de namen van de pootjes.
  const std = standaardSymbool("opamp");
  assert.deepEqual(def.data.symbool.pennen.map((p) => p.slice(1)), std.pennen.map((p) => p.slice(1)));
  assert.deepEqual(controleerDefinitie(def).filter((m) => m.niveau === "fout"), []);
  // Het onderdeel verwijst ernaar en is bij; zijn pootjes hangen aan hun veld.
  const na = { ...elements, ...uit.zet };
  assert.equal(na.U1.data.definitie.elementId, "def_tl071");
  assert.ok(isBij(na.U1, na));
  assert.deepEqual(controleerOnderdeelTegenDefinitie(na.U1, { elements: na }), []);
  for (const p of pootjesVanOnderdeel(na.U1, na)) assert.ok(p.data.definitieVeld?.startsWith("uuid-"));
  // Nog een keer: het verwijst al naar een definitie, dus niets te doen.
  assert.equal(vastleggen(na.U1, { elements: na }, { maakUuid }), null);
});

test("hier getekend: een eigen naam botst niet met een bestaande definitie; zonder waarde heet hij naar zijn soort", () => {
  const elements = { ...geplaatst("U1", "ic", { waarde: "TL071" }), def_tl071: { id: "def_tl071", elementType: DEFINITIE_TYPE, naam: "TL071", compartimenten: [], data: {} } };
  assert.equal(vastleggen(elements.U1, { elements }, { maakUuid })?.definitieId, "def_tl071_2");
  const zonder = geplaatst("U2", "ic");
  const uit = /** @type {any} */ (vastleggen(zonder.U2, { elements: zonder }, { maakUuid }));
  assert.equal(uit.definitieId, "def_ic");
  // Het standaard-IC: acht pootjes, symbool met dezelfde nummers.
  assert.equal(symboolVanDefinitie(uit.zet.def_ic).pennen.length, 8);
});

test("zonder pootjes of als het zelf een definitie is: niets", () => {
  assert.equal(vastleggen({ id: "X", elementType: "ic", data: {} }, { elements: {} }), null);
  assert.equal(vastleggen({ id: "d", elementType: DEFINITIE_TYPE, data: {} }, { elements: {} }), null);
});

// Een onderdeel uit KiCad: blad "bl", bronbestand 1, met het symbool Proef:CHIP4 in lib_symbols.
const pin = (soort, x, y, hoek, naam, nummer) => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const SCH = `(kicad_sch (version 20250114) (generator "proef")
  (lib_symbols
    (symbol "Proef:CHIP4" (property "Reference" "U" (at 0 0 0)) (property "Value" "CHIP4" (at 0 0 0)) (property "Footprint" "Package_DIP:DIP-4" (at 0 0 0))
      (symbol "CHIP4_0_1" (rectangle (start -5.08 5.08) (end 5.08 -5.08) (stroke (width 0.254) (type default)) (fill (type background))))
      (symbol "CHIP4_1_1" ${pin("input", -7.62, 2.54, 0, "IN", "1")} ${pin("power_in", 0, -7.62, 90, "GND", "2")} ${pin("output", 7.62, 2.54, 180, "OUT", "3")} ${pin("power_in", 0, 7.62, 270, "VCC", "4")}))))`;

function uitKicad() {
  const id = "bl:b1:aaaa-1111";
  const elements = {
    "bl:bron:1": { id: "bl:bron:1", elementType: "bronbestand", data: { inhoud: SCH } },
    [id]: { id, naam: "U1", elementType: "ic", data: { bibliotheek: "Proef:CHIP4", kicadStand: { rot: 90 }, symbool: { getekend: "uit het bestand" } } },
  };
  for (const [nr, naam] of [["1", "IN"], ["2", "GND"], ["3", "OUT"], ["4", "VCC"]]) elements[`${id}_p${nr}`] = { id: `${id}_p${nr}`, naam: nr === "1" ? "1" : naam, elementType: "pootje", data: { randVan: id, nummer: nr, soort: "passief" } };
  return { id, elements };
}

test("uit KiCad: de definitie komt uit het symbool in het bronbestand; bestaat ze al, dan alleen de verwijzing", () => {
  const { id, elements } = uitKicad();
  assert.equal(bronInhoudVan(elements[id], elements), SCH);
  const uit = /** @type {any} */ (vastleggen(elements[id], { elements }, { maakUuid }));
  assert.equal(uit.definitieId, "kicad_Proef_CHIP4");
  assert.ok(uit.nieuw);
  const def = uit.zet.kicad_Proef_CHIP4;
  assert.equal(def.data.bibliotheek, "Proef:CHIP4");
  assert.ok(def.data.kicadSymbool?.includes("Proef:CHIP4"));
  assert.deepEqual(pootjesVan(def).map((p) => [p.nummer, p.naam, p.soort]), [["1", "IN", "ingang"], ["2", "GND", "voeding in"], ["3", "OUT", "uitgang"], ["4", "VCC", "voeding in"]]);
  // De tekening van het onderdeel blijft die uit het bestand.
  assert.deepEqual(uit.zet[id].data.symbool, { getekend: "uit het bestand" });

  // Een tweede onderdeel met hetzelfde lib_id: geen nieuwe definitie.
  const na = { ...elements, ...uit.zet };
  const tweede = { ...elements[id], id: "bl:b1:bbbb-2222", data: { ...elements[id].data } };
  na[tweede.id] = tweede;
  na[`${tweede.id}_p1`] = { id: `${tweede.id}_p1`, naam: "IN", elementType: "pootje", data: { randVan: tweede.id, nummer: "1" } };
  const ook = /** @type {any} */ (vastleggen(tweede, { elements: na }, { maakUuid }));
  assert.equal(ook.nieuw, false);
  assert.equal(ook.zet.kicad_Proef_CHIP4, undefined);
  assert.equal(ook.zet[tweede.id].data.definitie.elementId, "kicad_Proef_CHIP4");
});

test("bijwerken van een onderdeel uit KiCad: tekening, stand en plekken blijven; pootjes krijgen naam, soort en veld", () => {
  const { id, elements } = uitKicad();
  const def = /** @type {any} */ (vastleggen(elements[id], { elements }, { maakUuid })).zet.kicad_Proef_CHIP4;
  // Het onderdeel verwijst naar de definitie maar is nog niet bijgewerkt (bv. gekoppeld door de import).
  const stand = { ...elements, kicad_Proef_CHIP4: def, [id]: { ...elements[id], data: { ...elements[id].data, definitie: { profielId: "schakeling05", elementId: def.id } } } };
  assert.ok(uitKicadIngelezen(stand[id], stand));
  const uit = /** @type {any} */ (werkBij(stand[id], { elements: stand, diagrams: { d: { id: "d", nodes: [{ elementId: id, position: { x: 1, y: 2 }, size: { width: 3, height: 4 } }] } } }));
  assert.deepEqual(uit.diagrammen, {});
  assert.deepEqual(uit.wis, []);
  assert.deepEqual(uit.zet[id].data.symbool, { getekend: "uit het bestand" });
  assert.deepEqual(uit.zet[id].data.kicadStand, { rot: 90 });
  assert.equal(uit.zet[id].data.stand, undefined);
  assert.equal(uit.zet[`${id}_p1`].naam, "IN");
  assert.equal(uit.zet[`${id}_p1`].data.soort, "ingang");
  assert.ok(uit.zet[`${id}_p1`].data.definitieVeld);
  assert.ok(isBij(uit.zet[id], { ...stand, ...uit.zet }));
});

test("descriptor: de handeling Vastleggen staat op het onderdeel; de knoppen Onderdeel en IC bieden de definities aan", () => {
  const onderdeel = elementTypes.find((t) => t.id === "onderdeel");
  assert.ok(onderdeel.acties.some((a) => a.id === "vastleggen-in-bibliotheek" && a.omschrijving));
  const kies = onderdeel.hooks.keuzeBijPlaatsen;
  const def = { id: "d1", elementType: DEFINITIE_TYPE, naam: "NE555", data: { onderdeeltype: "ic", bibliotheek: "Timer:NE555P" } };
  assert.equal(kies("onderdeel", { elements: {} }), null); // geen definities: meteen plaatsen
  assert.equal(kies("weerstand", { elements: { d1: def } }), null); // een weerstand plaats je meteen
  const spec = kies("ic", { elements: { d1: def } });
  assert.equal(spec.opties.length, 1);
  assert.match(spec.opties[0].label, /NE555 — Timer:NE555P/);
  assert.ok(spec.zonder);
  assert.deepEqual(spec.naarElement("d1"), { elementType: "ic", data: { definitie: { profielId: "schakeling05", elementId: "d1" }, waarde: "NE555", bibliotheek: "Timer:NE555P" } });
});
