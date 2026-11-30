// projectSyncCentrale.test.js — eigen server of de centrale (plan 2026-11-30 Centrale server, stap 4).
// Run: node --import ./test/register-aliases.mjs --test src/studio/activities/projectSyncCentrale.test.js

import test from "node:test";
import assert from "node:assert/strict";

import { naarCentrale, opCentrale, opCentraleAls, zetCentraalBepaler, haalProjectOp, lijstProjecten, lijstCentraleProjecten, haalStudioInstellingenOp, centraleEventBron } from "./projectSync.js";
import { _configureerVoorTest } from "../sync/centrale.js";

test("naarCentrale: het open project op de centrale, of de keuze van opCentrale; nooit buiten de projecten", () => {
  zetCentraalBepaler((id) => id === "p-centraal");
  try {
    assert.equal(naarCentrale("/api/studio/projecten/p-centraal"), true);
    assert.equal(naarCentrale("/api/studio/projecten/p-centraal/ops?vanaf=3"), true);
    assert.equal(naarCentrale("/api/studio/projecten/p-lokaal/ops"), false);
    assert.equal(naarCentrale("/api/studio/projecten"), false);
    assert.equal(naarCentrale("/api/studio/projecten?x=1"), false);
    assert.equal(opCentrale(() => naarCentrale("/api/studio/projecten")), true);
    assert.equal(opCentrale(() => naarCentrale("/api/studio/projecten/p-lokaal")), true);
    // Buiten de Studio-projecten aanvaardt de centrale geen bewijs: daar gaat nooit iets heen.
    assert.equal(opCentrale(() => naarCentrale("/api/studio/instellingen")), false);
    assert.equal(opCentrale(() => naarCentrale("/api/studio/projectenlijst")), false);
    assert.equal(opCentrale(() => naarCentrale("/api/gebruikers")), false);
    assert.equal(opCentraleAls(false, () => naarCentrale("/api/studio/projecten")), false);
    assert.equal(opCentraleAls(true, () => naarCentrale("/api/studio/projecten")), true);
    // De keuze geldt alleen tijdens de aanroep, ook als die een fout gooit.
    assert.throws(() => opCentrale(() => { throw new Error("x"); }));
    assert.equal(naarCentrale("/api/studio/projecten"), false);
  } finally {
    zetCentraalBepaler(null);
  }
});

function metCentrale(antwoordenCentrale) {
  const bewijzen = [];
  const verzoeken = [];
  _configureerVoorTest({
    basis: () => "",
    nu: () => 0,
    fetch: async () => {
      bewijzen.push(1);
      return { ok: true, status: 200, json: async () => ({ bewijs: `omi_b${bewijzen.length}`, centrale: "https://centrale.voorbeeld.test", naam_op_centrale: "anna@pf", geldig_seconden: 300 }) };
    },
  });
  const oudeFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    verzoeken.push({ url, init });
    const a = antwoordenCentrale.shift() || { status: 200, json: [] };
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.json };
  };
  return { bewijzen, verzoeken, herstel: () => { globalThis.fetch = oudeFetch; zetCentraalBepaler(null); _configureerVoorTest(); } };
}

test("een project op de centrale: naar haar adres, met het bewijs en zonder cookies", async () => {
  const { bewijzen, verzoeken, herstel } = metCentrale([{ status: 200, json: { id: "p-centraal" } }, { status: 200, json: [] }, { status: 200, json: [] }, { status: 200, json: {} }]);
  zetCentraalBepaler((id) => id === "p-centraal");
  try {
    await haalProjectOp("p-centraal");
    assert.equal(verzoeken[0].url, "https://centrale.voorbeeld.test/api/studio/projecten/p-centraal");
    assert.equal(verzoeken[0].init.headers.Authorization, "Bearer omi_b1");
    assert.equal(verzoeken[0].init.credentials, "omit");
    await lijstCentraleProjecten();
    assert.equal(verzoeken[1].url, "https://centrale.voorbeeld.test/api/studio/projecten");
    assert.equal(bewijzen.length, 1, "het bewijs wordt hergebruikt");
    // De eigen server: zoals altijd, met de cookie en zonder bewijs.
    await lijstProjecten();
    assert.equal(verzoeken[2].url, "/api/studio/projecten");
    assert.equal(verzoeken[2].init.credentials, "include");
    assert.equal(verzoeken[2].init.headers, undefined);
    await opCentrale(() => haalStudioInstellingenOp());
    assert.equal(verzoeken[3].url, "/api/studio/instellingen", "instellingen blijven van de eigen server");
  } finally {
    herstel();
  }
});

