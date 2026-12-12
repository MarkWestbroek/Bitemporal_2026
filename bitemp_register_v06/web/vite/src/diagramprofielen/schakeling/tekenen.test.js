// tekenen.test.js — wat een gebaar op het canvas met het model doet: een onderdeel plaatsen
// (symbool, pootjes, de volgende vrije naam), een draad trekken (een net met aansluitingen),
// loslaten op een draad (aansluiten op dat net) en netten samenvoegen.
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/schakeling/tekenen.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { createDiagramStore } from "../../diagramcore/model/createDiagramStore.js";
import { normaliseerErfenis, kopieVoorNormalisatie } from "../../diagramcore/types/erfenis.js";
import { schakelingDiagramType } from "./descriptor.js";
import { onderdeelMetDelen, volgendeReferentie, standaardSymbool, draaiOnderdeel } from "./plaats.js";
import { symboolPerGroepje } from "./bedraad.js";
import { verbindAansluiting, sluitAanOpLijn, voegNettenSamen, netVan, pasToe, legDradenOpnieuw, legDraden, legAlleDraden, labelErbij, volgendeNetnaam, symboolPerPootje, symbolenPerPootje } from "./bedraad.js";
import { netlijstVan, controleerPootje } from "./controle.js";
import { routeTussen, puntOpRoute, knikNaarPunt } from "./route.js";
import { dradenOpVoorkomen, splitsingen } from "./vormen.js";
import { maakVeld, routeOpVeld, legBoom } from "./router.js";

const dt = kopieVoorNormalisatie(schakelingDiagramType);
assert.deepEqual(normaliseerErfenis(dt), []);
const type = (id) => dt.elementTypes.find((t) => t.id === id);
const D = "d1";

/** Een store met een leeg diagram; `plaats` doet wat de taakbalk doet (element, voorkomen, hook). */
function tafel() {
  const store = createDiagramStore();
  store.getState().addDiagram({ id: D, naam: "Proef", diagramType: "schakeling" });
  let n = 0;
  const plaats = (elementType, x, y, extra = {}) => {
    const el = { id: `e${++n}`, naam: "", elementType, compartimenten: [], data: {}, ...extra };
    store.getState().addElement(el);
    store.getState().addElementToDiagram(D, el.id, { x, y }, { meerdereVoorkomens: true });
    type(elementType).hooks?.naPlaatsen?.(store.getState().elements[el.id], { s: store.getState(), diagramId: D, positie: { x, y }, klik: null });
    return el.id;
  };
  /** Trek een lijn zoals het canvas: de aansluiting toevoegen, dan de hook. */
  const trek = (source, target) => {
    const conn = { id: `c${++n}`, naam: "", elementType: "draad", source, target, compartimenten: [], data: {} };
    store.getState().addElement(conn);
    type("draad").hooks.naVerbinden(conn, { s: store.getState(), diagramId: D });
    return conn.id;
  };
  const st = () => store.getState();
  const pootje = (deel, nummer) => `${deel}_p${nummer}`;
  const netlijst = () => netlijstVan(st().elements).map((x) => x.leden.join(" ")).sort();
  return { store, st, plaats, trek, pootje, netlijst };
}

test("een onderdeel plaatsen: symbool, pootjes op de rand en de volgende vrije naam", () => {
  const { st, plaats, pootje } = tafel();
  const r1 = plaats("weerstand", 103, 207);
  const r2 = plaats("weerstand", 300, 200);
  const t1 = plaats("transistor", 500, 200);
  assert.deepEqual([st().elements[r1].naam, st().elements[r2].naam, st().elements[t1].naam], ["R1", "R2", "T1"]);
  assert.ok(st().elements[r1].data.symbool.paden.length, "het symbool is getekend");
  // Twee pootjes, gelijkwaardig, op het onderdeel (randVan) en relatief geplaatst.
  const p = [st().elements[pootje(r1, 1)], st().elements[pootje(r1, 2)]];
  assert.deepEqual(p.map((x) => [x.elementType, x.data.randVan, x.data.uitwisselbaar]), [["pootje", r1, "a"], ["pootje", r1, "a"]]);
  const nodes = st().diagrams[D].nodes;
  const host = nodes.find((n) => n.elementId === r1);
  const links = nodes.find((n) => n.elementId === pootje(r1, 1));
  // Het aansluitpunt (midden van het pootje) ligt op het raster van 10 px, links op de rand.
  assert.deepEqual([(host.position.x + links.position.x + 3) % 10, (host.position.y + links.position.y + 3) % 10], [0, 0]);
  assert.equal(links.position.x, -3);
  // Het vak ligt zelf ook op het raster (hoek en maat): de Studio sleept de hoek naar het raster
  // (DiagramType.raster = 10), en dan blijven de pootjes van elk symbool op één lijn te leggen.
  assert.deepEqual(host.size, { width: 60, height: 20 });
  assert.equal(schakelingDiagramType.raster, 10);
  for (const id of [r1, r2, t1]) {
    const n = nodes.find((x) => x.elementId === id);
    assert.deepEqual([n.position.x % 10, n.position.y % 10, n.size.width % 10, n.size.height % 10], [0, 0, 0, 0], id);
    for (const pn of nodes.filter((x) => st().elements[x.elementId].data?.randVan === id)) assert.deepEqual([(pn.position.x + 3) % 10, (pn.position.y + 3) % 10], [0, 0]);
  }
  assert.equal(nodes.filter((n) => st().elements[n.elementId].data?.randVan === t1).length, 3, "een transistor heeft er drie");
  // Geen symbool voor wat geen onderdeel met vaste pootjes is.
  assert.equal(standaardSymbool("subschakeling"), null);
  assert.equal(onderdeelMetDelen({ id: "x", elementType: "subschakeling" }, { x: 0, y: 0 }, {}), null);
  // Een onderdeel dat zijn symbool al heeft (import) krijgt er geen tweede set pootjes bij.
  assert.equal(onderdeelMetDelen(st().elements[r1], { x: 0, y: 0 }, st().elements), null);
});

test("de volgende vrije naam: het hoogste nummer plus één, per soort", () => {
  const els = { a: { id: "a", naam: "R1" }, b: { id: "b", naam: "R7" }, c: { id: "c", naam: "U2A", data: { referentie: "U2" } }, d: { id: "d", naam: "C3" }, e: { id: "e", naam: "R99", source: "x" } };
  assert.equal(volgendeReferentie("weerstand", els), "R8");
  assert.equal(volgendeReferentie("condensator", els), "C4");
  assert.equal(volgendeReferentie("opamp", els), "U3");
  assert.equal(volgendeReferentie("transistor", els), "T1");
  assert.equal(volgendeReferentie("weerstand", els, "b"), "R2", "het element zelf telt niet mee");
});

