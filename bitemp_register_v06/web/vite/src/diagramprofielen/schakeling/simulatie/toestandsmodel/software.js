/**
 * Softwareonderdeel — code als onderdeel midden in een schakeling (plan 2026-12-14 Digitale onderdelen,
 * §6 en stap 5; gebouwd 26-12-2026).
 *
 * Een kleine microcontroller die een ADSR doet, met de gate als ingang en de CV als uitgang: het gedrag
 * is code, geen formule. De live kern rekent zo'n onderdeel als een chip (digitaal.js) waarvan de code van
 * buiten komt (`Chip.extern`) en die op haar eigen tik rekent (`Chip.tik`):
 *
 *  1. op elke tik leest het onderdeel de spanning op zijn ingangen (met een drempel voor een gate, of als
 *     waarde van een A/D-converter);
 *  2. het roept de code aan: één blok van de module;
 *  3. de uitgangen gaan als spanning de schakeling in, afgerond op de bits en het bereik van de
 *     D/A-converter. Ze gelden, zoals bij elke chip, vanaf het volgende monster.
 *
 * `mmbSoftware` doet dat voor een WASM-module met het ABI van MusicBrain (`tools/mmb-wasm/mmb_abi.h`:
 * poorten met id en soort, knoppen, `mmb_init`, `mmb_render`). De eenheden van dat ABI: cv in volt, een
 * gate is hoog vanaf 0,5, audio is ±1.
 *
 * De module wordt hier alleen uitgevoerd, in de zandbak van WebAssembly. Ze krijgt geen toegang tot
 * iets buiten haar eigen geheugen: elke import is een functie die niets doet.
 */

const SOORT = ["audio", "cv", "gate"];
/** Na zoveel tikken achter elkaar zonder dat de eigenaar rekende, neemt een meeloper het over (zie `stap`). */
const MEELOPEN = 1024;

/**
 * @typedef {object} Omzetter  een A/D- of D/A-converter op een pootje
 * @property {number} bits  het aantal bits
 * @property {[number, number]} bereik  de laagste en de hoogste spanning, in volt ten opzichte van VSS
 */

/**
 * @typedef {object} SoftwareOpties
 * @property {string} [naam]  de naam waaronder de kern de code vraagt (`Chip.extern`); standaard het type van de module
 * @property {string[]} [poorten]  welke poorten van de module een pootje zijn (hun id); standaard alle. Een ingang
 *   die er niet bij staat is voor de module niet aangesloten, een uitgang die er niet bij staat wordt niet gelezen
 * @property {Record<string, string>} [pinnen]  per poort-id de naam van het pootje in het subcircuit; standaard het id
 * @property {Record<string, number>} [knoppen]  de stand van de knoppen (controls) van de module, op id
 * @property {number} [drempel]  boven welke spanning een gate hoog is, in volt (standaard 2,5)
 * @property {number} [hoog]  de spanning van een hoge gate op een uitgang, in volt (standaard 5)
 * @property {number} [audioVolt]  hoeveel volt de waarde 1 van een audiopoort is (standaard 5)
 * @property {Record<string, number>} [schaal]  per cv-poort (id) hoeveel volt op het pootje één eenheid van de module
 *   is (standaard 1): een omhullende van 0 tot 1 met schaal 5 geeft 0 tot 5 V
 * @property {Record<string, Omzetter>} [adc]  per ingang (id) een A/D-converter: de spanning wordt begrensd en afgerond
 * @property {Record<string, Omzetter>} [dac]  per uitgang (id) een D/A-converter: de spanning wordt begrensd en afgerond
 * @property {number} [uitWeerstand]  de weerstand achter elke uitgang, in ohm (standaard 100)
 */

