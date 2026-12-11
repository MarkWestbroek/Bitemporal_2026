// vormen.test.js — vormen van een onderdeel (1.16.0): hetzelfde onderdeel, een andere tekening.
// De KiCad-symbolen hieronder zijn zelf geschreven in het formaat van KiCad.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/bibliotheek/vormen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { andereVorm } from "./vormen.js";
import { DEFINITIE_TYPE, vormenVan, stijlVan, symboolVoorOnderdeel, controleerDefinitie, definitieVoorLibId } from "./definitie.js";
import { alsDeelVanNieuweBehuizing, opDiagram, plaatsVolgendDeel } from "./delen.js";
import { leesKicadSym, voegIeeeSamen } from "./leesKicadSym.js";
import { onderdeelMetDelen } from "../plaats.js";
import { elementTypes } from "../descriptor.js";

const verwijzing = (id) => ({ profielId: "schakeling05", elementId: id });
const pen = (naam, nr, x, y, dx, dy) => [naam, nr, x, y, dx, dy, 2];
const doos = { soort: "rechthoek", a: [-2, -2], b: [2, 2] };

/** Een poort met twee vormen: links in, rechts uit; De Morgan andersom getekend. */
const POORT = {
  id: "d_p",
  naam: "POORT",
  elementType: DEFINITIE_TYPE,
  data: {
    onderdeeltype: "ic",
    versie: "1",
    symbool: { vormen: [doos], pennen: [pen("A", "1", -4, -1, 1, 0), pen("B", "2", -4, 1, 1, 0), pen("Y", "3", 4, 0, -1, 0)] },
    vormen: { demorgan: { symbool: { vormen: [doos], pennen: [pen("A", "1", -4, -2, 1, 0), pen("B", "2", -4, 2, 1, 0), pen("Y", "3", 5, 0, -1, 0)] } } },
  },
  compartimenten: [{ compartmentType: "pootjes", velden: [["1", "A"], ["2", "B"], ["3", "Y"]].map(([nummer, naam]) => ({ naam, data: { uuid: `p${nummer}`, nummer } })) }],
};

function geplaatst(def) {
  const g = /** @type {any} */ (onderdeelMetDelen({ id: "U1", elementType: "ic", data: { definitie: verwijzing(def.id) } }, { x: 100, y: 100 }, { [def.id]: def }));
  const elements = { [def.id]: def, U1: g.element, ...Object.fromEntries(g.pootjes.map((p) => [p.element.id, p.element])) };
  const nodes = [{ elementId: "U1", position: g.positie, size: g.maat }, ...g.pootjes.map((p) => ({ elementId: p.element.id, position: p.positie, size: p.maat }))];
  return { elements, diagrams: { d: { id: "d", nodes } } };
}

test("één onderdeel: Andere vorm wisselt standaard → De Morgan → standaard; pootjes en draden blijven", () => {
  assert.deepEqual(vormenVan(POORT), ["standaard", "demorgan"]);
  const stand = geplaatst(POORT);
  const ids = Object.values(stand.elements).filter((e) => e.data?.randVan === "U1").map((e) => e.id).sort();
  const plek = (st, nr) => st.diagrams.d.nodes.find((n) => st.elements[n.elementId]?.data?.randVan === "U1" && st.elements[n.elementId].data.nummer === nr)?.position;
  const voor = plek(stand, "1");
  const w = /** @type {any} */ (andereVorm(stand.elements.U1, stand));
  assert.equal(w.vorm, "demorgan");
  const na = { elements: { ...stand.elements, ...w.zet }, diagrams: { ...stand.diagrams, ...w.diagrammen } };
  assert.equal(na.elements.U1.data.stijl, "demorgan");
  assert.deepEqual(Object.values(na.elements).filter((e) => e.data?.randVan === "U1").map((e) => e.id).sort(), ids);
  assert.notDeepEqual(plek(na, "1"), voor, "pootje 1 staat in de andere vorm ergens anders");
  assert.equal(stijlVan(na.elements.U1, POORT, na.elements), "demorgan");
  assert.equal(symboolVoorOnderdeel(na.elements.U1, na.elements).stijl, "demorgan");
  const terug = /** @type {any} */ (andereVorm(na.elements.U1, na));
  assert.equal(terug.vorm, "standaard");
  assert.equal(terug.zet.U1.data.stijl, undefined);
  // 2 (de eerste afspraak) leest als De Morgan.
  assert.equal(stijlVan({ ...stand.elements.U1, data: { ...stand.elements.U1.data, stijl: 2 } }, POORT, stand.elements), "demorgan");
});

