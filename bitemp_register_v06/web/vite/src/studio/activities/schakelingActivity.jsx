/**
 * schakelingActivity — "Schakeling": een elektronisch schema als model. Onderdelen met pootjes,
 * netten als knoop en draden van pootje naar net (de netlijst als graaf); een subschakeling
 * opent zijn binnenkant. Importeert een KiCad-schema en schrijft een geïmporteerd blad terug. Descriptor + fabriek, verder niets — zie
 * diagramprofielen/schakeling/.
 */
import { IconSchakeling05 } from "../icons";
import { registreerSchakeling, schakelingDiagramType, maakElement } from "../../diagramprofielen/schakeling/index.js";
import { leesKicad } from "../../diagramprofielen/schakeling/kicad/leesKicad.js";
import { kicadNaarCoreModel } from "../../diagramprofielen/schakeling/kicad/naarCoreModel.js";
import { netlijstTekst } from "../../diagramprofielen/schakeling/controle.js";
import { exporteerKicad, exporteerSchemaKicad, exporteerBlokkenKicad, heeftBlokken, schemaVanDiagram } from "../../diagramprofielen/schakeling/kicad/naarKicad.js";
import { maakZip } from "../../diagramprofielen/schakeling/kicad/zip.js";
import { naarSpice, spiceBereik } from "../../diagramprofielen/schakeling/spice.js";
import { vergelijkKicad, werkKicadBij, planSamenvatting } from "../../diagramprofielen/schakeling/kicad/bijwerken.js";
import { leesKicadSym, verzamel, bibliotheekNaam } from "../../diagramprofielen/schakeling/bibliotheek/leesKicadSym.js";
import { voegDefinitiesToe, keuzelijst } from "../../diagramprofielen/schakeling/bibliotheek/importeer.js";
import { bibliotheekPlan, binnenkantPlan, behuizingPlan, BIBLIOTHEEK_MAP } from "../../diagramprofielen/schakeling/bibliotheek/mappen.js";
import { DEFINITIE_TYPE, zetDefinitieBron } from "../../diagramprofielen/schakeling/bibliotheek/definitie.js";
import { elementVan, standVan, gebruikteProjecten } from "../projectContext.js";
import { koppelAanBibliotheek } from "../../diagramprofielen/schakeling/kicad/koppelBibliotheek.js";
import { isStil } from "../sync/operaties.js";
import { getProfieltype } from "../profieltypeRegistry";
import { vraagKeuze, toonMelding } from "../naamDialog.jsx";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

/**
 * Een KiCad-schema importeren. Staat het schema al in het model (zelfde bestandsnaam), dan vraagt
 * de Studio of het bijgewerkt moet worden: KiCad is dan de tekentafel, het model volgt. Geeft
 * `null` als de import hier al is afgehandeld of afgebroken.
 */
async function importeerKicad(tekst, bestandsnaam) {
  const ruw = kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam }));
  const store = getProfieltype("schakeling05")?.useStore;
  // Elk onderdeel met een definitie in de bibliotheek (dit project of een gebruikt project)
  // verwijst daar meteen naar, op lib_id (kicad/koppelBibliotheek.js).
  const bronnen = [
    { projectId: null, elements: store?.getState().elements || {} },
    ...gebruikteProjecten().map((p) => ({ projectId: p.id, elements: standVan(p.id, "schakeling05")?.elements || {} })),
  ];
  const koppeling = koppelAanBibliotheek(ruw, bronnen);
  const model = { ...ruw, elements: koppeling.elements };
  if (koppeling.gekoppeld || koppeling.zonder.length) {
    const tekstje = `${koppeling.gekoppeld} onderdeel/onderdelen verwijzen naar hun definitie in de bibliotheek.${koppeling.zonder.length ? ` Geen definitie voor: ${koppeling.zonder.slice(0, 12).join(", ")}${koppeling.zonder.length > 12 ? ", …" : ""}.` : ""}`;
    model.diagnostics = [...(model.diagnostics || []), { niveau: "info", tekst: tekstje }];
  }
  const plan = store ? vergelijkKicad(model, store.getState()) : null;
  if (!plan) return model; // nog niet in het model: gewone import
  const verdwenen = plan.elementen.verdwenen.length + plan.diagrammen.verdwenen.length;
  const keuze = await vraagKeuze({
    titel: "KiCad-schema bijwerken",
    label: `Dit schema staat al in het model. Verschil met het bestand: ${planSamenvatting(plan)}. Wat uit KiCad komt (waarden, symbolen, plek, bedrading) wint; wat je in Omnium toevoegde (beschrijving, map, verbanden) blijft.`,
    opties: [
      { waarde: "bijwerken", label: verdwenen ? "Bijwerken, en weghalen wat niet meer in het schema staat" : "Bijwerken" },
      ...(verdwenen ? [{ waarde: "laten", label: "Bijwerken, maar niets weghalen" }] : []),
      { waarde: "kopie", label: "Als kopie ernaast zetten" },
    ],
    bevestig: "Importeer",
  });
  if (!keuze) return null;
  if (keuze === "kopie") return model;
  const uit = werkKicadBij(store.getState(), model, plan, { verdwenenWeg: keuze === "bijwerken" });
  toonMelding({ titel: "Schema bijgewerkt", tekst: `${uit.toegevoegd} toegevoegd, ${uit.bijgewerkt} bijgewerkt, ${uit.verwijderd} weggehaald.${uit.melding ? ` ${uit.melding}` : ""}` });
  return null;
}

