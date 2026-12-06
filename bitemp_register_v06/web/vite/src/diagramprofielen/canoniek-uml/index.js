// @ts-check
/**
 * canoniek-uml — het eerste diagramprofiel: het canonieke datamodel
 * (Entiteit, GE, REL, enumeraties, …) als DiagramType-configuratie.
 *
 * Fase 1: read-only spiegel (adapter.js beeldt useModelStore af).
 * Fase 2: bewerken — `fieldTypes` hebben editor-regels (gegenereerde
 * inspector), er zijn kale **connector-typen** (compositie, generalisatie,
 * «use») met verbindingsregels en `edgePresentatie`, en `taakbalken`
 * beschrijft de "Maken"- en "Verbinding"-balken.
 *
 * Fase 3B: `relatie` is een echt `isConnector`-type; de adapter vouwt de
 * oude REL-node + anker + edges terug tot één connector-element, en de core
 * materialiseert het ASOC-patroon zelf (het anker is een synthetische node
 * van de canvas — geen elementtype meer).
 *
 * Kleuren komen overeen met defaultKleur() in umleditor/metamodel/types.js.
 */
import { startNaam } from "../../diagramcore/types/startNaam.js";
import { naamBotsingen, domeinVanElement } from "./uniekeNamen.js";
import { vouwOudeComposities, hernoemGebruikLabels, GEBRUIKT_LABEL } from "./migratie.js";
import { vouwOudeGeneralisaties, synchroniseerGebruik, herstelRefTypeLabels } from "./afgeleideConnectoren.js";
import { registreerDiagramType, getDiagramType } from "../../diagramcore/types/typeRegistry.js";
import { normaliseerErfenis } from "../../diagramcore/types/erfenis.js";
import { berekenAutoLayout } from "../../umleditor/metamodel/autoLayout.js";

export const CANONIEK_UML_ID = "canoniek-uml";

/**
 * FieldTypes met hun PropertyTypes (metamodel, vierde iteratie): declaratief
 * {key, datatype, referenceTypes?}; de widget volgt uit de datatype-registry.
 * `TYPE_REFS` = de vier soorten kandidaten voor een attribuuttype.
 */
// "reflijst" (08-11, plan Referentielijst-instanties §8): de items-relatie (item → Referentielijst)
// is het pseudo-gegevenstype van een veld; vóór "refitem" (de item-entiteit, overgang).
const TYPE_REFS = ["basistype", "gegevenstype", "enumeratie", "reflijst", "refitem"];

/** @type {import("../../diagramcore/types/schema.js").FieldType[]} */
const fieldTypes = [
  {
    id: "attribuut",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "type", referenceTypes: TYPE_REFS },
      { key: "verplicht", datatype: "boolean" },
      // UML {unique} met een bereik (V3Veld.Uniek, 30-10): leeg = niet uniek.
      {
        key: "uniek",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "—" },
          { waarde: "entiteit", label: "entiteit (binnen dit type)" },
          { waarde: "domein", label: "domein" },
          { waarde: "register", label: "register" },
        ],
      },
      { key: "afgeleid", datatype: "boolean", betekenis: "afgeleid" },
    ],
  },
  {
    id: "afgeleidVeld",
    viewer: "naam-type",
    // Elk veld hier is afgeleid: "/" voor de naam (M3 FieldType.afgeleid).
    afgeleid: true,
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "type", referenceTypes: TYPE_REFS },
      { key: "afleidingsregel", label: "afleidingsregel (CEL)", datatype: "cel-expressie" },
    ],
  },
  {
    id: "waarde",
    viewer: "waarde",
    properties: [{ key: "naam", label: "waarde", datatype: "string", verplicht: true }],
  },
  {
    id: "eigenschap",
    viewer: "naam-type",
    properties: [
      { key: "naam", datatype: "string", verplicht: true },
      { key: "typeLabel", label: "waarde", datatype: "string" },
    ],
  },
  {
    // Opname: een gegevenselement dat ín zijn entiteit getoond wordt (vak in
    // het vak). Alleen weergave — gevuld door de core (canvas/opname.js).
    id: "ingebedDeel",
    viewer: "sub-vak",
    properties: [{ key: "naam", datatype: "string" }],
  },
  {
    id: "regel",
    viewer: "tekst",
    properties: [{ key: "naam", label: "regel", datatype: "string", verplicht: true }],
  },
];

/** Gedeelde element-PropertyType: achtergrondkleur (datatype "colour"). */
const KLEUR_VELD = { key: "kleur", datatype: "colour" };

/** "sleutel: waarde"-regels voor weergave-compartimenten (lege waarden vallen weg). */
function regelVelden(paren) {
  return paren
    .filter(([, waarde]) => waarde !== undefined && waarde !== null && waarde !== "")
    .map(([sleutel, waarde]) => ({ naam: `${sleutel}: ${waarde}`, fieldType: "regel" }));
}

// Subtypes zoals in de oude IDE (ide/DetailsPanel.jsx: ENTITEIT_/RELATIE_SUBTYPES).
const opties = (lijst) => lijst.map((w) => ({ waarde: w, label: w || "—" }));
const ENTITEIT_SUBTYPES = ["", "kernentiteit", "subentiteit", "referentielijst", "referentielijst_item"];
const RELATIE_SUBTYPES = ["", "samenstelling", "associatie", "generalisatie", "referentielijst_items"];
const KARDINALITEITEN = ["", "0..1", "0..*", "1..1", "1..*"];

/** Stereotype dat een subtype oplegt (anders het type-stereotype). */
const SUBTYPE_STEREOTYPE = {
  referentielijst: "«referentielijst»",
  referentielijst_item: "«ref.lijst item»",
  referentielijst_items: "«ref.lijst items»",
};

/**
 * Stereotype-hook (core: NodeTypering): volgt het bewerkbare subtype. Zolang
 * het element nog geen subtype-sleutel heeft (oude sandbox vóór migratie)
 * `undefined` → de core valt terug op het bij het inladen gezette
 * `data.stereotype`.
 */
