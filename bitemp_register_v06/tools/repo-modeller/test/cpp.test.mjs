// Tests voor de C++-lezer (plan "C++ als UML", stap 3) op een kleine proefrepo (test/fixture/cppmini).
//   node --test tools/repo-modeller/test/cpp.test.mjs     (vanuit bitemp_register_v06/)
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Feiten } from "../lib/feiten.mjs";
import { openRepo } from "../lib/repo.mjs";
import { leesCpp } from "../lezers/cpp.mjs";
import { leesInventaris } from "../lezers/inventaris.mjs";
import { laadParser, samenvat } from "../syntax/cpp_syntax.mjs";

const MAP = fileURLToPath(new URL("./fixture/cppmini", import.meta.url));
const repo = openRepo(MAP);
const f = new Feiten();
leesInventaris(repo, f);
const cpp = await leesCpp(repo, f);
const s = cpp.syntax;
const k = (id) => f.knopen.get(id);
const klasse = (bestand, naam) => s[bestand].klassen.find((x) => x.naam === naam);
const methode = (kl, naam) => kl.methoden.find((m) => m.naam === naam);

test("syntax: namespace (ook genest en als a::b), includes, alias, macro", () => {
  assert.deepEqual(s["include/synth/Module.h"].namespaces, ["synth::runtime"]);
  assert.deepEqual(s["include/synth/Envelope.h"].namespaces, ["synth", "synth::runtime"]);
  assert.deepEqual(s["include/synth/Module.h"].imports.map((i) => [i.pad, !!i.systeem]), [["string_view", true], ["variant", true]]);
  assert.equal(s["include/synth/Module.h"].aliassen[0].naam, "ControlValue");
  assert.equal(s["include/synth/Module.h"].aliassen[0].namespace, "synth::runtime");
  assert.deepEqual(s["src/main.c"].macros.map((m) => [m.naam, m.waarde]), [["VERSIE", "3"]]);
  assert.match(s["include/synth/Module.h"].doc, /abstracte basis/);
});

test("syntax: klasse met zichtbaarheid, virtual, abstract (= 0), const (query), override, static", () => {
  const mod = klasse("include/synth/Module.h", "Module");
  assert.equal(mod.namespace, "synth::runtime");
  assert.equal(mod.doc, "Abstracte basis.");
  const sc = methode(mod, "setControl");
  assert.deepEqual([sc.zichtbaarheid, sc.virtueel, sc.abstract, sc.terug], ["public", true, true, "void"]);
  assert.deepEqual(sc.parameters, [{ naam: "controlId", type: "std::string_view" }, { naam: "value", type: "ControlValue" }]);
  assert.equal(methode(mod, "id").query, true);
  assert.equal(methode(mod, "~Module").soort, "destructor");
  assert.equal(mod.attributen[0].zichtbaarheid, "protected");
  assert.deepEqual(mod.enums[0].waarden.map((w) => w.naam), ["None", "Audio", "Cv", "Gate"]);
  assert.equal(mod.enums[0].scoped, true);
  const env = klasse("include/synth/Envelope.h", "Envelope");
  assert.deepEqual(env.basis, [{ naam: "Module", toegang: "public" }]);
  const tid = env.attributen.find((a) => a.naam === "kTypeId");
  assert.deepEqual([tid.statisch, tid.constexpr, tid.waarde], [true, true, '"tp_env"']);
  assert.equal(methode(env, "registerFactory").statisch, true);
  assert.equal(methode(env, "setControl").override, true);
});

test("syntax: twee declaratoren op één regel, brace-init, #ifdef, geneste struct, template", () => {
  const env = klasse("include/synth/Envelope.h", "Envelope");
  assert.deepEqual(env.attributen.map((a) => a.naam), ["kTypeId", "lus_", "level_", "rate_", "bron_"], "lus_ uit #ifdef telt mee; geen naam uit een initializer");
  assert.equal(env.attributen.find((a) => a.naam === "rate_").waarde, "{1.0f}");
  assert.equal(env.binnen[0].naam, "Stap");
  assert.equal(env.binnen[0].zichtbaarheid, "private");
  const buf = klasse("include/synth/Envelope.h", "Buffer");
  assert.equal(buf.soort, "struct");
  assert.equal(buf.template, "typename T, int N = 4");
});

