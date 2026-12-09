import { test } from "node:test";
import assert from "node:assert/strict";
import { vraagAi, antwoordVorm, eersteVorm, naarStrikt, uitStrikt, aantalOptioneel, AiFout } from "./vraagAi.js";
import { vraagVoorOpdracht } from "../../studio/assistent/assistentKern.js";

const schema = { type: "object", additionalProperties: false, required: ["uitleg"], properties: { uitleg: { type: "string" } } };
const server = (model) => ({ id: "server", provider: "openai", endpoint: "/ai/v1/chat/completions", sleutel: "om-test", model });

/** Vervangt fetch: `antwoorden` per aanroep ({ status, body }); geeft de verstuurde body's terug. */
function nepFetch(t, antwoorden) {
  const verstuurd = [];
  const echt = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    verstuurd.push(JSON.parse(init.body));
    const a = antwoorden[verstuurd.length - 1];
    return { ok: a.status < 300, status: a.status, json: async () => a.body };
  };
  t.after(() => { globalThis.fetch = echt; });
  return verstuurd;
}
const goed = { status: 200, body: { model: "m", choices: [{ message: { content: '{"uitleg":"ok"}' } }] } };
const weigering = (tekst) => ({ status: 400, body: { error: { message: tekst } } });

test("antwoordVorm en eersteVorm: Claude krijgt json_schema met strict, de rest json_object", () => {
  assert.deepEqual(antwoordVorm("json_object", schema), { type: "json_object" });
  assert.deepEqual(antwoordVorm("json_schema", schema), { type: "json_schema", json_schema: { name: "antwoord", strict: true, schema } });
  assert.equal(eersteVorm(server("claude-sonnet-5-5")), "json_schema");
  assert.equal(eersteVorm(server("deepseek-chat")), "json_object");
  assert.equal(eersteVorm(server("")), "json_object");
});

test("proxy met een Claude-model: meteen json_schema, één aanroep", async (t) => {
  const verstuurd = nepFetch(t, [goed]);
  const a = await vraagAi(server("claude-sonnet-5-5"), { systeem: "s", vraag: "v", jsonSchema: schema });
  assert.equal(a.tekst, '{"uitleg":"ok"}');
  assert.equal(verstuurd.length, 1);
  assert.equal(verstuurd[0].response_format.type, "json_schema");
});

test("proxy met het standaardmodel (leeg): json_object geweigerd, dan json_schema", async (t) => {
  const verstuurd = nepFetch(t, [weigering("response_format.type: Input should be 'json_schema'"), goed]);
  await vraagAi(server(""), { systeem: "s", vraag: "v", jsonSchema: schema });
  assert.deepEqual(verstuurd.map((b) => b.response_format?.type), ["json_object", "json_schema"]);
});

test("beide vormen geweigerd: als laatste zonder response_format", async (t) => {
  const verstuurd = nepFetch(t, [weigering("json_schema: additionalProperties niet ondersteund"), weigering("response_format.type: Input should be 'json_schema'"), goed]);
  await vraagAi(server("claude-sonnet-5-5"), { systeem: "s", vraag: "v", jsonSchema: schema });
  assert.deepEqual(verstuurd.map((b) => b.response_format?.type), ["json_schema", "json_object", undefined]);
});

test("een geweigerd schema gaat bij dat model daarna meteen zonder; bij een ander model niet", async (t) => {
  const eigen = { ...schema };
  const verstuurd = nepFetch(t, [weigering("The compiled grammar is too large. Simplify your tool schemas"), weigering("response_format.type: Input should be 'json_schema'"), goed, goed, goed]);
  await vraagAi(server("claude-haiku-5-5"), { systeem: "s", vraag: "v", jsonSchema: eigen });
  await vraagAi(server("claude-haiku-5-5"), { systeem: "s", vraag: "v", jsonSchema: eigen });
  await vraagAi(server("deepseek-chat"), { systeem: "s", vraag: "v", jsonSchema: eigen });
  assert.deepEqual(verstuurd.map((b) => b.response_format?.type), ["json_schema", "json_object", undefined, undefined, "json_object"]);
});

test("een andere fout wordt niet herhaald; zonder schema geen response_format", async (t) => {
  const verstuurd = nepFetch(t, [weigering("max_tokens te groot"), goed]);
  await assert.rejects(vraagAi(server("claude-sonnet-5-5"), { systeem: "s", vraag: "v", jsonSchema: schema }), AiFout);
  assert.equal(verstuurd.length, 1);
  await vraagAi(server("claude-sonnet-5-5"), { systeem: "s", vraag: "v" });
  assert.equal("response_format" in verstuurd[1], false);
});

