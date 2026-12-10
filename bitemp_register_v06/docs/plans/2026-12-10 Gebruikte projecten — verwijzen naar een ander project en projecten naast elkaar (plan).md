# Gebruikte projecten: verwijzen naar een ander project, en projecten naast elkaar

10-12-2026, OMNIUM-UI, op verzoek van Mark. Status: **plan, niets gebouwd.** Raakt de
onderdeelbibliotheek van Schakeling (ONDERDEELBIEB, M2-ELECTRONICA), het canonieke model met
gegevenstypen en basisdomeinen (BACKEND, FUNDAMENT), de render-API en de MCP.

## 1. De vraag

Mark, 10-12: Archi opent meerdere projecten netjes naast elkaar, maar je kunt niet verwijzen naar
een element in een ander project; kopiëren kan, en dat geeft een kopie (met, meent hij, hetzelfde
id). Wij willen **gebruiken, by reference, zonder kopiëren**: zoals de onderdeelbibliotheek van
een schakeling, en ook voor het CM met gegevenstypen en voor basisdomeinen.

Besluiten van Mark bij dit plan (10-12):

- **Pinnen.** Een project gebruikt een **vaste versie** van een ander project; bijwerken is een
  bewuste handeling.
- **Naast elkaar in één venster is een wens**, niet alleen twee tabs.

## 2. Wat er al ligt

| Wat | Waar | Wat het hier betekent |
|---|---|---|
| Verwijzen over projecten vraagt `(project, profiel, element)`; het risico is browsergeheugen | plan *2026-10-12 Koppeldiagram* §8 | de vorm van de verwijzing, en waarom we niet alles laden |
| Een element uit een andere taal op een diagram, als verwijzing `<profiel>::<element>` | `diagramcore/model/vreemd.js` (07-11) | het mechanisme dat we uitbreiden met een project ervoor |
| Werkkopie per project, een tab onthoudt zijn project | BACKLOG TAB-1 (11-11), STUDIO.md "Werkkopie per project" | twee tabs met twee projecten werkt al |
| Klembord over tabs en projecten | BACKLOG KLEM-1 | nog een wens; blijft nuttig naast dit plan |
| De projectkop noemt wat een project gebruikt (`gebruikt`: profielen, weergaven, met versie); waarschuwing bij verschil | `studio/projectGebruik.js` (22-11) | hier komt het gebruikte modelproject bij |
| Uitbrengen: een werkbestand wordt een onveranderlijke versie; een release pint exact vast | `handlers/studio_centraal.go`, tabel `studio_project_uitgaven` (api 0.32.0) | zo krijgt een bibliotheek versies om op te pinnen |
| Bibliotheek = apart, voor de meesten alleen-lezen project; voorlopig een map in het project; verwijzen via het id van de definitie; het schema houdt de versie | besluiten Mark 09-12 en 10-12, plan *2026-12-10 Schakeling — overdracht bibliotheek* | de eerste gebruiker van dit plan |
| Overerving over domeinen (`erft`), bouwen met een deel van de domeinen | `docs/overerving-analyse.md`, CODEGEN §12 | de backend kent "een model uit meer delen" al op M0 |

## 3. Twee wensen, één ondergrond

1. **Gebruiken by reference.** Een werkproject gebruikt een ander project en verwijst naar
   elementen daarin, zonder ze te kopiëren.
2. **Naast elkaar in één venster.** Meerdere projecten tegelijk open in de boom, elk bewerkbaar
   naar het recht van de gebruiker.

Beide vragen hetzelfde van de Studio: **meer dan één project tegelijk in het geheugen.** Nu is
dat er één: per taal bestaat één store (`getProfieltype(id).useStore`), en de projectboom
(`useModellerenStore`) kent één project. Wens 1 kan met een alleen-lezen lading ernaast; wens 2
vraagt dat de stores per project bestaan. We bouwen de ondergrond zo dat wens 1 de eerste stap is
van wens 2, niet een zijpad.

## 4. Begrippen

- **Werkproject**: het project waarin je werkt.
- **Gebruikt project**: een project waarnaar het werkproject verwijst. In de kop:
  `gebruikt.modellen: [{ id, naam, versie, instantie? }]`, naast het bestaande
  `gebruikt.profielen` en `gebruikt.weergaven`.
- **Projectverwijzing**: `{ project, profiel, element }`. Als tekst
  `<projectId>::<profielId>::<elementId>`, in lijn met `<profielId>::<elementId>` van `vreemd.js`
  en de boomsleutels. De **versie staat niet in de verwijzing** maar één keer in de kop: het hele
  werkproject ziet één versie van een gebruikt project.
