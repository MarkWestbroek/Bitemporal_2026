# Bizzdesign Enterprise Studio: import en export

Stand 08-12-2026. **Import van UML werkt** (lezer, tests, Studio-knop, script). ArchiMate en BPMN
uit hetzelfde bestand zijn de volgende stappen; **terugschrijven is nog niet gebouwd en nog niet
beproefd**.

Aanleiding (Mark, 08-12): uitwisselen met Bizzdesign gaat het best via hun eigen bestandsformaat.
Het is geen uitwisselformaat, maar de open formaten die Bizzdesign biedt dekken niet alles (UML
bijvoorbeeld niet). De opzet is dezelfde als bij Sparx EA (`.qea` lezen, zie
`docs/plans/2026-10-07 Sparx EA-sync …`): het hele bestand lezen, niets weggooien, en id's
bewaren voor de terugweg.

## 1. Het formaat

Een modelpakket is één XML-bestand: `.xma`, of `.xmam` als de metamodellen erin zitten. Niet
gecomprimeerd, UTF-8, een eigen schema (geen XMI). Uitgezocht op een echt klantpakket van 218 MB
met 600.000 objecten (45 modellen: BPMN, ArchiMate 3 en UML, 2.400 views); dat bestand zelf is
vertrouwelijk en staat niet in de repo.

```
MM_Document version="2.0"
└─ MM_StorageUnit
   ├─ builtins:MM_MetaModel nm="ArchiMate" | "UML" | "BPMN" | …   alleen in .xmam: de typen met hun velden
   ├─ builtins:MM_ConfigurationAssets                             symbolen
   └─ MM_ModelPackage:MM_ModelPackage
      ├─ nm                                  naam van het pakket
      ├─ MM_Folders → MM_Folder (nm, MM_Folders, MM_Models)       mappen, genest
      ├─ MM_Models → UML:UMLMM_Model | ArchiMate:ArchiMateMM_Model | BPMN:BPMNMM_Model
      │     └─ MM_Modules
      │        ├─ MM_Module nm="SemanticModule"    de inhoud: elementen, relaties, views
      │        └─ MM_Module nm="GraphicalModule"   de tekening, één per view
      └─ MM_Users                            accounts (e-mailadressen)
```

Wat je moet weten om het te lezen:

- **Eigenschappen** staan in `MM_ProfileValues`: `MM_Value name="nm"` is de naam, `doc` (type
  `rtf`) de documentatie, `MM_Struct` een samengestelde waarde (een associatie-uiteinde).
- **Relaties** zijn elementen met `from` en `to`, in een lijst `Relations` naast de elementen.
- **Inhoud en tekening zijn gescheiden.** Een view heeft per getekend element een verwijzing
  (`UML_ClassRef id=… to=<element>`). In de GraphicalModule wijst een vorm (`MM_Node`) of lijn
  (`MM_DirectedRel`) met `mm_semanticObject` naar die verwijzing; de canvas-vorm wijst naar de view.
- **Posities** (`MM_Rect x y w h`) zijn relatief aan de vorm waarin een vorm staat (een klasse in
  een package). Knikpunten (`MM_Point`) staan los van de eindvormen.
- **Id's zijn tellers**, geen GUID's: uniek binnen één pakket. Of Enterprise Studio ze bij opslaan
  laat staan, is niet uit één bestand te zien (zie §5).

UML in het bijzonder: `UML_ElementsScheme` (bovenste indeling) → `UML_Package` →
`UML_Class`/`UML_Enumeration`/`UML_DataType`/`UML_PrimitiveType` met `UML_Attributes`,
`UML_Operations`, `UML_EnumerationLiterals`. Bij een `UML_Association` zegt `aggregation` op een
uiteinde dat **daar het geheel zit** (de ruit); `isNavigable=false` op één kant geeft een pijl naar
de andere. Een `UML_AssociationClass` is de stippellijn van een associatie naar haar klasse
(`from` = de associatie): een associatieklasse is in Bizzdesign dus drie dingen (associatie, klasse,
koppeling).

