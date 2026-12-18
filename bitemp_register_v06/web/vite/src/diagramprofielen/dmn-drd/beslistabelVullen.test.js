import { test } from "node:test";
import assert from "node:assert/strict";
import { vulBeslistabel, normaliseerInvoerCel, normaliseerUitvoerCel, korteHash, tabelTekst, regelInhoud } from "./beslistabelVullen.js";
import { rekenTabelUit } from "../../simulatie/beslistabel.js";

// DRD: twee invoergegevens (leeftijd, rol) met een pijl naar de beslissing "Tarief".
const elementen = (beslistabel) => ({
  d1: { id: "d1", elementType: "decision", naam: "Tarief", data: beslistabel ? { beslistabel } : {} },
  i1: { id: "i1", elementType: "inputData", naam: "leeftijd", data: { gegeven: { veldNaam: "leeftijd" } } },
  i2: { id: "i2", elementType: "inputData", naam: "rol", data: { gegeven: { veldNaam: "rol" } } },
  c1: { id: "c1", elementType: "infoReq", source: "i1", target: "d1" },
  c2: { id: "c2", elementType: "infoReq", source: "i2", target: "d1" },
});

test("vult een lege beslissing: invoer uit het DRD, uitvoer en regels uit de opdracht, vaste id's", () => {
  const opdracht = {
    hitPolicy: "first",
    uitvoer: [{ naam: "tarief", type: "number" }],
    regels: [
      { invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "5" } },
      { invoer: { rol: "bestuurder" }, uitvoer: { tarief: "0" } },
      { invoer: {}, uitvoer: { tarief: "10" } },
    ],
  };
  const a = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht });
  assert.deepEqual(a.fouten, []);
  assert.equal(a.tabel.hitPolicy, "FIRST");
  assert.deepEqual(a.tabel.inputs.map((k) => k.naam), ["leeftijd", "rol"]);
  const h = korteHash("d1");
  assert.deepEqual(a.tabel.rules.map((r) => r.id), a.tabel.rules.map((r) => `rule_${h}_${regelInhoud(r)}`));
  assert.equal(new Set(a.tabel.rules.map((r) => r.id)).size, 3);
  assert.match(a.tabel.outputs[0].id, new RegExp(`^out_${h}_\\w+$`));
  // Kale tekst wordt tekst tussen aanhalingstekens.
  const rol = a.tabel.inputs.find((k) => k.naam === "rol");
  assert.equal(a.tabel.rules[1].inputEntries[rol.id], '"bestuurder"');
  assert.ok(a.opmerkingen.some((x) => x.includes("als tekst gelezen")));
  // Opnieuw (voorstel → toepassen) geeft dezelfde id's.
  const b = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht });
  assert.deepEqual(b.tabel, a.tabel);
  // De simulatie kan hem uitrekenen.
  assert.equal(rekenTabelUit(a.tabel, { object: { leeftijd: 12, rol: "x" } }).uitkomst.tarief, 5);
  assert.equal(rekenTabelUit(a.tabel, { object: { leeftijd: 40, rol: "bestuurder" } }).uitkomst.tarief, 0);
  assert.match(tabelTekst(a.tabel), /rule_\w+: < 18 \| - → 5/);
});

test("onbekende kolom, fout type en waarde buiten de enum zijn fouten", () => {
  const els = elementen();
  const a = vulBeslistabel({
    elements: els,
    beslissingId: "d1",
    opdracht: {
      uitvoer: [{ naam: "soort", waarden: ["vol", "half"] }],
      regels: [
        { invoer: { inkomen: "> 5" }, uitvoer: { soort: "vol" } },
        { invoer: { leeftijd: "> 18" }, uitvoer: { soort: "kwart" } },
        { invoer: {}, uitvoer: { soort: "half" } },
      ],
    },
  });
  assert.equal(a.fouten.length, 2);
  assert.match(a.fouten[0], /geen invoerkolom "inkomen".*leeftijd, rol/);
  assert.match(a.fouten[1], /"kwart" staat niet in de waarden/);
  // Alleen de goede regel staat erin; enum-waarde netjes tussen aanhalingstekens.
  assert.equal(a.tabel.rules.length, 1);
  assert.equal(Object.values(a.tabel.rules[0].outputEntries)[0], '"half"');
});

