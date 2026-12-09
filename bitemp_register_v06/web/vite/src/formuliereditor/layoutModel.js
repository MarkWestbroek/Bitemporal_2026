/**
 * layoutModel — pure helpers voor de FormulierDefinitie-layout (het `layout_json`).
 *
 * De layout is een boom van elementen; de runtime-renderer is
 * components/editor/CustomFormulierRenderer.jsx. Dit model is de *editor*-kant:
 * bewerken, valideren, (de)serialiseren.
 *
 * Elementtypes:
 *   - formulier   → root container            { type, elementen[] }
 *   - groep       → sectie met heading        { type, label?, context?, elementen[] }
 *   - rij         → horizontale flexrij        { type, elementen[] }
 *   - veld        → één invoerveld             { type, veld: "ENT.GE.veld", label?, breedte?, widget?,
 *                                                readonly?, beschrijving?, vasteWaarde?, kopieerNaar?, nieuwFormulier? }
 *   - lijst       → herhaalbare sectie         { type, bron: "ENT.GE", label?, widget?, min?, max?, elementen[] }
 *   - conditioneel→ conditioneel blok          { type, als?|conditie?, dan[] }
 *   - stap        → pagina (alleen onder de wortel) { type, key?, label?, beschrijving?, elementen[] }
 *   - invoegen    → een ander formulier op deze plek { type, formulier: "<code>" } (shared/formulierInvoegen.js)
 *
 * Veld, sinds 10-11 (e-diensten): `key` (stabiele sleutel, standaard de veldnaam), `verplicht`
 * (alleen strenger dan het model: `false` op een veld dat het model verplicht maakt is een fout)
 * en `elementId` (Studio-id van het GE, naast het veldpad). Zie FORMULIERDEFINITIES.md §2.6.
 *
 * `vasteWaarde` (niet getoond; vaste waarde bij opvoeren, in een lijst óók het filter
 * van die lijst), `kopieerNaar` (één invoer, twee doelen) en `widget: "meerkeuze"` op
 * een lijst komen uit het aanmeldformulier-plan (2026-09-22 §5.5); `nieuwFormulier` (code of id van een FD
 * voor een ingebedde nieuwe doel-ENT vanuit een relatieveld) uit §5.3. De runtime staat in
 * CustomFormulierRenderer, NieuwSubFormulier en nieuwFormulierMapping.
 * Op veld, groep en lijst (28-09): `uitleg` (code uit de uitleglijst), `uitlegTekst` (eigen
 * tekst) en `vormUitleg: false` — het (i)-rondje, zie shared/uitleg.js.
 *
 * Veld-adressering is **padgebaseerd** (`ENT.GE.veld`), consistent met CEL,
 * afgeleide velden en berichtdefinities. Zie docs/plans/2026-07-16 Formulier-editor.
 *
 * Taakformulieren (09-12, FORMULIERDEFINITIES.md §2.7): `soort: "taak"` op de wortel; op een veld
 * `bron` + `bronPad` (dossier of proces; het veldpad is dan niet verplicht), `leesUit`,
 * `verborgen` en `afleiding`; en twee bladen: `tekst` { tekst, soort?, key? } en
 * `knop` { label, actie?, key? }. Zie shared/formulierBron.js.
 *
 * Elk element krijgt tijdens het bewerken een intern `_id` voor selectie; dat
 * wordt bij serialisatie gestript (het hoort niet in het opgeslagen JSON).
 */

