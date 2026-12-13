/**
 * glyphs — de tekeningen van de simulatieweergaven, als SVG-groepen (notitie
 * "Simulatieweergaven" §3). Elke glyph tekent zich rond (x, y) in de eenheden van de SVG eromheen
 * (in MusicBrain zijn dat millimeters op een paneel); de maat schaalt mee met die SVG.
 *
 * Gemeenschappelijke props:
 *   weergave   het weergave-object ({soort, ...opties}, zie weergaven.js)
 *   x, y       het midden
 *   waarde     wat de weergave toont of hoe ze staat
 *   opWijzig   alleen bij een bedienende weergave: de nieuwe waarde (zonder: alleen tonen)
 *   tekstKleur de kleur van het label
 *
 * Herkomst: knob, slider, toggle, switch, button, display en led zijn overgenomen uit de
 * MusicBrain-editor, `editor/src/modular-mb/ModulePanel.tsx` (commit 6f3eb6ce, 13-12-2026), van
 * TypeScript naar JavaScript. Weggelaten: de tekstschaal-context, onderschriften van een patch,
 * het keuzedisplay met opzoektabel, de knopstijlen van echte merken en de rotary-stepper-ticks.
 * Veranderd: de led brandt naar een helderheid 0..1 in plaats van aan/uit, en het display toont
 * een waarde in plaats van een gebonden control. Nieuw: de meter (digitaal en analoog).
 * Een eenmalige kopie; hij loopt bewust niet mee met het origineel.
 *
 * MIT License — Copyright (c) 2026 MusicBrain contributors (voor de overgenomen delen). Permission
 * is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software. THE
 * SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 */
import { useEffect, useRef, useState } from "react";
import { naarTaper, vanTaper, sleepwegPx, wielStap, FIJN_FACTOR, WIEL_KLIK_PX, DRAAI_SLAG_GRADEN, hoekGraden, draaiStap } from "./taper.js";
import { displayTekst, formatteerMeting, meterWijzer, ledHelderheid, METER_HALVE_SLAG } from "./weergaven.js";

const KNOP_R = { small: 3.2, medium: 5.5, large: 8.5 };
/** Een schaalgetal zonder overbodige nullen: −8, 0.5, 10. */
const schaalGetal = (v) => String(Number(Number(v).toPrecision(3)));
const klem = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Een label onder (of boven) een weergave. */
function Label({ x, y, tekst, kleur, grootte = 1.6 }) {
  if (!tekst) return null;
  return (
    <text x={x} y={y} fontSize={grootte} fill={kleur} textAnchor="middle" fontWeight={500}>
      {tekst}
    </text>
  );
}

// ── Knob ────────────────────────────────────────────────────────────────

