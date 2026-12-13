/**
 * modelTree.js — pure helpers die de platte types-lijst van /api/schema/model/code
 * omzetten naar een hiërarchie Domein → Entiteit → GE/Relatie → Veld, plus de
 * FieldRef-structuur die de ModelPicker naar buiten emit.
 *
 * Een FieldRef is de verwijzing naar één veld in het canoniek model (zie
 * bitemp_register_v06/docs/ontwerpgedachten/process-engine-v01/driehoek-proces-regels-data.md):
 *
 *   {
 *     typenaam,        // type dat het veld bezit (bv. "NP_Naam_Data")
 *     veldnaam,        // JSON-veldnaam (bv. "achternaam")
 *     veldpad,         // "Entiteit.rol.veldnaam" voor lineage/leesbaarheid
 *     entiteit,        // bovenliggende entiteit-typenaam (bv. "NatuurlijkPersoon")
 *     datatype,        // custom datatype (bv. "BSN") of ""
 *     type,            // OAS-type (string|integer|...)
 *     format,          // OAS-format (date|email|...)
 *     enum,            // toegestane waarden of []
 *     afgeleid,        // true bij afgeleid veld
 *     tDimensie,       // "formeel" | "materieel"
 *   }
 */

/** Rolprefix van de weg terug over een relatie; gelijk aan GraphQL en modelpad (Go). */
export const OMGEKEERD_PREFIX = "gerelateerde_";

export function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function normDomein(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  return raw || "(zonder domein)";
}

/** Bouw een FieldRef uit een veld-DTO. */
export function maakFieldRef({ veld, ownerTypenaam, entiteitTypenaam, rol, afgeleid, tDimensie, momentvoorkomen }) {
  const veldnaam = veld?.naam || "";
  const padDelen = [entiteitTypenaam || ownerTypenaam, rol, veldnaam].filter(Boolean);
  return {
    typenaam: ownerTypenaam,
    veldnaam,
    veldpad: padDelen.join("."),
    // Pad naar het bovenliggende GE/relatie (entiteit.rol) — het "adres" van de lijst
    // waartoe dit veld hoort; nodig om meervoudige velden in een lijst te wrappen.
    gepad: [entiteitTypenaam || ownerTypenaam, rol].filter(Boolean).join("."),
    entiteit: entiteitTypenaam || ownerTypenaam,
    datatype: veld?.datatype || "",
    type: veld?.type || "",
    format: veld?.format || "",
    enum: safeArray(veld?.enum),
    ref: veld?.ref || "",
    afgeleid: Boolean(afgeleid),
    tDimensie: tDimensie || "formeel",
    momentvoorkomen: momentvoorkomen || "",
    // Binding binnen het model (besluit Mark 31-10): de uuid van het modelveld. Het naampad
    // hierboven is de leesbare kopie; verversFieldRef zet het na een hernoeming bij.
    ...(veld?.uuid ? { uuid: veld.uuid } : {}),
  };
}

/** Naamdelen van een FieldRef die uit het model volgen (de rest — dimensie, keuzes — blijft). */
const NAAMDELEN = ["typenaam", "veldnaam", "veldpad", "gepad", "entiteit", "datatype", "type", "format", "enum", "ref", "momentvoorkomen"];

/**
 * Index uuid → actuele FieldRef, uit dezelfde boom als de picker (incl. doorkijk 0).
 * @param {Array} types  platte types (API of pickerTypesUitV3)
 * @returns {Map<string, any>}
 */
export function fieldRefsOpUuid(types) {
  const uit = new Map();
  const loop = (knopen) => {
    for (const k of safeArray(knopen)) if (k?.ref?.uuid && !uit.has(k.ref.uuid)) uit.set(k.ref.uuid, k.ref);
  };
  for (const d of bouwModelTree(types, { includeTechnisch: false })) {
    for (const ent of d.entiteiten) {
      loop(ent.velden);
      for (const ge of ent.kinderen) loop(ge.velden);
    }
  }
  return uit;
}

/**
 * Ververs het naampad van een FieldRef vanuit zijn uuid (na laden of een hernoeming).
 * Zonder uuid, of als het veld niet (meer) in het model staat: dezelfde ref terug.
 * @param {any} ref
 * @param {Map<string, any>} index  uit fieldRefsOpUuid
 * @returns {any} de ref zelf als er niets verandert, anders een nieuwe
 */
