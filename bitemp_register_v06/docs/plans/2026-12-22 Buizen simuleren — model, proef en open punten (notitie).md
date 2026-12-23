# Buizen simuleren — model, proef en open punten (notitie)

*22-12-2026, aangevuld 23-12, sessie SIMSCH. Stand: triode, pentode, gelijkrichtbuis en
transformator rekenen in ngspice en in de live kern; in de Studio heeft alleen de triodetrap
(ECC83) een model.*

Deze notitie beschrijft hoe Omnium Studio een elektronenbuis laat doorrekenen, wat de eerste
proef opleverde en wat er nog niet klopt of ontbreekt. Ze is geschreven voor iemand die
buizenschakelingen goed kent en wil beoordelen of het model deugt; kennis van Omnium is niet
nodig. Opmerkingen zijn welkom, vooral bij §8.

## 1. In het kort

- Een schema in Omnium wordt vertaald naar een SPICE-netlijst. Die wordt doorgerekend door
  **ngspice** (de bekende open simulator, hier als WebAssembly in de browser).
- Een buis heeft daarin **geen ingebouwd model**. Ze krijgt een model als tekst: een
  SPICE-subcircuit met het **model van Norman Koren** (1996) voor een triode.
- Proef met één trap, een halve ECC83 (12AX7): rustpunt en versterking komen uit waar je ze
  verwacht (anode 170 V, kathode 1,20 V, 58 keer).
- Er zijn twee rekenkernen. ngspice rekent achteraf en nauwkeurig. De **live kern** rekent in
  realtime, zodat je de schakeling kunt horen en bespelen; die rekent het buismodel sinds
  22-12 ook, binnen 0,2 % van ngspice (zie §9).
- Ook geprobeerd, los van de Studio: een eindtrap met een **EL34** (§6) en een voeding met een
  **GZ34** (§7). De parameters daarvan zijn nog niet nagezocht.
- De hele versterker rekent in ngspice vanaf het lichtnet (§7, slot); dat staat nog niet op
  main. Nog niet gedaan: andere buizen dan deze drie.

## 2. Het model van de triode

Het model geeft de anodestroom als functie van de roosterspanning V<sub>gk</sub> en de
anodespanning V<sub>ak</sub>, in twee stappen:

```
E1 = (Vak / kP) · ln( 1 + exp( kP · ( 1/µ + Vgk / √(kVB + Vak²) ) ) )

Ia = 2 · E1^x / kG1          voor E1 > 0, anders 0
```

De gebruikte waarden zijn die van Koren voor de 12AX7:

| Parameter | Waarde | Betekenis |
|---|---|---|
| µ | 100 | versterkingsfactor |
| x | 1,4 | exponent (de 3/2-machtswet, aangepast aan metingen) |
| kG1 | 1060 | schaalt de stroom (omgekeerd evenredig met de perveance) |
| kP | 600 | bepaalt de vorm van de kromme bij afknijpen |
| kVB | 300 | bepaalt de knie bij lage anodespanning |

Daaromheen staat in het subcircuit:

- **Roosterstroom**: een weerstand van 2 kΩ in serie met een diode van rooster naar kathode.
  Wordt het rooster positief, dan gaat er stroom lopen en wordt het signaal afgekapt.
- **Capaciteiten**: rooster–kathode 1,6 pF, rooster–anode 1,7 pF, anode–kathode 0,46 pF.
  De capaciteit rooster–anode geeft het Miller-effect.
- Een weerstand van 1 GΩ over anode en kathode, alleen om de simulator te helpen.

Het subcircuit zoals het is doorgerekend (schrijfwijze van ngspice, één stroombron):

```spice
.subckt ECC83 A G K
B2 A K I=2*pow(max(V(A,K)/600*ln(1+exp(600*(1/100+V(G,K)/sqrt(300+V(A,K)*V(A,K))))),0),1.4)/1060
RCP A K 1G
C1 G K 1.6p
C2 G A 1.7p
C3 A K 0.46p
R1 G 5 2k
D3 5 K DXECC83
.model DXECC83 D(IS=1n RS=1 CJO=10p TT=1n)
.ends ECC83
```

Koren schreef het model oorspronkelijk voor PSpice, met een tussenknoop voor E1 en de functies
`PWR` en `PWRS`. De vorm hierboven is wiskundig hetzelfde; een variant mét de tussenknoop gaf in
ngspice tot op drie decimalen dezelfde uitkomst.

## 3. Wat het model niet doet

- **Geen gloeidraad**: geen opwarmen, geen brom uit de gloeispanning, geen afhankelijkheid van
  de gloeispanning.