/**
 * Het open diagram als KiCad-schema (de rondreis, kicad/naarKicad.js): een geïmporteerd blad is
 * het bestand zoals het binnenkwam met wat hier veranderd of toegevoegd is; een hier getekend
 * diagram wordt een nieuw schema. Wat niet mee kan staat in de melding.
 */
function exporteerNaarKicad(useStore) {
  const s = useStore.getState();
  // Een hier getekend schema met blokken: het diagram en de binnenkant van elk blok, als één zip.
  if (heeftBlokken(s, s.actiefDiagramId)) {
    let alles;
    try {
      alles = exporteerBlokkenKicad(s, s.actiefDiagramId);
    } catch (e) {
      toonMelding({ titel: "Exporteren naar KiCad", tekst: String(e?.message || e) });
      return;
    }
    geefBestand(maakZip(alles.bestanden), `${alles.naam}.zip`, "application/zip");
    const samenvatting = `${alles.bestanden.length} bestanden: het diagram en de binnenkant van elk blok. Open in KiCad ${alles.bestanden[0].naam}.`;
    toonMelding({ titel: alles.diagnostiek.length ? "Geëxporteerd naar KiCad, met opmerkingen" : "Geëxporteerd naar KiCad", tekst: [samenvatting, ...alles.diagnostiek.map((d) => d.tekst)].join(" ") });
    return;
  }
  let uit;
  try {
    uit = exporteerKicad(s, s.actiefDiagramId);
  } catch (e) {
    toonMelding({ titel: "Exporteren naar KiCad", tekst: String(e?.message || e) });
    return;
  }
  if (uit.bijlagen?.length) {
    // Met modelbestanden (Sim.Library) erbij: één zip, zodat ze naast het schema blijven staan.
    geefBestand(maakZip([{ naam: uit.bestandsnaam, tekst: uit.tekst }, ...uit.bijlagen]), `${uit.bestandsnaam.replace(/\.kicad_sch$/i, "")}.zip`, "application/zip");
  } else {
    geefBestand(uit.tekst, uit.bestandsnaam, "text/plain;charset=utf-8");
  }
  if (uit.diagnostiek.length) toonMelding({ titel: "Geëxporteerd naar KiCad, met opmerkingen", tekst: uit.diagnostiek.map((d) => d.tekst).join(" ") });
}

/** Bestanden kiezen en als tekst lezen; leeg als er niets gekozen is. */
function kiesBestanden(accept) {
  return new Promise((klaar) => {
    const invoer = document.createElement("input");
    invoer.type = "file";
    invoer.accept = accept;
    invoer.multiple = true;
    invoer.onchange = async () => klaar(await Promise.all([...(invoer.files || [])].map(async (f) => ({ naam: f.name, tekst: await f.text() }))));
    invoer.click();
  });
}

