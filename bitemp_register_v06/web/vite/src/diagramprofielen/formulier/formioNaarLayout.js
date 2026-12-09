// @ts-check
/**
 * formioNaarLayout — lezer: een form.io-formulier (zoals de taakformulieren van GZAC/Valtimo) →
 * de layout van een FormulierDefinitie met `soort: "taak"` (FORMULIERDEFINITIES.md §2.7).
 *
 *   form.io-JSON ─ formioNaarLayout ─▶ layout ─ layoutNaarFormulierModel (adapter.js) ─▶ formulier-profiel
 *
 * Uitgangspunten (Mark 09-12):
 *   - de lezer gooit niets weg. Wat de layout kent, wordt vertaald; wat hij niet kent, blijft als
 *     eigenschap met zijn form.io-naam op het element staan en reist via de adapter mee in
 *     `data.overig`. Het oorspronkelijke type staat altijd in `formioType`;
 *   - JavaScript komt het model niet in als betekenis: een paar vaste vormen worden herkend en
 *     vertaald (tonen-als, huidige gebruiker, samenvoegen, datum plus dagen); de rest blijft als
 *     tekst in `overig` staan en staat in het verslag;
 *   - een veld bindt (nog) niet aan het model: het krijgt een bron (`dossier` of `proces`) met een
 *     pad. Binden kan later, met dezelfde `key`.
 *
 * Waar een waarde woont (Valtimo):
 *   sleutel `pv.naam` of `pv:naam`        → procesvariabele `naam`
 *   sleutel `doc:/a/b`                    → dossierpad `/a/b`
 *   elke andere sleutel `a.b`             → dossierpad `/a/b` (de formulierdata ís het dossier)
 *   `properties.targetKey`                → wint van de sleutel (waar het veld schrijft)
 *   `properties.sourceKey`                → `leesUit` (waar het veld zijn beginwaarde leest)
 * Een `container` nest de data: de sleutels van zijn kinderen zijn relatief aan de zijne.
 *
 * Puur: geen DOM, geen store. De HTML van een tekstblok wordt met eenvoudige regels markdown.
 */
import { BRON_DOSSIER, BRON_PROCES, schrijfAdres } from "../../shared/formulierBron.js";

/** form.io-type → vorm van het veld (leeg = de standaardvorm). */
const VORM = {
  textarea: "text-area",
  radio: "radio-group",
  select: "combobox",
  selectboxes: "checkbox-group",
  file: "bestand",
  "documenten-api-file": "bestand",
};
/** Typen die een invoerveld zijn zonder eigen vorm. */
const VELD_TYPEN = new Set(["textfield", "email", "phoneNumber", "number", "currency", "datetime", "date", "day", "time", "checkbox", "hidden", "password", "url", ...Object.keys(VORM)]);
/** Typen die alleen indelen. */
const GROEP_TYPEN = new Set(["fieldset", "panel", "well", "container"]);

/** Eigenschappen die de lezer zelf verwerkt (komen niet in `overig`). */
const VERWERKT = new Set(["type", "key", "label", "components", "columns", "input", "validate", "description", "disabled", "hidden", "conditional", "customConditional",
  "calculateValue", "customDefaultValue", "properties", "legend", "title", "content", "html", "tag", "className", "attrs", "action", "tooltip"]);
/** Ruis: weergave-instellingen van de bouwer en standaardwaarden die niets zeggen. */
const RUIS = new Set(["id", "tableView", "refreshOnChange", "saveOnEnter", "showValidations", "disableOnInvalid", "labelPosition", "tabindex", "autofocus", "dbIndex", "encrypted",
  "showCharCount", "showWordCount", "spellcheck", "modalEdit", "overlay", "allowCalculateOverride", "errorLabel", "customClass", "unique", "protected", "widget", "inputType", "inputFormat",
  "delimiter", "requireDecimal", "truncateMultipleSpaces", "applyMaskOn", "layoutFixed", "enableRowGroups", "addAnotherPosition", "reorder", "dataGridLabel", "optionsLabelPosition", "tree"]);
/** Standaard `true` in form.io: alleen `false` zegt iets. */
const STANDAARD_WAAR = new Set(["persistent", "clearOnHide", "enableTime", "enableDate"]);

