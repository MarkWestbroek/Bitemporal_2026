# Live simulatie van een schakeling — bespelen in realtime (plan)

**Status:** voorstel, 13-12-2026, sessie SIMSCH. Niets gebouwd. Afgestemd met CC-SPICE (het
toestandsmodel) en M2-ELECTRONICA (de vertaler en het bewaren); hun antwoorden staan in §8 en zijn
in §3, §4 en §6 verwerkt. De getallen over het toestandsmodel zijn native gemeten op één pc;
wat hier "schatting" heet is niet gemeten.

**Aanleiding (Mark, 13-12):** bedienen terwijl de tijd loopt is "het begin van een live
simulatie". Het onderzoek van CC-SPICE wijst uit dat niet te ingewikkelde schema's (ook audio van
MusicBrain) met wat benaderingen waarschijnlijk in realtime te rekenen zijn. Dus:

1. eventueel een vast bepaalde invoer (dat kan ook een toon of ruis zijn);
2. live of gescripte bediening;
3. realtime rekenen, op de bemonsteringsfrequentie, met overbemonsteren waar nodig;
4. de waarden naar buiten, ook als audio.

Dit plan bouwt op: [het simulatieplan](<2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md>)
§5.9, de notitie [Circuit Studio of SPICE](<2026-12-12 Circuit Studio of SPICE — voors en tegens (notitie).md>)
§3–5, ADR-0018 (de netlijst is het contract, ngspice de referentie; aanvaard) en ADR-0019 (een
toestandsmodel als tweede rekenmotor; voorgesteld), en de notitie
[Simulatieweergaven](<2026-12-13 Simulatieweergaven — onderdelen tonen en bedienen in de simulatie (notitie).md>).
Het simulatieplan zegt in §5.6 "realtime spelen is geen doel"; dit plan stelt voor dat bij te
stellen. Dat is aan Mark.

## 1. Waar we staan

| Wat | Stand 13-12 |
|---|---|
| Rekenen in de Studio | ngspice als WASM in een Web Worker; een netlijst in één keer, daarna afspelen |
| Bedienen | Na een run rekent een bediening verder vanaf dat moment (`simuleerVanaf`: `.ic` + plakken). Elke bediening is een **stimulus** met een tijdstip |
| Weergaven | Knop, schuif, schakelaar, led, meter over het schema, uit een eigen bibliotheek |
| Snelheid ngspice | Stem 1 van de VCF8: 0,65 × realtime op 48 kHz in de browser; de multivibrator ruim 2 × de gesimuleerde tijd. De rekentijd per stap ligt niet vast, en het pakket kan niet per blok stoppen en hervatten |
| Toestandsmodel (CC-SPICE) | `afleiden.py` (Python, buiten de repo): netlijst → knooppuntanalyse → vaste stap → C++-kern. Stem 1: 120 × realtime op 48 kHz, 35 × bij 4× overbemonsteren. Schakelaars: per stand een stel matrices (hooguit 6). Getoetst tegen ngspice |

Wat er nu staat is dus het niet-realtime deel van een live simulatie: de bediening en de weergave
zijn er, de motor rekent achteraf.

## 2. Wat "live" hier betekent

De tijd in de simulatie loopt gelijk op met de klok. Je draait aan een knop en hoort en ziet
binnen enkele tientallen milliseconden wat het doet. De audio hapert niet.

Dat stelt drie eisen die ngspice niet haalt: rekenen **per blok** (128 monsters) met behoud van de
toestand, een **voorspelbare rekentijd** per monster, en **ruim sneller dan realtime** (er moet
marge zijn voor overbemonsteren en voor de rest van de browser).

## 3. Voorstel: twee motoren achter één naad

| | Nauwkeurig (bestaat) | Live (nieuw) |
|---|---|---|
| Motor | ngspice (WASM, Web Worker) | het toestandsmodel uit dezelfde netlijst |
| Tijd | achteraf, in stukken | per blok, gelijk met de klok |
| Invoer | netlijst + stimuli | dezelfde netlijst + dezelfde stimuli |
| Uitvoer | alle knopen en stromen, op een vaste stap | de gevraagde signalen: audio per monster, de rest langzamer |
| Rol | de referentie (ADR-0018) | bespelen en luisteren |

**Eén contract.** Beide motoren krijgen de netlijst van `naarSpice`, de standen bij het begin en
de stimuli (tijdstip, onderdeel, stand). Beide leveren signalen op naam. De weergaven, de meters
en het bewaren weten niet welke motor rekende; de run legt vast welke het was (*draaide op*).

**ngspice blijft de scheidsrechter.** Een live sessie neemt haar stimuli op. Dezelfde stimuli
kunnen daarna door ngspice (dat is wat `simuleerVanaf` nu al doet), en de twee uitkomsten leg je
naast elkaar. Zo blijft de tweede waarheid geijkt.

**Niet elk schema kan live.** Het toestandsmodel kent een smalle woordenschat. `afleiden.py` kent
kaarten, geen onderdelen: R, C, V (DC, PULSE, PWL), E, een B-bron met een uitdrukking (tanh, exp),
S met een SW-model, en het subcircuit van de opamp. Een OTA-cel of VCA bestaat alleen als de
B-bronnen uit de netlijst van stem 1. Diode en NPN-transistor kent het sinds 13-12 (één
transistor beproefd, zie §8.2); PNP niet. Het contract legt daarom
ook de **vorm** van de netlijst vast: schrijft `naarSpice` een opamp anders, dan valt het schema
buiten de woordenschat. Kan een schema niet worden afgeleid, dan zegt de Studio dat, met het onderdeel dat het
tegenhoudt, en blijft de nauwkeurige motor over.

## 4. De vier punten van Mark

### 4.1 Een vaste invoer

Een **bron** is een signaal dat de simulatie op een knoop zet: een toon (sinus, zaagtand, blok),
ruis, een opgenomen wav, of een stuurspanning uit een scenario. In de netlijst is dat een
spanningsbron; `naarSpice` kent dat al voor de DAC-uitgangen (`stuur`, een waarde of een verloop).

- Nauwkeurig: de bron als `SIN`, `PULSE` of `PWL` in de netlijst.
- Live: de kern krijgt per monster een waarde voor elke bron; de bron zelf is een klein
  generatortje naast de kern (of de microfoon- of lijningang van de pc, later).

Waar een bron aangesloten wordt, kiest de simulatie (zoals een meter): je prikt een bron op een
net of een aansluiting. Het schema hoeft er geen onderdeel voor te krijgen. Dat past bij het
uitgangspunt van de simulatieweergaven: de simulatie hangt af van het schema, niet andersom.

### 4.2 Live of gescripte bediening

Dezelfde stimuli als nu, langs twee wegen:

- **Live:** de knoppen en schakelaars op het schema; later een paneel, MIDI of een echte
  controller (MusicBrain heeft de Roto-koppeling al).
- **Gescript:** een scenario met stimuli in de tijd (stap 6 van de notitie Simulatieweergaven,
  afspraak met SIMULATIE). Een opgenomen live sessie is zelf een scenario.

In de live motor komt een stimulus aan op een blokgrens (128 monsters = 2,7 ms op 48 kHz) of
precies op zijn monster. Een **schakelaar** kiest een ander stel matrices; dat kan het
toestandsmodel. Een **potmeter** verandert een weerstand, en daarmee de matrix: dat kan het nog
niet. Advies van CC-SPICE: de potmeter buiten het vooraf opgeloste deel houden. Een weerstand die
verandert is een wijziging van rang 1 in de matrix (een potmeter met loper rang 2), die je per
monster bijrekent zonder opnieuw op te lossen. De waarde kan dan per monster glad verlopen, dus
geen ritssluitergeluid. Niet gebouwd en niet gemeten. Opnieuw oplossen is de weg voor veel
schakelaars tegelijk, buiten de audiodraad, met de nieuwe matrices op een blokgrens.

In MusicBrain zijn afsnijfrequentie en resonantie stuurspanningen uit een DAC. Dat zijn gewone
ingangen: die kunnen nu al per monster verlopen. De potmeter-stap is alleen nodig voor een echte
weerstand in het signaalpad.

**De beginstand** is voor de twee motoren niet gelijk te krijgen: de kern begint op nul en
slingert ongeveer 0,2 s in, er is geen werkpuntberekening, en de inwendige toestand van de
opamp-regel heeft geen tegenhanger in het SPICE-model. De spanning op de condensatoren is wel
over te nemen.

### 4.3 Realtime rekenen

De kern draait als **WASM in een AudioWorklet**: de browser vraagt per blok om 128 monsters, de
kern rekent ze met de toestand van het vorige blok. Overbemonsteren (2× of 4×) gebeurt binnen de
kern, met een filter terug naar de uitvoerfrequentie.

De rekentijd per monster moet vastliggen: een vast aantal Newton-rondes (ADR-0019: twee rondes
kosten 0,6% toonhoogte bij zelfoscillatie). Wat WASM in een AudioWorklet haalt, is niet gemeten;
native was 120 × realtime, ngspice verloor als WASM ongeveer 20%.

**Hoe de kern in de browser komt** is de grootste open keuze:

| Route | Hoe | Voor | Tegen |
|---|---|---|---|
| a. Vertolken | Het afleiden in JavaScript (in de Studio); de uitkomst is een stel matrices en een lijst uitdrukkingen, die een vaste WASM- of JS-kern uitvoert | Elk schema direct, geen compiler nodig | Trager dan gegenereerde code (hoeveel is niet gemeten); `afleiden.py` moet naar JavaScript |
| b. Genereren | Het afleiden levert broncode, die tot WASM gecompileerd wordt | De snelste kern; dezelfde uitvoer als `mmb-dsp` (de digitale tweeling) | Een compiler in de keten: in de browser niet, dus vooraf of op een server; niet voor een schema dat je net tekende |
| c. JavaScript genereren (CC-SPICE) | Het afleiden schrijft de stapfunctie als JavaScript-tekst; de browser compileert die zelf | Gegenereerde code zonder compiler in de keten, voor elk schema direct | Niet nagegaan: of het beveiligingsbeleid (CSP) van de Studio het toelaat, en of het in een AudioWorklet mag |

Schatting van CC-SPICE, niet gemeten: gegenereerd JavaScript 1,5 tot 3 keer trager dan de
C++-kern, een vertolker 3 tot 10 keer. Bij 10 keer blijft voor één stem 12 × realtime over op
48 kHz en 3,5 × bij vier keer overbemonsteren: dat wordt krap.

Voorstel: **één tussenvorm** (een JSON: toestanden, bronnen, uitgangen, per schakelaarstand de
matrices, de niet-lineaire uitdrukkingen met hun afgeleiden als boom, de integratieregel per
toestand). Daaruit komen de C++-schrijver (b, `mmb-dsp`), een JavaScript-schrijver (c) en zo nodig
een vertolker (a). De JSON is ook het ijkpunt: `afleiden.py` en de afleiding in JavaScript moeten
op dezelfde netlijst dezelfde JSON geven. **c voor de Studio als de CSP het toelaat, anders a.**

Twee dingen die uit de afstemming komen: een AudioWorklet draait op de frequentie van het
geluidsapparaat (44,1 of 48 kHz) en de matrices hangen van de stap af, dus afleiden kan pas als
die frequentie bekend is. En de kern kan ontsporen (Newton convergeert niet): dan valt hij terug
op de vorige stand of begint opnieuw, en meldt dat.

### 4.4 De waarden naar buiten

