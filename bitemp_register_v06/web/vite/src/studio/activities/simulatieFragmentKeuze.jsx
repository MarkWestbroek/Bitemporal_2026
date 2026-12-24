// @ts-check
import { useEffect, useRef } from "react";
import { useFragment, kiesFragment, haalFragmentTerug } from "./simulatieFragment.js";

/**
 * Het geluidsbestand van de vorm "fragment" kiezen (wav, mp3, …). Het speelt in een lus op de invoer;
 * de browser onthoudt het. Zie simulatieFragment.js.
 */
export function FragmentKeuze() {
  const f = useFragment();
  const kies = useRef(/** @type {HTMLInputElement|null} */ (null));
  useEffect(() => haalFragmentTerug(), []);
  const tekst = f.bezig ? "lezen…" : f.fout ? f.fout : f.naam ? `${f.naam} · ${f.duur < 10 ? f.duur.toFixed(1).replace(".", ",") : Math.round(f.duur)} s` : "nog geen geluid gekozen";
  return (
    <>
      <input ref={kies} type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a" style={{ display: "none" }} data-testid="simulatie-fragment-bestand" onChange={async (e) => { const b = e.target.files?.[0]; e.target.value = ""; if (b) kiesFragment(b.name, await b.arrayBuffer()); }} />
      <button type="button" data-testid="simulatie-fragment-kies" onClick={() => kies.current?.click()} style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: "pointer", whiteSpace: "nowrap" }} title="Kies een geluidsbestand (wav, mp3, …). Het speelt in een lus op de invoer, hooguit de eerste halve minuut. Het blijft in deze browser en gaat niet naar de server.">
        Kies geluid…
      </button>
      <span data-testid="simulatie-fragment-naam" style={{ opacity: f.fout ? 1 : 0.7, color: f.fout ? "var(--danger, #dc2626)" : "inherit", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={tekst}>
        {tekst}
      </span>
    </>
  );
}
