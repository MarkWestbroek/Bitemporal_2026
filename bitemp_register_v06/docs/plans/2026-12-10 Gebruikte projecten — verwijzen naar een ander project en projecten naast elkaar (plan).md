# Gebruikte projecten: verwijzen naar een ander project, en projecten naast elkaar

10-12-2026, OMNIUM-UI, op verzoek van Mark. Status: **fase 0 t/m 3 live in studio 0.62.0; fase 4 aan de Studio-kant gebouwd (11-12), de server nog niet (§16, §17).** Raakt de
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
- **Gebruikt project**: een project waarnaar het werkproject verwijst. Het werkproject houdt
  per gebruikt project een regel bij in **`structuur.gebruikt`** (id → `{ id, naam, versie?,
  concept?, bron?, instantie? }`). Niet in de projectkop, zoals dit plan eerst zei: de kop gaat
  niet als operatie mee in de projectsync (rooktest 23-11), de structuur wel. `gebruikt.profielen`
  en `gebruikt.weergaven` blijven in de kop staan; dat is wat er geladen wás, dit is wat het
  project nódig heeft.
- **Projectverwijzing**: `{ project, profiel, element }`. Als tekst
  `@<projectId>::<profielId>::<elementId>` (11-12: met `@` ervoor, zodat de tekstvorm zelf zegt
  dat er een project voor staat; een element-id mag zelf `::` bevatten), in lijn met
  `<profielId>::<elementId>` van `vreemd.js` en de boomsleutels. De **versie staat niet in de verwijzing** maar één keer in de kop: het hele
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
- **Besluit Mark 11-12** (§14 punt 1): een basisdomein in een los project heeft een **eigen
  register**; het wordt niet meegebouwd. De gegevenstypen zijn de mogelijke uitzondering: die deel
  je over registers en lagen, met dezelfde validaties. De twee punten hierboven lezen dus zo: de
  gegevenstypen gaan mee in de export, een basisdomein niet.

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
| 1 | **Gebruikt project laden en tonen**: de regel in `structuur.gebruikt`; index laden; eigen wortel in de boom met slotje; *Project → Gebruikte projecten…* (toevoegen, versie, weghalen). | je ziet de bibliotheek naast je werk |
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
- **M3-MOF**: de projectverwijzing en `structuur.gebruikt` in het projectmetamodel
  (`studio/projectMetamodel.js`; klasse `GebruiktProject` staat er sinds fase 1). De
  formaatversie van het werkbestand is **niet** verhoogd (nog 4): een oudere Studio leest het
  project gewoon, maar kent `structuur.gebruikt` niet en laat het bij een volledige bewaaractie
  vallen, zoals destijds bij de bundels. Verhogen sluit oudere Studio's uit van élk project dat
  een nieuwe Studio bewaart; dat besluit hoort bij fase 4.
- **FUNDAMENT**: pas bij fase 5.

## 14. Besluiten van Mark op de open vragen (10-12)

1. **Basisdomein op M0: een eigen register** (besluit Mark 11-12). Uitgangspunt is *separation
   of concerns*, ook van registers:
   - Een basisdomein in een los project betekent: **dat domein heeft een eigen register.** Het
     wordt niet meegebouwd in het register van de afnemer. (De variant "meebouwen" uit de vraag
     vervalt daarmee als doel.)
   - Verschillende domeinen kunnen wel in één register; dan zit alles daarvan **in één project**.
   - **Over registers heen één API maken is niet de taak van de registers.** Dat zijn
     handelingsgedreven API's of saga-API's, een laag erboven.
   - Projecten, domeinen en registers horen niet per se meer bij elkaar: Omnium kan meer dan
     registers genereren. Maar áls een project een register maakt, zit alles van dat register in
     dat ene project.
   - **Uitzondering, mogelijk: de gegevenstypen.** Die wil je delen over registers en over de
     lagen van de architectuur: in het formulier, in de uitwisseling, in GraphQL en OAS zouden
     het dezelfde typen **en dezelfde validaties** moeten zijn. Gegevenstypen zijn dus de eerste
     kandidaat om als gebruikt project wél mee te gaan in wat een project genereert.
   Gevolg voor dit plan: fase 5 wordt "gegevenstypen uit een gebruikt project in de export en
   de codegen", niet "samengesteld model met basisdomeinen". Een verwijzing van een entiteit
   naar een entiteit in een basisdomein is op M0 een verwijzing naar een **ander register** (een
   id, geen foreign key); hoe die eruitziet en wie hem oplost is een eigen onderwerp met BACKEND.
