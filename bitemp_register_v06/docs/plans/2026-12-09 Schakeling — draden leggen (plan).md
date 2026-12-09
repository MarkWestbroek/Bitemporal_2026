# Schakeling — draden leggen (plan)

Status: stap 1 en 2 gebouwd in het profiel (09-12, branch `feat/schakeling-draden`), stap 3 is een
opzet ter beoordeling. Hoort bij *Schakelingen tekenen en wijzigen in de Studio (plan)*.

## 1. Aanleiding (Mark, 09-12)

Draden kronkelen, vooral als een onderdeel dicht bij het punt van zijn net komt. Marks analyse:

- a. Een verbinding van pootje naar pootje is in het model een net met twee aansluitingen. Op het
  schema is dat één draad; het net hoort daar niet als ding in beeld te staan.
- b. Pas bij een derde draad betekent het punt iets: het is de splitsing. Ook dan kronkelt het.
- c. Draden horen haaks te lopen en niet door onderdelen heen. Geen schuine lijnen, geen bezier.
- d. Het lijnmenu biedt vormen die hier niets betekenen (boom, bezier, uiteinde vastzetten).

## 2. Oorzaak

- Elke draad is een eigen lijn van pootje naar netpunt. De motor legt die met de algemene
  lijnlegger voor dozen: loodrecht de bron uit, een minimaal stuk rechtdoor, loodrecht het doel in.
  Bij een pootje van 6 px en een netpunt van 8 px op korte afstand geeft dat lussen.
- Het punt van een net met twee draden is een willekeurig tussenpunt. Verschuift een onderdeel,
  dan blijft het punt liggen en wringen beide draden zich eromheen.
- Staat "op raster" uit (een voorkeur van de gebruiker), dan liggen pootjes en punten een paar
  pixels naast elkaar: een knikje in elke draad.

## 3. Wat nu gebouwd is (stap 1 en 2, profiel)

Het profiel legt de draden zelf, per voorkomen van een net (`route.js`, `legDraden` in
`bedraad.js`). De uitkomst staat als knikken op de draad en als plek van het netpunt: alleen
weergave, het model blijft. De motor tekent een hoekige lijn met haakse knikken precies zo.

- **Twee draden = één draad.** De route loopt van pootje naar pootje: recht, een L, een Z, een U
  (pootjes die dezelfde kant op wijzen) of een omweg (pootjes die van elkaar af wijzen). De draad
  verlaat een pootje in de richting waarin het uit zijn onderdeel steekt. Het punt van het net
  ligt op de draad (de hoek van de L, anders midden op het middelste stuk) en is niet te zien.
- **Drie of meer: het punt ligt vast.** Elke draad loopt er recht of met één hoek naartoe. Dat
  geldt ook voor aarde, voeding en een label.
- **Het punt zelf verslepen** mag: het blijft liggen waar je het neerzet (zo kies je zelf waar de
  Z knikt), tot je een van de onderdelen verplaatst.
- **Wanneer**: bij een draad trekken (zonder eigen hoeken), bij aftakken op een draad, na draaien
  en spiegelen, en met "Draden opnieuw leggen". Zelf getekende hoeken (een klik per hoek) blijven.

Nog niet: na **verplaatsen** van een onderdeel. Daarvoor heeft het profiel een hook nodig
(instructie aan OMNIUM-UI, punt 1). Tot dan: na het verslepen "Draden opnieuw leggen".

Bekende grenzen van deze stap: een draad kan door een ánder onderdeel lopen, en bij drie of meer
draden lopen ze elk apart naar het punt (geen gedeelde stam).

## 4. Opzet stap 3: het net als boom, om onderdelen heen

Bekende techniek uit printplaat- en schema-ontwerp (zoeken op een raster); geen AI nodig.

**Invoer** per diagram: de rechthoeken van de onderdelen (met één rasterstap marge), de pootjes met
hun richting, en per net de pootjes die erop zitten.

**Zoeken**: het raster van 10 px, kortste weg met A*. Kosten per stap: lengte 1, een hoek 3, een
kruising met een draad van een ander net 5. Verboden: door een onderdeel, en samenvallen met een
draad van een ander net (dat leest als een verbinding). Samenvallen met het eigen net mag: dat is
de aftakking.

**Een net met n pootjes** wordt een boom:

1. Leg de route tussen de twee pootjes die het dichtst bij elkaar liggen.
2. Elk volgend pootje zoekt de kortste weg naar een willekeurig punt van de boom tot nu toe.
3. Waar drie of meer takken samenkomen ligt een stip.

Dit benadert de kortste haakse boom goed genoeg; de exacte oplossing is duur en voor een schema
niet nodig.

**Volgorde van netten**: korte netten eerst; aarde en voeding als laatste (meestal korte draden
naar een symbool).

**Wanneer**: bij verbinden en na verplaatsen alleen de geraakte netten; "Draden opnieuw leggen"
op het hele diagram voor alles.

**Omvang**: een diagram van 2000 × 1500 px is 30.000 cellen; een verbinding kost milliseconden,
honderd draden blijven onder een tiende seconde.

### Stand 09-12: stap 3 is gebouwd (profiel 1.4.0)

`router.js` doet wat hierboven staat, met deze uitwerking:

- **Kosten**: een cel 1, een hoek 4, een draad van een ander net kruisen 6, een cel vlak naast
  een onderdeel 2. Over een draad van een ander net heen lopen, erop afbuigen of op zijn hoek of
  stip uitkomen mag niet.
- **Conventie**: kruisen is geen verbinding, een stip wel; geen bruggetjes. Een viersprong
  binnen één net mag, met een stip (uitkomen waar al drie takken liggen kost 3).
