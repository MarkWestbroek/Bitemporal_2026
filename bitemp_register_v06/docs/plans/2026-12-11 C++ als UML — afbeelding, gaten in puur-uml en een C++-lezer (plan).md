# C++ als UML — afbeelding, gaten in puur-uml en een C++-lezer (plan, 2026-12-11)

Aanleiding: plan *Simulatie van software en hardware* (11-12), stap 1: de structuur van de code als
model, zodat een scenario kan doordrillen naar de componenten die het realiseren. Voorbeeld:
de firmware van MusicBrain (C++17, Teensy 4.1; ook host-pc en WASM). De MusicBrain-code zelf staat
niet in deze repo; klassennamen zijn alleen voorbeelden.

Verwant: `2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE
(plan).md` (§5.1 het WASM-contract, §8 open vraag 1), `2026-12-06 Repo modeller — een
Omnium-project afleiden uit een repo (plan).md`.

Besloten is niets; dit is voorstel. Wat Mark koos (11-12): de notitie hier, en een proef met de
hand in project MusicBrain (§5).

Kort:

- **puur-uml dekt de kern al**: klassen, abstracte klassen, interfaces, enumeraties, datatypes,
  generalisatie, realisatie, compositie en packages.
- **Wat een C++-programma tot systeem maakt, staat in twee andere profielen die er al zijn.**
  Component & deployment heeft bibliotheken, programma's, artefacten (`.a`, `.hex`, `.wasm`) en
  doelplatforms. Composite structure heeft modules met poorten en een patch als bedrading.
- **De gaten zijn klein en allemaal M2**: stereotypes, eigenschappen van operaties, templates,
  soorten dependency, geneste klassen, en poorten met een soort en een klok. Er hoeft niets op M3.
- **Lezer**: tree-sitter als basis, clang als preciezere optie. Plus een catalogus die zegt hoe
  modules, poorten en registratie in déze code herkend worden, zoals `catalogus/django.json`.

## 1. Drie indelingen, drie plekken

C++ kent drie indelingen die elkaar overlappen: de **namespace**, de **map** en het **build-doel**
(CMake-target, PlatformIO-omgeving). Ze krijgen elk een eigen plek in het model:

| Indeling | In het model | Profiel |
|---|---|---|
| namespace (`mb::runtime`, `mmb_link`, `mmb_dsp`) | package (genest zoals de namespace) | puur-uml |
| map | geen eigen element; de bron van elk element noemt het bestand | — |
| build-doel (`musicbrain_core`, de Teensy-app, een wasm-module) | component (bibliotheek of programma), met een artefact dat het manifesteert | component & deployment |
| doelplatform (Teensy 4.1, host-pc, browser) | device / execution environment; het artefact wordt erop gedeployd | component & deployment |

De verbinding tussen de twee profielen is een **kruisverband**: een klasse uit puur-uml
*realiseert* een component. Zo blijft de klassenstructuur in één taal, en het systeem in de andere.

## 2. Afbeeldingstabel C++ → Omnium

### 2.1 Typen

| C++ | Omnium (puur-uml) | Regel voor de lezer |
|---|---|---|
| `class`/`struct` met gedrag | klasse | — |
| klasse met een puur virtuele methode | klasse, `abstract` | `= 0` aanwezig |
| klasse zonder velden, alleen puur virtuele methoden (`IStore`, `ITransport`) | interface | C++ heeft geen interface; dit is de gangbare afspraak |
| `struct` met alleen publieke velden, zonder virtual (`CvValue`, `InputEvent`) | datatype | geen identiteit, waardesemantiek |
| `enum class` / `enum` | enumeratie; literals met waarde | het onderliggende type (`: uint8_t`) mist (§3, gat 6) |
| `std::variant<float,bool,int32_t>` (`ControlValue`) | datatype «variant», de alternatieven als attributen | stereotype mist (gat 1) |
| klassetemplate (`KernelStream<Kernel, Ins, Outs>`) | klasse met templateparameters | mist (gat 3) |
| `using X = Tpl<args>` (`FadersModule = ManualCvModule<false>`) | klasse, «bind» naar de template | mist (gat 3, 4) |
| *concept* zonder basisklasse (de DSP-kernels: `Init`, `Process`, `kControls` …) | interface «concept»; elke kernel *realiseert* hem | de lezer leidt de realisatie af uit de aanwezige leden |
| `std::function`, functiepointer-alias (`Factory`, `ConfigHandler`) | datatype «callback» | stereotype mist (gat 1) |
| vrije functies in een namespace of bestand | klasse «utility» per namespace (zoals EA) met de functies als statische operaties | stereotype en `statisch` missen (gat 1, 2) |
| geneste klasse of enum (`Ahdsr::Phase`, `CvGraph::Route`) | eigen element in hetzelfde package, naam gekwalificeerd | echte nesting mist (gat 5) |
| gevendorde bibliotheek (`mi-*`, `stk`, ArduinoJson) | package of component, niet uitgepluisd | alleen naam en versie |