test("syntax: stringvergelijkingen met een parameter en wat er dan gebeurt", () => {
  const ipk = methode(klasse("include/synth/Envelope.h", "Envelope"), "inputPortKind");
  assert.deepEqual(ipk.vergelijkingen.map((v) => [v.parameter, v.waarde, v.gevolg]), [["portId", "gate", "PortKind::Gate"], ["portId", "trig", "PortKind::Gate"]]);
  const sc = s["src/Envelope.cpp"].functies.find((x) => x.naam === "setControl");
  assert.equal(sc.scope, "Envelope", "definitie buiten de klasse");
  assert.equal(sc.namespace, "synth::runtime");
  assert.deepEqual(sc.vergelijkingen.map((v) => [v.waarde, v.gevolg]), [["attack", "level_ = 1.0f;"], ["release", "rate_ = 2.0f;"]], "ook \"x\" == p");
  const gelijk = s["src/Envelope.cpp"].functies.find((x) => x.naam === "gelijk");
  assert.deepEqual(gelijk.vergelijkingen.map((v) => [v.parameter, v.waarde]), [["naam", "x"]], "strcmp(p, \"x\") == 0");
  assert.equal(gelijk.statisch, true);
});

test("feiten: bronbestanden, includes (relatief en op pad), namespaces, klassen en overerving", () => {
  assert.equal(k("bronbestand:src/main.c").taal, "C");
  assert.deepEqual(f.vanuit("bronbestand:src/Envelope.cpp", "include").map((v) => v.naar), ["bronbestand:include/synth/Envelope.h"]);
  assert.deepEqual(f.vanuit("bronbestand:include/synth/Envelope.h", "include").map((v) => v.naar).sort(), ["bronbestand:include/synth/Module.h", "bronbestand:third_party/lib/Ring.h"]);
  assert.equal(k("bronbestand:third_party/lib/Ring.h").extern, true);
  assert.equal(k("cppKlasse:Ring"), undefined, "meegeleverde code wordt geen eigen klasse");
  assert.deepEqual(f.vanuit("cppKlasse:synth::runtime::Envelope", "erft").map((v) => v.naar), ["cppKlasse:synth::runtime::Module"]);
  assert.equal(k("cppKlasse:synth::runtime::Module").abstract, true);
  assert.equal(k("cppKlasse:synth::runtime::Envelope::Stap").binnen, "Envelope");
  assert.deepEqual([k("namespace:synth::runtime").klassen, k("namespace:synth::runtime").bestanden], [6, 3]);
  assert.equal(k("cppKlasse:Punt").aard, "struct", "typedef struct { … } Punt;");
  assert.equal(k("cppKlasse:Punt").soort, "cppKlasse");
  assert.equal(cpp.zoekKlasse("Module", "synth::runtime::sub"), "synth::runtime::Module");
  assert.equal(cpp.zoekKlasse("AudioStream", "synth"), null);
});

test("bouweenheden: buildbestanden en lib/-mappen, gebruik uit de includes", () => {
  assert.deepEqual(f.soort("bouweenheid").map((e) => [e.sleutel, e.aard]).sort(), [
    ["apps/a", "PlatformIO-project"], ["apps/b", "PlatformIO-project"], ["apps/b/lib/dsp", "bibliotheek"], ["lib/gedeeld", "bibliotheek"],
  ]);
  assert.equal(k("bronbestand:apps/b/lib/dsp/Lp.h").eenheid, "apps/b/lib/dsp", "de diepste eenheid");
  assert.equal(k("bronbestand:src/main.c").eenheid, null, "buiten elke eenheid: de repo zelf");
  assert.deepEqual(f.vanuit("bouweenheid:apps/a", "gebruikt").map((v) => v.naar), ["bouweenheid:lib/gedeeld"]);
  assert.deepEqual(f.vanuit("bouweenheid:apps/b", "gebruikt").map((v) => v.naar), ["bouweenheid:apps/b/lib/dsp"]);
});

