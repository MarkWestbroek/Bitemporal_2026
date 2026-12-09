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

## 3b. Stand A en B (09-12)

Gebouwd, op de hooks `naPlaatsen` en `naVerbindenMetLijn` van OMNIUM-UI (main 70856808) en de
bestaande `naVerbinden`: plaatsen met symbool, pootjes en vrije naam; een draad van pootje naar
pootje; aansluiten op een bestaand net; loslaten op een draad met een stip op de aftakking;
netten samenvoegen. Profiel 1.2.0. Zie de README van het profiel, "Tekenen in de Studio".

Bevindingen voor de motor (gemeld aan OMNIUM-UI):

- Het contract van beide hooks volstaat; er ontbrak niets.
- Het raster van de Studio (16 px) past niet op dat van de symbolen (10 px): een raster per
  profiel zou pootjes na verslepen op één lijn houden.
- `naPlaatsen` loopt niet bij plakken en niet bij een plan; voor stap E is daar de pure functie
  `onderdeelMetDelen` (plaats.js) voor.
- De knop in de taakbalk heet "Draad Aansluiting" (kort + label); bedoeld is "Draad".

## 3c. Eerste keer tekenen: observaties van Mark (09-12)

Mark heeft A en B lokaal geprobeerd. Wat hij zag, met de oorzaak en wie het oplost.

| Observatie | Oorzaak | Waar |
|---|---|---|
| Draden kronkelen; een draad tussen twee pootjes op bijna dezelfde hoogte maakt een lus | Het canvas sleept op 16 px, de symbolen rekenen met 10 px: de pootjes liggen een paar pixels uit elkaar en de haakse lijn legt daar twee uitlopers omheen | Profiel: `raster: 10` op het diagramtype (gezet; werkt zodra het rasterwerk van OMNIUM-UI op main staat) |
| Pootjes laten gemakkelijk los | Een pootje is een randelement dat je mag verslepen: de motor klemt het dan op de omtrek van het onderdeel, of maakt het los (verder dan 28 px) | Motor: een randelement dat vastzit (voorstel `randElement.vast`); slepen vanaf zo'n pootje begint dan altijd een draad, zonder Shift |
| De vier bolletjes liggen ver om een pootje | De handvatten zijn gemaakt voor grote vakken | Motor: vervalt bij een vast pootje (het pootje zelf is het handvat) |
| Een onderdeel valt op het canvas, soms onder de draden | De knop zet het element op een vrije plek | Motor: plaatsen als gebaar (knop kiezen, dan klikken waar het komt) |
| Draaien ontbreekt | Stap C; het profiel heeft geen gebaar op een geselecteerd element | Motor: acties van een elementtype in het rechtsklikmenu en met een toets (R); profiel: de draaiing zelf |
| Je hebt weinig invloed op de loop van een draad | De lijn legt zichzelf; een knik kan met Ctrl-klik | Motor: een draad tekenen met een klik per hoek. Profiel: "Draden opnieuw leggen" voor een net (weergave, het model blijft) |
| De knop heet "Draad Aansluiting" | `kort` plus `label` | Profiel: `knopLabel: "Draad"` (gezet; zelfde rasterwerk van OMNIUM-UI) |
| Een chip toont niet waar pootje 1 zit | Het standaardsymbool was een kale doos | Profiel: nok op de bovenrand (gebouwd) |
| Draden trekken lukt niet meer op een ouder diagram | Het punt van een net was met Delete van het diagram gehaald (het net blijft in het model); nieuwe draden naar dat net hadden niets om naartoe te lopen | Profiel: aansluiten op een net dat niet op het diagram staat zet het erop (gebouwd). Motor: het punt van een net met aansluitingen hoort niet los van het diagram te kunnen |
| Ctrl+Delete op een onderdeel laat de pootjes in het model achter | De store neemt alleen de relaties van een element mee, niet zijn randelementen; en de sneltoets roept `hooks.naVerwijderen` niet aan (de knop in de inspector wel) | Profiel: `naVerwijderen` op het onderdeel neemt de pootjes en een leeg naamloos net mee (gebouwd). Motor: de sneltoets via dezelfde weg als de inspector, en Delete (van het diagram) neemt de randelementen mee |

