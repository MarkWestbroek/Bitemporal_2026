// @ts-check
/**
 * Digitale chips die de kern als gebeurtenis rekent in plaats van uit hun gedragsmodel (plan
 * 2026-12-14 Digitale onderdelen). Het gedragsmodel blijft het contract: een chip wordt herkend aan
 * de naam van zijn `.subckt`, en dat subcircuit moet in de netlijst staan (ngspice rekent het).
 *
 * Wie doet wat: de kern doet de elektrische kant (spanning naar 0 of 1, de schmitt-trigger, VDD en
 * VSS, de uitgangen achter 500 Ω), de chip alleen de logica. Een chip is een `Chip` (hieronder): zijn
 * pinnen en de tekst van een object met twee functies, want de kern is zelf ook gegenereerde tekst
 * (voor een AudioWorklet):
 *
 *   { begin(s, inp, uit) { … }, stap(s, inp, uit) { … } }
 *
 *     s    de toestand van deze ene chip: een Float64Array van `lengte` getallen, zelf in te delen
 *     inp  de logische ingangen (0 of 1), in de volgorde van `lees`; alleen lezen. Van een analoge
 *          ingang (`analoog`) de spanning ten opzichte van VSS, in volt
 *     uit  de logische uitgangen (0 of 1), in de volgorde van `uit`; beide functies vullen ze allemaal.
 *          Van een analoge uitgang (`analoogUit`) de spanning ten opzichte van VSS, in volt
 *
 *  - `begin` zet de beginstand. De kern roept hem aan bij het maken (alle ingangen 0) en nog eens op
 *    het eerste monster, met de echte ingangen: een klok die hoog begint is geen flank. Vooraf staan
 *    s en uit op nul. Na `neemOver` of `zetToestand` komt er geen `begin`: s, inp en uit staan terug.
 *  - `stap` komt na elk monster van de kern (bij overbemonsteren 4× zo vaak). Wat hij in `uit` zet,
 *    geldt vanaf het volgende monster. Een flank herkent hij zelf, met de vorige waarde in `s`.
 *  - Geen geheugen aanvragen (geen objecten, rijen of teksten): dit loopt in de audiolus. De functies
 *    kennen alleen hun argumenten en `Math`; hulpfuncties staan in hetzelfde object (`this.…`).
 *
 * De tekst wordt code in de kern. Geef dus alleen functies uit deze code of uit een vertaler die ze
 * zelf opbouwt (een toestandsdiagram), nooit tekst die rechtstreeks uit een project of netlijst komt.
 */

/**
 * @typedef {object} Chip
 * @property {string} [soort]  hoe de chip heet (in de tussenvorm); standaard de naam van het subcircuit
 * @property {string[]} lees  de pinnen die de chip leest, zoals ze in het subcircuit heten
 * @property {string[]} [schmitt]  welke daarvan een schmitt-trigger hebben (0,4 en 0,6 × VDD; anders 0,5 × VDD)
 * @property {string[]} [analoog]  welke daarvan een spanning zijn (een A/D-converter): `inp` krijgt volt in plaats van 0 of 1
 * @property {string[]} uit  de uitgangen, zoals ze in het subcircuit heten
 * @property {string[]} [analoogUit]  welke daarvan een spanning zijn (een D/A-converter, een emmertjeslijn): de chip zet
 *   in `uit` volt ten opzichte van VSS in plaats van 0 of 1. Geldt, zoals elke uitgang, vanaf het volgende monster
 * @property {number} [uitWeerstand]  de weerstand achter een analoge uitgang, in ohm (standaard 500)
 * @property {number} lengte  hoeveel getallen de toestand telt
 * @property {string} [js]  de tekst van het object: `{ begin(s, inp, uit) { … }, stap(s, inp, uit) { … } }`
 * @property {string} [extern]  in plaats van `js`, voor een softwareonderdeel (26-12): de naam waaronder de gastheer
 *   de code levert. De kern vraagt per chip `extern[naam](chipnaam)` en krijgt een object met `begin` en `stap`
 *   (bijvoorbeeld om een WASM-module heen, zie software.js). De toestand van zulke code zit niet in `s`
 * @property {number} [tik]  hoe vaak per seconde de chip rekent (de tikfrequentie van software); zonder: elk monster.
 *   Tussen twee tikken leest hij niet en houdt hij zijn uitgangen vast
 */

/**
 * De 595 (1.44.0): s[0..7] het schuifregister (QA eerst), s[8..15] de opslag, s[16] en s[17] de vorige
 * stand van SRCLK en RCLK. Vallen beide flanken samen, dan neemt de opslag de stand van vóór het
 * schuiven over, zoals de chip. SRCLR laag wist alleen het schuifregister.
 * @type {Chip}
 */
const SR595 = {
  soort: "74x595",
  lees: ["ser", "srclk", "rclk", "srclr"],
  schmitt: ["srclk", "rclk"],
  uit: ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh", "qhs"],
  lengte: 18,
  js: `{
  begin(s, inp, uit) { s[16] = inp[1]; s[17] = inp[2]; this.zet(s, uit); },
  stap(s, inp, uit) {
    if (inp[2] && !s[17]) for (let i = 0; i < 8; ++i) s[8 + i] = s[i];
    if (!inp[3]) for (let i = 0; i < 8; ++i) s[i] = 0;
    else if (inp[1] && !s[16]) { for (let i = 7; i > 0; --i) s[i] = s[i - 1]; s[0] = inp[0]; }
    s[16] = inp[1]; s[17] = inp[2]; this.zet(s, uit);
  },
  zet(s, uit) { for (let i = 0; i < 8; ++i) uit[i] = s[8 + i]; uit[8] = s[7]; },
}`,
};

