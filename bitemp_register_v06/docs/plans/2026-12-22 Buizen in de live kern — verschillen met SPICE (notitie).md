# Buizen in de live kern — verschillen met SPICE (notitie)

*22-12-2026, sessie CC-SPICE. Stand: gebouwd en getoetst, nog niet uitgebracht.*

Omnium Studio rekent een buizenschakeling op twee manieren door. **ngspice** (de open
SPICE-simulator) rekent achteraf en nauwkeurig. De **live kern** rekent in realtime, zodat je de
schakeling kunt horen terwijl je aan een knop draait. Deze notitie zegt waarin de live kern van
SPICE afwijkt, hoe groot het verschil gemeten is, en welke gegevens van een buis we nodig hebben.

Ze is geschreven voor iemand die buizen goed kent; kennis van Omnium of van programmeren is niet
nodig. Het model zelf, de proef en de transformatoren staan in de notitie ernaast:
*2026-12-22 Buizen simuleren — model, proef en open punten*. Opmerkingen en aanvullingen zijn
welkom, vooral bij §5 en §6.

## 1. In het kort

- Beide rekenkernen gebruiken **dezelfde formule** voor de triode: het model van Norman Koren
  (1996), met dezelfde vijf getallen per buistype.
- De live kern rekent met een **vaste tijdstap** (48 000 keer per seconde, of vier keer zo fijn).
  SPICE kiest zijn stap zelf en maakt die kleiner waar het signaal snel verandert.
- De live kern laat van de **roosterdiode** de capaciteit en de looptijd weg. De drie
  capaciteiten van de buis zelf (waaronder die van het Miller-effect) rekent ze wel mee.
- Gemeten op één trap met een halve ECC83 scheelt de uitgang **hooguit 0,13 %** met SPICE.
- De grootste afwijking van een echte buis zit dus niet in het verschil tussen de twee
  rekenkernen, maar in het model dat ze delen. Daar gaan §5 en §6 over.

## 2. Wat beide kernen hetzelfde doen

De anodestroom volgt uit de roosterspanning V<sub>gk</sub> en de anodespanning V<sub>ak</sub>:

```
E1 = (Vak / kP) · ln( 1 + exp( kP · ( 1/µ + Vgk / √(kVB + Vak²) ) ) )

Ia = 2 · E1^x / kG1          voor E1 > 0, anders 0
```

Voor de ECC83 (12AX7): µ = 100, x = 1,4, kG1 = 1060, kP = 600, kVB = 300.

Daarbij horen in beide kernen:

- roosterstroom als een diode met 2 kΩ in serie, van rooster naar kathode;
- de capaciteiten rooster–kathode 1,6 pF, rooster–anode 1,7 pF en anode–kathode 0,46 pF.

## 3. Waarin de live kern afwijkt

| Onderwerp | SPICE (ngspice) | Live kern | Gevolg |
|---|---|---|---|
| Tijdstap | kiest zelf, kleiner bij snelle flanken | vast: 1/48 000 s, of 1/192 000 s in de stand "Fijner" | bij hard oversturen iets rondere hoeken op 48 kHz; zie §4 |
| Boventonen boven 24 kHz | rekent ze gewoon uit | op 48 kHz vouwen ze terug als valse tonen; "Fijner" rekent vier keer zo fijn en filtert daarna | hoorbaar bij sterke oversturing met hoge tonen |
| Capaciteit van de roosterdiode (10 pF) | rekent mee | weggelaten | met 2 kΩ ligt het kantelpunt rond 8 MHz: niet hoorbaar |
| Looptijd van de roosterdiode (1 ns) | rekent mee | weggelaten | niet hoorbaar; voor VHF wel van belang |
| Begin van de berekening | rekent eerst het rustpunt uit en begint daar | laat de schakeling eerst zonder signaal tot rust komen | hetzelfde rustpunt |
| Geen oplossing voor één tijdstap | verkleint de stap | rekent dat ene moment opnieuw in kleinere stappen | alleen bij extreme signalen; zie §4 |

De formule, de getallen, de capaciteiten van de buis en de onderdelen eromheen zijn dus gelijk.
Het verschil zit in de tijdstap en in twee kleine eigenschappen van de roosterdiode.

## 4. Gemeten verschil

De schakeling is de gewone voorversterkertrap: B+ 250 V, anodeweerstand 100 kΩ, kathodeweerstand
1,5 kΩ met 25 µF, roosterlek 1 MΩ, koppelcondensatoren 22 nF, belasting 1 MΩ. Ingang een sinus
van 1 kHz. Gemeten is de zwaai (van dal tot top) tussen 40 en 60 ms na het begin.

| Ingang (top) | Zwaai uitgang, SPICE | Live, 48 kHz | Verschil | Live, 192 kHz | Verschil |
|---|---|---|---|---|---|
| 0,1 V | 11,655 V | 11,670 V | +0,13 % | 11,671 V | +0,14 % |
| 0,5 V | 57,718 V | 57,736 V | +0,03 % | 57,739 V | +0,04 % |
| 2 V | 169,282 V | 169,126 V | −0,09 % | 169,295 V | +0,01 % |