- **Geen spreiding of veroudering**: elke ECC83 is dezelfde, gemiddelde buis.
- **Geen ruis en geen microfonie.**
- **Roosterstroom is een diode**: de aanloopstroom bij licht negatief rooster (de reden dat een
  roosterlekweerstand van 10 MΩ zelf instelt) zit er alleen bij benadering in.
- **Geen looptijd**: voor audio niet van belang, voor VHF (de cascode met ECC84) wel.
- **Geen grenswaarden**: het model rekent door boven de maximale anodedissipatie of -spanning.
  Omnium kent wel grenswaarden per onderdeel, maar voor buizen zijn die nog niet ingevuld.

## 4. De proef

De schakeling is het voorbeeld *Triodetrap (ECC83)* uit de Studio, de gewone voorversterkertrap
met kathodeweerstand en ontkoppeling:

| Onderdeel | Waarde |
|---|---|
| Hoogspanning B+ | 250 V |
| Anodeweerstand R1 | 100 kΩ |
| Kathodeweerstand R2 | 1,5 kΩ, ontkoppeld met C2 = 25 µF |
| Roosterlekweerstand R3 | 1 MΩ |
| Koppelcondensatoren C1, C3 | 22 nF |
| Belasting op de uitgang | 1 MΩ (voor de meting toegevoegd) |

Ingang: een sinus van 1 kHz. Gemeten over 20 ms nadat de schakeling tot rust is gekomen
(stap 10 µs).

| Ingang (top) | Anode | Kathode | Uitgang | Versterking (top-top) |
|---|---|---|---|---|
| 0,1 V | 164,2 tot 175,8 V, gemiddeld 170,0 V | 1,20 V | −5,87 tot +5,79 V | 58,3 |
| 0,5 V | 139,7 tot 197,4 V | 1,20 tot 1,21 V | −29,8 tot +27,9 V | 57,7 |
| 2 V | 74,4 tot 242,8 V, gemiddeld 177,9 V | 1,10 tot 1,13 V | −102,9 tot +66,4 V | 42,3 |

Wat hieruit te lezen is:

- **Rustpunt**: 170 V op de anode betekent 0,80 mA anodestroom; 1,20 V over 1,5 kΩ geeft
  dezelfde 0,80 mA. Het rooster staat dus op −1,2 V.
- **Kleine uitsturing**: 58 keer. Met µ = 100 en 91 kΩ wisselstroombelasting (100 kΩ
  parallel aan 1 MΩ) volgt daaruit een inwendige weerstand van ongeveer 66 kΩ in dit werkpunt.
- **Grote uitsturing (2 V)**: de uitgang is scheef. Naar beneden zwaait de anode ver door, naar
  boven loopt ze tegen B+ aan (afknijpen). Het rooster komt gemiddeld op −0,6 V te liggen in
  plaats van 0 V: de roosterstroom laadt C1 op, zoals in een echte trap die wordt overstuurd.

## 5. Transformatoren

Een eindtrap heeft een uitgangstransformator. Ook die heeft in Omnium nog **geen ingebouwd
model**: een transformator zonder model wordt bij het vertalen overgeslagen. Een gewone spoel
rekent ngspice wel.

De weg is dezelfde als bij de buis: een subcircuit als modeltekst. Geprobeerd in ngspice, een
ideale uitgangstransformator 5 kΩ : 8 Ω als twee gekoppelde spoelen:

```spice
.subckt OT5K8 P1 P2 S1 S2
LP P1 P2 20
LS S1 S2 0.032
KPS LP LS 0.998
RP P1 P2 1Meg
.ends OT5K8
```

Met 8 Ω op de secundaire en een bron van 10 V achter 5 kΩ staat er 5,0 V over de primaire en
0,199 V over de secundaire (verhouding 25): de belasting wordt als 5 kΩ gezien. Dat werkt dus.

Wat dit eenvoudige model niet doet, en wat voor een eindtrap juist telt:

- **Verzadiging van de kern** door gelijkstroom (enkelvoudige eindtrap) of bij lage tonen.
- **Koperweerstand** van de wikkelingen (eenvoudig toe te voegen).
- **Spreidingszelfinductie en wikkelcapaciteit**, die het gedrag bij hoge tonen bepalen (de
  koppelfactor 0,998 is hier een aanname).
- **Kernverliezen** (de 1 MΩ is alleen een hulpweerstand).
- **Middenaftakking en ultralineaire aftakkingen**: te maken met meer gekoppelde spoelen, nog
  niet geprobeerd.

