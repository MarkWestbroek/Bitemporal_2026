import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS, voerUit } from "./tools.mjs";
import { maakApi } from "./api.mjs";
import { vergelijkOverzicht, vergelijkTekst } from "./model.mjs";

const melding = {
  id: 5, soort: "wens", status: "nieuw", titel: "Sluitknop", melder: "gast", gemeld_op: "2026-10-14T03:33:00Z",
  context: { pad: "Test" }, bijlagen: [{ bestand: "b1" }], reacties: [{ auteur: "mark", tekst: "Komt eraan", wanneer: "2026-10-14T04:00:00Z" }],
};

function nepApi() {
  const log = [];
  return {
    log,
    basis: "http://test",
    async get(pad) {
      log.push(["GET", pad]);
      if (pad === "/api/meldingen") return { beheerder: true, meldingen: [melding, { ...melding, id: 1, status: "opgelost", titel: "Oud" }] };
      if (pad === "/api/meldingen/5") return melding;
      if (pad === "/api/auth/me") return { gebruikersnaam: "mark", rol: "beheerder" };
      throw new Error("Melding niet gevonden.");
    },
    async post(pad, body) { log.push(["POST", pad, body]); return null; },
    async put(pad, body) { log.push(["PUT", pad, body]); return null; },
    async bestand() { return { data: "iVBOR", mimeType: "image/png" }; },
  };
}

test("tools hebben een naam, beschrijving en schema", () => {
  for (const t of TOOLS) {
    assert.match(t.name, /^[a-z_]+$/);
    assert.ok(t.description.length > 20, t.name);
    assert.equal(t.inputSchema.type, "object");
  }
});

test("meldingen_lijst: standaard alleen open, met melder voor de beheerder", async () => {
  const r = await voerUit(nepApi(), "meldingen_lijst", {});
  assert.match(r.content[0].text, /^1 melding\(en\) \(beheerder/);
  assert.match(r.content[0].text, /#5 \[wens, nieuw\] Sluitknop — gast/);
  assert.doesNotMatch(r.content[0].text, /Oud/);
  const alle = await voerUit(nepApi(), "meldingen_lijst", { filter: "alle" });
  assert.match(alle.content[0].text, /#1 \[wens, opgelost\] Oud/);
});

test("melding_bekijken: tekst met context en gesprek, plus de afbeelding", async () => {
  const r = await voerUit(nepApi(), "melding_bekijken", { id: 5 });
  assert.match(r.content[0].text, /pad: Test/);
  assert.match(r.content[0].text, /mark \(.*\): Komt eraan/);
  assert.deepEqual(r.content[1], { type: "image", data: "iVBOR", mimeType: "image/png" });
});

test("reageren en behandelen sturen de juiste verzoeken; fouten worden isError", async () => {
  const api = nepApi();
  await voerUit(api, "melding_reageren", { id: 5, tekst: " Opgelost " });
  await voerUit(api, "melding_behandelen", { id: 5, status: "opgelost", toelichting: "In 0.20.2" });
  assert.deepEqual(api.log.slice(-2), [
    ["POST", "/api/meldingen/5/reacties", { tekst: "Opgelost" }],
    ["PUT", "/api/meldingen/5/behandeling", { status: "opgelost", toelichting: "In 0.20.2" }],
  ]);
  const leeg = await voerUit(api, "melding_behandelen", { id: 5 });
  assert.equal(leeg.isError, true);
  const weg = await voerUit(api, "melding_bekijken", { id: 99 });
  assert.equal(weg.isError, true);
  assert.match(weg.content[0].text, /niet gevonden/);
});

test("api: Bearer-token in de header, 401 wordt een duidelijke melding", async () => {
  let kop;
  const api = maakApi({ basis: "http://x/", token: "omt_abc", fetchFn: async (url, opt) => { kop = opt.headers; return new Response("{}", { status: 401 }); } });
  await assert.rejects(api.get("/api/meldingen"), /OMNIUM_TOKEN/);
  assert.equal(kop.Authorization, "Bearer omt_abc");
});

// ── Modeltools (AI-1 stap 2) ──

/** Nep-server met één project: map Test met een use case-diagram (gebruiker, test). */
function nepProjectApi({ recht = "schrijven" } = {}) {
  const log = [];
  const inhoud = {
    formaat: "studio-project", versie: 3, project: { id: "p1", naam: "Zandbak" },
    structuur: { mappen: { m1: { id: "m1", naam: "Test", ouderId: null, volgorde: 1 } }, plaatsing: { "usecase05::d_uc": "m1" } },
    kruisverbanden: [],
    profielen: {
      usecase05: {
        diagramTypeId: "usecase",
        elements: { e_gebr: { id: "e_gebr", naam: "gebruiker", elementType: "actor", compartimenten: [], data: {} } },
        diagrams: { d_uc: { id: "d_uc", naam: "Use case model", diagramType: "usecase", nodes: [{ elementId: "e_gebr", position: { x: 40, y: 40 } }], edges: [] } },
      },
    },
  };
  // Eén operatie ná de snapshot: de use case "test" (moet meegenomen worden).
  const ops = [{ volgnummer: 8, store: "model:usecase05", op: "patchElementen", args: [{ zet: { e_test: { id: "e_test", naam: "test", elementType: "usecase", compartimenten: [], data: {} } }, wis: [] }] },
    { volgnummer: 9, store: "model:usecase05", op: "patchDiagrammen", args: [{ zet: { d_uc: { ...inhoud.profielen.usecase05.diagrams.d_uc, nodes: [...inhoud.profielen.usecase05.diagrams.d_uc.nodes, { elementId: "e_test", position: { x: 300, y: 40 } }] } }, wis: [] }] }];
  return {
    log,
    basis: "http://test",
    async get(pad) {
      log.push(["GET", pad]);
      if (pad === "/api/studio/projecten") return [{ id: "p1", naam: "Zandbak", recht, versie: 3 }];
      if (pad === "/api/studio/projecten/p1") return { id: "p1", naam: "Zandbak", versie: 3, tot_volgnummer: 7, recht, inhoud };
      if (pad.startsWith("/api/studio/projecten/p1/ops?vanaf=7")) return { ops, laatste: 9, meer: false };
      throw new Error(`onverwacht ${pad}`);
    },
    async post(pad, body) { log.push(["POST", pad, body]); return { van: 10, tot: 10 + body.ops.length - 1 }; },
    async put() { throw new Error("niet verwacht"); },
  };
}

test("modeltalen: lijst en één taal met regels en aanwijzingen", async () => {
  const lijst = await voerUit(nepProjectApi(), "modeltalen", {});
  assert.match(lijst.content[0].text, /usecase05 — Use case/);
  const uc = await voerUit(nepProjectApi(), "modeltalen", { taal: "usecase05" });
  assert.match(uc.content[0].text, /associatie: Associatie — actor → usecase/);
  assert.match(uc.content[0].text, /Aanwijzingen:/);
});

test("project_bekijken: boom, en de inhoud van een map met ids (snapshot + ops)", async () => {
  const boom = await voerUit(nepProjectApi(), "project_bekijken", { project: "zandbak" });
  assert.match(boom.content[0].text, /▸ Test\n {2}◇ Use case model \[Use case, d_uc\]/);
  const map = await voerUit(nepProjectApi(), "project_bekijken", { project: "Zandbak", map: "Test" });
  assert.match(map.content[0].text, /element e_gebr: actor "gebruiker"/);
  assert.match(map.content[0].text, /element e_test: usecase "test"/);
});

test("model_wijzigen: voorstel stuurt niets; toepassen stuurt de operaties", async () => {
  const plan = { uitleg: "verbind", diagrammen: [], elementen: [], connectoren: [{ type: "associatie", bron: "e_test", doel: "e_gebr" }] };
  const api = nepProjectApi();
  const voorstel = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan });
  assert.match(voorstel.content[0].text, /Voorstel \(nog niet toegepast\).*1 relatie/);
  assert.match(voorstel.content[0].text, /\+ associatie: gebruiker → test/);
  assert.match(voorstel.content[0].text, /omgedraaid/);
  assert.equal(api.log.filter(([m]) => m === "POST").length, 0);
  const klaar = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan, toepassen: true });
  assert.match(klaar.content[0].text, /^Toegepast/);
  const [, pad, body] = api.log.find(([m]) => m === "POST");
  assert.equal(pad, "/api/studio/projecten/p1/ops");
  assert.match(body.clientId, /^mcp-/);
  assert.deepEqual(body.ops.map((o) => `${o.store}:${o.op}`), ["model:usecase05:patchElementen"]);
  const con = Object.values(body.ops[0].args[0].zet)[0];
  assert.deepEqual([con.source, con.target], ["e_gebr", "e_test"]);
});

