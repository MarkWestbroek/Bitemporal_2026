// geheelDeel.test.js — puur-uml 2.0.0: aggregatie en compositie zoals EA (deel = bron, geheel =
// doel, ruit aan het doel), met de migratie van oude modellen (plan "Geheel en deel — UML zoals EA").
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/puur-uml/geheelDeel.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { migreerGeheelDeel, nieuwGeheelDeel, spiegelLijn, telOudeRichting } from "./geheelDeel.js";
import { puurUmlDiagramType } from "./index.js";
import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import { wijstNaarOuder } from "../../diagramcore/types/layoutStijl.js";
import { boomRelatiesVan, boomOuderVan, hangOmOnder, waaromNietOnder } from "../../diagramcore/model/omhangen.js";
import { tekenDiagram } from "../../diagramcore/tekenaar/index.js";

/** Een model van vóór 2.0.0: Auto ◆— Wiel (geheel = bron). */
const oud = () => ({
  elements: {
    auto: { id: "auto", naam: "Auto", elementType: "klasse", compartimenten: [], data: {} },
    wiel: { id: "wiel", naam: "Wiel", elementType: "klasse", compartimenten: [], data: {} },
    c1: {
      id: "c1", naam: "", elementType: "compositie", source: "auto", target: "wiel", compartimenten: [],
      data: { bronKardinaliteit: "1", doelKardinaliteit: "4", doelRolNaam: "wielen", doelNavigeerbaar: "ja", beschrijving: "x" },
    },
    a1: { id: "a1", naam: "", elementType: "associatie", source: "auto", target: "wiel", compartimenten: [], data: { doelKardinaliteit: "*" } },
  },
  diagrams: {
    d1: {
      id: "d1", naam: "D", nodes: [{ elementId: "auto", position: { x: 0, y: 0 } }, { elementId: "wiel", position: { x: 0, y: 300 } }],
      lijnen: {
        c1: { knikken: [{ x: 1, y: 1 }, { x: 2, y: 2 }], sourceHandle: "source-bottom", targetHandle: "target-top", labelOffsets: { bron: { x: 5, y: 0 }, midden: { x: 1, y: 1 } }, vorm: "hoekig" },
        a1: { knikken: [{ x: 9, y: 9 }] },
      },
    },
  },
});

test("migratie: bron en doel wisselen, de uiteinden mee, het merkteken erbij", () => {
  const uit = migreerGeheelDeel(oud());
  const c = uit.elements.c1;
  assert.equal(c.source, "wiel", "bron = het deel");
  assert.equal(c.target, "auto", "doel = het geheel");
  assert.equal(c.geheelAanDoel, true);
  assert.deepEqual(c.data, { doelKardinaliteit: "1", bronKardinaliteit: "4", bronRolNaam: "wielen", bronNavigeerbaar: "ja", beschrijving: "x" });
  // De lijn op het diagram: knikken achterstevoren, vaste zijden en labels per kant gewisseld.
  assert.deepEqual(uit.diagrams.d1.lijnen.c1, {
    knikken: [{ x: 2, y: 2 }, { x: 1, y: 1 }], sourceHandle: "source-top", targetHandle: "target-bottom",
    labelOffsets: { midden: { x: 1, y: 1 }, doel: { x: 5, y: 0 } }, vorm: "hoekig",
  });
  // Een associatie blijft zoals hij is.
  assert.deepEqual(uit.elements.a1, oud().elements.a1);
  assert.deepEqual(uit.diagrams.d1.lijnen.a1, { knikken: [{ x: 9, y: 9 }] });
  assert.equal(uit.elements.a1.source, "auto");
});

test("migratie is idempotent: met het merkteken niets meer te doen", () => {
  const een = migreerGeheelDeel(oud());
  assert.equal(migreerGeheelDeel(een), null);
  assert.equal(telOudeRichting(oud()), 1);
  assert.equal(telOudeRichting(een), 0);
});

test("boomstijl: de lat gaat mee naar het geheel (nu het doel)", () => {
  assert.equal(spiegelLijn({ vorm: "boom" }).boomOuder, "doel");
  assert.equal(spiegelLijn({ vorm: "boom", boomOuder: "doel" }).boomOuder, undefined);
});

