// @ts-check
/**
 * mmbModule — een WASM-module van MusicBrain lezen en laten rekenen (voorstel "Paneel op een
 * WASM-module", stap 1). De module volgt de interface van MusicBrain (`tools/mmb-wasm/mmb_abi.h`
 * daar): ze beschrijft zichzelf (type, klok, ingangen, uitgangen, controls) en rekent per blok.
 *
 * Alles hier is puur en draait ook in de worklet: de klassen gaan als tekst mee (zoals de menger in
 * schakeling/simulatie/liveGeluid.js) en verwijzen dus nergens naar iets buiten zichzelf.
 *
 * Afspraken van MusicBrain: audio loopt van −1 tot 1; cv is in volt, 1 V per octaaf met 0 V op de
 * middelste C; een gate is hoog vanaf 0,5. Het bereik van een control staat **niet** in de module.
 */

/** Groter laadt de Studio niet (de grootste module van MusicBrain is ruim 1 MB). */
export const MAX_BYTES = 8 * 1024 * 1024;

/** Wat een module minstens moet aanbieden. */
export const NODIG = ["memory", "mmb_type_id", "mmb_native_rate", "mmb_block", "mmb_num_inputs", "mmb_input_id", "mmb_input_kind", "mmb_input_ptr", "mmb_input_connected", "mmb_num_outputs", "mmb_output_id", "mmb_output_kind", "mmb_output_ptr", "mmb_num_controls", "mmb_control_id", "mmb_control_value", "mmb_set_control", "mmb_init", "mmb_render"];

/**
 * Eén module, klaar om te rekenen.
 * `ex`: de exports van de WASM-instantie.
 */
export class MmbModule {
  constructor(/** @type {any} */ ex) {
    this.ex = ex;
    ex.mmb_init();
    const tekst = (/** @type {number} */ p) => {
      const u = new Uint8Array(ex.memory.buffer);
      let s = "";
      for (let n = 0; u[p] && n < 64; p++, n++) s += String.fromCharCode(u[p]);
      return s;
    };
    const SOORT = ["audio", "cv", "gate"];
    this.typeId = tekst(ex.mmb_type_id());
    this.rate = ex.mmb_native_rate();
    this.blok = ex.mmb_block();
    /** @type {{id: string, soort: string, ptr: number}[]} */
    this.ingangen = [];
    for (let i = 0; i < ex.mmb_num_inputs(); i++) this.ingangen.push({ id: tekst(ex.mmb_input_id(i)), soort: SOORT[ex.mmb_input_kind(i)] || "audio", ptr: ex.mmb_input_ptr(i) });
    /** @type {{id: string, soort: string, ptr: number}[]} */
    this.uitgangen = [];
    for (let i = 0; i < ex.mmb_num_outputs(); i++) this.uitgangen.push({ id: tekst(ex.mmb_output_id(i)), soort: SOORT[ex.mmb_output_kind(i)] || "audio", ptr: ex.mmb_output_ptr(i) });
    /** @type {{id: string, waarde: number}[]} */
    this.controls = [];
    for (let i = 0; i < ex.mmb_num_controls(); i++) this.controls.push({ id: tekst(ex.mmb_control_id(i)), waarde: ex.mmb_control_value(i) });
    this.buffer = null;
    this.f32 = /** @type {any} */ (null);
  }

  /** De monsters van één poort (een blok lang). Het geheugen kan groeien; dan is het beeld opnieuw nodig. */
  beeld(/** @type {number} */ ptr) {
    if (this.buffer !== this.ex.memory.buffer) {
      this.buffer = this.ex.memory.buffer;
      this.f32 = new Float32Array(this.buffer);
    }
    return this.f32.subarray(ptr >> 2, (ptr >> 2) + this.blok);
  }

  zetControl(/** @type {number} */ i, /** @type {number} */ v) {
    if (!this.controls[i] || !Number.isFinite(v)) return;
    this.ex.mmb_set_control(i, v);
    this.controls[i].waarde = v;
  }

  /** Zit er iets op deze ingang? Een cv-ingang zonder kabel laat de knop met rust. */
  verbind(/** @type {number} */ i, /** @type {boolean} */ aan) {
    if (this.ingangen[i]) this.ex.mmb_input_connected(i, aan ? 1 : 0);
  }