test("een draad van pootje naar pootje wordt een net met twee aansluitingen", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const r1 = plaats("weerstand", 100, 100);
  const r2 = plaats("weerstand", 300, 100);
  const c = trek(pootje(r1, 2), pootje(r2, 1));
  const netten = Object.values(st().elements).filter((e) => e.elementType === "net");
  assert.equal(netten.length, 1);
  assert.equal(st().elements[c].target, netten[0].id, "de getekende lijn is nu een aansluiting op het net");
  assert.deepEqual(netlijst(), ["R1:2 R2:1"]);
  // Het net staat op het diagram, tussen de twee pootjes op dezelfde hoogte, zonder stip (twee draden).
  const d = st().diagrams[D];
  const node = d.nodes.find((n) => n.elementId === netten[0].id);
  assert.ok(node);
  assert.equal(dradenOpVoorkomen({ element: netten[0], diagram: d, elementen: st().elements, node, maat: { w: 8, h: 8 } }).length, 2);
  for (const e of Object.values(st().elements)) if (e.elementType === "pootje") assert.deepEqual(controleerPootje(e, { elements: st().elements }).filter((m) => /eindigt op dit pootje/.test(m.tekst)), []);
});

test("verder tekenen: aansluiten op een bestaand net, en dubbel tekenen doet niets", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 100), plaats("weerstand", 200, 300)];
  trek(pootje(r1, 2), pootje(r2, 1));
  // Een derde pootje naar een pootje dat al aan het net hangt: het sluit aan op dát net.
  trek(pootje(r3, 1), pootje(r1, 2));
  assert.deepEqual(netlijst(), ["R1:2 R2:1 R3:1"]);
  assert.equal(Object.values(st().elements).filter((e) => e.elementType === "net").length, 1);
  // Andersom getrokken (van het pootje dat al hangt naar een los pootje) werkt hetzelfde.
  const r4 = plaats("weerstand", 400, 300);
  trek(pootje(r1, 2), pootje(r4, 1));
  assert.deepEqual(netlijst(), ["R1:2 R2:1 R3:1 R4:1"]);
  // Nog een keer dezelfde draad: geen tweede aansluiting.
  const voor = Object.keys(st().elements).length;
  trek(pootje(r3, 1), pootje(r2, 1));
  assert.equal(Object.keys(st().elements).length, voor);
  // Van een net naar een pootje getrokken: omgedraaid tot pootje → net.
  const net = Object.values(st().elements).find((e) => e.elementType === "net").id;
  const c = trek(net, pootje(r4, 2));
  assert.deepEqual([st().elements[c].source, st().elements[c].target], [pootje(r4, 2), net]);
});

test("twee netten verbinden voegt ze samen; aarde wint, twee namen gaan niet samen", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3, r4] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 100), plaats("weerstand", 100, 300), plaats("weerstand", 300, 300)];
  trek(pootje(r1, 2), pootje(r2, 1));
  trek(pootje(r3, 2), pootje(r4, 1));
  assert.equal(netlijst().length, 2);
  trek(pootje(r1, 2), pootje(r3, 2));
  assert.deepEqual(netlijst(), ["R1:2 R2:1 R3:2 R4:1"]);
  assert.equal(Object.values(st().elements).filter((e) => e.elementType === "net").length, 1);
  // Beide punten staan nog op het diagram, nu als twee voorkomens van het ene net.
  const net = Object.values(st().elements).find((e) => e.elementType === "net");
  const d = st().diagrams[D];
  assert.equal(d.nodes.filter((n) => n.elementId === net.id).length, 2);
  for (const paar of Object.values(d.connectorVoorkomens)) assert.ok(d.nodes.some((n) => (n.nodeId ?? n.elementId) === paar.doelNodeId));

  // Aarde wint van een gewoon net: het net wordt aarde.
  const gnd = plaats("aarde", 500, 300, { naam: "GND" });
  trek(pootje(r4, 1), gnd);
  assert.equal(Object.values(st().elements).filter((e) => e.elementType === "net").length, 0);
  assert.deepEqual(netlijstVan(st().elements).map((n) => [n.naam, n.soort]), [["GND", "aarde"]]);
  // Aarde en +5V gaan niet samen: er verandert niets aan de netten.
  const v = plaats("voeding", 500, 100, { naam: "+5V" });
  assert.equal(voegNettenSamen(st().elements, st().diagrams, gnd, v), null);
});

test("loslaten op een draad: het punt schuift naar de aftakking en wordt een stip", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100), plaats("weerstand", 250, 300)];
  const lijn = trek(pootje(r1, 2), pootje(r2, 1));
  const net = Object.values(st().elements).find((e) => e.elementType === "net");
  const hook = dt.hooks.naVerbindenMetLijn;
  assert.equal(hook({ bronId: pootje(r3, 1), connectorId: lijn, punt: { x: 283, y: 108 } }, { s: st(), diagramId: D }), true);
  assert.deepEqual(netlijst(), ["R1:2 R2:1 R3:1"]);
  const d = st().diagrams[D];
  const node = d.nodes.find((n) => n.elementId === net.id);
  // Het punt ligt op de draad, waar de nieuwe draad er werkelijk op uitkomt: R3 pootje 1 wijst
  // naar links en komt dus links van de losplek omhoog (het punt verhuist naar de aftakking).
  assert.deepEqual([node.position.x + 4, node.position.y + 4], [230, 110], "het punt ligt op de aftakking, op het raster");
  const drie = dradenOpVoorkomen({ element: net, diagram: d, elementen: st().elements, node, maat: { w: 8, h: 8 } });
  assert.equal(drie.length, 3, "drie draden");
  assert.deepEqual(splitsingen(drie), { stippen: [], opPunt: true }, "één stip, op het punt zelf");
  // Hetzelfde pootje nog eens op die draad: er is niets te doen, en er verandert niets.
  const voor = JSON.stringify(st().elements);
  assert.equal(hook({ bronId: pootje(r3, 1), connectorId: lijn, punt: { x: 200, y: 108 } }, { s: st(), diagramId: D }), false);
  assert.equal(JSON.stringify(st().elements), voor);
  // Een vierde draad op een punt dat al een stip is: de draad verlaat het pootje in zijn eigen
  // richting (naar links, van R4 af) en loopt om het onderdeel heen naar het net (router.js).
  const r4 = plaats("weerstand", 250, 400);
  assert.equal(hook({ bronId: pootje(r4, 1), connectorId: lijn, punt: { x: 201, y: 109 } }, { s: st(), diagramId: D }), true);
  const nieuw = Object.values(st().elements).find((e) => e.elementType === "draad" && e.source === pootje(r4, 1));
  const stip = st().diagrams[D].nodes.find((n) => n.elementId === net.id).position;
  const d4 = st().diagrams[D];
  const [knik] = d4.lijnen[nieuw.id].knikken;
  const p4 = d4.nodes.find((n) => n.elementId === pootje(r4, 1));
  const g4 = d4.nodes.find((n) => n.elementId === r4);
  assert.equal(knik.y, p4.position.y + g4.position.y + 3, "het pootje links gaat eerst opzij");
  assert.ok(knik.x < p4.position.x + g4.position.x, "naar links, van het onderdeel af");
  assert.ok(stip, "het punt van het net ligt er nog");
  // Een lijn die geen draad is, of een onbekende bron: niets.
  assert.equal(sluitAanOpLijn({ bronId: "weg", connectorId: lijn, punt: { x: 0, y: 0 } }, st(), D), null);
  assert.equal(netVan(st().elements, pootje(r4, 1)), net.id);
  assert.equal(pasToe(st(), null), false);
});