Lijnen op een view: per uiteinde een aanhechtpunt binnen de vorm (`mm_fromx`/`mm_fromy`,
`mm_tox`/`mm_toy`, vanaf de linkerbovenhoek van de vorm) en daartussen de punten van `mm_line`. De
stippellijn van een associatieklasse zegt waar ze op de lijn begint: `mm_fromLineSegment` (welk deel)
en `mm_fromLineSegmentPercentage` (0–1 daarop).

## 2. Wat er gebouwd is

Alles in `web/vite/src/diagramprofielen/bizzdesign/`:

| Bestand | Wat |
|---|---|
| `xmlStroom.js` | stromende XML-lezer; kan een deelboom overslaan zonder hem te ontleden |
| `xmaLezer.js` | bestand → boom van het modelpakket en de lijst modellen (taal, naam, map). Metamodellen, symbolen en accounts worden nooit gelezen; van talen zonder lezer alleen naam en map |
| `xmaNaarPuurUml.js` | één UML-model → puur-uml (`{elements, diagrams, verslag}`) |
| `xmaProject.js` | heel pakket → werkbestand `studio-project` v3, met de boom van Bizzdesign als mappen |
| `importXma.js` | de Studio-kant: bestand kiezen, model kiezen, melding van wat is weggelaten |
| `fixtures/bibliotheek.xmam` | verzonnen voorbeeld in het echte formaat, voor de tests |

Het klantpakket van 218 MB leest in ongeveer een halve seconde tot de UML-modellen (de rest wordt
overgeslagen) en gebruikt daarbij rond 200 MB geheugen.

### Gebruik

- **In de Studio:** UML → *Importeer Sparx EA … of Bizzdesign (.xma/.xmam)*. Zet één UML-model in
  het UML-profiel, zonder projectboom. Het bestand verlaat de browser niet.
- **Heel pakket als project** (vanuit `web/vite`):

  ```
  node scripts/importeer-xma.mjs --xma <pad> --lijst
  node scripts/importeer-xma.mjs --xma <pad> --uit <werkbestand.json>
  node scripts/importeer-xma.mjs --xma <pad> --api <basis> --token-env <NAAM> --naam "<project>" --schrijvers mark
  ```

  De laatste maakt een **nieuw, besloten** project op een Omnium-server (alleen de eigenaar van
  het token en wie je noemt). Bestaat de naam al, dan gebeurt er niets. Met `--vervang` wordt de
  inhoud van dat project vervangen door een verse import, maar alleen als er in de Studio nog
  niets in gewijzigd is (geen operaties in het log na de snapshot); de toegang blijft. Met
  `--vervang --ook-gewijzigd` vervallen die wijzigingen uitdrukkelijk: de nieuwe inhoud geldt dan
  tot en met de laatste operatie (`tot_volgnummer`), zodat de Studio ze niet opnieuw afspeelt.
  Samenvoegen met een project waarin gewerkt is, is nog niet gebouwd.

## 3. Wat overkomt (UML → puur-uml)

| Bizzdesign | Omnium |
|---|---|
| `UML_ElementsScheme`, `UML_Package` | package, met `bevat` naar de inhoud |
| `UML_Class`, `UML_Interface`, `UML_Enumeration`, `UML_DataType`, `UML_PrimitiveType` | klasse, interface, enumeratie, datatype |
| attribuut, operatie, literal | velden; zichtbaarheid, afgeleid, kardinaliteit, type (naam van het type) |
| `doc` (rtf) | `data.beschrijving` als platte tekst; het origineel in `data.bizzDocRtf` |
| `UML_Association` | associatie. Een ruit is de eigenschap `data.aggregatie` (`gedeeld` of `samengesteld`, puur-uml 3.0.0) en het geheel wordt het doel; kardinaliteit, rolnaam, geordend per kant |
| associatieklasse (`UML_AssociationClass`) | de klasse **gaat op in de associatie**: één associatie met de naam, attributen en operaties van de klasse, ook als de lijn een ruit heeft, op het diagram als box aan een stippellijn (`gedaanteOverrides`, anker op de plek uit Bizzdesign). Wat aan de klasse hing, hangt nu aan de associatie. `data.bizzKlasseId` en `data.bizzAssociatieNaam` bewaren de twee oorspronkelijke dingen |
| `UML_Generalization`, `UML_Dependency` | generalisatie, dependency |
| `UML_ElementImport`, `UML_PackageImport`, `UML_PackageMerge` | dependency «import» / «merge» |
| `UML_ClassDiagram`, `UML_PackageDiagram` | diagram: posities, maten (factor 0,5), knikpunten, vulkleur |
| aanhechtpunt van een lijn | als eerste of laatste knik, op de rand van de vorm (zoals de EA-lezer); een aanhechtpunt in het midden van de vorm krijgt geen knik |
| vrije vorm op een view (`ViewGraphic`) | notitie (ezelsoor) of kader (groep) |
| map in het pakket en in het model | map in de projectboom |

