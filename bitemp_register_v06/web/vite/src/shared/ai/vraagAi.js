/**
 * vraagAi.js — één vraag aan de AI-dienst van het actieve profiel (aiProfielen.js), één
 * antwoord terug als tekst. Niet streamend: voor korte teksten in een formulierveld.
 *
 *  - Claude: de officiële SDK (@anthropic-ai/sdk), rechtstreeks vanuit de browser met de eigen
 *    sleutel van de gebruiker (dangerouslyAllowBrowser: de sleutel is van de gebruiker zelf en
 *    blijft in diens browser). Pas geladen als hij nodig is (dynamic import). Met
 *    `fallbacks: "default"`: weigert het model een verzoek, dan probeert de API het zelf opnieuw
 *    met een ander model.
 *  - DeepSeek en de Omnium-proxy: OpenAI-compatibel (chat/completions).
 *
 * Fouten worden Nederlandse meldingen (AiFout), zodat het paneel ze direct kan tonen.
 */
import { endpointVoor } from "./aiProfielen.js";

export class AiFout extends Error {}

/** Modellen waarvoor we de server-side fallback bij een weigering aanzetten. */
const MET_FALLBACK = new Set(["claude-opus-5", "claude-fable-5-1"]);

/** Eerdere beurten ({ role: "user" | "assistant", content }) voor bijsturen in een gesprek. */
const beurten = (geschiedenis) => (Array.isArray(geschiedenis) ? geschiedenis.filter((b) => b && (b.role === "user" || b.role === "assistant") && b.content) : []);

/**
 * Structured outputs (Claude, en `json_schema` met `strict` via de OpenAI-laag) stellen eisen aan
 * het schema; wat niet past geeft een 400 op het hele verzoek. `naarStrikt` schrijft ons eigen
 * schema om, `uitStrikt` zet het antwoord terug in de vorm van het eigen schema, zodat de
 * aanroeper er niets van merkt:
 *  - een object met vrije sleutels (`additionalProperties: { … }`) mag niet: het wordt een lijst
 *    van { sleutel, waarde };
 *  - hooguit 24 optionele eigenschappen in het hele schema: een optionele lijst of tekst (zonder
 *    enum) wordt verplicht, met "leeg" als "niet van toepassing"; een lege waarde valt op de
 *    terugweg weer weg.
 */
const isVrijObject = (s) => s && s.type === "object" && !s.properties && s.additionalProperties && typeof s.additionalProperties === "object";
/** Optionele eigenschap die verplicht kan worden omdat "leeg" hetzelfde zegt als "ontbreekt". */
const leegbaar = (s) => !!s && (s.type === "array" || isVrijObject(s) || (s.type === "string" && !s.enum));
const isLeeg = (w) => w === "" || (Array.isArray(w) && w.length === 0) || (!!w && typeof w === "object" && !Array.isArray(w) && Object.keys(w).length === 0);
const metLeeg = (s) => ({ ...s, description: [s.description, "leeg = niet van toepassing"].filter(Boolean).join("; ") });

export function naarStrikt(s) {
  if (Array.isArray(s)) return s.map(naarStrikt);
  if (!s || typeof s !== "object") return s;
  if (isVrijObject(s)) {
    return {
      type: "array",
      description: [s.description, "lijst van paren: sleutel en waarde"].filter(Boolean).join("; "),
      items: { type: "object", additionalProperties: false, required: ["sleutel", "waarde"], properties: { sleutel: { type: "string" }, waarde: naarStrikt(s.additionalProperties) } },
    };
  }
  const uit = { ...s };
  if (s.properties) {
    const verplicht = new Set(s.required || []);
    uit.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, !verplicht.has(k) && leegbaar(v) ? metLeeg(naarStrikt(v)) : naarStrikt(v)]));
    uit.required = Object.keys(s.properties).filter((k) => verplicht.has(k) || leegbaar(s.properties[k]));
  }
  if (s.items) uit.items = naarStrikt(s.items);
  if (s.anyOf) uit.anyOf = s.anyOf.map(naarStrikt);
  return uit;
}

