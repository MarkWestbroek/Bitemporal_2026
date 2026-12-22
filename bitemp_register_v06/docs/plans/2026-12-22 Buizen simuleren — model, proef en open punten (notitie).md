# Buizen simuleren — model, proef en open punten (notitie)

*22-12-2026, sessie SIMSCH. Stand: proef gedaan; de live kern rekent de triode en de
transformator; in de Studio heeft nog geen voorbeeld een buis- of transformatormodel.*

Deze notitie beschrijft hoe Omnium Studio een elektronenbuis laat doorrekenen, wat de eerste
proef opleverde en wat er nog niet klopt of ontbreekt. Ze is geschreven voor iemand die
buizenschakelingen goed kent en wil beoordelen of het model deugt; kennis van Omnium is niet
nodig. Opmerkingen zijn welkom, vooral bij §6.

## 1. In het kort

- Een schema in Omnium wordt vertaald naar een SPICE-netlijst. Die wordt doorgerekend door
  **ngspice** (de bekende open simulator, hier als WebAssembly in de browser).
- Een buis heeft daarin **geen ingebouwd model**. Ze krijgt een model als tekst: een
  SPICE-subcircuit met het **model van Norman Koren** (1996) voor een triode.
- Proef met één trap, een halve ECC83 (12AX7): rustpunt en versterking komen uit waar je ze
  verwacht (anode 170 V, kathode 1,20 V, 58 keer).
- Er zijn twee rekenkernen. ngspice rekent achteraf en nauwkeurig. De **live kern** rekent in
  realtime, zodat je de schakeling kunt horen en bespelen; die rekent het buismodel sinds
  22-12 ook, binnen 0,2 % van ngspice (zie §7).
- Nog niet gedaan: pentodes, gelijkrichtbuizen, andere triodes dan de ECC83, en een eindtrap
  met uitgangstransformator als geheel.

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

## 6. Vragen aan wie buizen kent

1. Is het model van Koren voor een voorversterkertrap goed genoeg, of is er een model dat de
   oversturing (roosterstroom, afknijpen) beter weergeeft?
2. De capaciteiten in §2 zijn bij benadering uit het gegevensblad van de kale buis genomen.
   Welke waarden zijn in een echte opbouw (voet, bedrading) reëel?
3. Kloppen het rustpunt en de versterking in §4 met wat je aan deze trap zou meten?
4. Welke buizen zijn het eerst nodig? Gedacht is aan ECC83, ECC82, ECC81, EL84 en EL34, en een
   gelijkrichtbuis (GZ34).
5. Voor pentodes: welk model is gangbaar en betrouwbaar, met name voor het schermrooster?
6. Wat is het minimum dat een model van een uitgangstransformator moet hebben om een eindtrap
   geloofwaardig te laten klinken, en zijn daar meetgegevens van te krijgen?

## 7. Stand en vervolg

| Onderdeel | Stand | Bij |
|---|---|---|
| Triode in ngspice via modeltekst | werkt in de proef (buiten de Studio gedraaid) | SIMSCH |
| ECC83 als onderdeeldefinitie in het voorbeeld | voorgesteld | M2-ELECTRONICA |
| Live kern: de triode (`ln`, `sqrt`, `pow`, delen door een spanning) | gebouwd en gemeten, 22-12 | CC-SPICE |
| Live kern: spoel en gekoppelde spoelen | gebouwd en gemeten, 22-12 (niet in de browser geprobeerd) | CC-SPICE |
| Transformator als onderdeeldefinitie in een voorbeeld | nog niet voorgesteld | M2-ELECTRONICA |
| Scoop en meters op honderden volts | nog te controleren | SIMSCH |
| Pentode, gelijkrichtbuis, verzadiging van de transformatorkern | open | — |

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