/** Een spanning zoals een converter met zoveel bits over dat bereik haar ziet of maakt. */
export function afgerond(volt, /** @type {Omzetter|undefined} */ omzetter) {
  if (!omzetter) return volt;
  const [laag, hoog] = omzetter.bereik, stappen = 2 ** omzetter.bits - 1;
  const v = volt < laag ? laag : volt > hoog ? hoog : volt;
  return laag + (Math.round(((v - laag) / (hoog - laag)) * stappen) / stappen) * (hoog - laag);
}

/**
 * Een WASM-module met het ABI van MusicBrain als softwareonderdeel.
 * @param {BufferSource | WebAssembly.Module | {exemplaar: () => any}} bron  de module, of haar bytes; of iets dat zelf
 *   exemplaren maakt (`exemplaar()` geeft de exports van een nieuw exemplaar, met hetzelfde ABI)
 * @param {SoftwareOpties} [opties]
 * @returns {{
 *   chip: import("./digitaal.js").Chip,
 *   extern: Record<string, (chipnaam: string) => {begin: Function, stap: Function}>,
 *   type: string, tik: number,
 *   poorten: {id: string, soort: string, richting: "in" | "uit"}[],
 *   knoppen: {id: string, waarde: number}[],
 *   zetKnop: (id: string, waarde: number) => void,
 *   tikken: (chipnaam: string) => number,
 * }}
 *   `chip` is de beschrijving voor `leidAf` (optie `chips`, op de naam van het subcircuit), `extern` gaat naar
 *   `maakKern` (optie `extern`) of naar `globalThis.omniumSoftware`. `zetKnop` verdraait een knop in alle
 *   onderdelen van deze module; `tikken` zegt hoeveel blokken een onderdeel gerekend heeft.
 */
