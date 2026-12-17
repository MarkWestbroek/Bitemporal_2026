// @ts-check
/**
 * paneel/vormen — de vormen van het profiel Paneel (één tekenaar: canvas, documenten en render-svc).
 * Alles staat in millimeters van een echt paneel, met `MM` beeldpunten per millimeter; de maten zijn
 * die van de simulatieweergaven (studio/simulatie-weergaven/glyphs.jsx), zodat de bespeelbare knop in
 * de simulatie precies over de getekende past.
 *
 * Afwijking van de regel "inhoud is van de motor", zoals bij Schakeling: de naam staat onder de knop
 * en op de plaat van de module, niet in de vorm en ook niet op het canvas. De motor kent die plek niet.
 */
import { registreerShapeType, registreerRenderer, vorm } from "../../diagramcore/types/shapeType.js";
import "../../diagramcore/tekenaar/bibliotheek.js";
import { vakMetTeksten } from "../schakeling/vormen.js";

/** Beeldpunten per millimeter. */
export const MM = 4;
const n1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

const INKT = "#1f2937";
const ZACHT = "#6b7280";
const RAND = "#1a1a1a";

/** De straal van een draaiknop in mm, met 0,6 mm rand eromheen. */
export const KNOP_STRAAL = { small: 3.2, medium: 5.5, large: 8.5 };
const straal = (/** @type {any} */ e) => KNOP_STRAAL[/** @type {"small"} */ (e?.data?.maat)] || KNOP_STRAAL.medium;

/** De standen van een keuzeschakelaar, uit de tekst van de eigenschap. */
export const standenVan = (/** @type {any} */ e) => String(e?.data?.standen || "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/** De maat van elke control en poort in mm (breedte, hoogte); de knop volgt zijn eigenschap `maat`. */
export function maatMm(/** @type {any} */ element) {
  const s = (straal(element) + 0.6) * 2;
  switch (element?.elementType) {
    case "schuif": return { b: 8, h: 21 };
    case "tuimelschakelaar": return { b: 4, h: 6 };
    case "keuzeschakelaar": return { b: 8, h: Math.max(6, 2.2 * standenVan(element).length) };
    case "drukknop": return { b: 7, h: 7 };
    case "led": return { b: 3, h: 3 };
    case "display": return { b: 18, h: 8 };
    case "meter": return { b: 18, h: 8 };
    case "poort": return { b: 8.4, h: 8.4 };
    default: return { b: s, h: s };
  }
}

/** Een tekst in mm; niets als er geen tekst is. */
function tekst(/** @type {any} */ t, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ mm, /** @type {Record<string, any>} */ attrs = {}) {
  if (!t) return null;
  return vorm("text", { x: n1(x), y: n1(y), "font-size": n1(mm * MM), "text-anchor": "middle", fill: INKT, "font-weight": 600, ...attrs }, String(t));
}
const cirkel = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {Record<string, any>} */ attrs) => vorm("circle", { cx: n1(x), cy: n1(y), r: n1(r * MM), ...attrs });

/** Wat er in het vak van de control staat, per soort. */
function teken(/** @type {any} */ el, /** @type {number} */ w, /** @type {number} */ h) {
  const cx = w / 2;
  const cy = h / 2;
  switch (el?.elementType) {
    case "schuif":
      return [
        vorm("line", { x1: cx, y1: 1.5 * MM, x2: cx, y2: h - 1.5 * MM, stroke: RAND, "stroke-width": 0.6 * MM, "stroke-linecap": "round" }),
        vorm("rect", { x: n1(cx - 1.5 * MM), y: n1(cy - 0.9 * MM), width: 3 * MM, height: n1(1.8 * MM), rx: 1.2, fill: "#e5e7eb", stroke: RAND, "stroke-width": 0.6 }),
      ];
    case "tuimelschakelaar":
      return [
        vorm("rect", { x: 0, y: 0, width: w, height: h, rx: 2.4, fill: "#2a2a2a", stroke: "#000000", "stroke-width": 0.6 }),
        vorm("rect", { x: n1(0.6 * MM), y: n1(cy + 0.4 * MM), width: n1(2.8 * MM), height: n1(2.1 * MM), rx: 1.2, fill: "#e5e7eb" }),
      ];
    case "keuzeschakelaar": {
      const standen = standenVan(el);
      const stap = (h - 2 * MM) / Math.max(1, standen.length - 1);
      return [
        vorm("rect", { x: n1(cx - 1.6 * MM), y: 0, width: n1(3.2 * MM), height: h, rx: 2, fill: "#2a2a2a", stroke: "#000000", "stroke-width": 0.6 }),
        vorm("rect", { x: n1(cx - 1.2 * MM), y: n1(0.3 * MM), width: n1(2.4 * MM), height: n1(1.4 * MM), rx: 0.8, fill: "#e5e7eb" }),
        ...standen.map((s, i) => tekst(s, cx + 2.4 * MM, 1.6 * MM + i * stap, 1.8, { "text-anchor": "start", "font-weight": 400 })),
      ];
    }
    case "drukknop":
      return [cirkel(cx, cy, 3.4, { fill: "#4b5563", stroke: "#000000", "stroke-width": 0.8 })];
    case "led":
      return [cirkel(cx, cy, 1.5, { fill: "#0a0a0a" }), cirkel(cx, cy, 1.1, { fill: el.data?.kleur || "#22c55e" })];
    case "display":
      return [
        vorm("rect", { x: 0, y: 0, width: w, height: h, rx: 2.4, fill: "#1a0606", stroke: "#000000", "stroke-width": 1 }),
        tekst("--", cx, cy + 1.6 * MM, 4.4, { fill: "#ef4444" }),
      ];
    case "meter":
      return [
        vorm("rect", { x: 0, y: 0, width: w, height: h, rx: 2.4, fill: "#0b1220", stroke: "#000000", "stroke-width": 1 }),
        tekst("– V", cx, cy + 1.2 * MM, 3.2, { fill: "#67e8f9" }),
      ];
    case "poort":
      return [cirkel(cx, cy, 4, { fill: "#a1a1aa", stroke: "#52525b", "stroke-width": 1.6 }), cirkel(cx, cy, 2.4, { fill: "#18181b" })];
    default: {
      const r = straal(el);
      return [
        cirkel(cx, cy, r + 0.6, { fill: "#3a3a3a" }),
        cirkel(cx, cy, r, { fill: el?.data?.kleur || "#262626", stroke: RAND, "stroke-width": 0.8 }),
        vorm("line", { x1: n1(cx), y1: n1(cy), x2: n1(cx), y2: n1(cy - (r - 0.6) * MM), stroke: "#f3f4f6", "stroke-width": n1(Math.max(0.4, r * 0.16) * MM), "stroke-linecap": "round" }),
      ];
    }
  }
}

