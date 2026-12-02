# Chat Samenvatting

## Metadata

- Datum: 2026-10-07 t/m 2026-12-02 (één doorlopende **Claude Code**-sessie, rol OMNIUM-UI)
- Titel: Omnium Studio — van canvas-bediening en projectsync tot de centrale server
- Bestandstamnaam: `2026-10-07-omnium-ui-projectsync-tot-centrale-server`
- Gerelateerde export: `../exports/2026-10-07-omnium-ui-projectsync-tot-centrale-server.md` (3,1 MB, geredigeerd)
- Gerelateerde branch/commit: begon op `feat/projectsync`; laatste stand `main` 290b27e0
  (studio 0.52.0 = 69522a1f)

## Doel

De sessie van de rol OMNIUM-UI: de Studio-frontend bouwen, uitbrengen en uitrollen, in afstemming
met de andere sessies (BACKEND, M3-MOF, TRANSFORMATIES, FORMULIER-WIDGET, FUNDAMENT). De export is
lang omdat de sessie twee maanden doorliep; deze samenvatting noemt de lijnen, niet elke stap.

## Beslissingen

- **Canvas en boom**: hernoemen (F2, klik), verbinden, deselecteren, sneltoetsen en pijltjestoetsen
  in de boom, donker thema, kopiëren en plakken van elementen en diagrammen (ook naar een ander
  project).
- **Boom**: een element kan ouder zijn (uitwerking, bv. een activiteitendiagram onder een use
  case); een element heeft hooguit één ouder.
- **Beschrijving** is een M3-eigenschap (notities en constraints zijn modelinhoud); mappen heten
  ook *beschrijving*, niet *omschrijving*.
- **Projectsync, uitnodigen, projecttoegang, meldingen**: live; meldingen ook via de MCP te
  behandelen.
- **UUID = identiteit, naampad = betekenis**; binding via uuid met naamtoets; velden krijgen ook een
  uuid.
- **Referentielijst**: richting en instantie; items-REL op het item.
- **Weergaven** (eerst "marks" genoemd): vormgeving op elementen als eigen laag; het woord is
  *weergave*.
- **Transformaties** als modelelementen in een sidecar-project; vorm lezer → regelset → toepasser.
- **Centrale projecten**: vier projectsoorten (M3, M2, weergaven, klant); een klantversie is de
  delta van de klant-branch op het basisprofiel; versiegraaf met onderhoudslijnen.
- **ADR's** 0001–0014 in `docs/architectuur/adr/`.
- **Centrale server**: een instantie staat in voor haar gebruikers met een kort geldig
  instantiebewijs; op de centrale heet je `naam@instantie`, een hele instantie is `*@instantie`;
  plafond per instantie; laagste Studio-versie (`CENTRAAL_MIN_STUDIO`).
- **Releases** studio 0.9.0 t/m 0.52.0, steeds met een expliciete melding aan FUNDAMENT
  (schemawijziging / rebuild / extra stap ja of nee).
- **E2E**: geen `await import()` van `modellerenActivity.jsx` binnen `page.evaluate`.

## Waarom deze keuze

- De centrale server geeft geen accounts aan gebruikers van een instantie: de instantie kent ze al,
  en zo blijft er één plek voor het beheer per instantie.
- De wankele specs 35 en 61 waren twee fouten in de tests: Chromium ruimt de belofte van een
  `import()` in `evaluate` soms op ("Promise was collected"; Playwright meldt dat als navigatie),
  en spec 61 las een uuid voordat die was toegekend. Gemeten 10 op 128 tests, daarna 0.

## Gewijzigde onderdelen

- Bestanden: vooral `web/vite/src/studio/` en `web/vite/src/diagramcore/`, de e2e-specs in
  `web/vite/tests/e2e/`, en `docs/STUDIO.md`, `RELEASE.md`, `web/vite/CHANGELOG.md`,
  `docs/plans/`.
- API routes: onder meer `GET /api/centraal/instanties` (api 0.37.0); de overige backendroutes zijn
  van BACKEND.
- DB/SQL: geen eigen schemawijzigingen in deze sessie.
- Frontend: zie de changelog per release.

## Redactie van de export

Vervangen door `[…]`: de naam en het Tailscale-adres van een pc, een eenmalige inloglink, de lokale
accountnaam voor Remote Desktop, de IP-adressen van de VPS en de mailserver, een privé-e-mailadres
en de wachtwoorden van lokale testaccounts. Gezocht op tokens en sleutels: niets gevonden.
Niet vervangen: publieke hostnamen van de omgevingen, de SSH-alias en lokale paden.

## Open punten

- Scherm om instanties en hun plafond te wijzigen (nu in de configuratie van de server).
- Menu-items verbergen die voor een centraal project niet werken; MCP bij centrale projecten.
- Volgende Studio-release bevat de ZAC-route van TRANSFORMATIES; die vraagt PLUGIN v0.12.0 als een
  e-dienst de route kiest.
- De `import()` van andere modules in de e2e-specs (ruim 160 plekken) is niet omgezet.

## Volgende stap

De volgende Studio-release voorbereiden zodra Mark erom vraagt.
