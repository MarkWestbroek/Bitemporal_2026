/**
 * FormulierInspector — Inspector-slot: eigenschappen van het geselecteerde
 * layout-element (of de definitie-metadata als niets geselecteerd is / de root).
 */
import React from "react";
import { useFormulierEditorStore } from "./useFormulierEditorStore";
import { vindElement } from "./layoutModel";
import VormEditor from "./VormEditor";
import { INVOERSOORT, invoersoortVanVeld } from "../vormen/vormen";
import { isGeldigeCode } from "../shared/definitieSleutel";
import { useSchema } from "../context/SchemaContext";
import { haalUitleggen } from "../hooks/useUitleggen";
import { BRONNEN, AFLEIDINGEN, SOORT_TAAK, valideerAfleiding, isGebonden } from "../shared/formulierBron.js";

/**
 * De afleiding van een veld als JSON (taakformulier, §2.7). De tekst is lokaal zolang hij geen
 * geldige JSON is; pas een geldige afleiding gaat de layout in.
 */
function AfleidingEditor({ el, update }) {
  const [tekst, setTekst] = React.useState(() => (el.afleiding ? JSON.stringify(el.afleiding) : ""));
  React.useEffect(() => { setTekst(el.afleiding ? JSON.stringify(el.afleiding) : ""); }, [el._id]); // eslint-disable-line react-hooks/exhaustive-deps
  let fouten = [];
  if (tekst.trim()) {
    try { fouten = valideerAfleiding(JSON.parse(tekst)); } catch { fouten = ["geen geldige JSON"]; }
  }
  return (
    <Regel label={`Afleiding (JSON; soort: ${Object.keys(AFLEIDINGEN).join(", ")})`}>
      <textarea
        style={{ ...veldStijl, fontFamily: "monospace", minHeight: 44, borderColor: fouten.length ? "#dc2626" : undefined }}
        value={tekst}
        placeholder='{ "soort": "datumPlus", "dagen": 3 }'
        onChange={(e) => {
          const t = e.target.value;
          setTekst(t);
          if (!t.trim()) return update(el._id, { afleiding: undefined });
          try {
            const a = JSON.parse(t);
            if (valideerAfleiding(a).length === 0) update(el._id, { afleiding: a });
          } catch { /* nog niet geldig: de layout blijft zoals hij was */ }
        }}
      />
      {fouten.map((f) => <div key={f} style={{ color: "#dc2626", fontSize: 11 }}>{f}</div>)}
    </Regel>
  );
}

/** Bron, pad, lees-uit, verborgen en afleiding van een veld (taakformulier, §2.7). */
function BronEditor({ el, update }) {
  return (
    <>
      <Regel label="Bron (leeg = het model)">
        <select style={veldStijl} value={el.bron || ""} onChange={(e) => update(el._id, { bron: e.target.value || undefined })}>
          <option value="">het model</option>
          {BRONNEN.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </Regel>
      {el.bron && (
        <Regel label={el.bron === "proces" ? "Naam van de procesvariabele" : "Pad in het dossier"}>
          <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.bronPad || ""} onChange={(e) => update(el._id, { bronPad: e.target.value })} placeholder={el.bron === "proces" ? "bv. behandelaar" : "bv. /advies/antwoord"} />
          {el.bron === "dossier" && !isGebonden(el) && (
            <div style={{ color: "#b45309", fontSize: 11 }}>Nog niet gebonden aan een gegevenselement in het model.</div>
          )}
        </Regel>
      )}
      {el.bron && (
        <Regel label="Sleutel (stabiel)">
          <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.key || ""} onChange={(e) => update(el._id, { key: e.target.value || undefined })} />
        </Regel>
      )}
      <Regel label="Lees uit (adres; leeg = waar het veld schrijft)">
        <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.leesUit || ""} onChange={(e) => update(el._id, { leesUit: e.target.value || undefined })} placeholder="dossier:/pad of proces:naam" />
      </Regel>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 12.5, cursor: "pointer" }}>
        <input type="checkbox" checked={!!el.verborgen} onChange={(e) => update(el._id, { verborgen: e.target.checked || undefined })} />
        Verborgen (draagt een waarde mee, niet getoond)
      </label>
      <AfleidingEditor el={el} update={update} />
    </>
  );
}

