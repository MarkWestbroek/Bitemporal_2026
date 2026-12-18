# Chat Samenvatting

## Metadata

- Datum: 2026-09-30 t/m 2026-12-18 (lange Claude Code-sessie "ODRL")
- Titel: odrl-toegangsspraak-eli-simulatiebeleid
- Bestandstamnaam: 2026-09-30-odrl-toegangsspraak-eli-simulatiebeleid
- Gerelateerde export: ../exports/2026-09-30-odrl-toegangsspraak-eli-simulatiebeleid.md
- Gerelateerde branch/commit: begon op feat/render-api-svg; later o.a. feat/toegang-verzoekzijde, feat/ts-een-van-ongedaan-maken (merge 2860a22e), feat/ts-omgekeerde-relatie (merge 8d5a5ee6)

## Doel

Toegangsspraak (klare-taal toegangsbeleid) en de vertaling naar ODRL verder brengen. Toegang op beleid in de PDP/PEP laten uitvoeren. Het ingebouwde beleid voor het simulatiedomein opstellen. En uitzoeken hoe beleid naar wetgeving verwijst (ELI).

## Beslissingen

- Toegangsspraak moet geldig Nederlands zijn: "een van de leesprojecten van de aanvrager"; handelingen van meer woorden ("ongedaan maken"); registratiehandelingen registreren, corrigeren, ongedaan maken en afvoeren (Mark 12-12).
- Afvoeren van een run alleen voor een deelrun; een modeldeel dat door runs gedeeld wordt, is zichtbaar als een van zijn runs zichtbaar is (Mark 12-12).
- Contractbundels in testdata/toegang (bron → compiler → bundel → Go-vectoren) vervangen handgeschreven testbundels.
- De weg terug langs een relatie: "een van de <bron>" ↔ padsegment gerelateerde_<bron>. De PDP laat het per record open; het SQL-residu (EXISTS) beslist.
- Wetsverwijzing: één knoop per wet of artikel met de beste IRI: ELI als die er is, anders de OWMS/UPL-IRI, anders een eigen IRI. Het BWB-nummer is de brug; de jci-link wijst de vindplaats.

## Waarom deze keuze

Eén bron voor beleid (Toegangsspraak), die zowel in de PDP uitvoerbaar is als naar ODRL te vertalen. Met contracttests op beide kanten (JS-compiler en Go-PDP) blijven die twee gelijk. Het BWB-nummer als brug maakt de latere overgang naar ELI een vervanging van alleen de IRI.

## Gewijzigde onderdelen

- Bestanden: web/vite/src/toegangsspraak/ (parser, renderer, metamodel, bundel, woorden, graaf, ODRL-import), web/vite/src/modelpicker/modelTree.js, testdata/toegang/simulatie.*, vectoren.json, docs/TOEGANGSSPRAAK.md
- API routes: geen nieuwe; pep/standaardbeleid/simulatie.* (door BACKEND geplaatst)
- DB/SQL: residu → SQL met EXISTS over de relatie (BACKEND)
- Frontend: veldindex in de Toegang-activiteit met de weg terug

## Open punten

- De ModelPicker-boom toont de stappen terug nog niet.
- Het ophalen van cedar-go om de PABC-policies te testen is niet toegestaan; nog open.
- De ODRL-export heeft voor de grondslag nog alleen een naam en een notitie; aanpassen aan de wetsverwijzing als de vorm vastligt.

## Volgende stap

Na een besluit van de werkgroep ODRL-NL over de wetsverwijzing: de ODRL-export daarop aanpassen.
