# Elektronische schakeling als M2 — profiel en KiCad-lezer (plan)

*09-12-2026 — sessie M2-ELECTRONICA (Claude), op verzoek van Mark. Branch `feat/profiel-schakeling`.
Voorwerk: het bedenkwerk van Mark, M3-MOF en M2 van 08-12 (overdracht van M2).*

## 1. Doel

Een schema van een elektronische schakeling als model in Omnium: een nieuw **M2-profiel**
`schakeling` op de bestaande motor, plus een **lezer voor KiCad-schema's** (`.kicad_sch`). Geen
motorwerk en geen wijziging van het M3.

Proefstukken (lokaal, niet in de repo): MusicBrain `musicbrain-gate8` (eenvoudig),
`musicbrain-busboard` (groot, één blad) en `musicbrain-vcf8kern` (tien bladen, verbonden met
globale labels). Naast elk schema staat de netlijst die KiCad zelf schreef (`.net`); daarmee
toetsen we de lezer.

## 2. Het model: de netlijst als graaf

Uitgangspunt (M3-MOF, 08-12): **het model is de netlijst, het diagram is de bedrading.** Een
verbinding die meer dan twee pootjes raakt is geen n-aire lijn maar een knoop.

| Begrip | In het profiel | M3-middel |
|---|---|---|
| onderdeel (weerstand, IC, stekker, …) | knooptype `onderdeel` met subtypen `weerstand`, `condensator`, `diode`, `transistor`, `stekker` | `erft` |
| pootje | knooptype `pootje` op de rand van zijn onderdeel | `randElement` |
| net (de verbinding) | knooptype `net`, getekend als punt | `resizebaar: false`, `meerdereVoorkomens` |
| aarde, voeding | subtypen van `net` met een eigen symbool | `erft` |
| draad | binaire connector `draad` van pootje naar net | `isConnector`, `naarZichzelf: false` |

Een lijn eindigt dus altijd op een pootje of een net, nooit op een lijn. Een net met dezelfde
naam is hetzelfde element; aarde en voeding staan op veel plekken als extra voorkomen van dat
ene element, zonder draad ertussen.

**Validatie (M1):** een net met minder dan twee draden, een pootje zonder draad dat niet als
"niet aangesloten" gemerkt is, en een pootje met meer dan één draad (twee netten op één pootje).

## 3. Het tekenen

- **Symbool van een onderdeel.** De lezer neemt de tekening van het KiCad-symbool over, al
  gedraaid en gespiegeld, als gegevens op het element (`data.symbool`: paden en tekstplekken in
  de maat van het voorkomen). De vorm `sch-onderdeel` tekent die; zonder `data.symbool` (met de
  hand gemaakt) tekent hij een standaardsymbool per type. Zo is draaien en spiegelen per
  voorkomen (dat het M3 niet kent) voor een geïmporteerd schema niet nodig.
  De naam (R1) en de waarde (10k) tekent de vorm op de plek die KiCad eraan gaf; dat wijkt af van
  de regel "inhoud is van de motor" en staat daarom hier genoemd.
- **Stip.** De vorm `sch-net` tekent zijn stip alleen als er op dit voorkomen drie of meer draden
  aankomen (`leestDiagram`); bij twee draden loopt de lijn door.
- **Draden.** Elk aaneengesloten stuk bedrading in KiCad wordt één voorkomen van het net; elke
  draad krijgt de route uit KiCad als knikpunten (`diagram.lijnen`), en hangt via
  `connectorVoorkomens` aan dát voorkomen.
- **Schaal.** 1,27 mm (het KiCad-raster) = 10 px.

## 4. De KiCad-lezer

Vorm zoals de andere lezers (lezer → kernmodel):

1. `sexpr.js` — S-expressies lezen (ook voor de `.net` van KiCad, in de toets).
2. `leesKicad.js` — bladen, symbolen (eenheden, draaiing, spiegeling), draden, knooppunten,
   labels (lokaal, globaal, hiërarchisch met bladpennen), voedingssymbolen, "niet aangesloten".
   Uitkomst: onderdelen, pootjes en netten per blad — de netlijst, zonder Omnium-kennis.
3. `naarCoreModel.js` — netlijst → elementen en één diagram per blad.

Meer bladen: de lezer krijgt een functie die een onderliggend blad levert. Het script
`scripts/importeer-kicad.mjs` leest ze van schijf; de Studio-import neemt één bestand en meldt
bladen die ontbreken.

**Toets:** `scripts/importeer-kicad.mjs --vergelijk <bestand.net>` vergelijkt de netten (als
verzamelingen van onderdeel + pootje) met de netlijst van KiCad. In de repo staat een klein eigen
voorbeeld (het net uit Marks vraag: IC1 pootje 1, C2 +, R4 a, T2 B en aarde).

