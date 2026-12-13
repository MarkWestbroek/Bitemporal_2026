# Circuit Studio of SPICE — voors en tegens (notitie, 2026-12-12)

Vraag van Mark (via sessie CODE-PR): heeft Circuit Studio voor ons voordelen boven SPICE, hoe
moeilijk is het na te bouwen, en hebben we realtime nodig? Hoort bij het plan
[Simulatie van software en hardware](<2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md>) §5.5.

## Kort

- **SPICE (ngspice) blijft de basis.** Het sluit aan op KiCad (`Sim.*`-velden), op de modellen van
  fabrikanten en op onze vertaler (`spice.js`, profiel Schakeling 1.25.0). Het is open en draait
  lokaal.
- **Circuit Studio is geen vervanger maar een aanvulling:** het laat een schakeling *horen en
  bespelen*, en kan waarden zoeken bij een doel (`fit`, `optimize`). Het is een eigen rekenmotor
  met een eigen netlijst-dialect, de bron is besloten, en licentie en voorwaarden zijn niet
  gepubliceerd.
- **Nabouwen: niet doen.** De kern is maanden werk, het product eromheen meer. Er bestaan open
  alternatieven als we ooit realtime willen.
- **Realtime is voor het scenario niet nodig.** "Bespelen" kan later, omdat de netlijst het
  contract is en de rekenmotor daarachter verwisselbaar blijft.

## 1. Voors en tegens

Bronnen: de documentatie van Circuit Studio voor agents (`circuit.synthcity.org/agents/`,
`/agents/netlist/reference.txt`, `llms.txt`, gelezen 12-12) en onze proef van 11-12 (VCF8-kern
stem 1, in `Omnium-musicbrain/simulatie/`). Wat Circuit Studio niet zegt, staat hier als "niet
gepubliceerd".

| Onderwerp | SPICE (ngspice) | Circuit Studio |
|---|---|---|
| **Nauwkeurigheid** | De referentie: variabele tijdstap, foutbewaking per stap, volledige onderdeelmodellen. | Eigen motor (`circuit-runtime`) op een vaste bemonstering (48 kHz, tot 96 kHz). De makers claimen zelf geen gelijkheid met SPICE of met de hardware ("sample-identical output is not promised"). Hoe de motor rekent is niet gepubliceerd. |
| **Onderdeelmodellen** | `.model` en `.subckt` van fabrikanten werken, met een compatibiliteitsstand voor PSpice- en LTspice-dialect. Versleutelde LTspice-modellen niet. | Eigen kaarten voor opamp (`A… OPAMP`) en OTA (`O… OTA`); D, Q, J, M met `.model`. Bibliotheken van fabrikanten uitdrukkelijk niet ("do not depend on … vendor libraries"); geen Laplace, `ddt()` of `VALUE=`. Gedragsbronnen (`B`) alleen met `sin`, `exp`, `tanh`. |
| **Analyses** | `.tran`, `.ac`, `.dc`, `.op`, `.noise`, parameterloop; meetwaarden op elk knooppunt. | Geen analysekaarten; analyses zijn MCP-tools: `simulate` (audio, spectrum, cutoff, helling, piek), `ac`, `analyse`, `sensitivity`. Meer dan SPICE: `fit` op een opname en `optimize` naar een streefcurve (met exacte gradiënten). |
| **Realtime** | Nee: rekent achteraf. Snelheid op onze schema's nog te meten (§3). | Ja: dat is het doel. Knoppen, één tot vier stemmen, toetsenbord in de app, export als plugin (WebCLAP, WASM). |
| **Openheid en licentie** | Open bron (BSD-achtig), sinds jaren onderhouden, ook als WASM beschikbaar. KiCad levert het mee (`ngspice.dll` staat al op Marks pc). | Besloten: "The local door lives in a private repository." Licentie, prijs, voorwaarden en privacyverklaring niet gepubliceerd; ook niet voor geëxporteerde plugins. |
| **Afhankelijkheid** | Geen: draait in de browser of lokaal, er gaat niets naar buiten. | Externe dienst zonder account. Grenzen: 10 s per simulatie, netlijst tot 256 KB, 100 iteraties, resultaten 24 uur als link. Elke aanroep stuurt de netlijst op. Een lokale versie bestaat, maar toegang is nog niet geregeld. |
| **Aansluiting op KiCad en `spice.js`** | Rechtstreeks: KiCad simuleert zelf met ngspice, de `Sim.*`-velden zijn daarvoor bedoeld, en de rondreis blijft heel. | Een tweede schrijver nodig: opamp als `OPAMP`-kaart in plaats van een deelschakeling, potmeter als twee weerstanden, knoppen als `;@knob`, geen `.tran`. Op 11-12 met de hand gedaan (`naarCir.mjs`); modellen uit KiCad komen niet mee. |

**Voor het scenario (MIDI → firmware → hardware → audio):**

- Allebei krijgen de stuurspanningen uit de firmware als PWL-bron en leveren audio terug. Dat
  werkte op 11-12 met Circuit Studio (PWL staat niet in hun documentatie, wel in de motor).
- SPICE levert daarnaast elk knooppunt als meetreeks, zonder grens aan duur of aantal meetpunten.
  Circuit Studio stopte in de proef bij veel meetpunten op 3 s.
- Terugkoppeling van hardware naar firmware (*samen stappen*, plan §5.3) vraagt een motor die we
  per tijdvak kunnen aansturen. Met ngspice lokaal kan dat (stoppen en hervatten); met een dienst
  per aanroep niet.
- Een simulatie die we in het register bewaren (plan *Simulaties bewaren*, Modeldeel met versie en
  hash) moet herhaalbaar zijn. Met ngspice pinnen we de versie; van een dienst weten we niet welke
  versie rekende.

## 2. Hoe moeilijk is Circuit Studio na te bouwen?

De documentatie zegt niet hoe de motor werkt. Uit wat hij kan (vaste bemonstering, exacte
gradiënten, "linearised step map", WASM-plugin) volgt dat het een eigen motor in de lijn van
de bekende realtime-technieken is (toestandsruimte uit de netlijst, niet-lineair deel per monster
opgelost). De moeilijkheid zit, van zwaar naar licht:

| Deel | Waarom moeilijk | Schatting |
|---|---|---|
| **Niet-lineair oplossen per monster** | Diodes, transistors en OTA's geven per monster een stelsel dat met Newton moet convergeren binnen een vaste tijd. Steile exponenten, verzadiging en klikkende opamps laten Newton ontsporen; daar zit het meeste ijkwerk (demping, startwaarden, begrenzing). | maanden |
| **Netlijst vereenvoudigen** | Uit een willekeurige netlijst de toestanden en het kleinste niet-lineaire stelsel afleiden; ideale opamps, lussen van condensatoren, zwevende knopen en lussen zonder vertraging zijn elk een eigen geval. | weken tot maanden |
| **Stabiliteit en klank** | Stijve schakelingen op een vaste stap, zelfoscillatie bij hoge resonantie, vouwvervorming (overbemonsteren). | weken, en nooit af |
| **Knoppen in realtime** | Een potmeter verandert de matrices; herberekenen zonder tikken in het geluid. | weken |
| **Gradiënten (`fit`, `optimize`)** | De motor moet afleidbaar zijn naar elke onderdeelwaarde. | weken, als het vanaf het begin zo is opgezet |
| **Product eromheen** | Editor, galerij, stemmen, plugin-export, MCP. | maanden |

Eerlijke inschatting: een motor die *onze* filterkern (opamps, OTA-cellen, RC) in realtime draait,
is enkele weken werk. Een motor die een *willekeurige* netlijst betrouwbaar draait, is waar de maker
zijn maanden in heeft zitten, en dat halen wij niet sneller. Er is open werk in dezelfde hoek
(LiveSPICE, ACME.jl, golfdigitale filters zoals RT-WDF en chowdsp_wdf; licenties nog na te kijken),
dus nabouwen vanaf nul is nergens voor nodig.

## 3. Hebben we realtime nodig?

Voor de simulatie van een scenario niet: het scenario ligt vooraf vast, en twee passen (eerst de
firmware, dan de hardware) rekenen achteraf. Het plan zegt het al: realtime spelen is geen doel.

"Een module simuleren en dan bespelen" is wel aantrekkelijk. De routes, van goedkoop naar duur:

1. **Rekenen, dan luisteren.** Het scenario levert een wav; een knop anders zetten is opnieuw
   rekenen. Komt vanzelf mee met ngspice in de browser (plan stap 7). Kost niets extra.
2. **Eén module naar Circuit Studio.** Een tweede schrijver in `spice.js` voor hun dialect; de
   gebruiker opent de schakeling daar en bespeelt hem. Kost dagen, maar maakt ons afhankelijk van
   een besloten dienst, en alleen voor modules waarvan alle onderdelen daar een model hebben.
3. **Een open realtime-motor inbouwen** (bv. LiveSPICE of een golfdigitaal model). Kost weken tot
   maanden, plus een tweede set onderdeelmodellen naast de SPICE-modellen.
4. **Zelf bouwen.** Zie §2: maanden.

Wat realtime extra kost, los van de motor: een tweede waarheid. Elk onderdeel heeft dan een
SPICE-model én een realtime-model, en die moeten tegen elkaar geijkt blijven. Daarom hoort SPICE de
referentie te blijven, ook als er later een realtime-motor bij komt.

Het kan later, zonder dat we nu iets dichtzetten, als we twee dingen vasthouden: de
SPICE-netlijst is het contract (model in, meetreeksen en audio uit), en de rekenmotor zit achter
één naad in het simulatieraamwerk (ngspice lokaal, een dienst, later een realtime-motor).

**Gemeten (12-12): één stem rekent in ngspice sneller dan realtime, ook in de browser.** Stem 1
van de VCF8-kern (69 regels netlijst: 47 weerstanden, 4 condensatoren, de SSI2140 als
gedragsmodel, twee opamps als eenpolig model), het ketenscenario van 11-12 (3 s, stuurspanningen
als PWL, zaagtand 110 Hz op ±5 V), op Marks pc, één kern:

| Grootste tijdstap | Native (ngspice 46, DLL van KiCad 10) | WASM in Chromium 147 (ngspice 45.2, Web Worker) |
|---|---|---|
| 1/48 000 s | 1,65 s = 0,55 × realtime | 1,96 s = 0,65 × realtime |
| 1/96 000 s | 3,12 s = 1,04 × | 3,67 s = 1,22 × |
| vrij (tot 1 ms, alleen foutbewaking) | 0,43 s = 0,14 × (bij ±2,5 V) | 0,58 s = 0,19 × |

Rekentijd voor 3 s audio; ongeveer 145 000 tijdstappen op 48 kHz. WASM is hier maar zo'n 20%
trager dan native (in Node 1,86 s, tussen de twee in). Het laden van de WASM-module kost eenmalig
0,27 s. Het pakket is `eecircuit-engine` 1.9.0 (MIT; ngspice zelf BSD-achtig). Met een zaagtand
van ±2,5 V, waarbij de uitgangstrap niet vastloopt, rekent native 1,37 s op 48 kHz.

Wat dit zegt en wat niet:

- Route 1 is voor één stem al bijna bespelen, ook in de browser: op 48 kHz blijft een derde van
  de tijd over. Rekenen in blokken met een korte vertraging is haalbaar; echt meespelen (enkele ms
  vertraging, nooit een hapering) belooft ngspice niet, want de rekentijd per stap ligt niet vast.
- De marge is klein. De chips zijn hier gedragsmodellen; met een transistormodel van de
  fabrikant voor de TL074 en echte schakelaars wordt het zwaarder en zakt het in de browser
  waarschijnlijk onder realtime.
- De hele VCF8-kern (387 onderdelen, acht stemmen) is niet gemeten: 22 chips hebben nog geen model
  (plan stap 4). Acht stemmen in één netlijst kosten minstens acht keer zoveel; apart gerekend en
  over kernen verdeeld (een Web Worker per stem) blijft het per stem bij dit getal.
- Het pakket rekent een netlijst in één keer door en geeft dan de uitkomst. Stoppen en hervatten
  per tijdvak (nodig voor *samen stappen* en voor rekenen in blokken) biedt het niet; daarvoor is
  een eigen bouw van ngspice als WASM nodig, of een netlijst per blok met begintoestand.

Scripts en netlijst: `Omnium-musicbrain/simulatie/ngspice/` (`meet_ngspice.py` voor native,
`node-run.mjs` en `browser-run.mjs` voor WASM).

## 4. Kan het voor onze schakelingen effectiever dan met SPICE?

Vraag van Mark (12-12): de MusicBrain-schakelingen zijn altijd audio en gebruiken steeds dezelfde
soorten onderdelen. Rekent SPICE de schakeling niet terug tot een simpelste vorm, en kan dat voor
ons wel?