export function verversFieldRef(ref, index) {
  const actueel = ref?.uuid ? index.get(ref.uuid) : null;
  if (!actueel) return ref;
  let anders = false;
  const uit = { ...ref };
  for (const k of NAAMDELEN) {
    if (!(k in actueel)) continue;
    if (JSON.stringify(ref[k]) !== JSON.stringify(actueel[k])) {
      uit[k] = actueel[k];
      anders = true;
    }
  }
  return anders ? uit : ref;
}

/** Stabiele sleutel voor een FieldRef (voor selectie-vergelijking). */
export function fieldRefKey(ref) {
  if (!ref) return "";
  return `${ref.typenaam}::${ref.veldnaam}`;
}

/**
 * bouwModelTree — zet de platte types om naar een geneste boom.
 *
 * @param {Array} types          platte types van /api/schema/model/code
 * @param {object} opties
 * @param {boolean} opties.includeAfgeleid  neem afgeleide velden mee (default true)
 * @param {string} opties.tDimensie         "formeel" | "materieel" voor emitted refs
 * @param {number} opties.relatieDiepte     doorkijk: hoeveel relatie-hops naar
 *   andere entiteiten meegenomen worden (default 0 = alleen de eigen GE's en
 *   relaties, het historische gedrag). Zie "Doorkijk over relaties" hieronder.
 * @param {boolean} opties.omgekeerdeRelaties  neem ook de weg terug mee: onder de doel-entiteit
 *   van een relatie komen de gegevens van de bron-entiteit, met de rol
 *   `gerelateerde_<padnaam van de bron>` (default false). Zie "De weg terug" hieronder.
 * @returns {Array} domeinen: [{ naam, entiteiten: [{ type, velden, kinderen }] }]
 */
/**
 * Is dit een technisch/plumbing veld (gegenereerde id's)? Deze staan niet in het
 * getekende model (wél in de metaregistry) en zijn standaard verborgen in de picker.
 */
export function isTechnischVeldnaam(naam) {
  const n = String(naam || "").toLowerCase();
  return n === "id" || n === "rel_id" || n === "versie" || n.endsWith("_id");
}

