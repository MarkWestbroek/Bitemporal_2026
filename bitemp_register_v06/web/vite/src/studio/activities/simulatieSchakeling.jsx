/**
 * simulatieSchakeling — de activiteit Simulatie met een **schakeling** als subject (plan
 * "Simulatie van software en hardware" §5.9, Mark 13-12): het schema wordt in de tijd doorgerekend
 * en je ziet de uitkomst op het schema zelf. Een led licht op naar de stroom erdoor.
 *
 * Hoe een onderdeel getoond of bediend wordt kiest de simulatie, niet het schema (notitie
 * "Simulatieweergaven", Mark 13-12): een weergave uit de bibliotheek `studio/simulatie-weergaven/`
 * (overgenomen uit de MusicBrain-editor) staat over het symbool heen. De standaard volgt het
 * elementtype (potmeter → knop, schakelaar → tuimelschakelaar, meter → digitaal); in de inspector
 * kies je per onderdeel of meter een andere (de opstelling, voorlopig alleen in deze store).
 *
 *   Sidebar    welk schema, hoe lang, de bediening (schakelaars en potmeters), de voedingen
 *   (ook)      een schakelaar zet je om door erop te klikken in het schema; klik op een draad,
 *              pootje of net en er staat een meter (probe) met de spanning op die plek
 *   Main       afspelen en tijdbalk, het schema met de oplichtende leds
 *   Inspector  de zichtbare onderdelen en de spanningen op dit tijdstip
 *
 * Het rekenen: de netlijst uit het profiel (schakeling/simulatie/transient.js), ngspice als WASM
 * in een Web Worker (spiceMotor.js), pas geladen bij de eerste run. De run staat in een eigen
 * store hier; `simulatieRun.js` is van de proces-simulatie en blijft ongemoeid. Het schema is een
 * tekening (dezelfde tekenaar als de documenten); per tijdstap verandert alleen de laag eroverheen.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { getProfieltype } from "../profieltypeRegistry";
import { tekenDiagram } from "../gedeeldeBeelden.js";
import { spiceBereik } from "../../diagramprofielen/schakeling/spice.js";
import { ZoomVak } from "../simulatie-weergaven/ZoomVak.jsx";
import { maakLive } from "../../diagramprofielen/schakeling/simulatie/live.js";
import { maakLiveGeluid, metInvoer } from "../../diagramprofielen/schakeling/simulatie/liveGeluid.js";
import { luisterMidi, midiNaarHz, nootNaam } from "./simulatieMidi.js";
import { maakStapel } from "./simulatieKlavier.js";
import { Testklank, KLANKVORMEN } from "../../diagramprofielen/schakeling/simulatie/testklank.js";
import { useFragment, fragmentMonsters } from "./simulatieFragment.js";
import { FragmentKeuze } from "./simulatieFragmentKeuze.jsx";
import { useKast, kastBytes, kiesKast, kastFout, haalKastTerug } from "./simulatieKast.js";
import { eigenBereik, gemiddelde, GOLF_TOT, TIJD_DIV, VAKKEN_T, VAKKEN_V } from "./simulatieScoop.js";
import { KlavierBalk } from "./simulatieKlavierBalk.jsx";
import { ijk, ijkTabel, cvVoorNoot, afwijking, toonVan, IJK_CV } from "../../diagramprofielen/schakeling/simulatie/ijken.js";
import { scoopLengte, vensterVan } from "../../diagramprofielen/schakeling/simulatie/scoop.js";
import { Stuur, DAC_STANDAARD, LFO_VORMEN } from "../../diagramprofielen/schakeling/simulatie/stuurspanning.js";
import { maakWav, bedieningenTekst } from "../../diagramprofielen/schakeling/simulatie/opnameWav.js";
import { rekenNa, verschil } from "../../diagramprofielen/schakeling/simulatie/narekenen.js";
import { simulatieNetlijst, metBronStap, leesUitkomst, opVasteStap, sterkteVan, indexOpTijd, spanningVan, toestandOp, plakVast } from "../../diagramprofielen/schakeling/simulatie/transient.js";
import { maakTeken, groepVan, omvangVan, wisTekens } from "./simulatieTekens.js";
import { Weergave, MeterGlyph } from "../simulatie-weergaven/glyphs.jsx";
import { gevoedeKnopen, jacksDoorBron, standMetBron, plugErin, penVan } from "./simulatieJack.js";
import { inEnUit } from "./simulatieInUit.js";
import { softwareVanRun, knoppenVan, metStanden, kiesSoftwareBestand, naarSchuif, vanSchuif, binnen } from "./simulatieSoftware.js";
import { weergaveVoor, standaardMeter, meterSchaal, effectieveWaarde, ledKleurUitWaarde } from "../simulatie-weergaven/weergaven.js";
import { paneelStand } from "../simulatie-weergaven/panelen.js";
import { panelenBij, paneelModelVoor, namenUitSchema } from "../simulatie-weergaven/paneelBron.js";
import { useModellerenStore } from "./modellerenActivity.jsx";
import { ZweefVenster } from "../simulatie-weergaven/ZweefVenster.jsx";
import { ScoopSchaal, ScoopVolgen, ScoopGreep, GolfBeeld, EigenSchalen, Vakjes, useGrafiekMaat } from "../simulatie-weergaven/Scoop.jsx";
import { FrontPaneel } from "../simulatie-weergaven/FrontPaneel.jsx";
import { PatchBalk } from "../simulatie-weergaven/PatchBalk.jsx";
import { schemaSubject } from "../../diagramprofielen/schakeling/runModeldelen.js";
import { BewaarRun } from "./simulatieSchakelingBewaren.jsx";
import { chipsVanRun } from "./simulatieChips.js";
import { standVan } from "../projectContext.js";

const PROFIEL = "schakeling05";
const PANEEL_PROFIEL = "paneel05";

const knop = { padding: "3px 10px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const hoofdknop = { ...knop, background: "linear-gradient(90deg, #60a5fa, #6366f1)", color: "#fff", border: "1px solid #6366f1" };
const kop = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--s-fg-muted, #64748b)", margin: "0 0 4px" };
const veld = { fontSize: 12, padding: "2px 4px", border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" };
const zacht = { fontSize: 12, color: "var(--s-fg-muted, #64748b)" };

/** De kleur van een led uit zijn waarde (rood, groen, …); anders warm geel. */
const kleurVan = ledKleurUitWaarde;
/**
 * Hoe groot een weergave op het schema staat: de glyphs tekenen in millimeters van een paneel, het
 * schema in eenheden waarin een onderdeel 60 breed is.
 */
const WEERGAVE_SCHAAL = 3;
/** Een meter staat groter: zijn getal moet je kunnen lezen zonder in te zoomen (Mark 13-12). */
const METER_SCHAAL = 4.5;
/** De maat van een meter op het schema, te kiezen per meter (M is de standaard). */
const METER_MATEN = { S: 3, M: METER_SCHAAL, L: 6.5 };
/** Welke weergaven er te kiezen zijn per soort bedienbaar onderdeel (de eerste is de standaard). */
const KEUZES = {
  potmeter: [{ soort: "knob", naam: "draaiknop" }, { soort: "slider", naam: "schuif", richting: "h", lengte: 16 }],
  schakelaar: [{ soort: "toggle", naam: "tuimelschakelaar" }, { soort: "button", naam: "drukknop", vasthouden: true, maat: "medium" }],
};

/** De drukknop die je vasthoudt, als weergave (zonder de naam van de keuze). */
const drukknop = () => {
  const { naam: _naam, ...weergave } = KEUZES.schakelaar[1];
  return weergave;
};

const SNELHEDEN = [0.25, 0.5, 1, 2];
/** De kleuren van de meters, in de volgorde waarin je ze prikt. */
const METERKLEUR = ["#f97316", "#06b6d4", "#a855f7", "#84cc16", "#ec4899", "#eab308"];

/**
 * De run van een schakeling: wat er gekozen is, de uitkomst en waar het afspelen staat.
 * status: leeg | rekent | klaar | fout.
 */
export const useSchakelingRun = create(() => ({
  diagramId: /** @type {string|null} */ (null),
  /**
   * Welk blad van de schakeling in beeld staat (null: het gekozen diagram zelf). Een blokschema
   * rekent met de binnenkant van zijn blokken; hier kijk je in zo'n blok, om er te meten en te
   * luisteren. Het verandert niets aan wat er rekent.
   */
  blad: /** @type {string|null} */ (null),
  /**
   * Welke motor rekent: `nauwkeurig` is ngspice (een run, in stukken verlengd), `live` het
   * toestandsmodel dat per monster met de klok mee rekent (plan Live simulatie).
   */
  /** @type {"nauwkeurig" | "live"} */
  motor: "nauwkeurig",
  /** Hoe de live motor loopt: zijn frequentie en hoeveel monsters niet convergeerden; anders null. */
  /** @type {null | {fs: number, nietGeconvergeerd: number, geluid?: boolean, onderbroken?: number}} */
  live: null,
  /** Wil de gebruiker geluid bij Live? Geldt vanaf de volgende keer Simuleer. */
  geluid: false,
  /**
   * Overbemonsteren van de live motor: hij rekent intern op dit veelvoud van 48 kHz en filtert
   * terug. Nodig voor een filter dat hoog zingt (op 1× klinkt de zelfoscillatie dan te laag).
   */
  overbemonster: 1,
  /** De knoop waar je naar luistert (null: de eerste meter). */
  /** @type {string|null} */
  luister: null,
  volume: 0.2,
  /** Compressie bij het beluisteren: elk signaal even hard uit de luidspreker (alleen voor het oor). */
  compressie: false,
  /** De luidsprekerkast bij het beluisteren: geen, kast (een gitaarkast) of eigen (je eigen impulsrespons). */
  kast: "geen",
  /** Welke poorten heeft het schema (GATE, CV, CUTOFF, MOD)? Zie `poortenVan`. */
  poorten: { gate: false, cv: false, cutoff: false, mod: false },
  /** Het mod wheel (0–1): CC 1 van de midi of de schuif. Zet MOD (0–5 V) en de diepte van de digitale LFO. */
  modwiel: 0,
  /** De digitale LFO op CUTOFF: vorm, frequentie (Hz) en diepte in volt bij een vol mod wheel. */
  lfo: { aan: false, vorm: "driehoek", f: 2, diepte: 1 },
  /** Bits van de DAC per poort (0: geen DAC); het bereik staat in DAC_STANDAARD. */
  dac: { VCV: 16, VCUTOFF: 16, VMOD: 12 },
  /** Staat de poort open (de toets of een midi-toets ingedrukt)? */
  poortAan: false,
  /** De noot die nu klinkt (schermtoetsenbord, lettertoetsen of midi), of null. */
  /** @type {number|null} */
  noot: null,
  /** Toont de grafiek bij Live de golfvorm, stilstaand op de toon, in plaats van het verloop? */
  volgen: false,
  /** Hoeveel perioden van de toon er dan in beeld staan. */
  perioden: 3,
  /** De schaal van de scoop: seconden en volt per vakje (0: automatisch), en AC-koppeling. Zie simulatieScoop.js. */
  tijdDiv: 0,
  voltDiv: 0,
  ac: false,
  /** Elk signaal zijn eigen schaal in de scoop (de volt per vakje geldt dan niet). */
  eigen: false,
  /** De laatste monsters per vector, voor die golfvorm (zie scoop.js). */
  /** @type {null | Record<string, Float32Array>} */
  scoop: null,
  /** Wat er in beeld staat als het schema een paneel heeft: het schema, het paneel of allebei. */
  /** @type {"schema" | "paneel" | "beide" | "los"} */
  beeld: "beide",
  /** Staat het klavier in een los venster (in plaats van onder het schema)? */
  klavierLos: false,
  /** Welk front van het paneel (null: het eerste), en welk paneel als er meer bij het schema horen. */
  /** @type {string|null} */
  front: null,
  /** @type {string|null} */
  paneel: null,
  /** De gekozen patch (id), of null: de standen zijn dan van jezelf. */
  /** @type {string|null} */
  patch: null,
  /** Staat het schermtoetsenbord er? null: vanzelf, als het schema GATE of CV heeft. */
  /** @type {boolean|null} */
  klavier: null,
  /**
   * De stemtabel van de oscillator (ijken, SIMSCH 14-12): op welke knoop gemeten, met welk
   * overbemonsteren en bij welke stand van de knoppen; de midi zet zijn CV dan via de tabel.
   */
  /** @type {null | {knoop: string, overbemonster: number, stand: string, tabel: {cv: number, f: number}[], metingen: {cv: number, f: number|null}[], wanneer: string}} */
  ijking: null,
  /** Gebruikt de midi de stemtabel (aan na het ijken)? */
  geijkt: true,
  /** Loopt het ijken, dan welk deel (0..1) er klaar is; anders null. */
  /** @type {number|null} */
  ijkt: null,
  /** Waarom het ijken niet lukte (leeg: geen fout). */
  ijkFout: "",
  /** Waar het ijken meet (een meter); null: waar je naar luistert. */
  /** @type {string|null} */
  ijkKnoop: null,
  /** Een lopende opname van het geluid: vanaf welk moment van de simulatie (s); anders null. */
  /** @type {null | {van: number}} */
  opneemt: null,
  /**
   * De vaste invoer: een toon op een knoop (plan Live simulatie §4.1). De simulatie voegt haar
   * toe aan de netlijst; het schema weet er niet van.
   */
  /** @type {null | {knoop: string, vorm: "sinus" | "zaagtand" | "blok", f: number, ampl: number, top?: number}} */
  invoer: null,
  /**
   * Een live run nagerekend met ngspice (de scheidsrechter, ADR-0018): de uitkomst van ngspice op
   * hetzelfde raster, tot welk tijdstip, en per vector hoe ver de twee uit elkaar liggen.
   */
  /** @type {null | {uitkomst: {tijd: number[], vectoren: Record<string, number[]>}, tot: number, rekentijd: number, verschillen: {naam: string, grootste: number, op: number, gemiddeld: number, bereik: number}[]}} */
  referentie: null,
  /** Loopt het narekenen, dan welk deel (0..1) er klaar is; anders null. */
  /** @type {number|null} */
  narekenen: null,
  /** Tijdens het narekenen: met welk stuk ngspice bezig is en sinds wanneer (ms, performance.now) het narekenen loopt. */
  narekenenStuk: null,
  duur: 3,
  status: "leeg",
  fout: "",
  /** @type {null | {tijd: number[], vectoren: Record<string, number[]>}} */
  uitkomst: null,
  /** @type {Record<string, number[]>} */
  sterkte: {},
  /** @type {{id: string, naam: string, soort: string}[]} */
  zichtbaar: [],
  /** @type {{naam: string, knoop: string, volt: number|null}[]} */
  voedingen: [],
  /** @type {{naam: string, reden: string}[]} */
  overgeslagen: [],
  /** Onderdelen die met een andere waarde rekenen dan op het schema (laadpuls.js). */
  aangepast: [],
  /** Live: de digitale chips die uit hun toestandsdiagram rekenen (subcircuit → naam), en wat niet lukte. */
  /** `bronnen` (het gelezen diagram) en `vertaald` (wat de motor rekent) zijn voor Bewaar run. */
  /** @type {{uitDiagram: Record<string, string>, meldingen: {subckt: string, onderdeel: string, reden: string}[], bronnen?: Record<string, any>, vertaald?: Record<string, any>}} */
  chips: { uitDiagram: {}, meldingen: [] },
  /**
   * De softwareonderdelen van het schema (simulatieSoftware.js): welke artefacten ze vragen (met of
   * zonder gekozen bestand), hun knoppen en wat er niet lukte.
   * @type {{artefacten: import("./simulatieSoftware.js").Artefact[], knoppen: import("./simulatieSoftware.js").Knop[], meldingen: {subckt: string, onderdeel: string, reden: string}[]}}
   */
  software: { artefacten: [], knoppen: [], meldingen: [] },
  /** De knoppen van softwareonderdelen die je zelf verdraaide, per sleutel (`<element-id>#<knop-id>`), in de eenheid van de module. */
  /** @type {Record<string, number>} */
  softwareStand: {},
  /** Wat je kunt bedienen, met de stand waarmee de laatste run rekende. */
  /** @type {{id: string, naam: string, soort: string, pos?: number, dicht?: boolean}[]} */
  bedienbaar: [],
  /**
   * Wat er gold op het moment van rekenen, voor het bewaren van de run
   * (simulatieSchakelingBewaren.jsx): de netlijst, het begin, en het schema zoals het toen was.
   */
  /** @type {null | {netlijst: string, gestart: string, titel: string, subject: {elements: Record<string, any>}}} */
  opname: null,
  /** Op welke knoop elk pootje, net en elke draad zit (uit de netlijst). */
  /** @type {Record<string, string>} */
  knoopVan: {},
  /**
   * De meters: waar je geprikt hebt (id van draad, pootje of net), op welke knoop, in welke kleur
   * en stijl (digitaal, analoog of vu: de effectieve waarde van het wisselende deel).
   */
  /** @type {{plek: string, knoop: string, kleur: string, stijl?: "digitaal" | "analoog" | "vu", grootte?: "S" | "M" | "L"}[]} */
  meters: [],
  /**
   * De opstelling: welke weergave een onderdeel krijgt als het niet de standaard is (notitie
   * "Simulatieweergaven" §6). Voorlopig alleen hier; bewaren en exporteren volgen.
   */
  /** @type {{koppelingen: {onderdeel: string, weergave: Record<string, any>}[]}} */
  opstelling: { koppelingen: [] },
  /**
   * Wat er tijdens het afspelen bediend is, op het tijdstip in de simulatie: vanaf daar is
   * verder gerekend met de nieuwe stand. De stimuli van een latere scenario-run (stap 6).
   */
  /** @type {{t: number, id: string, naam: string, stand: {pos?: number, dicht?: boolean}}[]} */
  stimuli: [],
  /** Rekent hij verder vanaf een tijdstip (na het bedienen), dan dat tijdstip; anders null. */
  /** @type {number|null} */
  vanaf: null,
  /**
   * Doorlopend rekenen: tijdens het afspelen is bediend en het vervolg vanaf dit tijdstip is nog
   * onderweg. Het afspelen loopt tot hier door en wacht dan (zie `rekenDoor`).
   */
  /** @type {number|null} */
  wissel: null,
  /** Het laatste stuk van het doorlopend rekenen: hoeveel simulatietijd, en hoe lang het rekenen duurde (s). */
  /** @type {null | {lengte: number, rekentijd: number}} */
  stuk: null,
  /**
   * Tot welk tijdstip (s) de run gerekend is: het eind van de uitkomst. Groeit bij het doorlopend
   * rekenen; het bewaren ziet hieraan of er sinds het bewaren is bijgerekend.
   */
  gerekendTot: 0,
  /** Hoe de gebruiker een potmeter of schakelaar heeft gezet (element-id → stand). */
  /** @type {Record<string, {pos?: number, dicht?: boolean}>} */
  stand: {},
  onderdelen: 0,
  rekentijd: 0,
  punten: 0,
  t: 0,
  speelt: false,
  snelheid: 1,
}));
const zet = (deel) => useSchakelingRun.setState(deel);

/** De poorten die de simulatie kent: de naam van de aansluiting en de bron die ze erop zet. */
const POORTEN = { GATE: ["gate", "VGATE"], CV: ["cv", "VCV"], CUTOFF: ["cutoff", "VCUTOFF"], MOD: ["mod", "VMOD"] };

/**
 * De poorten van een schema: aansluitingen die GATE, CV, CUTOFF of MOD heten. Bij live zet de
 * simulatie er een bron op (`VGATE`, `VCV`, … `DC 0`) die de worklet per blok vult: de toets in de
 * zijbalk, een midi-keyboard (noten en het mod wheel) of de digitale LFO, door de DAC van de poort
 * (stuurspanning.js). Het schema weet daar niets van; zonder bron (ngspice) houdt de schakeling zelf
 * de poort laag.
 * @returns {{gate: string|null, cv: string|null, cutoff: string|null, mod: string|null}} de knopen
 */
export function poortenVan(elements, knoopVan) {
  const uit = { gate: null, cv: null, cutoff: null, mod: null };
  for (const [pid, knoop] of Object.entries(knoopVan || {})) {
    const ouder = elements[elements[pid]?.data?.randVan];
    if (!["stekker", "aansluiting"].includes(ouder?.elementType) || !knoop || knoop === "0") continue;
    const naam = String(ouder.naam || "").toUpperCase();
    if (POORTEN[naam]) uit[POORTEN[naam][0]] = knoop;
  }
  return uit;
}

/** De netlijst van de simulatie, met de toon erin als er een invoer gekozen is (en bij live de bronnen op GATE en CV). */
function netlijstVan(elements, opties) {
  let n = simulatieNetlijst(elements, opties);
  const { invoer, motor } = useSchakelingRun.getState();
  const live = motor === "live";
  // Een jack met een bron op zijn tip heeft een plug erin (simulatieJack.js): de vertaler krijgt die
  // afgeleide stand, de lijst houdt wat de gebruiker koos.
  const doorBron = jacksDoorBron(n.bedienbaar, gevoedeKnopen({ invoer, live, poorten: poortenVan(elements, n.knoopVan) }));
  if (doorBron.length) {
    n = simulatieNetlijst(elements, { ...opties, stand: standMetBron(opties.stand, doorBron) });
    n = { ...n, bedienbaar: n.bedienbaar.map((b) => (doorBron.includes(b.id) ? { ...b, plug: !!opties.stand?.[b.id]?.plug } : b)) };
  }
  // Met een toon erin rekent ngspice fijner (zie `bronStap`); de live motor rekent per monster.
  let tekst = invoer ? metInvoer(n.tekst, invoer, { live }) : n.tekst;
  if (invoer && !live) tekst = metBronStap(tekst);
  const poorten = poortenVan(elements, n.knoopVan);
  if (live) {
    const regels = Object.values(POORTEN).filter(([sl]) => poorten[sl]).map(([sl, bron]) => `${bron} ${poorten[sl]} 0 DC 0`).join("\n");
    if (regels) tekst = /^\.save/m.test(tekst) ? tekst.replace(/^\.save/m, `${regels}\n.save`) : tekst.replace(/\.end\n?$/, `${regels}\n.end\n`);
  }
  return { ...n, tekst, poorten };
}

/** De stand van de poort, de stuurspanning en het mod wheel (toets, schuif of midi). */
let poortStand = { gate: false, cv: 0, modwiel: 0 };
/** De stuurspanningen voor de live motor in de pagina; de worklet heeft er een eigen (stuurspanning.js). */
let paginaStuur = /** @type {InstanceType<typeof Stuur>|null} */ (null);

/** Wat de digitale kant nu op de poorten zet: vaste waarden, de DAC per poort en de LFO. */
export function stuurNu() {
  const s = useSchakelingRun.getState();
  const p = s.poorten || {};
  /** @type {Record<string, number>} */
  const vast = {
    ...(p.gate ? { VGATE: poortStand.gate ? 15 : 0 } : {}),
    ...(p.cv ? { VCV: poortStand.cv } : {}),
    ...(p.cutoff ? { VCUTOFF: 0 } : {}),
    ...(p.mod ? { VMOD: 5 * poortStand.modwiel } : {}),
  };
  const dac = Object.fromEntries(Object.entries(DAC_STANDAARD).filter(([naam]) => naam in vast).map(([naam, d]) => [naam, { ...d, bits: s.dac?.[naam] ?? d.bits }]));
  const lfo = p.cutoff && s.lfo?.aan ? { naar: "VCUTOFF", vorm: s.lfo.vorm, f: s.lfo.f, diepte: s.lfo.diepte * poortStand.modwiel } : null;
  return { vast, dac, lfo };
}

