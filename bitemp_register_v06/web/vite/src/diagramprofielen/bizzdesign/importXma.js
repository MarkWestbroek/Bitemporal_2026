// @ts-check
/**
 * importXma — de Studio-kant van de Bizzdesign-lezer: bestand → modelkeuze → puur-uml-model.
 * Gebruikt door `koppeling.importBestand` van het puur-uml-profiel (puurUmlActivity.jsx).
 * Leest alleen; het bestand verlaat de browser niet.
 */
import { maakXmaLezer } from "./xmaLezer.js";
import { xmaNaarPuurUml } from "./xmaNaarPuurUml.js";
import { sleutelUitNaam } from "./bizzHulp.js";
import { vraagKeuze, toonMelding } from "../../studio/naamDialog.jsx";

/** Stukgrootte bij het decoderen: een pakket kan honderden MB zijn. */
const STUK = 4 << 20;

/**
 * Bytes → gelezen pakket, in stukken (één tekst van het hele bestand past niet altijd in een
 * string). Alleen de inhoud van de UML-modellen wordt gelezen.
 * @param {ArrayBuffer} bytes
 */
export function leesXmaBytes(bytes, opties = { wilModel: (m) => m.taal === "UML" }) {
  const lezer = maakXmaLezer(opties);
  const decoder = new TextDecoder("utf-8");
  const alles = new Uint8Array(bytes);
  for (let i = 0; i < alles.length; i += STUK) lezer.voer(decoder.decode(alles.subarray(i, i + STUK), { stream: true }));
  lezer.voer(decoder.decode());
  return lezer.resultaat();
}

/**
 * @param {ArrayBuffer} bytes
 * @param {string} [bestandsnaam]
 * @returns {Promise<{diagramTypeId:string, elements:Record<string,any>, diagrams:Record<string,any>}|null>}
 */
export async function importeerXmaAlsPuurUml(bytes, bestandsnaam = "") {
  const pakket = leesXmaBytes(bytes);
  const uml = pakket.modellen.filter((m) => m.taal === "UML");
  if (!uml.length) {
    const talen = [...new Set(pakket.modellen.map((m) => m.taal))].join(", ") || "geen";
    await toonMelding({ titel: "Geen UML in dit pakket", tekst: `Dit Bizzdesign-pakket bevat geen UML-model (wel: ${talen}). ArchiMate en BPMN kan de import nog niet lezen.` });
    return null;
  }
  let model = uml[0];
  if (uml.length > 1) {
    const keuze = await vraagKeuze({
      titel: `Bizzdesign-model importeren${bestandsnaam ? ` — ${bestandsnaam}` : ""}`,
      label: `UML-model — ${uml.length} in het pakket "${pakket.naam}"`,
      opties: uml.map((m) => ({ waarde: m.id, label: [...m.pad, m.naam].join(" / ") })).sort((a, b) => a.label.localeCompare(b.label)),
      bevestig: "Importeer",
      zoekbaar: true,
    });
    if (!keuze) return null;
    model = uml.find((m) => m.id === keuze) || model;
  }
  const uit = xmaNaarPuurUml(model, { sleutel: sleutelUitNaam(pakket.naam) });
  const v = uit.verslag;
  const overgeslagen = Object.entries(v.overgeslagen);
  if (overgeslagen.length || v.meldingen.length) {
    await toonMelding({
      titel: "Import met weglatingen",
      tekst:
        `${v.elementen} elementen, ${v.connectoren} relaties, ${v.diagrammen} diagrammen gelezen.\n` +
        (overgeslagen.length ? `Niet in puur-uml, overgeslagen:\n${overgeslagen.map(([soort, n]) => `  • ${soort}: ${n}`).join("\n")}\n` : "") +
        v.meldingen.join("\n"),
    });
  }
  return { diagramTypeId: uit.diagramTypeId, elements: uit.elements, diagrams: uit.diagrams };
}