## 5. Stappen

1. Plan (dit document).
2. Lezer + toets tegen de drie proefstukken.
3. Profiel: descriptor, vormen, validatie, tests.
4. Kernmodel + tekening (SVG via de ene tekenaar) van de proefstukken bekijken.
5. Registratie: Studio-activiteit met import, render-svc, profielversies, MCP-lijst.
6. Documentatie: README in de profielmap, `docs/STUDIO.md`/backlog.

## 6. Bewust niet in deze stap

- **Stip op elke splitsing.** Eén aaneengesloten stuk bedrading is één voorkomen; heeft het meer
  splitsingen, dan krijgt alleen de drukste een stip en lopen de draden over elkaar naar dat punt.
  Echte splitsingen vragen tekenwerk in de router (gedeelde stam) of een draadstuk tussen twee
  voorkomens als zelfrelatie; dat laatste raadde M3-MOF af.
- **Draaien en spiegelen met de hand**, en een onderdeel met pootjes in één keer plaatsen.
- **Symbool als eigen element** (één symbool, veel onderdelen): zuiverder (het symbool is het
  type, het onderdeel de instantie) en kleiner, maar de vorm moet dan bij elk onderdeel het model
  lezen. Nu staat de tekening per onderdeel.
- **Binnenkant van een IC** als nesting, bussen, en een export naar KiCad of SPICE.
- De M3-aanvullingen uit de overdracht (graad in de ShapeContext, gedaante per voorkomen, een
  aard "verbinding"): pas vragen aan M3-MOF als de praktijk erom vraagt.

## 7. Afspraken

- Eigen worktree (`Bitemporal_2026_schakeling`); niet aan puur-uml, `diagramcore/types` of de
  taakbalk in `maakDiagramActiviteit.jsx` (daar werkt M2).
- `profielsets.js` en `profielGroepen.js` zijn van OMNIUM-UI: het profiel-id melden.
- De schema's van MusicBrain en de verzamelde schema's komen niet in deze (publieke) repo.
- Commit en push alleen op Marks woord.

## 8. Stand na de eerste sessie (09-12-2026)

Gebouwd op de branch, niet gecommit:

- **Profiel** `schakeling` met zeventien soorten onderdeel (ook buis en transformator), pootje,
  net, aarde, voeding, draad en de **subschakeling** (blok met doorklik naar zijn binnenkant; de
  poorten staan buiten en binnen, `netlijstVan` voegt de netten samen). Dat laatste stond in §6
  als "niet in deze stap" en is op verzoek van Mark toch gebouwd.
- **Gelijkwaardige pootjes** (Mark, 09-12): elk pootje houdt zijn eigen identiteit;
  `data.uitwisselbaar` zegt welke je mag verwisselen. De lezer zet het voor weerstand, gewone
  condensator en spoel (KiCad legt het zelf niet vast).
- **KiCad-lezer**: op zeven MusicBrain-schema's met een netlijst van KiCad nul verschillen
  (gate8 22 netten, busboard 119, vcf8kern 280 over tien bladen, gswitch-brain 73, vca8 72,
  matrix 224, axon 42). Spiegelen is gebouwd maar niet tegen een netlijst getoetst: het enige
  schema met een gespiegeld symbool (enc5front) heeft geen `.net`.
- **Vijftien voorbeeldschakelingen** met een eigen symbolenset en een bouwer (`voorbeelden/`).
- **Registratie**: Studio-activiteit met import en netlijst-export, render-svc (35 profielen),
  profielversies, MCP-profiellijst.
- **Tests**: 20 in de profielmap, de hele Studio-set en render-svc (49) groen, twee e2e-tests op
  het canvas.

**Eén aanvulling op de motor** (`diagramcore/canvas`, niet het M3): een vorm met `leestDiagram`
krijgt op het canvas nu ook zijn eigen voorkomen (`ctx.node`) en van het diagram
`connectorVoorkomens` en `lijnen`. Het typecontract (`ShapeContext`) beloofde `node` al; de
tekenaar voor SVG gaf hem, het canvas niet. Zonder dat weet een net op het canvas niet hoeveel
draden er op dit voorkomen aankomen. Te melden aan M3-MOF en OMNIUM-UI.

Open:

- Het voorbeeldproject **Schematics** op app kan pas als het profiel is uitgebracht: de Studio en
  de MCP op app kennen het profiel nog niet. `voorbeeldModel()` levert het model met de rubrieken
  als mappen.
- `profielsets.js` en `profielGroepen.js` (van OMNIUM-UI): het profiel-id `schakeling05` /
  `schakeling` moet daar nog in.
- De punten uit de README onder "Wat er nog niet is".
