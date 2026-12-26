# Profiel "Schakeling" — een elektronisch schema als model (M2)

Profiel-id `schakeling` (Studio-activiteit `schakeling05`, preview). Een notatie op de bestaande
motor: descriptor plus lezer, geen eigen motor. Plan en achtergrond:
`docs/plans/2026-12-09 Elektronische schakeling als M2 — profiel en KiCad-lezer (plan).md`.

## Het idee

Een verbinding in een schema raakt vaak meer dan twee pootjes; een lijn in de motor heeft er
precies twee. Daarom is de verbinding hier geen lijn maar een **knoop**: het model is de
netlijst, het diagram is de bedrading.

```
onderdeel ──(rand)── pootje ──aansluiting──▶ net ◀──aansluiting── pootje ──(rand)── onderdeel
```

| Type | Wat | M3-middel |
|---|---|---|
| `onderdeel` en zijn soorten (`weerstand`, `potmeter`, `dubbelepotmeter`, `condensator`, `spoel`, `diode`, `led`, `transistor`, `buis`, `trafo`, `opamp`, `regelaar`, `ic`, `schakelaar`, `kristal`, `zekering`, `relais`, `stekker`) | een onderdeel; naam = referentie (R1), `data.waarde` = 10k | `erft` |
| `subschakeling` | een blok met een binnenkant op een eigen diagram | `erft`, `gedragsVerwijzing`, `uitwerking` |
| `pootje` | de aansluiting op de rand van een onderdeel | `randElement` |
| `net`, `aarde`, `voeding` | het punt waar draden samenkomen; één element, zo vaak op een diagram als nodig | `meerdereVoorkomens`, `erft` |
| aansluiting (id `draad`) | "dit pootje is aangesloten op dit net"; de enige relatie. Draad is het woord voor wat je tekent: een net met zijn aansluitingen | connector, `naarZichzelf: false` |

Vergelijk UML: net = Connector, aansluiting = ConnectorEnd, pootje = Port. De netlijst van KiCad
noemt de aansluiting een *node*.

**Pootjes hebben altijd een eigen identiteit**, ook de twee van een weerstand. Dat ze
gelijkwaardig zijn staat in `data.uitwisselbaar` (een groepsnaam): pootjes van één onderdeel met
dezelfde groep mag je verwisselen, mét alles wat eraan hangt. Een elco heeft die groep niet.

**Subschakeling.** De pootjes van het blok staan buiten op zijn rand en binnen los op het
binnendiagram (groter getekend, met hun naam). Buiten loopt een draad naar het net buiten, binnen
een tweede draad naar het net binnen: twee netten die elkaar in de poort raken. `netlijstVan`
voegt ze samen tot één elektrisch net. Dubbelklik op het blok opent de binnenkant.

## Tekenen (`vormen.js`)

- `sch-onderdeel` tekent het symbool uit `data.symbool`: paden en tekstplekken in de maat van het
  voorkomen, al gedraaid en gespiegeld. Zonder die gegevens een standaardsymbool per soort.
- `sch-net` tekent zijn **stip alleen waar op dít voorkomen drie of meer draden aankomen**; bij
  twee loopt de draad door. De vorm leest daarvoor het diagram (`leestDiagram`,
  `diagram.connectorVoorkomens`, `diagram.lijnen`) en zijn eigen voorkomen (`ctx.node`).
- `sch-aarde` en `sch-voeding`: het net als symbool; het aansluitpunt is het midden.
- Naam en waarde van een onderdeel en de naam van een net tekent de vorm zelf, op de plek waar een
  schema die zet. Dat wijkt af van "inhoud is van de motor"; de motor kent alleen in en onder de
  vorm, en daar lopen hier de draden.

## Tekenen in de Studio (`plaats.js`, `bedraad.js`)

Je tekent een schema; het model krijgt de netlijst. Elk gebaar is weergave of een
modelwijziging (plan *Schakelingen tekenen en wijzigen*, §2a). Sinds profiel 1.2.0:

- **Een onderdeel plaatsen** (taakbalk, of slepen naar een lege plek): het komt met zijn
  symbool, zijn pootjes op de rand en de volgende vrije naam (R7). Hook `naPlaatsen` op het
  onderdeel; de symbolen komen uit `voorbeelden/symbolen.js`, het standaardsymbool per soort
  staat in `plaats.js` (transistor = npn, buis = triode, IC = acht pootjes).
- **Een draad trekken** van pootje naar pootje: er ontstaat een net met twee aansluitingen (hook
  `naVerbinden`). Hangt een van beide al aan een net, dan sluit het andere daarop aan. Van een
  net naar een pootje trekken mag ook; de aansluiting wordt omgedraaid.
- **Loslaten op een draad**: het pootje komt aan het net van die draad (hook
  `naVerbindenMetLijn`). Had het punt van het net daar nog geen stip, dan schuift het naar de
  losplek en wordt het de stip; anders loopt de nieuwe draad via de losplek naar de stip.
- **Twee netten verbinden** voegt ze samen: aarde en voeding winnen van een gewoon net, een naam
  wint van geen naam. Twee netten met een eigen naam gaan niet samen.

Met de motorpunten van 09-12 (opt-in in de descriptor) erbij:

- **Plaatsen met een klik** (`plaatsen: "klik"`): de knop kiest het gereedschap, de klik de plek;
  het midden van het symbool komt op de klik (`klik` in de context van `naPlaatsen`).
- **Een pootje zit vast** (`randElement.vast`): slepen eraan trekt een draad, zonder Shift.
- **Een draad met een klik per hoek** (`lijnTekenen: "hoeken"`): klik op een pootje, klik per
  hoek, klik op een pootje, een net of een draad. Bij een nieuw net ligt het punt op de laatste
  hoek; de hoeken daarvoor zijn knikken van de eerste draad. Dubbelklik op een lege plek biedt
  een nieuw net, aarde of voeding aan. Een klik op het punt van een net selecteert het; een
  draad begin je dus bij een pootje.
- **Draaien en spiegelen** (`acties` op het onderdeel): R, Shift+R en X, of het rechtsklikmenu.
  Alleen voor een onderdeel dat in de Studio is geplaatst (het heeft `data.stand`).
- **Label erbij** (`acties` op het net, toets L of het rechtsklikmenu): hetzelfde net staat nog
  een keer op het diagram, naast het gekozen punt. Zo verbind je twee plekken zonder draad
  ertussen (het label van KiCad). Een net zonder naam krijgt er een (N1, N2, …); bij aarde en
  voeding is het een tweede symbool. Een draad naar een label hoort bij dát voorkomen
  (`connectorVoorkomens`): het dichtstbijzijnde bij de plek waar je losliet.
- **SPICE-netlijst** (1.25.0; menu *Exporteer als SPICE-netlijst (.cir)*, `spice.js`). Het hele
  schema van het open diagram als netlijst voor ngspice, Circuit Studio of KiCad. Per onderdeel het
  model uit KiCads `Sim.*`-velden (`data.sim` op het onderdeel of de definitie; de import bewaart
  ze), de modeltekst van de definitie (eigenschap *simulatiemodel*, een `.subckt`), of een
  ingebouwd model (R, C, L, potmeter, diode, led, transistor, ideale opamp per eenheid). Wat geen
  model heeft wordt overgeslagen en genoemd. Aarde is knoop 0. Plan: *Simulatie van software en
  hardware* §5.7.
