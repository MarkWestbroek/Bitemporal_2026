/**
 * adapters.js — Transformatie tussen V3 model format en Zustand store format.
 *
 * v3ModelNaarStore():  V3 JSON → { elements, structuralEdges, diagrams, domains, modelMeta }
 * storeNaarV3Model():  store state → V3 JSON (roundtrip-compatibel)
 *
 * Verschil met v3ModelNaarEditor.js:
 * - Posities zitten NIET in de elementen, maar in het diagram
 * - Elementen zijn een flat Record<id, element> (snelle lookup)
 * - Eén "overzicht" diagram wordt automatisch aangemaakt met alle posities
 */
// Relatief, geen @umleditor: deze module laadt ook in gewone Node (de MCP, formulier_vullen).
import { defaultKleur } from "../umleditor/metamodel/types.js";
import { DEFAULT_DIAGRAM_ID } from "./useModelStore.js";
import { isAsoc, asocAnkerId } from "../shared/asoc.js";

// ─── Helpers ────────────────────────────────────────────────

/**
 * Genereer een geldige, unieke Go-constNaam voor een enum-waarde.
 * Prefixed met het enum GoType zodat constNamen cross-enum uniek zijn.
 * Bijv. enum "Status" + waarde "concept" → "StatusConcept".
 */
function maakConstNaam(enumGoType, waarde) {
  const sanitized = String(waarde).replace(/[^a-zA-Z0-9]+/g, " ").trim();
  const suffix = sanitized
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
  return (enumGoType || "Enum") + (suffix || "Onbekend");
}

function goTypeNaarVeldType(goType) {
  const t = (goType || "").startsWith("*") ? goType.slice(1) : goType || "";
  switch (t) {
    case "string":
      return { type: "string", format: "" };
    case "int":
    case "int32":
    case "int64":
      return { type: "integer", format: "" };
    case "float32":
    case "float64":
      return { type: "number", format: "float64" };
    case "bool":
      return { type: "boolean", format: "" };
    case "Date":
      return { type: "string", format: "date" };
    case "time.Time":
      return { type: "string", format: "date-time" };
    default:
      return { type: "string", format: "" };
  }
}

/** V3.1-veldsleutels (model/v3_format.go V3Veld): naast of in plaats van goType. */
const V31_SLEUTELS = ["type", "format", "verplicht"];

function convertV3Veld(v3Veld, enumLookup, datatypeLookup) {
  const datatype = v3Veld.datatype
    ? datatypeLookup[v3Veld.datatype]
    : datatypeLookup[v3Veld.goType];
  const mapped = goTypeNaarVeldType(v3Veld.goType || "string");
  // V3.1 (30-10): een expliciete type/format/verplicht wint van datatype en goType.
  const type = v3Veld.type || datatype?.basistype || mapped.type;
  const format = v3Veld.format || datatype?.format || mapped.format;
  // Welke V3.1-sleutels de bron had: die schrijft de terugreis weer (oude modellen
  // zonder V3.1-sleutels blijven zo byte-gelijk; zie veldNaarV3).
  const v31Sleutels = V31_SLEUTELS.filter((k) => k in v3Veld);
  const enumBestaat = Boolean(v3Veld.enum && enumLookup[v3Veld.enum]);
  const enumWaarden = enumBestaat ? enumLookup[v3Veld.enum] : null;

  return {
    naam: v3Veld.naam,
    ...(v3Veld.uuid ? { uuid: v3Veld.uuid } : {}),
    type,
    format,
    datatypeNaam: v3Veld.datatype || datatype?.naam || null,
    enum: enumWaarden,
    enumNaam: enumBestaat ? v3Veld.enum : null,
    refNaam: v3Veld["$ref"] || null,
    refItemNaam: v3Veld["$ref"] || v3Veld.refItemNaam || null,
    // Zonder `verplicht`: een goType zonder `*` is verplicht (V3); een V3.1-veld zonder goType is
    // optioneel tenzij `verplicht: true` (docs/v3_1_runtime.md; melding AI-INRICHTEN 10-11 — een
    // ontbrekende goType telde eerder als verplicht).
    verplicht: "verplicht" in v3Veld ? v3Veld.verplicht === true : v3Veld.goType ? !v3Veld.goType.startsWith("*") : false,
    ...(v3Veld.uniek ? { uniek: v3Veld.uniek } : {}),
    ...(v31Sleutels.length ? { v31Sleutels } : {}),
    // Een V3.1-veld met type maar zonder goType: de terugreis schrijft dan ook geen goType.
    ...(!("goType" in v3Veld) && (v3Veld.type || v3Veld.enum) ? { zonderGoType: true } : {}),
    autoIncrement: false,
    description: v3Veld.description || "",
    afgeleid: v3Veld.afgeleid || false,
    afleidingsregelTaal: v3Veld.afleidingsregelTaal || "cel",
    afleidingsregel: v3Veld.afleidingsregel || "",
  };
}

function afgeleideVeldenConvert(arr) {
  return (arr || []).map((av) => ({
    naam: av.naam || "",
    description: av.description || "",
    goType: av.goType || "string",
    afleidingsregelTaal: av.afleidingsregelTaal || "cel",
    afleidingsregel: av.afleidingsregel || "",
    isWeergaveVeld: av.isWeergaveVeld || av.weergaveVeld || false,
  }));
}

// ─── V3 → Store ─────────────────────────────────────────────

/**
 * Transformeer een V3 model-object naar Zustand store format.
 *
 * @param {object} v3Full  - Volledig V3 object (met bron, model, etc.)
 * @returns {{ elements, structuralEdges, diagrams, domains, modelMeta }}
 */
/**
 * Tijdprecisie van de materiële tijdlijn (besluit Mark 27-10, met BACKEND): V3 kent
 * `tijdprecisie: "tijdstip"` alleen naast `isMaterieel: true`; "datum" is de standaard en
 * wordt nooit geschreven. Zelfde regel heen en terug (zie ook canoniek-uml/adapter.js).
 */
function tijdprecisieVan(d) {
  return d?.isMaterieel && d.tijdprecisie === "tijdstip" ? { tijdprecisie: "tijdstip" } : {};
}

