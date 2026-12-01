// @ts-check
/**
 * archimateKoppeling — stap 5 van "2026-07-23 Toegangsregel-profiel (ontwerp)":
 * begrippen, grondslag en doel van een Toegangsbeleid landen in het
 * ArchiMate-model, met kruisverbanden ernaartoe.
 *
 * Afbeelding (besluiten §4 van het plan, band met GEMMA):
 *   wat-begrip   → Business object   (begrippenkader boven het logisch model)
 *   wie-begrip   → Business rol
 *   grondslag    → Constraint        (wet- en regelgeving, motivatielaag)
 *   doel         → Goal              (doelbinding)
 *
 * Kruisverbanden (Koppelingen-matrix; kolom = bovenliggend):
 *   begrip-element  —komt voort uit→  Business object / rol
 *   policy          —komt voort uit→  Constraint (grondslag)
 *   policy          —realiseert→      Goal (doelbinding)
 *
 * De koppeling is **additief**: bestaande ArchiMate-elementen met dezelfde
 * naam en soort worden hergebruikt (het ArchiMate-model is van de gebruiker;
 * er wordt nooit iets verwijderd of hernoemd). Puur en testbaar: de aanroeper
 * levert de bestaande elementen en schrijft zelf naar de stores.
 *
 * **Het doel is een ArchiMate Goal** (besluit Mark 23-11, plan "2026-11-23 Doel als
 * kruisverband naar ArchiMate Goal"). `zoekDoel` zoekt het Goal bij `Doel:` op: op naam, of op
 * uuid als het beleid een uuid noemt. De uuid van het Goal (`data.uuid`) is de identiteit
 * waarop de bundel later bindt; de naam is de leesbare kopie.
 */
import { slug } from "../../toegangsspraak/woorden.js";
import { PROFIELTYPE_TOEGANGSREGELS } from "./adapter.js";

/** Profieltype-id van de ArchiMate-motoractiviteit (archimateActivity.jsx). */
export const PROFIELTYPE_ARCHIMATE = "archimate05";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (tekst) => String(tekst ?? "").trim().toLowerCase();

/**
 * Zoek het Goal bij het doel van een beleid in de bestaande ArchiMate-elementen.
 *
 * - `geen`: het beleid heeft geen doel.
 * - `gevonden`: precies één Goal, op naam (hoofdletterongevoelig) of op uuid.
 * - `onbekend`: geen Goal met die naam of uuid.
 * - `meerdere`: meer dan één Goal met die naam; de koppeling kiest dan niet.
 *
 * Een melding is geen fout: zolang het doel niet gekoppeld is, blijft de binding de naam.
 *
 * @param {{doel?: string|null}} beleid
 * @param {Array<{id: string, elementType: string, naam?: string, data?: {uuid?: string}}>} bestaand
 * @returns {{status: "geen"|"gevonden"|"onbekend"|"meerdere", opUuid?: boolean, goal?: {id: string, uuid: string|null, naam: string}, kandidaten?: Array<{id: string, uuid: string|null, naam: string}>, melding?: string}}
 */
export function zoekDoel(beleid, bestaand = []) {
  const doel = String(beleid?.doel ?? "").trim();
  if (!doel) return { status: "geen" };
  const goals = bestaand.filter((el) => el.elementType === "goal");
  const kort = (el) => ({ id: el.id, uuid: el.data?.uuid || null, naam: String(el.naam ?? "") });
  const opUuid = UUID.test(doel);
  const gevonden = goals.filter((el) => (opUuid ? norm(el.data?.uuid) === norm(doel) : norm(el.naam) === norm(doel))).map(kort);
  if (gevonden.length === 1) {
    const goal = gevonden[0];
    return goal.uuid
      ? { status: "gevonden", opUuid, goal }
      : { status: "gevonden", opUuid, goal, melding: `Het doel "${goal.naam}" is een Goal in het ArchiMate-model, maar dat Goal heeft nog geen uuid. De binding blijft daarom op de naam.` };
  }
  if (gevonden.length > 1) {
    return { status: "meerdere", opUuid, kandidaten: gevonden, melding: `Het doel "${doel}" komt ${gevonden.length} keer voor als Goal in het ArchiMate-model. Geef de Goals een eigen naam, of noem in het beleid de uuid van het bedoelde Goal.` };
  }
  return {
    status: "onbekend",
    opUuid,
    melding: opUuid
      ? `Het doel ${doel} is een uuid, maar er is geen Goal met die uuid in het ArchiMate-model.`
      : `Het doel "${doel}" staat niet als Goal in het ArchiMate-model. Het doel is dan vrije tekst en de binding blijft op de naam. Maak het Goal in het ArchiMate-model, of kies Koppel aan ArchiMate.`,
  };
}

