/**
 * Verbanden — kruisverbanden zien en leggen waar je ze nodig hebt (17-12, 5b): bij een element, bij
 * een veld in Eigenschappen en bij een regel of kolom van een beslistabel. Het gebruik dat telt:
 * bij een beslisregel of formulierveld zien uit welk wetsartikel het komt, en dat zelf leggen.
 *
 *   - `<DeelVerbanden>`: knop met het aantal; open toont hij de lijst en "Verband leggen…".
 *   - `<ElementVerbanden>`: de sectie in Eigenschappen met alle verbanden van het element, ook die
 *     op zijn delen.
 *   - `vraagVerband(ref)`: de dialoog (soort, richting, taal, element, eventueel een deel daarvan).
 *
 * De logica staat in koppelDeel.js (puur) en verbandActies.js (stores).
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getProfieltype, getProfieltypen } from "./profieltypeRegistry.js";
import { useKruisStore, useKoppelsoorten } from "./activities/koppelingenActivity.jsx";
import { DEEL_LABEL, deelTekst, delenVan, verbandenVan, volgVerhuisd, zoekUiteinde } from "./koppelDeel.js";
import { bevestigVerband, elementenVan, legVerband } from "./verbandActies.js";

const SOORT_STANDAARD = "komt voort uit";
/** Laatste keuze in de dialoog: wie een tabel koppelt, legt er vaak meer achter elkaar. */
let laatste = { soort: SOORT_STANDAARD, profielId: "" };

/** De verbanden van een uiteinde, live; een verhuisd veld telt waar het nu staat. */
function useVerbanden(ref, element) {
  const links = useKruisStore((s) => s.links);
  const sleutel = ref.deel ? `${ref.deel.soort}:${ref.deel.id}:${ref.deel.naam}` : "";
  // `element` in de lijst: na een wijziging van het element kan een veld verhuisd zijn.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => verbandenVan(volgVerhuisd(links, elementenVan), ref), [links, ref.profielId, ref.elementId, sleutel, element]);
}

/** Het andere uiteinde in woorden: "Awb 4:13", of "Adres · veld "straat"". */
function eindTekst(ref) {
  const z = zoekUiteinde(elementenVan(ref.profielId), ref);
  const deel = ref.deel ? deelTekst(z.element, ref.deel) : "";
  return { naam: z.element?.naam || ref.elementId, deel, weg: !z.element || z.stand === "los", taal: getProfieltype(ref.profielId)?.label || ref.profielId };
}

async function gaNaar(ref) {
  const z = zoekUiteinde(elementenVan(ref.profielId), ref);
  if (!z.element) return;
  // Pas hier laden: modellerenActivity gebruikt (via de activiteiten) dit bestand.
  const { useModellerenStore } = await import("./activities/modellerenActivity.jsx");
  useModellerenStore.getState().selecteerElement(ref.profielId, z.element.id);
}

/**
 * @param {{verband: any, element?: any, metDeel?: boolean, spring?: boolean}} p - `element`: de stand
 *   waartegen dit uiteinde beoordeeld wordt (in de beslistabel-dialoog de tabel in bewerking)
 */
function VerbandRegel({ verband, element, metDeel = false, spring = true }) {
  const { link, hier, ander, uit } = verband;
  const e = eindTekst(ander);
  const toestand = zoekUiteinde(element ? { [hier.elementId]: element } : elementenVan(hier.profielId), hier);
  const tekst = `${e.naam}${e.deel ? ` · ${e.deel}` : ""}`;
  return (
    <div className="studio-verband" data-testid="verband-regel" data-stand={toestand.stand}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {metDeel && hier.deel && <div className="studio-verband__deel">{deelTekst(toestand.element, hier.deel)}</div>}
        <span className="studio-verband__soort">{uit ? "" : "← "}{link.soort}{uit ? " →" : ""}</span>{" "}
        {spring && !e.weg ? (
          <button type="button" className="studio-verband__doel" title={`Toon ${e.naam} (${e.taal}) in Eigenschappen`} onClick={() => gaNaar(ander)}>{tekst}</button>
        ) : (
          <span title={e.taal} style={e.weg ? { opacity: 0.6 } : undefined}>{tekst}</span>
        )}
        {toestand.stand === "gewijzigd" && (
          <div className="studio-verband__stand">
            De regel is gewijzigd sinds het leggen.{" "}
            <button type="button" className="dc-mini-knop" data-testid="verband-bevestig" title="Het verband klopt nog; onthoud de regel zoals hij nu is" onClick={() => bevestigVerband(useKruisStore, link)} disabled={!!element && !gelijkOpgeslagen(hier, element)}>
              Klopt nog
            </button>
          </div>
        )}
        {toestand.stand === "los" && !metDeel && <div className="studio-verband__stand">Los: {DEEL_LABEL[hier.deel?.soort] || "het element"} bestaat niet meer.</div>}
      </div>
      <button type="button" className="dc-mini-knop is-gevaar" title="Verband weghalen" data-testid="verband-weg" onClick={() => useKruisStore.getState().verwijderLink(link.id)}>×</button>
    </div>
  );
}