- **Chipmodellen in de netlijst** (1.26.0; `chipmodellen.js`). Een chip zonder `Sim.*`-velden en
  zonder modeltekst krijgt, als zijn typenaam in de catalogus staat, een eigen gedragsmodel:
  multiplexer 4051, comparator LM311 (open collector), spanningsreferentie ADR420/421/423/425,
  en sinds 1.36.0 de **decadeteller 4017**. Die is digitaal, maar rekent als netlijst in ngspice én
  de live motor (de ngspice in de browser kent geen XSPICE): vijf D-flipflops uit condensatoren en
  stroombronnen (τ = 20 µs, zwakke vergrendeling; vorm afgestemd met CC-SPICE), master en slave
  nooit tegelijk open, uitgangen naar VDD of VSS achter 500 Ω, drempels op VDD/2. Hij telt op de
  opgaande flank van CLK zolang CKEN laag is, RESET zet hem op 0, en de eerste 50 µs staat hij in
  reset (anders kiest het werkpunt zelf een stand). Een PULSE in een model herhaalt zich: breedte
  en periode zijn daarom 1e9 s (1.36.1; de startreset kwam eerst elke 2 s terug). Geen schmitt-trigger op CLK.
  Sinds 1.37.0 ook de **flipflop 4013**: twee D-flipflops met set en reset, elk een eigen
  subcircuit `DFF4013H` binnen `CD4013`. SET en RESET werken meteen; allebei hoog geeft Q én Q̄ hoog.
  De pootjes gaan hier **op nummer** (DIP/SOIC), omdat beide helften in KiCad dezelfde pinnamen
  hebben (D, C, R, S, Q, ~{Q}). Ngspice en de live motor geven bit voor bit hetzelfde.
  Sinds 1.43.0 (24-12, voor de bibliotheekprojecten) ook:

  | Onderdeel | Model op hoofdlijnen |
  |---|---|
  | 555 (NE555, TLC555 …) | Drempels op 1/3 en 2/3 VCC, TRIG wint van THR, RESET wint van beide; toon binnen 0,5 % bij 1 kHz, ~4 % te laag bij 10 kHz |
  | SSI2164 / SSM2164 | Vier VCA's, stroom in en uit, −33 mV/dB, hooguit +20 dB, 1 mA top; met een opamp erachter in tegenfase |
  | 78xx, 79xx, 1117, MCP1700 | Vaste spanning, zakt mee bij te weinig verschil; de ingang levert de stroom; geen stroombegrenzing |
  | 2N7002, NMOS/PMOS zonder type | MOSFET level 1 met ingebouwde diode |
  | BAT54S, `DIODE`, `TVS` | Twee schottky's in serie; gewone diode; TVS alleen als lek (klemt niet) |

  Sinds 1.44.0 (24-12) ook de **digitale chips** uit de bibliotheken (`digitaleModellen.js`, op
  `digitaleBouwstenen.js`), nauwkeurig en live:

  | Onderdeel | Model op hoofdlijnen |
  |---|---|
  | 74x14, CD40106, 74x1G17 | Schmitt-trigger op 0,4 en 0,6 × VDD (HCT: ongeveer 0,9 en 1,5 V), reactietijd 5 µs; RC-oscillator op 1/(0,8·R·C) |
  | 74x1G125, 74x541, 74x245 | Buffers die los kunnen (1 GΩ); de 245 in twee richtingen |
  | 74x138, 74x238, 74x154 | Decoders, met hun vrijgave-ingangen |
  | 74x595, 74x165 | Schuifregisters; de logica zit in een eigen subcircuit, dat live als gebeurtenis rekent |
  | ULN2803A | Darlingtons: 0,9 V bij 100 mA, hooguit 500 × de ingangsstroom (200 mA bij 2,4 V in, sinds 1.47.0); met diodes naar COM |
  | 6N138/6N139, H11L1 | Led met open collector; 6N138 hooguit 16 × de ledstroom (1.47.0); H11L1 aan boven 1,2 mA, uit onder 0,9 mA; de VB van de 6N138 doet niet mee |
  | ADG408, ADG409 | 40 Ω, EN hoog = aan, ingangen op TTL-niveau |

  `74x` is HC, HCT, AHC, AHCT, VHC, VHCT, AC, ACT, LVC of LV, met of zonder voorvoegsel (SN, CD, MC). De
  T-families schakelen op 1,4 V, de andere op de halve voeding. LS heeft geen model. Uitgangen: 50 Ω. **Klok tot een paar kilohertz**: een geheugenknoop volgt met 20 µs, dus een
  595 die een microcontroller op megahertzen vult, rekent niet. Een ingang die nergens aan hangt, leest laag.

  Sinds 1.45.0 (24-12) ook de **gewone poorten** (`digitalePoorten.js`), nauwkeurig en live:

  | Groep | Typen |
  |---|---|
  | 74-serie, 2 ingangen | 00, 02, 08, 32, 86; 132 met schmitt-trigger |
  | 74-serie, 3 en 4 ingangen | 10, 11, 27; 20, 21 |
  | 74-serie, omkeerders en buffers | 04, U04, 4049, 4050; 125 en 126 (kunnen los) |
  | Losse poorten (SOT-23-5) | 1G00, 1G02, 1G04, 1GU04, 1G08, 1G14, 1G32, 1G34, 1G86 |
  | 4000-serie, 2 ingangen | 4001, 4011, 4030, 4070, 4071, 4077, 4081; 4093 met schmitt-trigger |
  | 4000-serie, omkeerders en buffers | 4049, 4050, 4069 |

  Elke poort reageert in ongeveer 5 µs (niet: 125 en 126), zodat een latch uit twee poorten en een oscillator met
  R en C rekenen; een puls van een paar µs verdwijnt. De 4069, de CD4049 en de U04 zijn **ongebufferd**: ze versterken
  ongeveer 20 keer rond de halve voeding (een ronde waarde, geen datasheetwaarde) en doen het dus ook als
  versterker of vervormer. Zo'n versterker begint live zonder werkpunt: een grote koppelcondensator moet eerst laden.
  Uitgang van de 4000-serie: 500 Ω, van de 4049 en 4050 100 Ω.

  **Poorten rekenen live niet als gebeurtenis** (gemeten 24-12): dan valt elke flank op een monster, en slaat een
  oscillator uit twee poorten op hol (24 kHz in plaats van 444 Hz). In plaats daarvan heeft een poort één
  niet-lineaire bron. Live kost dat, als deel van de echte tijd: vier 74HC00's 4 %, vier CD4093's 21 %, vier
  74HC14's 23 % (was 202 %).

  **Zuinig voor de live motor** (1.46.0, gemeten 24-12 met vier stuks, elk kanaal via 1 kΩ): de 74x245 ging van 277
  naar 17 %, de ADG408 en de 4051 van 32 naar 16 %, de ADG409 van 21 naar 16 %. Wat helpt: de drempel in de stroombron
  zelf zetten als in- en uitgang van elkaar afhangen (geen knoop ertussen), en een dicht kanaal echt nul maken
  (`V(d,s)*V(c)/40`, zonder `+1e-9`), want nullen slaat de oplosser over. Het lek van 1 GΩ per pootje blijft.

  Sinds 1.47.0 (24-12) ook **flipflops, registers en tellers** (`digitaleTellers.js`), nauwkeurig en live:

  | Onderdeel | Model op hoofdlijnen |
  |---|---|
  | 74x74 | Twee D-flipflops; CLR en PRE laag werken meteen, samen laag geeft Q en Q̄ hoog |
  | 74x273, 74x374, 74x574 | Acht D-flipflops; de 273 met reset, de andere met uitgangen die los kunnen |
  | 74x161, 74x163 | Teller van 4 bits die kan laden; reset meteen (161) of op de klok (163) |
  | 74x393 | Twee tellers van 4 bits, op de neergaande flank |
  | 4020, 4024, 4040, ook als 74HC | Tellers van 14, 7 en 12 bits, op de neergaande flank |

  Live rekenen ze als gebeurtenis: vier CD4040's kosten 1 % van de echte tijd. Een teller klapt met al zijn uitgangen
  tegelijk om (in het echt loopt de klok bij de 393 en de 40xx van trap naar trap) en begint op nul. Klok tot een paar
  kilohertz. Een reset of CLR die nergens aan hangt, leest laag: bij de 74, 273, 161 en 163 staat de chip dan stil.

  Sinds 1.48.0 (24-12) ook de **A/D-converter MCP3208** (`digitaleOmzetters.js`), nauwkeurig en live: 12 bits, acht
  kanalen of vier paren, met de seriële volgorde uit de datasheet (startbit, SGL, D2, D1, D0, nulbit, B11 … B0, daarna
  B1 … B11 en nullen). DOUT is los tot de nulbit en als CS hoog is. De code is `floor(4096 × VIN / VREF)`, begrensd op
  0 en 4095; de ingang telt zoals hij is op de neergaande flank van klok 6. Vier stuks kosten live 1,6 % van de echte
  tijd. Niet zoals de echte chip: klok tot 8 kHz (ongeveer 350 metingen per seconde; 6 kHz vóór 1.49.0), een kanaal belast zijn bron niet,
  geen ruis of lineariteitsfout, en CS mag bij het aanzetten al laag zijn.

  Sinds 1.49.0 (24-12) ook de **AD7606** (16 bits, acht kanalen tegelijk, ±5 of ±10 V met RANGE), in de seriële stand:

  | Pootje | Gedrag |
  |---|---|
  | CONVST A, B | De opgaande flank houdt V1 t/m V4 (A) en V5 t/m V8 (B) vast |
  | BUSY | Hoog na beide flanken, 0,1 ms lang (echt: 4 µs); zakt hij, dan staan de nieuwe uitkomsten klaar |
  | CS, SCLK | CS laag geeft de hoogste bit, elke opgaande flank van SCLK de volgende: lees op de neergaande (SPI MODE2) |
  | DOUTA, DOUTB | V1 t/m V8, en V5 t/m V8 gevolgd door V1 t/m V4; daarna nullen. Los als CS hoog is |
  | FRSTDATA | Hoog bij V1, tot de zestiende neergaande flank |
  | RESET, STBY | RESET hoog of STBY laag wist de uitkomsten |

  VDRIVE voedt de logica (1,8 tot 5 V), de ingangen zijn 1 MΩ. Twee stuks kosten live 1,1 % van de echte tijd. Niet
  gemodelleerd: de parallelle bus, oversampling, een externe referentie, het ingangsfilter en de VxGND-pootjes (de
  chip meet tegen AGND). De klok gaat tot 8 kHz. De AD7606B, AD7606C, AD7606-4 en AD7606-6 worden niet herkend.

  Sinds 1.50.0 (25-12) de **schakelmatrix MT8816** (`schakelmatrix.js`): 8 × 16 kruispunten met een geheugen van
  128 bits. Het adres kiest een kruispunt; zolang CS en STROBE hoog zijn volgt het DATA, op de neergaande flank van
  STROBE blijft de stand staan, en RESET hoog zet alles uit. De X-adressen lopen zoals in de datasheet niet op
  volgorde (6 en 7 zijn X12 en X13). Een kruispunt is 45 Ω. Niet gemodelleerd: de aan-weerstand die met de voeding
  meeloopt (tot 120 Ω bij 5 V), de begrenzing tussen VEE en VDD, overspraak en capaciteit. **Rekentijd live:** één
  chip 4 % van de echte tijd, twee 18 % (gemeten over 5 s, 26-12; twee chips starten in 4,5 s; het groeit kwadratisch met het aantal kruispunten, ook als ze uit staan);
  een kaart met acht stuks rekent dus alleen nauwkeurig vlot. Dat ligt bij de live kern (gemeld aan CC-SPICE, 25-12).

  Sinds 1.65.0 (26-12, besluit Mark) kan dezelfde chip als **kiezer** rekenen: zet `MT8816 kiezer` als waarde. Dat is
  voor een matrix die alleen routeert: één bron naar meer bestemmingen mag, twee bronnen naar één bestemming niet.
  Live volgt elke uitgang de ene ingang die erop geschakeld staat, achter 45 Ω. Standaard is Y in en X uit (zoals op
  de matrixkaart van MusicBrain); `MT8816 kiezer X>Y` draait het om. Gemeten: acht chips starten in 0,1 s en kosten
  2,5 % van de echte tijd. De hele matrixkaart start in 0,4 s en kost ongeveer 16 % (gemeten over 5 s; de eerste
  halve seconde is het door opwarmen meer), vooral in de 74HCT595's; sinds 1.68.0 ongeveer 4,5 %. Wat de kiezer live niet weergeeft:
  - de belasting van de bron (in het echt ongeveer 2,6 % niveauverlies per bestemming van 10 kΩ);
  - de looptijd is nul in het echt en hier één monster per doorgang, wat een terugkoppeling door de matrix verschuift;
  - twee bronnen op één bestemming: die uitgang wordt 0 V, en `dubbeleBronnen()` noemt hem met zijn bronnen. Het
    scherm toont dat nog niet;
  - een uitgang zonder bron is 0 V achter 45 Ω in plaats van zwevend, dus uitgangen van twee chips op één net kan niet.
  ngspice rekent bij de kiezer het exacte model, met belasting, menging en verkeer in twee richtingen.

  Sinds 1.67.0 (26-12) rekenen **de decoders 74x138, 74x238 en 74x154** live als chip in `CHIPS` (`DEC138`, `DEC238`,
  `DEC154`, met een T voor HCT): ze lezen hun pootjes als spanning en vergelijken zelf met de drempel, dus er blijft geen
  niet-lineaire vergelijking over. De uitgang volgt een monster later; in het werkpunt klopt hij meteen, zodat een
  teller erachter niet tikt bij het aanzetten. ngspice rekent het subcircuit, zonder vertraging.

  Sinds 1.68.0 (26-12) geldt dat ook voor **een 74x595 met OE vast aan VSS** (`SR595AAN`, met een T voor HCT). Een chip
  kan zijn uitgang niet loskoppelen, dus de vertaler (`spice.js`, veld `samen` van het model) kiest deze vorm alleen als
  OE en VSS op dezelfde knoop zitten. Anders (OE bediend, open, of via een weerstand naar aarde) blijft het gewone model.
  Het doorgeven aan een volgende 595 is even snel als in het gewone model: daar was de logica al een chip. Gemeten over
  5 s op de matrixkaart, telkens om en om: 1.67.0 geeft 7,4 % en 1.68.0 4,5 %, allebei met de kern die nullen overslaat.
  Op een drukke computer is het meer: vergelijk alleen getallen uit dezelfde meting.

  Sinds 1.69.0 (26-12) rekent ook **de 74x165** helemaal als chip (`SR165`); zijn uitgangen zijn nooit los, dus dat kan
  altijd. Een losse chip gaat van 0,5 naar 0,4 %. **Een puls korter dan een monster (21 µs) ziet live geen enkele chip.**

  Sinds 1.70.0 (26-12, besluit Mark) rekent **een te korte laadpuls op een 74x165** langer (`laadpuls.js`). Een
  condensator van CS naar PL, met een weerstand van PL naar VDD, maakt op de dalende flank een laadpuls van een paar
  microseconden; zo zitten C3 op musicbrain-gatein8 en C9 en C18 op de busboards. In het echt is dat genoeg, maar live
  valt de puls tussen twee monsters en in ngspice volgt het geheugen van het model met 20 µs. Gemeten op gatein8: bij
  2,2 µs leest live 12 van 200 keer goed en ngspice nooit, vanaf 30 µs altijd. De vertaler rekent zo'n condensator
  daarom met R × C = 60 µs.
  - Het schema verandert niet. Het simulatiepaneel noemt het onder *Rekent anders dan op het schema*, en de melding bij
    de netlijst-export ook (`aangepast`).
  - Alleen als het eenduidig is: één condensator op PL, niet naar aarde of de voeding (dat is een filter).
  - De eerste klok moet in de simulatie minstens 50 µs na de dalende flank van CS komen.

  Ook sinds 1.50.0: **de voedingslijn** (`voedingsdelen.js`). Deze onderdelen werden overgeslagen, waardoor de
  rail erachter onderbroken was.

  | Onderdeel | Model op hoofdlijnen |
  |---|---|
  | R-78 (R-78E5.0-0.5) | Schakelende regelmodule: vaste uitgang, heeft 2 V verschil nodig (de 1 A-versie in het echt 3 V); neemt vermogen op (rendement vast 90 %, in het echt 82 tot 93 %), niet de uitgangsstroom |
  | TPS561201 … TPS563208 | Buck-regelaar met spoel en deler op het schema, gemiddeld gerekend: geen schakelrimpel, VFB op 0,768 V, EN zet hem uit |
  | Zekering (soort *zekering*, of de naam FUSE) | 0,1 Ω; hij smelt niet |
  | Ferrietkraal (naam FERRIET of Ferrite…) | 0,1 Ω; hij dempt pas boven 1 MHz |

  Sinds 1.51.0 (25-12) rekent **een relais** (`relais.js`): het soort *relais*, of een onderdeel dat RELAY, RELAIS,
  EE2-, TQ2-, G5V- of G6K- heet. De spoel is een weerstand met zelfinductie (140 mW bij de nominale spanning: 1029 Ω
  bij 12 V; de spanning komt uit de typenaam, anders 12 V). Het anker trekt aan boven 65 % van de nominale stroom,
  valt af onder 25 % en loopt 2 ms achter; de richting van de stroom maakt niet uit. In rust ligt COM aan NC,
  aangetrokken aan NO (0,1 Ω). De pootjes gaan op naam: COIL+ en COIL− (of A1 en A2), COM1, NC1, NO1, COM2, NC2,
  NO2 (of COM, NC, NO bij één contact). Niet gemodelleerd: dender, de onderbreking tussen de contacten, en een
  bistabiel relais. Een vrijloopdiode werkt zoals het hoort: achter een ULN2803A klemt de spoel op 12,9 V. Acht
  relais met hun ULN2803A kosten live 9,5 % van de echte tijd.

  Sinds 1.63.0 (25-12) rekent **een jack met schakelcontact** (`jack.js`). Zonder plug ligt TN tegen T, RN tegen R en
  SN tegen S (0,01 Ω); met plug zijn ze los (1 GΩ). Standaard zit er geen plug in: een lege effectloop geeft het
  signaal door en een lege ingang ligt aan aarde, als het schema dat zo bedraadt. De paren volgen uit de namen van de
  pootjes, of uit de nummers als de namen leeg zijn (KiCad). Een dubbele jack (T_TOP/T_BOT, T1/T2) heeft twee plugs.
  `naarSpice` geeft per bus een regel in `bedienbaar` (`soort: "jack"`, `plug`, `pen`, `knoop`; bij een dubbele jack
  ook `element`) en leest de stand uit `stand[id].plug`. Een jack zonder aangesloten schakelcontact doet nog steeds
  niets.

  Sinds 1.64.0 (25-12) rekent **een jumper** (`jumper.js`) en is hij te bedienen als schakelaar: dicht 0,01 Ω, open
  1 GΩ. Herkend aan *Jumper* in de naam van het bibliotheeksymbool, of aan de referentie JP of SJ met een nummer (een
  pinheader met een jumper erop). Met twee pootjes is het één brug, met drie zijn het er twee, 1-2 en 2-3, elk met een
  eigen regel in `bedienbaar` (`<id>#12` en `<id>#23`, met `element`). Hij begint open, behalve als het symbool
  *Bridged* heet. Beide bruggen tegelijk dicht mag: op een soldeerjumper kan dat, en op een keuze tussen voeding en
  aarde is het dan ook echt kortsluiting. Een brug met een los einde heeft geen regel.

  Sinds 1.66.0 (26-12) rekent **een draaiknop** (encoder, `draaiknop.js`): EC11, PEC11/PEC12 en KiCads
  `RotaryEncoder(_Switch)`, op naam en op de pootjes A, B en C. De stand is een geheel getal in kwartstappen
  (`stand[id].stap`, zonder grens): 0 beide open, 1 A dicht, 2 beide dicht, 3 B dicht. In `bedienbaar` staat hij als
  `soort: "encoder"` met `stap` en `perKlik` (4, of `perklik=2` in Sim.Params). De drukknop (S1, S2) is een eigen
  schakelaar `<id>#SW` met `vasthouden: true`. De contacten stuiteren niet.

  Ook sinds 1.66.0: **de poortuitbreider MCP23017** (`poortuitbreider.js`; ook MCP23S17, MCP23008, MCP23S08, niet de
  MCP23018). Zonder firmware en zonder I2C: elk GP-pootje heeft een vaste instelling in Sim.Params, per pootje (`GPA0`),
  poort (`GPA`) of alles (`GP`): `pullup` (100 kΩ naar VDD, de standaard), `in`, `hoog` (230 Ω) of `laag` (75 Ω). De
  echte chip begint zonder pull-ups; hier staan ze aan, omdat elke firmware met knoppen ze aanzet. INTA en INTB doen niets.

  Sinds 1.53.0 (25-12) **de luidspreker** (`luidspreker.js`): een onderdeel dat *Luidspreker*, *Speaker* of
  *Loudspeaker* heet (in de waarde of de bibliotheeknaam). Het is een vervangingsschema van alleen weerstanden,
  spoelen en condensatoren: de spreekspoel (Re, met Le en zijn verliezen Rle) en daarachter de resonantie van de
  conus als parallelkring. De getallen zijn die van een 12-inch gitaarluidspreker in een open kast: resonantie 75 Hz
  (daar is de impedantie Re + Res = 92 Ω bij een luidspreker van 8 Ω), het laagst rond 400 Hz (6,5 Ω), en oplopend
  naar hoge tonen. De nominale impedantie komt uit de naam (`8 Ω`, `16R`); eigen getallen ook:
  `Luidspreker 8 Ω fs=40 Qms=3 Qes=0.4 Re=6 Le=1m`. Niet gemodelleerd: de kast, vervorming en de grens aan de
  uitslag. Het onderdeel maakt geen geluid; dat doet de luidsprekerkast in het simulatiescherm. Een definitie met
  eigen `Sim.*`-velden gaat voor. De voorbeelden *Buizenversterker* en *Eindtrap met EL34*
  gebruiken dit model sinds 1.59.0: hun luidspreker heeft de waarde `Luidspreker 8 Ω` en geen eigen definitie.

  Ook sinds 1.53.0 **de transconductantieversterker** (`ota.js`): LM13700, LM13600 en NE5517 (twee stuks met
  buffer) en CA3080. De uitgang is een stroom: de stuurstroom maal tanh((V+ − V−) / 51,7 mV); het stuurpootje ligt
  twee diodespanningen boven V−. De lineariserende diodes van de LM13700 zijn echte diodes van *diode bias* naar de
  ingangen: met stroom erdoor is de ingang lineair voor grotere signalen. De buffer volgt zijn ingang 1,2 V lager.
  Niet gemodelleerd: de grens van de uitgang bij de voeding, ingangsstroom, offset en ruis; de buffer kan ook
  stroom opnemen. Een LM13700 met beide helften in gebruik kost live ongeveer 3 % van de echte tijd.

  Sinds 1.54.0 (25-12) **JFET's op typenaam** (`jfet.js`): J201, J202, J111, J112, J113, 2N5457/58/59,
  2N5484/85/86, 2N5951/52/53, MPF102, 2N3819, BF245A/B/C, 2SK30, en P-kanaal J175, J176 en 2N5460/61/62 (ook met
  MMBF, PN of SST ervoor). Het is de JFET van SPICE: I = BETA·(Vgs − VTO)², met BETA = Idss / VTO². De getallen
  zijn een **gangbaar exemplaar binnen het bereik van de datasheet**, waar het kan het midden (op 25-12 per type
  naast de datasheets gelegd; de uitzonderingen staan bovenin `jfet.js`). JFET's spreiden sterk (een J201 knijpt af tussen −0,3 en
  −1,5 V), en een phaser of een voorversterker is vaak op uitgezochte exemplaren afgeregeld: zet dan de gemeten
  waarden in de naam, `2N5952 Vp=-2.1 Idss=5m`. Niet gemodelleerd: capaciteiten, ruis en temperatuur.

  Sinds 1.55.0 (25-12) **een diode op haar typenaam** (`diodes.js`, gebruikt door `spice.js`). Tot dan rekende
  elke diode zonder eigen model als dezelfde ideale siliciumdiode (`DSTANDAARD`); dat blijft zo voor een onbekende
  naam. Eigen `Sim.*`-velden of een definitie met een model gaan voor.

  | Familie | Herkend aan | Spanning bij 1 mA |
  |---|---|---|
  | Signaaldiode | 1N4148, 1N914, 1N4448, BAV…, BAS16 | 0,58 V |
  | Gelijkrichter | 1N4001 … 1N4007, 1N5400 … 1N5408, UF400x | 0,57 V |
  | Schottky | BAT41 … BAT48, BAT85, 1N5711, SD101, of de naam Schottky | 0,25 V |
  | Schottky (vermogen) | 1N5817 … 1N5822, SS12 … SS36 | 0,13 V |
  | Germanium | 1N34A, 1N60, 1N270, OA…, AA1xx | 0,29 V |
  | Zener | 1N4728 … 1N4752, 1N5221 … 1N5250, MMSZ52xx; of de spanning in de naam: BZX55C5V1, BZX79-C12, ZPD6.2, "Zener 9V1" | slaat door op haar spanning (bij 5 mA) |

  Niet gemodelleerd: capaciteit, hersteltijd en temperatuur; binnen een familie is elke diode gelijk. Sinds
  1.62.0 met serieweerstand (0,6 Ω bij de signaaldiode, 5 Ω bij de Schottky, 7 Ω bij germanium, 2 Ω bij een
  zener): bij grotere stromen loopt de spanning verder op, zoals bij een echte diode. In 1.55.0 ontbrak hij,
  omdat de live kern er bij het draaien aan een potmeter door van vorm wisselde; dat is in de kern opgelost.

  Sinds 1.57.0 (25-12) **de emmertjeslijn (BBD) en haar klokchip** (`bbd.js`): MN3004 … MN3009 (P-kanaal, −15 V),
  MN3204 … MN3209 (N-kanaal, 4 tot 10 V), ook als V3207 of BL3208, en de klokchips MN3101 en MN3102. De pootjes
  gaan op naam (GND, CP1, CP2, IN, VGG, VDD, OUT1, OUT2; OX1, OX2, OX3), want de MN3005 is anders genummerd.

  **De klok is een spanning, geen reeks pulsen** (keus Mark, 25-12). Een emmertjeslijn loopt op 10 tot 200 kHz en
  dat volgt de simulatie op 48 kHz niet. Op het kloknet staat daarom een gelijkspanning die de klokfrequentie
  voorstelt: **1 V = 100 kHz**, ten opzichte van GND. De klokchip zet haar op CP1 en CP2, de emmertjeslijn leest
  haar van CP1. Een bron of een opamp op CP1 werkt ook.

  | Onderdeel | Model op hoofdlijnen |
  |---|---|
  | Emmertjeslijn | Vertraagt trappen / (2 × klok): 1024 trappen op 40 kHz is 12,8 ms. Beweegt de klok, dan schuift de toonhoogte mee. Het signaal wordt afgekapt buiten 0,4 tot 0,8 keer de voeding (vanaf GND): zet het op de voorspanning van de chip. OUT1 en OUT2 zijn gelijk |
  | Klokchip | Een echte oscillator met de R (van OX2) en de C (van OX3) op het schema naar het knooppunt aan OX1, 1024 keer te traag gerekend. Een meter zet de echte frequentie, gedeeld door twee, als spanning op CP1 en CP2. Een potmeter als R of een stroom in het knooppunt verzet de klok. VGG is 14/15 van VDD |

  **Alleen live.** ngspice kent geen vertraging die meeloopt: daar is de emmertjeslijn een vaste vertraging op
  40 kHz en geeft de klokchip altijd 0,4 V. De live uitkomst is getoetst tegen een eigen berekening
  (`bbd.test.js`), niet tegen ngspice. De klokfrequentie tegen de datasheets: MN3102 op 5 V met 100 kΩ en 100 pF
  30 kHz (grafiek: 32), met 20 kΩ 130 kHz (grafiek: 160); MN3101 op −15 V met 100 kΩ en 100 pF 33 kHz (tabel: 26).
  Niet gemodelleerd: de trapjes en spiegelfrequenties van het bemonsteren op de klok, ruis, een eigen oscillator op
  OX1. Op OX3 staat een spanning zonder betekenis (duizenden volts): zo lijkt de condensator 1024 keer groter. De
  klok volgt een draai aan de knop na een halve periode van de vertraagde oscillator (13 ms bij 40 kHz). Een
  klokchip met een emmertjeslijn kost live 2,3 % van de echte tijd.

  Een pin zoekt eerst op zijn naam en daarna op een tweede naam (`anders`, met `mits` als voorwaarde):
  "A" is bij KiCad het gemeenschappelijke pootje van de 4051 en bij de CD4051 een keuzelijn. Een FET,
  een transistor met meer dan vier pootjes of een diode op meer dan twee netten **zonder** model wordt
  overgeslagen met de reden; tot 1.42.0 rekende die stil als NPN of als één diode.
