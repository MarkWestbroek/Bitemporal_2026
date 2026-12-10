// @ts-check
/**
 * hernoemBotsendeIds — maak een importmodel "ernaast" plaatsbaar: element- en
 * diagram-ids die al in de store bestaan krijgen een nieuw id, en alle
 * verwijzingen (connector source/target, diagram-nodes, verborgen connectoren,
 * connectorvoorkomens, de gastheer van een rand-element in `data.randVan`, en
 * verwijzingen naar een diagram in `data.*DiagramId`) gaan mee. Daarna kan `importeerModel` het model in
 * één undo-stap toevoegen zonder "id bestaat al"-fouten.
 *
 * Pure functie (geen store): testbaar in node.
 *
 * @param {{elements: Record<string, any>, diagrams: Record<string, any>}} model
 * @param {{elements?: Record<string, any>, diagrams?: Record<string, any>}} state
 * @param {string} [stempel] - uniek voorvoegsel voor hernoemde ids (default: tijd)
 * @returns {{elements: Record<string, any>, diagrams: Record<string, any>, hernoemd: number, eersteDiagramId: string|null}}
 */
export function hernoemBotsendeIds(model, state, stempel = String(Date.now())) {
  const bestaandeEl = state?.elements || {};
  const bestaandeDi = state?.diagrams || {};
  const nieuwId = (oud) => `imp${stempel}_${oud}`;

  const elMap = new Map();
  for (const oud of Object.keys(model.elements || {})) {
    elMap.set(oud, bestaandeEl[oud] ? nieuwId(oud) : oud);
  }
  const her = (x) => (x == null ? x : elMap.get(x) ?? x);
  const diMap = new Map(Object.keys(model.diagrams || {}).map((oud) => [oud, bestaandeDi[oud] ? nieuwId(oud) : oud]));
  /**
   * Verwijzingen in de vrije gegevens van een element: de gastheer van een rand-element (een
   * pootje op zijn onderdeel, 10-12: zonder dit raakte het pootje los en stond het linksboven),
   * en een diagram waar het element naar wijst (`gedragDiagramId`, `diagramId`).
   */
  const herData = (data) => {
    if (!data || typeof data !== "object") return data;
    let uit = data;
    if (typeof data.randVan === "string" && her(data.randVan) !== data.randVan) uit = { ...uit, randVan: her(data.randVan) };
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === "string" && /diagramId$/i.test(k) && diMap.has(v) && diMap.get(v) !== v) uit = { ...uit, [k]: diMap.get(v) };
    }
    return uit;
  };

  /** @type {Record<string, any>} */
  const elements = {};
  for (const [oud, el] of Object.entries(model.elements || {})) {
    const id = her(oud);
    elements[id] = {
      ...el,
      id,
      ...(el.source ? { source: her(el.source) } : {}),
      ...(el.target ? { target: her(el.target) } : {}),
      ...(el.data ? { data: herData(el.data) } : {}),
    };
  }

  /** @type {Record<string, any>} */
  const diagrams = {};
  let eersteDiagramId = null;
  for (const [oud, d] of Object.entries(model.diagrams || {})) {
    const id = /** @type {string} */ (diMap.get(oud));
    if (!eersteDiagramId) eersteDiagramId = id;
    // Een voorkomen heet naar zijn element: zonder `nodeId` is het het element-id zelf, met
    // `nodeId` begint het ermee (`<element>__voorkomen_…`, `<net>@blad…`). De naam gaat mee, en
    // de paren die ernaar verwijzen ook.
    const nodeMap = new Map();
    for (const n of d.nodes || []) {
      const nieuwEl = her(n.elementId);
      if (n.nodeId && nieuwEl !== n.elementId && String(n.nodeId).startsWith(n.elementId)) nodeMap.set(n.nodeId, nieuwEl + String(n.nodeId).slice(n.elementId.length));
    }
    const herNode = (x) => (x == null ? x : nodeMap.get(x) ?? her(x));
    const voorkomens = d.connectorVoorkomens
      ? Object.fromEntries(Object.entries(d.connectorVoorkomens).map(([cid, v]) => [her(cid), v && typeof v === "object" ? { ...v, ...(v.bronNodeId ? { bronNodeId: herNode(v.bronNodeId) } : {}), ...(v.doelNodeId ? { doelNodeId: herNode(v.doelNodeId) } : {}) } : v]))
      : undefined;
    diagrams[id] = {
      ...d,
      id,
      nodes: (d.nodes || []).map((n) => ({ ...n, elementId: her(n.elementId), ...(n.nodeId ? { nodeId: herNode(n.nodeId) } : {}) })),
      edges: (d.edges || []).map((e) => ({ ...e, source: her(e.source), target: her(e.target) })),
      ...(d.verborgenConnectoren ? { verborgenConnectoren: d.verborgenConnectoren.map(her) } : {}),
      ...(voorkomens ? { connectorVoorkomens: voorkomens } : {}),
      ...(d.lijnen ? { lijnen: Object.fromEntries(Object.entries(d.lijnen).map(([cid, l]) => [her(cid), l])) } : {}),
      ...(d.gedaanteOverrides ? { gedaanteOverrides: Object.fromEntries(Object.entries(d.gedaanteOverrides).map(([cid, v]) => [her(cid), v])) } : {}),
      ...(d.lijnen ? { lijnen: Object.fromEntries(Object.entries(d.lijnen).map(([cid, l]) => [her(cid), l])) } : {}),
      ...(d.gedaanteOverrides ? { gedaanteOverrides: Object.fromEntries(Object.entries(d.gedaanteOverrides).map(([cid, v]) => [her(cid), v])) } : {}),
    };
  }

  const hernoemd =
    [...elMap.entries()].filter(([a, b]) => a !== b).length +
    Object.keys(model.diagrams || {}).filter((oud) => bestaandeDi[oud]).length;
  return { elements, diagrams, hernoemd, eersteDiagramId };
}
