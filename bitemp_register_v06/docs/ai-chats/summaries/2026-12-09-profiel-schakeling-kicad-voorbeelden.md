# Chat Samenvatting

## Metadata

- Datum: 2026-12-09
- Titel: Profiel Schakeling: elektronisch schema als M2, KiCad-lezer en voorbeeldschakelingen
- Bestandstamnaam: 2026-12-09-profiel-schakeling-kicad-voorbeelden
- Gerelateerde export: niet gemaakt (de letterlijke sessie noemt mappen buiten deze repo; eerst redigeren)
- Gerelateerde branch/commit: `feat/profiel-schakeling` (worktree `Bitemporal_2026_schakeling`), niet gecommit
- Sessie: Claude (M2-ELECTRONICA), na een overdracht van de sessie M2

## Doel

Een schema van een elektronische schakeling als model in Omnium: een nieuw profiel op de
bestaande motor, een import uit KiCad, en een set voorbeeldschakelingen die er als een schema
uitzien.

## Beslissingen

- **De verbinding is een knoop, geen lijn** (voorwerk Mark, M3-MOF en M2 van 08-12): het model is
  de netlijst, het diagram de bedrading. Net = knooptype, draad = binaire connector van pootje
  naar net, pootje = rand-element, aarde en voeding = subtypen van net met meer voorkomens.
- **Elk pootje heeft een eigen identiteit**, ook bij een weerstand (Mark, 09-12). Dat pootjes
  gelijkwaardig zijn is een eigenschap (`uitwisselbaar`, een groepsnaam), geen multipliciteit:
  bij drie draden moet je weten welke twee aan hetzelfde eind zitten.
- **Subschakeling** (Mark, 09-12): een blok met een binnenkant op een eigen diagram, zoals een
  subproces in BPMN. De poort staat buiten op het blok en binnen los op het diagram, met aan elke
  kant een draad; de netlijst voegt die twee netten samen.
- **Het symbool als gegevens op het onderdeel** (`data.symbool`, al gedraaid en gespiegeld), zodat
  draaien per voorkomen (dat het M3 niet kent) niet nodig is. Het symbool als eigen element is
  uitgesteld.
- **De stip alleen bij drie of meer draden op dat voorkomen.** Daarvoor krijgt een vorm met
  `leestDiagram` op het canvas nu zijn eigen voorkomen (`ctx.node`) en `connectorVoorkomens` en
  `lijnen` van het diagram: één aanvulling op `diagramcore/canvas`, geen wijziging van het M3.
- **Eén tekenstijl** voor de voorbeelden (Europees); een tweede (Amerikaans, handgetekend) later.

## Waarom deze keuze

Alles in de Studio is binair (canvas, tekenaar, router, projectformaat, sync); een n-aire
connector zou overal ingrijpen. Met het net als knoop past een schema in het M3 zoals het is, en
is de netlijst van het model direct te toetsen aan die van KiCad.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/diagramprofielen/schakeling/` (descriptor, vormen, controle, iconen,
  `kicad/`, `voorbeelden/`, README, tests), `studio/activities/schakelingActivity.jsx`,
  `scripts/importeer-kicad.mjs`, `scripts/teken-voorbeeld-schakelingen.mjs`,
  `tests/e2e/92-studio-schakeling.spec.js`, plan in `docs/plans/`.
- Registratie: `studio/activities/index.jsx`, `studio/icons.jsx`, `render-svc/studioProfielen.js`,
  `render-svc/server.test.mjs`, `render-svc/profielVersies.vast.json`,
  `tools/omnium-mcp/profielen.json`.
- Motor: `diagramcore/canvas/SjabloonShape.jsx`, `diagramcore/canvas/DiagramCanvas.jsx`.
- API routes, DB/SQL: geen.

## Open punten

- Het voorbeeldproject Schematics op app: pas na een release van het profiel.
- `profielsets.js` en `profielGroepen.js` (OMNIUM-UI): het profiel opnemen.
- Een stip op elke splitsing; een onderdeel met pootjes in één keer plaatsen; draaien op het canvas.
- Spiegelen in de KiCad-lezer is niet tegen een netlijst getoetst.

## Volgende stap

Mark bekijkt het profiel en de voorbeelden en beslist over commit, merge en release.
