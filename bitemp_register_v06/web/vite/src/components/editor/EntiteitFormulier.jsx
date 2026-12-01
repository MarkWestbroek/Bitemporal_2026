import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router";
import { useSchema } from "../../context/SchemaContext";
import { safeArray, platSlaHubItems, platSlaAlleVersies, tUitRegistratieTijdstip } from "../../shared/schemaUtils";
import { evalueerCelExpressie, bouwCelContext, evalueerWeergaveVeldenVoorItem, bouwReflijstOptieLabel } from "../../shared/celEvaluator";
import RepresentatieFormulier from "./RepresentatieFormulier";
import { useFormulierDefinitie, useFormulierDefinities } from "../../hooks/useFormulierDefinitie";
import CustomFormulierRenderer from "./CustomFormulierRenderer";
import { coercedWaardeVoorVeld } from "../actions/ActionFormParts";
import { bouwCustomVeldMapping, bouwCustomWijzigingen } from "./customFormMapping";
import { vindDefinitie, sleutelVan } from "../../shared/definitieSleutel";
import { useLijstDefinities } from "../../hooks/useLijstDefinitie";
import {
  tijdprecisieVan, materieleKinderen, materieleTijdVan, sorteerOpAanvang, isGeldigOp, toonMoment, sleutelVanVoorkomen,
} from "../../shared/materieleTijd";
import InhoudWeergave from "./InhoudWeergave";
import { herkenInhoud, inhoudSamenvatting } from "./inhoudSoort.js";

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * filterActueel — filtert platgeslagen items op formele geldigheid.
 *
 * Bitemporele context:
 *   - Een GE/relatie is "actueel" als het een opvoer heeft en géén afvoer.
 *   - Na een ongedaanmaking kan de opvoer ontbreken → dan is het record niet meer geldig.
 *   - Bij een nieuwe versie van een enkelvoudig GE (bijv. Partnernaam_Data v2)
 *     wordt de vorige versie afgevoerd (afvoer gezet); de nieuwe is actueel.
 *
 * Na platSlaan bevat het item de opvoer/afvoer van het hub-record.
 * De inhoudsvelden komen uit het actieve data-record (platSlaHubItems kiest
 * het data-record zonder afvoer).
 *
 * @param {Array} flatItems - platgeslagen hub-items (output van platSlaHubItems)
 * @returns {Array} Alleen items die nu formeel geldig zijn (opvoer ≠ null, afvoer = null)
 */
function filterActueel(flatItems) {
  return flatItems.filter((item) => item.opvoer && !item.afvoer);
}

/**
 * voorkomenRijen — de actuele voorkomens van een onderliggend element als rijen { item, tijd, geldig }.
 *
 * Materieel (hub met aanvang/einde): op aanvang gesorteerd, `geldig` = geldig op dit moment volgens
 * de tijdprecisie van het type. Een materieel én enkelvoudig element heeft sinds 27-10-2026 meerdere
 * formeel actieve voorkomens (één per materieel moment) en wordt daarom als lijst getoond.
 */
function voorkomenRijen(childMeta, actueleItems, typeMetaByTypenaam, nu = new Date()) {
  if (!(childMeta?.isMaterieel && childMeta?.ge_subtype === "hub")) {
    return { materieel: false, rijen: actueleItems.map((item) => ({ item, tijd: null, geldig: false })) };
  }
  const kinderen = materieleKinderen(childMeta, typeMetaByTypenaam);
  const precisie = tijdprecisieVan(childMeta);
  const rijen = sorteerOpAanvang(actueleItems.map((item) => ({ item, tijd: materieleTijdVan(item, kinderen) })))
    .map((r) => ({ ...r, geldig: isGeldigOp(r.tijd, nu, precisie) }));
  return { materieel: true, kinderen, precisie, rijen };
}

/** Props `materieel` voor RepresentatieFormulier (bestaand voorkomen: rij; nieuw: null). */
function materieelProps(vk, childMeta, rij, aanvangVerplicht = false) {
  if (!vk.materieel) return null;
  return {
    precisie: vk.precisie,
    kinderen: vk.kinderen,
    origineel: rij ? rij.tijd : { aanvang: null, einde: null },
    sleutel: rij ? sleutelVanVoorkomen(rij.item, childMeta) : null,
    aanvangVerplicht,
  };
}

/**
 * Berekent weergaveveld-tekst voor een child group uit de full entity.
 * Gebruikt het actuele (niet-afgevoerde) record voor de CEL-evaluatie.
 */
function childWeergave(childMeta, items, typeMetaByTypenaam) {
  const afgVelden = safeArray(childMeta?.afgeleideVelden)
    .filter((av) => av.isWeergaveVeld || av.weergaveVeld);
  if (afgVelden.length === 0 || items.length === 0) return null;

  const flat = platSlaHubItems(items, childMeta, typeMetaByTypenaam);
  const actief = flat.find((i) => !i.afvoer) || flat[0];
  if (!actief) return null;

  // Bouw context via bouwCelContext zodat ook rolnaam-lijstexpressies werken
  // (bijv. Trefwoordtaalvarianten.filter(t, t.taal == "nl")[0].woord)
  const childGroups = [{ doeltype: childMeta?.typenaam, rolnaam: childMeta?.veldnaam, items: flat, typeMeta: childMeta }];
  const ctx = bouwCelContext(childGroups, typeMetaByTypenaam);

  return afgVelden
    .map((av) => av.afleidingsregelTaal === "cel" ? evalueerCelExpressie(av.afleidingsregel, ctx) : null)
    .filter((v) => v != null && String(v).trim() !== "")
    .join(" | ");
}

/**
 * Geeft een korte samenvatting (max 3 primitieve velden) van een platgeslagen GE/rel item.
 */
function korteVeldSamenvatting(item, meta) {
  if (!item) return "";
  const skip = new Set(["opvoer", "afvoer"]);
  const entKolom = meta?.entiteitIDKolom;
  if (entKolom) skip.add(entKolom);

  return Object.entries(item)
    .filter(([k, v]) => !skip.has(k) && v != null && typeof v !== "object")
    .slice(0, 3)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
}

/**
 * Berekent weergaveveld-tekst voor één platgeslagen relatie-item,
 * inclusief doelentiteit-context als die beschikbaar is.
 *
 * @param {Object} childMeta - Schema metadata van het child type (hub).
 * @param {Object} flatItem - Het platgeslagen item (hub + data gemerged).
 * @param {Object} typeMetaByTypenaam - Map van typenaam → schema metadata.
 * @param {Object} doelEntiteitCache - Map van "Typenaam:id" → platgeslagen entiteitdata.
 * @returns {string|null} De berekende weergavetekst, of null.
 */