- **De buizenversterker heeft knoppen en een uitgang** (1.42.0, vraag Mark 23-12). Vier blokken:
  *Voorversterker* (V1a, Drive, V1b: samen één ECC83), *Toonregeling* (Bas, Midden, Hoog en Volume; het
  passieve netwerk van gitaarversterkers), *Eindtrap* met poort UIT, en *Voeding*. De luidspreker LS1
  staat op het blokschema; één kant van de secundaire wikkeling ligt aan aarde. R6 en C6 filteren de
  voeding van de voorversterker, anders versterkt V1b de rimpel van B+ mee. Alle potmeters: einde 1 aan
  aarde (of kortgesloten), dus stand 0 is dicht; hun verloop is lineair, dat van echte volumeknoppen
  meestal logaritmisch. Knoppen halverwege, 50 mV top bij 1 kHz: 2,92 V effectief (1,1 W) in ngspice en
  live; Drive en Volume open geven bij 10 mV al 4 V. Zonder signaal 17 mV brom. De losse triodetrap en
  eindtrap houden hun schakeling, dus de binnenkanten zijn nu eigen beschrijvingen in `schakelingen.js`.
- **De buizenversterker rekent als geheel** (1.41.0; `voorbeelden/eindtrap.js`, voorstel SIMSCH 23-12). De
  eindtrap, de voeding en de luidspreker hebben een definitie met een model:
  - *EL34*: pentode naar Koren; kG1 en kG2 zijn op het gegevensblad gekozen, want de EL34 staat niet in zijn
    tabel. Bij 250 V en −13,5 V: 100 mA anode, 14,9 mA schermrooster, 12,6 mA/V (blad 100, 14,9 en 12,5);
    bij −14,5 V 82 mA waar het blad 70 noemt.
  - *GZ34*: driehalvemachtswet, k = 1,21 mA/V^1,5. 2× 400 V bij 250 mA geeft 406 V (blad 400), met
    smoorspoel 325 V (blad 326). Geen opwarmtijd.
  - *Transformatoren*: gekoppelde spoelen met koperweerstand. De waarden zijn aannamen; geen verzadiging.
  - *Luidspreker*: tot 1.59.0 een weerstand van 8 Ω, nu het ingebouwde model (zie hierboven). De getallen hieronder
    zijn gemeten met de weerstand. *Lichtnet* (symbool `wisselbron`): 230 V, 50 Hz.
  In het voorbeeld van de voeding is R1 1 kΩ (was 4k7): anders zakt B+ onder de eindtrap te ver in. In ngspice:
  B+ 302 V, en 0,2 V top op IN geeft 6,5 V effectief op 8 Ω. De live motor
  (met `atan`, 23-12, CC-SPICE) geeft hetzelfde: 6,49 V en B+ 302 V. De modellen worden nog door een kenner beoordeeld.
