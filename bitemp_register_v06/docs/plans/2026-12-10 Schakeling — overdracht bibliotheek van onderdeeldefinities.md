# Schakeling: overdracht bibliotheek van onderdeeldefinities

10-12-2026, van M2-ELECTRONICA aan ONDERDEELBIEB. Opdracht van Mark: een tweede sessie bouwt de
bibliotheek van onderdeeldefinities voor het profiel Schakeling, terwijl M2-ELECTRONICA doorgaat
met de rondreis naar KiCad. Dit stuk zegt wat er besloten is, wat er al ligt, wat jij bouwt en
waar we elkaar raken.

Lees eerst: `web/vite/src/diagramprofielen/schakeling/README.md` (het profiel, de router, de
rondreis) en `CLAUDE.md` (metaniveaus, commit alleen op Marks woord, de repo is publiek).

## 1. Wat Mark besloten heeft (09-12 en 10-12)

- **KiCad is de standaard om op aan te sluiten.** Symbolen gaan mee in de rondreis: KiCad-symbolen
  gebruiken, eigen symbolen in KiCad-formaat kunnen schrijven. Inhoud van de bibliotheek liefst
  uit KiCad.
- **Een chip is geen elementtype per soort.** Geen 100.000 elementtypen, ook geen type per aantal
  pootjes. Een onderdeel is een ding met n pootjes dat zijn vorm krijgt door (a) het aantal
  pootjes en (b) een gekozen type; daarna zijn de functies van de pootjes bekend en kun je (c)
  doorklikken naar het diagram van de binnenkant, dat ook een schakeling is. Zonder binnenkant:
  de functies per pootje en een link naar het datasheet (online, een bestand, of S3).
- **Een NE555 is een M1-element**, geen M2-type. Definitie en gebruik zijn allebei model.
- Marks beeld van de definitie: een compartiment met het veldtype "pootje", met nummer (uniek in
  de reeks: een nieuw begrip), naam, functie of beschrijving, en zo nodig eenheid, schaal, bereik.
- **Footprint** als eigen M1-element, gelinkt. Veel op veel: één footprint past op veel
  onderdelen, één onderdeel bestaat in meer behuizingen. De definitie noemt welke passen, het
  geplaatste onderdeel kiest er één.
- **Versies bijhouden.** Een schema houdt de versie van de definitie waarmee het getekend is;
  bijwerken uit de bibliotheek is een bewuste handeling (zo doet KiCad het ook).