export function bouwModelTree(
  types,
  { includeAfgeleid = true, includeTechnisch = false, tDimensie = "formeel", hiddenDomains = [], relatieDiepte = 0, omgekeerdeRelaties = false } = {}
) {
  const verborgen = new Set(safeArray(hiddenDomains).map(normDomein));
  const lijst = safeArray(types);
  const byTypenaam = new Map();
  lijst.forEach((t) => {
    if (t?.typenaam) byTypenaam.set(t.typenaam, t);
  });

  // Velden + afgeleide velden van één type → FieldRef-knopen.
  const veldKnopenVan = (type, { entiteitTypenaam, rol, momentvoorkomen }) => {
    const knopen = [];
    safeArray(type?.velden).forEach((veld) => {
      if (!includeTechnisch && isTechnischVeldnaam(veld?.naam)) return; // plumbing standaard verbergen
      knopen.push({
        kind: "veld",
        ref: maakFieldRef({ veld, ownerTypenaam: type.typenaam, entiteitTypenaam, rol, afgeleid: false, tDimensie, momentvoorkomen }),
      });
    });
    if (includeAfgeleid) {
      safeArray(type?.afgeleideVelden).forEach((av) => {
        knopen.push({
          kind: "veld",
          ref: maakFieldRef({
            veld: { naam: av.naam, type: av.goType, description: av.description },
            ownerTypenaam: type.typenaam,
            entiteitTypenaam,
            rol,
            afgeleid: true,
            tDimensie,
            momentvoorkomen,
          }),
          afleidingsregel: av.afleidingsregel || "",
          afleidingsregelTaal: av.afleidingsregelTaal || "",
        });
      });
    }
    return knopen;
  };

  // Doorkijk over relaties.
  //
  // Een relatie (bv. NatuurlijkPersoon──Woonlocatie──▶Locatie) wijst naar een
  // *andere* entiteit. Standaard stopt de boom daar: je ziet alleen de eigen
  // velden van de relatie. Met `relatieDiepte > 0` lopen we door naar de
  // doel-entiteit en hangen we diens GE's/relaties als extra takken onder
  // dezelfde entiteit, met een samengesteld rolpad. Zo wordt
  // "de wijk van de woonlocatie van een natuurlijk persoon" één veld:
  //
  //   NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk
  //
  // Dat is precies wat Toegangsspraak nodig heeft: de keten-verkorting in
  // toegangsspraak/metamodel.js mag tussenstappen overslaan zolang het
  // eenduidig blijft. Alleen de GE's/relaties van de doel-entiteit gaan mee,
  // niet haar eigen (collectie- en id-)velden; die zeggen buiten hun eigen
  // entiteit weinig. `bezocht` houdt de al bezochte entiteiten op dit pad bij,
  // zodat cycli (A→B→A) niet oneindig doorlopen.
  const bouwKinderen = (entType, ownerTypenaam, rolPrefix, diepte, bezocht) => {
    const kinderen = [];
    safeArray(entType?.onderliggende).forEach((child) => {
      const childType = byTypenaam.get(child.doeltype);
      if (!childType) return;
      const eigenRol = child.jsonRolnaam || child.rolnaam || child.doeltype;
      const rol = rolPrefix ? `${rolPrefix}.${eigenRol}` : eigenRol;
      kinderen.push({
        kind: "ge",
        rol,
        jsonRolnaam: child.jsonRolnaam || "",
        momentvoorkomen: child.momentvoorkomen || "",
        metatype: childType.metatype,
        type: childType,
        // Doorkijk-takken komen via een relatie uit een andere entiteit; de UI
        // kan ze daardoor herkenbaar tonen.
        doorkijk: Boolean(rolPrefix),
        velden: veldKnopenVan(childType, {
          entiteitTypenaam: ownerTypenaam,
          rol,
          momentvoorkomen: child.momentvoorkomen || "",
        }),
      });

      if (diepte <= 0 || childType.metatype !== "relatie" || !childType.doelEntiteit) return;
      const doel = byTypenaam.get(childType.doelEntiteit);
      if (!doel || doel.metatype !== "entiteit" || bezocht.has(doel.typenaam)) return;
      kinderen.push(
        ...bouwKinderen(doel, ownerTypenaam, rol, diepte - 1, new Set([...bezocht, doel.typenaam]))
      );
    });
    return kinderen;
  };

  // De weg terug.
  //
  // Een relatie staat bij haar bron (SimulatieRun──draaide op──▶SimulatieModeldeel). Vanuit het
  // doel gezien zijn er dan nul of meer bronnen die ernaar wijzen. Met `omgekeerdeRelaties`
  // hangen de gegevenselementen van de bron ook onder het doel, met de rol
  // `gerelateerde_<padnaam van de bron>`: dezelfde naam als het GraphQL-veld en als het
  // registerpad in de API (modelpad.VanType). Zo wordt "het project van een van de simulatie runs
  // van een simulatie modeldeel" één veld:
  //
  //   SimulatieModeldeel.gerelateerde_simulatie_runs.simulatie_run_kenmerken.project
  //
  // Eén stap terug en dan alleen de eigen gegevenselementen en relaties van de bron, zonder
  // verdere doorkijk. Wijzen twee relaties van dezelfde bron naar hetzelfde doel, dan is er (net
  // als in GraphQL) één tak.
  const bronnenPerDoel = new Map();
  if (omgekeerdeRelaties) {
    lijst.filter((t) => t?.metatype === "entiteit" && t.padnaam).forEach((bron) => {
      safeArray(bron.onderliggende).forEach((child) => {
        const rel = byTypenaam.get(child.doeltype);
        if (rel?.metatype !== "relatie" || !rel.doelEntiteit) return;
        if (!bronnenPerDoel.has(rel.doelEntiteit)) bronnenPerDoel.set(rel.doelEntiteit, new Map());
        bronnenPerDoel.get(rel.doelEntiteit).set(bron.typenaam, bron);
      });
    });
  }
  const bouwOmgekeerd = (ent) => {
    const kinderen = [];
    for (const bron of (bronnenPerDoel.get(ent.typenaam) || new Map()).values()) {
      const tak = bouwKinderen(bron, ent.typenaam, `${OMGEKEERD_PREFIX}${bron.padnaam}`, 0, new Set());
      tak.forEach((k) => { k.omgekeerd = true; });
      kinderen.push(...tak);
    }
    return kinderen;
  };

  const domeinen = new Map();
  const ontvang = (naam) => {
    const key = normDomein(naam);
    if (!domeinen.has(key)) domeinen.set(key, { naam: key, entiteiten: [] });
    return domeinen.get(key);
  };

  lijst
    .filter((t) => t?.metatype === "entiteit")
    .forEach((ent) => {
      if (verborgen.has(normDomein(ent.domein))) return;
      // Onderliggende GE's/relaties resolven naar hun type-DTO (plus doorkijk).
      const kinderen = bouwKinderen(ent, ent.typenaam, "", relatieDiepte, new Set([ent.typenaam]));
      kinderen.push(...bouwOmgekeerd(ent));

      // Eigen velden van de entiteit zelf (o.a. id + de collectie-velden per
      // onderliggende, format "array"). Verrijk de collectie-velden met de
      // momentvoorkomen van hun onderliggende, zodat de editor enkelvoudig vs.
      // meervoudig kan onderscheiden bij een pick van het collectie-veld.
      const mvPerRol = {};
      safeArray(ent.onderliggende).forEach((o) => {
        const rol = o.jsonRolnaam || o.rolnaam;
        if (rol) mvPerRol[rol] = o.momentvoorkomen || "";
      });
      const eigenVelden = veldKnopenVan(ent, { entiteitTypenaam: ent.typenaam, rol: "" });
      eigenVelden.forEach((knoop) => {
        const mv = mvPerRol[knoop.ref?.veldnaam];
        if (mv) knoop.ref.momentvoorkomen = mv;
      });

      ontvang(ent.domein).entiteiten.push({
        kind: "entiteit",
        type: ent,
        velden: eigenVelden,
        kinderen,
      });
    });

  // Sorteer domeinen en entiteiten alfabetisch (Nederlands).
  const cmp = (a, b) => String(a).localeCompare(String(b), "nl", { sensitivity: "base", numeric: true });
  const result = [...domeinen.values()].sort((a, b) => cmp(a.naam, b.naam));
  result.forEach((d) => d.entiteiten.sort((a, b) => cmp(a.type.typenaam, b.type.typenaam)));
  return result;
}

