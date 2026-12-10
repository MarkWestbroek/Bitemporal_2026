// @ts-check
/**
 * gebruiktActies — *Project → Gebruikte projecten…* (plan "2026-12-10 Gebruikte projecten",
 * fase 1): een project gaan gebruiken (van de server of uit een bestand), opnieuw laden, of niet
 * meer gebruiken. De regels staan in het werkproject (`structuur.gebruikt`); de inhoud in
 * `gebruikteProjectenStore.js`.
 */
import { vraagKeuze, vraagBevestiging, toonMelding } from "../naamDialog.jsx";
import { lijstProjecten, haalProjectOp, haalOpsOp, normaliseerProjectData } from "../activities/projectSync.js";
import { magGebruiken, regelVoor, beschrijfRegel } from "./gebruiktProject.js";
import { useGebruikteProjecten, laadGebruiktProject, zetGebruiktUitBestand, standVanGebruikt, synchroniseerGebruikt } from "./gebruikteProjectenStore.js";

const api = { haalProject: haalProjectOp, haalOps: haalOpsOp };

/** Houd de geladen projecten in lijn met de regels van het werkproject (bij openen en wijzigen). */
export const houdGebruiktBij = (regels) => synchroniseerGebruikt(regels || {}, api);

const STATUS = { laden: "wordt geladen…", geladen: "geladen", fout: "niet geladen", ontbreekt: "bestand niet geladen" };

/** Eén regel tekst per gebruikt project, voor de projectinformatie en het dialoogvenster. */
export function gebruiktOverzicht(regels) {
  const geladen = useGebruikteProjecten.getState().projecten;
  return Object.values(regels || {}).map((r) => {
    const g = geladen[r.id];
    const aantal = g?.index ? `, ${g.index.length} elementen` : "";
    return `${beschrijfRegel(r)} — ${STATUS[g?.status] || "niet geladen"}${aantal}${g?.fout ? ` (${g.fout})` : ""}`;
  });
}

/** Kies een werkbestand (.json) en geef de inhoud, of null. */
function kiesWerkbestand() {
  return new Promise((klaar) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.setAttribute("data-testid", "gebruikt-bestand");
    inp.style.display = "none";
    inp.addEventListener("change", async () => {
      const f = inp.files?.[0];
      inp.remove();
      if (!f) return klaar(null);
      try {
        klaar({ naam: f.name, data: JSON.parse(await f.text()) });
      } catch {
        toonMelding({ titel: "Gebruikte projecten", tekst: "Dit bestand is geen geldig JSON-werkbestand." });
        klaar(null);
      }
    });
    inp.addEventListener("cancel", () => { inp.remove(); klaar(null); });
    document.body.appendChild(inp);
    inp.click();
  });
}

/** De regels van al geladen projecten, voor de kringcontrole. */
const bekend = (id) => standVanGebruikt(id)?.gebruikt || null;

/**
 * Neem een geladen stand op als gebruikt project, na de controle op zichzelf en kringen.
 * @returns {boolean} gelukt
 */
function neemOp(stand, { werkprojectId, zetRegel, bron }) {
  const bezwaar = magGebruiken(werkprojectId, stand, bekend);
  if (bezwaar) {
    useGebruikteProjecten.getState().wis(stand.project.id);
    toonMelding({ titel: "Kan dit project niet gebruiken", tekst: bezwaar });
    return false;
  }
  zetRegel(regelVoor(stand, { bron }));
  return true;
}

/**
 * *Project → Gebruikte projecten…*
 * @param {{werkprojectId: string, regels: Record<string, any>, zetRegel: (regel: any) => void, wisRegel: (id: string) => void}} ctx
 */
