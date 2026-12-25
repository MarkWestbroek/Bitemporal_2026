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
- **Triode en pentode.** De pentode (Koren, met `atan` als knie) rekent sinds 23-12 en is met een
  EL34-eindtrap tegen ngspice gelegd. De getallen van de EL34 zijn op 25-12 nagezocht (§7.1).
- **Gelijkrichtbuis.** Een GZ34 kan als formule uit de kromme van de datasheet; beide kernen
  rekenen die gelijk (§7.2). Hij zit nog niet in de bibliotheek of in een voorbeeld.
- **Transformatoren zijn ideaal.** Beide kernen rekenen spoelen en gekoppelde spoelen (de live
  kern sinds 22-12, met dezelfde uitkomst als SPICE op een uitgangstransformator 5 kΩ : 8 Ω).
  Verzadiging en verliezen van de kern zitten er niet in. Verzadiging kan wel (§7.3), maar we
  hebben er geen getallen voor.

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

## 7. Nagekeken tegen datasheets (25-12)

### 7.1 EL34

De getallen in ons model (µ 11, x 1,35, kG1 650, kG2 4200, kP 60, kVB 24) zijn precies die uit de
tabel van Koren. Hij haalde ze uit krommen van Audiomatica, niet uit een datasheet van een
fabrikant. Het model kent dus één EL34, zonder merk.

De werkpunten uit de datasheets, en wat het model daar geeft:

| | U<sub>a</sub> | U<sub>g2</sub> | U<sub>g1</sub> | I<sub>a</sub> | I<sub>g2</sub> | S | R<sub>i</sub> |
|---|---|---|---|---|---|---|---|
| Philips 1958, JJ EL34 II | 250 V | 265 V | −13,5 V | 100 mA | 14,9 mA | 11 mA/V | 15 kΩ |
| Model op dat punt | | | | 115 mA | 8,2 mA | 13,0 mA/V | 34 kΩ |
| Philips 1958, met 2 kΩ voor g2 | 250 V | 245 V | −14,5 V | 70 mA | 10 mA | 9,0 mA/V | 18 kΩ |
| Model op dat punt | | | | 80 mA | 5,2 mA | 11,2 mA/V | 49 kΩ |
| Mullard 1964 | 250 V | 250 V | −12,2 V | 100 mA | 15 mA | 11 mA/V | 15 kΩ |
| Model op dat punt | | | | 113 mA | 8,1 mA | 13,1 mA/V | 34 kΩ |

Bij Philips is 265 V de voedingsspanning; zonder weerstand staat die op het schermrooster. De
245 V in de tweede rij is uitgerekend: 265 V min 10 mA door 2 kΩ.

- **Het model trekt ongeveer 14 % te veel anodestroom** op alle drie de punten, en is ongeveer
  20 % te steil.
- **De schermroosterstroom is in het model ruim de helft te laag** (8 tegen 15 mA).
- **De inwendige weerstand is in het model twee tot drie keer te hoog**: boven de knie loopt de
  anodestroom in het model bijna vlak, in het echt loopt hij nog op. Dat is een beperking van de
  vorm van Koren, niet van de getallen.
- **JJ noemt in de datasheet van de EL34 II dezelfde getallen als Philips.** Een oudere datasheet
  van JJ geeft voor 100 mA een roosterspanning "van −10 tot −13,5 V" (EL34) en "van −13,5 tot
  −16,5 V" (E34L). Dat is de spreiding tussen exemplaren; uit de datasheets volgt geen eigen stel
  getallen voor een JJ.
- **Het handboek van Philips uit 1969** noemt een steilheid van 12,5 mA/V in plaats van 11.

Vragen: welke getallen passen bij een JJ, en hoe belangrijk zijn schermroosterstroom en inwendige
weerstand voor hoe een eindtrap klinkt en doorzakt?

### 7.2 GZ34

Uit de datasheet van Philips (1958): gloeidraad 5 V, 1,9 A; hoogste sperspanning 1500 V; hoogste
piekstroom per anode 750 mA; eerste condensator hooguit 60 µF. De kromme van anodestroom tegen
anodespanning, per anode, afgelezen:

| U<sub>a</sub> | 10 V | 17 V | 20 V | 30 V | 40 V | 50 V |
|---|---|---|---|---|---|---|
| I<sub>a</sub> (Philips) | 55 mA | 120 mA | 150 mA | 305 mA | 500 mA | 715 mA |
| I = 1,4 mA · U<sup>1,6</sup> | 56 | 130 | 169 | 323 | 512 | 732 |

Met die formule per anode rekenen ngspice en de live kern hetzelfde (verschil hooguit 0,1 V). De
gelijkspanning komt wel lager uit dan de tabel van Philips (condensatoringang, 60 µF, 50 Hz):

| Transformator | Stroom | R<sub>t</sub> per anode | Philips | Model |
|---|---|---|---|---|
| 2 × 300 V | 250 mA | 75 Ω | 330 V | 311 V |
| 2 × 350 V | 250 mA | 100 Ω | 380 V | 362 V |
| 2 × 400 V | 250 mA | 125 Ω | 430 V | 413 V |
| 2 × 450 V | 250 mA | 150 Ω | 480 V | 464 V |
| 2 × 500 V | 200 mA | 175 Ω | 560 V | 540 V |
| 2 × 550 V | 160 mA | 200 Ω | 640 V | 618 V |

Het verschil is steeds 16 tot 22 V. Ik weet niet waar het vandaan komt. De berekening neemt de
transformatorspanning als de spanning onder belasting en R<sub>t</sub> als de hele weerstand vóór
de buis; mogelijk bedoelt Philips een van beide anders.

Vraag: hoe leest Philips V<sub>tr</sub> en R<sub>t</sub> in deze tabel?

### 7.3 Verzadiging van de uitgangstransformator

Een spoel waarvan de kern verzadigt is te schrijven als formule: de magnetische flux is de
integraal van de spanning, en de magnetiseerstroom loopt boven een knie steil op. Met een proef
(20 H, knie bij 1 Vs, 300 V top bij 20 tot 50 Hz) rekenen ngspice en de live kern hetzelfde. Zo'n
tak kan naast de primaire wikkeling van de bestaande transformator.

Wat ontbreekt zijn getallen: de zelfinductie van de primaire, bij welke flux (of bij welke
spanning en frequentie) de kern verzadigt, en hoe scherp de knie is. Hysterese (de kern onthoudt
waar hij was) zit hier niet in.

Vragen: bij welk vermogen en welke laagste frequentie verzadigt een gangbare uitgangstransformator
(bijvoorbeeld 5 kΩ : 8 Ω, 25 W), en is de knie belangrijker voor de klank dan de hysterese?

**Bronnen.** Philips EL34 (datasheets 1958 en 1969) en GZ34 (1958), uit de verzameling van Frank
Philipse; Mullard EL34 (1964); JJ Electronic EL34 II en EL34/E34L; tabel van Koren met de
EL34 (errata bij het artikel hieronder). N. Koren, *Improved vacuum tube models for SPICE simulations* (Glass Audio, 1996).
De techniek van de live kern staat in
`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/README.md`.