/** De stuurspanningen naar de motor (de worklet of de kern in de pagina). */
function stuurDoor() {
  const { vast, dac, lfo } = stuurNu();
  if (paginaStuur) Object.assign(paginaStuur, { vast, dac, lfo });
  liveMotor?.vast?.(vast);
  liveMotor?.dac?.(dac);
  liveMotor?.lfo?.(lfo);
}

function zetPoort(/** @type {{gate?: boolean, cv?: number, modwiel?: number}} */ deel = {}) {
  poortStand = { ...poortStand, ...deel };
  stuurDoor();
  zet({ poortAan: poortStand.gate, modwiel: poortStand.modwiel });
}

/** De digitale LFO bijstellen (aan, vorm, f, diepte). */
export function zetLfo(/** @type {Partial<{aan: boolean, vorm: string, f: number, diepte: number}>} */ deel) {
  zet({ lfo: { ...useSchakelingRun.getState().lfo, ...deel } });
  stuurDoor();
}

/** De bits van de DAC van een poort (0: geen DAC). */
export function zetDac(/** @type {string} */ bron, /** @type {number} */ bits) {
  zet({ dac: { ...useSchakelingRun.getState().dac, [bron]: bits } });
  stuurDoor();
}

/** Het mod wheel (0–1). */
export const zetModwiel = (/** @type {number} */ w) => zetPoort({ modwiel: Math.min(1, Math.max(0, w)) });

/**
 * Waar het ijken meet: de gekozen meter, anders de knoop waar je naar luistert (zoals de
 * netlijst hem schrijft; `luisterNaam` geeft hem in kleine letters).
 */
const ijkKnoopVan = (s) =>
  s.ijkKnoop && s.meters.some((m) => m.knoop === s.ijkKnoop) ? s.ijkKnoop : s.luister && s.meters.some((m) => m.knoop === s.luister) ? s.luister : s.meters[0]?.knoop;

/** De stand van de poort en de CV nu (voor de E2E). */
export const poortNu = () => ({ ...poortStand });

/** De CV voor een midi-noot: via de stemtabel als die er is en aan staat, anders 1 V/oct met C4 = 0 V. */
function cvVanNoot(/** @type {number} */ noot) {
  const { ijking, geijkt } = useSchakelingRun.getState();
  return ijking && geijkt ? cvVoorNoot(ijking.tabel, noot) : (noot - 60) / 12;
}

/** Tekent de scoop bij Live de golfvorm (elk monster) in plaats van het verloop: kort per vakje, of stilstaand op de toon. */
const golfAan = (s) => (s.tijdDiv ? s.tijdDiv <= GOLF_TOT : s.volgen);

/** Stuurt het toetsenbord de poorten van het schema (GATE, CV)? Anders de toon op een knoop. */
const naarPoort = (s = useSchakelingRun.getState()) => !!(s.poorten?.gate || s.poorten?.cv);

/** Is er bij Live iets te bespelen: een poort of een toon? */
const bespeelbaar = (s) => s.motor === "live" && (naarPoort(s) || !!s.invoer);

/** Staat het schermtoetsenbord er? Bij een toon pas als je het aanzet: hij zwijgt dan zonder toets. */
const klavierAan = (s) => bespeelbaar(s) && (s.klavier ?? naarPoort(s));

/**
 * De laatst gebruikte bron (vorm, toonhoogte, sterkte), zonder de plek. Die blijft staan als je de
 * toon weghaalt en weer neerzet, en als je van schema wisselt: de kans is groot dat je in het
 * volgende schema dezelfde bron wilt (vraag Mark 26-12).
 * @type {Record<string, any>|null}
 */
let laatsteBron = null;
const onthoudBron = (/** @type {any} */ invoer) => {
  if (!invoer?.knoop) return;
  const { knoop: _knoop, ampl: _ampl, ...bron } = invoer;
  laatsteBron = bron;
};

/**
 * De toon op een knoop bijstellen (vorm, f, ampl, top, knoop). `top` is de ingestelde sterkte in
 * volt top; `ampl` is wat de motor krijgt: `top` zolang de toon klinkt, 0 als hij zwijgt (geen
 * toets ingedrukt). Wie `ampl: 1` zet, zet de toon dus aan op de ingestelde sterkte.
 */
function zetInvoer(deel) {
  const nu = { vorm: "zaagtand", f: 220, ampl: 1, top: 1, ...laatsteBron, ...useSchakelingRun.getState().invoer, ...deel };
  if (nu.ampl > 0) nu.ampl = nu.top;
  onthoudBron(nu);
  zet({ invoer: nu.knoop ? nu : null });
  pasInvoerToe();
}

/** Wat er ingedrukt is, van het schermtoetsenbord, de lettertoetsen en de midi samen. */
const stapel = maakStapel();

/**
 * Een bron drukt een noot in of laat los (null). Eén stem: de laatste toets klinkt. Heeft het schema
 * een poort of stuurspanning, dan gaat de noot daarheen (GATE op 15 V, CV 1 V per octaaf, C4 = 0 V);
 * anders zet hij de toonhoogte van de toon.
 */
function speelNoot(/** @type {string} */ bron, /** @type {number|null} */ noot) {
  const n = stapel.zet(bron, noot);
  if (n === useSchakelingRun.getState().noot) return;
  zet({ noot: n });
  if (naarPoort()) zetPoort(n == null ? { gate: false } : { gate: true, cv: cvVanNoot(n) });
  else if (useSchakelingRun.getState().invoer) zetInvoer(n == null ? { ampl: 0 } : { f: Math.round(midiNaarHz(n) * 100) / 100, ampl: 1 });
}

/**
 * IJk de oscillator: een eigen kopie van de live motor draait kort op een reeks CV-waarden (de
 * poort open) en meet de frequentie op de knoop waar je naar luistert. Het schema en de lopende
 * run merken er niets van. Zie `ijken.js`.
 */
export async function ijkOscillator() {
  const s = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  const knoop = ijkKnoopVan(s);
  if (!s.diagramId || !staat?.diagrams?.[s.diagramId] || !knoop || knoop === "0" || s.ijkt != null) return;
  const { titel, onderdelen } = spiceBereik(staat, s.diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur: 1, stand: s.stand });
  if (!n.poorten.cv) return;
  // Zonder de toon van de invoer: alleen de oscillator.
  const kaal = simulatieNetlijst(staat.elements, { titel, onderdelen, duur: 1, stand: s.stand }).tekst;
  const bronnen = (cv) => [n.poorten.gate && `VGATE ${n.poorten.gate} 0 DC 15`, `VCV ${n.poorten.cv} 0 DC ${cv}`].filter(Boolean).join("\n");
  const voor = (cv) => (/^\.save/m.test(kaal) ? kaal.replace(/^\.save/m, `${bronnen(cv)}\n.save`) : kaal.replace(/\.end\n?$/, `${bronnen(cv)}\n.end\n`));
  zet({ ijkt: 0, ijkFout: "" });
  try {
    // Dezelfde digitale chips als de run: anders ijk je iets anders dan je hoort.
    const { chips } = await chipsVoor(staat.elements, n.tekst);
    const metingen = await ijk(voor, knoop, {
      cv: IJK_CV,
      chips,
      overbemonster: s.overbemonster,
      // Tussen twee metingen even het scherm laten bijwerken.
      opVoortgang: (deel) => new Promise((klaar) => { zet({ ijkt: deel }); setTimeout(klaar, 0); }),
    });
    const tabel = ijkTabel(metingen);
    if (tabel.length < 2) throw new Error(`Geen toon op ${knoop.toUpperCase()} om te meten. Luister naar de oscillator (of zet de envelop open) en ijk opnieuw.`);
    zet({ ijking: { knoop, overbemonster: s.overbemonster, stand: JSON.stringify(s.stand), tabel, metingen, wanneer: new Date().toISOString() }, geijkt: true });
  } catch (e) {
    zet({ ijkFout: e instanceof Error ? e.message : String(e) });
  } finally {
    zet({ ijkt: null });
  }
}

/**
 * Wat per monster van buiten op de invoer van de live motor komt (de worklet, of de kern in de pagina):
 * ruis (amplitude, of 0), of een snaar of fragment (testklank.js).
 */
let paginaRuis = 0;
const paginaKlank = new Testklank();
function zetRuis() {
  const inv = useSchakelingRun.getState().invoer;
  paginaRuis = inv?.vorm === "ruis" ? inv.ampl : 0;
  liveMotor?.ruis?.(paginaRuis);
  const klank = inv && KLANKVORMEN.includes(inv.vorm) ? { vorm: inv.vorm, f: inv.f, ampl: inv.ampl } : null;
  paginaKlank.zet(klank || undefined);
  liveMotor?.klank?.(klank);
}

/** Het gekozen fragment naar de motor (bij de start van een run, en als je een ander bestand kiest). */
function zetFragment() {
  const f = fragmentMonsters();
  paginaKlank.zetFragment(f?.monsters || null, f?.rate || 48000);
  liveMotor?.fragment?.(f?.monsters || null, f?.rate || 48000);
}
useFragment.subscribe((nu, was) => { if (nu.nr !== was.nr) zetFragment(); });

/** De eigen impulsrespons van de luidsprekerkast naar de geluidsmotor (die leest het bestand). */
function zetKastRespons() {
  const bytes = kastBytes();
  if (!liveMotor?.kastRespons || !bytes) return;
  liveMotor.kastRespons(bytes).catch(() => kastFout("De browser kan dit bestand niet als geluid lezen (probeer wav of mp3)."));
}
useKast.subscribe((nu, was) => { if (nu.nr !== was.nr) zetKastRespons(); });

/** De netlijst die de live motor nu rekent, voor zover de invoer hem zette (zie `pasInvoerToe`). */
let invoerTekst = "";

function useSchakeling() {
  const useStore = getProfieltype(PROFIEL)?.useStore;
  const elements = useStore ? useStore((s) => s.elements) : {};
  const diagrams = useStore ? useStore((s) => s.diagrams) : {};
  const actief = useStore ? useStore((s) => s.actiefDiagramId) : null;
  return { elements, diagrams, actief };
}

/** Reken de gekozen schakeling door. */
export async function simuleer() {
  const { diagramId, duur, stand, t: vorigeT, status: vorigeStatus, speelt: speelde } = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!diagramId || !staat?.diagrams?.[diagramId]) return;
  const { titel, onderdelen } = spiceBereik(staat, diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur, stand });
  // Een nieuwe run na het bedienen houdt het beeld vast: de vorige uitkomst blijft staan tot de
  // nieuwe er is, en het afspelen gaat door waar het was.
  const opnieuw = vorigeStatus === "klaar" || (vorigeStatus === "rekent" && !!useSchakelingRun.getState().uitkomst);
  zet({ status: "rekent", fout: "", referentie: null, narekenen: null, vanaf: null, wissel: null, stuk: null, gerekendTot: 0, stimuli: [], zichtbaar: n.zichtbaar, voedingen: n.voedingen, overgeslagen: n.overgeslagen, aangepast: n.aangepast || [], chips: { uitDiagram: {}, meldingen: [] }, bedienbaar: n.bedienbaar, knoopVan: n.knoopVan, poorten: { gate: !!n.poorten.gate, cv: !!n.poorten.cv, cutoff: !!n.poorten.cutoff, mod: !!n.poorten.mod }, onderdelen: n.kaart.length, opname: { netlijst: n.tekst, gestart: new Date().toISOString(), titel, subject: schemaSubject(staat.elements, onderdelen), beginstand: n.bedienbaar }, ...(opnieuw ? {} : { speelt: false, t: 0, uitkomst: null, sterkte: {} }) });
  const volgnr = ++laatsteRun;
  const begin = performance.now();
  sluitLive();
  if (useSchakelingRun.getState().motor === "live") {
    const digitaal = await chipsVoor(staat.elements, n.tekst);
    if (volgnr !== laatsteRun) return; // intussen is er opnieuw gestart
    zet({ chips: { uitDiagram: Object.fromEntries(Object.entries(digitaal.chips).map(([k, c]) => [k, c.soort])), meldingen: digitaal.meldingen, bronnen: digitaal.bronnen, vertaald: digitaal.chips } });
    // De softwareonderdelen: code als onderdeel (een WASM-module), met hun eigen knoppen.
    const sw = await softwareVanRun(staat.elements, n.tekst);
    if (volgnr !== laatsteRun) return;
    toonSoftware(sw);
    return startLive(n, begin, volgnr, { ...digitaal.chips, ...sw.chips }, sw);
  }
  zet({ live: null });
  try {
    // De motor (20 MB) komt pas hier binnen.
    const { draaiSpice } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
    const r = await draaiSpice(n.tekst);
    const uitkomst = opVasteStap(leesUitkomst(r), n.stap, n.duur);
    if (volgnr !== laatsteRun) return; // intussen is er opnieuw bediend: die run telt
    zet({ status: "klaar", uitkomst, gerekendTot: uitkomst.tijd[uitkomst.tijd.length - 1], sterkte: sterkteVan(uitkomst, n.zichtbaar), rekentijd: (performance.now() - begin) / 1000, punten: r.punten, t: opnieuw ? Math.min(vorigeT, n.duur) : 0, speelt: opnieuw ? speelde : n.zichtbaar.length > 0 });
  } catch (e) {
    if (volgnr !== laatsteRun) return;
    zet({ status: "fout", fout: String(e?.message || e), rekentijd: (performance.now() - begin) / 1000 });
  }
}
let laatsteRun = 0;

/** De softwareonderdelen van de lopende run in de pagina: hun code en wat `mmbSoftware` gaf (voor `zetKnop`). */
/** @type {Awaited<ReturnType<typeof softwareVanRun>>|null} */
let softwareNu = null;

/**
 * De softwareonderdelen van een schema in beeld zetten en klaarzetten voor de kern in de pagina: de
 * knoppen krijgen de stand die je eerder zette, en de kern vindt de code onder
 * `globalThis.omniumSoftware` (zo vraagt een kern die uit zijn vorm gebouwd wordt haar op).
 */
function toonSoftware(/** @type {Awaited<ReturnType<typeof softwareVanRun>>} */ sw) {
  const stand = useSchakelingRun.getState().softwareStand;
  const knoppen = knoppenVan(sw.bronnen, stand);
  for (const k of knoppen) {
    if (stand[k.sleutel] === undefined) continue;
    try { sw.software[k.subckt]?.zetKnop(k.id, k.waarde); } catch { /* een knop die de module niet meer heeft */ }
  }
  softwareNu = sw;
  /** @type {any} */ (globalThis).omniumSoftware = sw.extern;
  zet({ software: { artefacten: sw.artefacten, knoppen, meldingen: sw.meldingen } });
}

/**
 * Een knop van een softwareonderdeel verdraaien. Dat is geen bediening van de schakeling: er komt
 * geen nieuwe netlijst, de module krijgt de waarde direct (in haar eigen eenheid). De stand blijft
 * staan voor de volgende run.
 * @param {string} sleutel `<element-id>#<knop-id>`
 * @param {number} waarde
 */
export function zetSoftwareKnop(sleutel, waarde) {
  const s = useSchakelingRun.getState();
  const k = s.software.knoppen.find((x) => x.sleutel === sleutel);
  if (!k || !Number.isFinite(waarde)) return;
  const w = binnen(k, waarde);
  zet({ softwareStand: { ...s.softwareStand, [sleutel]: w }, software: { ...s.software, knoppen: s.software.knoppen.map((x) => (x.sleutel === sleutel ? { ...x, waarde: w } : x)) } });
  // Met geluid rekent de module in de worklet; anders in de pagina.
  if (liveMotor?.softwareKnop) liveMotor.softwareKnop(k.subckt, k.id, w);
  else try { softwareNu?.software[k.subckt]?.zetKnop(k.id, w); } catch { /* de module heeft deze knop niet */ }
}

/** Een bestand kiezen voor een artefact. Loopt er een live run, dan begint die opnieuw met de module erin. */
export async function kiesSoftware(/** @type {string} */ sleutel, /** @type {File} */ bestand) {
  await kiesSoftwareBestand(sleutel, bestand);
  const s = useSchakelingRun.getState();
  if (s.status !== "leeg" && s.motor === "live") return simuleer();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!s.diagramId || !staat?.diagrams?.[s.diagramId]) return;
  const { onderdelen } = spiceBereik(staat, s.diagramId);
  toonSoftware(await softwareVanRun(staat.elements, netlijstVan(staat.elements, { onderdelen, stand: s.stand }).tekst));
}

/** De digitale chips uit hun toestandsdiagram, ook uit een gebruikt project (simulatieChips.js). */
const chipsVoor = (elements, netlijst) =>
  chipsVanRun(elements, netlijst, { standVan, laadVolledig: async (id) => (await import("../gebruikt/gebruiktActies.js")).haalGebruiktVolledig(id) });

/** De live motor van de lopende run (null bij ngspice). */
/** @type {any} */
let liveMotor = null;
// Een ander schema (de run is leeg): de motor en zijn geluid gaan dicht.
useSchakelingRun.subscribe((s) => {
  if (s.status === "leeg" && liveMotor) sluitLive();
});
/** De knopen en stromen die het scherm van een netlijst wil zien. */
const liveUitgangen = (n) => ({
  knopen: [...new Set([...Object.values(n.knoopVan), ...n.voedingen.map((v) => v.knoop)])].filter((k) => k && k !== "0"),
  stromen: n.zichtbaar.map((z) => z.bewaar),
  stap: n.stap,
  overbemonster: useSchakelingRun.getState().overbemonster,
});

/**
 * Een run op de live motor beginnen: de schakeling gaat aan op t = 0 (alles op nul, de voeding
 * erop) en loopt daarna met de klok mee (`liveVerder`). Valt het schema buiten de woordenschat
 * van het toestandsmodel, dan staat dat er als fout, met het onderdeel en de reden.
 */
async function startLive(n, begin, volgnr, chips, sw = null) {
  try {
    const wens = useSchakelingRun.getState();
    const pagina = maakLive(n.tekst, { ...liveUitgangen(n), chips });
    const eerste = pagina.verder(1);
    // Twee punten (0 en één stap): het eerste monster staat er ook op t = 0.
    const uitkomst = { tijd: [0, pagina.stap], vectoren: Object.fromEntries(Object.entries(eerste).map(([naam, w]) => [naam, [w[0], w[0]]])) };
    /** @type {any} */
    let motor = pagina;
    if (wens.geluid) {
      // Met geluid rekent de kern in een AudioWorklet verder, vanaf de toestand van dit eerste punt.
      // De worklet maakt de softwareonderdelen zelf opnieuw, uit platte gegevens en de bytes van de module.
      const software = sw && Object.keys(sw.bronnen).length
        ? { tekst: (await import("./simulatieSoftwareTekst.js")).SOFTWARE_TEKST, bronnen: metStanden(sw.bronnen, wens.softwareStand), artefacten: sw.bytes }
        : null;
      motor = await maakLiveGeluid(n.tekst, {
        ...liveUitgangen(n),
        chips,
        software,
        opSoftware: (meldingen) => volgnr === laatsteRun && meldingen.length && zet({ software: { ...useSchakelingRun.getState().software, meldingen: [...useSchakelingRun.getState().software.meldingen, ...meldingen] } }),
        toestand: pagina.toestand(),
        luister: luisterNaam(wens),
        volume: wens.volume,
        compressie: wens.compressie,
        kast: wens.kast,
        opPunten: (nieuw, niet) => volgnr === laatsteRun && hangAan(nieuw, niet),
        opScoop: (scoop) => volgnr === laatsteRun && golfAan(useSchakelingRun.getState()) && zet({ scoop }),
        opFout: (fout) => volgnr === laatsteRun && zet({ status: "fout", speelt: false, fout: `De live motor stopte: ${fout}` }),
      });
      if (volgnr !== laatsteRun) return motor.sluit();
    }
    liveMotor = motor;
    paginaStuur = motor.loop ? null : new Stuur(motor.fs);
    invoerTekst = n.tekst;
    zetFragment();
    zetKastRespons();
    zetRuis();
    stapel.leeg();
    zet({ noot: null });
    zetPoort({ gate: false });
    inHalen = false;
    zet({ status: "klaar", uitkomst, gerekendTot: pagina.stap, sterkte: sterkteVan(uitkomst, n.zichtbaar), rekentijd: (performance.now() - begin) / 1000, punten: 2, t: 0, speelt: true, live: { fs: motor.fs, overbemonster: motor.overbemonster || 1, nietGeconvergeerd: 0, geluid: !!motor.loop }, opname: { .../** @type {any} */ (useSchakelingRun.getState()).opname, motor: "toestandsmodel" } });
    motor.loop?.(true);
  } catch (e) {
    if (volgnr !== laatsteRun) return;
    sluitLive();
    const waar = /** @type {any} */ (e)?.onderdeel ? `${/** @type {any} */ (e).onderdeel}: ${/** @type {any} */ (e).reden}` : String(/** @type {any} */ (e)?.message || e);
    zet({ status: "fout", live: null, fout: `Live kan dit schema niet rekenen (${waar}). Kies Nauwkeurig.`, rekentijd: (performance.now() - begin) / 1000 });
  }
}

/** De live motor loslaten (en het geluid sluiten). Een lopende opname vervalt. */
function sluitLive() {
  /** @type {any} */ (liveMotor)?.sluit?.();
  liveMotor = null;
  if (useSchakelingRun.getState().opneemt) zet({ opneemt: null });
}

/**
 * Opnemen: de monsters van de knoop waar je naar luistert, vanaf nu. Stoppen maakt er een
 * wav-bestand van (16 bit, genormaliseerd, de gelijkspanning eraf) met de naam van het schema en de
 * bedieningen in de INFO, en biedt het aan om te bewaren.
 */
