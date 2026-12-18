// @ts-check
/**
 * procesControle — een BPMN-proces na een plan van de ✨ assistent of de MCP nakijken op het gebruik
 * van beslistabellen (17-12-2026) en op de vaste procesvariabelen van een taak (18-12-2026). De regels zelf staan in
 * diagramprofielen/bpmn/beslissingInProces.js; de export gebruikt dezelfde.
 *
 * Puur en store-loos.
 */
import { zetMeldingen } from "../../diagramprofielen/bpmn/zetVariabelen.js";
import { conditieFouten, uitkomstkolommen, zoekBeslissing } from "../../diagramprofielen/bpmn/beslissingInProces.js";

/**
 * @param {Object} p
 * @param {Record<string, any>} p.oud         - de elementen van de taal vóór het plan
 * @param {Record<string, any>} p.elementen   - dezelfde taal na het plan
 * @param {any[]} p.diagrammen                - de diagrammen na het plan; één diagram is één proces
 * @param {any[]} p.beslissingen              - de beslissingen (DMN) van het hele project na het plan
 * @returns {{letOp: string[], nietGezet: {id: string, sleutel: string, melding: string}[]}} nietGezet:
 *   eigenschappen uit dit plan die fout zijn (een conditie, of zetVariabelen in een vorm die niet te lezen is)
 */
export function controleerProces({ oud, elementen, diagrammen, beslissingen }) {
  const letOp = [];
  const tabellen = beslissingen.map((b) => ({ elementId: b.id, naam: b.naam || "", kolommen: uitkomstkolommen(b) }));
  const anders = (e, sleutel) => e?.data?.[sleutel] !== oud[e?.id]?.data?.[sleutel];

  for (const e of Object.values(elementen)) {
    const ref = e?.elementType === "taak" ? e.data?.beslissing : null;
    if (!ref || !anders(e, "beslissing")) continue;
    const past = zoekBeslissing(ref, tabellen);
    if (past.length === 1) continue;
    const wie = `${e.naam || e.id}: beslissing "${ref}"`;
    if (past.length) letOp.push(`${wie} past op meer beslissingen; schrijf het id: ${past.map((b) => b.elementId).join(" of ")}.`);
    else letOp.push(`${wie} is geen beslissing in dit project${tabellen.length ? ` (wel: ${tabellen.slice(0, 7).map((b) => `${b.elementId}${b.naam ? ` "${b.naam}"` : ""}`).join(", ")}${tabellen.length > 7 ? ", …" : ""})` : ""}. Alleen goed als dit de identifier van een dmn-artefact in de e-dienst is; dat is hier niet te zien.`);
  }

  // Vaste procesvariabelen: alleen wat dit plan zet of wijzigt.
  const nietGezet = [];
  for (const e of Object.values(elementen)) {
    if (e?.elementType !== "taak" || !e.data?.zetVariabelen || !anders(e, "zetVariabelen")) continue;
    const m = zetMeldingen(e.data.zetVariabelen);
    const wie = e.naam || e.id;
    if (m.onleesbaar) nietGezet.push({ id: e.id, sleutel: "zetVariabelen", melding: `${wie}: zetVariabelen niet gezet: de vorm is naam=waarde, met komma's ertussen${m.voorstel ? `. Schrijf: ${m.voorstel}` : `; niet te lezen: ${m.onleesbaar.slice(0, 120)}`}.` });
    else if (m.kaal.length) letOp.push(`${wie}: ${m.kaal.map((x) => `${x.naam}=${x.waarde}`).join(", ")} zet tekst, geen ja/nee of getal; een beslistabel of conditie herkent die waarde dan niet. Schrijf: ${m.goed}.`);
  }

  const kolommenVan = (ref) => { const past = zoekBeslissing(ref, tabellen); return past.length === 1 ? past[0].kolommen : []; };
  const gemeld = new Set();
  for (const d of diagrammen) {
    const op = new Set((d.nodes || []).map((n) => n.elementId));
    const proces = Object.values(elementen).filter((e) => e && (e.source ? op.has(e.source) && op.has(e.target) : op.has(e.id)));
    for (const f of conditieFouten(proces, kolommenVan)) {
      if (gemeld.has(f.id)) continue;
      const flow = elementen[f.id];
      const naam = f.naam || `${elementen[flow.source]?.naam || flow.source} → ${elementen[flow.target]?.naam || flow.target}`;
      if (anders(flow, "conditie")) nietGezet.push({ id: f.id, sleutel: "conditie", melding: `${naam}: conditie \`${f.conditie}\` niet gezet: ${f.melding}.` });
      // Stond de conditie er al, dan alleen melden als dit plan er iets aan raakt.
      else if (f.taken.some((t) => anders(elementen[t], "resultaat") || anders(elementen[t], "beslissing"))) letOp.push(`${naam}: de conditie \`${f.conditie}\` klopt niet meer: ${f.melding}.`);
      else continue;
      gemeld.add(f.id);
    }
  }
  return { letOp, nietGezet };
}