test("UNIQUE met twee regels op dezelfde invoer is een fout, FIRST een waarschuwing", () => {
  const opdracht = (hp) => ({ hitPolicy: hp, uitvoer: [{ naam: "x" }], regels: [{ invoer: { rol: '"a"' }, uitvoer: { x: '"1"' } }, { invoer: { rol: "a" }, uitvoer: { x: '"2"' } }] });
  assert.match(vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: opdracht("UNIQUE") }).fouten[0], /UNIQUE/);
  const f = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: opdracht("FIRST") });
  assert.deepEqual(f.fouten, []);
  assert.ok(f.waarschuwingen.some((w) => w.includes("dezelfde invoer")));
});

test("erbij: bestaande regels blijven, een regel met id wordt bijgewerkt; zonder erbij vervangen", () => {
  const eerst = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: { uitvoer: [{ naam: "t", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { t: "5" } }] } }).tabel;
  const id = eerst.rules[0].id;
  const els = elementen(eerst);
  const bij = vulBeslistabel({ elements: els, beslissingId: "d1", opdracht: { erbij: true, regels: [{ id, uitvoer: { t: "6" } }, { invoer: { leeftijd: ">= 18" }, uitvoer: { t: "10" } }] } });
  assert.deepEqual(bij.fouten, []);
  assert.equal(bij.tabel.rules.length, 2);
  assert.deepEqual(bij.regels.map((r) => r.status), ["gewijzigd", "nieuw"]);
  assert.equal(bij.tabel.rules[0].outputEntries[eerst.outputs[0].id], "6");
  assert.equal(bij.tabel.rules[0].inputEntries[eerst.inputs[0].id], "< 18");
  assert.notEqual(bij.tabel.rules[1].id, id);
  const vervang = vulBeslistabel({ elements: els, beslissingId: "d1", opdracht: { regels: [{ invoer: {}, uitvoer: { t: "1" } }] } });
  assert.deepEqual(vervang.weg, [id]);
  assert.equal(vervang.tabel.rules.length, 1);
  assert.match(vulBeslistabel({ elements: els, beslissingId: "d1", opdracht: { erbij: true, regels: [{ id: "bestaat_niet", uitvoer: {} }] } }).fouten[0], /geen regel met die id/);
});

test("de lege uitvoer van Maken… in de Studio wordt hergebruikt", () => {
  const studio = { naam: "Tarief", hitPolicy: "UNIQUE", inputs: [], outputs: [{ id: "out_x", fieldRef: null, adhoc: false, label: "", naam: "", type: "", datatype: "", enum: [] }], rules: [{ id: "rule_x", inputEntries: {}, outputEntries: { out_x: "" } }] };
  const a = vulBeslistabel({ elements: elementen(studio), beslissingId: "d1", opdracht: { uitvoer: [{ naam: "tarief", type: "number" }], regels: [{ invoer: {}, uitvoer: { tarief: "1" } }] } });
  assert.deepEqual(a.tabel.outputs.map((o) => [o.id, o.naam, o.adhoc]), [["out_x", "tarief", true]]);
  assert.deepEqual(a.weg, ["rule_x"]);
});

test("geen beslissing → fout", () => {
  assert.throws(() => vulBeslistabel({ elements: elementen(), beslissingId: "i1", opdracht: {} }), /geen beslissing/);
});

test("cellen: invoer en uitvoer", () => {
  const getal = { naam: "n", type: "integer", enum: [] };
  assert.equal(normaliseerInvoerCel(">= 18", getal).cel, ">= 18");
  assert.equal(normaliseerInvoerCel("-", getal).cel, "");
  assert.match(normaliseerInvoerCel("veel", getal).fout, /geen geldige cel/);
  assert.match(normaliseerInvoerCel('"a"', getal).fout, /is een getal/);
  const tekst = { naam: "t", type: "string", enum: [] };
  assert.equal(normaliseerInvoerCel("a, b", tekst).cel, '"a", "b"');
  assert.equal(normaliseerInvoerCel('not("a")', tekst).cel, 'not("a")');
  const bekend = new Set(["leeftijd"]);
  assert.equal(normaliseerUitvoerCel("goedgekeurd", tekst, bekend).cel, '"goedgekeurd"');
  assert.equal(normaliseerUitvoerCel("leeftijd >= 65", { type: "boolean" }, bekend).cel, "leeftijd >= 65");
  assert.match(normaliseerUitvoerCel("salaris > 2", { type: "boolean" }, bekend).waarschuwing, /salaris/);
  assert.match(normaliseerUitvoerCel("ja", { type: "boolean" }, bekend).fout, /true\/false/);
});