/** Gewenste ArchiMate-elementen voor dit beleid (nog los van wat er al is). */
export function archimateElementenUit(beleid) {
  const gewenst = [];
  for (const begrip of beleid.begrippen) {
    gewenst.push({
      id: `arch:trg:${begrip.soort === "wie" ? "rol" : "bo"}:${slug(begrip.naam)}`,
      elementType: begrip.soort === "wie" ? "business-rol" : "business-object",
      naam: begrip.naam,
      bron: { soort: "begrip", naam: begrip.naam },
    });
  }
  if (beleid.grondslag) {
    gewenst.push({
      id: `arch:trg:wet:${slug(beleid.grondslag)}`,
      elementType: "constraint",
      naam: beleid.grondslag,
      bron: { soort: "grondslag" },
    });
  }
  if (beleid.doel) {
    gewenst.push({
      id: `arch:trg:doel:${slug(beleid.doel)}`,
      elementType: "goal",
      naam: beleid.doel,
      bron: { soort: "doel" },
    });
  }
  return gewenst;
}

/**
 * Bepaal wat er toegevoegd moet worden en welke kruisverbanden er horen,
 * gegeven de bestaande ArchiMate-elementen (hergebruik op soort + naam,
 * hoofdletter-ongevoelig).
 *
 * @param beleid   geparst Toegangsspraak-beleid
 * @param bestaand bestaande ArchiMate-elementen: Array<{id, elementType, naam}>
 * @returns {{ toeTeVoegen: Array, links: Array, meldingen: string[] }}
 *
 * Het doel loopt via `zoekDoel`: een gevonden Goal wordt hergebruikt (ook als het beleid de
 * uuid noemt). Bij meer dan één Goal met die naam, of bij een onbekende uuid, komt er geen Goal
 * en geen kruisverband bij, maar een melding: de koppeling raadt niet.
 */
export function koppelArchimate(beleid, bestaand = []) {
  const bestaandPerSleutel = new Map(
    bestaand.map((el) => [`${el.elementType}::${String(el.naam).toLowerCase()}`, el])
  );
  const toeTeVoegen = [];
  const links = [];
  const meldingen = [];
  const doel = zoekDoel(beleid, bestaand);

  const kolomVoor = (gewenstElement) => {
    const sleutel = `${gewenstElement.elementType}::${gewenstElement.naam.toLowerCase()}`;
    const hergebruik = bestaandPerSleutel.get(sleutel);
    if (hergebruik) return hergebruik.id;
    if (!toeTeVoegen.some((el) => el.id === gewenstElement.id)) {
      toeTeVoegen.push({ id: gewenstElement.id, elementType: gewenstElement.elementType, naam: gewenstElement.naam });
    }
    return gewenstElement.id;
  };

  for (const gewenstElement of archimateElementenUit(beleid)) {
    let kolomId;
    if (gewenstElement.bron.soort === "doel") {
      if (doel.status === "gevonden") kolomId = doel.goal.id;
      else if (doel.status === "meerdere" || doel.opUuid) {
        meldingen.push(doel.melding);
        continue;
      }
    }
    kolomId ??= kolomVoor(gewenstElement);
    const kolom = { profielId: PROFIELTYPE_ARCHIMATE, elementId: kolomId };
    if (gewenstElement.bron.soort === "begrip") {
      links.push({
        rij: { profielId: PROFIELTYPE_TOEGANGSREGELS, elementId: `trg:def:${slug(gewenstElement.bron.naam)}` },
        kolom,
        soort: "komt voort uit",
      });
    } else {
      links.push({
        rij: { profielId: PROFIELTYPE_TOEGANGSREGELS, elementId: "trg:policy" },
        kolom,
        soort: gewenstElement.bron.soort === "doel" ? "realiseert" : "komt voort uit",
      });
    }
  }
  return { toeTeVoegen, links, meldingen };
}
