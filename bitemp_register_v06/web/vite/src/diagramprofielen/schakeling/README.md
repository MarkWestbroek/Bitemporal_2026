# Profiel "Schakeling" — een elektronisch schema als model (M2)

Profiel-id `schakeling` (Studio-activiteit `schakeling05`, preview). Een notatie op de bestaande
motor: descriptor plus lezer, geen eigen motor. Plan en achtergrond:
`docs/plans/2026-12-09 Elektronische schakeling als M2 — profiel en KiCad-lezer (plan).md`.

## Het idee

Een verbinding in een schema raakt vaak meer dan twee pootjes; een lijn in de motor heeft er
precies twee. Daarom is de verbinding hier geen lijn maar een **knoop**: het model is de
netlijst, het diagram is de bedrading.

```
onderdeel ──(rand)── pootje ──aansluiting──▶ net ◀──aansluiting── pootje ──(rand)── onderdeel
```

| Type | Wat | M3-middel |
|---|---|---|
| `onderdeel` en zijn soorten (`weerstand`, `potmeter`, `condensator`, `spoel`, `diode`, `led`, `transistor`, `buis`, `trafo`, `opamp`, `regelaar`, `ic`, `schakelaar`, `kristal`, `zekering`, `relais`, `stekker`) | een onderdeel; naam = referentie (R1), `data.waarde` = 10k | `erft` |
| `subschakeling` | een blok met een binnenkant op een eigen diagram | `erft`, `gedragsVerwijzing`, `uitwerking` |
| `pootje` | de aansluiting op de rand van een onderdeel | `randElement` |
| `net`, `aarde`, `voeding` | het punt waar draden samenkomen; één element, zo vaak op een diagram als nodig | `meerdereVoorkomens`, `erft` |
| aansluiting (id `draad`) | "dit pootje is aangesloten op dit net"; de enige relatie. Draad is het woord voor wat je tekent: een net met zijn aansluitingen | connector, `naarZichzelf: false` |

Vergelijk UML: net = Connector, aansluiting = ConnectorEnd, pootje = Port. De netlijst van KiCad
noemt de aansluiting een *node*.

**Pootjes hebben altijd een eigen identiteit**, ook de twee van een weerstand. Dat ze
gelijkwaardig zijn staat in `data.uitwisselbaar` (een groepsnaam): pootjes van één onderdeel met
dezelfde groep mag je verwisselen, mét alles wat eraan hangt. Een elco heeft die groep niet.

**Subschakeling.** De pootjes van het blok staan buiten op zijn rand en binnen los op het
binnendiagram (groter getekend, met hun naam). Buiten loopt een draad naar het net buiten, binnen
een tweede draad naar het net binnen: twee netten die elkaar in de poort raken. `netlijstVan`
voegt ze samen tot één elektrisch net. Dubbelklik op het blok opent de binnenkant.

## Tekenen (`vormen.js`)

- `sch-onderdeel` tekent het symbool uit `data.symbool`: paden en tekstplekken in de maat van het
  voorkomen, al gedraaid en gespiegeld. Zonder die gegevens een standaardsymbool per soort.
- `sch-net` tekent zijn **stip alleen waar op dít voorkomen drie of meer draden aankomen**; bij
  twee loopt de draad door. De vorm leest daarvoor het diagram (`leestDiagram`,
  `diagram.connectorVoorkomens`, `diagram.lijnen`) en zijn eigen voorkomen (`ctx.node`).
- `sch-aarde` en `sch-voeding`: het net als symbool; het aansluitpunt is het midden.
- Naam en waarde van een onderdeel en de naam van een net tekent de vorm zelf, op de plek waar een
  schema die zet. Dat wijkt af van "inhoud is van de motor"; de motor kent alleen in en onder de
  vorm, en daar lopen hier de draden.

## KiCad-lezer (`kicad/`)

`sexpr.js` → `leesKicad.js` (netlijst met tekening, zonder Omnium-kennis) → `naarCoreModel.js`
(elementen en één diagram per blad). Leest `.kicad_sch` van KiCad 6 en later: symbolen met
eenheden, draaiing en spiegeling, draden, knooppunten, lokale, globale en hiërarchische labels,
voedingssymbolen, "niet aangesloten". Een blad met bladpennen wordt een subschakeling. Bussen
worden niet gelezen (gemeld).