export async function neemOp() {
  const s = useSchakelingRun.getState();
  if (!liveMotor?.neemOp) return;
  if (!s.opneemt) {
    liveMotor.neemOp();
    zet({ opneemt: { van: s.gerekendTot || 0 } });
    return;
  }
  const { van } = s.opneemt;
  const motor = liveMotor;
  const monsters = await motor.stopOpname();
  const nu = useSchakelingRun.getState();
  zet({ opneemt: null });
  if (!monsters.length) return;
  const titel = /** @type {any} */ (nu).opname?.titel || "Simulatie";
  const luister = luisterNaam(nu);
  const opmerking = [luister ? `Luister: ${luister.replace(/^v\((.*)\)$/, "$1").toUpperCase()}` : "", nu.invoer?.knoop ? `Toon op ${nu.invoer.knoop}: ${nu.invoer.vorm === "ruis" ? "ruis" : nu.invoer.vorm === "fragment" ? `fragment ${useFragment.getState().naam}`.trim() : `${nu.invoer.vorm} ${Math.round(nu.invoer.f)} Hz`}` : "", bedieningenTekst(nu.stimuli || [], van)].filter(Boolean).join(". ");
  const wav = maakWav(monsters, motor.fs, { naam: titel, opmerking });
  const d = new Date();
  const twee = (/** @type {number} */ x) => String(x).padStart(2, "0");
  const stempel = `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())} ${twee(d.getHours())}.${twee(d.getMinutes())}.${twee(d.getSeconds())}`;
  const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${titel.replace(/[\\/:*?"<>|]/g, "-")} (opname ${stempel}).wav`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** Met geluid: speelt het afspelen eerst de geschiedenis af tot het heden van de motor? */
let inHalen = false;
/** De vectornaam waar je naar luistert: de gekozen knoop, anders de eerste meter. */
const luisterNaam = (s) => {
  const knoop = s.luister && s.meters.some((m) => m.knoop === s.luister) ? s.luister : s.meters[0]?.knoop;
  return knoop && knoop !== "0" ? `v(${String(knoop).toLowerCase()})` : null;
};

/**
 * Nieuwe rasterpunten van de live motor aan de uitkomst hangen. De rijen groeien op hun plek (een
 * kopie per beeldje wordt te duur); het omhulsel is nieuw, zodat het scherm de wijziging ziet.
 * Met geluid is de audioklok de klok: de tijd op het scherm volgt het eind van de uitkomst.
 * @param {Record<string, number[]>} nieuw per vector de nieuwe waarden
 * @param {number} nietGeconvergeerd
 */
function hangAan(nieuw, nietGeconvergeerd) {
  const s = useSchakelingRun.getState();
  const punten = Object.values(nieuw)[0]?.length || 0;
  if (!liveMotor || !s.uitkomst || punten < 1) return;
  const { tijd, vectoren } = s.uitkomst;
  const stap = liveMotor.stap;
  const n0 = tijd.length;
  for (let k = 0; k < punten; k++) tijd.push((n0 + k) * stap);
  for (const [naam, w] of Object.entries(nieuw)) (vectoren[naam] ||= Array(n0).fill(0)).push(...w);
  const erbij = sterkteVan({ tijd: [], vectoren: nieuw }, s.zichtbaar);
  for (const [id, w] of Object.entries(erbij)) (s.sterkte[id] ||= Array(n0).fill(0)).push(...w);
  const eind = tijd[tijd.length - 1];
  const geluid = !!(/** @type {any} */ (liveMotor).loop);
  const vol = eind >= MAX_DOORLOPEND;
  if (vol) /** @type {any} */ (liveMotor).loop?.(false);
  zet({ uitkomst: { tijd, vectoren }, sterkte: { ...s.sterkte }, gerekendTot: eind, live: { fs: liveMotor.fs, overbemonster: liveMotor.overbemonster || 1, nietGeconvergeerd, geluid, onderbroken: liveMotor.onderbrekingen?.() ?? 0 }, ...(geluid && s.speelt && !inHalen ? { t: eind } : {}), ...(vol && geluid ? { speelt: false } : {}) });
}

/** De live motor in de pagina `punten` rasterpunten verder laten rekenen. */
function liveVerder(punten) {
  if (!liveMotor?.verder || punten < 1) return;
  const lengte = punten * liveMotor.perPunt;
  /** @type {Record<string, Float64Array>|undefined} */
  let extern = paginaRuis > 0 ? { VINVOER: Float64Array.from({ length: lengte }, () => (Math.random() * 2 - 1) * paginaRuis) } : undefined;
  if (!extern && paginaKlank.aan) {
    const buf = new Float64Array(lengte);
    paginaKlank.vul(buf, lengte, liveMotor.fs);
    extern = { VINVOER: buf };
  }
  const stuur = paginaStuur?.blok(lengte);
  if (stuur) for (const naam in stuur) (extern ||= {})[naam] = Float64Array.from(stuur[naam]);
  hangAan(liveMotor.verder(punten, extern ? { extern } : undefined), liveMotor.teller().nietGeconvergeerd);
  if (golfAan(useSchakelingRun.getState())) zet({ scoop: liveMotor.scoopBeeld() });
}

/**
 * Een live run narekenen met ngspice en ernaast leggen. De tijd staat zolang stil. ngspice krijgt
 * dezelfde netlijsten als de live motor: die van het begin, en bij elke bediening die met de
 * nieuwe stand, vanaf de knoopspanningen van dat moment.
 */
export async function vergelijkMetSpice() {
  const s = useSchakelingRun.getState();
  const opname = /** @type {any} */ (s).opname;
  if (!s.live || s.status !== "klaar" || !s.uitkomst || !opname || s.narekenen != null) return;
  const live = s.uitkomst;
  const tot = live.tijd[live.tijd.length - 1];
  const volgnr = laatsteRun;
  const begin = performance.now();
  zet({ speelt: false, narekenen: 0, narekenenStuk: { nr: 1, begin }, fout: "" });
  try {
    const { draaiSpice } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
    // Elke bediening tijdens de run is een eigen stuk; ngspice meldt pas iets als een stuk af is.
    let nr = 0;
    const draai = (netlijst) => { nr += 1; if (volgnr === laatsteRun) zet({ narekenenStuk: { nr, begin } }); return draaiSpice(netlijst); };
    const uitkomst = await rekenNa({ netlijst: opname.netlijst, vervolgen: opname.vervolgen || [], tot, stap: stapVan(live), draai, voortgang: (deel) => volgnr === laatsteRun && zet({ narekenen: deel }) });
    if (volgnr !== laatsteRun) return;                 // intussen is er een nieuwe run begonnen
    zet({ narekenen: null, narekenenStuk: null, referentie: { uitkomst, tot, rekentijd: (performance.now() - begin) / 1000, verschillen: verschil(live, uitkomst) } });
  } catch (e) {
    if (volgnr !== laatsteRun) return;
    // Zelf gestopt is geen fout: de live run blijft staan zoals hij was.
    zet({ narekenen: null, narekenenStuk: null, fout: /** @type {any} */ (e)?.afgebroken ? "" : `Narekenen met ngspice lukte niet: ${String(/** @type {any} */ (e)?.message || e)}` });
  }
}

/** Het narekenen stoppen. ngspice is niet te onderbreken, dus de motor wordt weggegooid; de volgende keer laadt hij opnieuw. */
export async function stopNarekenen() {
  if (useSchakelingRun.getState().narekenen == null) return;
  const { breekSpiceAf } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
  breekSpiceAf();
}

/**
 * De invoer (de toon) is veranderd: live is dat een nieuwe netlijst voor de lopende kern.
 */
export function pasInvoerToe() {
  const s = useSchakelingRun.getState();
  // Bij ngspice geldt de toon vanaf de volgende keer Simuleer (een run per schuifbeweging is te veel).
  if (s.status !== "klaar" || !liveMotor) return;
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!staat?.diagrams?.[s.diagramId || ""]) return;
  const { titel, onderdelen } = spiceBereik(staat, s.diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur: s.duur, stap: liveMotor.stap, stand: s.stand });
  // Een snaar of fragment staat niet in de netlijst: een andere toonhoogte of sterkte is dan alleen een
  // bericht aan de motor, geen nieuwe kern.
  if (n.tekst === invoerTekst) return zetRuis();
  try {
    // Glijdend, net als een potmeter: een andere toonhoogte (of een midi-toets) geeft geen tik.
    liveMotor.wissel(n.tekst, { glijden: GLIJDEN });
    invoerTekst = n.tekst;
    zetRuis();
    // Ook de opname in: wie de run narekent of bewaart, heeft de netlijst met de nieuwe toon nodig.
    const t0 = s.uitkomst ? s.uitkomst.tijd[s.uitkomst.tijd.length - 1] : 0;
    const opname = /** @type {any} */ (s).opname;
    if (opname) zet({ opname: { ...opname, vervolgen: [...(opname.vervolgen || []).filter((v) => v.vanaf < t0 - 0.2), { vanaf: t0, netlijst: n.tekst }] } });
  } catch (e) {
    zet({ status: "fout", speelt: false, fout: `Live kan deze invoer niet rekenen (${String(/** @type {any} */ (e)?.reden || /** @type {any} */ (e)?.message || e)}).` });
  }
}

/**
 * Bedienen op de live motor: de netlijst met de nieuwe stand wordt opnieuw afgeleid (een paar
 * milliseconden) en de nieuwe kern neemt de toestand van de oude over. Het gaat in op het
 * moment waarop de motor is (het eind van de uitkomst); wie had teruggespoeld, springt daarheen.
 * Een potmeter glijdt: oude en nieuwe stand rekenen 8 ms naast elkaar en alle uitgangen vloeien
 * over (`glijden`, CC-SPICE), zodat het stapje van de schuif geen tik geeft. Een schakelaar of
 * drukknop springt direct om.
 * @param {string} id
 * @param {{naam: string, stand: {pos?: number, dicht?: boolean}}} wat
 */
/** Hoe lang een potmeter glijdt (s): kort genoeg om de knop direct te voelen, lang genoeg tegen een tik. */
const GLIJDEN = 0.008;

function bedienLive(wijzigingen) {
  const s = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!liveMotor || !s.uitkomst || !staat?.diagrams?.[s.diagramId || ""]) return;
  const { titel, onderdelen } = spiceBereik(staat, s.diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur: s.duur, stap: liveMotor.stap, stand: s.stand });
  try {
    liveMotor.wissel(n.tekst, wijzigingen.some((w) => w.stand.pos != null) ? { glijden: GLIJDEN } : undefined);
  } catch (e) {
    return zet({ status: "fout", speelt: false, fout: `Live kan deze stand niet rekenen (${String(/** @type {any} */ (e)?.reden || /** @type {any} */ (e)?.message || e)}).` });
  }
  const t0 = s.uitkomst.tijd[s.uitkomst.tijd.length - 1];
  // Een schuif die sleept is één bediening: binnen 0,2 s vervangt een nieuwe stand de vorige.
  // Een schakelaar of drukknop niet: indrukken en loslaten zijn twee bedieningen, ook kort na
  // elkaar (anders valt de slag van een drukknop uit de opname en uit het narekenen).
  // Meer onderdelen tegelijk is een patch: ook dat is een eigen bediening.
  const eersteWat = wijzigingen[0];
  const kort = wijzigingen.length === 1 && eersteWat.stand.pos != null ? (x) => x > t0 - 0.2 : () => false;
  // Een draaiknop gaat in kwartstappen (zie draaiEncoder): in het logboek is doordraaien één regel met
  // de eindstand. De netlijst van elke kwartstap blijft wel in de opname, anders mist het narekenen de pulsen.
  const draait = wijzigingen.length === 1 && eersteWat.stand.stap != null ? (x) => x.stand?.stap != null && x.t > t0 - 0.2 : () => false;
  const stimuli = [...s.stimuli.filter((x) => !(x.id === eersteWat.id && (kort(x.t) || draait(x)))), ...wijzigingen.map((w) => ({ t: t0, id: w.id, naam: w.naam, stand: w.stand }))];
  const opname = /** @type {any} */ (s).opname;
  const metVervolg = opname ? { opname: { ...opname, vervolgen: [...(opname.vervolgen || []).filter((v) => !kort(v.vanaf)), { vanaf: t0, netlijst: n.tekst }], stimuli } } : {};
  zet({ stimuli, ...(s.t < t0 ? { t: t0 } : {}), ...metVervolg });
}

/**
 * Zet een potmeter, schakelaar of jack (plug erin of eruit) in een andere stand (kort uitgesteld, zodat het slepen van een
 * schuif niet bij elke beweging een run start). Is er al een uitkomst, dan rekent hij verder
 * vanaf het tijdstip waarop je bediende, met de toestand van dat moment: wat ervoor lag blijft
 * staan, het vervolg verandert (bedienen terwijl de tijd loopt, overdracht §6 punt 3). Zonder
 * uitkomst (de eerste run loopt nog) rekent hij de hele duur opnieuw.
 * @param {string} id
 * @param {{pos?: number, dicht?: boolean, plug?: boolean}} stand
 */
export function bedien(id, stand) {
  bedienMeer([[id, stand]]);
}

/**
 * Een paar onderdelen in één keer anders zetten, zoals een patch doet: één nieuwe netlijst, dus één
 * overgang, en niet één per knop.
 * @param {[string, {pos?: number, dicht?: boolean, plug?: boolean, stap?: number}][]} lijst
 */
export function bedienMeer(lijst) {
  if (!lijst.length) return;
  const s = useSchakelingRun.getState();
  const nieuw = new Map(lijst);
  zet({
    stand: { ...s.stand, ...Object.fromEntries(lijst.map(([id, stand]) => [id, { ...s.stand[id], ...stand }])) },
    bedienbaar: s.bedienbaar.map((b) => (nieuw.has(b.id) ? { ...b, ...nieuw.get(b.id) } : b)),
  });
  clearTimeout(bedienKlok);
  if (s.status === "leeg") return;
  const naamVan = (id) => s.bedienbaar.find((x) => x.id === id)?.naam || id;
  if (liveMotor && s.status === "klaar") return bedienLive(lijst.map(([id, stand]) => ({ id, naam: naamVan(id), stand })));
  // Het tijdstip van de eerste beweging telt (een schuif slepen is één bediening).
  if (s.uitkomst && bedienVanaf == null) bedienVanaf = s.vanaf ?? s.t;
  for (const [id, stand] of lijst) if (s.bedienbaar.some((x) => x.id === id)) bedienWat.set(id, { naam: naamVan(id), stand: { ...bedienWat.get(id)?.stand, ...stand } });
  // Loopt de tijd, dan telt elke beweging kort na elkaar (de schakeling volgt de knop); staat hij
  // stil, dan is slepen één bediening.
  const loopt = s.speelt && s.status === "klaar" && !!s.uitkomst;
  bedienKlok = setTimeout(() => {
    const t0 = bedienVanaf;
    const wat = [...bedienWat.entries()];
    bedienVanaf = null;
    bedienWat.clear();
    const nu = useSchakelingRun.getState();
    if (t0 == null || !nu.uitkomst) return simuleer();
    if (nu.speelt && nu.status === "klaar") return rekenDoor(wat);
    simuleerVanaf(t0, wat);
  }, loopt ? 60 : 200);
}
/** @type {any} */
let bedienKlok = null;

/**
 * Hoe lang een kwartstap van een draaiknop duurt, in de tijd van de simulatie (s): lang genoeg dat
 * de schakeling elke stand ziet. De motor rekent in blokken; twee stappen binnen één blok zouden
 * samenvallen, dus de volgende stap wacht tot de motor zo ver is.
 */
const ENCODER_STAP = 0.004;
/** Het tijdstip (simulatie) van de laatste kwartstap. */
let encoderLaatst = -1;
/** Per draaiknop de stand waar hij naartoe draait (kwartstappen). */
const encoderDoel = /** @type {Map<string, number>} */ (new Map());
/** @type {any} */
let encoderKlok = null;

/** Kan er aan een draaiknop gedraaid worden? Tijdens een run alleen op de live motor. */
export const encoderKan = (/** @type {{status: string, motor: string}} */ s) => s.status === "leeg" || s.motor === "live";

/**
 * Draai een draaiknop (encoder) een aantal klikken, vooruit of terug. Een klik is `perKlik`
 * kwartstappen; die gaan een voor een (A en B sluiten om beurten), want in één sprong ziet de
 * schakeling niets. Dat kan alleen op de live motor: met ngspice is elke bediening één sprong. Loopt
 * er nog niets, dan gaat de stand er direct in.
 * @param {string} id
 * @param {number} klikken
 */
export function draaiEncoder(id, klikken) {
  const s = useSchakelingRun.getState();
  const b = s.bedienbaar.find((x) => x.id === id);
  if (!b || b.soort !== "encoder" || !klikken || !encoderKan(s)) return;
  const doel = (encoderDoel.get(id) ?? b.stap ?? 0) + Math.round(klikken) * (b.perKlik || 4);
  if (s.status === "leeg") return bedienMeer([[id, { stap: doel }]]);
  encoderDoel.set(id, doel);
  if (!encoderKlok) encoderTik();
}

function encoderTik() {
  encoderKlok = null;
  const s = useSchakelingRun.getState();
  const t = s.uitkomst?.tijd?.[s.uitkomst.tijd.length - 1] ?? 0;
  if (t < encoderLaatst) encoderLaatst = -1; // een nieuwe run
  if (t >= encoderLaatst + ENCODER_STAP || !s.uitkomst) {
    for (const [id, doel] of [...encoderDoel]) {
      const nu = s.bedienbaar.find((x) => x.id === id)?.stap ?? 0;
      if (nu === doel || !encoderKan(s) || !s.bedienbaar.some((x) => x.id === id)) encoderDoel.delete(id);
      else {
        bedienMeer([[id, { stap: nu + Math.sign(doel - nu) }]]);
        encoderLaatst = t;
      }
    }
  }
  if (encoderDoel.size) encoderKlok = setTimeout(encoderTik, 2);
}
/** @type {number|null} */
let bedienVanaf = null;
/** @type {Map<string, {naam: string, stand: {pos?: number, dicht?: boolean}}>} */
const bedienWat = new Map();

/**
 * Reken verder vanaf `t0` met de huidige standen: de toestand op `t0` uit de uitkomst is het
 * begin, het vervolg (even lang als de duur) komt na `t0` in de plaats van wat er stond. Het
 * afspelen wacht zolang op `t0` en gaat daarna door.
 * @param {number} t0
 * @param {[string, {naam: string, stand: {pos?: number, dicht?: boolean}}][]} wat de bediening
 */
export async function simuleerVanaf(t0, wat = []) {
  const s = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!s.diagramId || !staat?.diagrams?.[s.diagramId] || !s.uitkomst) return;
  const oud = s.uitkomst;
  const { titel, onderdelen } = spiceBereik(staat, s.diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur: s.duur, stap: stapVan(oud), stand: s.stand, begin: toestandOp(oud, t0) });
  // Wat na t0 bediend was, is met het oude vervolg weg; op t0 zelf telt de laatste stand.
  const stimuli = [...s.stimuli.filter((x) => x.t < t0 - 1e-9 || (Math.abs(x.t - t0) < 1e-9 && !wat.some(([id]) => id === x.id))), ...wat.map(([id, w]) => ({ t: t0, id, naam: w.naam, stand: w.stand }))].sort((a, b) => a.t - b.t);
  const speelde = s.speelt || (s.status === "rekent" && s.vanaf != null && hervat);
  hervat = speelde;
  zet({ status: "rekent", fout: "", vanaf: t0, wissel: null, t: t0, speelt: false, stimuli });
  const volgnr = ++laatsteRun;
  const begin = performance.now();
  try {
    const { draaiSpice } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
    const r = await draaiSpice(n.tekst);
    const vervolg = opVasteStap(leesUitkomst(r), n.stap, n.duur);
    if (volgnr !== laatsteRun) return;
    const uitkomst = plakVast(oud, vervolg, t0);
    // De opname van de run groeit mee: de netlijst van elk vervolg en de stimuli (voor het bewaren).
    const opname = /** @type {any} */ (useSchakelingRun.getState()).opname;
    const metVervolg = opname ? { opname: { ...opname, vervolgen: [...(opname.vervolgen || []).filter((v) => v.vanaf < t0 - 1e-9), { vanaf: t0, netlijst: n.tekst }], stimuli } } : {};
    // Op t0 zelf is de toestand die van vlak ervoor; twee stappen later zie je wat het bedienen doet.
    zet({ status: "klaar", vanaf: null, uitkomst, gerekendTot: uitkomst.tijd[uitkomst.tijd.length - 1], sterkte: sterkteVan(uitkomst, n.zichtbaar), rekentijd: (performance.now() - begin) / 1000, punten: r.punten, t: Math.min(t0 + 2 * n.stap, uitkomst.tijd[uitkomst.tijd.length - 1]), speelt: speelde, ...metVervolg });
  } catch (e) {
    if (volgnr !== laatsteRun) return;
    zet({ status: "fout", vanaf: null, fout: String(e?.message || e), rekentijd: (performance.now() - begin) / 1000 });
  }
}
/** Speelde het af vóór een vervolg-run? Dan gaat het daarna door (ook na een tweede bediening). */
let hervat = false;

/** De vaste tijdstap van een uitkomst (s). */
const stapVan = (uitkomst) => uitkomst.tijd[1] - uitkomst.tijd[0] || 0.005;
/** Na zoveel simulatietijd rekent hij niet vanzelf verder (het geheugen groeit mee). */
const MAX_DOORLOPEND = 600;
/**
 * Hoe lang één stuk van het doorlopend rekenen is: een kwart van het venster, tussen 0,1 en 1 s,
 * op het raster van de uitkomst. Kort genoeg om snel op een bediening te reageren, lang genoeg
 * om de vaste kosten van een aanroep van de motor (netlijst lezen, begintoestand) te dragen.
 */
const stukLengte = (duur, stap) => Math.max(1, Math.round(Math.min(1, Math.max(0.1, duur / 4)) / stap)) * stap;
/** Loopt er een stuk van het doorlopend rekenen? Dan start er geen tweede vanzelf. */
let stukBezig = 0;

/**
 * Doorlopend rekenen: terwijl de tijd loopt een stuk verder rekenen, zonder dat het afspelen
 * stopt. Zo werkt het:
 * - **Vanzelf** (`wat` leeg): komt het afspelen binnen één stuk van het eind, dan rekent hij
 *   vanaf het eind een stuk bij. De run heeft zo geen eind meer.
 * - **Na een bediening**: de nieuwe stand gaat in op een tijdstip vlak vóór de klok uit (zo ver
 *   als het rekenen van een stuk ongeveer duurt), niet met terugwerkende kracht: wat je al zag,
 *   blijft waar. Tot dat tijdstip speelt hij wat er al lag; is het vervolg er dan nog niet, dan
 *   wacht het afspelen daar (`wissel`).
 * Elk stuk begint met de knoopspanningen van het vorige (`.ic`), zoals `simuleerVanaf`. Achter
 * deze functie kan later een motor die per monster rekent (plan Live simulatie, de naad).
 * @param {[string, {naam: string, stand: {pos?: number, dicht?: boolean}}][]} [wat] de bediening
 */
export async function rekenDoor(wat = []) {
  const s = useSchakelingRun.getState();
  const staat = getProfieltype(PROFIEL)?.useStore?.getState?.();
  if (!s.diagramId || !staat?.diagrams?.[s.diagramId] || !s.uitkomst) return;
  const oud = s.uitkomst;
  const stap = stapVan(oud);
  const eind = oud.tijd[oud.tijd.length - 1];
  const lengte = stukLengte(s.duur, stap);
  // Waar het vervolg begint: vanzelf aan het eind; na een bediening vlak vóór de klok uit.
  const vertraging = Math.max(0.05, 1.5 * (s.stuk?.rekentijd ?? 0.15)) * s.snelheid;
  const t0 = wat.length ? oud.tijd[indexOpTijd(oud.tijd, Math.min(eind, (s.wissel != null ? Math.min(s.wissel, s.t) : s.t) + vertraging))] : eind;
  const { titel, onderdelen } = spiceBereik(staat, s.diagramId);
  const n = netlijstVan(staat.elements, { titel, onderdelen, duur: lengte, stap, stand: s.stand, begin: toestandOp(oud, t0) });
  const stimuli = wat.length
    ? [...s.stimuli.filter((x) => x.t < t0 - 1e-9 || (Math.abs(x.t - t0) < 1e-9 && !wat.some(([id]) => id === x.id))), ...wat.map(([id, w]) => ({ t: t0, id, naam: w.naam, stand: w.stand }))].sort((a, b) => a.t - b.t)
    : s.stimuli;
  if (wat.length) zet({ stimuli, wissel: t0 });
  const volgnr = ++laatsteRun;
  const begin = performance.now();
  stukBezig++;
  try {
    const { draaiSpice } = await import("../../diagramprofielen/schakeling/simulatie/spiceMotor.js");
    const r = await draaiSpice(n.tekst);
    const vervolg = opVasteStap(leesUitkomst(r), n.stap, n.duur);
    if (volgnr !== laatsteRun) return;
    const nu = useSchakelingRun.getState();
    if (nu.uitkomst !== oud) return; // intussen is de run vervangen (nieuwe Simuleer, ander schema)
    const uitkomst = plakVast(oud, vervolg, t0);
    // Alleen een stuk dat met een bediening begint gaat de opname in: de stukken die vanzelf
    // volgen zijn dezelfde schakeling met dezelfde standen.
    const opname = /** @type {any} */ (nu).opname;
    const metVervolg = wat.length && opname ? { opname: { ...opname, vervolgen: [...(opname.vervolgen || []).filter((v) => v.vanaf < t0 - 1e-9), { vanaf: t0, netlijst: n.tekst }], stimuli } } : {};
    zet({ uitkomst, gerekendTot: uitkomst.tijd[uitkomst.tijd.length - 1], sterkte: sterkteVan(uitkomst, n.zichtbaar), punten: r.punten, wissel: null, stuk: { lengte, rekentijd: (performance.now() - begin) / 1000 }, ...metVervolg });
  } catch (e) {
    if (volgnr !== laatsteRun) return;
    zet({ status: "fout", wissel: null, speelt: false, fout: String(e?.message || e) });
  } finally {
    stukBezig--;
  }
}