test("bouweenheden: dezelfde klasse in twee eenheden is een variant; de basis komt uit de eigen eenheid", () => {
  assert.ok(k("cppKlasse:v::Base@apps/a") && k("cppKlasse:v::Base@apps/b"));
  assert.equal(k("cppKlasse:v::Base"), undefined);
  assert.deepEqual(k("cppKlasse:v::Base@apps/a").varianten, ["apps/b"]);
  assert.deepEqual(f.vanuit("cppKlasse:v::A", "erft").map((v) => v.naar), ["cppKlasse:v::Base@apps/a"]);
  assert.deepEqual(f.vanuit("cppKlasse:v::B", "erft").map((v) => v.naar), ["cppKlasse:v::Base@apps/b"]);
  assert.deepEqual(f.vanuit("cppKlasse:v::AF", "erft").map((v) => v.naar), ["cppKlasse:d::Filter"], "via een gebruikte eenheid");
  assert.equal(cpp.zoekKlasse("Base", "v"), null, "zonder bestand en met twee varianten: niet raden");
  assert.equal(cpp.zoekKlasse("Base", "v", "apps/b/src/Voice.h"), "v::Base@apps/b");
  // Binnen één eenheid twee keer: een melding, de vaakst ge-include definitie telt.
  const dubbel = f.meldingen.filter((m) => m.tekst.includes("staat binnen"));
  assert.equal(dubbel.length, 1);
  assert.match(dubbel[0].tekst, /v::Base staat binnen apps\/a ook in apps\/a\/src\/Oud\.h/);
  assert.equal(k("cppKlasse:v::Base@apps/a").bestand, "apps/a/src/Voice.h");
});

test("inventaris: C en C++ tellen als code", () => {
  const talen = k("repo:repo").talen;
  assert.equal(talen["C++"].bestanden, 4);
  assert.equal(talen["C/C++-header"].bestanden, 8);
  assert.equal(talen.C.bestanden, 1);
});

test("macro's breken niet alles: wat niet te ontleden is telt als fout, de rest wordt gelezen", async () => {
  await laadParser();
  const r = samenvat("namespace a {\nMMB_EXPORT(class) X : public Y { int z; };\nclass W { public: void f(); };\n}\n");
  assert.ok(r.klassen.some((x) => x.naam === "W"));
});

// ── herkenner (stap 4) ────────────────────────────────────────────────────────────────────────
import { herkenCpp, lidType } from "../herkenners/cpp.mjs";
const CATALOGUS = fileURLToPath(new URL("./fixture/cppmini.catalogus.json", import.meta.url));
const h = herkenCpp(repo, f, cpp, { catalogi: [CATALOGUS] });

test("herkenner, algemeen: rol van een klasse, compositie en associatie uit de leden, utility", () => {
  assert.equal(k("cppKlasse:synth::runtime::IKlok").rol, "interface");
  assert.equal(k("cppKlasse:synth::runtime::Module").rol, "abstract");
  assert.equal(k("cppKlasse:synth::runtime::Envelope").rol, "klasse");
  assert.equal(k("cppKlasse:synth::runtime::Envelope::Stap").rol, "datatype");
  assert.deepEqual(f.vanuit("cppKlasse:synth::runtime::Adsr", "bevat").map((v) => [v.naar, v.naam]), [["cppKlasse:synth::runtime::Buffer", "buf_"]]);
  assert.deepEqual(f.vanuit("cppKlasse:synth::runtime::Envelope", "verwijstNaar").map((v) => [v.naar, v.naam]), [["cppKlasse:synth::runtime::Module", "bron_"]]);
  assert.deepEqual(k("namespace:synth::runtime").vrijeFuncties, ["anders", "gelijk", "isCv"]);
  assert.deepEqual(lidType("const std::unique_ptr<Foo>&"), { naam: "Foo", bezit: false, veel: false });
  assert.deepEqual(lidType("std::vector<Bar>"), { naam: "Bar", bezit: true, veel: true });
  assert.deepEqual(lidType("std::shared_ptr<Baz>"), { naam: "Baz", bezit: false, veel: false });
});