- **Audio:** de uitgang van de AudioWorklet. Welke knoop je hoort, kies je in de simulatie (een
  luidspreker-weergave die je op een net prikt, zoals een meter), met een volume en een begrenzer:
  een schakeling kan ±12 V geven.
- **Weergaven:** leds en meters hoeven niet per monster. De kern geeft per blok (of 30 tot 60 keer
  per seconde) voor elk gevraagd signaal een waarde, of een minimum, maximum en gemiddelde. Dit is
  het kanaal terug waar MODULES om vroeg (id, eenheid, bereik, hoe vaak).
- **Een scoop:** de metergrafiek toont dan een lopend venster in plaats van de hele run.
- **Opnemen:** de stimuli (klein, altijd) en naar keuze de audio als wav. Bewaren als run: het
  schema, de standen bij het begin, de stimuli, de motor en zijn versie, en de opname als bestand.

## 5. Wat het van het scherm vraagt

De activiteit krijgt een keuze **Nauwkeurig | Live** bij een schema dat live kan. In Live is er
geen duur en geen tijdbalk: een knop Start/Stop, de klok loopt, de knoppen werken direct, de
meters lopen mee. **Neem op** legt de stimuli en de audio vast; **Reken na** stuurt de opname door
ngspice en toont het verschil: bij rustige signalen als verschil in dB; zodra iets zelf oscilleert
als niveau en toon per venster (in de tijd vergelijken werkt dan niet, ook ngspice verschilt dan
van zichzelf bij een andere stap). De weergaven en de bediening blijven dezelfde componenten.

## 6. Stappen

| # | Wat | Wie | Levert |
|---|---|---|---|
| 1 | Meten: de bestaande C++-kern van stem 1 als WASM in een AudioWorklet (rekentijd per blok, uitschieters, 1× en 4× met het filter terug, tanh/exp uit JavaScript of meegeleverd) | CC-SPICE levert de .wasm, een worklet en een meetpagina; SIMSCH draait haar in de Studio-omgeving | Het getal dat zegt of dit kan |
| 2 | De naad: één contract voor beide motoren (netlijst en haar vorm, elementenlijst, voedingen, bronnen, beginstand, stimuli en hun raster in; signalen uit; *draaide op*). ngspice erachter zoals nu | SIMSCH; M2-ELECTRONICA op verzoek (`elementen`, `bronnen`, bewaren) | Geen zichtbaar verschil |
| 3 | De afleiding in JavaScript als losse module zonder Studio-afhankelijkheden: netlijst in, de tussenvorm (JSON) uit, plus de JavaScript-schrijver; getoetst tegen `afleiden.py` en ngspice | CC-SPICE (advies van CC-SPICE; aan Mark) | `schakeling/simulatie/toestandsmodel/` |
| 4 | Live in de Studio, lineair: passief + opamp + schakelaar, een bron (toon, ruis), audio uit, meters mee. Proef: het RC-filter en een opampfilter uit de voorbeelden | SIMSCH | Je hoort een filter en zet het om |
| 5 | OTA-cel en VCA (bewezen in de proef): stem 1 van de VCF8, met de stuurspanningen als ingangen | CC-SPICE voor de regels; M2-ELECTRONICA op verzoek | Een filter met resonantie, live |
| 6 | Diode en transistor. Eén transistor werkt (CR-78-basdrum, §8.2); de multivibrator klopt in periode en niveaus, maar de omklap zelf convergeert niet (§8.4). Onderzoek blijft: een betrouwbare flank, PNP, en een werkpuntberekening voor het begin | CC-SPICE | Het knipperlicht live, of weten waarom niet |
| 7 | De potmeter live (rang-1-wijziging per monster). Alleen nodig voor een echte weerstand in het signaalpad; kan later | CC-SPICE + SIMSCH | Draaien aan een weerstand |
| 8 | Opnemen, narekenen met ngspice, bewaren als run | SIMSCH; M2-ELECTRONICA op verzoek | De scheidsrechter in de Studio |
| 9 | Later: gescripte bediening uit een scenario, MIDI en een controller, een paneel, meer stemmen (SIMD), de uitvoer als `mmb-dsp` | SIMULATIE, MODULES, CC-SPICE | |

**Stap 1 is gedaan (CC-SPICE, 13-12): het kan, met ruime marge** op een desktop-pc; de cijfers
staan in §8.3. Stap 2 en 3 zijn nu aan de beurt.

## 7. Wat het niet is, en wat onzeker is

- **Geen algemene realtime-SPICE.** ADR-0018 wees dat af; de woordenschat blijft die van onze
  schakelingen. Een schema daarbuiten rekent nauwkeurig, niet live.
- **Een tweede waarheid.** Elk onderdeel heeft een SPICE-model en een regel in het toestandsmodel.
  Zonder de scheidsrechter in de keten (stap 7) lopen die uit elkaar.
- **ADR-0019 is aanvaard (Mark, 17-12).** Dit plan leunt erop; bij het schrijven was dat nog niet
  zo.
- **Eén transistor is beproefd** (CR-78-basdrum, §8.2) en werkt, met drie Newton-rondes.
- **De flank van de multivibrator is niet betrouwbaar** (§8.4). Periode en niveaus kloppen met
  ngspice, maar rond elke omklap convergeert de oplosser ongeveer 1,3 ms niet. Het budget per
  monster is daar de bovengrens (40 rondes), niet het gemiddelde (2,6).
- **Het begin verschilt.** De live kern slingert in vanaf nul; er is nog geen werkpuntberekening.
- **Op 48 kHz zonder overbemonsteren** zit de toon boven een paar kHz te laag en vouwt vervorming
  terug (ADR-0019). Voor een led maakt dat niet uit, voor audio wel.
- **Vertraging en haperen** hangen af van de browser en de geluidskaart; een AudioWorklet deelt
  de processor met de rest van de pagina niet, maar de weergaven op het schema wel.
- **Gemeten is alleen een desktop-pc zonder geluidskaart** (§8.3). Niet gemeten: de vertraging
  van een echte geluidskaart, een pagina die tegelijk het schema tekent, en een laptop, tablet
  of telefoon.

## 8. Afstemming

### 8.1 M2-ELECTRONICA (13-12)

Het plan klopt met wat M2-ELECTRONICA aan Mark schreef. Mark heeft de simulatie uit die sessie
gehaald: zij trekt de live simulatie niet, en levert de vertaler en het bewaren **op verzoek**.

- **Bronnen** (§4.1): een nieuwe optie van `naarSpice`, niet via `stuur` (dat blijft voor
  uitgangen van onderdelen) en niet als onderdeel: `bronnen: [{ id, op, verloop, rs? }]`. `op` is
  een element-id (net, pootje of draad), `verloop` is `{ soort: sinus | blok | zaag | ruis | pwl |
  dc, … }`; in de netlijst `Vbron_<id> knoop 0 SIN(…)`, `PULSE(…)`, `TRNOISE(…)` of `PWL(…)`. Een
  wav wordt PWL en is dus alleen voor korte stukken geschikt. De SPICE-naam per bron komt terug,
  zodat de live motor dezelfde ingangen kent. Een bron op een knoop die al hard gestuurd wordt
  (opamp-uitgang, voeding) geeft een lus: daarom `rs` en een weigering met de naam van het
  onderdeel dat de knoop al stuurt. Bij het bewaren is een bron een Invoer van de run.
- **Het contract voor het toestandsmodel**: de tekst blijft het contract voor ngspice (ADR-0018).
  Daarnaast, in dezelfde gang gemaakt, een gestructureerde lijst: `elementen: [{ spice, soort,
  knopen, waarde?, model?, params?, van: element-id, rol? }]`. Gedragsmodellen worden op naam
  herkend (`soort: "subckt"`, `model: "SSI2140"`, …) en niet ontleed; potmeter en schakelaar zijn
  gemarkeerd (`rol`), zodat een stimulus op het element-id bij de juiste matrixrij uitkomt; de
  EB-doorslagdiode heeft `rol: "eb-doorslag"` (weglaten of als begrenzing); een led is een diode met
  `params`. `.options rshunt=1e12` heeft in het toestandsmodel een eigen tegenhanger nodig. Een
  onbekende soort in de lijst is meteen de melding "kan niet live, door onderdeel X". Wordt
  gebouwd zodra stap 2 of 3 begint; CC-SPICE zegt dan welke velden nodig zijn.
- **Voedingen** horen in het contract: `simulatieNetlijst` zet de bronnen, niet `naarSpice`
  (`voedingen` komt al terug).
- **Bewaren** past in het recordformaat: schema en beginstand als modeldeel, stimuli als stappen,
  de opname als bestand (1,2 MB is getest, een lange wav niet), bronnen als Invoer, einde
  "afgebroken door de gebruiker". Voor de live motor de afgeleide kern als modeldeel met hash en
  versie onder *draaide op*; of de rol-enum daar een waarde voor heeft is niet nagekeken (anders
  een modelwijziging met BACKEND). Bewaren kan alleen bij een project dat op de server staat.
- **Narekenen** (stap 7): ngspice krijgt een stimulus als nieuwe netlijst met `.ic`, de live motor
  als matrixwissel midden in een blok. Een verschil rond het wisselmoment is dan geen modelfout.
  Leg vast op welk raster een stimulus valt (monster of blok), voor beide motoren.
- **De multivibrator** is sinds 1.31.0 lastiger dan toen CC-SPICE mat (doorslagdiode, leds met
  serieweerstand): pas in stap 6, zoals gepland.
- **KiCad**: een bron en een luidspreker zijn keuzes van de simulatie en gaan niet mee naar
  KiCad. Het model bij een onderdeel (Sim-velden) gaat wel mee.
- **ADR-0019** staat in de basismap ongecommit gewijzigd (CC-SPICE). Leunt het plan erop, dan moet
  die versie eerst vast.

### 8.2 CC-SPICE (13-12)

Vooraf van CC-SPICE: de schattingen in dit onderzoek zaten drie keer te ruim. Wat hier schatting
heet, moet gemeten worden.

- **Getallen:** 120 × (48 kHz) en 35 × (192 kHz) zijn native, één stem, één desktop-pc, met
  gemiddeld 2,5 Newton-rondes; vast twee rondes 147 ×. In de 35 × zit geen filter terug naar
  48 kHz. "Twee rondes kosten 0,6% toonhoogte" is gemeten op 48 kHz zonder overbemonsteren.
  Hooguit 6 schakelaars klopt (2^n stellen matrices).
- **Niet beproefd:** transistors en diodes; een schakelaar binnen een lus of een die een
  condensatorspanning laat springen; vastlopen midden in een lus; een tweede module; meer dan één
  stem.
- **Woordenschat, route, potmeter, beginstand, narekenen, ontsporen:** verwerkt in §3, §4.2,
  §4.3 en §5.
- **Transistors die hard schakelen** (verwachting, niet beproefd): met vast twee rondes niet.
  Geen ander soort model, wel een zwaardere Newton: per transistor twee niet-lineaire onbekenden,
  per led en doorslagdiode één (hier acht of negen, tegen vijf in stem 1), de spanning per ronde
  begrenzen, en een bovengrens van bijvoorbeeld acht rondes. Het omklappen is een sprong binnen
  één stap; daar kan Newton op een vaste stap falen.
