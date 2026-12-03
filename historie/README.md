# Historie

Hier staat het begin van het project en de weg naar de eerdere versies.

## Het begin: het bitemporele patroon in SQL

[`hrv4-sql/`](hrv4-sql/) bevat de SQL waarmee het idee in januari 2026 is uitgeprobeerd, nog zonder
applicatiecode: tabellen voor `registratie` en `wijziging`, testgegevens, en de query's en views
die de toestand op een peiltijdstip reconstrueren (niet ongedaan gemaakte wijzigingen, opvoer en
afvoer). De bestanden zijn genummerd in de volgorde waarin ze zijn opgebouwd.

- De map zelf is de SQLite-variant (`HRv4.db` is de database).
- [`hrv4-sql/postgres/`](hrv4-sql/postgres/) bevat wat voor PostgreSQL anders is: de
  `create table`, de uit Enterprise Architect gegenereerde DDL en de notitie `tijdreizen.md`.
  De overige query's zijn voor beide gelijk. `tijdreizen.md` noemt nog de oude mapnamen.

## Eerdere versies (v01–v05)

De handgeschreven Go-API waarmee het register begon (`bitemporal_go_API_v01`) en haar opvolgers
tot en met v05 staan sinds 3 december 2026 niet meer in deze repo. Ook het procesmotor-experiment
`process_engine_v01` is daarheen verhuisd. Ze zijn op twee manieren terug te vinden:

- **in deze repo**, onder de tag `archief/v01-v05`: de volledige toestand van vóór de opruiming.
  Eén map terughalen: `git checkout archief/v01-v05 -- bitemporal_go_API_v05`;
- **in de privé-repo `Bitemporal_2026-archief`**: alleen de oude mappen, met hun eigen
  geschiedenis (115 commits).

De ontwerpdocumenten van de procesmotor waar de huidige code nog naar verwijst, staan in
[`bitemp_register_v06/docs/ontwerpgedachten/process-engine-v01/`](../bitemp_register_v06/docs/ontwerpgedachten/process-engine-v01/).

De actieve versie is [`bitemp_register_v06/`](../bitemp_register_v06/).
