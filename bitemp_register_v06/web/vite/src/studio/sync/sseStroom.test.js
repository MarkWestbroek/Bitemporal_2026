import test from "node:test";
import assert from "node:assert/strict";
import { maakSseOntleder, FetchEventBron } from "./sseStroom.js";

test("ontleder: events met type, data en id; commentaar en lege events tellen niet", () => {
  const uit = [];
  const o = maakSseOntleder((e) => uit.push(e));
  o.voer(": hartslag\n\n");
  o.voer("event: op\nid: 7\ndata: {\"volgnummer\":7}\n\n");
  o.voer("data: los\n\n");
  o.voer("event: stand\ndata: regel 1\ndata: regel 2\n\n");
  assert.deepEqual(uit, [
    { type: "op", data: '{"volgnummer":7}', id: "7" },
    { type: "message", data: "los", id: "7" }, // het laatste id blijft gelden
    { type: "stand", data: "regel 1\nregel 2", id: "7" },
  ]);
});

test("ontleder: stukken die midden in een regel of een regeleinde breken", () => {
  const uit = [];
  const o = maakSseOntleder((e) => uit.push(e));
  for (const stuk of ["eve", "nt: op\r", "\ndata: a", "b\r\n\r", "\nevent: presence\rdata: x\r\r", "data:zonder spatie\n\n"]) o.voer(stuk);
  assert.deepEqual(uit, [
    { type: "op", data: "ab", id: "" },
    { type: "presence", data: "x", id: "" },
    { type: "message", data: "zonder spatie", id: "" },
  ]);
});

/** Een antwoord met een leesbare stroom uit stukken tekst. */
function stroomAntwoord(stukken, status = 200) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    body: { getReader: () => ({ read: async () => (i < stukken.length ? { done: false, value: enc.encode(stukken[i++]) } : { done: true, value: undefined }) }) },
  };
}

test("FetchEventBron: leest events, verbindt opnieuw en vraagt na 401 een vers bewijs", async () => {
  const verzoeken = [];
  const fetches = [];
  const ontvangen = [];
  let open = 0;
  let fouten = 0;
  /** @type {FetchEventBron} */
  let bron;
  const antwoorden = [
    stroomAntwoord(["event: op\ndata: 1\n\n"]),
    stroomAntwoord([], 401),
    stroomAntwoord(["event: op\ndata: 2\n\n", "event: presence\ndata: {}\n\n"]),
  ];
  bron = new FetchEventBron(
    async (info) => {
      verzoeken.push(info.vers);
      return { url: `https://centrale.voorbeeld.test/events?vanaf=${verzoeken.length}`, headers: { Authorization: "Bearer omi_x" } };
    },
    {
      fetch: async (url, opties) => {
        fetches.push({ url, opties });
        const a = antwoorden.shift();
        if (!antwoorden.length) queueMicrotask(() => {}); // laatste antwoord
        return a;
      },
      wacht: async () => {
        if (!antwoorden.length) bron.close(); // na de derde verbinding stoppen
      },
    }
  );
  bron.onopen = () => open++;
  bron.onerror = () => fouten++;
  bron.addEventListener("op", (e) => ontvangen.push(e.data));
  await bron.klaar;
  assert.deepEqual(ontvangen, ["1", "2"]);
  assert.equal(open, 2); // de 401 opent niet
  assert.equal(fouten, 3); // elke beëindigde verbinding meldt zich
  assert.deepEqual(verzoeken, [false, false, true]); // na de 401 een vers bewijs
  assert.equal(fetches[0].opties.credentials, "omit");
  assert.equal(fetches[0].opties.headers.Authorization, "Bearer omi_x");
  assert.equal(fetches[0].opties.headers.Accept, "text/event-stream");
  assert.match(fetches[2].url, /vanaf=3$/); // het adres wordt per verbinding opnieuw gevraagd
});

test("FetchEventBron: na close komen er geen events en geen nieuwe verbinding", async () => {
  const ontvangen = [];
  let aantal = 0;
  const bron = new FetchEventBron(async () => ({ url: "x" }), {
    fetch: async () => {
      aantal++;
      bron.close();
      return stroomAntwoord(["event: op\ndata: 1\n\n"]);
    },
    wacht: async () => {},
  });
  bron.addEventListener("op", (e) => ontvangen.push(e.data));
  await bron.klaar;
  assert.equal(aantal, 1);
  assert.deepEqual(ontvangen, []);
});