export function v3ModelNaarStore(v3Full) {
  const v3Model = v3Full?.model || v3Full;
  const elements = {};
  const structuralEdges = [];
  const diagramNodes = [];  // tijdelijk: voor het overzicht-diagram
  const diagramEdges = [];

  // Lookups
  const enumLookup = {};
  (v3Model.enums || []).forEach((e) => {
    enumLookup[e.goType] = (e.waarden || []).map((w) => w.waarde);
  });
  const datatypeLookup = {};
  (v3Model.datatypes || []).forEach((dt) => {
    datatypeLookup[dt.naam] = dt;
  });

  // ── Positie-lookup vanuit named diagrams ──────────────────────────────────
  // Wanneer entiteiten/GE's/relaties geen entity-level `positie` hebben (e.g.
  // V3 export waarbij posities alleen in diagrammen[].nodes staan), gebruik dan
  // de positie uit de named diagrams als fallback voor het Overzicht-diagram.
  // Dit voorkomt dat de EditorV2 import default-grid-posities krijgt.
  const namedDiagPos = new Map();
  for (const diag of v3Model?.diagrammen || []) {
    if (!diag?.id) continue;
    for (const n of diag.nodes || []) {
      if (n.elementId && !namedDiagPos.has(n.elementId)) {
        namedDiagPos.set(n.elementId, { x: n.x || 0, y: n.y || 0 });
      }
    }
  }

  // Domein-inferentie voor enums (zelfde logica als v3ModelNaarEditor)
  const inferredEnumDomein = {};
  const noteEnumDomein = (enumNaam, domeinKandidaat) => {
    if (!enumNaam) return;
    const domein = String(domeinKandidaat || "").trim();
    if (!domein) return;
    const bestaand = inferredEnumDomein[enumNaam] || "";
    if (!bestaand || (bestaand === "register" && domein !== "register")) {
      inferredEnumDomein[enumNaam] = domein;
    }
  };
  (v3Model.entiteiten || []).forEach((ent) => {
    const entDomein = ent?.domein || "";
    (ent?.gegevenselementen || []).forEach((ge) => {
      (ge?.velden || []).forEach((v) => noteEnumDomein(v?.enum, ge?.domein || entDomein));
    });
    (ent?.relaties || []).forEach((rel) => {
      (rel?.velden || []).forEach((v) => noteEnumDomein(v?.enum, rel?.domein || entDomein));
    });
  });

  // --- Enums ---
  (v3Model.enums || []).forEach((e, i) => {
    const id = `enum_${e.goType}`;
    elements[id] = {
      id,
      naam: e.goType,
      type: "enumeratie",
      domein: e.domein || inferredEnumDomein[e.goType] || "",
      data: {
        ...(e.uuid ? { uuid: e.uuid } : {}),
        naam: e.goType,
        domein: e.domein || inferredEnumDomein[e.goType] || "",
        baseType: e.baseType || "string",
        waarden: (e.waarden || []).map((w) => w.waarde),
        // constNaam per waarde zoals de bron hem had (Go-constanten): de terugreis
        // leidt alleen voor nieuwe waarden een naam af (maakConstNaam).
        constNamen: Object.fromEntries((e.waarden || []).filter((w) => w.constNaam).map((w) => [w.waarde, w.constNaam])),
      },
    };
    diagramNodes.push({
      elementId: id,
      position: e.positie || namedDiagPos.get(id) || { x: 50 + i * 220, y: 550 },
    });
  });

  // --- Datatypes ---
  (v3Model.datatypes || []).forEach((dt, i) => {
    const id = `dt_${dt.naam}`;
    elements[id] = {
      id,
      naam: dt.naam,
      type: "gegevenstype",
      domein: dt.domein || "",
      data: {
        ...(dt.uuid ? { uuid: dt.uuid } : {}),
        naam: dt.naam,
        description: dt.description || "",
        domein: dt.domein || "",
        basistype: dt.basistype || "string",
        format: dt.format || "",
        validatie: dt.validatie || {},
        normalisatie: dt.normalisatie || "",
        weergave: dt.weergave || {},
      },
    };
    diagramNodes.push({
      elementId: id,
      position: dt.positie || namedDiagPos.get(id) || { x: 500 + i * 280, y: 650 },
    });
  });

  // --- Referentielijst-instanties ---
  (v3Model.referentielijstInstanties || []).forEach((ri, i) => {
    const id = `refinstantie_${ri.systeemnaam}`;
    elements[id] = {
      id,
      naam: ri.naam || ri.systeemnaam,
      type: "referentielijstInstantie",
      domein: ri.domein || "",
      data: {
        ...(ri.uuid ? { uuid: ri.uuid } : {}),
        systeemnaam: ri.systeemnaam || "",
        naam: ri.naam || "",
        omschrijving: ri.omschrijving || "",
      },
    };
    diagramNodes.push({
      elementId: id,
      position: ri.positie || namedDiagPos.get(id) || { x: 800 + i * 280, y: 50 },
    });
  });

  // --- Entiteiten + GE's + Relaties ---
  (v3Model.entiteiten || []).forEach((ent, entIdx) => {
    // Entiteit zelf
    elements[ent.typenaam] = {
      id: ent.typenaam,
      naam: ent.typenaam,
      type: "entiteit",
      domein: ent.domein || "",
      data: {
        ...(ent.uuid ? { uuid: ent.uuid } : {}),
        typenaam: ent.typenaam,
        klassenaam: ent.typenaam,
        description: ent.description || "",
        domein: ent.domein || "",
        meervoud: ent.meervoud || "",
        metatype: "entiteit",
        isMaterieel: ent.isMaterieel || false,
        // Tijdprecisie (27-10): alleen "tijdstip" bij materieel; "datum" = standaard, weggelaten.
        ...tijdprecisieVan(ent),
        entiteitSubtype: ent.entiteitSubtype || "",
        kleur: ent.kleur || defaultKleur("entiteit", ent.entiteitSubtype || ""),
        velden: [],
        afgeleideVelden: afgeleideVeldenConvert(ent.afgeleideVelden),
      },
    };

    // Generalisatie-edge reconstrueren vanuit erft-veld
    if (ent.erft) {
      diagramEdges.push({
        id: `gen-${ent.typenaam}-${ent.erft}`,
        source: ent.typenaam,
        target: ent.erft,
        type: "metamodel",
        data: {
          isGeneralization: true,
          naamLabelHeen: ent.naamLabelHeen || "",
          naamLabelTerug: ent.naamLabelTerug || "",
        },
      });
    }
    diagramNodes.push({
      elementId: ent.typenaam,
      position: ent.positie || namedDiagPos.get(ent.typenaam) || { x: entIdx * 500, y: 50 },
    });

    // GE's
    (ent.gegevenselementen || []).forEach((ge, geIdx) => {
      const geId = `${ent.typenaam}_${ge.naam}`;
      const velden = (ge.velden || []).map((v) => convertV3Veld(v, enumLookup, datatypeLookup));

      elements[geId] = {
        id: geId,
        naam: ge.naam,
        type: "gegevenselement",
        domein: ge.domein || ent.domein || "",
        data: {
          ...(ge.uuid ? { uuid: ge.uuid } : {}),
          typenaam: geId,
          klassenaam: ge.naam,
          description: ge.description || "",
          domein: ge.domein || ent.domein || "",
          meervoud: ge.meervoud || "",
          metatype: "gegevenselement",
          // Expliciet domein in de bron (ook als het gelijk is aan dat van de entiteit) terugschrijven.
          ...(ge.domein ? { domeinExpliciet: true } : {}),
          isMaterieel: ge.isMaterieel || false,
          ...tijdprecisieVan(ge),
          kleur: defaultKleur("gegevenselement"),
          naamLabelHeen: ge.naamLabelHeen || "",
          naamLabelTerug: ge.naamLabelTerug || "",
          velden,
          afgeleideVelden: afgeleideVeldenConvert(ge.afgeleideVelden),
        },
      };
      diagramNodes.push({
        elementId: geId,
        position: ge.positie || namedDiagPos.get(geId) || { x: entIdx * 500 - 150 + geIdx * 250, y: 300 },
      });

      // Structurele edge: entiteit → GE
      const geEdge = {
        id: ge.id || `${ent.typenaam}->${geId}`,
        source: ent.typenaam,
        target: geId,
        data: {
          rolnaam: ge.naam,
          jsonRolnaam: ge.meervoud || ge.naam.toLowerCase(),
          momentvoorkomen: ge.momentvoorkomen || "enkelvoudig",
          // GE: altijd 0..* bij import (V3 kent geen GE-kardinaliteit; besluit Mark 06-11).
          kardinaliteit: "0..*",
        },
      };
      structuralEdges.push(geEdge);
      diagramEdges.push({
        ...geEdge,
        type: "metamodel",
        sourceHandle: ge.sourceHandle || null,
        targetHandle: ge.targetHandle || null,
      });

      // Dependency edges vanuit GE-velden (met useEdges voor handles/hidden)
      addFieldDependencyEdges(velden, geId, ge.velden || [], datatypeLookup, diagramEdges, ge.useEdges, enumLookup);
    });

    // Relaties
    (ent.relaties || []).forEach((rel) => {
      if (!elements[rel.naam]) {
        const velden = (rel.velden || []).map((v) => convertV3Veld(v, enumLookup, datatypeLookup));

        elements[rel.naam] = {
          id: rel.naam,
          naam: rel.naam,
          type: "relatie",
          domein: rel.domein || ent.domein || "",
          data: {
            ...(rel.uuid ? { uuid: rel.uuid } : {}),
            typenaam: rel.naam,
            klassenaam: rel.naam,
            description: rel.description || "",
            domein: rel.domein || ent.domein || "",
            meervoud: rel.meervoud || "",
            metatype: "relatie",
            ...(rel.domein ? { domeinExpliciet: true } : {}),
            isMaterieel: rel.isMaterieel || false,
            ...tijdprecisieVan(rel),
            relatieSubtype: rel.relatieSubtype || "",
            referentielijstInstantie: rel.referentielijstInstantie || "",
            kleur: defaultKleur("relatie", rel.relatieSubtype || ""),
            velden,
            afgeleideVelden: afgeleideVeldenConvert(rel.afgeleideVelden),
            doelEntiteit: rel.doelEntiteit || "",
            // Kardinaliteiten en richting: de canonieke adapter leest ze uit data
            // (vanCanoniekModel), buildV3Relatie schrijft ze terug.
            ...(rel.bronKardinaliteit ? { bronKardinaliteit: rel.bronKardinaliteit } : {}),
            ...(rel.doelKardinaliteit ? { doelKardinaliteit: rel.doelKardinaliteit } : {}),
            ...(rel.directioneel ? { directioneel: true } : {}),
            // Afgeleide relatie (2026-10-10), zoals v3ModelNaarEditor.
            ...(rel.afgeleid ? { afgeleid: true, afleidingsregelTaal: rel.afleidingsregelTaal || "cel", afleidingsregel: rel.afleidingsregel || "" } : {}),
            ...(rel.geordend ? { geordend: true } : {}),
            naamLabelHeen: rel.naamLabelHeen || "",
            naamLabelTerug: rel.naamLabelTerug || "",
          },
        };
        diagramNodes.push({
          elementId: rel.naam,
          position: rel.positie || namedDiagPos.get(rel.naam) || { x: entIdx * 500 + 200, y: 170 },
        });

        // Dependency edges vanuit relatie-velden (met useEdges voor handles/hidden)
        addFieldDependencyEdges(velden, rel.naam, rel.velden || [], datatypeLookup, diagramEdges, rel.useEdges, enumLookup);
      }

      // ── Kies ASOC-patroon (met anker) of collapsed-patroon (eenvoudige edges) ──
      // Centrale beslissing via shared/asoc.js — single source of truth.
      const heeftRelVelden = isAsoc(rel);

      // Structurele edge: entiteit → relatie (eigenaar, altijd aanwezig voor roundtrip)
      const relEdge = {
        id: rel.id || `${ent.typenaam}->${rel.naam}`,
        source: ent.typenaam,
        target: rel.naam,
        data: {
          rolnaam: rel.naam,
          jsonRolnaam: rel.meervoud || rel.naam.toLowerCase(),
          momentvoorkomen: rel.momentvoorkomen || "meervoudig",
          kardinaliteit: rel.momentvoorkomen === "meervoudig" ? "0..*" : "0..1",
        },
      };
      structuralEdges.push(relEdge);

      if (heeftRelVelden) {
        // ── ASOC-patroon: A ── o ── B + o╌╌REL ──
        const ankerId = asocAnkerId(rel.naam);

        // Voeg ankerelement toe (eenmalig per relatie)
        if (!elements[ankerId]) {
          elements[ankerId] = {
            id: ankerId,
            naam: ankerId,
            type: "associatieAnker",
            domein: rel.domein || ent.domein || "",
            data: { relatieNaam: rel.naam },
          };
          // Bereken ankerpositie: midden tussen eigenaar-entiteit en doel-entiteit
          const entPos = ent.positie || namedDiagPos.get(ent.typenaam) || { x: entIdx * 500, y: 50 };
          const doelEnt = rel.doelEntiteit
            ? (v3Model.entiteiten || []).find((e) => e.typenaam === rel.doelEntiteit)
            : null;
          const doelPos = doelEnt?.positie
            || (rel.doelEntiteit ? namedDiagPos.get(rel.doelEntiteit) : null)
            || { x: entPos.x + 400, y: entPos.y };
          const ankerPos = rel.ankerPositie
            || namedDiagPos.get(ankerId)
            || { x: (entPos.x + doelPos.x) / 2, y: (entPos.y + doelPos.y) / 2 };
          diagramNodes.push({ elementId: ankerId, position: ankerPos });
        }

        // Edge 1: Entiteit → Anker (associatie, solid)
        // Het label wordt door MetamodelEdge nabij de bron-entiteit getekend,
        // dus toon hier de bronKardinaliteit (UML: "hoeveel bron-instanties
        // doen mee aan deze relatie").
        const bronKardinaliteit1 = rel.bronKardinaliteit
          || (rel.momentvoorkomen === "meervoudig" ? "0..*" : "0..1");
        diagramEdges.push({
          id: rel.id || `${ent.typenaam}->${ankerId}`,
          source: ent.typenaam,
          target: ankerId,
          type: "metamodel",
          sourceHandle: rel.sourceHandle || null,
          targetHandle: rel.targetHandle || null,
          data: {
            isAssociation: true,
            directioneel: rel.directioneel || false,
            rolnaam: "",
            jsonRolnaam: "",
            momentvoorkomen: "",
            kardinaliteit: bronKardinaliteit1,
          },
        });

        // Edge 2: Anker → Doel-entiteit (associatie, solid, optioneel directionele pijl)
        // Label wordt nabij de doel-entiteit getekend → doelKardinaliteit.
        if (rel.doelEntiteit) {
          const doelKardinaliteit2 = rel.doelKardinaliteit || "0..*";
          diagramEdges.push({
            id: rel.doelId || `${ankerId}->${rel.doelEntiteit}`,
            source: ankerId,
            target: rel.doelEntiteit,
            type: "metamodel",
            sourceHandle: rel.doelSourceHandle || null,
            targetHandle: rel.doelTargetHandle || null,
            data: {
              isAssociation: true,
              directioneel: rel.directioneel || false,
              rolnaam: "",
              jsonRolnaam: "",
              momentvoorkomen: "",
              kardinaliteit: rel.directioneel ? "" : doelKardinaliteit2,
            },
          });
        }

        // Edge 3: Anker ╌╌ Relatie-node (association class link, dashed)
        const classLinkId = rel.classLinkId || `${ankerId}-->${rel.naam}`;
        diagramEdges.push({
          id: classLinkId,
          source: ankerId,
          target: rel.naam,
          type: "metamodel",
          sourceHandle: rel.classLinkSourceHandle || "source-bottom",
          targetHandle: rel.classLinkTargetHandle || "target-top",
          data: {
            isAssociationClassLink: true,
            rolnaam: "",
            jsonRolnaam: "",
            momentvoorkomen: "",
            kardinaliteit: "",
          },
        });
      } else {
        // ── Collapsed-patroon: eenvoudige edges entiteit → REL → doelentiteit ──
        diagramEdges.push({
          ...relEdge,
          type: "metamodel",
          sourceHandle: rel.sourceHandle || null,
          targetHandle: rel.targetHandle || null,
        });

        // Doel-edge: relatie → doel-entiteit
        if (rel.doelEntiteit) {
          diagramEdges.push({
            id: rel.doelId || `${rel.naam}->${rel.doelEntiteit}`,
            source: rel.naam,
            target: rel.doelEntiteit,
            type: "metamodel",
            sourceHandle: rel.doelSourceHandle || null,
            targetHandle: rel.doelTargetHandle || null,
            data: {
              rolnaam: `→ ${rel.doelEntiteit}`,
              jsonRolnaam: rel.doelEntiteit.toLowerCase(),
              momentvoorkomen: "meervoudig",
              kardinaliteit: "0..*",
            },
          });
        }
      }

      // Binding edge: referentielijstInstantie → items-relatie (altijd, onafhankelijk van patroon)
      if (rel.referentielijstInstantie) {
        const instantieNodeId = `refinstantie_${rel.referentielijstInstantie}`;
        diagramEdges.push({
          id: rel.instantieId || `${rel.naam}-->instantie_${rel.referentielijstInstantie}`,
          source: instantieNodeId,
          target: rel.naam,
          type: "metamodel",
          sourceHandle: rel.instantieSourceHandle || null,
          targetHandle: rel.instantieTargetHandle || null,
          data: {
            isDependency: true,
            rolnaam: `⇢ ${rel.referentielijstInstantie}`,
            jsonRolnaam: "",
            momentvoorkomen: "",
            kardinaliteit: "",
          },
        });
      }
    });
  });

  // --- Domeinen verzamelen ---
  const domeinSet = new Set();
  for (const el of Object.values(elements)) {
    if (el.domein) domeinSet.add(el.domein);
  }
  const domains = [...domeinSet].sort((a, b) => {
    if (a === "register") return -1;
    if (b === "register") return 1;
    return a.localeCompare(b);
  });

  // --- Domein-metadata uit V3 domeinen-array ---
  const domainMeta = {};
  for (const d of (v3Model?.domeinen || [])) {
    if (!d?.naam) continue;
    const meta = {};
    if (d.versie) meta.versie = d.versie;
    if (d.beschrijving) meta.beschrijving = d.beschrijving;
    if (d.kleur) meta.kleur = d.kleur;
    if (d.prefix) meta.prefix = d.prefix;
    if (Object.keys(meta).length > 0) domainMeta[d.naam] = meta;
  }

  // --- Overzicht diagram (alle elementen) ---
  const diagrams = {
    [DEFAULT_DIAGRAM_ID]: {
      id: DEFAULT_DIAGRAM_ID,
      naam: "Overzicht",
      domein: null,
      nodes: diagramNodes,
      edges: diagramEdges,
      viewport: null,  // null → fitView wordt toegepast bij eerste render
    },
  };

  // --- A4-omgekeerd: import benoemde diagrammen uit V3 indien aanwezig ---
  // Elke V3Diagram entry wordt teruggevormd naar de store-vorm
  // { id, naam, domein, nodes:[{id, position:{x,y}, width?, height?}], edges:[{...}] }
  for (const v3Diag of v3Model?.diagrammen || []) {
    if (!v3Diag?.id) continue;
    if (v3Diag.id === DEFAULT_DIAGRAM_ID) continue; // Overzicht is afgeleid
    diagrams[v3Diag.id] = {
      id: v3Diag.id,
      naam: v3Diag.naam || v3Diag.id,
      domein: v3Diag.domein || null,
      nodes: (v3Diag.nodes || []).map((n) => {
        // Sla altijd op als { elementId, position } om consistent te zijn met
        // de rest van de codebase (buildFlowNodes en handleNodesChangeWrapped).
        if (!n.elementId) return null;  // skip nodes zonder ID (onkoppelbaar)
        const out = {
          elementId: n.elementId,
          position: { x: n.x || 0, y: n.y || 0 },
        };
        if (n.width != null) out.width = n.width;
        if (n.height != null) out.height = n.height;
        return out;
      }).filter(Boolean),
      edges: (v3Diag.edges || []).map((e) => {
        const out = {
          id: e.id,
          source: e.source,
          target: e.target,
        };
        if (e.sourceHandle) out.sourceHandle = e.sourceHandle;
        if (e.targetHandle) out.targetHandle = e.targetHandle;
        if (e.animated) out.animated = true;
        if (e.labelOffsets) {
          out.data = { ...(out.data || {}), labelOffsets: e.labelOffsets };
        }
        return out;
      }),
      viewport: null,
    };
  }

  // --- C8: notities en constraints importeren als element-types in de store ---
  // Notities: type "notitie", visueel als gele post-it.
  // Constraints: type "constraint", visueel als lichtblauwe rounded-rect.
  // ScopeRefs van constraints worden vertaald naar structuralEdges met data.kind="scope"
  // (altijd zichtbaar — kunnen niet verborgen worden in de UI).
  // Zowel elements[] als diagramNodes (Overzicht) worden gevuld zodat ze op
  // het canvas verschijnen na import.
  let notitieOffsetX = 0;
  for (const n of v3Model?.notities || []) {
    if (!n?.id) continue;
    const pos = n.positie ? { x: n.positie.x || 0, y: n.positie.y || 0 } : { x: 80 + notitieOffsetX, y: -120 };
    notitieOffsetX += 220;
    elements[n.id] = {
      id: n.id,
      naam: n.naam || n.id,
      type: "notitie",
      domein: n.domein || "",
      data: {
        tekst: n.tekst || "",
        kleur: n.kleur || "",
        breedte: n.breedte ?? null,
        hoogte: n.hoogte ?? null,
      },
    };
    // Voeg toe aan overzicht-diagram zodat het zichtbaar is op canvas
    diagramNodes.push({ elementId: n.id, position: pos });
    // ScopeRefs van notities → structurele edges (kind="scope")
    const notitieSeenTargets = new Set();
    for (const targetId of n.scopeRefs || []) {
      if (notitieSeenTargets.has(targetId)) continue;  // dedupliceer duplicaten
      notitieSeenTargets.add(targetId);
      structuralEdges.push({
        id: `scope-${n.id}-${targetId}`,
        source: n.id,
        target: targetId,
        data: { kind: "scope" },
      });
    }
  }
  let constraintOffsetX = 0;
  for (const c of v3Model?.constraints || []) {
    if (!c?.id) continue;
    const pos = c.positie ? { x: c.positie.x || 0, y: c.positie.y || 0 } : { x: 80 + constraintOffsetX, y: -220 };
    constraintOffsetX += 260;
    elements[c.id] = {
      id: c.id,
      naam: c.naam || c.id,
      type: "constraint",
      domein: c.domein || "",
      data: {
        expressie: c.expressie || "",
        taal: c.taal || "tekst",
        breedte: c.breedte ?? null,
        hoogte: c.hoogte ?? null,
      },
    };
    // Voeg toe aan overzicht-diagram zodat het zichtbaar is op canvas
    diagramNodes.push({ elementId: c.id, position: pos });
    // ScopeRefs → structurele edges (kind="scope", altijd zichtbaar)
    const constraintSeenTargets = new Set();
    for (const targetId of c.scopeRefs || []) {
      if (constraintSeenTargets.has(targetId)) continue;  // dedupliceer duplicaten
      constraintSeenTargets.add(targetId);
      structuralEdges.push({
        id: `scope-${c.id}-${targetId}`,
        source: c.id,
        target: targetId,
        data: { kind: "scope" },
      });
    }
  }

  // Model metadata
  const modelMeta = {
    bron: v3Full?.bron || "import",
    build_versie: v3Full?.build_versie || "",
    go_module: v3Full?.go_module || "",
    id: v3Full?.id || null,
    indiener: v3Full?.indiener || "",
    versie: v3Model?.versie || "v3",
    naam: v3Model?.naam || v3Full?.model_naam || "",
    beschrijving: v3Model?.beschrijving || v3Full?.model_beschrijving || "",
    // De envelop van /api/schema/model (en de fixtures) heet model_naam/model_beschrijving;
    // onthouden zodat de terugreis dezelfde sleutels schrijft.
    ...(v3Full?.model_naam ? { envelopNaam: true } : {}),
  };

  return { elements, structuralEdges, diagrams, domains, domainMeta, modelMeta };
}

