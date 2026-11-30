import test from "node:test";
import assert from "node:assert/strict";
import { centraleToegang, centraalBewijs, vergeetBewijs, bewijsBruikbaar, naamOpCentrale, VERNIEUW_MARGE_MS, _configureerVoorTest } from "./centrale.js";

const antwoord = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json });

function opzet(antwoorden) {
  const verzoeken = [];
  let klok = 1_000_000;
  _configureerVoorTest({
    basis: () => "https://pf.voorbeeld.test",
    nu: () => klok,
    fetch: async (url, opties) => {
      verzoeken.push({ url, opties });
      const a = antwoorden.shift();
      if (a instanceof Error) throw a;
      return a;
    },
  });
  return { verzoeken, tik: (ms) => (klok += ms) };
}

const bewijsJson = (n) => ({ bewijs: `omi_bewijs${n}`, centrale: "https://centrale.voorbeeld.test/", instantie: "pf", naam_op_centrale: "anna@pf", geldig_seconden: 300 });

test("bewijs: uit het geheugen tot een minuut voor het verloopt, daarna vers", async () => {
  const { verzoeken, tik } = opzet([antwoord(200, bewijsJson(1)), antwoord(200, bewijsJson(2))]);
  const eerste = await centraalBewijs();
  assert.equal(eerste.bewijs, "omi_bewijs1");
  assert.equal(eerste.centrale, "https://centrale.voorbeeld.test"); // zonder schuine streep
  assert.equal(naamOpCentrale(), "anna@pf");
  assert.equal(verzoeken[0].url, "https://pf.voorbeeld.test/api/centraal/bewijs");
  assert.equal(verzoeken[0].opties.method, "POST");
  assert.equal(verzoeken[0].opties.credentials, "include");
  tik(300_000 - VERNIEUW_MARGE_MS - 1);
  assert.equal((await centraalBewijs()).bewijs, "omi_bewijs1");
  assert.equal(verzoeken.length, 1);
  tik(2);
  assert.equal((await centraalBewijs()).bewijs, "omi_bewijs2");
  assert.equal(verzoeken.length, 2);
});

test("bewijs: gelijktijdige aanroepen delen één verzoek; vers slaat het geheugen over", async () => {
  const { verzoeken } = opzet([antwoord(200, bewijsJson(1)), antwoord(200, bewijsJson(2))]);
  const [a, b] = await Promise.all([centraalBewijs(), centraalBewijs()]);
  assert.equal(a.bewijs, b.bewijs);
  assert.equal(verzoeken.length, 1);
  assert.equal((await centraalBewijs({ vers: true })).bewijs, "omi_bewijs2");
  vergeetBewijs();
  assert.equal(naamOpCentrale(), "");
});

test("bewijs: weigering van de eigen server wordt een fout met status en reden", async () => {
  opzet([antwoord(403, { error: "Je mag niet naar de centrale.", reden: "geen_permissie" }), antwoord(404, null), new Error("net weg")]);
  await assert.rejects(centraalBewijs(), (e) => e.status === 403 && e.reden === "geen_permissie" && /mag niet/.test(e.message));
  await assert.rejects(centraalBewijs(), (e) => e.status === 404 && /niet aan een centrale gekoppeld/.test(e.message));
  await assert.rejects(centraalBewijs(), (e) => e.status === 0 && /Geen verbinding/.test(e.message));
});

test("bewijs: een mislukte poging blijft niet hangen", async () => {
  opzet([antwoord(401, null), antwoord(200, bewijsJson(1))]);
  await assert.rejects(centraalBewijs(), (e) => e.status === 401);
  assert.equal((await centraalBewijs()).bewijs, "omi_bewijs1");
});

test("toegang: één keer gevraagd als de instantie gekoppeld is", async () => {
  const { verzoeken } = opzet([antwoord(200, { gekoppeld: true, toegestaan: true, instantie: "pf", naam_op_centrale: "anna@pf" })]);
  const t = await centraleToegang();
  assert.equal(t.gekoppeld && t.toegestaan, true);
  await centraleToegang();
  assert.equal(verzoeken.length, 1);
  assert.equal(verzoeken[0].url, "https://pf.voorbeeld.test/api/centraal/toegang");
});

test("toegang: zonder antwoord is het 'niet gekoppeld', en de volgende keer opnieuw", async () => {
  const { verzoeken } = opzet([antwoord(404, null), new Error("offline"), antwoord(401, null), antwoord(200, { gekoppeld: true, toegestaan: false, reden: "geen_permissie" })]);
  assert.deepEqual(await centraleToegang(), { gekoppeld: false, toegestaan: false, reden: "onbekend" });
  assert.equal((await centraleToegang()).reden, "onbereikbaar");
  assert.equal((await centraleToegang()).reden, "niet_ingelogd");
  const t = await centraleToegang();
  assert.equal(t.gekoppeld, true);
  assert.equal(t.toegestaan, false);
  assert.equal(verzoeken.length, 4);
});

test("bewijsBruikbaar: zuiver op de klok", () => {
  assert.equal(bewijsBruikbaar(null, 0), false);
  assert.equal(bewijsBruikbaar({ geldigTot: 100_000 }, 100_000 - VERNIEUW_MARGE_MS - 1), true);
  assert.equal(bewijsBruikbaar({ geldigTot: 100_000 }, 100_000 - VERNIEUW_MARGE_MS), false);
});