export function uitStrikt(s, w) {
  if (!s || typeof s !== "object" || w == null) return w;
  if (isVrijObject(s)) {
    if (!Array.isArray(w)) return w; // het model gaf toch een object
    return Object.fromEntries(w.filter((p) => p && typeof p === "object" && p.sleutel != null).map((p) => [String(p.sleutel), uitStrikt(s.additionalProperties, p.waarde)]));
  }
  if (s.properties && typeof w === "object" && !Array.isArray(w)) {
    const verplicht = new Set(s.required || []);
    return Object.fromEntries(Object.entries(w)
      .map(([k, v]) => [k, uitStrikt(s.properties[k], v)])
      .filter(([k, v]) => !(isLeeg(v) && !verplicht.has(k) && leegbaar(s.properties[k]))));
  }
  if (s.items && Array.isArray(w)) return w.map((v) => uitStrikt(s.items, v));
  return w;
}

/** Aantal optionele eigenschappen in een schema (de dienst staat er hooguit 24 toe). */
export function aantalOptioneel(s) {
  if (!s || typeof s !== "object") return 0;
  if (Array.isArray(s)) return s.reduce((n, x) => n + aantalOptioneel(x), 0);
  const eigen = s.properties ? Object.keys(s.properties).filter((k) => !(s.required || []).includes(k)).length : 0;
  return eigen + Object.values(s).reduce((n, v) => n + aantalOptioneel(v), 0);
}

/**
 * Schema's die een model geweigerd heeft (bv. "The compiled grammar is too large": het plan-schema
 * van de assistent, gemeten 08-12-2026). Die gaan de rest van de sessie meteen zonder schema, zodat
 * niet elke vraag eerst een geweigerde aanroep kost.
 */
const geweigerd = new Map(); // model → WeakSet van schema's
const isGeweigerd = (model, schema) => !!schema && !!geweigerd.get(model || "")?.has(schema);
const onthoudWeigering = (model, schema) => { const m = model || ""; if (!geweigerd.has(m)) geweigerd.set(m, new WeakSet()); geweigerd.get(m).add(schema); };

/** Het antwoord (JSON-tekst volgens het strikte schema) terug naar de vorm van het eigen schema. */
function tekstUitStrikt(jsonSchema, tekst) {
  try { return JSON.stringify(uitStrikt(jsonSchema, JSON.parse(tekst))); } catch { return tekst; }
}