- **Kan dit onderdeel rekenen?** (1.40.0; `simulatieStand.js`, vraag Mark 23-12). De inspector toont bij
  een onderdeel de alleen-lezen regel *simulatie*: waaruit het rekent (model uit definitie ECC83, ingebouwd
  model CNT4017, eigen Sim-velden of het standaardmodel) en of dat ook live kan, of "doet niet mee" met de
  reden. Het onderdeel gaat daarvoor los door dezelfde vertaler en de afleiding van de live motor, met aan
  elk pootje een eigen net; de regel gaat dus over het model en niet over de bedrading.
  De verwijzing `data.definitie` is `{profielId, elementId}`; de kiezer leest ook een kaal id, zoals oudere
  projecten het hebben (`verwijzingUit` in `studio/elementVerwijzing.jsx`).
- **Buizen rekenen: de ECC83** (1.39.0; `voorbeelden/ecc83.js`, voorstel SIMSCH 21-12). De triodetrap
  heeft een onderdeeldefinitie *ECC83* met het model van Norman Koren (1996; 12AX7: mu 100, ex 1,4,
  kg1 1060, kp 600, kvb 300, rgi 2k), geschreven met één stroombron. Pinnen A, G, K (`Sim.Pins 1=A 2=G
  3=K`). De voeding heet `+250V`, zodat de simulatie er een bron op zet; in het blokschema van de
  buizenversterker heet hetzelfde net B+ (`alsBinnenkant` met `hernoem`). In ngspice bij 1 kHz: anode in
  rust 170 V, kathode 1,2 V, 58 keer bij 0,1 V top, scheef afknippen met roosterstroom bij 2 V top. De
  live motor rekent het model ook (sinds 22-12, CC-SPICE: `ln`, `sqrt`, `pow`) en geeft dezelfde 170 V en
  58 keer. De ECC84 heeft nog geen model.
  Een spec van een voorbeeld kan nu `definities` dragen (onderdeel → definitie met `sim` en `simModel`).
- **Tekstkleur in een symbool** (1.38.1; `opVlak.js`). In het donkere thema is het canvas donker en een
  chip licht. Een tekst waarvan het midden op een gevuld vlak van het symbool ligt (een pinnaam, of de
  waarde in de chip) krijgt `thema.inktOpVlak`; de rest, zoals de naam ernaast, `thema.inkt`. De plek
  telt en niet de rol, want een KiCad-symbool kan ook open zijn.
- **Functie van een onderdeel** (1.38.0; `functie.js`, vraag Mark 17-12). De naam blijft de
  referentie (P1); wat het onderdeel doet ("attack") staat in de eigenschap *functie* en komt als
  label bij naam en waarde. De plek volgt uit die van naam en waarde, of uit KiCad als het symbool
  daar een zichtbaar veld `Functie` heeft. In KiCad is het een eigen, zichtbaar veld, heen en terug.
  Bij opnieuw importeren wint dat veld, ook als het leeg is; heeft het symbool het veld niet, dan
  blijft wat in Omnium staat. De netlijst verandert er niet van.
- **Gedrag als toestandsdiagram** (1.37.0; `digitaleChips.js`, plan Digitale onderdelen stap 3a,
  vorm afgestemd met SIMSCH). Een onderdeeldefinitie kan naar een toestandsdiagram (profiel
  statemachine) wijzen: eigenschap *gedrag (toestandsdiagram)*, plus *schmitt-trigger op* (bv.
  `clk`). De live motor rekent de chip dan uit dat diagram; **het gedragsmodel in de netlijst blijft
  het contract** en ngspice rekent dat (besluit Mark 14-12). Signaalnamen in het diagram zijn de
  poorten van het subcircuit in kleine letters: wat het diagram zet is een uitgang, wat het alleen
  leest een ingang, wat het zet maar geen poort is een eigen variabele. Het diagram hoort bij het
  subcircuit waarvan de poorten passen (de 4013: per helft). `digitaleChips(elements, netlijst,
  modelVan)` geeft `{chips, meldingen}` voor `leidAf(…, {chips})`; wat niet lukt wordt een melding
  en die chip rekent uit zijn gedragsmodel. Staat de definitie in een gebruikt project, dan staat
  een diagram zonder project daar ook. De diagrammen van de 4017 en de 4013 staan in
  `voorbeelden/toestandsdiagrammen.js`; de toets legt elk in de live motor naast het gedragsmodel in
  ngspice. Een nieuwe chip vroeg geen werk aan de motor.
  Op app staan de 4017 en de 4013 (uit KiCad `4xxx`) met hun toestandsdiagram in de
  **basisbibliotheek**, map Bibliotheek/Logica/4xxx (16-12, akkoord Mark): de definities wijzen naar
  `{profielId: "statemachine05", diagramId: "gedrag-4017" | "gedrag-4013"}`, de 4017 met
  schmitt-trigger op `clk`. Voorbeeld: *Deler met een 4013* (`deler-4013`, Digitale schakelingen):
  de klok van de sequencer en een 4013 die door 2 en 4 deelt; zijn definitie wijst naar
  `gedrag-4013` in de basisbibliotheek (`BASISBIBLIOTHEEK` in schakelingen.js).
  De LM311 heeft een **reactietijd** van 5 µs (1.35.2; trager dan echt, ~200 ns, maar niet ver
  onder de stap van de live motor), een zwakke vergrendeling tegen klapperen, en hij staat **de
  eerste 20 µs uit** (1.36.1): een oscillator met een integrator heeft zijn werkpunt precies op de
  omslag en bleef daar in ngspice staan; nu loopt hij meteen aan, ook een trage klok van seconden. Ngspice en live geven dezelfde toon (binnen
  ~1 %, getoetst van 96 tot 950 Hz). De
  pootjes gaan **op naam** naar het model (`Y0`, `X0` of `CH0`; streepjes erboven tellen niet), niet
  op nummer (behalve de 4013, zie boven). Een **DAC** (AD5724/34/54, DAC088/108/128S085) staat op de grens met de software: elke
  aangesloten uitgang wordt een spanningsbron met de sleutel `U31.VOUTA`. De waarde komt uit
  `naarSpice(…, { stuur })` (een getal of een bronvorm als `PWL(…)`), anders uit `Sim.Params` van
  het onderdeel (`VOUTA=2.5`), anders 0 V; `naarSpice` geeft de lijst terug als `stuurbaar`. De
  modellen zijn zelf geschreven uit het gedrag in de datasheet (geen fabrikantmodel) en met ngspice
  nagerekend; het is gedrag op hoofdlijnen. Een model in de definitie gaat altijd voor. Sinds
  1.26.1 schakelen de multiplexer en de comparator met een gestuurde geleiding (een SW-schakelaar
  stond in een AC-analyse niet aan), en krijgt elke netlijst `.options rshunt=1e12`: een open
  ingang breekt het werkpunt dan niet. Sinds 1.26.2 volgen de ingebouwde modellen voor transistor,
  diode en led de **naam** van het pootje (B, C, E; A, K) en pas daarna het nummer van KiCad: een
  symbool dat hier getekend is nummert anders (transistor 1=B 2=C 3=E, led 1=A 2=K). Nog niet:
  het omzetten van SPI- of I2C-berichten naar die spanningen (wacht op de berichten uit de
  firmware), en chips van één project (bv. de SSI2140: die hoort in de bibliotheek van dat project).
