// Van het open-databestand van het Rijks ICT-dashboard naar het domein `rijksict`.
// Zuivere functies, zonder netwerk: zie normaliseer.test.mjs en docs/demo-rijksict/README.md.
//
// De bron is rommelig (vrije tekst, lege velden, rapportages door elkaar). Wat hier gebeurt is
// terugbrengen tot vaste waarden en een paar getallen afleiden; er wordt niets bij verzonnen.
// Waar de bron niets zegt, is de waarde `onbekend` of leeg.

const STATUS = {
  "afgerond": "afgerond", "in uitvoering": "in_uitvoering", "geannuleerd": "geannuleerd",
  "in heroriëntatie": "in_herorientatie", "nog niet gestart": "nog_niet_gestart",
};
const SOORT = ["vernieuwing", "legacy", "onderhoud", "nieuwe_dienstverlening", "innovatie", "doorontwikkeling"];
const LEEG = new Set(["", "-", "nvt", "n.v.t.", "n.v.t", "null", "onbekend"]);

const schoon = (v) => (v == null ? "" : String(v).trim());
const ofLeeg = (v) => (LEEG.has(schoon(v).toLowerCase()) ? null : schoon(v));

export function status(v) { return STATUS[schoon(v).toLowerCase()] || null; }

export function soortActiviteit(v) {
  const s = schoon(v).toLowerCase().replace(/\s+/g, "_");
  return SOORT.includes(s) ? s : "onbekend";
}

export function jaNee(v) {
  const s = schoon(v).toLowerCase();
  return s === "ja" ? "ja" : s === "nee" ? "nee" : "onbekend";
}

/**
 * De ontwikkelwijze is in de bron een lijst met puntkomma's, maar ook vrije tekst
 * ("combinatie van waterval en agile"). We zoeken de vier bekende wijzen in de tekst:
 * precies één → die; meer → gemengd; geen → onbekend.
 */
export function ontwikkelwijze(v) {
  const s = schoon(v).toLowerCase();
  if (/agifall/.test(s)) return "gemengd";
  const gevonden = [
    /agile|scrum|safe/.test(s) && "agile",
    /waterval/.test(s) && "waterval",
    /devops/.test(s) && "devops",
    /standaard\s*product/.test(s) && "standaardproduct",
  ].filter(Boolean);
  if (gevonden.length === 0) return "onbekend";
  return gevonden.length === 1 ? gevonden[0] : "gemengd";
}

