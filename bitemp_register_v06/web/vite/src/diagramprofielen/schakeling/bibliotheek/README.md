# Bibliotheek van onderdeeldefinities (profiel Schakeling)

Overdracht van M2-ELECTRONICA, 10-12-2026: `docs/plans/2026-12-10 Schakeling — overdracht
bibliotheek van onderdeeldefinities.md`. Deze map is van de sessie ONDERDEELBIEB; de rest van het
profiel van M2-ELECTRONICA.

## Het idee

Een NE555 is geen elementtype maar een **M1-element** van het elementtype `onderdeeldefinitie`
(besluit Mark 09/10-12). Een geplaatst onderdeel verwijst ernaar en krijgt daaruit zijn pootjes
en zijn symbool. Definitie en gebruik zijn allebei model; de bibliotheek begint als map in
hetzelfde project.

```
onderdeeldefinitie NE555 ──(data.definitie)── onderdeel U1 ──(rand)── pootje U1_p2
   compartiment pootjes                         data.definitieVersie     data.definitieVeld = uuid
     veld TRIG {uuid, nummer 2, soort, …}  ◀────────────────────────────────────┘
```

## Vorm (`definitie.js`)

| Waar | Veld | Betekenis |
|---|---|---|
| definitie | `naam` | NE555P |
| | `data.onderdeeltype` | het type van het geplaatste onderdeel (ic, opamp, regelaar, …) |
| | `data.versie` | hoogt op als de pootjes of het symbool veranderen (`metVersie`) |
| | `data.bibliotheek` | herkomst: het lib_id uit KiCad (`Timer:NE555P`); zelfde sleutel als op een geïmporteerd onderdeel |
| | `data.kicadSymbool` | het symbool letterlijk als S-expressie, plat (zonder `extends`), voor de export |
| | `data.symbool` | de tekening in onze maat (`voorbeelden/symbolen.js`); zonder: een doos uit de pootjes |
| | `data.gedragDiagramId` | de binnenkant (doorklik), zoals bij een subschakeling |
| | `data.datasheet`, `omschrijving`, `trefwoorden`, `footprint`, `footprintFilters`, `voorvoegsel`, `eenheden` | uit de eigenschappen van KiCad |
| | compartiment `pootjes` | velden van veldtype `pootje`: naam + `data {uuid, nummer, soort, functie, kant, plek, eenheid, verborgen}` |
| onderdeel | `data.definitie` | element-verwijzing `{profielId, elementId}` (een kaal id wordt ook gelezen) |
| | `data.definitieVersie` | de versie waarmee het getekend is |
| pootje | `data.definitieVeld` | de uuid van het veld in de definitie: de binding die blijft als nummer of naam verandert |

Het aantal pootjes volgt uit de lijst. Een pootje-id is `<onderdeel>_p<nummer>`, zoals `plaats.js`.
De veldnamen zijn afgestemd met M2-ELECTRONICA (10-12).

- `symboolVanDefinitie` — de eigen tekening, of een doos met de pootjes op kant en plek (zonder
  kant: zoals een DIP-behuizing, links omlaag en rechts omhoog).
- `symboolVoorOnderdeel(onderdeel, elements)` — voor de export naar KiCad (`kicad/naarKicad.js`):
  `{symbool, libId, kicadSymbool, definitieId, versie}`, of null zonder definitie. Een lib_id met
  `Omnium:` komt uit onze eigen export en telt niet als KiCad. Later (meerdelige onderdelen) leest
  de functie ook `onderdeel.data.eenheid`.
- `controleerDefinitie` (voor `hooks.valideer`) — nummer verplicht en uniek binnen de definitie
  (fout), twee pootjes op één plek, tekening en lijst met andere nummers (waarschuwing). "Uniek in
  een reeks" is zo eerst een controle in het profiel; of het een M3-begrip wordt is een vraag voor
  M3-MOF en Mark.
- `pootjesUitDefinitie` — de pootje-elementen voor een onderdeel dat deze definitie kiest.

## Uit KiCad (`leesKicadSym.js`)

