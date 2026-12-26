// @ts-check
/**
 * softwareOnderdeel — een onderdeel waarvan het gedrag code is (Schakeling 1.71.0; plan 2026-12-14
 * Digitale onderdelen, §6 en stap 5: de onderdeelsoort bij het softwareonderdeel van de live kern).
 *
 * Een kleine microcontroller die een ADSR doet, met de gate als ingang en de CV als uitgang. In het
 * model is dat een gewoon onderdeel (een IC) met een **onderdeeldefinitie** die naar de code wijst:
 *
 *  - `software`: waar het `.wasm`-bestand staat (een pad in de repo van het bouwende project, of een URL);
 *  - `softwareRepo` en `softwareVersie`: de repo en de pin (een commit of tag; bij MusicBrain de
 *    git-commit, er is geen versie per wasm). Plan 2026-12-11, §5.1;
 *  - `softwareInstelling`: per pootje wat afwijkt, en de drempels. Eén regel per pootje:
 *
 *        cv: schaal=5 bits=12 bereik=0..5     de uitgang CV: 1 van de module is 5 V, een DAC van 12 bits over 0–5 V
 *        trig: poort=gate                      het pootje TRIG is de poort `gate` van de module
 *        drempel=2.5 hoog=5 audioVolt=5 uitWeerstand=100
 *        knop attack: bereik=1..2000 eenheid=ms   een knop van de module: zo ver kan hij, in de eenheid van de module
 *        knop loop: schakelaar                  een knop die alleen 0 of 1 is
 *
 *    Zonder regel hoort een pootje bij de poort van de module met dezelfde naam (hoofdletters tellen niet).
 *
 * De **pootjes** zijn die van de definitie. VDD en VSS (ook VCC, V+ en GND, VEE, V−) zijn de voeding;
 * elk ander pootje is een poort van de module. De **tik**, de soort van elke poort (gate, cv, audio) en
 * de knoppen leest de kern uit de module zelf; die staan dus niet in het model. De **knoppen** van één
 * onderdeel zet je in zijn Sim.Params (`data.sim.params`: `attack=10 release=300`), in de eenheid van de
 * module; er wordt niets omgerekend. Bereik en eenheid van een knop staan niet in de module (het ABI kent
 * alleen id en waarde) en dus in de instelling (besluit Mark 26-12, via CC-SPICE). Een knop zonder regel
 * mag: het scherm tekent hem dan zonder bereik. Een stand buiten het bereik wordt de dichtstbijzijnde
 * grens, met een melding.
 *
 * **In de netlijst** (`softwareSubckt`, aangeroepen door spice.js) is het een subcircuit met de pootjes
 * plus vdd en vss, met in elk pootje een plaatshouder van 1 GΩ naar vss. Zo blijven ngspice en KiCad de
 * netlijst lezen; daar staan de uitgangen stil. **Alleen de live motor rekent de code.**
 *
 * **In een worklet** komen geen functies aan. `bronnen` zijn daarom platte gegevens; `softwareUitBronnen`
 * (softwareBron.js, zonder iets van het model) maakt er met de bytes dezelfde chips en code van.
 *
 * **Voor de live run** (`softwareOnderdelen`) krijgt de aanroeper per subcircuit een chip (`chips`, voor
 * `leidAf`) en de code (`extern`, voor `maakKern` of `globalThis.omniumSoftware`). Waar het artefact
 * vandaan komt bepaalt de aanroeper met `artefactVan(verwijzing)`: de bytes van de module, een
 * `WebAssembly.Module`, of iets met `exemplaar()`. Zoals bij `digitaleChips`: **nooit een fout**; wat
 * niet lukt wordt een melding, en dat onderdeel staat dan stil.
 *
 * Puur, op het maken van de module na.
 */
import { definitieVan, definitieRefVan, pootjesVan } from "./bibliotheek/definitie.js";
import { mmbSoftware } from "./simulatie/toestandsmodel/software.js";
import { moduleVan } from "./softwareBron.js";

export { softwareUitBronnen } from "./softwareBron.js";