test("herkenner, catalogus: moduletypen (niet het abstracte), typeId, poorten met richting en soort, controls", () => {
  assert.deepEqual(f.soort("moduletype").map((m) => m.sleutel).sort(), ["tp_adsr", "tp_env"]);
  const env = k("moduletype:tp_env");
  assert.equal(env.klasse, "cppKlasse:synth::runtime::Envelope");
  assert.deepEqual(env.poorten, [
    { naam: "gate", richting: "in", soort: "gate" },
    { naam: "trig", richting: "in", soort: "trigger" },
    { naam: "out", richting: "uit", soort: "cv" },
    { naam: "rate", richting: "in", soort: null, aliassen: ["rate_cv"] },
    { naam: "rate_cv", richting: "in", soort: null, aliassen: ["rate"] },
  ], "gate uit inputPortKind en writeCvPort samengevoegd; trig fijner dan de code; rate via de hulpfunctie");
  assert.ok(f.meldingen.some((x) => x.lezer === "cpp-catalogus" && /Hulpfunctie anders .* niet in de catalogus/.test(x.tekst)));
  assert.deepEqual(env.controls, ["attack", "release"], "uit de definitie buiten de klasse");
  assert.equal(env.registreert, true);
  assert.deepEqual(k("moduletype:tp_adsr").poorten.map((p) => p.naam), ["gate", "trig", "out", "rate", "rate_cv"], "geërfd van Envelope");
  assert.equal(k("moduletype:tp_adsr").registreert, false);
  assert.equal(k("poort:tp_env/in/gate").bron.bestand, "include/synth/Envelope.h");
  assert.deepEqual(f.vanuit("cppKlasse:synth::runtime::Envelope", "realiseert").map((v) => v.naar), ["moduletype:tp_env"]);
  assert.equal(f.vanuit("moduletype:tp_env", "heeftControl").length, 2);
  assert.equal(h.moduletypen.length, 2);
});

test("herkenner, contract: verschillen tussen code en contract worden gemeld", () => {
  const m = f.meldingen.filter((x) => x.lezer === "cpp-contract").map((x) => x.tekst);
  assert.deepEqual(m.sort(), [
    "tp_adsr: controls alleen in het contract: sustain.",
    "tp_adsr: poorten alleen in de code: trig, rate, rate_cv.",
    "tp_env: poorten alleen in de code: rate, rate_cv.",
    "tp_weg staat in het contract, niet als herkend moduletype in de code.",
  ]);
  assert.deepEqual([k("contract:contract/types.json").moduletypen, k("contract:contract/types.json").herkend, k("contract:contract/types.json").verschillen], [3, 2, 4]);
});

// ── bouwers (stap 5) ──────────────────────────────────────────────────────────────────────────
import { modelleer } from "../repo-modeller.mjs";
import { pioOmgevingen } from "../bouwers/cpp.mjs";
const run = await modelleer(MAP, { catalogi: [CATALOGUS] });
const w = run.werkbestand;
const UMLm = w.profielen.puurUml05, CDm = w.profielen.componentDeployment05;
const el = (m, naam, type) => Object.values(m.elements).find((e) => e.naam === naam && (!type || e.elementType === type));
const pad = (id) => { const M = w.structuur.mappen; const m = M[id]; return m ? (m.ouderId ? `${pad(m.ouderId)}/` : "") + m.naam : ""; };
const mapVan = (profiel, dia) => pad(w.structuur.plaatsing[`${profiel}::${dia.id}`]);