/** Draaiknop. Muis: op en neer slepen (Shift = fijn), wieltje; vinger: draaien om het midden. */
export function KnobGlyph({ weergave: c, x, y, waarde, opWijzig, tekstKleur = "currentColor" }) {
  const r = KNOP_R[c.maat] ?? KNOP_R.medium;
  const bereik = { min: c.min ?? 0, max: c.max ?? 1, taper: c.taper };
  const v = typeof waarde === "number" ? waarde : bereik.min;
  const t = naarTaper(v, bereik);
  const hoek = ((-135 + t * 270) * Math.PI) / 180;
  const px = x + Math.sin(hoek) * (r - 0.6);
  const py = y - Math.cos(hoek) * (r - 0.6);
  const sleep = useRef(/** @type {any} */ (null));
  const [actief, setActief] = useState(false);
  const kapRef = useRef(/** @type {SVGCircleElement|null} */ (null));
  const kwantiseer = (w) => {
    const lo = Math.min(bereik.min, bereik.max), hi = Math.max(bereik.min, bereik.max);
    let n = klem(w, lo, hi);
    if (c.stap) n = klem(Math.round(n / c.stap) * c.stap, lo, hi);
    return n;
  };

  function neer(e) {
    if (!opWijzig) return;
    e.stopPropagation();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* geen actieve pointer */ }
    sleep.current = { startY: e.clientY, startT: naarTaper(v, bereik), fijn: e.shiftKey };
    if (e.pointerType === "touch" && kapRef.current) {
      const b = kapRef.current.getBoundingClientRect();
      const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      sleep.current.draai = { cx, cy, vorige: hoekGraden(cx, cy, e.clientX, e.clientY), som: 0 };
    }
    setActief(true);
  }
  function beweeg(e) {
    const d = sleep.current;
    if (!d || !opWijzig) return;
    if (d.draai) {
      const a = hoekGraden(d.draai.cx, d.draai.cy, e.clientX, e.clientY);
      d.draai.som += draaiStap(d.draai.vorige, a);
      d.draai.vorige = a;
      opWijzig(kwantiseer(vanTaper(d.startT + d.draai.som / DRAAI_SLAG_GRADEN, bereik)));
      return;
    }
    // Shift midden in de sleep: het anker verzetten in plaats van de waarde laten springen.
    if (e.shiftKey !== d.fijn) {
      d.fijn = e.shiftKey;
      d.startY = e.clientY;
      d.startT = naarTaper(v, bereik);
    }
    const weg = sleepwegPx(bereik) * (d.fijn ? FIJN_FACTOR : 1);
    opWijzig(kwantiseer(vanTaper(d.startT + (d.startY - e.clientY) / weg, bereik)));
  }
  function op(e) {
    try { e.target.releasePointerCapture(e.pointerId); } catch { /* geen actieve pointer */ }
    sleep.current = null;
    setActief(false);
  }

  // Het wieltje zelf aanhaken: React hangt `wheel` passief op, en dan scrolt de pagina mee.
  const gRef = useRef(/** @type {SVGGElement|null} */ (null));
  const live = useRef({ v, opWijzig, kwantiseer, bereik });
  live.current = { v, opWijzig, kwantiseer, bereik };
  const wielSom = useRef(0);
  useEffect(() => {
    const el = gRef.current;
    if (!el) return undefined;
    const opWiel = (e) => {
      const { v: w, opWijzig: zet, kwantiseer: q, bereik: b } = live.current;
      if (!zet) return;
      e.preventDefault();
      e.stopPropagation();
      wielSom.current += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const stap = wielStap(b, e.shiftKey);
      let n = w, bewogen = false;
      while (Math.abs(wielSom.current) >= WIEL_KLIK_PX) {
        const richting = wielSom.current > 0 ? -1 : 1;
        wielSom.current += richting * WIEL_KLIK_PX;
        n = q(vanTaper(naarTaper(n, b) + richting * stap, b));
        bewogen = true;
      }
      if (bewogen) zet(n);
    };
    const opAanraak = (e) => { if (live.current.opWijzig) e.preventDefault(); };
    el.addEventListener("wheel", opWiel, { passive: false });
    el.addEventListener("touchstart", opAanraak, { passive: false });
    el.addEventListener("touchmove", opAanraak, { passive: false });
    return () => {
      el.removeEventListener("wheel", opWiel);
      el.removeEventListener("touchstart", opAanraak);
      el.removeEventListener("touchmove", opAanraak);
    };
  }, []);

  return (
    <g ref={gRef} data-weergave="knob" data-waarde={v.toFixed(3)} style={{ cursor: opWijzig ? "ns-resize" : "default", touchAction: "none" }} onPointerDown={neer} onPointerMove={beweeg} onPointerUp={op} onPointerCancel={op}>
      <circle cx={x} cy={y} r={r + 0.6} fill="#3a3a3a" opacity={0.9} />
      <circle ref={kapRef} cx={x} cy={y} r={r} fill={c.kleur ?? "#262626"} stroke={actief ? "#fff" : "#1a1a1a"} strokeWidth={actief ? 0.4 : 0.2} />
      <line x1={x} y1={y} x2={px} y2={py} stroke="#f3f4f6" strokeWidth={Math.max(0.4, r * 0.16)} strokeLinecap="round" />
      <Label x={x} y={y + r + 2.2} tekst={c.label} kleur={tekstKleur} grootte={1.8} />
    </g>
  );
}

