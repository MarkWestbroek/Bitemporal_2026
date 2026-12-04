/**
 * Grafiektegel — van rijen naar een grafiek, zonder React en zonder ECharts.
 *
 * Twee zuivere stappen, zodat ze los te testen zijn:
 *   1. `bouwGrafiekgegevens` groepeert de rijen van een QueryDefinitie op de categorie (en
 *      eventueel de reeks) en telt op: het aantal rijen, of de som / het gemiddelde / het
 *      minimum / het maximum van de meetwaarde.
 *   2. `grafiekOptie` maakt daar de ECharts-optie van voor staaf, lijn, taart of radar.
 *
 * De kruistabel (Kruistabel.jsx) gebruikt stap 1 ook: categorie = rijen, reeks = kolommen.
 *
 * De tegel zegt *wat* (categorie, meetwaarde, reeks); deze module bepaalt *hoe*. De definitie
 * noemt de bibliotheek niet, zodat dezelfde tegel later ook een Superset-grafiek kan worden
 * (plan 2026-12-03 BI-weergaven, §5 en §7.2).
 *
 * Optellen gebeurt in de browser, over de rijen die het document teruggeeft. GraphQL-lijsten
 * zijn begrensd op 100 rijen per aanroep (`PAGINA_GROOTTE` in publicatieData.js); wie meer
 * wil optellen heeft aggregatie op de server nodig.
 */

/** Vaste volgorde van de reekskleuren; de volgorde zelf is de waarborg bij kleurenblindheid. */
export const REEKSKLEUREN = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

/** Meer reeksen dan kleuren worden samengevoegd tot één reeks "Overig". */
export const MAX_REEKSEN = REEKSKLEUREN.length;

/** Een taart met meer dan zes punten is niet te lezen; de staart wordt "Overig". */
export const MAX_TAARTPUNTEN = 6;

export const GRAFIEKSOORTEN = ["staaf", "lijn", "taart", "radar"];

/** Een kruistabel kleurt op waarde, niet per reeks: daar mogen meer kolommen in. */
export const MAX_KRUISTABELKOLOMMEN = 20;

/**
 * Kleurschaal van de kruistabel: één tint, licht → donker (stap 100–350 van de blauwe reeks).
 * Donkere inkt blijft op elke stap leesbaar (contrast ≥ 6:1); het getal staat altijd in de cel,
 * de kleur is alleen een tweede aanwijzing.
 */
export const KLEURSCHAAL = ["#cce3fd", "#b6d5f8", "#9dc8f7", "#84b9f3", "#6aabf1", "#519ced"];

const LEEG = "(leeg)";
const OVERIG = "Overig";
const INKT = "#191919";
const INKT_ZACHT = "#666666";
const RASTER = "#e7e7e7";
const AS = "#c2c2c2";

function sleutel(v) {
  if (v == null) return LEEG;
  const s = String(v).trim();
  return s === "" ? LEEG : s;
}

