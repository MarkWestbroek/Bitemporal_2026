// materialiseerConnectoren.test.js — verbindingsregels + kale én ASOC-gedaante.
// Run: npm test  (vanuit web/vite/; node --test)

import test from "node:test";
import assert from "node:assert/strict";

import { materialiseerConnectoren, vindConnectorType, vindConnectorTypes, ANKER_PREFIX, normaliseerHandle } from "./materialiseerConnectoren.js";
import { isVlakHandle, VLAK_HANDLE } from "./inlineNaam.js";

const diagramType = {
  id: "test",
  elementTypes: [
    { id: "entiteit", label: "Entiteit", shape: "class-box" },
    { id: "gegevenselement", label: "GE", shape: "class-box" },
    {
      id: "relatie",
      label: "Relatie",
      shape: "class-box",
      isConnector: true,
      bron: { elementTypes: ["entiteit"] },
      doel: { elementTypes: ["entiteit"] },
      hooks: {
        edgeLabels: (conn) => ({
          bron: conn.data?.bronKardinaliteit
            ? [{ zijde: "bron", delen: [{ tekst: conn.data.bronKardinaliteit, soort: "kardinaliteit" }] }]
            : [],
          doel: [],
          kaal: [],
        }),
      },
    },
    {
      id: "compositie",
      label: "Compositie",
      shape: "edge",
      isConnector: true,
      bron: { elementTypes: ["entiteit"] },
      doel: { elementTypes: ["gegevenselement"] },
      edgePresentatie: { lijn: "solid", markerStart: "ruit" },
    },
    {
      id: "generalisatie",
      label: "Generalisatie",
      shape: "edge",
      isConnector: true,
      bron: { elementTypes: ["entiteit"] },
      doel: { elementTypes: ["entiteit"] },
      edgePresentatie: { markerEnd: "driehoek" },
    },
  ],
};
const elementTypesById = Object.fromEntries(diagramType.elementTypes.map((et) => [et.id, et]));

const A = { id: "A", elementType: "entiteit" };
const B = { id: "B", elementType: "entiteit" };
const G = { id: "G", elementType: "gegevenselement" };

test("vindConnectorType: descriptor-volgorde wint bij automatisch afleiden", () => {
  assert.equal(vindConnectorType(diagramType, A, G).id, "compositie");
  // ENT→ENT matcht relatie én generalisatie; relatie staat eerder → wint
  assert.equal(vindConnectorType(diagramType, A, B).id, "relatie");
  assert.equal(vindConnectorType(diagramType, A, B, "generalisatie").id, "generalisatie");
  assert.equal(vindConnectorType(diagramType, G, A), null);
});

test("vindConnectorTypes: alle passende typen, in descriptor-volgorde (magic link)", () => {
  assert.deepEqual(vindConnectorTypes(diagramType, A, B).map((et) => et.id), ["relatie", "generalisatie"]);
  assert.deepEqual(vindConnectorTypes(diagramType, A, G).map((et) => et.id), ["compositie"]);
  assert.deepEqual(vindConnectorTypes(diagramType, G, A), []);
  assert.deepEqual(vindConnectorTypes(diagramType, A, null), []);
});

test("kale connector (geen velden) → één edge", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].source, "A");
  assert.equal(edges[0].target, "B");
  // Kortste-weg-handles (B ligt rechts van A)
  assert.equal(edges[0].sourceHandle, "source-right");
  assert.equal(edges[0].targetHandle, "target-left");
  assert.equal(extraNodes.length, 0);
});