  /** Reken één blok; daarna staan de uitgangen klaar in `beeld(uitgang.ptr)`. */
  render() {
    this.ex.mmb_render(this.blok);
  }
}

/**
 * Een toon of ruis als invoer, op de klok van de module.
 * `bron`: `{soort: "zaagtand"|"blok"|"sinus"|"ruis"|"geen", f, ampl}`, dezelfde vormen als de invoer van
 * een schakeling; ampl in dezelfde eenheid als audio (1 is vol). Met een `klank` erbij (een Testklank,
 * zie testklank.js van het profiel Schakeling) ook "snaar" en "fragment"; zonder zijn die twee stil.
 *
 * Onder elke invoer ligt **grondruis** van een miljoenste (−120 dB, onhoorbaar). Een echte schakeling
 * heeft altijd ruis; een rekenmodel dat op volkomen stilte begint, blijft voor altijd stil. Zonder die
 * ruis komt een filter met de resonantie open nooit aan het oscilleren (Mark 18-12, de MS-20).
 */
export class MmbBron {
  constructor(/** @type {any} */ bron, /** @type {any} */ klank = null) {
    this.klank = klank;
    this.fase = 0;
    this.zaad = 22222;
    this.grond = 13579;
    this.zet(bron);
  }

  zet(/** @type {any} */ bron) {
    this.soort = bron?.soort || "geen";
    this.f = Number(bron?.f) || 110;
    this.ampl = Number.isFinite(Number(bron?.ampl)) ? Number(bron.ampl) : 0.5;
    if (this.klank) this.klank.zet({ soort: this.soort, f: this.f, ampl: this.ampl });
  }

  /** Vul een blok. */
  vul(/** @type {Float32Array} */ buf, /** @type {number} */ rate) {
    const soort = this.soort;
    if (this.klank && this.klank.aan) {
      this.klank.vul(buf, buf.length, rate);
      for (let k = 0; k < buf.length; k++) {
        this.grond = (this.grond * 1664525 + 1013904223) >>> 0;
        buf[k] += (this.grond / 2147483648 - 1) * 1e-6;
      }
      return;
    }
    for (let k = 0; k < buf.length; k++) {
      this.grond = (this.grond * 1664525 + 1013904223) >>> 0;
      const ruisje = (this.grond / 2147483648 - 1) * 1e-6;
      if (soort === "ruis") {
        this.zaad = (this.zaad * 1664525 + 1013904223) >>> 0;
        buf[k] = (this.zaad / 2147483648 - 1) * this.ampl + ruisje;
      } else if (soort === "zaagtand" || soort === "blok" || soort === "sinus") {
        this.fase += this.f / rate;
        if (this.fase >= 1) this.fase -= 1;
        buf[k] = (soort === "zaagtand" ? 2 * this.fase - 1 : soort === "blok" ? (this.fase < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * this.fase)) * this.ampl + ruisje;
      } else buf[k] = ruisje;
    }
  }
}

/**
 * Speelt een module af op de klok van de geluidskaart: vult de ingangen, rekent blokken als dat nodig
 * is en rekent de uitgang om (lineair tussen twee monsters).
 * `module`: een MmbModule; `bron`: een MmbBron; `opties`: `{ingang, uitgang, rate}` met `rate` de klok
 * van de geluidskaart. `vast`: een vaste waarde op een cv- of gate-ingang (index → waarde).
 */
export class MmbSpeler {
  constructor(/** @type {any} */ module, /** @type {any} */ bron, /** @type {any} */ opties) {
    this.m = module;
    this.bron = bron;
    this.ingang = -1;
    this.uitgang = Math.max(0, opties.uitgang | 0);
    this.stap = module.rate / opties.rate;
    this.frac = 1;
    this.s0 = 0;
    this.s1 = 0;
    this.i = module.blok;
    /** @type {Record<number, number>} */
    this.vast = {};
    // De scoop: de laatste monsters van de invoer en de uitgang, op de klok van de module.
    this.scoopN = 0;
    this.scoopP = 0;
    this.scoopVol = 0;
    this.scoopIn = /** @type {Float32Array|null} */ (null);
    this.scoopUit = /** @type {Float32Array|null} */ (null);
    this.kiesIngang(opties.ingang);
  }