// ── Slider ──────────────────────────────────────────────────────────────

/** Schuif, staand (`richting: "v"`) of liggend. Muis: relatief slepen; vinger: absoluut. */
export function SliderGlyph({ weergave: c, x, y, waarde, opWijzig, tekstKleur = "currentColor" }) {
  const min = c.min ?? 0, max = c.max ?? 1;
  const len = c.lengte ?? 18;
  const staand = (c.richting ?? "v") === "v";
  const v = typeof waarde === "number" ? waarde : min;
  const tC = klem((v - min) / (max - min || 1), 0, 1);
  const x1 = staand ? x : x - len / 2, y1 = staand ? y - len / 2 : y;
  const x2 = staand ? x : x + len / 2, y2 = staand ? y + len / 2 : y;
  const kapX = staand ? x : x1 + tC * len, kapY = staand ? y2 - tC * len : y;
  const sleep = useRef(/** @type {any} */ (null));
  const gRef = useRef(/** @type {SVGGElement|null} */ (null));
  const kan = useRef(!!opWijzig);
  kan.current = !!opWijzig;
  useEffect(() => {
    const el = gRef.current;
    if (!el) return undefined;
    const opAanraak = (e) => { if (kan.current) e.preventDefault(); };
    el.addEventListener("touchstart", opAanraak, { passive: false });
    el.addEventListener("touchmove", opAanraak, { passive: false });
    return () => { el.removeEventListener("touchstart", opAanraak); el.removeEventListener("touchmove", opAanraak); };
  }, []);
  const waardeOp = (cx, cy) => {
    const m = gRef.current?.getScreenCTM?.();
    if (!m) return null;
    const pt = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    const t = staand ? (y2 - pt.y) / len : (pt.x - x1) / len;
    return min + klem(t, 0, 1) * (max - min);
  };
  function neer(e) {
    if (!opWijzig) return;
    e.stopPropagation();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* geen actieve pointer */ }
    sleep.current = { startY: e.clientY, startX: e.clientX, start: v, absoluut: e.pointerType === "touch" };
    if (sleep.current.absoluut) { const w = waardeOp(e.clientX, e.clientY); if (w !== null) opWijzig(w); }
  }
  function beweeg(e) {
    const d = sleep.current;
    if (!d || !opWijzig) return;
    if (d.absoluut) { const w = waardeOp(e.clientX, e.clientY); if (w !== null) opWijzig(w); return; }
    const weg = staand ? d.startY - e.clientY : e.clientX - d.startX;
    opWijzig(klem(d.start + (weg / 100) * (max - min), Math.min(min, max), Math.max(min, max)));
  }
  function op(e) {
    try { e.target.releasePointerCapture(e.pointerId); } catch { /* geen actieve pointer */ }
    sleep.current = null;
  }
  return (
    <g ref={gRef} data-weergave="slider" data-waarde={v.toFixed(3)} style={{ cursor: opWijzig ? (staand ? "ns-resize" : "ew-resize") : "default", touchAction: "none" }} onPointerDown={neer} onPointerMove={beweeg} onPointerUp={op} onPointerCancel={op}>
      <rect x={staand ? x - 4 : x1 - 1.5} y={staand ? y1 - 1.5 : y - 4} width={staand ? 8 : len + 3} height={staand ? len + 3 : 8} fill="transparent" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1a1a1a" strokeWidth={0.6} strokeLinecap="round" />
      <rect x={kapX - 1.5} y={kapY - 0.9} width={3} height={1.8} fill="#e5e7eb" stroke="#1a1a1a" strokeWidth={0.15} rx={0.3} />
      <Label x={x} y={staand ? y2 + 2.4 : y + 3.6} tekst={c.label} kleur={tekstKleur} />
    </g>
  );
}

// ── Toggle ──────────────────────────────────────────────────────────────