/** De teksten onder een control of poort: de naam, en bij een poort wat hij draagt. */
function onderschrift(/** @type {any} */ el, /** @type {number} */ w, /** @type {number} */ h) {
  const uit = [{ t: el?.naam, x: w / 2, y: h + 4.2 * MM, mm: 3.1, zacht: false }];
  if (el?.elementType === "poort") uit.push({ t: `${el.data?.signaal || "cv"} ${el.data?.richting || "in"}`, x: w / 2, y: h + 7.4 * MM, mm: 2.3, zacht: true });
  return uit;
}

const control = {
  maat: (/** @type {any} */ { element }) => {
    const m = maatMm(element);
    return { w: n1(m.b * MM), h: n1(m.h * MM) };
  },
  omtrek(/** @type {any} */ ctx) {
    const { w, h } = ctx.maat;
    const onder = onderschrift(ctx.element, w, h).map((o) => tekst(o.t, o.x, o.y, o.mm, o.zacht ? { fill: ZACHT, "font-weight": 400 } : {}));
    // De figuur apart: in de simulatie komt daar de bespeelbare knop voor in de plaats, de naam blijft.
    const figuur = teken(ctx.element, w, h);
    return vorm("g", {}, ctx.element?.elementType === "poort" ? vorm("g", {}, ...figuur) : vorm("g", { class: "paneel-figuur" }, ...figuur), ...onder);
  },
  // Geen inhoud van de motor, maar de omvang van de teksten telt wel mee voor de tekening.
  inhoudsvak: (/** @type {any} */ ctx) => vakMetTeksten(ctx.maat, onderschrift(ctx.element, ctx.maat.w, ctx.maat.h).map((o) => ({ t: o.t, x: o.x, y: o.y - (o.mm * MM) / 3, anker: "middle", grootte: o.mm * MM }))),
};

const heelVak = (/** @type {any} */ ctx) => ({ x: 0, y: 0, w: ctx.maat.w, h: ctx.maat.h });

/** De plaat van een module. Haar naam staat als buitenlabel eronder, zodat het paneel zelf vrij blijft. */
const module = {
  omtrek(/** @type {any} */ ctx) {
    const { w, h } = ctx.maat;
    return vorm("rect", { x: 0.8, y: 0.8, width: n1(w - 1.6), height: n1(h - 1.6), rx: 2 * MM, fill: ctx.element?.data?.kleur || "#d4d4d8", stroke: "#71717a", "stroke-width": 1.6 });
  },
  inhoudsvak: () => null,
  kindervak: heelVak,
};

/** Een vak op de plaat, met zijn kop linksboven. */
const vak = {
  omtrek(/** @type {any} */ ctx) {
    const { w, h } = ctx.maat;
    return vorm(
      "g",
      {},
      vorm("rect", { x: 0.5, y: 0.5, width: n1(w - 1), height: n1(h - 1), rx: 1.5 * MM, fill: ctx.element?.data?.kleur || "#e4e4e7", stroke: "#a1a1aa", "stroke-width": 1 }),
      tekst(ctx.element?.naam, 2 * MM, 4 * MM, 2.8, { "text-anchor": "start", "font-weight": 700, fill: ZACHT })
    );
  },
  inhoudsvak: () => null,
  kindervak: heelVak,
};

registreerRenderer("paneel-control", /** @type {any} */ (control));
registreerRenderer("paneel-module", /** @type {any} */ (module));
registreerRenderer("paneel-vak", /** @type {any} */ (vak));

/** @type {import("../../diagramcore/types/schema.js").ShapeType[]} */
export const PANEEL_SHAPETYPES = [
  { id: "paneel-control", renderer: "paneel-control", parameters: { inhoud: "geen" }, minMaat: { w: 8, h: 8 } },
  { id: "paneel-module", renderer: "paneel-module", parameters: { inhoud: "geen" }, minMaat: { w: 80, h: 80 } },
  { id: "paneel-vak", renderer: "paneel-vak", parameters: { inhoud: "geen" }, minMaat: { w: 60, h: 40 } },
];
for (const st of PANEEL_SHAPETYPES) registreerShapeType(st);