### 2.2 Leden en verbanden

| C++ | Omnium | Opmerking |
|---|---|---|
| veld van een primitief type, enum of datatype | attribuut | taaleigen typen (`uint32_t`, `std::string_view`) als vrije tekst (gat 6) |
| `static constexpr` (`kTypeId`, `kCvTickRateHz`) | attribuut, statisch + `{readOnly}` + standaardwaarde | `statisch` mist (gat 2) |
| veld van een klassetype *by value*, `unique_ptr`, container van `unique_ptr` | compositie (deel → geheel), kardinaliteit uit de container | de levensloop is eigendom: hier mag de lezer wél compositie zeggen |
| pointer of referentie (niet-eigenaar) | associatie, navigeerbaar naar het doel | — |
| methode | operatie (signatuur, retourtype) | `virtual`, `= 0`, `static`, `const`, zichtbaarheid missen (gat 2) |
| `override` | geen eigen verband: volgt uit de generalisatie | de lezer gebruikt het om interface-realisatie te herkennen |
| `: public Basis` | generalisatie (of realisatie als de basis een interface is) | `private`-overerving: dependency |
| operator-overloads, `static operator new/delete` | operaties | geheugenplaatsing (PSRAM) is een deployment-eigenschap, geen klassenstructuur |
| fabriek in een register (`Registry`: typeId → `std::function`) | `Registry` «instantiate» de abstracte `Module` (één lijn); per module `kTypeId` als attribuut | niet 121 lijnen tekenen: de typeId zegt genoeg (gat 4) |
| `#include` tussen bibliotheken | dependency «use» tussen packages/componenten | uit de buildbestanden, niet per bestand |

### 2.3 Module-runtime: poorten, controls en de patch

Hier hangt de simulatie straks aan vast.

| Firmware | Omnium | Profiel |
|---|---|---|
| moduletype (`tp_mmb_vcf`, klasse `VcfModule`) | component met poorten op de rand; de klasse realiseert hem (kruisverband) | component & deployment |
| poort (`in`, `cv`, `gate`, `out_N`) | poort: naam, richting, **soort** (signaal: audio, cv, gate, trigger; bericht: midi, spi, i2c), **klok** (audio-blok, 1 kHz) | soort en klok missen (gat 7) |
| control (`cutoff`, `q`) | eigenschap van de component (naam, type, standaard, bereik) | — |
| wasm-module van het moduletype | artefact «manifest» de component, met repo, versie en pad | pin mist (gat 7) |
| patch (welke instanties, welke verbindingen) | **M1-inhoud**: composite structure, parts (instantie van de component) en connectors poort-naar-poort | geen klassenstructuur; apart diagram per patch |

In de code zijn poorten **impliciet**: een module antwoordt op naam, in `inputPort`,
`outputPort`, `inputPortKind` en `setControl`. Een lezer met een syntaxboom ziet in wélke methode
de naam vergeleken wordt, en weet dus de richting (in of uit) en de soort (de teruggegeven
`PortKind`). Dat is meer dan het huidige contract (`module-types.json`) kent: daar staan alleen
namen.

De runtime-graaf (de patch) is geen klassenstructuur maar een **model in die structuur**: de
editor maakt hem, de firmware voert hem uit. In Omnium past hij als composite structure (parts
en connectors) of als objectdiagram. Hij komt niet uit de code: hij komt uit de patch-JSON.

## 3. Gaten in puur-uml en een voorstel per gat

Alle voorstellen zijn M2: een eigenschap of keuze in de descriptor, geen motorwerk. (Bij het bouwen bleek gat 2 toch drie waarden in de M3-opsomming `Betekenis` te vragen; zie §6.)

| # | Gat | Voorstel | Waar |
|---|---|---|---|
| 1 | **Geen stereotype op klasse, datatype en interface** (alleen de vaste van het type). C++ heeft er veel nodig: «struct», «utility», «variant», «concept», «callback», «singleton». | eigenschap `stereotype` op de classifier (vrije tekst met suggesties), getoond boven de naam; zoals `data.stereotype` in canoniek-uml | puur-uml, minor |
| 2 | **Operatie is alleen een signatuur.** Geen zichtbaarheid, `static`, abstract (`= 0`), `const`, parameters. Ook het attribuut kent geen `statisch`. | op het fieldType operatie: zichtbaarheid, statisch, abstract, *query* (UML `isQuery` = `const`); op attribuut: statisch (onderstreept). Parameters blijven in de signatuur | `umlEigenschappen.js`, puur-uml minor |
| 3 | **Geen templates.** | eigenschap `templateparameters` op klasse en interface (tekst, getoond als het gestippelde vakje rechtsboven); binding via gat 4 | puur-uml, minor |
| 4 | **Dependency heeft een vast «use»-label.** | keuze `stereotype` op de dependency: use, bind, instantiate, call, friend; leeg = «use». Component & deployment heeft al zo'n veld | puur-uml, minor |
| 5 | **Geen geneste klassen.** | voor nu de gekwalificeerde naam (`Ahdsr::Phase`). Later: klasse als container voor klassen (`containerVoor`), dezelfde motor als package | puur-uml, later |
| 6 | **Primitieven zijn die van UML** (String, Integer, Real, Boolean, Date). | typeLabel vrije tekst laten toelaten (te toetsen of de Studio dat nu al bewaart), of een lijst met de primitieven van de taal (`uint8_t`, `float`, `std::string_view`) | puur-uml |
| 7 | **Poort zonder soort en klok; artefact zonder pin; geen berichten naar een poort.** | poort: `soort` (keuze in twee groepen: signaal = audio, cv, gate, trigger; bericht = midi, spi, i2c; per profiel aan te vullen) en `klok`; artefact: repo, versie (commit of tag), pad, zoals het pinnen bij gebruikte projecten. Een levenslijn die een component is, biedt zijn poorten aan als berichten (net zoals `operatiesVan` operaties aanbiedt) | component & deployment + sequence; **afstemmen met M2-ELECTRONICA** (plan §5.1) |

