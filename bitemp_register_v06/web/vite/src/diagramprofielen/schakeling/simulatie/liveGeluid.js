// @ts-check
/**
 * liveGeluid — de live motor (live.js) in een AudioWorklet, met geluid. De kern rekent op de
 * audiodraad, 128 monsters per blok op 48 kHz: het monster van de knoop waar je naar luistert gaat
 * naar de uitgang, en per rasterpunt van het scherm gaat één monster van elke uitgang terug naar
 * de pagina. De audioklok is hier de klok van de simulatie.
 *
 * De afleiding gebeurt in de pagina (daar hoort ook de foutmelding van een schema dat niet kan);
 * de worklet krijgt de kern als vorm (tekst) en getallen (`schrijfKern`) en bouwt hem met
 * `new Function`. Een nieuwe stand is een kern met andere getallen die de toestand van de oude
 * overneemt (`neemOver`), in de worklet; bij een potmeter vloeien oude en nieuwe kern even in elkaar
 * over (`Menger`, toestandsmodel/menger.js). De vorm is dan meestal dezelfde: de pagina stuurt hem maar
 * één keer, en de worklet houdt er een paar warme kernen van klaar (`Voorraad`, zelfde bestand).
 *
 * Keten: kern → (compressie, als die aan staat; zie gelijkmaker.js) → 20 Hz hoogdoorlaat (de
 * gelijkspanning eraf) → (luidsprekerkast, als die gekozen is; zie luisterKast.js) → volume →
 * begrenzer → uitgang.
 * Opnemen (`neemOp`): de worklet stuurt de monsters van de kern (vóór volume en begrenzer) mee met
 * de rasterpunten; `opnameWav.js` maakt er een wav van.
 */
import { liveOpzet } from "./live.js";
import { Menger, Voorraad } from "./toestandsmodel/menger.js";
import { Stuur } from "./stuurspanning.js";
import { Scoop, SCOOP_MAX } from "./scoop.js";
import { Testklank, KLANKVORMEN } from "./testklank.js";
import { Gelijkmaker } from "./gelijkmaker.js";
import { maakKast } from "./luisterKast.js";

/** Volt die bij volume 1 vol uitsturen geeft (vóór de begrenzer). */
export const GELUID_VOL_VOLT = 5;

/** Hooguit zo lang (ms) rekent de worklet zijn kernen warm voor het geluid begint (zie `Voorraad.warmOp`). */
const OPWARMEN_MS = 900;

