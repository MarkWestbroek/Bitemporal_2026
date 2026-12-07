// @ts-check
/**
 * importQea — de Studio-kant van de EA-lezer: bestand → pakketkeuze → model.
 * Gebruikt door `koppeling.importBestand` van het puur-uml-profiel
 * (puurUmlActivity.jsx). Leest alleen; het bestand verlaat de browser niet.
 */
import { openQea, leesPakketten, leesBron } from "./qeaLezer.js";
import { qeaNaarPuurUml } from "./qeaNaarPuurUml.js";
import { qeaNaarActivity } from "./qeaNaarActivity.js";
import { qeaNaarUsecase } from "./qeaNaarUsecase.js";
import { qeaNaarMim } from "./qeaNaarMim.js";
import { xmi11NaarQea } from "./xmi11NaarQea.js";
import { pakketPad } from "./qeaHulp.js";
import { vraagKeuze, toonMelding } from "../../studio/naamDialog.jsx";

/**
 * @param {ArrayBuffer} bytes
 * @param {string} [bestandsnaam]
 * @returns {Promise<{diagramTypeId:string, elements:Record<string,any>, diagrams:Record<string,any>}|null>}
 */
export function importeerQeaAlsPuurUml(bytes, bestandsnaam = "") {
  return importeerQea(bytes, bestandsnaam, qeaNaarPuurUml, "puur-uml");
}

/** Zelfde, maar alleen de activiteitendiagrammen → activity-profiel. */
export function importeerQeaAlsActivity(bytes, bestandsnaam = "") {
  return importeerQea(bytes, bestandsnaam, qeaNaarActivity, "activity");
}

/** Zelfde, maar alleen de use case-diagrammen → use case-profiel. */
export function importeerQeaAlsUsecase(bytes, bestandsnaam = "") {
  return importeerQea(bytes, bestandsnaam, qeaNaarUsecase, "use case");
}

/** Zelfde, naar het MIM-profiel (stereotypen MIM::/MIG::, tagged values → properties). */
export function importeerQeaAlsMim(bytes, bestandsnaam = "") {
  return importeerQea(bytes, bestandsnaam, qeaNaarMim, "MIM");
}

/** Is dit een EA-repository (op naam of op de SQLite-kop)? */
export function isQeaBestand(bytes, bestandsnaam = "") {
  if (/\.qeax?$/i.test(bestandsnaam)) return true;
  const kop = new Uint8Array(bytes).subarray(0, 15);
  return new TextDecoder().decode(kop) === "SQLite format 3";
}

/**
 * @param {ArrayBuffer} bytes
 * @param {string} bestandsnaam
 * @param {(bron: any, opties: {packageId: number}) => {diagramTypeId: string, elements: any, diagrams: any, verslag: any}} vertaal
 * @param {string} profielLabel
 */
async function importeerQea(bytes, bestandsnaam, vertaal, profielLabel) {
  const db = await openQea(bytes);
  try {
    const pakketten = leesPakketten(db);
    // Keuzelijst: pad per pakket, wortel(s) eerst; diep genest leest als "a / b / c".
    const opties = pakketten
      .map((p) => ({ waarde: String(p.Package_ID), label: pakketPad(pakketten, p.Package_ID) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const keuze = await vraagKeuze({
      titel: `EA-pakket importeren${bestandsnaam ? ` — ${bestandsnaam}` : ""}`,
      label: `Pakket (met deelpakketten) — ${pakketten.length} pakketten in het bestand`,
      opties,
      bevestig: "Importeer",
      zoekbaar: true,
    });
    if (!keuze) return null;
    const packageId = Number(keuze);
    const bron = leesBron(db, packageId);
    const model = vertaal(bron, { packageId });
    const v = model.verslag;
    const overgeslagen = Object.entries(v.overgeslagen);
    if (overgeslagen.length) {
      await toonMelding({
        titel: "Import met weglatingen",
        tekst:
          `${v.elementen} elementen, ${v.connectoren} connectoren, ${v.diagrammen} diagrammen gelezen.\n` +
          `Niet in ${profielLabel}, overgeslagen:\n` +
          overgeslagen.map(([soort, n]) => `  • ${soort}: ${n}`).join("\n") +
          `

Alle diagramsoorten tegelijk, met de EA-boom als mappen: in Modelleren via Bestand → Importeer Sparx EA (.qea)…`,
      });
    }
    return { diagramTypeId: model.diagramTypeId, elements: model.elements, diagrams: model.diagrams };
  } finally {
    db.close();
  }
}

/**
 * EA-bestand → puur-uml: een .qea (SQLite) of EA's **XMI 1.1**-export (`xmi11NaarQea.js`, Mark
 * 07-12). Het XMI-bestand gaat door dezelfde lezer als de .qea; met meer dan één pakket kies je
 * er een, net als bij de .qea. EA schrijft XMI 1.1 in windows-1252 (staat in de XML-kop).
 * @param {ArrayBuffer} bytes
 * @param {string} [bestandsnaam]
 */
export async function importeerEaAlsPuurUml(bytes, bestandsnaam = "") {
  if (isQeaBestand(bytes, bestandsnaam)) return importeerQeaAlsPuurUml(bytes, bestandsnaam);
  const kop = new TextDecoder("latin1").decode(new Uint8Array(bytes).subarray(0, 200));
  const codering = /encoding="([^"]+)"/i.exec(kop)?.[1] || "utf-8";
  let tekst;
  try {
    tekst = new TextDecoder(codering).decode(bytes);
  } catch {
    tekst = new TextDecoder("utf-8").decode(bytes);
  }
  const { bron, wortelPakket } = xmi11NaarQea(tekst);
  const pakketten = bron.t_package;
  let packageId = wortelPakket;
  if (pakketten.length > 1) {
    const keuze = await vraagKeuze({
      titel: `EA-pakket importeren${bestandsnaam ? ` — ${bestandsnaam}` : ""}`,
      label: `Pakket (met deelpakketten) — ${pakketten.length} pakketten in het bestand`,
      opties: pakketten
        .map((p) => ({ waarde: String(p.Package_ID), label: pakketPad(pakketten, p.Package_ID) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      bevestig: "Importeer",
      zoekbaar: true,
    });
    if (!keuze) return null;
    packageId = Number(keuze);
  }
  const model = qeaNaarPuurUml(bron, { packageId });
  const overgeslagen = Object.entries(model.verslag.overgeslagen);
  if (overgeslagen.length) {
    await toonMelding({
      titel: "Import met weglatingen",
      tekst:
        `${model.verslag.elementen} elementen, ${model.verslag.connectoren} connectoren, ${model.verslag.diagrammen} diagrammen gelezen.\n` +
        `Niet in puur-uml, overgeslagen:\n` +
        overgeslagen.map(([soort, n]) => `  • ${soort}: ${n}`).join("\n"),
    });
  }
  return { diagramTypeId: model.diagramTypeId, elements: model.elements, diagrams: model.diagrams };
}