Open vraag 1 van het simulatieplan (WASM als eigenschap of eigen type) beantwoordt UML zelf al:
het is een **artefact** dat een component **manifesteert**. Het ontbreekt alleen aan de pin (gat 7).

Afgestemd met M2-ELECTRONICA (11-12):

- **Gate en trigger zijn twee soorten** (Mark, 12-12). Een gate is een niveau waarvan de duur telt; een trigger is een puls waarvan alleen de flank telt. De firmware van MusicBrain maakt dat onderscheid niet: `gate` en `trig` geven allebei `PortKind::Gate`. Het model mag fijner zijn dan de code; de lezer haalt trigger uit de catalogus (de naam van de poort) of laat hem aan de modelleur.
- **Berichtpoorten zijn de grens.** Op een poort van de soort midi, spi of i2c zit de grens uit het simulatieplan §5.1/§5.2. Een SPI-frame naar een DAC wordt pas een spanning in het chipmodel van de onderdeeldefinitie (profiel Schakeling); de firmware-component weet daar niets van. I2C hoort daar ook bij (Mark, 12-12): de kaartbus gebruikt SPI en I2C.
- **Het WASM-ABI houdt het renderen in blokken** (MusicBrain: `mmb_render`). Daarnaast komen `bericht_in` en `berichten_uit`, met een tijdstempel in ticks. De klok staat per poort.
- **Eén bron voor de poorten.** Dat zijn de poorten die de lezer uit de syntaxboom haalt, niet twee handmatige lijsten (het contract en de wasm-wrappers) die nu uiteenlopen.
- **Doordrillen.** Een levenslijn die een component is, biedt zijn poorten aan als berichten. Dat is de kern van het doordrillen.

## 4. Voorstel: een C++-lezer voor de repo modeller

### 4.1 Parser

| | tree-sitter-cpp (WASM, in Node) | clang (`-fsyntax-only -Xclang -ast-dump=json`, of libclang) |
|---|---|---|
| nodig | niets buiten Node | clang op het pad + de juiste include-paden en defines |
| ontbrekende headers (Arduino, Teensy Audio) | geen probleem: hij leest syntax | fouten; klassen die van `AudioStream` erven worden ongeldig, tenzij er stubs of de framework-headers bij zijn |
| macro's (`MMB_KERNEL_HOST`) | niet uitgeklapt | uitgeklapt |
| typen oplossen (welke `Module`?) | zelf, via namespace en includes | exact |
| templates, `override`-ketens | als tekst | exact |
| commentaar | buiten de boom | buiten de boom |
| veiligheid | ontleden, niets uitvoeren | ontleden en compile-time rekenen (constexpr, templates); geen code gedraaid. Time-out per bestand |

**Voorstel: tree-sitter als basis, clang als preciezere optie** (zoals Python nu optioneel is).

- tree-sitter past bij de basis die het repo-modellerplan al voor andere talen noemde, werkt op
  elke repo zonder buildconfiguratie, en dekt voor deze firmware vrijwel alles: de hiërarchie, de
  leden, de enums, en de naamvergelijkingen die poorten en controls geven.
- clang wint bij macro's en bij het oplossen van typen. Include-paden haalt de lezer zelf uit de
  tekst van `CMakeLists.txt` en `platformio.ini`. Hij draait geen `cmake` of `pio`: PlatformIO
  voert Python-scripts uit de repo uit (`extra_scripts`), en dat is uitvoeren.

De lezer levert **dezelfde syntaxsamenvatting** als `python_syntax.py` (klassen met basisklassen,
attributen, methoden; functies; imports), aangevuld met wat C++ extra heeft: namespace, `virtual`,
`= 0`, `static`, `const`, zichtbaarheid, templateparameters, `enum class` met waarden, en per
methode de stringconstanten waarmee een parameter vergeleken wordt.

### 4.2 Herkenners