test("uit een plan: een aansluiting die op een pootje eindigt meldt de controle", () => {
  const { st, plaats, pootje } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 100)];
  st().addElement({ id: "fout", naam: "", elementType: "draad", source: pootje(r1, 2), target: pootje(r2, 1), compartimenten: [], data: {} });
  assert.match(controleerPootje(st().elements[pootje(r2, 1)], { elements: st().elements })[0].tekst, /eindigt op dit pootje/);
  // De hook op het canvas maakt er alsnog een net van.
  pasToe(st(), verbindAansluiting(st().elements.fout, st(), D));
  assert.deepEqual(controleerPootje(st().elements[pootje(r2, 1)], { elements: st().elements }), []);
});

test("aansluiten op een net dat niet (meer) op het diagram staat zet het er weer op", () => {
  // Marks El test (09-12): het punt van een net was van het diagram gehaald; elke nieuwe draad
  // naar een pootje van dat net kwam wel in het model, maar bleef onzichtbaar.
  const { st, plaats, trek, pootje } = tafel();
  const r1 = plaats("weerstand", 100, 200);
  const r2 = plaats("weerstand", 300, 300);
  const r3 = plaats("weerstand", 500, 400);
  trek(pootje(r1, 2), pootje(r2, 1));
  const net = netVan(st().elements, pootje(r1, 2));
  const d = st().diagrams[D];
  st().patchDiagrammen({ zet: { [D]: { ...d, nodes: d.nodes.filter((n) => n.elementId !== net) } } });
  trek(pootje(r3, 1), pootje(r2, 1));
  assert.equal(netVan(st().elements, pootje(r3, 1)), net, "het derde pootje hangt aan hetzelfde net");
  assert.equal(st().diagrams[D].nodes.filter((n) => n.elementId === net).length, 1, "het net staat weer op het diagram");
});

test("een onderdeel uit het model: zijn pootjes gaan mee, en een naamloos net waar niets meer aan hangt", () => {
  const { st, plaats, trek, pootje } = tafel();
  const r1 = plaats("weerstand", 100, 200);
  const r2 = plaats("weerstand", 300, 300);
  const r3 = plaats("weerstand", 500, 400);
  trek(pootje(r1, 2), pootje(r2, 1));
  trek(pootje(r3, 1), pootje(r2, 1));
  const net = netVan(st().elements, pootje(r1, 2));
  const weg = (id) => {
    const el = st().elements[id];
    st().deleteElement(id);
    type(el.elementType).hooks.naVerwijderen(el, { s: st() });
  };
  weg(r1);
  assert.equal(st().elements[pootje(r1, 1)], undefined, "de pootjes van R1 zijn weg");
  assert.ok(st().elements[net], "het net houdt R2 en R3");
  assert.equal(st().diagrams[D].nodes.some((n) => n.elementId === pootje(r1, 2)), false, "ook van het diagram");
  weg(r2);
  weg(r3);
  assert.deepEqual(Object.keys(st().elements), [], "niets blijft achter");
});

test("draaien en spiegelen: het symbool en de pootjes draaien om het midden, de netlijst blijft", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const r1 = plaats("weerstand", 100, 200);
  const t1 = plaats("transistor", 300, 200);
  trek(pootje(r1, 2), pootje(t1, 1));
  const voorLijst = netlijst();
  const node = (id) => st().diagrams[D].nodes.find((n) => n.elementId === id);
  const midden = (id) => ({ x: node(id).position.x + node(id).size.width / 2, y: node(id).position.y + node(id).size.height / 2 });
  const abs = (deel, nr) => ({ x: node(deel).position.x + node(pootje(deel, nr)).position.x + 3, y: node(deel).position.y + node(pootje(deel, nr)).position.y + 3 });
  const actie = (id) => type("weerstand").acties.find((a) => a.id === id);
  const [m0, a0, b0] = [midden(r1), abs(r1, 1), abs(r1, 2)];
  assert.equal(a0.y, b0.y, "een weerstand ligt eerst plat");

  // Kwartslag rechts: hij staat, de pootjes boven elkaar, het midden op zijn plek, alles op het raster.
  assert.equal(actie("draai-rechts").doe(st().elements[r1], { s: st(), diagramId: D }), true);
  assert.deepEqual(st().elements[r1].data.stand, { rot: 90, spiegel: false });
  assert.deepEqual(node(r1).size, { width: 20, height: 60 });
  assert.deepEqual(midden(r1), m0);
  assert.equal(abs(r1, 1).x, abs(r1, 2).x);
  assert.deepEqual([abs(r1, 1).x % 10, abs(r1, 1).y % 10], [0, 0]);
  // Vier kwartslagen is rond; links maakt rechts ongedaan.
  for (let i = 0; i < 3; i++) actie("draai-rechts").doe(st().elements[r1], { s: st(), diagramId: D });
  assert.deepEqual([abs(r1, 1), abs(r1, 2), st().elements[r1].data.stand.rot], [a0, b0, 0]);
  actie("draai-links").doe(st().elements[r1], { s: st(), diagramId: D });
  assert.equal(st().elements[r1].data.stand.rot, 270);
  actie("draai-rechts").doe(st().elements[r1], { s: st(), diagramId: D });

  // Spiegelen verwisselt links en rechts.
  actie("spiegel").doe(st().elements[r1], { s: st(), diagramId: D });
  assert.deepEqual([abs(r1, 1), abs(r1, 2)], [b0, a0]);
  // De schakeling is dezelfde gebleven.
  assert.deepEqual(netlijst(), voorLijst);

  // Een onderdeel zonder stand (uit KiCad of een voorbeeld) blijft zoals het is.
  const { stand: _weg, ...zonder } = st().elements[t1].data;
  assert.equal(draaiOnderdeel({ ...st().elements[t1], data: zonder }, { kwartslag: 1 }, st(), D), null);
});

test("een draad met een klik per hoek: het punt van het net ligt op de laatste hoek, de rest zijn knikken", () => {
  const { st, plaats, pootje, store } = tafel();
  const r1 = plaats("weerstand", 100, 200);
  const r2 = plaats("weerstand", 400, 400);
  const conn = { id: "c_h", naam: "", elementType: "draad", source: pootje(r1, 2), target: pootje(r2, 1), compartimenten: [], data: {} };
  store.getState().addElement(conn);
  const hoeken = [{ x: 200, y: 210 }, { x: 200, y: 300 }, { x: 300, y: 300 }];
  type("draad").hooks.naVerbinden(conn, { s: st(), diagramId: D, knikken: hoeken });
  const net = netVan(st().elements, pootje(r1, 2));
  const punt = st().diagrams[D].nodes.find((n) => n.elementId === net);
  assert.deepEqual({ x: punt.position.x + 4, y: punt.position.y + 4 }, hoeken[2]);
  assert.deepEqual(st().diagrams[D].lijnen.c_h.knikken, hoeken.slice(0, 2));
});