- **Stap 1** kan en wil CC-SPICE doen, op Marks woord (clang met wasm32 staat op de pc).
- **Wie de afleiding bouwt:** advies CC-SPICE zelf, als losse module; SIMSCH alles eromheen (de
  naad, de worklet in de Studio, bronnen, weergaven, opnemen). De valkuilen zitten in de
  afleiding, en zo raken de sessies elkaars bestanden niet.
- CC-SPICE bouwt of meet niets voordat Mark het zegt.

**Aanvulling later op 13-12: één transistor beproefd** (de basdrum van de CR-78, op verzoek van
Mark), toestandsmodel tegenover ngspice met hetzelfde kale transistormodel:

- Fabrieksstand (de drum sterft uit): −52 dB op 48 kHz, −74 dB op 192 kHz; toon 62,96 Hz en
  uitsterven na 124 ms in beide.
- Zelfoscillatie, waarbij de transistor vastloopt en spert: eindtoestand gelijk (66,71 Hz,
  0,519 V effectief). Geen enkel monster niet geconvergeerd.
- Rekentijd op 48 kHz: ongeveer 250 × realtime (gemiddeld 1,8 rondes), 150 × bij zelfoscillatie
  (3,4 rondes). Vast drie rondes: −101 dB tegenover vrij; twee: −38 dB.
- Daarvoor was een andere oplosser nodig: in de junctiespanningen, met de stapbegrenzing van
  SPICE. `afleiden.py` kent nu D en Q (NPN), zonder Early-effect en capaciteiten; die
  vereenvoudiging kost hier meer (−30 dB, 0,25% toon) dan de methode zelf.
- Nieuw gat voor het contract: het model begint met inslingeren, niet in het werkpunt. Een
  schakeling die zelf oscilleert begint daardoor anders dan ngspice (de eindtoestand is gelijk).
  Er moet een **werkpuntberekening** bij.
- Nog niet beproefd: twee transistors die elkaar omklappen (de multivibrator), PNP, ruis.

### 8.3 Stap 1 gemeten (CC-SPICE, 13-12)

De kern van stem 1 (VCF8) draait als WASM in een AudioWorklet mee met de klok, ook bij 4×
overbemonsteren. Opzet: `afleiden.py` → C++ → clang naar wasm32 zonder C-bibliotheek (7 kB);
Chromium 147 zonder venster, desktop-pc met 20 logische kernen. Een blok is 128 monsters op
48 kHz, dus 2667 µs. Bij 4× rekent de kern op 192 kHz en brengt een filter van 64 punten het
terug; dat filter zit in de getallen.

Rekentijd per blok, gemeten in een Web Worker:

| Variant | × realtime | mediaan | 99% | grootste |
|---|---|---|---|---|
| 1×, tanh in de kern | 93 | 25 µs | 50 µs | 310 µs (1% van het blok) |
| 1×, tanh uit JavaScript | 60 | 40 µs | 100 µs | 550 µs |
| 4×, tanh in de kern | 27 | 95 µs | 175 µs | 480 µs (3,6%) |
| 4×, tanh uit JavaScript | 18 | 140 µs | 255 µs | 695 µs (5%) |

Native was het 120 × (1×) en 35 × (4×, zonder filter).

- **In de AudioWorklet** draaiden alle acht varianten 6 s mee (2250 blokken), zonder
  niet-geconvergeerde monsters. In zeven runs geen overgeslagen blok, in één run één; de
  oorzaak is niet uitgezocht.
- **De uitkomst is gelijk aan de native kern**: −148 dB met `Math.tanh`, −101 dB met de
  benaderde tanh in de kern.
- **De tanh hoort in de kern.** Een aanroep van WASM naar `Math.tanh` is duur; de exp (één
  keer per monster) maakt weinig uit.
- **In de AudioWorklet is geen fijne klok** (geen `performance.now`, `Date.now` per ms). De
  rekentijd per blok is daar niet te meten; reken met de getallen uit de Worker.
- **Laden kan synchroon**: `WebAssembly.Module` en `Instance` in de constructor van de
  processor, de bytes via `processorOptions`.
- **Niet gemeten**: de uitkomst van vast twee rekenrondes (alleen de snelheid), en wat in §7
  staat.

De scripts staan bij MusicBrain: `Omnium-musicbrain/simulatie/toestandsmodel/worklet/`
(`bouw.py`, `worklet-run.mjs`).

### 8.4 Luisterpagina en multivibrator (CC-SPICE, 13-12)

**Luisterpagina** (verzoek van Mark). Een losse pagina buiten de Studio laat de kern van stem 1
horen: in een AudioWorklet naar de echte uitgang op 48 kHz. Ze staat bij MusicBrain in
`Omnium-musicbrain/simulatie/toestandsmodel/worklet/`; starten met `node luister.mjs`, dan de
pagina op poort 5188 openen en op Start klikken.

- **Bron** in de kern: zaagtand, blok, ruis of geen.
- **Bediening**: schuiven voor toonhoogte, niveau, afsnijfrequentie, resonantie en volume, en
  de keuze 1× of 4×. Een scoop toont het signaal.
- **Glad sturen**: de stuurspanningen lopen in de kern per monster naar de ingestelde waarde
  (ongeveer 10 ms), zonder ritsen. Wisselen tussen 1× en 4× begint de toestand opnieuw.
- **IJk**, gemeten uit zelfoscillatie: 412,7 Hz bij een stuurspanning van 0 V, een octaaf per
  1,016 V; een lagere spanning geeft een hogere toon.
- **Gecontroleerd zonder venster**: start, signaal, wisselen, geen fouten, geen
  niet-geconvergeerde monsters. Beluisteren op een echte geluidskaart doet Mark; de
  belastingmeter van de browser gaf zonder venster geen waarden.

**Multivibrator** (de netlijst van Schakeling 1.31.0). Het toestandsmodel tegen ngspice:

| | toestandsmodel | ngspice |
|---|---|---|
| Periode | 555,9 ms (48 kHz), 557,0 ms (192 kHz) | 556,2 ms |
| Collector laag / hoog | 0,030 / 7,673 V | 0,031 / 7,672 V |
| Basis laag / hoog | −6,31 / 0,926 V | −6,34 / 0,932 V |

- **Snelheid**: ongeveer 70 × realtime op 48 kHz; ngspice haalt op dezelfde stap 0,75 ×.
- **De omklap convergeert niet.** Rond elke flank blijft de oplosser ongeveer 60 monsters
  (1,3 ms) hangen: de oude oplossing verdwijnt en de nieuwe ligt ver weg. De kern neemt dan de
  beste tussenstand (restfout hooguit 0,09 V) en komt vanzelf op de nieuwe tak. Dat kost daar
  40 rondes per monster in plaats van 2,6.
- **Wat niet hielp**: de stap halveren, opnieuw beginnen vanaf nul, en beginpunten met een
  junctie dicht.
- `afleiden.py` kent nu ook doorslag (`bv`, `ibv`) en `.options rshunt`.

Een knipperlicht kan zo dus live, met een flank die er goed uitziet maar niet bewezen is.

### 8.5 Het doorlopende scherm, met ngspice erachter (SIMSCH, 13-12)

Op Marks vraag ("bedienen voelt nog niet als realtime") is het scherm doorlopend gemaakt, vóór de
live motor er is. Het scherm verandert voor beide motoren hetzelfde; ngspice staat er nu achter.

- **De tijd loopt door.** Komt het afspelen binnen één stuk van het eind, dan rekent hij vanaf
  het eind een stuk bij (`rekenDoor` in `simulatieSchakeling.jsx`). Een stuk is een kwart van het
  venster, tussen 0,1 en 1 s, en begint met de knoopspanningen van het vorige (`.ic`).
- **Bedienen stopt niets.** De nieuwe stand gaat in op een tijdstip vlak vóór de klok uit: zo
  ver als het rekenen van een stuk ongeveer duurt, minstens 50 ms. Wat je al zag, blijft waar.
- **De grafiek schuift mee**, met de aanwijzer rechts; *Toon wat komt* laat het stuk voorsprong
  gestippeld zien.
- **Gemeten** (desktop-pc, Chromium zonder venster, het knipperlicht met instelbare tijden,
  13 onderdelen): een stuk van 0,25 s rekent in 5 tot 7 ms, ook terwijl het knippert.
- **De naad** voor de live motor is deze ene functie: "reken verder vanaf deze toestand met deze
  standen, lever monsters op het vaste raster". De toestand is nu een knoopspanning per knoop;
  een motor met een eigen toestandsvector vraagt daar een bredere vorm.
- **Grenzen**: wat de knoopspanningen niet vastleggen (de stroom door een spoel) begint bij elk
  stuk opnieuw; na tien minuten simulatietijd rekent hij niet vanzelf verder (het geheugen
  groeit mee); de stukken die vanzelf volgen gaan niet als netlijst de opname in.

### 8.6 Stap 3: de afleiding in JavaScript (CC-SPICE, 13-12)

De afleiding van netlijst naar toestandsmodel staat als module zonder afhankelijkheden in
`schakeling/simulatie/toestandsmodel/` (branch `feat/toestandsmodel-js` van CC-SPICE). `leidAf`
maakt uit een netlijst de tussenvorm (JSON), `maakKern` daaruit een kern die per monster rekent.

- **Gelijk aan `afleiden.py`** voor stem 1, de basdrum en de multivibrator. Tegenover de
  C++-kern: stem 1 en de basdrum tot op afronding; de multivibrator loopt na de eerste omklap
  uiteen (periode 557,2 ms tegen 556,2 ms in ngspice, niveaus gelijk).
- **Snelheid** in Node op 48 kHz: stem 1 72 × realtime, de basdrum 155 ×, de multivibrator 42 ×.
  Afleiden kost 3 tot 5 ms. In een AudioWorklet draait de kern ook.
- **Alle 18 voorbeeldschakelingen** zijn af te leiden en rekenen 0,1 s zonder te ontsporen. Die
  uitkomsten zijn niet met ngspice vergeleken.
- **Niet getoetst**: andere browsers, een beveiligingsbeleid dat `new Function` of blob-URL's
  verbiedt, en PNP tegen ngspice.

Wat de kern van de naad (§8.5) vraagt:

1. **Eigen toestand.** De kern heeft een eigen vector, geen knoopspanningen. Wisselen van motor
   is opnieuw beginnen, tot er een werkpuntberekening is.
2. **Vast raster.** De bemonsteringsfrequentie ligt vast bij het afleiden.
3. **Standen.** Een spanningsbron is live te zetten. Een schakelaar en een potmeter zijn in de
   netlijst weerstanden: elke wijziging is een nieuwe afleiding (milliseconden) waarna de
   toestand van de oude kern over moet. Dat overnemen tussen twee afleidingen is nog niet getoetst.
4. **Signalen.** De kern levert knoopspanningen, nog geen stromen door onderdelen. De sterkte
   van een led vraagt dat erbij.
5. **De netlijst** van `simulatieNetlijst` kan er zo in.

**Aangevuld (CC-SPICE, 13-12, later):** de punten 3 en 4 zijn opgelost.

- **Bedienen**: een nieuwe kern neemt de toestand van de oude over op naam (`neemOver`).
  Getoetst met een schakelaar en een draaiende potmeter (verschil onder 1e-11 V, geen sprong) en
  met de multivibrator waarvan een weerstand van 47k naar 22k gaat (loopt door, periode
  ruwweg gehalveerd).
- **Stromen** zijn als uitgang te vragen in de spelling van ngspice (`@dd1[id]`, `@rr1[i]`,
  `@qt1[ic]`). De uitgang heet zoals gevraagd; de vertaling naar de vectoren van het scherm is
  aan SIMSCH.