/**
 * Prik een meter op een draad, pootje of net; nog een keer op dezelfde knoop haalt hem weg.
 * @param {string} plek het id van wat er aangeklikt is
 */
export function prik(plek) {
  const s = useSchakelingRun.getState();
  const knoop = s.knoopVan[plek];
  if (!knoop) return;
  if (s.meters.some((m) => m.knoop === knoop)) return zet({ meters: s.meters.filter((m) => m.knoop !== knoop) });
  const kleur = METERKLEUR.find((k) => !s.meters.some((m) => m.kleur === k)) || METERKLEUR[s.meters.length % METERKLEUR.length];
  zet({ meters: [...s.meters, { plek, knoop, kleur }] });
}

/**
 * Geef een onderdeel een andere weergave (of, met null, weer de standaard).
 * @param {string} onderdeel
 * @param {Record<string, any> | null} weergave
 */
export function zetWeergave(onderdeel, weergave) {
  const { opstelling } = useSchakelingRun.getState();
  const rest = opstelling.koppelingen.filter((k) => k.onderdeel !== onderdeel);
  zet({ opstelling: { ...opstelling, koppelingen: weergave ? [...rest, { onderdeel, weergave }] : rest } });
}

/**
 * Een meter digitaal, analoog of als VU-meter. De VU-meter toont de effectieve waarde van het
 * wisselende deel (de gelijkspanning eraf) over de laatste 300 ms: hoe hard het geluid is, in
 * plaats van een spanning die tussen −x en +x heen en weer gaat.
 * @param {string} knoop
 * @param {"digitaal" | "analoog" | "vu"} stijl
 */
export function zetMeterStijl(knoop, stijl) {
  zet({ meters: useSchakelingRun.getState().meters.map((m) => (m.knoop === knoop ? { ...m, stijl } : m)) });
}

/**
 * De maat van een meter op het schema.
 * @param {string} knoop
 * @param {"S" | "M" | "L"} grootte
 */
export function zetMeterGrootte(knoop, grootte) {
  zet({ meters: useSchakelingRun.getState().meters.map((m) => (m.knoop === knoop ? { ...m, grootte } : m)) });
}

/**
 * Het afspelen: de tijd loopt mee met de klok en houdt niet op. Vlak voor het eind van wat er
 * gerekend is, rekent hij een stuk bij (`rekenDoor`); is dat er nog niet, of wacht er een
 * bediening op haar vervolg (`wissel`), dan staat de tijd daar even stil.
 */
function useAfspelen() {
  const speelt = useSchakelingRun((s) => s.speelt);
  useEffect(() => {
    if (!speelt) return undefined;
    if (liveMotor?.loop) {
      const s = useSchakelingRun.getState();
      const eind = s.uitkomst?.tijd?.[s.uitkomst.tijd.length - 1] ?? 0;
      inHalen = s.t < eind - 2 * liveMotor.stap;
      if (!inHalen) liveMotor.loop(true);
    }
    let vorige = performance.now();
    let frame = requestAnimationFrame(function stap(nu) {
      const { t, snelheid, uitkomst, duur, wissel, status } = useSchakelingRun.getState();
      const eind = uitkomst?.tijd?.[uitkomst.tijd.length - 1] ?? duur;
      if (liveMotor?.loop && uitkomst && status === "klaar") {
        // Met geluid is de audioklok de klok (`hangAan` zet de tijd). Alleen wie had teruggespoeld
        // speelt eerst op de gewone klok de geschiedenis af; aan het eind gaat de motor weer aan.
        if (inHalen) {
          const doel = t + ((nu - vorige) / 1000) * snelheid;
          if (doel >= eind) {
            inHalen = false;
            liveMotor.loop(true);
          }
          zet({ t: Math.min(doel, eind) });
        }
        vorige = nu;
        frame = requestAnimationFrame(stap);
        return;
      }
      if (liveMotor && uitkomst && status === "klaar") {
        // Live: de motor rekent tot waar de klok is. Hooguit een kwart seconde per beeldje (een
        // tabblad dat sliep haalt niet alles in), en niet voorbij de grens van het geheugen.
        const doel = Math.min(t + Math.min(0.25, (nu - vorige) / 1000) * snelheid, MAX_DOORLOPEND);
        vorige = nu;
        if (doel > eind) liveVerder(Math.ceil((doel - eind) / liveMotor.stap));
        if (doel !== t) zet({ t: doel });
        frame = requestAnimationFrame(stap);
        return;
      }
      const volgende = Math.min(t + ((nu - vorige) / 1000) * snelheid, eind, wissel ?? Infinity);
      vorige = nu;
      if (volgende !== t) zet({ t: volgende });
      if (uitkomst && status === "klaar" && !stukBezig && eind < MAX_DOORLOPEND && eind - volgende < stukLengte(duur, stapVan(uitkomst))) rekenDoor();
      frame = requestAnimationFrame(stap);
    });
    return () => {
      cancelAnimationFrame(frame);
      liveMotor?.loop?.(false); // pauze: de kern staat stil en het is stil
    };
  }, [speelt]);
}

/** Een bedienbaar onderdeel zoals een lezer het kent: wat het doet, met zijn nummer ("attack (P1)"). */
/** De stand van een draaiknop in klikken: "3", of "2,5" als hij tussen twee klikken staat. */
const klikTekst = (b) => String(Math.round(((b.stap ?? 0) / (b.perKlik || 4)) * 100) / 100).replace(".", ",");
const bedienNaam = (elements, b) => (elements[b.element ?? b.id]?.data?.functie ? `${elements[b.element ?? b.id].data.functie} (${b.naam})` : b.naam);

/** De jacks waar de plug in zit door een bron op hun tip (een toon, of bij live een poort). */
function useDoorBron(elements) {
  const s = useSchakelingRun(useShallow((x) => ({ bedienbaar: x.bedienbaar, invoer: x.invoer, motor: x.motor, knoopVan: x.knoopVan })));
  return useMemo(
    () => jacksDoorBron(s.bedienbaar, gevoedeKnopen({ invoer: s.invoer, live: s.motor === "live", poorten: poortenVan(elements, s.knoopVan) })),
    [s.bedienbaar, s.invoer, s.motor, s.knoopVan, elements]
  );
}

/** Een spanning of stroom als tekst: 1,2 V, 35 mV, 4 µA. */
function metEenheid(x, eenheid) {
  const a = Math.abs(x);
  const [f, voor] = a >= 1 ? [1, ""] : a >= 1e-3 ? [1e3, "m"] : [1e6, "µ"];
  return `${(x * f).toPrecision(3).replace(".", ",")} ${voor}${eenheid}`;
}

/**
 * Live naast ngspice: een knop die de live run tot nu toe narekent, en daaronder hoe ver de twee
 * uit elkaar liggen op de meters (zonder meters: de knoop met het grootste verschil). De lijn van
 * ngspice staat gestippeld in de grafiek.
 */
function VergelijkBlok() {
  const run = useSchakelingRun(useShallow((s) => ({ live: !!s.live, status: s.status, narekenen: s.narekenen, stuk: s.narekenenStuk, referentie: s.referentie, meters: s.meters, fout: s.fout })));
  const heeftSoftware = useSchakelingRun((s) => s.software.artefacten.length > 0);
  const knoopNaam = useKnoopNaam();
  // Tijdens het narekenen loopt een teller mee: ngspice meldt alleen een stuk dat af is, dus zonder
  // teller is een lang stuk niet van een vastloper te onderscheiden.
  const [, tik] = useState(0);
  const bezig = run.narekenen != null;
  useEffect(() => {
    if (!bezig) return undefined;
    const klok = setInterval(() => tik((n) => n + 1), 1000);
    return () => clearInterval(klok);
  }, [bezig]);
  const seconden = run.stuk ? Math.max(0, Math.round((performance.now() - run.stuk.begin) / 1000)) : 0;
  if (!run.live || run.status !== "klaar") return null;
  const ref = run.referentie;
  const spanningen = ref ? ref.verschillen.filter((v) => v.naam.startsWith("v(")) : [];
  const opMeters = spanningen.filter((v) => run.meters.some((m) => `v(${m.knoop.toLowerCase()})` === v.naam));
  const toon = opMeters.length ? opMeters : [...spanningen].sort((a, b) => b.grootste - a.grootste).slice(0, 1);
  const naamVan = (v) => { const k = v.naam.slice(2, -1); const m = run.meters.find((x) => x.knoop.toLowerCase() === k); return m ? knoopNaam(m.knoop) : k.toUpperCase(); };
  return (
    <div data-testid="simulatie-schakeling-vergelijk">
      <button type="button" data-testid="simulatie-schakeling-vergelijk-knop" style={{ ...knop, width: "100%" }} disabled={run.narekenen != null} title="Rekent de live run tot nu toe na met ngspice (dezelfde netlijsten en bedieningen) en legt de twee naast elkaar. De tijd staat zolang stil." onClick={() => vergelijkMetSpice()}>
        {run.narekenen != null ? `ngspice rekent na… ${Math.round(run.narekenen * 100)}%` : "Vergelijk met ngspice"}
      </button>
      {bezig && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 0 0" }}>
          <span style={{ ...zacht, margin: 0, flex: 1 }} data-testid="simulatie-schakeling-vergelijk-bezig">Bezig met stuk {run.stuk?.nr ?? 1}, {seconden} s. Het percentage verspringt pas als een stuk af is.</span>
          <button type="button" data-testid="simulatie-schakeling-vergelijk-stop" style={knop} title="Stopt het narekenen. De live run blijft staan." onClick={() => stopNarekenen()}>Stop</button>
        </div>
      )}
      {ref && (
        <div style={{ ...zacht, margin: "4px 0 0" }} data-testid="simulatie-schakeling-vergelijk-uitkomst">
          <p style={{ margin: 0 }}>Nagerekend tot {ref.tot.toFixed(2).replace(".", ",")} s in {ref.rekentijd.toFixed(1).replace(".", ",")} s. Verschil met ngspice:</p>
          {heeftSoftware && <p style={{ margin: 0, color: "#f59e0b" }} data-testid="simulatie-schakeling-vergelijk-software">Dit schema heeft een softwareonderdeel. ngspice rekent dat niet en houdt zijn uitgangen op 0 V: het verschil zegt hier niets over de knopen die ervan afhangen.</p>}
          {toon.map((v) => (
            <p key={v.naam} style={{ margin: 0 }} data-verschil-van={v.naam}>
              {/* Het gemiddelde eerst: dat zegt hoe goed de twee overeenkomen; het grootste verschil is vaak één flank. */}
              {naamVan(v)}: gemiddeld {metEenheid(v.gemiddeld, "V")}{v.bereik > 0 ? ` (${procent(v.gemiddeld / v.bereik)} van de zwaai van ${metEenheid(v.bereik, "V")})` : ""}; het grootste is {metEenheid(v.grootste, "V")} op {v.op.toFixed(2).replace(".", ",")} s
            </p>
          ))}
          {toon.some((v) => v.grootste > 0.5 * v.bereik && v.bereik > 0.1) && (
            <p style={{ margin: 0 }} data-testid="simulatie-schakeling-vergelijk-flank">Een verschil zo groot als de zwaai zelf betekent dat een flank in de twee motoren niet op hetzelfde moment valt; kijk in de grafiek hoeveel dat scheelt.</p>
          )}
          {!opMeters.length && <p style={{ margin: 0 }}>Prik een meter om een knoop te vergelijken; ngspice staat er gestippeld bij.</p>}
        </div>
      )}
    </div>
  );
}

/**
 * De duur in seconden. De tekst staat lokaal, zodat je "0.5" kunt typen zonder dat de
 * tussenstand "0." meteen iets anders wordt; de duur geldt bij Enter of bij het verlaten van
 * het veld (en bij Simuleer, dat het veld eerst verlaat). Een ongeldige invoer springt terug.
 */
function DuurVeld() {
  const duur = useSchakelingRun((s) => s.duur);
  const [tekst, setTekst] = useState(String(duur));
  useEffect(() => setTekst(String(duur)), [duur]);
  const leg = () => {
    const getal = Number(String(tekst).replace(",", "."));
    if (Number.isFinite(getal) && getal > 0) zet({ duur: getal });
    else setTekst(String(duur));
  };
  return (
    <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 6 }}>
      <input
        data-testid="simulatie-schakeling-duur"
        inputMode="decimal"
        style={{ ...veld, width: 70 }}
        value={tekst}
        onChange={(e) => setTekst(e.target.value)}
        onBlur={leg}
        onKeyDown={(e) => {
          if (e.key === "Enter") leg();
        }}
      />
      seconden
    </label>
  );
}

/**
 * Een knoop bij een naam die je op het schema terugvindt: de naam van het net als het er een
 * heeft (een voeding), anders de pootjes die eraan zitten ("R1.2 · C1.1"). De naam uit de
 * netlijst (N13) zegt de gebruiker niets.
 * @returns {(knoop: string) => string}
 */
/**
 * IJken in de zijbalk: de knop, de voortgang, hoe vals de oscillator was, en of de tabel nog
 * klopt (een andere stand van de knoppen of een ander overbemonsteren: opnieuw ijken).
 */
function Ijken() {
  const { ijking, geijkt, ijkt, ijkFout, stand, overbemonster, meters } = useSchakelingRun(useShallow((s) => ({ ijking: s.ijking, geijkt: s.geijkt, ijkt: s.ijkt, ijkFout: s.ijkFout, stand: s.stand, overbemonster: s.overbemonster, meters: s.meters })));
  const knoopNaam = useKnoopNaam();
  const knoop = useSchakelingRun((s) => ijkKnoopVan(s));
  const verouderd = ijking && (ijking.stand !== JSON.stringify(stand) || ijking.overbemonster !== overbemonster);
  const cent = ijking ? afwijking(ijking.tabel).map((a) => Math.abs(a.cent)) : [];
  const bereik = ijking ? `${nootNaam(Math.round(69 + 12 * Math.log2(ijking.tabel[0].f / 440)))}–${nootNaam(Math.round(69 + 12 * Math.log2(ijking.tabel.at(-1).f / 440)))}` : "";
  return (
    <div data-testid="simulatie-ijken" style={{ fontSize: 12, margin: "0 0 4px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button
          type="button"
          data-testid="simulatie-ijk"
          disabled={ijkt != null || !knoop}
          onClick={() => ijkOscillator()}
          title={`Meet de oscillator op ${IJK_CV.length} CV-waarden (${IJK_CV[0]} tot +${IJK_CV.at(-1)} V, de poort open) op de gekozen meter, en maak een stemtabel: de midi zet zijn CV dan zo dat elke noot klopt (A4 = 440 Hz). Een eigen kopie van de motor; de run loopt door.`}
          style={{ ...veld, cursor: "pointer" }}
        >
          {ijkt != null ? `IJkt… ${Math.round(ijkt * 100)}%` : ijking ? "IJk opnieuw" : "IJk de oscillator"}
        </button>
        {ijking && (
          <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Uit: de midi geeft 1 V per octaaf (C4 = 0 V), zoals een ongeijkte omzetter.">
            <input type="checkbox" data-testid="simulatie-geijkt" checked={geijkt} onChange={(e) => zet({ geijkt: e.target.checked })} />
            gebruik
          </label>
        )}
      </div>
      {meters.filter((m) => m.knoop !== "0").length > 1 && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, margin: "2px 0 0" }} title="Meet bij voorkeur op de oscillator zelf: achter een filter kan de grondtoon wegvallen, en daar meet het ijken niets.">
          <span style={{ minWidth: 52 }}>Meet op</span>
          <select data-testid="simulatie-ijk-knoop" style={{ ...veld, flex: 1 }} value={knoop || ""} onChange={(e) => zet({ ijkKnoop: e.target.value })}>
            {meters.filter((m) => m.knoop !== "0").map((m) => (
              <option key={m.knoop} value={m.knoop}>
                {knoopNaam(m.knoop)}
              </option>
            ))}
          </select>
        </label>
      )}
      {ijkFout && <p data-testid="simulatie-ijk-fout" style={{ fontSize: 12, color: "#dc2626", margin: "2px 0 0" }}>{ijkFout}</p>}
      {ijking && (
        <p data-testid="simulatie-ijking" data-cent={Math.max(...cent)} style={{ ...zacht, margin: "2px 0 0" }}>
          Op {knoopNaam(ijking.knoop)}, {bereik}; ongeijkt tot {Math.max(...cent)} cent vals.
          {verouderd && <span data-testid="simulatie-ijking-oud" style={{ color: "#f59e0b" }}> Er is gedraaid sinds het ijken: ijk opnieuw als de toon verschoven is.</span>}
        </p>
      )}
    </div>
  );
}

function useKnoopNaam() {
  const { elements } = useSchakeling();
  const knoopVan = useSchakelingRun((s) => s.knoopVan);
  return useMemo(() => {
    /** @type {Record<string, {net: string, pootjes: string[]}>} */
    const per = {};
    for (const [id, knoop] of Object.entries(knoopVan)) {
      const e = elements[id];
      if (!e) continue; // de draad aan een pootje (`…:d`) is geen element
      const k = (per[knoop] ||= { net: "", pootjes: [] });
      if (e.elementType === "net") k.net ||= e.naam || "";
      else if (e.elementType === "pootje") k.pootjes.push(`${elements[e.data?.randVan]?.naam || "?"}.${e.naam || e.data?.nummer || "?"}`);
    }
    return (knoop) => {
      if (knoop === "0") return "aarde";
      const k = per[knoop];
      if (!k) return knoop;
      if (k.net) return k.net;
      const p = [...new Set(k.pootjes)].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }));
      return p.length ? `${p.slice(0, 3).join(" · ")}${p.length > 3 ? " …" : ""}` : knoop;
    };
  }, [elements, knoopVan]);
}

const VORMEN = [["zaagtand", "zaagtand"], ["blok", "blok"], ["sinus", "sinus"], ["ruis", "ruis"], ["snaar", "snaar"], ["fragment", "fragment"]];

/**
 * Het mod wheel, de digitale LFO en de DAC per poort (plan Live simulatie §8.24). Het mod wheel
 * (CC 1 of de schuif) zet MOD op 0–5 V (de diepte van een analoge LFO in het schema) en de diepte
 * van de digitale LFO op CUTOFF. De DAC rondt elke stuurspanning af zoals in MusicBrain: 16 bit voor
 * een frequentie (CV, CUTOFF), 12 bit voor de rest; lager zetten laat de stapjes horen.
 */