test("connector mét velden → ASOC: anker + 3 edges (+ auto-box zonder lidmaatschap)", () => {
  const elements = {
    A,
    B,
    r1: {
      id: "r1",
      naam: "Bereikbaarheid",
      elementType: "relatie",
      source: "A",
      target: "B",
      compartimenten: [{ compartmentType: "velden", velden: [{ naam: "soort", fieldType: "attribuut" }] }],
      data: { bronKardinaliteit: "0..1", directioneel: true },
    },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 3);
  const ankerId = `${ANKER_PREFIX}r1`;
  assert.deepEqual(
    edges.map((e) => [e.source, e.target]),
    [["A", ankerId], [ankerId, "B"], [ankerId, "r1"]]
  );
  // Anker rond het middelpunt (van de node-middens); box automatisch eronder
  const anker = extraNodes.find((n) => n.soort === "anker");
  assert.deepEqual(anker.position, { x: 293, y: 33 });
  assert.ok(extraNodes.some((n) => n.soort === "box" && n.id === "r1"));
  // Kortste-weg-handles richting het anker — óók aan de anker-zijde,
  // zodat de lijn recht door het anker loopt (geen "haakje").
  assert.equal(edges[0].sourceHandle, "source-right");
  assert.equal(edges[0].targetHandle, "target-left");
  assert.equal(edges[1].sourceHandle, "source-right");
  assert.equal(edges[1].targetHandle, "target-left");
  assert.equal(edges[2].sourceHandle, "source-bottom"); // link naar de box eronder
  // Labels-hook + directionele pijl
  assert.equal(edges[0].data.presentatie.labels[0].delen[0].tekst, "0..1");
  assert.equal(edges[1].data.presentatie.markerEnd, "pijl-open");
  assert.equal(edges[2].data.presentatie.lijn, "dash-4-3");
});

test("ASOC respecteert opgeslagen anker- en boxposities", () => {
  const elements = {
    A,
    B,
    r1: {
      id: "r1",
      naam: "R",
      elementType: "relatie",
      source: "A",
      target: "B",
      compartimenten: [{ compartmentType: "velden", velden: [{ naam: "x", fieldType: "attribuut" }] }],
      data: {},
    },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
      { elementId: "r1", position: { x: 111, y: 222 }, ankerPosition: { x: 150, y: 30 } },
    ],
  };
  const { extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  const anker = extraNodes.find((n) => n.soort === "anker");
  assert.deepEqual(anker.position, { x: 150, y: 30 });
  // Box heeft al een lidmaatschap → geen auto-box
  assert.ok(!extraNodes.some((n) => n.soort === "box"));
});

test("connector met ontbrekend uiteinde op het diagram → niets", () => {
  const elements = {
    A,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = { id: "d", nodes: [{ elementId: "A", position: { x: 0, y: 0 } }] };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 0);
  assert.equal(extraNodes.length, 0);
});

