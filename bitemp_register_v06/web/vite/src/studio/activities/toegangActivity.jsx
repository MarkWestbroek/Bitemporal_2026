/**
 * toegangActivity — Toegangverlening: Toegangsspraak-editor (v0).
 *
 * Klare-taal toegangsbeleid (Toegangsspraak, een gecontroleerde natuurlijke
 * taal) dat 1-op-1 afbeeldt op de NLGov-ODRL-subset. Ontwerp:
 * docs/plans/"2026-07-22 Klare-taal Toegangsbeleid — Toegangsspraak (ontwerp).md".
 *
 * Slot-indeling:
 *   Sidebar   → ModelPicker (canoniek model): klik of sleep een veld om de
 *               van-vorm in te voegen; dubbelklik in de tekst filtert de boom
 *   Main      → Tabs: Tekst (editor met zinsontleding, autocomplete, fouten)
 *               + Canoniek (leesweergave: de geherformatteerde canonieke vorm)
 *   Inspector → ODRL (ODRL-AP-NL) van het geparste beleid, als Turtle of JSON-LD
 *
 * Koppeling met het canonieke model van het register (schema-API): keten-resolutie met verkorting en
 * typebewaking (metamodel.js) draaien live mee; de ODRL-uitvoer gebruikt de
 * geresolvede registerpaden.
 *
 * Autocomplete werkt twee kanten op: een woord typen stelt van-vormen voor;
 * "de naam van " typen stelt alle bases voor die zo'n veld hebben. Labels
 * tonen het overslabare deel van de keten tussen haakjes. Toetsen: Tab
 * bladert door de opties, Ctrl+Space voegt de korte vorm in, Shift+Ctrl+Space
 * de volledige keten (klik / shift-klik idem). De doorsnede is nu het hele
 * canoniek model; filteren op domein (of een andere doorsnede uit de
 * universele projectboom) kan later door een andere veldenlijst in de index
 * te stoppen.
 */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from "react";
import EditorModule from "react-simple-code-editor";
const Editor = EditorModule.default ?? EditorModule;
import Prism from "../../shared/prismSetup";
import { ModelPicker, FIELDREF_MIME, useSchemaModel, verzamelVelden } from "../../modelpicker";
import {
  parseBeleid, renderBeleid, compileerBundel, padNaarVerwijzing, renderVerwijzing,
  verwijzingNaarPad, maakVeldIndex, resolveerBeleid, resolveerVerwijzing,
  resolveerGroep, bepaalSuggesties, VOORBEELD_STUDIO, isGroepPad,
} from "../../toegangsspraak";
import { IconToegang } from "../icons";
import { menuBus } from "../menuBus";
import ButtonGroupKeuze from "../../vormen/ButtonGroupKeuze";
import { apiBase, downloadJson, downloadTekst } from "../studioUtils";
import { toegangsspraakNaarOdrl } from "../../toegangsspraak/odrlExport.js";
import { odrlNaarToegangsspraak, importMeldingen } from "../../toegangsspraak/odrlImport.js";
import ToegangDiagram from "./ToegangDiagram.jsx";
import { registreerToegangsregelProfiel } from "../../diagramprofielen/toegangsregel/index.js";
import { registreerToegangsregelIconen } from "../../diagramprofielen/toegangsregel/iconen.jsx";
import { beleidNaarDiagramModel, kruisverbandenUit, naarCoreModel, mergeCoreModel, PROFIELTYPE_TOEGANGSREGELS } from "../../diagramprofielen/toegangsregel/adapter.js";
import { koppelArchimate, zoekDoel, PROFIELTYPE_ARCHIMATE } from "../../diagramprofielen/toegangsregel/archimateKoppeling.js";
import { terugNaarTekst } from "../../diagramprofielen/toegangsregel/terugweg.js";
import { resolveerKolommen, PROFIELTYPE_CANONIEK_MOTOR } from "../../diagramprofielen/toegangsregel/canoniekResolutie.js";
import { PROFIEL_CANONIEK } from "../../diagramprofielen/toegangsregel/adapter.js";
import { useKruisStore } from "./koppelingenActivity.jsx";
import { getProfieltype } from "../profieltypeRegistry";
import "./toegangActivity.css";

// Het toegangsregel-profiel (diagram als derde projectie) op de motor
// registreren; idempotent, veilig bij HMR.
registreerToegangsregelIconen();
registreerToegangsregelProfiel();

// ── Prism-grammar voor Toegangsspraak (eenmalig registreren) ─────────────────
function registreerToegangsspraakGrammar() {
  if (Prism.languages.toegangsspraak) return;
  Prism.languages.toegangsspraak = {
    string: { pattern: /"[^"]*"/, greedy: true },
    // Structuurwoorden van het document
    keyword: /\b(?:Beleid|Begrippen|Regel|Geldig|vanaf|tot|Grondslag|Doel)\b/,
    // De modaliteit — het hart van elke regel
    important: /\bmag\b|\bniet\b/,
    // Verbindingswoorden van de grammatica
    operator: /\b(?:als|waarbij|waarvan|van|is|zijn|iemand|met|en|of)\b/,
    number: /\b\d+(?:\.\d+)?\b/,
    punctuation: /[.:;(),-]/,
  };
}
registreerToegangsspraakGrammar();

