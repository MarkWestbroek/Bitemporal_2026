// @ts-check
/**
 * gebruiktActies — *Project → Gebruikte projecten…* (plan "2026-12-10 Gebruikte projecten",
 * fase 1): een project gaan gebruiken (van de server of uit een bestand), opnieuw laden, of niet
 * meer gebruiken. De regels staan in het werkproject (`structuur.gebruikt`); de inhoud in
 * `gebruikteProjectenStore.js`.
 */
import { vraagKeuze, vraagBevestiging, toonMelding } from "../naamDialog.jsx";
import { lijstProjecten, haalProjectOp, haalOpsOp, normaliseerProjectData, modelVersies, modelIndex, modelElementen, modelUitgave } from "../activities/projectSync.js";
import { magGebruiken, regelVoor, regelVoorVersie, beschrijfRegel, indexVerschil, nieuwereVersie, nieuwsteVersie, verwijzingenNaar } from "./gebruiktProject.js";
import { useGebruikteProjecten, laadGebruiktProject, laadGepind, zetGebruiktUitBestand, standVanGebruikt, synchroniseerGebruikt, vraagElementen, laadVolledig } from "./gebruikteProjectenStore.js";
import { vergelijkVersie } from "../centraal.js";

const api = { haalProject: haalProjectOp, haalOps: haalOpsOp, modelIndex };

/** Haal elementen van een gepind gebruikt project op (de canvas en de kiezer vragen dit). */
export const haalGebruikteElementen = (projectId, refs) => vraagElementen(projectId, refs, { modelElementen });

/** Laad een gepind gebruikt project in zijn geheel (om een diagram ervan te openen). */
export const haalGebruiktVolledig = (projectId) => laadVolledig(projectId, { modelUitgave });

/** Nieuwere versies per gepind project: projectId → versie. Wordt bij het laden bijgewerkt. */
const _nieuwer = new Map();
export const nieuwereVersieVan = (projectId) => _nieuwer.get(projectId) || null;

/** Kijk per gepinde regel of er een nieuwere versie is (stil; fouten tellen niet). */
export async function zoekNieuwereVersies(regels) {
  for (const r of Object.values(regels || {})) {
    if (!r?.versie || !r.lijn) continue;
    try {
      const n = nieuwereVersie(r, (await modelVersies(r.lijn))?.versies);
      if (n) _nieuwer.set(r.id, n);
      else _nieuwer.delete(r.id);
    } catch {
      // Geen versielijst (oude API, geen leesrecht): geen melding.
    }
  }
  // Een kleine prik zodat de boom opnieuw tekent.
  const st = useGebruikteProjecten.getState();
  for (const id of _nieuwer.keys()) if (st.projecten[id]) st.zet({ ...st.projecten[id] });
}

/** Houd de geladen projecten in lijn met de regels van het werkproject (bij openen en wijzigen). */
export const houdGebruiktBij = (regels) => synchroniseerGebruikt(regels || {}, api).then(() => zoekNieuwereVersies(regels));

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
  const bijTeWerken = lijst.filter((r) => nieuwereVersieVan(r.id));
  const keuze = await vraagKeuze({
    titel: "Gebruikte projecten",
    label: lijst.length
      ? `Dit project gebruikt:\n${overzicht.map((r) => `• ${r}`).join("\n")}\n\nElementen uit een gebruikt project staan hier alleen-lezen; je verwijst ernaar, ze worden niet gekopieerd.`
      : "Dit project gebruikt nog geen ander project. Een gebruikt project (bv. een bibliotheek) staat hier alleen-lezen; je verwijst naar zijn elementen, ze worden niet gekopieerd.",
    opties: [
      { waarde: "versie", label: "Een uitgebrachte versie gebruiken (gepind)…" },
      { waarde: "server", label: "Een project van de server gebruiken (laatste stand)…" },
      { waarde: "bestand", label: "Een project uit een bestand gebruiken…" },
      ...bijTeWerken.map((r) => ({ waarde: `bij:${r.id}`, label: `Bijwerken: ${r.naam} ${r.versie} → ${nieuwereVersieVan(r.id)}` })),
      ...lijst.filter((r) => r.versie && !bijTeWerken.includes(r)).map((r) => ({ waarde: `kies:${r.id}`, label: `Andere versie kiezen: ${r.naam} (nu ${r.versie})` })),
      ...lijst.map((r) => ({ waarde: `laad:${r.id}`, label: `Opnieuw laden: ${r.naam}` })),
      ...lijst.map((r) => ({ waarde: `weg:${r.id}`, label: `Niet meer gebruiken: ${r.naam}` })),
    ],
    bevestig: "Verder",
  });
  if (!keuze) return;

  if (keuze === "versie") {
    await gebruikVersie({ werkprojectId, regels, zetRegel });
    return;
  }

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
  if (wat === "bij" || wat === "kies") {
    await wisselVersie(regel, { zetRegel, naar: wat === "bij" ? nieuwereVersieVan(id) : null });
    return;
  }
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