/**
 * filterTree — verwijdert takken die niet matchen met de zoekterm.
 * Match op entiteit-, GE- en veldnaam (case-insensitive).
 */
export function filterTree(domeinen, zoekterm) {
  const q = String(zoekterm || "").trim().toLowerCase();
  if (!q) return domeinen;

  const veldMatch = (knoop) =>
    knoop.ref.veldnaam.toLowerCase().includes(q) ||
    knoop.ref.veldpad.toLowerCase().includes(q) ||
    (knoop.ref.datatype || "").toLowerCase().includes(q);

  return safeArray(domeinen)
    .map((d) => {
      const entiteiten = safeArray(d.entiteiten)
        .map((ent) => {
          const entMatch = ent.type.typenaam.toLowerCase().includes(q);
          const eigenVelden = ent.velden.filter(veldMatch);
          const kinderen = safeArray(ent.kinderen)
            .map((ge) => {
              const geMatch =
                ge.rol.toLowerCase().includes(q) || ge.type.typenaam.toLowerCase().includes(q);
              const velden = geMatch ? ge.velden : ge.velden.filter(veldMatch);
              if (geMatch || velden.length > 0) return { ...ge, velden };
              return null;
            })
            .filter(Boolean);
          if (entMatch || eigenVelden.length > 0 || kinderen.length > 0) {
            return {
              ...ent,
              velden: entMatch ? ent.velden : eigenVelden,
              kinderen: entMatch ? ent.kinderen : kinderen,
            };
          }
          return null;
        })
        .filter(Boolean);
      return entiteiten.length > 0 ? { ...d, entiteiten } : null;
    })
    .filter(Boolean);
}