### 4.1 Wat SPICE doet

1. **Vergelijkingen opstellen.** Per knoop geldt: de stromen tellen op tot nul. Elk onderdeel zet
   zijn bijdrage in één grote matrix (per onderdeel een vast "stempel"). De onbekenden zijn de
   spanningen op *alle* knopen.
2. **Tijd in stapjes.** Een condensator is een differentiaalvergelijking. Met een integratieregel
   (trapezium) wordt hij per tijdstap een weerstand plus een bron die van de vorige stap afhangt.
3. **Niet-lineair: Newton.** Een diode of een tanh wordt rond een schatting vervangen door een
   rechte lijn; oplossen, opnieuw schatten, tot het klopt. Dat zijn enkele matrixoplossingen per
   tijdstap, en bij elke ronde worden alle onderdeelmodellen opnieuw uitgerekend.
4. **Stapgrootte bewaken.** Bij snelle veranderingen neemt SPICE kleinere stappen.

SPICE vereenvoudigt dus niet: het lost bij elke stap het hele stelsel numeriek op, voor elke
netlijst op dezelfde manier. Dat is zijn kracht (alles kan, en het antwoord is betrouwbaar) en
zijn prijs. Alle knoopspanningen krijg je erbij omdat het de onbekenden zijn; ze niet willen weten
bespaart in SPICE niets. Bij de meting van §3 kostte een tijdstap ongeveer 11 µs voor zo'n vijftig
onbekenden.

### 4.2 Wat een realtime-motor anders doet

Marks vermoeden klopt: het is voor het grootste deel een deterministische, wiskundige
vereenvoudiging vooraf.

- **Vaste tijdstap, dus een vaste matrix.** Het lineaire deel (weerstanden, condensatoren, ideale
  opamps) wordt één keer opgelost, vóór het geluid begint.
- **Alleen het geheugen blijft over.** De schakeling wordt een toestandsmodel: zoveel toestanden
  als er condensatoren zijn, niet zoveel als er knopen zijn. Alle tussenknopen vallen algebraïsch
  weg; dat is precies "alleen de uitgang willen weten". Stem 1: 4 condensatoren tegenover ongeveer
  50 knopen.
- **Een volledig lineaire schakeling** klapt in tot één overdrachtsfunctie (een breuk van twee
  polynomen). Daar werkt het idee van polynomen die in elkaar schuiven letterlijk.
- **Niet-lineair blijft een klein stelsel:** één onbekende per niet-lineair element (in stem 1 vijf:
  vier OTA-cellen en de resonantieversterker), per monster op te lossen met een paar Newton-rondes
  of een tabel. Hier houdt het in elkaar schuiven op: een tanh in een terugkoppellus met
  condensatoren ertussen heeft geen gesloten formule, en polynomen in elkaar invullen laat de graad
  exploderen. (Voor lichte vervorming bestaat het wel: Volterra-reeksen.)

In de literatuur: knooppuntanalyse (MNA, waar SPICE op rust), de toestandsruimte- of DK-methode
(Yeh; Holters en Zölzer), golfdigitale filters (Fettweis; Werner), en voor filters met de hand
TPT/ZDF (Zavalishin, Simper, Pirkle).

### 4.3 MusicBrain doet dit al, met de hand

De filteremulaties in `MusicBrain/firmware/lib/mmb-dsp` zijn precies deze vereenvoudiging, per
filter door een mens gedaan:

| Emulatie | Wat het leert |
|---|---|
| `svf.h` (Simper) | TPT is de trapeziumregel van SPICE, met de lus één keer algebraïsch opgelost: "SPICE, vooraf uitgerekend". Een handvol vermenigvuldigingen per monster. |
| `korg35.h` (MS-20, Pirkle) | De lus algebraïsch opgelost, de tanh erbinnen. De kosten zitten in de niet-lineaire functies, niet in de matrix: 2 tanh per monster, 64 per frame is een kwart tot de helft van een Teensy. |
| `ladder.h` (Huovilainen) | Vier eenpolers met tanh. Vervorming vouwt terug (aliasing): 4× overbemonsteren en een begrenzer nodig. Een halve sample vertraging in de lus verstemt de resonantie. |
| `sid.h` | Gemengd: het digitale deel exact als toestandsmachine op gehele getallen, het analoge filter als tweepolig model met gepaste krommen. Dezelfde splitsing als hieronder. |
| `acid.h` | "Naar de schema-topologie, op het oor; geen component-voor-component simulatie": voor de klank volstaat vaak het karakter, niet elke weerstand. |

Twee lessen die SPICE niet leert: aliasing is een eigen probleem van rekenen op 48 kHz (SPICE
rekent tussen de monsters door), en de dure post is het aantal niet-lineaire functies per monster.

### 4.4 Onze onderdelen, per soort

Geteld in de KiCad-schema's van MusicBrain (`hardware/schematics`):

| Soort | Voorbeelden | Vereenvoudiging |
|---|---|---|
| Passief en opamp | R, C, TL074, potmeters | Lineair toestandsmodel; een ideale opamp haalt knopen weg. Vastlopen tegen de voeding als begrenzer op de uitgang. |
| Audiochips | SSI2140 (VCF), SSI2164 en THAT2181 (VCA) | Gedragsmodel met bekende vormen (tanh-cel, exponentiële stuurwet). Een VCA is een vermenigvuldiging zonder geheugen. |
| Van getal naar spanning en terug | AD5754, DAC128S085, ADR421; MCP3208, AD7606 | Geen analoge simulatie: een bron die per bericht verspringt, of een bemonsteraar (het chipmodel van plan §5.2). |
| Schakelaars | HC4051, ADG409, MT8816 (matrix 8×16), relais, schakelcontacten van jacks | Aan-weerstand of open. Niet per monster rekenen, maar de matrix opnieuw oplossen op het moment dat een stand verandert. |
| Logica en drempels | 74AHCT595, 74LVC-buffers, LM311, H11L1, 6N138 | Gebeurtenissen; een drempel met hysterese. |
| Voeding en bescherming | regelaars, ontkoppelcondensatoren, ferrieten, BAT54S-klemdiodes | Weglaten: ideale voedingslijnen; klemdiodes doen bij normaal gebruik niets. Dit is een groot deel van het aantal onderdelen. |
| Transistors | drumstemmen | Klein niet-lineair stelsel; het klassieke terrein van de DK-methode (gitaarpedalen). |