- **Algemeen C++**: de regels uit §2 (interface, datatype, compositie uit eigendom, associatie
  uit pointers, «utility» per namespace, concept-realisatie).
- **Per codebasis een catalogus** (gegevens, geen code), zoals `catalogus/django.json`. Voor
  MusicBrain zegt die bijvoorbeeld:
  - een moduletype is een niet-abstracte afstammeling van `mb::runtime::Module`, met typeId uit `kTypeId`;
  - een vergelijking van `portId` in `inputPort`/`inputPortKind` is een poort *in*, in `outputPort`/`outputPortKind` een poort *uit*;
  - een vergelijking van `controlId` in `setControl` is een control;
  - `registerFactory` hoort bij het register.

  Daarmee doet de lezer wat `tools/contract_dump.py` nu met regexen doet, maar op de syntaxboom.

### 4.3 Wat hij oplevert (mappen in het project)

| Map | Inhoud | Profiel |
|---|---|---|
| Structuur | packages per namespace; per package een klassendiagram; aparte diagrammen per hiërarchie (alle moduletypen onder `Module` passen niet in één plaat: groeperen per basis en per soort) | puur-uml |
| Componenten | bibliotheken en programma's uit de buildbestanden, met «use» ertussen; per moduletype een component met poorten en controls (gegenereerd; niet alle 120 op één plaat) | component & deployment |
| Uitrol | doelplatforms en artefacten (`.a`, firmware, `.wasm`), «deploy» | component & deployment |
| Rapport | wat niet gelezen of herkend is, en waar code en contract niet kloppen | — |

Elk element draagt zijn bron (bestand, regel), zoals nu.


## 5. Proef: de module-runtime met de hand (11-12)

In project MusicBrain op app staat in map *8 Firmware — structuur* het klassendiagram
*mb::runtime — module-runtime (core)*. Het is met de hand overgenomen uit de headers van één
namespace, binnen het huidige puur-uml en via de Omnium-MCP.

- **Inhoud.** Eén package, 23 elementen en 17 relaties:
  - de abstracte basis `Module`, met daaronder `CvModule` en `Envelope`;
  - de moduletypen uit core;
  - `Registry`, `CvBus` en het interface `BreakoutSink`;
  - `ControlValue` en `Registry::Factory` als datatype;
  - drie enumeraties, waarvan twee genest.
- **Wat paste.** De hiërarchie (generalisatie als boom), het interface met een associatie
  (`CvBreakout` → `BreakoutSink`, rol `sink_`, 0..1), de enumeraties, en attributen en operaties
  met C++-typen als tekst.
- **Wat wrong**, precies op de gaten uit §3:
  - `= 0` en `static` staan in de signatuur (gat 2). `{static, readOnly}` staat in de naam van `kTypeId` (gat 2).
  - `std::variant` en `std::function` zijn kale datatypes zonder stereotype (gat 1).
  - De fabriek is een dependency met het label «use», terwijl hij «instantiate» bedoelt (gat 4).
  - `Module::PortKind` en `Ahdsr::Phase` zijn gekwalificeerde namen, met een dependency "genest" (gat 5).
- **Wat de MCP nog niet kan** (tool, geen M2):
  - Een beschrijving zetten. Daardoor draagt een element zijn bron (bestand, regel) nog niet.
  - Attributen en operaties van één element in één aanroep. Dat ging nu in twee rondes.

## 6. Stappen (voorstel)

| Stap | Wat | Waar |
|---|---|---|
| 1 | Gaten 1–4 dichten (stereotype, eigenschappen van operatie en attribuut, templates, soort dependency): één minor van puur-uml. **Gedaan 12-12: puur-uml 3.1.0** (zie STUDIO.md). Afwijkend van §3: statisch, abstract en query vroegen drie nieuwe waarden in de M3-opsomming `Betekenis`, omdat de motor ze tekent (onderstreept, cursief, `{query}`). Het gestippelde vakje van een template staat nog open (motorwerk); de naam toont `Naam<T>` | puur-uml, `umlEigenschappen.js` |
| 2 | Gat 7 met M2-ELECTRONICA: poort met soort en klok, artefact met pin, berichten naar een poort. **Gedaan 12-12: component & deployment 1.1.0** (zie §6.1) | component & deployment, sequence |
| 3 | C++-syntaxsamenvatting met tree-sitter, in dezelfde vorm als `python_syntax.py`. **Gedaan 12-12** (zie §6.2) | repo modeller, `syntax/` + `lezers/` |
| 4 | Herkenner C++ (algemene regels) + catalogus per codebasis (moduletypen, poorten, controls). **Gedaan 12-12** (zie §6.3) | repo modeller, `herkenners/` + `catalogus/` |
| 5 | Bouwers voor de mappen Structuur, Componenten en Uitrol. **Gedaan 12-12** (zie §6.4) | repo modeller, `bouwers/` |
| 6 | Proef op de hele firmware; de handproef van §5 vervangen door de afgeleide versie. **Gedaan 13-12** (zie §6.5): map 9 naast de handproef in map 8 | project MusicBrain |
| 7 | Optie clang voor macro's en het oplossen van typen. **Anders gedaan 13-12** (zie §6.6): clang bleek niet nodig; wel een tweede bron voor de poorten | repo modeller |

