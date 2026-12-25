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
import { leidAf, schrijfKern } from "./toestandsmodel/index.js";
import { Menger, Voorraad } from "./toestandsmodel/menger.js";
import { Scoop, SCOOP_MAX } from "./scoop.js";

/** De frequentie waar de kern op mikt (Hz); de echte is een geheel aantal monsters per rasterpunt. */
export const LIVE_FS = 48000;

/**
 * Wat beide vormen van de live motor delen (in de pagina, of in een AudioWorklet met geluid): de
 * frequentie, het raster, welke uitgangen de kern levert en onder welke naam het scherm ze kent.
 * Het raster van het scherm wordt een geheel aantal monsters: `stap` kan dus iets afwijken van
 * wat gevraagd is.
 * @param {string} netlijst de tekst van `simulatieNetlijst` (.tran/.save worden genegeerd)
 * @param {{knopen: string[], stromen?: string[], stap: number, overbemonster?: number, chips?: Record<string, import("./toestandsmodel/digitaal.js").Chip>}} opties
 *   `overbemonster`: de kern rekent intern op dit veelvoud van 48 kHz en filtert terug (tegen het
 *   terugvouwen van boventonen; nodig voor een filter dat hoog zingt); naar buiten blijft het 48 kHz.
 *   `knopen`: de knopen waarvan het scherm de spanning wil (wat niet in de netlijst voorkomt,
 *   bv. een knoop aan een overgeslagen onderdeel, valt af); `stromen`: in de spelling van
 *   ngspice (`@dd1[id]`); `stap`: het raster van het scherm in seconden.
 *   `chips`: digitale chips die uit een toestandsdiagram rekenen (`digitaleChips`), op de naam van hun
 *   subcircuit. Ze gelden voor de hele run, dus ook na een `wissel`; zonder rekent de motor zoals altijd.
 */
export function liveOpzet(netlijst, { knopen, stromen = [], stap, overbemonster = 1, chips }) {
  const os = Math.max(1, Math.round(overbemonster));
  const perPunt = Math.max(1, Math.round(stap * LIVE_FS));
  const fs = LIVE_FS;
  // De knopen die in de netlijst staan (de regels van onderdelen, zonder commentaar en richtlijnen).
  const inNetlijst = new Set(netlijst.split("\n").filter((r) => r && !/^[*.+]/.test(r)).flatMap((r) => r.split(/[\s(),=]+/)).map((w) => w.toUpperCase()));
  const echte = [...new Set(knopen)].filter((k) => k && k !== "0" && inNetlijst.has(k.toUpperCase()));
  const uitgangen = [...echte, ...stromen];
  const kernOpties = { overbemonster: os };
  // De tussenvorm van een netlijst (met een andere stand); gooit `NietAfleidbaar`.
  // Deelstappen (bij een omklap of een monster zonder oplossing) zo fijn als 32 per monster van 48 kHz:
  // op 4× is één stap al een kwart, dan volstaan er 8.
  const model = (/** @type {string} */ tekst) => leidAf(tekst, { fs: fs * os, uitgangen, inslingeren: 0, chips, deelstappen: Math.max(4, Math.round(32 / os)) });
  /** @type {Set<string>|null} welke termen de vorm heeft; groeit over de standen heen (zie schrijfKern) */
  let termen = null;
  return {
    fs,
    perPunt,
    stap: perPunt / fs,
    uitgangen,
    /** Onder welke naam het scherm elke uitgang verwacht (zoals ngspice ze geeft). */
    namen: [...echte.map((k) => `v(${k.toLowerCase()})`), ...stromen.map((x) => `i(${x.toLowerCase()})`)],
    overbemonster: os,
    /** De opties waarmee `maakKern` en `schrijfJs` de kern van dit model bouwen. */
    kernOpties,
    model,
    /**
     * De kern van een netlijst als vorm en getallen, voor de `Voorraad`. Bij een andere stand van een potmeter
     * is de vorm (op een uitzondering na) dezelfde en zijn alleen de getallen anders.
     */
    kern(/** @type {string} */ tekst) {
      const m = model(tekst);
      if (!termen) {
        // Welke termen er bij een andere stand bij kunnen komen, weten we niet vooraf. Afleiden met de
        // potmeters ergens anders vindt ze; klaar als twee keer achter elkaar niets nieuws komt. Wat later toch
        // nog bij komt, kost één koude kern. Alleen de potmeters: met alle weerstanden anders komen er drie
        // keer zoveel termen, die bij draaien nooit voorkomen en wel rekentijd kosten (stem 0,7 → 1,0 ms per blok).
        termen = new Set();
        schrijfKern(m, { ...kernOpties, termen });
        for (let keer = 0, stil = 0; keer < 12 && stil < 2; keer++) {
          const eerder = termen.size, anders = anderePotmeters(tekst, keer);
          if (anders === tekst) break;
          try { schrijfKern(model(anders), { ...kernOpties, termen }); } catch { /* dan zonder voorbereiding */ }
          stil = keer > 2 && termen.size === eerder ? stil + 1 : 0;
        }
        // Daarna elke potmeter apart naar zijn twee uiteinden, met de rest zoals hij staat (25-12): zo draait een
        // gebruiker ook. De stem met een diode met rs=1 kreeg bij P1 voorbij 0,08 twee termen erbij (een
        // afrondingsrest van 1,8e-30 in het werkpunt) die bij alle potmeters tegelijk verdraaid nooit voorkwamen.
        for (let nr = 0; ; nr++) {
          const laag = eenPotmeter(tekst, nr, 0.001);
          if (laag === tekst) break;
          for (const anders of [laag, eenPotmeter(tekst, nr, 0.999)]) {
            try { schrijfKern(model(anders), { ...kernOpties, termen }); } catch { /* dan zonder voorbereiding */ }
          }
        }
      }
      return schrijfKern(m, { ...kernOpties, termen });
    },
  };
}

