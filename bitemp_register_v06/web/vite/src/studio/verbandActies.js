// @ts-check
/**
 * verbandActies — in de Studio een kruisverband leggen, weghalen en opnieuw bevestigen, ook op een
 * deel van een element (17-12, 5b; koppelDeel.js). Werkt op de stores; de schermdelen staan in
 * Verbanden.jsx.
 */
import { getProfieltype } from "./profieltypeRegistry.js";
import { alsAfleiding } from "./sync/operaties.js";
import { uuidStam } from "./uuidAanvulling.js";
import { metVeldUuid } from "./veldUuid.js";
import { delenVan, linkIdVan, zoekUiteinde } from "./koppelDeel.js";

export const elementenVan = (profielId) => getProfieltype(profielId)?.useStore?.getState?.().elements || {};

/**
 * Een uiteinde zoals het bewaard wordt: het element waar het deel nu staat, en van het deel de
 * actuele naam en vingerafdruk. Een veld zonder uuid krijgt er hier een. Dat is geen inhoudelijke
 * wijziging: geen stempel en geen stap voor Ctrl+Z (zoals de uuid-aanvulling), wel een gewone
 * operatie in de sync.
 */
function uiteindeNu(ref) {
  const nu = zoekUiteinde(elementenVan(ref.profielId), ref);
  if (!nu.element || (ref.deel && !nu.nu)) return null;
  const uit = { profielId: ref.profielId, elementId: nu.element.id };
  if (!ref.deel) return uit;
  let deel = nu.nu;
  if (deel.soort === "veld" && !delenVan(nu.element).some((d) => d.soort === "veld" && d.id === deel.id && d.uuid)) {
    const met = metVeldUuid(nu.element, deel.naam, uuidStam());
    if (met) {
      const store = getProfieltype(ref.profielId).useStore;
      const t = store.temporal?.getState?.();
      t?.pause?.();
      try {
        alsAfleiding(() => store.getState().updateElement(nu.element.id, { compartimenten: met.element.compartimenten }));
      } finally {
        t?.resume?.();
      }
      deel = { ...deel, id: met.uuid };
    }
  }
  const { soort, id, naam, inhoud } = deel;
  return { ...uit, deel: { soort, id, naam, ...(inhoud ? { inhoud } : {}) } };
}

/**
 * Leg een kruisverband van → naar. Lag er al een tussen dezelfde twee (ook als een veld sindsdien
 * verhuisde), dan krijgt dat de nieuwe soort en richting.
 * @param {any} kruisStore - useKruisStore
 * @returns {string|null} het link-id, of null als een van de uiteinden niet bestaat
 */
export function legVerband(kruisStore, van, naar, soort) {
  const a = uiteindeNu(van), b = uiteindeNu(naar);
  if (!a || !b) return null;
  const id = linkIdVan(a, b);
  if (a.profielId === b.profielId && a.elementId === b.elementId) return null;
  const paar = new Set([id, linkIdVan(b, a)]);
  for (const l of kruisStore.getState().links) {
    if (l.id === id) continue;
    const [r, k] = [l.rij, l.kolom].map((x) => vast(x));
    if (r && k && paar.has(linkIdVan(r, k))) kruisStore.getState().verwijderLink(l.id);
  }
  kruisStore.getState().legLink(a, b, soort);
  return id;
}

/** Het uiteinde met het element waar het deel nu staat, zonder iets te wijzigen. */
function vast(ref) {
  const nu = zoekUiteinde(elementenVan(ref.profielId), ref);
  return nu.element ? { ...ref, elementId: nu.element.id, ...(ref.deel && nu.nu ? { deel: { ...ref.deel, id: nu.nu.id } } : {}) } : null;
}

/** Een verband op een gewijzigde regel klopt nog: de vingerafdruk van nu overnemen. */
export function bevestigVerband(kruisStore, link) {
  const [van, naar] = link.omgekeerd ? [link.kolom, link.rij] : [link.rij, link.kolom];
  return legVerband(kruisStore, van, naar, link.soort);
}
