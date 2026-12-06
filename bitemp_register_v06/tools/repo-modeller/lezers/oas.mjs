// oas.mjs — OpenAPI-documenten in de repo: de API, haar operaties en schema's als feiten.
// Het geparste document blijft bewaard voor de bouwer (die de bestaande oas31-adapter gebruikt).
import YAML from "yaml";
import { slug } from "../lib/feiten.mjs";

const KANDIDAAT = /(^|\/)[^/]*(openapi|swagger|oas)[^/]*\.(ya?ml|json)$/i;
const METHODEN = ["get", "put", "post", "delete", "patch", "head", "options"];
const regelVan = (tekst, re) => { const i = tekst.search(re); return i < 0 ? undefined : tekst.slice(0, i).split("\n").length; };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** @returns {{bestand, sleutel, doc}[]} de documenten, voor de bouwer */
export function leesOas(repo, feiten) {
  const documenten = [];
  for (const bestand of repo.bestanden.filter((p) => KANDIDAAT.test(p) && !/(^|\/)(tests?|fixtures|cassettes|vcr_cassettes)\//.test(p))) {
    const tekst = repo.lees(bestand);
    if (!tekst) { feiten.meld("oas", "Te groot of niet leesbaar; overgeslagen.", { bestand }); continue; }
    let doc;
    try { doc = bestand.endsWith(".json") ? JSON.parse(tekst) : YAML.parse(tekst); } catch (e) { feiten.meld("oas", `Niet te parsen: ${String(e.message).split("\n")[0]}`, { bestand }); continue; }
    if (!doc || typeof doc !== "object" || !(doc.openapi || doc.swagger) || !doc.paths) continue;
    const titel = doc.info?.title || bestand;
    const sleutel = slug(titel);
    const apiId = feiten.knoop("api", sleutel, {
      naam: titel, versie: doc.info?.version || "", oasVersie: String(doc.openapi || doc.swagger),
      servers: (doc.servers || []).map((s) => s.url), beveiliging: Object.keys(doc.components?.securitySchemes || {}),
      tags: (doc.tags || []).map((t) => t.name),
    }, { bestand, regel: 1 });
    for (const [pad, item] of Object.entries(doc.paths || {})) {
      for (const methode of METHODEN.filter((m) => item?.[m])) {
        const op = item[methode];
        const id = feiten.knoop("operatie", `${sleutel}/${methode.toUpperCase()} ${pad}`, {
          api: sleutel, methode: methode.toUpperCase(), pad, operationId: op.operationId || "", samenvatting: op.summary || "",
          tags: op.tags || [], beveiligd: (op.security ?? doc.security ?? []).length > 0,
        }, { bestand, regel: regelVan(tekst, new RegExp(`^\\s*${esc(pad)}:`, "m")) });
        feiten.verband("biedt", apiId, id);
      }
    }
    for (const [naam, schema] of Object.entries(doc.components?.schemas || {})) {
      const id = feiten.knoop("schema", `${sleutel}/${naam}`, {
        api: sleutel, naam, aard: schema.enum ? "enum" : schema.type || "object",
        velden: Object.keys(schema.properties || {}), verplicht: schema.required || [],
      }, { bestand, regel: regelVan(tekst, new RegExp(`^\\s{4}${esc(naam)}:`, "m")) });
      feiten.verband("beschrijft", apiId, id);
    }
    documenten.push({ bestand, sleutel, titel, doc });
  }
  if (!documenten.length) feiten.meld("oas", "Geen OpenAPI-document gevonden.");
  return documenten;
}