// ─── Dependency edges helper ─────────────────────────────────

/**
 * Genereer dependency edges vanuit veld-referenties (enum, datatype, $ref).
 * Gebruikt useEdges uit het V3 model voor sourceHandle/targetHandle/hidden.
 * Deduplicatie op edge-ID voorkomt dubbele lijnen.
 */
function addFieldDependencyEdges(convertedVelden, parentId, rawVelden, datatypeLookup, edgesOut, useEdgesArr, enumLookup = {}) {
  // Bouw lookup: edge-ID → useEdge info (hidden, handles)
  const useEdgeMap = {};
  (useEdgesArr || []).forEach((ue) => {
    if (ue.id && !useEdgeMap[ue.id]) useEdgeMap[ue.id] = ue;
  });

  const seen = new Set();
  (rawVelden || []).forEach((v, i) => {
    if (v.enum && enumLookup[v.enum]) {
      const edgeId = `${parentId}-->${v.enum}`;
      if (!seen.has(edgeId)) {
        seen.add(edgeId);
        const ue = useEdgeMap[edgeId];
        edgesOut.push({
          id: edgeId,
          source: parentId,
          target: `enum_${v.enum}`,
          type: "metamodel",
          sourceHandle: ue?.sourceHandle || null,
          targetHandle: ue?.targetHandle || null,
          hidden: ue?.hidden || false,
          data: { isDependency: true, rolnaam: "", jsonRolnaam: "", momentvoorkomen: "", kardinaliteit: "" },
        });
      }
    }
    const dtNaam = v.datatype || (datatypeLookup[v.goType] ? v.goType : null);
    if (dtNaam) {
      const edgeId = `${parentId}--dt-->${dtNaam}`;
      if (!seen.has(edgeId)) {
        seen.add(edgeId);
        const ue = useEdgeMap[edgeId];
        edgesOut.push({
          id: edgeId,
          source: parentId,
          target: `dt_${dtNaam}`,
          type: "metamodel",
          sourceHandle: ue?.sourceHandle || null,
          targetHandle: ue?.targetHandle || null,
          hidden: ue?.hidden || false,
          data: { isDependency: true, rolnaam: "", jsonRolnaam: "", momentvoorkomen: "", kardinaliteit: "" },
        });
      }
    }
    const refNaam = v["$ref"] || v.refItemNaam || null;
    if (refNaam) {
      const edgeId = `${parentId}--ref-->${refNaam}`;
      if (!seen.has(edgeId)) {
        seen.add(edgeId);
        const ue = useEdgeMap[edgeId];
        edgesOut.push({
          id: edgeId,
          source: parentId,
          target: refNaam,
          type: "metamodel",
          sourceHandle: ue?.sourceHandle || null,
          targetHandle: ue?.targetHandle || null,
          hidden: ue?.hidden || false,
          data: { isDependency: true, rolnaam: "", jsonRolnaam: "", momentvoorkomen: "", kardinaliteit: "" },
        });
      }
    }
  });
}