/**
 * FieldRef-veldpad → van-vorm, bv. "de achternaam van de naam van een natuurlijk persoon".
 * Een groep gegevens (entiteit of gegevenselement) wordt "alle gegevens van …": "de namen van een
 * natuurlijk persoon" zou de taal als één veld lezen.
 */
function veldpadNaarVanVorm(veldpad, veldIndex) {
  const vanVorm = renderVerwijzing(padNaarVerwijzing(veldpad));
  return isGroepPad(veldpad, veldIndex) ? `alle gegevens van ${vanVorm}` : vanVorm;
}

// Doorkijk over relaties: Toegangsspraak-ketens lopen over registergrenzen
// heen ("de wijk van de woonlocatie van de betrokkene"). Met twee hops komt
// NatuurlijkPersoon ──Woonlocatie──▶ Locatie ──Gebiedsligging──▶ Gemeentedeel
// als één veldpad in de index; de keten-verkorting in metamodel.js doet de rest.
const RELATIE_DIEPTE = 2;

// ── Zinsontleding: spans → gekleurde HTML ────────────────────────────────────

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function ontleedHtml(tekst, spans, actieveSpan) {
  let html = "";
  let pos = 0;
  for (const span of spans) {
    if (span.van < pos || span.tot > tekst.length) continue;
    html += escapeHtml(tekst.slice(pos, span.van));
    const actief = span === actieveSpan ? " ts-sem-actief" : "";
    const ontkenning = span.ontkenning ? " ts-sem-ontkenning" : "";
    html += `<span class="ts-sem ts-sem-${span.soort}${ontkenning}${actief}">${escapeHtml(tekst.slice(span.van, span.tot))}</span>`;
    pos = span.tot;
  }
  return html + escapeHtml(tekst.slice(pos));
}

const Ctx = createContext(null);