test("hooks.edgePresentatie: dynamische presentatie o.b.v. connector-data (richting)", () => {
  const types = {
    entiteit: { id: "entiteit", shape: "class-box" },
    associatie: {
      id: "associatie",
      shape: "class-box",
      isConnector: true,
      bron: { elementTypes: ["entiteit"] },
      doel: { elementTypes: ["entiteit"] },
      edgePresentatie: { lijn: "solid", markerStart: "ruit-open" },
      hooks: {
        edgePresentatie: (conn) => (conn.data?.directioneel ? { markerEnd: "pijl-open" } : {}),
      },
    },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const maak = (data) => ({
    A: { id: "A", elementType: "entiteit" },
    B: { id: "B", elementType: "entiteit" },
    as1: { id: "as1", naam: "", elementType: "associatie", source: "A", target: "B", compartimenten: [], data },
  });

  // Kaal, niet gericht: statische presentatie (open ruit), geen pijl.
  let { edges } = materialiseerConnectoren(maak({}), diagram, types);
  assert.equal(edges[0].data.presentatie.markerStart, "ruit-open");
  assert.equal(edges[0].data.presentatie.markerEnd, undefined);

  // Kaal, gericht: hook voegt de pijl toe.
  ({ edges } = materialiseerConnectoren(maak({ directioneel: true }), diagram, types));
  assert.equal(edges[0].data.presentatie.markerEnd, "pijl-open");

  // ASOC-gedaante (met veld): markers verhuizen mee naar de bron-/doel-edge.
  const metVeld = maak({ directioneel: true });
  metVeld.as1.compartimenten = [
    { compartmentType: "attributen", velden: [{ naam: "sinds", fieldType: "attribuut" }] },
  ];
  ({ edges } = materialiseerConnectoren(metVeld, diagram, types));
  const bronEdge = edges.find((e) => e.id.endsWith(":bron"));
  const doelEdge = edges.find((e) => e.id.endsWith(":doel"));
  assert.equal(bronEdge.data.presentatie.markerStart, "ruit-open");
  assert.equal(doelEdge.data.presentatie.markerEnd, "pijl-open");
});

test("labelOffsets op de connector verschuiven de labels per zijde", () => {
  const elements = {
    A,
    B,
    r1: {
      id: "r1",
      naam: "kent",
      elementType: "relatie",
      source: "A",
      target: "B",
      compartimenten: [],
      data: { bronKardinaliteit: "1", labelOffsets: { bron: { x: 20, y: -10 }, midden: { x: 5, y: 5 } } },
    },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  // Kale gedaante: het naam-label (midden) krijgt zijn offset.
  let { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  const naamLabel = edges[0].data.presentatie.labels.find((l) => l.zijde === "midden");
  assert.deepEqual(naamLabel.offset, { x: 5, y: 5 });

  // ASOC-gedaante: het bron-label (kardinaliteit) krijgt zijn offset.
  elements.r1.compartimenten = [
    { compartmentType: "velden", velden: [{ naam: "soort", fieldType: "attribuut" }] },
  ];
  ({ edges } = materialiseerConnectoren(elements, diagram, elementTypesById));
  const bronEdge = edges.find((e) => e.id.endsWith(":bron"));
  const bronLabel = bronEdge.data.presentatie.labels.find((l) => l.zijde === "bron");
  assert.deepEqual(bronLabel.offset, { x: 20, y: -10 });
});

test("verbindingsregels 1..*: paren gelden, het cartesiaans product niet", () => {
  const types = {
    entiteit: { id: "entiteit", shape: "class-box" },
    gegevenselement: { id: "gegevenselement", shape: "class-box" },
    enumeratie: { id: "enumeratie", shape: "class-box" },
    gegevenstype: { id: "gegevenstype", shape: "class-box" },
    gebruik: {
      id: "gebruik",
      shape: "edge",
      isConnector: true,
      // ENT→enum en GE→gegevenstype zijn toegestaan; ENT→gegevenstype niet.
      verbindingsregels: [
        { bron: ["entiteit"], doel: ["enumeratie"] },
        { bron: ["gegevenselement"], doel: ["gegevenstype"] },
      ],
    },
  };
  const dt = { id: "t", elementTypes: Object.values(types) };
  const el = (t) => ({ id: t, elementType: t });
  assert.equal(vindConnectorType(dt, el("entiteit"), el("enumeratie"))?.id, "gebruik");
  assert.equal(vindConnectorType(dt, el("gegevenselement"), el("gegevenstype"))?.id, "gebruik");
  assert.equal(vindConnectorType(dt, el("entiteit"), el("gegevenstype")), null);
  assert.equal(vindConnectorType(dt, el("gegevenselement"), el("enumeratie")), null);
});

test("kortste-weg gebruikt gemeten maten: brede lage node onder de bron → bottom/top", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 20, y: 100 } },
      // B is in werkelijkheid breed en laag en ligt recht ónder A, maar met
      // de 200×80-schatting lijkt zijn middelpunt links te liggen → "left".
      { elementId: "B", position: { x: -60, y: 160 } },
    ],
  };
  let { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges[0].sourceHandle, "source-left");

  // Mét gemeten maten (A klein, B breed en laag) klopt de geometrie: B's
  // middelpunt ligt vrijwel recht onder A → bottom/top.
  const maten = { A: { width: 150, height: 60 }, B: { width: 380, height: 120 } };
  ({ edges } = materialiseerConnectoren(elements, diagram, elementTypesById, maten));
  assert.equal(edges[0].sourceHandle, "source-bottom");
  assert.equal(edges[0].targetHandle, "target-top");
});

test("knikpunten op de connector-data komen mee op de kale edge", () => {
  const elements = {
    A: { id: "A", naam: "A", elementType: "knoop" },
    B: { id: "B", naam: "B", elementType: "knoop" },
    c1: {
      id: "c1",
      naam: "",
      elementType: "kant",
      source: "A",
      target: "B",
      compartimenten: [],
      data: { knikken: [{ x: 100, y: 40 }] },
    },
  };
  const diagram = {
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 300, y: 0 } },
    ],
  };
  const elementTypesById = {
    knoop: { id: "knoop" },
    kant: { id: "kant", isConnector: true, bron: { elementTypes: ["knoop"] }, doel: { elementTypes: ["knoop"] } },
  };
  const { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.deepEqual(edges[0].data.knikken, [{ x: 100, y: 40 }]);
});

test("meerdere voorkomens kiezen het bron-doelpaar met de kortste afstand", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { nodeId: "A-tweede", elementId: "A", position: { x: 800, y: 0 } },
      { elementId: "B", position: { x: 500, y: 0 } },
      { nodeId: "B-tweede", elementId: "B", position: { x: 850, y: 0 } },
    ],
  };
  const { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges[0].source, "A-tweede");
  assert.equal(edges[0].target, "B-tweede");
});

