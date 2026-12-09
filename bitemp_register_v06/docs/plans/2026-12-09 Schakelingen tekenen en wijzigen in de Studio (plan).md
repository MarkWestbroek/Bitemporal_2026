# Schakelingen tekenen en wijzigen in de Studio (plan)

*09-12-2026 — sessie M2-ELECTRONICA (Claude), op vraag van Mark: "Hoe zou ik wel
elektronicadiagrammen kunnen wijzigen en tekenen? Past dat niet in de huidige logica? Wat is er
anders?" Vervolg op het plan `2026-12-09 Elektronische schakeling als M2 — profiel en
KiCad-lezer`. Dit is een voorstel; er is niets van gebouwd.*

## 1. Wat nu al kan

Het profiel Schakeling (studio 0.60.0) past in de motor zoals hij is. Op een bestaand schema kun
je daarom nu al:

- een onderdeel verslepen: zijn pootjes gaan mee (het zijn kinderen van het onderdeel) en de
  haakse draden worden opnieuw gelegd (`haakseLijn.herrouteerNaVerplaatsing`);
- naam en waarde wijzigen, een pootje als "niet aangesloten" merken, iets weghalen, ongedaan maken;
- een draad trekken van een pootje naar een net, en een net of een aardesymbool plaatsen;
- een subschakeling openen, en alles wat een project kan: mappen, delen, SVG, synchroniseren.

Wat niet gaat is een schema **vlot opbouwen**. Dat ligt aan vijf dingen die bij een schema anders
zijn dan bij de andere talen.

## 2. Wat er anders is

| | Andere talen | Schakeling |
|---|---|---|
| **Een element plaatsen** | één knop, één element | een onderdeel is een samenstel: het onderdeel, zijn pootjes op vaste plekken en zijn symbool. Nu plaats je een kale doos en sleep je er pootjes op. |
| **De vorm** | hoort bij het type; de motor tekent de inhoud | hoort bij het soort onderdeel én zijn stand (gedraaid, gespiegeld). Het M3 kent geen draaiing per voorkomen; de tekening staat nu per onderdeel in `data.symbool`. |
| **Verbinden** | je sleept van A naar B en krijgt die ene relatie | je sleept van pootje naar pootje, maar het model wil een net ertussen: één gebaar moet een net en twee draden maken, of aanhaken op een net dat er al is. |
| **Een lijn raken** | een lijn eindigt op een vak | je wilt een draad op een andere draad laten eindigen (een aftakking). Dat is hier geen lijn-op-lijn: het is aanhaken op hetzelfde net, met een stip op die plek. |
| **De route** | de router kiest; de route betekent niets | de bedrading ís het diagram: waar een aftakking zit en hoe de draad loopt wil de tekenaar zelf bepalen. |

Het model (de netlijst) is dus niet het probleem. Het verschil zit in de **gebaren**: één handeling
van de tekenaar is hier een klein plan van meer wijzigingen, en het profiel moet dat plan kunnen
leveren. De motor heeft daar al voorbeelden van (`naVerbinden` bij een sequence-bericht, dat zijn
twee punten op de levenslijnen krijgt), maar niet bij plaatsen en niet bij loslaten op een lijn.

## 2a. Model of weergave: elk gebaar is een van de twee

Mark, 09-12: "Het diagram veroorzaakt het model, dan wel wijzigingen aan het model. Soms is een
diagramwijziging alleen een weergavewijziging, soms een modelwijziging." Dat is hier scherper dan
bij de andere talen, omdat je een schema tekent en de netlijst daaruit volgt. Het profiel moet
daarom van elk gebaar weten wat het is:

| Gebaar op het diagram | Wat verandert |
|---|---|
| een onderdeel verslepen, draaien of spiegelen | weergave |
| een draad anders leggen, een splitsing verschuiven | weergave |
| naam of waarde verplaatsen; een netlabel verplaatsen | weergave |
| een aardesymbool erbij zetten aan een draad die al aarde is | weergave (een extra voorkomen) |
| een onderdeel plaatsen of weghalen | model (onderdeel en pootjes) |
| een draad trekken van pootje naar pootje | model (een net, twee draden) |
| een draad laten eindigen op een andere draad | model (het pootje komt aan dat net; twee netten worden één) |
| een pootje losmaken | model (de draad vervalt; een net met één pootje vervalt mee) |
| een stuk draad tussen twee splitsingen weghalen | **hangt ervan af**, zie hieronder |
| een net een naam geven; twee netten dezelfde naam geven | model (bij gelijke naam: samenvoegen) |

Het lastige geval is het stuk draad tussen twee splitsingen. Als lijn is het weergave (stap D),
maar het draagt wel betekenis: het zegt dat wat links en rechts hangt één net is. Daaruit volgt
de regel waar de rest op steunt:

> **Op één diagram is alles wat met getekende draad aan elkaar hangt één net. Twee voorkomens van
> een net zonder draad ertussen zijn alleen verbonden door hun naam** (een label, aarde, voeding).

Haal je zo'n stuk draad weg, dan blijft een net met een naam één net (het staat er nu twee keer,
met zijn naam) en valt een net zonder naam in tweeën: een modelwijziging, die het profiel uit de
bedrading afleidt. Omgekeerd voegt een draad tussen twee netten ze samen. De controle krijgt er
een regel bij: een net zonder naam dat op een diagram in losse stukken staat, klopt niet.

Voor de gebruiker betekent het: de Studio moet bij een gebaar dat het model wijzigt hetzelfde doen
als nu bij andere talen (één stap ongedaan te maken, zichtbaar in de boom, mee in de sync), en
bij een gebaar dat twee netten samenvoegt of één net splitst dat ook zeggen. Voor de MCP en de
assistent is het omgekeerd eenvoudiger: die wijzigen het model (de netlijst) en laten de
bedrading aan de opstelling.

## 3. Voorstel, in stappen

Elke stap is los te bouwen en levert iets bruikbaars op. Bij elke stap staat waar het werk zit:
**profiel** (alleen `diagramprofielen/schakeling`), **motor** (canvas of `maakDiagramActiviteit`,
dus in overleg met OMNIUM-UI en M2) of **M3** (typecontract, via M3-MOF).

### A. Een onderdeel met zijn pootjes in één keer plaatsen

*Wat je doet:* je kiest Weerstand, Transistor of Opamp in de taakbalk en klikt; er staat een
compleet onderdeel met symbool en pootjes, genummerd als de volgende vrije (R7, T3).

- **profiel**: de symbolenset uit `voorbeelden/symbolen.js` wordt de bibliotheek van het profiel;
  elk soort onderdeel krijgt een standaardsymbool (en keuzes: npn of pnp, gewone condensator of elco).
- **motor**: een hook bij plaatsen, naast `nieuwElement` (dat nu alleen het ene element mag
  afmaken): het profiel levert bij een nieuw element de bijbehorende delen met hun plek. Als
  gegevens kan het ook: een elementtype noemt zijn vaste rand-elementen. Dat is dan een kleine
  aanvulling op het **M3**.

### B. Bedraden met één gebaar

*Wat je doet:* je sleept van pootje naar pootje en er ligt een draad. Sleep je naar een pootje
dat al aan een net hangt, of naar een net, een aardesymbool of **een draad**, dan haak je aan op
dat net.

- **motor**: het profiel mag een verbinding "via een knoop" leggen: de verbindingsregels staan
  pootje → pootje niet toe, maar een hook op het diagramtype zet het gebaar om in een plan (net
  maken of zoeken, twee draden, het voorkomen op een logische plek). En: loslaten op een lijn
  geeft het profiel de lijn en het punt. Dit is het grootste stuk werk.
- **profiel**: het plan zelf, met de regels van een net (twee netten samenvoegen als je ze
  verbindt; een naam wint van geen naam; aarde en voeding winnen van een gewoon net).

### C. Draaien en spiegelen

*Wat je doet:* een onderdeel selecteren en R (draaien) of X/Y (spiegelen) indrukken, zoals in KiCad.

- **profiel**: de bewerking rekent `data.symbool` en de plekken van de pootjes om; de draden
  volgen. Zolang de tekening per onderdeel staat, is er geen M3-wijziging nodig.
- **motor**: een profiel moet een eigen handeling met sneltoets op de selectie kunnen aanbieden.
  Voor zover ik zag is dat er niet; nakijken bij OMNIUM-UI.

### D. Een stip op elke splitsing

*Wat je ziet:* waar een draad aftakt staat een stip, ook als een net er meer heeft (nu één per
aaneengesloten stuk bedrading; zie het 555-voorbeeld).

Voorstel: elke splitsing wordt een voorkomen van het net, en het stuk draad tussen twee
splitsingen is een **lijn die alleen op het diagram bestaat** (geen element, wel met de betekenis
uit §2a: wat eraan hangt is één net). Dat begrip heeft de motor al:
`diagram.edges`, de presentatielijnen waarmee de «use»-lijnen van het canonieke model getekend
worden (canvas en tekenaar tekenen ze beide). Het past bij het uitgangspunt: de netlijst is het
model, de bedrading het diagram. Het alternatief uit het voorwerk, een draadstuk als zelfrelatie
in het model, vervalt daarmee, en er is geen routerwerk nodig.

- **profiel**: de KiCad-lezer geeft elk knooppunt een voorkomen en elk stuk draad ertussen een
  presentatielijn; stap B doet hetzelfde bij aftakken.
- **motor**: nakijken of een presentatielijn te selecteren, te verleggen en weg te halen is; ze
  zijn gemaakt voor import, niet om te tekenen.

### E. De assistent en de MCP

*Wat je doet:* "teken een knipperlicht met een 555" tegen de assistent, of een andere sessie die
via de MCP een schema bijwerkt.

- De plantaal van `model_wijzigen` kent nu geen symbool, geen maten en geen knikpunten, en kan een
  pootje niet op de rand van een onderdeel zetten. Met stap A wordt een onderdeel in een plan één
  regel (`type`, `naam`, `waarde`), en een net een lijstje pootjes.
- **profiel + motor**: een opstelling voor schema's (een LayoutStijl "schema": signaal van links
  naar rechts, voeding boven, aarde onder, draden haaks). Zonder opstelling is een schema uit een
  plan een hoop door elkaar.

### F. KiCad als tekentafel (gebouwd 09-12)

> **Stand:** gebouwd in `diagramprofielen/schakeling/kicad/bijwerken.js`, met de algemene
> samenvoeging van de EA-lezer (`ea/vergelijkImport.js`). De Studio herkent een schema dat al in
> het model staat en vraagt: bijwerken (en weghalen wat verdween), bijwerken zonder weghalen, of
> als kopie ernaast. Nog niet: het script `importeer-kicad.mjs` rechtstreeks naar een
> serverproject laten bijwerken (zoals `importeer-qea`), nodig voor schema's met meer bladen.

*Wat je doet:* je tekent of wijzigt in KiCad en importeert opnieuw; het project wordt bijgewerkt
in plaats van verdubbeld.

- **profiel**: opnieuw importeren voegt samen op het uuid van KiCad, zoals de EA-lezer op de
  EA-GUID. De id's van de lezer zijn daar al op gebouwd. Wat je in Omnium toevoegde (beschrijving,
  kruisverbanden, de map) blijft staan.
- Dit is de goedkoopste weg om nu al serieus te wijzigen, en hij blijft nuttig naast A–D.

### G. Later: het symbool als eigen element

Een symbool wordt een element in een bibliotheekproject (het symbool is het type, het onderdeel
de instantie); eigen symbolen teken je dan in de Studio, en een tweede tekenstijl (Amerikaans, of
met de hand getekend) is een tweede bibliotheek. Dit raakt de centrale projecten en het
weergaveproject en is een eigen plan waard.

## 3a. Besluiten van Mark (09-12)

- Begonnen met F (gebouwd). Daarna A en B: OMNIUM-UI bouwt de aanvullingen op de motor, met de
  instructie in `2026-12-09 Schakeling — instructie OMNIUM-UI, plaatsen met delen en loslaten op
  een lijn.md`. Bij het uitwerken bleek B voor pootje → pootje en pootje → net al zonder motorwerk
  te kunnen (de hook `naVerbinden`, zoals bij een sequence-bericht); de motor hoeft alleen het
  plaatsen met delen en het loslaten op een lijn te leren.
- De vaste pootjes van een onderdeel komen als code in het profiel (sneller); als gegevens in
  het M3 kan later.
- De relatie heet **aansluiting** (het id blijft `draad`); **draad** is het woord voor wat je
  tekent: een net met zijn aansluitingen. Profiel 1.1.0.
- Een plaatje aan de assistent geven (voor stap E) bestaat nog niet; OMNIUM-UI heeft Mark
  geantwoord, er is geen besluit om het te bouwen.

## 4. Volgorde en omvang

Aanbevolen: **F** (los, klein), dan **A** en **B** samen (daarna kun je een schema met de muis
opbouwen), dan **C**, **D** en **E**. G apart.

A, B en C vragen elk een aanvulling op de motor in bestanden van OMNIUM-UI en M2
(`maakDiagramActiviteit.jsx`, het canvas). De aanvullingen zijn algemeen bruikbaar: "één gebaar,
een plan van het profiel" helpt ook BPMN (een taak met een grensgebeurtenis) en SysML (een blok
met poorten).

## 5. Wat ik van Mark wil weten

1. Mag de motor deze drie haken krijgen (plaatsen met delen, verbinden via een knoop, een
   handeling van het profiel op de selectie), en bouwt OMNIUM-UI die of doe ik het in overleg?
2. Het draadstuk tussen twee splitsingen als lijn die alleen op het diagram bestaat (stap D), met
   de regel uit §2a (getekende draad = één net; zonder draad alleen via de naam): akkoord?
3. De vaste pootjes van een onderdeel: als code in het profiel (hook), of als gegevens in het M3
   (een elementtype noemt zijn rand-elementen)? Het tweede is zuiverder en werkt ook in een
   zelf getekend profiel; het eerste is sneller.
4. Beginnen met F (KiCad opnieuw importeren), of meteen A en B?
