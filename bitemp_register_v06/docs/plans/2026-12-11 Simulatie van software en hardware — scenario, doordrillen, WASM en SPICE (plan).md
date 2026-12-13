# Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan, 2026-12-11)

Aanleiding: Mark (11-12, sessie M2-ELECTRONICA). Na het profiel Schakeling en de KiCad-rondreis:
"De combi van schakelingen tekenen, en ze ook kunnen simuleren is natuurlijk sterk." En
daarna: "gemengde simulaties zijn natuurlijk waar ik heen wilde: de combi van Teensy software en
hardware simuleren." Het voorbeeld is MusicBrain, Marks eigen synthesizer: een Teensy met
firmware in C++, kaarten met DAC's, en een analoog filter (VCF).

Dit plan legt vast hoe dat moet aanvoelen, wat al bewezen is, en in welke stappen we het bouwen.
Besloten is alleen wat in §1 als besloten staat; de rest is voorstel.

Verwant: `2026-11-12 Simulatie van BPMN en DMN met cm-objecten (ontwerp).md` (het bestaande
simulatieraamwerk: scenario's als model, stappen, spoor), `2026-10-13 Sequence — volgorde in het
model, layout erbovenop (plan).md`, `2026-12-06 Repo modeller — een Omnium-project afleiden uit een
repo (plan).md`, `2026-12-09 Elektronische schakeling als M2 — profiel en KiCad-lezer (plan).md`.

## 1. Besluiten en uitgangspunten van Mark (11-12)

| # | Uitgangspunt |
|---|---|
| 1 | **In wezen een sequence-simulatie.** Het scenario is input (script of plaatje); je drilt door naar de realiserende componenten, zo grof of zo fijn als het model gaat. |
| 2 | **Waar het model ophoudt, draait het echte werk:** software als WASM, hardware via SPICE (lokaal of de MCP van een simulatiedienst). |
| 3 | **Het project dat de software maakt, levert de WASM-artefacten.** Het component in het model verwijst ernaar (gepind op een versie). Omnium compileert niet. |
| 4 | **De structuur van de code is model.** Niet elke letter, wel de structuur (klassen, pakketten, componenten) als UML; dat is de kracht van de tool. Een aparte sessie bekijkt hoe C++ in puur-uml past en wat er mist (§8). |
| 5 | **Kleine use cases als kapstok voor testscenario's.** Bv. *Kies patch* en *Speel en bedien patch*; de laatste met twee parallelle stromen (noten en controls). Hoe die bediend worden, laat de use case open; een scenario vult het concreet in. |
| 6 | Niet realtime, maar ook geen uren rekenen. |
| 7 | **Tijd in een scenario is relatief** (12-12): "de gebruiker verhoogt de filterfrequentie met 100 Hz, na 10 keer stopt hij". Een test van een sequentie kan de opgetelde tijd tonen. |
| 8 | **Een simulatie wordt bewaard in het register** (12-12): als simulatie in een eigen domein `simulatie` (EYODF: canoniek M1-model, codegen, rebuild); bestanden (audio, sporen) via S3, dat kan het register al. Uitgewerkt in `2026-12-12 Simulaties bewaren in het register — domein Simulatie (plan).md`. |
| 9 | **Gedragsmodellen die we voor een MusicBrain-module maken, horen in de MusicBrain-bibliotheek** (12-12), niet in de basisbibliotheek. |
| 10 | **Invoer als preconditie in het scenario** (12-12): "op de ingang staat ruis", "dit audiobestand speelt 3× af". Houdt de testopstelling schoon; een oscillator als onderdeel blijft mogelijk. Uitgewerkt in `2026-12-12 Simulaties bewaren in het register — domein Simulatie (plan).md` §2.5. |

## 2. Hoe het voelt

1. Je kiest een **scenario** onder een use case: een sequentiediagram (of een script in dezelfde
   termen) met berichten tussen de deelnemers: gebruiker, editor, firmware, kaarten.
2. Je start de simulatie. Elke **levenslijn** wordt uitgevoerd op het fijnste niveau dat er is:
   - heeft hij in het model een uitwerking (een eigen sequentiediagram, een toestandsmachine,
     een activiteit, een BPMN-proces), dan simuleert Omnium die uitwerking: **doordrillen**;
   - is hij software zonder verdere uitwerking, dan draait de **WASM-module** waarnaar het
     component verwijst;
   - is hij hardware, dan rekent **SPICE** het schema door (profiel Schakeling → netlijst).
3. Je ziet het spoor in het sequentiediagram (berichten met tijd), de stuurspanningen als
   grafiek, en hoort de audio. Klik op een levenslijn en je ziet wat er binnen gebeurde, op het
   niveau waarop het gesimuleerd is.

Grof of fijn is dus een keuze per levenslijn, niet per simulatie: dezelfde firmware kan in één
scenario een zwarte doos zijn (WASM) en in een ander tot op de module uitgewerkt.

## 3. Wat al bewezen is (proef 11-12)

Ruwe keten, met scripts buiten de repo (de inhoud is van MusicBrain):

| Stap | Hoe | Uitkomst |
|---|---|---|
| Scenario | tekstbestand: vier noten (gates), knopbewegingen | — |
| Firmware | de echte envelope (`Ahdsr`) uit de firmware-core, met clang op de pc gebouwd, 1 kHz | DAC-codes per tick |
| Grens | DAC-codering (16 bit ±10 V; 12 bit 0–3,3 V) terug naar volt | tijdreeks als PWL-bron |
| Hardware | het Omnium-model van één filterstem → netlijst; de filterchip als gedragsmodel uit de datasheet | via de MCP van Circuit Studio doorgerekend |
| Audio | 3 s, 48 kHz | bij elke noot een sprong in helderheid en verval met de envelope |

Lessen:
- **Het model is de netlijst.** Uit het profiel Schakeling komt zonder extra werk een geldige
  SPICE-netlijst; alleen de onderdelen hebben een simulatiemodel nodig.
- **De moeilijkste post zijn de modellen** van chips die niet in een standaardbibliotheek staan.
  Een gedragsmodel uit de datasheet (cellen, versterkingen, grenzen) volstaat voor een eerste
  geluid; ijken tegen de datasheet blijft nodig.
- **Software en hardware lopen hier één kant op.** De firmware rekent stuurspanningen, de hardware
  luistert alleen. Daardoor kan het in twee passen (eerst de firmware, dan de hardware) en rekent
  het in seconden. Meldt de hardware iets terug (ADC, comparator), dan moeten ze stap voor stap
  samen lopen (§5.3).
- **Circuit Studio** (dienst, MCP): knopautomatisering houdt één segment per knop aan; een
  PWL-bron in de netlijst werkt wel. Veel meetpunten op een lange render overschrijden de
  rekenlimiet van de dienst.

## 4. De lagen

| Laag | Profiel / bron | Uitvoering |
|---|---|---|
| Use case, scenario | use case, sequence (bestaand) | de simulatie loopt het scenario af |
| Uitwerking in het model | sequence, toestandsmachine, activiteit, BPMN | het bestaande simulatieraamwerk |
| Software zonder uitwerking | component met verwijzing naar een WASM-artefact | WASM in de browser (Web Worker) |
| Grens software → hardware | chipmodel bij de onderdeeldefinitie (§5.2) | bericht ↔ spanning |
| Hardware | Schakeling → SPICE-netlijst (M2 → M2) | ngspice in de browser, of een dienst via MCP |

De structuur van de software (klassen, pakketten) staat als UML in het project, afgeleid uit de
code bij **dezelfde versie** als het WASM-artefact (§5.1). Model en gedrag horen dan bij elkaar.

## 5. Ontwerp

### 5.1 Het component en zijn WASM-artefact

- In het model: een component (bv. *Firmware*) met **poorten** (MIDI in, controls uit de editor,
  bus naar de kaarten) en een verwijzing naar het artefact: repo, **versie (commit of tag)** en
  pad van het `.wasm`-bestand. Pinnen zoals bij gebruikte projecten.
- Het artefact komt van het bouwende project (CI of een bouwscript daar), niet van Omnium.
  Compileren is nodig: C++ draait niet zonder compiler; WASM is een doelplatform van dezelfde
  compiler (clang, wasi-sdk of emscripten).
- **Contract van de module** (voorstel, het bouwende project legt het vast): een klein vast ABI
  plus een beschrijving van de poorten naast het artefact.

  ```
  init(config)               eenmalig; patch of instellingen
  tick(n)                    n stappen op de eigen klok (bv. 1 kHz)
  bericht_in(poort, bytes)   bv. MIDI, of een control-wijziging uit de editor
  berichten_uit() → lijst    bv. SPI- of I2C-frames per chip/adres, gates; met tijdstempel
  ```

  De beschrijving (JSON) noemt per poort: naam, richting, soort en klok. De soorten (Mark 12-12)
  vallen in twee groepen:

  | Groep | Soorten | Wat telt |
  |---|---|---|
  | signaal | audio, cv, gate, trigger | een waarde in de tijd; bij een **gate** de duur, bij een **trigger** alleen de flank |
  | bericht | midi, spi, i2c | losse berichten met een tijdstempel |

  Gate en trigger zijn verschillende soorten, ook al maakt de MusicBrain-firmware dat onderscheid
  nu niet (`gate` en `trig` worden allebei `PortKind::Gate`; een bevinding voor dat project).
  Daarmee koppelt Omnium een levenslijn-bericht aan de juiste functie, zonder te gissen.
- **Stand bij MusicBrain (12-12, opgave van de sessie FW-WASM, doorgegeven door CODE-PR; niet
  zelf nagelopen).** Het bestaande ABI wijkt op vier punten af van het voorstel hierboven:

  | Voorstel | Wat er is |
  |---|---|
  | klok per poort | klok per **module**: `mmb_native_rate` en `mmb_block` (bv. 44100/32 of 1000/1) |
  | versie van het artefact | geen versie per wasm; de pin is de **git-commit** |
  | soort *trigger* | bestaat niet in het ABI |
  | `bericht_in` en `berichten_uit` met tijdstempel | bestaan niet en zijn niet gepland. Alleen een optionele `mmb_midi(status, d1, d2)` zonder tijdstempel; het bericht geldt vanaf het volgende blok. SPI- en I2C-frames zitten niet in het ABI |

  De eerste drie volgt Omnium: de klok staat bij het component (de poort erft hem), de pin is
  de commit, en *trigger* blijft een soort in het model die MusicBrain niet gebruikt. Het vierde
  is een **gat in de keten**: zonder uitgaande SPI- of I2C-frames komt de firmware niet bij het
  chipmodel (§5.2), en dus niet bij de schakeling. Tijd op blokgrens is voor MIDI in goed
  genoeg (bij 1000/1 is dat 1 ms). Zie open vraag 5 en plan C++ als UML §6.1.
- Firmware die al een hardware-abstractielaag heeft (een host-HAL en een virtuele SPI-bus, zoals
  MusicBrain) is hier vrijwel klaar voor: dezelfde naad die de pc-build mogelijk maakt.

### 5.2 Het chipmodel op de grens

Een DAC, een multiplexer of een comparator vertaalt tussen berichten en spanningen. Dat gedrag
hoort bij de **onderdeeldefinitie** in de bibliotheek, naast het symbool en de pootjes:

- **digitaal → analoog**: frame-indeling (register, kanaal, code), codering (offset binary,
  bereik), uitgangspoot. Bv. "AD5754: 24-bit woord, kanaal A, ±10 V → VOUTA".
- **digitaal → schakelaar**: kanaalkeuze op selectiepootjes (bv. 74HC4051 → aan-weerstand tussen
  Z en Yn).
- **analoog → digitaal** (later): drempel, bemonstering.

De simulatie zet zo een stroom SPI- of I2C-frames om in een tijdreeks per pootje (PWL-bron op het
net), of in een schakelaarstand per tijdvak. **I2C** is net als SPI een berichtgrens naar een
chipmodel (de kaartbus gebruikt allebei); het chipmodel kent dan een adres in plaats van een
chip-select.

### 5.3 Twee passen of samen stappen

- **Twee passen** (eerst): software rekent het hele scenario, levert tijdreeksen; hardware rekent
  daarna. Snel en eenvoudig; goed zolang de hardware niets terugmeldt.
- **Samen stappen** (later): software en hardware wisselen per tijdvak (bv. 1 ms) uit. Nodig bij
  terugkoppeling: een ADC die een envelope-volger leest, een comparator die een gate geeft.

### 5.4 Simulatiemodellen in de bibliotheek

- Weerstand, condensator, spoel: alleen de waarde.
- Opamp, transistor, diode: een standaardmodel of een `.model`-regel.
- Chips zonder standaardmodel: een gedragsmodel (deelschakeling met gedragsbronnen) als
  eigenschap van de definitie; de bron (datasheet, revisie) erbij.
- Voor de rondreis met KiCad: KiCads velden `Sim.Device`, `Sim.Pins`, `Sim.Params`, `Sim.Library`
  lezen en schrijven, zodat een model uit KiCad meekomt en terug kan.

### 5.7 De vertaler (stap 3, profiel 1.25.0)

`spice.js` (`naarSpice`) maakt van het model een netlijst. Per onderdeel, in deze volgorde:

1. de `Sim.*`-velden op het geplaatste onderdeel (`data.sim`, uit een KiCad-schema);
2. die van de onderdeeldefinitie (`data.sim`, uit de KiCad-bibliotheek), met eventueel een eigen
   modeltekst (`data.simModel`, een `.subckt`);
3. zonder velden een ingebouwd model: R, C, L, potmeter (loper in het midden), diode en led
   (standaarddiode), transistor (standaard NPN/PNP), opamp (ideaal, per eenheid);
4. anders overgeslagen, met de reden.

Aarde is knoop 0; `+12V` heet `P12V`, `-12V` `M12V`. Netten over een bladpen heen zijn één knoop.
In de Studio: menu Schakeling, *Exporteer als SPICE-netlijst (.cir)*: het hele schema van het open
diagram. Proef op de VCF8-kern: 387 onderdelen in de netlijst, overgeslagen de 22 chips zonder model
(SSI2140, 74HC4051, AD5754, DAC128S085, ADR421, LM311): het werk van stap 4.

De modeltekst vul je in bij de definitie (eigenschap *simulatiemodel (SPICE)*). Nog niet: `Sim.*`
terugschrijven bij een onderdeel dat hier getekend is (een geïmporteerd onderdeel houdt ze al via
het bronbestand).

### 5.8 Chipmodellen (stap 4, profiel 1.26.0)

`chipmodellen.js` is een catalogus van eigen gedragsmodellen op typenaam, voor een chip zonder
`Sim.*`-velden en zonder modeltekst in zijn definitie (die gaan voor). Stand 12-12:

| Chip | Model | Nagerekend met ngspice (werkpunt) |
|---|---|---|
| 4051 (74HC4051, CD4051) | acht schakelaars, keuze op S0–S2, uit op E; aan-weerstand 70 Ω | kanaal 0, 5, 6 en 7 komen door; met E hoog staat alles uit |
| LM311 | open collector: de uitgang trekt naar EMIT als IN− boven IN+ ligt | hoog en laag met een optrekweerstand |
| ADR420/421/423/425 | bron op de nominale spanning, valt weg bij te lage ingang | 2,5 V bij 12 V in; 1,5 V bij 2 V in |
| AD5724/34/54, DAC088/108/128S085 | **grens**: elke aangesloten uitgang een spanningsbron, sleutel `U31.VOUTA` | vaste waarde en PWL |

- Pootjes gaan **op naam** naar het model, niet op nummer: bibliotheken noemen ze verschillend.
- De DAC-uitgangen zijn de naad met de software: `naarSpice(…, { stuur })` zet per sleutel een
  spanning of een verloop (PWL); het resultaat noemt ze als `stuurbaar`. Zonder `stuur` geldt
  `Sim.Params` van het onderdeel, anders 0 V.
- **Hersteld in 1.26.1:** de multiplexer en de comparator schakelen met een gestuurde geleiding.
  De SW-schakelaar uit 1.26.0 gaf in het werkpunt de goede spanning, maar liet in een AC-analyse
  geen signaal door. Elke netlijst krijgt `.options rshunt=1e12`: een open ingang (een net dat
  alleen aan een stekker hangt) breekt het werkpunt dan niet.
- **SSI2140** (12-12): een gedragsmodel uit de datasheet, buiten deze repo
  (`Omnium-musicbrain/simulatie/modellen/ssi2140.lib`, met proeven en uitkomsten in de README
  daar), bedoeld als *simulatiemodel* bij de definitie in de MusicBrain-bibliotheek (besluit 9).
  De pinnen staan in de volgorde van de pootjesnummers, dus `Sim.Pins` is niet nodig.
- **VCF8-kern rekent door** (ngspice 46, met dat model): 409 onderdelen in de netlijst, niets
  overgeslagen. Stem 1 in de laagdoorlaatstand: doorlaat 0 dB, −3 dB op 192 Hz bij 0 V uit de DAC
  voor de afsnijfrequentie; −1 V geeft 381 Hz, −3 V 1490 Hz, +2 V 49 Hz (ongeveer een octaaf per
  volt). Met 3,3 V uit de DAC voor de resonantie oscilleert het filter zelf. Stem 2 blijft stil.
  Alleen stem 1 en alleen de laagdoorlaatstand zijn bekeken; de andere standen van de
  multiplexer niet.
- **Nog niet:** (1) een bericht over SPI of I2C omzetten naar de spanning op een uitgang
  (frame-indeling, codering, bereik per chip, §5.2): dat volgt als de firmware de uitgaande
  berichten levert (open vraag 5), met de datasheet en de driver in de firmware als bron;
  (2) het SSI2140-model in de definitie op de server zetten (MusicBrain-bibliotheek op app);
  (3) de catalogus toepassen bij het bouwen van een bibliotheek, zodat het model ook in de
  definitie zichtbaar is.

### 5.9 Zichtbare simulatie: het schema als subject (Mark 13-12)

Uitgangspunt van Mark (13-12): simuleren gebeurt **in Omnium, in de simulatie-activiteit** waar nu
de BPMN- en DMN-simulatie staat. Het subject is een use case-realisatie (een scenario, §2), of
dieper: **gewoon een schema**, zonder scenario erboven. Onderdelen die iets laten zien (een led,
een display) zijn daarbij het zichtbare element: je ziet de schakeling werken op het diagram zelf.
In MusicBrain zitten ze ook, als display-controls.

Dat vult §2 aan op twee punten: daar begint een simulatie altijd bij een scenario en zie je de
uitkomst in het sequentiediagram, als grafiek en als audio; hier kan ze ook bij een schema
beginnen en verschijnt de uitkomst **op het schema**.

Stand 13-12: de Studio kan een schema alleen als netlijst exporteren (§5.7); rekenen gebeurt nog
buiten Omnium. Wat er voor de zichtbare simulatie bij moet:

| # | Wat | Opmerking |
|---|---|---|
| 1 | ngspice in de browser (WASM, Web Worker) | stap 7; pakket `eecircuit-engine` (MIT), gemeten in de notitie Circuit Studio of SPICE: één stem sneller dan realtime. Een nieuwe afhankelijkheid van de Studio |
| 2 | Het schema als subject in de simulatie-activiteit | netlijst uit `naarSpice`, een transiënte analyse, de uitkomst per tijdstap; later bewaard als run (domein `simulatie`) |
| 3 | De uitkomst op het canvas | een led licht op naar zijn stroom, een net toont zijn spanning; een tijdbalk om af te spelen |
| 4 | Meer zichtbare onderdelen | zevensegmentdisplay, later de displays van MusicBrain; een schakelaar of potmeter die je tijdens het afspelen bedient |

**Gebouwd (13-12, Schakeling 1.27.0): rij 1, 2 en 3 in een eerste vorm.** In de activiteit
Simulatie kies je boven de zijbalk *Proces* of *Schakeling* (`studio/simulatieSubject.jsx`); het
scherm voor de schakeling staat in `studio/activities/simulatieSchakeling.jsx` met een eigen
run-store, de proces-simulatie is ongemoeid (afgestemd met de sessies SIMULATIE en OMNIUM-UI).
Het schema wordt doorgerekend door ngspice als WASM in een Web Worker; een led licht op naar zijn
stroom, met tijdbalk en afspelen. Gemeten in Chromium: de multivibrator, 2 s, in 4,6 s
(34.000 tijdstappen van de motor, teruggebracht tot een vaste stap voor het afspelen).

**Bedienen (13-12, Schakeling 1.28.0).** Een schakelaar en een potmeter zet je in de zijbalk of
(de schakelaar) door erop te klikken in het schema; daarna wordt de hele duur opnieuw gerekend.
De led kleurt zelf. Voorbeeld: *Led met schakelaar en dimmer*.

**Actieve weergave van een onderdeel: richting (Mark 13-12, nog te ontwerpen).** In
simulatiemodus heeft een onderdeel een weergave die iets *toont* (led, display, meter) of die je
*bedient* (schakelaar, potmeter, drukknop). Wat er al is om van te leren:

| Bron | Wat het is | Wat we ervan gebruiken |
|---|---|---|
| MusicBrain-editor (`editor/src/modular-mb/`, MIT, van Mark) | Een paneel is een **declaratieve lijst** bedienelementen (`kind`: knob, slider, toggle, switch, button, display, led, joystick; met bereik, eenheid, verloop lin/log/exp) die één component als SVG tekent. Een display tekent niet zelf: het **beschrijft** wat het toont (cijfers, stijl, gebonden aan een waarde, formaat of opzoektabel). Een led is aan of uit, gebonden aan een waarde | Het patroon: declaratief waar het kan. De soortenlijst en de velden per soort |
| `@wokwi/elements` 1.9.2 (MIT, webcomponenten) | Getekende onderdelen zoals op een printplaat: led, RGB-led, zevensegment, LCD1602, SSD1306-OLED, NeoPixel, drukknop, schuifschakelaar, potmeter | Kandidaat voor een **paneel naast het schema**, niet voor het schema zelf (het zijn geen schemasymbolen). Niet nagelopen of ze zich laten sturen zoals wij nodig hebben |

Voorstel, in drie lagen:

1. **Declaratief in het profiel (M2)**: per elementtype wat het toont en wat je bedient. Bv. led:
   *toont* de stroom door het onderdeel als helderheid, kleur uit de waarde (bij een RGB-led drie
   stromen); schakelaar: *bedient* de stand open/dicht; potmeter: de loper 0..1 met een verloop.
   Dat is wat 1.27.0 en 1.28.0 nu in code doen; het hoort als gegeven bij het elementtype, zodat
   een nieuw zichtbaar onderdeel geen schermwerk vraagt.
2. **Een gedragsmodel waar declaratief niet genoeg is**: een display heeft een resolutie en een
   bus (SPI, I2C). Dat is hetzelfde vraagstuk als de DAC op de grens (§5.2): een stukje code dat
   berichten omzet, hier naar pixels in plaats van naar een spanning. Het model hoort bij de
   onderdeeldefinitie in de bibliotheek.
3. **Een probe**: een meter die je op een draad, net of pootje prikt en die de spanning op dat
   punt toont, op het schema en als lijn in de tijd. **Gebouwd in 1.29.0** (13-12), nog als
   schermwerk; een stroommeter en het declaratieve deel (laag 1) volgen.

**Bijgesteld (Mark 13-12): laag 1 andersom.** Een onderdeel blijft abstract; de simulatie kiest de vorm uit een eigen bibliotheek van simulatieweergaven (de bedienelementen van de MusicBrain-editor, overgenomen), op het onderdeel of op een paneel ernaast. Alleen een concreet onderdeel uit de bibliotheek brengt zijn eigen weergave mee. Het M3 blijft ongemoeid. Zie de notitie [Simulatieweergaven](<2026-12-13 Simulatieweergaven — onderdelen tonen en bedienen in de simulatie (notitie).md>).

MODULES (de sessie van de MusicBrain-panelen) raadt aan het kanaal van de motor terug naar de
weergave meteen in het contract op te nemen (id, eenheid, bereik, hoe vaak); in hun editor
ontbreekt dat nog.

Afspraken met SIMULATIE voor het vervolg:

- **Van scenario naar schakeling** loopt via het simulatiemodel (profiel `simulatiemodel05`): een
  simulatiesubject kan met `verwijstNaar` naar een Schakeling-diagram wijzen; het subject van het
  gekozen scenario bepaalt dan de motor. "Gewoon een schema" blijft de keuze met de hand.
- **Een scenario voor een schakeling**: start = begintoestand en instellingen (potmeterstanden);
  stubs = stimuli in de tijd (een schakelaar op 0,3 s); verwachting = metingen, met
  `simulatie/voorwaarde.js` (bv. stroom door D1 boven 5 mA, periode tussen 0,6 en 0,7 s).
- **Eén recordvorm voor een bewaarde run** (domein `simulatie`): elke soort houdt zijn eigen
  store, maar levert Kenmerk, Verloop, Verwachting, Invoer, Stap en *draaide op* in dezelfde vorm.
  Stappen alleen bij een gebeurtenis (led aan of uit, een stimulus), niet per rekenstap; de
  golfvormen als bestand zodra de bucket er is.

Eerste proef: de **astabiele multivibrator** in het voorbeeldproject Schematics, sinds 13-12 met
een led in elke collectorleiding. Met ngspice 46 nagerekend uit de netlijst van Omnium: de leds
gaan om en om aan en een ronde duurt 0,65 s (sinds Schakeling 1.31.0, met een ledmodel per
kleur en de doorslag van de basis bij 6 V: 0,56 s, basis tot −6,3 V, ledstroom 7,2 mA). Een
oscillator start in SPICE niet vanzelf: de proef geeft een begintoestand mee (`.ic`); de
simulatie in de Studio moet dat zelf doen (een kleine verstoring of `uic`).

### 5.5 SPICE lokaal of via een dienst

- **Lokaal**: ngspice als WASM in een Web Worker. Geen gegevens naar buiten; standaard.
- **Dienst via MCP** (bv. Circuit Studio, gemaakt voor audio): sneller op weg en hoorbaar, maar
  elke simulatie stuurt de netlijst naar die dienst. Alleen als de gebruiker het aanzet, per
  project.

Voors en tegens van Circuit Studio tegenover SPICE, de moeite van nabouwen en de vraag of realtime
nodig is: zie de notitie
[Circuit Studio of SPICE](<2026-12-12 Circuit Studio of SPICE — voors en tegens (notitie).md>).

### 5.6 Wat we niet doen

- Omnium compileert geen code van anderen en voert geen repo-code uit buiten de WASM-sandbox van
  de browser (in lijn met de repo modeller: lezen ja, uitvoeren nee; de WASM-uitvoering is een
  bewuste keuze, met de versie als bewijs van wat er draait).
- ~~Realtime spelen is geen doel.~~ **Bijgesteld (Mark 13-12):** realtime is voor een schakeling
  wel een doel, nu blijkt dat het kan; zie het plan *Live simulatie van een schakeling*.

## 6. Use cases en scenario's als kapstok

Voorbeeld (MusicBrain, voorstel):

- **Kies patch**: gebruiker kiest een patch → systeem stuurt de patch naar de firmware.
- **Speel en bedien patch**: twee parallelle stromen (fork): *noten* (gebruiker speelt) en
  *controls* (gebruiker draait aan knoppen in de editor; systeem stuurt de nieuwe stand naar de
  firmware), tot de gebruiker stopt of een andere patch kiest.

Een **testscenario** vult de stromen concreet in (een MIDI-reeks, knopcurves) en hangt onder de
use case; er kunnen er meer zijn (rustig spelen, snel draaien, patchwissel tijdens spelen).
Abstractieniveau per deelnemer: MIDI over USB en een MIDI-DIN-ingang zijn dezelfde berichten; in
de simulatie blijft de ingang op berichtniveau, ook al staat de optocoupler in het schema.

## 7. Stappen

| Stap | Wat | Waar |
|---|---|---|
| 1 | C++-structuur als UML; wat mist er in puur-uml; voorstel C++-lezer voor de repo modeller | uitgewerkt in `2026-12-11 C++ als UML — afbeelding, gaten in puur-uml en een C++-lezer (plan).md`; proef met de hand in project MusicBrain |
| 2 | Use cases *Kies patch* en *Speel en bedien patch*, activiteit met fork, één testscenario als sequentiediagram | project MusicBrain op app |
| 3 | Vertaler Schakeling → SPICE in het profiel (M2 → M2), simulatiemodel in de onderdeeldefinitie, `Sim.*` in de rondreis | profiel Schakeling — **gebouwd in 1.25.0** (12-12, `spice.js`; zie §5.7) |
| 4 | Chipmodel op de grens (§5.2) voor een DAC en een multiplexer | profiel Schakeling — **gebouwd in 1.26.0/1.26.1** (12-12, `chipmodellen.js`; zie §5.8); SSI2140-model bij MusicBrain. Open: berichten → spanning |
| 5 | WASM-contract (§5.1) voorstellen aan het bouwende project; een eerste artefact | MusicBrain |
| 6 | De keten als handeling in Omnium: scenario → WASM → chipmodel → netlijst → SPICE → audio, twee passen | Studio, simulatieraamwerk |
| 7 | ngspice lokaal in de browser; daarna samen stappen bij terugkoppeling | Studio |

## 8. Open vragen

1. Hoe ziet de uitwerking van een component als WASM eruit in het model: een eigenschap van het
   component, of een eigen elementtype *uitvoerbaar artefact* (M3/M2)? Voorstel in het plan C++ als
   UML §3: het bestaande **artefact** (component & deployment) dat de component «manifest», met een pin.
2. ~~Tijd in het sequentiediagram~~: relatief (besluit 7).
3. ~~Waar landt het spoor~~: in het register, bestanden via S3 (besluit 8).
4. ~~Wie beheert de gedragsmodellen~~: voor een MusicBrain-module de MusicBrain-bibliotheek (besluit 9).
5. **Uitgaande frames uit de firmware** (12-12). Het MusicBrain-ABI geeft geen SPI- of
   I2C-frames naar buiten (§5.1). Mogelijkheden: (a) MusicBrain breidt het ABI uit met een
   uitgaande berichtenlijst per blok, gevoed door de virtuele SPI-bus van de host-HAL;
   (b) de module levert de **uitgangen na het chipmodel** als signaalpoorten (cv per kanaal),
   zodat het chipmodel in de firmware-build zit in plaats van in de bibliotheek; (c) eerst
   alleen de pas software → audio, zonder hardware.
   **Besluit Mark 12-12: (a).** Het chipmodel blijft in de bibliotheek; MusicBrain breidt het
   ABI uit. Tot dat er is, kan de keten alleen tot en met de software lopen.
