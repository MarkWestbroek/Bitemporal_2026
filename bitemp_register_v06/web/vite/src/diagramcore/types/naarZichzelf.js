// @ts-check
/**
 * naarZichzelf — mag een relatie van dit type van een element naar hetzelfde element lopen?
 * (M3 `ElementType.naarZichzelf`, 06-12-2026.)
 *
 * Standaard ja, als de verbindingsregels het type van het element als bron én als doel toelaten:
 * een associatie van een klasse naar zichzelf (bovenliggend/onderliggend), een zelf-aanroep in
 * een sequence. Een type zet `naarZichzelf: false` waar dat geen betekenis heeft; een
 * specialisatie (aard) mag het standaard niet, want niets is een soort van zichzelf.
 *
 * Eén regel voor het canvas (materialiseerConnectoren.passendOpType) en voor een plan van de
 * assistent of de MCP (assistentKern.controleerPlan). Tot 06-12 weigerde alleen het plan elke
 * zelfrelatie, tenzij de taal `assistent.zelfVerbindingen` zette; het canvas liet alles toe.
 * Puur.
 *
 * @param {{naarZichzelf?: boolean, aard?: string}|null|undefined} connectorType
 * @returns {boolean}
 */
export function magNaarZichzelf(connectorType) {
  if (typeof connectorType?.naarZichzelf === "boolean") return connectorType.naarZichzelf;
  return connectorType?.aard !== "specialisatie";
}