test("expliciet voorkomenpaar per diagram wint van de kortste afstand", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    connectorVoorkomens: { r1: { bronNodeId: "A", doelNodeId: "B" } },
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { nodeId: "A-tweede", elementId: "A", position: { x: 800, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
      { nodeId: "B-tweede", elementId: "B", position: { x: 850, y: 0 } },
    ],
  };
  const { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges[0].source, "A");
  assert.equal(edges[0].target, "B");
});

test("verborgenConnectoren onderdrukt alleen de genoemde connector", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
    r2: { id: "r2", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    verborgenConnectoren: ["r1"],
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.deepEqual(edges.map((edge) => edge.data.connectorId), ["r2"]);
});

// ── Gedaanten van een samenstel (07-09) ──────────────────────────────────

const VELDEN = [{ compartmentType: "attributen", velden: [{ naam: "x" }] }];

test("gedaanteOverrides 'lijn' dwingt een connector mét velden naar één kale edge", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: VELDEN, data: {} },
  };
  const diagram = {
    gedaanteOverrides: { r1: "lijn" },
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 1);
  assert.equal(extraNodes.length, 0);
});

test("gedaanteOverrides 'box' materialiseert ook een connector zónder velden", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = {
    gedaanteOverrides: { r1: "box" },
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 3); // bron→anker, anker→doel, anker→box
  assert.ok(extraNodes.some((n) => n.id === `${ANKER_PREFIX}r1`));
  assert.ok(extraNodes.some((n) => n.soort === "box"));
});

test("samentrekking: ingeklapt doel-voorkomen maakt de lijn kaal (lollipop-steeltje)", () => {
  const metSamentrekking = {
    ...elementTypesById,
    interface: {
      id: "interface",
      shape: "class-box",
      samentrekking: { gedaante: "bol", relatieTypes: ["realisatie"] },
    },
    realisatie: {
      id: "realisatie",
      shape: "edge",
      isConnector: true,
      edgePresentatie: { lijn: "dash-6-3", markerEnd: "driehoek" },
    },
  };
  const elements = {
    A,
    I: { id: "I", elementType: "interface" },
    r1: { id: "r1", naam: "", elementType: "realisatie", source: "A", target: "I", compartimenten: [], data: {} },
  };
  const maak = (gedaante) =>
    materialiseerConnectoren(elements, {
      nodes: [
        { elementId: "A", position: { x: 0, y: 0 } },
        { elementId: "I", position: { x: 400, y: 0 }, ...(gedaante ? { gedaante } : {}) },
      ],
    }, metSamentrekking).edges[0].data.presentatie;
  // Uitgeklapt: gewone realisatie (stippel + driehoek).
  assert.equal(maak(null).lijn, "dash-6-3");
  assert.equal(maak(null).markerEnd, "driehoek");
  // Ingeklapt tot bolletje: kaal steeltje.
  assert.equal(maak("bol").lijn, "solid");
  assert.equal(maak("bol").markerEnd, null);
});

test("samentrekking maakt óók de marker aan de overkant kaal (ArchiMate-ruit)", () => {
  // ArchiMate-geval: component ──◆ interface (compositie, ruit aan de bron).
  // Ingeklapt hoort er één kaal steeltje te staan, dus zonder ruit.
  const types = {
    component: { id: "component", shape: "class-box" },
    interface: {
      id: "interface",
      shape: "class-box",
      samentrekking: { gedaante: "bol", relatieTypes: ["compositie"] },
    },
    compositie: {
      id: "compositie",
      shape: "edge",
      isConnector: true,
      edgePresentatie: { lijn: "solid", markerStart: "ruit" },
    },
  };
  const elements = {
    C: { id: "C", elementType: "component" },
    I: { id: "I", elementType: "interface" },
    r1: { id: "r1", naam: "", elementType: "compositie", source: "C", target: "I", compartimenten: [], data: {} },
  };
  const maak = (gedaante) =>
    materialiseerConnectoren(elements, {
      nodes: [
        { elementId: "C", position: { x: 0, y: 0 } },
        { elementId: "I", position: { x: 400, y: 0 }, ...(gedaante ? { gedaante } : {}) },
      ],
    }, types).edges[0].data.presentatie;
  assert.equal(maak(null).markerStart, "ruit");
  assert.equal(maak("bol").markerStart, null);
});