// De processor, als tekst: een worklet-module laadt geen modules van de bundel. De menger gaat
// mee als tekst (een klasse-uitdrukking, dus ook goed als de bundel haar hernoemt).
export const PROCESSOR = `
const Menger = ${Menger.toString()};
const Voorraad = ${Voorraad.toString()};
const Stuur = ${Stuur.toString()};
const Scoop = ${Scoop.toString()};
const Testklank = ${Testklank.toString()};
const Gelijkmaker = ${Gelijkmaker.toString()};
class OmniumLiveKern extends AudioWorkletProcessor {
  constructor(opties) {
    super();
    const p = opties.processorOptions;
    this.per = p.perPunt; this.luister = p.luister; this.schaal = p.schaal;
    this.voorraad = new Voorraad(); this.vormen = new Map();
    this.menger = null; this.loopt = false; this.rijen = []; this.inPunt = 0; this.partij = []; this.blokken = 0;
    this.neem = false; this.opname = [];
    this.ruis = 0; this.extern = new Float64Array(128); this.klank = new Testklank();
    this.gelijk = new Gelijkmaker(); this.gelijk.zet(!!p.compressie);
    this.stuur = new Stuur(p.fs || 48000);
    this.scoop = new Scoop(${SCOOP_MAX}); this.scoopBlokken = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.soort === "kern") {
        try {
          if (d.vorm) this.vormen.set(d.nr, d.vorm);
          const k = this.voorraad.neem(this.vormen.get(d.nr), d.getallen, this.menger ? this.menger.kernen : []);
          // De eerste kern: nu, voor er geluid is, de hele voorraad warm rekenen; daarna begint hij als nieuw.
          if (!this.menger) { this.voorraad.warmOp(d.toestand, [this.luister], d.opwarmen || 0); k.opnieuw(d.getallen); }
          if (d.toestand) k.zetToestand(d.toestand);
          if (this.menger && !d.toestand) this.menger.glijd(k, d.glijden || 0);
          else this.menger = new Menger(k);
          this.menger.filterAlleen([this.luister]);
          this.rijen = Array.from({ length: k.y.length }, () => new Float64Array(128));
          this.port.postMessage({ soort: "klaar" });
        } catch (fout) { this.port.postMessage({ soort: "fout", fout: String((fout && fout.message) || fout) }); }
      } else if (d.soort === "software") {
        // De code van de softwareonderdelen: hier opnieuw gemaakt uit platte gegevens en de bytes van de
        // module, vóór de eerste kern. De kern vraagt haar op via globalThis.omniumSoftware.
        let meldingen;
        try {
          const r = globalThis.softwareUitBronnen(d.bronnen, (ref) => d.artefacten[ref.bron + (ref.versie ? "@" + ref.versie : "")]);
          globalThis.omniumSoftware = r.extern; this.software = r.software; meldingen = r.meldingen;
        } catch (fout) { meldingen = [{ subckt: "", onderdeel: "Software", reden: String((fout && fout.message) || fout) }]; }
        this.port.postMessage({ soort: "software", meldingen });
      } else if (d.soort === "knop") {
        const sw = this.software && this.software[d.subckt];
        if (sw) { try { sw.zetKnop(d.id, d.waarde); } catch (fout) { /* een knop die de module niet heeft */ } }
      } else if (d.soort === "loop") this.loopt = !!d.aan;
      else if (d.soort === "luister") { this.luister = d.index; if (this.menger) this.menger.filterAlleen([d.index]); }
      else if (d.soort === "ruis") this.ruis = d.ampl || 0;
      else if (d.soort === "klank") this.klank.zet(d.klank);
      else if (d.soort === "compressie") this.gelijk.zet(d.aan);
      else if (d.soort === "fragment") this.klank.zetFragment(d.monsters, d.rate);
      else if (d.soort === "vast") this.stuur.vast = d.waarden || {};
      else if (d.soort === "dac") this.stuur.dac = d.dac || {};
      else if (d.soort === "lfo") this.stuur.lfo = d.lfo || null;
      else if (d.soort === "scoop") this.scoop.zet(d.index, d.n);
      else if (d.soort === "neem") {
        this.neem = !!d.aan;
        if (!this.neem) { this.port.postMessage({ soort: "opname", stukken: this.opname, klaar: true }); this.opname = []; }
      }
    };
  }
  process(_in, uit) {
    const kanaal = uit[0][0], n = kanaal.length;
    if (!this.menger || !this.loopt) return true;
    if (this.rijen.length && this.rijen[0].length < n) this.rijen = this.rijen.map(() => new Float64Array(n));
    // Externe ingangen: witte ruis op VINVOER (de invoer "ruis", gelijkmatig tussen ±ampl), of een snaar
    // of een fragment (testklank.js), en vaste
    // waarden per blok (de poort en de stuurspanningen van een toets of midi-keyboard: VGATE, VCV, …),
    // met de digitale LFO erbij en door de DAC van elke poort (stuurspanning.js).
    let extern = null;
    if (this.ruis > 0) {
      if (this.extern.length < n) this.extern = new Float64Array(n);
      for (let i = 0; i < n; i++) this.extern[i] = (Math.random() * 2 - 1) * this.ruis;
      extern = { VINVOER: this.extern };
    } else if (this.klank.aan) {
      if (this.extern.length < n) this.extern = new Float64Array(n);
      this.klank.vul(this.extern, n, sampleRate);
      extern = { VINVOER: this.extern };
    }
    const stuur = this.stuur.blok(n);
    if (stuur) for (const naam in stuur) (extern ||= {})[naam] = stuur[naam];
    if (extern) this.menger.blok(n, this.rijen, extern);
    else this.menger.blok(n, this.rijen);
    const r = this.rijen[this.luister];
    if (r) for (let i = 0; i < n; i++) { const w = r[i] * this.schaal; kanaal[i] = w === w ? w : 0; }
    if (this.neem) this.opname.push(Float32Array.from(kanaal));
    // Compressie alleen voor het oor: na de opname, en de meters en de scoop lezen de kern zelf.
    if (this.gelijk.aan) this.gelijk.doe(kanaal, n, sampleRate);
    // De golfvorm voor de scoop: elk monster van de gekozen uitgangen, ongeveer 23 beelden per seconde.
    if (this.scoop.index.length) {
      this.scoop.blok(this.rijen, n);
      if (++this.scoopBlokken >= 16) {
        this.scoopBlokken = 0;
        const beeld = this.scoop.beeld();
        this.port.postMessage({ soort: "scoop", index: this.scoop.index, beeld }, beeld.map((b) => b.buffer));
      }
    }
    for (let i = 0; i < n; i++) {
      if (++this.inPunt >= this.per) {
        this.inPunt = 0;
        const punt = new Float64Array(this.rijen.length);
        for (let k = 0; k < punt.length; k++) punt[k] = this.rijen[k][i];
        this.partij.push(punt);
      }
    }
    if (++this.blokken >= 4 && this.partij.length) {
      this.blokken = 0;
      this.port.postMessage({ soort: "punten", punten: this.partij, nietGeconvergeerd: this.menger.teller.nietGeconvergeerd });
      this.partij = [];
      if (this.opname.length) { this.port.postMessage({ soort: "opname", stukken: this.opname }); this.opname = []; }
    }
    return true;
  }
}
registerProcessor("omnium-live-kern", OmniumLiveKern);
`;