function stereotypeUitSubtype(sleutel) {
  return (element) => {
    const d = element.data || {};
    if (!(sleutel in d)) return undefined;
    return SUBTYPE_STEREOTYPE[d[sleutel]] || "";
  };
}

/** Referentielijst-item-entiteit — volgt het subtype, met terugval op het oude stereotype. */
export function isRefLijstItem(el) {
  if (el?.elementType !== "entiteit") return false;
  const d = el.data || {};
  return "entiteitSubtype" in d
    ? d.entiteitSubtype === "referentielijst_item"
    : d.stereotype === "«ref.lijst item»";
}

/** Referentielijst-entiteit (de lijst zelf). */
export function isRefLijst(el) {
  if (el?.elementType !== "entiteit") return false;
  const d = el.data || {};
  return "entiteitSubtype" in d ? d.entiteitSubtype === "referentielijst" : d.stereotype === "«referentielijst»";
}

/**
 * Items-relatie van een referentielijst (relatieSubtype referentielijst_items), met terugval op
 * het stereotype. Plan "Referentielijst-instanties" §8 (besluit Mark 07/08-11): loopt van het
 * item-type naar Referentielijst, en is wat een veld als type kiest (`$ref` = de naam van de REL).
 */
export function isRefLijstItems(el) {
  if (el?.elementType !== "relatie") return false;
  const d = el.data || {};
  return "relatieSubtype" in d ? d.relatieSubtype === "referentielijst_items" : d.stereotype === "«ref.lijst items»";
}

/**
 * Waarschuwing: een items-relatie hoort van een ref.lijst-item naar een referentielijst te lopen
 * (plan §8; was andersom). Context: `{elements}`.
 */
export function controleerItemsRichting(element, context) {
  if (element?.elementType !== "relatie" || !context?.elements) return null;
  const bron = context.elements[element.source];
  const doel = context.elements[element.target];
  if (!bron || !doel) return null;
  // Een relatie tussen een ref.lijst-item en een referentielijst zonder dat subtype (Mark 08-11:
  // "ModuleType" stond niet in de type-keuze): de Studio en de backend herkennen hem pas met het
  // subtype als items-relatie.
  if (!isRefLijstItems(element)) {
    const tussen = (isRefLijstItem(bron) && isRefLijst(doel)) || (isRefLijst(bron) && isRefLijstItem(doel));
    return tussen
      ? `Deze relatie verbindt een ref.lijst-item met een referentielijst. Zet het subtype op referentielijst_items: dan is hij als type van een veld te kiezen (groep Referentielijsten).`
      : null;
  }
  if (isRefLijstItem(bron) && isRefLijst(doel)) return null;
  if (isRefLijst(bron) && isRefLijstItem(doel)) {
    return `Een ref.lijst-items-relatie loopt van het item (${doel.naam || "?"}) naar de referentielijst (${bron.naam || "?"}); deze staat andersom. Draai de richting om.`;
  }
  return "Een ref.lijst-items-relatie loopt van een ref.lijst-item naar een referentielijst.";
}

/** Beschrijving en meervoud: zoals "Details" in de oude IDE voor ENT/GE/REL. */
const MEERVOUD_VELD = { key: "meervoud", label: "meervoud", datatype: "string", placeholder: "bijv. Personen" };
const MATERIEEL_VELD = { key: "materieel", label: "materieel (tijdlijn)", datatype: "boolean" };
/**
 * Tijdprecisie van de materiële tijdlijn (besluit Mark 27-10, met BACKEND): "datum"
 * (standaard, niet geschreven) of "tijdstip" (aanvang en einde als RFC 3339-tijdstip,
 * einde exclusief). Betekent alleen iets bij materieel; zonder materieel waarschuwt
 * de Studio (controleerTijdprecisie) en schrijft de terugreis hem niet (adapter.js).
 */
const TIJDPRECISIE_VELD = {
  key: "tijdprecisie",
  label: "tijdprecisie",
  datatype: "keuze",
  // Pas zichtbaar bij materieel (M3 zichtbaarAls, 27-10).
  zichtbaarAls: { key: "materieel" },
  opties: [
    { waarde: "", label: "datum (standaard)" },
    { waarde: "tijdstip", label: "tijdstip" },
  ],
};

/** Waarschuwing: tijdstip gekozen zonder materieel (dan reist hij niet mee naar V3). */
export function controleerTijdprecisie(element) {
  const d = element?.data || {};
  if (d.tijdprecisie === "tijdstip" && !d.materieel) {
    return "Tijdprecisie 'tijdstip' geldt alleen bij materieel; zet materieel aan of kies datum.";
  }
  return null;
}

/**
 * De ouder van een entiteit die een subtype is (generalisatie-connector sub → super), of null.
 * Besluit Mark (06-11, via BACKEND): een subtype ís een exemplaar van zijn ouder en heeft geen
 * eigen tijdlijn; aanvang en einde horen bij de ouder (codegen weigert materieel/tijdprecisie op
 * een entiteit met `erft`, CODEGEN.md §7.3d).
 */
export function supertypeVan(element, elements) {
  if (element?.elementType !== "entiteit" || !elements) return null;
  for (const c of Object.values(elements)) {
    if (c?.elementType === "generalisatie" && c.source === element.id && elements[c.target]) return elements[c.target];
  }
  return null;
}

/** Waarschuwing: materieel of tijdprecisie op een subtype (wordt niet geëxporteerd). */
function controleerSubtypeTijdlijn(element, context) {
  const d = element?.data || {};
  if (!d.materieel && !d.tijdprecisie) return null;
  const ouder = supertypeVan(element, context?.elements);
  if (!ouder) return null;
  return `Materieel en tijdprecisie hebben bij een subtype geen betekenis: de tijdlijn (aanvang en einde) komt van ${ouder.naam || "de ouder"}. Ze gaan niet mee in de export.`;
}

/** Profielregels van entiteit, GE en relatie: tijdprecisie + unieke naam/pad (31-10) + subtype (06-11). */
function controleerRepresentatie(element, context) {
  const tijd = controleerTijdprecisie(element);
  const sub = controleerSubtypeTijdlijn(element, context);
  const items = controleerItemsRichting(element, context);
  return [...(tijd ? [tijd] : []), ...(sub ? [sub] : []), ...(items ? [items] : []), ...naamBotsingen(element, context)];
}