const kaal = (/** @type {any} */ naam) => String(naam ?? "").replace(/[~{}\s/]/g, "").replace("−", "-").toUpperCase();
const IS_VDD = /^(VDD|VCC|V\+|VPP|\+5V|\+3V3)$/;
const IS_VSS = /^(VSS|GND|V-|VEE|AGND|DGND)$/;
/** De naam van een pootje als poort van het subcircuit. */
const poortNaam = (/** @type {any} */ naam) => kaal(naam).toLowerCase().replace(/\+/g, "p").replace(/-/g, "m").replace(/[^a-z0-9_]/g, "_").replace(/^(\d)/, "p$1");

/**
 * @typedef {{bron: string, repo?: string, versie?: string, projectId?: string}} SoftwareRef
 *   waar het artefact staat, en bij een definitie uit een gebruikt project dat project
 * @typedef {{poort?: string, schaal?: number, bits?: number, bereik?: [number, number]}} PootjeInstelling
 * @typedef {{bereik?: [number, number], eenheid?: string, schakelaar?: boolean}} KnopInstelling
 * @typedef {{pootjes: Record<string, PootjeInstelling>, knoppen: Record<string, KnopInstelling>, drempel?: number, hoog?: number, audioVolt?: number,
 *   uitWeerstand?: number, fouten: string[]}} Instelling
 */

/** De verwijzing naar het artefact van een definitie; null als de definitie geen software is. */
export function softwareRef(definitie, projectId = null) {
  const bron = String(definitie?.data?.software || "").trim();
  if (!bron) return null;
  const repo = String(definitie.data.softwareRepo || "").trim(), versie = String(definitie.data.softwareVersie || "").trim();
  return /** @type {SoftwareRef} */ ({ bron, ...(repo ? { repo } : {}), ...(versie ? { versie } : {}), ...(projectId ? { projectId } : {}) });
}

/**
 * Leest `softwareInstelling`. Een regel `naam: sleutel=waarde …` gaat over een pootje (op zijn
 * poortnaam, kleine letters); een regel zonder naam over het hele onderdeel.
 * @param {string} tekst @returns {Instelling}
 */