function berekenWeergaveVoorItem(childMeta, flatItem, typeMetaByTypenaam, doelEntiteitCache) {
  const afgVelden = safeArray(childMeta?.afgeleideVelden)
    .filter((av) => av.isWeergaveVeld || av.weergaveVeld);
  if (afgVelden.length === 0 || !flatItem) return null;

  // Gebruik evalueerWeergaveVeldenVoorItem als basis (bouwt context met item + aliases)
  // Maar verrijk de context met doelentiteit-data als die beschikbaar is.
  const doelEntTypenaam = childMeta?.doelEntiteit;
  const secKolom = childMeta?.secondaireEntiteitIDKolom;
  const doelId = secKolom ? flatItem[secKolom] : null;

  // Als er doelentiteit-data in de cache is, gebruik altijd de verrijkte context.
  // Reden: CEL-expressies als "Gemeente.GemeenteGegevens.naam + ... + rol" bevatten
  // zowel doelentiteit-verwijzingen als eigen velden. Zonder verrijkte context
  // evalueert de doelentiteit-helft naar "", wat een niet-leeg maar onvolledig
  // resultaat oplevert (bijv. "- Realiseert" i.p.v. "Amsterdam - Realiseert").
  if (doelEntTypenaam && doelId != null && doelEntiteitCache) {
    const cacheKey = `${doelEntTypenaam}:${doelId}`;
    const doelData = doelEntiteitCache[cacheKey];
    if (doelData) {
      // Bouw een verrijkte context: item-velden + doelentiteit als geneste key
      const ctx = {};
      if (flatItem && typeof flatItem === "object") {
        for (const [key, value] of Object.entries(flatItem)) {
          if (key != null && String(key).trim() !== "") ctx[String(key)] = value;
        }
      }
      // Voeg doelentiteit toe onder haar klassenaam
      const doelMeta = typeMetaByTypenaam?.[doelEntTypenaam];
      const doelKlassenaam = doelMeta?.klassenaam || doelEntTypenaam;
      ctx[doelKlassenaam] = doelData;
      // Voeg ook de typenaam als alias toe
      if (doelEntTypenaam !== doelKlassenaam) ctx[doelEntTypenaam] = doelData;

      const teksten = afgVelden
        .filter((av) => av.afleidingsregelTaal === "cel" && av.afleidingsregel)
        .map((av) => evalueerCelExpressie(av.afleidingsregel, ctx))
        .filter((v) => v != null && String(v).trim() !== "")
        .map(String);
      if (teksten.length > 0) return teksten.join(" | ");
    }
  }

  // Fallback: evalueer zonder doelentiteit-context (voor eigen-GE-expressies)
  let teksten = evalueerWeergaveVeldenVoorItem(afgVelden, flatItem, childMeta, typeMetaByTypenaam);

  return teksten.length > 0 ? teksten.join(" | ") : null;
}

/**
 * EntiteitFormulier — toont een volledige entiteit met geneste GE/relatie-secties.
 * Haalt de full entity op via /full/{padnaam}/{id} en rendert per onderliggend
 * type een formulier (enkelvoudig) of compact tabel (meervoudig).
 */