function Modulatie() {
  const s = useSchakelingRun(useShallow((x) => ({ poorten: x.poorten, modwiel: x.modwiel, lfo: x.lfo, dac: x.dac })));
  const bronnen = [["CV", "VCV", s.poorten.cv], ["CUTOFF", "VCUTOFF", s.poorten.cutoff], ["MOD", "VMOD", s.poorten.mod]].filter((b) => b[2]);
  const rij = { fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" };
  return (
    <div data-testid="simulatie-modulatie" style={{ margin: "6px 0 0" }}>
      <p style={kop}>Modulatie</p>
      {(s.poorten.mod || s.poorten.cutoff) && (
        <label style={rij} title="Het mod wheel: CC 1 van een midi-keyboard, of deze schuif. Zet MOD op 0–5 V en de diepte van de digitale LFO.">
          <span style={{ minWidth: 70 }}>Mod wheel</span>
          <input type="range" data-testid="simulatie-modwiel" min={0} max={127} step={1} value={Math.round(s.modwiel * 127)} onChange={(e) => zetModwiel(Number(e.target.value) / 127)} style={{ flex: 1 }} />
          <span style={{ ...zacht, minWidth: 26, textAlign: "right" }}>{Math.round(s.modwiel * 127)}</span>
        </label>
      )}
      {s.poorten.cutoff && (
        <>
          <label style={{ ...rij, cursor: "pointer" }} title="Een LFO in de simulatie (digitaal, zoals in de Cortex van MusicBrain) op CUTOFF; het mod wheel zet hoe diep.">
            <input type="checkbox" data-testid="simulatie-lfo" checked={s.lfo.aan} onChange={(e) => zetLfo({ aan: e.target.checked })} />
            Digitale LFO op CUTOFF
          </label>
          {s.lfo.aan && (
            <div style={{ ...rij, flexWrap: "wrap" }}>
              <select data-testid="simulatie-lfo-vorm" style={veld} value={s.lfo.vorm} onChange={(e) => zetLfo({ vorm: e.target.value })}>
                {LFO_VORMEN.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <input type="number" data-testid="simulatie-lfo-f" style={{ ...veld, width: 54 }} min={0.05} max={50} step={0.1} value={s.lfo.f} onChange={(e) => zetLfo({ f: Math.max(0.05, Number(e.target.value) || 0.05) })} title="Snelheid in Hz" />
              <span style={zacht}>Hz</span>
              <input type="number" data-testid="simulatie-lfo-diepte" style={{ ...veld, width: 54 }} min={0} max={5} step={0.1} value={s.lfo.diepte} onChange={(e) => zetLfo({ diepte: Math.max(0, Number(e.target.value) || 0) })} title="Diepte in volt (1 V = een octaaf) bij een vol mod wheel" />
              <span style={zacht}>V bij vol wiel</span>
            </div>
          )}
        </>
      )}
      {bronnen.length > 0 && (
        <div style={{ ...rij, flexWrap: "wrap" }} title="De DAC tussen de digitale kant en het schema: per poort hoeveel bits (MusicBrain: 16 voor een frequentie, 12 voor de rest).">
          <span style={{ minWidth: 70 }}>DAC</span>
          {bronnen.map(([naam, bron]) => (
            <label key={bron} style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <span style={zacht}>{naam}</span>
              <select data-testid={`simulatie-dac-${naam}`} style={veld} value={s.dac?.[bron] ?? 0} onChange={(e) => zetDac(bron, Number(e.target.value))}>
                {[16, 14, 12, 10, 8, 7, 0].map((b) => (
                  <option key={b} value={b}>{b ? `${b} bit` : "geen"}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Invoer en geluid: een toon op een knoop zetten en naar een knoop luisteren. De knopen kies je
 * uit de meters (prik er een op het schema). De toon werkt bij beide motoren; luisteren alleen
 * bij Live.
 */
function GeluidBlok() {
  const run = useSchakelingRun(useShallow((s) => ({ poorten: s.poorten, poortAan: s.poortAan, noot: s.noot, klavier: klavierAan(s), heeftPoort: naarPoort(s), motor: s.motor, overbemonster: s.overbemonster, geluid: s.geluid, luister: s.luister, volume: s.volume, invoer: s.invoer, meters: s.meters, klinkt: !!s.live?.geluid, status: s.status, opneemt: !!s.opneemt, opnameDuur: s.opneemt ? Math.floor((s.gerekendTot || 0) - s.opneemt.van) : 0 })));
  const knopen = run.meters.filter((m) => m.knoop !== "0");
  const knoopNaam = useKnoopNaam();
  const luister = run.luister && knopen.some((m) => m.knoop === run.luister) ? run.luister : knopen[0]?.knoop || "";
  // De worklet volgt de keuze (ook als de eerste meter wisselt).
  useEffect(() => {
    if (run.klinkt) liveMotor?.luister?.(luister ? `v(${luister.toLowerCase()})` : null);
  }, [luister, run.klinkt]);
  const balk = useRef(/** @type {HTMLDivElement|null} */ (null));
  useEffect(() => {
    if (!run.klinkt) return undefined;
    let frame = requestAnimationFrame(function meet() {
      const piek = Math.min(1, liveMotor?.niveau?.() ?? 0);
      if (balk.current) {
        balk.current.style.width = `${(piek * 100).toFixed(0)}%`;
        balk.current.setAttribute("data-niveau", piek.toFixed(3));
      }
      frame = requestAnimationFrame(meet);
    });
    return () => cancelAnimationFrame(frame);
  }, [run.klinkt]);
  // Een midi-keyboard of het schermtoetsenbord zet de toonhoogte; zonder ingedrukte toets is de toon
  // dan stil (ampl 0). Heeft het schema een poort, dan blijft de toon met rust.
  const [midi, zetMidi] = useState(false);
  const [midiMelding, zetMidiMelding] = useState("");
  const toonOpToets = !!run.invoer && !run.heeftPoort && (midi || run.klavier);
  useEffect(() => {
    if (!toonOpToets) return undefined;
    zetInvoer({ ampl: 0 });
    return () => {
      if (useSchakelingRun.getState().invoer) zetInvoer({ ampl: 1 });
    };
  }, [toonOpToets]);
  useEffect(() => {
    if (!midi) return undefined;
    let stop = () => {};
    let weg = false;
    luisterMidi(
      (n) => speelNoot("midi", n),
      zetMidiMelding,
      // CC 1 = het mod wheel.
      (cc, waarde) => cc === 1 && zetModwiel(waarde / 127)
    ).then((s) => (weg ? s() : (stop = s)));
    return () => {
      weg = true;
      stop();
      speelNoot("midi", null);
    };
  }, [midi]);
  const kleurVan = (m) => <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: m.kleur }} />;
  return (
    <div data-testid="simulatie-schakeling-geluid">
      <p style={kop}>Invoer en geluid</p>
      <p style={{ ...zacht, margin: "0 0 4px" }}>{knopen.length === 0 ? "Prik een meter op het schema (klik op een draad): op die plek kun je een toon zetten of ernaar luisteren." : "De plekken zijn je meters op het schema; de kleur is die van de meter."}</p>
      <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
        <span style={{ minWidth: 52 }}>Toon op</span>
        <select data-testid="simulatie-invoer-knoop" style={{ ...veld, flex: 1 }} value={run.invoer?.knoop || ""} onChange={(e) => zetInvoer({ knoop: e.target.value })}>
          <option value="">geen</option>
          {knopen.map((m) => (
            <option key={m.knoop} value={m.knoop}>
              {knoopNaam(m.knoop)}
            </option>
          ))}
        </select>
      </label>
      {run.invoer && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "0 0 4px", fontSize: 12 }}>
          {kleurVan(knopen.find((m) => m.knoop === run.invoer.knoop) || { kleur: "transparent" })}
          <select data-testid="simulatie-invoer-vorm" style={veld} value={run.invoer.vorm} onChange={(e) => zetInvoer({ vorm: e.target.value })}>
            {VORMEN.map(([v, naam]) => (
              <option key={v} value={v}>
                {naam}
              </option>
            ))}
          </select>
          {run.invoer.vorm === "ruis" ? (
            <span style={{ ...zacht, flex: 1 }}>{run.motor === "live" ? "witte ruis" : "witte ruis (ngspice: TRNOISE)"}</span>
          ) : run.invoer.vorm === "fragment" ? (
            <FragmentKeuze />
          ) : (
            <>
              <input data-testid="simulatie-invoer-f" type="range" min="1.3" max="3.7" step="0.01" value={Math.log10(run.invoer.f)} onChange={(e) => zetInvoer({ f: Math.round(10 ** Number(e.target.value)) })} style={{ flex: 1, minWidth: 40 }} title="Toonhoogte (20 Hz tot 5 kHz)" />
              <span style={{ ...zacht, minWidth: 48, textAlign: "right" }}>{run.noot != null ? nootNaam(run.noot) : `${Math.round(run.invoer.f)} Hz`}</span>
            </>
          )}
        </div>
      )}
      {run.invoer && KLANKVORMEN.includes(run.invoer.vorm) && run.motor !== "live" && (
        <div data-testid="simulatie-invoer-alleen-live" style={{ ...zacht, fontSize: 11, margin: "0 0 4px" }}>
          Een snaar of fragment speelt alleen op de live motor; ngspice rekent met stilte op de invoer.
        </div>
      )}
      {run.invoer && (
        <label style={{ display: "flex", gap: 6, alignItems: "center", margin: "0 0 4px", fontSize: 12 }} title="De sterkte van de toon in volt top (10 mV tot 10 V). Een versterker wil een klein signaal: 1 V op een gitaaringang is flink overstuurd.">
          <span style={{ minWidth: 52 }}>Sterkte</span>
          <input data-testid="simulatie-invoer-top" type="range" min="-2" max="1" step="0.01" value={Math.log10(run.invoer.top ?? 1)} onChange={(e) => zetInvoer({ top: Number((10 ** Number(e.target.value)).toPrecision(2)) })} style={{ flex: 1, minWidth: 40 }} />
          <span data-testid="simulatie-invoer-top-tekst" style={{ ...zacht, minWidth: 48, textAlign: "right" }}>{(run.invoer.top ?? 1) < 1 ? `${Math.round((run.invoer.top ?? 1) * 1000)} mV` : `${run.invoer.top ?? 1} V`}</span>
        </label>
      )}
      {run.motor === "live" && run.poorten?.gate && (
        <button
          type="button"
          data-testid="simulatie-poort"
          data-aan={run.poortAan ? "ja" : "nee"}
          disabled={!run.klinkt && run.status !== "klaar"}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            zetPoort({ gate: true });
          }}
          onPointerUp={() => zetPoort({ gate: false })}
          onPointerCancel={() => zetPoort({ gate: false })}
          title="Houd ingedrukt: de poort (GATE) staat dan op 15 V. Een midi-keyboard kan het ook, met de toonhoogte op CV (1 V per octaaf)."
          style={{ ...veld, width: "100%", margin: "0 0 4px", cursor: "pointer", background: run.poortAan ? "#22d3ee" : veld.background }}
        >
          {run.poortAan ? "Poort open" : "Toets (houd ingedrukt)"}
        </button>
      )}
      {(run.invoer || run.poorten?.gate || run.poorten?.cv) && run.motor === "live" && (
        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: "pointer" }} title="Een midi-keyboard zet de toonhoogte van de toon; zonder ingedrukte toets is hij stil. Heeft het schema GATE en CV, dan stuurt het die: de poort op 15 V zolang je een toets vasthoudt, CV 1 V per octaaf (C4 = 0 V). Eén stem: de laatste toets klinkt.">
          <input type="checkbox" data-testid="simulatie-midi" checked={midi} onChange={(e) => zetMidi(e.target.checked)} />
          Midi-keyboard
          {midi && <span data-testid="simulatie-midi-melding" style={{ ...zacht, marginLeft: 4 }}>{midiMelding}</span>}
        </label>
      )}
      {(run.invoer || run.heeftPoort) && run.motor === "live" && (
        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: "pointer" }} title="Een toetsenbord onder het schema: speel met de muis of met de letters A W S E D F T G Y H U J K O L; + en − voor een octaaf hoger of lager. Het doet hetzelfde als een midi-keyboard: een toon op een knoop is stil zolang je geen toets vasthoudt.">
          <input type="checkbox" data-testid="simulatie-klavier-aan" checked={run.klavier} onChange={(e) => zet({ klavier: e.target.checked })} />
          Schermtoetsenbord
        </label>
      )}
      {run.motor === "live" && run.poorten?.cv && <Ijken />}
      {run.motor === "live" && (run.poorten?.cv || run.poorten?.cutoff || run.poorten?.mod) && <Modulatie />}
      {run.invoer && run.motor !== "live" && <p style={{ ...zacht, margin: "0 0 4px" }}>Bij Nauwkeurig geldt de toon vanaf de volgende keer Simuleer.</p>}
      {run.motor === "live" && (
        <>
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }} title="De live motor rekent dan intern op een veelvoud van 48 kHz en filtert terug. Zonder klinkt een filter dat hoog zingt te laag (72 cent bij 4,7 kHz) en vouwen boventonen terug; met kost het evenveel keer zoveel rekentijd. Geldt vanaf de volgende keer Simuleer.">
            <span style={{ minWidth: 52 }}>Fijner</span>
            <select data-testid="simulatie-overbemonster" style={{ ...veld, flex: 1 }} value={run.overbemonster} onChange={(e) => zet({ overbemonster: Number(e.target.value) })}>
              <option value={1}>48 kHz (1×)</option>
              <option value={4}>4× overbemonsteren</option>
            </select>
          </label>
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: "pointer" }} title="De kern rekent dan in een AudioWorklet en de gekozen knoop gaat naar de geluidsuitgang. Geldt vanaf de volgende keer Simuleer.">
            <input type="checkbox" data-testid="simulatie-geluid-aan" checked={run.geluid} onChange={(e) => zet({ geluid: e.target.checked })} />
            Geluid{run.geluid !== run.klinkt && run.status === "klaar" ? " (na Simuleer)" : ""}
          </label>
          {run.geluid && (
            <>
              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
                <span style={{ minWidth: 52 }}>Luister</span>
                {kleurVan(knopen.find((m) => m.knoop === luister) || { kleur: "transparent" })}
                <select data-testid="simulatie-luister-knoop" style={{ ...veld, flex: 1 }} value={luister} onChange={(e) => zet({ luister: e.target.value })}>
                  {knopen.length === 0 && <option value="">(geen meter)</option>}
                  {knopen.map((m) => (
                    <option key={m.knoop} value={m.knoop}>
                      {knoopNaam(m.knoop)}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
                <span style={{ minWidth: 52 }}>Volume</span>
                <input
                  data-testid="simulatie-volume"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={run.volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    zet({ volume: v });
                    liveMotor?.volume?.(v);
                  }}
                  style={{ flex: 1 }}
                />
              </label>
              <CompressieKeuze />
              <KastKeuze />
              <div style={{ height: 4, background: "var(--s-border, #e2e8f0)", borderRadius: 2, overflow: "hidden" }} title="Het niveau naar de geluidsuitgang">
                <div ref={balk} data-testid="simulatie-niveau" data-niveau="0" style={{ height: "100%", width: "0%", background: "#22d3ee" }} />
              </div>
              {run.klinkt && (
                <button
                  type="button"
                  data-testid="simulatie-neem-op"
                  data-opneemt={run.opneemt ? "ja" : "nee"}
                  onClick={() => neemOp()}
                  title="Neem op wat je hoort (de knoop bij Luister, los van het volume) en bewaar het als wav; de bedieningen staan in het bestand"
                  style={{ ...veld, marginTop: 6, width: "100%", cursor: "pointer", color: run.opneemt ? "#ef4444" : undefined }}
                >
                  {run.opneemt ? `■ Stop en bewaar (${run.opnameDuur} s)` : "● Neem op"}
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Een voedingsnet zonder spanning in de naam (B+): de simulatie zet er zelf geen bron op. Komt de
 * spanning uit de schakeling (de buizenversterker maakt B+ met zijn gelijkrichter), dan staat hier
 * wat de run op het net vond; anders dat het niet aan staat. Leest de laatste waarde, afgerond op
 * hele volt, zodat de zijbalk niet elk beeldje opnieuw tekent.
 */
function VoedingUitSchakeling({ voeding }) {
  const volt = useSchakelingRun((s) => {
    const rij = s.uitkomst ? spanningVan(s.uitkomst, voeding.knoop) : null;
    const v = rij?.length ? rij[rij.length - 1] : null;
    return v == null || !Number.isFinite(v) ? null : Math.round(v);
  });
  const tekst = volt == null ? "geen spanning in de naam" : Math.abs(volt) >= 1 ? `komt uit de schakeling: ${volt} V` : "geen spanning in de naam; staat niet aan";
  return (
    <p data-testid={`simulatie-voeding-${voeding.naam}`} style={{ ...zacht, margin: 0 }}>
      {voeding.naam}: {tekst}
    </p>
  );
}

export function Sidebar() {
  const { elements, diagrams, actief } = useSchakeling();
  const doorBron = useDoorBron(elements);
  // Zonder `t`: tijdens het afspelen verandert die elk beeldje, en de zijbalk toont haar niet.
  const run = useSchakelingRun(useShallow((s) => ({ diagramId: s.diagramId, motor: s.motor, status: s.status, voedingen: s.voedingen, overgeslagen: s.overgeslagen, aangepast: s.aangepast, chips: s.chips, bedienbaar: s.bedienbaar, software: s.software })));
  const keuzes = useMemo(() => schemaKeuzes(elements, diagrams), [diagrams, elements]);
  // Het eerste schema: het diagram dat in de editor open staat, anders het eerste van de lijst
  // (M2-ELECTRONICA 25-12: bij de Tube Screamer koos het scherm de binnenkant van een blok, die los
  // van zijn blokschema niet klopt).
  useEffect(() => {
    // Bestaat het gekozen schema niet meer (een ander project of model geladen), dan gaan ook zijn
    // meters, toon en standen weg: ze wijzen naar plekken die er niet meer zijn.
    if ((!run.diagramId || !diagrams?.[run.diagramId]) && keuzes.length) {
      const id = actief && diagrams?.[actief] ? actief : keuzes[0].id;
      if (run.diagramId) kiesSchema(id);
      else zet({ diagramId: id });
    }
  }, [keuzes, run.diagramId, diagrams, actief]);
  // Wat er te bedienen valt staat er al vóór de eerste run (de netlijst maken kost niets).
  useEffect(() => {
    const st = useSchakelingRun.getState();
    if (st.status !== "leeg" || !run.diagramId || !diagrams?.[run.diagramId]) return;
    const { onderdelen } = spiceBereik({ elements, diagrams }, run.diagramId);
    const n = netlijstVan(elements, { onderdelen, stand: st.stand });
    zet({ bedienbaar: n.bedienbaar, knoopVan: n.knoopVan, poorten: { gate: !!n.poorten.gate, cv: !!n.poorten.cv, cutoff: !!n.poorten.cutoff, mod: !!n.poorten.mod } });
    // De softwareonderdelen van het schema: welke bestanden ze vragen en hun knoppen, al vóór de run.
    if (/^\.subckt SW_/im.test(n.tekst)) {
      const voor = run.diagramId;
      softwareVanRun(elements, n.tekst).then((sw) => {
        const nu = useSchakelingRun.getState();
        if (nu.diagramId === voor && nu.status === "leeg") toonSoftware(sw);
      });
    } else if (useSchakelingRun.getState().software.artefacten.length) zet({ software: { artefacten: [], knoppen: [], meldingen: [] } });
    // Een schema dat je opent staat meteen klaar: de toon op IN, een meter en het luisteren op UIT
    // (simulatieInUit.js). Eén keer per schema, en alleen als er nog niets gekozen is: wie de toon of
    // een meter weghaalt, krijgt hem niet terug. Stuurt het toetsenbord een poort (GATE, CV), dan
    // komt er geen toon.
    if (inUitGezet === run.diagramId) return;
    inUitGezet = run.diagramId;
    const nu = useSchakelingRun.getState();
    if (nu.meters.length || nu.invoer) return;
    const gevonden = inEnUit(elements, n.knoopVan, {
      eerst: new Set((diagrams[run.diagramId].nodes || []).map((/** @type {any} */ k) => k.elementId)),
      nietIn: new Set((n.voedingen || []).map((/** @type {any} */ v) => String(v.knoop).toLowerCase())),
    });
    if (gevonden.uit) {
      prik(gevonden.uit.plek);
      zet({ luister: gevonden.uit.knoop });
    }
    if (gevonden.in && gevonden.in.knoop !== gevonden.uit?.knoop && !n.poorten.gate && !n.poorten.cv) {
      prik(gevonden.in.plek);
      zetInvoer({ knoop: gevonden.in.knoop });
    }
  }, [run.diagramId, run.status, elements, diagrams]);
  return (
    <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 12 }} data-testid="simulatie-schakeling-zijbalk">
      <div>
        <p style={kop}>Schema</p>
        {keuzes.length ? (
          <select data-testid="simulatie-schakeling-diagram" style={{ ...veld, width: "100%" }} value={run.diagramId || ""} onChange={(e) => kiesSchema(e.target.value)}>
            {keuzes.map((k) => (
              <option key={k.id} value={k.id}>
                {k.naam}
                {k.led ? " (met led)" : ""}
              </option>
            ))}
          </select>
        ) : (
          <p style={zacht}>Dit project heeft nog geen schakeling. Teken er een in Modelleren, of importeer een schema uit KiCad.</p>
        )}
      </div>
      <div>
        <p style={kop}>Duur</p>
        <DuurVeld />
      </div>
      <div>
        <p style={kop}>Rekenen</p>
        <select data-testid="simulatie-schakeling-motor" style={{ ...veld, width: "100%" }} value={run.motor} title="Nauwkeurig: ngspice rekent een run uit en verlengt die in stukken. Live: het toestandsmodel rekent per monster met de klok mee; sneller op een bediening, minder nauwkeurig rond een flank." onChange={(e) => zet({ motor: /** @type {any} */ (e.target.value) })}>
          <option value="nauwkeurig">Nauwkeurig (ngspice)</option>
          <option value="live">Live (toestandsmodel)</option>
        </select>
        {run.motor === "live" && <p style={{ ...zacht, margin: "4px 0 0" }}>Rekent per monster met de klok mee. Geldt vanaf de volgende keer Simuleer.</p>}
      </div>
      <GeluidBlok />
      <VergelijkBlok />
      <button type="button" data-testid="simulatie-schakeling-start" style={hoofdknop} disabled={!run.diagramId || run.status === "rekent"} onClick={() => simuleer()}>
        {run.status === "rekent" ? "Rekent…" : "Simuleer"}
      </button>
      {run.bedienbaar.length > 0 && (
        <div data-testid="simulatie-schakeling-bediening">
          <p style={kop}>Bediening</p>
          {run.bedienbaar.map((b) =>
            b.soort === "jack" ? (
              <label key={b.id} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: doorBron.includes(b.id) ? "default" : "pointer" }} title={doorBron.includes(b.id) ? "Er staat een bron op de tip van deze jack: dan zit er een kabel in." : "Zonder plug verbindt het schakelcontact de tip door."}>
                <input type="checkbox" data-testid={`simulatie-bedien-${b.naam}`} checked={plugErin(b, doorBron)} disabled={doorBron.includes(b.id)} onChange={(e) => bedien(b.id, { plug: e.target.checked })} />
                {bedienNaam(elements, b)}: {plugErin(b, doorBron) ? (doorBron.includes(b.id) ? "plug erin (door de bron)" : "plug erin") : "geen plug"}
              </label>
            ) : b.soort === "encoder" ? (
              <div key={b.id} data-testid={`simulatie-bedien-${b.naam}`} data-stap={b.stap ?? 0} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }} title={encoderKan(run) ? `Een draaiknop zonder eindstops. Een klik is ${b.perKlik || 4} kwartstappen; ze gaan een voor een.` : "Draaien kan alleen met Rekenen op Live: met ngspice is elke bediening één sprong, en daar ziet de schakeling niets van."}>
                <span style={{ flex: 1 }}>{bedienNaam(elements, b)}: klik {klikTekst(b)}</span>
                <button type="button" data-testid={`simulatie-bedien-${b.naam}-terug`} style={{ ...veld, padding: "0 6px", cursor: "pointer" }} disabled={!encoderKan(run)} onClick={() => draaiEncoder(b.id, -1)} title="Een klik terug">◀</button>
                <button type="button" data-testid={`simulatie-bedien-${b.naam}-verder`} style={{ ...veld, padding: "0 6px", cursor: "pointer" }} disabled={!encoderKan(run)} onClick={() => draaiEncoder(b.id, 1)} title="Een klik verder">▶</button>
              </div>
            ) : b.soort === "schakelaar" ? (
              <label key={b.id} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: "pointer" }}>
                <input type="checkbox" data-testid={`simulatie-bedien-${b.naam}`} checked={!!b.dicht} onChange={(e) => bedien(b.id, { dicht: e.target.checked })} />
                {bedienNaam(elements, b)}: {b.dicht ? "dicht" : "open"}
              </label>
            ) : (
              <label key={b.id} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
                <span style={{ minWidth: elements[b.element ?? b.id]?.data?.functie ? 110 : 28 }}>{bedienNaam(elements, b)}</span>
                <input type="range" min="0" max="1" step="0.01" data-testid={`simulatie-bedien-${b.naam}`} value={b.pos ?? 0.5} onChange={(e) => bedien(b.id, { pos: Number(e.target.value) })} style={{ flex: 1, minWidth: 0 }} />
                <span style={{ ...zacht, minWidth: 34, textAlign: "right" }}>{Math.round((b.pos ?? 0.5) * 100)}%</span>
              </label>
            )
          )}
          <p style={{ ...zacht, margin: 0 }}>Bedien ook in het schema: klik op een schakelaar of een jack, draai aan een knop. Na een run rekent hij verder vanaf het moment waarop je bedient; met Simuleer begin je opnieuw bij 0.</p>
        </div>
      )}
      {run.status !== "leeg" && (
        <div>
          <p style={kop}>Voeding</p>
          {run.voedingen.length ? (
            run.voedingen.map((v) => (
              v.volt == null ? <VoedingUitSchakeling key={v.knoop} voeding={v} /> : (
                <p key={v.knoop} style={{ ...zacht, margin: 0 }}>{v.naam}: {v.volt} V</p>
              )
            ))
          ) : (
            <p style={{ ...zacht, margin: 0 }}>Geen voedingsnet gevonden: er staat nergens spanning op.</p>
          )}
        </div>
      )}
      {(Object.keys(run.chips.uitDiagram).length > 0 || run.chips.meldingen.length > 0) && (
        <div data-testid="simulatie-chips">
          <p style={kop}>Digitale chips</p>
          {Object.entries(run.chips.uitDiagram).map(([subckt, soort]) => (
            <p key={subckt} style={{ ...zacht, margin: 0 }}>
              {String(soort).replace(/ \(toestandsdiagram\)$/, "")}: rekent uit het toestandsdiagram
            </p>
          ))}
          {run.chips.meldingen.map((m, i) => (
            <p key={i} style={{ ...zacht, margin: 0, color: "#f59e0b" }}>
              {m.onderdeel}: {m.reden}
              {run.chips.uitDiagram[m.subckt] ? "" : ". Rekent uit het gedragsmodel."}
            </p>
          ))}
        </div>
      )}
      {run.software.artefacten.length > 0 && <Software software={run.software} live={run.motor === "live"} />}
      {run.aangepast.length > 0 && (
        <div data-testid="simulatie-schakeling-aangepast">
          <p style={kop}>Rekent anders dan op het schema</p>
          {run.aangepast.map((o, i) => (
            <p key={i} style={{ ...zacht, margin: 0 }}>
              {o.naam}: {o.uitleg}
            </p>
          ))}
        </div>
      )}
      {run.overgeslagen.length > 0 && (
        <div>
          <p style={kop}>Doet niet mee</p>
          {run.overgeslagen.map((o, i) => (
            <p key={i} style={{ ...zacht, margin: 0 }}>
              {o.naam}: {o.reden}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Van de ruimte van een element in het schema naar die van de <svg> zelf: de laag met weergaven
 * hangt in de wortel, zodat een gedraaid of gespiegeld onderdeel geen gedraaide knop geeft.
 * @param {SVGSVGElement} wortel
 * @param {SVGGraphicsElement} el
 * @param {number} x
 * @param {number} y
 */
function naarWortel(wortel, el, x, y) {
  const w = wortel.getScreenCTM?.(), e = el.getScreenCTM?.();
  if (!w || !e) return [x, y];
  const m = w.inverse().multiply(e);
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

/** Het schema met de laag eroverheen: een gloed op elke led, en de weergaven over hun onderdeel. */
function SchemaMetLicht({ diagramId }) {
  const { elements, diagrams } = useSchakeling();
  const doos = useRef(null);
  const zichtbaar = useSchakelingRun((s) => s.zichtbaar);
  const sterkte = useSchakelingRun((s) => s.sterkte);
  const uitkomst = useSchakelingRun((s) => s.uitkomst);
  const t = useSchakelingRun((s) => s.t);
  const svg = useMemo(() => (diagramId ? tekenDiagram(PROFIEL, diagramId) : ""), [diagramId, elements, diagrams]);
  // Dubbelklik op een blok opent zijn binnenkant, zoals op het canvas (daar: het diagram; hier: het blad in beeld).
  useEffect(() => {
    const el = /** @type {HTMLElement|null} */ (doos.current);
    if (!el) return undefined;
    const open = (/** @type {MouseEvent} */ e) => {
      // Alles onder de muis telt: boven het blok kan een meter, een prikpunt of de laag met weergaven liggen.
      let binnen = null;
      for (const onder of document.elementsFromPoint(e.clientX, e.clientY)) {
        const g = onder.closest("g.dc-voorkomen[data-element-id]");
        const blok = g && el.contains(g) ? elements[g.getAttribute("data-element-id") || ""] : null;
        if (blok?.elementType === "subschakeling" && typeof blok.data?.gedragDiagramId === "string" && diagrams[blok.data.gedragDiagramId]) { binnen = blok.data.gedragDiagramId; break; }
      }
      if (!binnen) return;
      e.preventDefault();
      zet({ blad: binnen });
    };
    el.addEventListener("dblclick", open);
    return () => el.removeEventListener("dblclick", open);
    // Ook bij een ander blad: het zoomvak zet dan een nieuwe tekening neer.
  }, [elements, diagrams, diagramId, svg]);
  const bedienbaar = useSchakelingRun((s) => s.bedienbaar);
  const knoopVan = useSchakelingRun((s) => s.knoopVan);
  const meters = useSchakelingRun((s) => s.meters);
  const opstelling = useSchakelingRun((s) => s.opstelling);
  // De laag waarin React de weergaven tekent (een portal in de <svg>), en waar elke weergave staat.
  const [laag, setLaag] = useState(/** @type {SVGGElement|null} */ (null));
  const [plekken, setPlekken] = useState(/** @type {any[]} */ ([]));
  // De laag: één keer per tekening of run opbouwen…
  useLayoutEffect(() => {
    const wortel = doos.current?.querySelector("svg");
    if (!wortel) return;
    wisTekens(wortel);
    // Wat een eerdere ronde aan de tekening zelf kleurde, weer zoals het was.
    for (const n of wortel.querySelectorAll("[data-sim-vul]")) {
      /** @type {SVGElement} */ (n).style.fill = "";
      /** @type {SVGElement} */ (n).style.fillOpacity = "";
      n.removeAttribute("data-sim-vul");
    }
    // De maat van de tekening regelt het ZoomVak (zoomen en verschuiven zoals het canvas).
    // Een meter op een knoop aan de rand steekt buiten de tekening uit: die hoort niet afgesneden te worden.
    /** @type {SVGElement} */ (wortel).style.overflow = "visible";
    // Een led is de weergave die op het symbool zelf werkt: het symbool kleurt mee.
    for (const z of zichtbaar) {
      const g = groepVan(wortel, z.id);
      if (!g) continue;
      const kleur = kleurVan(elements[z.id]?.data?.waarde);
      // De led kleurt zelf: de gevulde vlakken van zijn symbool (de driehoek)…
      for (const vlak of g.querySelectorAll("path, polygon, circle, rect")) {
        if (vlak.closest(".dc-buitenlabel") || getComputedStyle(vlak).fill === "none") continue;
        vlak.setAttribute("data-sim-vul", z.id);
        /** @type {SVGElement} */ (vlak).style.fill = kleur;
      }
      // …met een gloed erachter.
      const b = omvangVan(g);
      const c = maakTeken("circle", { "data-licht-van": z.id, cx: b.x + b.width / 2, cy: b.y + b.height / 2, r: Math.max(b.width, b.height) * 0.6, fill: kleur, "pointer-events": "none" });
      c.classList.add("sim-licht");
      c.style.filter = "blur(3px)";
      c.style.opacity = "0";
      g.insertBefore(c, g.firstChild);
    }
    // Meten: elke draad, elk pootje en elk net is een plek om op te prikken.
    for (const lijn of wortel.querySelectorAll("path.dc-lijn[data-connector-id]")) {
      const id = lijn.getAttribute("data-connector-id") || "";
      if (!knoopVan[id]) continue;
      const raak = maakTeken("path", { "data-prik": id, d: lijn.getAttribute("d") || "", fill: "none", stroke: "transparent", "stroke-width": 9 });
      raak.style.cursor = "crosshair";
      raak.appendChild(maakTeken("title", {}, "Klik om hier de spanning te meten"));
      raak.addEventListener("click", () => prik(id));
      lijn.parentNode?.appendChild(raak);
    }
    for (const g of wortel.querySelectorAll('g.dc-voorkomen[data-element-type="pootje"], g.dc-voorkomen[data-element-type="net"], g.dc-voorkomen[data-element-type="voeding"], g.dc-voorkomen[data-element-type="aarde"]')) {
      const id = g.getAttribute("data-element-id") || "";
      if (!knoopVan[id]) continue;
      const b = omvangVan(/** @type {SVGGElement} */ (g));
      const raak = maakTeken("rect", { "data-prik": id, x: b.x - 3, y: b.y - 3, width: b.width + 6, height: b.height + 6, fill: "transparent" });
      raak.style.cursor = "crosshair";
      raak.appendChild(maakTeken("title", {}, "Klik om hier de spanning te meten"));
      raak.addEventListener("click", () => prik(id));
      g.appendChild(raak);
    }
    // De laag met weergaven, bovenop alles (geen `sim-teken`: wisTekens laat haar staan).
    let l = /** @type {SVGGElement|null} */ (wortel.querySelector(":scope > g.sim-weergaven"));
    if (!l) {
      l = /** @type {SVGGElement} */ (document.createElementNS("http://www.w3.org/2000/svg", "g"));
      l.setAttribute("class", "sim-weergaven");
      // Na een klik op een weergave krijgt de laag de focus; zonder dit tekent Chrome er een rand om.
      l.style.outline = "none";
      wortel.appendChild(l);
    }
    // Waar elke weergave staat: midden op het onderdeel, of naast het punt waarop een meter prikt.
    const lijst = [];
    for (const b of bedienbaar) {
      if (b.soort === "jack") {
        // Het plugje staat bij de pen van de tip; een dubbele jack heeft er zo twee naast elkaar.
        const pen = penVan(elements, b);
        const gj = (pen && groepVan(wortel, pen)) || groepVan(wortel, b.element ?? b.id);
        if (!gj) continue;
        const oj = omvangVan(gj);
        const [xj, yj] = naarWortel(wortel, gj, oj.x + oj.width / 2, oj.y + oj.height / 2);
        lijst.push({ sleutel: b.id, wat: "jack", id: b.id, x: xj, y: yj });
        continue;
      }
      // Het element van de regel: bij een jumper met drie pootjes zijn er twee regels (`<id>#12` en
      // `<id>#23`) op één element. De weergave volgt de soort van de regel en niet het elementtype:
      // een jumper is in een geïmporteerd schema een stekker, maar je bedient hem als schakelaar.
      const eid = b.element ?? b.id;
      const g = groepVan(wortel, eid);
      // Een draaiknop tekent het scherm zelf (EncoderKnop); zijn drukas (`vasthouden`) is standaard een drukknop.
      const eigen = opstelling?.koppelingen?.some((k) => k.onderdeel === b.id);
      const weergave = b.soort === "encoder" ? /** @type {any} */ ({ soort: "encoder" }) : b.vasthouden && !eigen ? /** @type {any} */ ({ ...drukknop(), label: "" }) : elements[eid] ? weergaveVoor({ ...elements[eid], id: b.id }, opstelling) ?? weergaveVoor({ ...elements[eid], id: b.id, elementType: b.soort }, opstelling) : null;
      if (!g || !weergave) continue;
      const o = omvangVan(g);
      const [x, y0] = naarWortel(wortel, g, o.x + o.width / 2, o.y + o.height / 2);
      // Twee regels op één element staan onder elkaar, zodat ze niet over elkaar vallen.
      const samen = bedienbaar.filter((r) => (r.element ?? r.id) === eid && r.soort !== "jack");
      const y = y0 + (samen.indexOf(b) - (samen.length - 1) / 2) * 7.5 * WEERGAVE_SCHAAL;
      lijst.push({ sleutel: b.id, wat: "bedien", id: b.id, x, y, weergave: { ...weergave, label: "", maat: weergave.maat ?? "small" } });
    }
    for (const m of meters) {
      const lijn = /** @type {SVGPathElement|null} */ (wortel.querySelector(`path.dc-lijn[data-connector-id="${CSS.escape(m.plek)}"]`));
      const g = lijn ? null : groepVan(wortel, m.plek);
      let x, y;
      if (lijn) {
        const p = lijn.getPointAtLength(lijn.getTotalLength() / 2);
        [x, y] = naarWortel(wortel, lijn, p.x, p.y);
      } else if (g) {
        const o = omvangVan(g);
        [x, y] = naarWortel(wortel, g, o.x + o.width / 2, o.y + o.height / 2);
      } else continue;
      lijst.push({ sleutel: `meter:${m.knoop}`, wat: "meter", knoop: m.knoop, plek: m.plek, grootte: m.grootte, x, y, weergave: { ...standaardMeter(), stijl: m.stijl ?? "digitaal", kleur: m.kleur } });
    }
    setLaag(l);
    setPlekken(lijst);
  }, [svg, zichtbaar, bedienbaar, knoopVan, meters, opstelling, elements]);
  // …en per tijdstap alleen de sterkte bijwerken.
  useLayoutEffect(() => {
    const wortel = doos.current?.querySelector("svg");
    if (!wortel) return;
    const i = uitkomst ? indexOpTijd(uitkomst.tijd, t) : 0;
    for (const c of wortel.querySelectorAll(".sim-licht")) {
      const w = sterkte[c.getAttribute("data-licht-van") || ""]?.[i] ?? 0;
      /** @type {SVGElement} */ (c).style.opacity = String(Math.round(w * 60) / 100);
      c.setAttribute("data-sterkte", w.toFixed(2));
    }
    // De led zelf: uit is hij dof, aan heeft hij zijn volle kleur.
    for (const vlak of wortel.querySelectorAll("[data-sim-vul]")) {
      const w = sterkte[vlak.getAttribute("data-sim-vul") || ""]?.[i] ?? 0;
      /** @type {SVGElement} */ (vlak).style.fillOpacity = String(0.18 + 0.82 * w);
    }
  }, [svg, zichtbaar, sterkte, uitkomst, t]);
  if (!svg) return <p style={{ ...zacht, padding: 16 }}>Kies een schema in de zijbalk.</p>;
  return (
    <>
      <ZoomVak html={svg} sleutel={diagramId} binnenRef={doos} testId="simulatie-schakeling-schema" />
      {laag && laag.isConnected && createPortal(<SchemaWeergaven plekken={plekken} />, laag)}
    </>
  );
}

/**
 * De weergaven over het schema (in de laag `g.sim-weergaven`): een knop of schakelaar die je
 * bedient, een meter die de spanning op dit tijdstip toont.
 */
function SchemaWeergaven({ plekken }) {
  const { elements } = useSchakeling();
  const doorBron = useDoorBron(elements);
  const bedienbaar = useSchakelingRun((s) => s.bedienbaar);
  const uitkomst = useSchakelingRun((s) => s.uitkomst);
  const t = useSchakelingRun((s) => s.t);
  const i = uitkomst ? indexOpTijd(uitkomst.tijd, t) : 0;
  // De schaal van een analoge meter: rond alles wat hij in deze run te zien krijgt.
  const schalen = useMemo(() => {
    /** @type {Record<string, {min: number, max: number}>} */
    const uit = {};
    for (const p of plekken) {
      if (p.wat !== "meter") continue;
      const s = meterSchaal((uitkomst && spanningVan(uitkomst, p.knoop)) || []);
      // Een VU-meter begint bij 0; een sinus die de hele zwaai vult komt op 0,35 keer die zwaai.
      uit[p.knoop] = p.weergave.stijl === "vu" ? { min: 0, max: meterSchaal([0, (s.max - s.min) / 2]).max } : s;
    }
    return uit;
  }, [plekken, uitkomst]);
  const K = WEERGAVE_SCHAAL;
  return plekken.map((p) => {
    if (p.wat === "jack") {
      const b = bedienbaar.find((x) => x.id === p.id);
      if (!b) return null;
      const vast = doorBron.includes(b.id), erin = plugErin(b, doorBron);
      return (
        <g key={p.sleutel} data-bedien={p.id} data-plug={erin ? "ja" : "nee"} transform={`translate(${p.x} ${p.y}) scale(${K})`} style={{ cursor: vast ? "default" : "pointer" }} onClick={(e) => { e.stopPropagation(); if (!vast) bedien(b.id, { plug: !erin }); }}>
          <title>{`${bedienNaam(elements, b)}: ${erin ? (vast ? "plug erin (door de bron op de tip)" : "plug erin (klik om hem eruit te halen)") : "geen plug (klik om er een in te steken)"}`}</title>
          <circle r="2.6" fill="var(--s-bg, #fff)" stroke="var(--s-fg, #1f2937)" strokeWidth="0.5" />
          {erin ? <circle r="1.5" fill={vast ? "#f97316" : "#22d3ee"} stroke="var(--s-fg, #1f2937)" strokeWidth="0.3" /> : <circle r="0.9" fill="var(--s-fg, #1f2937)" opacity="0.35" />}
        </g>
      );
    }
    if (p.wat === "bedien") {
      const b = bedienbaar.find((x) => x.id === p.id);
      if (!b) return null;
      if (b.soort === "encoder") return <EncoderKnop key={p.sleutel} b={b} naam={bedienNaam(elements, b)} x={p.x} y={p.y} schaal={K} />;
      const potmeter = b.soort === "potmeter";
      const titel = potmeter ? `${bedienNaam(elements, b)}: ${Math.round((b.pos ?? 0.5) * 100)}% (slepen of het wieltje)` : `${bedienNaam(elements, b)}: ${b.dicht ? "dicht" : "open"} (klik om om te zetten)`;
      return (
        <g key={p.sleutel} data-bedien={p.id} transform={`translate(${p.x} ${p.y}) scale(${K})`}>
          <title>{titel}</title>
          <Weergave weergave={p.weergave} x={0} y={0} waarde={potmeter ? b.pos ?? 0.5 : !!b.dicht} opWijzig={(v) => bedien(b.id, potmeter ? { pos: Number(v) } : { dicht: !!v })} tekstKleur="var(--s-fg, #1f2937)" />
        </g>
      );
    }
    const vu = p.weergave.stijl === "vu";
    const v = !uitkomst ? null : vu ? effectieveWaarde(uitkomst.tijd, spanningVan(uitkomst, p.knoop), i) : spanningVan(uitkomst, p.knoop)?.[i];
    const analoog = vu || p.weergave.stijl === "analoog";
    const weergave = analoog ? { ...p.weergave, ...schalen[p.knoop], ...(vu ? { stijl: "analoog", eenheid: "V~" } : {}) } : p.weergave;
    const volgende = vu ? "digitaal" : analoog ? "vu" : "analoog";
    const M = METER_MATEN[p.grootte] ?? METER_SCHAAL;
    return (
      <g key={p.sleutel} data-meter={p.knoop} data-meterstijl={p.weergave.stijl} data-volt={v == null ? "" : v.toFixed(3)} transform={`translate(${p.x} ${p.y}) scale(${M})`}>
        {/* De stip ligt op de draad: een klik daar haalt de meter weg (de prikplek eronder). */}
        <circle cx={0} cy={0} r={4 / M} fill={p.weergave.kleur} stroke="#fff" strokeWidth={1 / M} pointerEvents="none" />
        {/* Het kruisje boven de stip haalt de meter weg. */}
        <g data-meter-weg={p.knoop} style={{ cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); prik(p.plek); }}>
          <title>Meter weghalen</title>
          <circle cx={0} cy={-3.2} r={1.3} fill="var(--s-bg, #fff)" stroke="var(--s-fg-muted, #64748b)" strokeWidth={0.2} />
          <path d="M -0.6 -3.8 L 0.6 -2.6 M 0.6 -3.8 L -0.6 -2.6" stroke="var(--s-fg, #1f2937)" strokeWidth={0.3} strokeLinecap="round" />
        </g>
        {/* Een klik op de meter zelf wisselt tussen digitaal en analoog. */}
        <g style={{ cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); zetMeterStijl(p.knoop, volgende); }}>
          <title>{`${vu ? "VU: de effectieve waarde van het wisselende deel over 300 ms. " : ""}Klik: ${volgende === "vu" ? "VU-meter" : volgende}`}</title>
          <MeterGlyph weergave={weergave} x={1.6} y={analoog ? -6.5 : -2.6} waarde={v ?? null} links tekstKleur="var(--s-fg, #1f2937)" />
        </g>
      </g>
    );
  });
}

/**
 * De luidsprekerkast bij het beluisteren (Mark 25-12): geen, een gitaarkast, of je eigen impulsrespons.
 * Alleen voor het oor; zie luisterKast.js.
 */
function KastKeuze() {
  const soort = useSchakelingRun((s) => s.kast);
  const k = useKast();
  const kies = useRef(/** @type {HTMLInputElement|null} */ (null));
  useEffect(() => haalKastTerug(), []);
  const tekst = k.fout || k.naam || "nog geen bestand gekozen";
  return (
    <>
      <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }} title="Een luidsprekerkast tussen de schakeling en je oren: zonder kast klinkt de spanning op de luidsprekerklemmen schel en dun. Alleen voor het oor: de meters, de scoop en de opname veranderen niet.">
        <span style={{ minWidth: 52 }}>Kast</span>
        <select data-testid="simulatie-kast" style={{ ...veld, flex: 1 }} value={soort} onChange={(e) => { zet({ kast: e.target.value }); liveMotor?.kast?.(e.target.value); e.target.blur(); }}>
          <option value="geen">geen</option>
          <option value="kast">gitaarkast (1 × 12 inch)</option>
          <option value="eigen">eigen impulsrespons</option>
        </select>
      </label>
      {soort === "eigen" && (
        <div style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
          <input ref={kies} type="file" accept="audio/*,.wav,.mp3,.flac,.ogg" style={{ display: "none" }} data-testid="simulatie-kast-bestand" onChange={async (e) => { const b = e.target.files?.[0]; e.target.value = ""; if (b) kiesKast(b.name, await b.arrayBuffer()); }} />
          <button type="button" data-testid="simulatie-kast-kies" onClick={() => kies.current?.click()} style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: "pointer" }}>Kies bestand…</button>
          <span data-testid="simulatie-kast-naam" style={{ opacity: k.fout ? 1 : 0.7, color: k.fout ? "var(--danger, #dc2626)" : "inherit", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={tekst}>{tekst}</span>
        </div>
      )}
    </>
  );
}

/**
 * De schema's waaruit je kiest: die met een led eerst (daar is iets te zien), de binnenkant van een blok
 * achteraan (die hoort bij zijn blokschema en rekent los daarvan zonder zijn voeding), verder op naam.
 * @returns {{id: string, naam: string, led: boolean, binnen: boolean}[]}
 */
export function schemaKeuzes(elements, diagrams) {
  const binnen = new Set(Object.values(elements || {}).filter((e) => e?.elementType === "subschakeling" && typeof e.data?.gedragDiagramId === "string").map((e) => e.data.gedragDiagramId));
  const metLed = (d) => (d.nodes || []).some((n) => elements?.[n.elementId]?.elementType === "led");
  return Object.values(diagrams || {})
    .map((d) => ({ id: d.id, naam: d.naam || d.id, led: metLed(d), binnen: binnen.has(d.id) }))
    .sort((a, b) => Number(a.binnen) - Number(b.binnen) || Number(b.led) - Number(a.led) || a.naam.localeCompare(b.naam, "nl"));
}

/** Een deel als procent: "4%", en onder de 1% met een cijfer achter de komma ("0,3%"). */
export const procent = (/** @type {number} */ deel) => { const p = deel * 100; return `${p >= 1 ? Math.round(p) : p >= 0.05 ? p.toFixed(1).replace(".", ",") : "minder dan 0,1"}%`; };

/** Compressie bij het beluisteren aan of uit (Mark 25-12); zie gelijkmaker.js. */
function CompressieKeuze() {
  const aan = useSchakelingRun((s) => s.compressie);
  return (
    <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px", cursor: "pointer" }} title="Compressie: elk signaal komt even hard uit de luidspreker, zwak of sterk. Zo beoordeel je de aard van het geluid en niet het volume. Alleen voor het oor: de meters, de scoop en de opname veranderen niet.">
      <input type="checkbox" data-testid="simulatie-compressie" checked={aan} onChange={(e) => { zet({ compressie: e.target.checked }); liveMotor?.compressie?.(e.target.checked); }} />
      Compressie
    </label>
  );
}

/** Afspelen, de schuif en de klok: het enige deel van het hoofdvlak dat met de tijd meeloopt. */
function Bediening() {
  const metGeluid = useSchakelingRun((s) => !!s.live?.geluid);
  const { status, speelt, snelheid, t, duur, eind } = useSchakelingRun(
    useShallow((s) => ({ status: s.status, speelt: s.speelt, snelheid: s.snelheid, t: s.t, duur: s.duur, eind: s.uitkomst?.tijd?.[s.uitkomst.tijd.length - 1] ?? s.duur }))
  );
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderBottom: "1px solid var(--s-border, #e2e8f0)", flexWrap: "wrap" }}>
      <button type="button" data-testid="simulatie-schakeling-speel" style={knop} disabled={status !== "klaar"} onClick={() => zet({ speelt: !speelt })}>
        {speelt ? "Pauze" : "Speel af"}
      </button>
      <input
        data-testid="simulatie-schakeling-tijd"
        type="range"
        min="0"
        max={eind}
        step={eind / 600 || 0.001}
        value={Math.min(t, eind)}
        disabled={status !== "klaar"}
        onChange={(e) => zet({ t: Number(e.target.value), speelt: false })}
        style={{ flex: 1, minWidth: 160 }}
      />
      <span style={{ ...zacht, minWidth: 96, textAlign: "right", fontVariantNumeric: "tabular-nums" }} data-testid="simulatie-schakeling-klok">
        {t.toFixed(2)} / {(eind ?? duur).toFixed(2)} s
      </span>
      <select style={veld} title={metGeluid ? "Met geluid loopt de simulatie op de audioklok: altijd 1×" : "Afspeelsnelheid"} disabled={metGeluid} value={metGeluid ? 1 : snelheid} onChange={(e) => zet({ snelheid: Number(e.target.value) })}>
        {SNELHEDEN.map((x) => (
          <option key={x} value={x}>
            {x}×
          </option>
        ))}
      </select>
    </div>
  );
}