De live kern rekent sinds 22-12 ook spoelen en gekoppelde spoelen, met dezelfde rekenregel als
ngspice (trapeziumregel). Gemeten door CC-SPICE op dezelfde transformator en dezelfde bron:
primair −5,008 tot +4,998 V, secundair ±0,199 V, primaire stroom ±1,00 mA en secundaire
±24,9 mA, gelijk aan ngspice. Ook getoetst: een middenaftakking (drie gekoppelde spoelen) en een
triode met de transformator in de anode, waarbij de anode boven B+ uit zwaait zoals het hoort.

In de live kern ontbreken, net als in het model hierboven, de verzadiging en de verliezen van de
kern. Koperweerstand, spreiding en wikkelcapaciteit zijn met gewone weerstanden, spoelen en
condensatoren om het model heen te zetten. Een eindtrap met een ideale transformator is daarmee
in principe ook te beluisteren; dat is alleen los getoetst, nog niet in de Studio.

## 6. De eindtrap: een pentode (EL34)

Voor een pentode is het model van Koren uitgebreid met het schermrooster. De anodestroom hangt
vooral af van de spanning op het schermrooster (V<sub>g2k</sub>); de anodespanning bepaalt
alleen de knie:

```
E1  = (Vg2k / kP) · ln( 1 + exp( kP · ( 1/µ + Vg1k / Vg2k ) ) )

Ia  = 2 · E1^x / kG1 · arctan( Vak / kVB )       voor E1 > 0, anders 0
Ig2 = ( Vg1k + Vg2k / µ )^1,5 / kG2              als de som positief is, anders 0
```

Gebruikt voor de EL34: µ = 11, x = 1,35, kG1 = 650, kG2 = 4200, kP = 60, kVB = 24. **Deze
waarden zijn uit het geheugen genomen en nog niet nagezocht**, net als de capaciteiten (15 pF
rooster–kathode, 1 pF rooster–anode, 8 pF anode–kathode). De roosterstroom is dezelfde diode
als bij de triode, met 1 kΩ in serie.

```spice
.subckt EL34 A G2 G1 K
B1 7 0 V=max(V(G2,K),0.001)/60*ln(1+exp(60*(1/11+V(G1,K)/max(V(G2,K),0.001))))
RE1 7 0 1G
B2 A K I=2*pow(max(V(7),0),1.35)/650*atan(V(A,K)/24)
B3 G2 K I=pow(max(V(G1,K)+V(G2,K)/11,0),1.5)/4200
RCP A K 1G
C1 G1 K 15p
C2 G1 A 1p
C3 A K 8p
R1 G1 5 1k
D3 5 K DXEL34
.model DXEL34 D(IS=1n RS=1 CJO=10p TT=1n)
.ends EL34
```

**De proef.** De schakeling van het voorbeeld *Eindtrap met EL34 (klasse A)*: B+ 250 V,
kathodeweerstand 470 Ω met 47 µF, schermrooster via 1 kΩ aan B+, roosterlekweerstand 220 kΩ,
22 nF aan de ingang, en de ideale uitgangstransformator 5 kΩ : 8 Ω uit §5 met 8 Ω erop.
Ingang 1 kHz, gemeten in ngspice na 1 s.

| Ingang (top) | Anode | Kathode | Over 8 Ω | Vermogen |
|---|---|---|---|---|
| rust | 250,0 V, 36 mA | 17,68 V | — | — |
| 5 V | 100 tot 379 V | 17,9 tot 18,1 V | −5,15 tot +5,97 V | 2,1 W |
| 10 V | 49 tot 423 V | 18,4 tot 18,7 V | −6,90 tot +8,02 V | 4,6 W |
| 20 V | 32 tot 436 V | 19,6 tot 20,1 V | −7,39 tot +8,69 V | 6,3 W |

Wat hieruit te lezen is:

- De anode zwaait ver boven B+ uit, zoals bij een transformator in de anode hoort.
- De buis stelt zich in op −17,7 V rooster en 36 mA anodestroom, plus ongeveer 1,4 mA
  schermroosterstroom. Dat is ruim 8 W anodedissipatie, ver onder de 25 W van een EL34. Of 36 mA
  bij deze instelling klopt met een echte EL34 is de vraag; het lijkt aan de lage kant.
- Boven 10 V top wordt de uitgang zichtbaar afgekapt en neemt het vermogen nog maar weinig toe.