/**
 * Onderdeeldefinities uit KiCad (bibliotheek/, besluit Mark 10-12: inlezen bij de gebruiker, niet
 * meeleveren): een of meer `.kicad_sym` uit de eigen installatie, of de symbolen van eigen schema's
 * (`.kicad_sch`). Een zoekbare lijst kiest één symbool, of alle. Een definitie die er al is wordt
 * bijgewerkt (bibliotheek/importeer.js).
 */
async function importeerBibliotheek(useStore) {
  const bestanden = await kiesBestanden(".kicad_sym,.kicad_sch");
  if (!bestanden.length) return;
  const fouten = [];
  const gelezen = bestanden.map((b) => {
    try {
      return { schema: /\.kicad_sch$/i.test(b.naam), definities: leesKicadSym(b.tekst, { bibliotheek: bibliotheekNaam(b.naam) }).definities };
    } catch (e) {
      fouten.push(`${b.naam}: ${e?.message || e}`);
      return null;
    }
  });
  // Eerst de bibliotheken, dan de schema's: een lib_id uit een bibliotheek wint.
  const volgorde = gelezen.filter(Boolean).sort((a, b) => Number(a.schema) - Number(b.schema));
  const { definities } = verzamel(volgorde.map((g) => g.definities));
  if (!definities.length) {
    toonMelding({ titel: "Onderdelen uit KiCad", tekst: `Geen onderdelen gevonden.${fouten.length ? ` ${fouten.join(" ")}` : ""}` });
    return;
  }
  const keuze = await vraagKeuze({ titel: "Onderdelen uit KiCad", label: `${definities.length} onderdelen gelezen. Kies er een (typ om te zoeken), of alle.`, opties: keuzelijst(definities), zoekbaar: true, bevestig: "Toevoegen" });
  if (!keuze) return;
  const gekozen = keuze === "*" ? definities : definities.filter((d) => d.id === keuze);
  const s = useStore.getState();
  const uit = voegDefinitiesToe(s.elements, gekozen);
  if (Object.keys(uit.zet).length) s.patchElementen({ zet: uit.zet, wis: [] });
  const delen = [uit.nieuw.length && `${uit.nieuw.length} toegevoegd`, uit.bijgewerkt.length && `${uit.bijgewerkt.length} bijgewerkt`, uit.ongewijzigd.length && `${uit.ongewijzigd.length} ongewijzigd`].filter(Boolean);
  toonMelding({ titel: "Onderdelen uit KiCad", tekst: `${delen.join(", ")}${uit.nieuw.length ? `, in de map ${BIBLIOTHEEK_MAP}` : ""}. Kies bij een onderdeel de eigenschap "definitie" en daarna "Bijwerken uit de bibliotheek".${fouten.length ? ` Niet gelezen: ${fouten.join(" ")}` : ""}` });
}

/** Een map-id zoals de Studio ze maakt (modellerenActivity.jsx). */
let _bibTeller = 0;
const nieuwBibMapId = () => `map_${Date.now()}_b${(_bibTeller += 1)}`;

/**
 * Zet de onderdeeldefinities die nog nergens in de projectboom staan in de map Bibliotheek, met
 * een submap per KiCad-bibliotheek (bibliotheek/mappen.js). Mappen en plaatsing in elk één stap.
 * De boom-store wordt pas hier geladen: een statische import trekt modellerenActivity (DOM) mee
 * in de profielgenerator voor de MCP (scripts/profielen-voor-mcp.mjs).
 * @returns {Promise<number>} het aantal geplaatste definities
 */
async function zetInBibliotheekMap(useStore) {
  const { useModellerenStore } = await import("./modellerenActivity.jsx");
  const ms = useModellerenStore.getState();
  const plan = bibliotheekPlan({ mappen: ms.mappen, plaatsing: ms.plaatsing, profielId: "schakeling05", elements: useStore.getState().elements, maakId: nieuwBibMapId });
  if (plan.geplaatst) {
    if (plan.nieuweMappen.length) ms.nieuweMappen(plan.nieuweMappen);
    useModellerenStore.getState().plaatsPerMap(plan.keysPerMap);
  }
  // De binnenkant van een definitie in de map van die definitie.
  const st = useStore.getState();
  const binnen = binnenkantPlan({ plaatsing: useModellerenStore.getState().plaatsing, profielId: "schakeling05", elements: st.elements, diagrams: st.diagrams });
  if (Object.keys(binnen).length) useModellerenStore.getState().plaatsPerMap(binnen);
  // Een behuizing (1.14.0) in de map van het diagram van haar eerste deel.
  const beh = behuizingPlan({ plaatsing: useModellerenStore.getState().plaatsing, profielId: "schakeling05", elements: st.elements, diagrams: st.diagrams });
  if (Object.keys(beh).length) useModellerenStore.getState().plaatsPerMap(beh);
  return plan.geplaatst;
}