- **Raster**: de kern rekent op zijn eigen frequentie en het scherm neemt per rasterpunt een
  monster. Zonder audio hoeft dat geen 48 kHz te zijn, maar lager is niet gemeten.

### 8.7 De live motor achter het scherm (SIMSCH, 13-12)

De kern van §8.6 staat achter het doorlopende scherm van §8.5, als keuze *Rekenen: Nauwkeurig |
Live* in de zijbalk. Nauwkeurig blijft de standaard.

- **De tussenlaag** is `schakeling/simulatie/live.js` (`maakLive`): ze leidt de netlijst af, laat
  de kern per rasterpunt van het scherm een blok monsters rekenen en geeft het laatste monster
  af onder de vectornamen van ngspice. De weergaven weten zo niet welke motor er rekent.
- **Met de klok mee, in de pagina.** Elk beeldje rekent de kern tot waar de klok is; er is geen
  voorsprong en dus geen wachttijd bij het bedienen. Een worker of AudioWorklet is hiervoor niet
  nodig gebleken; voor geluid wel (stap 4).
- **Bedienen** is een nieuwe afleiding met de nieuwe stand; de nieuwe kern neemt de toestand over
  (`neemOver`). Het gaat in op het heden van de motor. Teruggaan naar een eerder tijdstip en
  vanaf daar anders verder rekenen kan live niet (er is geen toestand van toen); dat kan met
  Nauwkeurig.
- **Begin**: de schakeling gaat aan op t = 0, alles op nul met de voeding erop, zonder
  inslingeren. ngspice begint in het werkpunt; de eerste tienden van een seconde verschillen dus.
- **De opname** draagt `motor: "toestandsmodel"`; de netlijsten van de vervolgen hebben live geen
  `.ic` (de toestand zit in de kern, niet in knoopspanningen).
- **Getoetst**: `live.test.js` (het knipperlicht knippert; een schakelaar omzetten loopt door) en
  E2E 109 "live" (S1 dicht tijdens het lopen, een led gaat aan, pauze zet de tijd stil).
- **Niet gedaan**: geluid, de uitkomst van live naast ngspice leggen in de Studio (*Reken na*),
  en een meting op een trage machine of met een groot schema.

### 8.8 Geluid en een vaste invoer (SIMSCH, 13-12; stap 4)

- **De kern in een AudioWorklet** (`schakeling/simulatie/liveGeluid.js`, `maakLiveGeluid`). Met het
  vinkje *Geluid* rekent de kern op de audiodraad, 128 monsters per blok op 48 kHz. De pagina leidt
  af en stuurt de kern als tekst; de worklet bouwt hem met `new Function`. De processor zelf is
  een tekst in een blob-URL, zodat de bundel er niet tussen zit.
- **De audioklok is de klok.** Per rasterpunt van het scherm gaat één monster van elke uitgang
  terug naar de pagina; de tijd op het scherm volgt wat er binnenkomt. De afspeelsnelheid is dan
  altijd 1×. Pauze zet de kern stil.
- **Luisteren**: de spanning op een knoop, gedeeld door 5 V, door een hoogdoorlaat van 20 Hz (de
  gelijkspanning eraf), het volume en een begrenzer. Een niveaumeter toont wat er uitgaat.
- **De vaste invoer** (§4.1): een toon op een knoop als spanningsbron naar aarde in de netlijst
  van de simulatie (`metInvoer`): zaagtand, blok of sinus, 20 Hz tot 5 kHz, 1 V. Het schema weet
  er niet van. Live is een andere toon een wissel van netlijst; bij ngspice geldt ze vanaf de
  volgende run.
- **De knopen** voor invoer en luisteren kies je uit de meters.
- **Begin**: de eerste stap rekent een kern in de pagina; de worklet neemt die toestand over.
- **Getoetst**: `live.test.js` (5 kHz door het RC-filter komt op 0,30 van de ingang uit) en E2E
  109 "live met geluid" (in Chromium zonder venster: de niveaumeter slaat uit, pauze maakt het
  stil). Alle 18 voorbeelden zijn live af te leiden.
- **Niet gedaan of niet getoetst**: beluisteren op een echte geluidskaart; ruis als bron;
  overbemonsteren (de toon vouwt terug boven een paar kHz, en een zaagtand uit de bron is niet
  bandbegrensd); geluid aan- en uitzetten tijdens een run (nu bij Simuleer); een geluidsuitgang
  die niet op 48 kHz kan (dan komt er een melding); andere browsers dan Chromium.

### 8.9 Werkpunt en narekenen; stem 1 als test (13-12)

**Werkpunt en *Live naast ngspice*** (CC-SPICE, op Marks woord; merge eb9d395e):

- **Het werkpunt** (`kern.werkpunt()`): de live kern begint niet meer vanaf nul maar in het
  werkpunt, zoals ngspice. `maakLive` begint ermee en geeft `werkpunt: boolean` terug; de
  worklet krijgt die toestand mee via de eerste stap in de pagina. Verschil met ngspice: 1 µV
  (multivibrator) tot 0,07 mV (versterkertrap). De multivibrator begint 25 ms eerder te
  knipperen (een labiel evenwicht).
- **Narekenen met ngspice** zit in het scherm (`narekenen.js`, *Vergelijk* in de zijbalk): de
  live run wordt met dezelfde netlijsten en bedieningen door ngspice nagerekend en de lijn van
  ngspice staat in de grafiek ernaast. Dat is stap 8, behalve het bewaren van de nagerekende
  run. Gemeten op het knipperlicht met S1: 5 µV verschil vóór het bedienen, daarna dezelfde
  zwaai (7,0 V) maar flanken die niet gelijk vallen; narekenen van 3 s kost ruim 4 s.

**Stem 1 van de VCF8 als test** (Mark: "exotische test", SIMSCH). Langs de route van de Studio
(KiCad-blad voice1 → `naarSpice`, de SSI2140 met het bibliotheekmodel `ssi2140.lib`, de 4051 uit
`chipmodellen.js`; 39 onderdelen, niets overgeslagen) weigert de afleiding: het model van de
SSI2140 heeft B-bronnen met `V=` (de stroom uit de exponentiële stuurwet, de uitgangsbuffers met
een klem `min/max`, de Q-stroom met `I(Vq)`), en de 4051 is ook gemaakt van `V=`-bronnen met een
drempel. De eerdere proef met stem 1 gebruikte een met de hand omgeschreven netlijst. Twee wegen:

1. **De afleiding uitbreiden** (voorkeur van SIMSCH en CC-SPICE): een B met `V=` als extra
   niet-lineaire onbekende, `I(Vx)` als lineaire rij, `min/max` als knik. Het risico zit in
   Newton (een klem in een lus met grote versterking, de sprong van een drempel).
2. **Een tweede, live-vriendelijk model** bij de definitie, als uitweg voor wat dan niet
   convergeert.

Ligt bij Mark, net als de vraag of stem 1 als voorbeeld in de (openbare) repo en in project
Schematics mag.

### 8.10 Stem 1 live in de Studio, en als voorbeeld (SIMSCH, 13-12)

- **Stem 1 van de VCF8 live in de Studio** (na de uitbreiding van de afleiding door CC-SPICE):
  het KiCad-blad voice1 met de SSI2140-definitie en haar bibliotheekmodel, 39 onderdelen, niets
  overgeslagen. Van Simuleer tot een lopende run 130–150 ms; werkpunt gevonden; 0 monsters zonder
  oplossing; met een zaagtand op AINB1 en luisteren naar MOUT1 loopt de klok 0,997 × de muurklok
  (Chromium zonder venster, geen geluidskaart). Getoetst met een tijdelijk script buiten de repo
  (het schema staat bij MusicBrain).
- **Als voorbeeld** (Mark: "maak jij het maar"): *Spanningsgestuurd filter met de SSI2140*
  (`vcf-ssi2140`) onder *Opampschakelingen*: de vier polen met resonantie van stem 1, zonder de
  4051 en de buffers, met P1 voor de afsnijfrequentie en P2 voor de resonantie. De chip krijgt
  een onderdeeldefinitie met het model als `simModel` (`voorbeelden/ssi2140.js`).
- **Gemeten** (live, 48 kHz): P1 van 52 Hz tot 1,76 kHz bij volle resonantie, zelfoscillatie
  vanaf ongeveer de helft van P2, 26–31 × realtime in Node, 0 monsters zonder oplossing. Naast
  ngspice (5 µs) bij P1 in het midden en P2 vol: 301,5 tegen 301,3 Hz, top 0,728 tegen 0,729 V
  (`live.test.js`).
- **Uit rust begint hij niet vanzelf.** Het werkpunt is een labiel evenwicht; ook ngspice blijft
  daar zonder aanzet staan. Een toon op AIN (even) zet hem aan; een echte chip doet dat met ruis.

### 8.11 Trommels om te bespelen (SIMSCH, 13-12)

Op Marks vraag de basdrum van de CR-78 en een tom als schema, met een drukknop: *Basdrum
(CR-78)* (`cr78-basdrum`) en *Tom (naar de CR-78-basdrum)* (`cr78-tom`), onder
*Transistorschakelingen*. De netlijst volgt `cr78_bd.cir` uit de proef van CC-SPICE; anders zijn
de drukknop S1 (met 100k terug naar aarde) in plaats van de logicapuls, VR58 als regelbare
weerstand van 500 Ω (midden = 250 Ω, de fabrieksstand), en de weggelaten mengbus.

- **Live tegenover ngspice** in de fabrieksstand: 63,0 tegen 62,96 Hz, 120 tegen 124 ms tot
  −20 dB (`live.test.js`). Geen monsters zonder oplossing, ook niet bij zelfoscillatie.
- **De tom** heeft kleinere condensatoren in de T (33n en 27n): rond 156 Hz. Hij klinkt korter na;
  tussen ongeveer 0,6 en 0,75 van VR58 is het verloop bruikbaar, daarboven oscilleert hij.
- **De drukknop** is een weergave van de schakelaar (`button`, vasthouden): het onderdeel draagt
  haar zelf (`data.simWeergave`, een concreet onderdeel), en in de inspector is ze voor elke
  schakelaar te kiezen. Live blijven indrukken en loslaten twee bedieningen in de opname.
- **Opgenomen in de browser** (E2E zonder venster): de uitvoer naar de luidspreker ging ook naar
  een MediaRecorder, terwijl de test de knop aansloeg. Niet op een geluidskaart beluisterd.

### 8.12 Fuzz met twee transistors (SIMSCH, 13-12)

*Fuzz met twee transistors* (`fuzz`), naar de Fuzz Face (siliciumversie, NPN), onder
*Transistorschakelingen*. Afwijkingen van het origineel: R2 4,7k in plaats van 8,2k (met de
standaardtransistor van het profiel, versterking 200, stond Q2 anders in verzadiging: 1,05 V op de
collector; nu 3,7 V) en een deler 22k / 2,2k voor de ingang (de toon van 1 V naar ongeveer 90 mV).
P1 overbrugt de emitterweerstand van Q2 met C2 (fuzz), P2 is het volume (500k, zoals het origineel;
met 100k sneed de uitgang onder 160 Hz af).

- **Live tegenover ngspice** (2,6 µs), P1 en P2 in het midden, sinus 110 Hz: −1,962 tot 3,018 V,
  effectief 1,653 V, in beide (`live.test.js`).