export function leesSoftwareInstelling(tekst) {
  /** @type {Instelling} */
  const uit = { pootjes: {}, knoppen: {}, fouten: [] };
  const bereikVan = (/** @type {string} */ w) => {
    const b = /^(-?[\d.,]+)\.\.(-?[\d.,]+)$/.exec(w);
    if (!b) { uit.fouten.push(`bereik=${w}: schrijf laag..hoog, bijvoorbeeld 0..5`); return undefined; }
    const r = /** @type {[number, number]} */ ([getal(b[1], "bereik"), getal(b[2], "bereik")]);
    if (!(r[0] < r[1])) { uit.fouten.push(`bereik=${w}: de laagste waarde moet kleiner zijn dan de hoogste`); return undefined; }
    return r;
  };
  const getal = (/** @type {string} */ w, /** @type {string} */ wat) => {
    const n = Number(String(w).replace(",", "."));
    if (!Number.isFinite(n)) uit.fouten.push(`${wat}=${w} is geen getal`);
    return n;
  };
  for (const ruw of String(tekst || "").split(/\r?\n/)) {
    const regel = ruw.replace(/#.*$/, "").trim();
    if (!regel) continue;
    // Een knop van de module: bereik en eenheid, of een schakelaar (0 of 1). Op het id uit de module, kleine letters.
    const kn = /^knop\s+([^\s=:]+)\s*:\s*(.*)$/i.exec(regel);
    if (kn) {
      const k = (uit.knoppen[kn[1].toLowerCase()] ||= {});
      for (const deel of kn[2].split(/\s+/).filter(Boolean)) {
        const [sl, w] = deel.includes("=") ? [deel.slice(0, deel.indexOf("=")).toLowerCase(), deel.slice(deel.indexOf("=") + 1)] : [deel.toLowerCase(), ""];
        if (sl === "schakelaar" && !w) { k.schakelaar = true; k.bereik = [0, 1]; }
        else if (sl === "bereik") { const b = bereikVan(w); if (b) k.bereik = b; }
        else if (sl === "eenheid" && w) k.eenheid = w;
        else uit.fouten.push(`knop ${kn[1]}: ${deel} ken ik niet (bereik, eenheid, schakelaar)`);
      }
      continue;
    }
    const m = /^([^\s=:]+)\s*:\s*(.*)$/.exec(regel);
    const paren = [...(m ? m[2] : regel).matchAll(/([A-Za-z]+)\s*=\s*(\S+)/g)].map((x) => [x[1].toLowerCase(), x[2]]);
    if (!paren.length) { uit.fouten.push(`niet te lezen: ${regel}`); continue; }
    if (m) {
      const p = (uit.pootjes[poortNaam(m[1])] ||= {});
      for (const [k, w] of paren) {
        if (k === "poort") p.poort = w;
        else if (k === "schaal") p.schaal = getal(w, k);
        else if (k === "bits") p.bits = getal(w, k);
        else if (k === "bereik") {
          const b = bereikVan(w);
          if (b) p.bereik = b;
        } else uit.fouten.push(`${m[1]}: ${k} ken ik niet (poort, schaal, bits, bereik)`);
      }
      if ((p.bits === undefined) !== (p.bereik === undefined)) uit.fouten.push(`${m[1]}: bits en bereik horen bij elkaar`);
    } else {
      for (const [k, w] of paren) {
        if (k === "drempel") uit.drempel = getal(w, k);
        else if (k === "hoog") uit.hoog = getal(w, k);
        else if (k === "audiovolt") uit.audioVolt = getal(w, k);
        else if (k === "uitweerstand") uit.uitWeerstand = getal(w, k);
        else uit.fouten.push(`${k} ken ik niet (drempel, hoog, audioVolt, uitWeerstand)`);
      }
    }
  }
  return uit;
}

/**
 * Het subcircuit van een softwareonderdeel in de netlijst.
 * @param {any} definitie de onderdeeldefinitie (met `data.software`)
 * @param {any[]} pootjes de pootjes van het geplaatste onderdeel
 * @param {string} ref de referentie zoals ze in de netlijst staat (U1)
 * @returns {null | {reden: string} | {naam: string, tekst: string, signaal: any[], vdd: any|null, vss: any|null, artefact: SoftwareRef}}
 *   null als de definitie geen software is. `signaal` zijn de pootjes in de volgorde van de poorten van het
 *   subcircuit; daarna komen vdd en vss.
 */
export function softwareSubckt(definitie, pootjes, ref) {
  const artefact = softwareRef(definitie);
  if (!artefact) return null;
  const opNummer = [...pootjes].sort((a, b) => String(a.data?.nummer ?? a.naam).localeCompare(String(b.data?.nummer ?? b.naam), "en", { numeric: true }));
  const vdd = opNummer.find((p) => IS_VDD.test(kaal(p.naam))) || null, vss = opNummer.find((p) => IS_VSS.test(kaal(p.naam))) || null;
  const signaal = opNummer.filter((p) => !IS_VDD.test(kaal(p.naam)) && !IS_VSS.test(kaal(p.naam)));
  if (!signaal.length) return { reden: "software zonder pootjes: geef de definitie een pootje per poort van de module" };
  const namen = signaal.map((p) => poortNaam(p.naam));
  const dubbel = namen.find((n, i) => !n || namen.indexOf(n) !== i || n === "vdd" || n === "vss");
  if (dubbel !== undefined) return { reden: `software: het pootje ${dubbel || "zonder naam"} staat er twee keer of heeft geen naam; elk pootje is een poort van de module` };
  const naam = `SW_${ref}`.toUpperCase();
  const tekst = [
    `* softwareonderdeel ${ref}: ${artefact.bron}${artefact.versie ? ` @ ${artefact.versie}` : ""} (rekent alleen live; hier een plaatshouder)`.replace(/[^\x20-\x7e]/g, "_"),
    `.subckt ${naam} ${namen.join(" ")} vdd vss`,
    ...namen.map((n) => `R${n} ${n} vss 1G`),
    `.ends ${naam}`,
  ].join("\n");
  return { naam, tekst, signaal, vdd, vss, artefact };
}

/** De pootjes die een definitie als software zou krijgen: voor de controle van een definitie zonder onderdeel. */
export function softwarePoorten(definitie) {
  return pootjesVan(definitie).filter((p) => !IS_VDD.test(kaal(p.naam)) && !IS_VSS.test(kaal(p.naam))).map((p) => poortNaam(p.naam));
}

/**
 * @typedef {{subckt: string, onderdeel: string, reden: string}} Melding
 * @typedef {import("./softwareBron.js").SoftwareBron} SoftwareBron  waar een onderdeel uit rekent: platte gegevens
 */

/**
 * De softwareonderdelen in een netlijst, klaar voor de live motor.
 * @param {Record<string, any>} elements het model van de schakeling (het hele project mag)
 * @param {string} netlijst de netlijst die de motor rekent (van `naarSpice`)
 * @param {(ref: SoftwareRef) => (BufferSource | WebAssembly.Module | {exemplaar: () => any} | null | undefined)} artefactVan
 * @param {{maak?: typeof mmbSoftware}} [opties] `maak`: de laag om de module (standaard die van MusicBrain)
 * @returns {{chips: Record<string, any>, extern: Record<string, Function>, software: Record<string, ReturnType<typeof mmbSoftware>>,
 *   meldingen: Melding[], bronnen: Record<string, SoftwareBron>}}
 *   `software[subckt]` is wat `mmbSoftware` gaf: daarmee verdraait het scherm een knop (`zetKnop`).
 */
export function softwareOnderdelen(elements, netlijst, artefactVan, { maak = mmbSoftware } = {}) {
  /** @type {ReturnType<typeof softwareOnderdelen>} */
  const uit = { chips: {}, extern: {}, software: {}, meldingen: [], bronnen: {} };
  const regels = String(netlijst || "").split(/\r?\n/);
  /** ref → de naam van het subcircuit op zijn X-regel */
  const xRegels = new Map(regels.map((r) => /^\s*X(\S+)\s+(?:.*\s)?(\S+)\s*$/i.exec(r)).filter(Boolean).map((m) => [/** @type {any} */ (m)[1].toUpperCase(), /** @type {any} */ (m)[2].toUpperCase()]));
  /** @type {Map<string, string[]>} */
  const subckts = new Map();
  for (const r of regels) {
    const m = /^\s*\.subckt\s+(\S+)\s*(.*)$/i.exec(r);
    if (m) subckts.set(m[1].toUpperCase(), m[2].split(/\s+/).filter((p) => p && !p.includes("=")).map((p) => p.toLowerCase()));
  }
  const refVan = (/** @type {any} */ e) => String(e.data?.referentie || e.naam || e.id).replace(/\+/g, "P").replace(/[-−]/g, "M").replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "N$1").toUpperCase();
  /** Een module wordt één keer gecompileerd, ook met tien onderdelen. @type {Map<any, any>} */
  const gecompileerd = new Map();
  const gedaan = new Set();

  for (const e of Object.values(elements || {})) {
    if (!e || e.elementType === "pootje" || e.elementType === "draad" || e.elementType === "onderdeeldefinitie") continue;
    const behuizing = e.data?.behuizing || e.id;
    if (gedaan.has(behuizing)) continue;
    const def = definitieVan(e, elements);
    const artefact = softwareRef(def, definitieRefVan(e, elements)?.projectId || null);
    if (!artefact) continue;
    gedaan.add(behuizing);
    const bron = elements[behuizing] || e;
    const subckt = xRegels.get(refVan(bron));
    if (!subckt) continue;
    const onderdeel = String(bron.data?.referentie || bron.naam || bron.id);
    const melding = (/** @type {string} */ reden) => { uit.meldingen.push({ subckt, onderdeel, reden }); };
    try {
      if (uit.chips[subckt]) { melding("twee softwareonderdelen delen dit subcircuit; alleen het eerste rekent"); continue; }
      const poorten = (subckts.get(subckt) || []).filter((p) => p !== "vdd" && p !== "vss");
      if (!poorten.length) { melding(`het subcircuit ${subckt} staat niet in de netlijst`); continue; }
      const module = moduleVan(artefactVan(artefact), artefact, gecompileerd);
      const inst = leesSoftwareInstelling(def.data.softwareInstelling);
      for (const f of inst.fouten) melding(`instelling: ${f}`);
      // Wat de module is: haar poorten en knoppen.
      const kale = maak(/** @type {any} */ (module));
      const opId = new Map(kale.poorten.map((p) => [p.id.toLowerCase(), p]));
      /** @type {Record<string, string>} */ const pinnen = {};
      /** @type {Record<string, number>} */ const schaal = {};
      /** @type {Record<string, any>} */ const adc = {};
      /** @type {Record<string, any>} */ const dac = {};
      /** @type {SoftwareBron["poorten"]} */ const gekoppeld = [];
      const mist = [];
      for (const pootje of poorten) {
        const eigen = inst.pootjes[pootje] || {};
        const p = opId.get(String(eigen.poort || pootje).toLowerCase());
        if (!p) { mist.push(eigen.poort ? `${pootje} (poort ${eigen.poort})` : pootje); continue; }
        if (pinnen[p.id]) { mist.push(`${pootje} (poort ${p.id} hangt al aan ${pinnen[p.id]})`); continue; }
        pinnen[p.id] = pootje;
        if (eigen.schaal !== undefined) schaal[p.id] = eigen.schaal;
        if (eigen.bits !== undefined && eigen.bereik) (p.richting === "in" ? adc : dac)[p.id] = { bits: eigen.bits, bereik: eigen.bereik };
        gekoppeld.push({ pootje, poort: p.id, soort: p.soort, richting: p.richting });
      }
      if (mist.length) { melding(`de module ${kale.type} heeft geen poort voor ${mist.join(", ")}; ze heeft ${kale.poorten.map((p) => p.id).join(", ")}`); continue; }
      // De knoppen van dit onderdeel: Sim.Params van de definitie, dan van het onderdeel.
      const params = [def.data?.sim?.params, bron.data?.sim?.params, e.data?.sim?.params].map((t) => String(t || "")).join(" ");
      /** @type {Record<string, number>} */ const knoppen = {};
      for (const m of params.matchAll(/([A-Za-z_][\w.]*)\s*=\s*(-?[\d.]+(?:e-?\d+)?)/gi)) {
        const k = kale.knoppen.find((x) => x.id.toLowerCase() === m[1].toLowerCase());
        if (k) knoppen[k.id] = Number(m[2]);
      }
      // Bereik en eenheid uit de instelling; een stand buiten het bereik wordt de dichtstbijzijnde grens.
      const knopVan = (/** @type {string} */ id) => inst.knoppen[id.toLowerCase()] || {};
      for (const id of Object.keys(inst.knoppen)) if (!kale.knoppen.some((x) => x.id.toLowerCase() === id)) melding(`instelling: de module ${kale.type} heeft geen knop ${id}; ze heeft ${kale.knoppen.map((x) => x.id).join(", ") || "geen knoppen"}`);
      for (const [id, w] of Object.entries(knoppen)) {
        const b = knopVan(id).bereik;
        if (!b || (w >= b[0] && w <= b[1])) continue;
        knoppen[id] = w < b[0] ? b[0] : b[1];
        melding(`knop ${id} staat op ${w}, buiten zijn bereik ${b[0]} tot ${b[1]}; hij rekent met ${knoppen[id]}`);
      }
      const opties = {
        naam: subckt, poorten: Object.keys(pinnen), pinnen, knoppen, schaal, adc, dac,
        ...(inst.drempel !== undefined ? { drempel: inst.drempel } : {}), ...(inst.hoog !== undefined ? { hoog: inst.hoog } : {}),
        ...(inst.audioVolt !== undefined ? { audioVolt: inst.audioVolt } : {}), ...(inst.uitWeerstand !== undefined ? { uitWeerstand: inst.uitWeerstand } : {}),
      };
      const sw = maak(/** @type {any} */ (module), opties);
      uit.chips[subckt] = sw.chip;
      Object.assign(uit.extern, sw.extern);
      uit.software[subckt] = sw;
      uit.bronnen[subckt] = {
        onderdeel, element: bron.id, naam: String(def.naam || subckt), artefact, type: sw.type, tik: sw.tik, poorten: gekoppeld,
        knoppen: sw.knoppen.map((k) => {
          const i = knopVan(k.id);
          return { id: k.id, sleutel: `${bron.id}#${k.id}`, waarde: k.waarde, soort: /** @type {"knop"|"schakelaar"} */ (i.schakelaar ? "schakelaar" : "knop"), ...(i.bereik ? { bereik: i.bereik } : {}), ...(i.eenheid ? { eenheid: i.eenheid } : {}) };
        }),
        opties,
      };
    } catch (fout) {
      melding(String(/** @type {any} */ (fout)?.message || fout));
    }
  }
  return uit;
}