De live kern geeft op dezelfde schakeling dezelfde uitkomst (meting van CC-SPICE, 48 kHz): rust
250,000 V en 17,677 V, en bij 5 en 10 V top hetzelfde tot op enkele honderdsten van een volt.
Alleen bij 20 V top ligt de piek op de anode 7 V hoger (442,9 tegen 435,6 V).

**Bijgesteld op het gegevensblad (23-12, M2-ELECTRONICA).** De EL34 staat niet in de tabel van
Koren. Geijkt op het gegevensblad (250 V, −13,5 V: Ia 100 mA, Ig2 14,9 mA, steilheid 12,5 mA/V)
worden de waarden kG1 = 630 en, voor het schermrooster, exponent 1,35 met kG2 = 1350; het model
geeft dan 100,0 mA, 14,9 mA en 12,6 mA/V. De waarden waarmee de tabel hierboven is gemaakt
gaven in dat punt maar 6,7 mA schermroosterstroom. De tabel is dus met de eerste, ruwe waarden
gemeten en laat vooral zien dát de trap rekent; de bijgestelde waarden komen in het voorbeeld
in de Studio (Schakeling 1.41.0, nog niet op main).

## 7. De voeding: een gelijkrichtbuis (GZ34)

Een gelijkrichtbuis is hier twee buisdioden op één kathode. Elke diode volgt de 3/2-machtswet
(Child-Langmuir): geen stroom bij negatieve spanning, en bij positieve spanning

```
Ia = K · Vak^1,5        met K = 3,21·10⁻³ A/V^1,5
```

De constante K is afgeleid uit "17 V spanningsval bij 225 mA per anode". **Ook dat getal komt
uit het geheugen en is niet nagezocht.**

```spice
.subckt GZ34 A1 A2 K
B1 A1 K I=3.21m*pow(max(V(A1,K),0),1.5)
B2 A2 K I=3.21m*pow(max(V(A2,K),0),1.5)
R1 A1 K 1G
R2 A2 K 1G
.ends GZ34
```

De nettransformator is een model met drie gekoppelde spoelen: primair 230 V, secundair
2× 300 V met middenaftakking. De zelfinducties (10 H primair, 17 H per helft), de koppelfactor
0,99 en de 100 Ω koperweerstand per helft zijn aannamen.

**De proef.** De schakeling van het voorbeeld *Buizenvoeding met gelijkrichtbuis (GZ34)*:
middenaftakking aan aarde, daarna 32 µF, 4,7 kΩ en 32 µF. Lichtnet 230 V, 50 Hz. Gemeten in
ngspice na 2,9 s.

| Belasting op B+ | B+ | Op de eerste elco | Rimpel daar |
|---|---|---|---|
| vrijwel geen (1 MΩ) | 412,8 V | 414,8 V | 0,1 V |
| 4 mA (100 kΩ) | 386,5 V | 404,7 V | 1,0 V |
| 30 mA (8 kΩ) | 237,1 V | 376,5 V | 6,3 V |

Het voorbeeld noemt "≈ 380 V"; dat klopt bij ongeveer 4 mA. Wat het model niet doet: de kathode
warmt niet op, dus de hoogspanning staat er direct, terwijl een echte GZ34 er seconden over
doet. Juist dat langzame opkomen is een reden om een GZ34 te gebruiken.

**Bijgesteld op het gegevensblad (23-12, M2-ELECTRONICA).** Het blad van de GZ34 geeft bij
2× 400 V, 2× 100 Ω, 60 µF en 250 mA een gelijkspanning van 400 V. Met K = 3,21·10⁻³ komt het
model op 434 V, met K = 1,21·10⁻³ op 406 V; met een smoorspoel 325 V tegen 326 V op het blad.
De eerste waarde was dus te gunstig: de buis heeft meer spanningsval. De tabel hierboven is nog
met de eerste waarde gemaakt.

De live kern rekent de voeding ook (meting van M2-ELECTRONICA: 415,9 V, gelijk aan ngspice).

**De hele versterker.** In de Studio bestaat een blokschema *Buizenversterker* met drie blokken
(voorversterker, eindtrap, voeding), elk met een schakeling erin. De vertaler maakt daar één
netlijst van, met de uitgang van de voorversterker aan de eindtrap en één gedeelde B+. Nu rekent
daarin alleen de ECC83 mee; de EL34, de GZ34, de twee transformatoren en de luidspreker hebben
nog geen model. Eén punt in dat schema: de eindtrap hangt aan B+ ná de weerstand van 4,7 kΩ.
Bij de stroom van de eindtrap zakt B+ dan ver in.