test("model_wijzigen: met alleen leesrecht weigert toepassen", async () => {
  const r = await voerUit(nepProjectApi({ recht: "lezen" }), "model_wijzigen", { project: "Zandbak", plan: { diagrammen: [], elementen: [], connectoren: [] }, toepassen: true });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /leesrecht/);
});

test("model_wijzigen: een sequence-plan krijgt punten bij elk bericht, zodat de Studio de activaties toont", async () => {
  // Een plan kent alleen levenslijnen en berichten van lijn naar lijn. Tot 06-11 ging dat zo naar
  // de server: dozen van 160 × 70, alle berichten op één hoogte en geen activaties.
  const plan = {
    uitleg: "bewaren",
    diagrammen: [{ sleutel: "d1", taal: "sequence05", naam: "Bewaren" }],
    elementen: [
      { sleutel: "a", type: "levenslijn", naam: "Gebruiker", diagram: "d1" },
      { sleutel: "b", type: "levenslijn", naam: "Studio", diagram: "d1" },
    ],
    connectoren: [
      { type: "synchroon", bron: "a", doel: "b", naam: "bewaar" },
      { type: "retour", bron: "b", doel: "a", naam: "klaar" },
    ],
  };
  const api = nepProjectApi();
  const klaar = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan, toepassen: true });
  assert.match(klaar.content[0].text, /^Toegepast/);
  const [, , body] = api.log.find(([m]) => m === "POST");
  const zet = body.ops.find((o) => o.store === "model:sequence05" && o.op === "patchElementen").args[0].zet;
  const diagram = Object.values(body.ops.find((o) => o.store === "model:sequence05" && o.op === "patchDiagrammen").args[0].zet)[0];
  const alle = Object.values(zet);
  assert.equal(alle.filter((e) => e.elementType === "punt").length, 4, "twee punten per bericht");
  const berichten = alle.filter((e) => e.source);
  assert.equal(berichten.length, 2);
  assert.ok(berichten.every((e) => zet[e.source].elementType === "punt" && zet[e.target].elementType === "punt"), "de berichten lopen van punt naar punt");
  const lijnen = diagram.nodes.filter((n) => zet[n.elementId].elementType === "levenslijn");
  assert.ok(lijnen.every((n) => !n.size && n.position.y === lijnen[0].position.y), "levenslijnen op één rij, zonder bewaarde maat");
  // De samenvatting van de taal zegt de AI-client hoe het moet.
  const taal = await voerUit(nepProjectApi(), "modeltalen", { taal: "sequence05" });
  assert.match(taal.content[0].text, /Maak zelf geen punten en geen activaties/);
});

test("model_wijzigen: een bestaand diagram hernoemen (Mark, 06-11: de assistent beloofde het, maar deed het niet)", async () => {
  const plan = { uitleg: "passende naam", diagrammen: [{ sleutel: "d1", bestaand: "d_uc", naam: "Bibliotheek gebruiken" }], elementen: [], connectoren: [] };
  const api = nepProjectApi();
  const voorstel = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan });
  assert.match(voorstel.content[0].text, /1 diagram hernoemd/);
  assert.match(voorstel.content[0].text, /~ diagram hernoemd: Use case model → Bibliotheek gebruiken/);
  const klaar = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan, toepassen: true });
  assert.match(klaar.content[0].text, /^Toegepast/);
  const [, , body] = api.log.find(([m]) => m === "POST");
  const op = body.ops.find((o) => o.op === "patchDiagrammen");
  assert.ok(op, `verwacht patchDiagrammen, kreeg ${body.ops.map((o) => o.op).join(",")}`);
  assert.equal(op.args[0].zet.d_uc.naam, "Bibliotheek gebruiken");
  // De knopen blijven (ook de use case uit de op ná de snapshot).
  assert.deepEqual(op.args[0].zet.d_uc.nodes.map((n) => n.elementId).sort(), ["e_gebr", "e_test"]);
});

test("model_wijzigen: lijnen (Mark, 07-11: \"kan de MCP ook lijntypes wijzigen?\") — vorm en vast uiteinde op een bestaande relatie", async () => {
  const api = nepProjectApi();
  // Een associatie gebruiker → test, als op ná de snapshot.
  const get = api.get.bind(api);
  api.get = async (pad) => {
    const r = await get(pad);
    if (pad.startsWith("/api/studio/projecten/p1/ops")) {
      r.ops = [...r.ops, { volgnummer: 10, store: "model:usecase05", op: "patchElementen", args: [{ zet: { e_as: { id: "e_as", naam: "", elementType: "associatie", source: "e_gebr", target: "e_test", compartimenten: [], data: {} } }, wis: [] }] }];
      r.laatste = 10;
    }
    return r;
  };
  const plan = { uitleg: "hoekig", diagrammen: [], elementen: [], connectoren: [], lijnen: [{ diagram: "d_uc", relatie: "e_as", vorm: "hoekig", bron: "rechts" }] };
  const voorstel = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan });
  assert.match(voorstel.content[0].text, /1 lijn gewijzigd/);
  assert.match(voorstel.content[0].text, /~ lijnen: relatie e_as — vorm hoekig, bron rechts/);
  const klaar = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan, toepassen: true });
  assert.match(klaar.content[0].text, /^Toegepast/);
  const [, , body] = api.log.find(([m]) => m === "POST");
  const op = body.ops.find((o) => o.op === "patchDiagrammen");
  assert.deepEqual(op.args[0].zet.d_uc.lijnen.e_as, { vorm: "hoekig", hoeken: null, knikken: [], sourceHandle: "source-right" });
});

test("AI-3 (08-11): de server zegt welke code hij draait, en waarschuwt als de repo verder is", async () => {
  const { codeStand, codeStandTekst } = await import("./codestand.mjs");
  const bij = codeStand(() => codeStand().gestart);
  assert.equal(bij.verouderd, false);
  const oud = codeStand(() => "ffffff0");
  if (oud.gestart) {
    assert.equal(oud.verouderd, true);
    assert.match(codeStandTekst(oud), /Herstart de server/);
  }
  assert.match(codeStandTekst({ gestart: null, sinds: new Date(), huidig: null, verouderd: false }), /onbekend/);
});

