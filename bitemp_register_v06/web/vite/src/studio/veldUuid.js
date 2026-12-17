// @ts-check
/**
 * veldUuid — een veld een uuid geven op het moment dat iemand er een kruisverband op legt (17-12,
 * 5b; afspraak met M3-MOF). Velden van het canonieke model hebben er al een (uuidAanvulling.js);
 * in andere talen is de naam anders het enige houvast, en die breekt bij hernoemen. Er wordt niet
 * vooraf aangevuld.
 *
 * Dezelfde afleiding als de aanvulling (`afgeleideUuidMaker`): stamproject, element, compartiment en
 * de naam van dat moment. Twee clients, of een branch en zijn MAIN, komen zo op dezelfde uuid uit.
 *
 * Puur.
 */
import { afgeleideUuidMaker } from "../diagramprofielen/canoniek-uml/uuids.js";

/**
 * @param {any} element
 * @param {string} naam - naam van een veld zonder uuid
 * @param {string|null|undefined} stam - id van het stamproject (een branch: zijn MAIN)
 * @returns {{element: any, uuid: string}|null} het element met de uuid op dat veld; null als er geen
 *   veld zonder uuid met die naam is
 */
export function metVeldUuid(element, naam, stam) {
  const maak = afgeleideUuidMaker(stam || "lokaal");
  const bezet = new Set((element?.compartimenten || []).flatMap((c) => (c.velden || []).map((v) => v?.data?.uuid)).filter(Boolean));
  let uuid = "";
  const compartimenten = (element?.compartimenten || []).map((c) => {
    const i = uuid ? -1 : (c.velden || []).findIndex((v) => v?.naam === naam && !v.data?.uuid);
    if (i < 0) return c;
    const elementUuid = element.data?.uuid || element.id;
    for (let n = 1; !uuid || bezet.has(uuid); n++) uuid = maak({ elementUuid, compartiment: c.compartmentType, veld: { naam: n > 1 ? `${naam}#${n}` : naam } });
    return { ...c, velden: c.velden.map((v, j) => (j === i ? { ...v, data: { ...(v.data || {}), uuid } } : v)) };
  });
  return uuid ? { element: { ...element, compartimenten }, uuid } : null;
}