### 6.1 Stap 2: wat er nu is (12-12)

Component & deployment 1.1.0:

- **Poort:** `soort` (keuze; signaal: audio, cv, gate, trigger; bericht: midi, spi, i2c) en `klok`
  (vrije tekst: "44,1 kHz / 128", "1 kHz", "bij bericht"). `poortGroep(soort)` geeft signaal of bericht.
- **Artifact:** naast `bestandsnaam` de pin `repo`, `versie` (commit of tag) en `pad`. Deployment
  specification erft ze mee.
- **Doordrillen:** een component biedt in een sequence zijn poorten aan als berichten (niet de
  uitgaande), daarna zijn operaties (`operatiesVan`). Een levenslijn die instantie is van een
  component, kiest zo een poort als bericht.
- Nog niet: de soort is niet zichtbaar op het diagram (alleen in de inspector).

Wat de WASM-kant van MusicBrain nu doet (FW-WASM, 12-12), en wat dat voor het model betekent:

- **Klok per module, niet per poort.** Op de hardware zijn er twee: het audioblok (128 samples op
  44,1 kHz) en een CV-tick van 1 kHz. In wasm heeft elke module een eigen rate en blokgrootte
  (`mmb_native_rate`, `mmb_block`; sommige instelbaar); MIDI is event-gedreven. Het model zet de klok
  per poort; de lezer vult hem uit de module. Dat is fijner dan de code, en mag.
- **Geen versie per wasm.** Geen manifest of hash; de pin is de git-commit van het bestand, of de
  firmware-tag. De editor haalt in de praktijk "wat er op de server staat". Een hash van het bestand
  zou de lezer zelf moeten berekenen.
- **Trigger bestaat in het ABI niet** (drie soorten: audio, cv, gate; de wrapper doet zelf
  flankdetectie). Het model is fijner; de lezer haalt trigger uit de catalogus of de poortnaam.
- **Berichten:** `bericht_in`/`berichten_uit` met tijdstempel (simulatieplan §5.2) bestaan niet en zijn
  niet gepland. Er is een optionele export voor één MIDI-bericht zonder tijdstempel (geldt vanaf het
  volgende blok), en exports voor telemetrie en sampledata. SPI- en I2C-frames komen in het ABI niet
  voor. Voor de simulatie is dat een open punt voor M2-ELECTRONICA en MusicBrain.

**Besluit Mark (12-12, via M2-ELECTRONICA; simulatieplan §5.1 en §8 open vraag 5):** MusicBrain breidt het
WASM-ABI uit met **uitgaande SPI- en I2C-frames per blok**: per blok een lijst frames (bus, chip-select of
adres, bytes), gevoed door de virtuele SPI-bus van de host-HAL. Het chipmodel blijft in de bibliotheek
(profiel Schakeling). Tot die uitbreiding er is, loopt de keten alleen tot en met de software. Van het
bestaande ABI neemt Omnium over:

- **De klok hoort bij de component; de poort erft hem.** Gebouwd in component & deployment 1.2.0
  (12-12): `klok` op de component, op de poort alleen als hij afwijkt (`klokVan`).
- **De pin is de git-commit** van het bestand.
- **Trigger blijft een soort in het model**; MusicBrain gebruikt hem niet.
- **MIDI in zonder tijdstempel**, geldig vanaf het volgende blok, is goed genoeg.

**Gebouwd in MusicBrain (FW-WASM, 12-12, daar nog niet gecommit):** bus-frames, versie 1. Een module
met `MMB_BUS` laat de kaartdrivers ongewijzigd draaien tegen een host-HAL; na elk blok staat er een
bytestroom met per frame een kop (soort: SPI, I2C of strobe; bus; chip-select of adres; SPI-modus;
lengte) en de bytes. Strobes (LDAC, CONVST) kwamen erbij: zonder LDAC weet een DAC-model niet wanneer
zijn uitgang verandert. Alleen uitgaand; binnen een blok geen tijdstempel. De tests daar toetsen de
bytes tegen de datasheets van een DAC (AD5754), een schuifregister (74HCT595) en een I/O-expander
(MCP23017): goede voorbeelden voor de chipmodellen in de onderdeelbibliotheek.

### 6.2 Stap 3: de C++-lezer (12-12)

`syntax/cpp_syntax.mjs` en `lezers/cpp.mjs` in de repo modeller, met `web-tree-sitter` 0.25.10 en
`tree-sitter-cpp` 0.23.4 (allebei MIT; alleen de WASM-grammatica, de native binding wordt niet
gebouwd: `ignore-scripts=true`).

