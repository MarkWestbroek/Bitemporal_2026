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
 * @param {string} netlijst de tekst van `simulatieNetlijst` (.tran/.save worden genegeerd)
 * @param {{knopen: string[], stromen?: string[], stap: number}} opties
 *   `knopen`: de knopen waarvan het scherm de spanning wil; `stromen`: in de spelling van ngspice
 *   (`@dd1[id]`); `stap`: het raster van het scherm in seconden.
 * @returns {{fs: number, stap: number, namen: string[], werkpunt: boolean, verder: (punten: number) => Record<string, number[]>,
 *   wissel: (netlijst: string) => string[], teller: () => {stappen: number, nietGeconvergeerd: number}}}
 *   `verder` rekent `punten` rasterpunten door en geeft per vector de nieuwe waarden; `wissel`
 *   zet een netlijst met een andere stand in de plaats (geeft terug wat op nul begon); `werkpunt`
 *   zegt of de run in het werkpunt begon (anders vanaf nul).
 *   Gooit `NietAfleidbaar` (uit het toestandsmodel) als de schakeling buiten de woordenschat valt.
 */
export function maakLive(netlijst, { knopen, stromen = [], stap }) {
  const perPunt = Math.max(1, Math.round(stap * LIVE_FS));
  const fs = perPunt / stap;
  const uitgangen = [...knopen.filter((k) => k !== "0"), ...stromen];
  // Onder welke naam het scherm elke uitgang verwacht.
  const namen = [...knopen.filter((k) => k !== "0").map((k) => `v(${k.toLowerCase()})`), ...stromen.map((s) => `i(${s.toLowerCase()})`)];
  const bouw = (tekst) => maakKern(leidAf(tekst, { fs, uitgangen, inslingeren: 0 }));
  let kern = bouw(netlijst);
  // Beginnen in het werkpunt, zoals ngspice; lukt dat niet, dan begint de schakeling vanaf nul.
  const werkpunt = kern.werkpunt();
  const rijen = uitgangen.map(() => new Float64Array(perPunt));
  // Tellers van eerdere kernen (na een wissel begint de teller van de nieuwe kern op nul).
  const eerder = { stappen: 0, nietGeconvergeerd: 0 };
  return {
    fs,
    stap,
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
    teller: () => ({ stappen: eerder.stappen + kern.teller.stappen, nietGeconvergeerd: eerder.nietGeconvergeerd + kern.teller.nietGeconvergeerd }),
  };
}