/** Staat dit deel zo ook in het project? (De dialoog van de beslistabel werkt op een kopie.) */
function gelijkOpgeslagen(ref, element) {
  const nu = zoekUiteinde({ [element.id]: element }, ref).nu;
  const opgeslagen = zoekUiteinde(elementenVan(ref.profielId), ref).nu;
  return !!nu && !!opgeslagen && nu.inhoud === opgeslagen.inhoud;
}

/**
 * De verbanden van één deel: een knop met het aantal en, opengeklapt, de lijst.
 * @param {{profielId: string, element: any, deel: any, kopie?: boolean, alleenMet?: boolean}} p
 *   `kopie`: `element` is een bewerking die nog niet is opgeslagen; leggen kan dan pas als het deel
 *   zo in het project staat. `alleenMet`: zonder verbanden niets tonen.
 */
export function DeelVerbanden({ profielId, element, deel, kopie = false, alleenMet = false }) {
  const [open, setOpen] = useState(false);
  const ref = { profielId, elementId: element.id, deel };
  const verbanden = useVerbanden(ref, element);
  if (alleenMet && !verbanden.length && !open) return null;
  const kan = !kopie || gelijkOpgeslagen(ref, element);
  const let_op = verbanden.some((v) => zoekUiteinde({ [element.id]: element }, v.hier).stand !== "goed");
  return (
    <span className="studio-verbanden" data-testid={`verbanden-${deel.soort}`}>
      <button
        type="button"
        className={`dc-mini-knop${let_op ? " is-let-op" : ""}`}
        aria-expanded={open}
        title={verbanden.length ? `${verbanden.length} ${verbanden.length === 1 ? "verband" : "verbanden"} van ${DEEL_LABEL[deel.soort]} "${deel.naam}"` : `Verband leggen vanaf ${DEEL_LABEL[deel.soort]} "${deel.naam}" (bv. een wetsartikel)`}
        onClick={() => setOpen((v) => !v)}
      >
        🔗{verbanden.length || ""}{let_op ? " !" : ""}
      </button>
      {open && (
        <div className="studio-verbanden__lijst" data-testid="verbanden-lijst">
          {verbanden.map((v) => <VerbandRegel key={`${v.link.id}${v.uit}`} verband={v} element={kopie ? element : undefined} spring={!kopie} />)}
          <button type="button" className="dc-mini-knop" data-testid="verband-leggen" disabled={!kan} title={kan ? undefined : "Sla de tabel eerst op; deze regel of kolom staat nog niet zo in het project"} onClick={() => vraagVerband(ref)}>
            Verband leggen…
          </button>
        </div>
      )}
    </span>
  );
}

/** In Eigenschappen onder een veld. */
export function VeldVerbanden({ profielId, element, veld, open }) {
  if (!veld?.naam) return null;
  const id = veld.data?.uuid || veld.naam;
  return <DeelVerbanden profielId={profielId} element={element} deel={{ soort: "veld", id, naam: veld.naam }} alleenMet={!open} />;
}

/** De sectie in Eigenschappen: alle verbanden van het element en zijn delen. */
export function ElementVerbanden({ profielId, element }) {
  const ref = { profielId, elementId: element.id };
  const verbanden = useVerbanden(ref, element);
  return (
    <div className="dc-inspector-sectie" data-testid="element-verbanden">
      <div className="dc-inspector-sectie-titel">Verbanden{verbanden.length ? ` (${verbanden.length})` : ""}</div>
      {verbanden.map((v) => <VerbandRegel key={`${v.link.id}${v.uit}`} verband={v} metDeel />)}
      <button type="button" className="dc-mini-knop" data-testid="element-verband-leggen" onClick={() => vraagVerband(ref)}>Verband leggen…</button>
    </div>
  );
}

// ── De dialoog ──────────────────────────────────────────────────────
let _verzoek = null;
const luisteraars = new Set();
const zetVerzoek = (v) => { _verzoek = v; luisteraars.forEach((f) => f()); };
/** Open de dialoog om een verband te leggen vanaf `ref` ({profielId, elementId, deel?}). */
export const vraagVerband = (ref) => zetVerzoek({ ref });

/** Eén keer in de StudioShell. */
export function VerbandDialoogHost() {
  const verzoek = useSyncExternalStore((f) => { luisteraars.add(f); return () => luisteraars.delete(f); }, () => _verzoek);
  return verzoek ? <VerbandDialoog key={JSON.stringify(verzoek.ref)} van={verzoek.ref} onSluit={() => zetVerzoek(null)} /> : null;
}