export default function EntiteitFormulier() {
  const { typePad, id } = useParams();
  const { baseUrl, typeMetaByPadnaam, typeMetaByTypenaam } = useSchema();
  const navigate = useNavigate();

  const typeMeta = typeMetaByPadnaam[typePad];
  const [entity, setEntity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [nieuwGE, setNieuwGE] = useState(null); // doeltype als er een nieuw record wordt toegevoegd
  const [bewerkRij, setBewerkRij] = useState(null); // { doeltype, index } — meervoudig rij in correctiemodus
  const [toonHistorie, setToonHistorie] = useState({}); // { [doeltype]: true/false } — toggle per GE-type
  const [doelEntiteitCache, setDoelEntiteitCache] = useState({}); // { "Typenaam:id": platgeslagenData }
  // Cache voor weergavenamen van ref-FK velden in onderliggende GE's
  // (bijv. gemeente-id → "Amsterdam (0363)") — { "TypeNaam": { "363": "label" } }
  const [entityRefCache, setEntityRefCache] = useState({});
  const [customWeergave, setCustomWeergave] = useState(false); // custom formulier layout modus
  const [customEditValues, setCustomEditValues] = useState({}); // werkwaarden custom formulier
  const [customBusy, setCustomBusy] = useState(false);
  const [customFeedback, setCustomFeedback] = useState(null); // { type: "succes"|"fout", text }
  // Lange inhoud (JSON, BPMN) uit een voorkomentabel bekijken: { doeltype, index, veld } of null.
  // undefined = nog niets gekozen; dan opent ?toon=<veld> de weergave van het geldige voorkomen.
  const [toonInhoud, setToonInhoud] = useState(undefined);
  const inhoudGescrold = useRef(false);

  // Custom FormulierDefinitie ophalen voor dit entiteittype
  // Standaard: de FD met is_standaard. Met ?formulier=<id of code> (keuzelijst "Bewerken via", zoals
  // "Invoer via" bij nieuw) een andere actieve FD voor dit type, bv. een versie met de nieuwe vormen.
  const standaardFD = useFormulierDefinitie(typeMeta?.typenaam);
  const { definities: alleFormulieren } = useFormulierDefinities(typeMeta?.typenaam);
  const [searchParams, setSearchParams] = useSearchParams();
  const gekozenFormulierId = searchParams.get("formulier") || "";
  const gekozenFormulier = vindDefinitie(alleFormulieren, gekozenFormulierId);
  // Geopend vanuit een LijstDefinitie (?lijst=): die bepaalt het formulier, en of de gebruiker
  // een ander mag kiezen (formulier_kiesbaar). Niet kiesbaar = geen keuzelijst "Bewerken via".
  const { definities: lijsten } = useLijstDefinities(searchParams.get("lijst") ? typeMeta?.typenaam : null);
  const vanuitLijst = searchParams.get("lijst") ? vindDefinitie(lijsten, searchParams.get("lijst")) : null;
  const formulierVast = Boolean(vanuitLijst?.formulier && !vanuitLijst.formulierKiesbaar);
  const customLayout = gekozenFormulier ? gekozenFormulier.layout : standaardFD.layout;
  const customFormDef = gekozenFormulier ? { id: gekozenFormulier.id, meta: gekozenFormulier.meta } : standaardFD.formulierDefinitie;
  const customLayoutLoading = standaardFD.loading;
  useEffect(() => { if (gekozenFormulier) setCustomWeergave(true); }, [gekozenFormulier]);
  const kiesFormulier = (fdId) => {
    setSearchParams((prev) => { const n = new URLSearchParams(prev); if (fdId && fdId !== "__standaard") n.set("formulier", fdId); else n.delete("formulier"); return n; }, { replace: true });
    setCustomWeergave(Boolean(fdId));
  };

  const apiPath = typeMeta?.padnaam || typeMeta?.meervoud || typeMeta?.veldnaam;

  const fetchEntity = useCallback(async () => {
    if (!apiPath || !id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${baseUrl}/full/${apiPath}/${id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setEntity(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [baseUrl, apiPath, id]);

  useEffect(() => { fetchEntity(); }, [fetchEntity]);

  // Gedeelde CEL-context van de hoofd-entiteit (voor afgeleide/weergavevelden).
  const celCtx = useMemo(() => {
    if (!entity || !typeMeta) return null;
    const onderliggende = safeArray(typeMeta?.onderliggende);
    const childGroups = onderliggende.map((child) => {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      const rawItems = safeArray(entity[child.jsonRolnaam] || entity[child.rolnaam]);
      const items = platSlaHubItems(rawItems, childMeta, typeMetaByTypenaam);

      // Verrijk elk item: voeg voor elk ref-FK veld `veldnaam_naam` toe
      // (bijv. gemeente: 363 → gemeente_naam: "Amsterdam (0363)") zodat
      // CEL-expressies als `Adres.gemeente_naam` beschikbaar hebben.
      const dataChild = safeArray(childMeta?.onderliggende).find(
        (c) => typeMetaByTypenaam?.[c.doeltype]?.ge_subtype === "data"
      );
      const veldenBron = dataChild ? typeMetaByTypenaam?.[dataChild.doeltype] : childMeta;
      const refVelden = safeArray(veldenBron?.velden).filter((v) => v.ref);
      const enrichedItems =
        refVelden.length > 0 && Object.keys(entityRefCache).length > 0
          ? items.map((item) => {
              const extra = {};
              for (const veld of refVelden) {
                const val = item[veld.naam];
                if (val == null) continue;
                const naam = entityRefCache[veld.ref]?.[String(val)];
                if (naam) extra[`${veld.naam}_naam`] = naam;
              }
              return Object.keys(extra).length > 0 ? { ...item, ...extra } : item;
            })
          : items;

      return { doeltype: child.doeltype, rolnaam: child.rolnaam, items: enrichedItems, typeMeta: childMeta };
    });
    return bouwCelContext(childGroups, typeMetaByTypenaam);
  }, [entity, typeMeta, typeMetaByTypenaam, entityRefCache]);

  // Alle afgeleide velden van de hoofd-entiteit → { naam: waarde } (o.a. read-only weergave).
  const afgeleideWaarden = useMemo(() => {
    if (!celCtx) return {};
    const map = {};
    for (const av of safeArray(typeMeta?.afgeleideVelden)) {
      if (av?.afleidingsregelTaal === "cel" && av.afleidingsregel && av.naam) {
        const v = evalueerCelExpressie(av.afleidingsregel, celCtx);
        if (v != null && String(v).trim() !== "") map[av.naam] = v;
      }
    }
    return map;
  }, [celCtx, typeMeta]);

  // Weergaveveld-tekst = de isWeergaveVeld-afgeleiden samengevoegd.
  const weergaveTekst = useMemo(() => {
    return safeArray(typeMeta?.afgeleideVelden)
      .filter((av) => av.isWeergaveVeld || av.weergaveVeld)
      .map((av) => afgeleideWaarden[av.naam])
      .filter((v) => v != null && String(v).trim() !== "")
      .join(" | ");
  }, [afgeleideWaarden, typeMeta]);

  // ── Ref-FK weergavenamen ophalen ──────────────────────────────────────
  // Wanneer een GE een veld heeft met `ref: "Gemeente"` (of andere ref.lijst items),
  // halen we de weergavenamen op via de reflijst-opties API en cachen ze in
  // entityRefCache. De weergaveTekst useMemo gebruikt deze cache om de CEL-context
  // te verrijken met `veldnaam_naam` (bijv. `gemeente_naam = "Amsterdam (0363)"`).
  useEffect(() => {
    if (!entity || !typeMeta || !baseUrl) return;
    let cancelled = false;
    // Verzamel alle ref-types die voorkomen in de onderliggende GE-velden
    const toFetch = new Set();
    for (const child of safeArray(typeMeta.onderliggende)) {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      if (!childMeta) continue;
      const dataChild = safeArray(childMeta.onderliggende).find(
        (c) => typeMetaByTypenaam?.[c.doeltype]?.ge_subtype === "data"
      );
      const veldenBron = dataChild ? typeMetaByTypenaam?.[dataChild.doeltype] : childMeta;
      for (const veld of safeArray(veldenBron?.velden)) {
        if (veld.ref) toFetch.add(veld.ref);
      }
    }
    if (toFetch.size === 0) return;

    Promise.all(
      [...toFetch].map(async (refType) => {
        const refMeta = typeMetaByTypenaam?.[refType];
        try {
          const res = await fetch(
            `${baseUrl}/api/viz/reflijst/${encodeURIComponent(refType)}/opties?size=500`
          );
          if (!res.ok) return [refType, {}];
          const json = await res.json();
          const lookup = {};
          for (const optie of safeArray(json?.opties)) {
            lookup[String(optie.id)] = bouwReflijstOptieLabel(optie, refMeta, typeMetaByTypenaam);
          }
          return [refType, lookup];
        } catch {
          return [refType, {}];
        }
      })
    ).then((entries) => {
      if (!cancelled) setEntityRefCache(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [entity, typeMeta, typeMetaByTypenaam, baseUrl]);

  // ── Doelentiteiten ophalen voor weergavevelden van relatie-hubs ───────
  // Relaties als InitiatiefDomein hebben CEL-expressies die verwijzen naar
  // de doelentiteit (bijv. Domein.DomeinGegevens.naam). Die data staat niet
  // in de full-entity response; we halen die apart op en cachen per type+id.
  useEffect(() => {
    if (!entity || !typeMeta) return;
    const onderliggende = safeArray(typeMeta.onderliggende);
    // Verzamel alle benodigde doelentiteit-fetches: { Typenaam → Set<id> }
    const teHalen = {};
    for (const child of onderliggende) {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      if (!childMeta?.doelEntiteit || !childMeta.secondaireEntiteitIDKolom) continue;
      // Alleen als er afgeleide weergavevelden zijn
      const heeftWeergave = safeArray(childMeta.afgeleideVelden)
        .some((av) => av.isWeergaveVeld || av.weergaveVeld);
      if (!heeftWeergave) continue;

      const rawItems = safeArray(entity[child.jsonRolnaam] || entity[child.rolnaam]);
      const flat = platSlaHubItems(rawItems, childMeta, typeMetaByTypenaam);
      const secKolom = childMeta.secondaireEntiteitIDKolom;
      for (const item of flat) {
        const doelId = item[secKolom];
        if (doelId == null) continue;
        const key = `${childMeta.doelEntiteit}:${doelId}`;
        if (doelEntiteitCache[key]) continue; // al in cache
        if (!teHalen[childMeta.doelEntiteit]) teHalen[childMeta.doelEntiteit] = new Set();
        teHalen[childMeta.doelEntiteit].add(doelId);
      }
    }
    if (Object.keys(teHalen).length === 0) return;

    // Fetch alle doelentiteiten parallel
    const controller = new AbortController();
    (async () => {
      const nieuweCacheEntries = {};
      const fetches = [];
      for (const [doelTypenaam, ids] of Object.entries(teHalen)) {
        const doelMeta = typeMetaByTypenaam?.[doelTypenaam];
        if (!doelMeta) continue;
        const doelPad = doelMeta.padnaam || doelMeta.meervoud || doelMeta.veldnaam;
        if (!doelPad) continue;
        for (const doelId of ids) {
          fetches.push(
            fetch(`${baseUrl}/full/${doelPad}/${doelId}`, { signal: controller.signal })
              .then((r) => r.ok ? r.json() : null)
              .then((json) => {
                if (!json) return;
                // Platslaan: bouw een context-object met child-klassenamen als keys
                const children = safeArray(doelMeta.onderliggende);
                const platData = {};
                for (const ch of children) {
                  const chMeta = typeMetaByTypenaam?.[ch.doeltype];
                  if (!chMeta) continue;
                  const chNaam = chMeta.klassenaam || ch.doeltype;
                  const rawCh = safeArray(json[ch.jsonRolnaam] || json[ch.rolnaam]);
                  const flatCh = platSlaHubItems(rawCh, chMeta, typeMetaByTypenaam);
                  const actief = flatCh.find((i) => !i.afvoer) || flatCh[0];
                  if (actief) platData[chNaam] = actief;
                }
                // Voeg ook de weergavenaam van de doelentiteit zelf toe als die beschikbaar is
                const doelAfgVelden = safeArray(doelMeta.afgeleideVelden)
                  .filter((av) => av.isWeergaveVeld || av.weergaveVeld);
                if (doelAfgVelden.length > 0) {
                  const doelCtx = bouwCelContext(
                    children.map((ch) => {
                      const chMeta = typeMetaByTypenaam?.[ch.doeltype];
                      const rawCh = safeArray(json[ch.jsonRolnaam] || json[ch.rolnaam]);
                      return { doeltype: ch.doeltype, rolnaam: ch.rolnaam, items: platSlaHubItems(rawCh, chMeta, typeMetaByTypenaam), typeMeta: chMeta };
                    }),
                    typeMetaByTypenaam
                  );
                  const weergave = doelAfgVelden
                    .map((av) => av.afleidingsregelTaal === "cel" ? evalueerCelExpressie(av.afleidingsregel, doelCtx) : null)
                    .filter((v) => v != null && String(v).trim() !== "")
                    .join(" | ");
                  if (weergave) platData.weergavenaam = weergave;
                }
                nieuweCacheEntries[`${doelTypenaam}:${doelId}`] = platData;
              })
              .catch(() => {}) // negeer individuele fouten
          );
        }
      }
      await Promise.all(fetches);
      if (!controller.signal.aborted && Object.keys(nieuweCacheEntries).length > 0) {
        setDoelEntiteitCache((prev) => ({ ...prev, ...nieuweCacheEntries }));
      }
    })();
    return () => controller.abort();
  }, [entity, typeMeta, typeMetaByTypenaam, baseUrl]);

  // Filter onderliggende: skip materiële plumbing (aanvang/einde op entiteitsniveau)
  // N.B.: moet vóór early returns staan zodat useMemo/useCallback hook-orde stabiel blijft.
  const onderliggende = useMemo(() => {
    if (!typeMeta) return [];
    return safeArray(typeMeta.onderliggende).filter((child) => {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      return childMeta && childMeta.ge_subtype !== "aanvang" && childMeta.ge_subtype !== "einde";
    });
  }, [typeMeta, typeMetaByTypenaam]);

  // ── Overerving (TPT): parent-entiteit metadata ────────────────────────
  const parentTypeMeta = typeMeta?.parentTypenaam ? typeMetaByTypenaam?.[typeMeta.parentTypenaam] : null;
  const parentJSONKey = parentTypeMeta ? ("parent_" + typeMeta.parentTypenaam.toLowerCase()) : null;

  // ── Custom formulier: flatten GE-data voor de layout renderer ─────────
  // veldNaarGE: mapping van veldnaam → { childMeta, dataMeta, actueel, bronVelden }
  // zodat we bij opslaan weten welk veld bij welk GE hoort (cross-GE save).
  const { customVelden, customValues, veldNaarGE } = useMemo(() => {
    if (!customLayout || !entity) return { customVelden: [], customValues: {}, veldNaarGE: {} };
    return bouwCustomVeldMapping({
      entity, typeMeta, onderliggende, typeMetaByTypenaam, parentTypeMeta, parentJSONKey, afgeleideWaarden,
    });
  }, [customLayout, entity, onderliggende, typeMetaByTypenaam, parentTypeMeta, parentJSONKey, typeMeta, afgeleideWaarden]);

  // ── Cross-GE save: groepeer gewijzigde velden per GE en stuur één registratie ──
  const handleCustomOpslaan = useCallback(async () => {
    setCustomBusy(true);
    setCustomFeedback(null);
    try {
      const { wijzigingen, geenWijzigingen } = bouwCustomWijzigingen({
        customEditValues, customValues, veldNaarGE, id, coerce: coercedWaardeVoorVeld,
      });
      if (geenWijzigingen) {
        setCustomFeedback({ type: "succes", text: "Geen wijzigingen." });
        return;
      }

      const res = await fetch(`${baseUrl}/registratie/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registratie: { registratietype: "registratie" },
          wijzigingen,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
      }

      setCustomFeedback({ type: "succes", text: `Opgeslagen! (${wijzigingen.length} GE${wijzigingen.length > 1 ? "'s" : ""})` });
      setCustomEditValues({});
      fetchEntity();
    } catch (err) {
      setCustomFeedback({ type: "fout", text: err.message });
    } finally {
      setCustomBusy(false);
    }
  }, [customEditValues, customValues, veldNaarGE, baseUrl, id, fetchEntity]);

  if (!typeMeta) {
    return <div className="cg-feedback--fout">Onbekend type: {typePad}</div>;
  }

  if (loading) {
    return <div style={{ padding: "1rem", color: "var(--cg-donkergrijs)" }}>Laden…</div>;
  }

  if (error) {
    return <div className="cg-feedback--fout">Fout: {error}</div>;
  }

  if (!entity) {
    return <div className="cg-feedback--fout">Record niet gevonden.</div>;
  }

  // Verwijderen (afvoer) van een meervoudig GE record
  async function handleVerwijderenRij(item, childMeta) {
    const label = childMeta?.klassenaam || childMeta?.typenaam || "record";
    if (!window.confirm(`Weet u zeker dat u dit ${label} record wilt verwijderen?`)) return;
    setBewerkRij(null);
    const veldnaam = childMeta.veldnaam || childMeta.padnaam;
    const idKolom = childMeta?.idKolom;
    const entKolom = childMeta?.entiteitIDKolom;
    const sleutel = {};
    if (idKolom && item[idKolom] != null) sleutel[idKolom] = item[idKolom];
    if (entKolom && item[entKolom] != null) sleutel[entKolom] = item[entKolom];
    if (!idKolom && item.rel_id != null) sleutel.rel_id = item.rel_id;
    try {
      const res = await fetch(`${baseUrl}/registratie/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registratie: { registratietype: "registratie" },
          wijzigingen: [{ afvoer: { [veldnaam]: sleutel } }],
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
      }
      fetchEntity();
    } catch (err) {
      alert(`Fout bij verwijderen: ${err.message}`);
    }
  }

  // Directe link naar een inhoud: #/t/artefacten/3?toon=payload opent de weergave van
  // het veld `payload` in het eerste onderliggende element dat dat veld heeft.
  const toonVeld = searchParams.get("toon");
  const urlInhoudDoeltype = toonInhoud === undefined && toonVeld
    ? onderliggende.find((c) => {
        const cm = typeMetaByTypenaam?.[c.doeltype];
        const dc = safeArray(cm?.onderliggende).find((x) => typeMetaByTypenaam?.[x.doeltype]?.ge_subtype === "data");
        const dm = dc ? typeMetaByTypenaam?.[dc.doeltype] : null;
        return safeArray(dm?.velden || cm?.velden).some((v) => v.naam === toonVeld);
      })?.doeltype || null
    : null;
  const scrolNaarInhoud = (el) => {
    if (el && toonInhoud === undefined && !inhoudGescrold.current) {
      inhoudGescrold.current = true;
      el.scrollIntoView({ block: "start" });
    }
  };

  // Alleen het formulier: een LijstDefinitie legt het formulier vast (formulier_kiesbaar uit). Dan
  // geen samenvattingskaart, geen keuzelijst en geen GE-blokken met Wijzigen/Corrigeren/Beëindigen
  // eronder: wie via zo'n lijst werkt (bv. een collega die alleen mijlpalen bijhoudt) ziet één
  // formulier met één knop Opslaan. Via de lijst "automatisch" blijft alles bereikbaar.
  const alleenFormulier = formulierVast && customWeergave && Boolean(customLayout) && customVelden.length > 0;
  const lijstParam = searchParams.get("lijst");

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "baseline", gap: "1rem", marginBottom: "1rem" }}>
        <button
          className="utrecht-button utrecht-button--secondary-action"
          onClick={() => navigate(`/t/${typeMeta.padnaam || typeMeta.meervoud || typePad}${lijstParam ? `?lijst=${encodeURIComponent(lijstParam)}` : ""}`)}
        >
          ← Terug naar overzicht
        </button>
        <h2 className="utrecht-heading-2" style={{ margin: 0 }}>
          {typeMeta.klassenaam || typeMeta.typenaam} #{id}
        </h2>
        {weergaveTekst && (
          <span style={{ color: "var(--cg-donkergrijs)", fontStyle: "italic", fontSize: "1rem" }}>
            {weergaveTekst}
          </span>
        )}
      </div>

      {/* Entiteit ID en formele tijd — compact weergave */}
      {!alleenFormulier && (
      <div className="cg-form-card">
        <div className="cg-form-section">
          <div className="cg-form-section__title" style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span>
              {typeMeta.klassenaam || typeMeta.typenaam}
              <span style={{ fontWeight: 400, fontSize: "0.8125rem", color: "var(--cg-donkergrijs)", marginLeft: "0.5rem" }}>
                #{entity[typeMeta.idKolom || "id"]}
              </span>
            </span>
            <span style={{ fontWeight: 400, fontSize: "0.75rem", color: "var(--cg-donkergrijs)" }}>
              {entity.opvoer && <>t={tUitRegistratieTijdstip(entity.opvoer) ?? "?"}</>}
              {entity.afvoer && <span style={{ color: "var(--cg-fout)", marginLeft: "0.75rem" }}>afgevoerd t={tUitRegistratieTijdstip(entity.afvoer) ?? "?"}</span>}
            </span>
          </div>

          {/* Samenvattend overzicht onderliggende GE's als scroll-knoppen.
            * Telt alleen actuele records (met opvoer, zonder afvoer). */}
          {onderliggende.length > 0 && (
            <div style={{ marginTop: "1rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              {onderliggende.map((child) => {
                const childMeta = typeMetaByTypenaam?.[child.doeltype];
                if (!childMeta) return null;
                const rawItems = safeArray(entity[child.jsonRolnaam] || entity[child.rolnaam]);
                const flat = platSlaHubItems(rawItems, childMeta, typeMetaByTypenaam);
                const actueel = filterActueel(flat);
                const count = actueel.length;
                const vkChip = voorkomenRijen(childMeta, actueel, typeMetaByTypenaam);
                const actief = (vkChip.materieel ? vkChip.rijen.find((r) => r.geldig)?.item : actueel[0]) || null;
                const weergave = actief
                  ? berekenWeergaveVoorItem(childMeta, actief, typeMetaByTypenaam, doelEntiteitCache)
                  : childWeergave(childMeta, rawItems, typeMetaByTypenaam);
                const samenvatting = weergave || (actief ? korteVeldSamenvatting(actief, childMeta) : "");
                const label = childMeta.klassenaam || child.rolnaam || child.doeltype;
                return (
                  <button
                    type="button"
                    key={child.doeltype}
                    onClick={() => {
                      const el = document.getElementById(`ge-${child.doeltype}`);
                      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    style={{
                      display: "inline-block",
                      padding: "0.375rem 0.75rem",
                      borderRadius: "6px",
                      background: childMeta.kleur || "var(--cg-lichtgrijs)",
                      border: `1px solid ${childMeta.kleur ? "rgba(0,0,0,0.15)" : "var(--cg-grijs)"}`,
                      color: "var(--cg-donkerblauw)",
                      cursor: "pointer",
                      textAlign: "left",
                      fontSize: "0.8125rem",
                      lineHeight: 1.4,
                      boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
                      transition: "box-shadow 0.15s, transform 0.1s",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.boxShadow = "0 2px 6px rgba(0,0,0,0.14)"; e.currentTarget.style.transform = "translateY(-1px)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.08)"; e.currentTarget.style.transform = "none"; }}
                  >
                    <strong>{label}</strong>
                    {count > 0 ? ` (${count})` : ""}
                    {samenvatting && (
                      <span style={{ display: "block", fontSize: "0.75rem", color: "var(--cg-donkergrijs)" }}>
                        {samenvatting.length > 60 ? samenvatting.slice(0, 57) + "…" : samenvatting}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Bewerken via: standaard (alle gegevenselementen) of een actieve FormulierDefinitie. */}
      {(alleFormulieren.length > 0 || standaardFD.layout) && !customLayoutLoading && !formulierVast && (
        <label className="utrecht-form-field" style={{ marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span className="utrecht-form-label">Bewerken via</span>
          <select className="utrecht-select utrecht-select--html-select"
            value={!customWeergave ? "" : gekozenFormulier ? sleutelVan(gekozenFormulier) : "__standaard"}
            onChange={(e) => kiesFormulier(e.target.value)}>
            <option value="">Standaard (alle gegevenselementen)</option>
            {standaardFD.layout && !alleFormulieren.some((d) => d.isStandaard) && (
              <option value="__standaard">{standaardFD.formulierDefinitie?.meta?.naam || "Standaardformulier"}</option>
            )}
            {alleFormulieren.map((d) => (
              <option key={d.id} value={d.isStandaard ? "__standaard" : sleutelVan(d)}>{d.meta?.naam || `Formulier ${d.id}`}{d.isStandaard ? " (standaard)" : ""}</option>
            ))}
          </select>
        </label>
      )}

      {/* Custom formulier weergave — editeerbaar, cross-GE save via één registratie */}
      {customWeergave && customLayout && customVelden.length > 0 && (
        <div className="cg-form-card" style={{ marginBottom: "0.75rem" }}>
          <div className="cg-form-section__title" style={{ marginBottom: "0.5rem", display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span>{customFormDef?.meta?.naam || "Custom formulier"}</span>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              {customFeedback && (
                <span
                  className={customFeedback.type === "fout" ? "cg-feedback--fout" : "cg-feedback--succes"}
                  style={{ fontSize: "0.8125rem", padding: "0.125rem 0.5rem", borderRadius: "4px" }}
                >
                  {customFeedback.text}
                </span>
              )}
              <button
                type="button"
                className="utrecht-button utrecht-button--secondary-action"
                style={{ fontSize: "0.8125rem", padding: "0.25rem 0.75rem" }}
                disabled={customBusy}
                onClick={() => { setCustomEditValues({}); setCustomFeedback(null); }}
              >
                Reset
              </button>
              <button
                type="button"
                className="utrecht-button utrecht-button--primary-action"
                style={{ fontSize: "0.8125rem", padding: "0.25rem 0.75rem" }}
                disabled={customBusy}
                onClick={handleCustomOpslaan}
              >
                {customBusy ? "Opslaan…" : "Opslaan"}
              </button>
            </div>
          </div>
          <CustomFormulierRenderer
            layout={customLayout}
            velden={customVelden}
            values={{ ...customValues, ...customEditValues }}
            onChange={(veldnaam, waarde) => setCustomEditValues((prev) => ({ ...prev, [veldnaam]: waarde }))}
            readOnly={false}
            typeMeta={typeMeta}
          />
        </div>
      )}

      {/* Parent entiteit velden (TPT overerving) — boven eigen GE-secties */}
      {parentTypeMeta && parentJSONKey && entity[parentJSONKey] && !customWeergave && (
        <div id="ge-parent" className="cg-form-card" style={{ marginTop: "0.75rem" }}>
          <div className="cg-form-section__title" style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span>
              {parentTypeMeta.klassenaam || typeMeta.parentTypenaam}
              <span style={{ fontWeight: 400, fontSize: "0.75rem", color: "var(--cg-donkergrijs)", marginLeft: "0.5rem" }}>
                (overgeërfd)
              </span>
            </span>
          </div>
          <RepresentatieFormulier
            typeMeta={parentTypeMeta}
            initialData={entity[parentJSONKey]}
            onSaved={fetchEntity}
            entiteitId={null}
            entiteitIdKolom={null}
            isEnkelvoudig={true}
            hideIdEnTijd={true}
          />
        </div>
      )}

      {/* Onderliggende GE's en relaties (niet als een lijst alleen het formulier toont) */}
      {!alleenFormulier && onderliggende.map((child) => {
        const childMeta = typeMetaByTypenaam?.[child.doeltype];
        if (!childMeta) return null;

        const rawItems = safeArray(entity[child.jsonRolnaam] || entity[child.rolnaam]);

        /*
         * Platslaan: hub→data zodat inhoudsvelden beschikbaar zijn.
         * Na platslaan bevat elk item de hub-velden (opvoer, afvoer, rel_id, entiteitID)
         * plus de inhoudsvelden van het actieve data-record.
         *
         * Daarna filteren we op formele geldigheid:
         *   - enkelvoudig GE: max 1 actief record (vorige versie is afgevoerd)
         *   - meervoudig GE:  0..n actieve records
         * Niet-actuele records (hub afgevoerd of opvoer leeg na ongedaanmaking) worden
         * uitgefilterd — de UI toont altijd de actuele toestand.
         */
        const flatItems = platSlaHubItems(rawItems, childMeta, typeMetaByTypenaam);
        const actueleItems = filterActueel(flatItems);
        const historischeItems = flatItems.length - actueleItems.length;

        const isEnkelvoudig = child.momentvoorkomen === "enkelvoudig";
        const label = childMeta.klassenaam || child.rolnaam || child.doeltype;
        // Materieel: lijst van voorkomens met aanvang/einde, ook als het element enkelvoudig is.
        const vk = voorkomenRijen(childMeta, actueleItems, typeMetaByTypenaam);
        const alsFormulier = isEnkelvoudig && !vk.materieel;
        const opvolging = isEnkelvoudig && vk.materieel; // nieuw voorkomen sluit het geldige af

        // Bepaal welk data-type de inhoudsvelden definiëert
        const dataChild = safeArray(childMeta?.onderliggende).find((c) => {
          const cm = typeMetaByTypenaam?.[c.doeltype];
          return cm?.ge_subtype === "data";
        });
        const dataMeta = dataChild ? typeMetaByTypenaam?.[dataChild.doeltype] : null;
        // Gebruik data-velden als ze er zijn, anders de velden van het hub-type
        const inhoudsvelden = safeArray(dataMeta?.velden || childMeta?.velden).filter((v) => {
          // Filter plumbing-velden
          const naam = String(v.naam || "").toLowerCase();
          if (["opvoer", "afvoer", "versie"].includes(naam)) return false;
          if (childMeta.entiteitIDKolom && naam === childMeta.entiteitIDKolom) return false;
          if (v.autoIncrement) return false;
          return true;
        });

        // Alle velden (incl. plumbing) voor het formulier
        const alleVelden = safeArray(dataMeta?.velden || childMeta?.velden);

        // Bereken historische versies voor alle hub-types (enkelvoudig + meervoudig)
        const alleHistorischeVersies = rawItems.flatMap((hubItem) => {
          const versies = platSlaAlleVersies(hubItem, childMeta, typeMetaByTypenaam);
          return versies.filter((v) => v._data_afvoer);
        });
        const heeftHistorie = alleHistorischeVersies.length > 0;
        const historieTonen = toonHistorie[child.doeltype];

        return (
          <div key={child.doeltype} id={`ge-${child.doeltype}`} className="cg-form-card" style={{ marginTop: "0.75rem" }}>
            <div className="cg-form-section__title" style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
              <span>
                {label}
                <span style={{ fontWeight: 400, fontSize: "0.75rem", color: "var(--cg-donkergrijs)", marginLeft: "0.5rem" }}>
                  ({child.momentvoorkomen}{vk.materieel ? `, materieel${vk.precisie === "tijdstip" ? " op tijdstip" : ""}` : ""}) — {actueleItems.length} {vk.materieel ? (actueleItems.length === 1 ? "voorkomen" : "voorkomens") : "actueel"}
                  {heeftHistorie && (
                    <button
                      type="button"
                      onClick={() => setToonHistorie((prev) => ({ ...prev, [child.doeltype]: !prev[child.doeltype] }))}
                      style={{
                        background: "none", border: "none", cursor: "pointer",
                        fontSize: "0.75rem", color: historieTonen ? "var(--cg-blauw)" : "var(--cg-donkergrijs)",
                        padding: 0, marginLeft: "0.25rem", textDecoration: "underline", fontFamily: "inherit",
                      }}
                      title={historieTonen ? "Historie verbergen" : "Historie tonen"}
                    >
                      {alleHistorischeVersies.length} hist.
                    </button>
                  )}
                </span>
                {/* Compact ID boven de gele streep voor enkelvoudig */}
                {alsFormulier && actueleItems.length > 0 && (() => {
                  const item = actueleItems[0];
                  const entKolom = String(childMeta.entiteitIDKolom || "").toLowerCase();
                  const entId = entKolom ? item[entKolom] : null;
                  const relId = item.rel_id;
                  const versie = item.versie;
                  if (entId == null) return null;
                  let compactId = `${entId}`;
                  if (relId != null) compactId += `.${relId}`;
                  if (versie != null) compactId += `.${versie}`;
                  return <span style={{ fontWeight: 400, fontFamily: "monospace", fontSize: "0.6875rem", color: "var(--cg-donkergrijs)", marginLeft: "0.75rem" }}>#{compactId}</span>;
                })()}
              </span>
              {/* Symbolische formele tijd rechts, boven de gele streep */}
              {alsFormulier && actueleItems.length > 0 && (
                <span style={{ fontWeight: 400, fontSize: "0.6875rem", color: "var(--cg-donkergrijs)" }}>
                  {actueleItems[0].opvoer && <>t={tUitRegistratieTijdstip(actueleItems[0].opvoer) ?? "?"}</>}
                  {actueleItems[0].afvoer && <span style={{ color: "var(--cg-fout)", marginLeft: "0.5rem" }}>afgevoerd t={tUitRegistratieTijdstip(actueleItems[0].afvoer) ?? "?"}</span>}
                </span>
              )}
            </div>

            {alsFormulier && actueleItems.length > 0 ? (
              /* Enkelvoudig: formulier met het actuele (platgeslagen) record */
              <RepresentatieFormulier
                typeMeta={childMeta}
                dataMeta={dataMeta}
                initialData={actueleItems[0]}
                onSaved={fetchEntity}
                entiteitId={id}
                entiteitIdKolom={childMeta.entiteitIDKolom}
                isEnkelvoudig={true}
                hideIdEnTijd={true}
              />
            ) : actueleItems.length > 0 ? (
              /* Meervoudig of materieel: compacte tabel met de voorkomens + acties per rij */
              (() => {
                // Bepaal of dit type een weergaveveld heeft
                const heeftWeergave = safeArray(childMeta?.afgeleideVelden)
                  .some((av) => av.isWeergaveVeld || av.weergaveVeld);
                return (
              <div>
                <div style={{ overflowX: "auto" }}>
                  <table className="utrecht-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr className="utrecht-table__header-row">
                        {vk.materieel && (
                          <>
                            <th className="utrecht-table__header-cell">aanvang</th>
                            <th className="utrecht-table__header-cell">einde</th>
                          </>
                        )}
                        {inhoudsvelden.map((v) => (
                          <th key={v.naam} className="utrecht-table__header-cell">{v.naam}</th>
                        ))}
                        {heeftWeergave && (
                          <th className="utrecht-table__header-cell" style={{ fontStyle: "italic" }}>weergave</th>
                        )}
                        <th className="utrecht-table__header-cell" style={{ width: "1%", whiteSpace: "nowrap" }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {vk.rijen.map((rij, i) => {
                        const { item } = rij;
                        const weergaveTekst = heeftWeergave
                          ? berekenWeergaveVoorItem(childMeta, item, typeMetaByTypenaam, doelEntiteitCache)
                          : null;
                        return (
                        <tr
                          key={i}
                          className="utrecht-table__row"
                          data-geldig={rij.geldig ? "nu" : undefined}
                          style={{
                            background: bewerkRij?.doeltype === child.doeltype && bewerkRij?.index === i
                              ? "var(--cg-lichtblauw, #e0f0ff)"
                              : i % 2 === 1 ? "var(--cg-lichtgrijs)" : undefined,
                            fontWeight: rij.geldig && opvolging ? 600 : undefined,
                          }}
                        >
                          {vk.materieel && (
                            <>
                              <td className="utrecht-table__cell" style={{ padding: "0.375rem 0.75rem", whiteSpace: "nowrap" }}>
                                {toonMoment(rij.tijd.aanvang, vk.precisie)}
                                {rij.geldig && (
                                  <span title="Geldt op dit moment" style={{ marginLeft: "0.375rem", padding: "0 0.375rem", borderRadius: "999px", background: "var(--cg-groen, #16a34a)", color: "#fff", fontSize: "0.6875rem", fontWeight: 600 }}>nu</span>
                                )}
                              </td>
                              <td className="utrecht-table__cell" style={{ padding: "0.375rem 0.75rem", whiteSpace: "nowrap" }}>
                                {toonMoment(rij.tijd.einde, vk.precisie)}
                              </td>
                            </>
                          )}
                          {inhoudsvelden.map((v) => {
                            const w = item[v.naam];
                            // Lange JSON/BPMN/XML niet als lap tekst in de cel, maar met een knop naar de weergave.
                            const herkend = typeof w === "string" && w.length > 80 ? herkenInhoud(w) : null;
                            return (
                              <td key={v.naam} className="utrecht-table__cell" style={{ padding: "0.375rem 0.75rem" }}>
                                {w == null ? "—" : herkend ? (
                                  <button type="button" className="utrecht-button utrecht-button--secondary-action" data-bekijk-inhoud={v.naam}
                                    style={{ fontSize: "0.75rem", padding: "0.125rem 0.5rem" }}
                                    onClick={() => setToonInhoud({ doeltype: child.doeltype, index: i, veld: v.naam })}>
                                    bekijk · {inhoudSamenvatting(w, herkend)}
                                  </button>
                                ) : String(w)}
                              </td>
                            );
                          })}
                          {heeftWeergave && (
                            <td className="utrecht-table__cell" style={{ padding: "0.375rem 0.75rem", fontStyle: "italic", color: "var(--cg-donkergrijs)" }}>
                              {weergaveTekst || "—"}
                            </td>
                          )}
                          <td className="utrecht-table__cell" style={{ padding: "0.375rem 0.5rem", whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              className="utrecht-button utrecht-button--secondary-action"
                              style={{ fontSize: "0.75rem", padding: "0.125rem 0.5rem", marginRight: "0.25rem" }}
                              title="Corrigeren"
                              onClick={() => { setNieuwGE(null); setBewerkRij({ doeltype: child.doeltype, index: i }); }}
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="utrecht-button utrecht-button--secondary-action"
                              style={{ fontSize: "0.75rem", padding: "0.125rem 0.5rem", color: "var(--cg-fout, #b91c1c)" }}
                              title="Verwijderen"
                              onClick={() => handleVerwijderenRij(item, childMeta)}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Weergave van lange inhoud (JSON-boom, BPMN-diagram) van één voorkomen */}
                {(() => {
                  const keuze = toonInhoud !== undefined ? toonInhoud
                    : urlInhoudDoeltype === child.doeltype && vk.rijen.length
                      ? { doeltype: child.doeltype, index: Math.max(0, vk.rijen.findIndex((r) => r.geldig)), veld: toonVeld }
                      : null;
                  if (!keuze || keuze.doeltype !== child.doeltype || keuze.index >= vk.rijen.length) return null;
                  const rij = vk.rijen[keuze.index];
                  const titel = `${keuze.veld}${vk.materieel ? ` · voorkomen vanaf ${toonMoment(rij.tijd.aanvang, vk.precisie)}` : ""}`;
                  return (
                    <div ref={scrolNaarInhoud} id={`inhoud-${child.doeltype}-${keuze.veld}`} style={{ marginTop: "0.5rem" }}>
                      <InhoudWeergave key={`${keuze.index}-${keuze.veld}`} waarde={rij.item[keuze.veld]} titel={titel} onSluiten={() => setToonInhoud(null)} />
                    </div>
                  );
                })()}
                {/* Inline correctieformulier voor geselecteerde meervoudige rij */}
                {bewerkRij?.doeltype === child.doeltype && bewerkRij.index < vk.rijen.length && (
                  <div style={{ marginTop: "0.5rem", padding: "0.75rem", border: "1px solid var(--cg-grijs, #ccc)", borderRadius: "6px", background: "var(--cg-lichtgrijs, #f8f9fa)" }}>
                    <div style={{ fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.5rem" }}>
                      {vk.materieel ? `Voorkomen ${label} bewerken` : `Correctie ${label}`}
                    </div>
                    <RepresentatieFormulier
                      key={`${child.doeltype}-${bewerkRij.index}`}
                      typeMeta={childMeta}
                      dataMeta={dataMeta}
                      initialData={vk.rijen[bewerkRij.index].item}
                      materieel={materieelProps(vk, childMeta, vk.rijen[bewerkRij.index])}
                      onSaved={() => { setBewerkRij(null); fetchEntity(); }}
                      onCancel={() => setBewerkRij(null)}
                      entiteitId={id}
                      entiteitIdKolom={childMeta.entiteitIDKolom}
                      isEnkelvoudig={false}
                    />
                  </div>
                )}
              </div>
                );
              })()
            ) : null}

            {/* Uitgeklapte historische versies */}
            {heeftHistorie && historieTonen && (
              <div style={{ marginTop: "0.5rem", paddingLeft: "0.5rem", borderLeft: "2px solid var(--cg-grijs, #ccc)" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--cg-donkergrijs)", marginBottom: "0.25rem" }}>
                  Historische versies ({alleHistorischeVersies.length})
                </div>
                {alleHistorischeVersies.map((versie, vi) => {
                  const tOpvoer = versie._data_opvoer ? tUitRegistratieTijdstip(versie._data_opvoer) : null;
                  const tAfvoer = versie._data_afvoer ? tUitRegistratieTijdstip(versie._data_afvoer) : null;
                  const dataVersie = versie._data_versie;
                  // Toon inhoudsvelden als compacte key=value reeks
                  const veldWaarden = inhoudsvelden
                    .map((v) => ({ naam: v.naam, waarde: versie[v.naam] }))
                    .filter((v) => v.waarde != null && v.waarde !== "");
                  return (
                    <div
                      key={vi}
                      style={{
                        padding: "0.375rem 0.625rem",
                        marginBottom: "0.25rem",
                        border: "1px dashed var(--cg-grijs, #ccc)",
                        borderRadius: "4px",
                        fontSize: "0.8125rem",
                        background: "var(--cg-lichtgrijs, #f8f9fa)",
                      }}
                    >
                      <span style={{ fontFamily: "monospace", fontSize: "0.6875rem", color: "var(--cg-donkergrijs)" }}>
                        {dataVersie != null && <>v{dataVersie} &middot; </>}
                        {tOpvoer != null && <>t={tOpvoer}</>}
                        {tAfvoer != null && <span style={{ color: "var(--cg-fout, #b91c1c)" }}> → afgevoerd t={tAfvoer}</span>}
                      </span>
                      {veldWaarden.length > 0 && (
                        <span style={{ marginLeft: "0.75rem", color: "var(--cg-tekst, #333)" }}>
                          {veldWaarden.map((v) => {
                            const lang = typeof v.waarde === "string" && v.waarde.length > 80 ? inhoudSamenvatting(v.waarde) : null;
                            return `${v.naam}: ${lang ? `(${lang})` : v.waarde}`;
                          }).join(" | ")}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Lege GE: mogelijkheid om nieuw record toe te voegen */}
            {actueleItems.length === 0 && nieuwGE !== child.doeltype && (
              <div style={{ display: "flex", alignItems: "center", gap: "1rem", padding: "0.5rem 0" }}>
                <span style={{ color: "var(--cg-donkergrijs)", fontSize: "0.875rem" }}>Geen records.</span>
                <button
                  type="button"
                  className="utrecht-button utrecht-button--secondary-action"
                  style={{ fontSize: "0.8125rem", padding: "0.25rem 0.75rem" }}
                  onClick={() => { setBewerkRij(null); setNieuwGE(child.doeltype); }}
                >
                  + {label} toevoegen
                </button>
              </div>
            )}

            {/* Nieuw record formulier */}
            {nieuwGE === child.doeltype && (
              <div style={{ marginTop: "0.5rem" }}>
                <RepresentatieFormulier
                  typeMeta={childMeta}
                  dataMeta={dataMeta}
                  initialData={null}
                  materieel={materieelProps(vk, childMeta, null, opvolging && vk.rijen.length > 0)}
                  onSaved={() => { setNieuwGE(null); setBewerkRij(null); fetchEntity(); }}
                  entiteitId={id}
                  entiteitIdKolom={childMeta.entiteitIDKolom}
                />
                <button
                  type="button"
                  className="utrecht-button utrecht-button--secondary-action"
                  style={{ fontSize: "0.8125rem", marginTop: "0.5rem" }}
                  onClick={() => setNieuwGE(null)}
                >
                  Annuleren
                </button>
              </div>
            )}

            {/* Meervoudig: knop om extra record toe te voegen; materieel enkelvoudig: een opvolger */}
            {!alsFormulier && actueleItems.length > 0 && nieuwGE !== child.doeltype && (
              <div style={{ paddingTop: "0.5rem" }}>
                <button
                  type="button"
                  className="utrecht-button utrecht-button--secondary-action"
                  style={{ fontSize: "0.8125rem", padding: "0.25rem 0.75rem" }}
                  onClick={() => { setBewerkRij(null); setNieuwGE(child.doeltype); }}
                >
                  {opvolging ? `+ Nieuw voorkomen ${label}` : `+ ${label} toevoegen`}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
