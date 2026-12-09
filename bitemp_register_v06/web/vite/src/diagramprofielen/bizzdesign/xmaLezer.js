// @ts-check
/**
 * xmaLezer — leest een Bizzdesign Enterprise Studio-modelpakket (.xma, of .xmam met de
 * metamodellen erbij) tot een eenvoudige boom van het modelpakket.
 *
 * Opbouw van het bestand (uitgezocht op een echt pakket, zie docs/BIZZDESIGN.md):
 *
 *   MM_Document
 *   └─ MM_StorageUnit
 *      ├─ builtins:MM_MetaModel …            (alleen .xmam; hier overgeslagen)
 *      ├─ builtins:MM_ConfigurationAssets     (symbolen; overgeslagen)
 *      └─ MM_ModelPackage:MM_ModelPackage
 *         ├─ nm                               (naam van het pakket)
 *         ├─ MM_ModelPackage:MM_Folders       (mappen, genest)
 *         │  └─ MM_Folder ─ nm, MM_Folders, MM_Models
 *         ├─ MM_ModelPackage:MM_Models
 *         │  └─ <taal>:<taal>MM_Model         (UML:UMLMM_Model, ArchiMate:ArchiMateMM_Model, …)
 *         │     └─ MM_ModelPackage:MM_Modules
 *         │        ├─ MM_Module nm="SemanticModule"   (elementen, relaties, views)
 *         │        └─ MM_Module nm="GraphicalModule"  (één per view: de tekening)
 *         └─ MM_ModelPackage:MM_Users         (accounts; overgeslagen — persoonsgegevens)
 *
 * Een pakket is groot (het voorbeeld: 218 MB, 600.000 objecten), en het meeste is BPMN. Daarom
 * leest de lezer de inhoud (`MM_Modules`) alleen van de modellen die `wilModel` wil; van de
 * andere blijven naam, taal en map over, zodat de gebruiker kan kiezen.
 *
 * Pure functie op tekst-stukken: werkt in de browser (File.stream) en in node (fs).
 */
import { maakXmlStroom } from "./xmlStroom.js";

/**
 * @typedef {Object} XmaKnoop
 * @property {string} naam       elementnaam zoals in het bestand, met voorvoegsel (`UML:UML_Class`)
 * @property {Record<string,string>} a  attributen
 * @property {XmaKnoop[]} k      kinderen
 * @property {string} [t]        tekst (alleen bij bladeren met tekst)
 */

/**
 * @typedef {Object} XmaModel
 * @property {string} id
 * @property {string} taal       het voorvoegsel van het model: "UML", "ArchiMate", "BPMN", …
 * @property {string} naam
 * @property {string[]} pad      namen van de mappen waarin het model staat
 * @property {boolean} gelezen   is de inhoud (modules) gelezen?
 * @property {XmaKnoop} knoop
 */

/** Alles onder deze elementen wordt nooit gelezen. */
const NOOIT = new Set(["builtins:MM_MetaModel", "builtins:MM_ConfigurationAssets", "MM_ModelPackage:MM_Users"]);

const isModel = (naam) => /:\w*MM_Model$/.test(naam);

/** Lokale naam zonder voorvoegsel. */
export const lokaal = (naam) => naam.slice(naam.indexOf(":") + 1);

/** Eerste kind met deze naam (met of zonder voorvoegsel opgegeven). */
export function kind(knoop, naam) {
  if (!knoop) return null;
  const metVoorvoegsel = naam.includes(":");
  return knoop.k.find((c) => (metVoorvoegsel ? c.naam === naam : lokaal(c.naam) === naam)) || null;
}

/** Alle kinderen met deze (lokale) naam. */
export function kinderen(knoop, naam) {
  if (!knoop) return [];
  return knoop.k.filter((c) => lokaal(c.naam) === naam);
}

/**
 * De eigenschappen van een object: `MM_ProfileValues` met `MM_Value` (naam → tekst) en
 * `MM_Struct` (naam → eigenschappen, bv. `fromProperty`). Het type en de taal van een waarde
 * staan in `typen`.
 * @returns {{waarden: Record<string, any>, typen: Record<string, string>}}
 */
export function eigenschappen(knoop) {
  /** @type {Record<string, any>} */
  const waarden = {};
  /** @type {Record<string, string>} */
  const typen = {};
  const pv = kind(knoop, "MM_ProfileValues");
  for (const c of pv?.k || []) {
    const sleutel = c.a.name;
    if (!sleutel) continue;
    if (c.naam === "MM_Value") {
      waarden[sleutel] = c.t ?? "";
      if (c.a.type) typen[sleutel] = c.a.type;
    } else if (c.naam === "MM_Struct") {
      waarden[sleutel] = eigenschappen({ naam: "", a: {}, k: [{ naam: "MM_ProfileValues", a: {}, k: c.k }] }).waarden;
      if (c.a.type) typen[sleutel] = c.a.type;
    }
  }
  return { waarden, typen };
}

