/**
 * Exportstap "Inrichtingsartefacten" in het transformatiepaneel
 * (docs/TRANSFORMATIES.md §11.10): de artefacten van een e-dienst voor het
 * inrichting-register op Fundament, als zip. Vervangt de CLI
 * (scripts/maak_inrichtingsartefact.mjs) voor wie in de Studio werkt.
 *
 * Invoer:
 *   - model: het canonieke model in de bron-map (diagram05 → V3), of een
 *     gekozen V3-bestand (wint). Komt het model uit de map, dan gaat het
 *     profiel met zijn diagrammen mee als bron `logisch-model` (§11.14);
 *   - e-dienstmodel: een gekozen JSON-bestand (nog geen modeltaal, stap c);
 *   - referentielijsten: gekozen bestanden, anders het register, anders de
 *     eersteVulling in de e-dienst;
 *   - register-URL + token: optioneel; dan per artefact nieuw/gewijzigd/ongewijzigd.
 *
 * Registreren doet het script van FUNDAMENT met de zip; schrijven vanuit de
 * browser wacht op een token/service-account en CORS bij BACKEND.
 */
import { registreerTransformatie } from "./transformatieRegistry.js";
import { collectMapModel } from "./transformaties.js";
import { exporteerV3 } from "../../diagramprofielen/canoniek-uml/serialisatie.js";
import { getProfieltype } from "../profieltypeRegistry";
import { voerInrichtingsExportUit } from "../../transformatie/inrichtingsExport.js";
import { fdsUitProfiel } from "../../transformatie/fdFormulier.js";
import { formulierModelNaarLayout } from "../../diagramprofielen/formulier/adapter.js";
import { losInvoegingenOp } from "../../shared/formulierInvoegen.js";
import { maakZip } from "../../transformatie/sjabloon/zip.js";
import { bewaar } from "../bewaarBestand.js";

const CANONIEK = "diagram05";
export const STANDAARD_REGISTER = "https://omnium.fundament.common-ground-lab.nl";

async function sha256Hex(tekst) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tekst));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function leesJson(bestand, wat) {
  try {
    return JSON.parse(bestand.tekst);
  } catch (e) {
    throw new Error(`${wat} (${bestand.naam}) is geen geldige JSON: ${e.message}`);
  }
}

/** Het canonieke model van de map als V3 (alleen wat in de map staat). */
function mapAlsV3(mapId) {
  const deel = collectMapModel(mapId)[CANONIEK];
  if (!deel || !Object.keys(deel.elements || {}).length) return null;
  const st = getProfieltype(CANONIEK)?.useStore.getState();
  return exporteerV3({ ...st, elements: deel.elements, diagrams: deel.diagrams }).v3;
}