Nog twee dingen die opvallen: koppelcondensatoren (elco's) geven tijdconstanten van seconden naast
audio, wat SPICE traag maakt en in een toestandsmodel niets kost; en een oscillator (VCO) heeft een
harde sprong per periode, waar een handmodel met bandbegrenzing (polyBLEP) het wint van elke
algemene methode.

### 4.5 Wat het zou opleveren, en wat het kost

- **Snelheid (schatting, niet gemeten):** stem 1 wordt per monster een toestandsstap van 4 tot 6
  toestanden plus een stelsel van 5 onbekenden: honderd tot duizend keer sneller dan realtime op
  een pc, tegen twee keer met ngspice. Dan is bespelen geen vraag meer, ook niet met acht stemmen.
- **Waarom het voor ons haalbaarder is dan voor Circuit Studio:** wij kiezen de woordenschat. Zeven
  soorten onderdelen, chips als gedragsmodel met bekende vormen, geen willekeurige
  transistorschakelingen. De maanden van §2 zitten in "elke netlijst"; die eis hebben wij niet.
- **Een tweede opbrengst:** de afleiding kan een kern in de stijl van `mmb-dsp` opleveren
  (`Init`, `Prepare`, `Tick`; C++ of WASM). Dan komt de digitale tweeling van een hardwaremodule
  uit het schema, in plaats van met de hand.
- **ngspice blijft de scheidsrechter:** dezelfde netlijst en hetzelfde scenario door beide, en het
  verschil meten. Zonder die controle is een snelle motor een tweede waarheid (§3).
- **Eerlijk over de risico's:** hoge resonantie en zelfoscillatie vragen zorg (demping,
  overbemonsteren); drumstemmen met transistors zijn lastiger dan filters; elk chipmodel moet
  tegen de datasheet geijkt worden; en het is een eigen rekenmotor die onderhoud vraagt.

Een kleine proef die de vraag beantwoordt: stem 1 met de hand of met een klein script omzetten naar
een toestandsmodel met vijf niet-lineaire onbekenden, hetzelfde scenario rekenen, en uitkomst en
rekentijd naast ngspice leggen.

## 5. Proef: stem 1 als toestandsmodel (12-12)

De proef van §4.5 is gedaan. Een script (`afleiden.py`, ongeveer 300 regels Python zonder
bibliotheken; met de optimalisatie van 13-12 ruim 400) leest de ngspice-netlijst van stem 1, stelt de knooppuntvergelijkingen op, lost de
matrix één keer op voor een vaste stap, en schrijft een C++-kern met alleen de rijen die nodig
zijn. De niet-lineaire uitdrukkingen uit de netlijst (tanh, exp) en hun afgeleiden komen er
letterlijk in terecht.

**Wat eruit komt:** 34 knopen en 42 onbekenden worden 6 toestanden (vier filtercondensatoren, twee
opamp-polen) en een stelsel van 5 niet-lineaire onbekenden (vier OTA-cellen, de
resonantieversterker). Newton heeft gemiddeld 2,5 rondes per monster nodig en convergeerde altijd.

**Rekentijd** voor 3 s, hetzelfde scenario (zaagtand ±2,5 V), native, één kern:

| | Rekentijd | Tegenover realtime |
|---|---|---|
| ngspice, stap 1/48 000 s | 1,09 s | 0,36 × |
| toestandsmodel 48 kHz | 0,050 s | 60 keer sneller dan realtime |
| toestandsmodel 96 kHz (2× overbemonsterd) | 0,095 s | 32 keer |
| toestandsmodel 192 kHz (4×) | 0,180 s | 17 keer |

Dat is ruim twintig keer sneller dan ngspice op dezelfde stap, met een kern die rechttoe rechtaan
uit de netlijst komt.

**Geoptimaliseerd (13-12).** Het script kan de kern nu ook zuiniger schrijven (variant
`snel+voorspel`), zonder dat de uitkomst verandert (verschil met de eerste kern −300 dB, dus
afronding):

1. wat alleen van ingangen en toestanden afhangt één keer per monster (de exp van de stuurwet);
2. elke tanh één keer per Newton-ronde, de afgeleide uit dezelfde waarde;
3. alleen de termen die niet nul zijn;
4. een startwaarde voor Newton uit de vorige twee monsters (2,3 in plaats van 2,5 rondes).

| Kern, 48 kHz | Rekentijd voor 3 s | Tegenover realtime |
|---|---|---|
| eerste kern | 0,050 s | 60 keer sneller |
| geoptimaliseerd | 0,025 s | 120 keer |
| geoptimaliseerd, vast twee Newton-rondes | 0,021 s | 147 keer |
| geoptimaliseerd, vast één ronde | 0,011 s | 264 keer |

Op 96 kHz is de geoptimaliseerde kern 66 keer sneller dan realtime, op 192 kHz 35 keer.

- **De winst is een factor twee, niet tien.** De eerdere schatting (drie tot tien keer) was te
  ruim: de compiler deed een deel al, en wat overblijft zijn vijf tanh en een stelsel van vijf per
  ronde. Een snellere tanh (Padé) en een ruimere tolerantie gaven samen nog 15%.
- **Een vast aantal rondes maakt de rekentijd per monster voorspelbaar** (nodig voor echt meespelen).
  Twee rondes: verschil −146 dB in het rustige deel en −107 dB bij hoge resonantie; bij
  zelfoscillatie 0,6% lager en 0,05 V zachter. Eén ronde: −54 en −36 dB, hoorbaar anders.
- **Honderden keren realtime per stem** vraagt iets anders: acht stemmen tegelijk in één
  vectorbewerking (zelfde matrices, vast aantal rondes) en enkele precisie. Niet gedaan.

**Uitkomst naast ngspice.** Referentie: ngspice met een stap van 1/384 000 s.

- *Eerste 1,5 s (filter volgt de zaagtand):* het verschil met de referentie is −46 dB op 48 kHz,
  −64 tot −75 dB op 96 kHz en −76 tot −83 dB op 192 kHz. ngspice zelf zit op een stap van 1/48 000 s
  op −65 tot −74 dB.