/** Een bedrag in miljoenen euro; de bron geeft tekst ("54.8") of een getal. Geen getal → null. */
export function bedrag(v) {
  if (v == null || schoon(v) === "") return null;
  const n = Number(schoon(v).replace(",", "."));
  // Twee decimalen: de bron bevat rekenruis (58.379999999999995).
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Een datum als JJJJ-MM-DD, of null. */
export function datum(v) {
  const m = schoon(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Hele maanden tussen twee datums (JJJJ-MM-DD); null als er een ontbreekt. */
export function maandenTussen(van, tot) {
  if (!van || !tot) return null;
  const [j1, m1, d1] = van.split("-").map(Number);
  const [j2, m2, d2] = tot.split("-").map(Number);
  return (j2 - j1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

const eersteGetal = (r, sleutels) => {
  for (const k of sleutels) { const b = bedrag(r[k]); if (b != null) return b; }
  return null;
};
const rond1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * De rapportages van een project, op datum, met de bedragen eruit gelicht. De bron heeft per
 * bedrag een gecorrigeerde kolom ("(correct)") en een oudere; de gecorrigeerde gaat voor.
 */
export function rapportages(project) {
  return (project["Doorlooptijd en Kosten"] || [])
    .map((r) => ({
      rapportagedatum: datum(r.Datum),
      soort_actie: ofLeeg(r["Soort actie"]),
      geschatte_kosten: eersteGetal(r, ["Actueel totaal projectkosten (correct)", "Actueel geschat totale projectkosten"]),
      werkelijke_kosten: eersteGetal(r, ["Daadwerkelijk totale projectenkosten (correct)", "Daadwerkelijk totale projectkosten"]),
      geschatte_einddatum: datum(r["Actueel geschatte einddatum"]),
      reden_herijking: ofLeeg(r["Reden herijking"]),
      _intern: eersteGetal(r, ["Daadwerkelijk intern personeel (correct)", "Daadwerkelijk intern personeel (nieuw)"]),
      _extern: eersteGetal(r, ["Daadwerkelijk extern personeel (correct)", "Daadwerkelijk extern personeel (nieuw)"]),
    }))
    .filter((r) => r.rapportagedatum)
    .sort((a, b) => a.rapportagedatum.localeCompare(b.rapportagedatum));
}

/** Wie het werk overwegend doet, naar het aandeel extern in de werkelijke personeelskosten. */
export function realisatie(aandeelExternPct) {
  if (aandeelExternPct == null) return "onbekend";
  if (aandeelExternPct <= 33) return "overwegend_intern";
  if (aandeelExternPct >= 67) return "overwegend_extern";
  return "gemengd";
}

/** De stand van de laatste rapportage en wat daaruit volgt. */
export function kosten(startdatum, reeks) {
  if (reeks.length === 0) return { aantal_rapportages: 0, aandeel_extern_pct: null };
  const laatste = reeks[reeks.length - 1];
  const metSchatting = reeks.filter((r) => r.geschatte_kosten != null && r.geschatte_kosten > 0);
  const metEinddatum = reeks.filter((r) => r.geschatte_einddatum);
  const eerste = metSchatting[0]?.geschatte_kosten ?? null;
  const nu = [...metSchatting].pop()?.geschatte_kosten ?? null;
  const einde = [...metEinddatum].pop()?.geschatte_einddatum ?? null;
  const personeel = [...reeks].reverse().find((r) => (r._intern ?? 0) + (r._extern ?? 0) > 0);
  return {
    geschatte_kosten: nu,
    werkelijke_kosten: [...reeks].reverse().find((r) => r.werkelijke_kosten != null)?.werkelijke_kosten ?? null,
    eerste_schatting: eerste,
    kostenontwikkeling_pct: eerste && nu != null ? rond1(((nu - eerste) / eerste) * 100) : null,
    geschatte_einddatum: einde,
    doorlooptijd_maanden: maandenTussen(startdatum, einde),
    uitloop_maanden: metEinddatum.length ? maandenTussen(metEinddatum[0].geschatte_einddatum, einde) : null,
    aandeel_extern_pct: personeel ? rond1(((personeel._extern ?? 0) / ((personeel._intern ?? 0) + (personeel._extern ?? 0))) * 100) : null,
    aantal_rapportages: reeks.length,
    _laatsteDatum: laatste.rapportagedatum,
  };
}

const zonderLeeg = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v != null && !k.startsWith("_")));

/**
 * Eén project uit de bron → de gegevenselementen van `IctProject`. Geeft null als het project
 * geen naam, ministerie of bekende status heeft (dat kan het register niet opvoeren).
 */
export function normaliseerProject(p) {
  const a = (p.Algemeen || [])[0] || {};
  const ps = (p["Peildatum en Status"] || [])[0] || {};
  const naam = ofLeeg(p.Naam);
  const ministerie = ofLeeg(p.Ministerie);
  const st = status(ps.Status);
  if (!naam || !ministerie || !st) return null;
  const startdatum = datum(a.Startdatum);
  const reeks = rapportages(p);
  const k = kosten(startdatum, reeks);
  const doel = ofLeeg(a.Doelstelling);
  return {
    sleutel: `${naam}|${ministerie}|${startdatum || ""}`,
    projectgegevens: zonderLeeg({
      naam, ministerie,
      organisatie: ofLeeg(a.Organisatie) || ofLeeg(a["Zelfstandig bestuursorgaan"]),
      onderwerp: ofLeeg(a.Onderwerp),
      soort_activiteit: soortActiviteit(a["Soort ICT-activiteit"]),
      startdatum,
      startjaar: startdatum ? Number(startdatum.slice(0, 4)) : null,
      doelstelling: doel && doel.length > 2000 ? `${doel.slice(0, 1999)}…` : doel,
      acict_advies: schoon(a["Heeft AcICT-advies gehad"]).toLowerCase() === "ja" ? true : schoon(a["Heeft AcICT-advies gehad"]).toLowerCase() === "nee" ? false : null,
    }),
    projectaanpak: { maatwerk: jaNee(a.Maatwerk), ontwikkelwijze: ontwikkelwijze(a.Ontwikkelwijze), realisatie: realisatie(k.aandeel_extern_pct) },
    projectstatus: zonderLeeg({ status: st, peildatum: datum(ps.Peildatum) }),
    projectkosten: zonderLeeg(k),
    rapportages: reeks.map(zonderLeeg),
    ontwikkelpartijen: (p.Ontwikkelpartijen || [])
      .map((o) => zonderLeeg({ partijnaam: ofLeeg(o.Ontwikkelpartij), rol: ofLeeg(o.Rol), intern_extern: ofLeeg(o["Intern/extern"])?.toLowerCase() }))
      .filter((o) => o.partijnaam),
  };
}

/** De registratie die één genormaliseerd project opvoert (één registratie per project). */
export function registratieVoor(project, opmerking) {
  const P = "$nieuw.p";
  const metId = (o) => ({ ictproject_id: P, ...o });
  return {
    registratie: { registratietype: "registratie", opmerking },
    wijzigingen: [
      { opvoer: { ictproject: { id: P } } },
      { opvoer: { projectgegevens: metId(project.projectgegevens) } },
      { opvoer: { projectaanpak: metId(project.projectaanpak) } },
      { opvoer: { projectstatus: metId(project.projectstatus) } },
      { opvoer: { projectkosten: metId(project.projectkosten) } },
      ...project.rapportages.map((r) => ({ opvoer: { rapportage: metId(r) } })),
      ...project.ontwikkelpartijen.map((o) => ({ opvoer: { ontwikkelpartij: metId(o) } })),
    ],
  };
}