  kiesIngang(/** @type {number} */ i) {
    if (this.ingang >= 0 && this.vast[this.ingang] == null) this.m.verbind(this.ingang, false);
    this.ingang = this.m.ingangen[i] ? i : -1;
    if (this.ingang >= 0) this.m.verbind(this.ingang, true);
  }

  /** Een vaste waarde op een ingang (cv in volt, gate 0 of 1); null haalt hem weg. */
  zetVast(/** @type {number} */ i, /** @type {number|null} */ v) {
    if (!this.m.ingangen[i]) return;
    if (v == null) delete this.vast[i];
    else this.vast[i] = v;
    this.m.verbind(i, v != null || i === this.ingang);
  }

  /** Hoeveel monsters de scoop vasthoudt (hooguit 14400, 0,3 s); 0 zet hem uit. */
  zetScoop(/** @type {number} */ n) {
    this.scoopN = Math.max(0, Math.min(14400, n | 0));
    if (this.scoopN && !this.scoopUit) {
      this.scoopIn = new Float32Array(14400);
      this.scoopUit = new Float32Array(14400);
    }
  }

  /** De laatste monsters van de invoer en de uitgang, het nieuwste achteraan; null als de scoop uit staat. */
  scoopBeeld() {
    if (!this.scoopN || !this.scoopIn || !this.scoopUit) return null;
    const n = Math.min(this.scoopN, this.scoopVol), begin = (this.scoopP - n + 14400) % 14400;
    const knip = (/** @type {Float32Array} */ ring) => {
      const uit = new Float32Array(n), eerst = Math.min(n, 14400 - begin);
      uit.set(ring.subarray(begin, begin + eerst));
      uit.set(ring.subarray(0, n - eerst), eerst);
      return uit;
    };
    return { in: knip(this.scoopIn), uit: knip(this.scoopUit) };
  }

  /** Het volgende monster van de module, op haar eigen klok. */
  lees() {
    if (this.i >= this.m.blok) {
      if (this.ingang >= 0) this.bron.vul(this.m.beeld(this.m.ingangen[this.ingang].ptr), this.m.rate);
      for (const k in this.vast) if (Number(k) !== this.ingang) this.m.beeld(this.m.ingangen[k].ptr).fill(this.vast[k]);
      const meet = this.scoopN > 0 && this.scoopIn && this.scoopUit, blok = this.m.blok;
      if (meet) {
        // De invoer vóór het rekenen: een module mag haar ingang als werkruimte gebruiken.
        const van = this.ingang >= 0 ? this.m.beeld(this.m.ingangen[this.ingang].ptr) : null;
        for (let k = 0, p = this.scoopP; k < blok; k++) { this.scoopIn[p] = van ? van[k] : 0; if (++p === 14400) p = 0; }
      }
      this.m.render();
      if (meet) {
        const poort = this.m.uitgangen[this.uitgang], van = poort ? this.m.beeld(poort.ptr) : null;
        let p = this.scoopP;
        for (let k = 0; k < blok; k++) { this.scoopUit[p] = van ? van[k] : 0; if (++p === 14400) p = 0; }
        this.scoopP = p;
        this.scoopVol = Math.min(14400, this.scoopVol + blok);
      }
      this.i = 0;
    }
    const uit = this.m.uitgangen[this.uitgang];
    return uit ? this.m.beeld(uit.ptr)[this.i++] : (this.i++, 0);
  }

  /** Het volgende monster op de klok van de geluidskaart. */
  monster() {
    while (this.frac >= 1) {
      this.frac -= 1;
      this.s0 = this.s1;
      this.s1 = this.lees();
    }
    const y = this.s0 + (this.s1 - this.s0) * this.frac;
    this.frac += this.stap;
    return y;
  }
}

/**
 * Controleer een bestand en maak er een module van. Gooit een fout met een zin voor de gebruiker.
 * Een module die functies van buiten vraagt, wordt geweigerd: de Studio geeft er geen.
 * @param {ArrayBuffer|Uint8Array} bytes
 */
