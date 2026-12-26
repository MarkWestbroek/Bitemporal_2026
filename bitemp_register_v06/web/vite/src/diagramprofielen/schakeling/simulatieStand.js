// @ts-check
/**
 * schakeling/simulatieStand — kan dit onderdeel rekenen, en waaruit? (vraag Mark, 23-12: "hoe zie ik
 * bij het onderdeel dat het een definitie heeft, of dat er een live-rekenmethode voor bestaat?")
 *
 * Een alleen-lezen regel in de inspector (M3-hook `afgeleideEigenschappen`). Het antwoord wordt niet
 * nagebootst maar geprobeerd: het onderdeel gaat los, met aan elk pootje een eigen net, door
 * dezelfde vertaler (`naarSpice`) en daarna door de afleiding van de live motor (`leidAf`). Zo zegt
 * de regel niets anders dan een run. Hij gaat over het model, niet over de schakeling: of de
 * pootjes echt zijn aangesloten, meldt de run zelf.
 */
import { naarSpice } from "./spice.js";
import { definitieVan } from "./bibliotheek/definitie.js";
import { chipmodelVoor } from "./chipmodellen.js";
import { softwareRef } from "./softwareOnderdeel.js";
import { leidAf } from "./simulatie/toestandsmodel/afleiden.js";

/** @typedef {{waarde: string, uitleg: string, rekent: boolean, live: boolean|null}} Stand */

/** Het onderdeel als schakeling op zichzelf: elk pootjesnummer een eigen net. */
function losVan(element, elements) {
  const bron = elements[element.data?.behuizing] || element;
  /** @type {Record<string, any>} */
  const los = { [bron.id]: bron, [element.id]: element };
  const definitie = definitieVan(element, elements);
  if (definitie) los[definitie.id] ??= definitie;
  const alle = Object.values(elements);
  if (element.data?.behuizing) for (const e of alle) if (e?.data?.behuizing === bron.id) los[e.id] = e;
  for (const p of alle) {
    if (p?.elementType !== "pootje" || !los[p.data?.randVan] || p.data.randVan === definitie?.id) continue;
    const net = `los:net:${p.data?.nummer ?? p.naam}`;
    los[p.id] = p;
    los[net] ??= { id: net, naam: "", elementType: "net", compartimenten: [], data: {} };
    los[`los:draad:${p.id}`] = { id: `los:draad:${p.id}`, elementType: "draad", source: p.id, target: net, data: {} };
  }
  return { los, bron, definitie };
}

/** Kan de live motor deze netlijst afleiden? null = ja, anders de reden. */
function liveReden(uit) {
  const knopen = [...new Set(Object.values(uit.knoopVan))].filter((k) => k && k !== "0");
  // Elke knoop een weerstand naar aarde: een los onderdeel zweeft anders.
  const last = knopen.map((k, i) => `Rlos${i} ${k} 0 1k`).join("\n");
  try {
    leidAf(uit.tekst.replace(/\.end\n$/, `${last}\n.end\n`), { fs: 48000, uitgangen: knopen.slice(0, 1), inslingeren: 0 });
    return null;
  } catch (fout) {
    return /** @type {Error} */ (fout).message;
  }
}

/** @returns {Stand|null} */
function bereken(element, elements) {
  const { los, bron, definitie } = losVan(element, elements);
  if (bron.data?.nietSimuleren) return { waarde: "doet niet mee", uitleg: "het onderdeel is uitgesloten van de simulatie", rekent: false, live: null };
  const uit = naarSpice(los, { titel: "los onderdeel" });
  if (uit.overgeslagen.length) return { waarde: "doet niet mee", uitleg: uit.overgeslagen.map((o) => o.reden).join("; "), rekent: false, live: null };
  const jack = uit.bedienbaar.some((b) => b.soort === "jack");
  const jumper = !jack && uit.kaart.some((r) => /: jumper (open|dicht)$/.test(r));
  if (element.elementType === "stekker" && !jack && !jumper) return null; // een aansluitpunt: geen regel
  if (!uit.kaart.length && !uit.apparaten.length && !uit.bedienbaar.length) return { waarde: "telt niet mee", uitleg: "dit soort onderdeel heeft geen gedrag in de simulatie", rekent: false, live: null };

  // Een softwareonderdeel (1.71.0): de code rekent alleen in de live motor.
  const sw = softwareRef(definitie);
  if (sw && uit.kaart.some((r) => /: software /.test(r))) {
    return { waarde: `software ${sw.bron}${sw.versie ? ` @ ${sw.versie}` : ""} · alleen live`, uitleg: "de code rekent in de live motor, als het artefact geladen is; nauwkeurig (ngspice) staan de uitgangen stil", rekent: true, live: true };
  }
  const sim = { ...(definitie?.data?.sim || {}), ...(bron.data?.sim || {}) };
  const chip = chipmodelVoor(bron);
  const model = definitie?.data?.simModel
    ? `model uit definitie ${definitie.naam || definitie.id}`
    : sim.device || sim.name
      ? (definitie?.data?.sim ? `Sim-velden van definitie ${definitie.naam || definitie.id}` : "eigen Sim-velden")
      : chip
        ? `ingebouwd model${"naam" in chip && chip.naam ? ` ${chip.naam}` : ""}`
        : jack
          ? "schakelcontact: dicht zonder plug"
          : jumper
            ? `jumper: ${uit.bedienbaar.some((b) => b.dicht) ? "van zichzelf dicht" : "open tot je hem dichtzet"}`
          : "standaardmodel";
  const diagram = !!definitie?.data?.toestandsdiagram;
  const reden = liveReden(uit);
  return {
    waarde: `${model} · ${reden ? "alleen nauwkeurig" : "nauwkeurig en live"}`,
    uitleg: [diagram ? "live uit het toestandsdiagram als dat te vertalen is" : "", reden ? `live niet: ${reden}` : ""].filter(Boolean).join("; "),
    rekent: true,
    live: !reden,
  };
}

/** Per model onthouden: de inspector tekent vaker dan het model verandert. @type {WeakMap<object, Map<string, Stand|null>>} */
const geheugen = new WeakMap();

/**
 * De stand van een onderdeel; null als het geen pootjes heeft (dan valt er niets te zeggen).
 * @param {any} element @param {Record<string, any>} elements
 * @returns {Stand|null}
 */
export function simulatieStand(element, elements) {
  if (!element || !elements) return null;
  let per = geheugen.get(elements);
  if (!per) geheugen.set(elements, (per = new Map()));
  // Een definitie uit een gebruikt project kan later binnenkomen, zonder dat dit model verandert.
  const sleutel = `${element.id}|${definitieVan(element, elements) ? "met" : "zonder"}`;
  if (!per.has(sleutel)) {
    let stand = null;
    try {
      if (Object.values(elements).some((p) => p?.elementType === "pootje" && p.data?.randVan === element.id)) stand = bereken(element, elements);
    } catch (fout) {
      stand = { waarde: "niet te bepalen", uitleg: /** @type {Error} */ (fout).message, rekent: false, live: null };
    }
    per.set(sleutel, stand);
  }
  return /** @type {Stand|null} */ (per.get(sleutel));
}

/** M3-hook `afgeleideEigenschappen` van een onderdeel. */
export function simulatieRegel(element, { elements } = {}) {
  const s = simulatieStand(element, elements);
  return s ? [{ key: "simulatie", label: "simulatie", waarde: s.waarde, uitleg: s.uitleg || undefined }] : [];
}
