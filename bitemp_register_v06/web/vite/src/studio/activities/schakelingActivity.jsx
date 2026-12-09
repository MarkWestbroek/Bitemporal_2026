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
import { exporteerKicad } from "../../diagramprofielen/schakeling/kicad/naarKicad.js";
import { legAlleDraden, pasToe } from "../../diagramprofielen/schakeling/bedraad.js";
import { vergelijkKicad, werkKicadBij, planSamenvatting } from "../../diagramprofielen/schakeling/kicad/bijwerken.js";
import { getProfieltype } from "../profieltypeRegistry";
import { vraagKeuze, toonMelding } from "../naamDialog.jsx";
import { maakDiagramActiviteit } from "./maakDiagramActiviteit.jsx";

/**
 * Een KiCad-schema importeren. Staat het schema al in het model (zelfde bestandsnaam), dan vraagt
 * de Studio of het bijgewerkt moet worden: KiCad is dan de tekentafel, het model volgt. Geeft
 * `null` als de import hier al is afgehandeld of afgebroken.
 */
async function importeerKicad(tekst, bestandsnaam) {
  const model = kicadNaarCoreModel(leesKicad(tekst, { bestandsnaam }));
  const store = getProfieltype("schakeling05")?.useStore;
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
  let uit;
  try {
    uit = exporteerKicad(s, s.actiefDiagramId);
  } catch (e) {
    toonMelding({ titel: "Exporteren naar KiCad", tekst: String(e?.message || e) });
    return;
  }
  const blob = new Blob([uit.tekst], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = uit.bestandsnaam;
  a.click();
  URL.revokeObjectURL(url);
  if (uit.diagnostiek.length) toonMelding({ titel: "Geëxporteerd naar KiCad, met opmerkingen", tekst: uit.diagnostiek.map((d) => d.tekst).join(" ") });
}

registreerSchakeling();

export default maakDiagramActiviteit({
  id: "schakeling05",
  label: "Schakeling",
  icon: <IconSchakeling05 />,
  descriptor: schakelingDiagramType,
  maakElement,
  persistKey: "studio05-schakeling",
  taakbalkSleutel: "studio05-taakbalken-schakeling",
  menuPrefix: "sch05",
  menuLabel: "Schakeling",
  // Alle draden van het open diagram opnieuw leggen (router.js): korte netten eerst. Eén stap
  // voor ongedaan maken. Zelf getekende hoeken vervallen.
  hoofdmenuExtra: [
    { id: "export-kicad", label: "Exporteer diagram naar KiCad (.kicad_sch)…", run: exporteerNaarKicad },
    {
      id: "leg-alle-draden",
      label: "Draden opnieuw leggen (heel diagram)",
      run: (useStore) => {
        const s = useStore.getState();
        const gedaan = pasToe(s, legAlleDraden(s, s.actiefDiagramId));
        if (!gedaan) toonMelding({ titel: "Draden opnieuw leggen", tekst: "De draden lagen al goed; er is niets veranderd." });
      },
    },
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