/** Wat er gebeurt of gebeurd is, in één regel. */
function Status() {
  const run = useSchakelingRun(useShallow((s) => ({ status: s.status, fout: s.fout, onderdelen: s.onderdelen, rekentijd: s.rekentijd, punten: s.punten, leds: s.zichtbaar.length, vanaf: s.vanaf, stuk: s.stuk, snelheid: s.snelheid, live: s.live, tot: s.live ? s.gerekendTot : 0 })));
  // Doorlopend: hoe het rekenen van een stuk zich verhoudt tot de klok.
  const door = run.stuk
    ? ` Loopt door in stukken van ${run.stuk.lengte.toFixed(2)} s (rekentijd ${(run.stuk.rekentijd * 1000).toFixed(0)} ms per stuk${run.stuk.rekentijd * run.snelheid > run.stuk.lengte ? "; dat houdt de klok niet bij, het beeld wacht af en toe" : ""}).`
    : "";
  return (
    <p style={{ ...zacht, margin: 0, padding: "4px 12px" }} data-testid="simulatie-schakeling-status">
      {run.status === "leeg" && "Kies een schema en druk op Simuleer."}
      {run.status === "rekent" && run.vanaf == null && "De schakeling wordt doorgerekend (de eerste keer laadt de simulator, dat duurt even)…"}
      {run.status === "rekent" && run.vanaf != null && `Bediend op ${run.vanaf.toFixed(2)} s: hij rekent verder vanaf daar…`}
      {run.status === "fout" && `Het rekenen lukte niet: ${run.fout}`}
      {run.status === "klaar" && run.live &&
        `${run.onderdelen} onderdelen, live op ${(run.live.fs / 1000).toFixed(0)} kHz (toestandsmodel${run.live.overbemonster > 1 ? `, ${run.live.overbemonster}× overbemonsterd` : ""})${run.live.geluid ? ", met geluid" : ""}.${run.live.nietGeconvergeerd ? ` ${run.live.nietGeconvergeerd} monsters zonder oplossing (rond een flank); daar is de beste tussenstand genomen.` : ""}${run.live.onderbroken ? ` Het geluid is ${run.live.onderbroken} keer onderbroken: de browser kreeg een blok te laat.` : ""}${run.tot >= MAX_DOORLOPEND ? " De grens van tien minuten is bereikt." : ""}`}
      {run.status === "klaar" && !run.live &&
        `${run.onderdelen} onderdelen doorgerekend in ${run.rekentijd.toFixed(1)} s (${run.punten} tijdstappen).${door}${run.leds ? "" : " Dit schema heeft geen led: er is niets dat oplicht; de spanningen staan rechts."}`}
    </p>
  );
}