test("draden opnieuw leggen: de knikken gaan weg en het punt ligt weer op de hoek; het model blijft", () => {
  const { st, plaats, pootje, store, netlijst } = tafel();
  const r1 = plaats("weerstand", 100, 200);
  const r2 = plaats("weerstand", 400, 400);
  const conn = { id: "c_h", naam: "", elementType: "draad", source: pootje(r1, 2), target: pootje(r2, 1), compartimenten: [], data: {} };
  store.getState().addElement(conn);
  type("draad").hooks.naVerbinden(conn, { s: st(), diagramId: D, knikken: [{ x: 200, y: 210 }, { x: 200, y: 300 }, { x: 300, y: 300 }] });
  const net = st().elements[netVan(st().elements, pootje(r1, 2))];
  const voor = JSON.stringify(st().elements);
  const lijst = netlijst();
  // De handeling staat op het net, en aarde en voeding erven haar.
  for (const id of ["net", "aarde", "voeding", "weerstand"]) assert.ok(type(id).acties.some((a) => a.id === "leg-opnieuw"), id);
  type("net").acties.find((a) => a.id === "leg-opnieuw").doe(net, { s: st(), diagramId: D, nodeId: net.id });
  const d = st().diagrams[D];
  const punt = d.nodes.find((n) => n.elementId === net.id);
  const midden = (id) => {
    const n = d.nodes.find((k) => k.elementId === id);
    const g = d.nodes.find((k) => k.elementId === st().elements[id].data.randVan);
    return { x: n.position.x + g.position.x + 3, y: n.position.y + g.position.y + 3 };
  };
  // Twee pootjes die naar elkaar toe wijzen op verschillende hoogte: een Z. Het punt van het net
  // ligt midden op het staande stuk; elke draad heeft één hoek, op de hoogte van zijn pootje.
  const [pa, pb] = [midden(pootje(r1, 2)), midden(pootje(r2, 1))];
  const mx = Math.round((pa.x + pb.x) / 20) * 10;
  assert.deepEqual({ x: punt.position.x + 4, y: punt.position.y + 4 }, { x: mx, y: Math.round((pa.y + pb.y) / 20) * 10 });
  assert.deepEqual(d.lijnen.c_h.knikken, [{ x: mx, y: pa.y }]);
  const tweede = Object.values(st().elements).find((e) => e.elementType === "draad" && e.source === pootje(r2, 1));
  assert.deepEqual(d.lijnen[tweede.id].knikken, [{ x: mx, y: pb.y }]);
  assert.equal(JSON.stringify(st().elements), voor, "alleen weergave");
  assert.deepEqual(netlijst(), lijst);
  // Nog een keer: er is niets te doen.
  assert.equal(legDradenOpnieuw(net, st(), D, net.id), null);
  // Op het onderdeel: de draden aan zijn pootjes leggen zich opnieuw.
  store.getState().patchDiagrammen({ zet: { [D]: { ...st().diagrams[D], lijnen: { c_h: { knikken: [{ x: 1, y: 2 }] } } } } });
  assert.ok(pasToe(st(), legDradenOpnieuw(st().elements[r1], st(), D)));
  assert.deepEqual(st().diagrams[D].lijnen.c_h.knikken, [{ x: mx, y: pa.y }]);
});

test("label erbij: hetzelfde net staat er nog een keer, met een naam; de draden blijven waar ze lagen", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100)];
  trek(pootje(r1, 2), pootje(r2, 1));
  const net = () => Object.values(st().elements).find((e) => e.elementType === "net");
  const lijst = netlijst();
  assert.equal(volgendeNetnaam(st().elements), "N1");
  assert.ok(pasToe(st(), labelErbij(net(), st(), D, net().id, "vk2")));
  assert.equal(net().naam, "N1", "een naamloos net krijgt een naam: anders zie je niet dat het hetzelfde net is");
  const d = st().diagrams[D];
  const voorkomens = d.nodes.filter((n) => n.elementId === net().id);
  assert.equal(voorkomens.length, 2);
  assert.deepEqual([voorkomens[1].position.x % 10, voorkomens[1].position.y % 10], [6, 6], "het midden op het raster");
  // De twee draden zitten vast aan het eerste voorkomen: daar blijft het punt met twee draden.
  const eerste = voorkomens[0];
  assert.equal(dradenOpVoorkomen({ element: net(), diagram: d, elementen: st().elements, node: eerste, maat: { w: 8, h: 8 } }).length, 2);
  assert.equal(dradenOpVoorkomen({ element: net(), diagram: d, elementen: st().elements, node: voorkomens[1], maat: { w: 8, h: 8 } }).length, 0);
  assert.deepEqual(netlijst(), lijst, "dezelfde schakeling");
  // Een derde label: de naam blijft, de plek is een andere.
  assert.ok(pasToe(st(), labelErbij(net(), st(), D, net().id, "vk3")));
  assert.equal(net().naam, "N1");
  const drie = st().diagrams[D].nodes.filter((n) => n.elementId === net().id);
  assert.equal(new Set(drie.map((n) => `${n.position.x},${n.position.y}`)).size, 3);
  // Een draad naar het tweede label sluit een derde pootje aan op hetzelfde net.
  const r3 = plaats("weerstand", 250, 300);
  trek(pootje(r3, 1), net().id);
  assert.deepEqual(netlijst(), ["R1:2 R2:1 R3:1"]);
  assert.equal(volgendeNetnaam(st().elements), "N2");
});

test("route: recht, een L of een Z; de draad verlaat het pootje in zijn eigen richting", () => {
  const [links, rechts, boven, onder] = [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }];
  // Op één lijn: recht, het punt in het midden.
  assert.deepEqual(routeTussen({ x: 100, y: 50 }, rechts, { x: 300, y: 50 }, links), [{ x: 100, y: 50 }, { x: 300, y: 50 }]);
  assert.deepEqual(puntOpRoute([{ x: 100, y: 50 }, { x: 300, y: 50 }]), { punt: { x: 200, y: 50 }, knikkenA: [], knikkenB: [] });
  // Een pootje naar rechts en een pootje naar boven: een L met de hoek recht boven het tweede.
  const l = routeTussen({ x: 100, y: 50 }, rechts, { x: 300, y: 200 }, boven);
  assert.deepEqual(l, [{ x: 100, y: 50 }, { x: 300, y: 50 }, { x: 300, y: 200 }]);
  assert.deepEqual(puntOpRoute(l), { punt: { x: 300, y: 50 }, knikkenA: [], knikkenB: [] });
  // Omgekeerd (het eerste naar onder, het tweede naar links): de andere hoek.
  assert.deepEqual(routeTussen({ x: 100, y: 50 }, onder, { x: 300, y: 200 }, links)[1], { x: 100, y: 200 });
  // Twee pootjes die naar elkaar wijzen: een Z met het staande stuk in het midden.
  const z = routeTussen({ x: 100, y: 50 }, rechts, { x: 300, y: 200 }, links);
  assert.deepEqual(z, [{ x: 100, y: 50 }, { x: 200, y: 50 }, { x: 200, y: 200 }, { x: 300, y: 200 }]);
  assert.deepEqual(puntOpRoute(z), { punt: { x: 200, y: 130 }, knikkenA: [{ x: 200, y: 50 }], knikkenB: [{ x: 200, y: 200 }] });
  // Twee pootjes die dezelfde kant op wijzen: een U, twee rasterstappen naar buiten.
  assert.deepEqual(routeTussen({ x: 100, y: 200 }, links, { x: 150, y: 50 }, links), [{ x: 100, y: 200 }, { x: 80, y: 200 }, { x: 80, y: 50 }, { x: 150, y: 50 }]);
  // Twee pootjes die van elkaar af wijzen: een omweg, niet door de onderdelen heen.
  const om = routeTussen({ x: 100, y: 50 }, links, { x: 300, y: 200 }, rechts);
  assert.deepEqual([om[1], om[om.length - 2]], [{ x: 80, y: 50 }, { x: 320, y: 200 }]);
  // Naar een punt dat vastligt: recht, of één hoek in de richting van het pootje.
  assert.deepEqual(knikNaarPunt({ x: 100, y: 50 }, rechts, { x: 300, y: 50 }), []);
  assert.deepEqual(knikNaarPunt({ x: 100, y: 50 }, rechts, { x: 300, y: 200 }), [{ x: 300, y: 50 }]);
  assert.deepEqual(knikNaarPunt({ x: 100, y: 50 }, onder, { x: 300, y: 200 }), [{ x: 100, y: 200 }]);
});