/** Leest een getal uit een veldwaarde; ook "12,5" (Nederlandse komma). Geen getal → null. */
export function alsGetal(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || v === "") return null;
  const n = Number(String(v).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function voegSamen(aggregatie, getallen) {
  if (getallen.length === 0) return null;
  switch (aggregatie) {
    case "gemiddelde": return getallen.reduce((a, b) => a + b, 0) / getallen.length;
    case "minimum": return Math.min(...getallen);
    case "maximum": return Math.max(...getallen);
    default: return getallen.reduce((a, b) => a + b, 0);
  }
}

/** Leesbare naam van wat er opgeteld is; gebruikt als as- en reeksnaam. */
export function meetwaardeNaam({ meetwaarde, aggregatie }) {
  if (!meetwaarde) return "aantal";
  const veld = meetwaarde.split(".").pop().replace(/_/g, " ");
  return aggregatie && aggregatie !== "som" ? `${aggregatie} ${veld}` : veld;
}

/**
 * Groepeert en telt op.
 *
 * @param {object[]} rijen
 * @param {(rij: object, veldpad: string) => unknown} waardeVan  leest een veldpad uit een rij
 * @param {{categorie: string, meetwaarde?: string, aggregatie?: string, reeks?: string}} tegel
 * @param {{maxReeksen?: number}} [opties]  standaard het aantal reekskleuren
 * @returns {{categorieen: string[], reeksen: {naam: string, waarden: (number|null)[]}[],
 *            overgeslagen: number, samengevoegd: number}}
 *   `categorieen` staan in de volgorde waarin ze in de rijen voorkomen: de sortering van de
 *   query bepaalt de volgorde van de grafiek. Eén uitzondering: zijn alle categorieën getallen
 *   (jaren, klassen), dan staan ze oplopend; een tijdas door elkaar is nooit de bedoeling. `overgeslagen` telt rijen waarvan de meetwaarde
 *   geen getal is; `samengevoegd` het aantal reeksen dat in "Overig" is opgegaan.
 */
export function bouwGrafiekgegevens(rijen, waardeVan, tegel, { maxReeksen = MAX_REEKSEN } = {}) {
  const { categorie, meetwaarde, aggregatie, reeks } = tegel;
  const categorieen = [];
  const reeksNamen = [];
  const cellen = new Map(); // reeks → categorie → getallen
  let overgeslagen = 0;

  for (const rij of rijen || []) {
    const cat = sleutel(waardeVan(rij, categorie));
    const rks = reeks ? sleutel(waardeVan(rij, reeks)) : meetwaardeNaam(tegel);
    let getal = 1;
    if (meetwaarde) {
      getal = alsGetal(waardeVan(rij, meetwaarde));
      if (getal == null) { overgeslagen += 1; continue; }
    }
    if (!categorieen.includes(cat)) categorieen.push(cat);
    if (!cellen.has(rks)) { cellen.set(rks, new Map()); reeksNamen.push(rks); }
    const perCat = cellen.get(rks);
    if (!perCat.has(cat)) perCat.set(cat, []);
    perCat.get(cat).push(getal);
  }

  // Alleen getallen als categorie (een jaartal): oplopend, met "(leeg)" achteraan.
  const echte = categorieen.filter((c) => c !== LEEG);
  if (echte.length > 1 && echte.every((c) => alsGetal(c) != null)) {
    categorieen.sort((a, b) => (a === LEEG) - (b === LEEG) || alsGetal(a) - alsGetal(b));
  }

  // Zonder meetwaarde tellen we rijen: dat is altijd een som van enen.
  const agg = meetwaarde ? aggregatie || "som" : "som";
  let reeksen = reeksNamen.map((naam) => ({
    naam,
    waarden: categorieen.map((c) => voegSamen(agg, cellen.get(naam).get(c) || [])),
  }));

  // Te veel reeksen: alle op één na blijven, de rest gaat samen in "Overig". Alleen bij
  // optellen (som/aantal) is dat een eerlijk getal; anders vervalt de staart.
  let samengevoegd = 0;
  if (reeksen.length > maxReeksen) {
    const kop = reeksen.slice(0, maxReeksen - 1);
    const staart = reeksen.slice(maxReeksen - 1);
    samengevoegd = staart.length;
    if (agg === "som") {
      kop.push({
        naam: OVERIG,
        waarden: categorieen.map((_, i) => {
          const g = staart.map((r) => r.waarden[i]).filter((w) => w != null);
          return g.length ? g.reduce((a, b) => a + b, 0) : null;
        }),
      });
    }
    reeksen = kop;
  }
  return { categorieen, reeksen, overgeslagen, samengevoegd };
}

/** Optellen (aantal of som): alleen dan zijn een stapel en een totaal een eerlijk getal. */
export function teltOp({ meetwaarde, aggregatie }) {
  return !meetwaarde || !aggregatie || aggregatie === "som";
}

/** Stapelen geldt voor staaf en lijn; taart en radar negeren het. */
export function isGestapeld(tegel) {
  return tegel.gestapeld === true && (tegel.grafieksoort === "staaf" || tegel.grafieksoort === "lijn");
}

/** Wat er aan de definitie ontbreekt om te kunnen tekenen; null als het klopt. */
export function grafiekFout(tegel, gegevens) {
  if (!GRAFIEKSOORTEN.includes(tegel.grafieksoort)) {
    return `Kies een grafieksoort (${GRAFIEKSOORTEN.join(", ")}).`;
  }
  if (!tegel.categorie) return "Vul de categorie in: het veldpad waarop gegroepeerd wordt.";
  if (isGestapeld(tegel) && !teltOp(tegel)) {
    return `Stapelen kan alleen bij optellen; een gestapeld ${tegel.aggregatie} zegt niets. Kies aggregatie som of zet gestapeld uit.`;
  }
  if (!gegevens) return null;
  if (gegevens.categorieen.length === 0) return null; // leeg is geen fout; de tegel zegt "Niets te tonen"
  if (tegel.grafieksoort === "radar" && gegevens.categorieen.length < 3) {
    return "Een radardiagram heeft minstens drie categorieën nodig.";
  }
  if (tegel.grafieksoort === "taart" && gegevens.reeksen.length > 1) {
    return "Een taartdiagram toont één reeks; laat het veld reeks leeg of kies staaf.";
  }
  return null;
}

/** Nederlandse getalnotatie, hooguit twee decimalen. */
export function getalTekst(n) {
  if (n == null) return "–";
  return new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 2 }).format(n);
}