test("bouwer: drie submappen onder 3 Structuur; geen diagram boven de 24 klassen; niets weggelaten", () => {
  const mappen = new Set([...Object.values(UMLm.diagrams).map((d) => mapVan("puurUml05", d)), ...Object.values(CDm.diagrams).map((d) => mapVan("componentDeployment05", d))]);
  assert.deepEqual([...mappen].sort(), ["3 Structuur/Componenten", "3 Structuur/Klassen", "3 Structuur/Uitrol"]);
  for (const d of Object.values(UMLm.diagrams)) assert.ok(d.nodes.length <= 24, d.naam);
  assert.deepEqual(run.project.weggelaten, []);
});

test("bouwer, klassen: type uit de rol, operaties in hun vak met abstract/query/statisch, relaties", () => {
  assert.equal(el(UMLm, "IKlok").elementType, "interface");
  assert.equal(el(UMLm, "Stap", "datatype")?.elementType ?? el(UMLm, "Envelope::Stap").elementType, "datatype");
  const mod = el(UMLm, "Module", "klasse");
  const ops = mod.compartimenten.find((c) => c.compartmentType === "operaties").velden;
  const sc = ops.find((v) => v.naam.startsWith("setControl("));
  assert.deepEqual([sc.data.abstract, sc.data.zichtbaarheid], [true, "Public"]);
  assert.equal(ops.find((v) => v.naam === "id()").data.query, true);
  const env = el(UMLm, "Envelope", "klasse");
  assert.equal(env.compartimenten.find((c) => c.compartmentType === "attributen").velden.find((v) => v.naam === "kTypeId").data.statisch, true);
  const rel = (type, bron, doel) => Object.values(UMLm.elements).some((e) => e.elementType === type && UMLm.elements[e.source]?.naam === bron && UMLm.elements[e.target]?.naam === doel);
  assert.ok(rel("generalisatie", "Envelope", "Module"));
  assert.ok(rel("generalisatie", "Adsr", "Envelope"));
  assert.ok(rel("associatie", "Envelope", "Module"), "bron_ (pointer)");
  assert.ok(!rel("associatie", "Buffer", "Adsr"), "een datatype blijft een attribuut");
  assert.ok(el(UMLm, "synth::runtime", "package"));
});

test("bouwer, componenten: moduletype met poorten op de rand (in/uit, soort), controls, kruisverband", () => {
  const env = el(CDm, "tp_env", "component");
  assert.deepEqual(env.compartimenten[0].velden.map((v) => v.naam), ["attack", "release"]);
  const poorten = Object.values(CDm.elements).filter((e) => e.data?.randVan === env.id).map((e) => `${e.naam}:${e.data.richting}:${e.data.soort || ""}`);
  assert.deepEqual(poorten, ["gate:in:gate", "trig:in:trigger", "rate:in:", "rate_cv:in:", "out:uit:cv"]);
  const dia = Object.values(CDm.diagrams).find((d) => d.nodes.some((n) => n.elementId === env.id));
  const pn = dia.nodes.find((n) => CDm.elements[n.elementId]?.naam === "out" && CDm.elements[n.elementId]?.data?.randVan === env.id);
  assert.ok(pn.position.x > 100, "uit staat rechts, ten opzichte van de component");
  assert.ok(Object.values(CDm.elements).some((e) => e.elementType === "gebruikt" && CDm.elements[e.source]?.naam === "apps/a" && CDm.elements[e.target]?.naam === "lib/gedeeld"));
  assert.ok(w.kruisverbanden.some((k) => k.soort === "realiseert" && k.kolom.elementId === env.id));
});