- **Zichtbare simulatie** (1.27.0; activiteit *Simulatie* → *Schakeling*). Kies een schema en een
  duur en druk op *Simuleer*: de schakeling wordt in de tijd doorgerekend en elke **led licht op**
  in de tekening, naar de stroom erdoor (vol vanaf 5 mA), met een tijdbalk en afspelen; rechts de
  leds en de spanningen op het gekozen tijdstip. Onder de motorkap:
  - `simulatie/transient.js` (puur): de netlijst uit `naarSpice` met een bron op elk voedingsnet
    waarvan de naam een spanning noemt (`+9V`, `-12V`, `+3V3`), `.tran` en de stroom door elke
    led; de uitkomst op een vaste tijdstap; de sterkte per led.
  - `simulatie/spiceMotor.js` en `spiceWorker.js`: ngspice als WASM (pakket `eecircuit-engine`,
    MIT) in een Web Worker. Het pakket is 20 MB en wordt pas geladen bij de eerste run; alleen
    het scherm (`studio/activities/simulatieSchakeling.jsx`) importeert het, dus het komt niet
    in de bundel van de render-service.
  - `simulatie/toestandsmodel/` (puur, zonder afhankelijkheden): de tweede rekenmotor voor live
    rekenen (ADR-0019, voorgesteld). Netlijst in, tussenvorm (JSON) uit, en daaruit een kern in
    JavaScript die ook in een AudioWorklet draait, beginnend in het werkpunt; zie de
    [README](simulatie/toestandsmodel/README.md) daar.
  - `simulatie/narekenen.js` (puur): een live run naast ngspice leggen. Dezelfde netlijsten (het begin,
    en bij elke bediening die met de nieuwe stand) gaan door ngspice, elk stuk vanaf de
    knoopspanningen van het vorige; `verschil` geeft per vector het grootste en het gemiddelde
    verschil. In het scherm: de knop *Vergelijk met ngspice* bij Live; ngspice staat dan gestippeld
    in de metergrafiek.
    Elk stuk begint voor ngspice op t = 0; `verschuifBronnen` zet de bronnen die in de tijd lopen (de toon,
    het lichtnet) op het punt van hun golf waar de live run is. Tijdens het narekenen loopt een teller mee
    (het percentage verspringt per stuk) en *Stop* breekt het af (`breekSpiceAf` gooit de worker weg).
    **Grenzen (24-12-2026):** een stuk begint met alleen de knoopspanningen (`.ic`), dus zonder de stromen
    in spoelen en transformatoren: na een bediening wijkt ngspice bij een schakeling met een trafo eerst
    af en kan het traag worden. En het tijdstip van een bediening is dat van het scherm; de kern past haar
    enkele tientallen ms later toe. Het verschil vóór de eerste bediening is dus het betrouwbaarst.
  - Overbemonsteren (keuze *Fijner* bij Live): de kern rekent intern op vier keer 48 kHz en filtert
    terug; nodig voor een filter dat hoog zingt. `liveOpzet` geeft de factor door aan de kern, in de
    pagina en in de worklet (die alleen de knoop filtert waar je naar luistert).
  - De motor leest alleen ASCII: de netlijst gaat zonder streepjes en µ naar de worker.
  **Bedienen** (1.28.0): een schakelaar met twee pootjes en een potmeter staan in de zijbalk onder
  *Bediening* (een vinkje, een schuif); een schakelaar zet je ook om door erop te klikken in het
  schema. Na elke wijziging wordt opnieuw gerekend en loopt het afspelen door. In de netlijst:
  `naarSpice(…, { stand: { <element-id>: { dicht, pos } } })`; een schakelaar is open 1 GΩ en dicht
  0,01 Ω (zonder stand: open), een potmeter twee weerstanden rond de loper. Een **dubbele
  potmeter** (1.35.0: twee potmeters op één as, voor stereo of de twee weerstanden van een filter)
  wordt vier weerstanden op één stand: `R<ref>A_a/_b` en `R<ref>B_a/_b`, met één regel in
  `bedienbaar` (soort potmeter) en dus één knop. Zijn pootjes gaan op nummer, zoals
  `Device:R_Potentiometer_Dual` van KiCad: 1-2-3 helft A met de loper op 2, 4-5-6 helft B met de
  loper op 5; het symbool heet zo ook naar KiCad en terug. Het vermogen geldt per helft (twee
  grenzen, A en B). `R_Potentiometer_Dual_Separate` (twee eenheden) leest de lezer nog als twee
  potmeters. De **led kleurt zelf**
  (de driehoek van zijn symbool, dof als hij uit is) met een gloed erachter. Het tekenen over het
  diagram gaat via `studio/activities/simulatieTekens.js` (gedeeld met de proces-simulatie).
  **Meten** (1.29.0): klik in het schema op een draad, pootje of net en er staat een **meter**
  met de spanning op die plek; onder het schema loopt de lijn in de tijd, rechts staat de waarde.
  Nog een keer op dezelfde knoop haalt de meter weg; meters blijven staan als je opnieuw rekent.
  `naarSpice` geeft daarvoor `knoopVan` terug (pootje, net en draad op id → knoop); `spanningVan`
  in `simulatie/transient.js` leest de spanning uit de uitkomst (aarde is 0 V).
  **Voorbeelden naar KiCad** (1.32.1). Een onderdeel uit een voorbeeld (`voorbeelden/bouw.js`)
  draagt nu zijn stand (`data.stand`) en, als zijn symbool niet het standaardsymbool van de soort
  is, de naam van de variant uit `voorbeelden/symbolen.js` (`data.symboolVariant`: `elco`, `zener`,
  `pnp`, `ne555`, …). `symboolVoor` (plaats.js) neemt die variant; in KiCad heet het symbool dan
  `Omnium:sym_<variant>`. Daarmee kan zo'n onderdeel ook draaien en spiegelen. Alle voorbeelden
  gaan zonder melding naar KiCad; de buizenversterker met zijn blokken als vijf bestanden
  (1.34.0, zie *Terug naar KiCad*). Een voorbeeld dat al in een project staat, krijgt dit pas als het opnieuw
  wordt neergezet.

  **Naar KiCad** (1.32.0, `kicad/simVelden.js`). Wat hier als model bij een onderdeel of zijn
  definitie gekozen is, rekent ook in KiCad: de export schrijft de `Sim.*`-velden op het symbool,
  bij een nieuw onderdeel en bij een geïmporteerd (erbij, een andere tekst, of weg). Heeft de
  definitie een eigen modeltekst (`simModel`), dan gaat die als `<naam>.lib` naast het schema mee
  (`bijlagen` van `exporteerKicad`; de Studio geeft dan een zip) en wijzen `Sim.Library` en
  `Sim.Name` ernaar. Een subcircuit zonder pinnenlijst krijgt zijn pinnen op volgorde van de
  pootjesnummers; een `.model` voor een diode of transistor op de naam van het pootje (A K,
  C B E). Getoetst met kicad-cli 10: de SPICE-netlijst van KiCad neemt het model en het bestand
  over. De standaardmodellen hieronder gaan **niet** mee: dat zijn aannames van onze netlijst.
  **Standaardmodellen** (1.31.0). Een onderdeel zonder eigen model (`Sim.Name`, `simModel`)
  rekent met een standaardmodel uit `spice.js`:
  - **led**: per kleur een diode met de doorlaatspanning bij 10 mA (infrarood 1,2 V, rood 1,8 V,
    oranje en geel 2,0 V, groen 2,1 V, blauw en wit 3,0 V; onbekende kleur rekent als rood). De
    kleur komt uit de waarde of de bibliotheeknaam (`ledModel`). In sperrichting slaat hij bij
    5 V door.
  - **transistor**: `NPN(bf=200)` of `PNP(bf=200)` (PNP bij de variant `pnp`, een KiCad-symbool
    Q_PNP_… of een bekend PNP-typenummer zoals BC557; `isPnp`), plus een diode naast de basis-emitterovergang
    die bij 6 V sperspanning doorslaat (`EB_DOORSLAG`; een BC547 doet dat ook). Het
    transistormodel van SPICE kent die doorslag zelf niet.
  - **diode**: `DSTANDAARD` (ongeveer 0,7 V).
  **Grenswaarden** (1.33.0, `grenswaarden.js`): wat een onderdeel hooguit verdraagt. Twee bronnen:
  - de **onderdeeldefinitie**: het compartiment `grenswaarden`, één regel per grens uit de
    datasheet, met naam (VEBO), grootheid (spanning, stroom of vermogen), de grootte ("6 V",
    "100 mA", "1/4 W") en de pootjes. Een spanning staat van het ene pootje naar het andere
    (VEBO: van E naar B; zonder tweede pootje ten opzichte van aarde) en geldt in die richting,
    tenzij "in beide richtingen" aan staat; een stroom loopt door één pootje;
  - het **onderdeel zelf**: het vermogen van een weerstand of potmeter, de maximale spanning van
    een condensator, de maximale stroom van een spoel (de velden die er al waren).
  `naarSpice` geeft ze terug als `grenzen`: per grens het onderdeel, de grootte in volt, ampère
  of watt, en waar hij in de netlijst te meten is: `plus` en `min` (knopen) voor een spanning,
  `vector` voor een stroom (`@qt1[ic]`, `@rr1[i]`, `@dd1[id]`, `ll1#branch`; de simulatie moet
  hem met `.save` bewaren), `delen` (knopen en ohm) voor het vermogen van een weerstand.
  `meetGrenzen(grenzen, spanning, stroom)` rekent ze na op één moment en zegt per grens de waarde
  en of hij overschreden is; een grens die niet te meten is (het vermogen van een transistor, een
  stroom zonder bewaarde vector) krijgt waarde `null`, niet "goed". De waarschuwing op het scherm
  is aan de simulatie. Grenswaarden gaan niet naar KiCad: KiCad heeft er geen plek voor.
  **Bewaren** (1.30.0): na een run staat er *Bewaar run*. De run gaat als één registratie naar
  het register (domein `simulatie`; plan *Simulaties bewaren in het register*): soort, project,
  het schema als scenario (zolang er geen scenario boven staat), motor, begin, rekentijd,
  gesimuleerde tijd en de eindstand van de leds; twee **modeldelen**, elk herkend aan zijn hash:
  het schema zoals het was op het moment van rekenen (`runModeldelen.js`: onderdelen, pootjes,
  draden en netten, zonder tekening) en de standen van schakelaars en potmeters; en als
  **bestand** de netlijst en de golfvormen (CSV). Een stand die het register al kent wordt
  hergebruikt, dus tien runs op hetzelfde schema bewaren dat schema één keer. De recordvorm
  staat in `src/simulatie/runRecord.js` en is voor elke soort run gelijk; de aanroepen in
  `src/studio/simulatieOpslag.js`; de knop in `studio/activities/simulatieSchakelingBewaren.jsx`.
  **Een run die doorloopt** (13-12, sinds de simulatie tijdens het afspelen bijrekent): de
  gesimuleerde tijd is het eind van de uitkomst (`gerekendTot`), niet de lengte van het eerste
  stuk. Elke vervolg-netlijst krijgt op haar tweede regel van wanneer tot wanneer ze gold; wie
  narekent, rekent haar over dat interval (de `.tran`-duur erin is de stuklengte van toen). Een
  narekening kan een fractie afwijken van de bewaarde golfvorm, omdat de Studio per stuk
  herstartte. Loopt een bewaarde run daarna vanzelf door, dan staat er *Bewaar opnieuw*. Een
  run op de **live motor** heet in het register `toestandsmodel (Omnium, live, … Hz)`; zijn
  netlijsten hebben geen begintoestand en zeggen dat ze niet los na te rekenen zijn.
  **Een ijking** (14-12, verzoek SIMSCH: de stemtabel cv → frequentie, `s.ijking`) gaat mee als
  `<naam>.ijking.json`, met `gebruikt`: soort `invoer` als de midi via de tabel stuurt, anders
  `overig`.
  **Chips uit een toestandsdiagram** (17-12, verzoek SIMSCH): de netlijst bevat alleen het
  gedragsmodel, dus bij een live run gaat het diagram waaruit een chip rekende mee als modeldeel
  (rol `onderdeeldefinitie`; `diagramSubject` in `runModeldelen.js`: toestanden en transities met
  hun volgorde, zonder tekening). `<naam>.chips.json` noemt per subcircuit het onderdeel, de
  verwijzing, de vertaling die de motor rekende en de meldingen; soort `invoer`, of `overig` als er
  alleen meldingen zijn. `diagramUitSubject` maakt er weer een leesbaar model van.
  Nog niet: eerdere runs teruglezen en vergelijken, verwachtingen, de rest van een
  onderdeeldefinitie uit een gebruikt project als modeldeel.
  Nog niet: bedienen terwijl de tijd loopt (nu rekent elke wijziging de hele duur opnieuw),
  stimuli in de tijd, een stroommeter, andere zichtbare onderdelen dan de led, een scenario als
  bron, en het bewaren van een run. Plan: *Simulatie van software en
  hardware* §5.9.
