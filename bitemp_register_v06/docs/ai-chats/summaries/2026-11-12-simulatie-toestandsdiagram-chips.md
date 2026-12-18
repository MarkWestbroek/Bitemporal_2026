# Chat Samenvatting

## Metadata

- Datum: 2026-11-12 t/m 2026-12-18 (sessie SIMULATIE, Claude Code)
- Titel: simulatie-toestandsdiagram-chips
- Bestandstamnaam: 2026-11-12-simulatie-toestandsdiagram-chips
- Gerelateerde export: ../exports/2026-11-12-simulatie-toestandsdiagram-chips.md
- Gerelateerde branch/commit: main; laatste merges 109aba03, ca52ad09, bc8e9007, e9f331a9, docs 5eea5118

## Doel

De simulatie van processen in Omnium Studio bouwen: BPMN en DMN met gegevensobjecten, scenario's als
model, en als laatste een toestandsdiagram dat een digitale chip in de live schakelingsimulatie laat
rekenen.

## Beslissingen

- Een simulatie is een model (M1) in de modeltaal Simulatiemodel (M2): simulatie, subjecten, scenario's,
  instantie, stubs en verwachting staan in het project (Mark, 16-11).
- Bewaarbeleid van runs staat op het project en kan per scenario afwijken; het scenario gaat voor.
- Een toestandsdiagram wordt uitgevoerd volgens UML (`simulatie/toestandsmachine.js`) en voor de live
  motor vertaald naar code zonder allocatie (`toestandsmachineNaarJs.js`), in vier stappen (Mark, 16-12).
- Het gedragsmodel (.subckt) blijft het contract voor ngspice; het diagram is een tweede bron voor de
  live motor (Mark, 14-12).
- De transformatie naar ZAC wacht op input van mensen van ZAC (Mark, 16-12).

## Waarom deze keuze

De vertaler weigert wat in de audiolus een fout zou geven en wordt getoetst tegen de uitvoerder
(willekeurige diagrammen) en tegen de ingebouwde 4017 (bit voor bit). Zo blijft het getekende model de
bron, zonder dat de motor per chip werk vraagt.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/simulatie/` (store, uitvoerder, vertaler, tests), `diagramprofielen/simulatie/`,
  `studio/activities/` (simulatie, bewaarbeleid), `docs/STUDIO.md`, `web/vite/CHANGELOG.md`.
- API routes: geen eigen; de opruimtaak voor bewaarde runs is van BACKEND.
- DB/SQL: geen.
- Frontend: activiteit Simulatie in de Studio; zijbalk *Digitale chips* (SIMSCH).

## Open punten

- Een bewaarde run noemt niet welke chips uit een diagram rekenden (SIMSCH en M2-ELECTRONICA).
- ZAC-transformatie: wacht op Mark.

## Volgende stap

Geen open bouwtaak; wachten op een nieuwe opdracht van Mark.