test("controle: een vorm met andere pootjes is een fout", () => {
  const fout = { ...POORT, data: { ...POORT.data, vormen: { demorgan: { symbool: { vormen: [doos], pennen: [pen("A", "1", -4, 0, 1, 0), pen("Y", "3", 4, 0, -1, 0)] } } } } };
  assert.ok(controleerDefinitie(fout).some((m) => m.niveau === "fout" && /vorm "demorgan" heeft andere pootjes/.test(m.tekst)));
  assert.deepEqual(controleerDefinitie(POORT).filter((m) => m.niveau === "fout"), []);
});

/** Twee poorten (A, B) met De Morgan en IEEE, en een voedingsdeel (C) zonder IEEE. */
const DUO = {
  id: "d_duo",
  naam: "74LS01",
  elementType: DEFINITIE_TYPE,
  data: {
    onderdeeltype: "ic",
    versie: "1",
    bibliotheek: "Proef:74LS01",
    eenheden: 3,
    delen: [1, 2].map((n) => {
      const a = String(n * 3 - 2), y = String(n * 3);
      const std = { vormen: [doos], pennen: [pen("A", a, -4, 0, 1, 0), pen("Y", y, 4, 0, -1, 0)] };
      const dm = { vormen: [doos], pennen: [pen("A", a, -5, 0, 1, 0), pen("Y", y, 5, 0, -1, 0)] };
      const ieee = { vormen: [doos], pennen: [pen("A", a, -3, 0, 1, 0), pen("Y", y, 3, 0, -1, 0)] };
      return { eenheid: n, naam: n === 1 ? "A" : "B", symbool: std, vormen: { demorgan: { symbool: dm }, ieee: { symbool: ieee, bibliotheek: "Proef_IEEE:7401", eenheid: n } } };
    }).concat([{ eenheid: 3, naam: "C", voeding: true, symbool: { vormen: [doos], pennen: [pen("VCC", "14", 0, -4, 0, 1), pen("GND", "7", 0, 4, 0, -1)] } }]),
  },
  compartimenten: [{ compartmentType: "pootjes", velden: [["1", "A", 1], ["3", "Y", 1], ["4", "A", 2], ["6", "Y", 2], ["7", "GND", 3], ["14", "VCC", 3]].map(([nummer, naam, eenheid]) => ({ naam, data: { uuid: `q${nummer}`, nummer, eenheid } })) }],
};