async function vraagClaude(profiel, { systeem, vraag, signal, jsonSchema, effort = "low", geschiedenis }) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: profiel.sleutel, dangerouslyAllowBrowser: true, maxRetries: 1 });
  const params = {
    model: profiel.model || "claude-opus-5",
    max_tokens: jsonSchema ? 8000 : 4000,
    system: systeem,
    messages: [...beurten(geschiedenis), { role: "user", content: vraag }],
    // Korte herschrijftaak: effort "low". Met een schema: structured outputs (gegarandeerd geldige JSON).
    output_config: { effort, ...(jsonSchema && !isGeweigerd(profiel.model, jsonSchema) ? { format: { type: "json_schema", schema: naarStrikt(jsonSchema) } } : {}) },
  };
  const stuur = (p) => (MET_FALLBACK.has(p.model)
    ? client.beta.messages.create({ ...p, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal })
    : client.messages.create(p, { signal }));
  let antwoord;
  try {
    try {
      antwoord = await stuur(params);
    } catch (e) {
      // Weigert de dienst het schema (te veel optionele of samengestelde eigenschappen, of een
      // vorm die structured outputs niet kent), dan één keer zonder: de systeemtekst vraagt zelf
      // al om JSON en de aanroeper leest die ook uit tekst eromheen.
      if (!(jsonSchema && e instanceof Anthropic.BadRequestError && /output_config\.format|schema/i.test(String(e.message)))) throw e;
      onthoudWeigering(profiel.model, jsonSchema);
      antwoord = await stuur({ ...params, output_config: { effort } });
    }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiFout("De Anthropic-sleutel is ongeldig. Controleer hem bij de AI-instellingen.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiFout("Deze sleutel mag dit model niet gebruiken.");
    if (e instanceof Anthropic.RateLimitError) throw new AiFout("Te veel verzoeken bij Anthropic; probeer het over een minuut opnieuw.");
    if (e instanceof Anthropic.BadRequestError) throw new AiFout(`Claude weigerde het verzoek: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new AiFout("Geen verbinding met Anthropic.");
    if (e instanceof Anthropic.APIError) throw new AiFout(e.status === 529 ? "Claude is even overbelast; probeer het zo opnieuw." : `Fout bij Anthropic (${e.status}).`);
    throw e;
  }
  if (antwoord.stop_reason === "refusal") throw new AiFout("Claude wil hier niet aan meewerken.");
  const tekst = antwoord.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!tekst) throw new AiFout("Leeg antwoord van Claude.");
  return { tekst: jsonSchema ? tekstUitStrikt(jsonSchema, tekst) : tekst, model: antwoord.model };
}

/** Diensten waarvan we weten dat ze response_format ondersteunen. */
const JSON_MODUS = new Set(["deepseek", "alibaba", "server"]);

/**
 * De twee vormen van response_format bij OpenAI-compatibele diensten. Ze sluiten elkaar per dienst
 * uit: DeepSeek en Alibaba kennen alleen `json_object` (geldige JSON, het schema staat in de
 * systeemtekst), de OpenAI-laag van Anthropic alleen `json_schema` met `strict: true` (en geeft een
 * 400 op `json_object`).
 */
export function antwoordVorm(soort, jsonSchema) {
  return soort === "json_schema"
    ? { type: "json_schema", json_schema: { name: "antwoord", strict: true, schema: naarStrikt(jsonSchema) } }
    : { type: "json_object" };
}

/**
 * Welke vorm we eerst proberen. Achter de Omnium-proxy kan elk model zitten; een Claude-model
 * herkennen we aan de naam. Bij een leeg model (het standaardmodel van de server) weten we het
 * niet: dan volgt uit de foutmelding van de dienst de andere vorm (zie vraagOpenAI).
 */
export function eersteVorm(profiel) {
  return /^claude/i.test(String(profiel?.model || "").trim()) ? "json_schema" : "json_object";
}

async function vraagOpenAI(profiel, { systeem, vraag, signal, baseUrl, jsonSchema, geschiedenis }) {
  const metVorm = !!jsonSchema && JSON_MODUS.has(profiel.id);
  const stuur = async (vorm) => {
    try {
      return await fetch(endpointVoor(profiel, baseUrl), {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${profiel.sleutel}` },
        body: JSON.stringify({
          model: profiel.model,
          messages: [{ role: "system", content: systeem }, ...beurten(geschiedenis), { role: "user", content: vraag }],
          ...(vorm ? { response_format: antwoordVorm(vorm, jsonSchema) } : {}),
        }),
      });
    } catch (e) {
      if (e?.name === "AbortError") throw e;
      // Een netwerkfout zonder status is vaak CORS: de dienst staat geen aanroepen vanuit de browser toe.
      throw new AiFout(profiel.id === "server"
        ? "De AI-proxy van deze server is niet bereikbaar."
        : "De AI-dienst is niet bereikbaar vanuit de browser. Klopt het endpoint? Staat de dienst geen browseraanroepen toe (CORS), zet hem dan achter de Omnium-proxy (AI_UPSTREAM_URL) en gebruik een toegangscode.");
    }
  };
  // Weigert de dienst deze vorm van response_format (400), dan de andere vorm, en als laatste
  // zonder: de systeemtekst vraagt zelf al om JSON. De proxy telt alleen geslaagde aanroepen, dus
  // een geweigerde poging kost geen quotum.
  const eerste = metVorm && !isGeweigerd(profiel.model, jsonSchema) ? eersteVorm(profiel) : null;
  const pogingen = eerste ? [eerste, eerste === "json_schema" ? "json_object" : "json_schema", null] : [null];
  let res, d, gebruikt = null;
  for (const vorm of pogingen) {
    gebruikt = vorm;
    res = await stuur(vorm);
    d = await res.json().catch(() => ({}));
    if (!(vorm && res.status === 400 && /response_format|json_schema|json_object|schema/i.test(String(d?.error?.message || "")))) break;
  }
  if (eerste && gebruikt === null && res.ok) onthoudWeigering(profiel.model, jsonSchema);
  if (!res.ok) {
    const bericht = d?.error?.message || `status ${res.status}`;
    if (res.status === 401) throw new AiFout(profiel.id === "server" ? `Toegangscode: ${bericht}` : "De sleutel is ongeldig.");
    if (res.status === 429) throw new AiFout(bericht);
    throw new AiFout(`Fout bij de AI-dienst: ${bericht}`);
  }
  const tekst = String(d?.choices?.[0]?.message?.content || "").trim();
  if (!tekst) throw new AiFout("Leeg antwoord van de AI-dienst.");
  return { tekst: gebruikt === "json_schema" ? tekstUitStrikt(jsonSchema, tekst) : tekst, model: d.model || profiel.model };
}