/**
 * M3-hook afgeleideEigenschappen: het domein als alleen-lezen regel in de inspector (Mark 08-11:
 * "entiteiten lijken geen domein te hebben"; "wat domineert?"). Eén bron: het package in de boom;
 * een GE volgt zijn entiteit, een relatie haar bron (zie uniekeNamen.domeinVanElement).
 */
function domeinRegel(element, context) {
  const elements = context?.elements || {};
  const h = domeinVanElement(element, elements);
  const eigenaar = h.eigenaarId ? elements[h.eigenaarId] : null;
  const uitleg =
    h.via === "package"
      ? "het package waarin het staat; omhangen doe je in de boom"
      : h.via === "eigenaar"
        ? `van ${eigenaar?.naam || "de entiteit"}${element?.elementType === "relatie" ? " (de bron)" : ""}`
        : h.domein
          ? "uit de import; hang het in de boom in een package"
          : "geen package; hang het in de boom in een package";
  return [{ key: "domein", label: "domein", waarde: h.domein, uitleg, inOndertitel: true }];
}

/** M3-hook eigenschapUit: materieel en tijdprecisie uit bij een subtype, met de reden. */
function eigenschapUitVoorSubtype(element, key, context) {
  if (key !== "materieel" && key !== "tijdprecisie") return null;
  const ouder = supertypeVan(element, context?.elements);
  return ouder ? `De tijdlijn komt van ${ouder.naam || "de ouder"} (subtype).` : null;
}

