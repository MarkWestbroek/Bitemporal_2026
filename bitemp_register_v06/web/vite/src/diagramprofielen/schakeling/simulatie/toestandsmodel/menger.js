// @ts-check
/**
 * Menger — knopwaarden laten glijden in plaats van verspringen (tegen "zipper"-tikken).
 *
 * Een potmeter verdraaien is in het toestandsmodel een nieuwe afleiding: een nieuwe kern met
 * andere getallen in de matrices. Neemt die de toestand over en rekent hij meteen alleen verder,
 * dan verspringt een stuurspanning (een gate, een filterstroom) in één monster; dicht bij een knik
 * (Vto van een JFET) is dat hoorbaar. Opnieuw afleiden per tussenstand is te duur (7–12 ms per keer).
 *
 * Daarom laat de menger de oude en de nieuwe kern een korte tijd (enkele ms) naast elkaar rekenen:
 * de nieuwe neemt de toestand van de oude over, en de uitgang vloeit lineair van de oude naar de
 * nieuwe. Komt er tijdens het overvloeien een nieuwe stand, dan vloeit die over de lopende menging
 * heen (geneste menging); na afloop blijft alleen de nieuwste kern over. Een schakelaar of drukknop
 * gaat zonder glijden (`glijd` met 0 monsters): die hoort meteen om te springen.
 *
 * Fysisch is dit een benadering (twee schakelingen naast elkaar in plaats van één weerstand die
 * verloopt), maar beide beginnen in dezelfde toestand en lopen in een paar ms nauwelijks uiteen;
 * het oor hoort een gladde overgang.
 *
 * De klasse gebruikt niets van buiten: de AudioWorklet (liveGeluid.js) neemt haar als tekst over
 * (`Menger.toString()`).
 */
export class Menger {
  /** @param {any} kern de eerste kern (van `maakKern` of `new Function(schrijfJs(…))()`) */
  constructor(kern) {
    /** @type {{kern: any, a: number, per: number}[]} a: hoe ver het overvloeien is (0–1); per: stap per monster */
    this.lagen = [{ kern, a: 1, per: 0 }];
    /** Tellers van kernen die al weg zijn. */
    this.eerder = { stappen: 0, nietGeconvergeerd: 0, deelstappen: 0, omklappen: 0 };
    /** Hooguit zoveel kernen tegelijk; daarboven valt de oudste weg (een kleine sprong). */
    this.max = 4;
    /** @type {Float64Array[][]} kladrijen per laag */
    this.klad = [];
    /** @type {number[]|null} */
    this.alleen = null;
  }

  /** De nieuwste kern (die de toestand bepaalt). */
  get kern() { return this.lagen[this.lagen.length - 1].kern; }

  /** Of er nu overgevloeid wordt. */
  get glijdt() { return this.lagen.length > 1; }

  /**
   * Een nieuwe kern (een andere stand) in de plaats; hij neemt de toestand van de nieuwste over.
   * @param {any} kern
   * @param {number} [monsters] over hoeveel monsters de uitgang overvloeit; 0 (of minder dan 1) is direct
   * @returns {string[]} de namen die op nul begonnen (zie `neemOver`)
   */
  glijd(kern, monsters = 0) {
    const opNul = kern.neemOver(this.kern.toestand());
    if (this.alleen) kern.filterAlleen(this.alleen);
    if (!(monsters >= 1)) {
      for (const l of this.lagen) this.weg(l.kern);
      this.lagen = [{ kern, a: 1, per: 0 }];
    } else {
      this.lagen.push({ kern, a: 0, per: 1 / monsters });
      while (this.lagen.length > this.max) this.weg(/** @type {any} */ (this.lagen.shift()).kern);
    }
    return opNul;
  }

  /** @param {any} kern */
  weg(kern) {
    const t = kern.teller;
    this.eerder.stappen += t.stappen || 0;
    this.eerder.nietGeconvergeerd += t.nietGeconvergeerd || 0;
    this.eerder.deelstappen += t.deelstappen || 0;
    this.eerder.omklappen += t.omklappen || 0;
  }

  /** Zoals `filterAlleen` van de kern, voor alle kernen (ook de volgende). @param {number[]|null} lijst */
  filterAlleen(lijst) {
    this.alleen = lijst;
    for (const l of this.lagen) l.kern.filterAlleen(lijst);
  }

  /**
   * Rekent `aantal` monsters verder, zoals `kern.blok`; `rijen` is een lijst rijen (één per uitgang).
   * @param {number} aantal
   * @param {Float64Array[]|number[][]} rijen
   * @param {Record<string, ArrayLike<number>>|null} [extern] externe ingangen (zie `kern.blok`), voor elke kern dezelfde
   */
  blok(aantal, rijen, extern = null) {
    if (this.lagen.length === 1) { this.kern.blok(aantal, rijen, 0, extern); return; }
    const L = this.lagen.length;
    // Elke laag rekent in eigen kladrijen; de oudste meteen in de uitvoer.
    this.lagen[0].kern.blok(aantal, rijen, 0, extern);
    for (let k = 1; k < L; k++) {
      let r = this.klad[k];
      if (!r || r.length !== rijen.length || r[0].length < aantal) r = this.klad[k] = rijen.map(() => new Float64Array(Math.max(aantal, 128)));
      const laag = this.lagen[k];
      laag.kern.blok(aantal, r, 0, extern);
      // Geneste menging: uit = (1 − a)·uit + a·laag, met a lineair oplopend per monster.
      let a = laag.a;
      for (let s = 0; s < aantal; s++) {
        a = Math.min(1, a + laag.per);
        for (let j = 0; j < rijen.length; j++) rijen[j][s] += a * (r[j][s] - rijen[j][s]);
      }
      laag.a = a;
    }
    // Een laag die helemaal over is, maakt alles eronder overbodig.
    for (let k = L - 1; k > 0; k--) {
      if (this.lagen[k].a >= 1) {
        for (const l of this.lagen.slice(0, k)) this.weg(l.kern);
        this.lagen = this.lagen.slice(k);
        this.lagen[0].a = 1;
        break;
      }
    }
  }

  /** De toestand van de nieuwste kern. */
  toestand() { return this.kern.toestand(); }

  /** De tellers over alle kernen samen (ook die al weg zijn). */
  get teller() {
    const t = { ...this.eerder };
    for (const l of this.lagen) {
      t.stappen += l.kern.teller.stappen || 0;
      t.nietGeconvergeerd += l.kern.teller.nietGeconvergeerd || 0;
      t.deelstappen += l.kern.teller.deelstappen || 0;
      t.omklappen += l.kern.teller.omklappen || 0;
    }
    return t;
  }
}