test("de centrale weigert het bewijs: één keer opnieuw met een vers bewijs, daarna een duidelijke fout", async () => {
  const { bewijzen, verzoeken, herstel } = metCentrale([{ status: 401, json: null }, { status: 200, json: { id: "p" } }, { status: 401, json: null }, { status: 401, json: null }, { status: 403, json: null }]);
  try {
    const rec = await opCentrale(() => haalProjectOp("p"));
    assert.equal(rec.id, "p");
    assert.equal(bewijzen.length, 2);
    assert.equal(verzoeken[1].init.headers.Authorization, "Bearer omi_b2");
    await assert.rejects(opCentrale(() => haalProjectOp("p")), (e) => e.status === 401 && /centrale aanvaardt je bewijs niet/.test(e.message));
    assert.equal(verzoeken.length, 4, "niet eindeloos opnieuw");
    await assert.rejects(opCentrale(() => haalProjectOp("p")), (e) => e.status === 403 && /op de centrale/.test(e.message));
  } finally {
    herstel();
  }
});

test("geen bewijs van de eigen server: de fout komt door, er gaat niets naar de centrale", async () => {
  const verzoeken = [];
  _configureerVoorTest({ basis: () => "", nu: () => 0, fetch: async () => ({ ok: false, status: 403, json: async () => ({ error: "Je mag niet naar de centrale.", reden: "geen_permissie" }) }) });
  const oudeFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { verzoeken.push(url); return { ok: true, status: 200, json: async () => [] }; };
  try {
    await assert.rejects(lijstCentraleProjecten(), (e) => e.name === "ProjectSyncFout" && e.status === 403 && e.reden === "geen_permissie");
    assert.equal(verzoeken.length, 0);
  } finally {
    globalThis.fetch = oudeFetch;
    _configureerVoorTest();
  }
});

test("centraleEventBron: alleen voor een project op de centrale", () => {
  zetCentraalBepaler((id) => id === "p-centraal");
  try {
    assert.equal(centraleEventBron("p-lokaal", () => 0, "c"), null);
    const bron = centraleEventBron("p-centraal", () => 0, "c");
    assert.equal(typeof bron?.close, "function");
    bron.close();
  } finally {
    zetCentraalBepaler(null);
  }
});

test("versiebewaking: de Studio stuurt haar versie mee en meldt één keer dat zij te oud is", async () => {
  const { _zetStudioVersieVoorTest, zetStudioTeOudMelder, studioTeOudVoorCentrale, STUDIO_VERSIE_HEADER, STUDIO_TE_OUD_HEADER, stuurOps } = await import("./projectSync.js");
  const meldingen = [];
  const verzoeken = [];
  let teOud = "0.50.0";
  _configureerVoorTest({ basis: () => "", nu: () => 0, fetch: async () => ({ ok: true, status: 200, json: async () => ({ bewijs: "omi_b", centrale: "https://centrale.voorbeeld.test", geldig_seconden: 300 }) }) });
  const oudeFetch = globalThis.fetch;
  let status = 200;
  globalThis.fetch = async (url, init) => {
    verzoeken.push({ url, init });
    return { ok: status < 300, status, json: async () => (status < 300 ? [] : null), headers: { get: (h) => (h === STUDIO_TE_OUD_HEADER ? teOud : null) } };
  };
  _zetStudioVersieVoorTest("0.49.0");
  zetStudioTeOudMelder((info) => meldingen.push(info));
  try {
    await lijstCentraleProjecten();
    assert.equal(verzoeken[0].init.headers[STUDIO_VERSIE_HEADER], "0.49.0");
    assert.equal(studioTeOudVoorCentrale(), "0.50.0");
    await lijstCentraleProjecten();
    assert.deepEqual(meldingen, [{ minimaal: "0.50.0", versie: "0.49.0" }], "één melding, niet bij elk verzoek");
    // Een weigering legt uit waarom.
    status = 403;
    await assert.rejects(opCentrale(() => stuurOps("p", { clientId: "c", ops: [] })), (e) => e.status === 403 && /te oud voor de centrale \(minimaal 0\.50\.0/.test(e.message));
    // De eigen server krijgt de versie-header niet en verandert de stand niet.
    status = 200;
    await lijstProjecten();
    assert.equal(verzoeken.at(-1).init.headers, undefined);
    assert.equal(studioTeOudVoorCentrale(), "0.50.0");
    // Niet (meer) te oud: de stand is weer leeg.
    teOud = null;
    await lijstCentraleProjecten();
    assert.equal(studioTeOudVoorCentrale(), "");
    assert.equal(meldingen.length, 1);
  } finally {
    globalThis.fetch = oudeFetch;
    zetStudioTeOudMelder(null);
    _zetStudioVersieVoorTest("");
    _configureerVoorTest();
  }
});