export function laadModule(bytes) {
  const n = bytes.byteLength;
  if (!n) throw new Error("Het bestand is leeg.");
  if (n > MAX_BYTES) throw new Error(`Het bestand is te groot (${(n / 1048576).toFixed(1)} MB; hooguit ${MAX_BYTES / 1048576} MB).`);
  let mod;
  try {
    mod = new WebAssembly.Module(/** @type {any} */ (bytes));
  } catch {
    throw new Error("Dit is geen WASM-bestand.");
  }
  const vraagt = WebAssembly.Module.imports(mod);
  if (vraagt.length) throw new Error(`Deze module vraagt functies van buiten (${vraagt.slice(0, 3).map((i) => `${i.module}.${i.name}`).join(", ")}); die geeft de Studio niet.`);
  const heeft = new Set(WebAssembly.Module.exports(mod).map((e) => e.name));
  const mist = NODIG.filter((naam) => !heeft.has(naam));
  if (mist.length) throw new Error(`Dit is geen module van MusicBrain: ${mist.slice(0, 3).join(", ")} ontbreekt.`);
  return new MmbModule(new WebAssembly.Instance(mod, {}).exports);
}

/** Wat de module over zichzelf zegt, zonder de verwijzingen naar haar geheugen. */
export function beschrijf(/** @type {MmbModule} */ m) {
  const poort = (/** @type {{id: string, soort: string}} */ p) => ({ id: p.id, soort: p.soort });
  return { typeId: m.typeId, rate: m.rate, blok: m.blok, ingangen: m.ingangen.map(poort), uitgangen: m.uitgangen.map(poort), controls: m.controls.map((c) => ({ ...c })) };
}

/**
 * Een bereik voor de schuif van een control. De module zegt het niet, dus dit is geraden uit de
 * beginwaarde: een frequentie logaritmisch, een waarde tot 1 van 0 tot 1, anders tot vier keer de
 * beginwaarde. In het getalveld ernaast kan elke waarde.
 * @param {{id: string, waarde: number}} control
 * @returns {{min: number, max: number, log?: boolean}}
 */
export function bereikVan(control) {
  if (control.waarde > 20 && /cutoff|freq|hz/i.test(control.id)) return { min: 20, max: 20000, log: true };
  if (control.waarde >= 0 && control.waarde <= 1) return { min: 0, max: 1 };
  return control.waarde < 0 ? { min: 4 * control.waarde, max: -4 * control.waarde } : { min: 0, max: 4 * control.waarde };
}

/**
 * Hoeveel sneller dan de werkelijke tijd rekent deze module (op deze pc, in de pagina)?
 * @param {ArrayBuffer|Uint8Array} bytes
 * @param {{seconden?: number, nu?: () => number}} [opties]
 */
export function meetSnelheid(bytes, { seconden = 2, nu = () => performance.now() } = {}) {
  const m = laadModule(bytes);
  const bron = new MmbBron({ soort: "ruis", ampl: 0.5 });
  const speler = new MmbSpeler(m, bron, { ingang: m.ingangen.findIndex((p) => p.soort === "audio"), uitgang: 0, rate: m.rate });
  const blokken = Math.ceil((seconden * m.rate) / m.blok);
  const begin = nu();
  for (let b = 0; b < blokken; b++) {
    speler.i = m.blok;
    speler.lees();
  }
  const ms = nu() - begin;
  return { keerSnellerDanEcht: ms > 0 ? (seconden * 1000) / ms : Infinity, ms };
}

/**
 * Waar het klavier op een module speelt: de ingang voor de toonhoogte (cv, 1 V per octaaf) en die voor de
 * gate. -1: die ingang is er niet. Zonder beide bepaalt het klavier de toon van de invoer.
 * @param {{ingangen: {id: string, soort: string}[]}} beschrijving
 */
export function klavierIngangen(beschrijving) {
  const ins = beschrijving.ingangen;
  const eerst = (/** @type {(p: {id: string, soort: string}) => boolean} */ f) => ins.findIndex(f);
  const voct = eerst((p) => p.soort === "cv" && /^(v_?oct|pitch|note)$/i.test(p.id));
  const gate = eerst((p) => p.soort === "gate" && /^(gate|trig|trigger)$/i.test(p.id));
  return { voct, gate: gate >= 0 ? gate : eerst((p) => p.soort === "gate") };
}