/** @type {import("../../diagramcore/types/schema.js").ElementType[]} */
const elementTypes = [
  {
    // Metamodel v2026 (Mark, EA: Zandbak MW / Bitemporeel CG 2026): de
    // abstracte {Representatie} boven {Entiteit}, {Gegevenselement} en — via
    // {Gegevenselement} — {Relatie}. Wat ze delen staat één keer hier:
    // beschrijving, meervoud, tijdlijn, kleur en de velden-compartimenten.
    // Niet instantieerbaar (geen knop); als bereik staat "representatie" voor
    // entiteit + gegevenselement (nooit relatie: de recursie-grens, zie
    // types/erfenis.js). Zelfde naam als de Go-interface in de backend.
    id: "representatie",
    label: "Representatie",
    omschrijving: "Abstracte wortel: wat entiteit, gegevenselement en relatie delen.",
    isAbstract: true,
    shape: "class-box",
    // Velden als "Details" in de oude IDE. Typenaam = naam (de oude IDE houdt
    // ze gelijk; de terugreis zet typenaam := naam) en domein = het package
    // waar de entiteit in staat — daarom geen aparte properties (de inspector toont het
    // via afgeleideEigenschappen; een GE/relatie volgt haar entiteit, 08-11).
    // tijdlijnvoorkomen (LGM): materieel ↔ isMaterieel; formeel = uit.
    properties: [MEERVOUD_VELD, MATERIEEL_VELD, TIJDPRECISIE_VELD, KLEUR_VELD],
    // Geërfd per hook-sleutel (types/erfenis.js): entiteit, GE en relatie.
    hooks: { valideer: controleerRepresentatie, eigenschapUit: eigenschapUitVoorSubtype, afgeleideEigenschappen: domeinRegel },
    // Afgeleid boven de gewone velden (Mark, 10-10): voor ENT, GE en relatie,
    // ook in een opgenomen GE (opname.js volgt deze volgorde).
    compartments: [
      { id: "afgeleid", label: null, fieldType: "afgeleidVeld" },
      { id: "velden", label: null, fieldType: "attribuut" },
    ],
  },
  {
    id: "entiteit",
    label: "Entiteit",
    // M3 aard (15-11): draagt gegevens; het type van een BPMN-data-object kan hiernaar wijzen.
    aard: "gegevens",
    lidwoord: "de",
    kort: "ENT",
    erft: "representatie",
    stereotype: "«entiteit»",
    kleur: "#bfdbfe",
    icoon: "klasse",
    properties: [
      { key: "entiteitSubtype", label: "subtype", datatype: "keuze", opties: opties(ENTITEIT_SUBTYPES) },
    ],
    compartments: [
      // Opgenomen gegevenselementen (per diagram gekozen, zie opname op GE).
      {
        id: "gegevenselementen",
        label: null,
        fieldType: "ingebedDeel",
        alleenWeergave: true,
        verbergInInspector: true,
      },
      { id: "overerving", label: null, fieldType: "attribuut", alleenWeergave: true },
    ],
    hooks: {
      stereotype: stereotypeUitSubtype("entiteitSubtype"),
      /**
       * Overgeërfde velden (weergave-compartiment, niet in het element zelf):
       * volg de generalisatie-connectoren kind → ouder en toon de velden van
       * de supertype-keten, cursief met een ↑-kopregel per supertype.
       */
      extraCompartimenten: (element, { elements }) => {
        const velden = [];
        let huidigeId = element.id;
        const bezocht = new Set([element.id]);
        for (;;) {
          const gen = Object.values(elements || {}).find(
            (el) => el.elementType === "generalisatie" && el.source === huidigeId
          );
          const ouder = gen ? elements[gen.target] : null;
          if (!ouder || bezocht.has(ouder.id)) break;
          bezocht.add(ouder.id);
          const ouderVelden = [];
          for (const c of ouder.compartimenten || []) {
            if (c.compartmentType !== "velden" && c.compartmentType !== "afgeleid") continue;
            for (const v of c.velden || []) if (v.naam) ouderVelden.push(v);
          }
          if (ouderVelden.length) {
            velden.push({ naam: `↑ ${ouder.naam}`, fieldType: "regel", data: {} });
            for (const v of ouderVelden) {
              velden.push({
                naam: v.naam,
                fieldType: "attribuut",
                data: { ...v.data, verplicht: false, cursief: true },
              });
            }
          }
          huidigeId = ouder.id;
        }
        return velden.length ? [{ compartmentType: "overerving", velden }] : [];
      },
    },
  },
  {
    id: "gegevenselement",
    label: "Gegevenselement",
    lidwoord: "het",
    kort: "GE",
    erft: "representatie",
    stereotype: "«gegevenselement»",
    kleur: "#bbf7d0",
    icoon: "veld",
    // Opname (gedaanten van een samenstel): per diagram kan een GE-voorkomen
    // ín zijn entiteit getoond worden — de compositielijn vervalt, de GE wordt
    // een sub-vak met naam, rolnaam, kardinaliteit en {momentvoorkomen} als
    // kopregel. Keuze via het contextmenu op de GE, de compositie of de ENT.
    opname: {
      gedaante: "ingebed",
      relatieTypes: ["compositie"],
      compartiment: "gegevenselementen",
      labelIngebed: "Neem op in entiteit",
      labelLos: "Toon als los gegevenselement",
    },
    // Zelfde velden en volgorde als "Details" in de oude IDE; sleutels = de
    // oude datavorm. Het profiel is de bron: heenreis, terugreis en migratie
    // lezen de veldnamen hieruit (mappingV3Canoniek.js).
    // Label heen/terug tekent de compositie (edgeLabels leest ze van de GE).
    // Beschrijving/meervoud/tijdlijn/kleur en de velden-compartimenten komen
    // van representatie; hier alleen het eigen deel (meervoud-placeholder
    // overschrijft de geërfde op key).
    properties: [
      { key: "typenaam", label: "typenaam", datatype: "string", placeholder: "bijv. NatuurlijkPersoon_Naam" },
      // Geen eigen domein-veld meer (Mark 08-11): een GE hoort bij het domein van zijn entiteit
      // (afgeleideEigenschappen → domeinRegel); de codegen keek er ook nooit naar.
      { ...MEERVOUD_VELD, placeholder: "bijv. namen" },
      { key: "naamLabelHeen", label: "label heen", datatype: "string", placeholder: "bijv. heeft" },
      { key: "naamLabelTerug", label: "label terug", datatype: "string", placeholder: "bijv. behoort bij" },
    ],
  },
  {
    // Fase 3B: REL is een écht connector-type (metamodel: Connector = Element
    // met source/target). Zonder velden → kale edge; mét velden → het
    // ASOC-patroon (anker + box + 3 edges), automatisch gematerialiseerd —
    // het oude "normaliseer relaties" is daarmee ingebouwd gedrag.
    // Staat vóór generalisatie in de lijst: ENT→ENT slepen zonder expliciete
    // keuze maakt dus een relatie (generalisatie kies je in "Verbinding").
    id: "relatie",
    label: "Relatie",
    kort: "REL",
    // Metamodel v2026: een relatie ís een gegevenselement (met bron en doel);
    // de connector-kant zet het kind zelf. Geërfd: typenaam, domein,
    // beschrijving, meervoud, tijdlijn, kleur, label heen/terug en de
    // velden-compartimenten (relatie mét velden = het ASOC-patroon).
    erft: "gegevenselement",
    stereotype: "«relatie»",
    kleur: "#ede9fe",
    icoon: "relatie-box",
    isConnector: true,
    // Een relatie is geen onderdeel van een entiteit: de opname-gedaante van
    // het gegevenselement geldt hier niet.
    opname: null,
    bron: { elementTypes: ["entiteit"] },
    doel: { elementTypes: ["entiteit"] },
    edgePresentatie: { lijn: "solid", kleur: "#64748b" },
    // Kardinaliteiten en gericht (die de oude IDE via de lijnen bewerkte).
    // Typenaam = naam (de terugreis zet typenaam := naam); doel-entiteit = het
    // doel van de lijn.
    properties: [
      { key: "relatieSubtype", label: "subtype", datatype: "keuze", opties: opties(RELATIE_SUBTYPES) },
      { key: "bronKardinaliteit", label: "kardinaliteit (bron)", datatype: "keuze", opties: opties(KARDINALITEITEN) },
      { key: "doelKardinaliteit", label: "kardinaliteit (doel)", datatype: "keuze", opties: opties(KARDINALITEITEN) },
      { key: "naamLabelHeen", label: "label heen", datatype: "string", placeholder: "bijv. woont op" },
      { key: "naamLabelTerug", label: "label terug", datatype: "string", placeholder: "bijv. is woonadres van" },
      { key: "directioneel", label: "gericht (→ doel)", datatype: "boolean" },
      { key: "geordend", label: "geordend {ordered}", datatype: "boolean" },
      // Afgeleide relatie (UML 2.5.1 §11.5, "/" voor de naam). In het register:
      // geen tabel, alleen leesbaar via de afleidingsregel (V3Relatie.afgeleid,
      // codegen bij de backend). Taal: CEL, zoals bij afgeleide velden.
      { key: "afgeleid", label: "afgeleid (/)", datatype: "boolean", betekenis: "afgeleid" },
      { key: "afleidingsregel", label: "afleidingsregel (CEL)", datatype: "cel-expressie" },
    ],
    hooks: {
      stereotype: stereotypeUitSubtype("relatieSubtype"),
      /** Labels voor de gematerialiseerde/kale gedaante (UML-conventies). */
      edgeLabels: (conn) => {
        const d = conn.data || {};
        const bron = [];
        const doel = [];
        const kaal = [];
        if (d.bronKardinaliteit) {
          bron.push({ zijde: "bron", delen: [{ tekst: d.bronKardinaliteit, soort: "kardinaliteit" }] });
          kaal.push({ zijde: "bron", delen: [{ tekst: d.bronKardinaliteit, soort: "kardinaliteit" }] });
        }
        if (d.naamLabelHeen) {
          bron.push({ zijde: "doel", delen: [{ tekst: `▶ ${d.naamLabelHeen}`, soort: "naam" }] });
          kaal.push({ zijde: "bron", delen: [{ tekst: `▶ ${d.naamLabelHeen}`, soort: "naam" }] });
        }
        if (d.doelKardinaliteit) {
          doel.push({ zijde: "doel", delen: [{ tekst: d.doelKardinaliteit, soort: "kardinaliteit" }] });
          kaal.push({ zijde: "doel", delen: [{ tekst: d.doelKardinaliteit, soort: "kardinaliteit" }] });
        }
        if (d.naamLabelTerug) {
          doel.push({ zijde: "bron", delen: [{ tekst: `◀ ${d.naamLabelTerug}`, soort: "naam" }] });
          kaal.push({ zijde: "doel", delen: [{ tekst: `◀ ${d.naamLabelTerug}`, soort: "naam" }] });
        }
        // Tijdlijnvoorkomen (LGM): «materieel» op de lijn; formeel is default.
        // Met tijdprecisie tijdstip (27-10): «materieel, tijdstip».
        if (d.materieel) {
          const tekst = d.tijdprecisie === "tijdstip" ? "«materieel, tijdstip»" : "«materieel»";
          const label = { zijde: "midden", delen: [{ tekst, soort: "constraint", kleur: "#0369a1" }] };
          kaal.push(label);
          bron.push(label);
        }
        if (d.geordend) {
          const label = { zijde: "doel", delen: [{ tekst: "{ordered}", soort: "constraint" }] };
          kaal.push(label);
          doel.push(label);
        }
        return { bron, doel, kaal };
      },
    },
  },
  {
    id: "enumeratie",
    label: "Enumeratie",
    lidwoord: "de",
    kort: "ENUM",
    stereotype: "«enumeratie»",
    shape: "class-box",
    kleur: "#fef3c7",
    icoon: "enumeratie",
    properties: [KLEUR_VELD],
    compartments: [{ id: "waarden", label: null, fieldType: "waarde" }],
    // Naam uniek per domein, altijd actief (uniekeNamen.js, Mark 31-10).
    hooks: { valideer: naamBotsingen, afgeleideEigenschappen: domeinRegel },
  },
  {
    id: "gegevenstype",
    label: "Gegevenstype",
    lidwoord: "het",
    kort: "TYPE",
    stereotype: "«gegevenstype»",
    shape: "class-box",
    kleur: "#dbeafe",
    icoon: "datatype",
    // Validatie/normalisatie/weergave zijn element-properties met eigen
    // PropertyTypeEditors (implementaties.jsx registreert "validatieregels"
    // en "weergaveregels" in de datatype-registry) — het PropertyType-patroon
    // uit plan §2, zoals "cel-expressie".
    properties: [
      KLEUR_VELD,
      { key: "validatie", label: "Validatie", datatype: "validatieregels" },
      { key: "normalisatie", label: "Normalisatie", datatype: "string" },
      { key: "weergave", label: "Weergave", datatype: "weergaveregels" },
    ],
    compartments: [
      { id: "eigenschappen", label: null, fieldType: "eigenschap" },
      // Alleen op de node: in de inspector zijn validatie/weergave al
      // bewerkbaar via de element-properties hierboven (dubbelop vermeden).
      { id: "validatie", label: null, fieldType: "regel", alleenWeergave: true, verbergInInspector: true },
      { id: "weergave", label: null, fieldType: "regel", alleenWeergave: true, verbergInInspector: true },
    ],
    hooks: {
      valideer: naamBotsingen,
      afgeleideEigenschappen: domeinRegel,
      /**
       * Validatie- en weergave-compartimenten live uit element.data, zodat de
       * node meebeweegt met wat de inspector wijzigt (voorheen statisch bij
       * de adapter-heenreis gegenereerd, waardoor bewerken onzichtbaar bleef).
       */
      extraCompartimenten: (element) => {
        const d = element.data || {};
        const val = d.validatie || {};
        const wg = d.weergave || {};
        const validatie = regelVelden([
          ["pattern", val.pattern],
          ["minLength", val.minLength],
          ["maxLength", val.maxLength],
          ["minimum", val.minimum],
          ["maximum", val.maximum],
          ["multipleOf", val.multipleOf],
          ...(val.regels || []).map((r) => ["regel", r?.naam || r]),
          ["norm", d.normalisatie],
        ]);
        const weergave = regelVelden([
          ["placeholder", wg.placeholder],
          ["mask", wg.inputMask],
          ["prefix", wg.prefix],
          ["suffix", wg.suffix],
        ]);
        return [
          ...(validatie.length ? [{ compartmentType: "validatie", velden: validatie }] : []),
          ...(weergave.length ? [{ compartmentType: "weergave", velden: weergave }] : []),
        ];
      },
    },
  },
  {
    id: "referentielijstInstantie",
    label: "Referentielijst-instantie",
    lidwoord: "de",
    kort: "REF",
    stereotype: "«instantie»",
    shape: "class-box",
    kleur: "#fde68a",
    icoon: "lijst",
    properties: [KLEUR_VELD],
    compartments: [{ id: "eigenschappen", label: null, fieldType: "eigenschap" }],
    hooks: { valideer: naamBotsingen, afgeleideEigenschappen: domeinRegel },
  },
  {
    // Package = het V3-domein als gewoon elementtype (geen core-concept).
    // Het bevat-lidmaatschap is een connector die je meestal niet tekent;
    // de elementen-browser ordent er de boom mee en de adapter vertaalt
    // hem heen en terug naar het domein-veld van V3.
    id: "package",
    label: "Package (domein)",
    lidwoord: "het",
    kort: "PKG",
    stereotype: "«package»",
    shape: "package",
    kleur: "#f1f5f9",
    icoon: "package",
    // Drop-doel op canvas en in de boom: erin slepen legt de bevat-connector.
    containerVoor: "bevat",
    // M3 uitwerking (Mark, 06-11): een diagram kan in de boom onder een package hangen, zoals onder
    // een UC-realisatie. Elementen die het package kan bevatten blijven een bevat-relatie.
    uitwerking: true,
    // Zoals mappen in een verkenner: dicht beginnen, openklikken op verzoek.
    standaardDichtInBoom: true,
    properties: [KLEUR_VELD],
  },
  {
    id: "notitie",
    label: "Notitie",
    lidwoord: "de",
    kort: "NOT",
    shape: "note",
    icoon: "notitie",
    handleStijl: "onzichtbaar",
    properties: [{ key: "tekst", datatype: "tekst" }, KLEUR_VELD],
  },
  {
    id: "constraint",
    label: "Constraint",
    lidwoord: "de",
    kort: "CON",
    stereotype: "«constraint»",
    shape: "rounded",
    kleur: "#e0f2fe",
    icoon: "constraint",
    handleStijl: "onzichtbaar",
    properties: [{ key: "expressie", label: "expressie (OCL/CEL)", datatype: "cel-expressie" }, KLEUR_VELD],
  },
  {
    id: "boundary",
    label: "Kader",
    lidwoord: "het",
    kort: "KADER",
    shape: "boundary",
    icoon: "kader",
    achtergrond: true,
    handleStijl: "onzichtbaar",
    properties: [
      { key: "kleur", label: "rand", datatype: "colour" },
      { key: "achtergrondKleur", label: "achtergrond", datatype: "colour" },
    ],
  },

  // ── Connector-typen (fase 2: kale edges; ASOC-materialisatie volgt in fase 3) ──
  {
    id: "compositie",
    label: "Compositie",
    kort: "◆",
    shape: "edge",
    icoon: "compositie",
    isConnector: true,
    // M3-aard (06-11): een GE is een deel van zijn ENT. Daardoor kun je in de projectboom een GE
    // ín een entiteit maken of slepen (diagramcore/model/omhangen.js, boomRelatieVoor).
    aard: "insluiting",
    bron: { elementTypes: ["entiteit"] },
    doel: { elementTypes: ["gegevenselement"] },
    edgePresentatie: { lijn: "solid", kleur: "#64748b", markerStart: "ruit" },
    // Dezelfde velden als "Edge" in de oude IDE-details (ide/DetailsPanel.jsx);
    // de terugreis (adapter.naarCanoniekModel) schrijft ze naar de
    // structurele edge — veldnamen uit deze lijst (mappingV3Canoniek.js).
    // Keuzelijsten = KARDINALITEIT_/MOMENTVOORKOMEN_OPTIES.
    properties: [
      { key: "rolnaam", label: "rolnaam", datatype: "string" },
      { key: "jsonRolnaam", label: "JSON rolnaam", datatype: "string" },
      {
        key: "momentvoorkomen",
        label: "momentvoorkomen",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "—" },
          { waarde: "enkelvoudig", label: "enkelvoudig" },
          { waarde: "meervoudig", label: "meervoudig" },
        ],
      },
      {
        key: "kardinaliteit",
        label: "kardinaliteit",
        datatype: "keuze",
        opties: [
          { waarde: "", label: "—" },
          { waarde: "0..1", label: "0..1" },
          { waarde: "0..*", label: "0..*" },
          { waarde: "1..1", label: "1..1" },
          { waarde: "1..*", label: "1..*" },
        ],
      },
    ],
    hooks: {
      /**
       * Een nieuwe compositie (canvas, of in de boom een GE ín een entiteit) krijgt 0..*: een GE is
       * formeel en dus meervoudig in de tijd; verplicht is 1..*, door de gebruiker gezet. De 0 of 1
       * volgt nooit uit de velden, en {enkelvoudig}/{meervoudig} staat er los van (besluit Mark
       * 06-11). Wat al gezet is, blijft.
       */
      naVerbinden: (conn, { s }) => {
        if (conn?.data?.kardinaliteit) return;
        s?.updateElement?.(conn.id, { data: { ...(s.elements?.[conn.id]?.data || conn.data || {}), kardinaliteit: "0..*" } });
      },
      /**
       * Labels zoals de oude presentatie-edge ze toonde (zie
       * adapter.presentatieVoorEdge): rolnaam, kardinaliteit en
       * {enkelvoudig|meervoudig} aan de GE-kant; heen/terug-namen erbij.
       */
      edgeLabels: (conn, ctx) => {
        // Leesrichtingen horen (zoals in de oude IDE) bij de GE; de kopie op
        // de connector (heenreis) is alleen nog terugval.
        const ge = ctx?.elements?.[conn.target]?.data || {};
        const d = { ...(conn.data || {}) };
        for (const k of ["naamLabelHeen", "naamLabelTerug"]) if (k in ge) d[k] = ge[k];
        const kaal = [];
        const delen = [];
        if (d.rolnaam) delen.push({ tekst: d.rolnaam, soort: "rolnaam" });
        if (d.kardinaliteit) delen.push({ tekst: d.kardinaliteit, soort: "kardinaliteit" });
        if (d.momentvoorkomen === "enkelvoudig" || d.momentvoorkomen === "meervoudig") {
          delen.push({ tekst: `{${d.momentvoorkomen}}`, soort: "constraint" });
        }
        if (delen.length) kaal.push({ zijde: "doel", delen });
        if (d.naamLabelHeen) kaal.push({ zijde: "bron", delen: [{ tekst: `▶ ${d.naamLabelHeen}`, soort: "naam" }] });
        if (d.naamLabelTerug) kaal.push({ zijde: "doel", delen: [{ tekst: `◀ ${d.naamLabelTerug}`, soort: "naam" }] });
        return { bron: kaal.filter((l) => l.zijde === "bron"), doel: kaal.filter((l) => l.zijde === "doel"), kaal };
      },
    },
  },
  {
    id: "generalisatie",
    label: "Generalisatie",
    kort: "▷",
    shape: "edge",
    icoon: "generalisatie",
    isConnector: true,
    bron: { elementTypes: ["entiteit"] },
    doel: { elementTypes: ["entiteit"] },
    // Niets is een soort van zichzelf (M3 naarZichzelf, 06-12): canvas en plan weigeren de lus.
    naarZichzelf: false,
    edgePresentatie: {
      lijn: "solid",
      kleur: "#475569",
      markerEnd: "driehoek",
      labels: [
        { zijde: "midden", delen: [{ tekst: "«Generalisatie»", soort: "constraint", kleur: "#0d9488" }] },
      ],
    },
  },
  {
    id: "gebruik",
    // «gebruikt» i.p.v. UML's «use»: het canonieke model is Nederlands (Mark, 06-11).
    label: "Gebruik («gebruikt»)",
    kort: "use",
    shape: "edge",
    icoon: "gebruik",
    isConnector: true,
    bron: { elementTypes: ["entiteit", "gegevenselement", "relatie"] },
    // Een referentielijst-item is een entiteit met dat subtype (GEBR-1, Mark 06-11): `entiteit`
    // staat erbij, de hook laat alleen die door. Een items-relatie (08-11, plan §8) ook: dat is
    // het voorkeursdoel van een veld dat een referentielijst gebruikt.
    doel: { elementTypes: ["enumeratie", "gegevenstype", "referentielijstInstantie", "entiteit", "relatie"] },
    hooks: {
      magVerbinden: (_bron, doel) =>
        doel?.elementType === "entiteit" ? isRefLijstItem(doel) : doel?.elementType === "relatie" ? isRefLijstItems(doel) : true,
    },
    edgePresentatie: {
      lijn: "dash-6-3",
      kleur: "#64748b",
      markerEnd: "pijl-open",
      labels: [{ zijde: "midden", delen: [{ tekst: GEBRUIKT_LABEL, soort: "constraint", kleur: "#7c3aed" }] }],
    },
  },
  {
    // Package-lidmaatschap ("plaatsing in"): meestal alleen een model-feit
    // (boomordening, V3-domein), maar tekenbaar als subtiele stippellijn.
    id: "bevat",
    label: "Bevat (package)",
    kort: "pkg ∋",
    shape: "edge",
    icoon: "bevat",
    isConnector: true,
    bron: { elementTypes: ["package"] },
    doel: {
      elementTypes: [
        "entiteit",
        "enumeratie",
        "gegevenstype",
        "referentielijstInstantie",
        "package",
        "notitie",
        "constraint",
      ],
    },
    edgePresentatie: { lijn: "dash-4-3", vorm: "hoekig", kleur: "#94a3b8" },
  },
];