Elk element en elke relatie draagt `data.bizzId` (het id in het pakket) en `data.bizzType`. Het
Omnium-id is `bz-<pakketnaam>-<bizzId>`, dus twee keer lezen geeft dezelfde id's.

Bizzdesign tekent alleen de relaties die op een view zijn gezet; Omnium tekent elke relatie tussen
twee vormen op een diagram. Relaties die niet getekend waren, staan daarom per diagram in
`verborgenConnectoren`.

**Komt niet over** (staat in het verslag van de import):

- een associatieklasse die zelf een uiteinde van haar eigen lijn is, of die aan iets anders dan een
  associatie hangt: de klasse blijft dan los en krijgt `data.associatieklasseVan`;
- `UML_AssociationJunction`;
- een verwijzing naar een ander diagram op een view, en hyperlinks;
- use case-diagrammen (horen in het use case-profiel);
- een aanhechtpunt dat meebeweegt: het is een knik op een vaste plek. Verplaats of vergroot je de
  vorm, dan blijft de knik liggen. Een aanhechtpunt per uiteinde, relatief aan de vorm, kent Omnium
  nog niet (hoort bij de lijn-revisie);
- afgeronde lijnen: elke lijn bestaat uit rechte stukken;
- per klasse op een view kiezen welke attributen zichtbaar zijn. Alleen "geen enkel attribuut op
  deze view" komt over (`verbergCompartimenten`);
- opmaak in de documentatie (vet, lijsten).

## 4. Proef op het klantpakket

Drie UML-modellen, samen: 485 elementen (251 klassen, 21 enumeraties, 25 datatypen, 43 packages,
145 notities en kaders), 448 relaties, 64 diagrammen in 71 mappen. Twee diagrammen zijn via de
render-API getekend en bekeken: indeling, attributen, kardinaliteiten en knikpunten kloppen met
wat het bestand beschrijft. Een vergelijking naast de tekening uit Enterprise Studio zelf moet nog
gebeuren (door iemand die het model kent).

## 5. Vervolg

1. **ArchiMate** uit hetzelfde pakket → `archimate05` (elementen, relaties, views). Bizzdesign
   kent per paar elementtypen een eigen relatietype (`BusinessProcessBusinessServiceRealisation`);
   de afbeelding op de ArchiMate-relaties volgt uit de metamodellen in het `.xmam`.
2. **BPMN** → `bpmn05`. Het grootste deel van een pakket (hier 1.570 views); let op de
   verwijzingen naar applicaties, rollen en risico's in andere modellen (kruisverbanden).
3. **Opnieuw importeren in een bestaand project**: samenvoegen op `bizzId`, zoals de EA-import op
   GUID doet (`ea/vergelijkImport.js`), met behoud van wat in Omnium is toegevoegd.
4. **Terugschrijven.** Voorstel: het gelezen bestand als basis nemen en alleen wijzigen wat in
   Omnium veranderd is, niet een pakket vanaf nul opbouwen. Daarvoor moet de lezer het hele
   bestand bewaren (nu slaat hij delen over). Nieuwe objecten krijgen een id boven het hoogste.
5. **Beproeven in Enterprise Studio.** Wij hebben het programma niet. Via gebruikers van Enterprise Studio die Mark kent:
   - hetzelfde pakket twee keer exporteren met een kleine wijziging ertussen: blijven de id's staan?
   - een door ons teruggeschreven pakket openen.

   Zonder die proef is de export niet aan te tonen.

Kleiner: verwijzingen naar een ander diagram als
doorklik (`verwijstNaar`), de lezer ook in *Modelleren → Bestand* (heel pakket met projectboom in
de browser).