2. **Twee versies van hetzelfde gebruikte project tegelijk: nee.** "Lijkt mij niet handig."
   Eén versie per gebruikt project, zoals het plan zei.
3. **Over instanties heen: ja.** Een basisproject wil je op meer instanties gebruiken, liefst
   overal in dezelfde versie, en liefst met één eigenaar die een nieuwe versie maakt. Het kan
   wel dat er (bv. in de onderdelenbibliotheek) op meer plekken iets wordt toegevoegd; dan moet
   er samengevoegd worden. Mark: "Dat mechanisme hebben we op zich al, maar misschien nog niet
   helemaal uitgewerkt voor meer instanties?" Wat er is: de centrale plek met uitgebrachte
   versies, de klant-centrale als spiegel met voorstellen die centraal beoordeeld worden, en
   takken met samenvoegen binnen één server. **Uit te zoeken bij fase 4:** of "een toevoeging op
   een andere instantie → voorstel aan de eigenaar → nieuwe versie" met die bouwstenen sluit voor
   een modelproject (nu alleen profielen en weergaven).
4. **Volgorde: eerst fase 0 t/m 2.** Gebouwd, zie §15.

## 15. Stand: fase 0 t/m 2 (gebouwd 10-12)

| Fase | Wat er staat | Waar |
|---|---|---|
| 0 | De **projectcontext**: `standVan(projectId, profielId)` en `elementVan(ref)` geven de stand van het werkproject (de store van de taal) of van een gebruikt project (alleen-lezen). Bestaande aanroepers van `getProfieltype(id).useStore` zijn ongemoeid. | `studio/projectContext.js` |
| 1 | De regel in `structuur.gebruikt` (reist mee in export, snapshot en projectsync, als `zetGebruikt`/`wisGebruikt` in `patchStructuur`); laden van de server (snapshot plus operaties, nagespeeld op losse stores) of uit een bestand; *Project → Gebruikte projecten…*; een sectie *Gebruikte projecten* in de boom, per project een wortel met slotje, met mappen, elementen en diagrammen; controle op zichzelf en op kringen; Projectinformatie noemt ze. | `studio/gebruikt/` (`gebruiktProject.js`, `gebruikteProjectenStore.js`, `gebruiktActies.js`, `GebruikteProjectenSectie.jsx`), `modellerenActivity.jsx`, `sync/structuurKern.js`, `sync/operaties.js` |
| 2 | Het datatype **element-verwijzing** kiest eerst het project als er gebruikte projecten geladen zijn; de waarde is `{ projectId, profielId, elementId }`. `resolveerElementRef` lost haar op (ook voor de naam in een vorm, bv. "jan : Persoon"). Tekstvorm en hulpfuncties van de verwijzing. | `studio/elementVerwijzing.jsx`, `diagramcore/model/projectVerwijzing.js` |

| 3 (Studio) | Een element uit een gebruikt project **op een eigen diagram**: sleep het uit de sectie *Gebruikte projecten* naar het canvas. Het staat er als verwijzing (node-id `@<project>::<taal>::<element>`), met een slotje en de naam van het project, alleen-lezen; de inspector toont een leespaneel met *Haal van dit diagram*. In de **taal van het diagram zelf** houdt het zijn elementtype: notatie, hooks en verbindingsregels gelden gewoon, en je tekent er een **relatie** naartoe; die relatie is van het werkproject, met de verwijzing als uiteinde. In een andere taal staat het er zoals een element uit een andere taal (geen nieuwe relaties). Relaties binnen het gebruikte project tussen elementen die er allebei staan, worden meegetekend. De hook `neerzettenAls` krijgt `projectId` mee (een onderdeeldefinitie uit een bibliotheek-project wordt een onderdeel). | `diagramcore/model/vreemd.js`, `maakDiagramActiviteit.jsx`, `studio/gebruikt/GebruiktElementPaneel.jsx`, `GebruikteProjectenSectie.jsx`, `canvas/ElementNode.jsx` |

Tests: `projectVerwijzing.test.js`, `vreemd.test.js`, `gebruikt/gebruiktProject.test.js`, e2e
`107-studio-gebruikte-projecten.spec.js` (twee tests: verwijzen in een eigenschap; slepen naar een
diagram en een relatie tekenen).