Het rustpunt is in beide 170 V op de anode en 1,20 V op de kathode.

Wat hieruit te lezen is:

- Bij kleine en gewone uitsturing is er geen verschil van betekenis.
- Bij 2 V top, waar de trap afknijpt en roosterstroom trekt, maakt de fijnere stap het verschil
  kleiner: 0,09 % wordt 0,01 %.
- De trap is na 60 ms nog niet in rust. Bij 2 V top laadt de roosterstroom de
  ingangscondensator langzaam op; na één seconde is de uitgang verschoven van −102,7 / +66,4 V
  naar −103,4 / +65,0 V. Dat doet SPICE ook; het is gedrag van de schakeling, geen rekenverschil.

Hoe ver het goed gaat:

- **Voeding inschakelen** (0 naar 250 V in een microseconde): rekent zonder problemen.
- **Oversturen** met 20 V en met 100 V top: blijft kloppen; enkele momenten worden in kleinere
  stappen overgedaan.
- **Een blokgolf van 100 V top-top met een flank van een microseconde** op de ingang: op 25 van
  de 4800 tijdstappen vindt de kern geen nette oplossing, en de anode schiet boven B+ uit via de
  capaciteit rooster–anode. Zo'n signaal ligt buiten wat het model beschrijft.

De trap kost op een gewone pc ongeveer 7 % van de beschikbare rekentijd op 48 kHz. Er is dus
ruimte voor meer buizen in één schakeling.

## 5. Wat het model zelf mist

Dit geldt voor beide rekenkernen, omdat ze hetzelfde model gebruiken.

- **Elke buis van een type is dezelfde.** Het model heeft per type vijf getallen. Merk, bouwjaar,
  spreiding tussen exemplaren en veroudering zitten er niet in.
- **Roosterstroom is een gewone diode.** De aanloopstroom bij een licht negatief rooster en het
  precieze verloop bij positief rooster zijn een benadering. Dat bepaalt juist hoe een trap
  klinkt als hij wordt overstuurd.
- **Geen gloeidraad**: geen opwarmen, geen brom, geen invloed van de gloeispanning.
- **Geen ruis en geen microfonie.**
- **Geen grenswaarden**: het model rekent door boven de maximale dissipatie of anodespanning.
- **Triode en pentode.** De pentode (Koren, met `atan` als knie) rekent sinds 23-12 en is met een EL34-eindtrap tegen ngspice gelegd; de parameters daarvan zijn nog niet nagezocht. Gelijkrichtbuizen zijn er nog niet.
- **Transformatoren zijn ideaal.** Beide kernen rekenen spoelen en gekoppelde spoelen (de live
  kern sinds 22-12, met dezelfde uitkomst als SPICE op een uitgangstransformator 5 kΩ : 8 Ω).
  Verzadiging en verliezen van de kern zitten er niet in.

## 6. Welke gegevens we zoeken

Per buistype hebben we deze getallen nodig. De waarden voor de ECC83 zijn die van Koren; de rest
is leeg.

| Type | µ | x | kG1 | kP | kVB | C<sub>gk</sub> | C<sub>ga</sub> | C<sub>ak</sub> | Bron |
|---|---|---|---|---|---|---|---|---|---|
| ECC83 / 12AX7 | 100 | 1,4 | 1060 | 600 | 300 | 1,6 pF | 1,7 pF | 0,46 pF | Koren 1996 |
| ECC82 / 12AU7 | | | | | | | | | |
| ECC81 / 12AT7 | | | | | | | | | |
| ECC84 | | | | | | | | | |

Vragen:

1. Zijn er betere of nieuwere getallen voor de ECC83 dan die van Koren, bijvoorbeeld uit eigen
   metingen of per merk?
2. Hoe groot is de spreiding tussen exemplaren en merken in de praktijk? Is het zinvol om naast
   een gemiddelde buis ook een "zwakke" en een "sterke" aan te bieden?
3. Hoe ziet de roosterstroom er in het echt uit rond 0 V en bij positief rooster, en welke
   waarden passen daarbij in plaats van de diode met 2 kΩ?
4. Welke capaciteiten zijn reëel in een echte opbouw, met voet en bedrading?
5. Is er een meetmethode waarmee de vijf getallen uit een paar eenvoudige metingen aan een
   bepaalde buis te halen zijn (bijvoorbeeld anodestroom bij een handvol roosterspanningen en
   anodespanningen)? Dan kan Omnium ze uit een meettabel laten berekenen.
6. Welke eigenschappen die hier ontbreken hoor je het eerst, en zouden dus het eerst in het
   model moeten?

**Bronnen.** N. Koren, *Improved vacuum tube models for SPICE simulations* (Glass Audio, 1996).
De techniek van de live kern staat in
`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/README.md`.
