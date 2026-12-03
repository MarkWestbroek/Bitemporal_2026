# TOGAF-profiel (`togaf05`)

Het TOGAF Enterprise Metamodel als M2-profiel (opdracht Mark, 03-12-2026). Los van het
ArchiMate-profiel; de overlap staat per element als kruisverband.

## Bron

Marks UML-tekening van het metamodel in Enterprise Architect (XMI 1.1-export, niet in de repo: de
repo is publiek en de definitieteksten zijn van The Open Group). Uit de XMI:

- **36 entiteiten**, het domein uit de kaders op het hoofddiagram: algemeen 9 (General Entities,
  met Business Rule erbij, dat los staat), business 18, data 3, applicatie 3, technologie 3. Role
  staat niet in het metamodel.
- **44 genoemde associaties** → 28 relatiesoorten, want een naam kan bij meer paren horen
  (*influences* 6×, *delivers* 4×, *uses* 5×, *serves* 3×, *enables*, *resolves*). Elke soort
  heeft precies de paren uit het metamodel als verbindingsregels.
- **5 realisaties** (in de XMI een dependency «Realisation») → relatiesoort *realizes*.
- **1 naamloze associatie** (Service Quality — Contract) → *associatie*.
- Weggelaten: de klassen uit de presentatiediagrammen (EARootClass, CommunicationNetwork1/2,
  Node1, Location1, SystemSoftware1, Shared Server) en twee stubs. Generalisaties zijn er niet.

De richting van een relatie volgt de zin ("Driver *creates* Goal", "Logical Technology Component
*provides platform for* Business Service"). In de XMI staat de richting meestal open en staan de
uiteinden soms andersom; die keuzes staan in `metamodel.js`.

## Komt overeen met (ArchiMate)

Elke entiteit heeft de eigenschap *komt overeen met (ArchiMate)*: een `element-verwijzing` naar een
element in een ArchiMate-model (`profielen: ["archimate05"]`), met koppelsoort **komt overeen met**.
Het is dus een afgeleid kruisverband (`diagramcore/model/afgeleideKoppelingen.js`): de waarde is de
bron, er wordt niets los bewaard. Per entiteit is de keuze beperkt tot de passende typen
(`ARCHIMATE` in `metamodel.js`), bv. Goal → goal, Objective → goal of outcome, Actor → business
actor of business rol, Logical Technology Component → node of systeemsoftware. Zonder duidelijke
tegenhanger (Assumption, Business Rule, Measure, Control, Service Quality, Logical Data Component)
is er geen beperking.

Daarvoor kreeg het M3 twee eigenschappen op PropertyType: `profielen` en `elementTypes`
(Profiel-ontwerp 1.2.0).

## Open

- De koppelsoort *komt overeen met* staat niet in de standaardlijst van koppelsoorten; de matrix
  toont hem als dependency (`studio/activities/koppelsoorten.js`).
- Geen import van de XMI als M1-model en geen eigen vormen (klassevak in de domeinkleur).
- ArchiMate 4: zie het voorstel dat volgt.