`leesKicadSym(tekst, {bibliotheek})` leest een `.kicad_sym` (KiCad 6 en later) of de `lib_symbols`
van een `.kicad_sch` tot definities. Afgeleide symbolen (`extends`, ook in een keten) worden
samengevoegd: tekening en pootjes van de voorouder, eigenschappen van het kind. Een meerdelig
symbool krijgt de pootjes van alle eenheden (`eenheid` per pootje) en nog geen eigen tekening.
Overgeslagen: voedingssymbolen (ook `power:…` zonder de vlag), `Omnium:…` en symbolen zonder
pootjes. De uuid van een pootje is afgeleid (v5) uit lib_id en nummer, zodat opnieuw inlezen
dezelfde uuid's geeft.

`verzamel([installatie, schemas, …])` maakt er één definitie per lib_id van: een eerdere bron
wint; binnen een bron de versie met de meeste pootjes (een eigen symbool dat per schema anders is
opgeslagen).

Het oude formaat van KiCad 5 (`.lib`) zet `kicad-cli sym upgrade -o uit.kicad_sym in.lib` om; daar
is geen eigen lezer voor.

**Getoetst** (10-12, buiten de repo): de hele installatie van KiCad 10 (222 bibliotheken, 22.588
symbolen, 0 fouten), de 52 schema's van MusicBrain (419 symbolen, waarvan ruim 90 uit de eigen
bibliotheek `Custom:` die niet in KiCad zit) en twee bibliotheken van Nic Newdigate (MIT, omgezet
uit `.lib`, 28 symbolen). Elk symbool is daarbij als `kicadSymbool` opnieuw gelezen (zoals in
`lib_symbols` van een schema) en gaf dezelfde pootjes, tekening en tekst. De enige melding van
de controle: twee buizen in KiCad (`Valve:ECH81`, `Valve:EM84`) met een pootje zonder nummer.

## Licentie (besluit Mark 10-12)

De bibliotheken van KiCad vallen onder CC BY-SA 4.0, met een uitzondering voor ontwerpen die ze
gebruiken (kicad.org/libraries/license). Wie de bibliotheken of een selectie ervan als
verzameling verspreidt, valt onder de volle licentie (zelfde licentie, naamsvermelding, de
licentiebestanden mee). Besluit: **inlezen uit de installatie van de gebruiker, niet
meeleveren.** Er staat dus geen inhoud uit KiCad in de repo; de tests gebruiken eigen symbolen in
het formaat van KiCad. Aanvullen mag met de onderdelen uit de eigen schema's (Mark).

## In de Studio (profiel 1.8.0, kiezen bij plaatsen 1.9.0, vastleggen 1.12.0)