test("normaliseerHandle: kale oude zijden en huidige ids → ElementNode-vorm", () => {
  assert.equal(normaliseerHandle("left", "source"), "source-left");
  assert.equal(normaliseerHandle("top", "target"), "target-top");
  assert.equal(normaliseerHandle("source-bottom", "source"), "source-bottom");
  // De zijde telt; een prefix van de verkeerde kant wordt gecorrigeerd.
  assert.equal(normaliseerHandle("target-right", "source"), "source-right");
  // Onherkenbaar of leeg → null, zodat de kortste weg het overneemt.
  assert.equal(normaliseerHandle("midden", "source"), null);
  assert.equal(normaliseerHandle("", "source"), null);
  assert.equal(normaliseerHandle(undefined, "target"), null);
});

test("connector met kale oude handles krijgt geldige handle-ids (de lijn verdwijnt niet)", () => {
  // Een edge met handle-id "left" wordt door React Flow stil geweigerd.
  const elements = {
    A,
    G,
    c1: {
      id: "c1",
      naam: "",
      elementType: "compositie",
      source: "A",
      target: "G",
      compartimenten: [],
      data: { sourceHandle: "left", targetHandle: "top" },
    },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 400, y: 0 } },
      { elementId: "G", position: { x: 0, y: 300 } },
    ],
  };
  const { edges } = materialiseerConnectoren(elements, diagram, elementTypesById);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].sourceHandle, "source-left");
  assert.equal(edges[0].targetHandle, "target-top");
  assert.equal(edges[0].data.presentatie.markerStart, "ruit");
});

test("vlak-handle (verbind-modus) is geen zijde: normaliseert naar null, loose-modus wisselt soort", () => {
  // Een lijn die op het vlak van een node begint of eindigt krijgt geen
  // vaste zijde; de materialisatie kiest dan besteZijde().
  assert.equal(isVlakHandle(VLAK_HANDLE), true);
  assert.equal(isVlakHandle("target-vlak"), true);
  assert.equal(isVlakHandle("source-left"), false);
  assert.equal(normaliseerHandle(VLAK_HANDLE, "source"), null);
  assert.equal(normaliseerHandle(VLAK_HANDLE, "target"), null);
  // connectionMode "loose": een lijn mag op een source-stip eindigen — de
  // opgeslagen handle draagt dan tóch de doel-soort.
  assert.equal(normaliseerHandle("source-left", "target"), "target-left");
});

test("diagram.lijnen wint van element.data: knikken, vorm, handles en labelposities per diagram", () => {
  const elements = {
    A,
    B,
    r1: { id: "r1", naam: "rel", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: { vorm: "recht", knikken: [{ x: 9, y: 9 }], sourceHandle: "source-top" } },
  };
  const nodes = [
    { elementId: "A", position: { x: 0, y: 0 } },
    { elementId: "B", position: { x: 400, y: 0 } },
  ];
  const zonder = materialiseerConnectoren(elements, { nodes, gedaanteOverrides: { r1: "lijn" } }, elementTypesById).edges[0];
  assert.equal(zonder.data.presentatie.vorm, "recht");
  assert.deepEqual(zonder.data.knikken, [{ x: 9, y: 9 }]);
  assert.equal(zonder.sourceHandle, "source-top");
  const met = materialiseerConnectoren(
    elements,
    { nodes, gedaanteOverrides: { r1: "lijn" }, lijnen: { r1: { vorm: "hoekig", knikken: [], sourceHandle: null, labelOffsets: { midden: { x: 3, y: 4 } } } } },
    elementTypesById
  ).edges[0];
  assert.equal(met.data.presentatie.vorm, "hoekig", "vorm van het diagram");
  assert.equal(met.data.knikken, null, "lege knikken op het diagram = geen knikken");
  assert.notEqual(met.sourceHandle, "source-top", "handle op het diagram op automatisch");
  const label = met.data.presentatie.labels.find((l) => l.zijde === "midden");
  assert.deepEqual(label.offset, { x: 3, y: 4 });
});

