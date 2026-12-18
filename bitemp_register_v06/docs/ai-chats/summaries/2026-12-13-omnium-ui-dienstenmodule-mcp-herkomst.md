# Chat Samenvatting

## Metadata

- Datum: 2026-12-13 t/m 2026-12-18
- Titel: OMNIUM-UI — dienstenmodule: MCP-tools voor de dienstenagent, plancontrole en herkomst van beslisgegevens
- Bestandstamnaam: 2026-12-13-omnium-ui-dienstenmodule-mcp-herkomst
- Gerelateerde export: `exports/2026-12-13-omnium-ui-dienstenmodule-mcp-herkomst.md` (Claude-sessie; vervolg op
  `2026-10-07-gebruikte-projecten-stempels-release-api-0440.md`, zelfde sessie)
- Gerelateerde branch/commit: main; releases studio 0.67.0 en 0.68.0; daarna 9de6a27a (plancontrole), 0c9cebdc
  (beslissing in een proces), 6bbecf2d (beginwaarden), 4a95f19c (herkomst, deel A)

## Doel

De bouwstenen van Omnium voor de dienstenmodule ("inrichten"): een agent maakt via de MCP een e-dienst als model
(wetsartikelen, canoniek model, formulier, beslistabellen, proces). Na elke proefrun de gebreken herstellen.

## Beslissingen

- Werkwijze (Mark 15-12): INRICHTEN_VIZ is de hoofdchat; een bouwakkoord daar dekt commit en merge, niet push of
  release.
- Wat een plan niet kan uitvoeren wordt gemeld, niet stil overgeslagen: waarden, verwijzingen, condities op de
  uitkomst van een beslistabel, vaste procesvariabelen (`naam=waarde`, `${false}`, `${60}`).
- Een beslistabel in een proces mag op id of naam; de export maakt er de decision-id van. Invoerkolommen krijgen
  een geldige variabelenaam.
- Herkomst van beslisgegevens (Mark 18-12, "per soort", regel P13): opgave, oordeel of register. Een feit uit een
  register krijgt geen veld in het dossier; het proces haalt het op. Geen antwoord = het proces stopt. Het feit
  zelf wordt bewaard, de afleiding naar ja/nee is een eigen beslissing.
- Profielen, weergaven en transformaties zijn alleen-lezen voor een modelleur; nieuwe accounts beginnen licht.

## Waarom deze keuze

Elke proefrun liet fouten zien die zonder melding doorliepen (een conditie die nooit waar is, beginwaarden die
wegvallen, een lege dossierwaarde die een procesvariabele verdringt). Eén bron per gegeven en een melding bij elke
afwijking maken het gedrag voorspelbaar voor een agent en voor een mens.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/studio/assistent/` (wijziging, procesControle, eigenschapWaarde),
  `diagramprofielen/bpmn/` (beslissingInProces, zetVariabelen, herkomstInProces, bpmnArtefact, regelset 0.9.0),
  `diagramprofielen/dmn-drd/` (herkomst, dmnArtefact, beslistabelVullen), `transformatie/feelNaam.js`,
  `simulatie/`, `tools/omnium-mcp/`
- API routes: geen nieuwe
- DB/SQL: geen
- Frontend: DMN DRD 1.2.0 (herkomst, register, zoeksleutel), BPMN 1.3.0 (actie registergegevens ophalen)

## Open punten

- Proef op een kale Operaton 2.1.0 (18-12): variabelenamen, `${false}`/`${60}`, `besluit.besluit` en het stoppen
  op een ontbrekend registerfeit werken. Gevonden: een kolom zonder type krijgt `typeRef="string"` en herkent dan
  geen echte ja/nee of getal; de melding bij `0518` raadt ten onrechte `${0518}` aan; een kale engine eist een
  `historyTimeToLive`.
- Deel B (gebruikte waarde bij de Beslissing in het canonieke model) en deel C (echt ophalen in GZAC).
- JSON-null in een cel van `beslistabel_vullen` wordt "elke waarde".

## Volgende stap

De bevindingen van de Operaton-proef via INRICHTEN_VIZ aan Mark voorleggen; daarna de vijf proefruns per
procesfamilie.