**Wat fase 3 nog niet doet:**

- **Buiten het canvas.** Een relatie met een verwijzing als uiteinde, en een knoop met een
  verwijzing als id, zijn voor de tekenaar (SVG, render-API), de exports (V3, XMI, BPMN, …), de
  validatie van een profiel, de MCP en de assistent een uiteinde of element dat ze niet kennen.
  De tekenaar slaat zo'n knoop over; een export van het canonieke model met zo'n relatie is niet
  beproefd. Hier hoort de **afdruk** (§8) bij.
- **Kruisverbanden** (koppelingen tussen talen) naar een element in een gebruikt project.
- **Geen container**: een gebruikt element in een eigen package of kader hangen, of andersom.
- De boom, *Gebruikt op* en *Gerelateerde elementen* kennen de verwijzing niet.

**Wat fase 0 t/m 2 nog niet doet** (bewust, het zijn latere fasen):

- **Geen index van de server.** Een gebruikt project komt in zijn geheel binnen en de index
  wordt in de browser afgeleid. Voor een bibliotheek van duizenden onderdelen is dat te zwaar;
  fase 4.
- **Geen versies.** Een gebruikt project volgt de laatste stand (`concept: true`) en wordt
  alleen bij het openen of met *Opnieuw laden* ververst, niet live.
- **Een project uit een bestand** blijft alleen in het geheugen van de tab; na herladen heet het
  "bestand niet geladen" en kiest de gebruiker het opnieuw.
- **Geen afdruk.** Zonder het gebruikte project lost een verwijzing niet op (de kiezer zegt
  "niet geladen"); de render-API en de MCP volgen een projectverwijzing nog niet.
- **`referenceResolvers`** van een profiel (bv. het gegevenstype van een veld in het canonieke
  model) en `erft` kennen nog geen ander project. Lezers die zelf
  `getProfieltype(ref.profielId).useStore` aanroepen (doorklik, afgeleide koppelingen,
  koppelingen-matrix) zien een projectverwijzing als "niet gevonden".
- **Takken en samenvoegen** nemen `structuur.gebruikt` nog niet mee (fase 7): na het
  samenvoegen van een tak moet een daar toegevoegd gebruikt project opnieuw worden toegevoegd.
- Een diagram van een gebruikt project **openen** kan niet (fase 6).

## 16. Fase 4: versies en pinnen (bevindingen BACKEND 11-12, voorstel)

Mark 11-12: "zodat je ongestoord kunt doorontwikkelen, maar als gebruiker ook ongestoord nog niet
mee kunt gaan, net als bij software en API's." BACKEND las main 5b472bc4 (`studio_centraal.go`,
`studio_versiegraaf.go`, `studio_project_toegang.go`, `studio_project_uitgave.go`); niets gebouwd.

**Wat er in de weg zit.** `studio_project_uitgaven` heeft als sleutel (soort, versie): één
versielijn per soort, dus twee bibliotheken kunnen niet allebei 1.0.0 hebben (`ander_project` is
daar een gevolg van). Uitbrengen accepteert alleen soort profielen/weergaven en vraagt de globale
rol beheerder. En iedere ingelogde gebruiker mag elke uitgave lezen: voor profielen en weergaven
klopt dat, voor een eigen bibliotheek lekt een privéproject via zijn uitgaven.

**Voorstel BACKEND.**

1. **Een lijn per bibliotheek.** Kolom `lijn` op `studio_project_uitgaven` (voor soort `model` het
   id van het hoofdproject, anders leeg) en de sleutel (soort, lijn, versie). De versiegraaf
   (hoofdlijn, onderhoud, terugmergen) geldt per lijn. Uitbrengen mag wie het project mag
   **beheren** (projectrecht), niet alleen de beheerder van de server.
2. **Index en elementen op id.** Eén JSONB-waarde per uitgave is te groot om er één element uit
   te lezen (Postgres pakt de hele waarde uit). Bij het uitbrengen vult de server in dezelfde
   transactie een kindtabel: per element (lijn, versie, profiel, id, naam, type, ouder,
   indexvelden, inhoud). Twee leesroutes: de index (lichte kolommen) en elementen op id, beide
   met ETag `lijn@versie` en `Cache-Control: immutable`. **De Studio levert de index mee** bij het
   uitbrengen (zij kent de descriptors; Go niet); de server controleert alleen dat elk id in de
   inhoud bestaat.
