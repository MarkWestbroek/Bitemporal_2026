// project.mjs — het Omnium-project opbouwen in het geheugen, langs dezelfde weg als de MCP-tool
// model_wijzigen (tools/omnium-mcp/model.mjs): een plan, getoetst tegen de modeltalen, wordt
// projectsync-operaties. Zelfde patroon als docs/demo-project/bouw.mjs.
import crypto from "node:crypto";
import { wijzigModel, wijzigingTekst, leesProject } from "../../omnium-mcp/model.mjs";

/** Boven dit aantal blokken is een diagram voor een mens niet meer te lezen. Dan moet het iets
 *  anders worden: opsplitsen met een vaste regel, of op de lijst voor revisie door de AI. */
export const MAX_LEESBAAR = 30;

/** Vaste project-id uit de herkomst van de repo: dezelfde repo geeft hetzelfde project. */
export function projectId(herkomst) {
  const h = crypto.createHash("sha1").update(`repo-modeller:${herkomst}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function maakProject(id, naam) {
  const inhoud = { formaat: "studio-project", versie: 3, project: { id, naam }, structuur: { mappen: {}, plaatsing: {}, plaatsingVolgorde: [] }, kruisverbanden: [], profielen: {} };
  const ops = [];
  const meta = { id, naam, recht: "beheren" };
  const api = {
    async get(pad) {
      if (pad === "/api/studio/projecten") return [meta];
      if (pad.includes("/ops?")) {
        const vanaf = Number(/vanaf=(\d+)/.exec(pad)?.[1] || 0);
        return { ops: ops.filter((o) => o.volgnummer > vanaf), laatste: ops.length, meer: false };
      }
      return { ...meta, inhoud, tot_volgnummer: 0 };
    },
    async post(pad, body) {
      if (!pad.endsWith("/ops")) throw new Error(`geheugen-api: onbekende route ${pad}`);
      for (const o of body.ops || []) ops.push({ ...o, volgnummer: ops.length + 1 });
      return { laatste: ops.length };
    },
  };
  const weggelaten = [];
  return {
    id, naam, weggelaten,
    lees: () => leesProject(api, id),
    /** Operaties die een plan niet kan uitdrukken (kleur, beschrijving, een heel model van een adapter). */
    voegOpsToe: (nieuw) => api.post(`/api/studio/projecten/${id}/ops`, { clientId: "repo-modeller", ops: nieuw }),
    /** Mappen op het hoogste niveau, met vaste id's. */
    async maakMappen(namen) {
      await this.voegOpsToe(namen.map((n) => ({ store: "structuur", op: "nieuweMap", args: [n, null, `map_${n.split(" ")[0]}`] })));
    },
    /** Voert een plan uit. Wat de toets weglaat, wordt bewaard voor het rapport. */
    async plan(map, plan) {
      const uit = await wijzigModel(api, { project: id, map, plan, toepassen: true });
      const tekst = wijzigingTekst(uit, true);
      const i = tekst.search(/Weggelaten|NIET GEDAAN/);
      if (i >= 0) weggelaten.push(tekst.slice(i));
      return tekst;
    },
    /** Zet gegevens (bv. de beschrijving met de herkomst) op elementen, gezocht op naam en type. */
    async zetGegevens(profiel, lijst) {
      const proj = await this.lees();
      const alle = Object.values(proj.profielen[profiel]?.elements || {});
      const zet = {};
      for (const { naam, type, data } of lijst) {
        const e = alle.find((x) => x.naam === naam && x.elementType === type);
        if (e) zet[e.id] = { ...e, data: { ...e.data, ...data } };
      }
      if (Object.keys(zet).length) await this.voegOpsToe([{ store: `model:${profiel}`, op: "patchElementen", args: [{ zet, wis: [] }] }]);
    },
    /** Zet plaats en maat van knopen op een diagram (een plan kent geen maten). */
    async zetMaten(profiel, diagramNaam, lijst) {
      const proj = await this.lees();
      const m = proj.profielen[profiel];
      const dia = Object.values(m?.diagrams || {}).find((d) => d.naam === diagramNaam);
      if (!dia) return;
      const perId = new Map(lijst.map((l) => [Object.values(m.elements).find((e) => e.naam === l.naam && e.elementType === l.type)?.id, l]));
      const nodes = dia.nodes.map((n) => {
        const l = perId.get(n.elementId);
        return l ? { ...n, position: { x: l.x, y: l.y }, size: { width: l.w, height: l.h } } : n;
      });
      await this.voegOpsToe([{ store: `model:${profiel}`, op: "patchDiagrammen", args: [{ zet: { [dia.id]: { ...dia, nodes } }, wis: [] }] }]);
    },
    /** Een tweede diagram met dezelfde elementen: een kopie van `vanNaam`, in dezelfde map. Bestaat het al, dan gebeurt er niets. */
    async kopieerDiagram(profiel, vanNaam, naarNaam) {
      const proj = await this.lees();
      const m = proj.profielen[profiel], alle = Object.values(m?.diagrams || {});
      const dia = alle.find((d) => d.naam === vanNaam);
      if (!dia || alle.some((d) => d.naam === naarNaam)) return null;
      const nieuwId = `${dia.id}_2`.slice(0, 80);
      const sleutel = Object.keys(proj.plaatsing || {}).find((k) => k.endsWith(`::${dia.id}`));
      await this.voegOpsToe([
        { store: `model:${profiel}`, op: "patchDiagrammen", args: [{ zet: { [nieuwId]: { ...structuredClone(dia), id: nieuwId, naam: naarNaam, lijnen: {} } }, wis: [] }] },
        ...(sleutel ? [{ store: "structuur", op: "patchStructuur", args: [{ zetPlaatsing: { [sleutel.replace(dia.id, nieuwId)]: proj.plaatsing[sleutel] } }] }] : []),
      ]);
      return nieuwId;
    },
    /** Zet lijndata (vorm, knikpunten) op relaties van een diagram. `kies(elementen)` geeft { relatie-id: lijndata }. */
    async zetLijnen(profiel, diagramNaam, kies) {
      const proj = await this.lees();
      const m = proj.profielen[profiel];
      const dia = Object.values(m?.diagrams || {}).find((d) => d.naam === diagramNaam);
      if (!dia) return 0;
      const lijnen = kies(m.elements) || {};
      if (!Object.keys(lijnen).length) return 0;
      await this.voegOpsToe([{ store: `model:${profiel}`, op: "patchDiagrammen", args: [{ zet: { [dia.id]: { ...dia, lijnen: { ...(dia.lijnen || {}), ...lijnen } } }, wis: [] }] }]);
      return Object.keys(lijnen).length;
    },
    /** Het id van een element, gezocht op naam en type. */
    async idVan(profiel, naam, type) {
      const proj = await this.lees();
      return Object.values(proj.profielen[profiel]?.elements || {}).find((e) => e.naam === naam && e.elementType === type)?.id || null;
    },
    /** Relaties die de plantoets niet aanneemt maar de taal wel kent (een associatie van een klasse naar zichzelf). */
    async voegRelatiesToe(profiel, lijst) {
      const zet = {};
      for (const r of lijst) {
        const bron = await this.idVan(profiel, r.bron.naam, r.bron.type), doel = await this.idVan(profiel, r.doel.naam, r.doel.type);
        if (!bron || !doel) continue;
        const id = `rm_${r.type}_${bron}_${r.sleutel}`;
        zet[id] = { id, naam: r.naam || "", elementType: r.type, source: bron, target: doel, compartimenten: [], data: r.data || {} };
      }
      if (Object.keys(zet).length) await this.voegOpsToe([{ store: `model:${profiel}`, op: "patchElementen", args: [{ zet, wis: [] }] }]);
      return Object.keys(zet).length;
    },
    /** Zet de beschrijving op relaties, gezocht op type en de namen van bron en doel (klassen).
     *  Meerdere relaties tussen hetzelfde paar krijgen de teksten in volgorde. */
    async zetRelatieTeksten(profiel, lijst) {
      const proj = await this.lees();
      const alle = Object.values(proj.profielen[profiel]?.elements || {});
      const naamVan = (id) => proj.profielen[profiel].elements[id]?.naam;
      const zet = {};
      for (const t of lijst) {
        // Puur-uml 3.0.0: aggregatie en compositie zijn een associatie met de eigenschap `aggregatie`.
        const ruit = { aggregatie: "gedeeld", compositie: "samengesteld" };
        const zelfdeSoort = (x) => (ruit[t.type] ? x.elementType === "associatie" && x.data?.aggregatie === ruit[t.type] : x.elementType === t.type && !(t.type === "associatie" && x.data?.aggregatie));
        const e = alle.find((x) => zelfdeSoort(x) && naamVan(x.source) === t.bron && naamVan(x.target) === t.doel && !zet[x.id]);
        if (e) zet[e.id] = { ...e, ...(t.naam ? { naam: t.naam } : {}), data: { ...e.data, beschrijving: t.tekst } };
      }
      if (Object.keys(zet).length) await this.voegOpsToe([{ store: `model:${profiel}`, op: "patchElementen", args: [{ zet, wis: [] }] }]);
      return Object.keys(zet).length;
    },
    /** Kruisverbanden tussen talen (koppelingen-matrix). `van`/`naar`: {profiel, id} of {profiel, naam, type}. */
    async voegVerbandenToe(lijst) {
      const links = [];
      for (const v of lijst) {
        const a = v.van.id || (await this.idVan(v.van.profiel, v.van.naam, v.van.type)), b = v.naar.id || (await this.idVan(v.naar.profiel, v.naar.naam, v.naar.type));
        const proj = await this.lees();
        if (!a || !b || !proj.profielen[v.van.profiel]?.elements[a] || !proj.profielen[v.naar.profiel]?.elements[b]) continue;
        links.push({ id: `${v.van.profiel}::${a}##${v.naar.profiel}::${b}`, rij: { elementId: a, profielId: v.van.profiel }, kolom: { elementId: b, profielId: v.naar.profiel }, soort: v.soort, omgekeerd: false });
      }
      if (links.length) await this.voegOpsToe([{ store: "kruis", op: "patchLinks", args: [{ zet: links, wis: [] }] }]);
      return links.length;
    },
    /** Het werkbestand (studio-project v3), zoals de Studio het importeert. */
    async werkbestand() {
      const proj = await this.lees();
      const profielen = {};
      for (const [pid, m] of Object.entries(proj.profielen)) {
        if (!Object.keys(m.elements).length && !Object.keys(m.diagrams).length) continue;
        profielen[pid] = { diagramTypeId: pid, elements: m.elements, diagrams: m.diagrams, actiefDiagramId: Object.keys(m.diagrams)[0] || null, meta: null };
      }
      return { formaat: "studio-project", versie: 3, project: { id, naam }, structuur: { mappen: proj.mappen, plaatsing: proj.plaatsing, plaatsingVolgorde: Object.keys(proj.plaatsing) }, kruisverbanden: proj.links || [], profielen };
    },
  };
}