test("bouwer, uitrol: borden uit platformio.ini met de firmware als artifact", () => {
  assert.deepEqual(pioOmgevingen("[platformio]\n[env:a]\nboard = teensy41 ; bord\nplatform = teensy\n[env:b]\nplatform = espressif32\n"), [{ naam: "a", board: "teensy41", platform: "teensy" }, { naam: "b", platform: "espressif32" }]);
  assert.ok(el(CDm, "teensy", "device"), "geen board: het platform");
  assert.ok(el(CDm, "firmware a (a)", "artifact"));
  assert.equal(el(CDm, "firmware a (a)", "artifact").data.pad, "apps/a/.pio/build/a/firmware.hex");
});

// ── naar een bestaand project (stap 6) ────────────────────────────────────────────────────────
import { deelVoorMap, operaties, bijwerkOperaties } from "../naar-project.mjs";

test("naar-project: de submappen van 3 Structuur als nieuwe map, met nieuwe id's die naar elkaar blijven wijzen", () => {
  const deel = deelVoorMap(w, { mapNaam: "9 Firmware" });
  assert.deepEqual(deel.mappen.map((m) => m.naam).sort(), ["9 Firmware", "Componenten", "Klassen", "Uitrol"]);
  for (const [pid, m] of Object.entries(deel.profielen)) {
    for (const [id, e] of Object.entries(m.elements)) {
      assert.ok(id.startsWith("rm_9_firmware_") && e.id === id, id);
      if (e.source) assert.ok(m.elements[e.source] && m.elements[e.target], `${pid} ${id}`);
      if (e.data?.randVan) assert.ok(m.elements[e.data.randVan], `rand ${id}`);
    }
    for (const d of Object.values(m.diagrams)) {
      assert.ok(d.nodes.every((n) => m.elements[n.elementId]), d.naam);
      assert.ok(deel.mappen.some((x) => x.id === deel.plaatsing[`${pid}::${d.id}`]), `plaats ${d.naam}`);
    }
  }
  assert.ok(deel.links.length >= 2 && deel.links.every((k) => deel.profielen[k.rij.profielId].elements[k.rij.elementId] && deel.profielen[k.kolom.profielId].elements[k.kolom.elementId]));
  assert.equal(deel.profielen.archimate05, undefined, "het overzicht in ArchiMate gaat niet mee");
  const ops = operaties(deel);
  assert.equal(ops[0].op, "nieuweMap");
  assert.ok(ops.some((o) => o.op === "patchStructuur") && ops.some((o) => o.op === "patchLinks"));
});