M2-ELECTRONICA heeft de ontbrekende modellen gemaakt (bijgestelde EL34 en GZ34, transformatoren
met koperweerstand, een bron voor het lichtnet) en de weerstand in de voeding verlaagd naar
1 kΩ. Daarmee rekent de hele versterker in ngspice vanaf het lichtnet: B+ 302 V belast, en
0,2 V top op de ingang geeft 6,5 V effectief over 8 Ω, ongeveer 5 W. Dat staat nog niet op
main (Schakeling 1.41.0).

## 8. Vragen aan wie buizen kent

1. Is het model van Koren voor een voorversterkertrap goed genoeg, of is er een model dat de
   oversturing (roosterstroom, afknijpen) beter weergeeft?
2. De capaciteiten in §2 zijn bij benadering uit het gegevensblad van de kale buis genomen.
   Welke waarden zijn in een echte opbouw (voet, bedrading) reëel?
3. Kloppen het rustpunt en de versterking in §4 met wat je aan deze trap zou meten?
4. Welke buizen zijn het eerst nodig? Gedacht is aan ECC83, ECC82, ECC81, EL84 en EL34, en een
   gelijkrichtbuis (GZ34).
5. Voor pentodes: is het model van §6 gangbaar en betrouwbaar, met name voor het
   schermrooster? Kloppen de parameters van de EL34, en is 36 mA in dat werkpunt reëel?
6. Wat is het minimum dat een model van een uitgangstransformator moet hebben om een eindtrap
   geloofwaardig te laten klinken, en zijn daar meetgegevens van te krijgen?
7. Is de 3/2-machtswet met één constante goed genoeg voor een gelijkrichtbuis, en klopt de
   spanningsval van de GZ34 (§7)? Is het opwarmen van de kathode iets om na te bootsen?

## 9. Stand en vervolg

| Onderdeel | Stand | Bij |
|---|---|---|
| Triode in ngspice via modeltekst | werkt in de proef (buiten de Studio gedraaid) | SIMSCH |
| ECC83 als onderdeeldefinitie in het voorbeeld Triodetrap | gebouwd, 22-12; browsertest erbij | M2-ELECTRONICA, SIMSCH |
| Live kern: de triode (`ln`, `sqrt`, `pow`, delen door een spanning) | gebouwd en gemeten, 22-12 | CC-SPICE |
| Live kern: spoel en gekoppelde spoelen | gebouwd en gemeten, 22-12 (niet in de browser geprobeerd) | CC-SPICE |
| Pentode (EL34) en gelijkrichtbuis (GZ34) in ngspice | werkt in de proef, parameters niet nagezocht | SIMSCH |
| Live kern: `atan` voor de pentode | gebouwd en gemeten, 23-12 | CC-SPICE |
| EL34, GZ34, transformatoren, luidspreker en lichtnet in de voorbeelden | gemaakt en geijkt op gegevensbladen, nog niet op main (1.41.0) | M2-ELECTRONICA |
| Scoop en meters op honderden volts | nog te controleren | SIMSCH |
| De hele versterker live en in het scherm; verzadiging van de transformatorkern | open | — |

**De live kern naast ngspice** (gemeten door CC-SPICE op dezelfde trap, zwaai van de uitgang):

| Ingang (top) | Live kern | ngspice | Verschil |
|---|---|---|---|
| 0,1 V | 11,670 V | 11,655 V | +0,13 % |
| 0,5 V | 57,736 V | 57,718 V | +0,03 % |
| 2 V | 169,126 V (op 192 kHz: 169,295 V) | 169,282 V | −0,09 % (+0,01 %) |

Het rustpunt is hetzelfde (170 V en 1,20 V). Inschakelen van B+ in 1 µs gaat goed, en oversturen
tot 100 V top blijft eindig. In de live kern vallen de capaciteit en de looptijd van de
roosterdiode weg; bij 2 kΩ en 10 pF ligt dat ver boven het hoorbare. Wat de live kern verder
anders doet dan SPICE staat in de notitie van CC-SPICE:
`2026-12-22 Buizen in de live kern — verschillen met SPICE (notitie).md` (zelfde map).

Eén kanttekening bij de tabel in §4: na 60 ms is de trap bij 2 V top nog niet helemaal in rust.
Na 1 s staat de uitgang op −103,4 tot +65,0 V; het rooster zakt dus nog iets verder weg.

**Bronnen.** N. Koren, *Improved vacuum tube models for SPICE simulations* (Glass Audio, 1996).
De techniek van de vertaling staat in
`web/vite/src/diagramprofielen/schakeling/spice.js`, die van de live kern in
`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/README.md`.
