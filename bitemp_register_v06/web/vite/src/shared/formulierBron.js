// @ts-check
/**
 * formulierBron — waar een formulierveld zijn waarde leest en schrijft als dat niet (alleen) het
 * model is (taakformulieren, 09-12; FORMULIERDEFINITIES.md §2.7).
 *
 * Een veld van een inwonerformulier bindt met zijn veldpad (`ENT.rol.veld`) aan een gegevenselement
 * in het model. Een veld van een taakformulier (behandelaar) wijst naar een pad in het dossier of
 * naar een procesvariabele. Dat is de `bron` van het veld, met het `bronPad` daarbinnen:
 *
 *   bron ""        het model; `veld` is het veldpad (zoals altijd)
 *   bron "dossier" `bronPad` is een pad in het dossier (JSON-pointer, "/adviesvraag/antwoord").
 *                  Is het dossierschema als model ingelezen, dan komen `veld` en `elementId` erbij.
 *   bron "proces"  `bronPad` is de naam van een procesvariabele; die bindt nooit aan het model.
 *
 * Een **adres** is dezelfde verwijzing als één tekst, voor plekken waar een veld naar een andere
 * plek wijst (`leesUit`, de delen van een afleiding, een `{{…}}` in een tekstblok):
 * "dossier:/adviesvraag/antwoord", "proces:huidigeGebruiker", of een kaal veldpad.
 *
 * Puur: geen React, geen store.
 */

export const BRON_DOSSIER = "dossier";
export const BRON_PROCES = "proces";
/** De bronnen naast het model. */
export const BRONNEN = [BRON_DOSSIER, BRON_PROCES];

/** De soort van een formulier: leeg = het gewone (inwoner)formulier. */
export const SOORT_TAAK = "taak";

/** @param {any} layout de wortel van een layout */
export const isTaakformulier = (layout) => layout?.soort === SOORT_TAAK;

/**
 * Adres-tekst → { bron, pad }. Een onbekend voorvoegsel is geen bron: de hele tekst is dan het pad.
 * @param {unknown} tekst
 * @returns {{bron: string, pad: string}}
 */
export function leesAdres(tekst) {
  const t = String(tekst ?? "").trim();
  for (const bron of BRONNEN) {
    if (t.startsWith(`${bron}:`)) return { bron, pad: t.slice(bron.length + 1).trim() };
  }
  return { bron: "", pad: t };
}

/** { bron, pad } → adres-tekst. */
export function schrijfAdres({ bron, pad }) {
  return bron ? `${bron}:${pad || ""}` : String(pad || "");
}

/**
 * Het adres waar een veld zijn waarde schrijft: bron + bronPad, of anders het veldpad.
 * @param {any} el een layout-veld
 */
export function adresVanVeld(el) {
  return el?.bron ? schrijfAdres({ bron: el.bron, pad: el.bronPad }) : String(el?.veld || "");
}

/** Bindt dit veld aan een gegevenselement in het model (een veldpad of een elementId)? */
export const isGebonden = (el) => !!(el?.veld || el?.elementId);

/**
 * De afleidingen: een vaste set, geen code in het model. Wat een bronformulier meer doet (eigen
 * JavaScript), vertaalt een lezer niet; dat gaat ongewijzigd mee in `overig`.
 *
 *   samenvoegen       { delen: [adres, …], scheiding?: " " }   de waarden achter elkaar
 *   huidigeGebruiker  { eigenschap?: "naam" }                   wie het formulier invult
 *   datumPlus         { dagen: 3, vanaf?: adres }               vanaf (standaard vandaag) + dagen
 */
export const AFLEIDINGEN = {
  samenvoegen: { label: "samenvoegen" },
  huidigeGebruiker: { label: "huidige gebruiker" },
  datumPlus: { label: "datum plus dagen" },
};

/**
 * Controleer een afleiding. Lege lijst = in orde.
 * @param {any} afleiding
 * @returns {string[]}
 */
