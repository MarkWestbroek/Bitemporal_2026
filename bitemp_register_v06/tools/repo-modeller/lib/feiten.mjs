// feiten.mjs — het feitenmodel: één graaf van knopen en verbanden, onafhankelijk van de
// programmeertaal van de repo. Elk feit draagt zijn bron (bestand, regel), zodat een element in
// het Omnium-project kan zeggen waar het vandaan komt. Zie het plan, §3.1.
//
// Een id is `<soort>:<sleutel>` en hangt alleen af van de inhoud van de repo, niet van de
// volgorde van lezen. Zo geeft een tweede run op een nieuwere commit dezelfde id's (delta).

/** @typedef {{bestand: string, regel?: number}} Bron */

export class Feiten {
  constructor() {
    /** @type {Map<string, {id: string, soort: string, sleutel: string, bron: Bron|null, afleiding: "vast"|"AI"}>} */
    this.knopen = new Map();
    this.verbanden = [];
    this.meldingen = [];
  }

  /** Voegt een knoop toe, of vult een bestaande aan (latere lezers mogen gegevens bijzetten). */
  knoop(soort, sleutel, gegevens = {}, bron = null) {
    const id = `${soort}:${sleutel}`;
    const oud = this.knopen.get(id);
    // id, soort en sleutel staan ná de gegevens: een veld `soort` in de gegevens overschrijft ze niet.
    this.knopen.set(id, { ...(oud || {}), ...gegevens, id, soort, sleutel, bron: oud?.bron || bron, afleiding: "vast" });
    return id;
  }

  verband(soort, van, naar, gegevens = {}, bron = null) {
    if (this.verbanden.some((v) => v.soort === soort && v.van === van && v.naar === naar && (v.naam || "") === (gegevens.naam || ""))) return;
    this.verbanden.push({ soort, van, naar, ...gegevens, bron, afleiding: "vast" });
  }

  /** Iets wat een lezer niet kon lezen of niet vond; komt in het rapport. */
  meld(lezer, tekst, bron = null) {
    this.meldingen.push({ lezer, tekst, bron });
  }

  soort(soort) {
    return [...this.knopen.values()].filter((k) => k.soort === soort);
  }

  vanuit(id, soort) {
    return this.verbanden.filter((v) => v.van === id && (!soort || v.soort === soort));
  }

  toJSON() {
    const knopen = [...this.knopen.values()].sort((a, b) => a.id.localeCompare(b.id));
    return { formaat: "repo-modeller-feiten", versie: 1, knopen, verbanden: this.verbanden, meldingen: this.meldingen };
  }
}

/** Naam → stuk van een id of bestandsnaam: kleine letters, cijfers en streepjes. */
export const slug = (tekst) => String(tekst).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";

/** Bron als tekst: `pad/naar/bestand.py:12`. */
export const bronTekst = (bron) => (bron ? `${bron.bestand}${bron.regel ? `:${bron.regel}` : ""}` : "");