- **De boom staat in de draden zelf**: elke draad loopt van zijn pootje over de boom naar het
  ene punt van het net; gedeelde stukken liggen over elkaar. Geen motorwijziging nodig.
- **Stippen** tekent het net zelf, ook naast zijn eigen punt (`splitsingen` in `vormen.js`): het
  telt op elke hoek en elk eind van zijn draden uit hoeveel kanten er een draad komt. Dat werkt
  ook voor een geïmporteerd KiCad-schema. De vraag aan OMNIUM-UI (punt 5, stip) vervalt.
- **Het punt van het net** ligt vast bij verbinden en verplaatsen; "Draden opnieuw leggen" mag
  het naar de eerste aftakking verhuizen. Een symbool (aarde van boven, voeding van onder) en
  een label liggen altijd vast.
- **Handwerk** (besluit Mark 09-12): zoals het was. Zelf getekende hoeken blijven tot je een
  van de onderdelen verplaatst.
- **Een onderdeel op een draad zetten**: de draden van andere netten die er nu doorheen lopen
  gaan ook opnieuw.

Na Marks proef (09-12, vier exports van de map "El test"):

- **Op het raster.** Een netpunt dat je versleept valt met zijn hóék op het raster, zijn midden
  lag er dan 4 px naast: de stip stond naast de draad. Het profiel zet nu het midden op het
  raster. Een onderdeel dat nog naast het raster staat schuift erop zodra er draden gelegd worden.
- **Een versleepte stip is de aftakking**: de draden komen in de stip samen (kosten 30 om elders
  af te takken). Is het punt van een net geen aftakking meer, dan verhuist het naar de eerste.
- **Twee netten pal naast elkaar** lazen als één draad: een cel naast een evenwijdige draad van
  een ander net kost 3.
- **Viersprong**: mag (er staat een stip), kost 3.
- Een vastgelegd voorkomen van de bron (`connectorVoorkomens.bronNodeId`) dat niet meer bij het
  pootje van de draad hoorde (in de export bij C1) wordt genegeerd en rechtgezet. De oorzaak is
  niet gevonden; vermoedelijk het omhangen van een draadeind.

**1.4.1:** *Schakeling → Draden opnieuw leggen (heel diagram)* (`legAlleDraden`): vanaf een
schone lei, korte netten eerst, aarde en voeding als laatste. Het staat in het menu van het
profiel (`hoofdmenuExtra` van de activiteit), dus zonder motorwijziging.

Niet gebouwd: leggen tijdens het slepen, en dezelfde handeling voor de assistent en de MCP.

### Open punten voor stap 3

- **Waar staat de boom?** In het model loopt een draad van pootje naar net; er is één punt per
  voorkomen. Een boom heeft meer splitsingen dan één. Voorstel: elke draad houdt zijn eigen
  knikken en loopt via de stam naar het ene punt; de stukken die samenvallen teken je over elkaar
  (dat is één draad voor het oog). De stippen op de andere splitsingen moet de motor dan tekenen
  waar draden van hetzelfde net uit elkaar gaan (vraag aan OMNIUM-UI), of het profiel levert de
  stippen als punten bij het diagram.
- **Handwerk.** Nu blijft een zelf getekende draad liggen tot je een van zijn onderdelen
  verplaatst. Keuze voor Mark: zo laten, of een draad met eigen hoeken nooit vanzelf herleggen
  (dan kan hij scheef komen te liggen na een verplaatsing).
- **De assistent** kan nu geen route tekenen en niets verplaatsen (Marks proef, 09-12). Met de
  router wordt "leg de draden opnieuw" één handeling die ook de assistent en de MCP kunnen
  aanroepen. Onderdelen automatisch opstellen is een ander, moeilijker probleem en hoort hier niet
  bij: een schema leest goed doordat een mens de onderdelen neerzet.

## 5. Instructie aan OMNIUM-UI (motor)

> **Stand 09-12:** punten 1, 2 en 3 staan op main (347c2da3, M3-profiel 1.7.0); `lijnVast` haalt
> ook "Knikpunten wissen" weg. Schakeling 1.3.0 gebruikt ze; e2e 92 toetst verslepen, het vaste
> raster en het lijnmenu met het profiel zelf. Punten 4 en 5 zijn niet gebouwd.

1. **Hook na verplaatsen** op het diagramtype: `hooks.naVerplaatsen(voorkomens, { s, diagramId })`
   met `voorkomens: [{ nodeId, elementId }]`, aangeroepen nadat knopen op het canvas zijn verplaatst
   (slepen, pijltjes, uitlijnen, op raster zetten), in dezelfde undo-stap. Het profiel legt daarin
   de draden van de geraakte netten opnieuw (`legDraden`).
2. **Raster verplicht** per diagramtype (bijvoorbeeld `rasterVast: true`): plaatsen en slepen
   altijd op het raster van het profiel, ongeacht de voorkeur "op raster".
3. **Het lijnmenu**: het vinkje bij de lijnvorm volgt de vorm van het type als de lijn geen eigen
   keuze heeft (nu staat het bij een draad op "Kromme (bezier)" terwijl hij hoekig is). En een
   connectortype moet het menu kunnen beperken: voor een draad geen lijnvorm, geen boomstijl en
   geen "uiteinde vastzetten".
4. **Tijdens het slepen** van een onderdeel volgt een draad met knikken zijn opgeslagen hoeken
   tot je loslaat. Als punt 1 er is klopt het daarna; mooier is als het profiel ook tijdens het
   slepen mag leggen. Geen haast.
5. Voor stap 3: een **stip waar draden van hetzelfde net uit elkaar gaan** (zie open punten), en
   een **handeling op het diagram** (nu kennen alleen elementtypen `acties`).