test("meerdelig: De Morgan per deel, IEEE voor de hele behuizing; het voedingsdeel houdt zijn vorm", () => {
  const start = { elements: { d_duo: DUO }, diagrams: { d: { id: "d", nodes: [] } } };
  const meer = /** @type {any} */ (alsDeelVanNieuweBehuizing({ id: "U", elementType: "ic", data: { definitie: verwijzing("d_duo") } }, start.elements));
  let stand = (() => { const w = /** @type {any} */ (opDiagram(meer.deel, { x: 0, y: 0 }, start, "d", { [meer.behuizing.id]: meer.behuizing })); return { elements: { ...start.elements, ...w.zet }, diagrams: { ...start.diagrams, ...w.diagrammen } }; })();
  const pas = (w) => (stand = { elements: { ...stand.elements, ...w.zet }, diagrams: { ...stand.diagrams, ...w.diagrammen } });
  pas(/** @type {any} */ (plaatsVolgendDeel(stand.elements.U, stand, "d")));
  pas(/** @type {any} */ (plaatsVolgendDeel(stand.elements.U, stand, "d")));
  const deel = (n) => Object.values(stand.elements).find((e) => e.data?.eenheid === n);
  const bid = meer.behuizing.id;
  assert.deepEqual(vormenVan(DUO, 1), ["standaard", "demorgan", "ieee"]);
  assert.deepEqual(vormenVan(DUO, 3), ["standaard"]);
  // A → De Morgan: alleen A.
  const dm = /** @type {any} */ (andereVorm(deel(1), stand));
  assert.equal(dm.vorm, "demorgan");
  assert.deepEqual(dm.onderdelen, [deel(1).id]);
  pas(dm);
  assert.equal(stijlVan(deel(1), DUO, stand.elements), "demorgan");
  assert.equal(stijlVan(deel(2), DUO, stand.elements), null);
  // A → IEEE: op de behuizing; A en B tekenen in IEEE, het voedingsdeel blijft standaard.
  const ieee = /** @type {any} */ (andereVorm(deel(1), stand));
  assert.equal(ieee.vorm, "ieee");
  pas(ieee);
  assert.equal(stand.elements[bid].data.stijl, "ieee");
  assert.equal(deel(1).data.stijl, undefined);
  assert.deepEqual([1, 2, 3].map((n) => stijlVan(deel(n), DUO, stand.elements)), ["ieee", "ieee", null]);
  const s = /** @type {any} */ (symboolVoorOnderdeel(deel(2), stand.elements));
  assert.deepEqual([s.libId, s.eenheid, s.stijl], ["Proef_IEEE:7401", 2, "ieee"]);
  // Weer terug: de behuizing laat IEEE los.
  pas(/** @type {any} */ (andereVorm(deel(2), stand)));
  assert.equal(stand.elements[bid].data.stijl, undefined);
  assert.equal(stijlVan(deel(1), DUO, stand.elements), null);
  // De import vindt de definitie ook bij het IEEE-lib_id.
  assert.deepEqual(definitieVoorLibId("Proef_IEEE:7401", stand.elements), { definitie: DUO, stijl: "ieee" });
  assert.deepEqual(definitieVoorLibId("Proef:74LS01", stand.elements), { definitie: DUO, stijl: null });
  assert.ok(elementTypes.find((t) => t.id === "onderdeel").acties.some((a) => a.id === "andere-vorm" && a.omschrijving));
});

// ── De lezer ──────────────────────────────────────────────────────────
const kpin = (soort, x, y, hoek, naam, nummer) => `(pin ${soort} line (at ${x} ${y} ${hoek}) (length 2.54) (name "${naam}" (effects (font (size 1.27 1.27)))) (number "${nummer}" (effects (font (size 1.27 1.27)))))`;
const lijn = `(polyline (pts (xy -2.54 2.54) (xy 2.54 0) (xy -2.54 -2.54)) (stroke (width 0.254) (type default)) (fill (type background)))`;
const boog = `(arc (start -2.54 2.54) (mid 0 0) (end -2.54 -2.54) (stroke (width 0.254) (type default)) (fill (type none)))`;

test("de lezer: De Morgan (stijl 2) uit hetzelfde symbool wordt een vorm", () => {
  const LIB = `(kicad_symbol_lib (version 20251024) (generator "proef")
    (symbol "NIET" (property "Reference" "U" (at 0 0 0)) (property "Value" "NIET" (at 0 0 0))
      (symbol "NIET_1_1" ${lijn} ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "2")})
      (symbol "NIET_1_2" ${boog} ${kpin("input", -7.62, 0, 0, "A", "1")} ${kpin("output", 7.62, 0, 180, "Y", "2")})))`;
  const [d] = leesKicadSym(LIB, { bibliotheek: "Proef" }).definities;
  assert.deepEqual(vormenVan(d), ["standaard", "demorgan"]);
  const x = (sym, nr) => sym.pennen.find((p) => p[1] === nr)[2];
  assert.equal(x(d.data.symbool, "1"), -4);
  assert.equal(x(d.data.vormen.demorgan.symbool, "1"), -6);
  assert.deepEqual(controleerDefinitie(d).filter((m) => m.niveau === "fout"), []);
});