// ─── Store → V3 Export ──────────────────────────────────────

// --- Inverse helpers ---

/**
 * Vertaal een store-veld terug naar V3Veld-formaat.
 * Inverse van convertV3Veld().
 */
function veldNaarV3(veld) {
  const v3 = { naam: veld.naam };
  if (veld.uuid) v3.uuid = veld.uuid;

  // GoType afleiden: enum → enumnaam, anders uit type/format
  v3.goType = veld.enumNaam
    ? veld.enumNaam
    : veldTypeNaarGoType(veld.type, veld.format, veld.verplicht);

  if (veld.verplicht === false && !v3.goType.startsWith("*")) {
    v3.goType = "*" + v3.goType;
  }
  // Verplicht true → geen pointer prefix
  if (veld.verplicht) {
    v3.goType = v3.goType.replace(/^\*/, "");
  }
  // V3.1-veld dat zonder goType binnenkwam: type/format/verplicht zeggen het al.
  if (veld.zonderGoType && (veld.type || veld.enumNaam)) delete v3.goType;

  // V3.1-sleutels (30-10): alleen die de bron had (of die een nieuw Studio-veld meekrijgt),
  // in de volgorde van V3Veld. De Go-codegen leest ze alleen als goType ontbreekt.
  const v31 = veld.v31Sleutels || [];
  if (v31.includes("type") && veld.type) v3.type = veld.type;
  if (v31.includes("format") && veld.format) v3.format = veld.format;
  if (v31.includes("verplicht")) v3.verplicht = veld.verplicht === true;
  if (veld.enumNaam) v3.enum = veld.enumNaam;
  if (veld.datatypeNaam) v3.datatype = veld.datatypeNaam;
  if (veld.refItemNaam) v3["$ref"] = veld.refItemNaam;
  if (veld.uniek) v3.uniek = veld.uniek;
  if (veld.description) v3.description = veld.description;
  if (veld.afgeleid) {
    v3.afgeleid = true;
    if (veld.afleidingsregelTaal) v3.afleidingsregelTaal = veld.afleidingsregelTaal;
    if (veld.afleidingsregel) v3.afleidingsregel = veld.afleidingsregel;
  }

  return v3;
}

/**
 * Inverse van goTypeNaarVeldType(): vertaal store type+format terug naar Go type.
 */
function veldTypeNaarGoType(type, format, verplicht) {
  if (format === "date") return "Date";
  if (format === "date-time") return "time.Time";
  switch (type) {
    case "integer": return "int";
    case "number": return format === "float64" ? "float64" : "float64";
    case "boolean": return "bool";
    case "string":
    default:
      return "string";
  }
}

/**
 * Vertaal store afgeleideVelden terug naar V3AfgeleidVeld[].
 */
function afgeleideVeldenNaarV3(arr) {
  return (arr || []).filter((av) => av.naam).map((av) => {
    const v3 = { naam: av.naam, goType: av.goType || "string" };
    if (av.description) v3.description = av.description;
    if (av.afleidingsregelTaal) v3.afleidingsregelTaal = av.afleidingsregelTaal;
    if (av.afleidingsregel) v3.afleidingsregel = av.afleidingsregel;
    if (av.isWeergaveVeld) v3.isWeergaveVeld = true;
    return v3;
  });
}