- *Vanaf 2 s zingt het filter zelf* (de resonantie loopt op tot VQ = 2,47 V). Daar is de fase
  willekeurig: ook ngspice op twee stapgroottes verschilt dan 0 dB van zichzelf. Niveau en
  toonhoogte kloppen wel:

  | Venster 2,25–2,5 s | Niveau | Toon |
  |---|---|---|
  | ngspice referentie | 3,61 V | 2968 Hz |
  | ngspice, stap 1/48 000 s | 3,59 V | 2927 Hz |
  | toestandsmodel 48 kHz | 3,61 V | 2927 Hz |
  | toestandsmodel 192 kHz | 3,59 V | 2968 Hz |

  Op 48 kHz zit de toon 1 tot 4% te laag, bij ngspice op dezelfde stap precies even veel: dat is de
  trapeziumregel, niet de vereenvoudiging. Het niveau scheelt hooguit 0,02 V.

**Wat tegenviel, en wat het leert:**

1. **De opamp met een tanh in de lus werkt niet.** Een eenpolige opamp (pool op MHz) met het
   trapezium blijft rinkelen; en een tanh binnen een lus met een versterking van 2·10⁵ laat Newton
   heen en weer klappen tussen de twee verzadigingen. Oplossing in de proef: de opamp lineair, zijn
   pool met achterwaarts Euler, en het vastlopen als harde klem op de uitgang. Dat is de regel
   "eerst lineair oplossen, dan begrenzen" die ook de MusicBrain-filters volgen.
2. **Vastlopen binnen de schakeling is daarmee niet gemodelleerd.** Met een zaagtand van ±5 V loopt
   de uitgangstrap tegen de voeding; dat geval is niet vergeleken.
3. **Zelfoscillatie is de gevoeligste toets** (tip van de MusicBrain-sessie MODULES): vergelijk
   daar niveau en toon, niet de golfvorm.
4. **Voor een Teensy is dit nog te duur:** 5 cellen met 2,5 rondes en 4× overbemonsteren zijn
   tientallen tanh en exp per monster; daar horen een rationale benadering of een tabel met
   interpolatie bij. Voor de simulatie op een pc of in de browser speelt dat niet.

**Vervolg 13-12: vastlopen en schakelaars.**

- *Zaagtand ±5 V (de uitgangstrap loopt vast).* Nu vergeleken: het verschil met ngspice is gelijk
  aan dat bij ±2,5 V (−48 dB op 48 kHz, −82 dB op 192 kHz in de eerste seconde), en bij
  zelfoscillatie kloppen niveau en toon (4,39 V en 2896 Hz tegen 4,40 V en 2891 Hz, op 192 kHz). De
  uitgang zit 0,2% van de tijd tegen de voeding; de harde klem op de uitgang volstaat daarvoor.
  Vastlopen midden in een lus komt in deze schakeling niet voor en is dus nog steeds niet beproefd.
- *Schakelaars.* Het script kent nu de schakelaar uit SPICE (`S`, met `.model … SW`): een weerstand
  die aan of uit staat, gestuurd door een ingang. Per stand van de schakelaars schrijft het een
  eigen stel matrices (hooguit zes schakelaars, dus 64 standen); de kern kiest per monster de
  stand, en de toestanden lopen door over een wissel heen. Toets: de multiplexer van stem 1 wisselt
  op 0,6 s van de vierpolige uitgang naar de eenpolige en op 1,2 s terug.
  - Rekentijd: 109 keer realtime op 48 kHz (zonder schakelaars 120).
  - Buiten de wissels: −71 tot −84 dB tegenover ngspice (192 kHz). In de eenpolige stand zit 99% van
    de fout bij de flank van de zaagtand (10 µs, korter dan een monster): dat is de bemonsterde
    ingang, niet de schakelaar.
  - Rond een wissel zit de afwijking (−32 dB over 4 ms) in precies één monster: dat waarin de
    uitgang springt (hier 3,6 V). Het model is dan al om, ngspice zit halverwege de sprong
    (−0,76 V tegen −1,85 V). De monsters ervoor zijn gelijk; die erna schelen ongeveer 1 mV, en dat
    sterft uit. Het is dus geen fout van de schakelaarregel maar het bemonsteren van een sprong,
    net als bij de flank van de zaagtand. Er rinkelt niets na: de mux zit achter het filter, dus
    de condensatoren springen niet mee. Een schakelaar die wél een condensatorspanning laat
    springen is niet beproefd; daar kan een stap achterwaarts Euler na de wissel nodig zijn.
  - Een multiplexer met acht standen past zo (drie stuurlijnen of acht schakelaars waarvan er één
    aan staat); de matrix van 8 × 16 uit de Matrix-kaart niet: daar moet de kern bij een wissel
    opnieuw oplossen in plaats van uit een tabel kiezen.

**Vervolg 13-12: een tweede module, met een transistor.** De basdrum van de Roland CR-78 (een
twin-T-netwerk rond één NPN-transistor, met een diode in de trigger; netlijst `cr78_bd.cir` uit
MusicBrain, `spinoffs/drum-cr78`). Zestien knopen, zes toestanden, vier niet-lineaire stromen uit
drie junctiespanningen.

- *Nieuw in het script.* Diode (`D`) en transistor (`Q`, NPN) worden uitgeschreven als
  exponentiële bronnen (Shockley; Ebers-Moll). Niet meegenomen: het Early-effect, de
  junctiecapaciteiten en doorslag.
- *Een andere Newton.* De oplosser van stem 1 (in de stromen) ontspoort op exponenten. De variant
  `spanning` lost op in de junctiespanningen en begrenst de stap zoals SPICE doet (`pnjlim`).
  Daarmee: geen enkel monster niet geconvergeerd.
- *Fabrieksstand (VR58 = 250 Ω, de drum sterft uit).* Verschil met ngspice: −52 dB op 48 kHz,
  −68 dB op 96 kHz, −74 dB op 192 kHz. Toon 62,96 Hz en uitsterven na 124 ms in beide. Het
  resterende verschil op 48 kHz komt van de triggerflank (20 µs, korter dan een monster).
- *Zelfoscillatie (VR58 = 100 Ω en 1 Ω: de transistor loopt vast en spert).* De eindtoestand is
  gelijk aan ngspice: 66,71 Hz en 0,519 V effectief bij 100 Ω, 67,30 Hz bij 1 Ω, met dezelfde
  toppen. Het begin verschilt: ngspice start in het werkpunt en groeit na de trigger, het model
  slingert in en oscilleert dan al. Het model heeft dus een werkpuntberekening nodig.
- *Rekentijd op 48 kHz:* ongeveer 250 keer realtime in de fabrieksstand (gemiddeld 1,8 rondes),
  150 keer bij zelfoscillatie (3,4 rondes). ngspice op dezelfde stap: 6,7 keer realtime.