/** Tuimelschakelaar: klik zet hem om. Omhoog = aan. */
export function ToggleGlyph({ weergave: c, x, y, waarde, opWijzig, tekstKleur = "currentColor" }) {
  const aan = !!waarde;
  return (
    <g data-weergave="toggle" data-waarde={aan ? "aan" : "uit"} style={{ cursor: opWijzig ? "pointer" : "default" }} onClick={(e) => { e.stopPropagation(); opWijzig?.(!aan); }}>
      <Label x={x} y={y - 4.4} tekst={c.label} kleur={tekstKleur} />
      {/* Raakvlak over schakelaartje en stand-tekst samen: het midden van de glyph valt anders in het gat ertussen. */}
      <rect x={x - 2.5} y={y - 3.5} width={10} height={7} fill="transparent" />
      <rect x={x - 2} y={y - 3} width={4} height={6} fill="#2a2a2a" rx={0.6} stroke="#000" strokeWidth={0.15} />
      <rect x={x - 1.4} y={aan ? y - 2.5 : y + 0.4} width={2.8} height={2.1} fill="#e5e7eb" rx={0.3} />
      <text x={x + 3.2} y={y + 0.7} fontSize={1.3} fill={aan ? "#22c55e" : "#6b7280"}>
        {aan ? c.aanTekst ?? "aan" : c.uitTekst ?? "uit"}
      </text>
    </g>
  );
}

// ── Switch (meer standen) ───────────────────────────────────────────────

/** Schakelaar met meer standen; klik = de volgende stand. `waarde` is de index. */
export function SwitchGlyph({ weergave: c, x, y, waarde, opWijzig, tekstKleur = "currentColor" }) {
  const standen = c.standen ?? ["1", "2"];
  const n = standen.length;
  const i = klem(typeof waarde === "number" ? Math.round(waarde) : 0, 0, n - 1);
  const h = n <= 3 ? 6 : 2.2 * n;
  const stap = (h - 2) / Math.max(1, n - 1);
  const boven = y - h / 2;
  return (
    <g data-weergave="switch" data-waarde={i} style={{ cursor: opWijzig ? "pointer" : "default" }} onClick={(e) => { e.stopPropagation(); opWijzig?.((i + 1) % n); }}>
      <rect x={x - 1.6} y={boven} width={3.2} height={h} fill="#2a2a2a" rx={0.5} stroke="#000" strokeWidth={0.15} />
      <rect x={x - 1.2} y={boven + i * stap + 0.3} width={2.4} height={1.4} fill="#e5e7eb" rx={0.2} />
      {standen.map((s, j) => (
        <text key={j} x={x + 2.4} y={boven + j * stap + 1.6} fontSize={1.6} fill={tekstKleur} opacity={j === i ? 1 : 0.55} fontWeight={j === i ? 700 : 400}>
          {s}
        </text>
      ))}
      <Label x={x} y={boven + h + 2.4} tekst={c.label} kleur={tekstKleur} grootte={1.5} />
    </g>
  );
}

// ── Button ──────────────────────────────────────────────────────────────

/**
 * Drukknop. `vasthouden` (standaard): aan zolang ingedrukt, minstens 100 ms; anders zet elke druk
 * hem om.
 */
export function ButtonGlyph({ weergave: c, x, y, waarde, opWijzig, tekstKleur = "currentColor" }) {
  const aan = !!waarde;
  const vasthouden = c.vasthouden !== false;
  const gedruktOp = useRef(0);
  const loslaten = useRef(/** @type {any} */ (null));
  function druk(e) {
    if (!opWijzig) return;
    e.stopPropagation();
    if (!vasthouden) return opWijzig(!aan);
    e.target.setPointerCapture?.(e.pointerId);
    if (loslaten.current) { clearTimeout(loslaten.current); loslaten.current = null; }
    gedruktOp.current = Date.now();
    opWijzig(true);
  }
  function los() {
    if (!opWijzig || !vasthouden || gedruktOp.current === 0) return;
    const wacht = Math.max(0, 100 - (Date.now() - gedruktOp.current));
    gedruktOp.current = 0;
    loslaten.current = setTimeout(() => { loslaten.current = null; opWijzig(false); }, wacht);
  }
  const r = c.maat === "large" ? 5.5 : c.maat === "medium" ? 3.5 : 2.2;
  return (
    <g data-weergave="button" data-waarde={aan ? "aan" : "uit"} style={{ cursor: opWijzig ? "pointer" : "default", touchAction: "none" }} onPointerDown={druk} onPointerUp={los} onPointerCancel={los}>
      <circle cx={x} cy={y} r={r} fill={aan ? "#fbbf24" : "#4b5563"} stroke="#000" strokeWidth={0.2} />
      <Label x={x} y={y + r + 2.2} tekst={c.label} kleur={tekstKleur} grootte={1.5} />
    </g>
  );
}