/** Talen met iets om naar te wijzen; een taal met wetsartikelen (wetsverwijzing) eerst. */
function kiesbareTalen(van) {
  return getProfieltypen()
    .filter((p) => p.useStore && !p.klassiek)
    .map((p) => ({ p, els: Object.values(elementenVan(p.id)).filter((e) => !e.source && (e.naam || "").trim() && !(p.id === van.profielId && e.id === van.elementId)) }))
    .filter((x) => x.els.length)
    .sort((a, b) => Number(b.els.some((e) => e.data?.bwbVerwijzing)) - Number(a.els.some((e) => e.data?.bwbVerwijzing)) || Number(a.p.id === van.profielId) - Number(b.p.id === van.profielId));
}

const MAX = 100;

function VerbandDialoog({ van, onSluit }) {
  const soorten = useKoppelsoorten();
  const talen = useMemo(() => kiesbareTalen(van), [van]);
  const [soort, setSoort] = useState(laatste.soort);
  const [profielId, setProfielId] = useState(() => (talen.some((t) => t.p.id === laatste.profielId) ? laatste.profielId : talen[0]?.p.id || ""));
  const [zoek, setZoek] = useState("");
  const [elementId, setElementId] = useState("");
  const [deelId, setDeelId] = useState("");
  const [fout, setFout] = useState("");
  const hier = eindTekst(van);
  const els = talen.find((t) => t.p.id === profielId)?.els || [];
  const z = zoek.trim().toLowerCase();
  const gevonden = els.filter((e) => !z || [e.naam, e.data?.bwbVerwijzing].some((t) => String(t || "").toLowerCase().includes(z))).sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
  const gekozen = els.find((e) => e.id === elementId) || null;
  const delen = gekozen ? delenVan(gekozen) : [];

  // Escape sluit alleen deze dialoog, niet de beslistabel eronder.
  useEffect(() => {
    const opToets = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onSluit();
    };
    window.addEventListener("keydown", opToets, true);
    return () => window.removeEventListener("keydown", opToets, true);
  }, [onSluit]);

  const leg = () => {
    const s = soort.trim();
    if (!gekozen || !s) return;
    const deel = delen.find((d) => `${d.soort}:${d.id}` === deelId);
    if (!legVerband(useKruisStore, van, { profielId, elementId, ...(deel ? { deel } : {}) }, s)) {
      setFout("Dit verband kan niet: het begin of einde bestaat niet meer.");
      return;
    }
    laatste = { soort: s, profielId };
    onSluit();
  };

  return createPortal(
    <div className="studio-verband-dialoog__achtergrond" role="dialog" aria-modal="true" aria-label="Verband leggen" data-testid="verband-dialoog" onMouseDown={(e) => e.target === e.currentTarget && onSluit()}>
      <form className="studio-verband-dialoog" onSubmit={(e) => { e.preventDefault(); leg(); }}>
        <strong>Verband leggen</strong>
        <div className="studio-verband-dialoog__van">{hier.naam}{hier.deel ? ` · ${hier.deel}` : ""}</div>
        <label>soort
          <input value={soort} list="verband-soorten" data-testid="verband-soort" onChange={(e) => setSoort(e.target.value)} />
          <datalist id="verband-soorten">{soorten.map((t) => <option key={t.soort} value={t.soort} />)}</datalist>
        </label>
        {talen.length === 0 ? <p>Er is in dit project nog niets om naar te wijzen.</p> : (
          <>
            <label>taal
              <select value={profielId} data-testid="verband-taal" onChange={(e) => { setProfielId(e.target.value); setElementId(""); setDeelId(""); }}>
                {talen.map(({ p }) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
            <label>zoek
              <input value={zoek} autoFocus data-testid="verband-zoek" placeholder="naam of wetsverwijzing" onChange={(e) => setZoek(e.target.value)} />
            </label>
            <select size={8} value={elementId} data-testid="verband-element" aria-label="element" onChange={(e) => { setElementId(e.target.value); setDeelId(""); }} onDoubleClick={leg}>
              {gevonden.slice(0, MAX).map((e) => <option key={e.id} value={e.id}>{e.naam}</option>)}
            </select>
            {gevonden.length > MAX && <small>De eerste {MAX} van {gevonden.length}; zoek om te verfijnen.</small>}
            {delen.length > 0 && (
              <label>deel
                <select value={deelId} data-testid="verband-deel" onChange={(e) => setDeelId(e.target.value)}>
                  <option value="">(het hele element)</option>
                  {delen.map((d) => <option key={`${d.soort}:${d.id}`} value={`${d.soort}:${d.id}`}>{DEEL_LABEL[d.soort]} {d.naam}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        {fout && <div role="alert" className="studio-verband__stand">{fout}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="dc-mini-knop" onClick={onSluit}>Annuleren</button>
          <button type="submit" className="dc-mini-knop" data-testid="verband-ok" disabled={!gekozen || !soort.trim()}>Leggen</button>
        </div>
      </form>
    </div>,
    document.querySelector(".studio") || document.body
  );
}