- *Vast aantal rondes (fabrieksstand):* drie rondes geven −101 dB tegenover vrij, twee −38 dB.
- *Wat de vereenvoudiging kost.* ngspice met het volledige transistormodel uit de netlijst (Early,
  capaciteiten) tegenover het kale model: −30 dB in de tijd, toon 63,12 tegen 62,96 Hz (0,25%).
  Dat is groter dan de fout van de methode; het Early-effect is als uitdrukking toe te voegen.
- *Gevonden in de bron:* in `cr78_bd.cir` heten de trimmers `VR57` en `VR58`. SPICE leest een naam
  met een V als spanningsbron (5000 V en 250 V). In de proef heten ze `RVR57` en `RVR58`.

Niet beproefd: twee transistors die elkaar omklappen (de multivibrator), PNP, en een ruisbron.

**Vervolg 13-12: de kern als WASM in de browser** (stap 1 van het plan
[Live simulatie](<2026-12-13 Live simulatie van een schakeling — bespelen in realtime (plan).md>)).
De kern van stem 1, met clang naar kale WASM (7 kB, zonder C-bibliotheek), in Chromium 147 zonder
venster op dezelfde pc. Uitvoer per blok van 128 monsters op 48 kHz; bij 4× overbemonsteren rekent
de kern op 192 kHz en brengt een filter van 64 punten het terug.

| Variant | Keer realtime (Web Worker) | Rekentijd per blok: mediaan / 99% / grootste | Deel van het blok |
|---|---|---|---|
| 1×, tanh in de kern | 93 | 25 / 50 / 310 µs | 1% |
| 1×, tanh uit JavaScript | 60 | 40 / 100 / 550 µs | 1,5% |
| 4×, tanh in de kern | 27 | 95 / 175 / 480 µs | 3,6% |
| 4×, tanh uit JavaScript | 18 | 140 / 255 / 695 µs | 5% |

Een blok duurt 2667 µs. Native was het 120 (1×) en 35 (4×, zonder filter) keer realtime.

- *Gelijk aan de native kern:* −148 dB met de tanh van JavaScript; −101 dB met de eigen tanh
  (een Padé-benadering, dezelfde als in §5).
- *In een AudioWorklet* draaiden alle varianten zes seconden mee met de klok (2250 blokken,
  audiotijd gelijk aan kloktijd), zonder niet-geconvergeerde monsters. In zeven van de acht runs
  geen overgeslagen blok, in één run één; de oorzaak is niet uitgezocht.
- *De tanh telt zwaar:* een aanroep van WASM naar `Math.tanh` kost meer dan de benadering in de
  kern. De exponent wordt één keer per monster gerekend en maakt weinig uit.
- *Niet gemeten:* de rekentijd per blok binnen de AudioWorklet zelf (daar is alleen een klok per
  milliseconde); een echte geluidskaart en haar vertraging (Chromium zonder venster heeft er geen);
  een pagina die tegelijk tekent; een laptop, tablet of telefoon; de variant met vast twee rondes
  (alleen op snelheid, niet op uitkomst).

Voor één stem is er dus ruim marge, ook met 4× overbemonsteren.

*Luisterpagina.* `toestandsmodel/worklet/luister.html` (starten met `node luister.mjs`, dan
`http://127.0.0.1:5188/`): dezelfde kern naar de echte geluidsuitgang, met een bron (zaagtand,
blok, ruis), schuiven voor afsnijfrequentie en resonantie en de keuze 1× of 4×. De stuurspanningen
lopen per monster glad naar de ingestelde waarde. De pagina toont de belasting van de audiodraad
als de browser die meldt. Zonder venster gecontroleerd (start, signaal, wisselen); op een echte
geluidskaart nog niet beluisterd.

**Vervolg 13-12: de multivibrator** (twee transistors die elkaar omklappen, twee leds, een
doorslagdiode over elke basis; de netlijst zoals de Studio hem schrijft, Schakeling 1.31.0).

| | Periode | Collector hoog | Collector min / max | Basis min / max |
|---|---|---|---|---|
| ngspice (referentie) | 556,2 ms | 268,9 ms | 0,031 / 7,672 V | −6,337 / 0,932 V |
| toestandsmodel 48 kHz | 555,9 ms | 270,3 ms | 0,030 / 7,673 V | −6,306 / 0,926 V |
| toestandsmodel 192 kHz | 557,0 ms | 269,0 ms | 0,031 / 7,673 V | −6,328 / 0,932 V |

- *Rekentijd op 48 kHz:* ongeveer 70 keer realtime; ngspice op dezelfde stap 0,75 keer.
- *De omklap zelf convergeert niet.* Rond elke flank blijft Newton ongeveer 60 monsters (1,3 ms)
  hangen: de oude oplossing verdwijnt daar en de nieuwe ligt ver weg. De kern neemt dan de beste
  tussenstand (restfout hooguit 0,09 V) en komt vanzelf op de nieuwe tak uit. Dat volstaat voor
  een knipperlicht; de flank zelf is niet betrouwbaar. De rekentijd per monster is daar 40 rondes
  in plaats van 2,6.
- *Wat niet hielp:* de stap halveren als de fout groeit (werkt de begrenzing van SPICE tegen),
  opnieuw beginnen vanaf nul, en beginpunten met één junctie dicht. Alle komen in hetzelfde dal uit.
- *Nieuw in het script:* doorslag van de diode (`bv`, `ibv`), `.options rshunt`, begrenzing van
  de stap ook aan de doorslagkant, en de beste tussenstand bij mislukken.
- *Een fout die dit opleverde:* de convergentietoets zag afronding aan voor begrenzing en stopte
  dan nooit. Hersteld; de basdrum en stem 1 rekenen hetzelfde als daarvoor.
- *Niet vergeleken:* het begin (ngspice start in het werkpunt), de ledstromen, de vorm van de flank.

**Conclusie van de proef:** voor deze soort schakeling (opamps, OTA-cellen, RC) is de
vereenvoudiging een klein, deterministisch programma, en de uitkomst is zo goed als ngspice op
dezelfde stap. De moeite zit niet in de afleiding maar in de onderdeelmodellen en in de regels per
soort onderdeel (zoals die voor de opamp hierboven).

Scripts: `Omnium-musicbrain/simulatie/toestandsmodel/` (`afleiden.py`, `vergelijk.py`, `toon.py`).