Besloten en gebouwd na de proef (Mark 09-12):

- **Het pootje op de rand van de doos** bij een chip (een subschakeling had het al zo): geen
  streepje, de doos loopt door tot het aansluitpunt, het nummer staat buiten naast de draad. Een
  KiCad-import blijft zoals KiCad het tekent.
- **Het vak van een symbool ligt op het raster** (hoek en maat op tientallen): de motor sleept de
  hoek naar het raster (`raster: 10`), en dan liggen de pootjes van elk symbool op één lijn.
- **Velden voor de waarde**, per soort: tolerantie en reeks (E6–E192); weerstand ook vermogen en
  temperatuurcoëfficiënt; condensator maximale spanning en diëlektricum; spoel maximale stroom en
  serieweerstand; potmeter het verloop.
- De zeven motorpunten staan in `2026-12-09 Schakeling — instructie OMNIUM-UI, tekenen na de eerste
  proef.md` (verstuurd).

De zeven motorpunten staan sinds 09-12 op main (32f27b4c) en zijn met Schakeling in de browser
getest (e2e 92, test "vast pootje, draad met een klik per hoek, draaien en uit het model halen"):
plaatsen met een klik, vast pootje, draad met hoeken (ook eindigend op een draad), draaien met R,
Delete op een net met draden, Ctrl+Delete op een onderdeel. Wat daarbij opviel:

- De motor geeft `naPlaatsen` de hoek van zijn eigen vak (180 × 100), niet de klik; het profiel
  rekent het midden terug met die maat als constante. Gevraagd aan OMNIUM-UI: de klik meegeven.
- `acties` reizen niet mee in het sidecar-project: twee render-tests falen zodra een profiel ze
  gebruikt (profielrondreis en sidecar). Gemeld aan OMNIUM-UI.
- De knoppen in de hint van een leeg diagram plaatsen nog direct, zonder klik.
- Een klik op het punt van een net selecteert het en begint geen draad; slepen verplaatst het.
- Na een dubbelklik op een lege plek komt het nieuwe net of aardesymbool naast de klik terecht.

Gebouwd op `acties` (09-12): **Label erbij** (toets L of rechtsklik op een net: hetzelfde net nog
een keer op het diagram, een naamloos net krijgt de naam N1) en **Draden opnieuw leggen**
(rechtsklik op een net of een onderdeel: de knikken gaan weg). Een eigen knop "Label" in de balk
Maken is er niet: de balk kent alleen elementtypen, en een label is geen nieuw element maar een
tweede voorkomen van een bestaand net. Bekende zwakte: het punt van een net met twee draden komt
bij opnieuw leggen op de hoek tussen de twee pootjes, en die kan achter een onderdeel liggen.

Open ontwerpvragen (nog niet besloten):

- **Een chip definiëren.** Een definitie (type 74HC00, TL072, ECC83) met pootjes die een nummer,
  een naam, een soort signaal, een bereik en een beschrijving hebben; een onderdeel in een schakeling
  verwijst ernaar en krijgt de pootjes daarvan. De binnenkant van zo'n definitie is weer een
  schakeling. Dat is stap G (het symbool als eigen element), nu breder: definitie = symbool, pootjes
  en eventueel binnenkant. In hetzelfde profiel; een bibliotheek is dan een project met definities.
- **De waarde als samengesteld gegeven.** Waarde, tolerantie, reeks (E12, E24), maximale spanning
  of vermogen, temperatuurcoëfficiënt: eigen velden naast `waarde`, per soort onderdeel.
- **Het benoemde aansluitpunt.** Bestaat in het model: een net met een naam mag meer dan eens
  voorkomen, op hetzelfde of een ander diagram (zo komen de labels van KiCad binnen). Het gebaar
  ontbreekt nog: nu sleep je het net uit de boom; een knop "Label" die een bestaande naam aanbiedt
  zou het gewone gebaar moeten zijn.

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
