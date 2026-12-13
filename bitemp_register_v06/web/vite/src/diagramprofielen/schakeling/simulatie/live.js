// @ts-check
/**
 * live — een schakeling laten doorlopen op het toestandsmodel (de tweede rekenmotor, ADR-0019;
 * plan "Live simulatie van een schakeling" §8.5–8.6). Waar `spiceMotor.js` een hele run uitrekent,
 * rekent deze motor per monster met de klok mee: het scherm vraagt telkens een paar rasterpunten
 * verder, en een bediening is een nieuwe afleiding die de toestand van de oude kern overneemt.
 *
 * De kern rekent op zijn eigen frequentie (rond 48 kHz); het scherm krijgt per rasterpunt het
 * laatste monster, onder dezelfde vectornamen als ngspice ze geeft (`v(n3)`, `i(@dd1[id])`),
 * zodat de weergaven niet weten welke motor er rekent.
 */
import { leidAf, maakKern } from "./toestandsmodel/index.js";

/** De frequentie waar de kern op mikt (Hz); de echte is een geheel aantal monsters per rasterpunt. */
export const LIVE_FS = 48000;

/**
 * Wat beide vormen van de live motor delen (in de pagina, of in een AudioWorklet met geluid): de
 * frequentie, het raster, welke uitgangen de kern levert en onder welke naam het scherm ze kent.
 * Het raster van het scherm wordt een geheel aantal monsters: `stap` kan dus iets afwijken van
 * wat gevraagd is.
 * @param {string} netlijst de tekst van `simulatieNetlijst` (.tran/.save worden genegeerd)
 * @param {{knopen: string[], stromen?: string[], stap: number, overbemonster?: number}} opties
 *   `overbemonster`: de kern rekent intern op dit veelvoud van 48 kHz en filtert terug (tegen het
 *   terugvouwen van boventonen; nodig voor een filter dat hoog zingt); naar buiten blijft het 48 kHz.
 *   `knopen`: de knopen waarvan het scherm de spanning wil (wat niet in de netlijst voorkomt,
 *   bv. een knoop aan een overgeslagen onderdeel, valt af); `stromen`: in de spelling van
 *   ngspice (`@dd1[id]`); `stap`: het raster van het scherm in seconden.
 */
export function liveOpzet(netlijst, { knopen, stromen = [], stap, overbemonster = 1 }) {
  const os = Math.max(1, Math.round(overbemonster));
  const perPunt = Math.max(1, Math.round(stap * LIVE_FS));
  const fs = LIVE_FS;
  // De knopen die in de netlijst staan (de regels van onderdelen, zonder commentaar en richtlijnen).
  const inNetlijst = new Set(netlijst.split("\n").filter((r) => r && !/^[*.+]/.test(r)).flatMap((r) => r.split(/[\s(),=]+/)).map((w) => w.toUpperCase()));
  const echte = [...new Set(knopen)].filter((k) => k && k !== "0" && inNetlijst.has(k.toUpperCase()));
  const uitgangen = [...echte, ...stromen];
  return {
    fs,
    perPunt,
    stap: perPunt / fs,
    uitgangen,
    /** Onder welke naam het scherm elke uitgang verwacht (zoals ngspice ze geeft). */
    namen: [...echte.map((k) => `v(${k.toLowerCase()})`), ...stromen.map((x) => `i(${x.toLowerCase()})`)],
    overbemonster: os,
    /** De opties waarmee `maakKern` en `schrijfJs` de kern van dit model bouwen. */
    kernOpties: { overbemonster: os },
    /** De tussenvorm van een netlijst (met een andere stand); gooit `NietAfleidbaar`. */
    model: (/** @type {string} */ tekst) => leidAf(tekst, { fs: fs * os, uitgangen, inslingeren: 0 }),
  };
}

/**
 * De live motor in de pagina: het scherm vraagt telkens een paar rasterpunten verder.
 * @param {string} netlijst
 * @param {{knopen: string[], stromen?: string[], stap: number}} opties zie `liveOpzet`
 * @returns {{fs: number, stap: number, namen: string[], werkpunt: boolean, verder: (punten: number) => Record<string, number[]>,
 *   wissel: (netlijst: string) => string[], toestand: () => any, teller: () => {stappen: number, nietGeconvergeerd: number}}}
 *   `verder` rekent `punten` rasterpunten door en geeft per vector de nieuwe waarden; `wissel`
 *   zet een netlijst met een andere stand in de plaats (geeft terug wat op nul begon); `werkpunt`
 *   zegt of de run in het werkpunt begon (anders vanaf nul).
 *   Gooit `NietAfleidbaar` (uit het toestandsmodel) als de schakeling buiten de woordenschat valt.
 */
export function maakLive(netlijst, opties) {
  const opzet = liveOpzet(netlijst, opties);
  const { perPunt, namen } = opzet;
  // Het scherm krijgt per rasterpunt één monster: daar hoeft het filter van het overbemonsteren niet voor.
  const bouw = (tekst) => { const k = maakKern(opzet.model(tekst), opzet.kernOpties); k.filterAlleen([]); return k; };
  let kern = bouw(netlijst);
  // Beginnen in het werkpunt, zoals ngspice; lukt dat niet, dan begint de schakeling vanaf nul.
  const werkpunt = kern.werkpunt();
  const rijen = namen.map(() => new Float64Array(perPunt));
  // Tellers van eerdere kernen (na een wissel begint de teller van de nieuwe kern op nul).
  const eerder = { stappen: 0, nietGeconvergeerd: 0 };
  return {
    fs: opzet.fs,
    overbemonster: opzet.overbemonster,
    stap: opzet.stap,
    namen,
    werkpunt,
    verder(punten) {
      /** @type {Record<string, number[]>} */
      const uit = Object.fromEntries(namen.map((n) => [n, []]));
      for (let p = 0; p < punten; p++) {
        kern.blok(perPunt, rijen);
        for (let k = 0; k < namen.length; k++) uit[namen[k]].push(rijen[k][perPunt - 1]);
      }
      return uit;
    },
    wissel(tekst) {
      const nieuw = bouw(tekst);
      const opNul = nieuw.neemOver(kern.toestand());
      eerder.stappen += kern.teller.stappen;
      eerder.nietGeconvergeerd += kern.teller.nietGeconvergeerd;
      kern = nieuw;
      return opNul;
    },
    toestand: () => kern.toestand(),
    teller: () => ({ stappen: eerder.stappen + kern.teller.stappen, nietGeconvergeerd: eerder.nietGeconvergeerd + kern.teller.nietGeconvergeerd }),
  };
}