/**
 * ReferenceTypes (declaratief) + ReferenceResolvers (implementatie) —
 * metamodel §4.5b. Iconen volgen de oude editor: ✦ gegevenstype,
 * ◇ enumeratie, ▣ ref.lijstitem. Elke resolver levert kandidaten met groep
 * (optgroup/minibrowser-sectie) en pad (domein/package, minibrowser-kolom).
 * @type {import("../../diagramcore/types/schema.js").ReferenceType[]}
 */
const referenceTypes = [
  { id: "basistype", label: "Basistypen" },
  { id: "gegevenstype", label: "Gegevenstypen", icoon: "✦" },
  { id: "enumeratie", label: "Enumeraties", icoon: "◇" },
  { id: "reflijst", label: "Referentielijsten", icoon: "▤" },
  { id: "refitem", label: "Referentielijst-items (zonder lijst)", icoon: "▣" },
];

/** Hulpje: elementen van een soort → gesorteerde kandidaten. */
function elementKandidaten(elements, filter, icoon, groep, labelFn = (el) => el.naam) {
  return Object.values(elements || {})
    .filter((el) => el.naam && filter(el))
    .map((el) => ({ waarde: el.naam, label: labelFn(el), icoon, groep, pad: [domeinVanElement(el, elements).domein] }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** @type {Record<string, import("../../diagramcore/types/schema.js").ReferenceResolver>} */
const referenceResolvers = {
  basistype: () =>
    ["string", "integer", "number", "boolean", "date", "date-time"].map((t) => ({
      waarde: t,
      label: t,
      groep: "Basistypen",
    })),
  gegevenstype: ({ elements }) =>
    elementKandidaten(elements, (el) => el.elementType === "gegevenstype", "✦", "Gegevenstypen"),
  enumeratie: ({ elements }) =>
    elementKandidaten(elements, (el) => el.elementType === "enumeratie", "◇", "Enumeraties"),
  // De items-relatie (plan §8): "LandenlijstLand (Land → Landenlijst)". Voorkeur: bij twee
  // lijsten over één item-type (Landenlijst, EULidstaten over Land) is de REL het enige onderscheid.
  reflijst: ({ elements }) =>
    elementKandidaten(elements, isRefLijstItems, "▤", "Referentielijsten", (el) => {
      // Het item-type, aan welke kant het ook staat (oude modellen: lijst → item).
      const item = [elements?.[el.source], elements?.[el.target]].find(isRefLijstItem);
      return item?.naam ? `${el.naam} (items: ${item.naam})` : el.naam;
    }),
  // Overgang: rechtstreeks naar de item-entiteit ("alle items, zonder lijst", zoals Gemeente).
  refitem: ({ elements }) =>
    elementKandidaten(
      elements,
      isRefLijstItem,
      "▣",
      "Referentielijst-items (zonder lijst)",
      (el) => `${el.naam} (ref.lijst item)`
    ),
};

/** @type {import("../../diagramcore/types/schema.js").DiagramType} */
export const canoniekUmlDiagramType = {
  id: CANONIEK_UML_ID,
  // Profielversie (STUDIO.md "Profielversie in het project"). 1.1.0 (15-11): aard "gegevens" op
  // de typen die data dragen (het type van een BPMN-data-object wijst ernaar); minor.
  // 1.1.1 (06-12): een generalisatie loopt niet naar zichzelf (naarZichzelf: false); patch.
  versie: "1.1.1",
  label: "Canoniek datamodel",
  // Beschrijving: vóór 2026-10-12 het profielveld "description" (de V3-naam) → M3 data.beschrijving; de adapter vertaalt naar V3 `description`.
  oudeBeschrijvingSleutels: ["description"],
  style: "uml-klassiek",
  // Connectoren hechten aan de omtrek i.p.v. aan vier handles: dozen
  // dragen vaak veel lijnen, en die moeten kunnen uitwaaieren.
  randAanhechting: "zwevend",
  meerdereVoorkomens: true,
  // P02: eerst package-lidmaatschap (domein), daarna de compositie
  // (ENT ◆ GE) — de browser toont packages → entiteiten → gegevenselementen.
  hierarchie: ["bevat", "compositie"],
  hooks: {
    /**
     * Opgeslagen sandbox bijwerken: composities die nog als presentatie-edge
     * bestaan (vóór 2026-09-15) worden compositie-connectoren.
     */
    migreerModel: (state) => {
      let uit = vouwOudeComposities(state, elementTypes);
      const huidig = () => uit || state;
      // Het label van de gebruik-lijnen: «use» → «gebruikt» (06-11).
      const diagrams = hernoemGebruikLabels(huidig().diagrams);
      if (diagrams) uit = { ...(uit || { elements: state.elements, meta: state.meta }), diagrams };
      // ERFT-1 en GEBR-1 (06-11): overerving en «gebruikt» als connectoren (afgeleideConnectoren.js).
      // `$ref`-velden tonen hun verwijzing (08-11), vóór GEBR-1 zodat de «gebruikt»-lijn meekomt.
      for (const stap of [vouwOudeGeneralisaties, herstelRefTypeLabels, synchroniseerGebruik]) {
        const r = stap(huidig());
        if (r) uit = { ...(uit || { meta: state.meta }), elements: r.elements, diagrams: r.diagrams };
      }
      return uit;
    },
    /**
     * Composities uit een V3-import zijn sinds de heenreis compositie-
     * connectoren (die de "compositie"-hiërarchie al dekt). Deze hook vangt
     * alleen nog presentatie-edges met een ruit zónder structurele edge —
     * oudere opgeslagen modellen.
     */
    hierarchieParen: ({ diagrams, elements }) => {
      const paren = [];
      // Een relatie ís een (bijzonder) gegevenselement: in de boom onder zijn
      // bron-entiteit, net als een GE (gemeld 2026-10-12: "REL is niet in de
      // tree te zien").
      for (const el of Object.values(elements || {})) {
        if (el?.elementType === "relatie" && el.source && el.source !== el.id) paren.push([el.source, el.id]);
      }
      for (const d of Object.values(diagrams || {})) {
        for (const e of d.edges || []) {
          if (e.data?.presentatie?.markerStart === "ruit") paren.push([e.source, e.target]);
        }
      }
      return paren;
    },
  },
  elementTypes,
  fieldTypes,
  referenceTypes,
  referenceResolvers,
  taakbalken: [
    { id: "maken", label: "Maken", acties: "elementTypes" },
    { id: "verbinding", label: "Verbinding", acties: "connectorTypes" },
    { id: "auto-layout", label: "Auto-layout", acties: "layouts" },
  ],
  /**
   * Plaatsingsstrategieën (plan §4.5): semantiek, dus profiel-werk. Hergebruikt
   * het gelaagde algoritme van de umleditor (entiteiten boven, GE's eronder,
   * ankers op middelpunten). `run` krijgt de live canvas-context en geeft
   * posities terug (Map/Record) die de core als één undo-stap toepast.
   */
  // De richtingen van de IDE (Mark, 18-10: "deterministische layouts uit de IDE ook in de
  // Studio"): zelfde algoritme, zelfde opties. De eerste is de standaard (menu, sneltoets).
  layouts: [
    ["gelaagd", "Gelaagd, van boven naar beneden", "↓", "TB"],
    ["gelaagd-bt", "Gelaagd, van onder naar boven", "↑", "BT"],
    ["gelaagd-lr", "Gelaagd, van links naar rechts", "→", "LR"],
    ["gelaagd-rl", "Gelaagd, van rechts naar links", "←", "RL"],
    ["waaier", "Waaier rond een middelpunt", "⊙", "radial"],
    ["hierarchisch", "Hiërarchisch (generalisaties als boom)", "🌳", "hierarchisch"],
  ].map(([id, label, kort, richting]) => ({
    id,
    label,
    kort,
    run: ({ flowNodes, flowEdges, selectieIds, elements }) =>
      berekenAutoLayout(
        // Synthetische ankers van de core ("__anker") spreken in het oude
        // algoritme de taal van de umleditor ("associatieAnker" + relatieNaam).
        flowNodes.map((n) =>
          n.type === "__anker"
            ? { ...n, type: "associatieAnker", data: { ...n.data, relatieNaam: n.data?.connectorId } }
            : n
        ),
        // De hiërarchische modus leest de boom uit generalisaties (kind → ouder) en
        // composities (ouder → kind), in de vlaggen van de umleditor.
        (flowEdges || []).map((e) => {
          const soort = elements?.[e.data?.connectorId]?.elementType;
          if (soort === "generalisatie") return { ...e, data: { ...e.data, isGeneralization: true } };
          if (soort === "compositie") return { ...e, data: { ...e.data, isCompositie: true } };
          return e;
        }),
        {
          selectie: selectieIds || undefined,
          respecteerLocked: true,
          richting,
        }
      ),
  })),
};

// Overerving (representatie → entiteit/gegevenselement → relatie) meteen
// uitvlakken: adapters, mapping en tests lezen dít object, niet het register.
// Registratie normaliseert nog eens (idempotent).
normaliseerErfenis(canoniekUmlDiagramType);

let _teller = 0;

/**
 * Fabriek voor een nieuw (leeg) element van het gegeven type.
 * @param {string} elementTypeId
 * @returns {import("../../diagramcore/model/schema.js").Element|null}
 */
export function maakElement(elementTypeId) {
  const et = elementTypes.find((t) => t.id === elementTypeId);
  if (!et || et.isConnector) return null;
  _teller += 1;
  const id = `el_${Date.now()}_${_teller}`;
  const element = {
    id,
    naam: startNaam(et),
    elementType: et.id,
    compartimenten: [],
    data: {},
  };
  if (et.id === "notitie") {
    element.naam = "";
    element.data.tekst = "";
  }
  if (et.id === "constraint") element.data.expressie = "";
  if (et.id === "package") element.naam = "NieuwPackage";
  return element;
}

/**
 * Idempotente registratie (veilig bij HMR/dubbele import).
 *
 * LET OP: dit bestand is het Definitie-deel en blijft bewust vrij van
 * .jsx-imports (node-testbaar). De Implementatie-registraties (o.a. de
 * "cel-expressie"-PropertyTypeEditor) staan in implementaties.jsx en worden
 * door de activiteit geladen.
 */
export function registreerCanoniekUml() {
  if (!getDiagramType(CANONIEK_UML_ID)) {
    registreerDiagramType(canoniekUmlDiagramType);
  }
  return canoniekUmlDiagramType;
}