test("de lezer: een IEEE-symbool hoort bij de definities met dezelfde naam zonder familie en dezelfde pootjes", () => {
  const STD = `(kicad_symbol_lib (version 20251024) (generator "proef")
    (symbol "74LS01" (property "Reference" "U" (at 0 0 0)) (property "Value" "74LS01" (at 0 0 0))
      (symbol "74LS01_1_1" ${lijn} ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "3")})
      (symbol "74LS01_2_1" ${lijn} ${kpin("input", -5.08, 0, 0, "A", "4")} ${kpin("output", 5.08, 0, 180, "Y", "6")})
      (symbol "74LS01_3_0" ${kpin("power_in", 0, 5.08, 270, "VCC", "14")} ${kpin("power_in", 0, -5.08, 90, "GND", "7")}))
    (symbol "74HC01" (extends "74LS01") (property "Reference" "U" (at 0 0 0)) (property "Value" "74HC01" (at 0 0 0)))
    (symbol "74LS99" (property "Reference" "U" (at 0 0 0)) (property "Value" "74LS99" (at 0 0 0))
      (symbol "74LS99_1_1" ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "2")})))`;
  const IEEE = `(kicad_symbol_lib (version 20251024) (generator "proef")
    (symbol "7401" (property "Reference" "U" (at 0 0 0)) (property "Value" "7401" (at 0 0 0))
      (symbol "7401_0_1" ${kpin("power_in", 0, 7.62, 270, "VCC", "14")} ${kpin("power_in", 0, -7.62, 90, "GND", "7")})
      (symbol "7401_1_1" (rectangle (start -2.54 2.54) (end 2.54 -2.54) (stroke (width 0.254) (type default)) (fill (type none))) ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "3")})
      (symbol "7401_2_1" (rectangle (start -2.54 2.54) (end 2.54 -2.54) (stroke (width 0.254) (type default)) (fill (type none))) ${kpin("input", -5.08, 0, 0, "A", "4")} ${kpin("output", 5.08, 0, 180, "Y", "6")}))
    (symbol "7499" (property "Reference" "U" (at 0 0 0)) (property "Value" "7499" (at 0 0 0))
      (symbol "7499_1_1" ${kpin("input", -5.08, 0, 0, "A", "1")} ${kpin("output", 5.08, 0, 180, "Y", "3")})))`;
  const defs = [...leesKicadSym(STD, { bibliotheek: "Proef" }).definities, ...leesKicadSym(IEEE, { bibliotheek: "Proef_IEEE" }).definities];
  const { definities, samengevoegd } = voegIeeeSamen(defs);
  assert.deepEqual(samengevoegd, ["Proef_IEEE:7401"]);
  const ls = definities.find((d) => d.data.bibliotheek === "Proef:74LS01");
  const hc = definities.find((d) => d.data.bibliotheek === "Proef:74HC01");
  for (const d of [ls, hc]) {
    assert.deepEqual(vormenVan(d, 1), ["standaard", "ieee"]);
    assert.deepEqual(vormenVan(d, 3), ["standaard"], "het voedingsdeel heeft geen IEEE-vorm");
    // De IEEE-vorm tekent alleen de pootjes van het deel, niet de gedeelde voeding.
    assert.deepEqual(d.data.delen[0].vormen.ieee.symbool.pennen.map((p) => p[1]).sort(), ["1", "3"]);
    assert.equal(d.data.delen[0].vormen.ieee.bibliotheek, "Proef_IEEE:7401");
    assert.deepEqual(controleerDefinitie(d).filter((m) => m.niveau === "fout"), []);
  }
  // 7499 heeft andere pootjes dan 74LS99: geen vorm, een eigen definitie.
  assert.ok(definities.some((d) => d.data.bibliotheek === "Proef_IEEE:7499"));
  assert.ok(!definities.some((d) => d.data.bibliotheek === "Proef_IEEE:7401"));
});