let _idTeller = 0;
function nieuwId() {
  _idTeller += 1;
  return `el${_idTeller}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Containertypes die een `elementen`-array hebben. */
const CONTAINER_MET_ELEMENTEN = new Set(["formulier", "stap", "groep", "rij", "lijst"]);

/** Kan dit elementtype kinderen bevatten? */
import { VORMEN, normaliseerVorm, valideerVormConfig } from "../vormen/vormen.js";
import { korteConditie } from "../shared/formulierConditie.js";
import { BRONNEN, BRON_DOSSIER, SOORT_TAAK, adresVanVeld, isGebonden, leesAdres, valideerAfleiding, plaatshouders, isAdresPlaatshouder } from "../shared/formulierBron.js";

export function isContainer(el) {
  if (!el) return false;
  return CONTAINER_MET_ELEMENTEN.has(el.type) || el.type === "conditioneel";
}

/** De kinder-array-sleutel voor een element (`elementen` of `dan`). */
export function kinderSleutel(el) {
  if (!el) return null;
  if (el.type === "conditioneel") return "dan";
  if (CONTAINER_MET_ELEMENTEN.has(el.type)) return "elementen";
  return null;
}

/** De kinderen van een element (lege array als geen container). */
export function kinderen(el) {
  const sleutel = kinderSleutel(el);
  return sleutel ? (Array.isArray(el[sleutel]) ? el[sleutel] : []) : [];
}

/** Een leeg root-formulier. */
export function nieuwFormulier() {
  return { _id: nieuwId(), type: "formulier", elementen: [] };
}

/** Een nieuw element van een gegeven type met interne id. */
export function nieuwElement(type, extra = {}) {
  const basis = { _id: nieuwId(), type, ...extra };
  if (CONTAINER_MET_ELEMENTEN.has(type) && !basis.elementen) basis.elementen = [];
  if (type === "conditioneel" && !basis.dan) basis.dan = [];
  return basis;
}

/**
 * parseLayout — JSON-string of object → boom met interne `_id`'s.
 * Geeft `{ root, fout }`. Bij parse-fout is root null en fout gezet.
 */
export function parseLayout(input) {
  let obj = input;
  if (typeof input === "string") {
    if (!input.trim()) return { root: nieuwFormulier(), fout: null };
    try {
      obj = JSON.parse(input);
    } catch (e) {
      return { root: null, fout: `Ongeldige JSON: ${e.message}` };
    }
  }
  if (!obj || typeof obj !== "object") {
    return { root: nieuwFormulier(), fout: null };
  }
  return { root: metIds(obj), fout: null };
}

/** Recursief interne id's toekennen (kopieert de boom). */
function metIds(el) {
  const kopie = { ...el, _id: el._id || nieuwId() };
  const sleutel = kinderSleutel(el);
  if (sleutel && Array.isArray(el[sleutel])) {
    kopie[sleutel] = el[sleutel].map(metIds);
  }
  return kopie;
}

/** serializeLayout — boom → schoon object zonder interne velden. */
export function serializeLayout(root) {
  return zonderIds(root);
}

function zonderIds(el) {
  const kopie = {};
  for (const [k, v] of Object.entries(el)) {
    if (k === "_id") continue;
    kopie[k] = v;
  }
  const sleutel = kinderSleutel(el);
  if (sleutel && Array.isArray(el[sleutel])) {
    kopie[sleutel] = el[sleutel].map(zonderIds);
  }
  return kopie;
}

/** serializeLayout → JSON-string (compact of ingesprongen). */
export function serializeLayoutJson(root, ingesprongen = false) {
  return JSON.stringify(serializeLayout(root), null, ingesprongen ? 2 : 0);
}

/** Bezoek elk element diepte-eerst (parent vóór kinderen). */
export function wandel(root, fn, parent = null, index = 0) {
  if (!root) return;
  fn(root, parent, index);
  const sleutel = kinderSleutel(root);
  if (sleutel && Array.isArray(root[sleutel])) {
    root[sleutel].forEach((kind, i) => wandel(kind, fn, root, i));
  }
}

/** Vind een element op interne id → { element, parent, index } of null. */
export function vindElement(root, id) {
  let gevonden = null;
  wandel(root, (el, parent, index) => {
    if (el._id === id) gevonden = { element: el, parent, index };
  });
  return gevonden;
}

/** Vind een bestaand `lijst`-element met de gegeven bron (entiteit.rol), of null. */
export function vindLijstMetBron(root, bron) {
  let gevonden = null;
  wandel(root, (el) => {
    if (el.type === "lijst" && el.bron === bron) gevonden = el;
  });
  return gevonden;
}

/** Diepe kloon van de boom mét behoud van interne id's (voor immutabele store-updates). */
export function kloonBehoudIds(root) {
  const kopie = { ...root };
  const sleutel = kinderSleutel(root);
  if (sleutel && Array.isArray(root[sleutel])) {
    kopie[sleutel] = root[sleutel].map(kloonBehoudIds);
  }
  return kopie;
}

/**
 * voegToe — voeg `element` toe als kind van `parentId` op positie `index`
 * (of achteraan). Retourneert een nieuwe boom. Als parentId null/root → aan root.
 */
export function voegToe(root, parentId, element, index = null) {
  const nieuw = kloonBehoudIds(root);
  const doel = parentId ? vindElement(nieuw, parentId)?.element : nieuw;
  if (!doel || !isContainer(doel)) return root;
  const sleutel = kinderSleutel(doel);
  if (!Array.isArray(doel[sleutel])) doel[sleutel] = [];
  const pos = index == null ? doel[sleutel].length : index;
  doel[sleutel].splice(pos, 0, element);
  return nieuw;
}

/** verwijder — verwijder element op id. Retourneert een nieuwe boom. */
export function verwijder(root, id) {
  const nieuw = kloonBehoudIds(root);
  const info = vindElement(nieuw, id);
  if (!info || !info.parent) return root; // root zelf niet verwijderbaar
  const sleutel = kinderSleutel(info.parent);
  info.parent[sleutel].splice(info.index, 1);
  return nieuw;
}

/** updateElement — merge `patch` in element op id. Retourneert nieuwe boom. */
export function updateElement(root, id, patch) {
  const nieuw = kloonBehoudIds(root);
  const info = vindElement(nieuw, id);
  if (!info) return root;
  Object.assign(info.element, patch);
  // Lege string-waarden opruimen zodat ze niet in de JSON blijven staan.
  for (const [k, v] of Object.entries(patch)) {
    if (v === "" || v == null) delete info.element[k];
  }
  return nieuw;
}

/**
 * verplaats — schuif element binnen zijn parent één plek op/neer.
 * `richting` = -1 (omhoog) of +1 (omlaag). Retourneert nieuwe boom.
 */
export function verplaats(root, id, richting) {
  const nieuw = kloonBehoudIds(root);
  const info = vindElement(nieuw, id);
  if (!info || !info.parent) return root;
  const sleutel = kinderSleutel(info.parent);
  const arr = info.parent[sleutel];
  const doel = info.index + richting;
  if (doel < 0 || doel >= arr.length) return root;
  [arr[info.index], arr[doel]] = [arr[doel], arr[info.index]];
  return nieuw;
}

/**
 * valideer — verzamel waarschuwingen over de layout.
 *
 * Velden binnen een `lijst` zijn relatief aan de bron (`type` in `Initiatief.betrokken_organisatie`);
 * ze worden op hun VOLLE pad gecontroleerd (tot 26-09-2026 op de relatieve naam, wat voor elk
 * lijstveld "Onbekend veldpad" gaf). Dubbele velden tellen alleen buiten lijsten: meerdere lijsten
 * op dezelfde bron (per rol, vaste rijen) herhalen hun velden bewust.
 * Een `vorm` moet bestaan en zijn `vormConfig` voldoen aan het configSchema (src/vormen).
 *
 * Stappen (10-11): een `stap` staat alleen direct onder de wortel, en heeft de wortel stappen,
 * dan bestaat hij helemaal uit stappen. `invoegen` vraagt een code. `verplicht: false` op een veld
 * dat het model verplicht maakt kan niet. Een `key` komt maar één keer voor.
 *
 * @param {object} root
 * @param {Set<string>} bekendePaden  (optioneel) geldige veldpaden uit het model
 * @param {{ verplichtePaden?: Set<string> }} [opties]  veldpaden die het model verplicht maakt
 * @returns {Array<{ id, niveau, tekst }>}
 */
export function valideer(root, bekendePaden = null, opties = {}) {
  const meldingen = [];
  const padTelling = new Map();
  const keyTelling = new Map();
  const verplichtePaden = opties.verplichtePaden || null;

  if (root?.soort && root.soort !== SOORT_TAAK) {
    meldingen.push({ id: root._id, niveau: "fout", tekst: `Onbekende soort formulier "${root.soort}" (leeg of ${SOORT_TAAK}).` });
  }
  const wortelKinderen = Array.isArray(root?.elementen) ? root.elementen : [];
  const aantalStappen = wortelKinderen.filter((k) => k?.type === "stap").length;
  if (aantalStappen > 0 && aantalStappen < wortelKinderen.length) {
    meldingen.push({ id: root._id, niveau: "waarschuwing", tekst: "Een formulier met stappen bestaat helemaal uit stappen: zet de losse elementen in een stap." });
  }

  const controleerVorm = (el, wat) => {
    if (!el.vorm) return;
    const naam = normaliseerVorm(el.vorm);
    if (!VORMEN[naam]) { meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `${wat}: onbekende vorm "${el.vorm}"` }); return; }
    for (const f of valideerVormConfig(naam, el.vormConfig)) {
      meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `${wat} (${naam}): ${f}` });
    }
  };

  const loop = (el, bron, ouder) => {
    if (!el) return;
    if (el.key) keyTelling.set(el.key, (keyTelling.get(el.key) || 0) + 1);
    if (el.type === "stap" && ouder !== root) {
      meldingen.push({ id: el._id, niveau: "fout", tekst: `Stap ${el.label || ""} staat niet direct onder het formulier.`.replace("  ", " ") });
    }
    if (el.type === "invoegen") {
      if (!el.formulier) meldingen.push({ id: el._id, niveau: "fout", tekst: "Invoegen zonder formulier-code." });
      return;
    }
    if (el.type === "tekst") {
      if (!String(el.tekst || "").trim()) meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: "Tekstblok zonder tekst." });
      for (const p of plaatshouders(el.tekst)) {
        if (!isAdresPlaatshouder(p)) meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `Tekstblok: {{${p}}} is geen adres; alleen een veldpad, dossier:… of proces:… vult in.` });
      }
      return;
    }
    if (el.type === "knop") {
      if (!el.label) meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: "Knop zonder label." });
      return;
    }
    if (el.type === "veld") {
      const pad = el.veld || "";
      const naam = el.label || el.key || adresVanVeld(el) || "veld";
      if (el.bron && !BRONNEN.includes(el.bron)) {
        meldingen.push({ id: el._id, niveau: "fout", tekst: `${naam}: onbekende bron "${el.bron}" (wel: ${BRONNEN.join(", ")}).` });
      } else if (el.bron && !el.bronPad) {
        meldingen.push({ id: el._id, niveau: "fout", tekst: `${naam}: bron ${el.bron} zonder pad.` });
      } else if (el.bron === BRON_DOSSIER && !isGebonden(el)) {
        // Binden aan het model blijft het doel (Mark 09-12): zichtbaar, maar geen fout.
        meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `${adresVanVeld(el)} is niet gebonden aan een gegevenselement in het model.` });
      }
      if (el.bronPad && !el.bron) meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `${naam}: een pad (${el.bronPad}) zonder bron.` });
      if (el.leesUit && !leesAdres(el.leesUit).pad) meldingen.push({ id: el._id, niveau: "fout", tekst: `${naam}: lees uit "${el.leesUit}" is geen adres.` });
      for (const f of valideerAfleiding(el.afleiding)) meldingen.push({ id: el._id, niveau: "fout", tekst: `${naam}: ${f}.` });
      if (!pad) {
        // Een veld met een bron mag zonder veldpad; de vorm controleren kan dan nog wel.
        if (!el.bron) meldingen.push({ id: el._id, niveau: "fout", tekst: "Veld zonder pad." });
        else controleerVorm(el, naam);
        return;
      }
      const vol = bron ? `${bron}.${pad}` : pad;
      if (!bron) padTelling.set(pad, (padTelling.get(pad) || 0) + 1);
      if (bekendePaden && bekendePaden.size > 0 && !bekendePaden.has(vol)) {
        meldingen.push({ id: el._id, niveau: "waarschuwing", tekst: `Onbekend veldpad: ${vol}` });
      }
      controleerVorm(el, vol);
      if (el.verplicht === false && verplichtePaden?.has(vol)) {
        meldingen.push({ id: el._id, niveau: "fout", tekst: `${vol} is verplicht in het model; het formulier kan dat niet opheffen.` });
      }
      return;
    }
    if (el.type === "lijst" || el.type === "groep") controleerVorm(el, el.label || el.bron || el.type);
    const binnen = el.type === "lijst" ? el.bron || bron : bron;
    for (const k of [...(el.elementen || []), ...(el.dan || [])]) loop(k, binnen, el);
  };
  loop(root, null, null);

  for (const [key, n] of keyTelling) {
    if (n > 1) meldingen.push({ id: null, niveau: "waarschuwing", tekst: `Sleutel ${key} komt ${n}× voor.` });
  }

  for (const [pad, n] of padTelling) {
    if (n > 1) {
      meldingen.push({ id: null, niveau: "waarschuwing", tekst: `Veld ${pad} komt ${n}× voor.` });
    }
  }
  return meldingen;
}

/** Korte, leesbare naam voor een element (voor de boom-weergave). */
export function elementLabel(el) {
  if (!el) return "";
  switch (el.type) {
    case "formulier": return "Formulier";
    case "stap": return el.label ? `Stap · ${el.label}` : "Stap";
    case "invoegen": return `Invoegen · ${el.formulier || "?"}`;
    case "groep": return el.label ? `Groep · ${el.label}` : "Groep";
    case "rij": return "Rij";
    case "lijst": return `Lijst · ${el.label || el.bron || "?"}${el.widget === "meerkeuze" ? " (meerkeuze)" : Number(el.min) > 0 && el.min === el.max ? " (vaste rij)" : " (meervoudig)"}`;
    case "veld": {
      const adres = adresVanVeld(el);
      return el.label ? `${el.label} (${adres})` : (adres || "veld");
    }
    case "tekst": return `Tekst · ${String(el.tekst || "").trim().split("\n")[0].slice(0, 40) || "?"}`;
    case "knop": return `Knop · ${el.label || "?"}`;
    case "conditioneel": return `Conditioneel · als ${el.conditie ? korteConditie(el.conditie) || "?" : (el.als || "?")}`;
    default: return el.type;
  }
}