/**
 * Haal de positie van een element uit het overzicht-diagram.
 */
function elementPositie(diagrams, elementId) {
  const overzicht = diagrams?.[DEFAULT_DIAGRAM_ID];
  if (!overzicht) return undefined;
  const node = (overzicht.nodes || []).find((n) => n.elementId === elementId);
  return node?.position || undefined;
}

/**
 * Haal edge handle-data op uit het overzicht-diagram.
 */
function diagramEdgeData(diagrams, edgeId) {
  const overzicht = diagrams?.[DEFAULT_DIAGRAM_ID];
  if (!overzicht) return {};
  return (overzicht.edges || []).find((e) => e.id === edgeId) || {};
}

/**
 * Verzamel useEdges (dependency-edge layout) voor een element uit het diagram.
 * Zoekt alle dependency-edges die vanuit sourceId vertrekken en retourneert
 * ze als V3UseEdge-objecten (doel, id, sourceHandle, targetHandle, hidden).
 */
function collectUseEdges(diagrams, sourceId) {
  const overzicht = diagrams?.[DEFAULT_DIAGRAM_ID];
  if (!overzicht) return [];
  const depEdges = (overzicht.edges || []).filter(
    (e) => e.source === sourceId && e.data?.isDependency
  );
  if (!depEdges.length) return [];
  const seen = new Set();
  return depEdges.map((e) => {
    const ue = { doel: (e.target || "").replace(/^(enum_|dt_)/, ""), id: e.id };
    if (e.sourceHandle) ue.sourceHandle = e.sourceHandle;
    if (e.targetHandle) ue.targetHandle = e.targetHandle;
    if (e.hidden) ue.hidden = true;
    return ue;
  }).filter((ue) => {
    const key = JSON.stringify(ue);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// --- Main export: storeNaarV3Model ---

/**
 * Transformeer de Zustand store state naar V3 model JSON.
 * Inverse van v3ModelNaarStore().
 *
 * @param {object} state  - Volledige store state (elements, structuralEdges, diagrams, modelMeta)
 * @returns {object}        V3-compatibel model object
 */
export function storeNaarV3Model(state) {
  const { elements, structuralEdges = [], diagrams = {}, modelMeta, domains = [], domainMeta = {} } = state;

  // --- Groepeer elementen per type ---
  const entiteiten = [];
  const geElementen = {};   // id → element
  const relaties = {};      // id → element
  const enums = [];
  const datatypes = [];
  const refInstanties = [];

  for (const el of Object.values(elements)) {
    switch (el.type) {
      case "entiteit":
        entiteiten.push(el);
        break;
      case "gegevenselement":
        geElementen[el.id] = el;
        break;
      case "relatie":
        relaties[el.id] = el;
        break;
      case "enumeratie":
        enums.push(el);
        break;
      case "gegevenstype":
        datatypes.push(el);
        break;
      case "referentielijstInstantie":
        refInstanties.push(el);
        break;
    }
  }

  // --- Bouw parent → children lookup vanuit structuralEdges ---
  const kinderen = {};  // entiteitId → [{ edge, childEl }]
  for (const edge of structuralEdges) {
    const child = geElementen[edge.target] || relaties[edge.target];
    if (child) {
      if (!kinderen[edge.source]) kinderen[edge.source] = [];
      kinderen[edge.source].push({ edge, child });
    }
  }

  // --- Enums → V3 ---
  const v3Enums = enums.map((el) => {
    const goType = el.data?.naam || el.naam;
    const v3 = {
      goType,
      ...(el.data?.uuid ? { uuid: el.data.uuid } : {}),
      baseType: el.data?.baseType || "string",
      waarden: (el.data?.waarden || []).map((w) => ({
        constNaam: el.data?.constNamen?.[w] || maakConstNaam(goType, w),
        waarde: w,
      })),
    };
    if (el.domein) v3.domein = el.domein;
    const pos = elementPositie(diagrams, el.id);
    if (pos) v3.positie = pos;
    return v3;
  });

  // --- Datatypes → V3 ---
  const v3Datatypes = datatypes.map((el) => {
    const d = el.data || {};
    const v3 = {
      naam: d.naam || el.naam,
      ...(d.uuid ? { uuid: d.uuid } : {}),
      basistype: d.basistype || "string",
    };
    if (d.description) v3.description = d.description;
    if (d.format) v3.format = d.format;
    if (el.domein) v3.domein = el.domein;

    // Validatie: alleen als er waarden in zitten
    const val = d.validatie || {};
    const heeftValidatie = val.pattern || val.minLength != null || val.maxLength != null ||
      val.minimum != null || val.maximum != null || val.multipleOf != null ||
      val.foutmelding || (val.voorbeelden && val.voorbeelden.length) ||
      (val.regels && val.regels.length);
    if (heeftValidatie) v3.validatie = val;

    if (d.normalisatie) v3.normalisatie = d.normalisatie;

    const weer = d.weergave || {};
    const heeftWeergave = weer.placeholder || weer.inputMask || weer.prefix || weer.suffix;
    if (heeftWeergave) v3.weergave = weer;

    const pos = elementPositie(diagrams, el.id);
    if (pos) v3.positie = pos;
    return v3;
  });

  // --- ReferentielijstInstanties → V3 ---
  const v3RefInstanties = refInstanties.map((el) => {
    const d = el.data || {};
    const v3 = { systeemnaam: d.systeemnaam || el.naam, ...(d.uuid ? { uuid: d.uuid } : {}) };
    if (d.naam) v3.naam = d.naam;
    if (d.omschrijving) v3.omschrijving = d.omschrijving;
    if (el.domein) v3.domein = el.domein;
    const pos = elementPositie(diagrams, el.id);
    if (pos) v3.positie = pos;
    return v3;
  });

  // --- Generalisatie-lookup: entiteitId → supertype-entiteitId ---
  const supertypeLookup = {};  // source → target (child → parent)
  const generalisatieLabels = {}; // source → { naamLabelHeen, naamLabelTerug }
  const overzichtEdges = diagrams?.[DEFAULT_DIAGRAM_ID]?.edges || [];
  for (const e of overzichtEdges) {
    if (e.data?.isGeneralization && e.source && e.target) {
      supertypeLookup[e.source] = e.target;
      generalisatieLabels[e.source] = {
        naamLabelHeen: e.data.naamLabelHeen || "",
        naamLabelTerug: e.data.naamLabelTerug || "",
      };
    }
  }

  // --- Entiteiten → V3 (met geneste GE's en relaties via structuralEdges) ---
  const gebruikteRelaties = new Set();

  const v3Entiteiten = entiteiten.map((ent) => {
    const d = ent.data || {};
    const v3Ent = {
      typenaam: d.typenaam || ent.naam,
      ...(d.uuid ? { uuid: d.uuid } : {}),
      meervoud: d.meervoud || "",
    };
    if (d.description) v3Ent.description = d.description;
    if (ent.domein) v3Ent.domein = ent.domein;
    if (d.entiteitSubtype) v3Ent.entiteitSubtype = d.entiteitSubtype;
    if (d.isMaterieel) v3Ent.isMaterieel = true;
    Object.assign(v3Ent, tijdprecisieVan(d));
    if (d.kleur) v3Ent.kleur = d.kleur;

    // Generalisatie: supertype afleiden uit diagram-edge
    const supertype = supertypeLookup[ent.id];
    if (supertype) {
      const superEl = elements[supertype];
      v3Ent.erft = superEl?.data?.typenaam || supertype;
      const genLabels = generalisatieLabels[ent.id] || {};
      if (genLabels.naamLabelHeen) v3Ent.naamLabelHeen = genLabels.naamLabelHeen;
      if (genLabels.naamLabelTerug) v3Ent.naamLabelTerug = genLabels.naamLabelTerug;
    }

    const pos = elementPositie(diagrams, ent.id);
    if (pos) v3Ent.positie = pos;

    const afgeleid = afgeleideVeldenNaarV3(d.afgeleideVelden);
    if (afgeleid.length) v3Ent.afgeleideVelden = afgeleid;

    // Verwerk kinderen (GE's en relaties)
    const kids = kinderen[ent.id] || [];
    const v3GEs = [];
    const v3Rels = [];

    for (const { edge, child } of kids) {
      const cd = child.data || {};
      const edgeData = edge.data || {};
      const diagEdge = diagramEdgeData(diagrams, edge.id);

      if (child.type === "gegevenselement") {
        const v3GE = {
          naam: cd.klassenaam || child.naam,
          ...(cd.uuid ? { uuid: cd.uuid } : {}),
          meervoud: cd.meervoud || edgeData.jsonRolnaam || "",
          momentvoorkomen: edgeData.momentvoorkomen || "enkelvoudig",
        };
        if (cd.description) v3GE.description = cd.description;
        if (child.domein && (child.domein !== ent.domein || cd.domeinExpliciet)) v3GE.domein = child.domein;
        if (cd.isMaterieel) v3GE.isMaterieel = true;
        Object.assign(v3GE, tijdprecisieVan(cd));
        if (cd.naamLabelHeen) v3GE.naamLabelHeen = cd.naamLabelHeen;
        if (cd.naamLabelTerug) v3GE.naamLabelTerug = cd.naamLabelTerug;

        const gePos = elementPositie(diagrams, child.id);
        if (gePos) v3GE.positie = gePos;

        // Velden
        const velden = (cd.velden || []).map(veldNaarV3);
        if (velden.length) v3GE.velden = velden;

        const geAfgeleid = afgeleideVeldenNaarV3(cd.afgeleideVelden);
        if (geAfgeleid.length) v3GE.afgeleideVelden = geAfgeleid;

        // Edge handle informatie bewaren voor roundtrip
        if (diagEdge.sourceHandle) v3GE.sourceHandle = diagEdge.sourceHandle;
        if (diagEdge.targetHandle) v3GE.targetHandle = diagEdge.targetHandle;

        // UseEdges: dependency-edge layout (handles + hidden) bewaren
        const geUseEdges = collectUseEdges(diagrams, child.id);
        if (geUseEdges.length) v3GE.useEdges = geUseEdges;

        v3GEs.push(v3GE);
      } else if (child.type === "relatie") {
        if (gebruikteRelaties.has(child.id)) {
          // Relatie al verwerkt via andere entiteit; voeg alleen de structurele info toe
          v3Rels.push(buildV3Relatie(child, edgeData, diagEdge, diagrams, ent.domein));
        } else {
          gebruikteRelaties.add(child.id);
          v3Rels.push(buildV3Relatie(child, edgeData, diagEdge, diagrams, ent.domein));
        }
      }
    }

    if (v3GEs.length) v3Ent.gegevenselementen = v3GEs;
    if (v3Rels.length) v3Ent.relaties = v3Rels;

    return v3Ent;
  });

  // --- Stel het V3 model samen ---
  const v3Model = {
    versie: modelMeta?.versie || "v3",
  };
  if (modelMeta?.naam) {
    v3Model.naam = modelMeta.naam;
  } else if (modelMeta?.bron) {
    v3Model.naam = "IDE export";
  }
  if (modelMeta?.beschrijving) {
    v3Model.beschrijving = modelMeta.beschrijving;
  }
  if (v3Datatypes.length) v3Model.datatypes = v3Datatypes;
  if (v3Enums.length) v3Model.enums = v3Enums;
  if (v3RefInstanties.length) v3Model.referentielijstInstanties = v3RefInstanties;
  v3Model.entiteiten = v3Entiteiten;

  // --- Domeinen met metadata (versie, beschrijving, kleur, prefix) ---
  const v3Domeinen = domains
    .map((naam) => {
      const meta = domainMeta[naam] || {};
      const d = { naam };
      if (meta.versie) d.versie = meta.versie;
      if (meta.beschrijving) d.beschrijving = meta.beschrijving;
      if (meta.kleur) d.kleur = meta.kleur;
      if (meta.prefix) d.prefix = meta.prefix;
      return d;
    })
    .filter((d) => d.versie || d.beschrijving || d.kleur || d.prefix);
  if (v3Domeinen.length) v3Model.domeinen = v3Domeinen;

  // --- A4-omgekeerd: benoemde diagrammen exporteren (skip Overzicht; dat is afgeleid) ---
  // Iedere diagram-entry uit de store wordt vertaald naar een V3Diagram met nodes en edges.
  // De Overzicht (DEFAULT_DIAGRAM_ID) is afgeleid van structuralEdges en wordt niet geëxporteerd
  // — die wordt bij import gereconstrueerd.
  const v3Diagrammen = [];
  for (const [diagId, diag] of Object.entries(diagrams)) {
    if (diagId === DEFAULT_DIAGRAM_ID) continue;
    if (!diag) continue;
    const v3Diag = {
      id: diagId,
      naam: diag.naam || diagId,
      nodes: (diag.nodes || []).map((n) => {
        const out = {
          // Diagram-nodes worden opgeslagen als { elementId, position } in Zustand;
          // vang ook het legacy-formaat { id, position } op voor robustheid.
          elementId: n.elementId || n.id,
          x: n.position?.x ?? 0,
          y: n.position?.y ?? 0,
        };
        if (n.width != null) out.width = n.width;
        if (n.height != null) out.height = n.height;
        return out;
      }),
      edges: (diag.edges || []).map((e) => {
        const out = {
          id: e.id,
          source: e.source,
          target: e.target,
        };
        if (e.sourceHandle) out.sourceHandle = e.sourceHandle;
        if (e.targetHandle) out.targetHandle = e.targetHandle;
        if (e.animated) out.animated = true;
        // B5: per-edge label-offsets meenemen als ze gezet zijn
        if (e.data?.labelOffsets) {
          const lo = e.data.labelOffsets;
          const labelOffsets = {};
          if (lo.heen && (lo.heen.x || lo.heen.y)) labelOffsets.heen = { x: lo.heen.x || 0, y: lo.heen.y || 0 };
          if (lo.terug && (lo.terug.x || lo.terug.y)) labelOffsets.terug = { x: lo.terug.x || 0, y: lo.terug.y || 0 };
          if (Object.keys(labelOffsets).length) out.labelOffsets = labelOffsets;
        }
        return out;
      }),
    };
    if (diag.domein) v3Diag.domein = diag.domein;
    v3Diagrammen.push(v3Diag);
  }
  if (v3Diagrammen.length) v3Model.diagrammen = v3Diagrammen;

  // --- C8: notities en constraints exporteren ---
  // Notities en constraints leven als eigen element-types in de store
  // (`type: "notitie"` / `type: "constraint"`). Hun visuele positie wordt
  // opgezocht in ALLE diagrammen (prioriteit: overzicht, daarna eerste gevonden).
  // Dit voorkomt dat notities/constraints die in een ander diagram zijn aangemaakt
  // geen positie krijgen in de export.
  const posLookup = new Map();
  // Doorloop alle diagrams; laadt as-last-wins, zodat overzicht wint als het
  // ook in het overzicht staat (want overzicht wordt als EERSTE geladen).
  for (const [, diag] of Object.entries(diagrams)) {
    for (const dn of diag?.nodes || []) {
      const key = dn.elementId || dn.id;
      if (key && dn.position && !posLookup.has(key)) {
        posLookup.set(key, dn.position);
      }
    }
  }
  // Overschrijf met de positie uit het overzicht-diagram als die aanwezig is
  // (overzicht is de canonical bron voor de V3 export)
  for (const dn of diagrams[DEFAULT_DIAGRAM_ID]?.nodes || []) {
    const key = dn.elementId || dn.id;
    if (key && dn.position) posLookup.set(key, dn.position);
  }

  const v3Notities = [];
  const v3Constraints = [];
  for (const el of Object.values(elements)) {
    if (!el) continue;
    if (el.type === "notitie") {
      const pos = posLookup.get(el.id);
      const n = {
        id: el.id,
        tekst: el.data?.tekst || "",
      };
      // Exporteer naam alleen als die door de gebruiker is ingesteld (≠ auto-ID)
      if (el.naam && el.naam !== el.id) n.naam = el.naam;
      if (el.domein) n.domein = el.domein;
      if (pos) n.positie = { x: pos.x || 0, y: pos.y || 0 };
      if (el.data?.kleur) n.kleur = el.data.kleur;
      if (el.data?.breedte != null) n.breedte = el.data.breedte;
      if (el.data?.hoogte != null) n.hoogte = el.data.hoogte;
      // ScopeRefs: alle scope-edges van deze notitie naar andere elementen
      const nScopeRefs = [...new Set(
        (structuralEdges || [])
          .filter((e) => e.source === el.id && e.data?.kind === "scope")
          .map((e) => e.target)
      )];
      if (nScopeRefs.length) n.scopeRefs = nScopeRefs;
      v3Notities.push(n);
    } else if (el.type === "constraint") {
      const pos = posLookup.get(el.id);
      const c = {
        id: el.id,
        expressie: el.data?.expressie || "",
      };
      if (el.naam) c.naam = el.naam;
      if (el.data?.taal) c.taal = el.data.taal;
      if (el.domein) c.domein = el.domein;
      if (pos) c.positie = { x: pos.x || 0, y: pos.y || 0 };
      if (el.data?.breedte != null) c.breedte = el.data.breedte;
      if (el.data?.hoogte != null) c.hoogte = el.data.hoogte;
      // ScopeRefs uit structuralEdges met kind="scope" en source=this constraint
      const scopeRefs = [...new Set(
        (structuralEdges || [])
          .filter((e) => e.source === el.id && e.data?.kind === "scope")
          .map((e) => e.target)
      )];
      if (scopeRefs.length) c.scopeRefs = scopeRefs;
      v3Constraints.push(c);
    }
  }
  if (v3Notities.length) v3Model.notities = v3Notities;
  if (v3Constraints.length) v3Model.constraints = v3Constraints;

  // Wrap in het top-level formaat dat de API verwacht
  return {
    versie: modelMeta?.versie || "v3",
    bron: "ide",
    build_versie: modelMeta?.build_versie || "",
    go_module: modelMeta?.go_module || "",
    indiener: modelMeta?.indiener || "IDE",
    ...(modelMeta?.envelopNaam && modelMeta?.naam ? { model_naam: modelMeta.naam } : {}),
    ...(modelMeta?.envelopNaam && modelMeta?.beschrijving ? { model_beschrijving: modelMeta.beschrijving } : {}),
    model: v3Model,
  };
}

/**
 * Bouw een V3Relatie object vanuit een store-element + edge data.
 */
function buildV3Relatie(child, edgeData, diagEdge, diagrams, parentDomein) {
  const cd = child.data || {};
  const v3Rel = {
    naam: cd.klassenaam || child.naam,
    ...(cd.uuid ? { uuid: cd.uuid } : {}),
    meervoud: cd.meervoud || edgeData.jsonRolnaam || "",
    momentvoorkomen: edgeData.momentvoorkomen || "meervoudig",
    doelEntiteit: cd.doelEntiteit || "",
  };
  if (cd.description) v3Rel.description = cd.description;
  if (child.domein && (child.domein !== parentDomein || cd.domeinExpliciet)) v3Rel.domein = child.domein;
  if (cd.relatieSubtype) v3Rel.relatieSubtype = cd.relatieSubtype;
  if (cd.referentielijstInstantie) v3Rel.referentielijstInstantie = cd.referentielijstInstantie;
  if (cd.isMaterieel) v3Rel.isMaterieel = true;
  Object.assign(v3Rel, tijdprecisieVan(cd));
  if (cd.naamLabelHeen) v3Rel.naamLabelHeen = cd.naamLabelHeen;
  if (cd.naamLabelTerug) v3Rel.naamLabelTerug = cd.naamLabelTerug;
  if (cd.directioneel) v3Rel.directioneel = true;
  // Kardinaliteiten alleen als ze afwijken van wat momentvoorkomen al zegt (bron)
  // resp. de standaard "0..*" (doel): zo blijft een model zonder ze byte-gelijk.
  const standaardBron = v3Rel.momentvoorkomen === "meervoudig" ? "0..*" : "0..1";
  if (cd.bronKardinaliteit && cd.bronKardinaliteit !== standaardBron) v3Rel.bronKardinaliteit = cd.bronKardinaliteit;
  if (cd.doelKardinaliteit && cd.doelKardinaliteit !== "0..*") v3Rel.doelKardinaliteit = cd.doelKardinaliteit;
  // {ordered} (V3Relatie.geordend sinds de backend van 2026-10-11).
  if (cd.geordend) v3Rel.geordend = true;
  // Afgeleide relatie (2026-10-10): geen tabel, leesbaar via de regel (codegen).
  if (cd.afgeleid) {
    v3Rel.afgeleid = true;
    v3Rel.afleidingsregelTaal = cd.afleidingsregelTaal || "cel";
    if (cd.afleidingsregel) v3Rel.afleidingsregel = cd.afleidingsregel;
  }

  const relPos = elementPositie(diagrams, child.id);
  if (relPos) v3Rel.positie = relPos;

  // Een afgeleide relatie heeft geen eigen velden: de backend weigert ze
  // (validateV3Model). De Studio laat het compartiment wel bestaan (geërfd van
  // gegevenselement); bij export blijven de velden dus achter.
  if (!cd.afgeleid) {
    const velden = (cd.velden || []).map(veldNaarV3);
    if (velden.length) v3Rel.velden = velden;

    const afgeleid = afgeleideVeldenNaarV3(cd.afgeleideVelden);
    if (afgeleid.length) v3Rel.afgeleideVelden = afgeleid;
  }

  // Edge handles voor roundtrip
  if (diagEdge.sourceHandle) v3Rel.sourceHandle = diagEdge.sourceHandle;
  if (diagEdge.targetHandle) v3Rel.targetHandle = diagEdge.targetHandle;

  // Anker-positie bewaren voor ASOC roundtrip (anker_<naam> node in overzicht-diagram)
  const ankerPos = elementPositie(diagrams, `anker_${cd.klassenaam || child.naam}`);
  if (ankerPos) v3Rel.ankerPositie = ankerPos;

  // UseEdges: dependency-edge layout (handles + hidden) bewaren
  const relUseEdges = collectUseEdges(diagrams, child.id);
  if (relUseEdges.length) v3Rel.useEdges = relUseEdges;

  return v3Rel;
}

// ─── Ruwe editor-graaf → Store (lossless, geen V3-tussenstap) ─────────────
//
// Wordt gebruikt voor textuele UML-imports (Mermaid / PlantUML / XMI) na
// `rawUMLNaarEditor`. Doel: zoveel mogelijk uit de bron op het canvas
// krijgen, ook als het (nog) niet metamodel-conform is. De modelleur
// refactort daarna met B5/B6/B7 (cast naar GE, splits entiteit, promoot
// relatie tot associatieklasse) tot het model V3-exporteerbaar is.
//
// Bewust géén transformaties:
// - velden op een entiteit-node blijven op het entiteit-element staan;
// - directe entiteit→entiteit edges worden gewone structurele edges;
// - generalisatie blijft een edge met `isGeneralization`.
// Validatie tegen het V3-metamodel gebeurt pas bij export/build, zie
// `valideerVoorV3()`.

/**
 * Genereer een unieke element-id (basisnaam + suffix bij collision).
 */
function uniekeId(basis, gebruikt) {
  let id = basis;
  let n = 2;
  while (gebruikt.has(id)) {
    id = `${basis}_${n++}`;
  }
  gebruikt.add(id);
  return id;
}

/**
 * Map een editor-node (uit `rawUMLNaarEditor`) naar een store-element.
 * Behoudt typenaam, velden, kleur, isMaterieel, subtypes — alles wat de
 * inspector nodig heeft. Geen veld wordt weggegooid.
 */
function rawNodeNaarElement(node, idOverride) {
  const data = node.data || {};
  const naam = data.typenaam || data.naam || data.systeemnaam || node.id;
  const id = idOverride || naam;
  // Bepaal metatype (top-level én in data) zodat refactor-acties (B5/B6/B7)
  // en de inspector hetzelfde veld kunnen lezen als bij een V3-import.
  // node.type is door rawUMLNaarEditor gezet op "entiteit" / "enumeratie" /
  // "gegevenstype" / "referentielijstInstantie"; voor losse GE/relatie nodes
  // valt het terug op data.metatype.
  const metatype = data.metatype || node.type || "entiteit";
  const baseEl = {
    id,
    naam,
    type: node.type,
    metatype,
    domein: data.domein || "",
    data: { ...data, typenaam: naam, klassenaam: naam, metatype },
  };
  return baseEl;
}

/**
 * Transformeer een ruwe editor-graaf (uit rawUMLNaarEditor) naar IDE-store
 * shape — lossless. Eén overzicht-diagram met alle nodes + edges en de
 * posities die rawUMLNaarEditor heeft uitgedeeld.
 *
 * @param {{nodes: Array, edges: Array}} graaf
 * @param {{ bron?: string, naam?: string, beschrijving?: string }} [opts]
 * @returns {{ elements, structuralEdges, diagrams, domains, domainMeta, modelMeta }}
 */
export function rawEditorNaarStore(graaf, opts = {}) {
  const ruwNodes = graaf?.nodes || [];
  const ruwEdges = graaf?.edges || [];

  const elements = {};
  const structuralEdges = [];
  const diagramNodes = [];
  const diagramEdges = [];

  // node.id (react-flow) → store-element-id (naam-gebaseerd)
  const nodeIdNaarElementId = new Map();
  const gebruikt = new Set();

  for (const node of ruwNodes) {
    const data = node.data || {};
    const basis = String(data.typenaam || data.naam || data.systeemnaam || node.id).trim() || "naamloos";
    const elementId = uniekeId(basis, gebruikt);
    nodeIdNaarElementId.set(node.id, elementId);
    elements[elementId] = rawNodeNaarElement(node, elementId);
    diagramNodes.push({
      elementId,
      position: node.position || { x: 0, y: 0 },
    });
  }

  for (const edge of ruwEdges) {
    const source = nodeIdNaarElementId.get(edge.source);
    const target = nodeIdNaarElementId.get(edge.target);
    if (!source || !target) continue; // dangling edge — sla over
    const edgeData = edge.data || {};
    const id = edge.id || `edge_${source}_${target}_${structuralEdges.length}`;
    const structEdge = {
      id,
      source,
      target,
      data: { ...edgeData },
    };
    structuralEdges.push(structEdge);
    diagramEdges.push({
      ...structEdge,
      type: edge.type || "metamodel",
      sourceHandle: edge.sourceHandle || null,
      targetHandle: edge.targetHandle || null,
    });
  }

  // Domeinen verzamelen (zoals v3ModelNaarStore)
  const domeinSet = new Set();
  for (const el of Object.values(elements)) {
    if (el.domein) domeinSet.add(el.domein);
  }
  const domains = [...domeinSet].sort((a, b) => {
    if (a === "register") return -1;
    if (b === "register") return 1;
    return a.localeCompare(b);
  });

  const diagrams = {
    [DEFAULT_DIAGRAM_ID]: {
      id: DEFAULT_DIAGRAM_ID,
      naam: "Overzicht (import)",
      domein: null,
      nodes: diagramNodes,
      edges: diagramEdges,
      viewport: null,
    },
  };

  const modelMeta = {
    bron: opts.bron || "raw-editor-import",
    build_versie: "",
    go_module: "",
    id: null,
    indiener: "",
    versie: "raw",
    naam: opts.naam || "",
    beschrijving: opts.beschrijving || "",
  };

  return {
    elements,
    structuralEdges,
    diagrams,
    domains,
    domainMeta: {},
    modelMeta,
  };
}

/**
 * Valideer een store-state tegen het V3-metamodel. Retourneert een lijst
 * overtredingen ([{elementId, type, regel, boodschap, fixHint}]) — leeg
 * betekent: klaar voor V3-export. UI gebruikt dit om bij "Exporteer V3" en
 * "Publiceer / Rebuild" een overzicht te tonen, met directe links naar de
 * refactor-actie (B5/B6/B7).
 *
 * Regels:
 *  - V3-001: een entiteit mag geen `velden` hebben → splits met B6 of cast
 *    individuele velden naar GE met B5.
 *  - V3-002: een directe edge entiteit→entiteit (zonder GE/relatie/anker
 *    ertussen, en niet `isGeneralization` of `isDependency`) is geen geldig
 *    metamodel-construct → promoot tot associatieklasse met B7.
 *
 * @param {object} state - { elements, structuralEdges, ... }
 * @returns {Array<{elementId?:string, edgeId?:string, regel:string, boodschap:string, fixHint:string}>}
 */
export function valideerVoorV3(state) {
  const overtredingen = [];
  const elements = state?.elements || {};
  const edges = state?.structuralEdges || [];

  // V3-001: velden op entiteit
  for (const el of Object.values(elements)) {
    if (el?.type !== "entiteit") continue;
    const velden = el?.data?.velden || [];
    if (velden.length > 0) {
      overtredingen.push({
        elementId: el.id,
        regel: "V3-001",
        boodschap: `Entiteit "${el.naam}" heeft ${velden.length} losse veld(en); V3 staat alleen velden op GE/relatie toe.`,
        fixHint: "Gebruik B6 'Splits entiteit' (rechtermuisknop) of B5 'Cast veld naar GE' per veld.",
      });
    }
  }

  // V3-002: directe edges entiteit→entiteit zonder geldig tussen-element
  for (const edge of edges) {
    const src = elements[edge.source];
    const tgt = elements[edge.target];
    if (!src || !tgt) continue;
    if (src.type !== "entiteit" || tgt.type !== "entiteit") continue;
    const d = edge.data || {};
    if (d.isGeneralization || d.isDependency) continue;
    overtredingen.push({
      edgeId: edge.id,
      regel: "V3-002",
      boodschap: `Directe edge tussen entiteiten "${src.naam}" en "${tgt.naam}" is geen geldig V3-construct.`,
      fixHint: "Gebruik B7 'Promoot tot associatieklasse' (rechtermuisknop op de edge).",
    });
  }

  return overtredingen;
}

/**
 * Exporteer de volledige store state als IDE JSON (model + diagrammen + meta).
 * Dit is het "IDE export" format, niet het V3 API format.
 *
 * Associatie-anker elementen (type=associatieAnker) worden bewust NIET
 * geëxporteerd in `elements`: ze zijn pure viewmodel-state, afleidbaar uit de
 * relatie via {@link relatieVorm}. Hun posities blijven wel bewaard in
 * `diagrams[*].nodes` (gebruikerswaarde) en worden bij import opnieuw aan
 * `elements` toegevoegd door {@link importStoreFromJson}.
 */
export function exportStoreAsJson(state) {
  const elementsZonderAnker = {};
  for (const [id, el] of Object.entries(state.elements || {})) {
    if (el?.type === "associatieAnker") continue; // viewmodel-only
    elementsZonderAnker[id] = el;
  }
  return {
    _format: "ide-v1",
    modelMeta: state.modelMeta,
    elements: elementsZonderAnker,
    structuralEdges: state.structuralEdges,
    diagrams: state.diagrams,
    domains: state.domains,
    domainMeta: state.domainMeta || {},
  };
}

/**
 * Importeer een eerder geëxporteerde IDE JSON.
 *
 * Reconstrueert associatie-anker elementen op basis van anker-nodes die in
 * `diagrams[*].nodes` voorkomen (positie blijft zo behouden). Voor de
 * data-eigenschap `relatieNaam` halen we het achtervoegsel uit het anker-id
 * (`anker_<relNaam>`).
 */
export function importStoreFromJson(json) {
  if (json?._format !== "ide-v1") {
    throw new Error("Onbekend export-format. Verwacht _format: 'ide-v1'.");
  }
  const elements = { ...(json.elements || {}) };
  const diagrams = json.diagrams || {};

  // Reconstrueer associatie-anker elementen vanuit diagram-nodes.
  // Verzamel alle anker-IDs die in een diagram voorkomen.
  const ankerIds = new Set();
  for (const diagram of Object.values(diagrams)) {
    for (const node of (diagram?.nodes || [])) {
      if (typeof node?.elementId === "string" && node.elementId.startsWith("anker_")) {
        ankerIds.add(node.elementId);
      }
    }
  }
  for (const ankerId of ankerIds) {
    if (elements[ankerId]) continue; // al aanwezig (vreemd, maar respecteer)
    const relatieNaam = ankerId.slice("anker_".length);
    const relEl = elements[relatieNaam];
    elements[ankerId] = {
      id: ankerId,
      naam: ankerId,
      type: "associatieAnker",
      domein: relEl?.domein || "",
      data: { relatieNaam },
    };
  }

  return {
    elements,
    structuralEdges: json.structuralEdges || [],
    diagrams,
    domains: json.domains || [],
    domainMeta: json.domainMeta || {},
    modelMeta: json.modelMeta || null,
  };
}

// ─── Domein-filtering en merge helpers ──────────────────────

/**
 * Filter store-data tot alleen elementen van het opgegeven domein.
 * Behoudt structuralEdges waarvan beide kanten in het domein zitten.
 * Behoudt diagrammen van dat domein.
 *
 * @param {Object} storeData  - Volledige store state (elements, structuralEdges, diagrams, domains, domainMeta)
 * @param {string} domein     - Domeinnaam om te filteren
 * @returns {Object} Gefilterde store-data
 */
export function filterStoreByDomein(storeData, domein) {
  const elements = {};
  const elementIds = new Set();

  for (const [id, el] of Object.entries(storeData.elements || {})) {
    if (el.domein === domein) {
      elements[id] = el;
      elementIds.add(id);
    }
  }

  // structuralEdges: behoud als source EN target in het domein zitten
  const structuralEdges = (storeData.structuralEdges || []).filter(
    (e) => elementIds.has(e.source) && elementIds.has(e.target)
  );

  // Diagrammen: alleen die met dit domein
  const diagrams = {};
  for (const [id, d] of Object.entries(storeData.diagrams || {})) {
    if (d.domein === domein) {
      diagrams[id] = d;
    }
  }

  return {
    elements,
    structuralEdges,
    diagrams,
    domains: [domein],
    domainMeta: { [domein]: (storeData.domainMeta || {})[domein] || {} },
    modelMeta: storeData.modelMeta,
  };
}

/**
 * Merge (domein-vervang): verwijder alle elementen van het opgegeven domein uit
 * de bestaande state en voeg de nieuwe elementen in. Overige domeinen blijven intact.
 *
 * @param {Object} bestaandState  - Huidige store state
 * @param {Object} nieuwStoreData - Nieuwe (gefilterde) store-data voor het domein
 * @param {string} domein         - Domeinnaam die vervangen wordt
 * @returns {Object} Gemerged store state
 */
export function mergeStoreDomein(bestaandState, nieuwStoreData, domein) {
  // Verwijder alle elementen van het domein uit de bestaande state
  const elements = {};
  for (const [id, el] of Object.entries(bestaandState.elements || {})) {
    if (el.domein !== domein) elements[id] = el;
  }
  // Voeg nieuwe elementen toe
  for (const [id, el] of Object.entries(nieuwStoreData.elements || {})) {
    elements[id] = el;
  }

  const bestaandeIds = new Set(Object.keys(elements));

  // structuralEdges: verwijder die van het domein, voeg nieuwe toe
  const oudEdges = (bestaandState.structuralEdges || []).filter((e) => {
    const srcEl = bestaandState.elements?.[e.source];
    const tgtEl = bestaandState.elements?.[e.target];
    return !(srcEl?.domein === domein || tgtEl?.domein === domein);
  });
  // Voeg nieuwe edges toe (alleen als beide kanten bestaan)
  const nieuweEdges = (nieuwStoreData.structuralEdges || []).filter(
    (e) => bestaandeIds.has(e.source) && bestaandeIds.has(e.target)
  );

  // Diagrammen: verwijder domein-diagrammen, voeg nieuwe toe
  const diagrams = {};
  for (const [id, d] of Object.entries(bestaandState.diagrams || {})) {
    if (d.domein !== domein) diagrams[id] = d;
  }
  for (const [id, d] of Object.entries(nieuwStoreData.diagrams || {})) {
    diagrams[id] = d;
  }

  // Domains: behoud unieke set
  const domainSet = new Set([...(bestaandState.domains || []), ...(nieuwStoreData.domains || [])]);

  // DomainMeta: merge
  const domainMeta = { ...(bestaandState.domainMeta || {}), ...(nieuwStoreData.domainMeta || {}) };

  return {
    elements,
    structuralEdges: [...oudEdges, ...nieuweEdges],
    diagrams,
    domains: [...domainSet],
    domainMeta,
    modelMeta: bestaandState.modelMeta,
  };
}