test("model_wijzigen: een handeling van de taal (10-12) — de code van het profiel draait hier, het verschil gaat als operaties mee", async () => {
  const { profielen, zetProfielen, zetDescriptor } = await import("./model.mjs");
  const origineel = profielen();
  // Proefprofiel: use case met één handeling op het diagram en één op een actor.
  zetProfielen(origineel.map((p) => (p.id !== "usecase05" ? p : { ...p, handelingen: [
    { id: "schuif", label: "Alles opschuiven", omschrijving: "Schuift alles 10 naar rechts.", diagram: true },
    { id: "merk", label: "Merken", typen: ["actor"] },
  ] })));
  zetDescriptor("usecase", {
    id: "usecase",
    acties: [{ id: "schuif", label: "Alles opschuiven", doe: ({ s, diagramId }) => {
      const d = s.diagrams[diagramId];
      s.patchDiagrammen({ zet: { [diagramId]: { ...d, nodes: d.nodes.map((n) => ({ ...n, position: { x: n.position.x + 10, y: n.position.y } })) } } });
    } }],
    elementTypes: [{ id: "actor", acties: [{ id: "merk", label: "Merken", doe: (el, { s }) => s.updateElement(el.id, { data: { gemerkt: true } }) }] }, { id: "usecase" }],
  });
  try {
    const talen = await voerUit(nepProjectApi(), "modeltalen", { taal: "usecase05" });
    assert.match(talen.content[0].text, /Handelingen \(in model_wijzigen: handelingen\):\n- schuif: Alles opschuiven — op het hele diagram \(Schuift alles 10 naar rechts\.\)\n- merk: Merken — op elementen van type actor/);

    const plan = { uitleg: "doe", diagrammen: [], elementen: [], connectoren: [], handelingen: [
      { diagram: "d_uc", actie: "schuif" },
      { diagram: "d_uc", actie: "merk", elementen: ["e_gebr", "e_test"] },
      { diagram: "d_uc", actie: "bestaat-niet" },
    ] };
    const api = nepProjectApi();
    const voorstel = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan });
    const t = voorstel.content[0].text;
    assert.match(t, /2 handelingen uitgevoerd/);
    assert.match(t, /~ handeling Alles opschuiven \(heel diagram\) — het diagram gewijzigd/);
    assert.match(t, /~ handeling Merken: gebruiker — 1 element\(en\) gewijzigd/);
    assert.match(t, /test is een usecase; handeling "Merken" kent dat type niet/);
    assert.match(t, /Handeling "bestaat-niet" bestaat niet voor deze taal \(wel: schuif, merk\)/);
    assert.equal(api.log.filter(([m]) => m === "POST").length, 0);

    await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "Test", plan, toepassen: true });
    const [, , body] = api.log.find(([m]) => m === "POST");
    const dia = body.ops.find((o) => o.op === "patchDiagrammen").args[0].zet.d_uc;
    assert.deepEqual(dia.nodes.map((n) => n.position.x), [50, 310]);
    assert.equal(body.ops.find((o) => o.op === "patchElementen").args[0].zet.e_gebr.data.gemerkt, true);
  } finally {
    zetProfielen(origineel);
    zetDescriptor("usecase", undefined);
  }
});

test("handelingen draaien zonder canvas: elke `doe` van Schakeling op de voorbeelden, met alleen een store", async () => {
  const { descriptorVoor, profielen } = await import("./model.mjs");
  const d = await descriptorVoor("schakeling");
  assert.ok(d, "de descriptor van Schakeling laadt in Node");
  const { handelingenOverzicht, voerHandelingUit } = await import("../../web/vite/src/diagramcore/types/handelingen.js");
  const { voorbeeldModel } = await import("../../web/vite/src/diagramprofielen/schakeling/voorbeelden/schakelingen.js");
  const { elements, diagrams } = voorbeeldModel();
  const overzicht = handelingenOverzicht(d);
  assert.ok(overzicht.some((h) => h.id === "draai-rechts" && h.typen.includes("weerstand")));
  // profielen.json loopt gelijk met de code (anders: node scripts/profielen-voor-mcp.mjs in web/vite).
  assert.deepEqual(profielen().find((p) => p.id === "schakeling05").handelingen, overzicht);
  const diagramId = Object.keys(diagrams)[0];
  // De hook naVerplaatsen (na `posities` of een opstelling) draait net zo zonder canvas.
  const { voerNaVerplaatsenUit } = await import("../../web/vite/src/diagramcore/types/handelingen.js");
  // Een knoop van een type met een eigen handeling (de eerste handeling kan er een op het diagram zijn).
  const metTypen = overzicht.find((h) => !h.diagram);
  const knoop = diagrams[diagramId].nodes.find((n) => metTypen.typen.includes(elements[n.elementId]?.elementType));
  const verschoven = { ...diagrams, [diagramId]: { ...diagrams[diagramId], nodes: diagrams[diagramId].nodes.map((n) => (n === knoop ? { ...n, position: { x: n.position.x + 40, y: n.position.y + 20 } } : n)) } };
  const naVerplaatsen = voerNaVerplaatsenUit(d, { elements, diagrams: verschoven, diagramId, voorkomens: [{ nodeId: knoop.nodeId || knoop.elementId, elementId: knoop.elementId }] });
  assert.equal(naVerplaatsen.fout, undefined, `naVerplaatsen: ${naVerplaatsen.fout}`);
  assert.equal(naVerplaatsen.uitgevoerd, 1);
  for (const h of overzicht) {
    const elementIds = h.diagram ? [] : diagrams[diagramId].nodes.map((n) => n.elementId).filter((id) => h.typen.includes(elements[id]?.elementType)).slice(0, 2);
    if (!h.diagram && !elementIds.length) continue;
    const na = voerHandelingUit(d, h.id, { elements, diagrams, diagramId, elementIds });
    assert.equal(na.fout, undefined, `${h.id}: ${na.fout}`);
    assert.ok(na.uitgevoerd >= 1, `${h.id} is uitgevoerd`);
  }
});

test("model_wijzigen: de projectboom (11-12) — map maken, hernoemen en een element erin zetten", async () => {
  const api = nepProjectApi();
  const plan = { uitleg: "boom", diagrammen: [], elementen: [], connectoren: [], boom: [
    { maak: "Actoren", in: "/Test" },
    { zet: "e_gebr", in: "/Test/Actoren" },
    { hernoem: "/Test", naam: "Proef" },
    { verschuif: "/Bestaat niet", naar: "/" },
  ] };
  const voorstel = await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "/", plan });
  const t = voorstel.content[0].text;
  assert.match(t, /\+ map Actoren/);
  assert.match(t, /~ map \/Test heet nu Proef/);
  assert.match(t, /~ gebruiker staat nu in \/Test\/Actoren|~ e_gebr staat nu in \/Test\/Actoren/);
  assert.match(t, /NIET GEDAAN[\s\S]*"\/Bestaat niet" bestaat niet/);
  await voerUit(api, "model_wijzigen", { project: "Zandbak", map: "/", plan, toepassen: true });
  const [, , body] = api.log.find(([m]) => m === "POST");
  const ops = body.ops.map((o) => `${o.store}:${o.op}`);
  assert.deepEqual(ops, ["structuur:nieuweMap", "structuur:patchStructuur", "structuur:plaatsPerMap"]);
  const nieuw = body.ops[0].args;
  assert.deepEqual([nieuw[0], nieuw[1]], ["Actoren", "m1"]);
  assert.deepEqual(body.ops[1].args[0].zetMappen.m1, { id: "m1", naam: "Proef", ouderId: null, volgorde: 1 });
  assert.deepEqual(body.ops[2].args[0], { [nieuw[2]]: ["el::usecase05::e_gebr"] });
});

