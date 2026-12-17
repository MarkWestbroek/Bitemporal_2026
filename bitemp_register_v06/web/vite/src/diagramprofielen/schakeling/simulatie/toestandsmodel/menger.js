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

  /** De kernen die nu rekenen. */
  get kernen() { return this.lagen.map((l) => l.kern); }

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

/**
 * Voorraad — kernen die blijven liggen om opnieuw te gebruiken, per vorm (`schrijfKern`).
 *
 * Een kern uit `new Function` begint koud: V8 vertaalt zijn code pas na een tijd rekenen naar snelle
 * machinecode. Bij draaien aan een potmeter komt er bij elk beeldje een nieuwe stand, en rekende de
 * live motor dus steeds op een koude kern (tot 30 ms voor een blok dat 2,7 ms mag duren). Een andere stand
 * is meestal dezelfde code met andere getallen: dan krijgt een kern die niet meer meedoet die getallen
 * (`opnieuw`), en blijft hij warm.
 *
 * Elke kern in de voorraad is apart gecompileerd: V8 kan de arrays van één kern dan vast in de
 * machinecode zetten. Met één functie die alle kernen maakt, kan dat niet en zijn er meer uitschieters.
 *
 * Net als de Menger gebruikt de klasse niets van buiten: de AudioWorklet neemt haar als tekst over.
 */
export class Voorraad {
  constructor() {
    /** @type {Map<string, {kern: any, warm: number}[]>} per vorm, de laatst gebruikte achteraan */
    this.vormen = new Map();
    /** Hooguit zoveel vormen; daarboven valt de langst niet gebruikte weg. */
    this.max = 8;
    /** Na zoveel monsters geldt een kern als warm. */
    this.genoeg = 9600;
    /** Zoveel kernen van de eerste vorm legt `warmOp` klaar: twee die overvloeien en één voor de volgende stand. */
    this.aantal = 3;
    /** @type {{vorm: string, getallen: ArrayLike<number>}|null} */
    this.laatste = null;
  }

  /**
   * Een kern met deze vorm en getallen, als nieuw: een uit de voorraad die niet bezet is, en anders een verse.
   * @param {string} vorm
   * @param {ArrayLike<number>} getallen
   * @param {any[]} [bezet] kernen die nog rekenen (zie `Menger.kernen`)
   */
  neem(vorm, getallen, bezet = []) {
    const rij = this.vormen.get(vorm) || [];
    this.vormen.delete(vorm);
    this.vormen.set(vorm, rij);
    while (this.vormen.size > this.max) this.vormen.delete(/** @type {string} */ (this.vormen.keys().next().value));
    this.laatste = { vorm, getallen };
    // De warmste eerst.
    let vrij = null;
    for (const k of rij) if (!bezet.includes(k.kern) && (!vrij || k.warm > vrij.warm)) vrij = k;
    if (!vrij) rij.push(vrij = this.vers(vorm, getallen));
    else vrij.kern.opnieuw(getallen);
    return vrij.kern;
  }

  /** @param {string} vorm @param {ArrayLike<number>} getallen */
  vers(vorm, getallen) {
    return { kern: new Function("G", vorm)(Float64Array.from(getallen)), warm: 0 };
  }

  /**
   * Legt `aantal` kernen van de laatste vorm klaar en rekent ze warm, vóór er geluid is: ook de kern die er
   * al is. Tijdens het geluid kan dat niet: een koude kern doet over een paar monsters al langer dan een blok
   * mag duren. De aanroeper zet de kern die gaat spelen daarna zelf terug (`opnieuw`, `zetToestand`).
   * @param {any} toestand waar het rekenen begint (of null: vanaf nul)
   * @param {number[]|null} alleen welke uitgangen door het filter gaan (zie `filterAlleen`)
   * @param {number} ms hooguit zo lang, voor alle kernen samen
   */
  warmOp(toestand, alleen, ms) {
    if (!this.laatste) return;
    const { vorm, getallen } = this.laatste;
    const rij = /** @type {{kern: any, warm: number}[]} */ (this.vormen.get(vorm));
    while (rij.length < this.aantal) rij.push(this.vers(vorm, getallen));
    // V8 gooit zijn machinecode weg als er een pad komt dat hij nog niet zag. Daarom om en om met ruis op de
    // invoer (als de schakeling die heeft) en zonder: ruis komt ook in de deelstappen. Schokken in de toestand
    // erbij (gemeten 17-12) schelen geen onderbrekingen.
    const stuk = 64, ruis = new Float64Array(stuk);
    let zaad = 1;
    const t0 = Date.now();
    rij.forEach((k, nr) => {
      const uit = Array.from({ length: k.kern.y.length }, () => new Float64Array(stuk));
      const invoer = k.kern.ingangen.find((/** @type {string} */ x) => x.toUpperCase() === "VINVOER");
      k.kern.opnieuw(getallen);
      if (toestand) k.kern.zetToestand(toestand);
      k.kern.filterAlleen(alleen);
      const tot = t0 + (ms * (nr + 1)) / rij.length;
      for (let keer = 0; k.warm < this.genoeg && Date.now() < tot; keer++) {
        for (let s = 0; s < stuk; s++) { zaad = (zaad * 16807) % 2147483647; ruis[s] = (2 * zaad) / 2147483647 - 1; }
        k.kern.blok(stuk, uit, 0, invoer && keer % 2 ? { [invoer]: ruis } : null);
        k.warm += stuk;
      }
    });
  }
}
