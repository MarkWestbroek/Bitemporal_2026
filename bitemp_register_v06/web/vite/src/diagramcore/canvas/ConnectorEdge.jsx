/**
 * ConnectorEdge — dé generieke React Flow-edge van de diagramcore.
 *
 * Volledig declaratief: rendert wat er in `data.presentatie` staat en kent
 * géén elementtypen. De classificatie (compositie/associatie/dependency/…)
 * gebeurt in het profiel (adapter of connector-materialisatie) dat de
 * presentatie berekent. Dit is de kern van de core/profiel-splitsing voor
 * edges (plan §4.4).
 *
 * data.presentatie:
 *   lijn:        "solid" | "dash-6-3" | "dash-4-3" | "dash-4-4"
 *   vorm:        "bezier" (default) | "hoekig" (orthogonaal) | "recht" |
 *                "boom" (EA tree style: dwarslat op vaste afstand van de
 *                ouder, zodat alle kinderen één hark delen)
 *                — de route van de lijn (§8.5c-familie); UML oogt
 *                herkenbaarder hoekig, grafen juist met krommen
 *   kleur:       basiskleur (selected → accent, tenzij `vasteKleur`)
 *   dikte?:      lijndikte in px (default 1.5; selectie blijft 2.5) — bv. de
 *                kernzin-keten van het toegangsregel-profiel op 2
 *   opacity?:    number
 *   markerStart: "ruit" | "ruit-open" — compositie- (◆) of aggregatie-ruit (◇); ook als
 *   markerEnd (geheel aan het doel, puur-uml zoals EA)
 *                aan de bronzijde (polygon: buigt met de curve mee)
 *              | "schuine-streep" — BPMN default flow (streepje ná de bron)
 *              | "kruis-cirkel" — SysML containment (⊕ aan de ouderkant)
 *              | "cirkel-open" — BPMN message flow (open rondje net buiten de bron)
 *              | "pijl-open" | "pijl-dicht" — pijlpunt naar de bron (UML: bron navigeerbaar)
 *              | "kruisje" — × vlak bij het uiteinde: UML "niet navigeerbaar"
 *                (ook als markerEnd)
 *              | "kraai-…" — kraaienpoot, zie markerEnd
 *              | null
 *   markerEnd:   "pijl-open" | "driehoek" | "pijl-dicht" | "bol" | null
 *                — driehoek = open (canvas-gevuld, generalisatie ▷);
 *                pijl-dicht = gevulde driehoek (DMN information requirement);
 *                bol = gevulde stip (DMN authority requirement)
 *              | "kraai-een" | "kraai-nul-of-een" | "kraai-een-of-meer" |
 *                "kraai-nul-of-meer" — ERD-kardinaliteit per uiteinde
 *                (||, o|, |<, o<); werkt aan bron- én doelzijde
 *   labels: [ { zijde: "bron"|"doel"|"midden", offset?: {x,y},
 *               delen: [ { tekst, soort: "rolnaam"|"kardinaliteit"|"constraint"|"naam", kleur? } ] } ]
 */
import { useLayoutEffect, useRef, useState, useContext } from "react";
import {
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  EdgeLabelRenderer,
  BaseEdge,
  useStore,
  useInternalNode,
} from "@xyflow/react";
import { zwevendeUiteinden, nodeRechthoek, verschuifUiteinden, boomPunten, onderLabel, lusGeometrie } from "./zwevendeRand.js";
import { haakseRoute, zijnHaaks, teBewarenKnikken, verplaatsHoek, klapHoekOm, voegBultToe, afgerondPad, heeftRondeHoeken, HOEK_STRAAL } from "./haakseLijn.js";
import { splitsLeesrichting, leesrichtingHoek, driehoekPunten } from "./leesrichting.js";
import { InlineNaamContext } from "./inlineNaam.js";
import NaamEditor from "./NaamEditor.jsx";

/** Laagste z-index van een lijnlabel: boven drie niveaus containers (zie labelZ). */
const LABEL_Z_MIN = 4;

const DASHES = {
  "dash-6-3": "6 3",
  "dash-4-3": "4 3",
  "dash-4-4": "4 4",
};

const SOORT_KLASSE = {
  rolnaam: "dc-edge-rolnaam",
  kardinaliteit: "dc-edge-kardinaliteit",
  constraint: "dc-edge-constraint",
  naam: "dc-edge-naam",
  staart: "dc-edge-staart",
  mark: "dc-edge-mark",
};

/**
 * Kraaienpoten (ERD, Information Engineering-notatie). Elk uiteinde is een
 * combinatie van twee symbolen: het symbool *tegen de entiteit aan* zegt
 * één (streep) of veel (pootje), het symbool erachter zegt verplicht
 * (streep) of optioneel (rondje).
 */
const KRAAIENPOTEN = {
  "kraai-een": { veel: false, optioneel: false }, // ||  precies één
  "kraai-nul-of-een": { veel: false, optioneel: true }, // o|  hooguit één
  "kraai-een-of-meer": { veel: true, optioneel: false }, // |<  minstens één
  "kraai-nul-of-meer": { veel: true, optioneel: true }, // o<  nul of meer
};

/**
 * Eén kraaienpoot-marker. De geometrie is getekend met **+x naar de entiteit
 * toe**; aan de bronzijde wijst de marker-as juist van de entiteit áf, dus
 * daar spiegelen we de inhoud (en verschuift het referentiepunt mee).
 */

/**
 * Profielen geven lijnen vaak een vaste neutrale slate-tint (#475569 e.a.,
 * gekozen voor een wit canvas). Op het donkere thema verdwenen die bijna
 * (gemeld 2026-10-09). Deze tinten lopen daarom via thema-variabelen: in
 * licht met exact de oude kleur als fallback, in donker lichter
 * (diagramcore.css, --dc-lijn-slate-*). Echte kleuren (paars, groen, …) en
 * eigen keuzes buiten deze reeks blijven ongemoeid.
 */
const SLATE_LIJN = {
  "#1f2937": "var(--dc-lijn-slate-800, #1f2937)",
  "#334155": "var(--dc-lijn-slate-700, #334155)",
  "#475569": "var(--dc-lijn-slate-600, #475569)",
  "#64748b": "var(--dc-lijn-slate-500, #64748b)",
  "#94a3b8": "var(--dc-lijn-slate-400, #94a3b8)",
  "#cbd5e1": "var(--dc-lijn-slate-300, #cbd5e1)",
};
export function themaLijnKleur(kleur) {
  if (!kleur) return kleur;
  return SLATE_LIJN[String(kleur).toLowerCase()] || kleur;
}

function KraaienpootMarker({ id, soort, kleur, kant }) {
  const k = KRAAIENPOTEN[soort];
  if (!k) return null;
  const s = { fill: "none", stroke: kleur, strokeWidth: 1.2, strokeLinecap: "round" };
  const inhoud = (
    <>
      {k.veel ? (
        <path {...s} d="M 12 7 L 21 1.5 M 12 7 L 21 7 M 12 7 L 21 12.5" />
      ) : (
        <path {...s} d="M 20 1.5 L 20 12.5" />
      )}
      {k.optioneel ? (
        <circle {...s} cx={k.veel ? 8 : 14} cy="7" r="3.2" fill="var(--dc-marker-vulling, #ffffff)" />
      ) : (
        <path {...s} d={k.veel ? "M 9 1.5 L 9 12.5" : "M 15 1.5 L 15 12.5"} />
      )}
    </>
  );
  return (
    <marker
      id={id}
      markerWidth="22"
      markerHeight="14"
      refX={kant === "bron" ? 1 : 21}
      refY="7"
      orient="auto"
      markerUnits="strokeWidth"
    >
      {kant === "bron" ? <g transform="translate(22,0) scale(-1,1)">{inhoud}</g> : inhoud}
    </marker>
  );
}