function ToegangProvider({ children }) {
  const [tekst, setTekst] = useState(VOORBEELD_STUDIO);
  const [activeTab, setActiveTab] = useState("tekst"); // "tekst" | "canoniek"
  const [ontleding, setOntleding] = useState(true);
  const [suggesties, setSuggesties] = useState([]);
  const [actieveIndex, setActieveIndex] = useState(0);
  const [actieveGegevens, setActieveGegevens] = useState(null); // span na dubbelklik
  const [focusVeldpad, setFocusVeldpad] = useState(null); // exact element in de modelboom
  const [terugMeldingen, setTerugMeldingen] = useState([]); // van "Lees terug uit Modelleren"
  const editorWrapRef = useRef(null);
  // Na een programmatische invoeging even geen suggesties heropenen.
  const onderdrukRef = useRef(false);

  // Canoniek model uit de schema-API → veldindex voor resolutie, typebewaking en
  // autocomplete. Zonder backend blijft alles werken, alleen zonder controle.
  const { types } = useSchemaModel({ baseUrl: apiBase() });
  const veldIndex = useMemo(() => {
    // Met de weg terug over relaties ("een van de simulatie runs van de betrokkene").
    const velden = verzamelVelden(types || [], { relatieDiepte: RELATIE_DIEPTE, omgekeerdeRelaties: true });
    return velden.length ? maakVeldIndex(velden) : null;
  }, [types]);

  const resultaat = useMemo(() => parseBeleid(tekst), [tekst]);
  const geresolved = useMemo(
    () => (resultaat.ok && veldIndex ? resolveerBeleid(resultaat.beleid, veldIndex) : null),
    [resultaat, veldIndex]
  );
  const controleFouten = geresolved?.fouten || [];
  // Het doel is een ArchiMate Goal (besluit Mark 23-11): zoek het op in het ArchiMate-model van
  // dit project. Geen blokkade: zonder Goal blijft het doel vrije tekst, met een melding.
  const [archimateElementen, setArchimateElementen] = useState(null);
  useEffect(() => {
    const store = getProfieltype(PROFIELTYPE_ARCHIMATE)?.useStore;
    if (!store) return undefined;
    const lees = () => setArchimateElementen(store.getState().elements || {});
    lees();
    return store.subscribe(lees);
  }, []);
  const doelZoek = useMemo(
    () => (resultaat.beleid?.doel && archimateElementen ? zoekDoel(resultaat.beleid, Object.values(archimateElementen)) : null),
    [resultaat, archimateElementen]
  );
  const doelMeldingen = useMemo(() => (doelZoek?.melding ? [doelZoek.melding] : []), [doelZoek]);
  const odrl = useMemo(
    // Eén export (ODRL-AP-NL); Turtle en JSON-LD zijn twee schrijfvormen van dezelfde inhoud.
    () => (resultaat.ok ? toegangsspraakNaarOdrl(geresolved?.beleid || resultaat.beleid) : null),
    [resultaat, geresolved]
  );
  const canoniek = useMemo(
    () => (resultaat.beleid ? renderBeleid(resultaat.beleid) : null),
    [resultaat]
  );
  // Voor weergaven (diagram): met geresolvede registerpaden waar beschikbaar.
  const beleidVoorWeergave = geresolved?.beleid || resultaat.beleid;

  // Verse waarden voor menu-acties zonder de listeners te herbinden.
  const ref = useRef({});
  ref.current = { tekst, resultaat, odrl, canoniek, beleidVoorWeergave, geresolved, veldIndex };

  const vindTextarea = useCallback(
    () => editorWrapRef.current?.querySelector("textarea"),
    []
  );

  const bijwerkSuggesties = useCallback(() => {
    if (onderdrukRef.current) { onderdrukRef.current = false; return; }
    const ta = vindTextarea();
    if (!ta || document.activeElement !== ta) { setSuggesties([]); return; }
    const begrippen = (ref.current.resultaat?.beleid?.begrippen || []).map((b) => b.naam);
    setSuggesties(bepaalSuggesties({
      tekst: ta.value,
      caret: ta.selectionStart ?? 0,
      spans: ref.current.resultaat?.spans || [],
      veldIndex,
      begrippen,
    }));
    setActieveIndex(0);
  }, [veldIndex, vindTextarea]);

  /**
   * Voeg tekst in via het native edit-mechanisme (execCommand), zodat Ctrl+Z
   * gewoon werkt. Vervangt `vervangVoor` tekens vóór de caret, of het
   * absolute `bereik` (span-vervanging). Fallback: directe state-update.
   */
  const invoegOpCursor = useCallback((invoeg, vervangVoor = 0, bereik = null) => {
    const ta = vindTextarea();
    setSuggesties([]);
    setActieveGegevens(null);
    onderdrukRef.current = true;
    if (!ta) { setTekst((huidig) => huidig + invoeg); return; }
    const caret = ta.selectionStart ?? ta.value.length;
    const start = bereik ? bereik.van : caret - vervangVoor;
    const einde = bereik ? bereik.tot : (ta.selectionEnd ?? caret);
    ta.focus();
    ta.setSelectionRange(start, einde);
    let gelukt = false;
    try {
      gelukt = document.execCommand("insertText", false, invoeg);
    } catch {
      gelukt = false;
    }
    if (!gelukt) {
      setTekst((huidig) => huidig.slice(0, start) + invoeg + huidig.slice(einde));
      requestAnimationFrame(() => {
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + invoeg.length;
      });
    }
  }, [vindTextarea]);

  /** Suggestie invoegen: standaard de korte vorm, met `voluit` de hele keten. */
  const pasSuggestieToe = useCallback(
    (s, voluit = false) => invoegOpCursor(voluit ? s.lang : s.kort, s.vervang || 0, s.bereik || null),
    [invoegOpCursor]
  );

  /** Dubbelklik op een gegevens-keten: groepeer, toon pad, focus het element in de modelboom. */
  const toonGegevensOpPositie = useCallback((positie) => {
    const spans = ref.current.resultaat?.spans || [];
    const span = spans.find((s) => s.soort === "gegevens" && s.van <= positie && positie <= s.tot);
    if (!span) { setActieveGegevens(null); return; }
    let pad = null;
    let echtPad = null; // pad zoals het in het canonieke model staat → exact element
    if (span.verwijzing) {
      if (veldIndex) {
        const veld = resolveerVerwijzing(span.verwijzing, veldIndex);
        const groep = veld.fout ? resolveerGroep(span.verwijzing, veldIndex) : null;
        echtPad = (!veld.fout && veld.pad) || (groep && !groep.fout && groep.pad) || null;
      }
      pad = echtPad || verwijzingNaarPad(span.verwijzing);
    }
    setActieveGegevens({ span, pad, begrip: span.begrip || null, inBoom: Boolean(echtPad) });
    if (echtPad) setFocusVeldpad(echtPad);
  }, [veldIndex]);

  useEffect(() => {
    // Kruisverbanden gededupliceerd bijschrijven in de Koppelingen-store.
    const voegKruisverbandenToe = (nieuwe) => {
      const store = useKruisStore.getState();
      const celVan = (l) => `${l.rij.profielId}::${l.rij.elementId}##${l.kolom.profielId}::${l.kolom.elementId}`;
      const bestaand = new Set(store.links.map(celVan));
      store.laadLinks([...store.links, ...nieuwe.filter((l) => !bestaand.has(celVan(l)))]);
    };
    const af = [
      // Vervang de tekst via het edit-mechanisme zodat ook dit undo-baar is.
      menuBus.on("toegang:voorbeeld", () => {
        const ta = vindTextarea();
        if (ta) invoegOpCursor(VOORBEELD_STUDIO, 0, { van: 0, tot: ta.value.length });
        else setTekst(VOORBEELD_STUDIO);
      }),
      menuBus.on("toegang:herformatteer", () => {
        const { canoniek } = ref.current;
        if (!canoniek) return;
        const ta = vindTextarea();
        if (ta) invoegOpCursor(canoniek, 0, { van: 0, tot: ta.value.length });
        else setTekst(canoniek);
      }),
      menuBus.on("toegang:odrl", () => {
        const { resultaat, geresolved } = ref.current;
        if (!resultaat.ok) { window.alert("Het beleid bevat nog parseerfouten."); return; }
        const uit = toegangsspraakNaarOdrl(geresolved?.beleid || resultaat.beleid, { uitgegeven: new Date().toISOString().slice(0, 10) });
        downloadJson(uit.jsonld, `${(resultaat.beleid?.naam || "beleid").replace(/\s+/g, "_")}.odrl.jsonld`);
      }),
      // ODRL-AP-NL in Turtle (docs/TRANSFORMATIES.md §3): de export via de regelset, met de paden
      // uit het canonieke model waar dat geladen is. De klare taal reist mee (ts:brontekst).
      menuBus.on("toegang:odrl-turtle", () => {
        const { resultaat, geresolved } = ref.current;
        if (!resultaat.ok) { window.alert("Het beleid bevat nog parseerfouten."); return; }
        const uit = toegangsspraakNaarOdrl(geresolved?.beleid || resultaat.beleid, { uitgegeven: new Date().toISOString().slice(0, 10) });
        downloadTekst(uit.turtle, `${(resultaat.beleid?.naam || "beleid").replace(/\s+/g, "_")}.odrl.ttl`, "text/turtle");
      }),
      // De terugweg (toegangsspraak/odrlImport.js): een Turtle-bestand kiezen, de tekst vervangen
      // (Ctrl+Z kan) en melden wat niet overkwam.
      menuBus.on("toegang:odrl-import", () => {
        const kiezer = document.createElement("input");
        kiezer.type = "file";
        kiezer.accept = ".ttl,text/turtle";
        kiezer.onchange = async () => {
          const bestand = kiezer.files?.[0];
          if (!bestand) return;
          const { veldIndex } = ref.current;
          const turtle = await bestand.text();
          const opties = { bereidVoor: veldIndex ? (beleid) => resolveerBeleid(beleid, veldIndex).beleid : undefined };
          let r = odrlNaarToegangsspraak(turtle, opties);
          // ODRL van elders bevat vaak meer beleiden in één bestand; de editor houdt er één.
          if (r.beleiden.length > 1) {
            const lijst = r.beleiden.map((b, i) => `${i + 1}. ${b.naam} (${b.regels} ${b.regels === 1 ? "regel" : "regels"})`).join("\n");
            const keuze = window.prompt(`Dit bestand bevat ${r.beleiden.length} beleiden. Welk wil je importeren? Geef het nummer.\n\n${lijst}`, String(r.beleiden.findIndex((b) => b.sleutel === r.gekozen) + 1));
            if (keuze === null) return;
            const gekozen = r.beleiden[Number(keuze) - 1];
            if (!gekozen) { window.alert(`"${keuze}" is geen nummer uit de lijst.`); return; }
            if (gekozen.sleutel !== r.gekozen) r = odrlNaarToegangsspraak(turtle, { ...opties, beleid: gekozen.sleutel });
            opties.beleid = gekozen.sleutel;
          }
          // Standaard valt een toestemming met iets onvertaalbaars weg (het beleid wordt nooit ongemerkt
          // ruimer dan de ODRL). Wie een concept wil nalopen kan ze toch laten staan, met waarschuwing.
          if (!r.eigen && r.telling?.weggelaten) {
            const toch = window.confirm(
              `${r.telling.weggelaten} van de ${r.telling.regels} regels zijn weggelaten, omdat ze iets bevatten dat Toegangsspraak niet kan zeggen.\n\n` +
                "Wil je ze waar dat kan toch overnemen, zonder dat onderdeel? Ze zijn dan ruimer dan in de ODRL; dat staat per regel in de meldingen.",
            );
            if (toch) r = odrlNaarToegangsspraak(turtle, { ...opties, bijOnvertaalbaar: "ruimer" });
          }
          if (r.tekst) {
            const ta = vindTextarea();
            if (ta) invoegOpCursor(r.tekst, 0, { van: 0, tot: ta.value.length });
            else setTekst(r.tekst);
          }
          setTerugMeldingen(importMeldingen(r));
        };
        kiezer.click();
      }),
      // Beleidsbundel voor de PDP in de Go-API (TOEGANG_BUNDEL, plan 2026-10-12 fase 1b).
      // Alleen met een volledig opgelost beleid: een onopgelost pad zou stil te veel of te
      // weinig dekken.
      menuBus.on("toegang:bundel", () => {
        const { resultaat, geresolved, veldIndex } = ref.current;
        if (!resultaat.ok) { window.alert("Het beleid bevat nog parseerfouten."); return; }
        if (!geresolved || !veldIndex) { window.alert("Er is geen canoniek model van het register geladen, dus de paden in het beleid kunnen niet aan velden worden gekoppeld.\n\nDe beleidsbundel heeft dat nodig. Start de API (lokaal op poort 8082) of open de Studio bij een register, en probeer het opnieuw. De ODRL-exports werken ook zonder."); return; }
        if (geresolved.fouten.length) {
          window.alert(`Eerst de controle-meldingen oplossen (${geresolved.fouten.length}):\n- ${geresolved.fouten.map((f) => f.bericht).join("\n- ")}`);
          return;
        }
        const { bundel, meldingen } = compileerBundel(geresolved.beleid, { index: veldIndex });
        if (meldingen.length) window.alert(`Let op:\n- ${meldingen.join("\n- ")}`);
        downloadJson(bundel, `${(resultaat.beleid?.naam || "beleid").replace(/\s+/g, "_")}.bundel.json`);
      }),
      // Stap 4: publiceer het beleid als diagram-model naar de motor-store
      // van het toegangsregel-profiel (projectboom + canvas). De tekst is de
      // bron van waarheid voor de INHOUD; de LAYOUT is heilig — bestaande
      // posities/afmetingen, eigen notities, extra diagrammen en pan/zoom
      // blijven staan (mergeCoreModel; ids zijn inhouds-stabiel).
      menuBus.on("toegang:publiceer", () => {
        const beleid = ref.current.beleidVoorWeergave;
        if (!beleid) return;
        const profiel = getProfieltype(PROFIELTYPE_TOEGANGSREGELS);
        if (!profiel?.useStore) return;
        const st = profiel.useStore.getState();
        const nieuw = naarCoreModel(beleidNaarDiagramModel(beleid), { diagramNaam: beleid.naam });
        st.laadModel(mergeCoreModel(
          { elements: st.elements, diagrams: st.diagrams, viewports: st.viewports, actiefDiagramId: st.actiefDiagramId, meta: st.meta },
          nieuw
        ));
      }),
      // Stap 3 (v0): de cross-profiel verwijzingen van het huidige beleid als
      // kruisverbanden in de Koppelingen-activiteit registreren (dedup op cel).
      menuBus.on("toegang:kruisverbanden", () => {
        const beleid = ref.current.beleidVoorWeergave;
        if (!beleid) return;
        let links = kruisverbandenUit(beleidNaarDiagramModel(beleid));
        // Stap 3-rest: pad-gebaseerde canoniek-kolommen waar mogelijk
        // resolven naar echte elementen van het canoniek profiel op de
        // motor; wat niet vindbaar is, blijft pad-gebaseerd staan.
        const canoniek = getProfieltype(PROFIELTYPE_CANONIEK_MOTOR);
        if (canoniek?.useStore) {
          links = resolveerKolommen(links, PROFIEL_CANONIEK, canoniek.useStore.getState());
        }
        voegKruisverbandenToe(links);
      }),
      // De terugweg (stap 4, sluitstuk): reconstrueer de tekst uit het
      // diagram-model. Canvas-bewerkingen worden taal; wat niet klopt wordt
      // een gewone parsefout in de editor. Vervangt de tekst (Ctrl+Z kan);
      // onvolledige canvas-regels worden overgeslagen en gemeld.
      menuBus.on("toegang:teruglezen", () => {
        const profiel = getProfieltype(PROFIELTYPE_TOEGANGSREGELS);
        if (!profiel?.useStore) return;
        const { tekst, meldingen } = terugNaarTekst(profiel.useStore.getState());
        if (tekst != null) {
          const terug = parseBeleid(tekst);
          const nieuw = terug.ok ? renderBeleid(terug.beleid) : tekst;
          const ta = vindTextarea();
          if (ta) invoegOpCursor(nieuw, 0, { van: 0, tot: ta.value.length });
          else setTekst(nieuw);
        }
        setTerugMeldingen(meldingen);
      }),
      // Stap 5: begrippen → Business object/rol, grondslag → Constraint en
      // doel → Goal in het ArchiMate-model (additief: bestaande elementen met
      // dezelfde naam worden hergebruikt, er wordt nooit iets verwijderd),
      // plus de kruisverbanden ernaartoe.
      menuBus.on("toegang:archimate", () => {
        const beleid = ref.current.beleidVoorWeergave;
        if (!beleid) return;
        const profiel = getProfieltype(PROFIELTYPE_ARCHIMATE);
        if (!profiel?.useStore) return;
        const st = profiel.useStore.getState();
        const { toeTeVoegen, links, meldingen } = koppelArchimate(beleid, Object.values(st.elements || {}));
        for (const el of toeTeVoegen) {
          st.addElement({ ...el, compartimenten: [], data: {} });
        }
        voegKruisverbandenToe(links);
        if (meldingen.length) window.alert(`Niet alles is gekoppeld:\n- ${meldingen.join("\n- ")}`);
      }),
    ];
    return () => af.forEach((off) => off());
  }, []);

  return (
    <Ctx.Provider
      value={{
        tekst, setTekst, activeTab, setActiveTab, ontleding, setOntleding,
        resultaat, controleFouten, odrl, canoniek, beleidVoorWeergave,
        editorWrapRef, invoegOpCursor,
        suggesties, setSuggesties, actieveIndex, setActieveIndex,
        bijwerkSuggesties, pasSuggestieToe, actieveGegevens, setActieveGegevens,
        toonGegevensOpPositie, focusVeldpad, terugMeldingen, setTerugMeldingen, veldIndex, doelZoek, doelMeldingen,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

function ToegangSidebar() {
  const { invoegOpCursor, focusVeldpad, veldIndex } = useContext(Ctx);

  const onPick = useCallback(
    (fieldRef) => invoegOpCursor(veldpadNaarVanVorm(fieldRef.veldpad, veldIndex)),
    [invoegOpCursor, veldIndex]
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <p style={{ margin: 0, padding: "8px 10px", fontSize: 12, color: "var(--s-fg-muted)" }}>
        Klik op “kies” of sleep een veld naar de tekst (van-vorm). Dubbelklik in
        de tekst op een gegevens-keten om hem hier terug te vinden.
      </p>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ModelPicker
          baseUrl={apiBase()}
          onPick={onPick}
          expandEntiteiten
          focusVeldpad={focusVeldpad}
          relatieDiepte={RELATIE_DIEPTE}
        />
      </div>
    </div>
  );
}

function FoutenPaneel({ fouten, controleFouten, terugMeldingen = [], doelMeldingen = [] }) {
  return (
    <div
      style={{
        borderTop: "1px solid var(--s-border, #e5e7eb)",
        padding: "8px 12px",
        fontSize: 12,
        maxHeight: 140,
        overflow: "auto",
        background: "var(--s-panel-head)",
        color: "var(--s-fg)",
      }}
    >
      {fouten.map((fout, i) => (
        <div key={`f${i}`} style={{ marginBottom: 4 }}>
          <span style={{ color: "#ef4444", fontWeight: 600 }}>
            {fout.regel ? `Regel ${fout.regel}: ` : "Fout: "}
          </span>
          {fout.bericht}
        </div>
      ))}
      {controleFouten.map((fout, i) => (
        <div key={`c${i}`} style={{ marginBottom: 4 }}>
          <span style={{ color: "#f59e0b", fontWeight: 600 }}>Controle: </span>
          {fout.bericht}
        </div>
      ))}
      {doelMeldingen.map((melding, i) => (
        <div key={`d${i}`} style={{ marginBottom: 4 }} data-testid="doel-melding">
          <span style={{ color: "#f59e0b", fontWeight: 600 }}>Doel: </span>
          {melding}
        </div>
      ))}
      {terugMeldingen.map((melding, i) => (
        <div key={`t${i}`} style={{ marginBottom: 4 }}>
          <span style={{ color: "#f59e0b", fontWeight: 600 }}>Teruglezen: </span>
          {melding}
        </div>
      ))}
    </div>
  );
}

function SuggestieBalk({ suggesties, actieveIndex, onKies }) {
  return (
    <div
      style={{
        display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap",
        borderTop: "1px solid var(--s-border, #e5e7eb)",
        padding: "6px 12px", background: "var(--s-panel-head)",
      }}
    >
      <span style={{ fontSize: 11, color: "var(--s-fg-muted)" }} title="Tab bladert; Ctrl+Space voegt in; Shift+Ctrl+Space of shift-klik voegt de volledige keten in ((…) = overslaanbaar)">
        Tab ↹ · Ctrl+Space
      </span>
      {suggesties.map((s, i) => (
        <button
          key={i}
          onMouseDown={(e) => { e.preventDefault(); onKies(s, e.shiftKey); }}
          title={s.kort === s.lang ? s.kort : `Ctrl+Space: ${s.kort}\nShift: ${s.lang}`}
          style={{
            font: "12px/1.4 ui-monospace, Consolas, monospace",
            padding: "2px 8px", borderRadius: 999, cursor: "pointer",
            border: i === actieveIndex ? "1px solid #6366f1" : "1px solid var(--s-border, #e5e7eb)",
            background: i === actieveIndex ? "rgba(99,102,241,0.12)" : "transparent",
            color: "var(--s-fg)",
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

function ToegangMain() {
  const {
    tekst, setTekst, activeTab, setActiveTab, ontleding, setOntleding,
    resultaat, controleFouten, canoniek, beleidVoorWeergave,
    editorWrapRef, invoegOpCursor,
    suggesties, setSuggesties, actieveIndex, setActieveIndex,
    bijwerkSuggesties, pasSuggestieToe, actieveGegevens, setActieveGegevens,
    toonGegevensOpPositie, terugMeldingen, veldIndex, doelMeldingen,
  } = useContext(Ctx);

  const highlight = useCallback(
    (code) => {
      if (ontleding && resultaat.ok && resultaat.spans.length && code === tekst) {
        return ontleedHtml(code, resultaat.spans, actieveGegevens?.span || null);
      }
      return Prism.highlight(code, Prism.languages.toegangsspraak, "toegangsspraak");
    },
    [ontleding, resultaat, tekst, actieveGegevens]
  );

  // De canonieke leesweergave krijgt dezelfde ontleding: de canonieke tekst
  // parset per definitie, dus de spans komen uit een verse parse ervan.
  const canoniekSpans = useMemo(
    () => (ontleding && canoniek ? parseBeleid(canoniek).spans : null),
    [ontleding, canoniek]
  );

  const onDrop = useCallback(
    (e) => {
      const data = e.dataTransfer.getData(FIELDREF_MIME);
      const veldpad = data ? JSON.parse(data).veldpad : e.dataTransfer.getData("text/plain");
      if (!veldpad) return;
      e.preventDefault();
      invoegOpCursor(veldpadNaarVanVorm(veldpad, veldIndex));
    },
    [invoegOpCursor, veldIndex]
  );

  const onChange = useCallback(
    (waarde) => {
      setTekst(waarde);
      setActieveGegevens(null);
      requestAnimationFrame(bijwerkSuggesties);
    },
    [setTekst, setActieveGegevens, bijwerkSuggesties]
  );

  // Capture-fase: bij openstaande suggesties wint Tab-bladeren van de
  // Tab-als-insprong van react-simple-code-editor; zonder suggesties blijft
  // Tab gewoon inspringen. Ctrl+Space voegt in (Shift erbij = volledige keten)
  // en opent de suggesties als ze dicht zijn.
  const onKeyDownCapture = useCallback(
    (e) => {
      if (e.key === "Tab" && suggesties.length) {
        e.preventDefault();
        e.stopPropagation();
        setActieveIndex((i) => (i + 1) % suggesties.length);
      } else if (e.code === "Space" && e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        if (suggesties.length) pasSuggestieToe(suggesties[actieveIndex], e.shiftKey);
        else bijwerkSuggesties();
      } else if (e.key === "Escape") {
        setSuggesties([]);
      }
    },
    [suggesties, actieveIndex, pasSuggestieToe, bijwerkSuggesties, setActieveIndex, setSuggesties]
  );

  const onKeyUp = useCallback(
    (e) => {
      if (["Tab", "Escape", "Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      bijwerkSuggesties();
    },
    [bijwerkSuggesties]
  );

  const onDoubleClick = useCallback(() => {
    const ta = editorWrapRef.current?.querySelector("textarea");
    if (!ta) return;
    toonGegevensOpPositie(ta.selectionStart ?? 0);
  }, [editorWrapRef, toonGegevensOpPositie]);

  const heeftFouten = !resultaat.ok;
  const statusregel = heeftFouten
    ? `✗ ${resultaat.fouten.length} fout(en)`
    : `✓ ${resultaat.beleid.regels.length} regel(s), ${resultaat.beleid.begrippen.length} begrip(pen)` +
      (controleFouten.length ? ` · ${controleFouten.length} controle-melding(en)` : "");
  const statusKleur = heeftFouten ? "#ef4444" : controleFouten.length ? "#f59e0b" : "#10b981";

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="studio-tabs">
        <button
          className={"studio-tab" + (activeTab === "tekst" ? " is-actief" : "")}
          onClick={() => setActiveTab("tekst")}
        >
          Tekst
        </button>
        <button
          className={"studio-tab" + (activeTab === "canoniek" ? " is-actief" : "")}
          onClick={() => setActiveTab("canoniek")}
        >
          Canonieke vorm
        </button>
        <button
          className={"studio-tab" + (activeTab === "diagram" ? " is-actief" : "")}
          onClick={() => setActiveTab("diagram")}
        >
          Diagram
        </button>
        <button
          className={"studio-tab" + (ontleding ? " is-actief" : "")}
          onClick={() => setOntleding((v) => !v)}
          title="Kleur de elementen van elke zin: subject, gegevens, vergelijking, waarde, handeling, plicht"
        >
          Ontleding
        </button>
        <span style={{ marginLeft: "auto", alignSelf: "center", padding: "0 12px", fontSize: 12, color: statusKleur }}>
          {statusregel}
        </span>
      </div>

      <div className="studio-paper" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {activeTab === "tekst" ? (
          <>
            <div
              ref={editorWrapRef}
              style={{ flex: 1, minHeight: 0, overflow: "auto" }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              onKeyDownCapture={onKeyDownCapture}
              onKeyUp={onKeyUp}
              onClick={bijwerkSuggesties}
              onDoubleClick={onDoubleClick}
            >
              <Editor
                value={tekst}
                onValueChange={onChange}
                highlight={highlight}
                padding={14}
                textareaClassName="toegangsspraak-textarea"
                style={{
                  fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
                  fontSize: 13,
                  lineHeight: 1.6,
                  minHeight: "100%",
                }}
              />
            </div>
            {actieveGegevens && (
              <div style={{ borderTop: "1px solid var(--s-border, #e5e7eb)", padding: "6px 12px", fontSize: 12, background: "var(--s-panel-head)", color: "var(--s-fg)" }}>
                <span style={{ fontWeight: 600, color: "#6366f1" }}>Gegevens: </span>
                {actieveGegevens.pad
                  ? <>registerpad <code>{actieveGegevens.pad}</code>{actieveGegevens.inBoom ? " — gemarkeerd in de modelboom links." : " — niet gevonden in het canonieke model."}</>
                  : actieveGegevens.begrip
                    ? <>begrip “{actieveGegevens.begrip}” — gedefinieerd onder Begrippen.</>
                    : null}
              </div>
            )}
            {suggesties.length > 0 && (
              <SuggestieBalk suggesties={suggesties} actieveIndex={actieveIndex} onKies={pasSuggestieToe} />
            )}
            {(!resultaat.ok || controleFouten.length > 0 || terugMeldingen.length > 0 || doelMeldingen.length > 0) && (
              <FoutenPaneel fouten={resultaat.fouten} controleFouten={controleFouten} terugMeldingen={terugMeldingen} doelMeldingen={doelMeldingen} />
            )}
          </>
        ) : activeTab === "diagram" ? (
          <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
            {resultaat.ok ? (
              <ToegangDiagram beleid={beleidVoorWeergave} />
            ) : (
              <p style={{ fontSize: 13, padding: 14 }}>
                De tekst bevat nog fouten; los die eerst op om het diagram te zien.
              </p>
            )}
          </div>
        ) : (
          <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 14 }}>
            {canoniek ? (
              canoniekSpans?.length ? (
                <pre
                  style={{ margin: 0, fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace", fontSize: 13, lineHeight: 1.6 }}
                  dangerouslySetInnerHTML={{ __html: ontleedHtml(canoniek, canoniekSpans, null) }}
                />
              ) : (
                <pre style={{ margin: 0, fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace", fontSize: 13, lineHeight: 1.6 }}>
                  {canoniek}
                </pre>
              )
            ) : (
              <p style={{ fontSize: 13 }}>
                De tekst bevat nog fouten; los die eerst op om de canonieke vorm te zien.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const SCHRIJFVORMEN = [
  { value: "turtle", label: "Turtle" },
  { value: "jsonld", label: "JSON-LD" },
];

function ToegangInspector() {
  const { resultaat, controleFouten, odrl } = useContext(Ctx);
  // De schrijfvorm is een keuze van de lezer; de inhoud is dezelfde (ODRL-AP-NL).
  const [vorm, setVorm] = useState("turtle");

  return (
    <div className="studio-inspector-pad">
      <h3 style={{ margin: "0 0 6px", fontSize: 13 }}>ODRL (ODRL-AP-NL)</h3>
      <div data-testid="odrl-schrijfvorm" style={{ marginBottom: 6 }}>
        <ButtonGroupKeuze items={SCHRIJFVORMEN} config={{ sort: "none" }} waarde={vorm} onChange={(w) => setVorm(w || vorm)} />
      </div>
      {odrl ? (
        <pre data-testid="odrl-weergave" style={{ margin: 0, background: "var(--s-panel-head)", color: "var(--s-fg)", padding: 10, borderRadius: 8, fontSize: 11, overflow: "auto" }}>
          {vorm === "jsonld" ? JSON.stringify(odrl.jsonld, null, 2) : odrl.turtle}
        </pre>
      ) : (
        <p style={{ fontSize: 12, color: "var(--s-fg-muted)" }}>
          Zodra de tekst foutloos parset, verschijnt hier de ODRL-weergave
          (permission/prohibition, constraints, duties).
        </p>
      )}
      {!resultaat.ok && (
        <p style={{ fontSize: 12, color: "#ef4444" }}>
          {resultaat.fouten.length} fout(en) — zie het foutenpaneel onder de tekst.
        </p>
      )}
      {resultaat.ok && controleFouten.length > 0 && (
        <p style={{ fontSize: 12, color: "#f59e0b" }}>
          {controleFouten.length} controle-melding(en) uit het canonieke model — de ODRL-weergave
          gebruikt waar mogelijk de geresolvede registerpaden.
        </p>
      )}
    </div>
  );
}

export default {
  id: "toegang",
  label: "Toegangverlening",
  icon: <IconToegang />,
  groep: "diensten",
  status: "preview", // zichtbaar in de activity bar (met preview-badge)
  Provider: ToegangProvider,
  Sidebar: ToegangSidebar,
  Main: ToegangMain,
  Inspector: ToegangInspector,
  sidebarLabel: "Canoniek model",
  inspectorLabel: "ODRL",
  menus: [
    {
      id: "beleid",
      label: "Beleid",
      items: [
        { id: "toegang-voorbeeld", label: "Voorbeeldbeleid laden", onClick: () => menuBus.emit("toegang:voorbeeld") },
        { id: "toegang-herformatteer", label: "Herformatteer (canonieke vorm)", onClick: () => menuBus.emit("toegang:herformatteer") },
        { type: "separator" },
        { id: "toegang-odrl", label: "Exporteer ODRL (JSON-LD)…", onClick: () => menuBus.emit("toegang:odrl") },
        { id: "toegang-odrl-turtle", label: "Exporteer ODRL (Turtle, ODRL-AP-NL)…", onClick: () => menuBus.emit("toegang:odrl-turtle") },
        { id: "toegang-odrl-import", label: "Importeer ODRL (Turtle; vervangt tekst; Ctrl+Z kan)…", onClick: () => menuBus.emit("toegang:odrl-import") },
        { id: "toegang-bundel", label: "Exporteer beleidsbundel voor de API (TOEGANG_BUNDEL)…", onClick: () => menuBus.emit("toegang:bundel") },
        { id: "toegang-publiceer", label: "Publiceer naar Modelleren (layout blijft behouden)", onClick: () => menuBus.emit("toegang:publiceer") },
        { id: "toegang-teruglezen", label: "Lees terug uit Modelleren (vervangt tekst; Ctrl+Z kan)", onClick: () => menuBus.emit("toegang:teruglezen") },
        { id: "toegang-kruisverbanden", label: "Kruisverbanden registreren (Koppelingen)", onClick: () => menuBus.emit("toegang:kruisverbanden") },
        { id: "toegang-archimate", label: "Koppel aan ArchiMate (begrippen, grondslag, doel)", onClick: () => menuBus.emit("toegang:archimate") },
      ],
    },
  ],
};