test("afgeleide relatie: '/' als eigen deel vóór de naam (data.afgeleid of property-betekenis)", () => {
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "A", position: { x: 0, y: 0 } },
      { elementId: "B", position: { x: 400, y: 0 } },
    ],
  };
  const naamDelen = (data, naam = "grootouder", typeExtra = {}) => {
    const typen = { ...elementTypesById, relatie: { ...elementTypesById.relatie, ...typeExtra } };
    const elements = { A, B, r1: { id: "r1", naam, elementType: "relatie", source: "A", target: "B", compartimenten: [], data } };
    const { edges } = materialiseerConnectoren(elements, diagram, typen);
    return (edges[0].data.presentatie.labels || []).find((l) => l.zijde === "midden")?.delen || [];
  };
  assert.deepEqual(naamDelen({ afgeleid: true }).map((d) => d.tekst), ["/", "grootouder"]);
  assert.equal(naamDelen({ afgeleid: true })[1].veld, "naam", "de naam blijft inline bewerkbaar, de '/' niet");
  assert.deepEqual(naamDelen({}).map((d) => d.tekst), ["grootouder"]);
  // MIM-stijl: de eigenschap heet anders, de betekenis maakt hem 'afgeleid'.
  const mim = { properties: [{ key: "indicatieAfleidbaar", betekenis: "afgeleid" }] };
  assert.deepEqual(naamDelen({ indicatieAfleidbaar: true }, "x", mim).map((d) => d.tekst), ["/", "x"]);
  // Ook zonder naam is een afgeleide relatie herkenbaar.
  assert.deepEqual(naamDelen({ afgeleid: true }, "").map((d) => d.tekst), ["/"]);
});

test("rondNaam: delen vóór en na de naam in hetzelfde label (naam blijft bewerkbaar)", () => {
  const typen = {
    entiteit: { id: "entiteit", shape: "class-box" },
    bericht: {
      id: "bericht",
      shape: "edge",
      isConnector: true,
      hooks: { edgeLabels: () => ({ rondNaam: { voor: [{ tekst: "[ok] ", soort: "constraint" }], na: [{ tekst: ": T", soort: "rolnaam" }] } }) },
    },
  };
  const elements = { A, B, m: { id: "m", naam: "doe()", elementType: "bericht", source: "A", target: "B", compartimenten: [], data: {} } };
  const diagram = { id: "d", nodes: [{ elementId: "A", position: { x: 0, y: 0 } }, { elementId: "B", position: { x: 400, y: 0 } }] };
  const { edges } = materialiseerConnectoren(elements, diagram, typen);
  const label = edges[0].data.presentatie.labels.find((l) => l.delen.some((d) => d.veld === "naam"));
  assert.deepEqual(label.delen.map((d) => d.tekst), ["[ok] ", "doe()", ": T"]);
});

test("rand-elementen (punten op levenslijnen): zijdekeuze op het absolute midden", () => {
  const typen = {
    lijn: { id: "lijn", shape: "seq-levenslijn" },
    punt: { id: "punt", shape: "seq-punt", randElement: { ouderTypes: ["lijn"], klem: "as" } },
    bericht: { id: "bericht", shape: "edge", isConnector: true },
  };
  const elements = {
    L1: { id: "L1", elementType: "lijn" },
    L2: { id: "L2", elementType: "lijn" },
    p1: { id: "p1", elementType: "punt", data: { randVan: "L1" } },
    p2: { id: "p2", elementType: "punt", data: { randVan: "L2" } },
    m: { id: "m", naam: "doe()", elementType: "bericht", source: "p1", target: "p2", compartimenten: [], data: {} },
  };
  const diagram = {
    id: "d",
    nodes: [
      { elementId: "L1", position: { x: 0, y: 0 }, size: { width: 14, height: 400 } },
      { elementId: "L2", position: { x: 300, y: 0 }, size: { width: 14, height: 400 } },
      { elementId: "p1", position: { x: 1, y: 100 }, size: { width: 12, height: 12 } },
      { elementId: "p2", position: { x: 1, y: 100 }, size: { width: 12, height: 12 } },
    ],
  };
  const { edges } = materialiseerConnectoren(elements, diagram, typen);
  assert.equal(edges[0].sourceHandle, "source-right");
  assert.equal(edges[0].targetHandle, "target-left", "het doel ligt rechts: erin aan de linkerkant");
});