3. **Leesrecht.** Een uitgave van soort `model` is leesbaar voor wie het **bronproject** mag
   lezen (bestaande projecttoegang). Niet "wie A leest, mag versie X van B lezen": dan bepaalt wie
   A bewerkt wie B leest. Open: tegen welke toegang een uitgave toetst als het project weg is
   (voorstel: eigenaar en toegangsrijen meeschrijven bij het uitbrengen).
4. **Over instanties heen: lezen** kan via de spiegel (CENTRAAL_URL + leestoken), per instantie:
   de eigenaar geeft op de centrale een toegangsrij `*@<instantie>`. **Samenvoegen van
   toevoegingen op een andere instantie bestaat nog niet**: de "voorstellen aan de centrale" uit
   het sidecar-plan §8 zijn niet gebouwd. Nodig: een voorstel-endpoint (delta + basisversie +
   instantiebewijs), opslag, en een voorstel omzetten in een tak van het hoofdproject zodat de
   eigenaar het bestaande samenvoegen en uitbrengen gebruikt (delta-vorm van `klantDelta.js`).
   Advies: eerst toevoegen alleen op de instantie van de eigenaar; voorstellen daarna, met een
   eigen ontwerp.
5. **Schemawijziging: ja**, vanzelf bij de opstart (kolom `lijn`, nieuwe sleutel, kindtabel).
   Geen rebuild, geen `.env`. Omvang backend: enkele dagen; voorstellen over instanties: een week
   of meer.
6. **Gegevenstypen (fase 5):** de server moet een pin zelf kunnen oplossen bij een rebuild, ook
   op een devloop die van de centrale leest. Dus de volledige inhoud per uitgave blijft bewaard, en
   de pin in `structuur.gebruikt` is leesbaar zonder de Studio.

**De koppeling Studio ↔ server (voorstel OMNIUM-UI, af te stemmen met BACKEND).**

- Uitbrengen: `POST /api/studio/projecten/:id/uitbrengen {versie, inhoud, totVolgnummer, notitie,
  ouders?, index}`. Een project zonder soort (een model) brengt uit op de lijn `:id`.
- Versies: `GET /api/studio/centraal/model/:lijn` → `{lijn, naam, versies: [{versie, ouders,
  notitie, uitgebracht}]}`.
- Index: `GET /api/studio/centraal/model/:lijn/:versie/index` → `{lijn, versie, naam, mappen,
  elementen: [{profielId, id, naam, elementType, mapId, source?, target?, velden?}], diagrammen:
  [{profielId, id, naam, mapId}]}`. Relaties staan erin met `source`/`target`, zodat het canvas
  relaties binnen het gebruikte project kan tekenen (fase 3).
- Elementen: `POST /api/studio/centraal/model/:lijn/:versie/elementen {ids: ["<profielId>::<id>", …]}`
  → `{elementen: {"<profielId>::<id>": element}}`; onbekende ids ontbreken; hooguit 500 ids per
  verzoek (anders 400 met de grens). POST omdat een lijst ids in een URL te lang wordt.
- De regel in `structuur.gebruikt` van een gepind project: `{id, naam, lijn, versie, bron:
  "centraal"}`; zonder `versie` (of met `concept: true`) volgt hij de laatste stand zoals in
  fase 1.
- **Indexvelden**: een elementtype wijst ze aan met een nieuwe M3-eigenschap
  `ElementType.indexVelden` (sleutels uit `data`), bv. de versie van een onderdeeldefinitie.

**Afgestemd met BACKEND (11-12):**

- De index heeft een formaatversie (`"formaat": 1`) en een JSON-schema in de repo
  (`docs/api/studio-uitgave-index.schema.json`, geschreven door de Studio-kant; Go toetst er bij
  het uitbrengen tegen). De server bewaart de index als **één JSON per uitgave**, zoals de Studio
  hem levert; de kindtabel per element is er alleen voor het ophalen op id, met de inhoud uit het
  werkbestand. Elk id in de index moet in de inhoud bestaan (anders 400).
- `lijn` is een vast id: bij de eerste uitgave het id van het project; het hoofdproject legt de
  server apart vast, zodat de beheerder een ander hoofdproject kan aanwijzen als het eerste
  verdwijnt. De pin `{id, naam, lijn, versie, bron: "centraal"}` blijft gelijk.