- **Waar de bibliotheek leeft:** voorlopig als map in hetzelfde project ("kan altijd
  gerefactored"). Later een apart, voor de meesten alleen-lezen project naast het werkproject;
  dat vraagt meerdere projecten tegelijk laden en is een vraag aan OMNIUM-UI. Verwijs daarom via
  het id van de definitie, dan verandert een schema niet als de bibliotheek verhuist.
- **Meerdelige onderdelen** (vier poorten in één chip, een dubbeltriode): een onderdeel dat
  onderdelen bevat. Mark: "als dat goed gaat met wie de poorten bezit".
- Kiezen van een onderdeel wordt een **zoekvenster**.

## 2. Wat er al ligt

- **Symbolen in de maat van KiCad**: `voorbeelden/symbolen.js`. Elk symbool: `vormen` (lijn,
  rechthoek, cirkel, boog) en `pennen` als `[naam, nummer, x, y, dx, dy, lengte]`, in
  rastereenheden van 1,27 mm, y omlaag, oorsprong in het midden. `icSymbool(...)` maakt een chip
  met pootjes links en rechts.
- **Plaatsen**: `plaats.js`. `standaardSymbool(elementType)` geeft het symbool waarmee een nieuw
  element begint; `onderdeelMetDelen` maakt bij het plaatsen de pootjes (elementen van het type
  `pootje` met `data.randVan`, `data.nummer`), `tekenOnderdeel` tekent in een stand (draaien,
  spiegelen) en `draaiOnderdeel` verhuist de pootjes mee. Dit is de plek waar "het type bepaalt
  de vorm" moet aanhaken: nu komt het symbool uit het elementtype, straks uit de definitie.
- **De KiCad-lezer**: `kicad/leesKicad.js` leest `lib_symbols` al tot dezelfde vorm (vormen,
  pennen met soort en naam, eenheden van een meerdelig symbool, `extends`). Een
  `.kicad_sym`-bibliotheek heeft dezelfde `(symbol …)`-lijsten; `leesBibliotheek` is daarvoor
  grotendeels herbruikbaar.
- **Naar KiCad**: `kicad/kicadSymbolen.js` schrijft onze symbolen als bibliotheeksymbool
  (`Omnium:weerstand`) en zoekt de stand; `kicad/naarKicad.js` schrijft een hier geplaatst
  onderdeel alleen als zijn pootjes die van het standaardsymbool zijn. Een chip met een eigen
  aantal pootjes gaat nu dus niet mee; dat lost de definitie op.
- **Een geïmporteerd onderdeel** draagt `data.bibliotheek` (het `lib_id` uit KiCad, bv.
  `Timer:NE555P`), `data.footprint`, `data.datasheet`, en bij meer delen `data.referentie` en
  `data.eenheid`; elk deel is nu een los onderdeel met dezelfde referentie.
- **De motor** kent wat je nodig hebt: compartimenten met velden (`CompartmentType`, `FieldType`
  in `diagramcore/types/schema.js`; een veld heeft een eigen `data.uuid`), de datatypen
  `element-verwijzing` (met filter `elementTypes`) en `veld-verwijzing`, `diagram-verwijzing`
  met `betekenis: "verwijzing"` voor de doorklik (zoals `subschakeling`), `hooks.valideer` per
  elementtype (zie `controle.js`), en handelingen (`acties`) op een elementtype en op het
  diagramtype, die ook de assistent en de MCP kunnen aanroepen.
- KiCad 10 staat op Marks machine: `C:\Program Files\KiCad\10.0\share\kicad\symbols\` (223
  bibliotheken, `.kicad_sym`) en `bin\kicad-cli.exe` om een export te toetsen.

## 3. Wat jij bouwt

Voorstel in stappen; elke stap is af met tests en docs. Wijk af als de code iets beters laat zien,
en meld het.

1. **Het elementtype `onderdeeldefinitie`** (M2), niet in het palet van een schakeling maar te
   maken in de bibliotheekmap: naam (NE555), omschrijving, datasheet, `binnenkant`
   (diagram-verwijzing, de doorklik), en een compartiment `pootjes` met per veld: nummer, naam,
   soort (de lijst van `POOTJE_SOORTEN`), functie, en de plek op het symbool (kant en volgorde).
   Het aantal pootjes volgt uit de lijst en wordt niet apart opgeslagen. Het symbool: begin met
   een afgeleide rechthoek uit de pootjes (zoals `icSymbool`); een eigen tekening
   (`data.symbool` in de vorm van `symbolen.js`) kan erbij voor wat uit KiCad komt.
   Controle (`hooks.valideer`): nummers uniek binnen de definitie.
2. **De verwijzing op een onderdeel**: eigenschap `definitie` (element-verwijzing naar een
   `onderdeeldefinitie`). Een handeling "Kies type…" (en bij het plaatsen van een chip) zet de
   verwijzing en maakt de pootjes uit de definitie: aantal, nummer, naam, soort, plek. Elk
   pootje onthoudt uit welk veld het komt (`data.definitieVeld` = de uuid van het veld), zodat
   draden blijven hangen als de definitie later verandert. Het onderdeel onthoudt de versie van
   de definitie.
3. **Bijwerken uit de bibliotheek**: een handeling op het onderdeel (en op het diagram: alles)
   die toont wat er verschilt en de pootjes en het symbool bijwerkt. Een pootje dat verdwijnt en
   nog een draad heeft: melden, niet stil weghalen.
4. **Vullen uit KiCad**: een lezer voor `.kicad_sym` die definities maakt (herbruik
   `leesBibliotheek`), met het `lib_id` als herkomst op de definitie. Daarmee kan de export een
   onderdeel met zo'n definitie als het echte KiCad-symbool schrijven, en herkent de import een
   onderdeel met `data.bibliotheek` als gebruik van die definitie.
5. **Het zoekvenster** om een definitie te kiezen. Stem af met OMNIUM-UI of de motor daar een
   dialoog voor heeft of dat het profiel er een bouwt.
6. **Meerdelige onderdelen**: de behuizing (U1) als onderdeel dat delen bevat (U1A, U1B). De
   delen hebben de pootjes; de voedingspootjes zijn een eigen deel (zo tekent KiCad het ook). De
   nummers zijn uniek binnen de behuizing. De delen staan los op het schema, soms op verschillende
   bladen: het bevatten is iets van het model, niet van de tekening. De definitie krijgt
   daarvoor delen met elk hun pootjes. Doe dit na stap 1 tot en met 3.
7. **Footprint** als elementtype, met "past in" vanaf de definitie en een keuze op het onderdeel.
   Klein, kan wanneer het uitkomt.

## 4. Open punten waar je een besluit van Mark voor nodig hebt

- **Licentie van de KiCad-bibliotheken.** Ze zijn vrij te gebruiken (CC BY-SA 4.0 met een
  uitzondering voor ontwerpen die ze gebruiken), maar de bibliotheekbestanden zelf meeleveren in
  onze publieke repo of in een project op de server is herdistributie. Zoek de precieze tekst op
  (kicad.org, "Libraries license") en leg Mark de keuze voor: inlezen van de installatie van de
  gebruiker, of een eigen selectie meeleveren met naamsvermelding.
- **Uniek nummer in een reeks** is nieuw. Begin met een controle in het profiel; of het een
  begrip van het M3 moet worden is een vraag voor M3-MOF en Mark.
- **Versie van een definitie**: een eigen versienummer op de definitie, of de tijd uit het
  register? Voorstel: een veld `versie` dat ophoogt bij een wijziging van de pootjes.
- **Schaal, eenheid, bereik** per pootje (Mark noemde ze): welke zijn er echt nodig?

## 5. Waar we elkaar raken

M2-ELECTRONICA werkt in de worktree `D:\Git\Bitemporal_2026_schakeling` aan `kicad/naarKicad.js`,
`kicad/kicadSymbolen.js`, `kicad/naarCoreModel.js`, `router.js` en `bedraad.js`. Neem een eigen
worktree en een eigen branch.

- **Begin in eigen bestanden** (bijvoorbeeld `bibliotheek/definitie.js`,
  `bibliotheek/leesKicadSym.js`, met eigen tests). Haak pas aan het eind in op `descriptor.js`
  (het nieuwe elementtype, de eigenschap, de handelingen) en `plaats.js` (het symbool uit de
  definitie). Meld het voordat je die twee aanraakt, dan stemmen we de volgorde van mergen af.
- **De export naar KiCad** (`naarKicad.js`) schrijf ik. Wat ik van jou nodig heb: een functie die
  voor een onderdeel het symbool geeft in de vorm van `symbolen.js` (`vormen`, `pennen`), en het
  `lib_id` als de definitie uit KiCad komt. Dan vervalt de beperking "alleen het
  standaardsymbool".
- **De import** (`naarCoreModel.js`): als jij de definities hebt, laat ik een geïmporteerd
  onderdeel naar zijn definitie verwijzen. Spreek het veld af voordat je het vastlegt.
- Na een wijziging van de descriptor: `npm run profielversies` in `render-svc` en
  `node scripts/profielen-voor-mcp.mjs` in `web/vite`; `tools/omnium-mcp/tools.test.mjs`
  vergelijkt de handelingen met de code.
- Tests: `node --import ./test/register-aliases.mjs --test "src/**/*.test.js"` in `web/vite`
  (`npm test` geeft in Git Bash nul tests). E2E op een eigen poort met een verse server.
- Marks eigen schema's om mee te toetsen staan in
  `D:\Git\Muziek\MusicBrain\hardware\schematics\` (gate8 simpel, vcf8kern tien bladen met een
  exotische chip, dac8, busboard groot). Alleen lezen, en niets ervan in de repo zetten.