/** Taartpunten: grootste eerst, en na de vijfde alles samen in "Overig". */
function taartpunten(gegevens) {
  const punten = gegevens.categorieen
    .map((naam, i) => ({ name: naam, value: gegevens.reeksen[0]?.waarden[i] ?? 0 }))
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);
  if (punten.length <= MAX_TAARTPUNTEN) return punten;
  const kop = punten.slice(0, MAX_TAARTPUNTEN - 1);
  const rest = punten.slice(MAX_TAARTPUNTEN - 1).reduce((a, p) => a + p.value, 0);
  return [...kop, { name: OVERIG, value: rest }];
}

/**
 * De ECharts-optie voor de gegevens van `bouwGrafiekgegevens`.
 * Eén reeks krijgt geen legenda (de titel van de tegel zegt wat het is); meerdere wel.
 * `gestapeld` zet de reeksen van een staaf- of lijndiagram op elkaar (bij één reeks valt er
 * niets te stapelen).
 */
export function grafiekOptie(soort, gegevens, { gestapeld = false } = {}) {
  const { categorieen, reeksen } = gegevens;
  const meerdere = reeksen.length > 1;
  const stapel = gestapeld && meerdere ? "totaal" : undefined;
  const tekst = { color: INKT_ZACHT, fontFamily: "inherit", fontSize: 12 };
  const basis = {
    color: REEKSKLEUREN,
    textStyle: { fontFamily: "inherit", color: INKT },
    animationDuration: 300,
    // Een taart benoemt zijn punten zelf; een legenda zou dat herhalen.
    legend: meerdere && soort !== "taart"
      ? { bottom: 0, type: "scroll", icon: "roundRect", itemWidth: 10, itemHeight: 10, textStyle: tekst }
      : undefined,
    aria: { enabled: true },
  };
  const metWaarde = (p) => `${p.marker} ${p.seriesName && meerdere ? `${p.seriesName}: ` : ""}<strong>${getalTekst(Array.isArray(p.value) ? p.value[p.encode?.y?.[0] ?? 1] : p.value)}</strong>`;

  if (soort === "taart") {
    return {
      ...basis,
      tooltip: { trigger: "item", formatter: (p) => `${p.marker} ${p.name}: <strong>${getalTekst(p.value)}</strong> (${getalTekst(p.percent)}%)` },
      series: [{
        type: "pie",
        radius: ["0%", "68%"],
        center: ["50%", "45%"],
        data: taartpunten(gegevens),
        // 2 px wit tussen de punten: aangrenzende kleuren raken elkaar niet.
        itemStyle: { borderColor: "#ffffff", borderWidth: 2 },
        label: { color: INKT, formatter: (p) => `${p.name}\n${getalTekst(p.value)}` },
        labelLine: { lineStyle: { color: AS } },
      }],
    };
  }

  if (soort === "radar") {
    const max = Math.max(0, ...reeksen.flatMap((r) => r.waarden.map((w) => w ?? 0)));
    return {
      ...basis,
      tooltip: {
        trigger: "item",
        formatter: (p) => `<strong>${p.name}</strong><br>${categorieen.map((c, i) => `${c}: ${getalTekst(p.value[i])}`).join("<br>")}`,
      },
      radar: {
        // Eén schaal voor alle spaken, vanaf nul: anders zijn de spaken onderling niet te vergelijken.
        indicator: categorieen.map((naam) => ({ name: naam, max: max || 1, min: 0 })),
        center: ["50%", meerdere ? "46%" : "52%"],
        radius: "66%",
        axisName: { color: INKT, fontSize: 12 },
        splitLine: { lineStyle: { color: RASTER } },
        axisLine: { lineStyle: { color: RASTER } },
        splitArea: { show: false },
      },
      series: [{
        type: "radar",
        symbolSize: 8,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12 },
        data: reeksen.map((r) => ({ name: r.naam, value: r.waarden.map((w) => w ?? 0) })),
      }],
    };
  }

  // Staaf en lijn delen het assenstelsel.
  const lijn = soort === "lijn";
  // Alleen gehele getallen (aantallen): dan ook alleen gehele maatstreepjes, geen "1,5 initiatief".
  const geheel = reeksen.every((r) => r.waarden.every((w) => w == null || Number.isInteger(w)));
  return {
    ...basis,
    tooltip: {
      trigger: "axis",
      axisPointer: { type: lijn ? "line" : "shadow", lineStyle: { color: AS }, shadowStyle: { color: "rgba(11,11,11,0.04)" } },
      formatter: (ps) => {
        const zichtbaar = ps.filter((p) => p.value != null);
        // Bij een stapel is het totaal wat de staaf als geheel toont: noem het erbij.
        const totaal = stapel && zichtbaar.length > 1 ? `<br>Totaal: <strong>${getalTekst(zichtbaar.reduce((a, p) => a + p.value, 0))}</strong>` : "";
        return `<strong>${ps[0]?.axisValueLabel ?? ""}</strong><br>${zichtbaar.map(metWaarde).join("<br>")}${totaal}`;
      },
    },
    grid: { left: 8, right: 16, top: 16, bottom: meerdere ? 36 : 8, containLabel: true },
    xAxis: {
      type: "category",
      data: categorieen,
      boundaryGap: !lijn,
      axisLine: { lineStyle: { color: AS } },
      axisTick: { show: false },
      axisLabel: { ...tekst, hideOverlap: true, interval: "auto" },
    },
    yAxis: {
      type: "value",
      min: 0,
      minInterval: geheel ? 1 : undefined,
      axisLabel: { ...tekst, formatter: (v) => getalTekst(v) },
      splitLine: { lineStyle: { color: RASTER } },
    },
    series: reeksen.map((r) => (lijn
      ? { type: "line", name: r.naam, data: r.waarden, stack: stapel, lineStyle: { width: 2 }, symbol: "circle", symbolSize: 8, connectNulls: false,
        // Gestapelde lijnen zijn vlakken: de hoogte van een band is de waarde van de reeks.
        areaStyle: stapel ? { opacity: 0.25 } : undefined }
      : { type: "bar", name: r.naam, data: r.waarden, stack: stapel, barMaxWidth: stapel ? 44 : 28, barGap: "8%",
        // In een stapel: rechte hoeken en 1 px wit, zodat aangrenzende segmenten elkaar niet raken.
        itemStyle: stapel ? { borderColor: "#ffffff", borderWidth: 1 } : { borderRadius: [4, 4, 0, 0] } })),
  };
}

