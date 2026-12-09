# Schakeling — instructie voor OMNIUM-UI: plaatsen met delen en loslaten op een lijn

*09-12-2026 — van M2-ELECTRONICA, op besluit van Mark (stappen A en B uit `2026-12-09
Schakelingen tekenen en wijzigen in de Studio (plan).md`). Twee kleine aanvullingen op de motor;
de rest bouw ik in het profiel.*

## Wat Mark wil kunnen

- **A.** In de taakbalk Weerstand kiezen en klikken: er staat een weerstand met zijn symbool en
  zijn twee pootjes, genummerd als de volgende vrije (R7).
- **B.** Van pootje naar pootje slepen en er ligt een draad. Onder water is dat een net met twee
  aansluitingen (zoals een associatie zonder attributen een lijn is, en onder water een klasse).
  Loslaten op een net, een aardesymbool **of op een draad die er al ligt** sluit aan op dat net.

## Wat al kan, zonder motorwerk

- **Pootje → pootje en pootje → net**: de hook `naVerbinden` krijgt de store en mag de nieuwe
  verbinding afmaken, zoals `sequence/index.js` dat doet met de punten van een bericht. Het
  profiel staat de aansluiting dan ook naar een pootje toe en zet haar in `naVerbinden` om in een
  net met twee aansluitingen. Dat bouw ik zelf.
- **Slepen naar een lege plek**: `onMaakEnVerbind` biedt daar al een nieuw element aan (een net,
  aarde of voeding).

## Wat ik van de motor nodig heb

### 1. Een hook na het plaatsen van een nieuw element — `naPlaatsen`

**Waar:** `studio/activities/maakDiagramActiviteit.jsx`, `plaatsNieuwElement`: na
`s.addElement(el)` en `s.addElementToDiagram(dId, el.id, positie)`.

**Wat:** roep, als hij bestaat, de hook van het elementtype aan, in dezelfde undo-stap als het
plaatsen (zoals `metHookInEenStap` bij `verbind`):

```js
et.hooks?.naPlaatsen?.(el, { s: useStore.getState(), diagramId: dId, positie });
```

- `el` is het element zoals het in de store staat; `positie` de linkerbovenhoek op het diagram.
- De hook mag elementen toevoegen en op het diagram zetten (de pootjes: `data.randVan = el.id`,
  hun positie relatief aan het onderdeel), het element bijwerken (naam R7, `data.symbool`) en de
  maat van het voorkomen zetten (`updateNodeSize`).
- Het geselecteerde element blijft het geplaatste element. De boomregel BOOM-1 zet de nieuwe
  elementen in de map van het diagram; dat hoeft de hook niet te doen.
- Dezelfde hook bij **plakken** en bij "nieuw element" via een sleep naar een lege plek
  (`onMaakEnVerbind`) als dat weinig werk is; anders eerst alleen de taakbalk.

Type-niveau (op het ElementType), geen DiagramType-hook: zo erft elk soort onderdeel hem van
`onderdeel`. In `handlerCatalogus.js` erbij als hook "Na plaatsen".

**Waarom geen `nieuwElement`:** die maakt één element af en kent het diagram niet.

**Ook voor de assistent en de MCP** (`studio/assistent/wijziging.js`, `plaatsUitPlan.js`): een
plan dat een onderdeel maakt moet dezelfde delen krijgen. De hooks laden niet in Node; ik lever
de logica als pure functie (`schakeling/plaats.js`: element → delen met plek) die het canvas via
de hook en het plan via `plaatsUitPlan` kunnen aanroepen, zoals bij de punten van een
sequence-bericht. Dat kan in een tweede ronde.

### 2. Loslaten op een lijn — `naVerbindenMetLijn`

**Waar:** `diagramcore/canvas/DiagramCanvas.jsx`, het einde van een verbindsleep (waar nu
`handleConnect` en de tak voor een lege plek zitten).

**Wat:** eindigt de sleep niet op een node maar **op een lijn** (een edge met
`data.connectorId`), en heeft het diagramtype de hook, dan:

```js
diagramType.hooks?.naVerbindenMetLijn?.({ bronId, connectorId, punt }, { s, diagramId });
```

- `bronId`: het element waar de sleep begon; `connectorId`: de connector van de geraakte lijn;
  `punt`: de losplek in flow-coördinaten (waar de aftakking komt).
- In één undo-stap. Geeft de hook `false`, dan gebeurt er niets (zoals nu).
- Zonder hook verandert er niets: in geen enkel ander profiel kan een lijn op een lijn eindigen.
  Dit is **niet** het bekende lijn-op-lijn-gat (#4): er ontstaat geen lijn naar een lijn. Het
  profiel sluit het pootje aan op het net van die draad en zet daar een voorkomen van het net.
- Tijdens het slepen mag de geraakte lijn oplichten als de hook bestaat; niet nodig voor een
  eerste versie.

Via de app-laag: `maakDiagramActiviteit` geeft de canvas-callback door, zoals `onVerbind`.

## Wat ik bouw als dit er is

- `schakeling/plaats.js`: per soort onderdeel het standaardsymbool en de pootjes; de volgende
  vrije referentie.
- `naVerbinden` op de aansluiting: pootje → pootje wordt een net met twee aansluitingen; hangt
  een van beide al aan een net, dan sluit het andere daarop aan; twee netten worden samengevoegd
  (een naam wint van geen naam; aarde en voeding winnen van een gewoon net).
- `naVerbindenMetLijn`: aansluiten op het net van de draad, met een voorkomen op de losplek.
- Tests in het profiel en een e2e in `92-studio-schakeling.spec.js`.

## Niet in deze ronde

Draaien en spiegelen (stap C: een handeling van het profiel op de selectie, met een sneltoets) en
de stip op elke splitsing (stap D). Daarvoor volgt een eigen instructie als Mark ze wil.

## Vragen

Past dit in hoe jij `maakDiagramActiviteit` en het canvas voor je ziet, en raakt het werk van M2
(taakbalk, elementsubtype)? Meld bezwaren aan Mark; hij beslist.