- **Afdruk**: wat het werkproject van een gebruikt element bewaart om zonder het gebruikte project
  te kunnen tekenen en exporteren (naam, type, wat de vorm nodig heeft). Alleen-lezen; de bron
  wint.

Niveaus: een gebruikt project is een **M1-project**, net als het werkproject. Dit plan voegt geen
M2 of M3 toe; de verwijzing is een eigenschap van het projectmetamodel
(`studio/projectMetamodel.js`, pakket Werkbestand).

## 5. Regels

1. **Eén richting.** Een werkproject gebruikt een bibliotheek; een kring van projecten die elkaar
   gebruiken is niet toegestaan (controle bij toevoegen, over de hele keten).
2. **Gepind op een uitgebrachte versie.** Een gebruikt project moet uitgebracht zijn; een concept
   gebruiken kan alleen door wie het mag bewerken, en heet dan in de kop `concept: true` (zoals bij
   profielen). Is er een nieuwere versie, dan een melding, geen automatische overgang.
3. **Bijwerken is een handeling** met een overzicht: welke gebruikte elementen veranderen,
   welke zijn verdwenen. Verdwenen elementen blijven als afdruk staan, gemarkeerd, tot de
   gebruiker ze vervangt of weghaalt.
4. **De relatie is van het werkproject.** Een relatie van een eigen element naar een gebruikt
   element, een voorkomen op een diagram, een veld met een gebruikt gegevenstype: ze staan in het
   werkproject. In het gebruikte project verandert niets; het weet niet wie het gebruikt.
5. **Geen bewerken via de verwijzing.** Een gebruikt element is in het werkproject alleen-lezen,
   ook als de gebruiker het gebruikte project wel mag bewerken. Bewerken doe je in dat project
   zelf (wens 2 maakt dat één klik).
6. **UUID is identiteit, naampad is betekenis** (Mark 31-10): de verwijzing draagt het id; de
   naam in de afdruk is weergave.
7. **Leesrecht.** Wie het werkproject mag lezen maar het gebruikte project niet, ziet de
   afdrukken. De afdruk bevat dus niet meer dan wat op het diagram of in het veld te zien is.

## 6. Waar een verwijzing mag staan

| Plek | Voorbeeld | Hoe |
|---|---|---|
| Waarde van een verwijzings-eigenschap | het gegevenstype van een veld; `data.definitie` van een onderdeel | de `referenceResolvers` leveren ook kandidaten uit gebruikte projecten; de waarde is een projectverwijzing |
| Supertype | een entiteit `erft` van een entiteit in een basisdomein | zelfde, op de eigenschap `erft` |
| Voorkomen op een diagram | een GE uit het basisdomein op een eigen klassediagram | `vreemd.js`: de node-id wordt de projectverwijzing |
| Uiteinde van een relatie | eigen entiteit → entiteit in het basisdomein | `source`/`target` mag een projectverwijzing zijn; de relatie staat in het werkproject |
| Kruisverband | eigen proces realiseert een dienst uit een ander project | `links` krijgt het project erbij |

Niet in fase 1 t/m 3: een gebruikt **diagram** tonen als eigen tab in het werkproject (dat is
wens 2), en een eigen element in een **container** van een gebruikt project hangen.

## 7. Laden en geheugen

- Een gebruikt project wordt **alleen-lezen** geladen, in eigen stores, los van het werkproject.
- Eerst alleen een **index**: per element id, naam, type en ouder in de boom. Een KiCad-bibliotheek
  heeft duizenden onderdelen; een zoekvenster en de boom hebben niet meer nodig.
- De index draagt per element ook de **indexvelden** die het profiel voor dat elementtype
  aanwijst: een paar kleine waarden uit `data` die een controle zonder het hele element moet
  kunnen lezen. Eerste geval (ONDERDEELBIEB, 10-12): de versie van een onderdeeldefinitie, zodat
  "is dit onderdeel nog bij?" op de index kan lopen. Hoe een profiel ze aanwijst (een eigenschap
  op het elementtype) kiezen we in fase 1, met M3-MOF.
- Een element komt **helemaal** binnen als het gebruikt of geopend wordt.
- De server levert daarvoor een uitgave in twee vormen: de index, en elementen op id. Een uitgave
  is onveranderlijk, dus onbeperkt te cachen (IndexedDB, sleutel project + versie).
- Lokaal zonder server (een project uit een bestand): het gebruikte project wordt als bestand
  erbij geopend; de Studio vraagt erom als de kop er een noemt en het niet geladen is.

## 8. De afdruk

Per gebruikt element bewaart het werkproject, in `structuur.gebruikteElementen` (of een eigen
blok naast `profielen`; te kiezen in fase 3):

    { verwijzing, versie, naam, elementType, data?: {wat de vorm nodig heeft}, compartimenten? }