test("een draad tussen twee pootjes ligt recht: het punt van het net schuift mee met het onderdeel", () => {
  const { st, plaats, trek, pootje, store } = tafel();
  // Twee weerstanden op bijna dezelfde hoogte (niet op het raster): geen knikje, maar een nette Z.
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100)];
  trek(pootje(r1, 2), pootje(r2, 1));
  const net = Object.values(st().elements).find((e) => e.elementType === "net");
  const punt = () => {
    const n = st().diagrams[D].nodes.find((k) => k.elementId === net.id);
    return { x: n.position.x + 4, y: n.position.y + 4 };
  };
  const pen = (id) => {
    const d = st().diagrams[D];
    const n = d.nodes.find((k) => k.elementId === id);
    const g = d.nodes.find((k) => k.elementId === st().elements[id].data.randVan);
    return { x: n.position.x + g.position.x + 3, y: n.position.y + g.position.y + 3 };
  };
  // Op één lijn: geen knikken, het punt op de lijn.
  assert.equal(punt().y, pen(pootje(r1, 2)).y);
  assert.deepEqual(st().diagrams[D].lijnen || {}, {});
  // R2 gaat omlaag: na het leggen is het een Z, het punt midden op het staande stuk.
  store.getState().updateNodePositions(D, { [r2]: { x: 400, y: 260 } });
  assert.ok(pasToe(st(), legDraden([r2], st(), D)));
  const [a, b] = [pen(pootje(r1, 2)), pen(pootje(r2, 1))];
  assert.equal(punt().x, Math.round((a.x + b.x) / 20) * 10);
  assert.ok(punt().y > a.y && punt().y < b.y);
  const knikken = Object.values(st().diagrams[D].lijnen).map((l) => l.knikken);
  assert.deepEqual(knikken.map((k) => k.length), [1, 1]);
  // Het punt zelf verslepen: het blijft liggen waar je het neerzet, de draden lopen ernaartoe.
  const node = st().diagrams[D].nodes.find((k) => k.elementId === net.id);
  store.getState().patchDiagrammen({ zet: { [D]: { ...st().diagrams[D], nodes: st().diagrams[D].nodes.map((n) => (n === node ? { ...n, position: { x: 296, y: 46 } } : n)) } } });
  pasToe(st(), legDraden([net.id], st(), D, { versleept: true }));
  assert.deepEqual(punt(), { x: 300, y: 50 });
  // Daarna het onderdeel verplaatsen legt de draad weer zelf.
  assert.ok(pasToe(st(), legDraden([r1], st(), D)));
  assert.ok(punt().y >= a.y);
});

test("na verplaatsen: de draden van het onderdeel leggen zich opnieuw; een versleept punt blijft liggen", () => {
  const { st, plaats, trek, pootje, store } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100)];
  trek(pootje(r1, 2), pootje(r2, 1));
  const net = Object.values(st().elements).find((e) => e.elementType === "net");
  const punt = () => st().diagrams[D].nodes.find((k) => k.elementId === net.id).position;
  const hook = dt.hooks.naVerplaatsen;
  // De motor meldt alleen het onderdeel, niet zijn pootjes.
  store.getState().updateNodePositions(D, { [r2]: { x: 400, y: 260 } });
  assert.equal(hook([{ nodeId: r2, elementId: r2 }], { s: st(), diagramId: D }), true);
  assert.equal(Object.values(st().diagrams[D].lijnen).length, 2, "een Z: elke draad één hoek");
  // Het punt zelf versleept: het blijft liggen.
  store.getState().updateNodePositions(D, { [net.id]: { x: 296, y: 46 } });
  hook([{ nodeId: net.id, elementId: net.id }], { s: st(), diagramId: D });
  assert.deepEqual(punt(), { x: 296, y: 46 });
  // Niets verplaatst dat draden heeft: niets te doen.
  const r3 = plaats("weerstand", 100, 400);
  assert.equal(hook([{ nodeId: r3, elementId: r3 }], { s: st(), diagramId: D }), false);
});

// ── Stap 3: om onderdelen heen (router.js) ──────────────────────────────────────────────────

test("router: om een onderdeel heen, haaks over een andere draad, en een net als boom", () => {
  const [links, rechts] = [{ x: -1, y: 0 }, { x: 1, y: 0 }];
  const blok = { x: 200, y: 0, w: 100, h: 100 };
  // Recht zou door het blok gaan: de draad loopt eromheen en raakt het nergens.
  const veld = maakVeld({ obstakels: [blok], punten: [{ x: 100, y: 50 }, { x: 400, y: 50 }] });
  const om = routeOpVeld(veld, { punt: { x: 100, y: 50 }, richting: rechts }, { punt: { x: 400, y: 50 }, richting: links });
  assert.equal(om.length, 6, "vier hoeken: uit, omhoog of omlaag, erlangs, terug");
  for (let i = 1; i < om.length; i++) {
    assert.ok(om[i].x === om[i - 1].x || om[i].y === om[i - 1].y, "haaks");
    const binnen = Math.max(om[i].x, om[i - 1].x) >= blok.x && Math.min(om[i].x, om[i - 1].x) <= blok.x + blok.w && Math.max(om[i].y, om[i - 1].y) >= blok.y && Math.min(om[i].y, om[i - 1].y) <= blok.y + blok.h;
    assert.equal(binnen, false, "niet door of langs de rand van het blok");
  }
  // Zonder obstakel: recht.
  const leeg = maakVeld({ punten: [{ x: 100, y: 50 }, { x: 400, y: 50 }] });
  assert.deepEqual(routeOpVeld(leeg, { punt: { x: 100, y: 50 }, richting: rechts }, { punt: { x: 400, y: 50 }, richting: links }), [{ x: 100, y: 50 }, { x: 400, y: 50 }]);
  // Een draad van een ander net ligt dwars: kruisen mag (recht eroverheen), eroverheen lopen niet.
  const dwars = maakVeld({ draden: [[{ x: 250, y: -100 }, { x: 250, y: 200 }]], punten: [{ x: 100, y: 50 }, { x: 400, y: 50 }] });
  assert.deepEqual(routeOpVeld(dwars, { punt: { x: 100, y: 50 }, richting: rechts }, { punt: { x: 400, y: 50 }, richting: links }).length, 2);
  const erover = maakVeld({ draden: [[{ x: 150, y: 50 }, { x: 350, y: 50 }]], punten: [{ x: 100, y: 50 }, { x: 400, y: 50 }] });
  const langs = routeOpVeld(erover, { punt: { x: 100, y: 50 }, richting: rechts }, { punt: { x: 400, y: 50 }, richting: links });
  assert.ok(langs.length > 2 && langs.some((p) => p.y !== 50), "niet over de andere draad heen");
  // Een net met drie pootjes: de derde takt af op de draad tussen de eerste twee; daar ligt het punt.
  const drie = [{ punt: { x: 100, y: 50 }, richting: rechts }, { punt: { x: 400, y: 50 }, richting: links }, { punt: { x: 250, y: 200 }, richting: { x: 0, y: -1 } }];
  const boom = legBoom(maakVeld({ punten: drie.map((p) => p.punt) }), drie, null);
  assert.deepEqual(boom.punt, { x: 250, y: 50 });
  assert.deepEqual(boom.knikken, [[], [], []], "drie rechte draden naar de aftakking");
  // Ligt het punt vast, dan lopen de draden daarheen.
  const vast = legBoom(maakVeld({ punten: [...drie.map((p) => p.punt), { x: 200, y: 50 }] }), drie, { punt: { x: 200, y: 50 } });
  assert.deepEqual(vast.punt, { x: 200, y: 50 });
  assert.deepEqual(vast.knikken[0], []);
});