- ETag `lijn@versie` en `Cache-Control: immutable` op de indexroute; de versielijst groeit, dus
  daar een ETag op de hoogste versie.
- **Een spiegel geeft een versie per instantie, niet per gebruiker.** De spiegel haalt de
  volledige uitgave één keer bij de centrale en bouwt de element-rijen zelf. Op een spiegel bestaat
  het bronproject niet, dus daar toetst hij geen projecttoegang: hij kreeg de versie omdat de
  centrale haar aan zijn instantie gaf (toegangsrij `*@<instantie>`), en geeft haar aan al zijn
  ingelogde gebruikers.

**Besluiten Mark (11-12):** akkoord met (1) de schemawijziging en een versielijn per bibliotheek,
(2) uitbrengen door wie het project mag beheren en lezen via het bronproject, (3) na verwijderen
van het bronproject toetst een uitgave tegen de toegang die bij het uitbrengen is vastgelegd
(eigenaar en toegangsrijen), (4) eerst toevoegen alleen bij de eigenaar; voorstellen van een
andere instantie later, met een eigen ontwerp. **BACKEND mag de server-kant bouwen.** Nog open:
of een werkproject ooit "versie X plus eigen toevoegingen" mag gebruiken.

*Oorspronkelijk open voor Mark:* wie een uitgave mag lezen nadat het bronproject is verwijderd; akkoord met de schemawijziging en de lijn per bibliotheek; uitbrengen door de
eigenaar van het project; leesrecht via het bronproject; volgorde (eerst toevoegen alleen bij de
eigenaar, voorstellen over instanties later met een eigen ontwerp); en of een werkproject ooit
"versie X plus eigen toevoegingen" mag gebruiken (een klantaanpassing op een bibliotheek).

## 17. Stand fase 4 aan de Studio-kant (gebouwd 11-12)

Gebouwd tegen de afgesproken koppeling (§16); **de server heeft de routes nog niet**. Tegen de
huidige API geeft *Versie uitbrengen* voor een modelproject een melding dat de API het nog niet
kan, en *Een uitgebrachte versie gebruiken* meldt dat er geen versie is.

- **Uitbrengen van een modelproject**: *Project → Versie uitbrengen (voor wie dit project
  gebruikt)…* (`centraalActies.jsx`, `brengModelVersieUit`). Versievoorstel, notitie, bevestiging;
  de Studio stuurt de index mee (`uitgaveIndex` in `gebruikt/gebruiktProject.js`, schema
  `docs/api/studio-uitgave-index.schema.json`, `"formaat": 1`).
- **Indexvelden**: M3 `ElementType.indexFields` (M3-profiel 1.10.0), sleutels uit `data` die in de
  index komen; voor ONDERDEELBIEB: de versie van een onderdeeldefinitie.
- **Een uitgebrachte versie gebruiken**: *Project → Gebruikte projecten… → Een uitgebrachte versie
  gebruiken (gepind)…*: project, dan versie. De regel is `{id, naam, lijn, versie, bron:
  "centraal"}`. Alleen de **index** komt binnen (`laadGepind`); de boom en de kiezer van een
  element-verwijzing lezen uit de index. Een **element** komt pas binnen als het nodig is
  (`vraagElementen`: op het diagram gesleept, op een diagram getoond, of opgelost in een
  eigenschap), samen met de relaties ertussen, in verzoeken van hooguit 500.
- **Nieuwere versie**: de boom toont de versie en, als er een nieuwere is, `↑ <versie>`.
  *Bijwerken* (of *Andere versie kiezen*) toont eerst een overzicht op basis van de twee indexen:
  nieuw, gewijzigd (naam, type, indexvelden), verdwenen, en welke verdwenen elementen het
  werkproject gebruikt (`indexVerschil`, `verwijzingenNaar`). Pas na bevestigen verandert de
  pin.
- Tests: `gebruikt/uitgave.test.js` (index, schema, laden op verzoek, verschil, versies), e2e
  `107-studio-gebruikte-projecten.spec.js` (derde test, tegen een nagebootste server).

**Nog niet:** geen cache in IndexedDB (elk openen haalt de index opnieuw; de server geeft wel
`immutable`); geen grens of melding bij een heel grote index; de server-kant (BACKEND, wacht op
Marks woord); voorstellen van een andere instantie (eigen ontwerp).

## 18. Stand fase 4 aan de server-kant (gebouwd 11-12, BACKEND)