- **Samenvatting per bestand:** includes, namespaces (ook `a::b` en genest), klassen met basis
  (toegang, virtual), templateparameters, attributen en methoden (zichtbaarheid, static, virtual,
  `= 0`, const, override, constexpr, standaardwaarde per declarator), geneste klassen en enums,
  aliassen, macro's, vrije functies en definities buiten de klasse (`Ahdsr::setControl` in de .cpp).
  Wat in `#if`/`#ifdef` staat, telt mee.
- **Vergelijkingen:** per functie de stringconstanten waarmee een parameter vergeleken wordt, met
  het gevolg: `portId == "gate"` → `PortKind::Gate`, `controlId == "attack"` → `attackTicks_ = …`.
  Ook `"x" == p`, `strcmp(p, "x") == 0` en `p.compare("x") == 0`. Hieruit haalt de herkenner (stap
  4) poorten en controls.
- **Feiten:** `bronbestand`, `include`, `namespace`, `cppKlasse`, `erft`; meegeleverde code
  (`third_party`, `vendor`, …) wordt gelezen, maar levert geen eigen klassen. De map `.pio`
  (PlatformIO) slaat de repo modeller over.
- **Bouweenheden** (Mark, 12-12): een repo met meer programma's en bibliotheken die elk hun eigen
  kopie van code meenemen. Een eenheid is een map met een buildbestand (`platformio.ini`,
  `CMakeLists.txt`, `library.json`) of een map onder `lib/`; wie wie gebruikt volgt uit de includes.
  Een basisklasse wordt eerst in de eigen eenheid gezocht, dan in wat die gebruikt. Dezelfde klasse in
  twee eenheden is een variant (sleutel `naam@eenheid`), geen fout.
- **Op MusicBrain** (hele repo, 1003 bestanden): 6 s, 28 bouweenheden, 990 klassen in 33 namespaces,
  207 keer overerving. Zonder eenheden leken 41 klassen dubbel; het waren vooral varianten: elke
  bibliotheek van Mutable Instruments heeft een eigen stmlib, en Cortex (`app-modular-brain`) en
  Elements (`app-elements`) hebben elk een eigen `AudioModule`. Nu staan 171 klassen als variant en
  blijven 7 echte dubbelingen binnen één eenheid over (o.a. `mb::IDisplay`). De Cortex-modules erven
  van hun eigen `AudioModule` (90), de Elements-modules van de andere (3). Een paar bestanden hebben
  stukken die tree-sitter niet herkent, vooral macro-zware bibliotheekcode en `.c`-bestanden met
  footprintgegevens.

### 6.3 Stap 4: herkenner en catalogus (12-12)

`herkenners/cpp.mjs` in de repo modeller.

- **Algemene regels**, voor elke C++-repo: de rol van een klasse (interface: alleen pure virtuele
  methoden; datatype: alleen publieke velden; abstract; klasse), verbanden uit de leden (`bevat` bij
  een waarde, `unique_ptr`, array of vector van een bekende klasse; `verwijstNaar` bij een pointer,
  verwijzing of `shared_ptr`), en per namespace de vrije functies («utility»).
- **Catalogus per codebasis** (JSON, met `--catalogus`): een moduletype is een niet-abstracte
  afstammeling van een basisklasse, met zijn typeId uit een attribuut. Per methode staat erbij of ze
  poorten (richting; soort uit het gevolg, zoals `PortKind::Cv` → cv) of controls geeft. Een klasse
  zonder eigen methode erft die van de dichtstbijzijnde voorouder. `soortOpNaam` maakt het model fijner
  dan de code (trig → trigger); `hulpfuncties` zegt welke namen een hulpfunctie dekt
  (`cvPortIs(p, "rate")` → rate en rate_cv). Noemt de catalogus een contract, dan worden de verschillen
  gemeld.
- **Waar de catalogus staat:** een catalogus met namen uit een besloten codebasis blijft buiten deze
  publieke repo. Die van MusicBrain staat naast de briefing (`Omnium-musicbrain/repo-modeller/`); in
  de repo staat alleen die van de proefrepo.
- **Op MusicBrain:** 121 van de 123 moduletypen uit het contract herkend, met 795 poorten (richting
  en soort) en 898 controls. Verschillen met het contract: 66 zonder en 36 met de hulpfunctie
  `cvPortIs` in de catalogus. Wat overblijft zijn vooral genummerde poorten en controls (`in1`..`in16`,
  `gate_1`..`gate_12`, `vol1`..), die de code met eigen hulpfuncties of letter voor letter ontleedt;
  een vorm voor genummerde namen in de catalogus is een vervolg. Verder meldt het rapport echte
  verschillen tussen code en contract (een moduletype dat alleen in de code staat, controls die alleen
  in de code staan); die staan bij de bevindingen voor MusicBrain.

### 6.4 Stap 5: de bouwers (12-12)

`bouwers/cpp.mjs` maakt drie submappen van *3 Structuur* (de lijst met mappen op het hoogste
niveau is al acht lang):

