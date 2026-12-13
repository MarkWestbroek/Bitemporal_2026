// runRecord.test.js — een run als registratie voor het domein simulatie.
// Run: node --import ./test/register-aliases.mjs --test src/simulatie/runRecord.test.js
// De verwachte vorm is die van het voorbeeld dat BACKEND tegen de API testte (13-12).

import test from "node:test";
import assert from "node:assert/strict";

import { runRegistratie, runIdUit } from "./runRecord.js";

const RUN = {
  soort: "schakeling",
  project: "proj-jan-0001",
  scenario: "sc-1",
  scenarionaam: "Sweep 440 Hz",
  motor: "ngspice 44",
  gestart: "2026-12-13T10:15:00Z",
  duur: 1.25,
  simulatietijd: 0.5,
  einde: "zakelijke-uitkomst",
  invoer: [{ plek: "V1", soort: "sinus", gegevens: { freq: 440 } }],
  bestanden: [{ soort: "netlijst", naam: "net.cir", hash: "sha-net", grootte: 120, inhoud: "bestand-1" }],
  uitgevoerdDoor: { gebruikerId: 2, gebruikersnaam: "jan" },
  modeldelen: [
    { rol: "schakeling", naam: "Filter", hash: "sha-schema-1", onderwerp: "el-schema-uuid", herkomst: "Project jan", inhoud: "bestand-2" },
    { rol: "onderdeeldefinitie", naam: "Bibliotheek", hash: "sha-bieb-7", onderwerp: "proj-bieb", versienummer: "1.2", bestaandId: 1 },
  ],
};

test("een run met een nieuw en een bestaand modeldeel: één registratie in de platte vorm", () => {
  const r = runRegistratie(RUN);
  assert.deepEqual(r.registratie, { registratietype: "registratie", opmerking: "run uit de Studio" });
  assert.deepEqual(r.wijzigingen, [
    { opvoer: { simulatiemodeldeel: { id: "$nieuw.md1" } } },
    { opvoer: { simulatiemodeldeelstand: { simulatiemodeldeel_id: "$nieuw.md1", rol: "schakeling", naam: "Filter", hash: "sha-schema-1", onderwerp: "el-schema-uuid", herkomst: "Project jan", inhoud: "bestand-2" } } },
    { opvoer: { simulatierun: { id: "$nieuw.run" } } },
    { opvoer: { simulatierun_aanvang: { simulatierun_id: "$nieuw.run", datum: "2026-12-13T10:15:00Z" } } },
    { opvoer: { simulatierunkenmerk: { simulatierun_id: "$nieuw.run", soort: "schakeling", project: "proj-jan-0001", scenario: "sc-1", scenarionaam: "Sweep 440 Hz", motor: "ngspice 44" } } },
    { opvoer: { simulatierunverloop: { simulatierun_id: "$nieuw.run", duur: 1.25, simulatietijd: 0.5, einde: "zakelijke-uitkomst" } } },
    { opvoer: { simulatierunvastgezet: { simulatierun_id: "$nieuw.run", vastgezet: false } } },
    { opvoer: { simulatieruninvoer: { simulatierun_id: "$nieuw.run", plek: "V1", soort: "sinus", gegevens: '{"freq":440}' } } },
    { opvoer: { simulatierunbestand: { simulatierun_id: "$nieuw.run", soort: "netlijst", naam: "net.cir", hash: "sha-net", grootte: 120, inhoud: "bestand-1" } } },
    { opvoer: { simulatierunuitgevoerddoor: { simulatierun_id: "$nieuw.run", gebruiker_id: 2, gebruikersnaam: "jan" } } },
    // Het nieuwe modeldeel met zijn plaatshouder, het bestaande met zijn id.
    { opvoer: { simulatierundraaideop: { simulatierun_id: "$nieuw.run", simulatiemodeldeel_id: "$nieuw.md1" } } },
    { opvoer: { simulatierundraaideop: { simulatierun_id: "$nieuw.run", simulatiemodeldeel_id: 1 } } },
  ]);
});

test("verwachtingen, stappen, een deelrun en een datum als Date; nul en onwaar blijven staan", () => {
  const r = runRegistratie({
    ...RUN,
    gestart: new Date("2026-12-13T10:15:00Z"),
    duur: 0,
    vastgezet: true,
    eindtoestand: { leds: { D1: "aan" } },
    verwachtingen: [{ tekst: "I(D1) > 5 mA", gehaald: false, gemeten: "3,1 mA" }],
    stappen: [{ volgnummer: 1, tijd: 0, plek: "D1", mutaties: { aan: true } }],
    deelVan: 7,
    invoer: [],
    bestanden: [],
    uitgevoerdDoor: undefined,
    modeldelen: [],
  });
  const van = (type) => r.wijzigingen.filter((x) => x.opvoer[type]).map((x) => x.opvoer[type]);
  assert.equal(van("simulatierun_aanvang")[0].datum, "2026-12-13T10:15:00.000Z");
  assert.deepEqual(van("simulatierunverloop")[0], { simulatierun_id: "$nieuw.run", duur: 0, simulatietijd: 0.5, einde: "zakelijke-uitkomst", eindtoestand: '{"leds":{"D1":"aan"}}' });
  assert.deepEqual(van("simulatierunvastgezet")[0], { simulatierun_id: "$nieuw.run", vastgezet: true });
  assert.deepEqual(van("simulatierunverwachting")[0], { simulatierun_id: "$nieuw.run", tekst: "I(D1) > 5 mA", gemeten: "3,1 mA", gehaald: false });
  assert.deepEqual(van("simulatierunstap")[0], { simulatierun_id: "$nieuw.run", volgnummer: 1, tijd: 0, plek: "D1", mutaties: '{"aan":true}' });
  assert.deepEqual(van("simulatierundeelvan")[0], { simulatierun_id: "$nieuw.run", doel_simulatierun_id: 7 });
  assert.equal(van("simulatierunuitgevoerddoor").length, 0);
  assert.equal(van("simulatierundraaideop").length, 0);
});

test("het id van de run komt uit toegekendeIds", () => {
  assert.equal(runIdUit({ toegekendeIds: { "$nieuw.md1": 2, "$nieuw.run": 5 } }), 5);
  assert.equal(runIdUit({}), null);
});