const veldStijl = {
  width: "100%", boxSizing: "border-box", padding: "4px 6px", fontSize: 13,
  border: "1px solid var(--s-border, #cbd5e1)", borderRadius: 5,
  background: "var(--s-bg, #fff)", color: "inherit",
};
const labelStijl = { display: "block", fontSize: 11.5, color: "var(--s-fg-muted, #64748b)", margin: "10px 0 3px" };

function Regel({ label, children }) {
  return (
    <label style={{ display: "block" }}>
      <span style={labelStijl}>{label}</span>
      {children}
    </label>
  );
}

const BREEDTES = ["", "50%", "33%", "25%", "100%"];
const WIDGETS = ["", "radio", "textarea", "json", "markdown"];
const LIJST_WIDGETS = [{ v: "", t: "rijen (default)" }, { v: "meerkeuze", t: "meerkeuze (enum: checkboxes; referentielijst: chips)" }];
const CONDITIE_OPS = [
  { v: "nietleeg", t: "is ingevuld" },
  { v: "leeg", t: "is leeg" },
  { v: "==", t: "gelijk aan" },
  { v: "!=", t: "niet gelijk aan" },
];

export default function FormulierInspector() {
  const root = useFormulierEditorStore((s) => s.root);
  const selectieId = useFormulierEditorStore((s) => s.selectieId);
  const veldInfo = useFormulierEditorStore((s) => s.veldInfo);
  const meta = useFormulierEditorStore((s) => s.meta);
  const setMeta = useFormulierEditorStore((s) => s.setMeta);
  const update = useFormulierEditorStore((s) => s.update);

  const info = selectieId ? vindElement(root, selectieId) : null;
  const el = info?.element;

  // Geen selectie of root → definitie-metadata bewerken.
  if (!el || el.type === "formulier") {
    return (
      <div className="studio-inspector-pad">
        <h3 style={{ margin: "0 0 6px", fontSize: 13 }}>Formulierdefinitie</h3>
        <Regel label="Naam">
          <input style={veldStijl} value={meta.naam} onChange={(e) => setMeta({ naam: e.target.value })} placeholder="bv. Initiatief voorbeeldformulier" />
        </Regel>
        <Regel label="Code">
          <input style={{ ...veldStijl, borderColor: isGeldigeCode(meta.code) ? undefined : "#dc2626" }} value={meta.code || ""} onChange={(e) => setMeta({ code: e.target.value })} placeholder="bv. nieuwe-organisatie" title="Leesbare sleutel, gelijk op elke instantie: te gebruiken in plaats van het id in nieuwFormulier, ?formulier= en OPENBARE_FORMULIEREN." />
          {!isGeldigeCode(meta.code) && <div style={{ color: "#dc2626", fontSize: 11 }}>Kleine letters, cijfers en koppeltekens; niet alleen cijfers.</div>}
        </Regel>
        <Regel label="Doeltype (ENT)">
          <input style={veldStijl} value={meta.doeltype} onChange={(e) => setMeta({ doeltype: e.target.value })} placeholder="bv. Initiatief" />
        </Regel>
        <Regel label="Beschrijving">
          <textarea style={{ ...veldStijl, minHeight: 54 }} value={meta.beschrijving} onChange={(e) => setMeta({ beschrijving: e.target.value })} />
        </Regel>
        <Regel label="Soort">
          <select style={veldStijl} value={root?.soort || ""} onChange={(e) => update(root._id, { soort: e.target.value || undefined })}>
            <option value="">formulier (invuller)</option>
            <option value={SOORT_TAAK}>taakformulier (behandelaar)</option>
          </select>
        </Regel>
        <Regel label="Definitie-versie">
          <input style={veldStijl} value={meta.definitieVersie} onChange={(e) => setMeta({ definitieVersie: e.target.value })} />
        </Regel>
        <Regel label="Status">
          <select style={veldStijl} value={meta.status || "concept"} onChange={(e) => setMeta({ status: e.target.value })}>
            <option value="concept">concept</option>
            <option value="actief">actief</option>
            <option value="inactief">inactief</option>
          </select>
        </Regel>
        <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 12.5, cursor: "pointer" }}>
          <input type="checkbox" checked={!!meta.isStandaard} onChange={(e) => setMeta({ isStandaard: e.target.checked })} />
          Standaardformulier voor dit doeltype
        </label>
        {meta.isStandaard && meta.status === "actief" && (
          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "var(--s-fg-muted, #94a3b8)" }}>
            Bij opslaan wordt een eventueel ander actief standaardformulier voor «{meta.doeltype || "…"}» automatisch gedegradeerd (max. 1 standaard per doeltype).
          </p>
        )}
        <p style={{ marginTop: 14, fontSize: 12, color: "var(--s-fg-muted, #94a3b8)" }}>
          Selecteer een element in de structuur om het te bewerken.
        </p>
      </div>
    );
  }

  return (
    <div className="studio-inspector-pad">
      <h3 style={{ margin: "0 0 2px", fontSize: 13, textTransform: "capitalize" }}>{el.type}</h3>

      {el.type === "stap" && (
        <>
          <Regel label="Label (titel van de pagina)">
            <input style={veldStijl} value={el.label || ""} onChange={(e) => update(el._id, { label: e.target.value })} />
          </Regel>
          <Regel label="Sleutel (stabiel; voor generator en werkplaats)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.key || ""} onChange={(e) => update(el._id, { key: e.target.value || undefined })} placeholder="bv. soort-kaart" />
          </Regel>
          <Regel label="Beschrijving">
            <input style={veldStijl} value={el.beschrijving || ""} onChange={(e) => update(el._id, { beschrijving: e.target.value || undefined })} />
          </Regel>
        </>
      )}

      {el.type === "tekst" && (
        <>
          <Regel label="Tekst (markdown; {{adres}} vult een waarde in)">
            <textarea style={{ ...veldStijl, minHeight: 110 }} value={el.tekst || ""} onChange={(e) => update(el._id, { tekst: e.target.value })} placeholder="bv. Beoordeel het advies van {{dossier:/advies/auteur}}." />
          </Regel>
          <Regel label="Soort">
            <select style={veldStijl} value={el.soort || ""} onChange={(e) => update(el._id, { soort: e.target.value || undefined })}>
              <option value="">gewoon</option>
              <option value="instructie">instructie</option>
              <option value="waarschuwing">waarschuwing</option>
            </select>
          </Regel>
          <Regel label="Sleutel (stabiel)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.key || ""} onChange={(e) => update(el._id, { key: e.target.value || undefined })} />
          </Regel>
        </>
      )}

      {el.type === "knop" && (
        <>
          <Regel label="Label">
            <input style={veldStijl} value={el.label || ""} onChange={(e) => update(el._id, { label: e.target.value })} placeholder="bv. Advies geven" />
          </Regel>
          <Regel label="Actie (indienen, opslaan, of een eigen sleutel)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} list="knop-acties" value={el.actie || ""} onChange={(e) => update(el._id, { actie: e.target.value || undefined })} placeholder="indienen" />
            <datalist id="knop-acties"><option value="indienen" /><option value="opslaan" /></datalist>
          </Regel>
          <Regel label="Sleutel (stabiel)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.key || ""} onChange={(e) => update(el._id, { key: e.target.value || undefined })} />
          </Regel>
        </>
      )}

      {el.type === "invoegen" && (
        <>
          <Regel label="Formulier (code van het sjabloon)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.formulier || ""} onChange={(e) => update(el._id, { formulier: e.target.value })} placeholder="bv. aanvraag-algemeen" />
          </Regel>
          <p style={{ fontSize: 12, color: "var(--s-fg-muted, #94a3b8)" }}>
            De elementen van dat formulier komen bij het lezen op deze plek; ze worden niet gekopieerd.
            Een wijziging in het sjabloon geldt dus meteen overal waar het is ingevoegd.
          </p>
        </>
      )}

      {el.type === "groep" && (
        <>
          <Regel label="Label (heading)">
            <input style={veldStijl} value={el.label || ""} onChange={(e) => update(el._id, { label: e.target.value })} />
          </Regel>
          <Regel label="Pad-context (shorthand, optioneel)">
            <input style={veldStijl} value={el.context || ""} onChange={(e) => update(el._id, { context: e.target.value })} placeholder="bv. Initiatief.Product" />
          </Regel>
          <UitlegEditor el={el} update={update} />
          <VormEditor el={el} update={update} invoersoorten={[INVOERSOORT.SAMENGESTELD]} veldStijl={veldStijl} labelStijl={labelStijl} />
        </>
      )}

      {el.type === "veld" && (
        <>
          <Regel label="Veldpad (model-adres)">
            <input style={{ ...veldStijl, fontFamily: "monospace", color: "var(--s-fg-muted, #64748b)" }} value={el.veld || ""} readOnly />
          </Regel>
          <Regel label="Label (override, leeg = veldnaam)">
            <div style={{ display: "flex", gap: 4 }}>
              <input
                style={veldStijl}
                value={el.label || ""}
                onChange={(e) => update(el._id, { label: e.target.value })}
                placeholder={veldInfo[el.veld]?.veldnaam || ""}
                title="Ctrl+Spatie vult de veldnaam in"
                onKeyDown={(e) => {
                  if (e.ctrlKey && e.code === "Space") {
                    e.preventDefault();
                    const naam = veldInfo[el.veld]?.veldnaam;
                    if (naam) update(el._id, { label: naam });
                  }
                }}
              />
              <button
                type="button"
                title="Vul de veldnaam in als label"
                onClick={() => { const naam = veldInfo[el.veld]?.veldnaam; if (naam) update(el._id, { label: naam }); }}
                style={{ flex: "0 0 auto", border: "1px solid var(--s-border, #cbd5e1)", background: "var(--s-bg, #fff)", color: "var(--s-fg, #1e293b)", borderRadius: 5, padding: "0 8px", cursor: "pointer", fontSize: 12 }}
              >
                naam
              </button>
            </div>
          </Regel>
          <Regel label="Breedte">
            <select style={veldStijl} value={el.breedte || ""} onChange={(e) => update(el._id, { breedte: e.target.value })}>
              {BREEDTES.map((b) => <option key={b} value={b}>{b || "auto (vol)"}</option>)}
            </select>
          </Regel>
          <VormEditor el={el} update={update} veldStijl={veldStijl} labelStijl={labelStijl}
            invoersoorten={veldInfo[el.veld] ? [invoersoortVanVeld(veldInfo[el.veld])] : [INVOERSOORT.TEKST, INVOERSOORT.GETAL, INVOERSOORT.DATUM, INVOERSOORT.JA_NEE, INVOERSOORT.EEN_UIT_LIJST]} />
          <Regel label="Widget (verouderd; vorm wint)">
            <select style={veldStijl} value={el.widget || ""} onChange={(e) => update(el._id, { widget: e.target.value })}>
              {WIDGETS.map((w) => <option key={w} value={w}>{w || "default (datatype)"}</option>)}
            </select>
          </Regel>
          <Regel label="Beschrijving (helptekst)">
            <input style={veldStijl} value={el.beschrijving || ""} onChange={(e) => update(el._id, { beschrijving: e.target.value })} />
          </Regel>
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 12.5, cursor: "pointer" }}
            title={veldInfo[el.veld]?.verplicht ? "Het model maakt dit veld verplicht; het formulier kan dat niet opheffen." : "Alleen strenger dan het model"}>
            <input type="checkbox" checked={!!veldInfo[el.veld]?.verplicht || el.verplicht === true} disabled={!!veldInfo[el.veld]?.verplicht}
              onChange={(e) => update(el._id, { verplicht: e.target.checked ? true : undefined })} />
            Verplicht{veldInfo[el.veld]?.verplicht ? " (uit het model)" : ""}
          </label>
          <Regel label="Sleutel (stabiel; leeg = de veldnaam)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.key || ""} onChange={(e) => update(el._id, { key: e.target.value || undefined })} />
          </Regel>
          <Regel label="Element-id (GE in het Studio-model; naast het veldpad)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.elementId || ""} onChange={(e) => update(el._id, { elementId: e.target.value || undefined })} />
          </Regel>
          <UitlegEditor el={el} update={update} />
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 12.5, cursor: "pointer" }}>
            <input type="checkbox" checked={!!el.readonly} onChange={(e) => update(el._id, { readonly: e.target.checked })} />
            Alleen-lezen (read-only)
          </label>
          <Regel label="Vaste waarde (niet getoond; in een lijst óók het filter van die lijst)">
            <input style={veldStijl} list="vaste-waarde-opties" value={el.vasteWaarde ?? ""} onChange={(e) => update(el._id, { vasteWaarde: e.target.value || undefined })} placeholder="bv. nieuwe_aanmelding" />
            {veldInfo[el.veld]?.enum?.length > 0 && (
              <datalist id="vaste-waarde-opties">{veldInfo[el.veld].enum.map((w) => <option key={w} value={w} />)}</datalist>
            )}
          </Regel>
          <BronEditor el={el} update={update} />
          <Regel label="Kopieer naar (vol pad; één invoer, twee doelen)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.kopieerNaar || ""} onChange={(e) => update(el._id, { kopieerNaar: e.target.value || undefined })} placeholder="bv. Initiatief.aanvang.datum" />
          </Regel>
          <Regel label="Nieuw-formulier (FD-id; alleen op de secundaire id van een relatie naar een ENT)">
            <input style={veldStijl} value={el.nieuwFormulier || ""} onChange={(e) => update(el._id, { nieuwFormulier: e.target.value || undefined })} placeholder="code of id, bv. nieuwe-organisatie" />
          </Regel>
          {veldInfo[el.veld] && (
            <div style={{ marginTop: 12, fontSize: 11.5, color: "var(--s-fg-muted, #64748b)", lineHeight: 1.6 }}>
              <div>type: <b>{veldInfo[el.veld].type || "string"}</b>{veldInfo[el.veld].format ? ` (${veldInfo[el.veld].format})` : ""}</div>
              {veldInfo[el.veld].datatype && <div>datatype: <b>{veldInfo[el.veld].datatype}</b></div>}
              {veldInfo[el.veld].ref && <div>keuze uit referentielijst: <b>{veldInfo[el.veld].ref}</b></div>}
              {veldInfo[el.veld].enum?.length > 0 && <div>enum: {veldInfo[el.veld].enum.join(", ")}</div>}
            </div>
          )}
        </>
      )}

      {el.type === "conditioneel" && (
        <ConditieEditor el={el} update={update} veldInfo={veldInfo} />
      )}

      {el.type === "rij" && (
        <p style={{ fontSize: 12, color: "var(--s-fg-muted, #94a3b8)" }}>
          Een rij plaatst zijn velden naast elkaar. Zet per veld een breedte (bv. 50%).
        </p>
      )}

      {el.type === "lijst" && (
        <>
          <p style={{ fontSize: 12, color: "var(--s-fg-muted, #94a3b8)", margin: "2px 0 4px" }}>
            Herhaalbare sectie voor een <b>meervoudig</b> GE/relatie. De invuller kan 0..N items
            toevoegen. Velden hierbinnen adresseren relatief aan de bron.
          </p>
          <Regel label="Label">
            <input style={veldStijl} value={el.label || ""} onChange={(e) => update(el._id, { label: e.target.value })} />
          </Regel>
          <UitlegEditor el={el} update={update} />
          <Regel label="Bron (ENT.GE — meervoudig pad)">
            <input style={{ ...veldStijl, fontFamily: "monospace" }} value={el.bron || ""} onChange={(e) => update(el._id, { bron: e.target.value })} placeholder="bv. Initiatief.bijdragen" />
          </Regel>
          <VormEditor el={el} update={update} invoersoorten={[INVOERSOORT.MEER_UIT_LIJST, INVOERSOORT.EEN_PER_RIJ]} veldStijl={veldStijl} labelStijl={labelStijl} />
          <Regel label="Widget (verouderd; vorm wint)">
            <select style={veldStijl} value={el.widget || ""} onChange={(e) => update(el._id, { widget: e.target.value || undefined })}>
              {LIJST_WIDGETS.map((w) => <option key={w.v} value={w.v}>{w.t}</option>)}
            </select>
          </Regel>
          <div style={{ display: "flex", gap: 8 }}>
            <Regel label="Min rijen">
              <input style={veldStijl} type="number" min="0" value={el.min ?? ""} onChange={(e) => update(el._id, { min: e.target.value === "" ? undefined : Number(e.target.value) })} />
            </Regel>
            <Regel label="Max rijen">
              <input style={veldStijl} type="number" min="0" value={el.max ?? ""} onChange={(e) => update(el._id, { max: e.target.value === "" ? undefined : Number(e.target.value) })} />
            </Regel>
          </div>
          <p style={{ fontSize: 11.5, color: "var(--s-fg-muted, #94a3b8)", margin: "6px 0 0" }}>
            Vaste rij: min = max = 1 met een veld met vaste waarde (bv. type_bijdrage). Meerdere lijsten op
            dezelfde bron delen de items en tonen elk hun eigen rijen.
          </p>
        </>
      )}
    </div>
  );
}