function ConnectorEdge({
  id,
  source,
  target,
  sourceX: sourceXVast,
  sourceY: sourceYVast,
  targetX: targetXVast,
  targetY: targetYVast,
  sourcePosition: sourcePositionVast,
  targetPosition: targetPositionVast,
  data,
  selected,
}) {
  const p = data?.presentatie || {};
  // Orthogonal Rounded (Mark 08-12): hoekig met een boogje in elke hoek (`hoeken: "rond"`).
  const rond = heeftRondeHoeken(p);
  const lijnPad = (pts) => (rond ? afgerondPad(pts) : pts.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" "));
  // Inline bewerken van de relatienaam (klik op het naamlabel, of F2 op de
  // geselecteerde lijn): dezelfde context als de nodes, gesleuteld op edge-id.
  const inlineNaam = useContext(InlineNaamContext);
  const bewerktNaam = inlineNaam.nodeId === id;
  const klikStartRef = useRef(null);
  // Zwevende aanhechting (zie zwevendeRand.js): in plaats van de vaste
  // handle-coördinaten die React Flow aanlevert, hecht de lijn aan het punt
  // waar hij de omtrek van de node snijdt. Per uiteinde apart aan/uit; de
  // hooks draaien altijd (regels van hooks), het rekenwerk alleen als het mag.
  const bronNode = useInternalNode(source);
  const doelNode = useInternalNode(target);
  // Labels liggen boven containers (package, grouping, kader), ook als de lijn eronder doorloopt
  // (Mark 06-12, via CG-DV). De labellaag van React Flow staat in de DOM vóór de nodes en heeft
  // zelf geen z-index; een label zonder z-index viel dus onder elke node met z ≥ 0, ook onder het
  // package om de twee leden heen, terwijl React Flow de lijn zelf daarboven tilde (een lijn tussen
  // kinderen krijgt de z van die kinderen). Nu: één boven de uiteinden, en minstens 4, zodat ook een
  // package in een package in een package eronder blijft. Notities (5), poorten (20) en de
  // naambewerker (30) blijven erboven.
  const labelZ = Math.max(LABEL_Z_MIN, Math.max(bronNode?.internals?.z ?? 0, doelNode?.internals?.z ?? 0) + 1);
  // Met knikpunten mikt elk uiteinde op zijn dichtstbijzijnde knik (zie
  // zwevendeRand.richtpuntOfAanhechtpunt), niet op de andere doos.
  const knikkenOpgeslagen = Array.isArray(data?.knikken) && data.knikken.length ? data.knikken : null;
  // Knikpunten (ctrl-klik op de lijn): het pad loopt als polylijn door de
  // punten in data.knikken — de gebruiker "rekt" de lijn met de hand.
  const [sleepKnik, setSleepKnik] = useState(null); // {index, x, y} tijdens slepen
  // Segment-slepen (duwen/trekken van haakse lijnen): tijdens de sleep staat
  // hier de volledige tussenpunten-lijst als voorbeeld.
  const [sleepSegment, setSleepSegment] = useState(null); // {interieur: [{x,y}]}
  // Orthogonal Square (Mark 06-12, haakseLijn.js): een hoekige lijn met haakse knikken. De
  // uiteinden komen uit de route (haaks op de rand, hoeken erbij, ingeklapt), ook tijdens het
  // slepen van een element of een stuk lijn. Oude data met schuine knikken: zoals vroeger.
  const knikkenVoorlopig = sleepSegment ? sleepSegment.interieur : knikkenOpgeslagen;
  const haaksModus = p.vorm === "hoekig" && !!knikkenVoorlopig && zijnHaaks(knikkenVoorlopig);
  const bronRectH = nodeRechthoek(bronNode);
  const doelRectH = nodeRechthoek(doelNode);
  const haaks = haaksModus
    ? haakseRoute({
        bronRect: bronRectH,
        doelRect: doelRectH,
        knikken: knikkenVoorlopig,
        bronOmtrek: p.bronOmtrek || "rechthoek",
        doelOmtrek: p.doelOmtrek || "rechthoek",
        bronVast: p.bronVast ? { x: sourceXVast, y: sourceYVast, zijde: sourcePositionVast } : null,
        doelVast: p.doelVast ? { x: targetXVast, y: targetYVast, zijde: targetPositionVast } : null,
      })
    : null;
  // In haakse modus zonder route (alle knikken in de elementen): Auto Routing.
  const knikkenRand = haaksModus ? null : knikkenOpgeslagen;
  // Een rechte lijn zijwaarts slepen (06-11): tijdens het slepen een voorlopige verschuiving.
  const [verschuivingLive, setVerschuivingLive] = useState(null);
  const verschuiving = verschuivingLive ?? (p.verschuiving || 0);
  // Buitenlabel onder de vorm (ArchiMate-figuur, BPMN-event): het hoort bij de vorm, dus een lijn
  // aan de onderkant stopt eronder (Mark 06-12). Het label staat absoluut onder de node en telt
  // niet mee in `measured`; we meten het in de pagina. Labels uit (Beeld) = hoogte 0 = geen effect.
  const domVlak = useStore((s) => s.domNode);
  const labelOnder = (nodeId) => {
    if (!domVlak || !nodeId || source === target) return 0;
    const el = domVlak.querySelector?.(`.react-flow__node[data-id="${CSS.escape(nodeId)}"] .dc-buitenlabel`);
    // Alleen een label ónder de vorm telt; dat van een randelement kan boven of opzij staan.
    const h = el instanceof HTMLElement && !/\bis-(boven|links|rechts)\b/.test(el.className) ? el.offsetHeight : 0;
    return h ? h + 3 : 0; // + margin-top van .dc-buitenlabel
  };
  // Oortje bij een hoek (materialiseerConnectoren kiest de rustigste; Mark 07-12): klein, op hooguit
  // een kwart van elke zijde. Niet met eigen knikken of vastgezette zijden (dan geen lusHoek).
  const lus = source === target && p.lusHoek && !knikkenOpgeslagen && bronRectH ? lusGeometrie(bronRectH, p.lusHoek) : null;
  const uiteinden0 = lus
    ? lus
    : haaks
    ? onderLabel(
        { ...haaks, sourcePosition: haaks.sourcePosition, targetPosition: haaks.targetPosition },
        p.bronVast ? 0 : labelOnder(source),
        p.doelVast ? 0 : labelOnder(target)
      )
    : zwevendeUiteinden({
      bronOnder: labelOnder(source),
      doelOnder: labelOnder(target),
      bronRect: nodeRechthoek(bronNode),
      doelRect: nodeRechthoek(doelNode),
      // Een zelf-lus heeft geen richting om mee te snijden — die houdt zijn
      // handles, want daar bepalen ze juist de vorm van het oortje. Behalve
      // met knikken (EA-import): dan mikt elk uiteinde op zijn knik.
      zwevendBron: !!p.zwevendBron && (source !== target || !!knikkenRand),
      zwevendDoel: !!p.zwevendDoel && (source !== target || !!knikkenRand),
      bronRicht: knikkenRand ? knikkenRand[0] : null,
      doelRicht: knikkenRand ? knikkenRand[knikkenRand.length - 1] : null,
      // Hoekig zonder knikken: zo recht mogelijk (EA Auto Routing).
      orthogonaal: p.vorm === "hoekig" && !knikkenRand,
      bronOmtrek: p.bronOmtrek || "rechthoek",
      doelOmtrek: p.doelOmtrek || "rechthoek",
      bronToppen: !!p.bronToppen,
      doelToppen: !!p.doelToppen,
      vast: {
        sourceX: sourceXVast,
        sourceY: sourceYVast,
        targetX: targetXVast,
        targetY: targetYVast,
        sourcePosition: sourcePositionVast,
        targetPosition: targetPositionVast,
      },
    });
  // Verschuiving langs de zijden (lijn.verschuiving, of automatisch gespreid; Mark 06-11): beide
  // uiteinden schuiven mee, de lijn blijft recht. Niet bij een lus of met knikken.
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition } =
    verschuiving && source !== target && !knikkenRand && !haaks
      ? verschuifUiteinden(uiteinden0, verschuiving, nodeRechthoek(bronNode), nodeRechthoek(doelNode))
      : uiteinden0;
  const padArgs = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  // Zelf-verwijzing (source == target): een "oortje" buitenom de node —
  // anders valt het pad samen met één punt en is de connector onzichtbaar
  // (bv. de ENT→ENT-verbindingsregels in de profiel-ontwerper). De lus volgt
  // de gekozen handles: de controlepunten steken uit in de richting van elk
  // uiteinde, zodat boven→rechts óm de hoek gaat i.p.v. onderlangs.
  const isLus = source && source === target;
  const lusPad = () => {
    const UIT = {
      top: { x: 0, y: -1 },
      bottom: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
    };
    if (lus) {
      // Klein oortje bij de hoek: haaks (standaard voor een lus) of krom.
      const [a, b, c, d2, e] = lus.punten;
      if (p.vorm === "hoekig") return [lijnPad([a, b, c, d2, e]), c.x, c.y];
      return [`M ${a.x} ${a.y} C ${b.x} ${b.y + (b.y - a.y) * 0.5}, ${d2.x + (d2.x - e.x) * 0.5} ${d2.y}, ${e.x} ${e.y}`, c.x, c.y];
    }
    const nS = UIT[sourcePosition] || UIT.right;
    const nT = UIT[targetPosition] || UIT.right;
    const L = 56;
    // Hoekige lus (contextmenu → Lijnvorm): rechte segmenten buitenom, in
    // dezelfde geest als getSmoothStepPath maar dan om de node heen.
    if (p.vorm === "hoekig") {
      const p1 = { x: sourceX + nS.x * L, y: sourceY + nS.y * L };
      const p2 = { x: targetX + nT.x * L, y: targetY + nT.y * L };
      const sVert = nS.x === 0;
      const tVert = nT.x === 0;
      let pts = null;
      if (sVert !== tVert) {
        // Haaks op elkaar (bv. boven→rechts): één hoekpunt buitenom.
        pts = [p1, sVert ? { x: p2.x, y: p1.y } : { x: p1.x, y: p2.y }, p2];
      } else if (nS.x === nT.x && nS.y === nT.y) {
        const t = { x: -nS.y, y: nS.x };
        if (Math.abs(sourceX - targetX) < 1 && Math.abs(sourceY - targetY) < 1) {
          // Beide uiteinden op hetzelfde punt: klein rechthoekig oor.
          pts = [
            p1,
            { x: p1.x + t.x * 34, y: p1.y + t.y * 34 },
            { x: sourceX + t.x * 34, y: sourceY + t.y * 34 },
          ];
        } else if (sVert) {
          // Zelfde zijde (boven/onder): buitenom langs de verste uitsteek.
          const yUit = nS.y < 0 ? Math.min(p1.y, p2.y) : Math.max(p1.y, p2.y);
          pts = [{ x: sourceX, y: yUit }, { x: targetX, y: yUit }];
        } else {
          const xUit = nS.x < 0 ? Math.min(p1.x, p2.x) : Math.max(p1.x, p2.x);
          pts = [{ x: xUit, y: sourceY }, { x: xUit, y: targetY }];
        }
      }
      // Tegenover elkaar (boven↔onder): geen nette orthogonale route — val
      // terug op de kromme lus hieronder.
      if (pts) {
        const pad = lijnPad([{ x: sourceX, y: sourceY }, ...pts, { x: targetX, y: targetY }]);
        const apex = pts[Math.floor((pts.length - 1) / 2)];
        return [pad, apex.x, apex.y];
      }
    }
    let c1 = { x: sourceX + nS.x * L, y: sourceY + nS.y * L };
    let c2 = { x: targetX + nT.x * L, y: targetY + nT.y * L };
    if (Math.abs(c1.x - c2.x) < 8 && Math.abs(c1.y - c2.y) < 8) {
      // Beide uiteinden op (vrijwel) hetzelfde punt: spreid de controle-
      // punten haaks op de uitrichting, anders is de lus plat.
      const t = { x: -nS.y, y: nS.x };
      c1 = { x: c1.x + t.x * 34, y: c1.y + t.y * 34 };
      c2 = { x: c2.x - t.x * 34, y: c2.y - t.y * 34 };
    }
    return [
      `M ${sourceX} ${sourceY} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${targetX} ${targetY}`,
      (c1.x + c2.x) / 2,
      (c1.y + c2.y) / 2,
    ];
  };
  // De knikken waarmee gewerkt wordt: in haakse modus de route (wat je ziet, met de hoeken die er
  // vanzelf bij kwamen), anders de bewaarde knikken. Haakse modus zonder route: geen knikken.
  const knikkenBasis = haaksModus ? (haaks ? haaks.knikken : null) : knikkenOpgeslagen;
  const knikken = haaksModus
    ? knikkenBasis
    : sleepSegment
      ? sleepSegment.interieur
      : knikkenBasis
        ? knikkenBasis.map((k, i) => (sleepKnik?.index === i ? { x: sleepKnik.x, y: sleepKnik.y } : k))
        : null;
  /** Haakse modus: bewaar de genormaliseerde route van een bewerkte knikkenlijst. */
  const bewaarHaaks = (lijst) => {
    const route = haakseRoute({
      bronRect: nodeRechthoek(bronNode),
      doelRect: nodeRechthoek(doelNode),
      knikken: lijst,
      bronOmtrek: p.bronOmtrek || "rechthoek",
      doelOmtrek: p.doelOmtrek || "rechthoek",
      bronVast: p.bronVast ? { x: sourceXVast, y: sourceYVast, zijde: sourcePositionVast } : null,
      doelVast: p.doelVast ? { x: targetXVast, y: targetYVast, zijde: targetPositionVast } : null,
    });
    data.onKnikken(teBewarenKnikken(route));
  };
  const knikPad = () => {
    const pts = [{ x: sourceX, y: sourceY }, ...knikken, { x: targetX, y: targetY }];
    const pad = lijnPad(pts);
    const midI = Math.floor(pts.length / 2);
    return [pad, (pts[midI - 1].x + pts[midI].x) / 2, (pts[midI - 1].y + pts[midI].y) / 2];
  };
  // Boomstijl (EA "tree style"): stam uit de ouder, één dwarslat op vaste afstand van de ouder,
  // per kind een rechte poot (zwevendeRand.boomPunten, gedeeld met de tekenaar). Bij
  // `boomOuder: "doel"` (generalisatie: kind → ouder, 07-11) hoort de lat bij het doel.
  const boomPad = () => {
    const pts = boomPunten({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition }, p.boomOuder === "doel");
    return [pts.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" "), (pts[1].x + pts[2].x) / 2, (pts[1].y + pts[2].y) / 2];
  };
  const [edgePath, labelX, labelY] = knikken
    ? knikPad()
    : isLus
      ? lusPad()
      : p.vorm === "boom"
        ? boomPad()
        : p.vorm === "hoekig"
          ? getSmoothStepPath({ ...padArgs, borderRadius: rond ? HOEK_STRAAL : 4 })
          : p.vorm === "recht"
            ? getStraightPath(padArgs)
            : getBezierPath(padArgs);

  const kleur = selected && !p.vasteKleur
    ? "var(--dc-selectie, #2563eb)"
    : themaLijnKleur(p.kleur) || "var(--dc-lijn, #64748b)";
  const pijlId = `dc-pijl-${id}`;
  const pijlStartId = `dc-pijl-start-${id}`;
  const driehoekId = `dc-driehoek-${id}`;
  const pijlDichtId = `dc-pijl-dicht-${id}`;
  const bolId = `dc-bol-${id}`;
  const streepId = `dc-streep-${id}`;
  const kruisId = `dc-kruis-${id}`;
  const kruisjeId = `dc-kruisje-${id}`;
  const cirkelOpenId = `dc-cirkel-open-${id}`;
  const kraaiBronId = `dc-kraai-bron-${id}`;
  const kraaiDoelId = `dc-kraai-doel-${id}`;

  // Sleepbare labels (vgl. editor 0.2): pointer-drag in flow-coördinaten
  // (schermafstand gedeeld door de zoom); bij loslaten meldt de edge de
  // nieuwe offset per zijde via data.onLabelOffset — de activiteit bewaart
  // hem op het connector-element (data.labelOffsets).
  const zoom = useStore((s) => s.transform[2]) || 1;
  const vlak = useStore((s) => s.domNode); // React Flow-container (voor ctrl-klik → flow-coördinaten)
  const verschuifX = useStore((s) => s.transform[0]);
  const verschuifY = useStore((s) => s.transform[1]);
  const [sleep, setSleep] = useState(null); // {index, x, y} tijdens het slepen
  const magSlepen = typeof data?.onLabelOffset === "function";
  const startLabelSleep = (e, index, label) => {
    if (!magSlepen || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const doelEl = e.currentTarget;
    doelEl.setPointerCapture?.(e.pointerId);
    const basis = label.offset || { x: 0, y: 0 };
    const startX = e.clientX;
    const startY = e.clientY;
    let laatste = { x: basis.x || 0, y: basis.y || 0 };
    const beweeg = (ev) => {
      laatste = {
        x: (basis.x || 0) + (ev.clientX - startX) / zoom,
        y: (basis.y || 0) + (ev.clientY - startY) / zoom,
      };
      setSleep({ index, ...laatste });
    };
    const klaar = () => {
      doelEl.removeEventListener("pointermove", beweeg);
      doelEl.removeEventListener("pointerup", klaar);
      setSleep(null);
      data.onLabelOffset(label.zijde || "midden", {
        x: Math.round(laatste.x),
        y: Math.round(laatste.y),
      });
    };
    doelEl.addEventListener("pointermove", beweeg);
    doelEl.addEventListener("pointerup", klaar);
  };

  // ── Knikpunten: ctrl-klik voegt toe, slepen verplaatst, dubbelklik wist.
  // Ook op zelf-lussen (oortjes): zo kun je het oor vrij vervormen. ──
  const magKnikken = typeof data?.onKnikken === "function";

  /**
   * Polylijn van het huidige pad (alleen haakse vormen). Basis voor
   * segment-slepen: M/L-punten plus Q-eindpunten (smoothstep-bochtjes),
   * daarna vereenvoudigd (dubbele/collineaire punten weg).
   */
  const huidigePolyline = () => {
    if (knikkenBasis) {
      return [{ x: sourceX, y: sourceY }, ...knikkenBasis, { x: targetX, y: targetY }];
    }
    if (/C/.test(edgePath)) return null; // bezier-krommen: niet segmenteerbaar
    const pts = [];
    const re = /([MLQ])\s*([-\d.]+)[ ,]+([-\d.]+)(?:[ ,]+([-\d.]+)[ ,]+([-\d.]+))?/g;
    let m;
    while ((m = re.exec(edgePath))) {
      if (m[1] === "Q" && m[4] !== undefined) pts.push({ x: +m[4], y: +m[5] });
      else pts.push({ x: +m[2], y: +m[3] });
    }
    if (pts.length < 3) return null;
    const uit = [pts[0]];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = uit[uit.length - 1];
      const b = pts[i];
      const c = pts[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 2) continue;
      const kruis = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(kruis) < 0.5) continue; // collineair: overslaan
      uit.push(b);
    }
    uit.push(pts[pts.length - 1]);
    return uit.length >= 3 ? uit : null;
  };

  const netGesleeptRef = useRef(false);
  /**
   * Duwen/trekken van een haaks segment: pak de lijn vast en beweeg haaks op
   * het segment. De vorm wordt bij loslaten als knikpunten vastgelegd, dus
   * daarna blijft hij zo staan (en is hij verder te verfijnen).
   */
  // ── Lijn verticaal verschuiven (data.onVerschuif, hook verschuifConnector —
  // bv. sequence-berichten, 14-10). Tijdens het slepen een spooklijn op de
  // nieuwe hoogte; bij loslaten levert de hook de nieuwe posities. ──
  const [verschuifDy, setVerschuifDy] = useState(null);
  const startVerschuif = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const doelEl = e.currentTarget;
    doelEl.setPointerCapture?.(e.pointerId);
    const startY = e.clientY;
    let dy = 0;
    const beweeg = (ev) => {
      dy = (ev.clientY - startY) / zoom;
      setVerschuifDy(dy);
    };
    const klaar = () => {
      doelEl.removeEventListener("pointermove", beweeg);
      doelEl.removeEventListener("pointerup", klaar);
      setVerschuifDy(null);
      if (Math.abs(dy) >= 2) {
        netGesleeptRef.current = true; // geen selectie-klik na de sleep
        data.onVerschuif(Math.round(dy));
      }
    };
    doelEl.addEventListener("pointermove", beweeg);
    doelEl.addEventListener("pointerup", klaar);
  };

  /**
   * Een lijn zonder knikken (en niet hoekig) zijwaarts slepen: de lijn blijft recht en schuift
   * evenwijdig; bij loslaten wordt de verschuiving per diagram bewaard (data.onVerschuifLijn).
   */
  const startVerschuifLijn = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const doelEl = e.currentTarget;
    doelEl.setPointerCapture?.(e.pointerId);
    const start = { x: e.clientX, y: e.clientY };
    // Langs welke as schuift het? Volgens de zijde van de bron (boven/onder → x, links/rechts → y).
    const inX = sourcePosition === "top" || sourcePosition === "bottom";
    const basis = p.verschuiving || 0;
    let nieuw = basis;
    const beweeg = (ev) => {
      nieuw = basis + ((inX ? ev.clientX - start.x : ev.clientY - start.y) / zoom);
      setVerschuivingLive(nieuw);
    };
    const klaar = () => {
      doelEl.removeEventListener("pointermove", beweeg);
      doelEl.removeEventListener("pointerup", klaar);
      setVerschuivingLive(null);
      if (Math.abs(nieuw - basis) >= 2) {
        netGesleeptRef.current = true;
        data.onVerschuifLijn(Math.round(nieuw));
      }
    };
    doelEl.addEventListener("pointermove", beweeg);
    doelEl.addEventListener("pointerup", klaar);
  };

  const startSegmentSleep = (e) => {
    if (typeof data?.onVerschuif === "function" && !e.ctrlKey && e.button === 0) {
      startVerschuif(e);
      return;
    }
    // Recht = niet hoekig, of hoekig maar één recht stuk (dozen recht boven of naast elkaar).
    const eenRechtStuk = p.vorm !== "hoekig" || Math.abs(sourceX - targetX) < 1 || Math.abs(sourceY - targetY) < 1;
    if (typeof data?.onVerschuifLijn === "function" && !knikkenRand && !haaksModus && eenRechtStuk && source !== target && !e.ctrlKey && e.button === 0) {
      startVerschuifLijn(e);
      return;
    }
    if (!magKnikken || e.ctrlKey || e.button !== 0) return;
    const basisPts = huidigePolyline();
    if (!basisPts) return;
    const rect = vlak?.getBoundingClientRect?.();
    if (!rect) return;
    const naarFlow = (ev) => ({
      x: (ev.clientX - rect.left - verschuifX) / zoom,
      y: (ev.clientY - rect.top - verschuifY) / zoom,
    });
    const start = naarFlow(e);
    // Dichtstbijzijnde (grijpbare) segment: mini-hoekjes overslaan.
    let beste = -1;
    let besteAfstand = Infinity;
    for (let i = 0; i < basisPts.length - 1; i += 1) {
      const a = basisPts[i];
      const b = basisPts[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 14) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((start.x - a.x) * dx + (start.y - a.y) * dy) / l2));
      const afstand = Math.hypot(start.x - (a.x + t * dx), start.y - (a.y + t * dy));
      if (afstand < besteAfstand) {
        besteAfstand = afstand;
        beste = i;
      }
    }
    if (beste < 0) return;
    const a = basisPts[beste];
    const b = basisPts[beste + 1];
    const horizontaal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    // Ook een hoekige lijn zonder knikken (Auto Routing) wordt bij het slepen Orthogonal Square.
    if (haaksModus || (p.vorm === "hoekig" && !knikkenOpgeslagen && source !== target)) {
      // Orthogonal Square: alleen de knikken schuiven; de uiteinden volgen uit de route (een
      // eindstuk schuift langs de rand, voorbij de rand komt er vanzelf een hoek bij).
      const binnenPts = basisPts.slice(1, -1);
      const verschoven = (dx, dy) => {
        if (!binnenPts.length) {
          // Eén recht stuk: één knik midden op de lijn, mee verschoven (de route klapt hem in).
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          return [horizontaal ? { x: m.x, y: m.y + dy } : { x: m.x + dx, y: m.y }];
        }
        return binnenPts.map((q, i) =>
          i === beste - 1 || i === beste ? (horizontaal ? { x: q.x, y: q.y + dy } : { x: q.x + dx, y: q.y }) : q
        );
      };
      const doelElH = e.currentTarget;
      let begonnenH = false;
      let laatsteH = null;
      const beweegH = (ev) => {
        const nu = naarFlow(ev);
        const dx = nu.x - start.x;
        const dy = nu.y - start.y;
        if (!begonnenH && Math.hypot(dx, dy) < 4) return;
        if (!begonnenH) {
          begonnenH = true;
          doelElH.setPointerCapture?.(ev.pointerId);
        }
        laatsteH = verschoven(dx, dy);
        setSleepSegment({ interieur: laatsteH });
      };
      const klaarH = () => {
        doelElH.removeEventListener("pointermove", beweegH);
        doelElH.removeEventListener("pointerup", klaarH);
        setSleepSegment(null);
        if (!begonnenH || !laatsteH) return;
        netGesleeptRef.current = true;
        bewaarHaaks(laatsteH);
      };
      doelElH.addEventListener("pointermove", beweegH);
      doelElH.addEventListener("pointerup", klaarH);
      return;
    }
    // Interieur-lijst met het gepakte segment volledig binnenin: grenst het
    // aan een uiteinde, voeg dan een hoekpunt op het uiteinde toe zodat de
    // stomp haaks blijft (EA-gedrag).
    let interieur = basisPts.slice(1, -1).map((q) => ({ ...q }));
    let ia = beste - 1; // index van punt a binnen interieur
    if (beste === 0) {
      interieur = [{ x: basisPts[0].x, y: basisPts[0].y }, ...interieur];
      ia = 0;
    }
    const ib = ia + 1;
    if (ib > interieur.length - 1) {
      interieur = [
        ...interieur,
        { x: basisPts[basisPts.length - 1].x, y: basisPts[basisPts.length - 1].y },
      ];
    }
    const doelEl = e.currentTarget;
    let begonnen = false;
    const beweeg = (ev) => {
      const nu = naarFlow(ev);
      const dx = nu.x - start.x;
      const dy = nu.y - start.y;
      if (!begonnen && Math.hypot(dx, dy) < 4) return; // klik is geen sleep
      if (!begonnen) {
        begonnen = true;
        doelEl.setPointerCapture?.(ev.pointerId);
      }
      const volgende = interieur.map((q, i) =>
        i === ia || i === ib
          ? horizontaal
            ? { x: q.x, y: q.y + dy }
            : { x: q.x + dx, y: q.y }
          : q
      );
      setSleepSegment({ interieur: volgende });
    };
    const klaar = (ev) => {
      doelEl.removeEventListener("pointermove", beweeg);
      doelEl.removeEventListener("pointerup", klaar);
      if (!begonnen) return;
      const nu = naarFlow(ev);
      const dx = nu.x - start.x;
      const dy = nu.y - start.y;
      const eind = interieur.map((q, i) =>
        i === ia || i === ib
          ? horizontaal
            ? { x: Math.round(q.x), y: Math.round(q.y + dy) }
            : { x: Math.round(q.x + dx), y: Math.round(q.y) }
          : { x: Math.round(q.x), y: Math.round(q.y) }
      );
      setSleepSegment(null);
      netGesleeptRef.current = true;
      data.onKnikken(eind);
    };
    doelEl.addEventListener("pointermove", beweeg);
    doelEl.addEventListener("pointerup", klaar);
  };
  const klikVoegKnik = (e) => {
    if (!magKnikken || !e.ctrlKey || e.button !== 0) return;
    e.stopPropagation();
    const rect = vlak?.getBoundingClientRect?.();
    if (!rect) return;
    const punt = {
      x: Math.round((e.clientX - rect.left - verschuifX) / zoom),
      y: Math.round((e.clientY - rect.top - verschuifY) / zoom),
    };
    // Hoekige lijn: een haakse bult in plaats van een losse knik, die de lijn schuin zou maken
    // (Mark 06-12). Daarna is hij Orthogonal Square.
    if (haaksModus || (p.vorm === "hoekig" && !knikkenOpgeslagen && source !== target)) {
      const route = huidigePolyline() || [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }];
      bewaarHaaks(voegBultToe(route, punt));
      return;
    }
    // Invoegen op het dichtstbijzijnde segment, zodat de polylijn zijn
    // volgorde houdt.
    const pts = [{ x: sourceX, y: sourceY }, ...(knikkenBasis || []), { x: targetX, y: targetY }];
    const afstandTot = (a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((punt.x - a.x) * dx + (punt.y - a.y) * dy) / l2));
      return Math.hypot(punt.x - (a.x + t * dx), punt.y - (a.y + t * dy));
    };
    let beste = 0;
    let besteAfstand = Infinity;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const d = afstandTot(pts[i], pts[i + 1]);
      if (d < besteAfstand) {
        besteAfstand = d;
        beste = i;
      }
    }
    const nieuw = [...(knikkenBasis || [])];
    nieuw.splice(beste, 0, punt);
    data.onKnikken(nieuw);
  };
  const startKnikSleep = (e, index) => {
    if (!magKnikken || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const doelEl = e.currentTarget;
    doelEl.setPointerCapture?.(e.pointerId);
    const basis = knikkenBasis[index];
    const startX = e.clientX;
    const startY = e.clientY;
    if (haaksModus) {
      // Orthogonal Square: de buren schuiven mee, zodat de lijn haaks blijft.
      const lijst = knikkenBasis.map((k) => ({ ...k }));
      let laatsteH = null;
      const beweegH = (ev) => {
        laatsteH = verplaatsHoek(lijst, index, { x: basis.x + (ev.clientX - startX) / zoom, y: basis.y + (ev.clientY - startY) / zoom });
        setSleepSegment({ interieur: laatsteH });
      };
      const klaarH = () => {
        doelEl.removeEventListener("pointermove", beweegH);
        doelEl.removeEventListener("pointerup", klaarH);
        setSleepSegment(null);
        if (laatsteH) bewaarHaaks(laatsteH);
      };
      doelEl.addEventListener("pointermove", beweegH);
      doelEl.addEventListener("pointerup", klaarH);
      return;
    }
    let laatste = { ...basis };
    const beweeg = (ev) => {
      laatste = { x: basis.x + (ev.clientX - startX) / zoom, y: basis.y + (ev.clientY - startY) / zoom };
      setSleepKnik({ index, ...laatste });
    };
    const klaar = () => {
      doelEl.removeEventListener("pointermove", beweeg);
      doelEl.removeEventListener("pointerup", klaar);
      setSleepKnik(null);
      data.onKnikken(
        knikkenBasis.map((k, i) => (i === index ? { x: Math.round(laatste.x), y: Math.round(laatste.y) } : k))
      );
    };
    doelEl.addEventListener("pointermove", beweeg);
    doelEl.addEventListener("pointerup", klaar);
  };

  // Compositie- (◆, gevuld) of aggregatie-ruit (◇, open): de hoekpunten
  // liggen óp het pad zelf (punt-op-lengte 0, ½L en L, dwarsas loodrecht op
  // de raaklijn in het midden), zodat de ruit met de kromming van de curve
  // meebuigt — onder elke hoek.
  // De ruit staat aan het begin (markerStart: geheel = bron, CM, ArchiMate) of aan het einde
  // (markerEnd: geheel = doel, puur-uml sinds 2.0.0 zoals EA; plan geheel en deel 07-12).
  const isRuit = (m) => m === "ruit" || m === "ruit-open";
  const ruitAanEinde = !isRuit(p.markerStart) && isRuit(p.markerEnd);
  const ruitSoort = ruitAanEinde ? p.markerEnd : p.markerStart;
  const heeftRuit = isRuit(ruitSoort);
  // Open ruit: gevuld met de canvaskleur (--dc-marker-vulling, tokens v2) —
  // net als de generalisatie-driehoek. Zo blijft ◇ ook in het donkere thema
  // duidelijk te onderscheiden van de gevulde compositie-ruit ◆.
  const ruitVulling = ruitSoort === "ruit-open" ? "var(--dc-marker-vulling, #ffffff)" : kleur;
  const meetRef = useRef(null);
  const [ruitPunten, setRuitPunten] = useState(null);
  useLayoutEffect(() => {
    if (!heeftRuit) return;
    const pad = meetRef.current;
    if (!pad) return;
    try {
      const totaal = pad.getTotalLength();
      const L = Math.min(RUIT_LENGTE, Math.max(8, totaal - 2));
      // Aan het einde: dezelfde ruit, gemeten vanaf het eind van het pad.
      const op = (s) => pad.getPointAtLength(ruitAanEinde ? Math.max(totaal - s, 0) : s);
      const p0 = op(0);
      const pm = op(L / 2);
      const p1 = op(L);
      // Normaal op de raaklijn in het midden van de ruit
      const ta = op(Math.max(L / 2 - 1, 0));
      const tb = op(Math.min(L / 2 + 1, totaal));
      let nx = -(tb.y - ta.y);
      let ny = tb.x - ta.x;
      const nl = Math.hypot(nx, ny) || 1;
      nx = (nx / nl) * (RUIT_BREEDTE / 2);
      ny = (ny / nl) * (RUIT_BREEDTE / 2);
      setRuitPunten(
        `${p0.x},${p0.y} ${pm.x + nx},${pm.y + ny} ${p1.x},${p1.y} ${pm.x - nx},${pm.y - ny}`
      );
    } catch {
      setRuitPunten(null);
    }
  }, [heeftRuit, ruitAanEinde, edgePath]);
  // Fallback (eerste render, vóór de meting): richting van de handle-zijde.
  const fallbackHoek = { right: 0, left: 180, top: -90, bottom: 90 }[ruitAanEinde ? targetPosition : sourcePosition] ?? 0;
  const ruitAnker = ruitAanEinde ? { x: targetX, y: targetY } : { x: sourceX, y: sourceY };

  // Labelposities: 70% richting doel resp. bron (zelfde heuristiek als de
  // umleditor-edge, voor visuele pariteit).
  // `labelsBoven` (edgePresentatie): het middenlabel staat bóven de lijn in
  // plaats van erop — sequence-berichten, zoals EA en UML ze tekenen (14-10).
  const posities = {
    midden: { x: labelX, y: labelY - (p.labelsBoven ? 13 : 0) },
    doel: { x: labelX + (targetX - labelX) * 0.7, y: labelY + (targetY - labelY) * 0.7 },
    bron: { x: labelX + (sourceX - labelX) * 0.7, y: labelY + (sourceY - labelY) * 0.7 },
  };

  return (
    <>
      <defs>
        {/* Pijlpunt aan het begin, naar de bron gericht (auto-start-reverse):
            een gedaante kan zo de leesrichting omdraaien zonder het model te
            wijzigen (bv. ArchiMate "Blokken": bediening leest als "gebruikt"). */}
        {(p.markerStart === "pijl-open" || p.markerStart === "pijl-dicht") && (
          <marker id={pijlStartId} markerWidth="12" markerHeight="12" refX={p.markerStart === "pijl-open" ? 9 : 10} refY={p.markerStart === "pijl-open" ? 5 : 6} orient="auto-start-reverse" markerUnits="strokeWidth">
            {p.markerStart === "pijl-open" ? (
              <path d="M 1 2 L 9 5 L 1 8" fill="none" stroke={kleur} strokeWidth="1.0" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M 1 1.5 L 10.5 6 L 1 10.5 Z" fill={kleur} stroke="none" />
            )}
          </marker>
        )}
        {p.markerEnd === "pijl-open" && (
          <marker id={pijlId} markerWidth="12" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
            <path d="M 1 2 L 9 5 L 1 8" fill="none" stroke={kleur} strokeWidth="1.0" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        )}
        {p.markerEnd === "driehoek" && (
          <marker id={driehoekId} markerWidth="14" markerHeight="14" refX="13" refY="7" orient="auto" markerUnits="strokeWidth">
            <path d="M 1 1 L 13 7 L 1 13 Z" fill="var(--dc-marker-vulling, #ffffff)" stroke={kleur} strokeWidth="1.2" />
          </marker>
        )}
        {p.markerEnd === "pijl-dicht" && (
          <marker id={pijlDichtId} markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto" markerUnits="strokeWidth">
            <path d="M 1 1.5 L 10.5 6 L 1 10.5 Z" fill={kleur} stroke="none" />
          </marker>
        )}
        {p.markerEnd === "bol" && (
          <marker id={bolId} markerWidth="10" markerHeight="10" refX="7.6" refY="5" orient="auto" markerUnits="strokeWidth">
            <circle cx="5" cy="5" r="3" fill={kleur} />
          </marker>
        )}
        {/* SysML containment: het ⊕ aan de kant van de ouder (het pakket of de
            samengestelde requirement). */}
        {p.markerStart === "kruis-cirkel" && (
          <marker id={kruisId} markerWidth="16" markerHeight="16" refX="1" refY="8" orient="auto" markerUnits="strokeWidth">
            <circle cx="8" cy="8" r="6" fill="var(--dc-marker-vulling, #ffffff)" stroke={kleur} strokeWidth="1.2" />
            <path d="M8 2.6 V13.4 M2.6 8 H13.4" stroke={kleur} strokeWidth="1.2" strokeLinecap="round" />
          </marker>
        )}
        {/* BPMN message flow: een open rondje (canvas-gevuld, zoals ⊕ maar
            zonder kruis). refX ligt net vóór het rondje, zodat het buiten de
            bronvorm staat en de lijn er aan de overkant uit vertrekt. */}
        {p.markerStart === "cirkel-open" && (
          <marker id={cirkelOpenId} markerWidth="10" markerHeight="10" refX="1" refY="5" orient="auto" markerUnits="strokeWidth">
            <circle cx="5" cy="5" r="3.4" fill="var(--dc-marker-vulling, #ffffff)" stroke={kleur} strokeWidth="1" />
          </marker>
        )}
        {/* BPMN default flow: een schuin streepje vlak ná de bron. Bewust géén
            pijlpunt-vervanger — het streepje kruist de lijn, de pijl aan het
            doel blijft gewoon staan. */}
        {p.markerStart === "schuine-streep" && (
          <marker id={streepId} markerWidth="16" markerHeight="14" refX="0" refY="7" orient="auto" markerUnits="strokeWidth">
            <path d="M 5 11.5 L 11 2.5" fill="none" stroke={kleur} strokeWidth="1.3" strokeLinecap="round" />
          </marker>
        )}
        {/* UML niet-navigeerbaar uiteinde (2.5.1 §11.5.4): een × vlak bij het
            uiteinde. Eén marker voor beide kanten: auto-start-reverse legt hem
            aan het begin net zo goed binnen de lijn als aan het eind. */}
        {(p.markerStart === "kruisje" || p.markerEnd === "kruisje") && (
          <marker id={kruisjeId} markerWidth="20" markerHeight="10" refX="15" refY="5" orient="auto-start-reverse" markerUnits="strokeWidth">
            <path d="M 4 1.5 L 11 8.5 M 11 1.5 L 4 8.5" fill="none" stroke={kleur} strokeWidth="1.1" strokeLinecap="round" />
          </marker>
        )}
        <KraaienpootMarker id={kraaiBronId} soort={p.markerStart} kleur={kleur} kant="bron" />
        <KraaienpootMarker id={kraaiDoelId} soort={p.markerEnd} kleur={kleur} kant="doel" />
      </defs>

      {selected && (
        <path
          d={edgePath}
          fill="none"
          stroke={kleur}
          strokeWidth={(p.dikte || 1.5) + 5}
          strokeOpacity={0.22}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ pointerEvents: "none" }}
        />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={
          p.markerEnd === "pijl-open" ? `url(#${pijlId})`
          : p.markerEnd === "driehoek" ? `url(#${driehoekId})`
          : p.markerEnd === "pijl-dicht" ? `url(#${pijlDichtId})`
          : p.markerEnd === "bol" ? `url(#${bolId})`
          : p.markerEnd === "kruisje" ? `url(#${kruisjeId})`
          : KRAAIENPOTEN[p.markerEnd] ? `url(#${kraaiDoelId})`
          : undefined
        }
        // De ruit (compositie/aggregatie) is géén SVG-marker maar een polygon
        // dat met de curve meebuigt — zie hieronder; de overige bron-markers
        // zijn wél gewone markers.
        markerStart={
          p.markerStart === "pijl-open" || p.markerStart === "pijl-dicht" ? `url(#${pijlStartId})`
          : p.markerStart === "schuine-streep" ? `url(#${streepId})`
          : p.markerStart === "kruis-cirkel" ? `url(#${kruisId})`
          : p.markerStart === "cirkel-open" ? `url(#${cirkelOpenId})`
          : p.markerStart === "kruisje" ? `url(#${kruisjeId})`
          : KRAAIENPOTEN[p.markerStart] ? `url(#${kraaiBronId})`
          : undefined
        }
        style={{
          stroke: kleur,
          // Vaste dikte, ook geselecteerd: de markers (markerUnits
          // "strokeWidth") schalen anders mee en de pijlpunt werd bijna
          // dubbel zo groot. De selectie zit in de kleur + gloed hierboven.
          strokeWidth: p.dikte || 1.5,
          strokeDasharray: DASHES[p.lijn] || undefined,
          strokeLinejoin: "round",
          opacity: p.opacity,
        }}
      />

      {heeftRuit && (
        <>
          {/* Onzichtbaar meetpad voor de curve-geometrie */}
          <path ref={meetRef} d={edgePath} fill="none" stroke="none" style={{ pointerEvents: "none" }} />
          {ruitPunten ? (
            <polygon points={ruitPunten} fill={ruitVulling} stroke={kleur} strokeWidth="1.2" strokeLinejoin="round" />
          ) : (
            <g transform={`translate(${ruitAnker.x} ${ruitAnker.y}) rotate(${fallbackHoek})`}>
              <polygon
                points={`0,0 ${RUIT_LENGTE / 2},${-RUIT_BREEDTE / 2} ${RUIT_LENGTE},0 ${RUIT_LENGTE / 2},${RUIT_BREEDTE / 2}`}
                fill={ruitVulling}
                stroke={kleur}
                strokeWidth="1.2"
              />
            </g>
          )}
        </>
      )}

      {(() => {
        // Meerdere labels op dezelfde zijde (bv. kardinaliteit + {ordered})
        // zouden exact stapelen; zonder eigen offset schuiven volgende
        // labels 18px omlaag zodat ze naast elkaar leesbaar blijven.
        const stapel = {};
        return (p.labels || []).map((label, i) => {
        const basis = posities[label.zijde] || posities.midden;
        const zijdeKey = label.zijde || "midden";
        const stapelIdx = (stapel[zijdeKey] = (stapel[zijdeKey] ?? -1) + 1);
        // Stapeling komt bóvenop een (gesleepte) offset: offsets gelden per
        // zijde en zijn dus voor alle labels op die zijde gelijk — zonder
        // stapel-bijdrage vielen ze na één keer slepen weer samen.
        const basisOff = sleep?.index === i ? sleep : label.offset || { x: 0, y: 0 };
        const off = { x: basisOff.x || 0, y: (basisOff.y || 0) + stapelIdx * 18 };
        const alleenNaam = label.delen?.length === 1 && label.delen[0].soort === "naam";
        return (
          <EdgeLabelRenderer key={i}>
            <div
              className={alleenNaam ? undefined : "dc-edge-label"}
              // De label-laag staat los van de edges in de DOM; dit koppelt hem
              // terug aan zijn lijn voor de afbeeldings-export (exportFilter.js).
              data-edge-id={id}
              onPointerDown={(e) => {
                // Het teken van een mark onthouden bij het indrukken: het slepen van het label vangt
                // de aanwijzer, waardoor de klik daarna op het hele label valt.
                const teken = e.target instanceof Element ? e.target.closest("[data-mark-element]") : null;
                klikStartRef.current = { x: e.clientX, y: e.clientY, mark: teken?.getAttribute("data-mark-element") || null };
                startLabelSleep(e, i, label);
              }}
              // Klik (geen sleep) op het naamlabel = relatienaam inline
              // bewerken; andere labels (rolnaam, kardinaliteit) nog niet.
              onClick={(e) => {
                // Het teken van een mark: de verbinding selecteren en de marks tonen, niet hernoemen.
                const elementId = klikStartRef.current?.mark;
                if (elementId) {
                  e.stopPropagation();
                  window.dispatchEvent(new CustomEvent("omnium:marks-toon", { detail: { elementId } }));
                  return;
                }
                if (!inlineNaam.start || !label.delen?.some((d) => d.veld === "naam")) return;
                const st = klikStartRef.current;
                if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 4) return;
                e.stopPropagation();
                inlineNaam.start(id, null);
              }}
              title={magSlepen ? "Sleep om het label te verplaatsen" : undefined}
              style={{
                position: "absolute",
                transform: `translate(-50%, -50%) translate(${basis.x + (off.x || 0)}px, ${basis.y + (off.y || 0)}px)`,
                pointerEvents: "all",
                userSelect: "none",
                cursor: magSlepen ? "move" : undefined,
                zIndex: labelZ,
              }}
            >
              {label.delen.map((deel, j) => {
                // Leesrichtingspijl ("▶ heen", "◀ terug"): een driehoek die langs de lijn wijst
                // (leesrichting.js; Mark 07-11: "verticaal draait niet").
                const { richting, rest } = j === 0 ? splitsLeesrichting(deel.tekst) : { richting: null, rest: deel.tekst };
                const hoek = richting
                  ? leesrichtingHoek(richting, { x: sourceX, y: sourceY }, { x: targetX, y: targetY }, { hoekig: p.vorm === "hoekig" && !knikkenRand })
                  : 0;
                return (
                  <span
                    key={j}
                    className={SOORT_KLASSE[deel.soort] || undefined}
                    data-dc-naam={deel.veld === "naam" ? "" : undefined}
                    data-dc-mark={deel.soort === "mark" ? "element" : undefined}
                    data-mark-element={deel.soort === "mark" ? deel.elementId : undefined}
                    style={deel.kleur ? { color: deel.kleur } : undefined}
                  >
                    {richting && (
                      <svg
                        className="dc-leesrichting"
                        data-hoek={hoek}
                        width="0.8em"
                        height="0.8em"
                        viewBox="-6 -6 12 12"
                        aria-label={richting === "heen" ? "leesrichting heen" : "leesrichting terug"}
                        style={{ display: "inline-block", verticalAlign: "-0.05em", marginRight: "0.3em", overflow: "visible" }}
                      >
                        <polygon points={driehoekPunten(0, 0, 11, hoek)} fill="currentColor" />
                      </svg>
                    )}
                    {rest}
                  </span>
                );
              })}
            </div>
          </EdgeLabelRenderer>
        );
        });
      })()}
      {bewerktNaam && (() => {
        // Op de plek van het naamlabel (incl. gesleepte offset), anders op
        // het midden van de lijn (naamloze relatie: F2 op de selectie).
        const naamLabel = (p.labels || []).find((l) => l.delen?.some((d) => d.veld === "naam")) || null;
        const basis = posities[naamLabel?.zijde || "midden"] || posities.midden;
        const off = naamLabel?.offset || { x: 0, y: 0 };
        const huidig = naamLabel?.delen?.find((d) => d.veld === "naam")?.tekst || "";
        return (
          <EdgeLabelRenderer>
            <div
              className="nodrag nopan"
              style={{
                position: "absolute",
                transform: `translate(-50%, -50%) translate(${basis.x + (off.x || 0)}px, ${basis.y + (off.y || 0)}px)`,
                pointerEvents: "all",
                zIndex: 30,
              }}
            >
              <NaamEditor
                waarde={huidig}
                stijl={{ position: "relative", width: Math.max(120, huidig.length * 7 + 30), fontSize: 11, fontWeight: 500, textAlign: "center" }}
                klaar={(nieuw) => inlineNaam.klaar(id, nieuw, null)}
              />
            </div>
          </EdgeLabelRenderer>
        );
      })()}

      {verschuifDy !== null && (
        <path
          d={edgePath}
          transform={`translate(0 ${verschuifDy})`}
          fill="none"
          stroke="var(--dc-selectie, #2563eb)"
          strokeWidth={1.5}
          strokeDasharray="5 4"
          style={{ pointerEvents: "none", opacity: 0.7 }}
        />
      )}
      {/* Breed onzichtbaar klikpad voor ctrl-klik (knikpunt toevoegen);
          zonder ctrl bubbelt de klik door naar de gewone edge-selectie. */}
      {magKnikken && (
        <path
          d={edgePath}
          fill="none"
          stroke="transparent"
          strokeWidth={18}
          onPointerDown={startSegmentSleep}
          onClick={(e) => {
            if (netGesleeptRef.current) {
              // Na een segment-sleep geen selectie-klik laten doorbubbelen.
              netGesleeptRef.current = false;
              e.stopPropagation();
              return;
            }
            klikVoegKnik(e);
          }}
          style={{ pointerEvents: "stroke", cursor: typeof data?.onVerschuif === "function" ? "ns-resize" : "default" }}
        />
      )}
      {magKnikken && knikken && selected && (
        <EdgeLabelRenderer>
          {knikken.map((k, i) => (
            <div
              key={i}
              className="dc-knik"
              title="Sleep om de knik te verplaatsen; dubbelklik om hem te wissen"
              onPointerDown={(e) => startKnikSleep(e, i)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                // Orthogonal Square: de hoek klapt om (weghalen zou de lijn schuin maken).
                if (haaksModus) bewaarHaaks(klapHoekOm([{ x: sourceX, y: sourceY }, ...knikkenBasis, { x: targetX, y: targetY }], i + 1));
                else data.onKnikken(knikkenBasis.filter((_, j) => j !== i));
              }}
              style={{
                position: "absolute",
                transform: `translate(-50%, -50%) translate(${k.x}px, ${k.y}px)`,
                pointerEvents: "all",
              }}
            />
          ))}
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** Ruit-maat: lange as langs de lijn, dunne as dwars erop. */
const RUIT_LENGTE = 22;
const RUIT_BREEDTE = 16;

export default ConnectorEdge;