export async function beheerGebruikteProjecten({ werkprojectId, regels, zetRegel, wisRegel }) {
  const lijst = Object.values(regels || {});
  const overzicht = gebruiktOverzicht(regels);
  const keuze = await vraagKeuze({
    titel: "Gebruikte projecten",
    label: lijst.length
      ? `Dit project gebruikt:\n${overzicht.map((r) => `• ${r}`).join("\n")}\n\nElementen uit een gebruikt project staan hier alleen-lezen; je verwijst ernaar, ze worden niet gekopieerd.`
      : "Dit project gebruikt nog geen ander project. Een gebruikt project (bv. een bibliotheek) staat hier alleen-lezen; je verwijst naar zijn elementen, ze worden niet gekopieerd.",
    opties: [
      { waarde: "server", label: "Een project van de server gebruiken…" },
      { waarde: "bestand", label: "Een project uit een bestand gebruiken…" },
      ...lijst.map((r) => ({ waarde: `laad:${r.id}`, label: `Opnieuw laden: ${r.naam}` })),
      ...lijst.map((r) => ({ waarde: `weg:${r.id}`, label: `Niet meer gebruiken: ${r.naam}` })),
    ],
    bevestig: "Verder",
  });
  if (!keuze) return;

  if (keuze === "server") {
    let projecten;
    try {
      projecten = (await lijstProjecten()) || [];
    } catch (e) {
      toonMelding({ titel: "Gebruikte projecten", tekst: `De projecten van de server zijn niet op te halen: ${e?.message || e}` });
      return;
    }
    const kandidaten = projecten.filter((p) => p.id !== werkprojectId && !regels?.[p.id]);
    if (!kandidaten.length) {
      toonMelding({ titel: "Gebruikte projecten", tekst: "Er is geen ander project op de server waar je bij mag en dat je nog niet gebruikt." });
      return;
    }
    const id = await vraagKeuze({ titel: "Project gebruiken", label: "Welk project wil je gebruiken?", opties: kandidaten.map((p) => ({ waarde: p.id, label: p.naam })), zoekbaar: true, bevestig: "Gebruiken" });
    if (!id) return;
    try {
      const stand = await laadGebruiktProject(id, { ...api, naam: kandidaten.find((p) => p.id === id)?.naam });
      neemOp(stand, { werkprojectId, zetRegel, bron: "server" });
    } catch (e) {
      useGebruikteProjecten.getState().wis(id);
      toonMelding({ titel: "Gebruikte projecten", tekst: `Het project is niet te laden: ${e?.message || e}` });
    }
    return;
  }

  if (keuze === "bestand") {
    const bestand = await kiesWerkbestand();
    if (!bestand) return;
    const norm = normaliseerProjectData(bestand.data, { bestandsnaam: bestand.naam });
    if (!norm.ok) {
      toonMelding({ titel: "Gebruikte projecten", tekst: norm.fout });
      return;
    }
    neemOp(zetGebruiktUitBestand(norm.data), { werkprojectId, zetRegel, bron: "bestand" });
    return;
  }

  const [wat, id] = keuze.split(/:(.*)/s);
  const regel = regels?.[id];
  if (!regel) return;
  if (wat === "laad") {
    if (regel.bron === "bestand") {
      const bestand = await kiesWerkbestand();
      const norm = bestand && normaliseerProjectData(bestand.data, { bestandsnaam: bestand.naam });
      if (!norm) return;
      if (!norm.ok || norm.data.project.id !== id) {
        toonMelding({ titel: "Gebruikte projecten", tekst: norm.ok ? `Dit bestand is een ander project ("${norm.data.project.naam}"), niet "${regel.naam}".` : norm.fout });
        return;
      }
      zetGebruiktUitBestand(norm.data);
      return;
    }
    useGebruikteProjecten.getState().wis(id);
    await laadGebruiktProject(id, { ...api, naam: regel.naam }).catch((e) => toonMelding({ titel: "Gebruikte projecten", tekst: `Het project is niet te laden: ${e?.message || e}` }));
    return;
  }
  if (wat === "weg") {
    const ok = await vraagBevestiging({
      titel: "Niet meer gebruiken",
      tekst: `"${regel.naam}" niet meer gebruiken? Verwijzingen naar elementen uit dat project blijven staan, maar lossen niet meer op tot je het project weer gebruikt.`,
      bevestig: "Niet meer gebruiken",
      gevaar: true,
    });
    if (ok) wisRegel(id);
  }
}