- **Klassen** (Puur UML): per namespace een package op een overzicht *namespaces*. De klassen staan
  per overervingsboom op een plaat van hooguit 24, opgesteld zoals de modelleerstijl van het
  repo-modellerplan (§15.6, regel 14): basis boven, afstammelingen eronder, losse klassen in een rij
  eronder. Interface en datatype komen uit de rol (stap 4). Operaties staan in hun eigen vak, met
  zichtbaarheid, statisch, abstract en query (puur-uml 3.1.0). Een lid van een datatype is een
  waarde en blijft een attribuut, zonder lijn. Een relatie tussen twee platen staat in het model,
  maar zet het andere uiteinde niet op de plaat.
- **Componenten** (Component & deployment 1.2.0): de bouweenheden met «use», in lagen, rijen van zes
  en de losse eenheden apart onderaan. Per moduletype een component met de poorten op de rand (in
  links, uit rechts, met soort), de controls als eigenschappen, de klok uit de catalogus, en de
  wasm-module als artifact met pin (repo, commit, pad) en «manifest». Kruisverband: de klasse
  realiseert de component.
- **Uitrol:** per PlatformIO-omgeving het bord als device met de firmware als artifact; de browser
  als uitvoeromgeving van de wasm.
- Wat een plan niet kan, gaat er daarna als operatie bij: een poort op de rand (ten opzichte van
  zijn gastheer), de vlaggen op een veld.
- **Op MusicBrain** (catalogus met namespaces `mb`, `mb::*`, `mmb_link`): 21 klassendiagrammen met 532
  elementen en 257 relaties; 16 diagrammen met componenten (26 bouweenheden, 121 moduletypen met 795
  poorten, 111 wasm-artifacts) en de uitrol (4 borden, 6 firmwares); 121 kruisverbanden.
- **Plaat met bouweenheden** (Mark, 12-12): bibliotheken met hetzelfde voorvoegsel (drie of meer, zoals
  `mi-*`) staan samen in een component (UML: een component bevat componenten); wie twee of meer leden
  gebruikt, krijgt één «use» naar de groep, met de leden in de beschrijving. Programma's (`app-*`)
  groeperen niet. Eenheden onder een andere hoofdmap (`tools/`) staan in een eigen blok rechts; losse
  eenheden onderaan. Op MusicBrain: van 30 naar 21 lijnen.
- **Nog open:** routes om blokken heen zoals bij het gegevensmodel; de opstelling op betekenis
  (AI-stap G of regels 14–17 in de bouwer) voor de klassendiagrammen. Stap 6 (de handproef op app vervangen door de afgeleide versie) en 7 (clang).

### 6.5 Stap 6: naar project MusicBrain (gedaan 13-12)

Besluiten Mark (12-12): het afgeleide model komt in een **nieuwe map "9 Firmware (uit de code)"** in
project MusicBrain op app; de handproef in map 8 blijft staan (Mark haalt hem weg als hij wil). Eerst
een studio-release met puur-uml 3.1.0 en component & deployment 1.2.0, dan pas schrijven.

`tools/repo-modeller/naar-project.mjs` zet de diagrammen onder *3 Structuur* uit een run als nieuwe
map in een bestaand project, langs de operaties van de projectsync. Het raakt niets wat er al staat,
geeft alle id's een voorvoegsel, en doet niets als de map al bestaat of een id botst. De proef tegen
app (`--proef`, alleen lezen) slaagt: 21 klassendiagrammen met 532 elementen, 16 diagrammen met 1211
elementen, 121 kruisverbanden, in 15 operaties (1,4 MB).

**Geschreven 13-12** (na studio 0.65.0 op app, commit 4243fff4; Marks akkoord): map *9 Firmware (uit de
code)* in project MusicBrain, uit een run op MusicBrain-commit 6f3eb6ce. Op de server gecontroleerd: drie
submappen, 37 diagrammen, 532 + 1213 elementen, 121 kruisverbanden. Map 8 (de handproef) staat er nog.

### 6.6 Stap 7: geen clang, wel een tweede bron (13-12)

**Clang bleek voor MusicBrain niet nodig.** Tree-sitter mist in de eigen code alleen kleine stukken in 6
bestanden (`#if __has_include(…)`, regels met `MMB_EXPORT(…)`, wat JUCE); geen klasse of poort komt uit
een macro, en sinds de bouweenheden vindt de lezer de juiste basisklasse. Typen exact oplossen vraagt per
bestand de hele AST, met include-paden en stubs voor de Teensy- en Arduino-headers: veel werk zonder
winst. Besluit Mark (13-12): niet bouwen.