export function mmbSoftware(bron, opties = {}) {
  /** @type {() => any} een nieuw exemplaar van de module: haar exports, nog niet begonnen */
  let exemplaar;
  if (typeof (/** @type {any} */ (bron)).exemplaar === "function") exemplaar = /** @type {any} */ (bron).exemplaar;
  else {
    const mod = bron instanceof WebAssembly.Module ? bron : new WebAssembly.Module(/** @type {BufferSource} */ (bron));
    /** @type {Record<string, Record<string, Function>>} */
    const imports = {};
    for (const imp of WebAssembly.Module.imports(mod)) {
      if (imp.kind !== "function") throw new Error(`softwareonderdeel: de module vraagt ${imp.kind} ${imp.module}.${imp.name}; alleen functies worden geleverd`);
      (imports[imp.module] ||= {})[imp.name] = imp.name === "proc_exit" ? (/** @type {number} */ c) => { throw new Error(`softwareonderdeel: de module stopte (proc_exit ${c})`); } : () => 0;
    }
    exemplaar = () => new WebAssembly.Instance(mod, imports).exports;
  }
  const nodig = ["memory", "mmb_init", "mmb_render", "mmb_block", "mmb_native_rate", "mmb_num_inputs", "mmb_input_id", "mmb_input_kind", "mmb_input_ptr", "mmb_input_connected", "mmb_num_outputs", "mmb_output_id", "mmb_output_kind", "mmb_output_ptr"];
  const heeft = new Set(Object.keys(exemplaar()));
  for (const n of nodig) if (!heeft.has(n)) throw new Error(`softwareonderdeel: de module heeft geen ${n} (het ABI van MusicBrain, mmb_abi.h)`);
  /** Een verse module: alle code en al het geheugen opnieuw. */
  const vers = () => { const ex = exemplaar(); ex.mmb_init(); return ex; };
  const tekst = (/** @type {any} */ ex, /** @type {number} */ p) => { const m = new Uint8Array(ex.memory.buffer); let s = ""; for (let i = p; m[i]; ++i) s += String.fromCharCode(m[i]); return s; };

  // Wat de module is: eenmaal gelezen uit een eigen exemplaar.
  const eerste = vers();
  const type = heeft.has("mmb_type_id") ? tekst(eerste, eerste.mmb_type_id()) : "software";
  const blok = eerste.mmb_block(), tik = eerste.mmb_native_rate() / blok;
  if (!(blok >= 1) || !(tik > 0)) throw new Error(`softwareonderdeel ${type}: blok ${blok} op ${eerste.mmb_native_rate()} Hz is geen tik`);
  const lees = (/** @type {"input" | "output"} */ wat) => Array.from({ length: eerste[`mmb_num_${wat}s`]() }, (_, i) => ({
    nr: i, id: tekst(eerste, eerste[`mmb_${wat}_id`](i)), soort: SOORT[eerste[`mmb_${wat}_kind`](i)] ?? "cv",
  }));
  const alleIn = lees("input"), alleUit = lees("output");
  const knoppen = heeft.has("mmb_num_controls") ? Array.from({ length: eerste.mmb_num_controls() }, (_, i) => ({ nr: i, id: tekst(eerste, eerste.mmb_control_id(i)), waarde: eerste.mmb_control_value(i) })) : [];
  const kies = opties.poorten ? new Set(opties.poorten) : null;
  for (const id of opties.poorten || []) if (![...alleIn, ...alleUit].some((p) => p.id === id)) throw new Error(`softwareonderdeel ${type}: geen poort ${id}`);
  const ins = alleIn.filter((p) => !kies || kies.has(p.id)), uits = alleUit.filter((p) => !kies || kies.has(p.id));
  if (!ins.length || !uits.length) throw new Error(`softwareonderdeel ${type}: een onderdeel heeft minstens één ingang en één uitgang`);
  /** @type {Record<string, number>} */
  const stand = { ...(opties.knoppen || {}) };
  for (const id of Object.keys(stand)) if (!knoppen.some((k) => k.id === id)) throw new Error(`softwareonderdeel ${type}: geen knop ${id}`);

  const pin = (/** @type {string} */ id) => opties.pinnen?.[id] ?? id;
  const drempel = opties.drempel ?? 2.5, hoog = opties.hoog ?? 5, audioVolt = opties.audioVolt ?? 5;
  const naam = opties.naam ?? type;

  /** @type {Map<string, any>} */
  const onderdelen = new Map();
  // Het nummer van een stand van een module. Het begint op een toevallig getal: een toestand uit een andere
  // plek (de pagina, tegenover de worklet) heeft dan nooit bij toeval het nummer van een module hier, en de
  // module begint daar gewoon opnieuw.
  let volgnummer = 1 + Math.floor(Math.random() * 2 ** 40);
  /** Het onderdeel met deze naam; een tweede kern met dezelfde chip (een andere stand van een potmeter) krijgt hetzelfde. */
  const maak = (/** @type {string} */ chipnaam) => {
    const al = onderdelen.get(chipnaam);
    if (al) return al;
    /** @type {any} */
    let ex = null;
    let huidig = 0, tikken = 0, wachten = 0;
    /** @type {any} */
    let eigenaar = null;
    const laatste = new Float64Array(uits.length);
    const begin = () => {
      ex = vers();
      for (const k of knoppen) if (stand[k.id] !== undefined) ex.mmb_set_control(k.nr, stand[k.id]);
      for (const p of alleIn) ex.mmb_input_connected(p.nr, ins.includes(p) ? 1 : 0);
      huidig = ++volgnummer;
    };
    const zetUit = (/** @type {Float64Array} */ uit) => { for (let k = 0; k < uits.length; ++k) uit[k] = laatste[k]; };
    const onderdeel = {
      /**
       * Een nieuw begin. De module zelf begint pas opnieuw bij de eerste tik: `begin` loopt ook bij het maken
       * van een kern en in elke ronde van het werkpunt, en een kern die de toestand van een andere overneemt
       * (een verdraaide potmeter) moet de module laten doorlopen. s[0] is het nummer van de stand van de
       * module waar deze kern bij hoort; 0 is "nog te beginnen".
       */
      begin(/** @type {Float64Array} */ s, /** @type {Float64Array} */ _inp, /** @type {Float64Array} */ uit) { s[0] = 0; uit.fill(0); onderdeel.gezien.delete(s); },
      stap(/** @type {Float64Array} */ s, /** @type {Float64Array} */ inp, /** @type {Float64Array} */ uit) {
        if (s[0] !== huidig || !ex) { begin(); s[0] = huidig; eigenaar = s; }
        // Twee kernen met dezelfde chip (de oude en de nieuwe, zolang ze in elkaar overvloeien): de nieuwste
        // rekent, de andere krijgt dezelfde uitgangen. Zo loopt de software niet dubbel zo snel.
        // Een kern die opnieuw begonnen is (uit de voorraad gehaald: `begin` haalt hem uit `gezien`) telt weer als
        // nieuw, ook als hij eerder warm gerekend is. Zo niet, dan bleef de software na de eerste wissel in de
        // worklet stilstaan: de warme reserve werd meeloper van een kern die niet meer rekende (SIMSCH, 26-12).
        // En mocht de eigenaar toch ophouden zonder dat iemand het overneemt, dan doet een meeloper dat na
        // MEELOPEN tikken zelf.
        else if (s !== eigenaar) {
          if (onderdeel.gezien.has(s) && ++wachten <= MEELOPEN) { zetUit(uit); return; }
          eigenaar = s;
        }
        wachten = 0;
        onderdeel.gezien.add(s);
        for (let k = 0; k < ins.length; ++k) {
          const p = ins[k], v = afgerond(inp[k], opties.adc?.[p.id]);
          const x = p.soort === "gate" ? (v > drempel ? 1 : 0) : p.soort === "audio" ? v / audioVolt : v / (opties.schaal?.[p.id] ?? 1);
          new Float32Array(ex.memory.buffer, ex.mmb_input_ptr(p.nr), blok).fill(x);
        }
        ex.mmb_render(blok);
        ++tikken;
        for (let k = 0; k < uits.length; ++k) {
          const p = uits[k], x = new Float32Array(ex.memory.buffer, ex.mmb_output_ptr(p.nr), blok)[blok - 1];
          laatste[k] = afgerond(p.soort === "gate" ? (x >= 0.5 ? hoog : 0) : p.soort === "audio" ? x * audioVolt : x * (opties.schaal?.[p.id] ?? 1), opties.dac?.[p.id]);
        }
        zetUit(uit);
      },
      /** @type {WeakSet<object>} */
      gezien: new WeakSet(),
      zetKnop(/** @type {number} */ nr, /** @type {number} */ waarde) { if (ex) ex.mmb_set_control(nr, waarde); },
      tikken: () => tikken,
    };
    onderdelen.set(chipnaam, onderdeel);
    return onderdeel;
  };

  return {
    chip: {
      soort: type,
      lees: ins.map((p) => pin(p.id)),
      analoog: ins.map((p) => pin(p.id)),
      uit: uits.map((p) => pin(p.id)),
      analoogUit: uits.map((p) => pin(p.id)),
      uitWeerstand: opties.uitWeerstand ?? 100,
      lengte: 1,
      extern: naam,
      tik,
    },
    extern: { [naam]: maak },
    type,
    tik,
    poorten: [...alleIn.map((p) => ({ id: p.id, soort: p.soort, richting: /** @type {"in"} */ ("in") })), ...alleUit.map((p) => ({ id: p.id, soort: p.soort, richting: /** @type {"uit"} */ ("uit") }))],
    knoppen: knoppen.map((k) => ({ id: k.id, waarde: stand[k.id] ?? k.waarde })),
    zetKnop(id, waarde) {
      const k = knoppen.find((x) => x.id === id);
      if (!k) throw new Error(`softwareonderdeel ${type}: geen knop ${id}`);
      stand[id] = waarde;
      for (const o of onderdelen.values()) o.zetKnop(k.nr, waarde);
    },
    tikken: (chipnaam) => onderdelen.get(chipnaam)?.tikken() ?? 0,
  };
}