test("een draad gaat om een onderdeel heen, ook naar een aardesymbool aan de andere kant", () => {
  const { st, plaats, trek, pootje } = tafel();
  const u1 = plaats("ic", 200, 200);
  const gnd = plaats("aarde", 420, 260);
  const pootjes = Object.values(st().elements).filter((e) => e.elementType === "pootje" && e.data.randVan === u1);
  const d0 = st().diagrams[D];
  const host = d0.nodes.find((n) => n.elementId === u1);
  // Een pootje aan de linkerkant van de chip: de aarde staat rechts, de chip zit ertussen.
  const linker = pootjes.find((p) => d0.nodes.find((n) => n.elementId === p.id).position.x < 10);
  trek(linker.id, gnd);
  const d = st().diagrams[D];
  const draad = Object.values(st().elements).find((e) => e.elementType === "draad" && e.source === linker.id);
  const pn = d.nodes.find((n) => n.elementId === linker.id);
  const gn = d.nodes.find((n) => n.elementId === gnd);
  const punten = [{ x: pn.position.x + host.position.x + 3, y: pn.position.y + host.position.y + 3 }, ...(d.lijnen?.[draad.id]?.knikken || []), { x: gn.position.x + 10, y: gn.position.y + 12 }];
  assert.ok(punten.length >= 4, "een omweg");
  assert.ok(punten[1].x < punten[0].x, "de draad verlaat het pootje naar links");
  for (let i = 1; i < punten.length; i++) {
    const [a, b] = [punten[i - 1], punten[i]];
    assert.ok(Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5, "haaks");
    const door = Math.max(a.x, b.x) > host.position.x && Math.min(a.x, b.x) < host.position.x + host.size.width && Math.max(a.y, b.y) > host.position.y && Math.min(a.y, b.y) < host.position.y + host.size.height;
    assert.equal(door, false, "niet door de chip");
  }
  // De draad komt van boven op het aardesymbool uit.
  assert.equal(punten[punten.length - 2].x, punten[punten.length - 1].x);
  assert.ok(punten[punten.length - 2].y < punten[punten.length - 1].y);
  void pootje;
});

test("naast het raster: een onderdeel en het punt van een net schuiven erop; een versleepte stip wordt de aftakking", () => {
  const { st, plaats, trek, pootje, store } = tafel();
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 400, 100), plaats("weerstand", 250, 300)];
  trek(pootje(r1, 2), pootje(r2, 1));
  const net = Object.values(st().elements).find((e) => e.elementType === "net");
  trek(pootje(r3, 1), net.id);
  // R2 staat naast het raster (van vóór het vaste raster), en de gebruiker versleept de stip:
  // het canvas zet de hóék van het voorkomen op het raster, het midden ligt er dan 4 px naast.
  const d0 = st().diagrams[D];
  store.getState().patchDiagrammen({ zet: { [D]: { ...d0, nodes: d0.nodes.map((n) => (n.elementId === r2 ? { ...n, position: { x: 396.5, y: 102 } } : n.elementId === net.id ? { ...n, position: { x: 300, y: 200 } } : n)) } } });
  assert.equal(dt.hooks.naVerplaatsen([{ nodeId: net.id, elementId: net.id }], { s: st(), diagramId: D }), true);
  const d = st().diagrams[D];
  const plek = (id) => d.nodes.find((n) => n.elementId === id).position;
  assert.deepEqual(plek(r2), { x: 400, y: 100 }, "het onderdeel staat op het raster");
  assert.deepEqual(plek(net.id), { x: 296, y: 196 }, "het midden van de stip ligt op het raster");
  const node = d.nodes.find((n) => n.elementId === net.id);
  const draden = dradenOpVoorkomen({ element: net, diagram: d, elementen: st().elements, node, maat: { w: 8, h: 8 } });
  // Alle draden komen recht op de stip uit, en de stip is de aftakking (geen los eind).
  for (const x of draden) for (let i = 1; i < x.punten.length; i++) assert.ok(x.punten[i].x === x.punten[i - 1].x || x.punten[i].y === x.punten[i - 1].y, "haaks");
  assert.equal(splitsingen(draden).opPunt, true);
  // Een vastgelegd voorkomen van de bron dat achterloopt (de draad is omgehangen) wordt rechtgezet.
  const draad = Object.values(st().elements).find((e) => e.elementType === "draad" && e.source === pootje(r1, 2));
  store.getState().patchDiagrammen({ zet: { [D]: { ...d, connectorVoorkomens: { ...(d.connectorVoorkomens || {}), [draad.id]: { bronNodeId: pootje(r1, 1), doelNodeId: net.id } } } } });
  assert.ok(pasToe(st(), legDraden([net.id], st(), D)));
  assert.equal(st().diagrams[D].connectorVoorkomens[draad.id].bronNodeId, pootje(r1, 2));
});

