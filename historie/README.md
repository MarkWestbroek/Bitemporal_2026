# Historie

Hier staat het begin van het project en de weg naar de eerdere versies.

## Van register-POC naar modelleeromgeving

Het project begon met de vraag hoe gegevens zodanig kunnen worden vastgelegd
dat zowel hun **registratiegeschiedenis** als hun **geldigheid in de
werkelijkheid** opvraagbaar blijft. Het register gebruikt daarvoor twee
tijdsdimensies:

- **formele tijd**: wanneer werd iets geregistreerd, gecorrigeerd of afgevoerd;
- **materiële tijd**: vanaf en tot wanneer geldt het gegeven in de werkelijkheid.

Commando's leggen registraties en wijzigingen vast; query's reconstrueren de
gewenste toestand op een formeel tijdstip. Dat sluit aan op een
CQRS-benadering: schrijven bewaart de betekenisvolle registratiehandeling en
lezen levert een daarvan afgeleide toestand. Generiek materieel queryen is nog
vervolgwerk; ook consistente samengestelde reads staan op de hardeningbacklog.
Correcties en ongedaanmakingen blijven onderdeel van de audit trail.

De gegevensdefinitie kwam aanvankelijk uit een aangevuld UML-klassediagram: een
dun profiel boven op UML met concretere concepten voor **entiteit**,
**gegevenselement**, **relatie**, **referentielijst** en
**referentielijstitem**, aangevuld met afgeleide velden en validatieregels. In
dit project heet dat het **canonieke model**.

Vervolgens werd dat model de directe bron voor meer dan alleen tabellen:

- dynamische REST- en GraphQL-API's en OpenAPI-documentatie;
- invoer- en uitvoergegevens van DMN-beslissingen;
- gegevens in BPMN-events, in het bijzonder messages en signals;
- schema-gedreven invoer, validatie, referentielijsten en formulieren;
- codegeneratie, diagrammen, tijdlijnen en andere visualisaties.

Om meerdere modelsoorten op dezelfde manier te kunnen beschrijven is een
**metametamodel (MMM)** toegevoegd. Daardoor is de diagrammotor niet meer
gebonden aan één UML-profiel: een profiel definieert zelf zijn elementtypen,
relaties, eigenschappen, vormen en regels. Dezelfde motor ondersteunt nu onder
meer het canonieke model, UML, MIM, OpenAPI, ERD, ArchiMate, SysML, BPMN, DMN,
CMMN, state machines, activity-, sequence- en use-casediagrammen. Met de
profiel-editor en profiel-ontwerper kunnen ook eigen modelprofielen worden
gemaakt.

Dat maakt v06 feitelijk een compacte online IDE: **Omnium Studio** brengt
modelleren, projectstructuur, modelprofielen, API's, beslissingen, processen,
berichten, formulieren, registerinhoud en beheer bijeen in één werkbank.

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