/**
 * Dezelfde netlijst met elke potmeter in een andere stand. Een potmeter P1 staat in de netlijst als twee
 * weerstanden, RP1_a en RP1_b (transient.js), met samen zijn waarde. Keer 0 en 1 zijn de uiteinden van de
 * baan (daar komen koppelingen boven de afrondingsgrens die er anders onder blijven), daarna willekeurige
 * standen, steeds dezelfde bij hetzelfde nummer. Er wordt niet mee gerekend.
 * @param {string} tekst
 * @param {number} keer
 */
function anderePotmeters(tekst, keer) {
  let z = 12345 + keer;
  return tekst.replace(/^(R\S+_a \S+ \S+ )([\d.]+(?:e[+-]?\d+)?)\s*\n(R\S+_b \S+ \S+ )([\d.]+(?:e[+-]?\d+)?)(?=\s|$)/gim, (_, a, x, b, y) => {
    z = (z * 16807) % 2147483647;
    const som = Number(x) + Number(y), deel = keer === 0 ? 0.001 : keer === 1 ? 0.999 : 0.01 + (0.98 * z) / 2147483647;
    return `${a}${som * deel}\n${b}${som * (1 - deel)}`;
  });
}

/**
 * Dezelfde netlijst met alleen potmeter nummer `nr` (in de volgorde van de netlijst) op `deel` van zijn baan.
 * Geeft de tekst ongewijzigd terug als er geen potmeter met dat nummer is. Er wordt niet mee gerekend.
 * @param {string} tekst
 * @param {number} nr
 * @param {number} deel
 */
function eenPotmeter(tekst, nr, deel) {
  let k = -1;
  return tekst.replace(/^(R\S+_a \S+ \S+ )([\d.]+(?:e[+-]?\d+)?)\s*\n(R\S+_b \S+ \S+ )([\d.]+(?:e[+-]?\d+)?)(?=\s|$)/gim, (alles, a, x, b, y) => {
    if (++k !== nr) return alles;
    const som = Number(x) + Number(y);
    return `${a}${som * deel}\n${b}${som * (1 - deel)}`;
  });
}