/** GET op het register; met token als Bearer, anders met de sessiecookie. */
export function registerLezer(basis, token) {
  const wortel = String(basis || "").replace(/\/+$/, "");
  return async (pad) => {
    const res = await fetch(`${wortel}/${pad}`, {
      headers: token ? { Authorization: `Bearer ${token}`, Accept: "application/json" } : { Accept: "application/json" },
      credentials: token ? "omit" : "include",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} op ${pad}`);
    return res.json();
  };
}

const veilig = (s) => String(s || "edienst").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

registreerTransformatie({
  id: "export-inrichtingsartefacten",
  label: "Inrichtingsartefacten (e-dienst → register op Fundament)",
  richting: "export",
  profielTypes: "*",
  toelichting:
    "Objecttype, formulier, zaaktype en dossierdelen van een e-dienst, als zip voor het inrichting-register. " +
    "Model uit deze map (canoniek) of een V3-bestand; met een register-URL zie je per artefact nieuw/gewijzigd/ongewijzigd.",
  opties: [
    { key: "edienst", label: "e-dienstmodel (JSON)", datatype: "bestand", accept: ".json", verplicht: true },
    { key: "model", label: "V3-model als invoer (leeg = canoniek model uit de map)", datatype: "bestand", accept: ".json" },
    { key: "referentielijsten", label: "referentielijsten (naam bevat de lijstnaam)", datatype: "bestanden", accept: ".json" },
    // BPMN-artefacten (§11.11) komen uit een BPMN-model; het artefact noemt het bestand in bron.model.
    { key: "bpmn", label: "BPMN- en DMN-modellen (bestandsnaam = bron.model; project:<profiel> komt uit het project)", datatype: "bestanden", accept: ".json" },
    { key: "peiltijdstip", label: "peiltijdstip (leeg = nu)", datatype: "string" },
    { key: "vergelijk", label: "vergelijk met het inrichting-register", datatype: "boolean", default: false },
    { key: "register", label: "register-URL", datatype: "string", default: STANDAARD_REGISTER },
    { key: "token", label: "token (leeg = sessie)", datatype: "wachtwoord" },
  ],
  run: async ({ bronMap, opties = {} }) => {
    if (!opties.edienst) throw new Error("Kies een e-dienstmodel (JSON).");
    const edienst = leesJson(opties.edienst, "Het e-dienstmodel");
    const modelBestand = opties.model ? leesJson(opties.model, "Het V3-model") : mapAlsV3(bronMap);
    if (!modelBestand) throw new Error("Geen canoniek model in deze map; kies een V3-bestand.");
    const referentieBestanden = (opties.referentielijsten || []).map((b) => ({ naam: b.naam, inhoud: leesJson(b, "Referentielijst") }));
    const bpmnModellen = Object.fromEntries((opties.bpmn || []).map((b) => [b.naam, leesJson(b, "BPMN-model")]));
    // Processen uit het project zelf (Mark 08-11): bron.model "project:<profiel>" komt uit
    // de geladen store van dat profiel, tenzij een gekozen bestand die naam heeft.
    for (const a of edienst.artefacten || []) {
      const naam = a.bron?.model;
      const m = /^project:(.+)$/.exec(naam || "");
      if (!m || bpmnModellen[naam]) continue;
      const st = getProfieltype(m[1])?.useStore.getState();
      if (st?.elements) bpmnModellen[naam] = { model_naam: `Studio-project, profiel ${m[1]}`, model: { elements: st.elements, diagrams: st.diagrams || {} } };
    }
    // Formulieren uit het project (Mark 10-11, TRANSFORMATIES §11.19): de FD's in het Studio-profiel formulierdiagram (diagramtype formulier).
    let formulierDefinities = null;
    if ((edienst.artefacten || []).some((a) => a.formulierDefinitie)) {
      const st = getProfieltype("formulierdiagram")?.useStore.getState();
      formulierDefinities = st?.elements ? fdsUitProfiel(st, formulierModelNaarLayout) : {};
      // Sjablonen (invoegen) bij het lezen oplossen, met dezelfde regels als renderer en CLI.
      const zoek = (code) => formulierDefinities[code]?.layout || null;
      for (const [code, fd] of Object.entries(formulierDefinities)) formulierDefinities[code] = { ...fd, layout: losInvoegingenOp(fd.layout, zoek, { code }) };
    }
    const peiltijdstip = String(opties.peiltijdstip || "").trim() || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const haalJson = opties.vergelijk ? registerLezer(opties.register || STANDAARD_REGISTER, String(opties.token || "").trim()) : null;
    const { datatypes } = (await import("../../transformatie/gegevenstypen.snapshot.json")).default;

    // Model uit de map en uit het V3-bestand geven dezelfde payloads sinds de
    // V3.1-veldsleutels de omzetting overleven (BACKLOG §39; e2e 37 bewaakt dit).
    // Bron logisch-model: het canonieke profiel van de map, met de diagrammen; bij een gekozen V3-bestand komt hij uit V3.
    const canoniekDeel = opties.model ? null : collectMapModel(bronMap)[CANONIEK] || null;
    const uit = await voerInrichtingsExportUit({ edienst, modelBestand, datatypen: datatypes, referentieBestanden, bpmnModellen, canoniekDeel, formulierDefinities, peiltijdstip, haalJson, sha256Hex });
    const e = edienst.edienst || {};
    bewaar(`inrichting-${veilig(e.naam)}-${e.versienummer || "0"}.zip`, maakZip(uit.bestanden), "application/zip");

    return {
      status: uit.diagnostics.some((d) => d.severity === "error" || d.severity === "warning") ? "warning" : "success",
      summary: uit.summary,
      diagnostics: uit.diagnostics,
      rapport: {
        kolommen: ["soort", "identifier", "payloadHash", "register"],
        rijen: uit.rijen.map((r) => [
          r.soort,
          r.identifier,
          r.artefact ? `${r.artefact.artefactInhoud.payloadHash.slice(0, 12)}…` : "—",
          r.fout ? "fout" : r.status || (uit.registerGelezen ? "—" : "niet vergeleken"),
        ]),
      },
    };
  },
});

// Het canonieke model van de map als V3-bestand (Mark 30-11). Dat bestand kan daarna weer als
// "V3-model als invoer" in de inrichtingsexport, of in de CLI (scripts/maak_inrichtingsartefact.mjs).
registreerTransformatie({
  id: "export-map-v3",
  label: "Map → V3-bestand (canoniek model)",
  richting: "export",
  profielTypes: [CANONIEK],
  toelichting: "Het canonieke model in deze map als V3-JSON, zoals de backend en de inrichtingsexport het lezen.",
  run: async ({ bronMap, mapNaam }) => {
    const v3 = mapAlsV3(bronMap);
    if (!v3) throw new Error("Geen canoniek model in deze map.");
    const entiteiten = (v3.model?.entiteiten || v3.entiteiten || []).length;
    bewaar(`${veilig(mapNaam || "model")}-v3.json`, JSON.stringify(v3, null, 2), "application/json");
    return { status: "success", summary: `${entiteiten} entiteiten als V3.` };
  },
});