/**
 * De hele 595 met OE vast aan VSS (digitaleModellen.js, 1.68.0): alle pootjes komen als spanning binnen en de
 * uitgangen zijn spanningen achter 50 Ω, dus er blijft geen niet-lineaire vergelijking over. De logica en `s` zijn
 * die van SR595; s[16] en s[17] zijn ook het geheugen van de schmitt-triggers op de klokken (HC: 0,4 en 0,6 van de
 * voeding; HCT: 1,3 en 1,5 V).
 * @param {boolean} ttl
 * @returns {Chip}
 */
const sr595Aan = (ttl) => {
  const lees = [...SR595.lees, "vp", "vn"];
  return {
    soort: "74x595, OE aan VSS",
    lees,
    analoog: lees,
    uit: SR595.uit,
    analoogUit: SR595.uit,
    uitWeerstand: 50,
    lengte: 18,
    js: `{
  begin(s, inp, uit) { const d = this.drempel(inp); s[16] = inp[1] > d ? 1 : 0; s[17] = inp[2] > d ? 1 : 0; this.zet(s, inp, uit); },
  stap(s, inp, uit) {
    const d = this.drempel(inp), h = ${ttl ? "0.1" : "0.1 * (inp[4] - inp[5])"};
    const k = inp[1] > (s[16] ? d - h : d + h) ? 1 : 0, r = inp[2] > (s[17] ? d - h : d + h) ? 1 : 0;
    if (r && !s[17]) for (let i = 0; i < 8; ++i) s[8 + i] = s[i];
    if (!(inp[3] > d)) for (let i = 0; i < 8; ++i) s[i] = 0;
    else if (k && !s[16]) { for (let i = 7; i > 0; --i) s[i] = s[i - 1]; s[0] = inp[0] > d ? 1 : 0; }
    s[16] = k; s[17] = r; this.zet(s, inp, uit);
  },
  drempel(inp) { return ${ttl ? "inp[5] + 1.4" : "(inp[4] + inp[5]) / 2"}; },
  zet(s, inp, uit) { for (let i = 0; i < 8; ++i) uit[i] = s[8 + i] ? inp[4] : inp[5]; uit[8] = s[7] ? inp[4] : inp[5]; },
}`,
  };
};

/**
 * De 165 (1.44.0; sinds 1.69.0 met zijn elektrische kant, zoals sr595Aan): s[0..7] het register (D0 eerst, Q7 is
 * s[7]), s[8] de vorige stand van (CP of CE), s[9] die van CP: het geheugen van zijn schmitt-trigger.
 * PL laag laadt meteen, ook zonder klok.
 * @param {boolean} ttl
 * @returns {Chip}
 */
const sr165 = (ttl) => {
  const lees = ["pl", "cp", "ce", "ds", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "vp", "vn"];
  return {
    soort: "74x165",
    lees,
    analoog: lees,
    uit: ["q7", "q7n"],
    analoogUit: ["q7", "q7n"],
    uitWeerstand: 50,
    lengte: 10,
    js: `{
  begin(s, inp, uit) {
    const d = this.drempel(inp);
    s[9] = inp[1] > d ? 1 : 0; s[8] = s[9] || inp[2] > d ? 1 : 0;
    if (!(inp[0] > d)) this.laad(s, inp, d);
    this.zet(s, inp, uit);
  },
  stap(s, inp, uit) {
    const d = this.drempel(inp), h = ${ttl ? "0.1" : "0.1 * (inp[12] - inp[13])"};
    s[9] = inp[1] > (s[9] ? d - h : d + h) ? 1 : 0;
    const k = s[9] || inp[2] > d ? 1 : 0;
    if (!(inp[0] > d)) this.laad(s, inp, d);
    else if (k && !s[8]) { for (let i = 7; i > 0; --i) s[i] = s[i - 1]; s[0] = inp[3] > d ? 1 : 0; }
    s[8] = k; this.zet(s, inp, uit);
  },
  drempel(inp) { return ${ttl ? "inp[13] + 1.4" : "(inp[12] + inp[13]) / 2"}; },
  laad(s, inp, d) { for (let i = 0; i < 8; ++i) s[i] = inp[4 + i] > d ? 1 : 0; },
  zet(s, inp, uit) { uit[0] = s[7] ? inp[12] : inp[13]; uit[1] = s[7] ? inp[13] : inp[12]; },
}`,
  };
};

// Flipflops en tellers (1.47.0), de logica van digitaleTellers.js. Overal is s[lengte − 1] de vorige klok.

/** Een helft van de 74x74. CLR en PRE laag werken meteen; allebei laag: Q en Q̄ hoog. @type {Chip} */
const FF74 = {
  soort: "74x74",
  lees: ["clk", "d", "clr", "pre"],
  schmitt: ["clk"],
  uit: ["q", "qn"],
  lengte: 2,
  js: `{
  begin(s, inp, uit) { s[1] = inp[0]; this.zet(s, inp, uit); },
  stap(s, inp, uit) { if (inp[0] && !s[1]) s[0] = inp[1]; s[1] = inp[0]; this.zet(s, inp, uit); },
  zet(s, inp, uit) { if (!inp[3]) s[0] = 1; else if (!inp[2]) s[0] = 0; uit[0] = s[0]; uit[1] = s[0] && inp[2] ? 0 : 1; },
}`,
};