/**
 * De live motor in de pagina: het scherm vraagt telkens een paar rasterpunten verder.
 * @param {string} netlijst
 * @param {{knopen: string[], stromen?: string[], stap: number, overbemonster?: number, chips?: Record<string, import("./toestandsmodel/digitaal.js").Chip>}} opties zie `liveOpzet`
 * @returns {{fs: number, stap: number, namen: string[], werkpunt: boolean, verder: (punten: number, opties?: {extern?: Record<string, ArrayLike<number>>|null}) => Record<string, number[]>,
 *   scoop: (namen: string[], n: number) => void, scoopBeeld: () => Record<string, Float32Array>,
 *   wissel: (netlijst: string, opties?: {glijden?: number}) => string[], toestand: () => any, teller: () => {stappen: number, nietGeconvergeerd: number, deelstappen: number, omklappen: number}}}
 *   `verder` rekent `punten` rasterpunten door en geeft per vector de nieuwe waarden (met `extern`: per
 *   spanningsbron, bv. `VINVOER`, een buffer van `punten × perPunt` monsters die de bron vervangt); `wissel`
 *   zet een netlijst met een andere stand in de plaats (geeft terug wat op nul begon); met
 *   `glijden` (seconden, bv. 0.008 bij een potmeter) vloeit de uitgang in die tijd van de oude naar
 *   de nieuwe stand, anders springt hij meteen om (een schakelaar); `werkpunt`
 *   zegt of de run in het werkpunt begon (anders vanaf nul).
 *   Gooit `NietAfleidbaar` (uit het toestandsmodel) als de schakeling buiten de woordenschat valt.
 */
export function maakLive(netlijst, opties) {
  const opzet = liveOpzet(netlijst, opties);
  const { perPunt, namen } = opzet;
  // Het scherm krijgt per rasterpunt één monster: daar hoeft het filter van het overbemonsteren niet voor.
  const voorraad = new Voorraad();
  const bouw = (/** @type {string} */ tekst, /** @type {any[]} */ bezet = []) => { const { vorm, getallen } = opzet.kern(tekst); const k = voorraad.neem(vorm, getallen, bezet); k.filterAlleen([]); return k; };
  const eerste = bouw(netlijst);
  // Beginnen in het werkpunt, zoals ngspice; lukt dat niet, dan begint de schakeling vanaf nul.
  const werkpunt = eerste.werkpunt();
  // De menger laat een potmeter glijden: oude en nieuwe kern rekenen even naast elkaar (menger.js).
  const menger = new Menger(eerste);
  menger.filterAlleen([]);
  const rijen = namen.map(() => new Float64Array(perPunt));
  const scoop = new Scoop(SCOOP_MAX);
  let scoopNamen = /** @type {string[]} */ ([]);
  return {
    fs: opzet.fs,
    overbemonster: opzet.overbemonster,
    stap: opzet.stap,
    /** Monsters per rasterpunt (de lengte van een externe buffer is punten × perPunt). */
    perPunt,
    namen,
    werkpunt,
    verder(punten, { extern = null } = {}) {
      /** @type {Record<string, number[]>} */
      const uit = Object.fromEntries(namen.map((n) => [n, []]));
      const ex = extern ? Object.entries(extern) : null;
      for (let p = 0; p < punten; p++) {
        menger.blok(perPunt, rijen, ex && Object.fromEntries(ex.map(([naam, b]) => [naam, b.subarray ? b.subarray(p * perPunt, (p + 1) * perPunt) : b.slice(p * perPunt, (p + 1) * perPunt)])));
        for (let k = 0; k < namen.length; k++) uit[namen[k]].push(rijen[k][perPunt - 1]);
        scoop.blok(rijen, perPunt);
      }
      return uit;
    },
    wissel(tekst, { glijden = 0 } = {}) {
      return menger.glijd(bouw(tekst, menger.kernen), Math.round(glijden * opzet.fs));
    },
    /** Van deze vectoren elk monster vasthouden, voor een beeld van `n` monsters (geen: uit). */
    scoop(/** @type {string[]} */ wens, /** @type {number} */ n) {
      scoopNamen = wens.filter((w) => namen.includes(w));
      scoop.zet(scoopNamen.map((w) => namen.indexOf(w)), n);
    },
    /** De laatste monsters per vector. */
    scoopBeeld: () => { const b = scoop.beeld(); return Object.fromEntries(scoopNamen.map((w, k) => [w, b[k]])); },
    toestand: () => menger.toestand(),
    teller: () => { const t = menger.teller; return { stappen: t.stappen, nietGeconvergeerd: t.nietGeconvergeerd, deelstappen: t.deelstappen, omklappen: t.omklappen }; },
  };
}
