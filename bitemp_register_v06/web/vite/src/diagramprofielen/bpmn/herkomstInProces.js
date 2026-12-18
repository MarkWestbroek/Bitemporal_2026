// @ts-check
/**
 * herkomstInProces — klopt een proces met de herkomst van de gegevens die zijn beslistabellen
 * lezen (18-12-2026; diagramprofielen/dmn-drd/herkomst.js)? Drie dingen:
 *
 *  1. **Register.** Een feit uit een register is een procesvariabele; een taak met de actie
 *     "registergegevens ophalen" voor dat register zet haar, vóór de beslissing. Zonder die taak
 *     stopt het proces op de beslistaak (de variabele bestaat niet).
 *  2. **Verdringing.** Een opgave of oordeel leest de beslistaak uit het dossier. Een
 *     procesvariabele met dezelfde naam doet dan niets: de dossierwaarde gaat voor.
 *  3. **Oordeel.** Een oordeel ontstaat in een werkstap: een gebruikerstaak vóór de beslissing
 *     met een formulier waar het veld op staat.
 *
 * Gebruikt door de export (bpmnArtefact.js) en door het plan van de ✨ assistent en de MCP
 * (studio/assistent/procesControle.js). Puur en store-loos.
 */
import { zetLijst } from "../../transformatie/bpmnXmlSchrijver.js";

export const ACTIE_REGISTER = "registerOphalen";

/** De ids van alles wat in het proces vóór `id` kan komen (terug langs de sequence flows). */
export function voorgangers(elementen, id) {
  const naar = new Map();
  for (const e of elementen) if (e?.source && e.target) naar.set(e.target, [...(naar.get(e.target) || []), e.source]);
  const uit = new Set();
  const rij = [id];
  while (rij.length) for (const v of naar.get(rij.pop()) || []) if (!uit.has(v)) { uit.add(v); rij.push(v); }
  return uit;
}

/**
 * @typedef {{naam: string, label?: string, herkomst?: string, register?: string, uuid?: string, veldNaam?: string}} Gelezen
 *   één gegeven dat een beslistaak leest: `naam` is de procesvariabele
 */

/**
 * @param {any[]} elementen - de elementen en sequence flows van één proces
 * @param {(taak: any) => Gelezen[]} gelezenDoor - wat de beslistabel van een taak leest
 * @param {{formulierVelden?: (formulier: string) => Set<string>|null}} [opties] - formulierVelden: de
 *   velden (uuid en naam) op een formulier, of null als het formulier hier niet te zien is
 * @returns {{id: string, soort: "register"|"register-later"|"verdrongen"|"oordeel", melding: string}[]}
 */
export function herkomstFouten(elementen, gelezenDoor, { formulierVelden } = {}) {
  const uit = [];
  const taken = elementen.filter((e) => e?.elementType === "taak");
  const ophaal = taken.filter((t) => t.data?.actie === ACTIE_REGISTER);
  const gezet = new Map();
  for (const t of taken) for (const { naam } of zetLijst(t.data?.zetVariabelen)) gezet.set(naam, t);
  for (const taak of taken.filter((t) => t.data?.beslissing)) {
    const gelezen = gelezenDoor(taak);
    if (!gelezen.length) continue;
    const voor = voorgangers(elementen, taak.id);
    const wie = taak.naam || taak.id;
    for (const g of gelezen) {
      const noem = g.label && g.label !== g.naam ? `"${g.label}" (${g.naam})` : `"${g.naam}"`;
      if (g.herkomst === "register") {
        if (!g.register) continue; // onvolledig: dat meldt het invoergegeven zelf
        const halers = ophaal.filter((t) => String(t.data?.register || "").trim() === g.register);
        if (halers.some((t) => voor.has(t.id))) continue;
        if (halers.length) uit.push({ id: taak.id, soort: "register-later", melding: `${wie} leest ${noem} uit register ${g.register}, maar de taak die het ophaalt (${halers.map((t) => t.naam || t.id).join(", ")}) komt niet vóór deze beslissing` });
        else uit.push({ id: taak.id, soort: "register", melding: `${wie} leest ${noem} uit register ${g.register}, maar geen taak in dit proces haalt het op (een servicetaak met actie ${ACTIE_REGISTER} en register ${g.register}, vóór de beslissing). Komt de variabele ook niet uit een eerder proces, dan stopt het proces hier` });
        continue;
      }
      const zetter = gezet.get(g.naam);
      if (zetter) uit.push({ id: taak.id, soort: "verdrongen", melding: `${wie} leest ${noem} uit het dossier; de procesvariabele ${g.naam} die "${zetter.naam || zetter.id}" zet heeft daar geen effect` });
      if (g.herkomst === "oordeel") {
        const stappen = taken.filter((t) => voor.has(t.id) && t.data?.taakSoort === "user" && t.data?.formulier);
        const velden = stappen.map((t) => (formulierVelden ? formulierVelden(t.data.formulier) : null));
        const staatErop = velden.some((v) => v && ((g.uuid && v.has(g.uuid)) || (g.veldNaam && v.has(g.veldNaam))));
        // Een formulier dat hier niet te zien is (alleen in de e-dienst) kan het veld hebben.
        if (!stappen.length || (!staatErop && velden.every(Boolean))) uit.push({ id: taak.id, soort: "oordeel", melding: `${wie} leest het oordeel ${noem}, maar geen werkstap vóór deze beslissing legt het vast (een gebruikerstaak met een formulier waar dat veld op staat)` });
      }
    }
  }
  return uit;
}