- **In de browser opgenomen**, met fuzz open draaien, de toonhoogte omhoog en een zaagtand. Bij de
  zaagtand vond de oplosser een enkel monster geen oplossing (de flank van de bron).

### 8.13 Het filter van de MS-20 (SIMSCH, 13-12)

*Filter van de MS-20* (`ms20-filter`), onder *Opampschakelingen*: de tweede versie met OTA's,
getekend als schakeling naar de netlijst `ms20.tpl` uit de proef van CC-SPICE (daar een
gedragsmodel uit de galerij van Circuit Studio). Twee OTA-trappen met elk een buffer; de
condensator van de eerste trap gaat naar de uitgang van de resonantieversterker; die heeft drie
paar 1N4148 in de terugkoppeling. P1 stuurt beide IABC-ingangen via 100k (lineair, vrijwel nul
tot ongeveer 290 µA), P2 (47k) de resonantie.

- **De OTA** is een eenvoudig model bij de definitie (`OTA13700`): uitgangsstroom = Iabc ·
  tanh(Vin / 2VT), IABC 1,2 V boven V−, zonder buffer en linearisatiediodes. Geen model van de
  fabrikant. De opamps zijn de ideale van het profiel.
- **Zelfoscillatie** (P1 0,4, P2 vol) tegenover ngspice (2,6 µs, 2907 Hz, top 1,006 V): live 2875
  Hz op 48 kHz en 2906 Hz met 4× overbemonsteren, top 1,01 V (`live.test.js`).
- **De diodes in de lus** laten de oplosser rond elke top zoeken: bij sterke resonantie vindt hij
  in ongeveer 9 % van de monsters geen oplossing (ook met 4× overbemonsteren). De beste
  tussenstand geeft wel de uitkomst van ngspice. De statusregel telt die monsters, en dat getal
  loopt hier hoog op; dat is een punt voor de kern (CC-SPICE), niet voor dit voorbeeld.
- **Opgenomen in de browser** met 4× overbemonsteren: geen gaten, de klok hield bij.

### 8.14 Laagdoorlaatfilter 12 dB (SIMSCH, 13-12)

*Laagdoorlaatfilter 12 dB (Sallen-Key)* (`sallen-key`), onder *Opampschakelingen*: gelijke
onderdelen (4,7k + 100k regelbaar, 10n), versterking K = 1 + P3/11k, Q = 1 / (3 − K) van 0,5 tot
ongeveer 5,5 (P2). De ideale opamp kent geen voedingsgrenzen; een hogere Q zou zonder grens oplopen.

- **Eén knop voor de frequentie.** Eerst twee losse potmeters; op Marks verzoek bouwde
  M2-ELECTRONICA de dubbele potmeter (Schakeling 1.35.0), en P1 is er nu een: één bediening die
  beide helften laat meedraaien. De simulatieweergaven geven haar een draaiknop; live werkt een
  draai als elke andere bediening (één nieuwe afleiding).
- **Live tegenover ngspice** (AC), P1 = P2 = 0,5 en P3 vol: +14,3 dB bij 200 Hz in beide, −20,4
  tegen −20,3 dB bij 1600 Hz, 12 dB per octaaf daarboven (`live.test.js`).
- **Opname**: met een te hoog volume drukt de begrenzer achter de geluidsuitgang (−6 dB, 20:1) de
  sterke stukken terug; de opname is daarom op laag volume gemaakt en achteraf harder gezet.

### 8.15 Oscillator en VCA (SIMSCH, 13-12)

- **Oscillator met driehoek en blok** (`oscillator`): integrator (ideale opamp, 22n) en comparator
  (LM311 uit `chipmodellen.js`) met hysterese (10k/20k). P1 (220k, regelbaar) met R1 22k: ongeveer
  95 Hz tot 1 kHz. Live volgt de formule f = R3 / (4 R2 Rint C) binnen een paar procent
  (`live.test.js`).
  - *De twee motoren trekken hier verschillende kanten op.* Zonder belasting op de uitgang van de
    comparator blijft ngspice in het werkpunt (een labiel evenwicht) staan, of loopt het met een
    aanzet vast op de flank ("timestep too small"). Een condensator recht op de uitgang helpt
    ngspice, maar laat de live motor ontsporen: met de aan-weerstand van de comparator (20 Ω) is
    de tijdconstante 20 ns tegen een stap van 21 µs. Met 470 Ω + 10n werken beide; met R1 = 4,7k
    ontspoorde live dan nog boven ongeveer 800 Hz (met 4× overbemonsteren niet), vandaar 22k.
  - *ngspice blijft onbetrouwbaar*: met de grove stap van de Studio oscilleert hij, maar op 200 Hz
    waar live en de formule 174 Hz geven; met een fijne stap blijft hij in rust. Het comparatormodel
    (een tanh met steilheid 2000 en een schakelende geleiding) is in ngspice lastig; dat is een
    punt voor M2-ELECTRONICA.
- **VCA met een omhullende** (`vca`): OTA13700 met een deler voor de ingang en 15k als belasting,
  een buffer erachter. IABC komt van C1 (4,7µ): S1 (drukknop) laadt hem via 1k naar +15 V, via P1
  (470k) en 10k loopt hij leeg naar −15 V, waar de stroom nul is. Live: stil tot je drukt, 0,8 V
  ingedrukt, na loslaten weg (`live.test.js`); geen monsters zonder oplossing.
- **Opgenomen in de browser**, beide zonder gaten; de oscillator had rond de hoogste toon enkele
  honderden monsters zonder oplossing (de flank van de comparator).

### 8.16 Phaser met OTA's; sequencer en FET gevraagd (SIMSCH, 13-12)

- **Phaser met OTA's** (`phaser`, 57 onderdelen): vier allpass-trappen (opamp met Ri = Rf = 10k;
  P als laagdoorlaat met de OTA als regelbare weerstand achter delers 100k / 2,2k, C = 10n), de
  LFO als de oscillator met 1µ (P1 = snelheid, rond 1 Hz in het midden), en A6 die LFO en P2 (het
  midden) optelt tot VC; VC voedt de vier IABC-ingangen via 100k (ongeveer 60 tot 200 µA). Live
  ongeveer 50 × realtime in Node; in de browser opgenomen, de dalen schuiven zichtbaar in het
  spectrogram. Niet naast ngspice gelegd: de LFO heeft het probleem van §8.15.
- **Gevraagd** (Mark 13-12): een gedragsmodel van de 4017 (en later meer digitaal) aan
  M2-ELECTRONICA; een JFET en een vorm voor digitaal geheugen in de live motor aan CC-SPICE, met de
  vraag aan beide om af te stemmen. De sequencer wacht daarop.

### 8.17 De grootste stap van ngspice (SIMSCH, 13-12)

M2-ELECTRONICA wees erop dat de Studio ngspice liet rekenen met een grootste stap gelijk aan het
raster (de duur / 600: 5 ms bij 3 s). Dat is langer dan een halve periode van een toon; de
oscillator kwam zo op 191–202 Hz uit waar het 172 Hz is. `simulatieNetlijst` begrenst die stap
nu op 50 µs (`MAX_STAP`); het raster van de uitkomst blijft. Afweging: 20 µs is nauwkeuriger maar
kost in de browser rond 110 ms per stuk van 0,25 s (de klok haalt het bij 1×, niet bij 2×); 50 µs
kost 41 ms (knipperlicht in rust) tot 114 ms (knipperend). Voor geluid is Live de motor; Nauwkeurig
hoeft geen hoge tonen te volgen.

Met het huidige LM311-model blijft ngspice bij sommige standen nog in rust staan; het nieuwe model
van M2-ELECTRONICA (Schakeling 1.35.1, met reactietijd; 1.35.2 sneller en met een duwtje bij de
start) lost dat op. **Na 1.35.2:** uit de LFO van de phaser zijn R55 en C52 weg (ngspice en live
gelijk: periode 1,015 s, VC −7,43 tot 6,02 V). In de oscillator blijven R5 en C2: zonder die
ontspoort de live motor bij de hoogste tonen (10 kHz waar het 1 kHz is); de metingen van
M2-ELECTRONICA waren met R5 en C2.

### 8.18 Phaser met JFET's (SIMSCH, 13-12)

Na de FET in de live motor (CC-SPICE, merge 107a67bd): *Phaser met JFET's* (`phaser-jfet`, 41
onderdelen), naar het idee van de Phase 90. Per trap een opamp, 47n en een J201 als regelbare
weerstand naar aarde (`.model J201 NJF(Beta=1.304m Vto=-0.5952 …)` bij de definitie); de gates via
470k aan VG, een deler van de LFO (220k), P2 (47k) en een voorspanning (150k naar −15 V) naar
aarde (4,7k): VG −0,52 tot −0,27 V. De ingang via 47k / 4,7k naar ongeveer 90 mV.

- **Live tegenover ngspice** (10 µs), sinus 1 kHz: de effectieve waarde per 50 ms loopt in beide
  door dezelfde reeks (1,0 tot 33,7 mV), alleen verschoven in de tijd: de LFO begint in de twee
  motoren op een ander moment (`live.test.js` toetst het bereik).
- **Snelheid**: ongeveer 5 × realtime in Node (de JFET's vragen meer Newton-rondes dan de OTA's);
  in de browser hield de klok bij.