/** De schaal van de scoop, met de stand uit de run van de schakeling. `nuT` en `nuV`: wat er nu per vakje in beeld staat. */
function Schaal({ live, nuT, nuV }) {
  const s = useSchakelingRun(useShallow((x) => ({ tijdDiv: x.tijdDiv, voltDiv: x.voltDiv, ac: x.ac, eigen: x.eigen })));
  // Bij Nauwkeurig is er een punt per rasterstap: fijner dan 50 ms per vakje valt er niets te zien.
  return <ScoopSchaal stand={s} zet={zet} tijden={live ? TIJD_DIV : TIJD_DIV.filter((x) => x > GOLF_TOT)} nuT={nuT} nuV={nuV} />;
}

/**
 * De golfvorm op de meters, stilstaand op de toon (Mark 17-12): een paar perioden, van elk monster. De
 * toon die de simulatie zelf op een knoop zet is bekend; een oscillator in het schema wordt gemeten op
 * de plek waar je naar luistert. Zonder toon (ruis, stilte) staan er de laatste 20 ms. Met een vaste tijd per
 * vakje is het scherm zo breed; zonder *Toon volgen* loopt het beeld dan vrij.
 */
function Golfvorm({ maat }) {
  const knoopNaam = useKnoopNaam();
  const s = useSchakelingRun(useShallow((x) => ({ volgen: x.volgen, tijdDiv: x.tijdDiv, voltDiv: x.voltDiv, ac: x.ac, eigen: x.eigen, scoop: x.scoop, meters: x.meters, perioden: x.perioden, invoer: x.invoer, noot: x.noot, luister: luisterNaam(x), fs: x.live?.fs || 48000, run: x.opname?.gestart, klaar: x.status === "klaar" })));
  const bekend = s.invoer && s.invoer.vorm !== "ruis" && s.invoer.vorm !== "fragment" && s.meters.some((m) => m.knoop === s.invoer.knoop) ? s.invoer.f : null;
  // Waar de fase en de meting vandaan komen: de toon zelf als daar een meter op zit, anders wat je hoort.
  const bron = bekend ? `v(${s.invoer.knoop.toLowerCase()})` : s.luister;
  const x = bron ? s.scoop?.[bron] : null;
  const vasteBreedte = s.tijdDiv ? s.tijdDiv * VAKKEN_T * s.fs : 0;
  const toon = useMemo(() => (bron && s.volgen ? toonVan(x, s.fs, { bekend, verwacht: s.noot != null ? midiNaarHz(s.noot) : null }) : null), [x, s.fs, bekend, s.noot, bron, s.volgen]);
  const namen = s.meters.filter((m) => m.knoop !== "0").map((m) => `v(${m.knoop.toLowerCase()})`).join(" ");
  // De gemeten toon beweegt iets; de lengte hoeft pas mee als het een stap van een achtste octaaf is.
  const grof = toon ? 2 ** (Math.floor(Math.log2(toon.f) * 8) / 8) : null;
  useEffect(() => {
    if (!s.klaar) return undefined;
    liveMotor?.scoop?.(namen.split(" ").filter(Boolean), scoopLengte(grof, s.perioden, s.fs, vasteBreedte));
    return undefined;
  }, [namen, grof, s.perioden, vasteBreedte, s.fs, s.klaar, s.run]);
  useEffect(() => () => {
    liveMotor?.scoop?.([], 0);
    zet({ scoop: null });
  }, []);
  const venster = x?.length && toon ? vensterVan(x, s.fs, toon.f, s.perioden, vasteBreedte) : null;
  const reeksen = s.meters.map((m) => ({ sleutel: m.knoop, naam: knoopNaam(m.knoop), kleur: m.kleur, y: s.scoop?.[`v(${m.knoop.toLowerCase()})`] }));
  // Het tekenen zelf is gedeeld met de WASM-module (simulatie-weergaven/Scoop.jsx).
  return <GolfBeeld maat={maat} reeksen={reeksen} lengte={x?.length || 0} fs={s.fs} toon={toon} venster={venster} vasteBreedte={vasteBreedte} stand={s} />;
}

/**
 * De meters in de tijd, als een oscilloscoop: de lijnen bouwen op tot het gekozen tijdstip. Wat
 * daarna komt is een voorspelling: wie aan een knop draait, verandert haar. Ze blijft daarom weg,
 * tenzij het vinkje "Toon wat komt" aan staat; dan staat ze er licht en gestippeld achter.
 */