test("bouweenheden: groepen op naam (drie of meer met hetzelfde voorvoegsel)", async () => {
  const { naamGroepen } = await import("../bouwers/cpp.mjs");
  const g = naamGroepen(["lib/mi-a", "lib/mi-b", "x/lib/mi-c", "lib/stk", "lib/mmb-dsp", "lib/ab-1", "lib/ab-2"]);
  assert.deepEqual([...g], [["mi", ["lib/mi-a", "lib/mi-b", "x/lib/mi-c"]]]);
  // in de proefrepo is geen familie: geen groep, gewone lijnen
  assert.ok(!Object.values(CDm.elements).some((e) => /-\* \(/.test(e.naam || "")));
});

test("tweede bron (stap 7): de tabellen van de wasm naast de poorten uit de code, aliassen tellen mee", () => {
  assert.deepEqual(k("moduletype:tp_env").wasm.poorten.map((p) => `${p.richting}:${p.naam}:${p.soort}`), ["in:gate:gate", "in:trig:gate", "in:rate_cv:cv", "uit:out:cv", "uit:eoc:gate"]);
  const m = f.meldingen.filter((x) => x.lezer === "cpp-wasm").map((x) => x.tekst).sort();
  assert.deepEqual(m, [
    "tp_env: poorten alleen in de wasm: uit:eoc; controls alleen in de wasm: curve.",
    "tp_los heeft een wasm-module (wasm/los_wasm.cc), maar geen moduletype in de code.",
  ], "rate is gedekt door zijn alias rate_cv; trig is trigger in het model en gate in de wasm: geen verschil");
  assert.deepEqual([k("tweedeBron:wasm/*_wasm.cc").modules, k("tweedeBron:wasm/*_wasm.cc").verschillen], [2, 2]);
});

test("naar-project --bijwerken: gegevens erbij, handwerk en blokken blijven, nieuwe dingen komen erbij", () => {
  const deel = deelVoorMap(w, { mapNaam: "9 Firmware" });
  // de server zoals het script de map eerder schreef, met handwerk erin
  const server = { mappen: Object.fromEntries(deel.mappen.map((m) => [m.id, m])), profielen: structuredClone(deel.profielen), links: [] };
  const U = server.profielen.puurUml05;
  const [eId] = Object.keys(U.elements).filter((id) => !U.elements[id].source);
  U.elements[eId].data = { beschrijving: "oud", eigen: "van Mark" };
  const [dId] = Object.keys(U.diagrams);
  const lijnId = Object.keys(deel.profielen.puurUml05.diagrams[dId].lijnen || {})[0];
  U.diagrams[dId].lijnen = lijnId ? { [lijnId]: { vorm: "recht", knikken: [] } } : {};
  U.diagrams[dId].nodes[0].position = { x: 999, y: 999 };
  const weg = Object.keys(deel.profielen.componentDeployment05.diagrams)[0];
  delete server.profielen.componentDeployment05.diagrams[weg];
  const { ops, telling } = bijwerkOperaties(deel, server, "9 Firmware");
  const zetEl = Object.assign({}, ...ops.filter((o) => o.op === "patchElementen" && o.store === "model:puurUml05").map((o) => o.args[0].zet));
  assert.equal(zetEl[eId].data.eigen, "van Mark", "eigen gegevens blijven");
  assert.notEqual(zetEl[eId].data.beschrijving, "oud", "de beschrijving uit de run komt erbij");
  const zetDia = Object.assign({}, ...ops.filter((o) => o.op === "patchDiagrammen" && o.store === "model:puurUml05").map((o) => o.args[0].zet));
  if (zetDia[dId]) {
    if (lijnId) assert.equal(zetDia[dId].lijnen[lijnId].vorm, "recht", "een lijn met de hand gaat voor");
    assert.deepEqual(zetDia[dId].nodes[0].position, { x: 999, y: 999 }, "blokken blijven staan");
  }
  assert.equal(telling.nieuweDiagrammen, 1);
  assert.ok(ops.some((o) => o.op === "patchStructuur"), "het nieuwe diagram krijgt een plek in een bestaande submap");
  assert.ok(!ops.some((o) => o.op === "nieuweMap"), "de submappen bestaan al");
  assert.equal(telling.nieuweVerbanden, deel.links.length);
});

test("naar-project --opstelling: nieuwe plaatsen alleen waar de server nog de oude run toont", () => {
  const oud = deelVoorMap(w, { mapNaam: "9 Firmware" });
  const nieuw = structuredClone(oud);
  const [a, b] = Object.keys(nieuw.profielen.puurUml05.diagrams);
  for (const id of [a, b]) for (const n of nieuw.profielen.puurUml05.diagrams[id].nodes) n.position = { x: n.position.x + 5, y: n.position.y };
  const server = { mappen: Object.fromEntries(oud.mappen.map((m) => [m.id, m])), profielen: structuredClone(oud.profielen), links: [] };
  server.profielen.puurUml05.diagrams[b].nodes[0].position = { x: 1, y: 1 }; // met de hand verschoven
  // routes op diagram a: r1 staat nog zoals na de vorige run, r2 heeft iemand verlegd
  const route = (y) => ({ vorm: "hoekig", knikken: [{ x: 10, y }] });
  oud.profielen.puurUml05.diagrams[a].lijnen = { r1: route(1), r2: route(1) };
  nieuw.profielen.puurUml05.diagrams[a].lijnen = { r1: route(2), r2: route(2) };
  server.profielen.puurUml05.diagrams[a].lijnen = { r1: route(1), r2: route(9) };
  const { ops, telling } = bijwerkOperaties(nieuw, server, "9 Firmware", oud);
  const zet = Object.assign({}, ...ops.filter((o) => o.op === "patchDiagrammen").map((o) => o.args[0].zet));
  assert.equal(zet[a].nodes[0].position.x, oud.profielen.puurUml05.diagrams[a].nodes[0].position.x + 5, "onveranderd diagram krijgt de nieuwe plaats");
  assert.ok(!zet[b] || zet[b].nodes[0].position.x === 1, "met de hand verschoven: blijft");
  assert.equal(zet[a].lijnen.r1.knikken[0].y, 2, "een route uit de vorige run volgt de nieuwe opstelling");
  assert.equal(zet[a].lijnen.r2.knikken[0].y, 9, "een verlegde route blijft");
  assert.ok(telling.opstelling >= 1 && telling.metDeHand === 1);
});

// ── plaat zonder overerving: groepjes rond hun partner (plan C++ als UML §6.7) ──
import { rasterMetPartners } from "../bouwers/cpp.mjs";

test("raster met partners: een klasse naast wat zij gebruikt, groepjes ver uit elkaar", () => {
  const maat = () => ({ w: 100, h: 60 });
  // A gebruikt B (A links van B), C hoort onder B, D en E staan los
  const partners = { A: { id: "B", kant: "links" }, C: { id: "B", kant: "onder" } };
  const plek = rasterMetPartners(["D", "A", "E", "B", "C"], maat, (i) => partners[i] ?? null);
  const [a, b, c] = ["A", "B", "C"].map((i) => plek.get(i));
  assert.equal(a.y, b.y, "A en B op één rij");
  assert.equal(b.x - (a.x + a.w), 60, "A direct links van B");
  assert.equal(c.x, b.x, "C onder B");
  assert.ok(c.y > b.y + b.h);
  // het groepje staat vooraan; de losse klassen erachter, met meer ruimte dan binnen het groepje
  assert.ok(plek.get("D").x >= b.x + b.w + 120 || plek.get("D").y > c.y);
  const vak = [...plek.values()];
  for (const p of vak) for (const q of vak) if (p !== q) assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h), "geen overlap");
});