export function valideerAfleiding(afleiding) {
  if (afleiding == null || afleiding === "") return [];
  if (typeof afleiding !== "object" || Array.isArray(afleiding)) return ["de afleiding is geen object"];
  const soort = afleiding.soort;
  if (!Object.hasOwn(AFLEIDINGEN, soort)) return [`onbekende afleiding "${soort ?? ""}" (wel: ${Object.keys(AFLEIDINGEN).join(", ")})`];
  const fouten = [];
  if (soort === "samenvoegen") {
    const delen = afleiding.delen;
    if (!Array.isArray(delen) || delen.length === 0) fouten.push("samenvoegen vraagt delen");
    else if (delen.some((d) => typeof d !== "string" || !leesAdres(d).pad)) fouten.push("elk deel van samenvoegen is een adres");
    if (afleiding.scheiding != null && typeof afleiding.scheiding !== "string") fouten.push("de scheiding is tekst");
  }
  if (soort === "huidigeGebruiker" && afleiding.eigenschap != null && typeof afleiding.eigenschap !== "string") {
    fouten.push("de eigenschap van de huidige gebruiker is tekst");
  }
  if (soort === "datumPlus") {
    if (!Number.isInteger(afleiding.dagen)) fouten.push("datumPlus vraagt een geheel aantal dagen");
    if (afleiding.vanaf != null && (typeof afleiding.vanaf !== "string" || !leesAdres(afleiding.vanaf).pad)) fouten.push("vanaf is een adres");
  }
  return fouten;
}

/**
 * De adressen in de `{{ … }}` van een tekstblok, in volgorde, zonder dubbelen. Alleen een adres
 * tussen de accolades telt: geen expressies.
 * @param {unknown} tekst
 * @returns {string[]}
 */
export function plaatshouders(tekst) {
  const uit = [];
  for (const m of String(tekst ?? "").matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
    if (!uit.includes(m[1])) uit.push(m[1]);
  }
  return uit;
}

/** Een plaatshouder is een adres: een pad zonder spaties, haakjes of operatoren. */
export const isAdresPlaatshouder = (p) => /^(?:(?:dossier|proces):)?[\w./-]+$/.test(String(p));

/**
 * Bereken een afleiding. `waarde(adres)` geeft de waarde op een adres; `gebruiker` is wie invult
 * (een object, of een naam); `vandaag` is een datum "JJJJ-MM-DD". Wat niet te berekenen valt
 * (onbekende soort, geen gebruiker, geen geldige datum) geeft undefined: de aanroeper toont dan niets.
 * @param {any} afleiding
 * @param {{waarde?: (adres: string) => any, gebruiker?: any, vandaag?: string}} [context]
 */
export function berekenAfleiding(afleiding, { waarde = () => undefined, gebruiker, vandaag } = {}) {
  if (!afleiding || valideerAfleiding(afleiding).length) return undefined;
  switch (afleiding.soort) {
    case "samenvoegen":
      return afleiding.delen.map((d) => waarde(d)).filter((w) => w != null && w !== "").join(afleiding.scheiding ?? " ");
    case "huidigeGebruiker": {
      if (gebruiker == null) return undefined;
      if (typeof gebruiker !== "object") return String(gebruiker);
      const w = gebruiker[afleiding.eigenschap || "naam"];
      return w == null ? undefined : String(w);
    }
    case "datumPlus": {
      const basis = afleiding.vanaf ? waarde(afleiding.vanaf) : vandaag ?? new Date().toISOString().slice(0, 10);
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(basis ?? ""));
      if (!m) return undefined;
      // In UTC rekenen: een dag erbij is dan altijd een dag, ook rond de zomertijd.
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + afleiding.dagen));
      return d.toISOString().slice(0, 10);
    }
    default:
      return undefined;
  }
}

/**
 * Vul de `{{adres}}` van een tekstblok in. Iets anders dan een adres tussen de accolades blijft
 * staan zoals het er staat (geen expressies); een adres zonder waarde wordt leeg.
 * @param {unknown} tekst
 * @param {(adres: string) => any} waarde
 */
export function vulPlaatshouders(tekst, waarde) {
  return String(tekst ?? "").replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (heel, p) => {
    if (!isAdresPlaatshouder(p)) return heel;
    const w = waarde(p);
    return w == null ? "" : String(w);
  });
}

/** De sleutel waaronder een veld zijn waarde bewaart in het formulier: zijn adres. */
export const waardeSleutel = adresVanVeld;