const leeg = (w) => w == null || w === "" || w === false || (Array.isArray(w) && !w.length) || (typeof w === "object" && !Array.isArray(w) && !Object.keys(w).length);
const plat = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** Een nieuw, leeg verslag. */
function maakVerslag() {
  return { elementen: 0, velden: 0, vertaald: /** @type {Record<string, number>} */ ({}), bewaard: /** @type {Record<string, number>} */ ({}), meldingen: /** @type {Array<{key: string, code: string, tekst: string}>} */ ([]) };
}
const tel = (bak, wat) => { bak[wat] = (bak[wat] || 0) + 1; };

/**
 * De sleutel van een component → { bron, pad }: waar de waarde woont.
 * @param {string} sleutel de volledige sleutel (met die van omliggende containers)
 */
export function bronVanSleutel(sleutel) {
  const k = String(sleutel || "").trim();
  if (k.startsWith("pv:")) return { bron: BRON_PROCES, pad: k.slice(3).replace(/^\/+/, "") };
  if (k === "pv" || k.startsWith("pv.")) return { bron: BRON_PROCES, pad: k.slice(3) };
  if (k.startsWith("doc:")) {
    const rest = k.slice(4);
    return { bron: BRON_DOSSIER, pad: rest.startsWith("/") ? rest : `/${rest.split(".").join("/")}` };
  }
  return { bron: BRON_DOSSIER, pad: `/${k.split(".").join("/")}` };
}

/** `doc:/a/b` of `pv:naam` uit `properties.sourceKey`/`targetKey` → adres; iets anders (`case:`, `zaak:`) kent de layout niet. */
function adresUitValtimoSleutel(tekst) {
  const t = String(tekst || "").trim();
  if (/^(doc|pv):/.test(t)) return schrijfAdres(maakBron(bronVanSleutel(t)));
  return null;
}
const maakBron = ({ bron, pad }) => ({ bron, pad });

/**
 * Een data-pad uit JavaScript (`data.a?.b.c`) → de sleutel `a.b.c`; iets anders → null.
 * @param {string} expr
 */
function sleutelUitDataPad(expr) {
  const m = /^data((?:\??\.[A-Za-z_$][\w$]*)+)$/.exec(plat(expr));
  return m ? m[1].replace(/\?\./g, ".").slice(1) : null;
}

/**
 * Lees een form.io-formulier.
 * @param {any} formio het formulier ({ components: [...] }) of alleen de lijst componenten
 * @param {{naam?: string}} [opties]
 * @returns {{ layout: any, meta: {naam: string}, verslag: ReturnType<typeof maakVerslag> }}
 */