- Gevuld en ververst als het gebruikte project geladen is; nooit met de hand bewerkt.
- Gebruikt door: het canvas en de tekenaar als het gebruikte project er niet is; de render-API en
  de MCP als ze het gebruikte project niet mogen of kunnen lezen; een export naar een bestand.
- Dit is de "kopie met hetzelfde id" van Archi, maar uitdrukkelijk als afgeleide: er is één bron.

## 9. Wie de verwijzing nog meer moet volgen

| Afnemer | Wat er moet gebeuren |
|---|---|
| Canvas en inspector | gebruikt element alleen-lezen, met een merkteken en "Open in zijn project" |
| Tekenaar, render-API (`render-svc`) | de afdruk volstaat; geen tweede project nodig om te tekenen |
| Projectsync (operaties) | `gebruikt` en de afdrukken reizen als structuur-operaties; `MODEL_OPS` bijhouden |
| MCP (`tools/omnium-mcp`) | `project_bekijken` toont gebruikte projecten en hun elementen (index); een plan mag ernaar verwijzen |
| Assistent | ziet gebruikte elementen als bestaand, alleen-lezen |
| Validatie van een profiel | een verwijzing die niet oplost is een melding; verbindingsregels gelden op het type uit de afdruk |
| Export V3 en codegen (CM) | het werkproject plus de gebruikte gegevenstypen en basisdomeinen als één geheel; zie §10 |
| Takken en samenvoegen (`studio/takken`) | `gebruikt` en de afdrukken doen mee in het verschil |
| Transformaties | lezen via dezelfde oplosser; een regelset ziet geen verschil tussen eigen en gebruikt |

## 10. Het canonieke model: gegevenstypen en basisdomeinen

Dit is de zwaarste toepassing en heeft een eigen besluit nodig vóór fase 5.

- **Gegevenstypen** (BSN, Postcode, …) in een eigen project dat elk CM-project gebruikt. In het
  werkproject is het veldtype een projectverwijzing. Bij de export naar V3 komen de gebruikte
  gegevenstypen mee in het bestand; voor de codegen verandert er dan niets.
- **Basisdomeinen** (Partij, Zaak, Aanvraag). Een domein dat `erft` van of verwijst naar een
  entiteit uit een basisdomein. De backend kent dit op M0 al: overerving over domeinen, en bouwen
  met een deel van de domeinen (`gebouwde_domeinen`). De export moet het werkproject en de
  gebruikte domeinen als **samengesteld model** leveren, met per domein waar het vandaan komt
  (project en versie), zodat een register weet met welke versie van het basisdomein het gebouwd is.
- **Open vraag voor Mark en BACKEND:** hoort een basisdomein in het register van de afnemer
  (mee-gegenereerd, eigen tabellen), of in een eigen register waarnaar verwezen wordt (façade,
  `docs/facade-cg-registers`)? Dit plan regelt alleen het eerste; het tweede is verwijzen op M0 en
  een ander onderwerp.

## 11. Naast elkaar in één venster

De ondergrond van fase 1 (stores per project) maakt dit mogelijk; wat erbij komt:

- **De boom toont meer wortels**: het werkproject en elk geopend project, elk met zijn eigen
  mappen (zoals Archi). Een gebruikt project staat er alleen-lezen bij; *Open om te bewerken*
  maakt het een tweede werkproject, als de gebruiker dat recht heeft.
- **Elk tabblad hoort bij een project**; de tab toont dat (kleur of voorvoegsel). Bewaren,
  ongedaan maken, projectsync en de werkkopie lopen per project, zoals nu per tab van de browser.
- **Slepen tussen projecten**: uit een gebruikt project naar een eigen diagram = verwijzen
  (dit plan). Uit een tweede werkproject dat niet gebruikt wordt = de vraag "gebruiken of
  kopiëren?"; gebruiken voegt het project toe aan `gebruikt` (als het uitgebracht is).
- **Wat het raakt**: `getProfieltype(id).useStore` is nu één store per taal en wordt een store
  per (project, taal); elke aanroeper die "de store van deze taal" vraagt, moet zeggen van welk
  project. Dat zijn veel plekken (activiteiten, assistent, transformaties, export). Daarom eerst
  een **projectcontext**: een functie die voor het actieve project de stores geeft, met het
  werkproject als standaard, zodat bestaande aanroepers blijven werken en stap voor stap overgaan.

Risico's: geheugen (meer volledige projecten tegelijk; een grens met een melding), en verwarring
over welk project een handeling raakt (daarom het project zichtbaar op tab en in de titel).

## 12. Fasen