/**
 * De live motor met geluid starten. Vraagt een gebaar van de gebruiker (een klik) vlak ervoor:
 * de browser laat anders geen geluid toe.
 * @param {string} netlijst
 * @param {{knopen: string[], stromen?: string[], stap: number, overbemonster?: number, chips?: Record<string, import("./toestandsmodel/digitaal.js").Chip>, toestand?: any, luister?: string|null, volume?: number,
 *   opPunten: (nieuw: Record<string, number[]>, nietGeconvergeerd: number) => void, opScoop?: (beeld: Record<string, Float32Array>) => void, opFout: (fout: string) => void}} opties
 *   `toestand`: waar de kern begint (van een kern uit dezelfde netlijst); `luister`: de vectornaam
 *   (`v(n2)`) die naar de uitgang gaat; `opPunten`: de rasterpunten voor het scherm, per partij.
 */
export async function maakLiveGeluid(netlijst, { knopen, stromen, stap, overbemonster, chips, software = null, toestand, luister = null, volume = 0.2, compressie = false, kast = "geen", opPunten, opScoop, opFout, opSoftware }) {
  const opzet = liveOpzet(netlijst, { knopen, stromen, stap, overbemonster, chips });
  /** @type {Map<string, number>} de vormen die de worklet al heeft */
  const vormen = new Map();
  /** Het bericht met een kern: de vorm alleen als de worklet hem nog niet kent. */
  const kernBericht = (/** @type {string} */ tekst) => {
    const { vorm, getallen } = opzet.kern(tekst);
    const bekend = vormen.has(vorm);
    if (!bekend) vormen.set(vorm, vormen.size);
    return { soort: "kern", nr: vormen.get(vorm), vorm: bekend ? undefined : vorm, getallen: Float64Array.from(getallen) };
  };
  const eerste = kernBericht(netlijst); // gooit NietAfleidbaar vóór er een AudioContext is
  const Ctx = /** @type {typeof AudioContext} */ (window.AudioContext || /** @type {any} */ (window).webkitAudioContext);
  const ctx = new Ctx({ sampleRate: opzet.fs, latencyHint: "interactive" });
  if (ctx.sampleRate !== opzet.fs) {
    await ctx.close();
    throw new Error(`De geluidsuitgang draait op ${ctx.sampleRate} Hz; de live motor rekent op ${opzet.fs} Hz.`);
  }
  // Met softwareonderdelen gaat hun laag (als tekst, van het scherm) voorop: de worklet laadt geen modules.
  const url = URL.createObjectURL(new Blob([software?.tekst ? `${software.tekst}\n` : "", PROCESSOR], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const index = (/** @type {string|null} */ naam) => (naam ? opzet.namen.indexOf(naam.toLowerCase()) : -1);
  const knoop = new AudioWorkletNode(ctx, "omnium-live-kern", {
    numberOfInputs: 0,
    outputChannelCount: [1],
    processorOptions: { perPunt: opzet.perPunt, luister: index(luister), schaal: 1 / GELUID_VOL_VOLT, fs: opzet.fs, compressie },
  });
  const hoog = new BiquadFilterNode(ctx, { type: "highpass", frequency: 20 });
  const sterkte = new GainNode(ctx, { gain: volume });
  const begrenzer = new DynamicsCompressorNode(ctx, { threshold: -6, knee: 6, ratio: 20, attack: 0.002, release: 0.1 });
  const meter = new AnalyserNode(ctx, { fftSize: 1024 });
  const kastje = maakKast(ctx);
  kastje.zet(kast);
  knoop.connect(hoog).connect(kastje.ingang);
  kastje.uitgang.connect(sterkte).connect(begrenzer).connect(meter).connect(ctx.destination);
  const venster = new Float32Array(meter.fftSize);
  let warm = (/** @type {string|null} */ _fout) => {};
  /** @type {Promise<string|null>} de eerste kern rekent (null), of de worklet kon hem niet maken (de fout) */
  const isWarm = new Promise((klaar) => { warm = klaar; });
  let gestart = false;
  knoop.port.onmessage = (e) => {
    const d = e.data;
    if (d.soort === "klaar") return warm(null);
    if (d.soort === "software") return opSoftware?.(d.meldingen);
    if (d.soort === "fout") return gestart ? opFout(d.fout) : warm(d.fout);
    if (d.soort === "opname") {
      if (opname) opname.stukken.push(...d.stukken);
      if (d.klaar && opname) { const o = opname; opname = null; o.klaar(); }
      return;
    }
    if (d.soort === "scoop") return opScoop?.(Object.fromEntries(d.index.map((/** @type {number} */ i, /** @type {number} */ k) => [opzet.namen[i], d.beeld[k]])));
    if (d.soort !== "punten") return;
    /** @type {Record<string, number[]>} */
    const nieuw = Object.fromEntries(opzet.namen.map((n) => [n, []]));
    for (const punt of d.punten) for (let k = 0; k < opzet.namen.length; k++) nieuw[opzet.namen[k]].push(punt[k]);
    opPunten(nieuw, d.nietGeconvergeerd);
  };
  // Wachten tot de kernen warm zijn, met de klok stil (`loop` zet hem aan): anders telt de browser het
  // opwarmen als onderbrekingen.
  await ctx.suspend();
  // De softwareonderdelen eerst: de kern die hierna komt vraagt hun code op bij het bouwen.
  if (software) knoop.port.postMessage({ soort: "software", bronnen: software.bronnen, artefacten: software.artefacten });
  knoop.port.postMessage({ ...eerste, toestand, opwarmen: OPWARMEN_MS });
  const fout = await Promise.race([isWarm, new Promise((r) => setTimeout(() => r(null), 2 * OPWARMEN_MS))]);
  gestart = true;
  if (fout) {
    await ctx.close().catch(() => {});
    throw new Error(/** @type {string} */ (fout));
  }
  /** De lopende opname: de stukken van 128 monsters, en wat er moet gebeuren als ze binnen zijn. */
  /** @type {null | {stukken: Float32Array[], klaar: () => void}} */
  let opname = null;
  let nietGeconvergeerd = 0;
  const vorigePunten = opPunten;
  opPunten = (nieuw, niet) => { nietGeconvergeerd = niet; vorigePunten(nieuw, niet); };
  return {
    fs: opzet.fs,
    overbemonster: opzet.overbemonster,
    stap: opzet.stap,
    namen: opzet.namen,
    /**
     * Een netlijst met een andere stand: afleiden in de pagina, overnemen in de worklet. `glijden`
     * (seconden, bv. 0.008 bij een potmeter): zo lang vloeien oude en nieuwe stand in elkaar over.
     */
    wissel(/** @type {string} */ tekst, { glijden = 0 } = {}) {
      knoop.port.postMessage({ ...kernBericht(tekst), glijden: Math.round(glijden * opzet.fs) });
      return [];
    },
    /** De klok aan of uit (pauze): uit rekent de kern niet en is het stil. */
    loop(/** @type {boolean} */ aan) {
      if (aan && ctx.state === "suspended") ctx.resume();
      knoop.port.postMessage({ soort: "loop", aan });
    },
    luister: (/** @type {string|null} */ naam) => knoop.port.postMessage({ soort: "luister", index: index(naam) }),
    /** Witte ruis op de invoer (VINVOER) met deze amplitude; 0 is uit. */
    ruis: (/** @type {number} */ ampl) => knoop.port.postMessage({ soort: "ruis", ampl }),
    /** Een snaar of een fragment op de invoer (testklank.js): `{vorm, f, ampl}`; een andere vorm is uit. */
    klank: (/** @type {{vorm?: string, f?: number, ampl?: number}|null} */ klank) => knoop.port.postMessage({ soort: "klank", klank }),
    /** Het fragment zelf: mono, top 1, met zijn klok (een kopie gaat naar de worklet); null haalt het weg. */
    fragment: (/** @type {Float32Array|null} */ monsters, /** @type {number} */ rate) => knoop.port.postMessage({ soort: "fragment", monsters: monsters ? monsters.slice() : null, rate }),
    /** Vaste waarden op externe ingangen (bv. { VGATE: 15, VCV: 0.25 }), tot de volgende keer. */
    vast: (/** @type {Record<string, number>} */ waarden) => knoop.port.postMessage({ soort: "vast", waarden }),
    /** De DAC per poort (bits, bereik), zie stuurspanning.js. */
    dac: (/** @type {Record<string, {bits: number, min: number, max: number}>} */ dac) => knoop.port.postMessage({ soort: "dac", dac }),
    /** De digitale LFO (of null): op welke bron, vorm, frequentie en diepte in volt. */
    lfo: (/** @type {any} */ lfo) => knoop.port.postMessage({ soort: "lfo", lfo }),
    /** Van deze vectoren elk monster sturen, voor een beeld van `n` monsters (geen: uit); zie `opScoop`. */
    scoop: (/** @type {string[]} */ namen, /** @type {number} */ n) => knoop.port.postMessage({ soort: "scoop", index: namen.map((w) => opzet.namen.indexOf(w)).filter((i) => i >= 0), n }),
    /**
     * Hoe vaak het geluid onderbroken is omdat een blok te laat klaar was, volgens de browser; null als
     * de browser dat niet bijhoudt.
     * @returns {number|null}
     */
    onderbrekingen: () => /** @type {any} */ (ctx).playbackStats?.underrunEvents ?? null,
    /** Opnemen beginnen: de monsters van de knoop waar je naar luistert (vóór volume en begrenzer). */
    neemOp() {
      if (opname) return;
      opname = { stukken: [], klaar: () => {} };
      knoop.port.postMessage({ soort: "neem", aan: true });
    },
    /**
     * Opnemen stoppen; geeft de monsters als ze allemaal binnen zijn.
     * @returns {Promise<Float32Array>}
     */
    stopOpname() {
      const o = opname;
      if (!o) return Promise.resolve(new Float32Array(0));
      return new Promise((klaar) => {
        o.klaar = () => {
          const uit = new Float32Array(o.stukken.reduce((n, s) => n + s.length, 0));
          let p = 0;
          for (const s of o.stukken) { uit.set(s, p); p += s.length; }
          klaar(uit);
        };
        knoop.port.postMessage({ soort: "neem", aan: false });
      });
    },
    volume: (/** @type {number} */ v) => sterkte.gain.setTargetAtTime(v, ctx.currentTime, 0.02),
    /** De luidsprekerkast bij het beluisteren: "geen", "kast" (een gitaarkast) of "eigen" (je eigen impulsrespons). */
    kast: (/** @type {string} */ soort) => kastje.zet(soort),
    /** De impulsrespons van de eigen kast (de bytes van een geluidsbestand; null haalt hem weg). Gooit als de browser hem niet leest. */
    kastRespons: (/** @type {ArrayBuffer|null} */ bytes) => kastje.zetRespons(bytes),
    /** Compressie bij het beluisteren aan of uit: elk signaal even hard uit de luidspreker. */
    compressie: (/** @type {boolean} */ aan) => knoop.port.postMessage({ soort: "compressie", aan: !!aan }),
    /** Een knop van een softwareonderdeel verdraaien (in de eenheid van de module). */
    softwareKnop: (/** @type {string} */ subckt, /** @type {string} */ id, /** @type {number} */ waarde) => knoop.port.postMessage({ soort: "knop", subckt, id, waarde }),
    /** De piek van wat er nu naar de uitgang gaat (0–1). */
    niveau() {
      meter.getFloatTimeDomainData(venster);
      let piek = 0;
      for (let i = 0; i < venster.length; i++) piek = Math.max(piek, Math.abs(venster[i]));
      return piek;
    },
    teller: () => ({ stappen: 0, nietGeconvergeerd }),
    sluit: () => ctx.close().catch(() => {}),
  };
}

/**
 * De regel voor de netlijst die een toon op een knoop zet (de vaste invoer van het plan Live
 * simulatie §4.1): een spanningsbron van de knoop naar aarde. Ruis: voor de live motor een bron
 * `DC 0` die de worklet per monster vult (de externe ingang VINVOER van de kern, gelijkmatig
 * tussen ±ampl); voor ngspice TRNOISE met dezelfde effectieve waarde (ampl / √3), andere monsters.
 * Snaar en fragment (testklank.js) komen ook per monster van buiten: de bron is `DC 0`. ngspice krijgt
 * ze niet en rekent dan met stilte op de invoer.
 * @param {{knoop: string, vorm: "sinus" | "zaagtand" | "blok" | "ruis" | "snaar" | "fragment", f: number, ampl: number}} invoer
 * @param {{live?: boolean}} [opties]
 */
export function invoerRegel({ knoop, vorm, f, ampl }, { live = false } = {}) {
  if (KLANKVORMEN.includes(vorm)) return `Vinvoer ${knoop} 0 DC 0`;
  if (vorm === "ruis") return live ? `Vinvoer ${knoop} 0 DC 0` : `Vinvoer ${knoop} 0 DC 0 TRNOISE(${Number((ampl / Math.sqrt(3)).toPrecision(6))} ${Number((1 / 48000).toPrecision(6))} 0 0)`;
  const per = 1 / f, a = ampl;
  const g = (/** @type {number} */ x) => Number(x.toPrecision(9));
  const golf = vorm === "sinus" ? `SIN(0 ${a} ${f})` : vorm === "blok" ? `PULSE(${-a} ${a} 0 1u 1u ${g(per / 2 - 1e-6)} ${g(per)})` : `PULSE(${-a} ${a} 0 ${g(per - 1e-6)} 1u 0 ${g(per)})`;
  return `Vinvoer ${knoop} 0 ${golf}`;
}

/** De netlijst met de invoer erin (vóór `.save`, of vóór `.end` als die er niet is). */
export function metInvoer(tekst, invoer, /** @type {{live?: boolean}} */ opties = {}) {
  if (!invoer?.knoop || invoer.knoop === "0") return tekst;
  const regel = invoerRegel(invoer, opties);
  return /^\.save/m.test(tekst) ? tekst.replace(/^\.save/m, `${regel}\n.save`) : tekst.replace(/\.end\n?$/, `${regel}\n.end\n`);
}