export function formioNaarLayout(formio, { naam = "" } = {}) {
  const verslag = maakVerslag();
  const wortel = Array.isArray(formio) ? { components: formio } : formio || {};
  const meld = (key, code, tekst) => verslag.meldingen.push({ key: key || "", code, tekst });

  // Eerst alle invoercomponenten met hun adres: een conditie of berekening wijst met een sleutel.
  /** @type {Map<string, {adres: string, type: string}>} */
  const adresVan = new Map();
  const volleSleutel = (c, voorvoegsel) => (voorvoegsel && c.key ? `${voorvoegsel}.${c.key}` : c.key || "");
  const kinderenVan = (c) => [...(Array.isArray(c.components) ? c.components : []), ...(Array.isArray(c.columns) ? c.columns.flatMap((k) => (k && Array.isArray(k.components) ? k.components : [])) : [])];
  const adresVanComponent = (c, vol) => adresUitValtimoSleutel(c.properties?.targetKey) || schrijfAdres(maakBron(bronVanSleutel(vol)));
  const verzamel = (c, voorvoegsel) => {
    const vol = volleSleutel(c, voorvoegsel);
    const nest = c.type === "container" || c.type === "datagrid" || c.type === "editgrid";
    if (c.key && c.input !== false && !nest && c.type !== "button") {
      const item = { adres: adresVanComponent(c, vol), type: c.type };
      adresVan.set(vol, item);
      if (!adresVan.has(c.key)) adresVan.set(c.key, item);
    }
    for (const k of kinderenVan(c)) verzamel(k, nest ? vol : voorvoegsel);
  };
  for (const c of wortel.components || []) verzamel(c, "");

  /** Het adres bij een sleutel uit een conditie of berekening. */
  const adresVoor = (sleutel) => adresVan.get(sleutel)?.adres || schrijfAdres(maakBron(bronVanSleutel(sleutel)));

  // ── Tonen-als ─────────────────────────────────────────────────────────
  /** Een letterlijke waarde uit JavaScript → waarde; iets anders → undefined. */
  const letterlijk = (t) => {
    const s = plat(t);
    if (s === "true") return true;
    if (s === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    const m = /^'([^']*)'$|^"([^"]*)"$/.exec(s);
    return m ? m[1] ?? m[2] : undefined;
  };
  /** `customConditional` → conditie, als het één van de vaste vormen is. */
  const conditieUitJs = (js) => {
    const s = plat(js).replace(/;$/, "");
    const m = /^show\s*=\s*(.+)$/.exec(s);
    if (!m) return null;
    const e = m[1].replace(/^\((.*)\)$/, "$1").trim();
    // data.x !== null && data.x !== undefined && data.x !== ''   (in elke volgorde, twee of drie delen)
    const delen = e.split("&&").map((d) => d.trim());
    const nietLeegVan = delen.map((d) => /^(data[\w$.?]+)\s*!==?\s*(null|undefined|''|"")$/.exec(d)?.[1]);
    if (delen.length >= 2 && nietLeegVan.every(Boolean) && new Set(nietLeegVan).size === 1) {
      const k = sleutelUitDataPad(nietLeegVan[0]);
      if (k) return { veld: adresVoor(k), op: "nietleeg" };
    }
    // !!data.x && String(data.x).trim().length > 0
    const n = /^!!(data[\w$.?]+)\s*&&\s*String\((data[\w$.?]+)\)\.trim\(\)\.length\s*>\s*0$/.exec(e);
    if (n && sleutelUitDataPad(n[1]) && sleutelUitDataPad(n[1]) === sleutelUitDataPad(n[2])) return { veld: adresVoor(sleutelUitDataPad(n[1])), op: "nietleeg" };
    // data.x  /  !!data.x  /  !data.x
    const kaal = /^(!!|!)?(data[\w$.?]+)$/.exec(e);
    if (kaal && sleutelUitDataPad(kaal[2])) {
      const k = sleutelUitDataPad(kaal[2]);
      const isVinkje = adresVan.get(k)?.type === "checkbox";
      if (kaal[1] === "!") return isVinkje ? { veld: adresVoor(k), op: "!=", waarde: true } : { veld: adresVoor(k), op: "leeg" };
      return isVinkje ? { veld: adresVoor(k), op: "==", waarde: true } : { veld: adresVoor(k), op: "nietleeg" };
    }
    // data.x == 'waarde'  (==, ===, !=, !==)
    const v = /^(data[\w$.?]+)\s*(===?|!==?)\s*(.+)$/.exec(e);
    if (v && !/[&|?:]/.test(v[3])) {
      const k = sleutelUitDataPad(v[1]);
      const waarde = letterlijk(v[3]);
      // Vergelijken met de lege tekst is leeg/niet leeg: een lege vergelijkwaarde kent de layout niet.
      if (k && waarde === "") return { veld: adresVoor(k), op: v[2].startsWith("!") ? "nietleeg" : "leeg" };
      if (k && waarde !== undefined) return { veld: adresVoor(k), op: v[2].startsWith("!") ? "!=" : "==", waarde };
    }
    return null;
  };
  /** `conditional {when, eq, show}` → conditie. */
  const conditieUitEenvoudig = (c) => {
    if (!c || typeof c !== "object" || !c.when) return null;
    const bron = adresVan.get(c.when);
    let waarde = c.eq;
    if (waarde == null || waarde === "") return null;
    if (bron?.type === "checkbox" && (waarde === "true" || waarde === "false")) waarde = waarde === "true";
    return { veld: adresVoor(c.when), op: c.show === false || c.show === "false" ? "!=" : "==", waarde };
  };

  // ── Afleiding ─────────────────────────────────────────────────────────
  /** Berekening in JavaScript → afleiding uit de vaste set, of null. `verlies` = er valt iets weg. */
  const afleidingUitJs = (js) => {
    const s = plat(js).replace(/;$/, "");
    const gebruiker = /^(?:var user = Formio\.getUser\(\); value = user \? user\.(\w+) : ''|value\s*=\s*token\.(\w+))$/.exec(s);
    if (gebruiker) {
      const eig = gebruiker[1] || gebruiker[2];
      return { afleiding: { soort: "huidigeGebruiker", ...(eig === "name" ? {} : { eigenschap: eig }) } };
    }
    if (/^const userIdentity = JSON\.parse\(localStorage\.getItem\('userIdentity'\)\); value = userIdentity\.firstName \+ ' ' \+ userIdentity\.lastName$/.test(s)) return { afleiding: { soort: "huidigeGebruiker" } };
    const samen = /^value\s*=\s*\[([^\]]+)\]\.filter\(Boolean\)\.join\((?:'([^']*)'|"([^"]*)")\)$/.exec(s);
    if (samen) {
      const sleutels = samen[1].split(",").map((d) => sleutelUitDataPad(d));
      if (sleutels.every(Boolean)) {
        const scheiding = samen[2] ?? samen[3] ?? " ";
        return { afleiding: { soort: "samenvoegen", delen: sleutels.map((k) => adresVoor(/** @type {string} */ (k))), ...(scheiding === " " ? {} : { scheiding }) } };
      }
    }
    const plus = /^value\s*=\s*moment\(\)\.add\((\d+),\s*'days?'\)(?:\.startOf\('day'\))?(?:\.toISOString\(\))?$/.exec(s);
    if (plus) return { afleiding: { soort: "datumPlus", dagen: Number(plus[1]) } };
    // Het moment van invullen: de layout kent alleen de datum, het tijdstip valt weg.
    if (/^value\s*=\s*(new Date\(\)\.toISOString\(\)|new Date\(moment\(\)\))$/.test(s)) return { afleiding: { soort: "datumPlus", dagen: 0 }, verlies: "het tijdstip" };
    return null;
  };

  // ── Tekst ─────────────────────────────────────────────────────────────
  /** Eenvoudige HTML → markdown; `{{ data.x }}` → `{{adres}}`. Onbekende tags verdwijnen, de tekst blijft. */
  const htmlNaarMarkdown = (html, key) => {
    let t = String(html ?? "");
    t = t.replace(/\{\{([\s\S]*?)\}\}/g, (heel, binnen) => {
      const k = sleutelUitDataPad(binnen);
      if (k) return `{{${adresVoor(k)}}}`;
      tel(verslag.bewaard, "expressie in een tekst");
      meld(key, "FORMIO-TEKST-EXPRESSIE", `{{${plat(binnen).slice(0, 80)}}} is geen adres en wordt niet ingevuld`);
      return heel;
    });
    t = t.replace(/\r/g, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_h, n, b) => `\n${"#".repeat(Number(n))} ${plat(b)}\n\n`)
      .replace(/<(strong|b)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_h, _t, _a, b) => (plat(b) ? `**${plat(b)}**` : ""))
      .replace(/<(em|i)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_h, _t, _a, b) => (plat(b) ? `*${plat(b)}*` : ""))
      .replace(/<a\s[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_h, href, b) => `[${plat(b)}](${href})`)
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|ul|ol|li|table|tr)>/gi, "\n")
      .replace(/<(p|div|ul|ol|tr)(\s[^>]*)?>/gi, "\n");
    // Wat nu nog een tag is, kent de lezer niet: de tag weg, de tekst blijft. Niet binnen {{…}}.
    t = t.split(/(\{\{[\s\S]*?\}\})/).map((deel, i) => (i % 2 ? deel : deel.replace(/<\/?[A-Za-z][^>]*>/g, ""))).join("");
    t = t.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    return t.split("\n").map((r) => r.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const soortUitKlasse = (klasse) => (/alert-(warning|danger)/.test(klasse || "") ? "waarschuwing" : /alert-info/.test(klasse || "") ? "instructie" : "");

  // ── Componenten ───────────────────────────────────────────────────────
  /** Wat de lezer niet verwerkt en geen ruis is, blijft met zijn form.io-naam op het element. */
  const rest = (c, extraVerwerkt = []) => {
    const uit = {};
    for (const [k, w] of Object.entries(c)) {
      if (VERWERKT.has(k) || RUIS.has(k) || extraVerwerkt.includes(k)) continue;
      if (STANDAARD_WAAR.has(k)) { if (w === false) uit[k] = false; continue; }
      if (leeg(w)) continue;
      if (k === "attributes" && w && typeof w === "object") {
        const a = Object.fromEntries(Object.entries(w).filter(([n]) => n !== "data-testid"));
        if (Object.keys(a).length) uit[k] = a;
        continue;
      }
      uit[k] = w;
    }
    return uit;
  };
  const breedteVan = (w) => ({ 12: "100%", 6: "50%", 4: "33%", 3: "25%" })[w] || "";

  /** Eén component → nul of meer layout-elementen (zonder de conditie eromheen). */
  const zetOm = (c, voorvoegsel) => {
    const vol = volleSleutel(c, voorvoegsel);
    const type = c.type || "";
    verslag.elementen += 1;
    const overig = {};
    const bewaar = (naam, waarde, wat) => { overig[naam] = waarde; tel(verslag.bewaard, wat || naam); };

    if (type === "htmlelement" || type === "content") {
      const kop = /^h[1-6]$/i.test(c.tag || "") ? `${"#".repeat(Number(c.tag.slice(1)))} ` : "";
      const tekst = kop + htmlNaarMarkdown(type === "content" ? c.html : c.content, vol);
      tel(verslag.vertaald, "tekst");
      const attrs = (Array.isArray(c.attrs) ? c.attrs : []).filter((a) => a && a.attr);
      return [{ type: "tekst", ...(c.key ? { key: vol } : {}), tekst, ...(soortUitKlasse(c.className) ? { soort: soortUitKlasse(c.className) } : {}),
        formioType: type, ...(c.className && !soortUitKlasse(c.className) ? { className: c.className } : {}), ...(attrs.length ? { attrs } : {}), ...rest(c, ["label"]) }];
    }

    if (type === "button") {
      const js = plat(c.custom);
      const dientIn = !c.action || c.action === "submit" || (c.action === "custom" && /form\.submit\(\)/.test(js));
      const actie = dientIn ? "indienen" : c.action === "saveState" ? "opslaan" : String(c.action);
      if (!dientIn && c.action !== "saveState") meld(vol, "FORMIO-KNOP", `knop met actie "${c.action}": de actie is overgenomen als eigen sleutel`);
      tel(verslag.vertaald, "knop");
      // `component.disabled = true; form.submit();` is indienen; de code hoeft dan niet mee.
      const zonderCode = dientIn && c.action === "custom" ? ["custom"] : [];
      return [{ type: "knop", ...(c.key ? { key: vol } : {}), label: c.label || "", actie, formioType: type, ...rest(c, zonderCode) }];
    }

    if (type === "columns") {
      const kolommen = Array.isArray(c.columns) ? c.columns : [];
      const elementen = [];
      for (const kolom of kolommen) {
        const binnen = (kolom?.components || []).flatMap((k) => zetOmMetConditie(k, voorvoegsel));
        if (!binnen.length) continue;
        const breedte = breedteVan(kolom.width);
        if (binnen.length === 1 && binnen[0].type === "veld") elementen.push({ ...binnen[0], ...(breedte ? { breedte } : {}) });
        else elementen.push({ type: "groep", elementen: binnen, ...(breedte ? { breedte } : {}) });
      }
      tel(verslag.vertaald, "kolommen");
      return elementen.length ? [{ type: "rij", elementen, formioType: type, ...rest(c, ["label"]) }] : [];
    }

    if (type === "datagrid" || type === "editgrid") {
      // De rijen wonen op één dossierpad; de velden van een rij zijn relatief aan dat pad.
      const { bron, pad } = bronVanSleutel(vol);
      const elementen = (c.components || []).flatMap((k) => zetOmMetConditie(k, "", { relatief: true }));
      tel(verslag.vertaald, "lijst");
      meld(vol, "FORMIO-LIJST", `lijst op ${schrijfAdres({ bron, pad })}: de bron van een lijst is hier een adres, geen relatie uit het model`);
      return [{ type: "lijst", bron: schrijfAdres({ bron, pad }), ...(c.label && !c.hideLabel ? { label: c.label } : {}), ...(c.key ? { key: vol } : {}), elementen,
        ...(c.validate?.required ? { min: 1 } : {}), formioType: type, ...rest(c) }];
    }

    if (GROEP_TYPEN.has(type) || (!VELD_TYPEN.has(type) && Array.isArray(c.components))) {
      const nest = type === "container";
      const elementen = (c.components || []).flatMap((k) => zetOmMetConditie(k, nest ? vol : voorvoegsel));
      const label = type === "fieldset" ? c.legend : c.title || (c.hideLabel || nest ? "" : c.label);
      if (!GROEP_TYPEN.has(type)) meld(vol, "FORMIO-TYPE", `onbekend type "${type}" met inhoud: als groep overgenomen`);
      tel(verslag.vertaald, "groep");
      return [{ type: "groep", ...(label ? { label } : {}), elementen, formioType: type, ...(nest && c.key ? { formioKey: c.key } : {}), ...rest(c) }];
    }

    // Een invoerveld.
    verslag.velden += 1;
    if (!VELD_TYPEN.has(type)) meld(vol, "FORMIO-TYPE", `onbekend type "${type}": als tekstveld overgenomen`);
    const doel = adresUitValtimoSleutel(c.properties?.targetKey);
    const { bron, pad } = doel ? bronUitAdres(doel) : bronVanSleutel(vol);
    const veld = /** @type {Record<string, any>} */ ({ type: "veld", key: vol, bron, bronPad: pad });
    if (c.label) veld.label = c.label;
    if (c.description) veld.beschrijving = c.description;
    if (c.tooltip) veld.uitlegTekst = c.tooltip;
    if (c.validate?.required === true) veld.verplicht = true;
    if (VORM[type]) veld.vorm = VORM[type];
    if (c.disabled === true) veld.readonly = true;
    if (type === "hidden" || c.hidden === true) veld.verborgen = true;

    // Waar het veld leest, als dat een andere plek is dan waar het schrijft.
    const eigen = { ...(c.properties || {}) };
    if (eigen.targetKey && doel) delete eigen.targetKey;
    if (eigen.sourceKey) {
      const lees = adresUitValtimoSleutel(eigen.sourceKey);
      if (lees) {
        if (lees !== schrijfAdres({ bron, pad })) veld.leesUit = lees;
        delete eigen.sourceKey;
      } else {
        tel(verslag.bewaard, "sourceKey met een onbekend voorvoegsel");
        meld(vol, "FORMIO-BRON", `leest uit "${eigen.sourceKey}": dat voorvoegsel kent de layout niet (wel doc: en pv:)`);
      }
    }
    if (Object.keys(eigen).length) overig.properties = eigen;

    // Validatie: wat de layout kent gaat naar `validatie`, eigen code blijft staan.
    const v = c.validate && typeof c.validate === "object" ? c.validate : {};
    const validatie = {};
    if (v.pattern) validatie.pattern = v.pattern;
    if (v.minLength !== "" && v.minLength != null) validatie.minLength = Number(v.minLength);
    if (v.maxLength !== "" && v.maxLength != null) validatie.maxLength = Number(v.maxLength);
    if (v.min !== "" && v.min != null) validatie.minimum = Number(v.min);
    if (v.max !== "" && v.max != null) validatie.maximum = Number(v.max);
    if (v.customMessage) validatie.foutmelding = v.customMessage;
    if (Object.keys(validatie).length) veld.validatie = validatie;
    const validatieRest = Object.fromEntries(Object.entries(v).filter(([k, w]) => !["required", "pattern", "minLength", "maxLength", "min", "max", "customMessage"].includes(k) && !leeg(w)));
    if (Object.keys(validatieRest).length) {
      bewaar("validate", validatieRest, validatieRest.custom ? "validatie in JavaScript" : "validatie");
      if (validatieRest.custom) meld(vol, "FORMIO-JS", "eigen validatie in JavaScript is niet vertaald");
    }

    // Berekende waarde. Een beginwaarde in code is alleen een afleiding als de invuller hem niet kan wijzigen.
    for (const [naam, vast] of [["calculateValue", true], ["customDefaultValue", veld.verborgen || veld.readonly]]) {
      if (!c[naam]) continue;
      const a = vast && !veld.afleiding ? afleidingUitJs(c[naam]) : null;
      if (a) {
        veld.afleiding = a.afleiding;
        tel(verslag.vertaald, `afleiding ${a.afleiding.soort}`);
        if (a.verlies) {
          bewaar(naam, c[naam], "berekening in JavaScript (deels vertaald)");
          meld(vol, "FORMIO-AFLEIDING", `${a.verlies} valt weg: de afleiding geeft alleen de datum`);
        }
      } else {
        bewaar(naam, c[naam], "berekening in JavaScript");
        meld(vol, "FORMIO-JS", `${naam} is niet vertaald: ${plat(c[naam]).slice(0, 80)}`);
      }
    }

    for (const [k, w] of Object.entries(rest(c))) {
      overig[k] = w;
      if (k === "logic") { tel(verslag.bewaard, "logica (verplicht of uitgeschakeld onder voorwaarde)"); meld(vol, "FORMIO-LOGICA", "logica onder voorwaarde is niet vertaald"); }
      else if (k === "dataSrc" && w !== "values") { tel(verslag.bewaard, "keuzelijst uit een API of code"); meld(vol, "FORMIO-KEUZELIJST", `keuzelijst met dataSrc "${w}" is niet vertaald`); }
    }
    tel(verslag.vertaald, `veld ${type}`);
    return [{ ...veld, formioType: type, ...overig }];
  };

  /** Component → elementen, met `conditioneel` eromheen als hij onder voorwaarde getoond wordt. */
  const zetOmMetConditie = (c, voorvoegsel, { relatief = false } = {}) => {
    if (!c || typeof c !== "object") return [];
    let elementen = zetOm(c, voorvoegsel);
    if (relatief) {
      // Binnen een lijst: het veld is relatief aan de bron van de lijst, zoals in elke lijst.
      elementen = elementen.map((el) => (el.type === "veld" ? (({ bron: _b, bronPad: _p, ...r }) => ({ ...r, veld: c.key }))(el) : el));
    }
    if (!elementen.length) return [];
    const vol = volleSleutel(c, voorvoegsel);
    let conditie = null;
    const extra = {};
    if (c.customConditional) {
      conditie = conditieUitJs(c.customConditional);
      if (conditie) tel(verslag.vertaald, "tonen-als uit JavaScript");
      else {
        extra.customConditional = c.customConditional;
        tel(verslag.bewaard, "tonen-als in JavaScript");
        meld(vol, "FORMIO-JS", `tonen-als is niet vertaald: ${plat(c.customConditional).slice(0, 80)}`);
      }
    }
    const eenvoudig = c.conditional && typeof c.conditional === "object" ? c.conditional : null;
    if (eenvoudig && (eenvoudig.when || eenvoudig.json)) {
      const uitEenvoudig = conditie ? null : conditieUitEenvoudig(eenvoudig);
      if (uitEenvoudig) { conditie = uitEenvoudig; tel(verslag.vertaald, "tonen-als"); }
      else if (!conditie || eenvoudig.json) {
        extra.conditional = eenvoudig;
        tel(verslag.bewaard, "tonen-als zonder vergelijkwaarde");
        meld(vol, "FORMIO-CONDITIE", `tonen-als op "${eenvoudig.when || "json"}" is niet vertaald`);
      }
    }
    if (Object.keys(extra).length) elementen = elementen.map((el) => ({ ...el, ...extra }));
    return conditie ? [{ type: "conditioneel", conditie, dan: elementen }] : elementen;
  };

  /** Buren met dezelfde conditie horen in één `conditioneel`. */
  const voegCondities = (elementen) => {
    const uit = [];
    for (const el of elementen) {
      for (const sleutel of ["elementen", "dan"]) if (Array.isArray(el[sleutel])) el[sleutel] = voegCondities(el[sleutel]);
      const vorige = uit[uit.length - 1];
      if (el.type === "conditioneel" && vorige?.type === "conditioneel" && JSON.stringify(vorige.conditie) === JSON.stringify(el.conditie)) vorige.dan.push(...el.dan);
      else uit.push(el);
    }
    return uit;
  };

  const elementen = voegCondities((wortel.components || []).flatMap((c) => zetOmMetConditie(c, "")));
  if (wortel.display && wortel.display !== "form") meld("", "FORMIO-WEERGAVE", `weergave "${wortel.display}" (stappen) is niet vertaald: alles staat op één pagina`);
  return { layout: { type: "formulier", soort: "taak", elementen }, meta: { naam: naam || wortel.title || wortel.name || "" }, verslag };
}

/** Adres-tekst → { bron, pad } (alleen voor adressen die deze lezer zelf maakte). */
function bronUitAdres(adres) {
  const i = adres.indexOf(":");
  return { bron: adres.slice(0, i), pad: adres.slice(i + 1) };
}