**Vervolg 13-12: de afleiding in JavaScript** (stap 3 van het plan Live simulatie). `afleiden.py`
is overgezet naar een module in de Studio zonder afhankelijkheden:
`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/` (zie de README daar). Ze
leest de netlijst, geeft de tussenvorm als JSON en schrijft daaruit de kern als JavaScript-tekst,
die de browser zelf compileert. `afleiden.py` schrijft nu dezelfde JSON (uitvoernaam op `.json`).

| Netlijst | Tussenvorm gelijk | Verschil met de C++-kern | JavaScript / C++ |
|---|---|---|---|
| Stem 1 | ja | 6·10⁻¹⁰ V op 9,1 V | 72× / 121× realtime |
| Stem 1 met schakelaars | ja | 2·10⁻⁹ V | 66× / 109× |
| Basdrum CR-78 | ja | 4·10⁻¹⁴ V op 0,11 V | 155× / 223× |
| Multivibrator | ja | loopt uiteen na de eerste omklap | 42× / 73× |

- **Gegenereerd JavaScript is 1,4 tot 1,7 keer trager dan de C++-kern**, binnen de schatting
  (1,5 tot 3). In een Worker kost een blok van stem 1 50 µs van de 2667 µs; als WASM was dat 25 µs.
- **De kern draait in een AudioWorklet** (Chromium zonder venster), geladen als module uit een
  blob-URL en met `new Function` binnen de worklet.
- **Nieuw tegenover de proef:** subcircuits worden uitgeschreven (de ideale opamp van de Studio),
  `SIN` als bron, PNP, meer uitgangen tegelijk, en een fout die het onderdeel noemt dat niet past.
- **Bij de multivibrator** maakt de laatste decimaal uit zodra een omklap niet convergeert: de
  JavaScript- en de C++-kern kiezen dan een andere tussenstand en de flanken schuiven tot enkele
  milliseconden. Periode (557,2 ms; ngspice 556,2) en niveaus blijven kloppen.
- **Alle achttien voorbeeldschakelingen** van het profiel zijn af te leiden en rekenen 0,1 s
  zonder te ontsporen. Onderdelen die `naarSpice` overslaat (buizen, de 555, de ATtiny) doen
  daarin niet mee, en de uitkomsten zijn niet met ngspice vergeleken.

**Vervolg 13-12: het werkpunt.** De kern kan nu beginnen zoals ngspice: in het werkpunt (dezelfde
vergelijkingen met de condensatoren open, Newton in rust, zo nodig met de bronnen in stappen
opgevoerd). Tegenover ngspice:

| Schakeling | Werkpunt: verschil | Daarna, tegenover ngspice |
|---|---|---|
| Versterkertrap (één transistor) | 0,07 mV op 5,5 V | binnen 4 mV op een zwaai van 2,5 V, vanaf het eerste monster |
| Basdrum CR-78 | 4 µV op 6,9 V | binnen 2 mV; ook de zelfoscillatie begint nu gelijk |
| Multivibrator | 1 µV | begint 25 ms eerder te knipperen (52 tegen 77 ms), daarna gelijk op |

De multivibrator staat in zijn werkpunt in een labiel evenwicht; wanneer hij daaruit wegloopt
hangt aan afronding, in beide motoren. Het werkpunt wordt gevonden voor alle achttien
voorbeeldschakelingen en voor stem 1. Onderweg bleek de thermische spanning 0,05% te laag
(300 K in plaats van de 300,15 K van ngspice); dat is hersteld, ook in `afleiden.py`.

**Vervolg 13-12: live naast ngspice in de Studio.** Bij *Rekenen: Live* staat een knop *Vergelijk
met ngspice*. Die rekent de live run tot dat moment na met ngspice, met dezelfde netlijsten en
bedieningen (`simulatie/narekenen.js`), en zet de lijn van ngspice gestippeld in de metergrafiek,
met per meter het grootste en het gemiddelde verschil. Gemeten in de Studio (E2E, het
knipperlicht met een schakelaar): tot de schakelaar dichtgaat liggen de twee 5 µV uit elkaar;
daarna knipperen beide met dezelfde zwaai (7,0 V), maar de flanken vallen niet gelijk, zodat het
grootste verschil zo groot is als de zwaai zelf. Narekenen van 3 s kostte ruim 4 s.

**Vervolg 13-12: de bibliotheekmodellen live.** Stem 1 langs de route van de Studio (KiCad-blad,
`naarSpice`, het gedragsmodel van de SSI2140 uit de bibliotheek, de 4051 uit `chipmodellen.js`)
werd geweigerd: die modellen gebruiken spanningsbronnen met een formule, klemmen (`min`, `max`),
de stroom door een bron en `.param`. De afleiding kent die nu. Een B met `V=` is een tak waarvan
de waarde een niet-lineaire onbekende is, naast de stromen; `I(Vx)` is een rij uit de takstromen.
Wat alleen van ingangen afhangt (de frequentiestroom, de adreslogica van de multiplexer) rekent
de kern vooraf uit, buiten Newton om: van de 31 bronnen blijven er 17 in het stelsel.

Tegenover ngspice, op 48 kHz: 0,7 tot 4,1 mV verschil op een piek van 0,7 tot 1,0 V, in vijf
instellingen (zonder en met resonantie, zelfoscillatie, een andere afsnijfrequentie en filterstand,
en 5 V op de ingang tegen de klem). Newton convergeert overal in hooguit drie rondes: de vrees dat
een klem in een lus hem zou laten klappen kwam niet uit. Rekentijd 6 tot 7 keer realtime in Node.

**Vervolg 13-12: stem 1 sneller.** Van 7 naar 30 keer realtime (Node, 48 kHz), met dezelfde
uitkomst tegenover ngspice. Het oplossen van het stelsel per Newton-ronde woog het zwaarst. Drie
dingen: het vegen slaat nullen over (7 → 11 keer); de onbekenden staan in een volgorde die weinig
nullen vult; en bronnen die lineair zijn met een factor die per monster vastligt (de acht
schakelaars van de 4051) gaan uit Newton: de kern lost ze samen op als een lineair stelsel dat
alleen bij een andere stand opnieuw berekend wordt (11 → 30 keer). Newton hield 9 van de 17
onbekenden over. De oudere netlijsten rekenen onveranderd.