/** Download een bestand. */
function geefBestand(inhoud, naam, type) {
  const blob = new Blob([inhoud], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = naam;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Het open diagram als SPICE-netlijst (`.cir`, spice.js; profiel 1.25.0): het hele schema als het
 * diagram bij een schema hoort, anders het diagram met zijn subschakelingen. Wat zonder
 * simulatiemodel is overgeslagen staat in de melding; analyses (`.tran`, `.ac`) voeg je zelf toe.
 */
function exporteerSpice(useStore) {
  const s = useStore.getState();
  const { titel, onderdelen } = spiceBereik(s, s.actiefDiagramId);
  const uit = naarSpice(s.elements, { titel, onderdelen });
  geefBestand(uit.tekst, `${String(titel).replace(/[^\w.-]+/g, "_")}.cir`, "text/plain;charset=utf-8");
  const over = uit.overgeslagen.map((o) => `${o.naam} (${o.reden})`);
  toonMelding({ titel: over.length ? "SPICE-netlijst, met overgeslagen onderdelen" : "SPICE-netlijst", tekst: `${uit.kaart.length} onderdelen in de netlijst.${uit.stuurbaar.length ? ` ${uit.stuurbaar.length} DAC-uitgangen staan als bron op 0 V (of de waarde uit Sim.Params): ${uit.stuurbaar.map((b) => b.sleutel).join(", ")}.` : ""}${uit.aangepast.length ? ` Anders dan op het schema: ${uit.aangepast.map((o) => `${o.naam} ${o.uitleg}`).join("; ")}.` : ""}${over.length ? ` Overgeslagen: ${over.join("; ")}.` : ""}` });
}

/**
 * Het hele schema van het open diagram naar KiCad: alle bladen in één zip (kicad/naarKicad.js,
 * `exporteerSchemaKicad`). Het open diagram mag elk blad van het schema zijn.
 */
function exporteerSchemaNaarKicad(useStore) {
  const s = useStore.getState();
  const schema = schemaVanDiagram(s.elements, s.actiefDiagramId);
  if (!schema) {
    toonMelding({ titel: "Schema naar KiCad", tekst: "Dit diagram hoort niet bij een schema. Een schema ontstaat bij het importeren uit KiCad; een los diagram exporteer je met \"Exporteer diagram naar KiCad\"." });
    return;
  }
  let uit;
  try {
    uit = exporteerSchemaKicad(s, schema.id);
  } catch (e) {
    toonMelding({ titel: "Schema naar KiCad", tekst: String(e?.message || e) });
    return;
  }
  geefBestand(maakZip(uit.bestanden), `${uit.naam}.zip`, "application/zip");
  const samenvatting = `${uit.bestanden.length} bestand(en), waarvan ${uit.gewijzigd.length} gewijzigd.`;
  toonMelding({ titel: uit.diagnostiek.length ? "Schema naar KiCad, met opmerkingen" : "Schema naar KiCad", tekst: [samenvatting, ...uit.diagnostiek.map((d) => d.tekst)].join(" ") });
}

/**
 * Boomregel van de bibliotheek (1.12.0): een nieuwe onderdeeldefinitie, uit de import, uit
 * "Vastleggen in de bibliotheek" of van de assistent, komt vanzelf in de map Bibliotheek. Zoals
 * BOOM-1 in modellerenActivity: alleen bij een eigen wijziging (niet bij andermans operaties of
 * het laden van een project, `isStil`), na de lopende actie, en één tegelijk (anders maken twee
 * snelle wijzigingen elk een map Bibliotheek).
 */
function volgNieuweDefinities() {
  const store = getProfieltype("schakeling05")?.useStore;
  if (!store?.subscribe) return;
  let vorige = store.getState().elements;
  let vorigeDiagrammen = store.getState().diagrams;
  let rij = Promise.resolve();
  store.subscribe((s) => {
    const na = s.elements;
    const naD = s.diagrams;
    if (na === vorige && naD === vorigeDiagrammen) return;
    const voor = vorige;
    const voorD = vorigeDiagrammen;
    vorige = na;
    vorigeDiagrammen = naD;
    if (isStil() || !na) return;
    // Een nieuwe definitie of een nieuwe behuizing (een element waar een deel naar wijst).
    // Let op: een deel krijgt zijn behuizing pas na het plaatsen (hook naPlaatsen), dus kijk naar elk
    // gewijzigd element, niet alleen naar nieuwe.
    const nieuweDefinitie = na !== voor && Object.keys(na).some((id) => na[id] !== voor?.[id] && ((!voor?.[id] && na[id]?.elementType === DEFINITIE_TYPE) || (na[id]?.data?.behuizing && !voor?.[na[id].data.behuizing])));
    // Een nieuwe binnenkant (1.13.0) komt bij haar definitie.
    const nieuwDiagram = naD !== voorD && Object.keys(naD || {}).some((id) => !voorD?.[id]);
    if (!nieuweDefinitie && !nieuwDiagram) return;
    rij = rij.then(() => zetInBibliotheekMap(store)).catch(() => {});
  });
}

registreerSchakeling();
// Een definitie uit een gebruikt project (plan Gebruikte projecten, fase 3): het profiel vindt
// haar via de stand van dat project (alleen-lezen).
zetDefinitieBron(elementVan);

const activiteit = maakDiagramActiviteit({
  id: "schakeling05",
  label: "Schakeling",
  icon: <IconSchakeling05 />,
  descriptor: schakelingDiagramType,
  maakElement,
  persistKey: "studio05-schakeling",
  taakbalkSleutel: "studio05-taakbalken-schakeling",
  menuPrefix: "sch05",
  menuLabel: "Schakeling",
  // "Draden opnieuw leggen (heel diagram)" is een handeling van het diagramtype (descriptor.js,
  // `acties`): de Studio zet die zelf in dit menu en in het rechtsklikmenu van het lege canvas.
  hoofdmenuExtra: [
    { id: "export-kicad", label: "Exporteer diagram naar KiCad (.kicad_sch)…", run: exporteerNaarKicad },
    { id: "export-kicad-schema", label: "Exporteer schema naar KiCad (alle bladen, .zip)…", run: exporteerSchemaNaarKicad },
    { id: "export-spice", label: "Exporteer als SPICE-netlijst (.cir)…", run: exporteerSpice },
    { id: "import-kicad-bibliotheek", label: "Importeer onderdelen uit KiCad (.kicad_sym, .kicad_sch)…", run: importeerBibliotheek },
  ],
  kleur: "#15803d",
  standaardVerborgen: true, // preview-profiel; via Modelleren + instellingen bereikbaar
  previewTekst: "Elektronische schakeling — onderdelen met pootjes, netten en draden; subschakelingen met doorklik; import uit KiCad.",
  devHookNaam: "__schakeling05Store",
  koppeling: {
    /**
     * KiCad-schema (.kicad_sch, KiCad 6 en later) → onderdelen, netten en één diagram per blad.
     * Eén bestand: onderliggende bladen die in andere bestanden staan komen niet mee (het
     * script scripts/importeer-kicad.mjs leest ze wel van schijf). Opnieuw importeren werkt het
     * model bij (kicad/bijwerken.js).
     */
    importBestand: {
      label: "Importeer KiCad-schema (.kicad_sch)…",
      accept: ".kicad_sch",
      verwerk: importeerKicad,
    },
    /** De netlijst als tekst: per net de pootjes die eraan hangen. */
    exportBestand: {
      label: "Exporteer netlijst (.txt)…",
      maak: (staat) => netlijstTekst(staat.elements),
      bestandsnaam: () => "netlijst.txt",
    },
  },
});

volgNieuweDefinities();

export default activiteit;