function ConditieEditor({ el, update, veldInfo }) {
  // Migreer een oude string-`als` naar een conditie-object bij eerste bewerking.
  const conditie = el.conditie || { veld: "", op: "nietleeg", waarde: "" };
  const zet = (patch) => update(el._id, { conditie: { ...conditie, ...patch }, als: undefined });
  const padOpties = Object.keys(veldInfo);
  const toonWaarde = conditie.op === "==" || conditie.op === "!=";

  return (
    <>
      <p style={{ fontSize: 12, color: "var(--s-fg-muted, #94a3b8)", margin: "2px 0 4px" }}>
        Toon de inhoud alleen als de conditie waar is.
      </p>
      <Regel label="Veld">
        <input style={{ ...veldStijl, fontFamily: "monospace" }} list="cond-paden" value={conditie.veld || ""} onChange={(e) => zet({ veld: e.target.value })} placeholder="ENT.GE.veld" />
        <datalist id="cond-paden">{padOpties.map((p) => <option key={p} value={p} />)}</datalist>
      </Regel>
      <Regel label="Operator">
        <select style={veldStijl} value={conditie.op || "nietleeg"} onChange={(e) => zet({ op: e.target.value })}>
          {CONDITIE_OPS.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
      </Regel>
      {toonWaarde && (
        <Regel label="Waarde">
          <input style={veldStijl} value={conditie.waarde || ""} onChange={(e) => zet({ waarde: e.target.value })} />
        </Regel>
      )}
    </>
  );
}

/**
 * Het (i)-rondje bij een vraag (docs/FORMULIERDEFINITIES.md §2.5): een code uit de uitleglijst
 * (entiteit Uitleg, herbruikbaar en vertaalbaar), of een eigen tekst voor alleen deze vraag, en of
 * de bediening-uitleg van de vorm mee mag.
 */
function UitlegEditor({ el, update }) {
  const { baseUrl = "" } = useSchema() || {};
  const [codes, setCodes] = React.useState([]);
  React.useEffect(() => {
    let weg = false;
    haalUitleggen(baseUrl).then((index) => { if (!weg) setCodes(Object.entries(index).map(([code, u]) => ({ code, titel: u.teksten?.nl?.titel || "" }))); });
    return () => { weg = true; };
  }, [baseUrl]);
  const lijstId = `uitleg-codes-${el._id}`;
  const onbekend = el.uitleg && codes.length > 0 && !codes.some((c) => c.code === el.uitleg);
  return (
    <>
      <Regel label="Uitleg (code uit de uitleglijst) — het (i)-rondje">
        <input style={{ ...veldStijl, fontFamily: "monospace", borderColor: onbekend ? "#d97706" : undefined }} list={lijstId} value={el.uitleg || ""}
          onChange={(e) => update(el._id, { uitleg: e.target.value.trim() || undefined })} placeholder="bv. adres-postcode" />
        <datalist id={lijstId}>{codes.map((c) => <option key={c.code} value={c.code}>{c.titel}</option>)}</datalist>
        {onbekend && <div style={{ color: "#b45309", fontSize: 11 }}>Geen actieve uitleg met deze code (nog niet aangemaakt, of concept).</div>}
      </Regel>
      <Regel label="Uitleg (eigen tekst, alleen hier; gaat vóór de code)">
        <textarea style={{ ...veldStijl, minHeight: 44 }} value={el.uitlegTekst || ""} onChange={(e) => update(el._id, { uitlegTekst: e.target.value || undefined })}
          placeholder="Eenvoudige markdown: **vet**, [link](https://…), - opsomming" />
      </Regel>
      <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 12.5, cursor: "pointer" }}>
        <input type="checkbox" checked={el.vormUitleg !== false} onChange={(e) => update(el._id, { vormUitleg: e.target.checked ? undefined : false })} />
        Bediening van de vorm tonen (bv. „klik op een stip")
      </label>
    </>
  );
}