test("zoekElementen: exacte BWB-verwijzing, bevat-zoeken op naam, relaties niet (15-12)", async () => {
  const { zoekElementen } = await import("./model.mjs");
  const proj = {
    mappen: { m1: { id: "m1", naam: "Wetgeving", ouderId: null } },
    plaatsing: { "el::archimate::a1": "m1" },
    profielen: {
      archimate: {
        elements: {
          a1: { id: "a1", naam: "Awb art. 4:13", elementType: "constraint", data: { bwbVerwijzing: "jci1.3:c:BWBR0005537&artikel=4:13" } },
          a2: { id: "a2", naam: "Beslistermijn", elementType: "requirement", data: {} },
          r1: { id: "r1", naam: "Awb", elementType: "realisatie", source: "a1", target: "a2" },
        },
        diagrams: { d1: { id: "d1", naam: "Motivatie", nodes: [{ elementId: "a2" }] } },
      },
    },
  };
  const exact = zoekElementen(proj, { tekst: " JCI1.3:c:BWBR0005537&artikel=4:13 ", veld: "bwbVerwijzing" });
  assert.equal(exact.length, 1);
  assert.equal(exact[0].id, "a1");
  assert.equal(exact[0].waar, "map Wetgeving");
  assert.equal(zoekElementen(proj, { tekst: "jci1.3:c:BWBR0005537", veld: "bwbVerwijzing" }).length, 0, "met veld: geen deel-treffer");
  const opNaam = zoekElementen(proj, { tekst: "awb" });
  assert.deepEqual(opNaam.map((e) => e.id), ["a1"], "relatie r1 telt niet mee");
  assert.equal(zoekElementen(proj, { tekst: "termijn" })[0].waar, "diagram Motivatie");
  assert.equal(zoekElementen(proj, { tekst: "BWBR0005537" })[0].treffer.startsWith("bwbVerwijzing="), true);
});

/** nepProjectApi plus afsplitsen en vergelijken (15-12). */
function nepTakApi({ bestaand = false, conflict409 = false } = {}) {
  const basis = nepProjectApi();
  const lijst = [{ id: "p1", naam: "Zandbak", recht: "schrijven", versie: 3 }];
  if (bestaand) lijst.push({ id: "b1", naam: "Zandbak — Test", herkomst: { ouderProject: "p1", mapId: "m1", gearchiveerd: false } });
  return {
    ...basis,
    async get(pad) {
      if (pad === "/api/studio/projecten") return lijst;
      if (pad === "/api/studio/projecten/b2/vergelijk") {
        return {
          telling: { nieuw: 1, gewijzigd: 1, weg: 0, conflict: 0, main: 1 },
          verschillen: [
            { soort: "element", profielId: "archimate", id: "c1", naam: "Awb 4:13", status: "nieuw", inScope: true, elementType: "constraint", velden: [] },
            { soort: "element", profielId: "archimate", id: "w1", naam: "Wetgeving", status: "gewijzigd", inScope: false, velden: ["data.url"] },
            { soort: "diagram", profielId: "bpmn", id: "d9", naam: "Proces", status: "main", inScope: true, velden: [] },
          ],
        };
      }
      return basis.get(pad);
    },
    async post(pad, body) {
      basis.log.push(["POST", pad, body]);
      if (pad.endsWith("/afsplitsen")) {
        if (conflict409) throw Object.assign(new Error("HTTP 409"), { status: 409, data: { reden: "branch_bestaat", projectId: "b7" } });
        return { id: "b2", naam: body.naam };
      }
      return basis.post(pad, body);
    },
  };
}

test("project_afsplitsen: map op pad, standaardnaam, bestaande branch of 409 hergebruikt (15-12)", async () => {
  const api = nepTakApi();
  const r = await voerUit(api, "project_afsplitsen", { project: "Zandbak", map: "Test" });
  assert.match(r.content[0].text, /^Branch gemaakt: Zandbak — Test \(id b2\)/);
  assert.deepEqual(api.log.find((l) => l[0] === "POST")[2], { naam: "Zandbak — Test", mapId: "m1" });
  const al = await voerUit(nepTakApi({ bestaand: true }), "project_afsplitsen", { project: "p1", map: "Test" });
  assert.match(al.content[0].text, /^Er was al een branch voor deze map: Zandbak — Test \(id b1\)/);
  const c = await voerUit(nepTakApi({ conflict409: true }), "project_afsplitsen", { project: "p1", map: "Test" });
  assert.match(c.content[0].text, /id b7/);
  const geen = await voerUit(nepTakApi(), "project_afsplitsen", { project: "p1", map: "Bestaat niet" });
  assert.match(geen.content[0].text, /Map "Bestaat niet" bestaat niet/);
});

test("project_vergelijken: groepen in de map, buiten de map en op MAIN; json-vorm (15-12)", async () => {
  const api = nepTakApi();
  const orig = api.get;
  api.get = async (pad) => (pad === "/api/studio/projecten" ? [{ id: "b2", naam: "Zandbak — Test", herkomst: { ouderProject: "p1", mapId: "m1" } }] : orig(pad));
  const t = await voerUit(api, "project_vergelijken", { project: "b2" });
  assert.match(t.content[0].text, /In de afgesplitste map \(1\):\n- nieuw element \(constraint\): Awb 4:13 \[archimate, c1\]/);
  assert.match(t.content[0].text, /Buiten de map .*\(1\):\n- gewijzigd element: Wetgeving \[archimate, w1\] — data\.url/);
  assert.match(t.content[0].text, /Alleen op MAIN veranderd .*\(1\)/);
  const j = JSON.parse((await voerUit(api, "project_vergelijken", { project: "b2", vorm: "json" })).content[0].text);
  assert.equal(j.ouder, "p1");
  assert.deepEqual([j.inMap.length, j.buitenMap.length, j.opMain.length], [1, 1, 1]);
  assert.equal(j.inMap[0].sleutel, "element:archimate:c1");
  const geenTak = await voerUit(nepTakApi(), "project_vergelijken", { project: "p1" });
  assert.match(geenTak.content[0].text, /is geen branch/);
});

// ── Beslistabel vullen (17-12, dienstenmodule 4a) ──

/** Nep-server met een DRD: invoergegeven "leeftijd" → beslissing "Tarief". */
function nepDrdApi() {
  const log = [];
  const elements = {
    d1: { id: "d1", naam: "Tarief", elementType: "decision", compartimenten: [], data: {} },
    i1: { id: "i1", naam: "leeftijd", elementType: "inputData", compartimenten: [], data: { gegeven: { veldNaam: "leeftijd" } } },
    c1: { id: "c1", elementType: "infoReq", source: "i1", target: "d1", data: {} },
  };
  const inhoud = { formaat: "studio-project", versie: 3, project: { id: "p1", naam: "Zandbak" }, structuur: { mappen: {}, plaatsing: {} }, kruisverbanden: [], profielen: { dmnDrd05: { diagramTypeId: "dmn-drd", elements, diagrams: {} } } };
  return {
    log,
    basis: "http://test",
    async get(pad) {
      log.push(["GET", pad]);
      if (pad === "/api/studio/projecten") return [{ id: "p1", naam: "Zandbak", recht: "schrijven", versie: 3 }];
      if (pad === "/api/studio/projecten/p1") return { id: "p1", naam: "Zandbak", versie: 3, tot_volgnummer: 1, recht: "schrijven", inhoud };
      if (pad.startsWith("/api/studio/projecten/p1/ops")) return { ops: [], laatste: 1, meer: false };
      throw new Error(`onverwacht ${pad}`);
    },
    async post(pad, body) { log.push(["POST", pad, body]); return { van: 2, tot: 2 }; },
    async put() { throw new Error("niet verwacht"); },
  };
}