| Fase | Wat | Levert op |
|---|---|---|
| 0 | **Projectcontext**: stores per (project, taal) achter één functie, werkproject als standaard. Geen zichtbaar verschil. | de ondergrond voor alles hierna |
| 1 | **Gebruikt project laden en tonen**: `gebruikt.modellen` in de kop; index laden; eigen wortel in de boom met slotje; *Project → Gebruikte projecten…* (toevoegen, versie, weghalen). | je ziet de bibliotheek naast je werk |
| 2 | **Verwijzen in een eigenschap**: kandidaten uit gebruikte projecten in de `referenceResolvers` en het zoekvenster; de waarde is een projectverwijzing; oplosser met afdruk. | onderdeelbibliotheek van Schakeling; gegevenstype als veldtype |
| 3 | **Op het diagram en in relaties**: voorkomen, uiteinde van een relatie, kruisverband; afdruk in het werkbestand; tekenaar en render-API. | basisdomein op een eigen klassediagram |
| 4 | **Versies**: een modelproject uitbrengen (soort `bibliotheek` of gewoon `model` in `studio_project_uitgaven`); pinnen; melding bij een nieuwere versie; bijwerken met overzicht. Server: index en elementen op id per uitgave. | pinnen zoals besloten |
| 5 | **Export en codegen voor het CM**: samengesteld model, herkomst per domein. Na het besluit van §10. | CM met gegevenstypen en basisdomeinen |
| 6 | **Naast elkaar bewerken**: meer wortels in de boom, tab per project, slepen tussen projecten. | wens 2 |
| 7 | MCP en assistent; takken en samenvoegen; klembord over projecten (KLEM-1). | de randen |

Fase 0 t/m 2 zijn Studio-werk zonder serverwijziging: tot fase 4 is een gebruikt project een
project waar de gebruiker leesrecht op heeft, in zijn laatste stand, en noemt de kop die stand als
`concept`. Dat is genoeg om de bibliotheek van Schakeling van "map in het project" naar "eigen
project" te brengen zonder dat de schema's veranderen, omdat ze al via het id van de definitie
verwijzen.

## 13. Wat dit van anderen vraagt

- **ONDERDEELBIEB, M2-ELECTRONICA**: blijf verwijzen via het id van de definitie
  (`data.definitie`), en houd de versie bij het onderdeel (`definitieVersie`) zoals afgesproken.
  Na fase 4 staat de versie van het gebruikte project in de kop; `definitieVersie` per onderdeel
  blijft dan zinvol als "met welke versie getekend". Niets nu aanpassen.
  Afgestemd met ONDERDEELBIEB (10-12): het lezen van `data.definitie` zit op één plek
  (`definitieId()` in `bibliotheek/definitie.js`), dus de projectverwijzing is daar bij te zetten.
  Op het canvas leest niemand de definitie (elk onderdeel draagt zijn eigen symbool en pootjes);
  de hele definitie is alleen nodig bij plaatsen, bijwerken en draaien. De `definitieStempel`
  (een hash van wat een onderdeel overneemt) blijft nodig zolang een definitie kan veranderen
  zonder nieuw versienummer: dus bij een map in het eigen project, én bij een gebruikt project dat
  nog de laatste stand volgt (tot fase 4). Pas bij een gepinde, uitgebrachte versie volstaat de
  versie en kan de stempel vervallen.
- **BACKEND**: fase 4 (uitgaven voor modelprojecten, index en elementen op id, leesrecht) en het
  besluit van §10. Schemawijziging: waarschijnlijk geen nieuwe tabel, wel een nieuwe soort in
  `studio_project_uitgaven`; te bevestigen.
- **M3-MOF**: de projectverwijzing en `gebruikt.modellen` in het projectmetamodel
  (`studio/projectMetamodel.js`); het werkbestand gaat een formaatversie omhoog (nu 4).
- **FUNDAMENT**: pas bij fase 5.

## 14. Open vragen voor Mark

1. §10: een basisdomein mee-genereren in het register van de afnemer, of ook verwijzen op M0?
2. Mag een werkproject **twee versies** van hetzelfde gebruikte project zien (bv. tijdens een
   overgang)? Dit plan zegt nee: één versie per gebruikt project.
3. Gebruiken over **instanties** heen (een bibliotheek op app, een werkproject op een
   klant-instantie): via de centrale plek en het leestoken, zoals profielen en weergaven? Het
   veld `instantie` in §4 is daarvoor gereserveerd; niet in de eerste fasen.
4. Volgorde: eerst fase 0 t/m 2 voor de onderdeelbibliotheek, of eerst fase 6 (naast elkaar
   bewerken)? Voorstel: 0 t/m 2, omdat daar een afnemer op wacht.