**Wel gebouwd: een tweede bron voor de poorten.** De 114 wasm-wrappers (`tools/mmb-wasm/*_wasm.cc`)
zetten hun poorten en controls in tabellen (`MmbPort MMB_INPUTS[] = { { "gate", MMB_GATE, … } }`). De
syntax bewaart een initialisatielijst nu als gegevens; de catalogus noemt bestanden, variabelen en de
namen van de soorten (`wasm`). De herkenner legt per moduletype de poorten en controls uit de firmware
naast die uit de wasm. Aliassen tellen als gelijk: wat één hulpfunctie dekt (rate en rate_cv), en in een
audiomethode met `aliassen: true` namen in dezelfde voorwaarde (`in_l || in`); in een soort-methode
niet, want daar hebben verschillende poorten hetzelfde gevolg. Trigger in het model en gate in de wasm
is geen verschil.

Op MusicBrain: 114 wasm-modules, 34 met een verschil (zonder aliassen leken het er 66). Bijvoorbeeld
`eoc` (alleen in de wasm van Ahdsr), `trig` (alleen in de firmware van onder meer Plaits, Peaks en
Tides), genummerde poorten van de meerstemmige modules (alleen in de wasm: de firmware ontleedt ze letter
voor letter), en vier wasm-modules zonder moduletype in de firmware. Dit is de controle "één bron voor
de poorten" uit het simulatieplan; de verschillen staan bij de bevindingen voor MusicBrain. Het
wasm-artifact in het model noemt zijn eigen poorten en het verschil met de firmware.

**Bijgewerkt 13-12** (`naar-project.mjs --bijwerken`): de 110 wasm-artifacts in map 9 noemen nu hun
eigen poorten en het verschil met de firmware (stap 7), en de overerving op de klassendiagrammen staat in
boomstijl (ouder boven, één gedeelde stam; 42 lijnen). Op de plaat met bouweenheden bleek de boomstijl
niet te werken: gebruikers in dezelfde rij krijgen hun stam op dezelfde hoogte, de stammen vallen samen.
Daar blijven de lijnen haaks.

### 6.7 Opstelling op betekenis voor de klassendiagrammen (13-12)

Zonder AI, met de regels 14–17 uit het repo-modellerplan (§15.6), in `opstellingOpBetekenis`:

- **14** de overervingsboom (al zo), met de lijnen als boom;
- **15** een klasse die met een klasse uit de boom verbonden is maar er zelf niet in zit, staat ernaast:
  wie haar gebruikt links (zoals een maker naast de basis), wat zij gebruikt rechts. Ze gaat mee naar de
  plaat van haar partner;
- **16** geneste typen en enums onder hun eigenaar; heeft de eigenaar afstammelingen (daar loopt de stam),
  dan rechts ernaast (Module::PortKind naast Module);
- **17** een klasse zonder relaties naar de hoek rechtsboven.

Daarbij twee verbeteringen: enums staan nu als enumeratie met hun waarden in het model (16 op MusicBrain;
ze ontbraken), en een plaat zonder overerving is liggend in plaats van een lange kolom. Een groepje zonder
overerving (een klasse met haar enum) krijgt geen eigen plaat.

Map 9 op app is bijgewerkt met `naar-project.mjs --bijwerken --opstelling <oud werkbestand>`: de nieuwe
plaats alleen op diagrammen die nog precies zo stonden als na het schrijven (alle 37; niemand had
geschoven), 16 enums erbij, en vier relaties die nu een ander id hebben niet dubbel.

**Lijnen om blokken heen (13-12):** `zetRoutes` legt voor de lijnen die geen boom zijn (associatie,
compositie; «use» op de plaat met bouweenheden) een haakse route die geen blok doorkruist, met de router
van het gegevensmodel (`opstelling.mjs` `routeTussenPackages`). Een blok dat een uiteinde bevat (de
mi-groep) is voor die lijn geen hindernis. Elke lijn krijgt een eigen baan (24..72 van de blokken), zodat
lijnen niet samenvallen; de plaat met bouweenheden kreeg daarvoor meer ruimte tussen de rijen. Een lijn met
een vorm (boom, of met de hand) blijft. Op MusicBrain: 13 routes op de klassendiagrammen, 20 op de
bouweenheden; map 9 op app bijgewerkt. Een fout onderweg: de router liep eerst vóór de maten van de blokken
gezet waren en zag dus geen hindernissen.

**Plaat zonder overerving (13-12).** Ook daar gelden regels 15 en 16: `rasterMetPartners` maakt eerst
groepjes van klassen die bij elkaar horen (een klasse met wat zij gebruikt en wie haar gebruikt, geneste
typen en enums eronder), elk rond een anker: de klasse die zelf geen partner heeft. Is de plek naast de
partner bezet, dan komt een klasse eronder in dezelfde kolom (geen trap). De groepjes liggen in rijen,
de grootste eerst, met twee keer zoveel ruimte ertussen als binnen een groepje; losse klassen achteraan.
Zo staat UsbMidi naast MidiEffect, Patch naast PatchBank en CurveId naast CvSegment.

**Relaties met een ander id op de server (13-12).** Vier relaties staan op app nog onder hun oude id (ze
liepen eerst tussen twee platen en staan nu op één). `--bijwerken` zet er geen tweede naast, en geeft hun
lijndata uit de run nu onder het id van de server; daarmee hebben ook die vier hun route.