- **Binnenkant uit de bibliotheek** (1.24.0). Komt de definitie uit een gebruikt project, dan
  krijgt een geplaatst onderdeel de binnenkant als `{projectId, profielId, diagramId}`
  (`binnenkantVoorOnderdeel`); een oude kale id wordt bij *Bijwerken* omgezet. De Studio opent dat
  diagram alleen-lezen (OMNIUM-UI, `openVerwijzing` in studio/doorklik.js).
- **Patronen** (1.23.0; *Patronen netjes zetten (heel diagram)*, of *In patroon zetten* op een
  onderdeel of selectie; `patronen.js`). Mark 12-12: veelvoorkomende stukjes steeds hetzelfde
  tekenen. Herkend aan de netlijst, voor onderdelen met twee pootjes:
  1. naar aarde of voeding: staand, aarde onder (voeding boven);
  2. ingangsweerstand (één pootje hangt alleen aan een label): liggend, het label aan de kant weg
     van waar het andere net heen gaat;
  3. condensator tussen twee pootjes van dezelfde chip: staand, de hoogste chippoot boven. Een
     weerstand tussen twee chippoten (R106 van OUT2 naar IN2) blijft zoals hij ligt.
  Wat al goed staat blijft staan; een gedraaid onderdeel dat dan over een ander ligt schuift opzij,
  en de draden gaan opnieuw. Op stem1 van VCF8: tien weerstanden en condensatoren naar aarde staan
  nu staand met de aarde eronder.