/** Rij- en kolomtotalen van een kruistabel; alleen zinvol als er opgeteld wordt (`teltOp`). */
export function kruistabelTotalen({ categorieen, reeksen }) {
  const som = (getallen) => getallen.reduce((a, w) => a + (w ?? 0), 0);
  const perRij = categorieen.map((_, i) => som(reeksen.map((r) => r.waarden[i])));
  const perKolom = reeksen.map((r) => som(r.waarden));
  return { perRij, perKolom, totaal: som(perKolom) };
}

/** Grootste celwaarde van een kruistabel; de bovenkant van de kleurschaal. */
export function kruistabelMaximum({ reeksen }) {
  return Math.max(0, ...reeksen.flatMap((r) => r.waarden.map((w) => w ?? 0)));
}

/**
 * Achtergrondkleur van een cel: de stap van de kleurschaal die bij de waarde hoort, vanaf nul.
 * Leeg, nul of negatief krijgt geen kleur: "niets" hoort op het oppervlak te blijven.
 */
export function kruistabelKleur(waarde, maximum) {
  if (waarde == null || waarde <= 0 || !(maximum > 0)) return null;
  const stap = Math.min(KLEURSCHAAL.length - 1, Math.floor((waarde / maximum) * KLEURSCHAAL.length));
  return KLEURSCHAAL[stap];
}