**Vervolg 13-12: overbemonsteren.** De kern kan intern op een veelvoud van 48 kHz rekenen en
filtert dan terug (optie `overbemonster`; in de Studio de keuze *Fijner* bij Live). Gemeten op de
zelfoscillatie van stem 1 uit de Studio, tegenover ngspice: bij 4695 Hz zit 1× er 72 cent onder,
4× nog 4 cent, 8× 1 cent; tot 1200 Hz maakt het niets uit. Dat is het terugslaan dat in de proef
van 12-12 al bleek, nu met getallen in cent. Een vervormer van 5 kHz geeft op 1× een terugvouwende
boventoon op 13 kHz; op 4× is die ruim twintig keer zwakker. Stem 1 op 4× kost in Chromium 330 µs
per blok van 2667 µs (mediaan; p99 600 µs): het past, dankzij de versnelling hierboven.

**Vervolg 13-12: de schakelmatrix, en een fout in de drempel.** Meer dan zes schakelaars gaf een
tabel van te veel standen. Nu wordt elke schakelaar dan een lineaire bron (stroom = spanning ×
geleiding, de geleiding uit de stuuringang), en lost de kern ze samen op. Het lineaire deel is
daarvoor herschreven: de kern rekent de lineaire bronnen niet meer één voor één uit, maar vouwt
ze in de matrices voor de uitgangen en de toestanden. Een matrix van 4×4 geeft precies het
verwachte mengsel; 8×16 (128 schakelaars, de maat van de Matrix) rekent 17 keer realtime. Een
kruispunt omzetten kost bij 128 schakelaars 1 tot 5 ms: dat is langer dan een audioblok en zou
een tik geven.

Onderweg bleek dat de afleiding kleine koppelingen wegliet tegen één drempel voor de hele
schakeling. Naast een stroombron op een knoop van een gigaohm (de open uitgang van de 4051) viel
zo de kleine versterking van een spanningsbron weg. De drempel geldt nu per bron. Stem 1 volgt
ngspice daarmee binnen 0,1 tot 1,0 mV (was 0,7 tot 4,1 mV), en de zelfoscillatie staat op lage
tonen precies gelijk (was 2 cent te hoog). De oudere netlijsten rekenen onveranderd.

## 6. Zelfoscillatie van de MS-20 in Circuit Studio (12-12)

Vraag van Mark: zingt de MS-20 van Circuit Studio ook te laag? Gemeten op hun galerijschakeling
*MS-20-style VCF* (de OTA-versie), resonantie op het maximum, een tik als start. Referentie:
dezelfde schakeling als ngspice-export van Circuit Studio, lokaal in ngspice op een stap van
1/1 536 000 s.

| Biasstroom (ingestelde cutoff) | ngspice, fijne stap | Circuit Studio 96 kHz | Circuit Studio 48 kHz |
|---|---|---|---|
| 33 µA (993 Hz) | 926,6 Hz | 926,2 Hz | 925,4 Hz (−0,1%) |
| 100 µA (3010 Hz) | 2783,6 Hz | 2774,9 Hz (−0,3%) | 2753,7 Hz (−1,1%) |
| 200 µA (6020 Hz) | 5497,7 Hz | 5437,2 Hz (−1,1%) | 5284,7 Hz (−3,9%) |

- **Ja, een beetje, en alleen in de hoogte.** De afwijking volgt precies de frequentieverbuiging van
  de trapeziumregel; ngspice op dezelfde stap geeft vrijwel dezelfde getallen (2755 en 5323 Hz op
  1/48 000 s). Circuit Studio corrigeert dus niet en overbemonstert op 48 kHz niet.
- **Het niveau klopt:** 0,71 V effectief in beide, bij alle drie de instellingen.
- **De schakeling zelf zingt 7 tot 9% onder de ingestelde cutoff**, ook in ngspice. Dat is een
  eigenschap van het schema (de diodebegrenzing en de verzadigende OTA's), geen rekenfout.
- De kwint te laag van de MusicBrain-emulatie (689 Hz bij 1 kHz) komt hier dus niet vandaan.

Script en netlijst: `Omnium-musicbrain/simulatie/ms20-circuit-studio/`.

## Aanbeveling

Vastgelegd in ADR-0018 (de netlijst als contract, ngspice als referentie; aanvaard door Mark op 13-12)
en ADR-0019 (het toestandsmodel; voorgesteld), in `docs/architectuur/adr/`.

1. **Door met SPICE** zoals het plan zegt: stap 4 (chipmodellen op de grens) en stap 7 (ngspice
   lokaal in de browser). ngspice is de referentie voor elke bewaarde simulatie.
2. **Verder meten.** Stem 1 rekent op 48 kHz sneller dan realtime, native (0,55 ×) en als WASM in
   de browser (0,65 ×) (§3). Nog te meten: de hele VCF8-kern zodra de chipmodellen er zijn.
3. **Circuit Studio niet nabouwen en er niet op bouwen.** Wel houden als hulpmiddel bij het
   ontwerpen: luisteren, en waarden zoeken met `fit` en `optimize`. Een schrijver voor hun dialect
   pas maken als Mark een module echt wil bespelen (route 2).
4. **De maker vragen** naar licentie, voorwaarden en de lokale versie. Zonder dat antwoord is het
   geen onderdeel van het product, alleen een optie die de gebruiker zelf aanzet (plan §5.5).
5. **Realtime in Omnium uitstellen** tot de keten (plan stap 6) werkt en de meting van punt 2 er is.
6. **Het toestandsmodel als tweede rekenmotor overwegen** (§4, §5, ADR-0019): voor onze onderdelen
   haalbaar en in de proef 60 tot 120 keer sneller dan realtime. Volgende stap als Mark dit wil: de regels per soort
   onderdeel (schakelaar, DAC, VCA) en een tweede module als toets.

## Open punten

- Snelheid van ngspice op de hele VCF8-kern (punt 2).
- Of ngspice als WASM per tijdvak kan stoppen en hervatten (het gemeten pakket kan dat niet).
- De uitkomst van ngspice is niet naast die van Circuit Studio gelegd (zelfde scenario, andere
  opamp-benadering); alleen de rekentijd is gemeten.
- Licentie en lokale versie van Circuit Studio (punt 4).
- De licenties van LiveSPICE, ACME.jl, RT-WDF en chowdsp_wdf zijn niet nagekeken.
- Meten aan echte apparaten (Mark, 2027): de MS-20, de Korg Prologue (soortgelijk filter) en de
  SID's, als ijkpunt voor de emulaties en de modellen; tot dan is ngspice op een kloonschema de
  enige referentie.
- De VCF8-proef in Circuit Studio is niet tegen ngspice of de datasheet geijkt (Q ≈ 60 bij
  VQ ≈ 2 V lijkt te hoog); met ngspice als tweede motor kan dat wel.