- **Los symbool per groepje** (1.22.0; op aarde en voeding, en "Aarde en voeding per groepje
  (heel diagram)"): Mark 12-12, "de aarde losknippen en bij elk groepje los zetten; dat scheelt
  lijnen". Pootjes op hetzelfde net binnen vijf keer de steek van elkaar (ketting na ketting)
  vormen een groepje en delen één symbool, onder het groepje (aarde) of erboven (voeding), op de
  eerste vrije plek; daarna gaan hun draden opnieuw (`symboolPerGroepje`). Het blijft één net.
- **Los symbool bij elk pootje** (`acties` op aarde en voeding, en "Aarde en voeding los bij elk
  pootje (heel diagram)" in het menu Schakeling; `symboolPerPootje` in `bedraad.js`, 1.18.0): elk
  pootje op aarde of voeding krijgt een eigen symbool vlak naast zich (aarde eronder, voeding
  erboven; bij een pootje dat opzij wijst met één knik), en de lange draad die alles verbond
  verdwijnt. Staat er al iets, dan schuift het symbool verder naar buiten. Alleen de tekening
  verandert; zo tekent KiCad aarde en voeding ook.
- **Onderdelen uit elkaar** (1.21.0): *Onderdelen uit elkaar (heel diagram)*, of *Uit elkaar
  schuiven* op een onderdeel of selectie. Wat over een ander onderdeel heen ligt (vaak na een
  import uit een gegenereerd KiCad-schema) schuift naar de dichtstbijzijnde vrije plek, in stappen
  van de steek van de pootjes en met een raster afstand; het grootste blijft staan, de kleinere
  wijken. Labels en symbolen aan de pootjes schuiven mee; daarna gaan de draden opnieuw
  (`schuifUitElkaar`). Op stem1 van VCF8 lagen 10 van de 39 onderdelen op een ander, daarna geen.
- **Draden van een selectie opnieuw** (1.20.0): selecteer onderdelen en/of netten, rechtsklik,
  *Draden opnieuw leggen*. De netten aan die onderdelen gaan in één ronde opnieuw, met een schone
  lei en van klein naar groot, zoals bij het hele diagram; de rest van het diagram blijft liggen
  (`legSelectieOpnieuw`, via het M3-veld `ctx.selectie`). Onderdelen die over elkaar heen liggen
  (zoals op stem1 van VCF8 uit de import) haalt dit niet uit elkaar: dat blijft opstellen.
- **Ruimte tussen de lijnen** (1.19.0): "Draden opnieuw leggen (heel diagram)" zet eerst de
  pootjes (het onderdeel schuift hooguit een halve rasterstap) en de punten en labels van netten op
  het raster. Een draad die naast het raster ligt telt voor de router niet mee, en dan legt hij er
  een ander net vlak naast; de MusicBrain-schema's lagen 1,1 eenheid naast het raster. De router
  houdt bovendien liever twee cellen afstand van een draad van een ander net die dezelfde kant op
  loopt (`OP_TWEE`; pal ernaast kost al `NAAST`). Gemeten op zeven MusicBrain-bladen: hoeken
  2293 → 71, kruisingen 54 → 12; op stem1 draden op 20 eenheden van een ander net 257 → 111.
- **Draden liggen recht** (`route.js`, `legDraden`): het profiel legt de draden zelf, per
  voorkomen van een net; de uitkomst staat als knikken op de draad en als plek van het netpunt
  (weergave). Een net met twee draden is één draad van pootje naar pootje (recht, L, Z, U of een
  omweg) en het punt ligt onzichtbaar op die draad. Bij drie of meer ligt het punt vast en loopt
  elke draad er recht of met één hoek naartoe. Gebeurt bij een draad trekken, aftakken, draaien,
  na verplaatsen (hook `naVerplaatsen`, sinds 1.3.0; versleep je het punt van een net zelf, dan
  blijft het liggen) en met **Draden opnieuw leggen** (rechtsklikmenu van een net of een
  onderdeel). Zelf getekende hoeken blijven tot je een van de onderdelen verplaatst. Het raster
  staat vast aan (`rasterVast`) en een draad heeft geen lijnvorm-menu (`lijnVast`).
- **Om onderdelen heen** (`router.js`, sinds 1.4.0): het diagram is een veld van cellen van
  10 px; een draad zoekt de goedkoopste haakse weg. Een onderdeel en een aarde- of
  voedingssymbool zijn dicht. Een draad van een ander net mag je haaks kruisen, maar je loopt er
  niet overheen en buigt er niet op af. **Kruisen is geen verbinding, een stip wel; er zijn geen
  bruggetjes.** Een net met drie of meer draden ligt als een boom: elk volgend pootje zoekt de
  kortste weg naar wat er van het net al ligt, en de draden van één net liggen over elkaar. Op
  elke aftakking tekent het net een stip (`splitsingen` in `vormen.js`, uit de ligging van de
  draden). Het punt van het net blijft liggen waar het lag; alleen **Draden opnieuw leggen**
  mag het naar de eerste aftakking verhuizen. Zet je een onderdeel op een draad van een ander
  net, dan gaat die draad ook opnieuw. *Schakeling → Draden opnieuw leggen (heel diagram)*
  (`legAlleDraden`, sinds 1.4.1) legt alles opnieuw vanaf een schone lei, korte netten eerst. Sinds
  1.6.1 is dat een handeling van het diagramtype (`acties`): ook in het rechtsklikmenu van het
  lege canvas, en aan te roepen door de assistent en de MCP. Vindt de router geen weg, dan valt het profiel terug op
  de eenvoudige route van `route.js`. Meer: zie `docs/plans/2026-12-09 Schakeling — draden leggen (plan).md`.
- **Weghalen**: Ctrl+Delete op een onderdeel neemt zijn pootjes mee en een naamloos net waar
  niets meer aan hangt (hook `naVerwijderen`). Een net met draden eraan blijft bij Delete op het
  diagram staan (`vanDiagram: "nietMetLijnen"`).

De regels van de aansluiting staan tekenen van pootje naar pootje toe; in het model loopt ze
altijd van pootje naar net. Een aansluiting die toch op een pootje eindigt (uit een plan van de
assistent of de MCP, waar de hooks niet lopen) meldt de controle.

## KiCad-lezer (`kicad/`)

`sexpr.js` → `leesKicad.js` (netlijst met tekening, zonder Omnium-kennis) → `naarCoreModel.js`
(elementen en één diagram per blad). Leest `.kicad_sch` van KiCad 6 en later: symbolen met
eenheden, draaiing en spiegeling, draden, knooppunten, lokale, globale en hiërarchische labels,
voedingssymbolen, "niet aangesloten". Een blad met bladpennen wordt een subschakeling. Bussen
worden niet gelezen (gemeld).

Getoetst tegen de netlijst die KiCad zelf schrijft (`netlijst.js`): op zeven schema's van het
MusicBrain-project (tot 412 onderdelen en 280 netten over tien bladen) zijn alle netten gelijk.
Die schema's staan niet in deze repo; `kicad/voorbeeld.js` is een klein eigen schema voor de tests.

```
node scripts/importeer-kicad.mjs <schema.kicad_sch> --vergelijk <schema.net>
node --import ./test/register-aliases.mjs scripts/importeer-kicad.mjs <schema.kicad_sch> --svg <map> --model <uit.json>
```

**Opnieuw importeren werkt bij** (`kicad/bijwerken.js`): KiCad is de tekentafel, het model volgt.
De identiteit is het id van de lezer (bestandsnaam plus het uuid van KiCad voor een onderdeel, het
nummer voor een pootje, de naam voor een net; een net zonder naam heet naar zijn eerste pootje).
Wat uit KiCad komt wint, ook de plek en de bedrading; wat de bron niet kent blijft staan
(beschrijving, kleur, doorklik, de map in de boom, kruisverbanden). De Studio vraagt of wat uit
het schema verdween ook weg moet, of dat het bestand als kopie ernaast komt. Een schema onder een
andere bestandsnaam is een ander schema.

In de Studio: menu Schakeling → *Importeer KiCad-schema*. Dat neemt één bestand; onderliggende
bladen in andere bestanden komen alleen mee via het script. *Exporteer netlijst* schrijft per net
de pootjes die eraan hangen.

## Voorbeelden (`voorbeelden/`)

Achtendertig schakelingen, zelf uitgetekend als model en diagram, in negen rubrieken, waaronder: spanningsdeler,
RC-filter, led; transistorversterker, astabiele multivibrator; inverterende en niet-inverterende
opamp; 7805-regelaar, buizenvoeding met GZ34; triodetrap (ECC83), cascode (ECC84), eindtrap
(EL34) en een buizenversterker als blokschema met vier subschakelingen; NE555; ATtiny85.

- `symbolen.js` — de symbolen (één stijl: Europees, weerstand als rechthoekje), ook triode,
  pentode en gelijkrichtbuis; `icSymbool` en `blokSymbool` maken een IC of een blok uit lijstjes.
- `bouw.js` — een schakeling uit een korte beschrijving: onderdelen met plek, draaiing en
  spiegeling, en netten met wat eraan hangt. De pootjes en draden volgen daaruit.
- `pedalen.js` — de gitaarpedalen (1.52.0, 25-12), met de waarden van gangbare uitvoeringen:
  - **Tube Screamer**: een opamp met diodes in de terugkoppeling (Drive), een actieve toonregeling (Tone) en Level,
    tussen twee emittervolgers. Blokschema met vier binnenkanten.
  - **Big Muff**: een ingangstrap met Sustain, twee knippende trappen, de toonregeling met haar dal rond 1 kHz en een
    uitgangstrap met Volume. Blokschema met vier binnenkanten.
  - **Wah**: een trilkring met een spoel; het pedaal (P1) schuift de piek van ongeveer 450 Hz naar 2,2 kHz.

- `gitaar.js` — de bedrading van een elektrische gitaar (1.58.0, 25-12): twee enkelspoels elementen met elk een
  schakelaar (in plaats van de driestandenschakelaar), volume, toon met condensator, vijf meter kabel en de ingang van
  de versterker. Het **gitaarelement** is een onderdeel met een definitie: de spanning van de snaar (pootje SNAAR) in
  serie met 2,5 H en 6 kΩ, met 100 pF ernaast; aangenomen waarden. Op SNAAR zet je een toon of een fragment, later het
  model van de snaar. Spoel en kabel vormen een trilkring: 5,3 kHz met beide elementen, 3,8 kHz met één; toon dicht
  trekt de piek naar 600 Hz, volume halverwege haalt hem weg. De knoppen beginnen open (`Sim.Params` `pos=1`).
- `chorus.js` — een chorus met een emmertjeslijn (1.61.0, 25-12), naar het idee van de Boss CE-2: de MN3007 op −15 V
  met het signaal op −9 V, de klokchip MN3101 met 47 kΩ en 100 pF (68 kHz, dus 7,5 ms), en een integrator met
  comparator als langzame oscillator (0,5 tot 5 Hz). Diepte bepaalt hoeveel van de driehoek via 100 kΩ als stroom het
  knooppunt van de klokoscillator in gaat: halverwege zwaait de klok van 63 tot 72 kHz, helemaal open van 41 tot
  75 kHz (6,8 tot 12,4 ms). Een opamp telt het vertraagde en het droge signaal even sterk op. De chips rekenen met
  `bbd.js`; alleen live zwaait de vertraging mee.
- `galm.js` — de veergalm (1.56.0, 25-12): een opamp stuurt de veertank aan, een tweede versterkt de opneemspoel
  honderd keer, een derde telt galm en droog signaal op (Dwell, Toon, Galm). De **veertank** is een onderdeel met een
  eigen symbool en een definitie met simulatiemodel: twee vertragingslijnen (T-kaart, 33 en 41 ms) die aan beide
  einden bijna open zijn, zodat de golf heen en weer kaatst (ongeveer 2 s tot −60 dB), met een RC die het hoog
  opslokt. De waarden zijn aannamen; de dispersie van een echte veer (het tsjirpen) ontbreekt.

  De opamps zijn ideaal (ze lopen niet vast tegen de 9 V), de transistors hebben het standaardmodel, en de potmeters
  lopen lineair waar de echte vaak logaritmisch zijn. De voetschakelaar ontbreekt.
- `schakelingen.js` — de schakelingen; `voorbeeldModel()` geeft ze als één kernmodel met de
  rubrieken als mappen.

```
node --import ./test/register-aliases.mjs scripts/teken-voorbeeld-schakelingen.mjs <map> [--donker]
```

## Terug naar KiCad (rondreis, sinds 1.5.0)

Besluit Mark 09-12: KiCad is de standaard om op aan te sluiten; een schema moet heen en weer
kunnen en er aan beide kanten hetzelfde uitzien. Eerste stap (`kicad/naarKicad.js`):

- De import bewaart per blad het bestand, ongewijzigd, als element van het type `bronbestand`
  (niet op een diagram, geen deel van de netlijst).
- *Schakeling → Exporteer diagram naar KiCad (.kicad_sch)…* begint bij dat bestand en schrijft er
  alleen in wat veranderd is. Wat veranderd is blijkt uit een vergelijking: het bronbestand
  opnieuw gelezen tegenover het model van nu. Een ongewijzigd blad komt letterlijk terug.
- Bijgewerkt worden: een verplaatst onderdeel (het symbool en zijn tekstvelden schuiven mee),
  een andere waarde of naam, een weggehaald onderdeel, een verplaatst of weggehaald aarde- of
  voedingssymbool, en de bedrading (alle draden en knooppunten van het blad opnieuw, uit de
  draden van het model; draden van één net die over elkaar liggen worden één lijnstuk).
- KiCad verbindt alleen punten die precies samenvallen. Een draadeinde bij een pootje, label of
  bladpen krijgt daarom de plek uit het bestand, niet de afgeronde plek uit het model.
- Na het schrijven leest de export zijn uitkomst terug en vergelijkt de netlijst met het model;
  een verschil staat als fout in de melding.
- `kicad/sexprRuw.js` leest en schrijft S-expressies zonder verlies (een atoom en een tekst
  tussen aanhalingstekens blijven verschillend).

- Een schema hoeft niet op het raster van 1,27 mm te staan (een schema uit een script staat vaak
  op hele of halve millimeters). Een geïmporteerd onderdeel, label of symbool blijft precies
  waar het stond; de router legt op het raster van 10 px en geeft een pootje of punt ernaast een
  kort stukje naar zijn cel. Een verplaatst voorkomen van een net neemt zijn label mee.

- **Wat hier getekend is gaat mee** (sinds 1.6.0, `kicad/kicadSymbolen.js`): een onderdeel met
  ons eigen symbool in `lib_symbols` (`Omnium:weerstand`; onze symbolen staan al in de maat van
  KiCad, alleen de y-as keert om), in de stand waarin het hier staat (de stand van KiCad wordt
  gezocht door de twaalf mogelijkheden tegen de plekken van de pootjes te leggen); een aarde-
  of voedingssymbool; een label op elk voorkomen van een net met een naam. Een diagram zonder
  bronbestand wordt een nieuw schema op een leeg blad (papierformaat naar de omvang).
- Een hier geplaatst onderdeel krijgt het verborgen veld `Omnium` met zijn element-id. De lezer
  gebruikt dat id (en noemt de pootjes zoals het canvas), zodat het na een rondreis hetzelfde
  element is. Aansluiten op de standaardbibliotheek van KiCad (`Device:R`) hoort bij de
  bibliotheek van onderdeeldefinities; KiCad meldt tot dan dat het de bibliotheek `Omnium` niet
  kent (een waarschuwing, het schema werkt).
- **Een onderdeel uit KiCad draaien en spiegelen** (sinds 1.7.0, `kicad/draaiKicad.js`): de
  handelingen kwartslag en spiegelen tekenen het symbool opnieuw uit het bronbestand van het
  blad, in de nieuwe stand (`data.kicadStand`: de hoek en `mirror` van KiCad). De nieuwe stand is
  de stand van KiCad die hetzelfde beeld geeft als de handeling op het scherm; van de manieren om
  dat te schrijven kiest het profiel de dichtstbijzijnde (spiegelen laat de hoek staan). Een
  label of symbool dat alleen aan één pootje hangt draait mee. De export schrijft de stand en
  draait de tekstvelden om de oorsprong mee.
- **Op het raster** (sinds 1.7.1): het canvas zet de hóék van een verplaatst voorkomen op het
  raster. Bij een symbool uit KiCad is die hoek geen rasterpunt van het symbool; het profiel
  schuift het onderdeel daarom het kleine stukje op waarmee zijn pootjes op het raster komen
  (`pootjesOpRaster`, in de hook `naVerplaatsen`). Een label of symbool dat aan één pootje hangt
  en hooguit een rasterstap naast de lijn van dat pootje ligt, komt er precies op. Na "alles op
  raster" ligt een schema uit KiCad zo recht, zonder knikjes. Ligt op het dichtstbijzijnde
  rasterpunt iets van een ander net (een pootje, een label, een draad), dan neemt het onderdeel
  het rasterpunt aan de andere kant (1.7.2): wat in KiCad een halve millimeter uit elkaar lag mag
  niet samenvallen. Een onderdeel dat je niet aanraakt
  blijft staan waar het in KiCad stond.
- De lezer verbindt zoals KiCad: punten vallen samen op 0,0001 mm.
- **Tekstvelden** (naam, waarde): KiCad tekent een veld in de stand van zijn symbool, dus ook de
  richting en de uitlijning draaien en spiegelen mee (getoetst met `kicad-cli`, 11-12).
  `veldStand` en `veldWeergave` in `kicad/kicadSymbolen.js` rekenen tussen wat je ziet (liggend
  of staand, links of rechts) en wat in het bestand staat. Een hier geplaatst onderdeel krijgt
  liggende velden zoals hier getekend; een gedraaid geïmporteerd onderdeel houdt zijn velden
  zoals ze er in KiCad uitzagen (sinds 1.10.1).
- KiCad spiegelt ná het draaien, op het blad (`maakAfbeelding` in `leesKicad.js`); bij een
  kwartslag maakt die volgorde uit. Getoetst met `kicad-cli`.
- **Met een onderdeeldefinitie** (sinds 1.9.1): het symbool komt uit de definitie
  (`symboolVoor` in `plaats.js`, `symboolVoorOnderdeel` in `bibliotheek/definitie.js`). Komt de
  definitie uit KiCad, dan staat in `lib_symbols` het echte symbool, letterlijk zoals de
  definitie het bewaarde (`data.kicadSymbool`), onder zijn eigen lib_id (`Timer:NE555P`); een
  eigen definitie wordt getekend zoals hier en heet `Omnium:def_<naam>`. Het symbool mag meer
  pootjes hebben dan het onderdeel (verborgen voedingspootjes).
- **Onderdelen uit meer delen** (sinds 1.15.0): een deel (U1A, `data.behuizing`) wordt een
  geplaatst symbool met `(unit n)` en de referentie van zijn **behuizing** (U1). Met een
  definitie uit KiCad staat het echte symbool met al zijn eenheden in `lib_symbols`; een eigen
  definitie krijgt per eenheid haar tekening (`<naam>_<n>_1`). Het id van de behuizing reist mee
  in het verborgen veld `OmniumBehuizing`. De import maakt van een symbool met meer eenheden één
  behuizing per referentie (`<pre>:behuizing:<ref>`), zonder pootjes en op geen diagram; de delen
  verwijzen ernaar.
- **Koppelen aan de bibliotheek** (`kicad/koppelBibliotheek.js`): bij importeren in de Studio
  verwijst een onderdeel (of de behuizing) op lib_id naar zijn definitie, in dit project of in
  een gebruikt project (dan met het project in de verwijzing). "Bijwerken uit de bibliotheek"
  laat de tekening uit KiCad staan. De melding na de import noemt de lib_id's zonder definitie.
- **De Morgan** (tweede tekenstijl): `leesBibliotheek(boom, { stijl: 2 })` leest de stijl,
  `leesSymbool` geeft `stijl` terug uit `(body_style 2)` of `(convert 2)`, de import zet
  `data.stijl = "demorgan"`, en de export schrijft `body_style 2` (bij een bestand van vóór
  KiCad 9 `convert 2`) voor een onderdeel met een definitie uit een KiCad-bibliotheek.
- **IEEE** (1.17.0): een behuizing met `data.stijl = "ieee"` gaat met het IEEE-symbool naar
  KiCad (`74xx_IEEE:7400`). Heeft de definitie een apart voedingsdeel (74LS00, eenheid E: VCC 14
  en GND 7) en het IEEE-symbool niet (daar zijn 7 en 14 gedeeld, eenheid 0), dan schrijft de
  export het voedingsdeel niet als eenheid, maar zet een label op de gedeelde pootjes van het
  eerste IEEE-deel en een op de plek van de voedingspootjes, met de naam van hun net. Het model
  blijft gelijk; de netlijst in KiCad ook. Bij importeren koppelt een IEEE-lib_id aan dezelfde
  definitie (`data.stijl = "ieee"` op de behuizing, eenheden omgezet); het voedingsdeel komt
  dan niet terug: de gedeelde pootjes blijven op de delen.
- **Pootjesstijl**: `tekenSymbool` tekent bolletje (het pootje een eenheid korter), klok en
  IEEE-polariteit, voor een geïmporteerd onderdeel én een uit de bibliotheek.
- **Blokken (1.34.0).** Een hier getekend diagram met subschakelingen gaat als meer bestanden
  naar KiCad (`exporteerBlokkenKicad`; in de Studio dezelfde handeling *Exporteer diagram naar
  KiCad*, die dan een zip geeft): het diagram als hoofdblad, de binnenkant van elk blok als eigen
  bestand, ook de blokken daarbinnen. Het blok wordt een **bladsymbool** met zijn poorten als
  pennen op de rand; binnen is de poort een **hiërarchisch label** met dezelfde naam. De
  onderdelen binnen staan op het pad van hun blok; uuid's en `#PWR`-referenties zijn uniek over
  de bladen. De controle aan het eind leest alle bladen terug en vergelijkt de netlijst over de
  poorten heen. Getoetst met kicad-cli 10 op de buizenversterker: 18 van 18 netten gelijk.
  - Nog niet: een blok toevoegen aan een schema dat uit KiCad kwam, en één binnenkant onder
    twee blokken (KiCad wil dan per gebruik eigen namen; de export meldt het).
- **Een symbool midden op een draad (1.34.0).** KiCad hangt een pen alleen aan een draadeinde.
  Stond een aarde- of voedingssymbool, een label of een pootje midden op een doorgaande draad,
  dan hing het in KiCad los. Binnen één blad viel dat niet op (de onderdelen zaten wel aan
  elkaar), over bladen heen wel: de aarde van twee binnenkanten was niet dezelfde. De draad
  wordt nu op die plek geknipt.

Een hier getekend schema (chip, condensator, led, weerstand, transistor, opamp, aarde, voeding;
gedraaid en gespiegeld) leest KiCad 10 met de juiste netlijst en de netnamen +5V en GND.

Getoetst met KiCad 10 (`kicad-cli sch export netlist`, 09-12): bij het voorbeeld en bij zeven
schema's van MusicBrain (gate8, dac8, vca8, matrix, busboard, het tienbladige vcf8kern) komt
elk blad ongewijzigd letterlijk terug, en geeft de export na het verplaatsen van één onderdeel
in KiCad dezelfde netlijst als het origineel (tot 298 netten).

## Bibliotheek van onderdeeldefinities (`bibliotheek/`, sinds 1.8.0)

Een NE555 is een M1-element van het elementtype `onderdeeldefinitie`: pootjes (nummer, naam,
soort, functie, plek), symbool, datasheet, binnenkant. Een onderdeel verwijst ernaar (eigenschap
*definitie*) en krijgt met **Bijwerken uit de bibliotheek** zijn pootjes en symbool; een pootje
houdt daarbij zijn draad. Definities komen uit KiCad via *Schakeling → Importeer onderdelen uit
KiCad*: ingelezen uit de installatie of de schema's van de gebruiker, niet meegeleverd
(licentie, besluit Mark 10-12). Ze staan in de projectboom in de map *Bibliotheek*; een
definitie daaruit op de schakeling slepen plaatst een onderdeel dat ernaar verwijst (1.9.0,
M3-hook `neerzettenAls`); de knoppen Onderdeel en IC bieden ze aan (1.12.0, `keuzeBijPlaatsen`), en
"Vastleggen in de bibliotheek" maakt van een getekend onderdeel een definitie. Een definitie kan een
binnenkant hebben (1.13.0) en uit delen bestaan (1.14.0: behuizing U1 met delen U1A, U1B), en meer vormen hebben (1.16.0: De
Morgan, IEEE; *Andere vorm*). Zie
`bibliotheek/README.md`.

## Schema met bladen (sinds 1.10.0)

Besluit Mark 10-12: "schema met 1..* bladen" (niet de werkruimte-bundel). In KiCad is elk extra
blad een bladsymbool op een ander blad; dat is hier de **subschakeling** met zijn doorklik. Erbij
komen twee elementtypen, niet in het palet:

- **Schema** (`schema`): het geheel, met een doorklik naar het hoofdblad (`gedragDiagramId`) en
  de bestandsnaam van het hoofdbestand.
- **Blad** (`blad`): per diagram het titelblok (titel, datum, revisie, bedrijf, opmerkingen, één
  per regel), het papierformaat, het paginanummer, het bestand, en een verwijzing naar zijn
  schema. Elk KiCad-bestand heeft zijn eigen titelblok.

De lezer haalt ze uit `title_block`, `paper` en de paginanummers (KiCad 7+: bij het bladsymbool,
KiCad 6: in `sheet_instances` van het hoofdbestand). De export schrijft wat in het blad gewijzigd
is terug; het paginanummer van een onderliggend blad staat bij zijn bladsymbool, dus in het
bestand erboven. *Exporteer schema naar KiCad* geeft alle bladen in volgorde van pagina als zip
(`kicad/zip.js`, zonder compressie, zonder bibliotheek). Getoetst met vcf8kern (tien bladen):
titel, revisie en twee omgewisselde paginanummers staan zo in KiCad, de netlijst is gelijk.

**Voor een hier getekend diagram** (sinds 1.11.0, `schema.js`): de handeling *Schema en titelblok
voor dit diagram* (op het diagramtype) maakt een schema met één blad en zet het blad als
**titelblok** rechtsonder op het diagram (vorm `sch-titelblok`: titel, datum, revisie, pagina,
bedrijf, eerste opmerking). Je vult het in via de eigenschappen; de export schrijft het
titelblok en, als je het kiest, het papierformaat (anders "vanzelf": naar de omvang). Een blad
uit een import staat niet op zijn diagram; sleep het uit de lijst als je het titelblok wilt zien.

Nog niet: een blad toevoegen vanuit Omnium (een subschakeling met binnenkant als tweede blad), en
een blad dat twee keer gebruikt wordt ("carboncopy", Mark 09-12: twee diagrammen, het tweede
overgetrokken).

## Softwareonderdeel: code als gedrag (`softwareOnderdeel.js`, sinds 1.71.0)

Een kleine microcontroller die een ADSR doet, met de gate als ingang en de CV als uitgang: het gedrag is
code, geen formule (plan *Digitale onderdelen*, §6 en stap 5). In het model is dat een gewoon onderdeel
(een IC) met een **onderdeeldefinitie** die naar een WASM-module wijst. De live kern rekent de module
(`simulatie/toestandsmodel/software.js`, CC-SPICE); dit bestand is de kant van het model.

| Eigenschap van de definitie | Wat |
|---|---|
| `software` | waar het `.wasm`-bestand staat: een pad in de repo van het bouwende project, of een URL |
| `softwareRepo`, `softwareVersie` | de repo en de pin (commit of tag). Bij MusicBrain is de pin de git-commit |
| `softwareInstelling` | per pootje wat afwijkt, één regel per pootje, en de drempels (zie hieronder) |

```
cv: schaal=5 bits=12 bereik=0..5      1 van de module is 5 V; een DAC van 12 bits over 0 tot 5 V
trig: poort=gate                       het pootje TRIG is de poort gate van de module
drempel=2.5 hoog=5 audioVolt=5 uitWeerstand=100
knop attack: bereik=1..2000 eenheid=ms een knop van de module: zijn bereik en eenheid
knop loop: schakelaar                  een knop die alleen 0 of 1 is
```

- **Pootjes.** Die van de definitie. VDD en VSS (ook VCC, V+, GND, VEE, V−) zijn de voeding; elk ander
  pootje is een poort van de module. Zonder regel in de instelling hoort een pootje bij de poort met
  dezelfde naam (hoofdletters tellen niet). `bits` en `bereik` op een ingang zijn een A/D-converter, op
  een uitgang een D/A-converter.
- **Niet in het model:** de tik, de soort van elke poort (gate, cv, audio) en de knoppen met hun
  beginstand. Die leest de kern uit de module zelf, zodat model en code niet uit elkaar lopen.
- **Knoppen** van één onderdeel staan in zijn Sim.Params (`attack=10 release=300`), of in die van de
  definitie, in de eenheid van de module; er wordt niets omgerekend. **Bereik en eenheid** van een knop
  staan niet in de module (het ABI kent alleen id en waarde) en dus in de instelling (besluit Mark 26-12).
  Een knop zonder regel mag; een stand buiten het bereik wordt de dichtstbijzijnde grens, met een melding.
  De beginstand komt uit de module.
- **In de netlijst** (`softwareSubckt`, vanuit `spice.js`): `.subckt SW_<REF> <pootjes> vdd vss` met in
  elk pootje 1 GΩ naar vss. ngspice en KiCad lezen dat; de uitgangen staan daar stil. Een eigen
  modeltekst (`simModel`) in dezelfde definitie gaat voor. De kaart en de regel *simulatie* in de
  inspector zeggen "software … (rekent alleen live)".
- **Voor de live run:** `softwareOnderdelen(elements, netlijst, artefactVan)` geeft per subcircuit de chip
  (`chips`, voor `leidAf`), de code (`extern`, voor `maakKern` of `globalThis.omniumSoftware`), wat
  `mmbSoftware` gaf (`software`, om een knop te verdraaien), `meldingen` en `bronnen` (waar het onderdeel
  uit rekende, voor *Bewaar run*). `artefactVan(verwijzing)` is van de aanroeper: de bytes, een
  `WebAssembly.Module` of iets met `exemplaar()`. **Nooit een fout:** een artefact dat niet geladen is,
  bytes die geen module zijn of een pootje zonder poort worden een melding, en dat onderdeel staat stil.

- **In een AudioWorklet** komen geen functies aan, alleen bytes en platte gegevens. `bronnen` overleeft
  JSON; `softwareUitBronnen(bronnen, artefactVan)` (`softwareBron.js`, zonder iets van het model of de
  Studio) maakt er daar dezelfde chips en code van. Een knop heeft een vaste sleutel
  `<element-id>#<knop-id>` (afgestemd met SIMSCH, 26-12), `soort` (knop of schakelaar) en, als de
  instelling ze noemt, `bereik` en `eenheid`.

Nog open (26-12): waar het artefact vandaan komt en hoe het gepind wordt (upload bij het project, een
URL, een gebruikt project; vraag aan Mark), het aanleveren aan de live run en de worklet (SIMSCH), de
knoppen in het scherm, het naspelen in ngspice als PWL-bron, en een voorbeeld in `voorbeelden/`. Er
staat geen binair bestand in de repo; de tests gebruiken een nagebootste module.

## Wat er nog niet is

- **Een stip op elke splitsing.** Eén aaneengesloten stuk bedrading is één voorkomen van het net.
  Heeft het meer splitsingen, dan krijgt alleen de drukste een stip en lopen de draden over
  elkaar naar dat punt (te zien in het 555-voorbeeld). Vraagt een gedeelde stam in de router.
- **Draaien en spiegelen** op het canvas, en een ander symbool kiezen (pnp, elco, pentode) bij
  het plaatsen: een nieuw onderdeel staat altijd in de standaardstand.
- **Plaatsen uit een plan** (assistent, MCP) en bij plakken geeft nog geen pootjes: de hook
  loopt alleen op het canvas.
- **Het raster**: de Studio zet een versleept element op 16 px, de symbolen rekenen met 10 px.
  Pootjes van twee onderdelen liggen daardoor na verslepen niet vanzelf op één lijn.
- **Het symbool als eigen element** (het symbool is het type, het onderdeel de instantie): met
  een onderdeeldefinitie (1.8.0) komt het symbool uit de definitie, maar elk onderdeel draagt nog
  een eigen kopie van de tekening.
- Een tweede tekenstijl (Amerikaans, of met de hand getekend), bussen, export naar SPICE.
- Naar KiCad: een blok toevoegen aan een schema dat uit KiCad kwam (zie *Terug naar KiCad* hierboven).

## Tests

`schakeling.test.js` (descriptor, lezer, kernmodel, vormen, controle), `tekenen.test.js`
(plaatsen, bedraden, samenvoegen), `kicad/bijwerken.test.js`,
`voorbeelden/voorbeelden.test.js` (elk voorbeeld geldig, tekenbaar, met de juiste netlijst) en
`tests/e2e/92-studio-schakeling.spec.js` (op het canvas).