test("nieuw = al goed: de hook nieuwElement merkt, de store laat laden ongemoeid", () => {
  assert.equal(nieuwGeheelDeel(oud().elements.c1).geheelAanDoel, true);
  assert.equal(nieuwGeheelDeel(oud().elements.a1).geheelAanDoel, undefined);
  const useStore = createDiagramStore({ nieuwElement: puurUmlDiagramType.hooks.nieuwElement });
  useStore.getState().laadModel(oud());
  assert.equal(useStore.getState().elements.c1.geheelAanDoel, undefined, "laden: geen merkteken (de migratie beslist)");
  useStore.getState().addElement({ id: "c2", elementType: "aggregatie", source: "wiel", target: "auto", compartimenten: [], data: {} });
  assert.equal(useStore.getState().elements.c2.geheelAanDoel, true, "toevoegen: gemerkt");
  useStore.getState().updateElement("a1", { elementType: "compositie" });
  assert.equal(useStore.getState().elements.a1.geheelAanDoel, true, "type wisselen naar compositie: gemerkt");
});

test("descriptor: ruit aan het doel, de compositie wijst naar de ouder, de boom omgekeerd", () => {
  const comp = puurUmlDiagramType.elementTypes.find((e) => e.id === "compositie");
  assert.equal(comp.edgePresentatie.markerEnd, "ruit");
  assert.equal(comp.edgePresentatie.markerStart, undefined);
  assert.equal(wijstNaarOuder(comp), true);
  assert.deepEqual(puurUmlDiagramType.hierarchie, ["bevat", { type: "compositie", omgekeerd: true }]);
  assert.equal(puurUmlDiagramType.versie, "2.0.0");
});

test("omhangen met een omgekeerde hiërarchie: het kind is de bron, de ouder het doel", () => {
  const typen = {
    klasse: { id: "klasse" },
    deelVan: { id: "deelVan", isConnector: true, aard: "insluiting", bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
  };
  const hier = [{ type: "deelVan", omgekeerd: true }];
  const useStore = createDiagramStore();
  const s = useStore.getState();
  for (const id of ["a", "b", "c"]) s.addElement({ id, naam: id, elementType: "klasse", compartimenten: [], data: {} });
  assert.equal(hangOmOnder(useStore, typen, hier, "b", "a").ok, true);
  const rel = boomRelatiesVan(useStore.getState().elements, typen, hier, "b");
  assert.equal(rel.length, 1);
  assert.equal(rel[0].source, "b");
  assert.equal(rel[0].target, "a");
  assert.equal(boomOuderVan(hier, rel[0]), "a");
  // Kring: a onder b kan niet meer.
  assert.equal(waaromNietOnder(useStore.getState().elements, typen, hier, "a", "b"), "kring");
  // Verhuizen: b onder c haalt de relatie naar a weg.
  assert.equal(hangOmOnder(useStore, typen, hier, "b", "c").ok, true);
  const na = boomRelatiesVan(useStore.getState().elements, typen, hier, "b");
  assert.deepEqual(na.map((r) => [r.source, r.target]), [["b", "c"]]);
});

test("tekenaar: een oud model krijgt de ruit aan het geheel, nu het einde van de lijn", () => {
  const m = oud();
  const d = { ...m.diagrams.d1, lijnen: {}, nodes: [{ elementId: "auto", position: { x: 0, y: 0 }, size: { width: 120, height: 60 } }, { elementId: "wiel", position: { x: 0, y: 300 }, size: { width: 120, height: 60 } }] };
  const { boom } = tekenDiagram({ diagram: d, elements: m.elements, descriptor: puurUmlDiagramType, idPrefix: "t" });
  const alle = [];
  const loop = (n) => { if (!n || typeof n !== "object") return; alle.push(n); for (const k of n.kinderen || []) loop(k); };
  loop(boom);
  const ruit = alle.find((n) => n.tag === "polygon" && n.attrs?.points && alle.some((p) => p.tag === "path" && p.attrs?.["data-connector-id"] === "c1"));
  assert.ok(ruit, "een ruit");
  // De ruit ligt bij Auto (het geheel, bovenaan: y tussen 0 en 60+lengte), niet bij Wiel (y ≥ 300).
  const ys = ruit.attrs.points.split(" ").map((p) => Number(p.split(",")[1]));
  assert.ok(Math.max(...ys) < 120, `ruit bij het geheel, niet bij het deel (${ruit.attrs.points})`);
});
