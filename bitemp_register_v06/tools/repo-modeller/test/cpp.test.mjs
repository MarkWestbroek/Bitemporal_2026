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
  assert.deepEqual(env.attributen.map((a) => a.naam), ["kTypeId", "lus_", "level_", "rate_"], "lus_ uit #ifdef telt mee; geen naam uit een initializer");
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
  assert.deepEqual([k("namespace:synth::runtime").klassen, k("namespace:synth::runtime").bestanden], [4, 3]);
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
  assert.equal(talen["C++"].bestanden, 2);
  assert.equal(talen["C/C++-header"].bestanden, 8);
  assert.equal(talen.C.bestanden, 1);
});

test("macro's breken niet alles: wat niet te ontleden is telt als fout, de rest wordt gelezen", async () => {
  await laadParser();
  const r = samenvat("namespace a {\nMMB_EXPORT(class) X : public Y { int z; };\nclass W { public: void f(); };\n}\n");
  assert.ok(r.klassen.some((x) => x.naam === "W"));
});