test("zelf-relatie met velden (associatieklasse op een oortje): het anker ligt buiten de entiteit, de lijnen lopen boven → anker → rechts", () => {
  const typen = {
    entiteit: { id: "entiteit" },
    relatie: { id: "relatie", isConnector: true, bron: { elementTypes: ["entiteit"] }, doel: { elementTypes: ["entiteit"] } },
  };
  const elements = {
    A: { id: "A", naam: "Artefact", elementType: "entiteit", compartimenten: [], data: {} },
    r: { id: "r", naam: "ArtefactAfhankelijkheid", elementType: "relatie", source: "A", target: "A", compartimenten: [{ compartmentType: "velden", velden: [{ naam: "reden" }] }], data: {} },
  };
  // Opgeslagen anker binnen de entiteit (zoals na een import): telt niet.
  const diagram = { id: "d", nodes: [{ elementId: "A", position: { x: 0, y: 0 }, size: { width: 400, height: 160 } }, { elementId: "r", position: { x: 500, y: 300 }, ankerPosition: { x: 190, y: 70 } }], edges: [] };
  const { edges, extraNodes } = materialiseerConnectoren(elements, diagram, typen);
  const anker = extraNodes.find((n) => n.soort === "anker");
  assert.ok(anker.position.x + 7 > 400 && anker.position.y + 7 < 0, `anker buiten de entiteit, rechtsboven (${JSON.stringify(anker.position)})`);
  const bron = edges.find((e) => e.id === "conn:r:bron");
  const doel = edges.find((e) => e.id === "conn:r:doel");
  assert.deepEqual([bron.sourceHandle, bron.targetHandle, doel.sourceHandle, doel.targetHandle], ["source-top", "target-left", "source-bottom", "target-right"]);
  assert.equal(bron.data.presentatie.vorm, "hoekig");
});

test("twee relaties tussen hetzelfde paar waaieren uit; een eigen verschuiving wint en telt niet mee", () => {
  const typen = {
    entiteit: { id: "entiteit" },
    relatie: { id: "relatie", isConnector: true, bron: { elementTypes: ["entiteit"] }, doel: { elementTypes: ["entiteit"] } },
  };
  const elements = {
    P: { id: "P", elementType: "entiteit", compartimenten: [], data: {} },
    M: { id: "M", elementType: "entiteit", compartimenten: [], data: {} },
    r1: { id: "r1", naam: "Adviseur", elementType: "relatie", source: "P", target: "M", compartimenten: [], data: {} },
    r2: { id: "r2", naam: "Betrokkene", elementType: "relatie", source: "M", target: "P", compartimenten: [], data: {} },
  };
  const diagram = { id: "d", nodes: [{ elementId: "P", position: { x: 0, y: 0 } }, { elementId: "M", position: { x: 0, y: 300 } }], edges: [] };
  const v = (uit, id) => uit.edges.find((e) => e.id === `conn:${id}`).data.presentatie.verschuiving;
  const uit = materialiseerConnectoren(elements, diagram, typen);
  assert.deepEqual([v(uit, "r1"), v(uit, "r2")], [-14, 14]);
  // r2 versleept (verschuiving per diagram): die blijft; r1 staat dan alleen en spreidt niet.
  const uit2 = materialiseerConnectoren(elements, { ...diagram, lijnen: { r2: { verschuiving: 40 } } }, typen);
  assert.deepEqual([v(uit2, "r1"), v(uit2, "r2")], [undefined, 40]);
});