test("alle draden van een diagram opnieuw leggen: haaks, om de onderdelen heen, en daarna is er niets meer te doen", () => {
  const { st, plaats, trek, pootje, store, netlijst } = tafel();
  const u1 = plaats("ic", 200, 260);
  const [c1, r1, r2] = [plaats("condensator", 210, 130), plaats("weerstand", 430, 300), plaats("weerstand", 60, 420)];
  const [v, gnd] = [plaats("voeding", 400, 40, { naam: "+5V" }), plaats("aarde", 520, 330)];
  trek(pootje(u1, 1), pootje(c1, 1));
  trek(pootje(c1, 2), pootje(u1, 8));
  trek(pootje(r1, 1), pootje(u1, 8));
  trek(pootje(r1, 2), pootje(u1, 5));
  trek(pootje(u1, 4), gnd);
  trek(pootje(r2, 1), gnd);
  trek(pootje(r2, 2), v);
  // Gooi de ligging door elkaar: handwerk dwars door de chip.
  const d0 = st().diagrams[D];
  const draden = Object.values(st().elements).filter((e) => e.elementType === "draad");
  store.getState().patchDiagrammen({ zet: { [D]: { ...d0, lijnen: Object.fromEntries(draden.map((e) => [e.id, { knikken: [{ x: 250, y: 300 }] }])) } } });
  const lijst = netlijst();
  assert.ok(pasToe(st(), legAlleDraden(st(), D)));
  assert.deepEqual(netlijst(), lijst, "alleen weergave");
  const d = st().diagrams[D];
  const vlakken = d.nodes.filter((n) => n.size?.width > 10).map((n) => ({ x0: n.position.x, y0: n.position.y, x1: n.position.x + n.size.width, y1: n.position.y + n.size.height }));
  for (const n of d.nodes) {
    const net = st().elements[n.elementId];
    if (!["net", "aarde", "voeding"].includes(net.elementType)) continue;
    const maat = net.elementType === "net" ? { w: 8, h: 8 } : { w: 20, h: 24 };
    for (const x of dradenOpVoorkomen({ element: net, diagram: d, elementen: st().elements, node: n, maat })) {
      for (let i = 1; i < x.punten.length; i++) {
        const [a, b] = [x.punten[i - 1], x.punten[i]];
        assert.ok(Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5, "haaks");
        assert.equal(vlakken.some((k) => Math.max(a.x, b.x) > k.x0 && Math.min(a.x, b.x) < k.x1 && Math.max(a.y, b.y) > k.y0 && Math.min(a.y, b.y) < k.y1), false, "niet door een onderdeel");
      }
    }
  }
  assert.equal(legAlleDraden(st(), D), null, "nog een keer: er verandert niets");
  assert.equal(legAlleDraden(st(), "bestaat-niet"), null);
});

test("los symbool bij elk pootje: aarde onder elk pootje, de lange draad weg, dezelfde schakeling", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 100), plaats("weerstand", 500, 100)];
  const gnd = plaats("aarde", 300, 300);
  for (const r of [r1, r2, r3]) trek(pootje(r, 2), gnd);
  const lijst = netlijst();
  const voor = JSON.stringify(st().elements);
  assert.equal(st().diagrams[D].nodes.filter((n) => n.elementId === gnd).length, 1);
  // De handeling staat op aarde en voeding (naast die van het net) en op het diagram.
  assert.deepEqual(type("aarde").acties.map((a) => a.id), ["label", "leg-opnieuw", "symbool-per-groepje", "symbool-per-pootje"]);
  assert.ok(type("voeding").acties.some((a) => a.id === "symbool-per-pootje"));
  assert.ok(!type("net").acties.some((a) => a.id === "symbool-per-pootje"), "een gewoon net heeft geen symbool");
  assert.ok(schakelingDiagramType.acties.some((h) => h.id === "symbolen-per-pootje"));
  assert.ok(pasToe(st(), symboolPerPootje(st().elements[gnd], st(), D)));
  const d = st().diagrams[D];
  const vk = d.nodes.filter((n) => n.elementId === gnd);
  assert.equal(vk.length, 3, "één symbool per pootje; het oude punt is weg");
  const draden = Object.values(st().elements).filter((e) => e.elementType === "draad" && e.target === gnd);
  const doelen = draden.map((e) => d.connectorVoorkomens[e.id].doelNodeId);
  assert.equal(new Set(doelen).size, 3, "elke draad naar zijn eigen symbool");
  for (const e of draden) {
    const node = vk.find((n) => (n.nodeId ?? n.elementId) === d.connectorVoorkomens[e.id].doelNodeId);
    const host = d.nodes.find((n) => n.elementId === st().elements[e.source].data.randVan);
    const pen = d.nodes.find((n) => n.elementId === e.source);
    const p = { x: host.position.x + pen.position.x + 3, y: host.position.y + pen.position.y + 3 };
    const m = { x: node.position.x + node.size.width / 2, y: node.position.y + node.size.height / 2 };
    // Het rechterpootje van een weerstand wijst opzij: het symbool staat twee stappen rechts en twee omlaag.
    assert.deepEqual([m.x - p.x, m.y - p.y], [20, 20], e.id);
    assert.deepEqual(d.lijnen[e.id].knikken, [{ x: m.x, y: p.y }]);
  }
  assert.equal(JSON.stringify(st().elements), voor, "alleen weergave");
  assert.deepEqual(netlijst(), lijst, "dezelfde schakeling");
  // Nog een keer: de symbolen blijven waar ze staan.
  const nu = JSON.stringify(st().diagrams[D]);
  assert.equal(symboolPerPootje(st().elements[gnd], st(), D), null);
  assert.equal(JSON.stringify(st().diagrams[D]), nu);
  // Een gewoon net doet niet mee; het hele diagram ook niet als er niets meer te doen is.
  assert.equal(symbolenPerPootje(st(), D), null);
});

test("alle draden opnieuw: eerst de pootjes en de punten van netten op het raster", () => {
  const { st, store, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 200)];
  trek(pootje(r1, 2), pootje(r2, 1));
  // Zoals een gegenereerd KiCad-schema: alles 1,1 naast het raster.
  const d = st().diagrams[D];
  store.getState().patchDiagrammen({ zet: { [D]: { ...d, nodes: d.nodes.map((n) => (st().elements[n.elementId]?.data?.randVan ? n : { ...n, position: { x: n.position.x + 1.1, y: n.position.y + 1.1 } })) } } });
  const lijst = netlijst();
  assert.ok(pasToe(st(), legAlleDraden(st(), D)));
  const na = st().diagrams[D];
  for (const n of na.nodes) {
    const el = st().elements[n.elementId];
    if (el.elementType !== "pootje") continue;
    const h = na.nodes.find((k) => k.elementId === el.data.randVan);
    const c = [h.position.x + n.position.x + 3, h.position.y + n.position.y + 3].map((v) => Math.round(v * 10) / 10);
    assert.deepEqual(c.map((v) => v % 10), [0, 0], `${el.id} op het raster`);
  }
  const net = na.nodes.find((n) => st().elements[n.elementId].elementType === "net");
  assert.deepEqual([(net.position.x + 4) % 10, (net.position.y + 4) % 10].map((v) => Math.round(v * 10) / 10), [0, 0], "het punt van het net ook");
  assert.deepEqual(netlijst(), lijst);
});