/** Naam van een object: `nm` in de eigenschappen, of het kind-element `<nm>` (mappen, pakket). */
export function naamVan(knoop) {
  const pv = kind(knoop, "MM_ProfileValues");
  const waarde = pv?.k.find((c) => c.naam === "MM_Value" && c.a.name === "nm");
  if (waarde) return waarde.t ?? "";
  return kind(knoop, "nm")?.t ?? "";
}

/**
 * `<Any name="taggedValues"><Structure>…` → platte sleutel/waarde (alleen de eenvoudige typen).
 * @returns {Record<string, any>}
 */
export function labels(knoop) {
  const any = knoop?.k.find((c) => c.naam === "Any" && c.a.name === "taggedValues");
  const structuur = any ? kind(any, "Structure") : null;
  /** @type {Record<string, any>} */
  const uit = {};
  for (const c of structuur?.k || []) {
    if (!c.a.name) continue;
    if (c.naam === "Boolean") uit[c.a.name] = c.a.value === "true";
    else if (c.naam === "Long" || c.naam === "Real") uit[c.a.name] = Number(c.a.value);
    else if (c.naam === "String") uit[c.a.name] = c.a.value ?? c.t ?? "";
  }
  return uit;
}

/**
 * Stromende lezer. Voer het bestand in stukken en vraag daarna het resultaat.
 * @param {{wilModel?: (model: {taal: string}) => boolean}} [opties]
 *   `wilModel` beslist op de taal of de inhoud van een model gelezen wordt (standaard alles).
 */
export function maakXmaLezer({ wilModel = () => true } = {}) {
  /** @type {XmaKnoop} */
  const wortel = { naam: "#wortel", a: {}, k: [] };
  /** @type {XmaKnoop[]} */
  const stapel = [wortel];
  let formaat = null;

  const stroom = maakXmlStroom({
    open(naam, attributen) {
      if (NOOIT.has(naam)) return false;
      const ouder = stapel[stapel.length - 1];
      if (naam === "MM_Document") formaat = { versie: attributen.version || "", metMetamodellen: attributen.includeMetaModels === "true" };
      // De inhoud van een model dat niet gevraagd is: overslaan (naam en taal blijven).
      if (naam === "MM_ModelPackage:MM_Modules" && isModel(ouder.naam) && !wilModel({ taal: ouder.naam.split(":")[0] })) {
        ouder.a["#overgeslagen"] = "ja";
        return false;
      }
      /** @type {XmaKnoop} */
      const knoop = { naam, a: attributen, k: [] };
      ouder.k.push(knoop);
      stapel.push(knoop);
      return true;
    },
    sluit() {
      stapel.pop();
    },
    tekst(tekst) {
      const knoop = stapel[stapel.length - 1];
      // Opmaak-wit tussen elementen telt niet; tekst in een blad wel (ook als hij in delen komt).
      if (knoop.k.length || (knoop.t === undefined && !tekst.trim())) return;
      knoop.t = (knoop.t ?? "") + tekst;
    },
  });

  return {
    voer: stroom.voer,
    /** @returns {{naam: string, formaat: {versie:string, metMetamodellen:boolean}|null, modellen: XmaModel[], pakket: XmaKnoop|null}} */
    resultaat() {
      stroom.klaar();
      const document = kind(wortel, "MM_Document");
      const pakket = kind(kind(document, "MM_StorageUnit"), "MM_ModelPackage:MM_ModelPackage");
      /** @type {XmaModel[]} */
      const modellen = [];
      const loop = (houder, pad) => {
        for (const m of kind(houder, "MM_Models")?.k || []) {
          if (!isModel(m.naam)) continue;
          modellen.push({
            id: m.a.id,
            taal: m.naam.split(":")[0],
            naam: naamVan(m),
            pad,
            gelezen: m.a["#overgeslagen"] !== "ja",
            knoop: m,
          });
        }
        for (const map of kinderen(kind(houder, "MM_Folders"), "MM_Folder")) loop(map, [...pad, naamVan(map)]);
      };
      if (pakket) loop(pakket, []);
      return { naam: pakket ? naamVan(pakket) : "", formaat, modellen, pakket };
    },
  };
}

/**
 * Hele tekst in één keer (tests, kleine bestanden).
 * @param {string} tekst
 * @param {Parameters<typeof maakXmaLezer>[0]} [opties]
 */
export function leesXma(tekst, opties) {
  const lezer = maakXmaLezer(opties);
  lezer.voer(tekst);
  return lezer.resultaat();
}

/** Is dit een Bizzdesign-modelpakket (op naam of op het begin van het bestand)? */
export function isXmaBestand(bytes, bestandsnaam = "") {
  if (/\.xmam?$/i.test(bestandsnaam)) return true;
  const kop = new TextDecoder().decode(new Uint8Array(bytes).subarray(0, 400));
  return kop.includes("<MM_Document");
}