function Metergrafiek() {
  const { maat, vak, greep } = useGrafiekMaat();
  const { B, H, R, O } = maat;
  const stimuli = useSchakelingRun((s) => s.stimuli);
  const meters = useSchakelingRun((s) => s.meters);
  const uitkomst = useSchakelingRun((s) => s.uitkomst);
  const t = useSchakelingRun((s) => s.t);
  const duur = useSchakelingRun((s) => s.duur);
  const { tijdDiv, voltDiv, ac, eigen } = useSchakelingRun(useShallow((s) => ({ tijdDiv: s.tijdDiv, voltDiv: s.voltDiv, ac: s.ac, eigen: s.eigen })));
  const venster = tijdDiv > GOLF_TOT ? tijdDiv * VAKKEN_T : duur;
  const knoopNaam = useKnoopNaam();
  const [vooruitAan, setVooruit] = useState(false);
  // De live motor rekent niet vooruit: er is niets dat komt.
  const live = useSchakelingRun((s) => !!s.live);
  const volgen = useSchakelingRun((s) => s.volgen);
  const perioden = useSchakelingRun((s) => s.perioden);
  const referentie = useSchakelingRun((s) => s.referentie?.uitkomst || null);
  const vooruit = vooruitAan && !live;
  const knipId = useId();
  // De schaal volgt alles wat er tot nu toe gemeten is (zo verspringt ze niet bij het schuiven).
  const schaal = useMemo(() => {
    if (!uitkomst || !meters.length) return null;
    const reeksen = meters.map((m) => ({ ...m, v: spanningVan(uitkomst, m.knoop) })).filter((m) => m.v);
    if (!reeksen.length) return null;
    let min = Infinity, max = -Infinity;
    // De nagerekende run (ngspice) telt mee in de schaal, zodat zijn lijn niet buiten beeld valt.
    for (const r of reeksen) {
      r.ref = referentie ? spanningVan(referentie, r.knoop) : null;
      // Per signaal, voor wie elk signaal zijn eigen schaal geeft.
      let lo = Infinity, hi = -Infinity;
      for (const x of r.v) { if (x < lo) lo = x; if (x > hi) hi = x; }
      for (const x of r.ref || []) { if (x < lo) lo = x; if (x > hi) hi = x; }
      r.lo = lo;
      r.hi = hi;
      if (lo < min) min = lo;
      if (hi > max) max = hi;
    }
    if (max - min < 1e-6) { min -= 0.5; max += 0.5; }
    return { min, max, reeksen };
  }, [meters, uitkomst, referentie]);
  // Het venster schuift mee: de aanwijzer staat rechts (met ruimte voor wat komt als dat aan staat).
  let lijnen = null;
  if (schaal && uitkomst) {
    let { min, max } = schaal;
    const eind = uitkomst.tijd[uitkomst.tijd.length - 1] || 1;
    const stap = uitkomst.tijd[1] - uitkomst.tijd[0] || eind;
    const begin = Math.max(0, Math.min(t, eind) - (vooruit ? 0.75 : 0.95) * venster);
    const X = (x) => 44 + ((x - begin) / venster) * (R - 44);
    const i0 = Math.max(0, Math.floor(begin / stap)), i1 = Math.min(uitkomst.tijd.length - 1, Math.ceil((begin + venster) / stap));
    // AC: het gemiddelde van wat er in beeld staat gaat eraf (de voorspelling telt niet mee).
    const iNu = Math.min(i1, Math.floor(Math.min(t, eind) / stap));
    const nullen = schaal.reeksen.map((r) => (ac ? gemiddelde(r.v, i0, iNu) : 0));
    if (voltDiv && !eigen) { max = (voltDiv * VAKKEN_V) / 2; min = -max; }
    else if (ac) {
      min = Infinity; max = -Infinity;
      schaal.reeksen.forEach((r, k) => { for (let i = i0; i <= iNu; i++) { const w = r.v[i] - nullen[k]; if (w < min) min = w; if (w > max) max = w; } });
      if (!(max - min > 1e-6)) { min = -0.5; max = 0.5; }
    }
    lijnen = {
      min, max, eind, begin, X,
      reeksen: schaal.reeksen.map((r, k) => {
        const nul = nullen[k];
        // Eigen schaal: de zwaai van dit signaal over de hele run, of met AC die van wat er in beeld staat.
        let bereik = { min, max };
        if (eigen) {
          let lo = r.lo, hi = r.hi;
          if (ac) { lo = Infinity; hi = -Infinity; for (let i = i0; i <= iNu; i++) { const w = r.v[i] - nul; if (w < lo) lo = w; if (w > hi) hi = w; } }
          bereik = eigenBereik(lo, hi);
        }
        const Y = (v) => 8 + (1 - (v - bereik.min) / (bereik.max - bereik.min)) * (O - 8);
        let punten = "";
        for (let i = i0; i <= i1; i++) punten += `${X(uitkomst.tijd[i]).toFixed(1)},${Y(r.v[i] - nul).toFixed(1)} `;
        let refPunten = "";
        if (r.ref && referentie) for (let i = i0; i <= Math.min(i1, r.ref.length - 1); i++) refPunten += `${X(referentie.tijd[i]).toFixed(1)},${Y(r.ref[i] - nul).toFixed(1)} `;
        return { ...r, punten, refPunten, sleutel: r.knoop, naam: knoopNaam(r.knoop), min: bereik.min, max: bereik.max };
      }),
    };
  }
  if (!meters.length) return null;
  // Kort per vakje of stilstaand op de toon: elk monster. Anders het verloop, een punt per rasterstap.
  const golf = live && golfAan({ tijdDiv, volgen });
  const nu = lijnen ? lijnen.X(Math.min(t, lijnen.eind)) : 0;
  return (
    <div ref={vak} data-testid="simulatie-schakeling-grafiek" style={{ flexShrink: 0, padding: "0 12px 8px" }}>
      <ScoopGreep greep={greep} />
      {lijnen && !live && (
        <label style={{ ...zacht, display: "flex", alignItems: "center", gap: 4, justifyContent: "flex-end" }} title="Toont licht en gestippeld wat er komt als niemand iets bedient">
          <input type="checkbox" data-testid="simulatie-schakeling-vooruit" checked={vooruitAan} onChange={(e) => setVooruit(e.target.checked)} />
          Toon wat komt
        </label>
      )}
      {lijnen && !live && (
        <div style={{ ...zacht, display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <Schaal live={false} nuT={venster / VAKKEN_T} nuV={(lijnen.max - lijnen.min) / VAKKEN_V} />
        </div>
      )}
      {live && (
        <div style={{ ...zacht, display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <Schaal live nuT={golf ? 0.002 : venster / VAKKEN_T} nuV={lijnen ? (lijnen.max - lijnen.min) / VAKKEN_V : 0} />
          <ScoopVolgen stand={{ volgen, perioden, tijdDiv }} zet={zet} />
        </div>
      )}
      {golf ? (
        <Golfvorm maat={maat} />
      ) : lijnen ? (
        <>
        <svg viewBox={`0 0 ${B} ${H}`} style={{ width: "100%", height: maat.hoogte, display: "block" }} role="img" aria-label="De gemeten spanningen in de tijd">
          <line x1="44" y1="8" x2="44" y2={O} stroke="var(--s-border, #cbd5e1)" />
          <line x1="44" y1={O} x2={R} y2={O} stroke="var(--s-border, #cbd5e1)" />
          {!eigen && <text x="40" y="12" fontSize="9" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{lijnen.max.toFixed(1)} V</text>}
          {!eigen && <text x="40" y={O + 2} fontSize="9" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{lijnen.min.toFixed(1)} V</text>}
          <defs>
            <clipPath id={`${knipId}-was`}><rect data-grafiek-tot={Math.min(t, lijnen.eind).toFixed(3)} x="44" y="7" width={Math.max(0, nu - 44)} height={O - 6} /></clipPath>
            <clipPath id={`${knipId}-komt`}><rect x={nu} y="7" width={Math.max(0, R - nu)} height={O - 6} /></clipPath>
          </defs>
          <Vakjes maat={maat} tijd={tijdDiv > GOLF_TOT} volt={!!voltDiv && !eigen} />
          {vooruit && lijnen.reeksen.map((r) => (
            <polyline key={r.knoop} data-voorspelling-van={r.knoop} points={r.punten} fill="none" stroke={r.kleur} strokeWidth="1" strokeDasharray="3 3" opacity="0.45" clipPath={`url(#${knipId}-komt)`} />
          ))}
          {lijnen.reeksen.map((r) => (
            <polyline key={r.knoop} data-lijn-van={r.knoop} points={r.punten} fill="none" stroke={r.kleur} strokeWidth="1.5" clipPath={`url(#${knipId}-was)`} />
          ))}
          {/* De nagerekende run van ngspice: donker en gestippeld, over de live lijn heen. */}
          {lijnen.reeksen.filter((r) => r.refPunten).map((r) => (
            <polyline key={`ref-${r.knoop}`} data-referentie-van={r.knoop} points={r.refPunten} fill="none" stroke="var(--s-fg, #1f2937)" strokeWidth="0.8" strokeDasharray="2 2" clipPath={`url(#${knipId}-was)`}>
              <title>ngspice (nagerekend)</title>
            </polyline>
          ))}
          <text x="44" y={H - 1} fontSize="8" fill="var(--s-fg-muted, #64748b)">{lijnen.begin.toFixed(1)} s</text>
          <text x={R} y={H - 1} fontSize="8" textAnchor="end" fill="var(--s-fg-muted, #64748b)">{(lijnen.begin + venster).toFixed(1)} s</text>
          {stimuli.filter((x) => x.t >= lijnen.begin && x.t <= lijnen.begin + venster).map((x, i) => (
            <line key={i} data-stimulus={x.t.toFixed(3)} x1={lijnen.X(x.t)} x2={lijnen.X(x.t)} y1="4" y2={H - 4} stroke="#f59e0b" strokeWidth="1">
              <title>{`${x.t.toFixed(2)} s: ${x.naam} ${stimulusTekst(x.stand)}`}</title>
            </line>
          ))}
          <line x1={nu} x2={nu} y1="8" y2={O} stroke="var(--s-fg, #1f2937)" strokeDasharray="2 2" />
        </svg>
        {eigen && <EigenSchalen reeksen={lijnen.reeksen} />}
        </>
      ) : (
        <p style={{ ...zacht, margin: 0 }}>De meters tonen hun lijn na het simuleren.</p>
      )}
    </div>
  );
}

/** Het schermtoetsenbord onder het schema, met de noot die klinkt en wat er naar het schema gaat. */
function Klavier() {
  const s = useSchakelingRun(useShallow((x) => ({ los: x.klavierLos, aan: klavierAan(x), noot: x.noot, mod: !!(x.poorten?.mod || x.poorten?.cutoff), modwiel: x.modwiel, cv: !!x.poorten?.cv, poort: naarPoort(x), ijking: x.ijking, geijkt: x.geijkt, loopt: !!x.live && x.status === "klaar" })));
  if (!s.aan) return null;
  let tekst = "Speel met de muis of de letters; + en − voor een octaaf.";
  if (!s.loopt) tekst = "Druk eerst op Simuleer.";
  else if (s.noot != null) tekst = `${nootNaam(s.noot)}${s.cv ? ` · CV ${cvVanNoot(s.noot).toFixed(3).replace(".", ",")} V` : s.poort ? "" : ` · ${midiNaarHz(s.noot).toFixed(1).replace(".", ",")} Hz`}`;
  const balk = <KlavierBalk noot={s.noot} speel={speelNoot} tekst={tekst} modwiel={s.mod ? s.modwiel : null} zetModwiel={zetModwiel} extra={s.los ? null : <button type="button" data-testid="simulatie-klavier-los" style={losKnop} title="Zet het klavier in een los venster dat je neerzet waar je wilt" onClick={() => zet({ klavierLos: true })}>Los</button>} />;
  if (!s.los) return balk;
  return (
    <ZweefVenster sleutel="klavier" testid="zweef-klavier" titel="Klavier" begin={{ x: 360, y: 640, b: 720, h: 150 }} minB={360} minH={110} sluit={() => zet({ klavierLos: false })}>
      {balk}
    </ZweefVenster>
  );
}

/** De panelen die bij het gekozen schema horen (paneelBron.js), het beste eerst. */
function usePanelen(diagramId) {
  const { elements, diagrams } = useSchakeling();
  const usePaneelStore = getProfieltype(PANEEL_PROFIEL)?.useStore;
  const paneelElements = usePaneelStore ? usePaneelStore((s) => s.elements) : null;
  const paneelDiagrams = usePaneelStore ? usePaneelStore((s) => s.diagrams) : null;
  return useMemo(
    () => (diagramId && diagrams?.[diagramId] ? panelenBij(elements, spiceBereik({ elements, diagrams }, diagramId).onderdelen, paneelElements ? { elements: paneelElements, diagrams: paneelDiagrams || {} } : null) : []),
    [elements, diagrams, diagramId, paneelElements, paneelDiagrams]
  );
}

/** Een control die je traploos zet; de rest is aan of uit. */
const isRegelaar = (c) => c.soort === "knob" || c.soort === "slider";

/** Controls die alleen iets laten zien. */
const TONEND = new Set(["led", "display", "meter"]);

/** Wat de leds, displays en meters van een paneel op dit tijdstip laten zien. */
function tonendeStanden({ paneel, controls }, s) {
  const uit = {};
  for (const [id, onderdeel] of Object.entries(controls)) {
    const soort = paneel.controls[id].soort;
    if (!TONEND.has(soort) || !s.uitkomst) continue;
    const i = indexOpTijd(s.uitkomst.tijd, s.t);
    uit[id] = soort === "led" ? s.sterkte[onderdeel]?.[i] ?? 0 : spanningVan(s.uitkomst, s.knoopVan[onderdeel])?.[i] ?? null;
  }
  return uit;
}

/**
 * Het paneel onder (of in plaats van) het schema: de speler ziet attack en cutoff, niet P1 en P7
 * (notitie "Speel en verander patch"). Draaien op het paneel is draaien aan het onderdeel.
 */
function Paneel({ gevonden, panelen, diagramId, alleen, los = false }) {
  const { bedienbaar, poortAan, front: frontId, knoopVan, patch } = useSchakelingRun(useShallow((s) => ({ patch: s.patch, bedienbaar: s.bedienbaar, poortAan: s.poortAan, front: s.front, knoopVan: s.knoopVan })));
  const { paneel, controls, poorten, gemeten, staat } = gevonden;
  const tonend = useSchakelingRun(useShallow((s) => tonendeStanden(gevonden, s)));
  const front = paneel.fronts.find((f) => f.id === frontId) || paneel.fronts[0];
  // Wie speelt wil de uitgang horen: daar komt een meter als er nog geen enkele staat (de eerste
  // meter is ook waar je naar luistert). Eén keer per schema: wie hem weghaalt, krijgt hem niet terug.
  const geprikt = useRef(/** @type {string|null} */ (null));
  const uitgang = useMemo(() => {
    const uit = Object.entries(paneel.poorten).filter(([s, p]) => p.richting === "uit" && poorten[s]);
    return poorten[(uit.find(([, p]) => p.signaal === "audio") || uit[0])?.[0]] || null;
  }, [paneel, poorten]);
  useEffect(() => {
    if (geprikt.current === diagramId || !uitgang || !knoopVan[uitgang]) return;
    geprikt.current = diagramId;
    if (!useSchakelingRun.getState().meters.length) prik(uitgang);
  }, [diagramId, knoopVan, uitgang]);
  const standen = { ...tonend };
  for (const [id, onderdeel] of Object.entries(controls)) {
    const b = bedienbaar.find((x) => x.id === onderdeel), c = paneel.controls[id];
    if (b) standen[id] = isRegelaar(c) ? paneelStand(c, b.pos ?? 0.5) : !!b.dicht;
  }
  // Een knop aan een schakelaar (of andersom) kan niet: dan is hij niet te bedienen.
  const gekoppeld = Object.fromEntries(Object.entries(controls).filter(([id, onderdeel]) => {
    const b = bedienbaar.find((x) => x.id === onderdeel), c = paneel.controls[id];
    return TONEND.has(c.soort) || (!!b && b.soort !== "encoder" && (b.soort === "potmeter") === isRegelaar(c));
  }));
  const alsOnderdeel = (id, stand) => /** @type {[string, {pos?: number, dicht?: boolean}]} */ ([controls[id], isRegelaar(paneel.controls[id]) ? { pos: paneelStand(paneel.controls[id], Number(stand)) } : { dicht: !!stand }]);
  const zetStand = (id, stand) => bedien(...alsOnderdeel(id, stand));
  // Kreeg een onderdeel na het maken van het paneel een functie, dan kan de naam van de knop mee.
  const schema = useSchakeling().elements;
  const nieuweNamen = useMemo(() => (gevonden.uitModel ? namenUitSchema(staat.elements, gevonden.id, schema) : { zet: {}, namen: [] }), [gevonden, staat, schema]);
  const vol = alleen || los;
  const inhoud = (
    <div style={{ padding: "6px 12px", borderTop: los ? "none" : "1px solid var(--s-border, #e2e8f0)", flex: vol ? "1 1 0" : "0 0 auto", minHeight: 0, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
        {panelen.length > 1 ? (
          <select data-testid="simulatie-paneel-keuze" aria-label="Paneel" style={veld} value={gevonden.id} onChange={(e) => { zet({ paneel: e.target.value, front: null }); e.target.blur(); }}>
            {panelen.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
          </select>
        ) : los ? null : (
          <span style={{ ...zacht, marginRight: 4 }}>Paneel {paneel.naam}</span>
        )}
        {paneel.fronts.map((f) => (
          <button key={f.id} type="button" data-testid={`simulatie-front-${f.naam.toLowerCase()}`} aria-pressed={f.id === front.id} style={f.id === front.id ? hoofdknop : knop} onClick={() => zet({ front: f.id })}>{f.naam}</button>
        ))}
        {nieuweNamen.namen.length > 0 && (
          <button
            type="button"
            data-testid="simulatie-paneel-namen"
            style={knop}
            title={`De onderdelen in het schema hebben intussen een functie: ${nieuweNamen.namen.map((n) => `${n.van} wordt ${n.naar}`).join(", ")}. Een naam die je zelf gaf blijft staan.`}
            onClick={() => getProfieltype(PANEEL_PROFIEL)?.useStore?.getState?.().patchElementen({ zet: nieuweNamen.zet, wis: [] })}
          >
            Namen uit het schema ({nieuweNamen.namen.length})
          </button>
        )}
        <span style={{ flex: 1 }} />
        <PatchBalk key={paneel.id} paneel={paneel} standen={standen} gekozen={patch} kies={(id) => zet({ patch: id })} zetStanden={(nieuw) => bedienMeer(Object.entries(nieuw).filter(([id]) => gekoppeld[id]).map(([id, w]) => alsOnderdeel(id, w)))} />
      </div>
      <FrontPaneel staat={staat} paneel={paneel} front={front} standen={standen} gekoppeld={gekoppeld} zet={zetStand} actief={Object.fromEntries(Object.entries(paneel.poorten).filter(([, p]) => p.signaal === "gate" && p.richting === "in").map(([s]) => [s, poortAan]))} gemeten={gemeten} stijl={vol ? { flex: "1 1 0", minHeight: 0 } : { maxHeight: front.poorten ? 300 : 190 }} />
    </div>
  );
  if (!los) return inhoud;
  return (
    <ZweefVenster sleutel="paneel" testid="zweef-paneel" titel={`Paneel ${paneel.naam}`} begin={{ x: 360, y: 380, b: 620, h: 400 }} minB={260} minH={180} sluit={() => zet({ beeld: "beide" })}>
      {inhoud}
    </ZweefVenster>
  );
}

const BEELDEN = [["schema", "Schema"], ["beide", "Beide"], ["paneel", "Paneel"], ["los", "Los"]];
const losKnop = { ...knop, padding: "1px 8px", fontSize: 11 };

/**
 * Een paneel maken uit het schema (plan "Profiel Paneel", stap 3): een module met een front en een
 * realisatie die al gekoppeld is, in de taal Paneel en in de map van het schema. Hoort er een vast
 * paneel uit de code bij (de stem), dan wordt dat het model. Eén keer per schema: daarna pas je het
 * paneel aan in Modelleren.
 * @returns {string|null} de realisatie, of null als er niets op een paneel te zetten is
 */
export function maakPaneel(diagramId) {
  const st = getProfieltype(PROFIEL)?.useStore?.getState?.();
  const paneelStore = getProfieltype(PANEEL_PROFIEL)?.useStore?.getState?.();
  if (!st?.diagrams?.[diagramId] || !paneelStore) return null;
  const naam = st.diagrams[diagramId].naam || "Paneel";
  const basis = `paneel_${diagramId.replace(/[^A-Za-z0-9]+/g, "_")}`;
  let prefix = basis;
  for (let n = 2; paneelStore.elements[`${prefix}_module`]; n++) prefix = `${basis}_${n}`;
  const m = paneelModelVoor(st.elements, spiceBereik(st, diagramId).onderdelen, { naam, prefix, profielId: PROFIEL });
  if (!m) return null;
  paneelStore.patchElementen({ zet: m.staat.elements, wis: [] });
  paneelStore.patchDiagrammen({ zet: m.staat.diagrams });
  // In de boom hangt alles onder de module; zij en de diagrammen komen in de map van het schema.
  const ms = useModellerenStore.getState();
  const map = ms.plaatsing?.[`${PROFIEL}::${diagramId}`];
  if (map) ms.plaatsPerMap({ [map]: [`el::${PANEEL_PROFIEL}::${m.moduleId}`, ...Object.keys(m.staat.diagrams).map((id) => `${PANEEL_PROFIEL}::${id}`)] });
  zet({ paneel: m.realisatieId, front: null, beeld: "beide" });
  return m.realisatieId;
}

/** De knop bij een schema dat nog geen paneel in het model heeft. */
function MaakPaneel({ diagramId, vast }) {
  const [niets, zetNiets] = useState(false);
  if (!getProfieltype(PANEEL_PROFIEL)?.useStore) return null;
  return (
    <>
      <button
        type="button"
        data-testid="simulatie-paneel-maken"
        style={knop}
        title={vast ? "Zet dit paneel als model in het project, in de taal Paneel. Daarna kun je het in Modelleren aanpassen." : "Maakt een paneel in de taal Paneel: een knop per potmeter, een schakelaar per schakelaar, een led per led en een poort per stekker, al gekoppeld aan dit schema. Daarna schuif je alles in Modelleren op zijn plek."}
        onClick={() => zetNiets(!maakPaneel(diagramId))}
      >
        {vast ? "Zet paneel in het model" : "Maak een paneel"}
      </button>
      {niets && <span style={zacht} data-testid="simulatie-paneel-niets">Op dit schema staat geen potmeter, schakelaar, led of stekker.</span>}
    </>
  );
}

/**
 * De bladen van wat er rekent: het gekozen diagram en de binnenkant van zijn subschakelingen,
 * diep (dezelfde wandeling als `spiceBereik`, maar dan de diagrammen in plaats van de onderdelen).
 * @returns {{id: string, naam: string}[]}
 */
export function bladenVan(elements, diagrams, diagramId) {
  const uit = [], gezien = new Set(), rij = [diagramId];
  while (rij.length) {
    const id = rij.shift();
    if (!id || gezien.has(id) || !diagrams?.[id]) continue;
    gezien.add(id);
    uit.push({ id, naam: diagrams[id].naam || id });
    for (const n of diagrams[id].nodes || []) {
      const e = elements?.[n.elementId];
      if (e?.elementType === "subschakeling" && typeof e.data?.gedragDiagramId === "string") rij.push(e.data.gedragDiagramId);
    }
  }
  return uit;
}

export function Main() {
  const diagramId = useSchakelingRun((s) => s.diagramId);
  const { elements, diagrams } = useSchakeling();
  const bladen = useMemo(() => (diagramId ? bladenVan(elements, diagrams, diagramId) : []), [elements, diagrams, diagramId]);
  const gekozenBlad = useSchakelingRun((s) => s.blad);
  const blad = bladen.some((b) => b.id === gekozenBlad) ? gekozenBlad : diagramId;
  const gekozen = useSchakelingRun((s) => s.beeld);
  const panelen = usePanelen(diagramId);
  const paneelId = useSchakelingRun((s) => s.paneel);
  const gevonden = panelen.find((p) => p.id === paneelId) || panelen[0] || null;
  const beeld = gevonden ? gekozen : "schema";
  useAfspelen();
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }} data-testid="simulatie-schakeling">
      <Bediening />
      <Status />
      <BewaarRun />
      {(gevonden || diagramId) && (
        <div style={{ display: "flex", gap: 4, padding: "4px 12px", alignItems: "center" }}>
          {gevonden && BEELDEN.map(([id, naam]) => (
            <button key={id} type="button" data-testid={`simulatie-beeld-${id}`} title="Wat er in beeld staat: het schema, het paneel om op te spelen, allebei, of het paneel in een los venster dat je neerzet waar je wilt" aria-pressed={beeld === id} style={beeld === id ? hoofdknop : knop} onClick={() => zet({ beeld: /** @type {any} */ (id) })}>{naam}</button>
          ))}
          {!gevonden?.uitModel && diagramId && <MaakPaneel key={diagramId} diagramId={diagramId} vast={!!gevonden} />}
        </div>
      )}
      {beeld !== "paneel" && bladen.length > 1 && (
        <div style={{ display: "flex", gap: 4, padding: "0 12px 4px", alignItems: "center", flexWrap: "wrap" }} data-testid="simulatie-bladen">
          <span style={zacht}>In beeld:</span>
          {bladen.map((b) => (
            <button key={b.id} type="button" data-testid={`simulatie-blad-${b.naam}`} title="Kijk in dit blok: prik er een meter om er te meten of te luisteren. De hele schakeling blijft rekenen." aria-pressed={blad === b.id} style={blad === b.id ? hoofdknop : knop} onClick={() => zet({ blad: b.id })}>
              {b.naam}
            </button>
          ))}
        </div>
      )}
      {beeld !== "paneel" && <SchemaMetLicht diagramId={blad} />}
      {beeld !== "schema" && gevonden && <Paneel key={gevonden.id} gevonden={gevonden} panelen={panelen} diagramId={diagramId} alleen={beeld === "paneel"} los={beeld === "los"} />}
      <Klavier />
      <Metergrafiek />
    </div>
  );
}

/**
 * Een draaiknop (encoder) op het schema: een knop zonder eindstops met een pijltje aan weerszijden.
 * Het wieltje of een pijltje geeft één klik; de streep op de knop draait mee (20 klikken per rondje).
 * @param {{b: any, naam: string, x: number, y: number, schaal: number}} props
 */
function EncoderKnop({ b, naam, x, y, schaal }) {
  const kan = useSchakelingRun((s) => encoderKan(s));
  const ref = useRef(/** @type {SVGGElement|null} */ (null));
  // Het wieltje zelf aanhaken: React hangt `wheel` passief op, en dan zoomt het schema mee.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opWiel = (/** @type {WheelEvent} */ e) => {
      e.preventDefault();
      e.stopPropagation();
      draaiEncoder(b.id, e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", opWiel, { passive: false });
    return () => el.removeEventListener("wheel", opWiel);
  }, [b.id]);
  const hoek = ((b.stap ?? 0) / (b.perKlik || 4)) * 18;
  const pijl = (/** @type {number} */ r, /** @type {string} */ wat) => (
    <g data-encoder-pijl={wat} style={{ cursor: kan ? "pointer" : "not-allowed" }} onClick={(e) => { e.stopPropagation(); draaiEncoder(b.id, r); }}>
      <rect x={r * 5.6 - 1.6} y={-2} width={3.2} height={4} fill="transparent" />
      <path d={`M ${r * 6.6} 0 L ${r * 4.6} -1.3 L ${r * 4.6} 1.3 Z`} fill={kan ? "var(--s-fg, #1f2937)" : "var(--s-fg-muted, #94a3b8)"} />
    </g>
  );
  return (
    <g ref={ref} data-bedien={b.id} data-encoder data-stap={b.stap ?? 0} transform={`translate(${x} ${y}) scale(${schaal})`} opacity={kan ? 1 : 0.55}>
      <title>{kan ? `${naam}: klik ${klikTekst(b)} (het wieltje of een pijltje; een klik is ${b.perKlik || 4} kwartstappen)` : `${naam}: draaien kan alleen met Rekenen op Live`}</title>
      <circle cx={0} cy={0} r={3.2} fill="#2a2a2a" stroke="#000" strokeWidth={0.15} />
      <line x1={0} y1={-0.8} x2={0} y2={-2.9} stroke="#e5e7eb" strokeWidth={0.5} strokeLinecap="round" transform={`rotate(${hoek})`} />
      {pijl(-1, "terug")}
      {pijl(1, "verder")}
    </g>
  );
}

/**
 * Een ander schema kiezen: alles wat bij het vorige hoorde (de run, de meters, de toon, de standen)
 * gaat weg.
 * @param {string} diagramId
 */
function kiesSchema(diagramId) {
  zet({ software: { artefacten: [], knoppen: [], meldingen: [] } });
  // De bron zelf (vorm, toonhoogte, sterkte) gaat mee naar het volgende schema; alleen de plek vervalt.
  onthoudBron(useSchakelingRun.getState().invoer);
  zet({ diagramId, status: "leeg", uitkomst: null, chips: { uitDiagram: {}, meldingen: [] }, sterkte: {}, zichtbaar: [], bedienbaar: [], stand: {}, knoopVan: {}, meters: [], opstelling: { koppelingen: [] }, opname: null, stimuli: [], vanaf: null, wissel: null, stuk: null, gerekendTot: 0, live: null, invoer: null, luister: null, ijking: null, ijkKnoop: null, ijkFout: "", patch: null, speelt: false, t: 0 });
}

/**
 * De softwareonderdelen in de zijbalk: per artefact het bestand (een .wasm die je zelf kiest), en
 * de knoppen van elk onderdeel. Een knop met een bereik is een schuif (logaritmisch bij een groot
 * bereik), zonder bereik een getal, een schakelaar een vinkje.
 * @param {{software: {artefacten: import("./simulatieSoftware.js").Artefact[], knoppen: import("./simulatieSoftware.js").Knop[], meldingen: {onderdeel: string, reden: string}[]}, live: boolean}} props
 */
function Software({ software, live }) {
  const getal = (/** @type {number} */ w) => String(Number(w.toPrecision(3))).replace(".", ",");
  return (
    <div data-testid="simulatie-software">
      <p style={kop}>Software</p>
      {!live && <p style={{ ...zacht, margin: "0 0 4px" }}>Een softwareonderdeel rekent alleen met Rekenen op Live; ngspice houdt zijn uitgangen op 0 V.</p>}
      {software.artefacten.map((a, i) => (
        <div key={a.sleutel} style={{ fontSize: 12, margin: "0 0 6px" }} data-artefact={a.sleutel}>
          <p style={{ margin: 0, overflowWrap: "anywhere" }} title={a.repo ? `${a.repo}: ${a.bron}` : a.bron}>
            {a.bron.split("/").pop()}{a.versie ? ` (${a.versie})` : ""}
          </p>
          <p style={{ ...zacht, margin: 0, color: a.bestand ? undefined : "#f59e0b" }} data-testid={`simulatie-software-bestand-${i}`}>
            {a.bestand ? `${a.bestand}, ${Math.round((a.grootte ?? 0) / 1024)} kB${a.gewijzigd ? `, ${new Date(a.gewijzigd).toLocaleDateString("nl-NL")}` : ""}` : "geen bestand gekozen: het onderdeel staat stil"}
          </p>
          <input type="file" accept=".wasm,application/wasm" data-testid={`simulatie-software-kies-${i}`} style={{ fontSize: 11, maxWidth: "100%" }} title="Kies het .wasm-bestand van deze module. Het blijft in deze browser bewaard." onChange={(e) => { const b = e.target.files?.[0]; e.target.value = ""; if (b) kiesSoftware(a.sleutel, b); }} />
        </div>
      ))}
      {software.knoppen.map((k) => (
        <label key={k.sleutel} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }} title={`${k.onderdeel}: ${k.id}${k.bereik ? `, ${getal(k.bereik[0])} tot ${getal(k.bereik[1])}${k.eenheid ? ` ${k.eenheid}` : ""}` : ""}`}>
          <span style={{ minWidth: 86, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{k.onderdeel} {k.id}</span>
          {k.soort === "schakelaar" ? (
            <input type="checkbox" data-testid={`simulatie-software-knop-${k.onderdeel}-${k.id}`} checked={k.waarde >= 0.5} onChange={(e) => zetSoftwareKnop(k.sleutel, e.target.checked ? 1 : 0)} />
          ) : k.bereik ? (
            <>
              <input type="range" min="0" max="1" step="0.001" data-testid={`simulatie-software-knop-${k.onderdeel}-${k.id}`} data-waarde={k.waarde} value={naarSchuif(k, k.waarde)} onChange={(e) => zetSoftwareKnop(k.sleutel, vanSchuif(k, Number(e.target.value)))} style={{ flex: 1, minWidth: 0 }} />
              <span style={{ ...zacht, minWidth: 56, textAlign: "right" }}>{getal(k.waarde)}{k.eenheid ? ` ${k.eenheid}` : ""}</span>
            </>
          ) : (
            <input type="number" step="any" data-testid={`simulatie-software-knop-${k.onderdeel}-${k.id}`} style={{ ...veld, flex: 1, minWidth: 0 }} value={k.waarde} onChange={(e) => zetSoftwareKnop(k.sleutel, Number(e.target.value))} />
          )}
        </label>
      ))}
      {software.meldingen.map((m, i) => (
        <p key={i} style={{ ...zacht, margin: 0, color: "#f59e0b" }}>
          {m.onderdeel}: {m.reden}
        </p>
      ))}
    </div>
  );
}

/** Het schema waarvoor de toon op IN en het luisteren op UIT al zijn gezet (één keer per schema). */
/** @type {string|null} */
let inUitGezet = null;

/** Een stand in woorden: "dicht", "open", "plug erin" of "op 70%". */
const stimulusTekst = (stand) => (stand.stap != null ? `op stap ${stand.stap}` : stand.plug != null ? (stand.plug ? "plug erin" : "plug eruit") : stand.dicht != null ? (stand.dicht ? "dicht" : "open") : stand.pos != null ? `op ${Math.round(stand.pos * 100)}%` : "");

/** Per bedienbaar onderdeel met meer dan één mogelijke weergave: welke het op het schema krijgt. */
function WeergaveKeuze() {
  const { elements } = useSchakeling();
  const bedienbaar = useSchakelingRun((s) => s.bedienbaar);
  const opstelling = useSchakelingRun((s) => s.opstelling);
  const metKeuze = bedienbaar.filter((b) => (KEUZES[b.soort] || []).length > 1);
  if (!metKeuze.length) return null;
  return (
    <div data-testid="simulatie-schakeling-weergaven">
      <p style={kop}>Weergave</p>
      {metKeuze.map((b) => {
        const keuzes = KEUZES[b.soort];
        // De drukas van een draaiknop (`vasthouden`) is standaard een drukknop, de rest de eerste keuze.
        const standaard = b.vasthouden ? keuzes[1] : keuzes[0];
        const gekozen = opstelling.koppelingen.find((k) => k.onderdeel === b.id)?.weergave?.soort ?? standaard.soort;
        return (
          <label key={b.id} style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, margin: "0 0 4px" }}>
            <span style={{ flex: 1 }}>{bedienNaam(elements, b)}</span>
            <select
              data-testid={`simulatie-weergave-${b.naam}`}
              style={veld}
              value={gekozen}
              onChange={(e) => {
                const k = keuzes.find((x) => x.soort === e.target.value);
                if (!k || k === standaard) return zetWeergave(b.id, null);
                const { naam: _naam, ...weergave } = k;
                zetWeergave(b.id, weergave);
              }}
            >
              {keuzes.map((k) => (
                <option key={k.soort} value={k.soort}>
                  {k.naam}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}

export function Inspector() {
  const run = useSchakelingRun();
  const { elements } = useSchakeling();
  const knoopNaam = useKnoopNaam();
  if (!run.uitkomst) return <p style={{ ...zacht, padding: 10 }}>Na het simuleren staan hier de leds en de spanningen op het gekozen tijdstip.</p>;
  const i = indexOpTijd(run.uitkomst.tijd, run.t);
  const spanningen = Object.entries(run.uitkomst.vectoren).filter(([naam]) => /^v\(/.test(naam));
  return (
    <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 12 }} data-testid="simulatie-schakeling-inspector">
      {run.zichtbaar.length > 0 && (
        <div>
          <p style={kop}>Leds</p>
          {run.zichtbaar.map((z) => {
            const w = run.sterkte[z.id]?.[i] ?? 0;
            return (
              <p key={z.id} style={{ fontSize: 12, margin: "0 0 2px", display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: kleurVan(elements[z.id]?.data?.waarde), opacity: 0.15 + 0.85 * w, border: "1px solid var(--s-border, #cbd5e1)" }} />
                {z.naam}: {w > 0.5 ? "aan" : w > 0.05 ? "zwak" : "uit"}
              </p>
            );
          })}
        </div>
      )}
      <WeergaveKeuze />
      {run.stimuli.length > 0 && (
        <div data-testid="simulatie-schakeling-stimuli">
          <p style={kop}>Bediend</p>
          {run.stimuli.map((x, j) => (
            <p key={j} style={{ fontSize: 12, margin: "0 0 2px", display: "flex", gap: 6, fontVariantNumeric: "tabular-nums" }}>
              <span style={{ minWidth: 48, color: "#f59e0b" }}>{x.t.toFixed(2)} s</span>
              <span>
                {x.naam} {stimulusTekst(x.stand)}
              </span>
            </p>
          ))}
        </div>
      )}
      <div data-testid="simulatie-schakeling-meters">
        <p style={kop}>Meters</p>
        {run.meters.length ? (
          run.meters.map((m) => (
            <p key={m.knoop} style={{ fontSize: 12, margin: "0 0 2px", display: "flex", alignItems: "center", gap: 6, fontVariantNumeric: "tabular-nums" }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: m.kleur }} />
              <span style={{ flex: 1 }} title={`Knoop ${m.knoop} in de netlijst`}>{knoopNaam(m.knoop)}</span>
              <span>{m.stijl === "vu" ? `${(effectieveWaarde(run.uitkomst.tijd, spanningVan(run.uitkomst, m.knoop), i) ?? 0).toFixed(2)} V~` : `${(spanningVan(run.uitkomst, m.knoop)?.[i] ?? 0).toFixed(2)} V`}</span>
              <select data-testid={`simulatie-meterstijl-${m.knoop}`} title="Hoe de meter op het schema staat" style={{ ...veld, padding: "0 2px" }} value={m.stijl ?? "digitaal"} onChange={(e) => zetMeterStijl(m.knoop, /** @type {any} */ (e.target.value))}>
                <option value="digitaal">digitaal</option>
                <option value="analoog">analoog</option>
                <option value="vu">VU (effectief)</option>
              </select>
              <select data-testid={`simulatie-metermaat-${m.knoop}`} title="De maat van de meter op het schema" style={{ ...veld, padding: "0 2px" }} value={m.grootte ?? "M"} onChange={(e) => zetMeterGrootte(m.knoop, /** @type {any} */ (e.target.value))}>
                <option value="S">S</option>
                <option value="M">M</option>
                <option value="L">L</option>
              </select>
              <button type="button" data-testid={`simulatie-meter-weg-${m.knoop}`} title="Meter weghalen" aria-label="Meter weghalen" onClick={() => prik(m.plek)} style={{ border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 4, background: "none", cursor: "pointer", color: "var(--s-fg, #1f2937)", padding: "0 5px", lineHeight: "16px" }}>
                ×
              </button>
            </p>
          ))
        ) : (
          <p style={{ ...zacht, margin: 0 }}>Klik in het schema op een draad, pootje of net om daar de spanning te meten.</p>
        )}
      </div>
      <div>
        <p style={kop}>Spanningen</p>
        {spanningen.map(([naam, w]) => (
          <p key={naam} style={{ fontSize: 12, margin: 0, display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums" }}>
            <span>{naam.slice(2, -1).toUpperCase()}</span>
            <span>{(w[i] ?? 0).toFixed(2)} V</span>
          </p>
        ))}
      </div>
    </div>
  );
}