test("naar zichzelf (M3 naarZichzelf, 06-12): mag binnen de regels, tenzij het type het uitsluit", () => {
  const dt = {
    elementTypes: [
      { id: "klasse" },
      { id: "associatie", isConnector: true, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
      { id: "generalisatie", isConnector: true, naarZichzelf: false, bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
      { id: "specialisatie", isConnector: true, aard: "specialisatie", bron: { elementTypes: ["klasse"] }, doel: { elementTypes: ["klasse"] } },
    ],
  };
  const a = { id: "a", elementType: "klasse" }, b = { id: "b", elementType: "klasse" };
  assert.deepEqual(vindConnectorTypes(dt, a, a).map((t) => t.id), ["associatie"]);
  assert.deepEqual(vindConnectorTypes(dt, a, b).map((t) => t.id), ["associatie", "generalisatie", "specialisatie"]);
  assert.equal(vindConnectorType(dt, a, a, "generalisatie"), null, "gekozen in de taakbalk: de lus wordt geweigerd");
});

test("oortje kiest de rustigste hoek; met eigen zijden of knikken niet (Mark 07-12)", () => {
  const elements = {
    A, B,
    lus: { id: "lus", naam: "", elementType: "relatie", source: "A", target: "A", compartimenten: [], data: {} },
    // B rechts van A: de rechterkant van A is bezet.
    r1: { id: "r1", naam: "", elementType: "relatie", source: "A", target: "B", compartimenten: [], data: {} },
  };
  const diagram = { id: "d", nodes: [{ elementId: "A", position: { x: 0, y: 0 } }, { elementId: "B", position: { x: 400, y: 0 } }] };
  const lusEdge = (els, d = diagram) => materialiseerConnectoren(els, d, elementTypesById).edges.find((e) => e.id === "conn:lus");
  const e = lusEdge(elements);
  assert.equal(e.data.presentatie.lusHoek, "lb", "rechts bezet → linksboven");
  assert.equal(e.sourceHandle, "source-top");
  assert.equal(e.targetHandle, "target-left");
  // Zonder buren: rechtsboven, zoals het vroeger begon.
  const { r1, ...zonder } = elements;
  assert.equal(lusEdge(zonder).data.presentatie.lusHoek, "rb");
  // Eigen knikken of een vastgezette zijde: geen hoekkeuze, de lijn blijft zoals de gebruiker hem legde.
  const metKnik = { ...diagram, lijnen: { lus: { knikken: [{ x: 10, y: -40 }] } } };
  assert.equal(lusEdge(elements, metKnik).data.presentatie.lusHoek, undefined);
  const vast = { ...diagram, lijnen: { lus: { sourceHandle: "source-bottom" } } };
  assert.equal(lusEdge(elements, vast).data.presentatie.lusHoek, undefined);
});

// ── Een lijn eindigt op een vak, nooit op een lijn (M3, 09-12) ──────────────────────────────────
test("een connector waar een lijn aan vastzit toont als vak, en die lijn hecht aan dat vak", async () => {
  const { materialiseerConnectoren: mat, effectieveConnectorGedaante: gedaante, uiteindeConnectoren: uiteinden } = await import("./materialiseerConnectoren.js");
  const typen = {
    vak: { id: "vak", shape: "class-box" },
    lijn: { id: "lijn", isConnector: true, shape: "class-box", edgePresentatie: { lijn: "solid" } },
  };
  const el = (id) => ({ id, naam: id, elementType: "vak", compartimenten: [], data: {} });
  const conn = (id, source, target) => ({ id, naam: "", elementType: "lijn", source, target, compartimenten: [], data: {} });
  // "deel" hangt aan de lijn "ab" (leeg, dus anders een kale lijn); "z" staat vóór "ab" in de
  // volgorde van het object, zodat de volgorde van verwerken ertoe doet.
  const elements = { a: el("a"), b: el("b"), deel: el("deel"), z: conn("z", "deel", "ab"), ab: conn("ab", "a", "b"), los: conn("los", "a", "deel") };
  const diagram = { id: "d", nodes: [{ elementId: "a", position: { x: 0, y: 0 } }, { elementId: "b", position: { x: 400, y: 0 } }, { elementId: "deel", position: { x: 200, y: 300 } }], edges: [] };

  assert.deepEqual([...uiteinden(elements, diagram)], ["ab"]);
  assert.equal(gedaante(elements.ab, diagram), "lijn", "zonder de regel: leeg, dus een lijn");
  assert.equal(gedaante(elements.ab, diagram, uiteinden(elements, diagram)), "box");
  assert.equal(gedaante(elements.ab, { ...diagram, gedaanteOverrides: { ab: "lijn" } }, uiteinden(elements, diagram)), "box", "wint ook van de keuze 'lijn'");
  assert.equal(gedaante(elements.los, diagram, uiteinden(elements, diagram)), "lijn");

  const { edges, extraNodes } = mat(elements, diagram, typen);
  assert.ok(extraNodes.some((n) => n.soort === "box" && n.id === "ab"), "het vak van ab is er");
  const z = edges.find((e) => e.id === "conn:z");
  assert.ok(z, "de lijn naar het vak wordt getekend");
  assert.deepEqual([z.source, z.target], ["deel", "ab"]);

  // Staat het andere uiteinde niet op het diagram, dan hoeft het vak er niet om te komen.
  const zonder = { ...diagram, nodes: diagram.nodes.filter((n) => n.elementId !== "deel") };
  assert.deepEqual([...uiteinden(elements, zonder)], []);
  // Een verborgen lijn telt niet.
  assert.deepEqual([...uiteinden(elements, { ...diagram, verborgenConnectoren: ["z"] })], []);
});