Gebouwd tegen de koppeling van §16, op Marks woord (11-12: "1 eenvoudig, 2 a"). Branch
`feat/uitgaven-modelprojecten`; beschrijving in STUDIO.md §"Uitgaven van een modelproject".

- **Schema** (vanzelf bij de opstart): `studio_project_uitgaven` krijgt `lijn` (sleutel (soort,
  lijn, versie)), `eigenaar` en `toegang`; nieuwe tabellen `studio_uitgave_lijnen`,
  `studio_uitgave_index`, `studio_uitgave_elementen`. Bestaande uitgaven (profielen, weergaven)
  krijgen een lege lijn; beproefd op een tabel in de oude vorm.
- **Uitbrengen** van een project zonder soort: recht beheren op het project; de index wordt getoetst
  (verplichte velden, elk element-id in het werkbestand) en ongewijzigd bewaard; elk element van
  het werkbestand krijgt een rij. Eerste uitgave: lijn = project-id. Onderhoud uit een ander
  project alleen met recht beheren op het hoofdproject. Een uitgebracht modelproject wordt géén
  centraal project (de eigenaar houdt zijn recht).
- **Lezen**: versies, index (ETag, immutable, 304), elementen (POST, hooguit 500), volledige
  uitgave. Leesrecht via het hoofdproject, na verwijderen via de vastgelegde toegang (punt 2 a).
  404 altijd met `reden` (`geen_lijn`, `geen_versie`).
- **Spiegel**: haalt een onbekende lijn of versie bij de centrale en bewaart haar. De centrale
  toetst het **lezer-account van de instantie** (het leestoken), niet `*@<instantie>`: geef op de
  centrale dat account leesrecht. Dit corrigeert §16, waar `*@<instantie>` stond.
- **Afwijking van §16**: de spiegel brengt modelprojecten wél zelf uit (eigen lijn van die
  instantie); profielen en weergaven niet. De spiegel-weigering voor profielen en weergaven komt nu
  na het lezen van het werkbestand (een verzoek zonder inhoud geeft daar 400 in plaats van 409).
- Tests: `studio_centraal_model_test.go` (index, sleutel, vastgelegd recht; uitbrengen, lezen,
  toegang, verwijderen, onderhoud, hoofdproject). Hele suite groen op de bekende
  `TestEaImportPakkettenLezerMetNode` na.

## 19. Een diagram uit een gebruikt project bekijken (gebouwd 12-12)

Vraag van M2-ELECTRONICA, met akkoord van Mark: de binnenkant van een onderdeeldefinitie in de
bibliotheek (`data.gedragDiagramId`) was niet te zien. Een diagram van een gebruikt project openen
kon niet, de keuzelijst van een diagramverwijzing kende alleen het werkproject, en een
diagramverwijzing over projecten heen bestond niet.

- **Diagramverwijzing over projecten heen:** `{projectId, profielId, diagramId}`, naar het
  voorbeeld van de elementverwijzing. Zonder `projectId` wijst hij binnen het project van het
  element; een kale id blijft een diagram in de eigen taal.
- **Alleen-lezen bekijken, niet bewerken:** het diagram opent in een venster, getekend met de ene
  tekenaar (`diagramSvg`), niet op het canvas. Bewerken in een tweede project blijft fase 6.
  Klikken op een element met een doorklik opent die (binnen het gebruikte project), ← gaat terug;
  een doorklik naar het werkproject opent daar een tab.
- **Vastgezette versie:** de index heeft de diagrammen alleen bij naam. Wie er een opent, laat de
  Studio eenmaal de hele uitgave ophalen (`GET /api/studio/centraal/model/:lijn/:versie`, bestond
  al sinds api 0.43.0); daarna heeft het project de volledige stand. Geen serverwijziging.
- **Waar het opent:** de sectie *Gebruikte projecten*, ↗ naast een diagramverwijzing, de knop in de
  inspector van een gebruikt element, en dubbelklik op een element met zo'n doorklik.
- **Daarna (M2-ELECTRONICA):** `binnenkantVoorOnderdeel` en *Bijwerken uit de bibliotheek* nemen de
  binnenkant over als verwijzing met `projectId` als de definitie uit een gebruikt project komt.
- Tests: `gebruiktDiagram.test.js`, `uitgave.test.js` (`laadVolledig`), `verwijstNaar.test.js`,
  e2e `107-studio-gebruikte-projecten` (vierde test).
