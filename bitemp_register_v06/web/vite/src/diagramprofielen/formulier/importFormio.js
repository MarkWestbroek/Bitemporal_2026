// @ts-check
/**
 * importFormio — een form.io-bestand (tekst) → formulier-profiel coreModel, voor de import in de
 * Studio en voor scripts. De lezer zelf is `formioNaarLayout.js`; hier alleen het bestand
 * eromheen: JSON lezen, de naam uit de bestandsnaam, en door de adapter naar het profiel.
 *
 * De naam van een taakformulier in een GZAC-pakket is de bestandsnaam zonder `.form.json`; een
 * proceskoppeling wijst er met `formDefinitionName` naar. Die naam wordt hier ook de `code` van de
 * definitie, zodat een taak (`data.formulier`) hem terugvindt.
 */
import { formioNaarLayout } from "./formioNaarLayout.js";
import { layoutNaarFormulierModel } from "./adapter.js";

/** Bestandsnaam → naam van het formulier. @param {string} bestandsnaam */
export const naamUitBestand = (bestandsnaam) => String(bestandsnaam || "").split(/[\\/]/).pop().replace(/(\.form)?\.json$/i, "");

/**
 * @param {string} tekst de inhoud van het bestand
 * @param {string} [bestandsnaam]
 * @returns {{ model: ReturnType<typeof layoutNaarFormulierModel>, layout: any, verslag: ReturnType<typeof formioNaarLayout>["verslag"] }}
 */
export function formioNaarFormulierModel(tekst, bestandsnaam = "") {
  let formio;
  try {
    formio = JSON.parse(tekst);
  } catch (e) {
    throw new Error(`geen geldige JSON: ${/** @type {Error} */ (e).message}`);
  }
  if (!formio || typeof formio !== "object" || !Array.isArray(Array.isArray(formio) ? formio : formio.components)) {
    throw new Error("geen form.io-formulier: de lijst `components` ontbreekt");
  }
  const naam = naamUitBestand(bestandsnaam) || formio.title || formio.name || "Formulier";
  const { layout, verslag } = formioNaarLayout(formio, { naam });
  return { model: layoutNaarFormulierModel(layout, { naam, code: naam }), layout, verslag };
}

/** Voor de importknop van de Studio: alleen het model. */
export const importeerFormio = (tekst, bestandsnaam) => formioNaarFormulierModel(tekst, bestandsnaam).model;