test("beslistabel_vullen: voorstel met vaste id's, toepassen stuurt één element; fouten sturen niets", async () => {
  const tabel = { hitPolicy: "FIRST", uitvoer: [{ naam: "tarief", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "5" } }, { invoer: {}, uitvoer: { tarief: "10" } }] };
  const api = nepDrdApi();
  const voorstel = await voerUit(api, "beslistabel_vullen", { project: "Zandbak", beslissing: "tarief", tabel });
  const t = voorstel.content[0].text;
  assert.match(t, /^Voorstel \(nog niet toegepast\): beslistabel van "Tarief" \(d1\)/);
  assert.match(t, /Regels: 2 nieuw/);
  assert.match(t, /Invoer: leeftijd \[in_invoer_i1\]/);
  const ids = [...t.matchAll(/(rule_\w+):/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  assert.equal(api.log.filter(([m]) => m === "POST").length, 0);

  const klaar = await voerUit(api, "beslistabel_vullen", { project: "Zandbak", beslissing: "d1", tabel, toepassen: true });
  assert.match(klaar.content[0].text, /^Toegepast/);
  const [, pad, body] = api.log.find(([m]) => m === "POST");
  assert.equal(pad, "/api/studio/projecten/p1/ops");
  assert.deepEqual(body.ops.map((o) => `${o.store}:${o.op}`), ["model:dmnDrd05:patchElementen"]);
  const el = body.ops[0].args[0].zet.d1;
  assert.deepEqual(el.data.beslistabel.rules.map((r) => r.id), ids);
  assert.equal(el.data.beslistabel.hitPolicy, "FIRST");

  const mis = await voerUit(nepDrdApi(), "beslistabel_vullen", { project: "Zandbak", beslissing: "d1", tabel: { uitvoer: [{ naam: "x" }], regels: [{ invoer: { inkomen: "> 1" }, uitvoer: { x: "1" } }] }, toepassen: true });
  assert.equal(mis.isError, true);
  assert.match(mis.content[0].text, /^NIET toegepast[\s\S]*geen invoerkolom "inkomen"/);
  const onbekend = await voerUit(nepDrdApi(), "beslistabel_vullen", { project: "Zandbak", beslissing: "Bestaat niet", tabel: {} });
  assert.match(onbekend.content[0].text, /Geen beslissing "Bestaat niet".*Tarief \(d1\)/);
});

test("5a: een beslisregel koppelen aan een wetsartikel (verbanden met vanDeel), en melden als de tabel verandert", async () => {
  // Nep-server die de operaties onthoudt: zo lezen de volgende aanroepen wat er echt staat.
  const ops = [];
  const basis = nepDrdApi();
  const api = {
    ...basis,
    async get(pad) {
      if (pad === "/api/studio/projecten/p1") {
        const p = await basis.get(pad);
        p.inhoud.profielen.archimate05 = { diagramTypeId: "archimate", elements: { art: { id: "art", naam: "Awb 4:13", elementType: "constraint", compartimenten: [], data: {} } }, diagrams: {} };
        p.inhoud.structuur.mappen = { m: { id: "m", naam: "Dienst", ouderId: null } };
        p.inhoud.structuur.plaatsing = { "el::dmnDrd05::d1": "m", "el::dmnDrd05::i1": "m", "el::archimate05::art": "m" };
        return structuredClone(p);
      }
      if (pad.includes("/ops?vanaf=")) { const v = Number(/vanaf=(\d+)/.exec(pad)[1]); return { ops: ops.filter((o) => o.volgnummer > v), laatste: 1 + ops.length, meer: false }; }
      return basis.get(pad);
    },
    async post(pad, body) { for (const o of body.ops) ops.push({ ...o, volgnummer: 2 + ops.length }); return {}; },
  };
  const roep = async (naam, args) => (await voerUit(api, naam, { project: "Zandbak", ...args })).content[0].text;
  const tabel = { hitPolicy: "FIRST", uitvoer: [{ naam: "tarief", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "5" } }, { invoer: {}, uitvoer: { tarief: "10" } }] };
  const gevuld = await roep("beslistabel_vullen", { beslissing: "d1", tabel, toepassen: true });
  const regel = /(rule_\w+): < 18/.exec(gevuld)[1];
  const t = await roep("model_wijzigen", { map: "Dienst", toepassen: true, plan: { verbanden: [{ van: "d1", vanDeel: regel, naar: "art", soort: "komt voort uit" }, { van: "d1", vanDeel: "rule_bestaat_niet", naar: "art", soort: "komt voort uit" }] } });
  assert.ok(t.includes(`+ verband: Tarief (${regel}) komt voort uit Awb 4:13`), t);
  assert.ok(!t.includes("+ verband: Tarief (rule_bestaat_niet)"));
  assert.match(t, /NIET GEDAAN[\s\S]*geen deel "rule_bestaat_niet"/);
  const links = ops.filter((o) => o.store === "kruis").flatMap((o) => o.args[0].zet);
  assert.equal(links.length, 1);
  assert.deepEqual([links[0].rij.deel.soort, links[0].rij.deel.id], ["regel", regel]);
  assert.match(await roep("project_bekijken", { map: "Dienst" }), new RegExp(`${regel}: < 18 → 5[\\s\\S]*verband: d1 "Tarief" regel "leeftijd < 18 → 5" \\[regel:${regel}\\] — komt voort uit → art "Awb 4:13"`));
  // Dezelfde tabel opnieuw: niets te melden. Andere inhoud onder dezelfde id, of de regel weg: wel.
  assert.ok(!(await roep("beslistabel_vullen", { beslissing: "d1", tabel })).includes("Verwijzingen om na te kijken"));
  assert.match(await roep("beslistabel_vullen", { beslissing: "d1", tabel: { erbij: true, regels: [{ id: regel, uitvoer: { tarief: "6" } }] } }), /Verwijzingen om na te kijken[\s\S]*Awb 4:13.*andere inhoud/);
  assert.match(await roep("beslistabel_vullen", { beslissing: "d1", tabel: { regels: [tabel.regels[1]] } }), /Awb 4:13.*raakt los/);
});