// ── Display ─────────────────────────────────────────────────────────────

const DISPLAYKLEUR = { led: ["#1a0a0a", "#f87171"], "led-green": ["#06140a", "#4ade80"], oled: ["#0a1424", "#67e8f9"] };
const DISPLAYMAAT = { small: { teken: 1.4, letter: 2.0, h: 3.2, dy: 1.0 }, medium: { teken: 2.0, letter: 2.8, h: 4.4, dy: 1.3 }, large: { teken: 3.4, letter: 4.6, h: 7.2, dy: 2.0 } };

/** Display met cijfers of tekst (stijl led, led-green of oled). `waarde` is wat het toont. */
export function DisplayGlyph({ weergave: c, x, y, waarde, tekstKleur = "currentColor" }) {
  const cijfers = c.cijfers ?? 4;
  const tekst = displayTekst(waarde, { cijfers, formaat: c.formaat });
  const m = DISPLAYMAAT[c.maat] ?? DISPLAYMAAT.medium;
  const [achter, voor] = DISPLAYKLEUR[c.stijl] ?? DISPLAYKLEUR.led;
  const w = cijfers * m.teken + 2;
  return (
    <g data-weergave="display" data-tekst={tekst.trim()}>
      <Label x={x} y={y - m.h / 2 - 0.8} tekst={c.label} kleur={tekstKleur} grootte={1.4} />
      <rect x={x - w / 2} y={y - m.h / 2} width={w} height={m.h} rx={0.6} fill={achter} stroke="#000" strokeWidth={0.25} />
      <text x={x} y={y + m.dy} fontSize={m.letter} fill={voor} textAnchor="middle" fontFamily="ui-monospace, monospace" style={{ letterSpacing: "0.08em", whiteSpace: "pre" }}>
        {tekst}
      </text>
    </g>
  );
}

// ── Led ─────────────────────────────────────────────────────────────────

/**
 * Led die brandt naar een helderheid. `waarde` is de helderheid 0..1, of (met `weergave.vol`) de
 * stroom in ampère.
 */
export function LedGlyph({ weergave: c, x, y, waarde, tekstKleur = "currentColor", stroom = false }) {
  const r = c.maat === "large" ? 1.6 : c.maat === "small" ? 0.7 : 1.1;
  const kleur = c.kleur ?? "#22c55e";
  const h = stroom ? ledHelderheid(Number(waarde), c.vol) : klem(Number(waarde) || 0, 0, 1);
  return (
    <g data-weergave="led" data-helderheid={h.toFixed(2)}>
      <circle cx={x} cy={y} r={r + 0.4} fill="#0a0a0a" />
      <circle cx={x} cy={y} r={r} fill="#333" />
      <circle cx={x} cy={y} r={r} fill={kleur} opacity={h} style={h > 0.05 ? { filter: `drop-shadow(0 0 ${r * 1.4 * h}px ${kleur})` } : undefined} />
      <Label x={x} y={y + r + 2.4} tekst={c.label} kleur={tekstKleur} grootte={1.2} />
    </g>
  );
}

// ── Meter (nieuw) ───────────────────────────────────────────────────────

/**
 * Meter: digitaal (een klein display met de waarde en de eenheid) of analoog (een wijzer over een
 * schaal van `min` tot `max`). `waarde` in de grondeenheid (V, A). `links`: x is de linkerkant
 * in plaats van het midden (een meter naast het punt waarop hij geprikt is).
 */