1. **Schakeling → Importeer onderdelen uit KiCad (.kicad_sym, .kicad_sch)…** Kies een of meer
   bibliotheken uit je eigen installatie (`C:\Program Files\KiCad\10.0\share\kicad\symbols\`) of
   eigen schema's. Een zoekbare lijst (`vraagKeuze` met `zoekbaar`) kiest één onderdeel, of alle.
   Een bibliotheek wint van een schema bij hetzelfde lib_id. Een definitie die er al is wordt
   bijgewerkt (`importeer.js`): wat uit KiCad komt wint, de functie van een pootje, de binnenkant
   en de kleur blijven, en de versie hoogt op als pootjes of symbool veranderden. De definities
   komen in de projectboom in de map **Bibliotheek** (in de wortel), met een submap per
   KiCad-bibliotheek: Bibliotheek/Timer, Bibliotheek/Custom (`mappen.js`). Bestaande mappen met
   die naam worden hergebruikt; een definitie die al ergens staat blijft daar.
2. **Sleep een definitie uit de boom op de schakeling** (1.9.0): er komt een nieuw onderdeel dat
   ernaar verwijst, met symbool en pootjes, de volgende vrije naam (U3) en als waarde de naam van
   de definitie. De soort komt uit `onderdeeltype` (opamp, regelaar, …; anders *onderdeel*).
   De definitie zelf komt niet op de schakeling. Eén undo-stap. Dit gaat via de M3-hook
   `neerzettenAls` op het elementtype (`onderdeelVoorDefinitie` in `definitie.js`): de motor maakt
   het nieuwe element en laat `naPlaatsen` het afmaken, zoals bij een knop in de taakbalk.
   Of klik de knop **Onderdeel** of **IC** in de taakbalk (1.12.0): als het model definities heeft,
   vraagt de Studio eerst welke (zoekbare lijst, bovenaan een leeg onderdeel), via de M3-hook
   `keuzeBijPlaatsen`. De andere soorten (weerstand, condensator) plaatsen meteen.
   Of **kies de definitie** bij een onderdeel dat er al staat: eigenschap *definitie (bibliotheek)*
   in de inspector (element-verwijzing, alleen `onderdeeldefinitie`). De controle meldt dan dat
   bijwerken nog moet.
3. **Bijwerken uit de bibliotheek** (rechtsklikmenu van het onderdeel, of *Alles bijwerken uit de
   bibliotheek* voor het hele diagram; ook voor de assistent en de MCP) maakt pootjes en symbool
   (`bijwerken.js`). Een pootje wordt teruggevonden op de uuid van zijn veld en houdt zijn id en
   zijn draad, ook als nummer of naam veranderde; een nieuw pootje komt erbij; een pootje dat uit
   de definitie verdween gaat weg, of blijft staan als er nog een draad aan hangt en wordt dan
   gemeld (niet stil weghalen). Het midden van het symbool blijft waar het was; de draden leggen
   zich opnieuw. Eén undo-stap.

4. **Vastleggen in de bibliotheek** (rechtsklikmenu van een onderdeel, 1.12.0; `vastleggen.js`):
   een getekend onderdeel wordt een definitie en verwijst er daarna naar, meteen bij. Hier
   getekend: de pootjes (nummer, naam, soort, functie) van het onderdeel, de tekening het
   standaardsymbool van zijn soort met die namen (zonder standaardsymbool met dezelfde nummers: een
   doos uit de lijst). Uit KiCad: de definitie uit het symbool in het bronbestand (echte tekening,
   soorten, ruwe tekst voor de export); bestaat die met hetzelfde lib_id al, dan alleen de
   verwijzing. Doet niets bij een onderdeel dat al een definitie heeft.

Een nieuwe definitie komt vanzelf in de map Bibliotheek (`volgNieuweDefinities` in
`schakelingActivity.jsx`, zoals boomregel BOOM-1): uit de import, uit Vastleggen of van de
assistent, alleen bij een eigen wijziging.

**Een bibliotheek als eigen project** (1.12.0, plan *Gebruikte projecten* van OMNIUM-UI, fase 3):
gebruikt het werkproject een bibliotheekproject, dan staat dat alleen-lezen in de boom. Een
definitie daaruit op de schakeling slepen geeft een onderdeel met de verwijzing
`{projectId, profielId, elementId}`; de definitie wordt niet gekopieerd. Het profiel vindt haar via
een definitiebron (`zetDefinitieBron` in `definitie.js`); de Studio meldt daar `elementVan` uit
`studio/projectContext.js` aan. Plaatsen, symbool, export en bijwerken werken zo ook met een
definitie in een ander project. Is dat project niet geladen (of draait de handeling in de MCP),
dan meldt de controle dat (info, niet "verdwenen"), en maakt Vastleggen geen eigen kopie.

**Een onderdeel uit KiCad bijwerken** (1.12.0, afspraak M2-ELECTRONICA): zolang het in zijn
KiCad-stand staat (`data.kicadStand`, geen `data.stand`) komt zijn tekening uit het bronbestand.
Bijwerken houdt dan tekening, stand en plekken, en koppelt alleen: elk pootje krijgt veld, naam en
soort uit de definitie, het onderdeel versie en stempel. Ontbrekende of extra pootjes meldt de
controle.

Bij een onderdeel dat er al staat zijn kiezen en bijwerken twee stappen, omdat een handeling alleen de store raakt (geen dialoog:
de assistent en de MCP draaien haar zonder browser) en de motor geen hook kent op het wijzigen
van een eigenschap.

Of een onderdeel nog bij is, toont de controle. Die vergelijkt een **stempel** (`data.definitieStempel`,
een hash van wat het onderdeel overneemt) en niet alleen het versienummer. Zo telt ook een
definitie die in de Studio is bewerkt zonder dat de versie ophoogde.

Plaatsen en draaien (`plaats.js`, `symboolVoor`): een onderdeel met een definitie krijgt daaruit
zijn symbool en pootjes; zonder definitie blijft het standaardsymbool van de soort. Een onderdeel
uit KiCad zonder `data.stand` draait nog steeds via `kicad/draaiKicad.js`.

## Binnenwerk (profiel 1.13.0, `binnenwerk.js`, `voorbeelden.js`)

Wat er ín een onderdeel zit, als schakeling op een eigen diagram (KiCad kent dit niet). Op een
definitie: rechtsklik in de boom → *Handelingen* → **Binnenkant maken of bijwerken**. Dat maakt
het diagram `<definitie>:binnen` met elk zichtbaar pootje van de lijst als **poort**: een
pootje-element met `randVan` = de definitie en `definitieVeld` = de uuid van het veld (id
`<definitie>:poort:<uuid>`). Opnieuw kiezen voegt ontbrekende poorten toe en neemt naam en soort
over; een poort waarvan het veld weg is blijft staan. De definitie wijst met
`data.gedragDiagramId` naar het diagram; het komt in de map van de definitie.

Het binnenwerk is van het **type**: elke geplaatste NE555 deelt het. Een geplaatst onderdeel
neemt de verwijzing over bij plaatsen en bijwerken (eigenschap *binnenkant*, betekenis
`verwijzing`), dus dubbelklik op U1 opent de binnenkant. De binnenkant telt alleen mee in de
stempel als ze er is: bestaande definities houden hun stempel.

Voorbeelden (`binnenwerkVoorbeelden()`, zelf getekend naar het bekende blokschema):
- **NE555**: deler van 3 × 5k (CTRL op 2/3 VCC), twee comparators, SR-flipflop, ontlaadtransistor,
  uitgangstrap.
- **7805**: serietransistor, meetweerstand met stroombegrenzing, foutversterker met referentie
  (zener) en deler.

## Meerdelige onderdelen (profiel 1.14.0, `delen.js`)

Een 74LS00 is één behuizing met vijf delen. De velden zijn afgesproken met M2-ELECTRONICA (11-12),
die de export en import erop aansluit:

- **Definitie**: elk pootje-veld heeft `data.eenheid` (1, 2, …; **0 = gedeeld**: het staat op elk
  deel en is één fysiek pootje). `data.eenheden` = het aantal delen; `data.delen` =
  `[{eenheid, naam, symbool, symboolDeMorgan?, voeding?}]`, per deel een tekening (uit KiCad: de
  vormen en pootjes van die eenheid plus de gedeelde). `kicadSymbool` blijft het hele symbool.
- **Behuizing** (U1): een onderdeel met `data.definitie`, zonder pootjes en op geen diagram. Ze
  staat in de boom, in de map van het diagram van haar eerste deel. Haar naam is de bron.
- **Deel** (U1A): een onderdeel met `data.behuizing`, `data.eenheid` en `data.referentie`; het heeft
  de pootjes (van zijn eenheid en de gedeelde) en géén eigen `data.definitie`: `definitieVan`
  volgt de behuizing. De Morgan per deel: `data.stijl = 2`.
- **Plaatsen**: een meerdelige definitie uit de boom of de taakbalk geeft behuizing U1 en deel
  U1A (hook `naPlaatsen`); **Volgend deel plaatsen** (rechtsklik op een deel) zet het eerste
  ontbrekende deel ernaast.
- **Hernoemen**: de behuizing hernoemen (boom of inspector) hernoemt de delen mee, U3 → U3A, U3B
  (M3-hook `naHernoemen`, in dezelfde stap).
- **Controle** op de behuizing: een deel dat twee keer staat (fout), een gedeeld pootje dat op de
  delen aan verschillende netten hangt (fout), delen die nog niet geplaatst zijn (info). Nummers
  zijn uniek binnen de behuizing, behalve de gedeelde.
- `symboolVoorOnderdeel(deel)` geeft het symbool van dat deel en het veld `eenheid`.

## Vormen (profiel 1.16.0, `vormen.js`)

Mark (11-12): logische onderdelen kunnen meer vormen hebben; het zijn dezelfde onderdelen met een
andere weergave. Velden afgesproken met M2-ELECTRONICA:

- **Definitie**: de standaardvorm blijft `data.symbool` (of `data.delen[i].symbool`); andere vormen
  in `data.vormen` (of `data.delen[i].vormen`): `{demorgan: {symbool}, ieee: {symbool, bibliotheek,
  kicadSymbool, eenheid}}`. Elke vorm tekent dezelfde pootjes; anders meldt `controleerDefinitie`
  een fout.
- **Geplaatst**: `data.stijl` = de naam van de vorm ("demorgan", "ieee"); geen = standaard; `2`
  leest als "demorgan". De Morgan is per deel (KiCad `body_style` per geplaatst symbool); IEEE staat
  op de **behuizing**, want in KiCad hebben alle delen van één referentie hetzelfde lib_id.
- **Andere vorm** (rechtsklik): naar de volgende vorm, opnieuw getekend zoals bijwerken (pootjes en
  draden blijven, op nummer). Een onderdeel uit KiCad in zijn KiCad-stand wissel je in KiCad.
- **De lezer**: De Morgan uit hetzelfde symbool (`leesBibliotheek(boom, {stijl: 2})` van
  M2-ELECTRONICA: per eenheid stijl 2 en de gedeelde stijl 0; alleen eenheden met echt een stijl 2). IEEE (`voegIeeeSamen` in
  `verzamel`): een symbool uit `<bib>_IEEE` hoort bij de definities uit `<bib>` met dezelfde naam
  zonder logicafamilie (74LS00, 74HC00 → 7400) en dezelfde pootjesnummers; per deel gekoppeld op de
  pootjes. Het voedingsdeel heeft geen IEEE-vorm (IEEE tekent de voeding op elk deel). Op KiCad 10:
  114 IEEE-symbolen worden een vorm van 158 definities; 32 symbolen hebben De Morgan; geen fouten.
- **Pootjesstijl**: een pen heeft een achtste veld met de KiCad-stijl ("inverted", "clock",
  "input_low", "output_low", …); `tekenOnderdeel` tekent het bolletje, het klokdriehoekje en de
  IEEE-polariteitsdriehoek. Tekst in een symbool ("&", "≥1") wordt getekend. Een lege pootjesnaam
  blijft leeg op de tekening.
- `symboolVoorOnderdeel` geeft `stijl`, en bij IEEE het lib_id, de ruwe tekst en de eenheid van die
  vorm; `definitieVoorLibId(libId)` vindt de definitie ook bij het lib_id van een vorm.

Open (keuze Mark): bij IEEE heeft het voedingsdeel (E) in KiCad geen tegenhanger; in IEEE staan 7 en
14 op elk deel. De export moet de draden van E dan op de gedeelde pootjes van een ander deel zetten.

## Nog te doen

- Een apart, gebruikt bibliotheekproject (plan OMNIUM-UI *Gebruikte projecten*, 10-12, §7 en
  §13): de verwijzing wordt dan `<projectId>::<profielId>::<elementId>` (alleen `definitieId()`
  aanpassen), de controle loopt op de index (versie en stempel als indexvelden), en `isBij()`
  vergelijkt versies zodra de versie gepind is (fase 4); tot dan de stempel.
- Kiezen bij plaatsen kan door te slepen uit de boom en met de knoppen Onderdeel en IC; nog niet
  vanuit de assistent of de MCP (die plaatsen geen pootjes, zie de README van het profiel). Een
  eigen zoekvenster dat ook de gekozen map van de installatie onthoudt.
- De lijst bij de knoppen Onderdeel en IC toont alleen de definities in het werkproject, nog niet
  die in gebruikte projecten (slepen uit hun boom kan wel).
- Verborgen voedingspootjes (KiCad) krijgen nog geen pootje; in KiCad hangen ze aan het globale
  net met hun naam.
- Footprint (stap 7).
- De import (`naarCoreModel.js`, M2-ELECTRONICA) laat een onderdeel met `data.bibliotheek` naar
  de definitie met hetzelfde lib_id verwijzen; de export gebruikt `symboolVoorOnderdeel`.
- `onderdeeltype` zet het elementtype bij slepen uit de boom (1.9.0), niet als je de definitie
  later in de inspector kiest of bijwerkt.

Tests: `definitie.test.js`, `leesKicadSym.test.js`, `bijwerken.test.js`, `importeer.test.js`,
`mappen.test.js`, `vastleggen.test.js`, `projectverwijzing.test.js`, `binnenwerk.test.js`, `delen.test.js`, `vormen.test.js`, en
`tests/e2e/105-studio-schakeling-bibliotheek.spec.js` (import via het menu, de map in de boom,
bijwerken via het rechtsklikmenu).
