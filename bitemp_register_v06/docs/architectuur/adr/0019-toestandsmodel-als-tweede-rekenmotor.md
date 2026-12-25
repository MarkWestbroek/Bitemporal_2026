# ADR-0019: Een toestandsmodel, afgeleid uit de netlijst, als tweede rekenmotor naast ngspice

- **Status**: Aanvaard
- **Datum**: 2026-12-13
- **Besloten door**: Mark, op 17-12-2026. Op 13-12 gaf hij al aan dat het werk aan het toestandsmodel
  door mocht gaan. Vraag en richting van Mark (12-12: "in hoeverre zou je deze
  onderdelen toch effectiever kunnen simuleren dan met SPICE?"); uitwerking en proef door Claude.

## Context

De schakelingen van MusicBrain zijn altijd audio en gebruiken een klein aantal soorten onderdelen:
passief en opamp, audiochips (VCF, VCA), omzetters tussen getal en spanning, schakelaars, logica en
drempels, voeding en bescherming, en af en toe transistors (notitie §4.4).

SPICE vereenvoudigt niet: het lost bij elke tijdstap het hele stelsel numeriek op, voor elke
netlijst op dezelfde manier. Een realtime-motor doet vooraf een deterministische vereenvoudiging:
op een vaste stap is het lineaire deel één keer op te lossen, en per monster blijft een klein
niet-lineair stelsel over. De filteremulaties in `MusicBrain/firmware/lib/mmb-dsp` doen dat al,
per filter met de hand.

De proef van 12-12 (stem 1 van de VCF8-kern, script `afleiden.py`, ongeveer 400 regels Python zonder
bibliotheken, uitvoer een C++-kern):

- 42 onbekenden in de netlijst worden 6 toestanden en 5 niet-lineaire onbekenden.
- Rekentijd op 48 kHz: 60 keer sneller dan realtime, na optimalisatie 120 keer; ngspice op dezelfde
  stap 2,8 keer.
- Verschil met ngspice op een fijne stap: −46 dB op 48 kHz, rond −80 dB op 192 kHz. Bij
  zelfoscillatie zijn niveau en toon gelijk aan ngspice op dezelfde stap.
- Een opamp met een tanh in de lus werkt niet: Newton klapt heen en weer tussen de twee
  verzadigingen.

## Overwogen opties

1. **Alleen ngspice.** Eén waarheid, geen eigen rekenmotor; één stem haalt realtime net, bespelen
   en meerdere stemmen niet.
2. **Een toestandsmodel uit dezelfde netlijst, voor onze soorten onderdelen** (gekozen).
3. **Een algemene realtime-motor** (elke netlijst, zoals Circuit Studio of LiveSPICE). Afgewezen in
   ADR-0018: de maanden zitten in "elke netlijst", en die eis hebben wij niet.
4. **Per module een handgeschreven emulatie**, zoals `mmb-dsp`. Het goedkoopst in rekentijd, maar
   het model en het schema lopen dan los van elkaar.

## Besluit

Optie 2, aanvaard door Mark op 17-12-2026:

- **Dezelfde netlijst, een tweede uitvoering.** Het toestandsmodel wordt afgeleid uit de
  SPICE-netlijst van ADR-0018: knooppuntanalyse, trapeziumregel op een vaste stap, de matrix één
  keer oplossen, alleen de rijen bewaren die nodig zijn (toestanden, stuurspanningen, uitgang).
- **ngspice is de scheidsrechter.** Elke afgeleide kern wordt op hetzelfde scenario naast ngspice
  gelegd; zelfoscillatie (niveau en toon) is de gevoeligste toets.
- **Een vaste woordenschat, met een regel per soort onderdeel.** Wat de proef opleverde:
  - *opamp*: lineair, zijn pool met achterwaarts Euler (het trapezium dempt een stijve toestand
    niet), het vastlopen als begrenzing buiten de lus;
  - *OTA-cel en VCA*: de uitdrukking uit het gedragsmodel (tanh, exp), met de afgeleide symbolisch;
  - wat alleen van ingangen en toestanden afhangt (de exponentiële stuurwet) één keer per monster.
  - *schakelaar* (13-12): een weerstand die aan of uit staat; per stand een stel matrices, de
    toestanden lopen door over de wissel. Voor veel schakelaars (de matrix van 8 × 16) moet de kern
    bij een wissel opnieuw oplossen; dat is nog niet gemaakt.
  - *diode en transistor* (13-12): exponentiële bronnen (Shockley; Ebers-Moll), opgelost in de
    junctiespanningen met de stapbegrenzing van SPICE. Zonder Early-effect en capaciteiten.

  Dit is de woordenschat zoals het besluit haar op 13-12 beschreef. Ze is sindsdien gegroeid
  (gedragsbronnen met `min`/`max` en drempels, digitale chips, spoelen en transformatoren, buizen);
  de actuele lijst staat in de README van het toestandsmodel (§Woordenschat), niet hier.
- **Uitvoer in de vorm van `mmb-dsp`** (`Init`, `Prepare`, `Tick`; C++ of WASM), zodat de digitale
  tweeling van een hardwaremodule uit het schema kan komen.

## Gevolgen

- Een tweede waarheid: elk onderdeel heeft een SPICE-model en een regel in het toestandsmodel, en
  die moeten tegen elkaar geijkt blijven. Daarom de scheidsrechter.
- Op 48 kHz zit de toon bij hoge frequenties te laag (frequentieverbuiging: 1% bij 3 kHz, 4% bij
  6 kHz) en vervorming vouwt terug; overbemonsteren kost evenredig rekentijd (4× geeft 35 keer
  realtime in de proef).
- Vastlopen binnen een schakeling (een opamp tegen de voeding, midden in een lus) is met de
  opamp-regel niet gemodelleerd. Vastlopen van de uitgangstrap wel: bij ±5 V gelijk aan ngspice.
- Een sprong (de flank van een zaagtand, de wissel van een schakelaar) valt op een heel monster:
  in dat ene monster wijkt het model af van ngspice, daarvoor en daarna niet. Een schakelaar die een
  condensatorspanning laat springen is niet beproefd.
- Voor een microcontroller is de kern nog te duur (tientallen tanh per monster); voor een pc of de
  browser niet. Een vast aantal Newton-rondes maakt de rekentijd per monster voorspelbaar: twee
  rondes kosten in de proef 0,6% toonhoogte en 0,05 V niveau bij zelfoscillatie.
- Twee modules zijn beproefd: stem 1 van de VCF8 (ook met schakelaars) en de basdrum van de CR-78
  (één transistor, één diode; gelijk aan ngspice, ook bij vastlopen). Niet beproefd: PNP, ruis.
- Transistors die elkaar omklappen (de multivibrator) lukken ten dele: periode, duur en niveaus
  kloppen met ngspice binnen 0,5%, maar rond elke flank convergeert Newton ongeveer 1,3 ms niet en
  neemt de kern de beste tussenstand. De rekentijd per monster is daar niet twee maar veertig
  rondes. Genoeg voor een knipperlicht, niet voor een flank die ertoe doet.
- Als WASM in een AudioWorklet (Chromium, desktop) kost stem 1 één tot vijf procent van een blok,
  ook met 4× overbemonsteren.
- De afleiding bestaat ook in JavaScript, als module van de Studio zonder afhankelijkheden
  (`schakeling/simulatie/toestandsmodel/`, 13-12): dezelfde tussenvorm als de proef, de kern als
  gegenereerd JavaScript 1,4 tot 1,7 keer trager dan C++, en draaiend in een AudioWorklet.
- De gedragsmodellen uit de bibliotheek rekenen mee zoals ze zijn (13-12): spanningsbronnen met een
  formule, klemmen, de stroom door een bron. Stem 1 van de VCF8 met het model van de SSI2140 en de
  4051 volgt ngspice binnen 1 mV op 1 V, 30 keer realtime; een tweede, live-vriendelijk model per
  chip is daarmee niet nodig. Op 48 kHz klinkt een filter dat hoog zingt te laag (72 cent bij
  4,7 kHz); vier keer overbemonsteren brengt dat op 4 cent.
- Het model kan in het werkpunt beginnen, zoals ngspice (13-12; getoetst op een versterkertrap, de
  basdrum en de multivibrator: 1 µV tot 0,07 mV verschil). Een schakeling in een labiel evenwicht
  (de multivibrator) komt daarna niet op hetzelfde moment in beweging als in ngspice.

## Sinds het besluit (stand 25-12-2026)

Het besluit zelf is niet veranderd. Wat erbij kwam, staat met metingen in de README van het
toestandsmodel (`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/README.md`):

- deelstappen en het omklapmoment van een comparator (14-12);
- digitale chips als gebeurtenissen naast de kern (14-12 en later);
- spoelen en gekoppelde spoelen, en het Koren-model van triode en pentode (triode 22-12, pentode 23-12);
- de knikgrens voor een begrensde bron en de demping van nadreunen (24-12);
- de multivibrator: per flank krijgen nu één of twee monsters geen oplossing (gemeten 25-12: 19 van
  144.000 monsters in 3 s), niet meer 1,3 ms zoals hierboven staat. De flank valt nog op een heel
  monster.

De gevolgen hierboven zijn die van 13-12; waar de README iets anders meet, geldt de README.

## Bronnen

- README van het toestandsmodel (zie hierboven): de actuele woordenschat, grenzen en metingen
- `docs/plans/2026-12-12 Circuit Studio of SPICE — voors en tegens (notitie).md` (§4–5)
- ADR-0018 (de netlijst als contract, ngspice als referentie)
- Scripts buiten de repo: `Omnium-musicbrain/simulatie/toestandsmodel/` (`afleiden.py`,
  `vergelijk.py`, `toon.py`)
- `MusicBrain/firmware/lib/mmb-dsp` (`svf.h`, `korg35.h`, `ladder.h`) en
  `MusicBrain/doc/dsp-check-2026-10.md`
