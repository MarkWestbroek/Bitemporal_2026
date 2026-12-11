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

## In de Studio (profiel 1.8.0, kiezen bij plaatsen 1.9.0)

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

Bij een onderdeel dat er al staat zijn kiezen en bijwerken twee stappen, omdat een handeling alleen de store raakt (geen dialoog:
de assistent en de MCP draaien haar zonder browser) en de motor geen hook kent op het wijzigen
van een eigenschap.

Of een onderdeel nog bij is, toont de controle. Die vergelijkt een **stempel** (`data.definitieStempel`,
een hash van wat het onderdeel overneemt) en niet alleen het versienummer. Zo telt ook een
definitie die in de Studio is bewerkt zonder dat de versie ophoogde.

Plaatsen en draaien (`plaats.js`, `symboolVoor`): een onderdeel met een definitie krijgt daaruit
zijn symbool en pootjes; zonder definitie blijft het standaardsymbool van de soort. Een onderdeel
uit KiCad zonder `data.stand` draait nog steeds via `kicad/draaiKicad.js`.

## Nog te doen

- Een apart, gebruikt bibliotheekproject (plan OMNIUM-UI *Gebruikte projecten*, 10-12, §7 en
  §13): de verwijzing wordt dan `<projectId>::<profielId>::<elementId>` (alleen `definitieId()`
  aanpassen), de controle loopt op de index (versie en stempel als indexvelden), en `isBij()`
  vergelijkt versies zodra de versie gepind is (fase 4); tot dan de stempel.
- Kiezen bij plaatsen kan nu door te slepen uit de boom; nog niet vanuit de taakbalk (een zoekbare
  lijst bij de knop *Onderdeel*), en niet vanuit de assistent of de MCP (die plaatsen geen
  pootjes, zie de README van het profiel). Een eigen zoekvenster dat ook de gekozen map van de
  installatie onthoudt.
- Verborgen voedingspootjes (KiCad) krijgen nog geen pootje; in KiCad hangen ze aan het globale
  net met hun naam.
- Meerdelige onderdelen (stap 6), footprint (stap 7).
- De import (`naarCoreModel.js`, M2-ELECTRONICA) laat een onderdeel met `data.bibliotheek` naar
  de definitie met hetzelfde lib_id verwijzen; de export gebruikt `symboolVoorOnderdeel`.
- `onderdeeltype` zet het elementtype bij slepen uit de boom (1.9.0), niet als je de definitie
  later in de inspector kiest of bijwerkt.

Tests: `definitie.test.js`, `leesKicadSym.test.js`, `bijwerken.test.js`, `importeer.test.js`,
`mappen.test.js`, en
`tests/e2e/105-studio-schakeling-bibliotheek.spec.js` (import via het menu, de map in de boom,
bijwerken via het rechtsklikmenu).
