// @ts-check
/**
 * procesControle — een BPMN-proces na een plan van de ✨ assistent of de MCP nakijken op het gebruik
 * van beslistabellen (17-12-2026) en op de vaste procesvariabelen van een taak (18-12-2026). De regels zelf staan in
 * diagramprofielen/bpmn/beslissingInProces.js; de export gebruikt dezelfde.
 *
 * Puur en store-loos.
 */
import { zetMeldingen } from "../../diagramprofielen/bpmn/zetVariabelen.js";
import { herkomstFouten } from "../../diagramprofielen/bpmn/herkomstInProces.js";
import { herkomstMeldingen, invoergegevensVan } from "../../diagramprofielen/dmn-drd/herkomst.js";
import { conditieFouten, uitkomstkolommen, zoekBeslissing } from "../../diagramprofielen/bpmn/beslissingInProces.js";
import { celNaarJuel, isJuel } from "../../transformatie/celOmzetting.js";
import { timerFout } from "../../transformatie/bpmnTimer.js";

/**
 * @param {Object} p
 * @param {Record<string, any>} p.oud         - de elementen van de taal vóór het plan
 * @param {Record<string, any>} p.elementen   - dezelfde taal na het plan
 * @param {any[]} p.diagrammen                - de diagrammen na het plan; één diagram is één proces
 * @param {any[]} p.beslissingen              - de beslissingen (DMN) van het hele project na het plan
 * @param {Record<string, any>[]} [p.dmn]     - per DMN-taal de elementen na het plan (voor de herkomst van de invoer)
 * @param {Record<string, any>[]} [p.formulieren] - per formuliertaal de elementen na het plan
 * @returns {{letOp: string[], nietGezet: {id: string, sleutel: string, melding: string}[]}} nietGezet:
 *   eigenschappen uit dit plan die fout zijn (een conditie, of zetVariabelen in een vorm die niet te lezen is)
 */
export function controleerProces({ oud, elementen, diagrammen, beslissingen, dmn = [], formulieren = [] }) {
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
  // Een conditie die de export niet naar de engine kan omzetten (18-12): niet zetten, met de reden.
  // Alleen wat dit plan zet of wijzigt; wat al met ${ begint is nog JUEL en gaat ongewijzigd door.
  for (const e of Object.values(elementen)) {
    const conditie = e?.source ? String(e.data?.conditie || "").trim() : "";
    if (!conditie || gemeld.has(e.id) || !anders(e, "conditie") || isJuel(conditie)) continue;
    const om = celNaarJuel(conditie);
    if (!om.fout) continue;
    const naam = e.naam || `${elementen[e.source]?.naam || e.source} → ${elementen[e.target]?.naam || e.target}`;
    nietGezet.push({ id: e.id, sleutel: "conditie", melding: `${naam}: conditie \`${conditie}\` niet gezet: ${om.fout}.` });
    gemeld.add(e.id);
  }

  // Wat een proces nog mist om te kunnen lopen (18-12): een melding, geen weigering, want in een
  // schets mag het ontbreken. Alleen bij wat dit plan maakt of wijzigt.
  const geraakt = (e) => JSON.stringify(e) !== JSON.stringify(oud[e.id] ?? null);
  for (const e of Object.values(elementen)) {
    if (!e || e.source || !geraakt(e)) continue;
    const wie = e.naam || e.id;
    if (e.elementType === "taak" && e.data?.taakSoort === "user" && !String(e.data?.formulier || "").trim()) {
      letOp.push(`${wie}: een gebruikerstaak zonder formulier. De behandelaar krijgt dan niets om in te vullen; noem het formulier in de eigenschap formulier.`);
    }
    if (e.data?.soort === "timer") {
      // Zonder waarde is de timer een schets; met een waarde die niet bij de soort past weigert de engine hem ook.
      if (!String(e.data?.timer ?? "").trim()) letOp.push(`${wie}: een timer zonder duur of tijdstip. De export schrijft een lege timer en een engine weigert die; vul de eigenschap timer in (bv. P6W), anders is het wachten alleen een schets.`);
      else {
        const fout = timerFout(e.data?.timerSoort, e.data?.timer);
        if (fout) letOp.push(`${wie}: de timer klopt niet: ${fout}.`);
      }
    }
  }

  // Herkomst van wat een beslistabel leest (18-12): alleen voor een proces dat dit plan raakt.
  const gelezenDoor = (taak) => {
    const past = zoekBeslissing(taak.data.beslissing, tabellen);
    const model = past.length === 1 ? dmn.find((m) => m[past[0].elementId]) : null;
    return model ? invoergegevensVan(model, past[0].elementId).map((g) => ({ naam: g.variabele, label: g.naam, herkomst: g.herkomst, register: g.register, uuid: g.gegeven?.uuid, veldNaam: g.gegeven?.veldNaam })) : [];
  };
  for (const d of diagrammen) {
    const op = new Set((d.nodes || []).map((n) => n.elementId));
    const proces = Object.values(elementen).filter((e) => e && (e.source ? op.has(e.source) && op.has(e.target) : op.has(e.id)));
    if (!proces.some((e) => JSON.stringify(e) !== JSON.stringify(oud[e.id] ?? null))) continue;
    for (const f of herkomstFouten(proces, gelezenDoor, { formulierVelden: (code) => formulierVelden(formulieren, code) })) {
      if (!letOp.includes(`${f.melding}.`)) letOp.push(`${f.melding}.`);
    }
  }
  return { letOp, nietGezet };
}

/**
 * De velden op een formulier (uuid, sleutel en veldnaam), met die van zijn stappen en groepen.
 * Null als het formulier niet in het project staat (dan is het alleen in de e-dienst te zien).
 * @param {Record<string, any>[]} formulieren
 * @param {string} code - `formulier` op de taak: id, code of naam van het formulier
 */
export function formulierVelden(formulieren, code) {
  const t = String(code || "").trim().toLowerCase();
  for (const els of formulieren) {
    const f = Object.values(els).find((e) => e?.elementType === "formulier" && [e.id, e.data?.code, e.naam].some((x) => String(x || "").trim().toLowerCase() === t));
    if (!f) continue;
    const uit = new Set();
    const gezien = new Set();
    const loop = (id) => {
      if (gezien.has(id)) return;
      gezien.add(id);
      for (const c of els[id]?.compartimenten || []) for (const v of c.velden || []) for (const x of [v.data?.uuid, v.data?.key, String(v.data?.veld || "").split(".").pop()]) if (x) uit.add(x);
      for (const c of Object.values(els)) if (c?.elementType === "bevat" && c.source === id) loop(c.target);
    };
    loop(f.id);
    return uit;
  }
  return null;
}

/**
 * De herkomst van de invoergegevens in een DMN-taal na een plan: alleen wat het plan maakt of raakt.
 * @param {{oud: Record<string, any>, elementen: Record<string, any>}} p
 * @returns {string[]}
 */
export function controleerHerkomst({ oud, elementen }) {
  const uit = [];
  for (const e of Object.values(elementen)) {
    if (e?.elementType !== "inputData") continue;
    const was = oud[e.id];
    if (was && ["herkomst", "register", "gegeven", "zoeksleutel"].every((k) => JSON.stringify(e.data?.[k] ?? null) === JSON.stringify(was.data?.[k] ?? null))) continue;
    for (const m of herkomstMeldingen(e, { leegMelden: true })) uit.push(`Invoergegeven "${e.naam || e.id}" ${m}.`);
  }
  return uit;
}
