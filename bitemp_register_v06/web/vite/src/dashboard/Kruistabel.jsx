import React, { useMemo } from "react";
import {
  bouwGrafiekgegevens, getalTekst, kruistabelKleur, kruistabelMaximum, kruistabelTotalen, meetwaardeNaam, teltOp,
  KLEURSCHAAL, MAX_KRUISTABELKOLOMMEN,
} from "./grafiek.js";

const zacht = { color: "var(--cg-donkergrijs, #666)", fontSize: "0.8125rem" };
const rand = "1px solid var(--cg-rand, #e2e8f0)";
const INKT = "#191919";
const veldnaam = (pad) => String(pad || "").split(".").pop().replace(/_/g, " ");

/**
 * Kruistabel: twee dimensies tegen elkaar. De categorie levert de rijen, de reeks de kolommen,
 * en elke cel is het aantal rijen of de aggregatie van de meetwaarde, net als bij de grafiek.
 *
 * De cellen zijn gekleurd op waarde (één tint, vanaf nul); het getal staat er altijd in, dus de
 * kleur is nooit de enige drager. Totalen staan er alleen bij optellen: een totaal van
 * gemiddelden of maxima is geen eerlijk getal.
 */
export default function Kruistabel({ tegel, rijen, waardeVan, laden }) {
  const gegevens = useMemo(
    () => (tegel.categorie ? bouwGrafiekgegevens(rijen, waardeVan, tegel, { maxReeksen: MAX_KRUISTABELKOLOMMEN }) : null),
    // waardeVan verandert elke render; de uitkomst hangt af van de rijen en de definitie.
    [rijen, tegel.categorie, tegel.meetwaarde, tegel.aggregatie, tegel.reeks], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!gegevens) return <div className="cg-feedback--fout">Vul de categorie in: het veldpad voor de rijen van de kruistabel.</div>;
  if (gegevens.categorieen.length === 0) return <div style={zacht}>{laden ? "Laden…" : "Niets te tonen."}</div>;

  const { categorieen, reeksen, overgeslagen, samengevoegd } = gegevens;
  const metTotalen = teltOp(tegel);
  const totalen = metTotalen ? kruistabelTotalen(gegevens) : null;
  const maximum = kruistabelMaximum(gegevens);
  const cel = { padding: "0.375rem 0.625rem", borderBottom: rand, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const kop = { ...cel, borderBottom: "2px solid var(--cg-rand, #e2e8f0)", fontWeight: 600 };
  const totaalCel = { ...cel, fontWeight: 600 };

  return (
    <div>
      <div style={{ overflowX: "auto" }}>
        <table className="utrecht-table" style={{ borderCollapse: "separate", borderSpacing: 0, fontSize: "0.875rem" }}>
          <caption style={{ ...zacht, captionSide: "top", textAlign: "left", paddingBottom: "0.25rem" }}>
            {meetwaardeNaam(tegel)} per {veldnaam(tegel.categorie)}{tegel.reeks ? ` en ${veldnaam(tegel.reeks)}` : ""}
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...kop, textAlign: "left" }}>{veldnaam(tegel.categorie)}</th>
              {reeksen.map((r) => <th key={r.naam} scope="col" style={kop}>{r.naam}</th>)}
              {totalen && reeksen.length > 1 && <th scope="col" style={kop}>Totaal</th>}
            </tr>
          </thead>
          <tbody>
            {categorieen.map((c, i) => (
              <tr key={c}>
                <th scope="row" style={{ ...cel, textAlign: "left", fontWeight: 400 }}>{c}</th>
                {reeksen.map((r) => {
                  const kleur = kruistabelKleur(r.waarden[i], maximum);
                  return (
                    <td key={r.naam} style={{ ...cel, background: kleur || undefined, color: kleur ? INKT : undefined, boxShadow: kleur ? "inset 0 0 0 1px #ffffff" : undefined }}>
                      {getalTekst(r.waarden[i])}
                    </td>
                  );
                })}
                {totalen && reeksen.length > 1 && <td style={totaalCel}>{getalTekst(totalen.perRij[i])}</td>}
              </tr>
            ))}
          </tbody>
          {totalen && categorieen.length > 1 && (
            <tfoot>
              <tr>
                <th scope="row" style={{ ...totaalCel, textAlign: "left" }}>Totaal</th>
                {totalen.perKolom.map((t, j) => <td key={reeksen[j].naam} style={totaalCel}>{getalTekst(t)}</td>)}
                {reeksen.length > 1 && <td style={totaalCel}>{getalTekst(totalen.totaal)}</td>}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {maximum > 0 && (
        <div style={{ ...zacht, display: "flex", alignItems: "center", gap: "0.375rem", marginTop: "0.5rem" }} aria-hidden="true">
          <span>0</span>
          <span style={{ display: "inline-flex" }}>
            {KLEURSCHAAL.map((k) => <span key={k} style={{ width: 18, height: 10, background: k }} />)}
          </span>
          <span>{getalTekst(maximum)}</span>
        </div>
      )}
      {(overgeslagen > 0 || samengevoegd > 0) && (
        <div style={zacht}>
          {overgeslagen > 0 && <span>{overgeslagen} {overgeslagen === 1 ? "rij" : "rijen"} zonder getal in <code>{tegel.meetwaarde}</code> overgeslagen. </span>}
          {samengevoegd > 0 && <span>{samengevoegd} kolommen samengevoegd of weggelaten: er zijn er meer dan {MAX_KRUISTABELKOLOMMEN}.</span>}
        </div>
      )}
    </div>
  );
}
