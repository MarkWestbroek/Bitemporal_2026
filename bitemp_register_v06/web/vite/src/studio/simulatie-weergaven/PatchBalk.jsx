/**
 * PatchBalk — een patch kiezen, bewaren en uitwisselen (patches.js), naast het paneel. Eigen patches
 * staan in deze browser; als bestand (`.patch.json`) gaan ze naar een ander of naar MusicBrain.
 *
 * Kiezen zet de standen in één keer. Draai je daarna aan een knop, dan staat er *gewijzigd* bij: de
 * bewaarde patch verandert pas met Bewaar. Een patch van de Studio overschrijf je niet; die bewaar je
 * onder een eigen naam.
 */
import { useRef, useState } from "react";
import { toonMelding, vraagBevestiging, vraagNaam } from "../naamDialog";
import { isGewijzigd, leesEigen, maakPatch, naarBestand, schrijfEigen, standenVan, uitBestand, vastePatches } from "./patches.js";

const knop = { padding: "3px 8px", fontSize: 12, borderRadius: 4, border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-panel-head, #eceef2)", color: "var(--s-fg, #1f2937)", cursor: "pointer" };
const nieuwId = () => `patch_${crypto.randomUUID()}`;
/** Een naam die nog niet bestaat: "Bas", "Bas (2)", "Bas (3)". */
const vrijeNaam = (naam, lijst) => {
  let n = naam;
  for (let i = 2; lijst.some((p) => p.name === n); i++) n = `${naam} (${i})`;
  return n;
};

/**
 * @param {{paneel: import("./panelen.js").Paneel, standen: import("./patches.js").Standen, gekozen: string|null,
 *   kies: (id: string|null) => void, zetStanden: (standen: import("./patches.js").Standen) => void}} props
 */
export function PatchBalk({ paneel, standen, gekozen, kies, zetStanden }) {
  const [eigen, setEigen] = useState(() => leesEigen(paneel));
  const vaste = vastePatches(paneel);
  const alle = [...vaste, ...eigen];
  const patch = alle.find((p) => p.id === gekozen) || null;
  const gewijzigd = !!patch && isGewijzigd(paneel, patch, standen);
  const bestand = useRef(/** @type {HTMLInputElement|null} */ (null));

  /** Bewaart de lijst in de browser; lukt dat niet, dan blijft alles zoals het was en zegt hij waarom. */
  const schrijf = (lijst) => {
    try {
      schrijfEigen(paneel, lijst);
    } catch (e) {
      toonMelding({ titel: "Niet bewaard", tekst: `De browser kon de patch niet bewaren (${String(e?.message || e)}). Exporteer hem als bestand.` });
      return false;
    }
    setEigen(lijst);
    return true;
  };
  const laad = (id) => {
    const p = alle.find((x) => x.id === id) || null;
    kies(p?.id ?? null);
    if (p) zetStanden(standenVan(paneel, p));
  };
  const bewaar = () => {
    if (!patch || patch.vast) return bewaarAls();
    schrijf(leesEigen(paneel).map((p) => (p.id === patch.id ? maakPatch(paneel, standen, { id: p.id, name: p.name, uit: p }) : p)));
  };
  const bewaarAls = async () => {
    const naam = (await vraagNaam({ titel: "Patch bewaren", waarde: vrijeNaam(patch ? patch.name : "Mijn patch", alle), bevestig: "Bewaren" }))?.trim();
    if (!naam) return;
    // Opnieuw lezen: een ander tabblad kan intussen ook bewaard hebben.
    const lijst = leesEigen(paneel);
    const nieuw = maakPatch(paneel, standen, { id: nieuwId(), name: vrijeNaam(naam, [...vaste, ...lijst]), uit: patch });
    if (schrijf([...lijst, nieuw])) kies(nieuw.id);
  };
  const verwijder = async () => {
    if (!patch || patch.vast) return;
    if (!(await vraagBevestiging({ titel: "Patch weggooien?", tekst: `"${patch.name}" staat alleen in deze browser en is daarna weg. De knoppen blijven staan.`, bevestig: "Weggooien", gevaar: true }))) return;
    if (schrijf(leesEigen(paneel).filter((p) => p.id !== patch.id))) kies(null);
  };
  const exporteer = () => {
    // Wat je hoort, dus met wat je nog niet bewaard hebt.
    const nu = maakPatch(paneel, standen, { id: patch && !patch.vast ? patch.id : nieuwId(), name: patch?.name || "Mijn patch", uit: patch });
    const url = URL.createObjectURL(new Blob([JSON.stringify(naarBestand(paneel, nu), null, 1)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nu.name.replace(/[\\/:*?"<>|]/g, "-")}.patch.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const importeer = async (/** @type {File|undefined} */ f) => {
    if (!f) return;
    try {
      const binnen = uitBestand(paneel, await f.text(), nieuwId);
      const lijst = leesEigen(paneel);
      for (const p of binnen) lijst.push({ ...p, name: vrijeNaam(p.name, [...vaste, ...lijst]) });
      if (!schrijf(lijst)) return;
      const eerste = lijst[lijst.length - binnen.length];
      kies(eerste.id);
      zetStanden(standenVan(paneel, eerste));
    } catch (e) {
      toonMelding({ titel: "Importeren lukte niet", tekst: String(e?.message || e) });
    }
  };

  return (
    <div data-testid="simulatie-patches" data-gewijzigd={gewijzigd ? "ja" : "nee"} style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 4 }} title={patch?.description || "Kies een klank: de knoppen springen naar hun stand"}>
        Patch
        <select
          data-testid="simulatie-patch"
          style={{ fontSize: 12, padding: "2px 4px", maxWidth: 170, border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 3, background: "var(--s-bg, #fff)", color: "var(--s-fg, #1f2937)" }}
          value={patch?.id || ""}
          onChange={(e) => {
            laad(e.target.value);
            // De focus los: anders kiezen de lettertoetsen van het klavier een andere patch.
            e.target.blur();
          }}
        >
          <option value="">geen</option>
          <optgroup label="Van de Studio">{vaste.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
          {eigen.length > 0 && <optgroup label="Eigen">{eigen.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
        </select>
      </label>
      {gewijzigd && <button type="button" data-testid="simulatie-patch-terug" style={knop} onClick={() => laad(patch.id)} title="Je hebt aan de knoppen gedraaid: zet ze terug zoals de patch ze bewaard heeft">Gewijzigd: terug</button>}
      {patch && !patch.vast && <button type="button" data-testid="simulatie-patch-bewaar" style={knop} disabled={!gewijzigd} onClick={bewaar} title="Bewaar de standen van nu in deze patch">Bewaar</button>}
      <button type="button" data-testid="simulatie-patch-bewaar-als" style={knop} onClick={bewaarAls} title="Bewaar de standen van nu als nieuwe patch, in deze browser">Bewaar als…</button>
      <button type="button" data-testid="simulatie-patch-export" style={knop} onClick={exporteer} title="Bewaar wat je nu hoort als bestand (.patch.json), ook te openen in MusicBrain">Exporteer</button>
      <button type="button" data-testid="simulatie-patch-import" style={knop} onClick={() => bestand.current?.click()} title="Open een .patch.json van hier of uit MusicBrain">Importeer</button>
      <input ref={bestand} type="file" accept=".json,application/json" data-testid="simulatie-patch-bestand" style={{ display: "none" }} onChange={(e) => { importeer(e.target.files?.[0]); e.target.value = ""; }} />
      {patch && !patch.vast && <button type="button" data-testid="simulatie-patch-weg" style={knop} onClick={verwijder}>Weggooien</button>}
    </div>
  );
}