/**
 * @param {object} opties  systeem, vraag, signal, baseUrl; jsonSchema (optioneel: antwoord als JSON
 *   volgens dit schema — Claude via structured outputs, anders JSON-modus); effort (Claude).
 * @returns {Promise<{ tekst: string, model: string }>}
 */
export function vraagAi(profiel, { systeem, vraag, signal, baseUrl = "", jsonSchema = null, effort, geschiedenis = [] }) {
  if (!profiel) return Promise.reject(new AiFout("Er is nog geen AI ingesteld."));
  return profiel.provider === "anthropic"
    ? vraagClaude(profiel, { systeem, vraag, signal, jsonSchema, geschiedenis, ...(effort ? { effort } : {}) })
    : vraagOpenAI(profiel, { systeem, vraag, signal, baseUrl, jsonSchema, geschiedenis });
}

/**
 * De modellen die de dienst zelf aanbiedt, zodat je een submodel kiest zonder namen te raden.
 * Claude: models.list() (SDK, pagineert vanzelf). OpenAI-compatibel: GET …/models naast het
 * chat/completions-endpoint. De Omnium-proxy geeft de modellen die de eigenaar heeft opgegeven en
 * die deze toegangscode mag gebruiken, in de volgorde van de server; het eerste is het standaardmodel.
 * @returns {Promise<Array<{ id: string, naam: string }>>}
 */
export async function haalModellen(profiel, { baseUrl = "", signal } = {}) {
  if (!profiel || !String(profiel.sleutel || "").trim()) throw new AiFout("Vul eerst een sleutel in.");
  if (profiel.provider === "anthropic") {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: profiel.sleutel, dangerouslyAllowBrowser: true, maxRetries: 1 });
    const uit = [];
    try {
      for await (const m of client.models.list({}, { signal })) uit.push({ id: m.id, naam: m.display_name || m.id });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new AiFout("De Anthropic-sleutel is ongeldig.");
      throw new AiFout(`Modellen ophalen bij Anthropic mislukt: ${e?.message || e}`);
    }
    return uit;
  }
  const url = endpointVoor(profiel, baseUrl).replace(/\/chat\/completions\/?$/, "/models");
  let res;
  try {
    res = await fetch(url, { signal, headers: { Authorization: `Bearer ${profiel.sleutel}` } });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new AiFout(profiel.id === "server" ? "De AI-proxy van deze server is niet bereikbaar." : "De modellenlijst is niet bereikbaar vanuit de browser.");
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiFout(res.status === 401 ? (profiel.id === "server" ? `Toegangscode: ${d?.error?.message || "ongeldig"}` : "De sleutel is ongeldig.") : `Modellen ophalen mislukt: ${d?.error?.message || res.status}`);
  const lijst = (Array.isArray(d?.data) ? d.data : []).map((m) => ({ id: String(m.id), naam: String(m.id) }));
  if (profiel.id !== "server") return lijst.sort((a, b) => a.id.localeCompare(b.id));
  return lijst.map((m) => ({ id: m.id, naam: [m.id === d.standaard ? "standaard" : "", (d.data.find((x) => String(x.id) === m.id) || {}).owned_by || ""].filter(Boolean).join(", ") || m.id }));
}