- **Opname**: bij P2 iets onder het midden (de JFET's dichter bij afknijpen) waren tikken te horen.
  **Uitgezocht (13-12):** geen rekenfout. Een `wissel` met dezelfde stand laat de uitgang glad
  (de toestand gaat goed over); een stap van P2 met 0,02 gaf een sprong van 7 tot 40 × de gewone
  kromming van de toon. P2 verspringt in stapjes, VG sprong in één monster mee, en dicht bij Vto
  hangt de JFET-weerstand daar sterk van af. Bovendien lag VG met R62 = 47k al bij P2 = 0,36
  geheel onder Vto: de JFET's dicht, geen zwaai meer. Opgelost in de schakeling: C61 (1µ) op VG en
  R62 = 220k. Sprongen nu op het niveau van de gewone toon; de monsters zonder oplossing waren al
  grotendeels weg door de deelstappen (2–4 per 4 s).
- **Algemeen**: elke knop verspringt in stapjes van de schuif. Bij filters en phasers kan dat
  "zipper"-ruis geven. Een gladde overgang in de motor (een knopwaarde over enkele ms laten
  meelopen) zou dat voor alle voorbeelden oplossen; nu is het per schakeling met een RC.
  **Gebouwd (14-12):** CC-SPICE laat bij `wissel(tekst, { glijden })` oude en nieuwe kern naast
  elkaar rekenen en alle uitgangen lineair overvloeien (cad062ab); het scherm geeft 8 ms mee bij
  een potmeter. Gemeten door CC-SPICE: oude phaser-jfet van 3,5–7,3 × naar 0,7–1,0 × de gewone
  kromming, gelijk aan een echte helling. Een resonant filter wijkt na het overvloeien nog even
  af (fase), maar zonder tik. C61 in de phaser met JFET's blijft: die maakt ook de schakeling zelf
  rustig.

### 8.19 Sequencer, blokken en deelstappen (SIMSCH en CC-SPICE, 13-12)

*Sequencer met vier stappen* (`sequencer`, 41 onderdelen): klok met een LM311 (P5 = tempo,
≈0,55 s per stap), CD4017 (Schakeling 1.36.0, gedragsmodel uit D-flipflops als C + B-bronnen) met
Q4 aan reset, per stap een potmeter, diode en led, en een VCO met een OTA en een LM311.

- **Snelheid**: met 43 niet-lineaire stromen eerst 0,6–1,2 × realtime. CC-SPICE lost het stelsel
  nu **per blok** op (sterk samenhangende delen, in volgorde: klok → teller → leds → VCO; merge
  e7f0ab7d): in Node 11 × realtime, in de browser loopt de klok precies bij (1,00).
- **Teller**: de startreset van de 4017 herhaalde zich elke 2 s; M2-ELECTRONICA maakte de pulsen
  eenmalig en zet de LM311 de eerste 20 µs uit (Schakeling 1.36.1, merge ce7400e3).
- **Deelstappen** (CC-SPICE, merge aea92469): een monster zonder oplossing rekent de kern opnieuw
  in 32 deelstappen. Daardoor zijn R5/C2 uit de oscillator en R76/C4 uit de sequencer weg. Bij het
  verzetten van P1–P4 tijdens het lopen: 85 monsters zonder oplossing in 15 s (was 711), onhoorbaar.
- `live.test.js` toetst vier verschillende tonen; tonen in de opname ≈60, 335, 560 en 780 Hz.

### 8.20 Opnemen, ruis en midi (SIMSCH en CC-SPICE, 14-12)

Mark koos uit de vervolgstappen eerst opnemen en meer soorten invoer.

- **Neem op** in de zijbalk (bij live met geluid): de worklet stuurt de monsters van de
  luisterknoop mee met de rasterpunten; bij stoppen wordt het een wav (16 bit, hoogdoorlaat 20 Hz,
  piek −1 dBFS) met INAM/ICMT: schema, luisterknoop, invoer en bedieningen. Een schuif die sleept
  telt als één bediening (de laatste stand), zoals in de run.
- **Ruis**: CC-SPICE bouwde een externe ingang in de kern (een bron die `VINVOER` heet; waarde per
  monster van buiten, ook in de menger en in `live.verder(punten, { extern })`). De worklet vult
  die met witte ruis (±ampl); de netlijst houdt `Vinvoer <knoop> 0 DC 0`. Voor ngspice TRNOISE
  met ampl/√3. Gemeten: ruis door het MS-20-filter met resonantie, P1 gezwaaid — de piek loopt
  zichtbaar mee in het spectrogram (rond 4500 monsters zonder oplossing in 10 s: de diodes van de
  resonantie, onhoorbaar).
- **Snaar en fragment** (24-12-2026, wens Mark: een constante zaagtand zegt weinig over hoe een
  versterker klinkt): twee vormen die net als ruis per monster van buiten op `VINVOER` komen
  (`simulatie/testklank.js`, de klasse `Testklank`; de netlijst houdt `Vinvoer <knoop> 0 DC 0`).
  De **snaar** is een getokkelde snaar (Karplus-Strong): een ruisstoot in een vertragingslijn van
  één periode, die bij elke rondgang doffer en zachter wordt (de grondtoon zakt in 1,2 s tot 1/e).
  Hij slaat om de twee seconden opnieuw aan, en meteen bij een andere toonhoogte of een toets; de
  ruisstoot is elke keer dezelfde, dus de klank is te herhalen. Het **fragment** is een
  geluidsbestand dat je zelf kiest (wav, mp3, wat de browser leest): mono, 48 kHz, hooguit de
  eerste halve minuut, zonder gelijkspanning en met de top op 1, in een lus. De sterkte van de
  invoer bepaalt hoeveel volt de top is. Het bestand staat niet in het project en gaat niet naar
  de server; de browser onthoudt het (`activities/simulatieFragment.js`, IndexedDB, dezelfde
  winkel als het `.wasm`-bestand). Een andere toonhoogte of sterkte is alleen een bericht aan de
  motor: de netlijst blijft gelijk, er komt geen nieuwe kern. **Grens:** ngspice krijgt deze twee
  vormen niet; het rekent (ook bij narekenen) met stilte op de invoer, en het scherm zegt dat.
- **Eigen schaal, compressie en de meter aan de rand** (25-12-2026, wensen Mark):
  - *Eigen schaal* in de scoop (`simulatie-scoop-eigen`, `eigenBereik` in `simulatieScoop.js`): elk signaal
    vult het scherm met zijn eigen zwaai, zodat een ingang van millivolts naast een uitgang van tientallen
    volts te zien is. Een signaal dat door nul gaat staat rond nul (de nullijnen liggen op elkaar); een
    signaal dat aan één kant blijft krijgt zijn eigen minimum en maximum. Het bereik per signaal staat in
    zijn kleur onder de grafiek; de volt per vakje en de as gelden dan niet. Werkt in de golfvorm, in de
    grafiek van het verloop en in het scherm van een WASM-module.
  - *Compressie* bij het beluisteren (`simulatie-compressie`, `gelijkmaker.js`): het geluid komt op een vast
    niveau uit de luidspreker, hoe zwak of sterk het signaal ook is (hooguit duizend keer versterkt, snel
    omlaag in 2 ms, traag omhoog in 0,4 s). Bedoeld om de aard van het geluid te beoordelen en niet het
    volume. Alleen voor het oor: de meters, de scoop en de opname krijgen het ongewijzigde signaal. Het
    is een hulpmiddel van het scherm, geen onderdeel van de schakeling; het vlakt ook het uitsterven van
    een toon af, dus voor het beoordelen van dynamiek zet je het uit.
  - Een meter op een knoop aan de rand van de tekening werd afgesneden; de tekening laat nu zien wat
    buiten haar rand steekt.
- **Luidsprekerkast bij het beluisteren** (25-12-2026, wens Mark; `simulatie-kast`, `simulatie/luisterKast.js`):
  tussen de schakeling en je oren een kast, want de spanning op de luidsprekerklemmen klinkt zonder
  kast schel en dun. Drie keuzes: *geen*, *gitaarkast (1 × 12 inch)* en *eigen impulsrespons*. De
  gitaarkast is een vaste benadering met zes filters (`KAST_FILTERS`): niets onder de 70 Hz, +4 dB bij
  de conusresonantie op 110 Hz, een dal van 3 dB rond 450 Hz, +5 dB rond 2,6 kHz en daarboven 24 dB
  per octaaf omlaag. Het is een benadering uit algemene kennis van gitaarluidsprekers, niet gemeten
  aan een kast. De eigen impulsrespons is een geluidsbestand dat je zelf kiest (een opname van een
  kast; de eerste seconde telt); de browser onthoudt het, het staat niet in het project. Keten: kern →
  compressie → 20 Hz hoogdoorlaat → kast → volume → begrenzer. Alleen voor het oor: de meters, de
  scoop en de opname veranderen niet. Een luidspreker als onderdeel, met de impedantie waar de
  eindtrap op reageert, is iets anders en hoort in het schema (wens doorgegeven aan ONDERDEELBIEB en
  M2-ELECTRONICA).
- **Het eerste schema en de rekenstap van ngspice** (25-12-2026, twee waarnemingen van M2-ELECTRONICA):
  - Het scherm opent nu het diagram dat in de editor open staat; anders het eerste van de lijst, waarin
    de binnenkant van een blok achteraan staat (`schemaKeuzes`). Het koos bij de Tube Screamer de
    binnenkant van een blok, die los van zijn blokschema zonder voeding rekent.
  - ngspice rekent fijner als er een toon in de netlijst staat (`bronStap` in `simulatie/transient.js`):
    minstens vijftig stappen per periode van de snelste toon, tussen 5 en 50 µs. Gemeten door
    M2-ELECTRONICA op de Big Muff (1 kHz, 100 mV top), effectieve waarde op de uitgang: 0,1043 V bij
    50 µs, 0,0975 V bij 20 µs, 0,0981 V bij 5 µs; live 0,0974 V. Dat geldt voor Nauwkeurig met een
    toon op de invoer en voor het narekenen; het narekenen rekende tot nu toe zelfs op het raster van
    het scherm (5 ms bij drie seconden) en nu nooit grover dan 50 µs. Het kost rekentijd; hoeveel is
    niet gemeten.
- **Jack met een schakelcontact** (25-12-2026, afgestemd met ONDERDEELBIEB; `activities/simulatieJack.js`):
  het scherm kent `soort: "jack"` in `bedienbaar`, met de stand `plug` (erin of eruit). Zonder plug
  verbindt het schakelcontact de tip door (een lege effectlus geeft het signaal door, een ongepatchte
  ingang ligt aan zijn vaste contact); met plug is dat contact open. De plug zit erin als je hem erin
  doet (vinkje in de zijbalk, of een klik op het plugje bij de pen van de tip) **of** als er een bron op
  de knoop van de tip staat: een toon, en bij live GATE, CV, CUTOFF en MOD. Dat tweede is afgeleid
  (`jacksDoorBron`): het verandert jouw stand niet, staat niet als bediening in het logboek, en het
  vinkje zit dan vast ("plug erin (door de bron)"). Een meter of *Luister* telt niet als plug. Een
  dubbele jack is twee regels (`<element-id>#TOP` en `#BOT`, met `element` en `pen`), dus twee plugjes.
  Een jack is een poort en geen control: hij komt niet in het paneel. De vertaler die de regels levert
  (`jack.js` en spice.js, ONDERDEELBIEB) staat sinds Schakeling 1.63.0 op main. Heeft een KiCad-symbool
  lege pennamen, dan is `pen` het nummer van de pen en zoekt het plugje daarop. Een browsertest
  (109, "jack met schakelcontact") bewaakt dit met een enkele en een dubbele jack.
- **Jumper** (Schakeling 1.64.0, 25-12). Een jumper is een regel van de soort `schakelaar` (`dicht`),
  maar het element is in een geïmporteerd schema een `stekker`. Het schema kiest de weergave daarom op
  de soort van de regel als het elementtype er geen heeft, en zoekt het element via `element ?? id`.
  Een jumper met drie pootjes is twee regels (`<element-id>#12` en `#23`): twee schakelaars onder
  elkaar op het onderdeel. De keuzelijst *Weergave* (tuimelschakelaar of drukknop) werkt per brug.
  Browsertest: 109, "jumper".
- **Draaiknop met drukas** (encoder, Schakeling 1.66.0, 26-12). De regel heeft de soort `encoder` met
  `stap` (kwartstappen, zonder grens) en `perKlik`. Op het schema een knop zonder eindstops met een
  pijltje aan weerszijden; het wieltje of een pijltje geeft één klik, de lijst *Bediening* heeft dezelfde
  twee pijltjes. Een klik gaat in losse kwartstappen (`draaiEncoder`): A en B sluiten om beurten, want
  in één sprong ziet de schakeling niets. De stappen lopen op de tijd van de simulatie (4 ms per stap,
  en nooit twee in één rekenblok van de motor); op musicbrain-enc5front duurt een klik zo ongeveer
  0,1 s. Dat kan alleen live: met ngspice is elke bediening één sprong, dus daar staat de knop uit, met
  de reden erbij. In het logboek is doordraaien één regel met de eindstand; de netlijst van elke
  kwartstap blijft in de opname. De drukas is een eigen regel (`<element-id>#SW`, `vasthouden`) en
  standaard een drukknop die je vasthoudt. Een draaiknop koppelt niet aan een control in het paneel.
  Browsertest: 109, "draaiknop (encoder)".
- **Klaar bij het openen: de toon op IN, luisteren op UIT** (vraag Mark 26-12, `simulatieInUit.js`).
  Opent het scherm een schema, dan staat de toon op de aansluiting die IN heet en staan er meters op
  IN en UIT; je luistert naar UIT. Het gaat op de naam van de aansluiting (ook INPUT, INGANG, OUT,
  OUTPUT, UITGANG), zoals bij GATE en CV, en de aansluiting op het geopende diagram gaat voor die in
  de binnenkant van een blok. Eén keer per schema en alleen als er nog niets gekozen is: wat je
  weghaalt, blijft weg. Geen toon als het toetsenbord een poort stuurt (GATE, CV) of als IN een
  voedingsnet is; een schema met alleen UIT krijgt alleen de meter. Beperking: het kijkt naar de naam,
  niet naar wat de aansluiting is. Bij de spanningsregelaar (7805) heet de voedingsingang ook IN en
  komt de toon daar dus op. De volgende stap is dat het model de ingang en de uitgang zelf aanwijst:
  richting en signaal op de aansluiting, zoals een poort in het paneel (M2-ELECTRONICA). Stereo is er
  nog niet. Bijvangst: bestaat het gekozen schema niet meer (een ander project of model geladen), dan
  gaan zijn meters, toon en standen weg; ze bleven eerst staan. De bron zelf (vorm, toonhoogte,
  sterkte) blijft staan als je van schema wisselt of de toon weghaalt en weer neerzet (`laatsteBron`):
  alleen de plek vervalt. Browsertest: 109, "openen".
- **Softwareonderdeel in het scherm** (26-12, `simulatieSoftware.js`; plan Digitale onderdelen stap 5).
  Een softwareonderdeel is code als onderdeel: een WASM-module van MusicBrain die in de schakeling
  rekent (model: M2-ELECTRONICA, Schakeling 1.71.0; kern: CC-SPICE, `software.js`). Het scherm doet
  vier dingen. (1) *Het artefact*: voorlopig een .wasm-bestand dat je zelf kiest in de zijbalk (blok
  *Software*); het blijft in deze browser bewaard, per artefact (bron en versie uit de definitie).
  Zonder bestand staat het onderdeel stil en staat dat erbij; de run gaat door. (2) *De code bij de
  kern*: in de pagina via `globalThis.omniumSoftware`; met geluid maakt de AudioWorklet de onderdelen
  zelf opnieuw uit platte gegevens en de bytes (`softwareUitBronnen`). De laag gaat als brontekst mee
  (`simulatieSoftwareTekst.js`, `?raw`): functies als tekst meegeven gaat mis zodra de bundel namen
  verkort. (3) *De knoppen*: met een bereik een schuif (logaritmisch als laag > 0 en hoog/laag ≥ 100),
  zonder bereik een getal, een schakelaar een vinkje; in de eenheid van de module. Verdraaien is geen
  bediening van de schakeling: geen nieuwe netlijst, de module krijgt de waarde direct (`zetKnop`, in
  de worklet via een bericht). De stand blijft staan voor de volgende run (`softwareStand`). (4) *Bij
  ngspice*: het onderdeel rekent daar niet (uitgangen op 0 V); dat staat in het blok en bij het
  narekenen. Nog niet: de knoppen in het paneel en in een patch, de stand bewaren over een herlaad,
  het artefact van een URL of uit een gebruikt project, en *Bewaar run*. Browsertest: 109,
  "softwareonderdeel", met de echte envelop (tp_mmb_ahdsr) als `MMB_WASM_DIR` ernaar wijst.
- **Midi**: Web MIDI, alle ingangen, monofoon met de laatste toets; noot uit = ampl 0. De toon
  wisselt glijdend (8 ms), dus zonder tik. Zonder Web MIDI of keyboard staat dat in de melding.
- Later: de microfoon of een audiobestand op dezelfde externe ingang; narekenen van een run met
  ruis met de opgenomen invoer als PWL.

### 8.21 Envelop en poort (SIMSCH, 14-12)

Mark: de envelop als schakeling van losse onderdelen; GATE en CV als gewone aansluitingen waar de
simulatie een bron op zet (het schema weet niet van midi).

- **Envelop (ADSR)** (`envelop`, 31 onderdelen): grendel U1 (LM311) met positieve terugkoppeling
  (R1/R2, drempel 10 V × Q), getikt door de opgaande poort via C1, geklemd door D1 als de poort
  laag is; A3 buffert Q (zonder buffer zakte Q onder de last van de aanval naar 11 V en de top naar
  7,3 V). Decay via D3 naar de sustain uit A1, tijdens de aanval geblokkeerd door D4; release via
  de omkeerder T1 en schakelaar T2. Live en ngspice gelijk tot op 0,01 V (top 9,50 V op 0,161 s).
  In rust begint C2 op 0,66 V (het werkpunt) en zakt dan langzaam naar 0 — ook in ngspice.
- **Poort en stuurspanning**: `poortenVan` zoekt aansluitingen GATE en CV; bij live komen er
  `VGATE`/`VCV ... DC 0` in de netlijst en vult de worklet ze per blok (`vast`). De toets in de
  zijbalk en een midi-keyboard (monofoon, CV 1 V/oct, C4 = 0 V) zetten ze.
- Volgende: de stem (VCO met exponentiële omzetter op CV, filter, VCA met de envelop).

### 8.22 De stem (SIMSCH, 14-12)

Voorbeeld `stem`: CV → exponentiële omzetter → OTA-VCO → 12 dB-filter → OTA-VCA, met de envelop
(ADSR) uit §8.21 op de VCA. 66 onderdelen; in de browser live realtime (klok 0,99, 18 monsters
zonder oplossing in een minuut spelen, rond de omklap van de LM311).

- **De omzetter** levert stroom ín IABC (het OTA-model wil daar stroom in, 1,2 V boven V−), dus
  met PNP's: Q1 en Q2 met de emitters samen; A5 houdt de collectorstroom van Q1 op 15 V / R25
  (68 µA), en Q2 geeft Iref · e^(V(B1)/VT). CV gaat via een deler (100k tegen 1,5k + P5) naar de
  basis van Q1: ongeveer 18 mV per volt. Een stijgende CV op de basis van de referentietransistor
  geeft meer stroom in Q2.
- **Gemeten (live)**: CV −2/−1/0/1/2 → 89/173/265/524/1289 Hz (met R25 = 180k 326 Hz bij 0, nu
  220k). Een octaaf is 1,89 tot 2,01: de VCO zelf is niet helemaal lineair in Iabc (de omklap van
  de comparator, de tanh van de OTA). Dat is wat het ijken (stap 3) moet rechtzetten.
- **ngspice** 268 Hz (CV 0) en 525 Hz (CV 1); live 265 en 524.
- **Fout in de vertaler gevonden**: een PNP zonder bibliotheek werd een NPN (de test op het
  typenummer begon met een spatie). M2-ELECTRONICA herstelt dat in Schakeling 1.36.2 (`isPnp`); de
  stem kan pas naar main als die fix er staat.

### 8.23 IJken: een stemroutine in de simulatie (SIMSCH, 14-12)

Mark: "De stem is best vals." Besluit (Mark, 14-12): het ijken hoort bij de **simulatie**, niet
bij het schema. Het is het digitale deel, net als de omzetting van midi naar CV; zo deden
polyfone synthesizers het ook (een processor meet de oscillatoren en corrigeert de CV).

**Hoe het werkt** (`simulatie/ijken.js`, knop *IJk de oscillator* in de zijbalk zodra het schema
een CV-aansluiting heeft):

1. Een eigen kopie van de live motor draait de schakeling kort (0,05 s inloop + 0,1 s meten) op
   15 CV-waarden, −3 tot +4 V om de halve volt, met de poort open. De lopende run merkt er niets
   van. Duur in de browser: 5 à 6 s.
2. Gemeten wordt op een meter naar keuze (*Meet op*; standaard waar je luistert). Een meting telt
   alleen als de eerste en de tweede helft dezelfde frequentie geven (1 %): achter een filter
   neemt de resonantie het boven ~1,5 kHz over van de grondtoon (gemeten 1642 Hz waar de
   oscillator 2020 Hz gaf), en zo'n punt valt weg. Meet daarom bij voorkeur op de oscillator zelf.
3. De punten vormen een stemtabel; de midi zet zijn CV via een gladde kromme door de tabel
   (monotoon kubisch, Fritsch–Carlson, in log2 f). Rechte stukken tussen punten van 1 V waren
   tot 13 cent te grof. Buiten de tabel trekt hij door langs de helling van het eindpunt.
4. *gebruik* uit: weer 1 V/oct met C4 = 0 V. Draai je aan een knop of verander je het
   overbemonsteren, dan zegt het scherm dat je misschien opnieuw moet ijken.

**Gemeten op de stem** (op SQV, Node, na het omklapmoment van CC-SPICE, main eb5fd585):

| | 48 kHz (1×) | 4× overbemonsterd |
|---|---|---|
| ongeijkt | +185 tot −223 cent (C1–C8) | gelijk |
| geijkt, G1–C7 | **binnen 2,2 cent** | binnen 2,2 cent |
| browser, realtime | klok 1,00 | klok 1,00 |

**Eerst bleven er toonstapjes op 48 kHz** (de comparator klapte in de kern alleen op een monster
om, dus een periode was altijd een heel aantal monsters: 265,19 Hz = 48000/181; ~10 cent rond
C4, 36 cent bij 1 kHz). Dat kon ijken niet oplossen; geijkt bleef 1× tot ~16 cent vals.
CC-SPICE heeft dat op verzoek opgelost (14-12, eb5fd585): springt een drempel binnen een monster
om, dan rekent de kern dat monster in deelstappen en valt het omklapmoment op een 32e monster.
1× en 4× zijn nu binnen een halve cent gelijk; kosten bij de stem 11 → 21 % van de echte tijd
bij CV 0, 45 % bij CV 3.

**Bewaren:** de tabel staat in de run-store (`ijking`); M2-ELECTRONICA bewaart hem met de run
als `<naam>.ijking.json` (soort `invoer` als de midi hem gebruikt, anders `overig`; branch
feat/simulatie-ijking-bewaren).

### 8.24 Modulatie: een stuurbaar filter, analoge en digitale LFO, mod wheel en DAC (SIMSCH, 14/15-12)

**Besluiten van Mark (14-12).**
- MusicBrain is een **digitaal-analoge mix**: wat goed digitaal kan (MIDI-in, LFO's, sequencer,
  envelop, logica) draait op de Teensy of als WASM en stuurt CV's uit; daarna is het analoog en
  blijft het analoog (bijzondere VCO's, filters, VCA's; de switch matrix routeert analoog).
- De elektronicasimulatie is **breder dan MusicBrain**: een analoge LFO of ADSR heeft eigen trekjes
  en hoort er ook in. Zo'n simulatie kan de basis zijn van de digitale versie: de digitale LFO of
  envelop emuleert dan de gemeten analoge vorm (stap 5 hieronder). Echt meten is nog beter.
- **Twee soorten CV** in MusicBrain (DCV, `Port.cvFormat`): **16 bit voor een frequentie** (toonhoogte,
  afsnijfrequentie), **12 bit voor de rest**. Bij een lagere resolutie hoor je stapjes. Van en naar de
  analoge wereld gaat het via een DAC of ADC met dat aantal bits.
- **Gate en trigger** zijn "cv, maar ook weer niet": een eigen soort, aan of uit.

**Gebouwd (branch `feat/stem-lfo-modwiel`).**
1. *Spanningsgestuurd filter in de stem.* Het filter van de MS-20 (twee OTA's, zes diodes) in plaats
   van de Sallen-Key met dubbele potmeter. Een tweede exponentiële omzetter (Q3/Q4/A12) maakt de
   stroom: CUTOFF via R81 is 1 V per octaaf, P7 (de knop) ruim drie octaven op en neer. De stroom
   gaat via R88/R89 naar beide IABC-ingangen. Het filter belast het blok van de VCO minder, die loopt
   daardoor hoger: 278 Hz bij CV 0 (was 266).
2. *Analoge LFO in de stem.* Driehoek en blok (A13, LM311 U8; P9 = snelheid, ongeveer 0,5 tot 20 Hz),
   met een OTA (U9) als VCA voor de diepte. Het mod wheel komt als poort **MOD** binnen (0–5 V); A14
   maakt er 2 · MOD − 15 V van. Met **S1** dicht gaat de LFO naar de basis van Q3, tot ongeveer twee
   octaven op en neer. Het profiel kent geen omschakelaar; CUTOFF en de analoge LFO tellen dus op.
3. *Digitale LFO in de simulatie* (`simulatie/stuurspanning.js`, klasse `Stuur`), op CUTOFF: sinus,
   driehoek, blok of zaagtand, frequentie, en een diepte in volt bij een vol mod wheel. Het mod
   wheel is CC 1 van een midi-keyboard of de schuif in het paneel; het zet ook MOD.
4. *Een DAC per poort.* Alles wat de simulatie op een poort zet (GATE, CV, CUTOFF, MOD, met de LFO)
   gaat door `Stuur`: de pagina en de worklet gebruiken dezelfde klasse. Standaard CV en CUTOFF 16 bit
   over −5..+5 V (0,15 mV, ongeveer 0,2 cent), MOD 12 bit over 0..5 V; in het paneel per poort
   instelbaar (16, 14, 12, 10, 8, 7 bit of geen). Ook het ijken loopt door de DAC: de tabel geeft een
   spanning, de DAC rondt hem af.

**Stap 5, nog niet gebouwd:** de vorm van een analoge LFO of envelop uit de simulatie meten en als
tabel aan de digitale versie geven. MusicBrain kent die vormen al: `SampledShape` bij de LFO,
`HwEmulationShape` bij de envelop. Hetzelfde patroon als het ijken: meten in de simulatie, het
resultaat digitaal gebruiken. Later kan een meting aan echte apparaten dezelfde tabel vullen.

**Rekentijd.** De grotere stem kost de live kern in node 0,9 s per seconde geluid (was 0,18). Haal je
één deel weg (de LFO, de diodes of de omzetter van het filter), dan is het 0,3. De tellers zijn gelijk,
dus V8 optimaliseerde de gegenereerde stap niet meer: die zat net boven 61 440 bytes bytecode.
CC-SPICE deelde de kern op (een functie per Newton-blok, main 455b0dc1, 15-12): de stem rekent nu
0,25 s per seconde, bit voor bit hetzelfde. In node vindt Newton soms één monster niet als de LFO en de
VCO tegelijk omklappen (hooguit één per run). In de browser gaf een opname van 34 s met ijken, noten,
S1 en een LFO op CUTOFF 395 monsters zonder oplossing, vermoedelijk bij de overgangen.

*Nagemeten (SIMSCH, 15-12):* die 395 komen niet terug. Dezelfde overgangen (vijf knoppen, ijken,
noten van C2 tot C5, S1, mod wheel, sinus en zaagtand op 16 en 7 bit) geven in de browser nu 21
missers in 46 s, en in node 12 in 20 s: ongeveer één per twee seconden, in de browser en in node
even vaak. De worklet en de pagina doen het dus niet; het is de kern zelf. Ze vallen bijna allemaal
op een flank van de VCO of de LFO (de comparator klapt om), het vaakst bij lage noten (C2: drie tot
zeven per noot). De uitgang springt daar niet meer dan bij een gewone flank (hooguit 2,4 V tegen
2,5 V elders); bij de LFO-overgangen zijn de sprongen klein (0,01–0,8 V). Een tik verwacht ik er niet
van; luisteren moet het bevestigen. Wil het minder, dan is dat werk in de kern (Newton bij het
omklappen van een comparator): CC-SPICE.

**Paneel en patch (aantekening, nog geen ontwerp).** Mark ziet een paneel-M2: soorten poort en
control (M2), een rack met modules en hun panelen (M1), en de patch met standen, kabels en fronts
(M0, bij een of meer racks). In MusicBrain hoort het front bij de patch (`Patch.fronts`), heeft een
patch geen eigen versienummer en kan hij meerdere racks overspannen. De aansluitingen GATE, CV,
CUTOFF en MOD van een schema zijn de poorten van de analoge module. Uitgewerkt in
[Speel en verander patch](<2026-12-16 Speel en verander patch — paneel, rack en patch als grens (notitie).md>).

### 8.25 Schermtoetsenbord, toon volgen en de fuzz met ruis (SIMSCH, 17-12)

Branch `feat/simulatie-toetsenbord`, op verzoek van Mark na het testen van de stem.

- **Schermtoetsenbord** (`studio/activities/simulatieKlavier.js` en `simulatieKlavierBalk.jsx`), naar het
  klavier van de MusicBrain-editor. Twee octaven en een C; muis, vinger of de letters A W S E D F T G Y H U
  J K O L; + en − voor het octaaf (onthouden per browser). De letters gelden op hun plek op het toetsenbord,
  zolang het klavier in beeld is en je niet in een tekstveld of keuzelijst staat; na een schuif speel je door.
  Klavier en midi delen één stapel van ingedrukte toetsen: de laatste klinkt. Van toets wisselen zonder los te
  laten houdt GATE open, dus de envelop begint dan niet opnieuw.
- **Toon volgen** (`simulatie/scoop.js`, `toonVan` in `ijken.js`). De gewone grafiek krijgt één monster per
  rasterpunt; hiervoor houdt de motor van de meters elk monster vast (hooguit 0,3 s) en stuurt ongeveer 23
  keer per seconde een beeld. De toon op een knoop is bekend; die van een oscillator in het schema wordt
  gemeten, want de stem geeft ongeijkt 278 Hz op C4 en niet 262. Het beeld begint op de fase van de
  grondtoon, niet op een drempel, zodat ook een golf met veel boventonen stilstaat. Bij ruis staan er de
  laatste 20 ms. Een knop voor de frequentie is er niet: alleen het aantal perioden is in te stellen. Bij 4×
  overbemonsteren gaat alleen de knoop waar je naar luistert door het filter; andere meters kunnen dan iets
  van teruggevouwen boventonen tonen.
- **De fuzz stottert met ruis (melding Mark): niet nagespeeld.** De uitgang van de kern is glad (rms per
  10 ms vlak, geen gaten). In de browser kost ruis 12% van de tijd tegen 2% voor een zaagtand, omdat de kern
  bij grote sprongen deelstappen neemt. In 42 s ruis met P1 in het midden, 42 s met P1 vol open en bij 5 s
  draaien aan P1 telde de browser geen enkele onderbreking; een proef met een geblokkeerde audiodraad telde
  er 34, dus de teller werkt. Met *Nauwkeurig* rekent ngspice ruis wel traag en kan het beeld wachten; dat is
  niet gemeten. De statusregel noemt onderbrekingen nu, zodat een volgende keer te zien is of het daaraan ligt.

### 8.26 Gaten in het geluid bij draaien met ruis (SIMSCH, 17-12)

Mark vulde aan: op app, Live, op een laptop, terwijl hij aan P1 schuift; met een toon alleen enkele plopjes. Dat is
na te spelen. De proef in §8.25 draaide 30 keer per seconde en telde alleen onderbrekingen. Nu krijgt P1 360 keer een nieuwe
stand, één per beeldje, en meet de worklet hoe lang elk blok duurt (het mag 2,7 ms zijn):

| Invoer | Blokken van 3 ms of meer | Langste | Onderbrekingen |
|---|---|---|---|
| zaagtand | 27 | 5 ms | 0 |
| ruis | 347 | 32 ms | 26 |
| ruis, zonder draaien (6 s) | 1 | 5 ms | 0 |

Het rekenen zelf past dus, ook met ruis. Vermoedelijk begint de browser bij elke stand opnieuw met onvertaalde code,
want elke stand is een nieuwe functie; ruis raakt daarbij ook de deelstappen. De code verschilt bij de fuzz alleen in de
getallen (282 van de 1964). CC-SPICE is gevraagd de code bij een wissel te hergebruiken. Nog niet opgelost.

### 8.27 De schaal van de scoop (SIMSCH, 17-12)

Branch `feat/stem-patches`, op verzoek van Mark: "de schaal kunnen veranderen zoals op een (digitale) scoop".
`studio/activities/simulatieScoop.js` heeft de stappen (1-2-5) en het scherm van tien bij acht vakjes.

- **Tijd per vakje** tot en met 20 ms tekent elk monster (de scoop uit §8.25); daarboven het gewone verloop. Met *Toon
  volgen* staat het beeld ook dan stil, zolang er naast het beeld nog een hele periode in de 0,3 s past die de motor
  vasthoudt. Zonder *Toon volgen* loopt het vrij. Bij Nauwkeurig begint de lijst bij 50 ms: daar is niet elk monster er.
- **Volt per vakje** zet 0 V in het midden. Alle meters delen dezelfde schaal.
- **AC** haalt per meter het gemiddelde eraf, alleen in beeld.
- **auto** is het oude gedrag. De eerste tik op − of + begint bij wat er in beeld staat.
- **Hoogte** (branch `feat/scoop-hoogte`): te verslepen aan de bovenrand, van 70 beeldpunten tot 60% van het venster.
- Nog niet: een eigen schaal en hoogte per meter, en meetlijnen om een tijd of spanning af te lezen.

### 8.28 Nog uit te zoeken: soms ruisig (Mark, 17-12)

Na het testen met de warme kernen: "het klinkt nog wat ruisig soms". Na release 0.68.0 uitzoeken. Nog niet bekend is
bij welk schema, welke noot en welke patch. Te toetsen, nog geen oorzaak aangetoond:
- **luisteren via Remote Desktop** (Mark, 17-12): dat deed hij bij deze test. Op app, met de browser op zijn laptop,
  "lijkt het beter". De code van het geluid is daar gelijk; dit is dus de eerste verdachte, nog niet bewezen;
- terugvouwen van boventonen op 48 kHz (het blok van de VCO is hoekig): klinkt het schoner op 4×?
- onderbrekingen: noemt de statusregel er?
- de stapjes van de DAC, of de overgang tussen twee kernen bij het draaien.

## 9. Open voor Mark

- Stellen we "realtime spelen is geen doel" (simulatieplan §5.6) bij?
  **Ja (Mark 13-12):** "realtime is wel een doel, nu blijkt dat het best goed kan".
- Mag CC-SPICE stap 1 (meten) doen? Zonder dat getal is de rest een gok.
  **Ja (Mark 13-12), en gedaan:** het kan, zie §8.3.
- Bouwt CC-SPICE de afleiding in JavaScript (hun advies), en SIMSCH alles eromheen?
- Is audio uit de Studio het doel, of vooral het bespelen met leds en meters, met audio als extra?
  **Geluid is belangrijk (Mark 13-12)**, gezien de link met MusicBrain. Stap 4 (geluid uit de
  Studio) is daarmee de volgende.
- ADR-0019 aanvaarden, en de ongecommitte versie in de basismap laten vastleggen?
  **Aanvaard (Mark 17-12).**