test("4b: formulier_vullen leest, vult en meldt een verband dat los raakt; fouten sturen niets", async () => {
  const ops = [];
  const inhoud = { formaat: "studio-project", versie: 3, project: { id: "p1", naam: "Zandbak" }, structuur: { mappen: {}, plaatsing: {} }, kruisverbanden: [], profielen: {
    formulierdiagram: { diagramTypeId: "formulier", elements: { f: { id: "f", naam: "Beoordelen", elementType: "formulier", compartimenten: [], data: {} } }, diagrams: { d: { id: "d", naam: "Beoordelen", nodes: [{ elementId: "f", position: { x: 0, y: 0 } }], edges: [] } } },
    archimate05: { diagramTypeId: "archimate", elements: { art: { id: "art", naam: "Awb 4:13", elementType: "constraint", compartimenten: [], data: {} } }, diagrams: { w: { id: "w", naam: "Wet", nodes: [{ elementId: "art", position: { x: 0, y: 0 } }], edges: [] } } } } };
  const api = {
    basis: "http://test",
    async get(pad) {
      if (pad === "/api/studio/projecten") return [{ id: "p1", naam: "Zandbak", recht: "schrijven" }];
      if (pad === "/api/studio/projecten/p1") return structuredClone({ id: "p1", naam: "Zandbak", tot_volgnummer: 0, recht: "schrijven", inhoud });
      const v = Number(/vanaf=(\d+)/.exec(pad)[1]);
      return { ops: ops.filter((o) => o.volgnummer > v), laatste: ops.length, meer: false };
    },
    async post(pad, body) { for (const o of body.ops) ops.push({ ...o, volgnummer: ops.length + 1 }); return {}; },
  };
  const roep = async (naam, args) => voerUit(api, naam, { project: "Zandbak", ...args });
  const layout = { soort: "taak", elementen: [{ type: "groep", label: "Besluit", elementen: [{ type: "veld", bron: "dossier", bronPad: "/besluit", label: "Besluit" }] }, { type: "knop", label: "Indienen" }] };
  const voorstel = (await roep("formulier_vullen", { formulier: "Beoordelen", layout })).content[0].text;
  assert.match(voorstel, /Voorstel[\s\S]*Velden: 1 nieuw[\s\S]*key besluit ← dossier:\/besluit/);
  assert.equal(ops.length, 0);
  const mis = await roep("formulier_vullen", { formulier: "f", layout: { elementen: [{ type: "veld", label: "X" }] }, toepassen: true });
  assert.ok(mis.isError && ops.length === 0);
  const id = /key besluit .* \[([0-9a-f-]{36})\]/.exec(voorstel)[1];
  const na = (await roep("formulier_vullen", { formulier: "f", layout, toepassen: true, waarschuwingenVoorgelegd: true })).content[0].text;
  assert.ok(na.startsWith("Toegepast") && na.includes(id));
  assert.deepEqual(ops.map((o) => o.op), ["patchDiagrammen", "patchElementen"]);
  const gelezen = JSON.parse((await roep("formulier_vullen", { formulier: "f" })).content[0].text.split("\n").slice(1).join("\n"));
  assert.equal(gelezen.elementen[0].elementen[0].id, id);
  // Een verband op het veld, gelegd op zijn key; hernoemen met id houdt het goed, weglaten meldt het.
  const v = (await roep("model_wijzigen", { toepassen: true, plan: { verbanden: [{ van: gelezen.elementen[0].id, vanDeel: "besluit", naar: "art", soort: "komt voort uit" }], diagrammen: [{ sleutel: "a", bestaand: "d" }] } })).content[0].text;
  const links = ops.filter((o) => o.store === "kruis").flatMap((o) => o.args[0].zet);
  assert.equal(links[0]?.rij.deel.id, id, v);
  gelezen.elementen[0].elementen[0].key = "uitkomst";
  assert.ok(!(await roep("formulier_vullen", { formulier: "f", layout: gelezen })).content[0].text.includes("Verbanden om na te kijken"));
  gelezen.elementen.shift();
  assert.match((await roep("formulier_vullen", { formulier: "f", layout: gelezen })).content[0].text, /Weg: groep[\s\S]*Verbanden om na te kijken[\s\S]*Awb 4:13" raakt los/);
});

test("project_vergelijken noemt een pijl naar zijn uiteinden en telt de regels van een tabel (17-12)", () => {
  const t = vergelijkTekst(vergelijkOverzicht({ telling: { nieuw: 2 }, verschillen: [
    { soort: "element", elementType: "infoReq", profielId: "x", id: "p", naam: "", van: "leeftijd", naar: "Tarief", status: "nieuw", inScope: true },
    { soort: "element", elementType: "decision", profielId: "x", id: "d", naam: "Tarief", status: "gewijzigd", velden: ["data.beslistabel"], regels: { nieuw: 2, gewijzigd: 0, weg: 1 }, inScope: true },
    { soort: "kruisverband", profielId: null, id: "L", naam: "komt voort uit", van: "Tarief (< 18 → 5)", naar: "Awb 4:13", status: "nieuw", inScope: true },
    { soort: "element", elementType: "infoReq", profielId: "x", id: "oud", naam: "", status: "nieuw", inScope: true },
  ] }));
  assert.match(t, /leeftijd → Tarief \[x, p\]/);
  assert.match(t, /beslistabel: 2 nieuw, 1 weg/);
  assert.match(t, /Tarief \(< 18 → 5\) komt voort uit Awb 4:13/);
  assert.match(t, /: oud \[x, oud\]/); // een api van vóór 17-12 geeft geen uiteinden
});

// ── Na de eerste proefrun van de dienstenagent (17-12) ──

/** Project met een canoniek model, een formulier, een beslisdiagram en een proces; alleen de adressen die een agent nodig heeft. */
function nepDienstApi() {
  const ops = [];
  const el = (id, elementType, naam = id, extra = {}) => ({ id, naam, elementType, compartimenten: [], data: {}, ...extra });
  const op = (...ids) => ids.map((elementId, i) => ({ elementId, position: { x: 0, y: i * 100 } }));
  const taal = (diagramTypeId, lijst, d, nodes) => ({ diagramTypeId, elements: Object.fromEntries(lijst.map((e) => [e.id, e])), diagrams: { [d]: { id: d, naam: d, nodes, edges: [] } } });
  const inhoud = { formaat: "studio-project", versie: 3, project: { id: "p1", naam: "Zandbak" }, structuur: { mappen: {}, plaatsing: {} }, kruisverbanden: [], profielen: {
    diagram05: taal("canoniek-uml", [
      el("ent", "entiteit", "Aanvraag"),
      el("ge", "gegevenselement", "AanvraagVerzoek", { compartimenten: [{ compartmentType: "velden", velden: [{ naam: "soort", fieldType: "attribuut", data: { typeLabel: "string" } }] }] }),
      el("comp", "compositie", "", { source: "ent", target: "ge", data: { rolnaam: "verzoek" } }),
    ], "cm", op("ent", "ge")),
    formulierdiagram: taal("formulier", [el("f", "formulier", "Aanvragen")], "fd", op("f")),
    dmnDrd05: taal("dmn-drd", [el("i", "inputData", "soort"), el("duur", "decision", "Duur bepalen")], "dd", op("i", "duur")),
    bpmnMotor05: taal("bpmn", [el("duur", "taak", "Duur bepalen")], "bd", op("duur")),
  } };
  return {
    ops,
    basis: "http://test",
    async get(pad) {
      if (pad === "/api/studio/projecten") return [{ id: "p1", naam: "Zandbak", recht: "schrijven" }];
      if (pad === "/api/studio/projecten/p1") return structuredClone({ id: "p1", naam: "Zandbak", tot_volgnummer: 0, recht: "schrijven", inhoud });
      const v = /^\/api\/studio\/projecten\/p1\/ops\?vanaf=(\d+)/.exec(pad);
      if (!v) throw new Error(`onverwacht ${pad}`);
      return { ops: ops.filter((o) => o.volgnummer > Number(v[1])), laatste: ops.length, meer: false };
    },
    async post(pad, body) {
      if (pad !== "/api/studio/projecten/p1/ops") throw new Error(`onverwacht ${pad}`);
      for (const o of body.ops) ops.push({ ...o, volgnummer: ops.length + 1 });
      return {};
    },
  };
}

test("formulier_vullen met een canoniek model in het project: werkt in gewone Node en controleert het veldpad", async () => {
  const api = nepDienstApi();
  const roep = async (veld, toepassen) => (await voerUit(api, "formulier_vullen", { project: "Zandbak", formulier: "Aanvragen", toepassen, layout: { elementen: [{ type: "stap", label: "Soort", elementen: [{ type: "veld", veld, label: "Welke soort?" }] }] } })).content[0].text;
  // Het middelste deel is het meervoud (of de naam) van het gegevenselement, niet de rolnaam; de melding noemt het goede pad.
  assert.match(await roep("Aanvraag.verzoek.soort", false), /Onbekend veldpad: Aanvraag\.verzoek\.soort\. Wel in het model: Aanvraag\.aanvraagverzoek\.soort\n/);
  assert.match(await roep("Aanvraag.verzoek.bestaatNiet", false), /Let op:[\s\S]*bestaatNiet\. Wel in het model: Aanvraag\.aanvraagverzoek\.soort/);
  const goed = await roep("Aanvraag.aanvraagverzoek.soort", true);
  assert.match(goed, /^Toegepast[\s\S]*Velden: 1 nieuw/);
  assert.ok(!goed.includes("Onbekend veldpad"), goed);
});

test("model_wijzigen: verwijzing naar een veld, keuzelijst, ja/nee en een id dat in twee talen voorkomt", async () => {
  const api = nepDienstApi();
  const roep = async (plan) => (await voerUit(api, "model_wijzigen", { project: "Zandbak", toepassen: true, waarschuwingenVoorgelegd: true, plan })).content[0].text;
  const t = await roep({ elementen: [
    { bestaand: "i", eigenschappen: { gegeven: "ge.soort" } },
    { bestaand: "bpmnMotor05::duur", eigenschappen: { taakSoort: "bedrijfsregel" } },
    { bestaand: "ent", eigenschappen: { materieel: "false" } },
  ] });
  assert.match(t, /~ soort: gegeven wijst naar AanvraagVerzoek\.soort/);
  assert.match(t, /Weggelaten:[\s\S]*taakSoort niet gezet: "bedrijfsregel" bestaat niet; kies uit user .*businessRule/);
  const gezet = Object.assign({}, ...api.ops.filter((o) => o.op === "patchElementen").map((o) => o.args[0].zet));
  assert.deepEqual([gezet.i.data.gegeven.profielId, gezet.i.data.gegeven.elementId, gezet.i.data.gegeven.veldNaam], ["diagram05", "ge", "soort"]);
  assert.equal(gezet.i.data.gegeven.uuid, gezet.ge.compartimenten[0].velden[0].data.uuid);
  assert.equal(gezet.ent.data.materieel, false);
  const voor = api.ops.length;
  assert.match(await roep({ verwijderen: ["duur"] }), /duur bestaat in meer talen; schrijf /);
  assert.equal(api.ops.length, voor, "er is niets weggehaald");
  assert.match(await roep({ posities: [{ diagram: "bd", element: "duur", x: 300, y: 40 }] }), /verplaatst: Duur bepalen/);
});

test("model_wijzigen: herkomst van een invoergegeven en de ophaaltaak in het proces (18-12)", async () => {
  const roep = async (api, plan) => (await voerUit(api, "model_wijzigen", { project: "Zandbak", toepassen: true, plan })).content[0].text;
  // Zonder herkomst, en een registerfeit dat niet compleet is: gemeld, wel gezet.
  const kaal = nepDienstApi();
  const k = await roep(kaal, { elementen: [
    { sleutel: "x", type: "inputData", naam: "ingezetene", diagram: "dd" },
    { sleutel: "y", type: "inputData", naam: "Gemeente van inschrijving", diagram: "dd", eigenschappen: { herkomst: "register", register: "brp" } },
  ] });
  assert.match(k, /Let op:[\s\S]*Invoergegeven "ingezetene" heeft geen herkomst; kies opgave/);
  assert.match(k, /Invoergegeven "Gemeente van inschrijving" komt uit een register, maar mist: gegeven [^\n]*zoeksleutel/);

  // Compleet, met de pijl naar de beslissing; daarna het proces zonder en met ophaaltaak.
  const metFeit = async () => {
    const api = nepDienstApi();
    const g = await roep(api, {
      elementen: [{ sleutel: "y", type: "inputData", naam: "Gemeente van inschrijving", diagram: "dd", eigenschappen: { herkomst: "register", register: "brp", gegeven: "ge.soort", zoeksleutel: "ge.soort" } }],
      connectoren: [{ type: "infoReq", bron: "y", doel: "dmnDrd05::duur" }],
    });
    assert.ok(!/Let op|NIET GEDAAN|Weggelaten/.test(g), g);
    return api;
  };
  const proces = (metOphalen) => ({
    elementen: [
      ...(metOphalen ? [{ sleutel: "h", type: "taak", naam: "BRP bevragen", diagram: "bd", eigenschappen: { taakSoort: "service", actie: "registerOphalen", register: "brp" } }] : []),
      { sleutel: "t", type: "taak", naam: "Beoordelen", diagram: "bd", eigenschappen: { taakSoort: "businessRule", beslissing: "Duur bepalen", resultaat: "besluit" } },
    ],
    connectoren: metOphalen ? [{ type: "sequence-flow", bron: "h", doel: "t" }] : [],
  });
  assert.match(await roep(await metFeit(), proces(false)), /Let op:[\s\S]*Beoordelen leest "Gemeente van inschrijving" \(gemeenteVanInschrijving\) uit register brp, maar geen taak in dit proces haalt het op/);
  const goed = await roep(await metFeit(), proces(true));
  assert.ok(!/uit register brp/.test(goed), goed);
});

test("modeltalen noemt wat er in een eigenschap mag", async () => {
  assert.match((await voerUit({}, "modeltalen", { taal: "bpmnMotor05" })).content[0].text, /taakSoort \(user\|service\|send\|receive\|manual\|script\|businessRule\)/);
  const dmn = (await voerUit({}, "modeltalen", { taal: "dmnDrd05" })).content[0].text;
  assert.match(dmn, /gegeven \(<element-id>\.<veldnaam>\)/);
  assert.match(dmn, /herkomst \(opgave\|oordeel\|register\)/);
  assert.match(dmn, /Aanwijzingen:[\s\S]*precies één herkomst/);
  assert.match((await voerUit({}, "modeltalen", { taal: "bpmnMotor05" })).content[0].text, /actie registerOphalen/);
});

test("model_wijzigen: een conditie op de hele uitkomst van een beslistabel wordt niet gezet, een onbekende beslissing gemeld (17-12)", async () => {
  const proces = (conditie, beslissing) => ({
    elementen: [
      { sleutel: "t", type: "taak", naam: "Beoordelen", diagram: "bd", eigenschappen: { taakSoort: "businessRule", beslissing, resultaat: "besluit" } },
      { sleutel: "g", type: "exclusief", naam: "Verstrekken?", diagram: "bd" },
      { sleutel: "e", type: "eind-event", naam: "Verstrekt", diagram: "bd" },
    ],
    connectoren: [{ type: "sequence-flow", bron: "t", doel: "g" }, { type: "sequence-flow", bron: "g", doel: "e", eigenschappen: { conditie } }],
  });
  const flowVan = (api) => Object.values(Object.assign({}, ...api.ops.filter((o) => o.op === "patchElementen").map((o) => o.args[0].zet))).find((e) => e.elementType === "sequence-flow" && /verstrekt/.test(e.target));
  const roep = async (api, plan) => (await voerUit(api, "model_wijzigen", { project: "Zandbak", toepassen: true, waarschuwingenVoorgelegd: true, plan })).content[0].text;

  const fout = nepDienstApi();
  const t = await roep(fout, proces('besluit == "ja"', "dmnDrd05-onbekend"));
  assert.match(t, /Let op:\n- Beoordelen: beslissing "dmnDrd05-onbekend" is geen beslissing in dit project \(wel: duur "Duur bepalen"\)/);
  assert.match(t, /NIET GEDAAN[\s\S]*conditie `besluit == "ja"` niet gezet/);
  assert.equal(flowVan(fout).data.conditie, undefined);

  const goed = nepDienstApi();
  const g = await roep(goed, proces('besluit.uitkomst == "ja"', "Duur bepalen"));
  assert.ok(!/Let op|NIET GEDAAN/.test(g), g);
  assert.equal(flowVan(goed).data.conditie, 'besluit.uitkomst == "ja"');
});

test("model_wijzigen: zetVariabelen als JSON wordt niet gezet, met de goede schrijfwijze; tekst in plaats van ja/nee gemeld (18-12)", async () => {
  const plan = (zet) => ({ elementen: [{ sleutel: "s", type: "taak", naam: "Controleren", diagram: "bd", eigenschappen: { taakSoort: "service", zetVariabelen: zet } }] });
  const taakVan = (api) => Object.values(Object.assign({}, ...api.ops.filter((o) => o.op === "patchElementen").map((o) => o.args[0].zet))).find((e) => e.naam === "Controleren");
  const roep = async (api, p) => (await voerUit(api, "model_wijzigen", { project: "Zandbak", toepassen: true, waarschuwingenVoorgelegd: true, plan: p })).content[0].text;

  const json = nepDienstApi();
  const t = await roep(json, plan('{"spoed": false, "termijn": 60}'));
  assert.match(t, /NIET GEDAAN[\s\S]*Controleren: zetVariabelen niet gezet: de vorm is naam=waarde[^\n]*Schrijf: spoed=\$\{false\}, termijn=\$\{60\}\./);
  assert.equal(taakVan(json).data.zetVariabelen, undefined);

  const tekst = nepDienstApi();
  assert.match(await roep(tekst, plan("spoed=false")), /Let op:\n- Controleren: spoed=false zet tekst[^\n]*Schrijf: spoed=\$\{false\}\./);
  assert.equal(taakVan(tekst).data.zetVariabelen, "spoed=false");

  const goed = nepDienstApi();
  const g = await roep(goed, plan("spoed=${false}, kanaal=post"));
  assert.ok(!/Let op|NIET GEDAAN/.test(g), g);
  assert.equal(taakVan(goed).data.zetVariabelen, "spoed=${false}, kanaal=post");
});

test("modeltalen legt uit hoe een proces de uitkomst van een beslistabel gebruikt", async () => {
  const t = (await voerUit({}, "modeltalen", { taal: "bpmnMotor05" })).content[0].text;
  assert.match(t, /Aanwijzingen:[\s\S]*variabele\.kolom/);
  assert.match(t, /naam=waarde[\s\S]*spoed=\$\{false\}/);
});

test("één vorm voor het antwoord: oordeel, meldingen, en toepassen met waarschuwingen vraagt waarschuwingenVoorgelegd (19-12)", async () => {
  const plan = { elementen: [{ sleutel: "s", type: "taak", naam: "Controleren", diagram: "bd", eigenschappen: { taakSoort: "service", zetVariabelen: "spoed=false" } }] };
  // Voorstel: het oordeel staat op de tweede regel en gestructureerd erbij; de slotregel noemt het veld.
  const v = await voerUit(nepDienstApi(), "model_wijzigen", { project: "Zandbak", plan });
  assert.match(v.content[0].text, /^Voorstel[^\n]*\nOordeel: met waarschuwingen \(1 waarschuwing\)\./);
  assert.match(v.content[0].text, /leg ze eerst aan de gebruiker voor[^\n]*waarschuwingenVoorgelegd: true/);
  assert.equal(v.structuredContent.oordeel, "met waarschuwingen");
  assert.equal(v.structuredContent.toegepast, false);
  assert.deepEqual(v.structuredContent.meldingen.map((m) => [m.niveau, m.code]), [["waarschuwing", "let-op"]]);
  assert.ok(!v.isError);
  // Toepassen zonder de verklaring: geweigerd, niets verstuurd.
  const geweigerd = nepDienstApi();
  const w = await voerUit(geweigerd, "model_wijzigen", { project: "Zandbak", plan, toepassen: true });
  assert.ok(w.isError);
  assert.match(w.content[0].text, /^NIET toegepast \(waarschuwingen niet voorgelegd\)[\s\S]*Er is niets veranderd\./);
  assert.equal(geweigerd.ops.length, 0);
  assert.equal(w.structuredContent.toegepast, false);
  // Met de verklaring: toegepast, het oordeel blijft erbij staan.
  const door = nepDienstApi();
  const d = await voerUit(door, "model_wijzigen", { project: "Zandbak", plan, toepassen: true, waarschuwingenVoorgelegd: true });
  assert.ok(!d.isError && door.ops.length > 0);
  assert.match(d.content[0].text, /^Toegepast[^\n]*\nOordeel: met waarschuwingen/);
  assert.equal(d.structuredContent.toegepast, true);
  // Zonder meldingen: in orde, en toepassen gaat zonder de verklaring.
  const schoon = nepDienstApi();
  const s = await voerUit(schoon, "model_wijzigen", { project: "Zandbak", toepassen: true, plan: { elementen: [{ sleutel: "s", type: "taak", naam: "Controleren", diagram: "bd", eigenschappen: { taakSoort: "service", zetVariabelen: "spoed=${false}" } }] } });
  assert.match(s.content[0].text, /^Toegepast[^\n]*\nOordeel: in orde\./);
  assert.deepEqual(s.structuredContent, { oordeel: "in orde", toegepast: true, toepasbaar: true, meldingen: [] });
});

test("meldingen: zwaarste niveau eerst, preciezere code en element waar de bron die geeft", async () => {
  const { maakMeldingen, oordeelVan, oordeelRegel, weigerToepassen } = await import("./meldingen.mjs");
  const m = maakMeldingen([
    { niveau: "informatie", code: "bijgestuurd", lijst: ["a"] },
    { niveau: "waarschuwing", code: "let-op", lijst: ["b", "c"], info: { c: { code: "verband-raakt-los", element: "e1" } } },
    { niveau: "fout", code: "weggelaten", lijst: ["d"] },
  ]);
  assert.deepEqual(m.map((x) => [x.niveau, x.code, x.tekst, x.element]), [["fout", "weggelaten", "d", undefined], ["waarschuwing", "let-op", "b", undefined], ["waarschuwing", "verband-raakt-los", "c", "e1"], ["informatie", "bijgestuurd", "a", undefined]]);
  assert.equal(oordeelVan(m), "met fouten");
  assert.equal(oordeelRegel(m), "Oordeel: met fouten (1 fout, 2 waarschuwingen, 1 ter informatie).");
  assert.equal(weigerToepassen(m, { toepassen: true }), true);
  assert.equal(weigerToepassen(m, { toepassen: true, waarschuwingenVoorgelegd: true }), false);
  assert.equal(weigerToepassen(m, { toepassen: false }), false);
  assert.equal(oordeelVan([]), "in orde");
});