export function MeterGlyph({ weergave: c, x: x0, y, waarde, tekstKleur = "currentColor", links = false }) {
  const eenheid = c.eenheid ?? "V";
  const tekst = formatteerMeting(typeof waarde === "number" ? waarde : null, eenheid);
  if ((c.stijl ?? "digitaal") === "digitaal") {
    const w = Math.max(9, tekst.length * 1.25 + 2);
    const x = links ? x0 + w / 2 : x0;
    return (
      <g data-weergave="meter" data-stijl="digitaal" data-tekst={tekst}>
        <Label x={x} y={y - 2.6} tekst={c.label} kleur={tekstKleur} grootte={1.3} />
        <rect x={x - w / 2} y={y - 1.8} width={w} height={3.6} rx={0.5} fill="#0f172a" stroke={c.kleur ?? "#000"} strokeWidth={0.3} />
        <text x={x} y={y + 0.75} fontSize={2.1} fill={c.kleur ?? "#e2e8f0"} textAnchor="middle" fontFamily="ui-monospace, monospace" style={{ whiteSpace: "pre" }}>
          {tekst}
        </text>
      </g>
    );
  }
  // Analoog: een kastje met een boog van −50° tot +50° en een wijzer vanuit het draaipunt onderin.
  const x = links ? x0 + 9 : x0;
  const min = c.min ?? 0, max = c.max ?? 10;
  const { hoek, buiten } = meterWijzer(typeof waarde === "number" ? waarde : null, min, max);
  const R = 7, bx = x, by = y + 3.5;
  const punt = (graden, straal) => [bx + Math.sin((graden * Math.PI) / 180) * straal, by - Math.cos((graden * Math.PI) / 180) * straal];
  const [ax, ay] = punt(-METER_HALVE_SLAG, R), [ex, ey] = punt(METER_HALVE_SLAG, R);
  const [wx, wy] = punt(hoek, R - 0.4);
  const streepjes = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const g = -METER_HALVE_SLAG + f * 2 * METER_HALVE_SLAG;
    const [x1, y1] = punt(g, R), [x2, y2] = punt(g, R - (f % 0.5 === 0 ? 1.2 : 0.7));
    return <line key={f} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1f2937" strokeWidth={0.2} />;
  });
  return (
    <g data-weergave="meter" data-stijl="analoog" data-tekst={tekst} data-buiten={buiten ? "ja" : "nee"}>
      <rect x={x - 9} y={y - 5.5} width={18} height={11} rx={1} fill="#f8f5ec" stroke="#1f2937" strokeWidth={0.3} />
      <path d={`M ${ax} ${ay} A ${R} ${R} 0 0 1 ${ex} ${ey}`} fill="none" stroke="#1f2937" strokeWidth={0.25} />
      {streepjes}
      <text x={ax} y={ay + 2.0} fontSize={1.2} fill="#1f2937" textAnchor="middle">{schaalGetal(min)}</text>
      <text x={ex} y={ey + 2.0} fontSize={1.2} fill="#1f2937" textAnchor="middle">{schaalGetal(max)}</text>
      <line x1={bx} y1={by} x2={wx} y2={wy} stroke={buiten ? "#dc2626" : c.kleur ?? "#b91c1c"} strokeWidth={0.35} strokeLinecap="round" />
      <circle cx={bx} cy={by} r={0.6} fill="#1f2937" />
      <text x={x} y={y + 7.4} fontSize={1.4} fill={tekstKleur} textAnchor="middle" fontFamily="ui-monospace, monospace" style={{ whiteSpace: "pre" }}>
        {tekst}
      </text>
      <Label x={x} y={y - 6.3} tekst={c.label} kleur={tekstKleur} grootte={1.3} />
    </g>
  );
}

const GLYPHS = { knob: KnobGlyph, slider: SliderGlyph, toggle: ToggleGlyph, switch: SwitchGlyph, button: ButtonGlyph, display: DisplayGlyph, led: LedGlyph, meter: MeterGlyph };

/** Een weergave van elke soort: kiest de glyph op `weergave.soort`. Onbekende soort: niets. */
export function Weergave(props) {
  const G = GLYPHS[props.weergave?.soort];
  return G ? <G {...props} /> : null;
}