test("opnieuw vullen: dezelfde regel houdt zijn id, ook een regel uit de Studio; een weggevallen id komt niet terug", () => {
  const opdracht = { uitvoer: [{ naam: "t", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { t: "5" } }, { invoer: { leeftijd: ">= 18" }, uitvoer: { t: "10" } }] };
  const eerst = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht }).tabel;
  // Een regel van de Studio-editor heeft een tijdstempel-id.
  const metStudio = { ...eerst, rules: eerst.rules.map((r, i) => (i === 0 ? { ...r, id: "rule_lz3k_7" } : r)) };
  const weer = vulBeslistabel({ elements: elementen(metStudio), beslissingId: "d1", opdracht: { regels: [...opdracht.regels].reverse() } });
  assert.deepEqual(weer.fouten, []);
  assert.deepEqual(weer.tabel.rules.map((r) => r.id).sort(), metStudio.rules.map((r) => r.id).sort());
  assert.deepEqual(weer.regels.map((r) => r.status), ["ongewijzigd", "ongewijzigd"]);
  assert.deepEqual(weer.weg, []);
  // Een regel met een id die wegviel en een andere regel die toevallig zijn sleutel zou krijgen: _2.
  const kaal = vulBeslistabel({ elements: elementen(eerst), beslissingId: "d1", opdracht: { erbij: true, regels: [{ id: eerst.rules[0].id, uitvoer: { t: "6" } }] } }).tabel;
  const nu = vulBeslistabel({ elements: elementen(kaal), beslissingId: "d1", opdracht: { erbij: true, regels: [{ invoer: { leeftijd: "< 18", rol: "x" }, uitvoer: { t: "5" } }, opdracht.regels[0]] } });
  assert.equal(nu.tabel.rules.length, 4);
  assert.equal(new Set(nu.tabel.rules.map((r) => r.id)).size, 4);
  assert.ok(nu.tabel.rules.some((r) => r.id === `${eerst.rules[0].id}_2`));
});

test("MAIN en een branch voegen elk een regel toe: verschillende id's, dus geen stille botsing na samenvoegen", () => {
  const basis = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: { hitPolicy: "FIRST", uitvoer: [{ naam: "t", type: "number" }], regels: [{ invoer: {}, uitvoer: { t: "10" } }] } }).tabel;
  const opMain = vulBeslistabel({ elements: elementen(basis), beslissingId: "d1", opdracht: { erbij: true, regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { t: "5" } }] } }).tabel;
  const inBranch = vulBeslistabel({ elements: elementen(basis), beslissingId: "d1", opdracht: { erbij: true, regels: [{ invoer: { rol: "bestuurder" }, uitvoer: { t: "0" } }] } }).tabel;
  const nieuwMain = opMain.rules.find((r) => !basis.rules.some((b) => b.id === r.id));
  const nieuwBranch = inBranch.rules.find((r) => !basis.rules.some((b) => b.id === r.id));
  assert.notEqual(nieuwMain.id, nieuwBranch.id);
  // Samenvoegen als vereniging van regels: geen id dubbel, elk id wijst naar zijn eigen regel.
  const samen = [...new Map([...opMain.rules, ...inBranch.rules].map((r) => [r.id, r])).values()];
  assert.equal(samen.length, 3);
  assert.equal(regelInhoud(samen.find((r) => r.id === nieuwBranch.id)), regelInhoud(nieuwBranch));
  // Wint MAIN de hele tabel, dan is de regel van de branch er niet: een verwijzing ernaar is los, niet verkeerd.
  assert.equal(opMain.rules.some((r) => r.id === nieuwBranch.id), false);
  // Dezelfde regel in beide: hetzelfde id (het is ook dezelfde regel).
  const ookMain = vulBeslistabel({ elements: elementen(basis), beslissingId: "d1", opdracht: { erbij: true, regels: [{ invoer: { rol: "bestuurder" }, uitvoer: { t: "0" } }] } }).tabel;
  assert.equal(ookMain.rules.find((r) => !basis.rules.some((b) => b.id === r.id)).id, nieuwBranch.id);
});

