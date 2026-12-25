# Buizen simuleren — model, proef en open punten (notitie)

*22-12-2026, aangevuld 23-12, sessie SIMSCH. Stand: triode, pentode, gelijkrichtbuis en
transformator rekenen in ngspice en in de live kern; sinds Studio 0.70.0 (23-12) staan ze alle
in de voorbeelden, tot en met de hele versterker.*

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
- Daarna gemaakt: een eindtrap met een **EL34** (§6) en een voeding met een
  **GZ34** (§7). De belangrijkste parameters zijn daarna geijkt op de gegevensbladen, en de
  hele versterker rekent sinds Studio 0.70.0 in het scherm, vanaf het lichtnet.
- Nog niet gedaan: andere buizen dan deze drie, verzadiging van de transformatorkern en het
  opwarmen van de kathode.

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
Ig2 = ( Vg1k + Vg2k / µ )^1,35 / kG2             als de som positief is, anders 0
```

Gebruikt voor de EL34: µ = 11, x = 1,35, kG1 = 630, kP = 60, kVB = 24, en voor het
schermrooster exponent 1,35 met kG2 = 1350. De EL34 staat niet in de tabel van Koren;
M2-ELECTRONICA heeft kG1 en kG2 geijkt op het gegevensblad (250 V, −13,5 V: Ia 100 mA,
Ig2 14,9 mA, steilheid 12,5 mA/V). Het model geeft in dat punt 100,0 mA, 14,9 mA en 12,6 mA/V.
De overige waarden en de capaciteiten (15 pF rooster–kathode, 1 pF rooster–anode, 8 pF
anode–kathode) zijn **uit het geheugen genomen en niet nagezocht**. De roosterstroom is dezelfde
diode als bij de triode, met 1 kΩ in serie.

```spice
.subckt EL34 A G1 K G2
B2 A K I=2*pow(max(max(V(G2,K),0.001)/60*ln(1+exp(60*(1/11+V(G1,K)/max(V(G2,K),0.001)))),0),1.35)/630*atan(V(A,K)/24)
B3 G2 K I=pow(max(V(G1,K)+V(G2,K)/11,0),1.35)/1350
RCP A K 1G
C1 G1 K 15p
C2 G1 A 1p
C3 A K 8p
R1 G1 5 1k
D3 5 K DXEL34
.model DXEL34 D(IS=1n RS=1 CJO=10p TT=1n)
.ends EL34
```

**De proef.** De schakeling van het voorbeeld *Eindtrap met EL34 (klasse A)* zoals het in de
Studio staat (Schakeling 1.41.0): B+ 300 V, kathodeweerstand 470 Ω met 47 µF, schermrooster via
1 kΩ aan B+, roosterlekweerstand 220 kΩ, 22 nF aan de ingang, en de uitgangstransformator
5 kΩ : 8 Ω uit §5, nu met koperweerstand (200 Ω primair, 0,4 Ω secundair), met 8 Ω erop.
Ingang 1 kHz, gemeten in ngspice na 1 s (23-12).

| Ingang (top) | Anode | Kathode | Over 8 Ω | Vermogen |
|---|---|---|---|---|
| rust | 291,5 V, 42 mA | 21,7 V | — | — |
| 5 V | 130 tot 435 V | 21,9 tot 22,1 V | −5,25 tot +5,89 V | 2,0 W |
| 10 V | 61 tot 498 V | 22,4 tot 22,8 V | −7,51 tot +8,44 V | 5,0 W |
| 20 V | 39 tot 513 V | 23,7 tot 24,2 V | −8,06 tot +9,26 V | 7,1 W |

Wat hieruit te lezen is:

- De anode zwaait ver boven B+ uit, zoals bij een transformator in de anode hoort.
- De buis stelt zich in op −21,7 V rooster en 42 mA anodestroom, plus 3,7 mA
  schermroosterstroom. Dat is ruim 11 W anodedissipatie, ver onder de 25 W van een EL34. Het
  is een zuinige instelling; of een echte EL34 hier ook op 42 mA uitkomt is de vraag.
- Boven 10 V top wordt de uitgang zichtbaar afgekapt en neemt het vermogen minder toe.

De live kern is op een eerdere versie van deze trap naast ngspice gelegd (CC-SPICE, 48 kHz,
B+ 250 V en de eerste parameters): hetzelfde rustpunt, bij 5 en 10 V top hetzelfde tot op
enkele honderdsten van een volt, en bij 20 V top een piek op de anode die 7 V hoger ligt
(442,9 tegen 435,6 V). Op de trap van de tabel hierboven is die vergelijking niet herhaald.

**De eerste versie (22-12).** De eerste proef liep met kG1 = 650 en, voor het schermrooster,
exponent 1,5 met kG2 = 4200, op B+ 250 V en een transformator zonder koperweerstand: rust
36 mA, en 2,1 / 4,6 / 6,3 W bij 5 / 10 / 20 V top. Die waarden gaven in het punt van het
gegevensblad maar 6,7 mA schermroosterstroom en zijn daarom vervangen.

## 7. De voeding: een gelijkrichtbuis (GZ34)

Een gelijkrichtbuis is hier twee buisdioden op één kathode. Elke diode volgt de 3/2-machtswet
(Child-Langmuir): geen stroom bij negatieve spanning, en bij positieve spanning

```
Ia = K · Vak^1,5        met K = 1,21·10⁻³ A/V^1,5
```

De constante is door M2-ELECTRONICA geijkt op het gegevensblad: bij 2× 400 V, 2× 100 Ω, 60 µF
en 250 mA hoort een gelijkspanning van 400 V; het model geeft 406 V. Met een smoorspoel 325 V
tegen 326 V op het blad.

```spice
.subckt GZ34 A1 A2 K
B1 A1 K I=1.21m*pow(max(V(A1,K),0),1.5)
B2 A2 K I=1.21m*pow(max(V(A2,K),0),1.5)
R1 A1 K 10Meg
R2 A2 K 10Meg
.ends GZ34
```

De nettransformator is een model met drie gekoppelde spoelen: primair 230 V, secundair
2× 300 V met middenaftakking. De zelfinducties (10 H primair, 17 H per helft), de koppelfactor
0,99 en de koperweerstand (10 Ω primair, 100 Ω per helft) zijn aannamen.

**De proef.** De schakeling van het voorbeeld *Buizenvoeding met gelijkrichtbuis (GZ34)* zoals
het in de Studio staat: middenaftakking aan aarde, daarna 32 µF, 1 kΩ en 32 µF. Lichtnet 230 V,
50 Hz. Gemeten in ngspice na 2,9 s (23-12).

| Belasting op B+ | B+ | Op de eerste elco | Rimpel daar |
|---|---|---|---|
| vrijwel geen (1 MΩ) | 413,0 V | 413,4 V | 0,2 V |
| 4 mA (100 kΩ) | 397,5 V | 401,5 V | 1,0 V |
| 40 mA (8 kΩ) | 319,2 V | 359,1 V | 8,0 V |
| 83 mA (3 kΩ) | 247,6 V | 330,2 V | 14,7 V |

De spanning zakt dus sterk met de stroom: van 413 V onbelast naar 319 V bij 40 mA. Het grootste
deel daarvan valt over de weerstand van 1 kΩ (40 V bij 40 mA), de rest over de koperweerstand
van de transformator en de buis. Wat het model niet doet: de kathode warmt niet op, dus de
hoogspanning komt op zodra de elco's geladen zijn, terwijl een echte GZ34 er seconden over doet.
Juist dat langzame opkomen is een reden om een GZ34 te gebruiken.

**De eerste versie (22-12).** De eerste proef liep met K = 3,21·10⁻³, afgeleid uit "17 V
spanningsval bij 225 mA per anode" (uit het geheugen), en met 4,7 kΩ in plaats van 1 kΩ. Op het
punt van het gegevensblad gaf die waarde 434 V in plaats van 400 V: te weinig spanningsval.

**De hele versterker.** In de Studio staat het blokschema *Buizenversterker* met drie blokken
(voorversterker, eindtrap, voeding), elk met een schakeling erin. De vertaler maakt daar één
netlijst van, met de uitgang van de voorversterker aan de eindtrap en één gedeelde B+ die uit de
eigen voeding komt. Sinds Schakeling 1.41.0 (in Studio 0.70.0, 23-12) rekent alles mee: 21
onderdelen, niets overgeslagen, vanaf het lichtnet.

- In ngspice (meting van M2-ELECTRONICA): B+ 302 V belast, en 0,2 V top op de ingang geeft
  6,5 V effectief over 8 Ω, ongeveer 5 W.
- In de live kern, in het scherm (SIMSCH, 23-12): B+ 305 V na 6 s; M2-ELECTRONICA mat live
  6,49 V effectief over 8 Ω.

Er is een vaste browsertest die het blokschema live start en B+ controleert.

**Met knoppen en een uitgang (Schakeling 1.42.0, 23-12; uitgebracht in studio 0.71.0, 24-12).** De
versterker heeft nu vier blokken: *Voorversterker* (V1a, Drive, V1b: samen één ECC83),
*Toonregeling* (Bas, Midden, Hoog en Volume; het passieve netwerk van gitaarversterkers),
*Eindtrap* en *Voeding*, samen 38 onderdelen. De luidspreker staat op het blokschema zelf. R6 en
C6 filteren de voeding van de voorversterker, anders versterkt V1b de rimpel van B+ mee. De
potmeters zijn lineair (echte volumeknoppen meestal logaritmisch) en draaien tijdens het rekenen.

- Knoppen halverwege, 50 mV top bij 1 kHz (M2-ELECTRONICA): 2,92 V effectief over 8 Ω (1,1 W), in
  ngspice en live gelijk. Drive en Volume open geven bij 10 mV al 4 V. Zonder signaal 17 mV brom.
- In het scherm (SIMSCH, live, knoppen halverwege): B+ 304 V; 4,5 V effectief bij 1 V top
  (overstuurd), 0,84 V bij 10 mV top; Volume dicht geeft minder dan 0,2 V.

**Beluisteren (23-12).** In de versie van Studio 0.70.0 zit de luidspreker in het blok Eindtrap;
sinds 1.42.0 staat hij op het blokschema. In het simulatiescherm kies je bij "In beeld" de
binnenkant van een blok (of dubbelklik je op het blok) en prik je daar een meter; de hele
versterker blijft rekenen. Een meter kan als VU-meter staan: de effectieve waarde van het wisselende deel over
300 ms, zonder de gelijkspanning. De toon op de ingang heeft een instelbare sterkte (10 mV tot
10 V top). Gemeten live over de 8 Ω met de versie zonder knoppen (1.41.0): 7,7 V effectief bij
1 V top op de ingang (overstuurd) en 4,0 V bij 100 mV top.

**De live run narekenen met ngspice (24-12).** De knop *Vergelijk met ngspice* rekent de live run
na en legt de twee naast elkaar. Bij elke bediening begint ngspice een nieuw stuk. Tot 25-12 kreeg
dat stuk alleen de knoopspanningen mee en niet de stromen in de transformatoren, waardoor het na
de eerste bediening afweek (ongeveer 5 V gemiddeld over de luidspreker, soms ontspoorde het). Dat
zei iets over de vergelijking, niet over het model.

Sinds 25-12 krijgt een vervolgstuk de hele toestand mee als er een spoel in de netlijst staat: alle
knoopspanningen, ook die binnen de transformatoren, en per spoel haar stroom (`ic=` met `uic`; een
transformator krijgt per exemplaar zijn eigen kopie van het subcircuit; `simulatie/narekenen.js`).
Gemeten op deze versterker met ngspice zelf (0,3 s, 50 mV / 440 Hz op de ingang, de run in één keer
tegenover dezelfde run in twee stukken met de overdracht op 0,15 s):

| Knoop | Zwaai | Grootste verschil, oud | Grootste verschil, nu | Gemiddeld, nu |
|---|---|---|---|---|
| luidspreker | 2,2 V | 1,9 V | 0,064 V | 0,010 V |
| anode EL34 | 303 V | 62 V | 1,8 V | 0,28 V |
| B+ | 292 V | 0,41 V | 0,003 V | 0,001 V |
| anode GZ34 | 789 V | 417 V | 49 V | 8,2 V |

Wat overblijft zit bij de gelijkrichter: vlak na de overdracht valt het moment waarop de GZ34 gaat
geleiden net anders. De uitkomst van de vergelijking noemt nu eerst het gemiddelde verschil (met het
deel van de zwaai) en daarna het grootste: dat laatste is vaak één flank.

Niet gebouwd: de snaar en het fragment aan ngspice geven. Als puntenlijst van 48 000 punten per
seconde rekent ngspice ongeveer twintig keer trager dan echt (gemeten: 62 s voor 3 s op een
RC-filter); ngspice rekent daar dus met stilte op de invoer, en het scherm zegt dat.

## 8. Vragen aan wie buizen kent

1. Is het model van Koren voor een voorversterkertrap goed genoeg, of is er een model dat de
   oversturing (roosterstroom, afknijpen) beter weergeeft?
2. De capaciteiten in §2 zijn bij benadering uit het gegevensblad van de kale buis genomen.
   Welke waarden zijn in een echte opbouw (voet, bedrading) reëel?
3. Kloppen het rustpunt en de versterking in §4 met wat je aan deze trap zou meten?
4. Welke buizen zijn het eerst nodig? Gedacht is aan ECC83, ECC82, ECC81, EL84 en EL34, en een
   gelijkrichtbuis (GZ34).
5. Voor pentodes: is het model van §6 gangbaar en betrouwbaar, met name voor het
   schermrooster? Kloppen de parameters van de EL34, en is 42 mA in dat werkpunt reëel?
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
| Pentode (EL34) en gelijkrichtbuis (GZ34) in ngspice | werkt; kG1, kG2 en K geijkt op de gegevensbladen | SIMSCH, M2-ELECTRONICA |
| Live kern: `atan` voor de pentode | gebouwd en gemeten, 23-12 | CC-SPICE |
| EL34, GZ34, transformatoren, luidspreker en lichtnet in de voorbeelden | in Schakeling 1.41.0, uitgebracht in Studio 0.70.0 (23-12) | M2-ELECTRONICA |
| Scoop en meters op honderden volts | nog te controleren | SIMSCH |
| De hele versterker live en in het scherm | werkt, browsertest erbij (23-12); te beluisteren via "In beeld" | SIMSCH |
| Volume, drive en toonregeling in de versterker | gebouwd in Schakeling 1.42.0 (23-12), browsertest erbij; uitgebracht in studio 0.71.0 (24-12) | M2-ELECTRONICA, SIMSCH |
| Narekenen met ngspice na een bediening (stromen in spoelen en transformatoren meegeven) | gebouwd 25-12; in ngspice gemeten op de hele versterker, niet in de browser na een echte bediening | SIMSCH |
| Verzadiging van de transformatorkern; opwarmen van de kathode | open | — |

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