test("draden opnieuw op een selectie: samen, en alleen de netten van de selectie", async () => {
  const { voerHandelingUit } = await import("../../diagramcore/types/handelingen.js");
  const { st, store, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3, r4] = [plaats("weerstand", 100, 100), plaats("weerstand", 300, 200), plaats("weerstand", 100, 400), plaats("weerstand", 300, 500)];
  trek(pootje(r1, 2), pootje(r2, 1));
  trek(pootje(r3, 2), pootje(r4, 1));
  const draadVan = (r) => Object.values(st().elements).find((e) => e.elementType === "draad" && st().elements[e.source]?.data?.randVan === r);
  const [a, b] = [draadVan(r1), draadVan(r3)];
  // Een rare omweg op beide draden.
  const omweg = [{ x: 700, y: 50 }, { x: 700, y: 700 }];
  const d = st().diagrams[D];
  store.getState().patchDiagrammen({ zet: { [D]: { ...d, lijnen: { ...(d.lijnen || {}), [a.id]: { knikken: omweg }, [b.id]: { knikken: omweg } } } } });
  const lijst = netlijst();
  const uit = voerHandelingUit(schakelingDiagramType, "leg-opnieuw", { elements: st().elements, diagrams: st().diagrams, diagramId: D, elementIds: [r2, r1] });
  assert.equal(uit.fout, undefined);
  const na = uit.diagrams[D];
  assert.notDeepEqual(na.lijnen?.[a.id]?.knikken, omweg, "de draad van de selectie gaat opnieuw");
  assert.deepEqual(na.lijnen?.[b.id]?.knikken, omweg, "een draad buiten de selectie blijft");
  store.getState().patchDiagrammen({ zet: { [D]: na } });
  assert.deepEqual(netlijst(), lijst);
});

test("uit elkaar schuiven: wat over elkaar ligt wijkt, de rest en de schakeling blijven", async () => {
  const { schuifUitElkaar } = await import("./bedraad.js");
  const { st, plaats, trek, pootje, netlijst } = tafel();
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 100, 100), plaats("weerstand", 400, 400)];
  trek(pootje(r1, 2), pootje(r2, 1));
  trek(pootje(r2, 2), pootje(r3, 1));
  const lijst = netlijst();
  const plek = (r) => st().diagrams[D].nodes.find((n) => n.elementId === r).position;
  const [p1, p3] = [{ ...plek(r1) }, { ...plek(r3) }];
  assert.ok(pasToe(st(), schuifUitElkaar(null, st(), D)));
  const [a, b] = [plek(r1), plek(r2)];
  assert.ok(Math.abs(a.x - b.x) >= 70 || Math.abs(a.y - b.y) >= 20, "r1 en r2 liggen niet meer op elkaar");
  assert.deepEqual(plek(r3), p3, "r3 lag vrij en blijft staan");
  assert.deepEqual(plek(r1), p1, "de eerste blijft staan, de tweede wijkt");
  assert.deepEqual(netlijst(), lijst);
  // Nog een keer: niets meer te doen.
  const opnieuw = schuifUitElkaar(null, st(), D);
  assert.ok(!opnieuw || JSON.stringify(opnieuw.diagrammen[D].nodes.map((n) => n.position)) === JSON.stringify(st().diagrams[D].nodes.map((n) => n.position)));
});

test("uit elkaar schuiven op een selectie: alleen de geselecteerde wijken", async () => {
  const { schuifUitElkaar } = await import("./bedraad.js");
  const { st, plaats } = tafel();
  const [r1, r2] = [plaats("weerstand", 100, 100), plaats("weerstand", 100, 100)];
  const plek = (r) => ({ ...st().diagrams[D].nodes.find((n) => n.elementId === r).position });
  const p2 = plek(r2);
  assert.ok(pasToe(st(), schuifUitElkaar([r1], st(), D)));
  assert.deepEqual(plek(r2), p2, "r2 hoorde niet bij de selectie");
  assert.notDeepEqual(plek(r1), p2, "r1 is weggeschoven");
});

test("los symbool per groepje: pootjes dicht bij elkaar delen één aarde, ver weg een eigen", () => {
  const { st, plaats, trek, pootje, netlijst } = tafel();
  // Twee weerstanden naast elkaar, één ver weg.
  const [r1, r2, r3] = [plaats("weerstand", 100, 100), plaats("weerstand", 100, 140), plaats("weerstand", 700, 100)];
  const gnd = plaats("aarde", 400, 400);
  for (const r of [r1, r2, r3]) trek(pootje(r, 2), gnd);
  const lijst = netlijst();
  assert.ok(schakelingDiagramType.acties.some((h) => h.id === "symbolen-per-groepje"));
  assert.ok(pasToe(st(), symboolPerGroepje(st().elements[gnd], st(), D)));
  const d = st().diagrams[D];
  const vk = d.nodes.filter((n) => n.elementId === gnd);
  assert.equal(vk.length, 2, "twee groepjes, twee symbolen; het oude punt is weg");
  const doelVan = (r) => {
    const e = Object.values(st().elements).find((x) => x.elementType === "draad" && x.target === gnd && st().elements[x.source].data.randVan === r);
    return d.connectorVoorkomens[e.id].doelNodeId;
  };
  assert.equal(doelVan(r1), doelVan(r2), "r1 en r2 delen een symbool");
  assert.notEqual(doelVan(r1), doelVan(r3), "r3 heeft een eigen");
  assert.deepEqual(netlijst(), lijst);
});

test("patronen: naar aarde staand met de aarde onder; een ingangsweerstand met het label buiten", async () => {
  const { zetInPatroon, patroonVan } = await import("./patronen.js");
  const { st, plaats, trek, pootje, netlijst } = tafel();
  // R1 ligt, pootje 2 aan aarde.
  const r1 = plaats("weerstand", 100, 100);
  const gnd = plaats("aarde", 300, 300);
  trek(pootje(r1, 2), gnd);
  // R2 ligt, pootje 1 aan een label dat verder nergens aan zit; pootje 2 aan R3, die links ervan staat.
  const r2 = plaats("weerstand", 500, 100);
  const r3 = plaats("weerstand", 200, 400);
  const lab = plaats("net", 650, 60, { naam: "IN" });
  trek(pootje(r2, 1), lab);
  trek(pootje(r2, 2), pootje(r3, 1));
  trek(pootje(r1, 1), pootje(r3, 2));
  const lijst = netlijst();
  const d0 = st().diagrams[D];
  assert.equal(patroonVan(st().elements[r1], d0, st().elements)?.patroon, "naar-aarde");
  assert.equal(patroonVan(st().elements[r2], d0, st().elements)?.patroon, "ingang");
  const w = zetInPatroon(null, st(), D);
  assert.ok(w && pasToe(st(), w));
  assert.deepEqual(Object.keys(w.patronen).sort(), [r1, r2].sort());
  const d = st().diagrams[D];
  const midden = (p) => {
    const pen = d.nodes.find((n) => n.elementId === p);
    const g = d.nodes.find((n) => n.elementId === st().elements[p].data.randVan);
    return { x: g.position.x + pen.position.x + 3, y: g.position.y + pen.position.y + 3 };
  };
  const [a1, a2] = [midden(pootje(r1, 1)), midden(pootje(r1, 2))];
  assert.ok(a1.x === a2.x && a2.y > a1.y, "R1 staat, het pootje aan aarde onder");
  const [b1, b2] = [midden(pootje(r2, 1)), midden(pootje(r2, 2))];
  assert.ok(b1.y === b2.y && b1.x > b2.x, "R2 ligt, het label-pootje aan de kant weg van R3");
  assert.deepEqual(netlijst(), lijst);
  // Nog een keer: alles staat al goed.
  assert.equal(zetInPatroon(null, st(), D), null);
});