const metVrij = {
  type: "object", additionalProperties: false, required: ["elementen"],
  properties: { elementen: { type: "array", items: { type: "object", additionalProperties: false, properties: { naam: { type: "string" }, eigenschappen: { type: "object", additionalProperties: { type: "string" } } } } } },
};

/** Elk object in een strikt schema moet additionalProperties: false hebben. */
function vrijeObjecten(s, pad = "") {
  if (!s || typeof s !== "object") return [];
  if (Array.isArray(s)) return s.flatMap((x, i) => vrijeObjecten(x, `${pad}[${i}]`));
  return [
    ...(s.type === "object" && s.additionalProperties !== false ? [pad || "/"] : []),
    ...Object.entries(s).flatMap(([k, v]) => vrijeObjecten(v, `${pad}/${k}`)),
  ];
}

test("naarStrikt/uitStrikt: een object met vrije sleutels wordt een lijst van paren, en terug", () => {
  const strikt = naarStrikt(metVrij);
  assert.deepEqual(vrijeObjecten(strikt), []);
  assert.equal(strikt.properties.elementen.items.properties.eigenschappen.type, "array");
  assert.deepEqual(metVrij.properties.elementen.items.properties.eigenschappen.type, "object", "het eigen schema blijft ongewijzigd");
  const antwoord = { elementen: [{ naam: "A", eigenschappen: [{ sleutel: "stereotype", waarde: "actor" }] }, { naam: "B" }] };
  assert.deepEqual(uitStrikt(metVrij, antwoord), { elementen: [{ naam: "A", eigenschappen: { stereotype: "actor" } }, { naam: "B" }] });
  // Gaf het model toch een object, dan blijft dat staan.
  assert.deepEqual(uitStrikt(metVrij, { elementen: [{ eigenschappen: { a: "b" } }] }), { elementen: [{ eigenschappen: { a: "b" } }] });
});

test("proxy met json_schema: het antwoord komt terug in de vorm van het eigen schema", async (t) => {
  const inhoud = JSON.stringify({ elementen: [{ naam: "A", eigenschappen: [{ sleutel: "k", waarde: "v" }] }] });
  const verstuurd = nepFetch(t, [{ status: 200, body: { choices: [{ message: { content: inhoud } }] } }]);
  const a = await vraagAi(server("claude-haiku-5-5"), { systeem: "s", vraag: "v", jsonSchema: metVrij });
  assert.deepEqual(JSON.parse(a.tekst), { elementen: [{ naam: "A", eigenschappen: { k: "v" } }] });
  assert.deepEqual(vrijeObjecten(verstuurd[0].response_format.json_schema.schema), []);
});

test("het schema van de assistent is na naarStrikt geschikt voor structured outputs", () => {
  const { jsonSchema } = vraagVoorOpdracht([], "maak een actor");
  assert.ok(vrijeObjecten(jsonSchema).length > 0, "het eigen schema heeft vrije eigenschappen");
  assert.deepEqual(vrijeObjecten(naarStrikt(jsonSchema)), []);
  assert.ok(aantalOptioneel(jsonSchema) > 24, "het eigen schema heeft meer optionele eigenschappen dan de dienst toestaat");
  assert.ok(aantalOptioneel(naarStrikt(jsonSchema)) <= 24, `strikt: ${aantalOptioneel(naarStrikt(jsonSchema))} optioneel`);
});

test("uitStrikt: een lege optionele tekst of lijst valt weg, een verplichte blijft", () => {
  const { jsonSchema } = vraagVoorOpdracht([], "x");
  const strikt = { uitleg: "", diagrammen: [], elementen: [{ sleutel: "a", type: "actor", naam: "Klant", diagram: "", in: "", bestaand: "", verwijstNaar: "", eigenschappen: [], velden: [] }], connectoren: [], opstelling: [], posities: [], lijnen: [], nietGedaan: [], verbanden: [], verwijderen: [] };
  assert.deepEqual(uitStrikt(jsonSchema, strikt), { uitleg: "", diagrammen: [], elementen: [{ sleutel: "a", type: "actor", naam: "Klant" }], connectoren: [] });
});