/** Acht D-flipflops met een klok (74x273, 374, 574); CLR laag wist meteen. @type {Chip} */
const REG8 = {
  soort: "74x273",
  lees: ["clk", "clr", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7"],
  schmitt: ["clk"],
  uit: ["q0", "q1", "q2", "q3", "q4", "q5", "q6", "q7"],
  lengte: 9,
  js: `{
  begin(s, inp, uit) { s[8] = inp[0]; this.zet(s, uit); },
  stap(s, inp, uit) {
    if (!inp[1]) for (let i = 0; i < 8; ++i) s[i] = 0;
    else if (inp[0] && !s[8]) for (let i = 0; i < 8; ++i) s[i] = inp[2 + i];
    s[8] = inp[0]; this.zet(s, uit);
  },
  zet(s, uit) { for (let i = 0; i < 8; ++i) uit[i] = s[i]; },
}`,
};

/** Binaire teller op de neergaande flank, RST hoog = nul (4020, 4024, 4040, 74x393). @returns {Chip} */
const binaireTeller = (/** @type {number} */ bits) => ({
  soort: `teller${bits}`,
  lees: ["clk", "rst"],
  schmitt: ["clk"],
  uit: Array.from({ length: bits }, (_, i) => `q${i}`),
  lengte: 2,
  js: `{
  begin(s, inp, uit) { s[1] = inp[0]; this.zet(s, uit); },
  stap(s, inp, uit) { if (inp[1]) s[0] = 0; else if (!inp[0] && s[1]) s[0] = (s[0] + 1) & ${2 ** bits - 1}; s[1] = inp[0]; this.zet(s, uit); },
  zet(s, uit) { for (let i = 0; i < ${bits}; ++i) uit[i] = (s[0] >> i) & 1; },
}`,
});
const CNTB4 = binaireTeller(4), CNTB7 = binaireTeller(7), CNTB12 = binaireTeller(12), CNTB14 = binaireTeller(14);

/** Teller van 4 bits die kan laden; MR laag wist meteen (161) of op de klok (163). @returns {Chip} */
const laadTeller = (/** @type {string} */ soort, /** @type {boolean} */ opKlok) => ({
  soort,
  lees: ["clk", "mr", "pe", "cep", "cet", "d0", "d1", "d2", "d3"],
  schmitt: ["clk"],
  uit: ["q0", "q1", "q2", "q3", "tc"],
  lengte: 2,
  js: `{
  begin(s, inp, uit) { s[1] = inp[0]; this.zet(s, inp, uit); },
  stap(s, inp, uit) {
    const flank = inp[0] && !s[1];
    if (!inp[1]) { if (${opKlok ? "flank" : "true"}) s[0] = 0; }
    else if (flank) { if (!inp[2]) s[0] = inp[5] + 2 * inp[6] + 4 * inp[7] + 8 * inp[8]; else if (inp[3] && inp[4]) s[0] = (s[0] + 1) & 15; }
    s[1] = inp[0]; this.zet(s, inp, uit);
  },
  zet(s, inp, uit) { for (let i = 0; i < 4; ++i) uit[i] = (s[0] >> i) & 1; uit[4] = s[0] === 15 && inp[4] ? 1 : 0; },
}`,
});
const CNT161 = laadTeller("74x161", false), CNT163 = laadTeller("74x163", true);

/**
 * De MCP3208 (digitaleOmzetters.js, 1.48.0). s[0] de klok sinds de startbit (1 = startbit, blijft staan op 31),
 * s[1] de vorige CLK, s[2] SGL en D2..D0 als getal, s[3] VIN/VREF, s[4] de bit op DOUT, s[5] of DOUT aan staat.
 * @type {Chip}
 */
const ADC3208 = {
  soort: "MCP3208",
  lees: ["cs", "clk", "din", "ch0", "ch1", "ch2", "ch3", "ch4", "ch5", "ch6", "ch7", "vref", "agnd"],
  analoog: ["ch0", "ch1", "ch2", "ch3", "ch4", "ch5", "ch6", "ch7", "vref", "agnd"],
  schmitt: ["clk"],
  uit: ["dq", "aan"],
  lengte: 6,
  js: `{
  begin(s, inp, uit) { s[1] = inp[1]; this.zet(s, uit); },
  stap(s, inp, uit) {
    const k = inp[1], neer = !k && s[1];
    if (inp[0]) { s[0] = 0; s[2] = 0; s[4] = 0; s[5] = 0; }
    else if (k && !s[1]) {
      if (s[0] > 0 && s[0] < 5) s[2] = 2 * s[2] + inp[2];
      if (s[0] > 0 ? s[0] < 31 : inp[2]) s[0] += 1;
    }
    // Bemonsteren van de opgaande flank van klok 5 tot de neergaande van klok 6.
    if (s[0] === 5 || (s[0] === 6 && k)) {
      const kanaal = s[2] & 7, min = s[2] & 8 ? inp[12] : inp[3 + (kanaal ^ 1)];
      s[3] = Math.min(1, Math.max(0, (inp[3 + kanaal] - min) / Math.max(inp[11] - inp[12], 0.01)));
    }
    if (neer && !inp[0]) {
      const n = s[0], code = Math.min(4095, Math.floor(4096 * s[3] + 0.01));
      s[5] = n >= 6 ? 1 : 0;
      s[4] = n >= 7 && n <= 29 ? (code >> Math.abs(n - 18)) & 1 : 0;
    }
    s[1] = k; this.zet(s, uit);
  },
  zet(s, uit) { uit[0] = s[4]; uit[1] = s[5]; },
}`,
};

/**
 * De AD7606 in de seriële stand (digitaleOmzetters.js, 1.49.0). s[0..2] de vorige SCLK, CONVST A en B, s[3] en s[4] of
 * V1..V4 en V5..V8 vastgehouden zijn, s[5] de plaats in de uitlezing (0..128), s[6..13] de vastgehouden ingangen en
 * s[14..21] de uitleesregisters (deel van het bereik, −1..1). `w` is BUSY achter een RC: hoog = klaar.
 * @type {Chip}
 */
const ADC7606 = {
  soort: "AD7606",
  lees: ["cs", "sclk", "cva", "cvb", "rst", "stby", "par", "range", "w", "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8"],
  analoog: ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8"],
  schmitt: ["sclk", "w"],
  uit: ["da", "db", "aan", "busy", "frst"],
  lengte: 22,
  js: `{
  begin(s, inp, uit) { s[0] = inp[1]; s[1] = inp[2]; s[2] = inp[3]; this.zet(s, inp, uit); },
  stap(s, inp, uit) {
    if (inp[4] || !inp[5]) { s[3] = s[4] = s[5] = 0; for (let i = 14; i < 22; ++i) s[i] = 0; }
    else {
      if (inp[8]) {
        if (s[3] && s[4]) { for (let i = 0; i < 8; ++i) s[14 + i] = s[6 + i]; s[5] = 0; }
        s[3] = s[4] = 0;
      } else {
        if (inp[2] && !s[1] && !s[3]) { s[3] = 1; this.houd(s, inp, 0); }
        if (inp[3] && !s[2] && !s[4]) { s[4] = 1; this.houd(s, inp, 4); }
      }
      if (inp[0]) s[5] -= s[5] % 16; else if (inp[1] && !s[0] && s[5] < 128) s[5] += 1;
    }
    s[0] = inp[1]; s[1] = inp[2]; s[2] = inp[3]; this.zet(s, inp, uit);
  },
  houd(s, inp, van) { for (let i = van; i < van + 4; ++i) s[6 + i] = inp[9 + i] / (inp[7] ? 10 : 5); },
  bit(s, extra) {
    if (s[5] > 127) return 0;
    const code = Math.min(32767, Math.max(-32768, Math.floor(32768 * s[14 + (((s[5] >> 4) + extra) & 7)] + 0.5)));
    return (code >> (15 - (s[5] & 15))) & 1;
  },
  zet(s, inp, uit) {
    uit[0] = this.bit(s, 0); uit[1] = this.bit(s, 4); uit[2] = !inp[0] && inp[6] ? 1 : 0; uit[3] = s[3] && s[4] ? 1 : 0;
    uit[4] = s[5] < 15 || (s[5] === 15 && inp[1]) ? 1 : 0;
  },
}`,
};

/** De ingebouwde chips, op de naam van hun subcircuit. @type {Record<string, Chip>} */
/**
 * De logica van de MT8816 (schakelmatrix.js, 1.50.0): 128 doorzichtige grendels. Zolang STROBE en CS hoog zijn volgt
 * het gekozen kruispunt DATA; RESET hoog zet alles uit. s[0] telt hoeveel er aan staan, zodat een RESET die al
 * niets meer te doen heeft niets kost. De uitgangen zelf zijn het geheugen: uit[16·y + x].
 * @type {Chip}
 */
const SW8816 = {
  soort: "MT8816",
  lees: ["ax0", "ax1", "ax2", "ax3", "ay0", "ay1", "ay2", "data", "strobe", "cs", "reset"],
  uit: Array.from({ length: 128 }, (_, n) => `l${n % 16}_${n >> 4}`),
  lengte: 1,
  js: `{
  begin(s, inp, uit) { this.stap(s, inp, uit); },
  stap(s, inp, uit) {
    if (inp[10]) { if (s[0]) { uit.fill(0); s[0] = 0; } return; }
    if (!inp[8] || !inp[9]) return;
    const a = inp[0] + 2 * inp[1] + 4 * inp[2] + 8 * inp[3];
    const n = 16 * (inp[4] + 2 * inp[5] + 4 * inp[6]) + (a < 6 ? a : a < 8 ? a + 6 : a < 14 ? a - 2 : a);
    if (uit[n] !== inp[7]) { s[0] += inp[7] ? 1 : -1; uit[n] = inp[7]; }
  },
}`,
};

/**
 * De MT8816 als kiezer (schakelmatrix.js, 1.65.0): elke uitgang volgt de ene ingang die erop geschakeld staat. Er
 * zitten geen schakelaars in de vergelijkingen, dus de kern groeit niet met het aantal kruispunten. Alle pootjes
 * komen als spanning binnen: de drempel van de besturing (0,9 V + een tiende van de voeding) rekent de chip zelf.
 * Een uitgang met twee of meer bronnen wordt 0 V en staat in `s` als -2: het model kan niet mengen en kiest niet.
 * s: per uitgang [de bronnen als bits], daarna per uitgang de bron die telt (-1 geen, -2 meer dan een).
 * @param {boolean} yNaarX  Y in en X uit (de matrixkaart), anders X in en Y uit
 * @returns {Chip}
 */
const kiezer8816 = (yNaarX) => {
  const [van, naar, ni, nu] = yNaarX ? ["y", "x", 8, 16] : ["x", "y", 16, 8];
  const lees = ["ax0", "ax1", "ax2", "ax3", "ay0", "ay1", "ay2", "data", "strobe", "cs", "reset", "vp", "vn", ...Array.from({ length: ni }, (_, i) => `${van}${i}`)];
  return {
    soort: "MT8816 kiezer",
    lees,
    analoog: lees,
    uit: Array.from({ length: nu }, (_, i) => `${naar}${i}`),
    analoogUit: Array.from({ length: nu }, (_, i) => `${naar}${i}`),
    uitWeerstand: 45,
    lengte: 2 * nu,
    js: `{
  begin(s, inp, uit) { this.wis(s); this.zet(s, inp, uit); },
  wis(s) { for (let k = 0; k < ${nu}; ++k) { s[k] = 0; s[${nu} + k] = -1; } },
  zet(s, inp, uit) { for (let k = 0; k < ${nu}; ++k) { const b = s[${nu} + k]; uit[k] = b < 0 ? 0 : inp[13 + b]; } },
  stap(s, inp, uit) {
    const d = inp[12] + 0.9 + 0.1 * (inp[11] - inp[12]);
    if (inp[10] > d) this.wis(s);
    else if (inp[8] > d && inp[9] > d) {
      const a = (inp[0] > d ? 1 : 0) + (inp[1] > d ? 2 : 0) + (inp[2] > d ? 4 : 0) + (inp[3] > d ? 8 : 0);
      const x = a < 6 ? a : a < 8 ? a + 6 : a < 14 ? a - 2 : a, y = (inp[4] > d ? 1 : 0) + (inp[5] > d ? 2 : 0) + (inp[6] > d ? 4 : 0);
      const u = ${yNaarX ? "x" : "y"}, b = 1 << ${yNaarX ? "y" : "x"}, m = inp[7] > d ? s[u] | b : s[u] & ~b;
      if (m !== s[u]) { s[u] = m; s[${nu} + u] = m === 0 ? -1 : m & (m - 1) ? -2 : 31 - Math.clz32(m); }
    }
    this.zet(s, inp, uit);
  },
}`,
  };
};

/**
 * Een decoder van de 74-serie (digitaleModellen.js, 1.67.0): een van de uitgangen is actief. Alle pootjes komen als
 * spanning binnen en de uitgang is een spanning, dus er blijft geen niet-lineaire vergelijking over: op de matrixkaart
 * van MusicBrain (twee 595's, een 238 en acht kiezers) ging de rekentijd live van 28 naar 16 procent.
 * @param {{adres: string[], toe: string[], hoog: string[], laag: boolean, ttl: boolean}} vorm
 *   hoog: welke pinnen van `toe` hoog moeten zijn om te werken (de andere laag); laag: de uitgang is actief laag
 * @returns {Chip}
 */
const decoder = ({ adres, toe, hoog, laag, ttl }) => {
  const lees = [...adres, ...toe, "vp", "vn"], na = adres.length, n = 2 ** na;
  const P = `inp[${na + toe.length}]`, N = `inp[${na + toe.length + 1}]`;
  return {
    soort: `decoder ${na} naar ${n}`,
    lees,
    analoog: lees,
    uit: Array.from({ length: n }, (_, k) => `y${k}`),
    analoogUit: Array.from({ length: n }, (_, k) => `y${k}`),
    uitWeerstand: 50,
    lengte: 0,
    js: `{
  begin(s, inp, uit) { this.stap(s, inp, uit); },
  stap(s, inp, uit) {
    const d = ${ttl ? `${N} + 1.4` : `(${P} + ${N}) / 2`};
    const n = ${toe.map((p, i) => (hoog.includes(p) ? `inp[${na + i}] > d` : `!(inp[${na + i}] > d)`)).join(" && ")} ? ${adres.map((_, i) => `(inp[${i}] > d ? ${1 << i} : 0)`).join(" + ")} : -1;
    for (let k = 0; k < ${n}; ++k) uit[k] = ${laag ? `k === n ? ${N} : ${P}` : `k === n ? ${P} : ${N}`};
  },
}`,
  };
};
const A3 = { adres: ["a0", "a1", "a2"], toe: ["e1", "e2", "e3"], hoog: ["e3"] };
const A4 = { adres: ["a0", "a1", "a2", "a3"], toe: ["e0", "e1"], hoog: [] };

/**
 * Het anker van een relais (relais.js, 1.51.0). `sp` is de spoelstroom als deel van de nominale (analoog, met
 * teken): aan boven 0,65, af onder 0,25, daartussen zoals het stond. De richting maakt niet uit.
 * @type {Chip}
 */
const RELAIS = {
  soort: "relais",
  lees: ["sp"],
  analoog: ["sp"],
  uit: ["aan"],
  lengte: 0,
  js: `{
  begin(s, inp, uit) { uit[0] = Math.abs(inp[0]) > 0.65 ? 1 : 0; },
  stap(s, inp, uit) { const a = Math.abs(inp[0]); if (a > 0.65) uit[0] = 1; else if (a < 0.25) uit[0] = 0; },
}`,
};

/**
 * Hoeveel keer trager de oscillator van een klokchip voor een emmertjeslijn loopt dan de echte (bbd.js, 1.57.0):
 * de echte klok (tot 200 kHz) is op de bemonstering van de kern niet te volgen. De teller rekent terug.
 */
export const KLOK_TRAGER = 1024;
/** Volt per hertz op het kloknet tussen klokchip en emmertjeslijn: 1 V is 100 kHz. */
export const KLOK_VOLT_PER_HZ = 1e-5;
/** Hoeveel monsters een emmertjeslijn onthoudt: 1,4 s op 48 kHz, 0,34 s bij vier keer overbemonsteren. */
export const BBD_RING = 65536;

/**
 * De frequentiemeter van een klokchip (bbd.js). `q` is de stand van de vertraagde oscillator (0..1), `t` de tijd
 * in seconden. Hij meet de tijd tussen twee omslagen (op een deel van een monster, door te interpoleren) en zet
 * de klokfrequentie als spanning op `f`: de oscillator loopt KLOK_TRAGER keer te traag en de klok is de helft van
 * de oscillator. Tot de eerste twee omslagen: 40 kHz.
 * Over een hele periode (twee omslagen terug): de twee helften zijn niet precies even lang.
 * s: [vorige q, vorige t, moment van de laatste omslag (of -1), de spanning, begonnen, de omslag daarvoor (of -1)].
 * @type {Chip}
 */
const KLOKTELLER = {
  soort: "klokteller",
  lees: ["q", "t"],
  analoog: ["q", "t"],
  uit: ["f"],
  analoogUit: ["f"],
  lengte: 6,
  js: `{
  begin(s, inp, uit) { uit[0] = 0.4; },
  stap(s, inp, uit) {
    const q = inp[0], t = inp[1];
    if (!s[4] || t < s[1]) { s[0] = q; s[1] = t; s[2] = -1; s[5] = -1; if (!s[4]) s[3] = 0.4; s[4] = 1; uit[0] = s[3]; return; }
    if ((s[0] - 0.5) * (q - 0.5) < 0) {
      const om = s[1] + (0.5 - s[0]) / (q - s[0]) * (t - s[1]);
      if (s[5] >= 0 && om > s[5]) s[3] = Math.min(20, Math.max(0.005, ${KLOK_TRAGER * KLOK_VOLT_PER_HZ} / (2 * (om - s[5]))));
      s[5] = s[2]; s[2] = om;
    }
    s[0] = q; s[1] = t; uit[0] = s[3];
  },
}`,
};

/**
 * Een emmertjeslijn (BBD) van `trappen` trappen (bbd.js, 1.57.0). De klok is geen reeks pulsen maar een spanning
 * die de klokfrequentie voorstelt (`cp`, KLOK_VOLT_PER_HZ). Het signaal dat nu naar buiten komt, ging naar binnen
 * toen de klok trappen/2 perioden minder had geteld: de chip telt de klokperioden op (de fase) en zoekt in een
 * ring het moment met die fase terug, met interpolatie. Zo klopt de toonhoogte ook als de klok beweegt.
 * `vd` is de voeding (het teken zegt P- of N-kanaal), `t` de tijd in seconden. Het signaal wordt begrensd op het
 * rechte deel van de chip: tussen 0,4 en 0,8 keer de voeding, gerekend vanaf GND.
 * s: [schrijfplek, fase, vorige t, klokfrequentie (afgevlakt), leesplek, begonnen, dan de ring met het signaal en
 * de ring met de fase].
 * @returns {Chip}
 */
const emmertjes = (/** @type {number} */ trappen) => ({
  soort: `bbd${trappen}`,
  lees: ["in", "cp", "vd", "t"],
  analoog: ["in", "cp", "vd", "t"],
  uit: ["o1", "o2"],
  analoogUit: ["o1", "o2"],
  uitWeerstand: 1000,
  lengte: 6 + 2 * BBD_RING,
  js: `{
  begin(s, inp, uit) { uit[0] = 0; uit[1] = 0; },
  klem(v, vd) { const a = vd < 0 ? -v : v, m = Math.abs(vd), b = a < 0.4 * m ? 0.4 * m : a > 0.8 * m ? 0.8 * m : a; return vd < 0 ? -b : b; },
  stap(s, inp, uit) {
    const L = ${BBD_RING}, X = 6, P = 6 + L;
    const x = this.klem(inp[0], inp[2]), t = inp[3], dt = t - s[2];
    const f = Math.min(2e6, Math.max(500, Math.abs(inp[1]) * ${1 / KLOK_VOLT_PER_HZ}));
    s[2] = t;
    if (!s[5] || !(dt > 0) || dt > 0.01) {
      s[0] = 0; s[1] = 0; s[3] = f; s[4] = 0; s[5] = 1; s[X] = x; s[P] = 0; uit[0] = x; uit[1] = x; return;
    }
    s[3] += (f - s[3]) * Math.min(1, dt / 0.003);
    s[1] += s[3] * dt;
    let w = s[0] + 1; if (w === L) w = 0;
    let r = s[4];
    if (w === r) { ++r; if (r === L) r = 0; }
    s[X + w] = x; s[P + w] = s[1]; s[0] = w;
    const doel = s[1] - ${trappen / 2};
    for (;;) { if (r === w) break; let n = r + 1; if (n === L) n = 0; if (s[P + n] > doel) break; r = n; }
    s[4] = r;
    let y = s[X + r];
    if (r !== w && s[P + r] <= doel) { let n = r + 1; if (n === L) n = 0; const d = s[P + n] - s[P + r]; if (d > 0) y += (s[X + n] - y) * (doel - s[P + r]) / d; }
    uit[0] = y; uit[1] = y;
  },
}`,
});
const BBD128 = emmertjes(128), BBD256 = emmertjes(256), BBD512 = emmertjes(512), BBD1024 = emmertjes(1024), BBD2048 = emmertjes(2048), BBD4096 = emmertjes(4096);

export const CHIPS = {
  // Emmertjeslijnen en de frequentiemeter van hun klokchip (bbd.js).
  BBD128, BBD256, BBD512, BBD1024, BBD2048, BBD4096, KLOKTELLER,
  // Het anker van een relais (relais.js).
  RELAIS,
  // De 128 grendels van de schakelmatrix MT8816 (schakelmatrix.js).
  SW8816,
  // Dezelfde chip als kiezer: een bron per uitgang, zonder schakelaars.
  KIES8816YX: kiezer8816(true), KIES8816XY: kiezer8816(false),
  // De logica van de 74HC595 en 74HC165 (digitaleModellen.js); de T-vorm hoort bij HCT.
  SR595, SR595T: SR595, SR595AAN: sr595Aan(false), SR595AANT: sr595Aan(true), SR165: sr165(false), SR165T: sr165(true),
  // Decoders (digitaleModellen.js); de T-vorm hoort bij HCT.
  DEC138: decoder({ ...A3, laag: true, ttl: false }), DEC138T: decoder({ ...A3, laag: true, ttl: true }),
  DEC238: decoder({ ...A3, laag: false, ttl: false }), DEC238T: decoder({ ...A3, laag: false, ttl: true }),
  DEC154: decoder({ ...A4, laag: true, ttl: false }), DEC154T: decoder({ ...A4, laag: true, ttl: true }),
  // Flipflops en tellers (digitaleTellers.js).
  FF74, FF74T: FF74, REG8, REG8T: REG8, CNT161, CNT161T: CNT161, CNT163, CNT163T: CNT163,
  CNTB4, CNTB4T: CNTB4, CNTB7, CNTB7T: CNTB7, CNTB12, CNTB12T: CNTB12, CNTB14, CNTB14T: CNTB14,
  // A/D-converters (digitaleOmzetters.js).
  ADC3208, ADC7606,
  // Decadeteller: telt op een opgaande flank van (CLK en niet CKEN); RESET hoog houdt hem op 0.
  // s[0]: de stand (0..9), s[1]: (CLK en niet CKEN) van het vorige monster.
  CNT4017: {
    soort: "4017",
    lees: ["clk", "cken", "rst"],
    schmitt: ["clk"],
    uit: ["q0", "q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9", "co"],
    lengte: 2,
    js: `{
  begin(s, inp, uit) { s[1] = inp[0] && !inp[1] ? 1 : 0; this.zet(s, uit); },
  stap(s, inp, uit) {
    const k = inp[0] && !inp[1] ? 1 : 0;
    if (inp[2]) s[0] = 0; else if (k && !s[1]) s[0] = s[0] === 9 ? 0 : s[0] + 1;
    s[1] = k; this.zet(s, uit);
  },
  zet(s, uit) { for (let q = 0; q < 10; ++q) uit[q] = s[0] === q ? 1 : 0; uit[10] = s[0] < 5 ? 1 : 0; },
}`,
  },
};

/**
 * Controleert een chip; gooit met wat er niet klopt.
 * @param {string} subckt
 * @param {Chip} chip
 * @returns {Chip}
 */
export function keurChip(subckt, chip) {
  const fout = (/** @type {string} */ wat) => { throw new Error(`digitale chip ${subckt}: ${wat}`); };
  for (const lijst of /** @type {const} */ (["lees", "uit"])) {
    if (!Array.isArray(chip[lijst]) || !chip[lijst].length) fout(`geen pinnen in ${lijst}`);
  }
  const pinnen = [...chip.lees, ...chip.uit];
  if (new Set(pinnen).size !== pinnen.length) fout("een pin staat er twee keer in");
  for (const p of chip.schmitt || []) if (!chip.lees.includes(p)) fout(`schmitt-trigger op ${p}, maar die pin leest de chip niet`);
  for (const p of chip.analoog || []) {
    if (!chip.lees.includes(p)) fout(`analoge ingang ${p}, maar die pin leest de chip niet`);
    if (chip.schmitt?.includes(p)) fout(`${p} is analoog en heeft een schmitt-trigger`);
  }
  for (const p of chip.analoogUit || []) if (!chip.uit.includes(p)) fout(`analoge uitgang ${p}, maar die pin stuurt de chip niet`);
  if (chip.uitWeerstand !== undefined && !(chip.uitWeerstand > 0)) fout("uitWeerstand is geen getal groter dan nul");
  if (!Number.isInteger(chip.lengte) || chip.lengte < 0) fout("lengte (van de toestand) is geen geheel getal");
  if (chip.tik !== undefined && !(chip.tik > 0)) fout("tik is geen getal groter dan nul");
  if (chip.extern !== undefined) {
    if (typeof chip.extern !== "string" || !chip.extern) fout("extern is geen naam");
    if (chip.js !== undefined) fout("extern en js samen");
    return chip;
  }
  for (const f of ["begin", "stap"]) if (!new RegExp(`\\b${f}\\s*\\(s, inp, uit\\)`).test(chip.js || "")) fout(`${f}(s, inp, uit) ontbreekt in js`);
  return chip;
}

/**
 * De code voor de chips in een kern: per chip zijn rijen en wat er na elk monster gebeurt.
 * @param {any[]} DIG `digitaal` uit de tussenvorm
 * @returns {string[]} regels met digitaalLees(), digitaalZet(), digToestand(), digZet(t) en digOpnieuw()
 */
export function schrijfChips(DIG) {
  if (!DIG.length) return [`function digitaalLees() {}`, `function digitaalZet() {}`];
  const yv = (/** @type {number} */ j) => (j < 0 ? "0" : `y[${j}]`);
  // Twee chips van dezelfde soort delen hun functies.
  /** @type {Map<string, number>} */
  const functies = new Map();
  // Een softwareonderdeel (extern) heeft per chip zijn eigen object: zijn toestand zit in dat object.
  const nrVan = DIG.map(({ chip }, c) => {
    const sleutel = chip.extern !== undefined ? `extern ${c}` : chip.js;
    if (!functies.has(sleutel)) functies.set(sleutel, functies.size);
    return functies.get(sleutel);
  });
  const uniek = [...functies.values()].map((f) => DIG[nrVan.indexOf(f)]);
  const heeftExtern = DIG.some((d) => d.chip.extern !== undefined);
  const tik = (/** @type {number} */ c) => DIG[c].chip.tik;
  return [
    `// Digitale chips (digitaal.js): per chip de toestand digS, de logische ingangen digI en de uitgangen digU.`,
    ...(heeftExtern ? [
      `/** De code van een softwareonderdeel: van wie de kern maakt (extern), of uit globalThis.omniumSoftware (een worklet). */`,
      `function software(soort, naam) { const e = typeof extern !== "undefined" && extern ? extern : globalThis.omniumSoftware; const f = e && e[soort]; if (typeof f !== "function") throw new Error("softwareonderdeel " + naam + ": geen code voor " + soort); return f(naam); }`,
    ] : []),
    ...uniek.map((d, f) => (d.chip.extern !== undefined ? `const chip${f} = software(${JSON.stringify(d.chip.extern)}, ${JSON.stringify(d.naam)});` : `const chip${f} = ${d.chip.js};`)),
    ...DIG.map((d, c) => `const digS${c} = new Float64Array(${d.chip.lengte}), digI${c} = new ${d.chip.analoog?.length ? "Float64Array" : "Uint8Array"}(${d.chip.lees.length}), digU${c} = new ${d.chip.analoogUit?.length ? "Float64Array" : "Uint8Array"}(${d.chip.uit.length}); chip${nrVan[c]}.begin(digS${c}, digI${c}, digU${c});${tik(c) ? ` const digT${c} = new Float64Array(1);` : ""}`),
    // digT: het deel van een tik dat verstreken is (alleen bij een chip met een tikfrequentie); het gaat mee in de toestand.
    `const digNamen = ${JSON.stringify(DIG.map((d) => d.naam))}, digRijen = [${DIG.map((_, c) => `[digS${c}, digI${c}, digU${c}${tik(c) ? `, digT${c}` : ""}]`).join(", ")}];`,
    `// Het eerste monster van een chip: hij neemt zijn ingangen over zonder dat iets een flank is.`,
    `const digStart = new Uint8Array(${DIG.length}).fill(1);`,
    `/** Na een monster: de chips lezen hun pootjes en rekenen hun logica. */`,
    `function digitaalLees() {`,
    ...DIG.flatMap((d, c) => {
      const { lees, schmitt = [], analoog = [] } = d.chip;
      const boven = (/** @type {string} */ p, /** @type {number} */ deel) => `${yv(d.lees[p])} - vs > ${deel} * vd`;
      const spanning = (/** @type {string} */ p, /** @type {number} */ k) => `digI${c}[${k}] = ${yv(d.lees[p])} - vs;`;
      return [
        `  { const vs = ${yv(d.lees.vss)}, vd = ${yv(d.lees.vdd)} - vs;`,
        `    if (digStart[${c}]) {`,
        `      digStart[${c}] = 0; ${lees.map((p, k) => (analoog.includes(p) ? spanning(p, k) : `digI${c}[${k}] = ${boven(p, 0.5)} ? 1 : 0;`)).join(" ")}`,
        `      digS${c}.fill(0); digU${c}.fill(0); chip${nrVan[c]}.begin(digS${c}, digI${c}, digU${c});${tik(c) ? ` digT${c}[0] = 0;` : ""}`,
        // Software rekent op haar eigen tik: tussen twee tikken leest ze niet (FS is de rekenfrequentie van de kern).
        tik(c) ? `    } else if ((digT${c}[0] += ${tik(c)} / FS) >= 1) { digT${c}[0] -= 1;` : `    } else {`,
        // Schmitt-trigger: hoog boven 0,6·VDD, laag onder 0,4·VDD, daartussen zoals hij stond.
        ...lees.map((p, k) => (analoog.includes(p) ? `      ${spanning(p, k)}` : schmitt.includes(p)
          ? `      if (digI${c}[${k}]) { if (${yv(d.lees[p])} - vs < 0.4 * vd) digI${c}[${k}] = 0; } else if (${boven(p, 0.6)}) digI${c}[${k}] = 1;`
          : `      digI${c}[${k}] = ${boven(p, 0.5)} ? 1 : 0;`)),
        `      chip${nrVan[c]}.stap(digS${c}, digI${c}, digU${c});`,
        `    } }`,
      ];
    }),
    `}`,
    `/** De uitgangen van de chips als bronnen (na bronnen(), die ze anders op 0 zet). */`,
    `function digitaalZet() { ${DIG.flatMap((d, c) => d.chip.uit.map((p, k) => `u[${d.zet[p]}] = digU${c}[${k}];`)).join(" ")} }`,
    `/** De chips als in een nieuwe kern. */`,
    `function digOpnieuw() { digStart.fill(1); ${DIG.map((_, c) => `for (const r of digRijen[${c}]) r.fill(0); chip${nrVan[c]}.begin(digS${c}, digI${c}, digU${c});`).join(" ")} }`,
    `/** De stand van de chips op naam (toestand, ingangen, uitgangen achter elkaar): over een wissel of een nieuwe kern heen telt een chip door. */`,
    `function digToestand() { const t = {}; digNamen.forEach((naam, c) => { t[naam] = digRijen[c].flatMap((r) => Array.from(r)); }); return t; }`,
    `function digZet(t) { if (!t) return; digNamen.forEach((naam, c) => { const s = t[naam], r = digRijen[c]; if (!s || s.length !== r.reduce((n, x) => n + x.length, 0)) return; let p = 0; for (const x of r) { for (let k = 0; k < x.length; ++k) x[k] = s[p++]; } digStart[c] = 0; }); }`,
  ];
}