Getoetst tegen de netlijst die KiCad zelf schrijft (`netlijst.js`): op zeven schema's van het
MusicBrain-project (tot 412 onderdelen en 280 netten over tien bladen) zijn alle netten gelijk.
Die schema's staan niet in deze repo; `kicad/voorbeeld.js` is een klein eigen schema voor de tests.

```
node scripts/importeer-kicad.mjs <schema.kicad_sch> --vergelijk <schema.net>
node --import ./test/register-aliases.mjs scripts/importeer-kicad.mjs <schema.kicad_sch> --svg <map> --model <uit.json>
```

**Opnieuw importeren werkt bij** (`kicad/bijwerken.js`): KiCad is de tekentafel, het model volgt.
De identiteit is het id van de lezer (bestandsnaam plus het uuid van KiCad voor een onderdeel, het
nummer voor een pootje, de naam voor een net; een net zonder naam heet naar zijn eerste pootje).
Wat uit KiCad komt wint, ook de plek en de bedrading; wat de bron niet kent blijft staan
(beschrijving, kleur, doorklik, de map in de boom, kruisverbanden). De Studio vraagt of wat uit
het schema verdween ook weg moet, of dat het bestand als kopie ernaast komt. Een schema onder een
andere bestandsnaam is een ander schema.

In de Studio: menu Schakeling → *Importeer KiCad-schema*. Dat neemt één bestand; onderliggende
bladen in andere bestanden komen alleen mee via het script. *Exporteer netlijst* schrijft per net
de pootjes die eraan hangen.

## Voorbeelden (`voorbeelden/`)

Vijftien schakelingen, zelf uitgetekend als model en diagram, in zeven rubrieken: spanningsdeler,
RC-filter, led; transistorversterker, astabiele multivibrator; inverterende en niet-inverterende
opamp; 7805-regelaar, buizenvoeding met GZ34; triodetrap (ECC83), cascode (ECC84), eindtrap
(EL34) en een buizenversterker als blokschema met drie subschakelingen; NE555; ATtiny85.

- `symbolen.js` — de symbolen (één stijl: Europees, weerstand als rechthoekje), ook triode,
  pentode en gelijkrichtbuis; `icSymbool` en `blokSymbool` maken een IC of een blok uit lijstjes.
- `bouw.js` — een schakeling uit een korte beschrijving: onderdelen met plek, draaiing en
  spiegeling, en netten met wat eraan hangt. De pootjes en draden volgen daaruit.
- `schakelingen.js` — de schakelingen; `voorbeeldModel()` geeft ze als één kernmodel met de
  rubrieken als mappen.

```
node --import ./test/register-aliases.mjs scripts/teken-voorbeeld-schakelingen.mjs <map> [--donker]
```

## Wat er nog niet is

- **Een stip op elke splitsing.** Eén aaneengesloten stuk bedrading is één voorkomen van het net.
  Heeft het meer splitsingen, dan krijgt alleen de drukste een stip en lopen de draden over
  elkaar naar dat punt (te zien in het 555-voorbeeld). Vraagt een gedeelde stam in de router.
- **Met de hand tekenen** gaat per stuk: een onderdeel plaatsen en er pootjes op slepen. Een
  onderdeel met zijn pootjes in één keer, en draaien of spiegelen op het canvas, is er niet.
- **Het symbool als eigen element** (het symbool is het type, het onderdeel de instantie). Nu
  draagt elk onderdeel zijn eigen tekening.
- Een tweede tekenstijl (Amerikaans, of met de hand getekend), bussen, export naar KiCad of SPICE.

## Tests

`schakeling.test.js` (descriptor, lezer, kernmodel, vormen, controle),
`voorbeelden/voorbeelden.test.js` (elk voorbeeld geldig, tekenbaar, met de juiste netlijst) en
`tests/e2e/92-studio-schakeling.spec.js` (op het canvas).