/** Een versie kiezen uit de lijst van een lijn (nieuwste bovenaan). */
async function kiesVersie(lijn, naam, { huidig = null, label = null } = {}) {
  let lijst;
  try {
    lijst = await modelVersies(lijn);
  } catch (e) {
    toonMelding({ titel: "Gebruikte projecten", tekst: e?.status === 404 ? `Van "${naam}" is geen versie uitgebracht, of je mag het project niet lezen.` : `De versies zijn niet op te halen: ${e?.message || e}` });
    return null;
  }
  const versies = (lijst?.versies || []).slice().sort((a, b) => vergelijkVersie(b.versie, a.versie));
  if (!versies.length) {
    toonMelding({ titel: "Gebruikte projecten", tekst: `Van "${naam}" is nog geen versie uitgebracht. Breng er eerst een uit in dat project (Project → Versie uitbrengen…), of gebruik de laatste stand.` });
    return null;
  }
  const nieuwste = nieuwsteVersie(versies);
  return vraagKeuze({
    titel: `Versie van ${naam}`,
    label: label || "Welke versie? Je werkproject blijft op deze versie tot je zelf bijwerkt.",
    opties: versies.map((v) => ({ waarde: v.versie, label: `${v.versie}${v.versie === nieuwste ? " (nieuwste)" : ""}${v.versie === huidig ? " (nu in gebruik)" : ""}${v.notitie ? ` — ${String(v.notitie).split("\n")[0].slice(0, 80)}` : ""}` })),
    waarde: huidig && huidig !== nieuwste ? nieuwste : versies[0].versie,
    bevestig: "Gebruiken",
  });
}

/** Een uitgebrachte versie van een project van de server gaan gebruiken. */
async function gebruikVersie({ werkprojectId, regels, zetRegel }) {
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
  const id = await vraagKeuze({ titel: "Project gebruiken", label: "Van welk project wil je een uitgebrachte versie gebruiken?", opties: kandidaten.map((p) => ({ waarde: p.id, label: p.naam })), zoekbaar: true, bevestig: "Verder" });
  if (!id) return;
  const naam = kandidaten.find((p) => p.id === id)?.naam || id;
  const versie = await kiesVersie(id, naam);
  if (!versie) return;
  const regel = regelVoorVersie({ lijn: id, naam, versie });
  try {
    const stand = await laadGepind(regel, { modelIndex });
    const bezwaar = magGebruiken(werkprojectId, stand, bekend);
    if (bezwaar) {
      useGebruikteProjecten.getState().wis(id);
      toonMelding({ titel: "Kan dit project niet gebruiken", tekst: bezwaar });
      return;
    }
    zetRegel(regel);
  } catch (e) {
    useGebruikteProjecten.getState().wis(id);
    toonMelding({ titel: "Gebruikte projecten", tekst: `De versie is niet te laden: ${e?.message || e}` });
  }
}

/** @type {() => {elements: any, diagrams: any}[]} */
let _werkstores = () => [];
/** De Modelleren-activiteit meldt hoe de stores van het werkproject te lezen zijn. */
export function zetWerkstores(fn) {
  _werkstores = typeof fn === "function" ? fn : () => [];
}

/**
 * Een gepind project naar een andere versie brengen, met een overzicht van wat er verandert
 * (plan §5 regel 3: bijwerken is een handeling met een overzicht).
 */
async function wisselVersie(regel, { zetRegel, naar = null }) {
  const doel = naar || (await kiesVersie(regel.lijn, regel.naam, { huidig: regel.versie, label: `Nu in gebruik: ${regel.versie}. Naar welke versie?` }));
  if (!doel || doel === regel.versie) return;
  let oud, nieuw;
  try {
    [oud, nieuw] = await Promise.all([modelIndex(regel.lijn, regel.versie), modelIndex(regel.lijn, doel)]);
  } catch (e) {
    toonMelding({ titel: "Bijwerken", tekst: `De versies zijn niet op te halen: ${e?.message || e}` });
    return;
  }
  const v = indexVerschil(oud, nieuw, verwijzingenNaar(regel.id, _werkstores()));
  const noem = (lijst, max = 8) => lijst.slice(0, max).map((e) => `  • ${e.naam || e.id}${e.wat ? ` (${e.wat.join(", ")})` : ""}`).concat(lijst.length > max ? [`  … en nog ${lijst.length - max}`] : []);
  const regels = [
    `${regel.naam}: ${regel.versie} → ${doel}${vergelijkVersie(doel, regel.versie) < 0 ? " (terug naar een oudere versie)" : ""}.`,
    "",
    `Nieuw: ${v.nieuwe.length}, gewijzigd: ${v.gewijzigd.length}, verdwenen: ${v.weg.length}.`,
    ...(v.gewijzigd.length ? ["", "Gewijzigd:", ...noem(v.gewijzigd)] : []),
    ...(v.weg.length ? ["", "Verdwenen:", ...noem(v.weg)] : []),
    ...(v.inGebruik.length ? ["", `Let op: ${v.inGebruik.length} verdwenen ${v.inGebruik.length === 1 ? "element wordt" : "elementen worden"} in dit project gebruikt; ${v.inGebruik.length === 1 ? "die verwijzing lost" : "die verwijzingen lossen"} daarna niet meer op:`, ...noem(v.inGebruik)] : []),
  ];
  const ok = await vraagBevestiging({ titel: "Andere versie gebruiken?", tekst: regels.join("\n"), bevestig: `Gebruik ${doel}`, gevaar: v.inGebruik.length > 0 });
  if (!ok) return;
  zetRegel({ ...regel, versie: doel });
  _nieuwer.delete(regel.id);
}