// Vierde proefrun en de proef op Operaton (18-12).
test("een JSON-null in een invoercel is de waarde null, niet een lege cel", () => {
  const r = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: { hitPolicy: "FIRST", uitvoer: [{ naam: "tarief" }], regels: [
    { invoer: { rol: null }, uitvoer: { tarief: "onbekend" } },
    { invoer: { rol: "" }, uitvoer: { tarief: "vol" } },
  ] } });
  assert.deepEqual(r.fouten, []);
  const rol = r.tabel.inputs.find((k) => k.naam === "rol").id;
  assert.deepEqual(r.tabel.rules.map((x) => x.inputEntries[rol]), ["null", ""]);
  assert.equal(rekenTabelUit(r.tabel, { object: { rol: null } }).uitkomst.tarief, "onbekend");
  assert.equal(rekenTabelUit(r.tabel, { object: { rol: "student" } }).uitkomst.tarief, "vol");
});

test("het type van een veld buiten het canonieke model komt op de kolom, en blijft staan", () => {
  const typeVan = (g) => (g.veldNaam === "leeftijd" ? "integer" : "");
  const r = vulBeslistabel({ elements: elementen(), beslissingId: "d1", typeVan, opdracht: { uitvoer: [{ naam: "tarief" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "kind" } }] } });
  assert.deepEqual(r.tabel.inputs.map((k) => [k.naam, k.type]), [["leeftijd", "integer"], ["rol", ""]]);
  // Het type bewaakt nu ook de cel.
  const fout = vulBeslistabel({ elements: elementen(), beslissingId: "d1", typeVan, opdracht: { uitvoer: [{ naam: "tarief" }], regels: [{ invoer: { leeftijd: "oud" }, uitvoer: { tarief: "kind" } }] } });
  assert.match(fout.fouten[0], /leeftijd/);
  // Zonder typeVan (de export) blijft het opgeslagen type staan.
  const weer = vulBeslistabel({ elements: elementen(r.tabel), beslissingId: "d1", opdracht: { erbij: true, regels: [] } });
  assert.equal(weer.tabel.inputs.find((k) => k.naam === "leeftijd").type, "integer");
});

test("uitvoercel: wat de export niet kan omzetten is een fout met de reden; rekenen en datums met peildatum kunnen", () => {
  const bekend = new Set(["leeftijd", "inkomen", "geboortedatum", "peildatum", "ontvangen"]);
  const getal = { type: "number" };
  // De verzonnen functie uit de proefruns: niet meer als voorstel aanvaard.
  assert.match(normaliseerUitvoerCel("ouderdom(geboortedatum)", getal, bekend).fout, /kan de export niet omzetten: de functie ouderdom\(…\) bestaat niet \(wel: string, size, int, leeftijd/);
  assert.match(normaliseerUitvoerCel("leeftijd(geboortedatum)", getal, bekend).fout, /zonder peildatum/);
  assert.match(normaliseerUitvoerCel("inkomen.filter(x, x > 1).size()", getal, bekend).fout ?? "", /^$/);
  for (const goed of ["inkomen * 0.1", "inkomen - 100", "inkomen / 12", "(inkomen - 100) * 0.5", "leeftijd(geboortedatum, peildatum)", "dagenTussen(ontvangen, peildatum)"]) {
    const uit = normaliseerUitvoerCel(goed, getal, bekend);
    assert.equal(uit.fout, undefined, goed);
    assert.equal(uit.cel, goed);
  }
  // In een hele opdracht: de regel met de verzonnen functie komt niet in de tabel.
  const a = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: { uitvoer: [{ naam: "korting", type: "number" }], regels: [{ invoer: {}, uitvoer: { korting: "ouderdom(leeftijd)" } }] } });
  assert.ok(a.fouten.some((f) => /bestaat niet/.test(f)), a.fouten.join(" | "));
});

test("rekenen in een uitkomst: de simulatie rekent het uit", () => {
  const a = vulBeslistabel({ elements: elementen(), beslissingId: "d1", opdracht: { hitPolicy: "first", uitvoer: [{ naam: "tarief", type: "number" }], regels: [{ invoer: { leeftijd: "< 18" }, uitvoer: { tarief: "leeftijd * 2 - 1" } }, { invoer: {}, uitvoer: { tarief: "100 / 4" } }] } });
  assert.deepEqual(a.fouten, []);
  assert.equal(rekenTabelUit(a.tabel, { object: { leeftijd: 10, rol: "x" } }).uitkomst.tarief, 19);
  assert.equal(rekenTabelUit(a.tabel, { object: { leeftijd: 40, rol: "x" } }).uitkomst.tarief, 25);
});