test("naar-project --bijwerken: een relatie met een ander id op de server krijgt haar route onder dat id", () => {
  const deel = deelVoorMap(w, { mapNaam: "9 Firmware" });
  const U = deel.profielen.puurUml05;
  const [dId, d] = Object.entries(U.diagrams).find(([, x]) => Object.keys(x.lijnen || {}).some((l) => U.elements[l]?.source)) || [];
  assert.ok(dId, "de fixture heeft een diagram met lijndata van een relatie");
  const rId = Object.keys(d.lijnen).find((l) => U.elements[l]?.source);
  // op de server: dezelfde relatie onder een oud id, zonder lijndata
  const server = { mappen: Object.fromEntries(deel.mappen.map((m) => [m.id, m])), profielen: structuredClone(deel.profielen), links: [] };
  const S = server.profielen.puurUml05;
  S.elements.oud_id = S.elements[rId];
  delete S.elements[rId];
  S.diagrams[dId].lijnen = {};
  const { ops, telling } = bijwerkOperaties(deel, server, "9 Firmware");
  const zet = Object.assign({}, ...ops.filter((o) => o.op === "patchDiagrammen" && o.store === "model:puurUml05").map((o) => o.args[0].zet));
  assert.equal(telling.alAanwezig, 1);
  assert.deepEqual(zet[dId].lijnen.oud_id, d.lijnen[rId], "route onder het id van de server");
  assert.ok(!zet[dId].lijnen[rId], "niet onder het nieuwe id, dat op de server niet bestaat");
});
