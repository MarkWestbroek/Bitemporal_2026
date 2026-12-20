# Transformaties — stand, vorm en richting

> Stand per 2026-10-20 (eerste versie 2026-10-05). Dit document bundelt wat er over transformeren verspreid
> vastlag (consolidatieplan 2026-07-13, ArchiMate-exchange-ontwerp 2026-08-31 §8,
> integrale review 2026-09-30 §5) en legt de **vorm** vast waarin nieuwe
> transformaties worden geschreven. Eerste toepassing van die vorm: *Mermaid
> flowchart → use case-model* (§6).

## 1. Begrippen

Transformeren is de generieke term; importeren en exporteren zijn transformaties
met een externe bron of bestemming.

| Richting | Bron | Doel | Metaniveau |
|---|---|---|---|
| `import` | buiten de Studio (bestand, geplakte tekst, later API) | een model in een map | externe syntax → M1 |
| `transform` | een model | een (ander) model | M1 → M1, beschreven als afbeelding M2 → M2 |
| `export` | een model | buiten de Studio | M1 → externe syntax |

Een transformatie is dus altijd een afbeelding tussen twee **talen** (profielen of
externe formaten); wat ze omzet is een model in zo'n taal. Bij `transform` horen
de **kruisverbanden** in de koppelingen-matrix: zij zijn de bewaarde trace tussen
bron- en doelelement.

## 2. Stand

**De laag zelf** (gereed sinds fase A, 2026-08-31):

- `studio/activities/transformatieRegistry.js` — register en contract: `id`,
  `richting`, `profielTypes`, `bron` (types/accept/`detecteer`), declaratieve
  `opties`, en het resultaat `{status, summary, diagnostics, created}`.
- `studio/activities/TransformatiePaneel.jsx` — het generieke scherm (actie, bron,
  doel, transformatie, invoer, opties, meldingen). Bron bij import: een bestand **of
  geplakte tekst**.
- `studio/bewaarBestand.js` — waar het resultaat van een export heen gaat (Mark
  30-11). Een export roept `bewaar(naam, inhoud, type)` aan en start zelf geen
  download. Het paneel vangt de bestanden op (`verzamelUitvoer`) en schrijft ze
  naar de downloadmap, of laat de gebruiker bij *Doel* kiezen voor **zelf map en
  naam kiezen (Opslaan als…)**: het opslagvenster van de browser, waarin je ook
  een nieuw bestand maakt (`showSaveFilePicker`; Chrome en Edge, niet Firefox en
  Safari). Komt het venster niet, omdat de export langer duurde dan de browser
  na een klik toestaat, dan staat er een knop *Opslaan als…* bij het resultaat.
  De keuze blijft bewaard in de browser. Bestandsopties zijn **invoer** en staan
  in het paneel apart onder *Invoer*: "V3-model als invoer" bij de
  inrichtingsexport leest een model, het schrijft er geen.
- `diagramcore/model/createDiagramStore.js` → `importeerModel` — atomische
  bulkimport: valideren vóór de mutatie, één undo-stap.

**Wat erop is aangesloten:**

| Richting | Transformatie | Vorm |
|---|---|---|
| import | JSON-map-export → map | code (`transformaties.js`) |
| import | ArchiMate Model Exchange → ArchiMate-model | code: parser → IR → core-model (`archimate/exchange/`) |
| import | **ArchiMate Model Exchange (3.x) → ArchiMate 4-model** | dezelfde import met een variant voor `archimate4`, daarna de relaties omgezet volgens de relatietabel (`archimate4/exchangeImport.js`, `van32.js`); geen 3.2-model in de map |
| import | OpenAPI → canoniek model | code: `oasNaarV3` → V3 → core-model |
| import | **Mermaid flowchart → use case-model** | **lezer + regelset + toepasser** (§3, §6) |
| import | **BPMN 2.0 XML → BPMN-model** (bpmn-motor) | **lezer + regelset + toepasser** (§10) — mét BPMNDI-diagramlaag |
| import | **DMN XML → DMN DRD-model** | **lezer + regelset + toepasser** (§10) — mét DMNDI |
| export | **ArchiMate-model → ArchiMate Model Exchange (XML)** | code: schrijver (`archimate/exchange/schrijfExchange.js`), rondreis met de import; XSD-valide (§12) |
| export | **BPMN-model → BPMN 2.0 XML** (los, zonder engine) | de schrijver van §11.11 in de modus `volledig`: pools, lanes, boundary events, message flows, notities, data en de inhoud van subprocessen; rondreis met de import, XSD-valide (`bpmn/bpmnXmlExport.js`, §12.2) |
| export | **DMN DRD-model → DMN XML** (los, het hele DRD) | code: schrijver (`dmn-drd/drdXmlSchrijver.js`) met de beslistabel-schrijver van §11.12; XSD-valide (§12) |
| transform | Kopieer map-inhoud naar een map | code |
| transform | **ArchiMate 3.2-model → ArchiMate 4** | code: `archimate4/van32.js` met de relatietabel van de specificatie als gegeven (`relatietabel.js`); elementen één op één, een relatie die niet meer mag wordt omgezet en gemeld; kruisverband *genereert* per element; opnieuw uitvoeren werkt bij (plan *2026-12-03 ArchiMate 4 als M2*, fase 3) |
| transform | **Layout overnemen in de doelmap** (elke taal): diagrammen in de doelmap geschikt zoals die in de bronmap, via kruisverbanden (anders op naam), geschaald naar de doosmaten van de tekenaar, overlap weg | code (`studio/activities/layoutOvernemen.js`), aanleiding: SHACL-diagram zoals het geordende ODRL-CM (plan *Linked data als M2* §12 fase 3b) |
| import | **SHACL (Turtle) → SHACL-model** | code: eigen Turtle-lezer + adapter met lint (`shacl/shaclRegistry.js`); ook in het menu van de SHACL-activiteit |
| export | **SHACL-model → Turtle** | code: schrijver (`shacl/schrijver.js`), semantische rondreis |
| transform | **Canoniek model → SHACL-shapes** (met kruisverbanden "genereert"); komt het model uit SHACL, dan gaat wat ongewijzigd is letterlijk terug (rondgang, `shacl/herkomst.js`) | code (`shacl/vanCanoniek.js`), zie plan *Linked data als M2* §12 fase 3 en 3b |
| transform | **SHACL-shapes → canoniek model (UML)** (met kruisverbanden "genereert") | code (`shacl/naarCanoniek.js`), zie plan *Linked data als M2* §12 fase 3b |
| import | **Cedar → Cedar-model**: Cedar-tekst, Cedar-JSON (policyset, policy, schema) of een Open FTV-policylijst; zonder schema wordt het afgeleid uit de policies | code: eigen lezer (`cedar/lezer.js`, EST gelijk aan cedar-wasm 4.15) + adapter (`cedar/adapter.js`, `cedar/cedarRegistry.js`); ook in het menu van de Cedar-activiteit; plan *Cedar als M2* fase 1 |
| export | **Cedar-model → ODRL (ODRL-AP-NL, Turtle)** | keten via Toegangsspraak (`cedar/naarOdrl.js`), §8.3; pyshacl-conform tegen de SHACL-kern; plan *Cedar als M2* fase 3 |
| tussen | **Cedar-model ↔ Toegangsspraak** (export "Cedar-model → Toegangsspraak", import "Toegangsspraak → Cedar-model") | regelsets + bouwers, §8.3; plan *Cedar als M2* fase 2 |
| export | **Cedar-model → Cedar (tekst)**, **→ JSON-policyset**, **→ Open FTV-policylijst**, **→ Cedar-schema (JSON)** | code: schrijver (`cedar/schrijver.js`); een ongewijzigde policy gaat letterlijk terug, de Open FTV-lijst byte voor byte |
| export | Map → JSON, Map → Markdown-overzicht | code |
| export | Map → document (per documentsjabloon één transformatie, `document-<id>`) | sjabloon-renderer (`transformatie/sjabloon/`), zie *plans/2026-10-09 Documentsjablonen* |
| export | **Use case-model → Mermaid flowchart** | **graafbeeld + regelset + toepasser + schrijver** (§3, §6) — de terugweg van de import, roundtrip getest |

**Buiten de registry** (ouder, eigen ingang):

- IDE-import/-export van klassediagrammen: Mermaid, PlantUML en XMI via het
  tussenformaat RawUML (`umleditor/import/`, `umleditor/export/`, zie
  [RAWUML.md](RAWUML.md) en [IDE_IMPORT_EXPORT.md](IDE_IMPORT_EXPORT.md)).
- IDE-bewerkingen binnen het model (entiteit → gegevenselement, entiteit
  splitsen, relatie → associatieklasse): pure functies met een patch-contract in
  `ide/transformations.js`, zie [EDITOR_BEWERKINGEN.md](EDITOR_BEWERKINGEN.md).
- **Sparx EA `.qea` → puur-uml / activity / use case / MIM** (2026-10-08): lezer op de SQLite-repository
  van EA, client-side met sql.js, via *Bestand → Importeer Sparx EA (.qea)…* in
  de UML-activiteit. Eén pakket met deelpakketten, mét diagrammen (posities,
  maten, knikpunten, verborgen lijnen) en stabiele ids uit de EA-GUID;
  stereotypen/tagged values reizen mee op `data`. `diagramprofielen/ea/`
  (`qeaLezer.js` sql.js → rijen, `qeaNaarPuurUml.js` rijen → model, puur;
  `qeaHulp.js` parsers, `qeaKern.js` gedeeld, `qeaNaarActivity.js` en
  `qeaNaarUsecase.js` via de Activity- en Use case-activiteit, `qeaNaarMim.js`
  via de MIM-activiteit met tagged values → mim12-properties; in Modelleren
  *Bestand → Importeer Sparx EA (.qea)…* voor alle diagramsoorten tegelijk,
  `importQeaProject.js`), getest op de pakketten
  *Metametamodel* en *UC.NPA.REG.0010* uit het Gemeentelijk Gegevensmodel. Ontwerp en EA-schema: `plans/2026-10-07 Sparx
  EA-sync — vier routes vergeleken (onderzoek).md` §5–§7.
- Codegen (canoniek model → code en API-schema's): eigen pijplijn, zie
  [CODEGEN.md](CODEGEN.md).
- **Toegangsspraak → ODRL (ODRL-AP-NL)**, een export in de vorm van §3 mét
  schrijver (§8), en de terugweg **ODRL → Toegangsspraak** als import met een
  bouwer (§8.1). Nog niet in de registry: een beleid leeft in de
  Toegangverlening-activiteit, niet in een Modelleren-map.
- **Canoniek model + e-dienst → objecttype (JSON Schema)**, een artefact voor
  de inrichting van e-diensten op Fundament (§11): samengestelde bron, regelset,
  JSON-schemaschrijver en een runner (`scripts/maak_inrichtingsartefact.mjs`).
  Nog niet in de registry: de bron is een V3-bestand plus een e-dienstmodel,
  niet een Modelleren-map.
- **EA-lezer per profiel**: naast de `.qea`-lezer hierboven heeft een tiental
  profielen een `eaMapping.js` (bpmn, dmn-drd, xsd, wsdl, object, …) — ook
  **data**, maar in een eigen tabelvorm (EA-objecttype + stereotype →
  elementtype), niet als regelset van §3. Zie
  [PROFIELEN-EA-AANVULLING.md](PROFIELEN-EA-AANVULLING.md).

**Wat is configuratie en wat is code.** Bij de transformaties in de vorm van §3
— Mermaid ↔ use case, BPMN-XML, DMN-XML, Toegangsspraak → ODRL: vijf regelsets —
is de *afbeelding* configuratie: wat wordt wat staat als regels in een
regelset, en de toepasser is generiek. Code blijven: de **lezers en schrijvers**
(syntax per extern formaat; zo bedoeld), de **aansluiting** per transformatie
(registratie, plan → model; voor imports grotendeels generiek via
`planNaarCoreModel`), en de **vindplaats**: de regelsets zijn `.js`-bestanden in
de broncode. Configureren kan dus alleen wie de code wijzigt — bewust: eerst
experimenteren met regelsets als JS-data, dan pas vastleggen (§9).

**Wat ontbreekt:** de oudere transformaties (map-JSON, ArchiMate Exchange,
OpenAPI → canoniek, de IDE-importen) zijn nog specifieke code zonder regelset;
het bereik is alleen "een map"; de trace wordt niet bewaard; er is een viewer voor
regelsets met proefdraaien (§9.6, 18-11) maar nog geen editor (§9) en geen runner buiten de browser. Proefdraaien met een
verschil-overzicht bestaat voor de EA-import (*plans/2026-10-07 Sparx EA-sync*),
nog niet generiek.

## 3. De vorm: lezer → regelset → toepasser → schrijver

```
externe tekst ──lezer──▶ brongraaf ─┐
                                    ├──regelset + toepasser──▶ plan ──▶ doelmodel ──schrijver──▶ externe tekst
model (bereik) ─────────────────────┘                          │
                                                               └─ trace + meldingen
```

| Deel | Wat het weet | Vorm | Waar |
|---|---|---|---|
| **Lezer** | de *syntax* van een extern formaat | code (een parser) | `transformatie/mermaidFlowchart.js` |
| **Graafbeeld** (de lezer voor de modelkant) | niets van een profiel: element → knoop, connector → verbinding, `containerVoor` → `groep` | generieke code | `transformatie/modelNaarGraaf.js` |
| **Regelset** | de *betekenis*: welk bron-patroon wordt wat in het doel | **data** — geordende `als … maak …`-regels | `diagramprofielen/<profiel>/…Regels.js` |
| **Toepasser** | niets van bron of doel; voert regels uit | generieke code | `transformatie/regels.js` |
| **Schrijver** | de syntax van het doelformaat | code of een tekstsjabloon | `transformatie/turtleSchrijver.js` (RDF/Turtle), `transformatie/mermaidSchrijver.js` (Mermaid flowchart) |

Alles wat een model is — een Mermaid-tekening, een OAS-document, een Studio-model
— is hier een **graaf**: knopen met eigenschappen, groepen (containers) en
verbindingen. Dat is ook precies de vorm van het Studio-model zelf (`Element` met
`elementType` en `data`; een connector is een element met `source`/`target`). De
regelset matcht op die graaf en beschrijft de doelgraaf; syntax blijft erbuiten.

### De regel

```js
{ naam: "Extend", bij: "verbinding",
  als:  { label: { patroon: "^(<<|«)?\\s*extends?\\s*(>>|»)?$" },
          bron: { type: "usecase" }, doel: { type: "usecase" } },
  maak: { type: "extend" } }
```

- `bij` — `knoop`, `groep` of `verbinding`.
- `als` — voorwaarden op eigenschappen van het bron-item; bij een verbinding ook
  op zijn uiteinden (`bron: {…}`, `doel: {…}`), inclusief het doel-`type` dat de
  knoopregels er net aan gaven. Toetsen: een waarde, een lijst (één van),
  `{patroon}`, `{leeg}`, `{niet}`.
- precies één actie:
  - `maak: { type, naam?, data?, omgekeerd? }` — een element of connector;
  - `zet: { op, data, vervalt? }` — een eigenschap op een uiteinde (zo wordt een
    notitie de toelichting van het element waar hij aan hangt);
  - `negeer: true` — bewust niets.
- `meld: true` — de toepassing verschijnt als melding (voor regels die een
  interpretatie zijn).
- Waarden zijn sjablonen: `"{tekst|eenregel}"`, `"{doel.romp}"`. Een sjabloon dat
  uit precies één placeholder zonder filter bestaat (`"{waarde}"`) geeft een
  **getypeerde waarde** — getal, boolean of object — ongemoeid door; strings en
  ontbrekende waarden blijven tekst. Constanten die geen tekst zijn
  (`{ iri: "odrl:purpose" }`) gaan altijd ongemoeid door.

De **eerste** regel die past wint. Past er geen, dan komt er een waarschuwing en
wordt het item niet overgenomen — de toepasser raadt nooit. Het resultaat bevat
naast het plan een **trace** (per bron-item: welke regel, welk doel) en meldingen.

### Gereserveerde namen in de brongraaf

De toepasser legt een *view* over elk bron-item en zet daarin zelf een paar
eigenschappen. Een lezer die dezelfde naam gebruikt wordt overschreven:

| Op | Naam | Betekenis |
|---|---|---|
| knoop, groep | `soort` | `knoop` of `groep` — gebruik voor het eigen brontype dus een andere naam (`aard`, `vorm`, `klasse`) |
| knoop, groep | `type` | begint leeg en wordt het doel-type; daarop toetsen verbindingsregels |
| knoop, groep | `klasse`, `romp`, `inGroep` | ← `klassen`, ← `romp ?? tekst`, ← `groep != null` |
| verbinding | `soort` | `verbinding` |
| verbinding | `bron`, `doel` | worden vervangen door de view van het uiteinde; het id is dus `{bron.id}`. In `als` zijn `bron` en `doel` altijd deelvoorwaarden op een uiteinde |

Verder leest de toepasser `id` (uniek over knopen én groepen), `groep`, `regel`
(bronregelnummer, voor meldingen), `tekst` (standaard voor de naam) en `vorm`
(alleen in de tekst van de geen-regel-melding). Eén knoop geeft hoogstens één
element; een connector vereist dat beide uiteinden een element zijn. De
connectoren in het plan staan in de **volgorde van de verbindingen** in de graaf
(getest) — een schrijver mag daarop bouwen. Meerwaardige eigenschappen horen in
connectoren, niet in `zet` (dat plakt twee teksten aan elkaar). Meldingen van
de toepasser beginnen met `TRF-`; een lezer of aansluiting neemt een eigen
voorvoegsel (`MMD-`, `TS-`, `TTL-`).

### De schrijver (RDF)

`transformatie/turtleSchrijver.js` zet een plan om naar RDF, in twee stappen:
`planNaarTriples` (context-gedreven) en `triplesNaarTurtle`. Voor RDF is de keuze
van de regelset letterlijk: het doel-`type` van een element is een klasse, dat van
een connector een predicaat, en de sleutels van `data` zijn predicaten.

De **vorm van een waarde** staat niet in de regelset maar in een contexttabel,
hetzelfde idee als een JSON-LD-`@context`: prefixes, het naam-predicaat per type,
en per predicaat `tekst` (met taal), `iri`, `datum` of `lijst` (de connectoren van
één bron worden één RDF-lijst, in planvolgorde). Waar één predicaat per keer een
ander soort waarde draagt, levert de lezer een getypeerde waarde: een getal, een
boolean, of `{ iri }`, `{ tekst, taal }`, `{ letterlijk }`, `{ datum }`,
`{ zelf: true }`. Er is bewust géén ingebedde notatie in strings: dan is er ook
niets te ontsnappen. De uitvoer is deterministisch, zodat een vaste verwachte
tekst per voorbeeld als test kan dienen.

### Verwantschap met wat je kent

| | Lijkt op | Verschil |
|---|---|---|
| `als` | `match="…"` in XSLT, met XPath-predicaten | werkt op een graaf (knopen én verwijzingen), niet op een XML-boom |
| volgorde = prioriteit | template-prioriteit in XSLT | expliciet: bovenaan wint |
| `maak` | de template-body; een *matched rule* (`from … to …`) in ATL/QVT | het doel is een modelelement, geen tekst |
| trace | de impliciete trace-links van ATL/QVT | wordt teruggegeven; nog niet opgeslagen als kruisverband |
| schrijver | de sjablonen van Sparx EA (per metaklasse een tekstsjabloon) | alleen voor de laatste stap, model → tekst |

### Waarom niet een bestaande taal

| Kandidaat | Sterk in | Waarom hier niet (nu) |
|---|---|---|
| **XSLT / XPath** | boom → boom/tekst, uitgekristalliseerd | XML als drager; een model is een graaf met kruisverwijzingen, daar wordt XSLT omslachtig |
| **Sparx EA-sjablonen** | model → tekst (code, DDL) | geen model → model; gebonden aan EA's metamodel |
| **ATL / QVT-Operational / Epsilon** | precies dit probleem (regels, trace, model → model) | Eclipse/Java-ecosysteem; in een browser-werkbank niet inzetbaar. De *begrippen* zijn hier overgenomen |
| **QVT-Relations / triple graph grammars** | tweerichting en synchronisatie | zwaar; pas zinvol als roundtrip een eis wordt |
| **JSONata** | JSON-boom → JSON-boom, veldmapping | geen graafpatronen, geen trace; wél geschikt als *expressie* binnen een regel |
| **Eigen JavaScript per transformatie** | alles kan | niet leesbaar, niet configureerbaar, geen gedeelde trace/meldingen — de situatie tot nu toe |

Lijn: **het regelmodel is van ons en klein; expressies lenen we.** Voor toetsen
en sjablonen volstaat nu gelijkheid/lijst/patroon. Wordt dat te krap, dan komt
daar CEL (al gekozen voor validatieregels, zie *Invoersoort en vorm* §
Expressietalen) of JSONata voor waardeberekening — geen vrij JavaScript in een
regelset. Complexe afbeeldingen (OAS → canoniek, met zijn heuristiek over wat een
entiteit is) blijven voorlopig geteste code achter hetzelfde registry-contract.

## 4. Bereik

Een transformatie werkt op een **bereik**: de verzameling elementen die de bron
vormt. Nu bestaat alleen `map` (`collectMapModel`). De andere drie zijn dezelfde
soort ding — een functie die een bereik oplost tot element-id's per profiel — en
horen in het contract, niet in elke transformatie:

| Bereik | Lost op tot |
|---|---|
| `map` | de geplaatste diagrammen en elementen van een map (bestaat) |
| `selectie` | de geselecteerde elementen op het actieve diagram |
| `diagram` | alle elementen met een voorkomen op één diagram |
| `profiel` | alle elementen van één profieltype |

Connectoren tussen twee elementen in het bereik gaan mee (zoals `collectMapModel`
al doet). Dit is nog **niet gebouwd**.

## 5. Een transformatie toevoegen

1. **Lezer** (alleen bij een nieuw extern formaat): tekst → `{knopen, groepen,
   verbindingen, waarschuwingen}`. Geen kennis van het doelprofiel.
2. **Regelset**: de regels als data; `valideerRegelset` in een test. De regelset
   staat bij de kant die een Studio-taal is — bij een import dus bij het
   doelprofiel (`diagramprofielen/<doelprofiel>/`), bij een export bij de brontaal
   (`toegangsspraak/`). Zijn beide kanten een Studio-taal, dan bij het doel.
3. **Aansluiting**: een module die `pasRegelsToe` aanroept, het plan omzet naar
   een core-model (ids, hergebruik, verbindingsregels van het profiel, layout) en
   zich registreert met `registreerTransformatie`. Stores worden geïnjecteerd
   (patroon `archimateImport.js`), de wiring staat in `studio/activities/`.
4. **Tests** met de node-testrunner; houd alles in pure `.js`.

## 6. Mermaid flowchart → use case-model

*Transformeren → Importeren →* **"Mermaid flowchart → use case-model"**; kies een
bestand (`.mmd`, `.mermaid`, `.md`, `.txt`) of plak de tekst. Mermaid kent geen
use case-diagram; de regelset (`diagramprofielen/usecase/mermaidRegels.js`) volgt
de gangbare flowchart-conventie:

| In Mermaid | Wordt |
|---|---|
| cirkel `(( ))`, of klasse `actor` | actor |
| stadion `([ ])` / afgerond `( )`, of klasse `usecase` | use case |
| `subgraph` (ook genest) | systeemkader, met `bevat` naar zijn leden |
| rechthoek `[ ]` of klasse `note`, met een lijn naar een element | de **toelichting** van dat element (zonder de vetgedrukte kopregel); de notitie zelf vervalt |
| losse rechthoek | notitie op het diagram |
| label `<<include>>` / `<<extend>>` tussen use cases | include / extend |
| label `specialisatie`, `generalisatie`, `is een` | generalisatie (pijl van specifiek naar algemeen) |
| doorgetrokken lijn actor ↔ use case | associatie |
| benoemde stippelpijl tussen twee actoren of twee use cases (bv. `gespreksvorm`) | generalisatie met het label als naam — een *interpretatie*, dus gemeld |

- **Meerdere flowcharts** in één tekst geven meerdere diagrammen op één model.
  Een regel als `actor model:` of `# Titel` vlak vóór `flowchart LR` wordt de
  diagramnaam.
- **Hergebruik** (optie, standaard aan): een element met hetzelfde type en
  dezelfde naam is hetzelfde element — binnen één import en ten opzichte van wat
  er al staat. Bestaande elementen worden nooit overschreven; alleen een nog lege
  toelichting wordt aangevuld. Zo komen de actoren uit een actor-model en een use
  case-model op elkaar uit.
- De **verbindingsregels van het profiel** blijven gelden: wat het profiel niet
  toestaat wordt gemeld en overgeslagen.
- Opmaak (`classDef`, `style`) wordt niet overgenomen; de positie komt uit een
  eenvoudige kolommen-layout (`transformatie/kolommenLayout.js`): actoren links,
  systeemkaders rechts, wat verbonden is naast elkaar.

Voor deze import kreeg het use case-profiel een eigenschap **Toelichting** op
actor, use case en systeemkader, en mag een systeemkader een systeemkader bevatten.

### De terugweg: use case-model → Mermaid flowchart

*Transformeren → Exporteren →* **"Use case-model → Mermaid flowchart"** schrijft
de use case-diagrammen van een map als `.mmd`, één flowchart per diagram met de
diagramnaam als titelregel (elementen op geen enkel diagram komen in een laatste
flowchart "overige elementen"). Route:

```
model ──modelNaarGraaf──▶ graaf ──mermaidExportRegels──▶ plan ──mermaidSchrijver──▶ tekst
```

De regelset (`diagramprofielen/usecase/mermaidExportRegels.js`) is het
spiegelbeeld van de importregels: actor → cirkel, use case → stadion,
systeemkader → subgraph, toelichting → notitie aan een stippellijn, include/
extend → `<<include>>`/`<<extend>>`, generalisatie → `specialisatie` (of de eigen
naam als die er is), associatie → doorgetrokken pijl; `bevat` zit in de nesting.
De schrijver kent alleen Mermaid: vormen, ontsnapping (`#quot;`, `#60;`, …),
subgraphs, `class`-regels.

**Roundtrip** (`mermaidExport.test.js`): import → export → import geeft hetzelfde
model (elementen, relaties, toelichtingen, diagrammen), de lezer leest de
geschreven tekst zonder waarschuwingen, en een tweede rondgang schrijft letterlijk
dezelfde tekst. Wat níet terugkomt is wat het model niet kent: opmaak
(`classDef`-kleuren uit de bron) en de precieze volgorde en bewoording van de
oorspronkelijke tekst — de export schrijft in zijn eigen vaste volgorde, met
element-id's als Mermaid-id's.

## 7. Vervolg (voorstel, in volgorde van opbrengst)

1. **Tweede regelset op dezelfde toepasser** — gedaan met de ODRL-export (§8),
   al is dat een `export` en geen `transform`. Een model → model-afbeelding
   blijft de ontbrekende toets. Kandidaat: use case → activity/BPMN-proceslijst,
   of de Mermaid-klassediagram-import overzetten van RawUML-code naar een regelset.
2. **Bereik** in het contract (§4): selectie, diagram en profiel naast map.
   Hoort samen met punt 7: een map met meerdere profielen is een samengestelde
   bron.
3. **Trace bewaren**: bij `transform` als kruisverband; bij import als herkomst
   op het element, zodat een tweede import kan bijwerken in plaats van toevoegen.
4. **Proefdraaien**: het plan en de meldingen tonen vóór het toepassen.
5. **Regelsets als bestand** in het project (JSON), bewerkbaar in de Studio; de
   validatie (`valideerRegelset`) is daar al op voorbereid.
6. **Schrijver** voor export met tekstsjablonen (vrije tekst: code, DDL), en
   dezelfde runner in een CLI. De RDF-schrijver (§3, §8) en de Mermaid-schrijver
   (§6) bestaan; de JSON-LD-serialisatie is er sinds 19-11 (`jsonldSchrijver.js`,
   naast `triplesNaarTurtle`).
7. **Bronnen samenvoegen en regelsets stapelen.** Een transformatie heeft vaak
   méér dan één bron, en dan is één regelset niet genoeg. Het speelt nu op drie
   plekken, telkens anders opgelost:

   | Plek | Wat samenkomt | Hoe nu |
   |---|---|---|
   | ODRL-export (§8) | het beleid + wat het uitvoert, aan de **invoerkant** | `aanvulling` (extra knopen/verbindingen op de graaf) en `extraRegels` vóór de regelset, als opties van de aansluiting |
   | Mermaid-import (§6) | het geïmporteerde model + wat er al in de store staat, aan de **uitvoerkant** | hergebruik op type + naam in de aansluiting |
   | bereik `map` (§4, te bouwen) | de modellen van **meerdere profielen** in één map, met kruisverbanden ertussen | `collectMapModel` levert ze per profiel, als los setje |

   De keuzes die nu impliciet zijn en in het contract van de toepasser horen:

   - **Identiteit over bronnen heen.** Uiteinden worden op `id` opgelost, uniek
     over alle knopen. Dus: een naamruimte per bron (`beleid:regel-1`,
     `uitvoering:module-1`) met expliciete koppelingen ertussen, of gedeelde
     id's op afspraak. Een botsend id is een fout, geen stille overschrijving
     (nu wint de laatste, ongemerkt).
   - **Herkomst.** Elke knoop en verbinding draagt zijn bron mee, en het trace
     ook; anders is geen verliesrapport per bron mogelijk.
   - **Koppelingen tussen bronnen** zijn gewone verbindingen met een eigen
     `aard`, zodat een regel erop kan matchen. Hier komen de kruisverbanden uit
     de koppelingen-matrix de graaf in.
   - **Stapelen = overschrijven kunnen.** Omdat volgorde prioriteit is, kan een
     laag erbóven de basisregels overschaduwen (vergelijk `xsl:import` en de
     CSS-cascade). Dat is nuttig voor een projectspecifieke laag op een
     standaardregelset, maar moet zichtbaar zijn: melden, of een regel expliciet
     als `overschrijft` markeren.
   - **Identiteit van de stapel.** Elke laag is een volwaardige regelset met id
     en versie; de samengestelde set krijgt een afgeleide id, zodat de kopregel
     van de uitvoer ("gemaakt met regelset … v…") blijft kloppen. Nu zegt die
     kopregel bij extra regels iets wat niet waar is.

   Beoogde vorm: `voegSamen([{bron, graaf}, …], {koppelingen})` en
   `stapel([basis, aanvulling])` in `transformatie/`, in plaats van opties per
   aansluiting. **Nog niet bouwen**: de ODRL-export is het eerste geval en
   werkt; het bereik `map` met meerdere profielen wordt het tweede en bepaalt
   pas de vorm (vooral hoe kruisverbanden binnenkomen). Bouw het dan samen met
   punt 2.

8. **Documentsjablonen**: een document (use case-overzicht, gegevenswoordenboek) als
   *schrijver* op het graafbeeld van een bereik, met de publicatie-placeholdertaal plus lussen
   (`{{#elk …}}`) en `{{svg}}` voor diagrammen; ingebouwde sjablonen per profiel, eigen sjablonen
   in het project. Ontwerp: `docs/plans/2026-10-09 Documentsjablonen — documenten genereren uit
   een map (ontwerpvoorstel).md`.

## 8. Toegangsspraak → ODRL (ODRL-AP-NL)

De eerste **export** in deze vorm, en de eerste met een schrijver. Aanleiding: de
ODRL-viewer van de werkgroep FTV, die elk ODRL-beleid als leesbaar document toont
mits het de *ODRL Visualisation Note* volgt (labels bij elke IRI, regels en
voorwaarden met een eigen IRI, `partOf`-hiërarchie, geldigheid, realisatielinks).

| Deel | Waar | Wat |
|---|---|---|
| graafbeeld (de rol van de lezer) | `toegangsspraak/graaf.js` | het beleid uit elkaar gelegd in de begrippen van de taal: regel, handeling, partij, voorwaarde, registerdeel, term … met `aard` en de zinsnede als `tekst` |
| regelset | `toegangsspraak/odrlApNlRegels.js` | wat elk onderdeel in ODRL wordt; ODRL wint waar het een woord al kent (bekijken = `odrl:read`, doel = `odrl:purpose`, rol = `apnl:rolAanvrager`) |
| toepasser | `transformatie/regels.js` | ongewijzigd, op de getypeerde waarde in `vul` na |
| schrijver | `transformatie/turtleSchrijver.js` | plan → Turtle |
| aansluiting | `toegangsspraak/odrlExport.js` | de context van de schrijver; geeft Turtle, trace en meldingen terug |

Het graafbeeld leest geen syntax (dat doet de parser); het is de pijl "model
(bereik)" in het schema van §3. Eén keuze zit daar en niet in de regelset: een
voorwaarde over het verzoek (aanvraag, aanvrager) hangt aan de **handeling**, een
voorwaarde over de gegevens of een bestaansvraag aan de **regel**. De regelset
maakt daar `odrl:refinement` respectievelijk `odrl:constraint` van, zoals
ODRL-AP-NL voorschrijft.

Een **aanvulling** uit een tweede bron kan knopen en eigen regels toevoegen. Het
GBO-voorbeeld gebruikt dat voor de realisatie: de uit dezelfde ODRL gegenereerde
Rego-modules als `apnl:RegoModule`, met een anker dat de regel en de werkelijk
getoetste voorwaarden realiseert (`prov:wasDerivedFrom`).

De **trace** is het verliesrapport: wat `geen-regel` of `overgeslagen` is, zit niet
in de ODRL. De tests eisen dat op alle voorbeelden niets verloren gaat, en leggen
de Turtle van het voorbeeldbeleid vast als gouden bestand.

Voorbeelden, de runner en hoe je ze in de viewer bekijkt:
`authz/odrl-viewer-voorbeelden/`.

**Twee schrijfvormen, één inhoud (19-11).** De export geeft de ODRL als Turtle én als JSON-LD
(`uit.turtle`, `uit.jsonld`). Beide komen uit dezelfde triples: `planNaarTriples` maakt ze,
`triplesNaarTurtle` en `triplesNaarJsonLd` (`transformatie/jsonldSchrijver.js`) schrijven ze.
De schrijfvorm is een keuze van de aanroeper, geen tweede regelset. De JSON-LD is vlak: een
`@context` met de prefixen en een `@graph` met per subject één knoop.

De oudere, losse JSON-LD-export `toegangsspraak/odrl.js` (NLGov-termen, gewone code zonder
regelset) is hierin opgegaan en verwijderd. Wat hij meer zei dan de Turtle staat sinds
regelset v3 ook in de Turtle (§8.1). De enige afnemer van de NLGov-vorm was het GBO-voorbeeld
(`authz/gbo-voorbeeld`); dat werkt verder op zijn vastgelegde ODRL-bestand en is als bevroren
gemarkeerd.

### 8.1 De terugweg: ODRL → Toegangsspraak (2026-11-18)

De import, in dezelfde vorm, met de export als spiegel. Bron is de **Turtle volgens
ODRL-AP-NL** (niet de oudere JSON-LD): daarin heeft elke regel en voorwaarde een eigen
naam en draagt elk onderdeel de zinsnede uit de klare taal.

| Deel | Waar | Wat |
|---|---|---|
| lezer | `transformatie/turtleLezer.js` | Turtle → triples (dezelfde als bij SHACL) |
| graaflaag | `transformatie/rdfBrongraaf.js` | triples → brongraaf: elk subject een knoop met `klassen` (rdf:type), per predicaat de waarde (plat om op te toetsen, getypeerd voor een sjabloon), een RDF-lijst als leden met `positie`; elk triple naar een andere knoop een verbinding. Kent geen vocabulaire |
| regelset | `toegangsspraak/odrlNaarToegangsspraakRegels.js` | het spiegelbeeld van `odrlApNlRegels.js`: het doel-`type` is de `aard` uit het graafbeeld (regel, handeling, partij, voorwaarde …); `odrl:read` wordt weer bekijken, `odrl:purpose` het doel van de aanvraag |
| toepasser | `transformatie/regels.js` | ongewijzigd, op het filter `lokaal` na (`"{rdf.value\|lokaal}"`: `ts:exporteren` → exporteren) |
| bouwer | `toegangsspraak/odrlNaarBeleid.js` | plan → beleid (de AST van de parser). Nieuw in deze vorm: het doel is een boom met zinnen, geen graaf |
| aansluiting | `toegangsspraak/odrlImport.js` | `odrlNaarToegangsspraak(turtle)` → tekst, beleid, weg, trace, verschil, meldingen |

**De bouwer** is het omgekeerde van het graafbeeld en kent dus de keuzes van `graaf.js`:
de kenmerken van een groep staan ook als verfijning op de handeling (die horen bij
"wie"), de doelbinding van het beleid staat op elke toestemming (die hoort bij
`Doel:`), en verfijningen op de handeling en voorwaarden op de regel zijn samen de
voorwaarden van de regel.

**Structuur is leidend, tekst geeft de woorden.** De ODRL draagt op veel plekken een
zinsnede (het label van een voorwaarde, een operand, een registerdeel; de omschrijving
van een begrip). De bouwer leest zo'n zinsnede met de parser van de taal en neemt haar
over als ze hetzelfde zegt als de structuur; dat toetst hij met `beleidNaarGraaf` zelf,
zodat de export de enige plek blijft die weet hoe een zin een knoop wordt. Anders bouwt
hij de woorden uit de structuur (lidwoorden uit `lidwoordVoor`: een benadering).

**Twee wegen.** De export geeft sinds regelset v2 drie dingen extra mee:

| In de ODRL | Waarom |
|---|---|
| `ts:brontekst` op het beleid | de canonieke klare taal, als `"""…"""` |
| `ts:volgorde` op elke regel | RDF kent geen volgorde tussen toestemmingen en verboden |
| `dpv:hasPurpose` op het beleid | de kopregel `Doel:`, los van de voorwaarde die eruit volgt |

De import gebruikt de brontekst **alleen als ze aantoonbaar hetzelfde zegt als de ODRL**:
hij exporteert de tekst opnieuw en vergelijkt de triples met het bestand. Klopt dat, dan
is het resultaat de brontekst (`weg: "brontekst"`) en is de rondreis letterlijk. Klopt
het niet (de ODRL is elders bewerkt, of er is geen brontekst), dan komt het beleid uit de
structuur (`weg: "structuur"`) met een melding. Bij de vergelijking tellen `b:` en
`reg:` los van de plek waar het beleid staat, telt van een voorwaarde de inhoud en niet
haar naam (die is afgeleid van de zin), en telt niet mee wat het bestand zegt over
dingen buiten het beleid (een realisatie, velden uit het model).

Is de ODRL geëxporteerd met paden uit een model (`resolveerPad`, of in de Studio het
metamodel), geef de import dan dezelfde resolver (of `bereidVoor`); anders wijst de
tekst een ander pad aan dan de ODRL en wint de structuur.

**Verliesrapport**, in twee lagen: de trace van de regelset (wat `geen-regel` of
`overgeslagen` is, zit niet in het beleid), en `verschil`: de triples van het bestand
naast die van een nieuwe export van het resultaat, gesplitst in `structuur` (het beleid
regelt iets anders of mist iets) en `woorden` (alleen anders geschreven).

**Wat alleen via de tekst terugkomt** (de structuur draagt het niet): de volgorde van
voorwaarden over verzoek en gegevens door elkaar; een doelbinding die ook nog eens in de
regel stond; de kop van een begrip ("Het dossier is"); begrippen die geen regel gebruikt.

**Sinds regelset v3 van de export (19-11) draagt de structuur ook** wat tot dan alleen de
oude JSON-LD-export (`odrl.js`) zei. Dat was stap 1 van het uitfaseren van die export
(stap 2, de JSON-LD als tweede schrijfvorm, staat in §8):

| In de taal | In de ODRL |
|---|---|
| `Bij conflict: toestemming gaat voor` / `de eerste regel geldt` | `odrl:conflict odrl:perm` / `ts:eersteRegel` (een `odrl:ConflictTerm`); zonder kopregel `odrl:prohibit` |
| `Standaard: toestaan` | `ts:standaard "toestaan"` op het beleid (ODRL weigert zelf wat niet is toegestaan, dus alleen toestaan hoeft gezegd) |
| `waarvan …` bij een begrip | `odrl:refinement` op de gegevensverzameling: de afbakening van de populatie |
| `er is een … voor de betrokkene` | `ts:voor` op de voorwaarde, naar de operand van wie het geldt |
| een verwijzing als rechterterm ("… is de afdeling van de aanvrager") | `odrl:rightOperandReference` naar die operand, in plaats van de zin als tekst |

De import leest ze alle vijf terug uit de structuur, ook zonder de zinsneden (getest met
het beleid `VOLLEDIG_BELEID`).

**ODRL van anderen** leest de import sinds regelset v2 ook, als concept: zie §8.2.

**In de Studio:** *Toegangverlening → Beleid → Exporteer ODRL (Turtle, ODRL-AP-NL)…* en
*Importeer ODRL (Turtle)…* (vervangt de tekst, Ctrl+Z kan; meldingen onder de editor).
De regelset staat in *Transformaties* onder Import en is proef te draaien op geplakte
Turtle; daar zie je het beleid zoals de bouwer het uit de structuur maakt.

Tests: `toegangsspraak/odrlImport.test.js` (rondreis op vijf beleiden via beide wegen,
bewerkte ODRL, model erbij, andere prefixen, ODRL van elders: §8.2) en e2e 68 en 69.

### 8.2 ODRL van anderen lezen (2026-11-18)

De import leest ook ODRL die een ander volgens ODRL-AP-NL schreef (regelset v2 van
`odrl-ap-nl-naar-toegangsspraak`; v3 na een toets door de sessie die ODRL uitvoert, zie onderaan). Het resultaat is een **concept**: iemand loopt het na.
Proefmateriaal waren de twee voorbeelden van de werkgroep FTV (Vlierdam en Breda); die
staan niet in de repo. De fixture `toegangsspraak/fixtures/odrl-van-elders.ttl` is een
eigen, verzonnen beleid in dezelfde stijl.

**Eén regel gaat voor alles: het beleid in klare taal wordt nooit ongemerkt ruimer dan de
ODRL.** Wat de taal niet kan zeggen leidt tot een van deze uitkomsten:

| In de ODRL | Uitkomst | Melding |
|---|---|---|
| toestemming met een voorwaarde, plicht of kenmerk dat niet te vertalen is | de toestemming valt weg (het beleid wordt strenger) | `ODRL-REGEL-WEG`, met de reden |
| hetzelfde, met `bijOnvertaalbaar: "ruimer"` | de toestemming blijft, zonder dat onderdeel | `ODRL-RUIMER` |
| verbod met een onvertaalbare voorwaarde | het verbod blijft zonder die voorwaarde (het geldt vaker) | `ODRL-STRENGER` |
| verbod op elk gebruik (`odrl:use`) | uitgeschreven: één verbod per handeling die de taal kent | `ODRL-INTERPRETATIE` |
| een begrip (IRI) als waarde in een verbod | het verbod blijft, met de naam van het begrip als waarde; vergelijkt de uitvoering op een code, dan slaat het niet aan | `ODRL-WAARDE-NAAM` (waarschuwing) |
| `odrl:Offer` of `odrl:Request` | gelezen, maar het is geen geldend beleid | `ODRL-GEEN-OVEREENKOMST` |
| `odrl:conflict odrl:invalid` | bij een conflict gaat hier het verbod voor | `ODRL-CONFLICT` |
| regel waarvan de handeling of de gegevens niet te lezen zijn | de regel valt weg | `ODRL-REGEL-WEG`, of `ODRL-VERBOD-WEG` (ruimer) |
| plicht op het beleid (`odrl:obligation`), overerving (`odrl:inheritFrom`) | niet overgenomen | `ODRL-PLICHT-BELEID`, `ODRL-ERFT` |

Is er iets ruimer geworden, dan sluit de import af met `ODRL-RUIMER-DAN-BRON`. In een
of-groep valt bij één onvertaalbaar lid de hele groep weg, in een en-groep alleen dat lid:
zo blijft de richting (strenger of ruimer) eenduidig.

**Wat de regelset en de bouwer erbij lezen:**

| In de ODRL | In Toegangsspraak | |
|---|---|---|
| `odrl:Agreement`, `odrl:Offer`, `odrl:Request` | een beleid | |
| meer beleiden in één bestand | één tegelijk: `beleiden` somt ze op, `opties.beleid` kiest; standaard het eerste met regels | `ODRL-MEER-BELEID` |
| een handeling of voorwaarde als lege knoop zonder `rdf:type` | gewoon gelezen | |
| `odrl:action odrl:read` zonder eigen knoop; meer handelingen op één regel | per woord van de taal een regel | |
| `odrl:display`, `odrl:present` → bekijken; `odrl:distribute`, `odrl:extract`, `odrl:reproduce` → exporteren | het naaste woord | `ODRL-INTERPRETATIE` |
| `odrl:use` → bekijken (toestemming) | het woord omvat minder: de toestemming is strenger. Een verbod wordt uitgeschreven, zie boven | `ODRL-STRENGER` |
| een eigen handeling met `odrl:includedIn` naar een bekende | een bijzondere vorm van dat woord: het woord is breder | weg, of `ODRL-RUIMER` |
| een operand uit een ander vocabulaire (`vlierdam:zoektype`) | de plek zegt waar hij over gaat: verfijning op de groep = de **aanvrager**, verfijning op de gegevens = de **gegevens** (de populatie: "als de wijk van de gegevens …"), verfijning op de handeling of voorwaarde op de regel = de **aanvraag** | `ODRL-INTERPRETATIE` |
| een vergelijking uit een ander vocabulaire | niet te vertalen (alleen die van ODRL, van `ts:` en van het NLGov-profiel `nlgov:` zijn dezelfde als die van de taal) | zie boven |
| een begrip of partij als rechterterm (ook een lijst) | de naam als tekst; de IRI of code gaat verloren | `ODRL-WAARDE-NAAM` |
| `odrl:Party` als assignee | een begrip: iemand met organisatie "…" | `ODRL-INTERPRETATIE` |
| `odrl:assignee`, `odrl:target` en `odrl:action` op het beleid | gelden voor elke regel zonder eigen (ODRL 2.2 §2.7.1) | |
| `odrl:conflict odrl:perm` | `Bij conflict: toestemming gaat voor` (de eigen export schrijft altijd `odrl:prohibit`; daar wordt het niet gelezen) | |
| een asset zonder pad in een register | gelezen naar zijn naam en zijn `odrl:partOf`-keten ("het kenteken van een voertuiggegevens") | `ODRL-INTERPRETATIE` |
| het anker naar de uitvoering (`apnl:verwerkingsverzoek` met `apnl:conformsToPolicy`) | bewust genegeerd: realisatie, geen norm. Elke andere voorwaarde op het verwerkingsverzoek is een gewone voorwaarde | |
| tekst in meer talen | de Nederlandse (graaflaag, optie `taal`) | |

Namen van elders worden woorden die de parser als naam leest: leestekens vallen weg, en in
een gegeven of operand ook de structuurwoorden van de taal (*van*, *is*, *mag* …). Als
vangnet parseert de import zijn eigen resultaat; lukt dat niet, dan volgt `ODRL-TEKST`.

Bij ODRL van elders is er geen vergelijking met een nieuwe export (`verschil` is leeg): de
namen van de knopen zijn dan niet dezelfde, dus het getal zou niets zeggen. Of ODRL "eigen"
is, leest de import af aan het profiel `ts:profiel` op het beleid. Het verliesrapport
(`verliesrapport`, `importMeldingen`) telt wat geen regel had per soort als het veel is.

Meting op de FTV-voorbeelden (18-11), aantal regels dat overkomt:

| Bestand | beleiden | regels | standaard | met "ruimer" |
|---|---|---|---|---|
| Vlierdam | 5 | 5 | 4 | 5 |
| Breda (BRP-autorisaties) | 24 | 152 | 12 | 118 |

Elke opgebouwde tekst is geldige Toegangsspraak. Bij Breda valt standaard bijna alles weg
omdat de regels eigen handelingen gebruiken (ad hoc verstrekking, spontane verstrekking)
die onder `odrl:distribute` vallen; de rest gebruikt handelingen zonder zo'n verwijzing.

**In de Studio** vraagt *Importeer ODRL (Turtle)…* bij meer beleiden welk je wilt, en bij
weggelaten regels of je ze toch (ruimer) wilt overnemen.

**Niet gedaan:** JSON-LD als bron; een toets op de ODRL zelf (SHACL van ODRL-AP-NL); het
terugschrijven van de oorspronkelijke IRI's bij een nieuwe export (een operand van elders
wordt dan `ts:aanvraag.zoektype`).

**Getoetst door de uitvoering (QGL-ODRL-EXEC, 18-11).** De eerste versie had vier plekken waar
het concept toch stil ruimer werd; die zijn dicht (regelset v3): een verfijning op de gegevens
ging verloren, het anker werd op de linkerterm alleen herkend, een aanbod of verzoek telde als
geldend beleid, en gegevens of handeling op het beleid werden niet naar de regels gebracht.

**Wat de uitvoering vandaag kan** (de PDP en PEP in de Go-API; dit zit niet in de import, maar
bepaalt wat een geïmporteerd beleid doet als je het uitvoert):

- De PEP vraagt alleen om *bekijken*. Een verbod of toestemming voor exporteren, veranderen of
  afvoeren komt in de bundel, maar wordt nog niet afgedwongen.
- De PEP vult de kenmerken van de aanvraag niet (geen doel, geen zoektype) en kent van de
  aanvrager alleen rol en gebruikersnaam. Een voorwaarde daarover is in de uitvoering onbekend:
  zo'n toestemming telt nooit en zo'n verbod geldt altijd. Dat is veilig, maar een beleid met
  doelbinding (bijna elk FTV-beleid) doet dan in de praktijk niets.
- `is onderdeel van` (`odrl:isPartOf`) kent de taal, maar de PDP geeft er *onbepaald* op. Dat werkt als een
  onbekend gegeven: zo'n toestemming telt nooit, zo'n verbod geldt altijd.
- Een voorwaarde over de gegevens (de afbakening van een populatie) leest de PDP als veldwaarde van het
  record. Het pad wordt alleen opgelost als de gegevens een pad in het register hebben. Bij gegevens van
  elders die alleen een naam hebben weigert de controle op het metamodel het beleid, of de PDP vindt de
  waarde nooit. Het wordt dus niet ruimer, maar zo'n voorwaarde doet pas iets als de gegevens op een
  registerpad zijn gelegd.

**Waar het heengaat (werkgroep ODRL NL, Mark 18-11).** Het profiel is in beweging; de
import leest nu wat er vandaag in de voorbeelden staat. Vier punten waar hij op moet
aansluiten zodra het profiel ze vastlegt:

| Punt in het profiel | Wat het voor de import betekent | Nu |
|---|---|---|
| Een `odrl:Party` krijgt een **soort** volgens DCAT.NL: natuurlijk persoon, niet-natuurlijk persoon, vestiging (HR), maatschappelijke activiteit of onderneming (HR), overheidsinstelling met een OIN. Sluit aan op DiDo en op het logisch model Partij | het kenmerk waaraan de taal de partij herkent volgt uit die soort (bsn, kvk-nummer, vestigingsnummer, OIN) in plaats van het verzonnen kenmerk `organisatie` | elke benoemde partij is "iemand met organisatie …" |
| Een partij kan ook een **interne actor** zijn: een medewerker, een afdeling of een geautomatiseerde medewerker | een afdeling is een kenmerk van de aanvrager; een geautomatiseerde medewerker een eigen soort aanvrager | niet onderscheiden |
| Een **asset** is een gegevenstype of een gegeven; een **asset collection** een populatie of een dataset. Open vraag (Mark): een verzameling en een type kunnen over hetzelfde gaan | een gegevenstype is een deel van het register (entiteit, gegevenselement, veld); een populatie is "alle gegevens van … waarvan …", dus een begrip met `waarvan` | naar naam en `odrl:partOf`-keten, zonder onderscheid tussen type en populatie |
| Het profiel gaat **vergelijkingen** benoemen (niet uitputtend). Staat er een in het profiel, gebruik die; heb je een andere nodig, gebruik die en stel hem eventueel voor | de import herkent de vergelijkingen van het profiel naast die van ODRL; de export schrijft de naam van het profiel waar die er is, en houdt `ts:` voor de rest (kandidaten voor een voorstel: begint met, eindigt op, bevat, ligt tussen, is bekend, bestaat) | alleen `odrl:` en `ts:` zijn bekend; een vergelijking uit een ander vocabulaire is niet te vertalen |

### 8.3 Cedar ↔ Toegangsspraak (2026-11-25)

Fase 2 van het plan *Cedar als M2*. De eerste vertaling **tussen** twee Studio-talen in deze vorm,
in beide richtingen. Toegangsspraak is de spil: naar ODRL gaat het daarna via §8.

| Deel | Waar | Wat |
|---|---|---|
| woordenschat | `diagramprofielen/cedar/woordenschat.js` | het Cedar-model als woordenschat, in beide richtingen dezelfde. **Handelingen**: de acties (veld `handeling`; leeg = het laatste deel van de naam). **Kenmerken**: de attributen (veld `kenmerk`; leeg = afgeleid, `…Rollen` → "rol"). **Meerwaardig**: een attribuut van type `Set<…>` |
| lezer (heen) | `cedar/cedarGraaf.js` | de EST van elke policy als brongraaf: policy, scope, actie, conditie (de `when` uit elkaar gelegd op `&&`), conditiegroep (`\|\|`) |
| regelsets | `cedar/toegangsspraakRegels.js` | `CEDAR_NAAR_TOEGANGSSPRAAK` en `TOEGANGSSPRAAK_NAAR_CEDAR`, met de tabellen variabele ↔ anker en vergelijking ↔ Cedar-vorm |
| bouwer (heen) | `cedar/naarToegangsspraak.js` | plan → beleid (AST) → `renderBeleid` |
| graafbeeld (terug) | `toegangsspraak/graaf.js` | ongewijzigd, hetzelfde als voor ODRL |
| schrijver (terug) | `cedar/vanToegangsspraak.js` | plan → EST per regel; groeperen tot policies; vergelijken met de basis |

**Afbeelding.** Deze keuzes zijn gemaakt:

- permit ↔ toestemming en forbid ↔ verbod. Cedar weigert standaard en daar wint het verbod. Dat
  is hetzelfde als een beleid zonder `Standaard:` en `Bij conflict:`.
- Een attribuut van de principal is een kenmerk van de aanvrager. Een attribuut van de resource is
  een kenmerk van de gegevens, een attribuut van de context een kenmerk van de aanvraag.
- `principal.functioneleRollen.contains("x")` ↔ `Iemand met rol "x"`. Het besluit van Mark staat
  in TOEGANGSSPRAAK.md: "is" op een meerwaardig kenmerk betekent "één van de waarden is".
- `resource is T` ↔ "alle gegevens van een T". `resource == T::"x"` ↔ ook "de id van de gegevens
  is "x"". `resource in Pad::"a.b"` ↔ een registerpad.
- `Doel:` wordt `context.doel == "…"`, op elke permit.

Een regel heeft één handeling. Een policy met meer acties wordt daarom meer regels, met de naam
"<policy> <handeling>". De terugweg voegt regels samen tot één policy als hun naam (zonder het
woord) gelijk is en hun inhoud ook.

**Het Cedar-model is de basis.** Zegt een policy hetzelfde als de policy met die naam in het
model, dan gaat de oorspronkelijke tekst terug. De annotaties (`@reason`) en de velden van Open FTV
blijven dan ook staan. Zo is de rondreis letterlijk; het is hetzelfde principe als de brontekst bij
ODRL (§8.1). Per policy volgt een van deze uitkomsten:

| Uitkomst | Wanneer |
|---|---|
| ongewijzigd | de policy zegt hetzelfde als in het model |
| gewijzigd | de inhoud is nieuw; annotaties en velden komen uit het model, met een melding dat `@reason` misschien niet meer klopt |
| nieuw | er was geen policy met deze naam; zonder Open FTV krijgt hij `@id` |
| behouden | de policy kon niet in Toegangsspraak (heenweg: weggelaten) en blijft staan |
| vervallen | de policy kon wel in Toegangsspraak, maar staat niet meer in de tekst; er volgt een melding |

**Nooit ongemerkt ruimer**, zoals bij de ODRL-import (§8.2). Een toestemming met iets wat de
andere kant niet kan zeggen, valt weg; het beleid wordt dan strenger. Een verbod verliest alleen dat
stuk en geldt dus vaker, wat ook strenger is. Beide met een melding. Zo'n onderdeel is:

- heen: `unless`, een methode, extensie of `if`, of `resource in` een entiteit;
- terug: de betrokkene, een bestaansvraag, een plicht, `xof`, `Bij conflict:` (een fout) of een
  waarde met een aanhalingsteken.

Een onderdeel waarvoor de regelset geen regel heeft, telt ook als onvertaalbaar. Het valt nooit
stil weg. Een policy die nooit geldt (`when { false }`) valt weg zonder dat de betekenis verandert.

**Uitkomst op de 26 PABC-policies** (lokaal, privé):

- 25 vertaald, tot één beleid met 55 regels en 7 handelingen;
- het startbeleid blijft behouden;
- de Open FTV-lijst komt byte voor byte terug;
- de Toegangsspraak gaat zonder verlies door naar ODRL-AP-NL.

**In de Studio:** *Transformeren*, export "Cedar-model → Toegangsspraak" (een download) en import
"Toegangsspraak → Cedar-model". De import werkt het Cedar-model in de doelmap bij; zonder Cedar-model
daar kent de taal de handelingen niet. De regelsets staan in de catalogus onder *tussen*.

**Door naar ODRL (fase 3).** `cedar/naarOdrl.js` maakt geen eigen afbeelding: het is de keten
Cedar → Toegangsspraak → ODRL-AP-NL (§8). In het paneel heet dat "Cedar-model → ODRL (ODRL-AP-NL,
Turtle)". De rol komt als `apnl:rolAanvrager` in een verfijning op de handeling. Een kenmerk van de
gegevens wordt een voorwaarde op de regel; de handelingen worden eigen termen (`ts:behandelaar`).

De uitvoer is met pyshacl gecontroleerd tegen de SHACL-kern
(`model-exchange/linked-data/valideer-odrl.py`, README daar):

- het PABC-voorbeeld is **conform**, ook de shapes zelf (meta-SHACL);
- de 26 echte policies zijn ook conform (lokaal);
- daarvoor moeten de W3C-vocabulaire en een plaatsvervanger voor `apnl:rolAanvrager` erbij.

Het voorbeeld ligt vast als gouden bestand (`cedar/fixtures/pabc-voorbeeld.odrl.ttl`).

Tests: `cedar/toegangsspraak.test.js` (11, waarvan één alleen lokaal) en e2e 81.

## 9. Viewer, editor en de Transformatie-entiteit (ontwerp, 2026-10-06)

Regelsets zijn nu `.js`-bestanden in de broncode. Dit is het ontwerp om ze te
bekijken, te testen en te bewerken, en om ze later vast te leggen. Het zijn
**twee verschillende dingen** die elkaar op één punt raken.

### 9.0 De niveaus van een transformatie (aanscherping 2026-10-20, rechtgezet 2026-11-19)

**Rechtgezet (Mark 19-11).** De tekst hieronder zei "een regelset is M2". Dat haalt twee dingen
door elkaar: waar een regelset *over gaat* en waar hij *in geschreven* is.

| Wat | Niveau | Waar |
|---|---|---|
| de taal waarin je een regelset schrijft (Transformatie, Regel, Instelling, Taal, Formaat) | **M2**: een profiel, zoals elk ander | `diagramprofielen/transformatie/` |
| een concrete regelset (Mermaid → use case) | een **model** in die taal; hij verwijst naar elementtypen van andere profielen | het sidecar-project, als kruisverband naar die profielen |
| wat hij omzet | een M1 naar een M1, of een M0 naar een M0; de regels toetsen op "een knoop met deze eigenschappen" | de proefbron, de map waarop je hem toepast |

Het metamodel van een transformatie hoort dus **niet in het M3**. Het M3 beschrijft talen; dit
*is* een taal. QVT doet hetzelfde: het QVT-metamodel is een model in MOF, geen onderdeel van MOF.
Dat het profiel veel haken naar de code heeft (lezers, schrijvers, de toepasser) verandert het
niveau niet: canoniek-uml heeft er ook veel.

Het profiel Transformatie is **optioneel**. Zonder een modelleerprofiel kun je niets modelleren;
zonder dit profiel kun je niet transformeren, maar wel modelleren. Een eenvoudige inrichting van
de tool laat het weg, een inrichting voor de Common Ground-stack neemt het mee met al zijn
regelsets.

Wat hieronder staat blijft gelden: een regelset leunt op de profielen waartussen hij afbeeldt en
leeft daarom op dezelfde plek.


Een regelset is een afbeelding tussen twee **talen** — profiel ↔ profiel, of
profiel ↔ extern formaat. Ze zegt niets over een concreet model, maar hoe *elk*
model in taal A in taal B uitkomt. Dat is **M2**, op dezelfde hoogte als de
profielen; een M1-model is alleen haar invoer (de proefbron, de map waarop je
haar toepast). Daaruit volgt:

- **Regelsets volgen de profielen.** Ze noemen elementtypen en connectoren van
  een profiel en kloppen alleen bij een versie daarvan. Waar de profielen
  komen te leven — in de code, in de projectsync, als bitemporele entiteit in het
  toolregister — daar leven ook de regelsets; die beslissing wordt één keer
  genomen, voor beide.
- **Overdraagbaar.** Een profiel met zijn regelsets wil je kunnen meegeven aan
  een andere instantie of een collega, los van de tool — zoals een
  XSLT-stylesheet of een EA-MDG-technologie rondgaat. Daarom is de **JSON-vorm**
  de eigenlijke drager: een bestand dat je deelt, in git versioneert en inleest.
  Opslag in het register is één plek waar zo'n bestand bitemporeel bewaard
  wordt, niet de enige vorm.
- **Volgorde: eerst experimenteren, dan vastleggen.** Nu als JS-data in de code
  (vijf regelsets); vastleggen pas als de vorm zich bewezen heeft, en dan samen
  met de profielen.

### 9.1 Mogelijkheid: de regelset als entiteit `Transformatie`

Een **mogelijkheid**, geen besluit (zie 9.0): als profielen bitemporele
entiteiten in het toolregister worden, dan regelsets ook, op dezelfde manier
als de andere definities in het configuratiedomein (FormulierDefinitie,
QueryDefinitie, NotificatieDefinitie): één entiteit, de inhoud in GE's. Daarmee
komt gratis mee: bitemporele historie (welke regel gold op het moment van die
export, wie veranderde wat), correctie via registraties, replay naar een andere
instantie, API en GraphQL, en het entiteitsformulier als bewerker.

```
ENT Transformatie                      domein configuratie, isMaterieel
  GE Meta       enkelvoudig            naam, code (= regelset-id), versie, bron, doel,
                                       beschrijving, status
  GE Regels     enkelvoudig            regels_json — de regels als JSON, in volgorde
```

- **De regels blijven JSON in één veld**, zoals `layout_json` van de
  FormulierDefinitie. Er zijn (nog) geen sub-GE's; en de JSON-vorm is toch al de
  uitwisselvorm. Een formulier-widget maakt het veld toonbaar; `valideerRegelset`
  is de controle bij registratie, dezelfde als in de Studio.
- **Een regel is geen eigen entiteit.** Een regel betekent niets zonder zijn
  plaats in de volgorde (volgorde = prioriteit), en een gedeelde regel die in
  twee regelsets verandert is het overschaduw-probleem van §7.7 in het verborgene.
  Dezelfde regel in twee regelsets is een kopie, zoals een template bij zijn
  stylesheet hoort en een rule bij zijn ATL-module.
- **Hergebruik is een relatie tussen regelsets**: `Transformatie bouwt voort op
  Transformatie` — het stapelen van §7.7, met de laag als eigen entiteit met eigen
  `code`, en het samengestelde id in de kop van de uitvoer.
- **`bron` en `doel`**: zolang profielen niet in het register leven,
  tekstsleutels (`usecase`, `mermaid-flowchart`) met een versie; leven ze er wel,
  dan een verwijzing naar de profielversie.

**Eén vorm, meerdere vindplaatsen.** Dezelfde JSON kan ingebouwd in de code
staan (de standaardregelsets), als bestand bij een profiel of in de projectboom,
en eventueel in het register. De Studio laadt ze in een vaste volgorde van
voorkeur; wie wat overschrijft wordt getoond, niet verzwegen. Deze laadroute is
het eerste bouwwerk; waar de regelsets uiteindelijk wonen volgt uit 9.0.

### 9.2 De formulier-editor

De kale ingang: het entiteitsformulier van `Transformatie`, met een widget op
`regels_json` die de regels als tabel toont (volgorde, naam, `bij`, `als`, actie)
en bewerkt. Geen zicht op het effect — dat is niet erg, want elke wijziging
wordt gevalideerd en is te proberen in 9.3.

### 9.3 De live view (werkbank, geen formulier)

Een Studio-activiteit "Transformaties". In M-termen:

| Wat erin gaat | Niveau | Vorm |
|---|---|---|
| de regelset | een afbeelding tussen twee M2's (profiel ↔ profiel) of tussen een M2 en een extern formaat | uit het register, de projectboom of ingebouwd (9.1) |
| de proefbron | M1 | een bestand, geplakte tekst, of een bereik uit het interne model: map, diagram, selectie (§4) |
| de twee talen | M2 | het profiel (elementtypen, verbindingsregels, containers) en de lezer/schrijver van het formaat |

Wat eruit komt:

- **het plan en de trace, per regel**: welke bron-items elke regel pakte, welke
  items nergens landden (`geen-regel`, `overgeslagen`) en welke in een ander
  opgingen — regels die niets raken zijn net zo zichtbaar als items zonder regel;
- **de meldingen**, gebundeld zoals in het transformatiepaneel;
- **een voorvertoning van het resultaat**: een diagram als het doel een profiel
  is (het core-model op een tijdelijk canvas, niets in de store), tekst als het
  doel een formaat is (de Turtle, de Mermaid).

Testen gebeurt dus altijd tegen een echt model, nooit tegen de regels alleen;
daarom kan dit geen formulier zijn. Het is tegelijk de ontwikkelomgeving voor
nieuwe regelsets (de ODRL-export heeft nu alleen een CLI) en het "proefdraaien"
van §7.4: dezelfde functie, vóór het toepassen.

### 9.4 Waar de twee elkaar raken

De live view opent een regelset en toont per regel het effect. Bewerken in de
live view is **dezelfde JSON met dezelfde validator**; "bewaren" is een
registratie op de Transformatie-entiteit (of schrijven naar de projectboom als
er geen register is). Zo blijft er één waarheid en één bewerkpad: het formulier
is de kale ingang, de live view de ingang met zicht op het effect.

### 9.5 Volgorde

**Prioriteit (Mark 10-11): hoog** — transformaties horen in de UI en het register als
configuratie, niet in code of bestanden. Op de backlog als **TRANS-1**.

1. **Live view als lezer** over de ingebouwde regelsets, met de proefbron als
   geplakte tekst of gekozen map. Dwingt de laadroute (9.1) en het bereik (§4)
   uit. **Gebouwd 18-11, zie §9.6.**
2. **Regelsets als overdraagbaar JSON-bestand** naast de ingebouwde: inlezen,
   valideren, exporteren.
3. **Bewerken in de live view**, met bewaren naar dat bestand — of als
   registratie, als de beslissing over de plek van profielen en regelsets (9.0)
   op het toolregister uitkomt (dan ook de entiteit `Transformatie` met de
   formulier-widget, 9.1–9.2).
4. **Stapelen** als relatie tussen regelsets (§7.7), zodra het bereik `map` met
   meerdere profielen er is.

**Bijgesteld 18-11 (Mark): de plek is het sidecar-project.** Zo noemt Mark het project waarin de
M2's en de transformaties vastliggen (in PROF-1 tot nu toe "profielenproject"): het zit half
vastgegroeid aan de tool. Zonder geladen profielen valt de tool om; zonder transformaties werkt
hij wel, maar beperkt. Het is dus de essentie van de tool plus een belangrijk aanvullend deel, in
projectvorm. Profielen en transformaties leunen op elkaar en staan er daarom samen in. Stap 2 en 3 hierboven gingen uit
van een bestand als bewaarplek. Mark: transformaties worden **modelelementen** in het project met
de M2's (het profielenproject van PROF-1), naast de profielen waartussen ze afbeelden. Het
JSON-bestand blijft de uitwisselvorm, niet de bewaarplek. De volgorde wordt daarmee:

1. Live view als lezer. **Gebouwd, §9.6.**
2. Een M2 voor transformaties (het profiel Transformatie) en de omzetting regelset ↔ model. **Gebouwd, §9.8.**
3. Het profielenproject (PROF-1 stap 1): de ingebouwde profielen en hun regelsets daarheen
   exporteren.
4. De catalogus laadt uit dat project; de transformaties halen hun regelset uit de catalogus in
   plaats van uit de code.
5. Bewerken in de view (regeltabel en instellingenpaneel) als modeloperaties: sync, historie en
   branches komen dan mee. Een branch is een conceptversie van een regelset.
6. Stapelen als relatie tussen regelsets (§7.7).

### 9.6 Stap 1 gebouwd: de view Transformaties (2026-11-18)

De Studio heeft een activiteit **Transformaties** (groep beheer, preview). Links de regelsets,
rechts één regelset: de kop (id, versie, van, naar, vindplaats), de uitkomst van de validator, de
regels in volgorde als tabel (*bij*, *als*, *dan*, in woorden) en **Proefdraaien**.

| Deel | Bestand |
|---|---|
| Catalogus: de laadroute van §9.1, puur | `transformatie/regelsetCatalogus.js` |
| Aanmelden van de ingebouwde regelsets, met hun proef | `studio/activities/regelsetsIngebouwd.js` |
| De view | `studio/activities/transformatiesActivity.jsx` |
| Tests | `regelsetCatalogus.test.js`, e2e `68-studio-transformaties.spec.js` |

**De catalogus** is de ene plek waar de Studio regelsets vindt. Een vermelding heeft de regelset,
de **vindplaats** (nu alleen `ingebouwd`), het bestand in de code en eventueel een **proef**.
Dezelfde id opnieuw aanmelden vervangt de vorige: zo overschrijft een bestand of het register
later een ingebouwde regelset (stap 2). De transformaties zelf importeren hun regelset nog
rechtstreeks; ze via de catalogus laten lopen hoort bij stap 2, want pas dan kan er een andere
regelset zijn dan de ingebouwde.

**Drie richtingen** (Mark 18-11: "kan dat duidelijker of ingedeeld?"). De lijst is ingedeeld op
`richting`, een veld van de vermelding. Het model staat in het midden:

| Richting | Betekenis | Regelsets |
|---|---|---|
| import | extern formaat → model | Mermaid flowchart, BPMN 2.0 XML, DMN XML, ODRL (ODRL-AP-NL) → Toegangsspraak |
| export | model → extern formaat | use case → Mermaid, Toegangsspraak → ODRL (ODRL-AP-NL) |
| inrichting | model → artefact voor een component | objecttype, formulier, zaaktype, GZAC-dossierbundel, BPMN voor GZAC |

Toegangsspraak → ODRL is een export: het beleid is het model, ODRL het formaat. De omgekeerde
richting is er sinds 18-11 als import (§8.1). De export schrijft Turtle en JSON-LD uit
dezelfde triples (§8); de oudere, losse JSON-LD-export `odrl.js` is daarin opgegaan (19-11).

**Twee vormen.** Van de elf regelsets hebben er acht **regels** voor de generieke toepasser
(Mermaid ↔ use case, BPMN-XML, DMN-XML, objecttype, formulier, ODRL heen en terug). Drie bestaan uit
**instellingen** die een schrijver leest: BPMN voor GZAC, de dossierbundel en het zaaktype. Die
toont de view zoals ze zijn (JSON); ze hebben geen validator en geen proefdraai. Of die drie naar
de regelvorm moeten, of een eigen vorm met een eigen validator krijgen, is een open vraag voor
stap 3 (bewerken).

**Proefdraaien** (`proefdraai`) past de regelset toe op een proefbron en legt het spoor per regel
neer: welke bron-items elke regel pakte, welke regels niets raakten, en welke items bij geen regel
landden. Er wordt niets in het model geschreven. De proefbron is:

| Regelset | Proefbron | Uitkomst |
|---|---|---|
| Mermaid flowchart → use case | geplakte tekst | lijst van wat er gemaakt zou worden |
| BPMN 2.0 XML → BPMN | geplakte tekst | lijst |
| DMN XML → DRD | geplakte tekst | lijst |
| Use case → Mermaid flowchart | een map met een use case-model, of het hele model van het profiel | de Mermaid-tekst |
| ODRL (ODRL-AP-NL) → Toegangsspraak | geplakte Turtle | het beleid in klare taal, uit de structuur |
| objecttype, formulier, Toegangsspraak → ODRL | nog geen | — |

**Nog niet in stap 1:** een proefbron voor de regelsets met een samengestelde bron (canoniek model
+ e-dienst + referentielijst) en voor Toegangsspraak → ODRL (de bron is een beleid uit Toegangverlening); een
bestand als proefbron; een voorvertoning als diagram (nu een lijst); en alles van stap 2 en 3
(regelset als JSON-bestand, bewerken, bewaren).

### 9.7 Een schrijver is een motor met instellingen (2026-11-18)

Mark, 18-11: "BPMN voor GZAC vraagt eigenlijk een instellingenpaneel voor de schrijver. Het ziet
eruit alsof de schrijver een motor is met allerlei parameters, die je met knopjes moet instellen",
met de modules van MusicBrain als vergelijking. Dat klopt met wat er in de code staat: de drie
"regelsets" zonder regels zijn geen afbeelding van bron op doel, maar de **stand van een schrijver**.
De bron is het model in de map waarop je de transformatie draait.

Uitgangspunten, overgenomen uit de antwoorden van MODULES (MusicBrain) en FORMULIER-WIDGET:

- **Eén beschrijving per schrijver**: een JSON Schema van zijn instellingen. Het schema hoort bij
  de motor, niet bij een engine. `BPMN_SCHRIJVER_SCHEMA`
  (`diagramprofielen/bpmn/bpmnSchrijverSchema.js`) beschrijft de BPMN-schrijver.
- **De waarden apart**: `BPMN_NAAR_GZAC` is een stand (een preset) van die schrijver. Een andere
  engine is een andere stand van dezelfde schrijver.
- **De vorm in een eigen laag**: het schema zegt de soort (ja/nee, keuze, getal, tekst, sjabloon,
  tabel, lijst, groep); `x-vorm` kiest hooguit een andere bediening. Zelfde scheiding als
  *Invoersoort en vorm* (plan 2026-09-26). Groep is een echt veld (`x-groep`), geen tekening.
- **Eén paneel, generiek**: `vormen/schemaPaneel.js` (puur: schema + waarde → boom) en
  `vormen/SchemaPaneel.jsx` (tekenaar, met de bestaande vormen SwitchKeuze en ButtonGroupKeuze).
  Ook bedoeld voor de vormConfig in de formuliereditor.
- **Geen FormulierDefinitie**: die werkt op een entiteit in het register (M0); deze instellingen
  horen bij het profiel (M2). Met het schema als bron blijft de weg naar het register open.

Wat het schema extra kent: `x-titel`, `x-omschrijving`, `x-groep`, `x-vorm` en `x-placeholders`
(de namen die in een **sjabloonwaarde** mogen staan, `{naam}` of `{naam|filter}`; `${…}` is een
expressie voor de engine en geen placeholder). `controleer` houdt een stand tegen het schema en
meldt een onbekende placeholder. Een instelling die niet in het schema staat, toont het paneel
als *onbeschreven*; de test `schemaPaneel.test.js` eist dat de GZAC-stand geldig en volledig
beschreven is, zodat een nieuwe instelling in de code niet ongemerkt buiten de beschrijving valt.

**Stand 18-11:** het paneel is **alleen-lezen**. Alle drie de standen hebben een schema:

| Stand | Schema | Groepen in het paneel |
|---|---|---|
| BPMN voor GZAC | `bpmn/bpmnSchrijverSchema.js` | engine, wachtpunten en lussen, taken, variabelen en berichten, proceskoppeling |
| GZAC-dossierbundel | `canoniek-uml/inrichtingSchemas.js` (`DOSSIER_SCHRIJVER_SCHEMA`) | per onderdeel van de bundel: dossierdefinitie, documentdefinitie, dossierformulier, tabbladen, dossierlijst, statussen, processen, documentkolommen, zaaktypekoppeling |
| Zaaktype | `canoniek-uml/inrichtingSchemas.js` (`ZAAKTYPE_SCHRIJVER_SCHEMA`) | afleidingen, volgnummers |

De dossierbundel is één schrijver die de bestanden van één GZAC-bundel maakt; de groepen laten
per bestand zien wat de schrijver zelf invult (de rest komt uit de e-dienst en het objecttype).
Een lijst van objecten met `x-vorm: "tabel"` wordt een tabel met een regel per object (component
per veld, weergave per veld, tabbladen, afleidingen); een lijst van enkelvoudige waarden een rij
blokjes. In de dossierbundel zitten ook kleine regellijsten ("de eerste regel die past"): die
blijven instellingen van de schrijver, geen regelset voor de toepasser.

Nog te doen: bewerken (één schrijfpad, een stand als
gedeeltelijke set waarden bovenop de standaard van de schrijver), de vorm "sjabloon" als invoer,
en het paneel in de formuliereditor (`VormEditor.jsx`, met JSON
als terugval; afspraak met FORMULIER-WIDGET).

**Brongedreven en doelgedreven.** Het zaaktype en grotendeels de dossierbundel zijn geen regels
over de bron, maar een doel met gaten die uit de bron gevuld worden (Mark: "van achter naar
voor"). Dat is een derde soort naast regels en schrijverinstellingen: een **sjabloon**. Kandidaat
voor de gaten is JSONata (JSON → JSON, draait in de browser); nog niet geprobeerd.

### 9.8 Een regelset als model in het profiel Transformatie (2026-11-18, omgezet 2026-11-19)

Besluit Mark 18-11: een regelset is een modelelement in het sidecar-project. Besluit Mark 19-11:
de taal daarvoor is een eigen profiel (M2), niet een elementtype in het Profiel-ontwerp (dat is
de M3-taal; zie §9.0). De eerste versie van 18-11 had het type in het Profiel-ontwerp gezet; dat
is teruggedraaid.

Het profiel **Transformatie** (`diagramprofielen/transformatie/`, activiteit `transformatie05`):

| Elementtype | Wat |
|---|---|
| «transformatie» | de regelset: compartiment **regels** (in volgorde) en **instellingen** |
| «taal» | een profiel als bron of doel; de naam is het id van het profiel |
| «formaat» | een extern formaat als bron of doel (Mermaid, XML, Turtle, JSON) |
| *van*, *naar* | bron → transformatie → doel |

De omzetting staat in `transformatie/regelsetModel.js` (puur):

| Deel van de regelset | In het model |
|---|---|
| titel | de naam van het element «transformatie» |
| id, versie | eigenschappen `code`, `versie` (+ `versieIsGetal`) |
| richting, schrijver (uit de catalogus) | eigenschappen `richting`, `schrijver` |
| bron, doel | een eigen element «taal» of «formaat» met een connector *van* of *naar*; twee regelsets met dezelfde bron delen dat element |
| `regels` | compartiment **regels**: één veld per regel, in volgorde. Per veld `bij`, `als` (JSON), `actie` (maak/zet/negeer), `dan` (JSON van de maak of zet), `meld` |
| elke andere sleutel (de stand van een schrijver, `enveloppen`) | compartiment **instellingen**: één veld per sleutel, met de waarde als JSON |

- **Een regel is een veld, geen element** (§9.1): zijn plaats in het compartiment is zijn
  prioriteit. Het samenvoegen per veld van een branch werkt daarmee per regel.
- **`als` en `dan` blijven JSON** in een tekstveld: dezelfde JSON als in het bestand, met
  dezelfde validator. Ze verder uitsplitsen naar velden is een latere stap van de bewerker.
- **Taal of formaat**: een bron of doel waarvan de naam het id van een geregistreerd profiel is,
  wordt een «taal»; de rest een «formaat». Een samengestelde bron ("canoniek-uml (V3) +
  e-dienst") is nu één formaat met die naam; uitsplitsen naar meerdere bronnen volgt met het
  bereik van §4.
- **Heen en terug zonder verlies**: `regelsetsNaarModel` en `modelNaarRegelset`. De test
  `regelsetModel.test.js` eist dat voor alle ingebouwde regelsets, ook na een gang door JSON.
  Wat niet te lezen is (kapotte JSON, een regel zonder actie, twee bronnen) komt als fout terug
  en levert geen regelset op; er wordt niets stil weggelaten.
- **Code blijft code**: lezers, schrijvers en de toepasser. Het element wijst de schrijver aan op
  naam; het schema van zijn instellingen hoort bij de schrijver (§9.7) en reist niet mee.

In de Studio (profiel *Transformatie* in Modelleren, menu *Transformatie*):

- **Laad de ingebouwde regelsets** zet alle regelsets uit de catalogus op een nieuw diagram, per
  richting een rij, met de bronnen links en de doelen rechts.
- **Meld de transformaties van dit diagram aan** leest de elementen terug en meldt ze aan bij de
  catalogus met vindplaats `model`. De activiteit *Transformaties* toont en proefdraait dan de
  getekende versie; de proefbron en het schema van de ingebouwde regelset met dezelfde code
  blijven staan. De aanmelding geldt tot een herlaad.

Omdat het een gewoon modelleerprofiel is, **bewaart** de Studio een regelset nu als elk ander
model: in het project, met sync, historie en branches.

**Nog niet:** een «taal» is een element met de naam van het profiel, nog geen kruisverband naar
het profiel zelf; dat komt met het sidecar-project (PROF-1), waar een profiel ook een model is.
De transformaties zelf draaien nog op de regelset uit de code (§9.5 stap 4); aanmelden verandert
dus alleen wat de view toont en proefdraait.

### 9.9 In, tussen, uit; een transformatie als container (2026-11-23)

Mark 23-11: een transformatie gaat doorgaans van of naar één M1, dus één profiel, maar dat hoeft
niet. Wat altijd geldt: ze is **in** (iets van buiten → een of meer M1's), **tussen** (M1 → M1) of
**uit** (M1 → buiten). Die indeling is logischer dan import, export en inrichting: inrichting is
een *uit* naar een artefact voor een component, export een *uit* naar een formaat dat je deelt.

- `RICHTINGEN` in de catalogus is nu `in`, `tussen`, `uit`; `normaliseerRichting` leest de oude
  namen (import → in, export en inrichting → uit), ook uit een model dat nog de oude waarde draagt.
- Het profiel Transformatie 1.1.0: de keuze *richting* met de nieuwe waarden, en «transformatie»
  draagt een **uitwerking** (M3): in de boom hangen haar bron, doel en diagrammen eronder.
- In het sidecar-project staat per richting een map, per regelset een «transformatie» met eigen
  bron en doel en een eigen diagram (`regelsetAlsUitwerking`; rondreis zonder verlies voor elke
  ingebouwde regelset). `regelsetsNaarModel` (alles op één diagram, gedeelde eindpunten) blijft
  voor *Laad de ingebouwde regelsets*.
- **Tussen** is nog leeg: OAS → canoniek, SHACL ↔ canoniek en sequence ↔ communication zijn
  transformaties in code zonder regelset.
- Nog niet: een transformatie die stappen combineert (eerst t1, dan t2, dan t3), een *T-set* of
  *T-script* (BACKLOG TRANS-2).

## 10. BPMN 2.0 XML en DMN XML → eigen model (2026-10-10)

Opdracht Mark (via EA-SYNC): de native uitwisselformaten van BPMN en DMN naar
onze profielen `bpmn-motor` en `dmn-drd`, in de vorm van §3; de EA-smaak
(uit een `.qea`) loopt via de generieke EA-lezer op `eaMapping.js` van die
profielen.

| Deel | Bestand |
|---|---|
| XML-hulpjes (namespace-onverschillig, DOMParser geïnjecteerd) | `transformatie/xmlBoom.js` |
| Lezer BPMN: process/collaboration/participant/laneSet/lane, flow nodes met event-definities, boundary (`randVan`, `cancelActivity`), `default`-flow, data-associaties, text annotations; **BPMNDI** (Bounds, waypoints) als `diagrammen` | `transformatie/bpmnXml.js` |
| Lezer DMN: decision (question/description), inputData, BKM, knowledgeSource, textAnnotation; requirements in DRD-richting (vereiste → vereiser); **DMNDI** | `transformatie/dmnXml.js` |
| Regelsets (data) | `diagramprofielen/bpmn/bpmnXmlRegels.js`, `diagramprofielen/dmn-drd/dmnXmlRegels.js` |
| **Generieke aansluiting** plan → core-model: ids, lidmaatschap (`containerVoor`), verbindingsregels van het profiel, rand-elementen (positie relatief aan de gastheer, geen containerlid), posities/maten uit de diagramlaag, waypoints → `data.knikken`, uitgeklapt subproces → eigen diagram + `gedragDiagramId`; zonder diagramlaag een automatische opstelling (`kolommenLayout`) | `transformatie/planNaarCoreModel.js` |
| Aansluiting + registratie (stores geïnjecteerd) | `diagramprofielen/bpmn/bpmnXmlImport.js`, `diagramprofielen/dmn-drd/dmnXmlImport.js`; wiring `studio/activities/bpmnDmnTransformaties.js` |
| Tests met fixtures (`bestelling.bpmn`, `kredietbeoordeling.dmn`) | `bpmnXmlImport.test.js`, `dmnXmlImport.test.js` |

Regelset-bijzonderheden: een timer neemt zijn duur, tijdstip of herhaling mee (`timerSoort`, `timer`;
regelset versie 5, 20-12). De event-*soort* (bericht/timer/fout/signaal) is een
vaste vertaling van `eventDefinitie` — één regel per (event, definitie)-paar,
gegenereerd uit twee tabelletjes maar nog steeds data. Event-based en complex
gateways hebben geen eigen type en worden exclusief/inclusief, gemeld. Een
annotatie-associatie wordt altijd een notitie-lijn mét de notitie als bron
(`omgekeerd` waar nodig); beide profielen kregen daarvoor een `notitielijn`.

Knikpunten landen op `element.data.knikken` (de plek op main). De branch van
EA-SYNC verhuist lijndata naar `diagram.lijnen[connectorId]` en migreert
`data.knikken`; de aansluiting hoeft dan alleen daar te schrijven.

## 11. Inrichting van e-diensten: canoniek model + e-dienst → objecttype (2026-10-25)

Eerste transformatie voor de **inrichting** van e-diensten op Fundament
(opdracht en coördinatie: *plans/2026-10-22 Omnium op Fundament — inrichting van
e-diensten*). Uit één canoniek model worden de artefacten gegenereerd die in
Common Ground-componenten landen; FUNDAMENT registreert ze in het
inrichting-register en rolt ze uit. Deze eerste stap maakt het
**objecttype** (JSON Schema, voor Open Object) van de e-dienst "Aanvraag
(voorbeeld)".

### 11.1 Drie bronnen, één graaf (samengestelde bron, §7.7)

| Bron | Niveau | Wat erin staat | Voorbeeld |
|---|---|---|---|
| canoniek datamodel | M1 | entiteiten, GE's, velden, relaties, datatypen, enums | `aanvraag-domein-v3.json` |
| e-dienst-inrichtingsmodel | M1 (inrichting) | per artefact: bron-entiteit, **positieve selectie** van velden als modelpaden, **projectie** (relatie ingebed of niet, referentielijst als code), metadata, passthrough | `aanvraag-edienst.json` |
| referentielijst-items | M0 | de items, op een **peiltijdstip** | Aanvraagtype: parkeervergunning, evenement |

Wat specifiek is voor één e-dienst staat in het e-dienstmodel, niet in de
regelset (die is M2 en geldt voor elk canoniek model) en niet in het datamodel.
De lezer `transformatie/v3Graaf.js` maakt van de drie één graaf: de
bron-entiteit als wortel, GE's en ingebedde relaties als groepen, velden als
knopen, met als id het **modelpad** dat ook het e-dienstmodel gebruikt
(`Aanvraag.AanvraagAanvrager.Aanvrager.AanvragerNaam.naam`). De V3-feiten worden
in de lezer opgelost: datatype (eerst het model, dan de gedeelde bibliotheek),
enum-waarden, de verwijzing naar een referentielijst volgens de projectie.

**Gedeelde datatypen.** De gedeelde datatypebibliotheek van codegen en het
register (`model/gegevenstypen_datatype_registry.go`) staat als snapshot in
`testdata/gegevenstypen.json`. Een Go-test
(`model/gegevenstypen_snapshot_test.go`) faalt zodra de snapshot achterloopt —
zo lopen de JS-transformatie en de backend niet uit elkaar (zoals
`testdata/cel-pariteit.json` voor CEL). Bijwerken:
`SCHRIJF_GEGEVENSTYPEN=1 go test ./model -run TestGegevenstypenSnapshot`.

### 11.2 Regelset en schrijver

| Deel | Bestand |
|---|---|
| Regelset "canoniek-naar-objecttype" (data) | `diagramprofielen/canoniek-uml/objecttypeRegels.js` |
| Schrijver plan → JSON Schema 2020-12 | `transformatie/jsonSchemaSchrijver.js` |
| JCS (RFC 8785) en de hash | `transformatie/jcs.js` |
| Aansluiting → artefact + `verschillen` | `diagramprofielen/canoniek-uml/objecttypeArtefact.js` |
| Runner | `scripts/maak_inrichtingsartefact.mjs` |
| Tests + fixtures | `objecttypeArtefact.test.js`, `jcs.test.js`, `canoniek-uml/fixtures/aanvraag/` |

De regels in het kort: de bron-entiteit wordt het schema (`title`,
`additionalProperties: false`); een **enkelvoudig GE** is een groepering en
verdwijnt — zijn velden staan in het omvattende object (in de trace:
`opgegaan`); een **meervoudig GE** wordt een array van objecten met de
meervoudsnaam van het GE; een **ingebedde relatie** wordt een object, verplicht
als de `doelKardinaliteit` met 1 begint; een **veld** wordt een property met
type, format, pattern, min/maxLength en enum uit het datatype of de enum, en de
`description` van het veld. Niet geselecteerde velden worden weggelaten (in de
trace: `weggelaten`).

Twee bewuste keuzes:

- **`required` staat gesorteerd.** In JSON Schema is het een verzameling, maar
  JCS telt lijstvolgorde mee; gesorteerd hangt de hash niet af van de volgorde
  van de properties.
- **De beschrijving van een GE gaat niet mee** naar het schema. Die beschrijft
  de groepering en de modelkeuze ("gegevenselement, geen entiteit: …") en is voor
  de modelleur. De beschrijvingen van velden en relaties gaan wel mee.

De schrijver laat lege waarden weg (`""`, `null`, lege lijst), zodat een regel
altijd alle sleutelwoorden mag noemen.

### 11.3 Het artefact

Eén JSON-object in de vorm van het inrichting-register (afspraak FUNDAMENT):
`artefactIdentificatie` (soort, identifier, naam, versienummer),
`artefactInhoud` (formaat, payload = metadata + `jsonSchema`, `payloadHash`),
`artefactHerkomst` (regelset-id en -versie, `bronmodelHash`, schrijver-id,
`peiltijdstip`), `traceregels` (per modelknoop: regel, actie, `doelPad` als
JSON Pointer in de payload), `edienstversie`, `doelcomponent` en
`afhankelijkheden`. FUNDAMENT registreert het bestand en rolt het uit; de runner
schrijft niets in het register.

**Hashregel**: `payloadHash` en `bronmodelHash` zijn sha256 over JCS
(RFC 8785) — voor het model het object onder `model`. Voor niet-JSON (BPMN-XML,
zip) sha256 over de bytes.

### 11.4 De hash-toets

Gelijke hash met het artefact dat al in het register staat = de uitrol geeft
"ongewijzigd"; dat bewijst dat de transformatie hetzelfde maakt als het
handwerk. Stand 25-10 tegen het handgemaakte `objecttypes/aanvraag.json` (na
besluit A van Mark, open punt 8; hash `42409679…`): vijf verschillen, alle aan
de kant van het handgemaakte schema:

| Pad | Gegenereerd | Handwerk | Oorzaak |
|---|---|---|---|
| `aanvrager/description` | "De partij die de aanvraag indient." | "Partij die de aanvraag indient" | beschrijving van de relatie in het model |
| `aanvrager/properties/naam/maxLength` | 255 | — | datatype KorteTekst |
| `bijlagen/items/properties/naam/maxLength` | 255 | — | datatype KorteTekst |
| `bijlagen/items/required` | `["documentUrl","naam"]` | `["naam","documentUrl"]` | gesorteerd |
| `required` | gesorteerd | modelvolgorde | gesorteerd |

Met die vijf aanpassingen in het handgemaakte schema is de hash gelijk (getest).

**Uitkomst (25-10).** FUNDAMENT heeft de vijf aanpassingen in het handwerk
doorgevoerd (onder besluit A van Mark) en het als versie 5 naar Open Object
uitgerold. Daarna is de hash van het handwerk gelijk aan die van het
gegenereerde artefact (`0211a15d…73c4`; ook hier nagerekend met de runner, exit
0). Het artefact is in het register op Fundament geregistreerd als nieuwe
inhoud van artefact 1, met herkomst uit de regelset (de handwerk-inhoud is
formeel afgevoerd), en een uitrol vanuit het register gaf **"ongewijzigd"**
tegen Open Object. Daarmee is de transformatie bewezen op dit artefact.
Openstaand: `bronmodelVersie` en `peiltijdstip` uit de herkomst hebben in het
inrichting-register nog geen veld (open punt 7 in het voorstel van FUNDAMENT).

De runner toont de lijst zelf:

```
node scripts/maak_inrichtingsartefact.mjs --model <v3.json> --edienst <edienst.json> \
  --artefact aanvraag --peiltijdstip 2026-10-25T06:51:13Z --doel <objecttypes/aanvraag.json>
```

### 11.5 Regelset 0.2.0: overerving en partijen met een rol (2026-10-27)

Aanleiding: de eerste echte e-dienst, de gehandicaptenparkeerkaart (GPK), en
aanvraag v2 (besluiten Mark 26/27-10; CG-Fundament
`docs/gehandicaptenparkeerkaart-voorstel.md`). Bron is voortaan het
**samengestelde model** van de instantie (`omnium-model-cg-test-v3.json`),
omdat relaties en referentielijsten over domeinen heen lopen (AanvraagPartij →
relatiebeheer.Partij, Partijrol).

| Wat | Lezer (`v3Graaf.js`) | Regelset |
|---|---|---|
| **`erft`** | de GE's en relaties van elke voorouder onder een groep `ouder`; ids naar de entiteit waar ze gedefinieerd zijn (`Aanvraag.AanvraagIdentificatie.aanvraagnummer`) | ouder → opgegaan: één schema voor ouder + subtype (één objecttype per specialisatie, besluit Mark) |
| **velden op een relatie** | knopen in de relatiegroep (`Aanvraag.AanvraagPartij.partijrol`) | gewone property in het relatie-object |
| **doel van een relatie** | eigen groep `doel` (`Aanvraag.AanvraagPartij.Partij`), vlag `metVelden` | met velden → object `partij` náást de velden, verplicht; zonder velden → opgegaan (vorm van 0.1.0) |
| **veld binnen een doel** | vlag `inDoel` | property, nooit `required` |
| **namen** | `projectie.namen` {modelpad: naam} in het e-dienstmodel | — |

Keuzes, met reden:

- **Een lijst `partijen` van {partijrol, partij}**, niet "de partij met rol
  aanvrager". Kiezen op een M0-waarde (een rolcode) hoort niet in een regelset
  die voor elk model geldt, en een aanvraag door een gemachtigde heeft zowel de
  aanvrager als het subject nodig.
- **De partij als de sleutels van haar "is"-GE's** (bsn, kvkNummer,
  vestigingsnummer, of naam + e-mail zonder registratie) plus `klantUrl` als
  die bekend is; geen Omnium-id. Het formulier kent dat id niet; DigiD of
  eHerkenning levert de sleutel, en Partij is in relatiebeheer juist de proxy
  met één partij per sleutel. De aanvraagservice zoekt of maakt de Partij op
  de sleutel. Welke sleutels: positieve selectie in het e-dienstmodel.
- **`verplicht` binnen een doel telt niet.** V3 kent geen verplicht GE;
  `verplicht` op een veld geldt binnen zijn GE. Voor de eigen GE's van de bron
  blijft dat `required` (zoals in 0.1.0), maar de GE's van een doel kunnen
  elkaar uitsluiten (precies één "is"-GE per Partij, bedrijfsregel). Gevolg
  voor het oude v1-model: `aanvrager` verliest `required: ["naam"]`. "Precies
  één" zelf staat niet in het schema (het model kan het nog niet uitdrukken;
  BACKLOG B35).
- **Twee velden met dezelfde naam** (in de GPK twee keer `toelichting`) geven
  `JSN-DUBBEL`; de e-dienst kiest er één of hernoemt met `projectie.namen`.

Fixtures en tests: `canoniek-uml/fixtures/cg-test/` (kopie van het
samengestelde model, de e-dienstbestanden van aanvraag v2 en de GPK, met een
neutraal contactadres) en `objecttypeCgTest.test.js`. Stand 27-10: aanvraag v2
verschilt van het geregistreerde objecttype precies op `aanvrager` →
`partijen` en `required`; de rest is gelijk.

### 11.6 Formulier: canoniek model + e-dienst → Open Formulieren-export (2026-10-27)

Tweede artefactsoort, voor de GPK-aanvraag (akkoord Mark 27-10). Zelfde bron
(samengesteld model + e-dienstmodel + referentielijst-items) en dezelfde
artefactvorm als het objecttype; de payload is de export van Open Formulieren
als JSON-object {bestandsnaam: inhoud} (`forms.json`, `formDefinitions.json`,
`formSteps.json`, `formLogic.json`, `formVariables.json`, `_meta.json`), het
formaat dat de uitrol-adapter van FUNDAMENT importeert.

| Deel | Bestand |
|---|---|
| Lezer (stappen + veldfeiten via `v3Graaf`) | `transformatie/formulierGraaf.js` |
| Regelset "canoniek-naar-formulier" 0.1.0 | `diagramprofielen/canoniek-uml/formulierRegels.js` |
| Schrijver plan → export | `transformatie/openformsSchrijver.js` |
| Aansluiting → artefact + aansluitingscontrole | `diagramprofielen/canoniek-uml/formulierArtefact.js` |
| Tests + golden file | `formulierArtefact.test.js`, `fixtures/openforms-export-aanvraag/` |

**Wie bepaalt wat.** De e-dienst kiest de stappen, de velden en hun volgorde,
key, label en eventueel `verplicht`, `toonAls` (tonen-als op een andere key),
`toelichting` (hulptekst) en een afwijkende `component`. Het model levert de
feiten; de regelset kiest daaruit de vorm (inhoud ≠ vorm): verwijzing naar een
referentielijst → select met de items als keuzes (waarde = code, label =
omschrijving), enum → radio, JaNee → checkbox, Geheel → number, Emailadres →
email, Datum/DatumTijd → date/datetime, Telefoonnummer → phoneNumber,
LangeTekst → textarea, anders textfield. Lengte en patroon van het datatype
komen in `validate`, zodat het formulier weigert wat het objecttype weigert;
niet bij een vorm die de e-dienst zelf noemt (een bestand is geen tekst).
De **beschrijving** uit het model gaat níét mee als hulptekst: die is voor wie
het schema leest.

**Deterministisch.** De uuid's van formulier, stappen en definities zijn
afgeleid van sha256 over identifier + deel (vorm v5); de url's volgen het
patroon van de export (`http://openforms/api/v2/…`). Dezelfde invoer geeft
dezelfde payloadHash. `_meta.json` bevat alleen `of_release`, geen tijdstip.
De uuid's dienen alleen de hash: Open Formulieren maakt bij elke import een
nieuw formulier met nieuwe uuid's (de adapter van FUNDAMENT hernoemt eerst het
bestaande formulier). Proefimport 27-10 met ingevulde plaatshouders geslaagd,
ook de paden in array-items (`["partijen", 0, "partijrol"]`; Open Formulieren
geeft de index terug als tekst); of de registratie een geldig object maakt,
blijkt bij de eerste inzending.

**Aansluiting key ↔ property.** Met het objecttype-artefact erbij (`--objecttype`)
toetst de aansluiting per component, vaste waarde en inlogwaarde of de
modelknoop ook een property in het objecttype is (via beide traces). Zo niet:
`FRM-AANSLUITING` — het gegeven gaat bij de registratie verloren. Het
aanvraagformulier geeft er één (de toelichting bij de indiening zit niet in
objecttype aanvraag); het GPK-formulier geen.

**Tegen de golden file** (aanvraag-voorbeeld, uuid's gemaskeerd): alleen
`_meta` (tijdstip en commit), de keuzelijst (uit het register in plaats van met
de hand) en `maxLength`/`pattern` uit KorteTekst en Emailadres.

**Inloggen.** `inloggen: ["digid"]` in de e-dienst geeft `auth_backends:
[{backend: "digid", options: {}}]` (Open Formulieren vult `loa` aan) en
`login_required: true` op de **eerste formulierdefinitie**: in Open
Formulieren is "inloggen verplicht" van het formulier afgeleid uit de
definities (proefimport FUNDAMENT 27-10). DigiD zelf is op cg-test nog niet
ingericht.

**Registratie naar Open Object** (keuze A met FUNDAMENT, 27-10). Met het
objecttype erbij schrijft de schrijver een `objects_api`-backend (versie 2):

- per component een `variables_mapping` {variable_key: de key, target_path:
  padsegmenten}, afgeleid uit de trace van het objecttype
  (`/jsonSchema/properties/bijlagen/items/properties/documentUrl` →
  `["bijlagen", 0, "documentUrl"]`; een lijst wordt het eerste item, want het
  formulier levert één voorkomen);
- per vaste waarde (`registratie.vasteWaarden`) een gebruikersvariabele
  `vast_<pad>` in `formVariables.json` met de waarde als `initial_value`, plus
  zijn mapping;
- de waarden uit de inlog (`registratie.uitInlog` {modelpad: `"auth_bsn (DigiD)"`})
  elk met hun eigen statische variabele in de mapping (`auth_bsn`, `auth_kvk`, …).
  Het BSN van de envelop komt altijd uit `auth_bsn`. `auth_attribute_path` is één
  pad: dat van `auth_bsn`, anders de eerste waarde; het schrijft in 4.0.3 niets
  in het object (alleen eigenaarschap bij `update_existing_object`). De volgorde
  ligt vast (eerst `auth_bsn`, dan op variabele en modelpad), los van de
  sleutelvolgorde in het e-dienstmodel, zodat dezelfde e-dienst-hash hetzelfde
  formulier geeft. Bij twee inlogmiddelen (bv. DigiD en eHerkenning) krijgt wie
  met het ene inlogt in het veld van het andere een lege tekst: Open Formulieren
  kan een regel in de mapping niet overslaan. De waarschuwing `FRM-INLOG` zegt
  dat (AI-INRICHTEN 01-12, evenementenvergunning Waterstede);
- waarden die Open Formulieren zelf kent (`registratie.uitOpenFormulieren`
  {modelpad: variabele}) direct in de `variables_mapping`: voor de GPK
  registratievariabele `public_reference` → aanvraagnummer (het
  inzendingskenmerk, bv. `OF-2HD83V`) en statische variabele `now` →
  ingediendOp. Zonder die twee weigerde Open Object de eerste inzending
  (verplicht in het objecttype); besluit Mark 27-10, tot er een
  aanvraagservice is.

Wat per omgeving verschilt is een **plaatshouder**, die de uitrol-adapter
invult: `${OBJECTTYPE_URL:<identifier>}` en `${OBJECTTYPE_VERSION:<identifier>}`
uit het UitrolResultaat van de afhankelijkheid in dezelfde omgeving, en
`${OBJECTS_API_GROUP}` van de omgeving. Zo blijft het artefact omgevingsvrij.
De registratie staat ook in de trace (regels "Registratie: …"). Open Object
neemt de paden in array-items aan (`partijen[0]`, `bijlagen[0]`; getoetst door
FUNDAMENT 27-10).

**Route voor ZAC: productaanvraag** (besluit Mark 01-12, proef "zaak in ZAC" op
waterstede). Bovenstaande is de standaardroute `registratie.route:
"gzac-envelop"`: het object in ons eigen objecttype, met de envelop voor GZAC.
ZAC 5.9 leest die niet; het pakt alleen objecten van het objecttype
*Productaanvraag-Dimpact* op (bron, type, aanvraaggegevens, betrokkenen, pdf,
bijlagen). Met `registratie.route: "zac-productaanvraag"` schrijft de schrijver
daarom een Objects API-backend **versie 1** met een sjabloon (`content_json`),
naar het voorbeeld van AI-INRICHTEN (handwerk 01-12) en van ZAC's eigen
voorbeeldformulier:

- `bron` = {naam: `registratie.bronNaam` (standaard "open-formulieren"),
  kenmerk: het inzendingskenmerk}; `type` = `productaanvraag_type` =
  `registratie.productaanvraagtype` (verplicht, `FRM-ZAC-TYPE`; in ZAC het
  productaanvraagtype dat het zaaktype kiest);
- `aanvraaggegevens` per stap (slug) en per component (key), zoals
  `{% json_summary %}` groepeert; ZAC slaat de stappen plat. Zelf opgebouwd
  (`zacAanvraaggegevens`), omdat json_summary bij een bestandsveld de hele
  upload-structuur meegeeft (url, data, storage, …), en in een BPMN-zaaktype
  worden aanvraaggegevens procesvariabelen (FUNDAMENT 01-12). Per component:
  `{% as_json variables.<key> %}`; een bestand alleen zijn naam
  (`variables.<key>.0.originalName`, bij meer bestanden een lijst via een
  for-lus); datum en tijdstip met het `date`-filter (`Y-m-d`, `c`), want
  `as_json` gebruikt json.dumps zonder Django-encoder; leeg → null. Een niet
  ingevuld veld geeft `""`. Droog gerenderd op ws (OF 4.0.7, FUNDAMENT 01-12):
  `as_json` (tekst met escaping, getal, boolean, null, object), de bestandsnaam,
  de for-lus (`["a.png", "b \"x\".pdf"]`, leeg → `[]`), datum → `"2026-12-05"`,
  tijdstip → lokale tijd met offset (`"2026-12-01T11:20:36+01:00"`), en
  `as_json` op een datum geeft inderdaad een TypeError. De volledige
  registratie van een inzending blijkt bij de eerste proefinzending;
- `betrokkenen`: per waarde uit `registratie.uitInlog` een tak in een
  if/elif-keten, in dezelfde vaste volgorde als hierboven. Het laatste deel van
  het modelpad kiest de identificatie (bsn → `inpBsn`, kvkNummer → `kvkNummer`,
  vestigingsnummer → `vestigingsNummer`; anders `FRM-ZAC-INLOG`), met
  `rolOmschrijvingGeneriek` = `registratie.rol` (standaard "initiator"). Wie met
  DigiD inlogt krijgt alleen de bsn-betrokkene, wie met eHerkenning inlogt
  alleen de kvk-betrokkene: het schema weigert een lege identificatie, en
  alleen een sjabloon kan hem weglaten;
- `pdf` alleen met `registratie.rapport`, `bijlagen` alleen met
  `registratie.bijlagen` (dan ook de catalogus); geen csv.

Het objecttype bestaat al in de stack en is geen artefact van ons: geen
aansluiting, geen afhankelijkheid, en als omgevingsgegevens de plaatshouders
`${PRODUCTAANVRAAG_OBJECTTYPE}` en `${PRODUCTAANVRAAG_OBJECTTYPE_VERSION}` (in
`OMGEVING` van inrichtingsBundel.js). Vaste waarden, `bijAfronden` en
`uitOpenFormulieren` gelden alleen voor de GZAC-envelop (`FRM-ZAC-GENEGEERD`).
Een andere route is een fout (`FRM-ROUTE`). Omdat de route de payload
verandert, is de keuze deel van het e-dienstmodel en niet van de omgeving:
waterstede krijgt een eigen generatie of e-dienstversie. Nog niet in de keten
beproefd; open is of Open Formulieren 4.0.7 (waterstede, pd) versie 1 nog kent.

**Lijsten en volgorde** (derde inzending, FUNDAMENT 27-10). Open Formulieren
schrijft de mapping in volgorde met glom (`Assign`, `missing=dict`): een
indexpad als `["partijen", 0, "partijrol"]` werkt alleen in een lijst die al
bestaat, anders wordt `"0"` een sleutel en weigert Open Object het object
("is not of type 'array'"). Per lijst komt er daarom een gebruikersvariabele
`vast_<lijst>` (data_type `array`) met één item als **aanzet**: de vaste
waarden van dat item plus lege objecten op de tussenliggende paden
(`vast_partijen = [{partijrol: "aanvrager", partij: {}}]`). De mapping begint
met de vaste waarden (aanzetten eerst), dan het BSN, dan de componenten en de
variabelen van Open Formulieren; zo overschrijft de pasfoto de url in het
aanzet-item. Een lijst in een lijst krijgt geen aanzet (`FRM-LIJST`). Eerste
geslaagde object: OF-BKZPCT (FUNDAMENT, hotfix in deze vorm).

**Getallen.** Een geheel getal in het model (`integer`) wordt een getalveld met
`decimalLimit: 0`, zodat het formulier geen 50,5 aanneemt dat het schema
weigert (regelset 0.2.0).

**Bestanden naar de Documenten API.** Zonder catalogus en informatieobjecttype
in de registratie-opties registreert Open Formulieren een bestand niet en zet
het `""` in `bijlagen[0].documentUrl`; Open Object weigert dat (geen uri;
tweede inzending, FUNDAMENT 27-10). De e-dienst noemt het informatieobjecttype
(`registratie.bijlagen.informatieobjecttype`, de omschrijving, hier
`Bijlage`) → `iot_attachment` (snake_case zoals alle opties in het exportformaat; de import negeert `iotAttachment`); de catalogus verschilt per omgeving en is een
plaatshouder: `catalogue: {domain: "${CATALOGUS_DOMEIN}", rsin:
"${CATALOGUS_RSIN}"}`. Open: of de url van het enkelvoudig informatieobject
inderdaad in `documentUrl` landt (volgende inzending). Gezien bij OF-BKZPCT: `documentUrl` is de url van het
enkelvoudig informatieobject in Open Zaak; de `titel` van dat document is de
formuliernaam, dus de naam van de bijlage komt uit de vaste waarde.

**Bij afronden** (`registratie.bijAfronden` {modelpad: statische variabele}).
`now` direct in de mapping is het registratiemoment: bij een herkansing schuift
`ingediendOp` op. Open Formulieren 4.0.3 kent geen variabele voor het
inzendtijdstip (registration_variables: public_reference, pdf_url, …;
statisch: now, today, …). Daarom (besluit Mark 27-10, weg c): een eigen
variabele `afronden_<veld>` (datetime) die een logica-regel vult met
`{"var": "now"}`, en die gaat naar het objecttype. 4.0.3 heeft geen
`trigger_from_step`: Open Formulieren bepaalt de stap uit de variabelen in de
trigger. De schrijver hangt de regel daarom aan het (verplichte) component van
de laatste stap, `{"!!": [{"var": "pasfoto"}]}`; een letterlijke `true` als
trigger geeft een 500. Het moment is de laatste evaluatie bij het afronden,
vlak vóór het indienen; minuutprecisie. Doel later (weg b): de ontvanger van
de inzending zet `ingediendOp` uit `completed_on`.

Valkuil bij de import: een geïmporteerde logica-regel heeft in 4.0.3 geen
stapkoppeling (`form_steps` leeg) en draait dan nooit. De uitrol-adapter van
FUNDAMENT slaat de regels na de import opnieuw op (`PUT …/logic-rules`),
waarna Open Formulieren de stap bepaalt; het artefact blijft zoals het is.

**Stand v1 (27-10).** Vijf echte inzendingen op cg-test; de laatste twee
(OF-7ETATE, OF-TY9VTY) in één keer geregistreerd uit het register, zonder
hotfix: soort passagier en instelling met leeg kenteken, BSN uit de inlog in
`partijen[0]`, pasfoto als enkelvoudig informatieobject in Open Zaak
(verkleind, alleen jpeg/png), `ingediendOp` uit de logica-regel.

**Open punten na de eerste inzendingen.** Een optioneel veld met patroon, formaat of
enum dat verborgen of leeg blijft (kenteken bij soort ≠ bestuurder) gaat als
`""` mee, en Open Object weigerde dat tegen het patroon. Opgelost in de
objecttype-regelset 0.3.0 (besluit Mark 27-10: "optionele velden zijn
optioneel"): een string die niet verplicht is en eisen heeft (format,
pattern, minLength, enum) krijgt `anyOf: [{const: ""}, {…eisen…}]`; de eisen
blijven zichtbaar, `maxLength` blijft buiten de `anyOf` (daar voldoet "" al
aan). Verplichte velden blijven streng. De schrijver
(`jsonSchemaSchrijver.js`, `data.leegToegestaan`) doet de omzetting, de
regelset zet het beleid. Nieuwe objecttypeversie in Open Object voor aanvraag
en gehandicaptenparkeerkaartaanvraag.

**Uploadveld.** Een `file`-component met alleen de basisgegevens laat de SDK
vastlopen ("Oeps! Er ging helaas iets fout"). De schrijver (0.2.0) zet daarom
de volledige standaarddefinitie van de formulierbouwer
(`@open-formulieren/formio-builder`, `registry/file/edit.tsx`): o.a.
`fileMaxSize: "10MB"`, `filePattern: "*"`, `useConfigFiletypes`,
`isSensitiveData`, `of.image.resize`. Geen `storage`/`url`: die vult Open
Formulieren zelf in. Per veld kan de e-dienst `bestand` opgeven: `typen`
(mime-typen; dan een eigen lijst in plaats van die uit de configuratie) en
`verkleinTot {breedte, hoogte}` (verkleinen bij upload). Dat laatste is nodig
voor foto's: de Documenten API van Open Zaak 1.31 weigert een request-body
boven 2,5 MB (`RequestDataTooBig`), en het bestand gaat base64 in de body.

Elk bestandsveld krijgt een `registration`-blok (tab Registratie in de
formulierbouwer) met als `titel` het label van het veld. Zonder dat blok noemt
Open Formulieren elk document naar het formulier, zodat het rapport en de
pasfoto in Open Zaak en GZAC hetzelfde heten (GZAC-WIDGET 08-11). `bestand.registratie`
kan `titel` en `informatieobjecttype` (de waarde die Open Formulieren daar
verwacht) zelf geven; lege velden laten de standaard van het formulier staan.

**Nog niet:** formulierlogica anders dan tonen-als, machtigen en eHerkenning.

### 11.7 Zaaktype: aanvraagtype + e-dienst → Catalogi API (2026-10-27)

Op verzoek van FUNDAMENT (Mark akkoord 27-10) het derde artefact van de GPK:
soort `zaaktype`, formaat `catalogi-api-json`, identifier = de
zaaktype-identificatie (`GPK`). De payload heeft de vorm van
`catalogi/<naam>.json` in de Fundament-repo, die de adapter
`scripts/openzaak-catalogus.ps1` via de Catalogi API aanmaakt en publiceert:
`{catalogus, informatieobjecttypen, zaaktype}`. Selectielijst-verwijzingen zijn
namen (procestype `{jaar, nummer}`, resultaat als klasse `11.1.1`); de adapter
zoekt de url's op.

**Weinig model, veel e-dienst.** Het canonieke model kent de inhoud van een
zaaktype niet: statustypen, roltypen, resultaattypen, selectielijst en termijnen
zijn procesinrichting. Die staan letterlijk in de e-dienst. De regelset
`canoniek-naar-zaaktype` 0.1.0 (`zaaktypeRegels.js`) leidt alleen af wat model
en register al weten:

| Doel | Bron | Wanneer |
|---|---|---|
| `zaaktype.identificatie` | aanvraagtype (M0) `zaaktypeIdentificatie` | altijd; een afwijking in de e-dienst of in de identifier is een fout |
| `zaaktype.onderwerp` | aanvraagtype (M0) `omschrijving` | als de e-dienst het niet zet |
| `zaaktype.omschrijving` | naam van de e-dienst | als de e-dienst het niet zet |
| `statustypevolgnummer`, `volgnummer` | volgorde in de e-dienst | als het er niet staat |

Het aanvraagtype komt uit het register (`--referentielijst
Aanvraagtype=<items.json>`), anders uit `referentielijsten.Aanvraagtype.nieuwItem`
van de e-dienst (melding `ZTT-NIEUW-ITEM`).

**Toetsen** (`zaaktypeArtefact.js`): de bijlage die een formulier van de e-dienst
vastlegt (`registratie.bijlagen.informatieobjecttype`) is een
informatieobjecttype van het zaaktype (`ZTT-BIJLAGE`), elk informatieobjecttype
van het zaaktype staat in de catalogus (`ZTT-IOT`), er is een roltype
`initiator` (`ZTT-INITIATOR`), elk resultaattype heeft een selectielijstklasse
en er is een procestype (`ZTT-SELECTIELIJST`), en het aanvraagtype dat een
formulier als vaste waarde zet is dat van het zaaktype (`ZTT-AANVRAAGTYPE`).

**Afhankelijkheid.** Het formulier hangt nu ook af van het zaaktype (bijlagen
met een informatieobjecttype uit zijn catalogus; `${CATALOGUS_DOMEIN}` en
`${CATALOGUS_RSIN}` vult de uitrol uit het zaaktype in). Dat verandert de
afhankelijkheden van het formulier-artefact, niet zijn payload.

**Keuzes voor de GPK** (voorzet, `fixtures/cg-test/gpk-edienst.json`): dezelfde
testcatalogus en informatieobjecttypen als zaaktype AANVRAAG; statustypen
Ontvangen / In behandeling / Afgehandeld; roltypen Aanvrager (initiator) /
Behandelaar; resultaattypen Verleend / Geweigerd / Ingetrokken (11.1.1, 11.2,
11.3); referentieproces "Aanvraag oppakken"; doorlooptijd P56D, servicenorm
P42D (het model kent geen termijnen). Vertrouwelijkheid `vertrouwelijk`
(voorstel: gegevens over de beperking; het objecttype is `confidential`).

### 11.8 Verzoek-envelop voor GZAC (objecttype 0.4.0, 2026-10-27)

Besluit Mark 27-10: de Verzoek-plugin van GZAC pakt het GPK-object op en maakt
de zaak ("we willen in dit gebied nu niet zelf bouwen"). Die plugin
(VerzoekPluginEventListener) verwacht het productaanvraag-formaat. Het canonieke
model verandert niet, alleen de projectie: `projectie.envelop: {soort:
"verzoek", type: "gehandicaptenparkeerkaart"}` in de e-dienst.

**Objecttype.** De vorm van een envelop is doelformaat en staat in de regelset
(`objecttypeRegels.js`, `enveloppen.verzoek`, versie 0.4.0). Het schema van 0.3.0
wordt ongewijzigd de property `data` (inclusief de `anyOf` voor optionele
velden). Erbij komen:

| Veld | Schema | Betekenis voor GZAC |
|---|---|---|
| `type` | string, `const` = het aanvraagtype | kiest de verzoekconfiguratie (hoofdletterongevoelig) |
| `bsn` | string | initiator van de zaak |
| `attachments` | array van string (uri) | documenten, gekoppeld aan de zaak |
| `pdf_url` | string (uri) | het inzendingsrapport |

Verplicht zijn `["type", "data"]`; er is geen `additionalProperties`-beperking
bovenin. De trace schuift mee (`/jsonSchema/properties/data/…`), en elk envelopveld
krijgt een spoor `envelop:<veld>`. Zonder `projectie.envelop` blijft het
schema zoals in 0.3.0 (objecttype aanvraag).

**Formulier.** De aansluiting leest de envelop uit de trace van het objecttype,
dus niet uit de e-dienst. Alle koppelingen beginnen met `data`, maar de
variabelenamen blijven gelijk (`vast_partijen`, `vast_status`). De envelopvelden
komen achteraan in `variables_mapping`:
- `type` wordt de gebruikersvariabele `verzoek_type` (de `const` uit het schema);
- `bsn` komt uit `auth_bsn`, en die blijft daarnaast naar
  `data.partijen[0].partij.bsn` gaan;
- `attachments` komt uit de registratievariabele `attachment_urls`;
- `pdf_url` komt uit de registratievariabele `pdf_url`.

`pdf_url` vult Open Formulieren alleen als het rapport een informatieobjecttype
heeft. Daarom zet de e-dienst `registratie.rapport.informatieobjecttype:
"Aanvraagformulier"`, en dat wordt de exportoptie `iot_submission_report`.
Ontbreekt die, dan valt `pdf_url` weg met melding `FRM-ENVELOP`. Het zaaktype
toetst dat ook dit informatieobjecttype bij het zaaktype hoort (`ZTT-BIJLAGE`).

### 11.9 GZAC-dossierbundel: documentdefinitie, form.io-formulieren, tabbladen (2026-10-30)

Opdracht Mark 30-10 (via FUNDAMENT): de GPK-specifieke bestanden van de
GZAC-dossierbundel komen uit een transformatie, niet uit handwerk ("Ik wil zo min
mogelijk, liefst geen, handwerk. Dit is de proef die we hier doen."). Een
handgemaakt bestand mag even als proef dienen, maar moet daarna vervangen worden
door een gegenereerd bestand.

Er is één artefact per bestand (regelset `canoniek-naar-gzac-dossier` 0.4.0,
`dossierRegels.js`; aansluiting `dossierArtefact.js`; schrijver
`gzac-dossier-schrijver@0.1.0`). De payload is de inhoud van het bestand.
FUNDAMENT leidt het pad in de bundel af uit soort + identifier:

| Soort | Formaat | Bestand in de bundel | GPK |
|---|---|---|---|
| `dossierdefinitie` | `gzac-case-definition-json` | `case/definition/<id>.case-definition.json` | `gehandicaptenparkeerkaart` |
| `dossierschema` | `json-schema` | `document/definition/<id>.schema.document-definition.json` | `gehandicaptenparkeerkaart` |
| `dossierformulier` | `formio-json` | `form/<id>.form.json` | `gehandicaptenparkeerkaart.summary`, `aanvraag-beoordelen` |
| `dossiertabbladen` | `gzac-case-tab-json` | `case/tab/<id>.case-tab.json` | `gehandicaptenparkeerkaart` |
| `dossierzaaktypelink` | `gzac-zaak-type-link-json` | `zgw/zaak-type-link/<id>.zaak-type-link.json` | `gehandicaptenparkeerkaart` |
| `dossierprocessen` | `gzac-process-document-link-json` | `process-document-link/<id>.process-document-link.json` | `gehandicaptenparkeerkaart` |
| `dossierdocumentkolommen` | `gzac-zgw-document-list-column-json` | `zgw/document-list-column/<id>.zgw-document-list-column.json` | `gehandicaptenparkeerkaart` |
| `dossierstatussen` | `gzac-internal-case-status-json` | `case/internal-status/<id>.internal-case-status.json` | `gehandicaptenparkeerkaart` |
| `dossierwidgettabbladen` (08-11) | `gzac-case-widget-tab-json` | `case/widget-tab/<id>.case-widget-tab.json` | `gehandicaptenparkeerkaart` |
| `dossierlijstkolommen` (08-11) | `gzac-case-list-json` | `case/list/<id>.case-list.json` | `gehandicaptenparkeerkaart` |

Op het formulier na dragen de dossierdelen de key van het dossier als
identifier; de soort onderscheidt ze. Daarom kan een afhankelijkheid in de
e-dienst `soort` en `afhankelijkVanSoort` noemen, en neemt de runner `--soort`.
De proceskoppeling (`process-link`) hoort ook in de bundel, maar komt uit het
BPMN-model: §11.13.

**Definitie, processen, documentkolommen (regelset 0.3.0, 2026-11-05).** Drie
bestanden die handwerk in de Fundament-repo waren en geen modelkennis missen
(Mark 05-11):

- **Dossierdefinitie**: de wortel van de bundel. Sleutel (`identifier`), naam
  (`dossiernaam`), versie (`versie`) en beschrijving uit de e-dienst. De versie
  is een inrichtingskeuze en staat letterlijk in de payload: een andere versie
  maakt in GZAC een nieuwe dossierversie, dus ophogen is een bewuste stap
  samen met de uitrol; FUNDAMENT leidt de map van de bundel eruit af. Of een
  dossier een behandelaar kan hebben en of taken vanzelf toegewezen worden,
  komt uit de regelset (`behandelaar` en `takenAutomatischToewijzen` in de
  e-dienst wijken af). Toets `DOS-VERSIE`. GZAC voegt zelf velden toe
  (`createdBy`, `final`, …); die leveren we niet.
- **Dossierprocessen**: één regel per bpmn-artefact van de e-dienst, in de
  volgorde van de e-dienst (een lijst `processen` in de e-dienst vervangt dat;
  toets `DOS-PROCES`). Een proces maakt het dossier niet aan en een
  behandelaar start het niet met de hand (regelset).
- **Dossierdocumentkolommen**: de vijf standaardkolommen uit de regelset,
  nieuwste document bovenaan; een lijst `kolommen` in de e-dienst vervangt ze.

Het dossierschema hangt af van de dossierdefinitie; de processen hangen af van
het dossierschema en van hun bpmn-artefacten, de kolommen van het
dossierschema (afspraak FUNDAMENT 05-11). De bpmn-artefacten en de beslistabel
van het dossier hangen ook af van de dossierdefinitie, zodat de wortel van de
bundel in de uitrolvolgorde vooraan staat.

**Dossierstatussen (regelset 0.4.0, 2026-11-05).** De status van het dossier is
de status van de aanvraag (besluit Mark 05-11): er is één statuslijst, in het
canonieke model (`AanvraagStatus`: ingediend, inBehandeling, nietInBehandeling,
afgehandeld). De interne status van GZAC was handwerk met een eigen sleutel
(`niet-opgepakt`); nu:

- De e-dienst noemt bij het artefact de statuslijst (`statuslijst`, de naam van
  de enum in het model).
- Een servicetaak in het BPMN-model zet een **waarde uit die lijst**
  (`dossierstatus: nietInBehandeling`). Dossierstatus wordt elke waarde die een
  taak in een proces van de e-dienst zet (`gezetteStatussen`); een lijst
  `waarden` in de e-dienst vervangt dat.
- De sleutel in GZAC is de waarde met koppeltekens (`niet-in-behandeling`,
  `transformatie/sleutel.js`). De BPMN-schrijver gebruikt dezelfde functie voor
  `setInternalStatus` (`{dossierstatus|kebab}` in de regelset `bpmn-naar-gzac`),
  zodat taak en statuslijst altijd dezelfde sleutel hebben.
- De titel komt uit de naam van de waarde ("Niet in behandeling"); kleur en
  zichtbaarheid in de dossierlijst zijn vormgeving: standaard uit de regelset
  (grijs, zichtbaar), per waarde te wijzigen in de e-dienst (`statussen`).
  `retentionPeriodInDays` en `label` leveren we mee zoals GZAC ze zelf invult.
- Toetsen: `DOS-STATUSLIJST` (geen of een onbekende lijst), `DOS-STATUS` (een
  taak zet een waarde die niet in de lijst staat; waarschuwing als een
  BPMN-model niet is meegegeven).
- Afhankelijkheden: de statussen van het dossierschema; het proces dat een
  status zet van de statussen.

Open: de statussen van de zaak (ZGW-statustypen) staan nog los in het zaaktype
van de e-dienst (Mark 05-11: nu niet).

**Zaaktypekoppeling (regelset 0.2.0, 2026-11-05).** De koppeling van het dossier
aan zijn zaaktype was handwerk in de Fundament-repo en is nu een artefact
(besluit Mark 05-11). De e-dienst zegt welk zaaktype (`zaaktype`) en of het
dossier bij aanmaken meteen een zaak krijgt (`zaakBijDossier`; bij de GPK
`false`, want het oppakproces maakt de zaak na de ontvankelijkheidstoets,
§11.12). Wat de omgeving bepaalt, gaat als plaatshouder mee en vult de uitrol
in:

| Veld | Waarde | Herkomst |
|---|---|---|
| `zaakTypeUrl` | `${ZAAKTYPE_URL:GPK}` | zaaktype uit de e-dienst; url uit de omgeving |
| `zakenApiPluginConfigurationId` | `${PLUGINCONFIG_ID:zakenapi}` | omgeving (`zakenapi` = pluginDefinitionKey van GZAC) |
| `createWithDossier` | `false` | e-dienst (`zaakBijDossier`) |
| `rsin` | `${ORGANISATIE_RSIN}` | omgeving |

Toets `DOS-ZAAKTYPE`: fout als de koppeling geen zaaktype noemt, waarschuwing
als dat zaaktype geen artefact van de e-dienst is.

**Plaatshouders en volgorde (afspraak FUNDAMENT 05-11).** Na een reset van het
cluster mislukte de eerste uitrol op de lege omgeving: de zaak-type-link ging
mee met de eerste bundelstap, toen het zaaktype nog niet bestond. Algemeen
geldt: een artefact dat naar een type in de omgeving verwijst, hangt af van het
artefact dat dat type aanmaakt. De zaaktypekoppeling hangt daarom af van het
zaaktype en van het dossierschema; de tabbladen alleen van het dossierschema.
De bundel toetst de plaatshouders in elke payload (`toetsPlaatshouders` in
`transformatie/inrichtingsBundel.js`):

| Plaatshouder | Betekenis | Afhankelijkheid |
|---|---|---|
| `${OBJECTTYPE_URL:<id>}`, `${OBJECTTYPE_VERSION:<id>}`, `${OBJECTTYPE_ID:<id>}` | het objecttype in de omgeving | objecttype-artefact `<id>` |
| `${ZAAKTYPE_URL:<id>}`, `${ROLTYPE_URL:<id>:<omschrijvingGeneriek>}`, `${STATUSTYPE_URL:<id>:<volgnummer>}` | het zaaktype, een roltype of statustype ervan | zaaktype-artefact `<id>` |
| `${PLUGINCONFIG_ID:<pluginDefinitionKey>}` | de pluginconfiguratie in GZAC | geen (omgeving) |
| `${OBJECTS_API_GROUP}`, `${CATALOGUS_DOMEIN}`, `${CATALOGUS_RSIN}`, `${ORGANISATIE_RSIN}` | omgevingsgegevens | geen |

`ART-PLAATSHOUDER` (waarschuwing): een verwijzing naar een type zonder de
afhankelijkheid. `ART-GEHEIM` (waarschuwing): een andere kale `${NAAM}`; die
leest de uitrol als sleutel uit een Secret, en een geheim hoort niet in een
artefact.

**Elke afhankelijkheid noemt de soort (FUNDAMENT 05-11).** Een identifier is
niet uniek over soorten: een proces en zijn proceskoppeling dragen dezelfde,
en de delen van een dossier ook. Het register gokt niet en weigert een
afhankelijkheid zonder soort als dubbelzinnig. In de e-dienst noemt daarom
elke regel de soort aan beide kanten (`soort` en `afhankelijkVanSoort`), en
die gaat mee in het artefact. Alle aansluitingen lezen hun afhankelijkheden
via `transformatie/afhankelijkheden.js`; de bundel meldt `ART-AFHANKELIJKHEID`
(waarschuwing) bij een afhankelijkheid zonder soort.

**Bron.** De dossierinhoud is het schema van het **objecttype-artefact**, zonder
de verzoek-envelop: de Verzoek-plugin kopieert `data` naar het dossier. De
traceregels van het objecttype geven per veld de modelknoop. Zo leest de
aansluiting het model niet opnieuw en blijft er één projectie. Daarbij komen de
**behandelvelden** uit de e-dienst (bij het dossierschema, bv. `beoordeling`
met een enum en `beoordelingToelichting`). Het canonieke model kent nog geen
beoordeling of besluit; komt dat er, dan horen de behandelvelden daaruit te
komen.

**Documentdefinitie.** Draft-07 (Valtimo), `$id` = `<id>.schema`. De properties
zijn die van het objecttype plus de behandelvelden, met de beschrijvingen en
beperkingen uit het model (enum, patroon, lengte, `required`). Formats die
draft-07 niet kent (`bsn`, `kenteken`, `int32`, …) vallen weg (melding
`DOS-FORMAT`, info); het patroon ernaast blijft de controle. Bovenaan is het
schema open, zonder `additionalProperties: false`: de inhoud groeit in GZAC
(behandelvelden, wat een taakformulier meestuurt). Dieper in het schema blijven
de beperkingen van het model staan.

**Formulieren.** De e-dienst zegt welke velden in welke volgorde in welk paneel
staan (`panelen[].velden`, `kolommen`, `alleenLezen`). Een paneel `{uit:
<formulier>}` neemt de panelen van een ander dossierformulier over; zo herhaalt
het taakformulier de samenvatting. Het componenttype volgt uit het schema
(eerste regel die past):

| Veld | Component |
|---|---|
| behandelveld met enum | `radio` (labels uit `opties`) |
| boolean | `checkbox` |
| integer / number | `number` |
| string zonder lengte, enum, format of patroon | `textarea` |
| de rest (ook enum en tijdstip, alleen-lezen) | `textfield` |

Alleen-lezen panelen (standaard) zetten `disabled` en geen validatie, met
rij voor rij twee kolommen. Invoerpanelen krijgen `validate.required` bij
`verplicht`. `verzenden` geeft een submit-knop; zonder die knop doet GZAC niets
met het taakformulier. Het model kent geen labels: zonder label uit de
e-dienst maakt de regelset er een uit de veldnaam (`ingediendOp` → "Ingediend
op").

**Velden in een object en lijsten (08-11, regelset 0.5.0).** Mark wilde dat de
behandelaar ook het aanvraagtype, de partijen en de bijlagen ziet. Twee
uitbreidingen:
- Een pad met een punt kiest een veld in een object:
  `{"key": "aanvraagtype.omschrijving", "label": "Aanvraagtype"}`. In het
  formulier wordt dat een `container` per stap (`aanvraagtype` → `omschrijving`),
  zodat de data genest blijft zoals in het dossierschema. Een object zelf als
  veld geeft `DOS-VELD` met een voorbeeld van een veld daarin.
- Een lijst van objecten wordt een `datagrid`, alleen-lezen zonder rijen
  toevoegen of weghalen. `kolommen` kiest de velden van het item, ook met een
  punt (`partij.bsn`, als container met het kolomlabel); zonder keuze de
  enkelvoudige velden van het item.

De GPK-samenvatting heeft zo drie panelen: Aanvraag (met het aanvraagtype),
Partijen (rol, BSN) en Bijlagen (naam). Het taakformulier aanvraag-beoordelen
neemt ze over. De `documentUrl` staat er niet in: die wijst naar de
Documenten-API, en de browser van de behandelaar heeft daar geen token voor
(proef INRICHTEN_VIZ op cg-test, 08-11).

**Tabbladen met widgets (08-11, regelset 0.5.0).** Een eigen tabblad
"Aanvraag" in GZAC 13: soort `dossierwidgettabbladen`, één bestand per dossier
(`case/widget-tab/<id>.case-widget-tab.json`) met per tabblad
`{caseDefinitionKey, caseDefinitionVersionTag, key, widgets, widgetLayout}`. De
vorm komt uit de export van een met de hand ingericht proeftabblad op cg-test
(`gzac-handwerk/gehandicaptenparkeerkaart.case-widget-tab.json`). De e-dienst
noemt per tabblad de widgets:
- `fields`: `velden` over `kolommen` kolommen, kolom voor kolom gevuld, met
  waarde `doc:/pad` (een veld in een object: `doc:/aanvraagtype/omschrijving`);
- `collection`: een lijst van objecten (`veld`), met `titelVeld` als kop van elk
  item en `velden` eronder, relatief (`partij/bsn`).
- `custom`: een eigen widget in de GZAC-frontend, met `component` (componentKey)
  en `waarden` (componentValue, letterlijk als inputs; een waarde met `/` vooraan
  wordt getoetst als pad in de dossierinhoud). Voor de pasfoto bouwde GZAC-WIDGET
  (08-11) het component `documentAfbeeldingen` met `{bijlagen: "/bijlagen", naam:
  "pasfoto", bron: "bijlagen"}`, in een eigen frontend-image
  (markwestbroek/gzac-frontend, 13.50.0-omnium.4 of later). GZAC 13 geeft de dossierinhoud
  niet aan de frontend (`valtimo.includeDocumentContentInResponse=false`); het widget
  leest daarom de gegevens van een collection-widget op hetzelfde tabblad, die de
  backend oplost en op rechten toetst. `bron` noemt die widget; de regelset toetst
  dat het een collection op hetzelfde tabblad is (DOS-WIDGET). Die collection heeft
  `titelVeld: "naam"` (het widget vergelijkt `naam` hoofdletterongevoelig met de titel)
  en het veld `documentUrl`, als tekst: `link` toont GZAC 13.50 in een collection als
  ruwe HTML, en het widget leest toch de kale URL. Zonder `bron` valt het widget terug op de
  bestandsnaam. De GPK-e-dienst krijgt het widget pas als dat image is uitgerold.

Een veld in `fields` of `collection` mag zelf een weergave kiezen (`weergave`,
uit `widgets.toegestaan` van de regelset, 0.6.0); anders geldt de regel hieronder.

Het weergavetype komt uit het schema: boolean, number, date (format date),
datetime (format date-time), anders text. Een enum blijft text (het type enum
vraagt labels; niet getest), en een documentUrl wordt geen link. De versie is
die van de dossierdefinitie (`DOS-VERSIE` zonder). De tabbladen van het dossier
krijgen het tabblad erbij, type `widgets`, na de samenvatting (`na`). Toetsen:
`DOS-VELD` (veld onbekend of niet enkelvoudig, geen lijst bij een collection),
`DOS-WIDGET` (soort die de regelset niet kent).

**Dossierlijst** (`dossierlijstkolommen`, regelset 0.7.0, op verzoek van Mark en
FUNDAMENT 08-11): de kolommen van de lijst met dossiers in GZAC 13
(`case/list/<id>.case-list.json`, de vorm van Valtimo's CaseListExporter:
`{key, title, path, displayType {type, displayTypeParameters}, sortable,
defaultSort, order}`). Bestaat de lijst, dan vervangt hij de standaardkolommen
helemaal, dus de e-dienst noemt ook behandelaar, status en aanmaakdatum. Per kolom
óf `veld` (dossierinhoud, `doc:<veld>`, alleen een veld bovenaan; weergave uit het
schema: boolean, date bij format date/date-time, anders text) óf `dossier` (een
gegeven van GZAC: `createdOn`, `modifiedOn`, `createdBy`, `assigneeFullName`,
`internalStatus` als tags; `case:<naam>`). `sorteerbaar`, `sortering` (ASC/DESC,
hooguit één). Toetsen: `DOS-VELD` (geen enkelvoudig veld bovenaan), `DOS-LIJST`
(geen kolommen, onbekend dossiergegeven, sortering). Genest (`aanvraagtype/omschrijving`)
en de BSN uit de partijen nog niet: of GZAC 13.50 een pad na `doc:` kent, is niet getest.

De pasfoto als afbeelding kan niet met het image-widget van GZAC: dat leest
alleen bestanden uit de eigen tijdelijke opslag van Valtimo, niet uit de
Documenten-API (proef 08-11). Het download-endpoint van GZAC
(`/api/v1/documenten-api/{plugin}/files/{document}/download`) werkt wel met het
token van de gebruiker; een eigen widget (Angular, eigen frontend-image) of de
Documenten API Preview-plugin zijn de routes. Dat is een besluit voor Mark en
FUNDAMENT.

**Tabbladen.** Generiek: de vijf standaardtabbladen (samenvatting, documenten,
voortgang, historie, notities) staan in de regelset; een lijst `tabbladen` in de
e-dienst vervangt ze.

**Toetsen.** `DOS-VELD`: een veld in een paneel staat niet in de dossierinhoud.
`DOS-BEHANDELVELD`: een behandelveld bestaat al in het objecttype.
`DOS-OBJECTTYPE`: geen objecttype-artefact, of een ander dan de e-dienst noemt.
`DOS-PANEEL`: `uit` noemt geen dossierformulier.

**Harde test.** In de test zijn de handgemaakte bestanden uit de Fundament-repo
de referentie (`fixtures/cg-test/gzac-handwerk`). De uitkomst:
- samenvatting en taakformulier zijn gelijk op de labels na, met de velden
  van het handwerk (zonder de panelen Partijen en Bijlagen van 08-11);
- de tabbladen zijn gelijk zonder het tabblad met widgets; dat tabblad heeft
  per widget dezelfde sleutels als het proeftabblad;
- de tabbladen zijn gelijk;
- de documentdefinitie heeft dezelfde properties en typen, maar is strenger
  (beperkingen en beschrijvingen uit het model).

Niet modelgebonden en dus nog sjabloon of inrichting bij FUNDAMENT:
case-definition, process-document-link, process-link (plugin-acties),
zaak-type-link en document-list-column.

### 11.10 Exportstap in de Studio: alle artefacten van een e-dienst (2026-10-30)

Stap (a) en (b) van het voorstel aan FUNDAMENT (go Mark 30-10): de aansturing
van de CLI (`scripts/maak_inrichtingsartefact.mjs`) als export in het
transformatiepaneel, **Exporteren → Inrichtingsartefacten (e-dienst → register
op Fundament)**. Dezelfde modules, dus dezelfde payloadHash als de CLI.

| Deel | Bestand |
|---|---|
| Bundel: alle artefacten van een e-dienst, objecttype eerst, per artefact een eigen fout | `transformatie/inrichtingsBundel.js` |
| Lezen uit het register + vergelijken (nieuw / gewijzigd / ongewijzigd) | `transformatie/inrichtingsRegister.js` |
| De stap zonder Studio: referentielijsten, bundel, register, zip-inhoud + `OVERZICHT.md` | `transformatie/inrichtingsExport.js` |
| Studio-kant: map → V3, opties, download | `studio/activities/inrichtingsExport.js` |
| Datatypen in de frontend (kopie van `testdata/gegevenstypen.json`, test bewaakt gelijkheid) | `transformatie/gegevenstypen.snapshot.json` |
| Tests | `inrichtingsBundel/Register/Export.test.js`, e2e `37-studio-inrichtingsartefacten` |

**Invoer.**

- **Model:** het canonieke model in de bron-map (`diagram05`, via `exporteerV3`),
  of een gekozen V3-bestand; het bestand wint.
- **E-dienstmodel:** een JSON-bestand (verplicht). Een modeltaal voor de e-dienst
  is stap (c).
- **Referentielijsten:** per lijst in de e-dienst, in deze volgorde:
  1. een gekozen bestand waarvan de naam de lijstnaam bevat
     (`aanvraag-aanvraagtypen.json` → `Aanvraagtype`);
  2. het register (bron `register: /full/…`, laatste stand);
  3. de `eersteVulling` in de e-dienst.

  Per lijst zegt een melding (`INR-REFLIJST`) waar de items vandaan kwamen.
- **BPMN-modellen:** voor bpmn-artefacten (§11.11) het BPMN-model als JSON-bestand;
  de bestandsnaam is `bron.model` van het artefact. Ontbreekt het, dan faalt
  alleen dat artefact.
- **Peiltijdstip:** leeg = nu (RFC 3339, op de seconde).

**Uitvoer.** Een zip `inrichting-<e-dienst>-<versie>.zip` met per artefact
`<identifier>.artefact.json` (bij de dossiersoorten `<identifier>.<soort>.artefact.json`,
zoals de CLI) en een `OVERZICHT.md`. FUNDAMENT registreert de bestanden met
`omnium-registreer-artefact.ps1` (per bestand, of met `-Map` in
afhankelijkheidsvolgorde). Het paneel toont per artefact soort, identifier, hash
en de stand in het register.

**Vergelijken met het register (b, lezen).** Met "vergelijk met het
inrichting-register" leest de stap `full/artefacten`, `full/artefactsoorten`,
`full/ediensten` en `full/edienstversies` (`?size=500`, met `has_more`). Elke
relatie in /full is een lijst voorkomens met versies. De geldende stand is het
laatste voorkomen zonder afvoer of einde, en daarin de hoogste versie. Soort is
een id; de code komt uit de artefactsoorten. De match gaat op e-dienstnaam +
versienummer, soort en identifier:

| Stand | Betekenis |
|---|---|
| `ongewijzigd` | zelfde payloadHash |
| `gewijzigd` | andere payloadHash |
| `nieuw` | nog niet in het register |

Is het register niet te lezen, dan komt de zip er toch, met een waarschuwing
`INR-REGISTER`.

**Toegang.** De leesroutes vereisen een sessie (zonder: 401). De stap stuurt
een token als `Authorization: Bearer`; zonder token stuurt hij de sessiecookie
mee. CORS staat (30-10) open voor `http://localhost:5176`, niet voor de
app-host. Schrijven (registreren) vanuit de browser kan nog niet: daarvoor zijn
een service-account en CORS voor de app-origin nodig, en dat ligt bij BACKEND.
Tot dan registreert FUNDAMENT met de zip, of draait een server-runner (§11.17).

**Model uit de map (beperking opgelost 30-10, BACKLOG §39).** Sinds 30-10
bewaart de omzetting `verplicht`, `uniek`, `type` en `format`. Model uit de map
en V3-bestand geven nu dezelfde payloads. De waarschuwing `INR-MODEL-UIT-MAP`
is weg, en de e2e-test "zelfde payloads als uit het bestand" draait en bewaakt
dit. Wat er tot dan misging: de omzetting V3 ↔ canoniek profiel
(`store/adapters.js`, `convertV3Veld`/`veldNaarV3`) kent de nieuwere
veldsleutels `verplicht`, `uniek` en `type` niet. Ze leidt verplicht af uit
`goType` zonder `*`, en schrijft alleen `goType` terug. Uit de map vallen
daardoor `required` en de codes van referentielijsten weg: twee van de zeven
GPK-artefacten kregen een andere hash.

### 11.11 BPMN: model → uitvoerbare BPMN voor GZAC, en de rondgang (2026-10-30)

Opdracht Mark via FUNDAMENT (30-10): de processen van de dossierbundel komen
uit een BPMN-model in Omnium in plaats van uit handgemaakte XML. Eerste stap is
de rondgang: de handgemaakte artefacten 6 en 7 inlezen met de lezer (§10),
terugschrijven en het verschil bekijken.

**De keten.**
- Schrijver: `transformatie/bpmnXmlSchrijver.js` maakt van één diagram van het
  BPMN-profiel `bpmn:definitions` met één `bpmn:process` en BPMNDI (bounds,
  waypoints uit de knikpunten). Kale BPMN, engine-neutraal.
- Engine-regelset: `diagramprofielen/bpmn/bpmnGzacRegels.js` (`bpmn-naar-gzac`
  0.1.0, Operaton/Camunda 7-dialect) zegt wat de engine extra nodig heeft (tabel
  hieronder).
- Aansluiting: `diagramprofielen/bpmn/bpmnArtefact.js` maakt er een artefact
  van, soort `bpmn`, formaat `bpmn-xml`.

De engine-regelset:

| Element | GZAC (Operaton) |
|---|---|
| process | `isExecutable="true"` |
| userTask | `camunda:candidateGroups="ROLE_USER"` |
| serviceTask | `camunda:expression="${true}"` + `camunda:asyncAfter`; de actie zelf zit in de process-link |
| multi-instance | `camunda:collection` / `camunda:elementVariable` uit het model; asyncAfter per instantie op de lus |
| callActivity | `calledElement` uit het model, `camunda:in businessKey`, variabelen erheen (`camunda:in`, standaard `variables="all"`) en terug (`camunda:out`) uit het model (0.7.0), asyncAfter |

Een andere engine is een andere regelset. Plugin-acties en taakformulieren
horen niet in de XML: die binden de process-links van de dossierbundel op de
activityId (FUNDAMENT).

**Het model bewaart wat uitvoerbaarheid vraagt.** Het taakelement van het
BPMN-profiel kreeg vier velden; de lezer vult ze bij het inlezen (importregelset
versie 2):
- `bpmnId`: de activityId;
- `meervoudig`, `lusVerzameling`, `lusElement`: multi-instance;
- `aangeroepenProces`: de call activity.

Events kregen er twee bij (importregelset versie 3): `richting` ("werpt" voor
een intermediateThrowEvent) en `bericht`, de naam van de `bpmn:message` waar
een bericht-event naar verwijst.

De id's zijn stabiel: de schrijver gebruikt `bpmnId`, en anders een slug van de
naam (melding `BPMN-GEEN-ID`). De process-id is de identifier van het artefact.
`activityIds` in de e-dienst noemt waarop de process-links binden; een
ontbrekende id is een fout (`BPMN-ACTIVITYID`).

**Rondgang.** Beide handgemaakte processen zijn semantisch gelijk na inlezen en
terugschrijven: process, id's, namen, typen, flows, bounds, waypoints en
camunda-attributen. Er is één verschil. De `processService.startProcessBy…`-
expressie die het vervolgproces startte, is engine-logica die het model niet
kent. Het BPMN-model (`fixtures/cg-test/gpk-processen.bpmn-model.json`, ingelezen
uit 6 en 7) maakt er daarom een **call activity** van, met `calledElement` =
`gehandicaptenparkeerkaart-beoordelen`. Eerst stond daar de expressie
`${processDefinitionKey}` (de variabele van de Verzoek-plugin). Operaton voert
die uit, maar de export van de dossierbundel in GZAC (Valtimo
ProcessDefinitionExporter) zoekt elk aangeroepen proces op sleutel op en faalde
erop (uitrol 26). Regelset 0.2.0 vraagt daarom een vaste proces-id: een
expressie is een fout, en een proces dat geen bpmn-artefact van de e-dienst is,
geeft een waarschuwing (`BPMN-AANGEROEPEN`). Het oppakproces noemt daarmee het
specifieke proces van dit aanvraagtype. De activityId
`vervolgproces-starten` blijft gelijk.

**Regelset 0.3.0: losse processen, start op een bericht.** Mark besloot dat
oppakken en behandelen losse processen zijn: oppakken is de brug tussen aanvraag
en zaak en eindigt bij de zaak (docs/plans/2026-10-30 Beslissing en beschikking
§6). Een call activity laat het oppakproces wachten tot de behandeling klaar is.
Daarom is `vervolgproces-starten` nu een **werpend bericht-event** ("Beoordeling
gevraagd"), en het beoordelingsproces start op een **message start event** met
dezelfde berichtnaam (`gehandicaptenparkeerkaart-beoordelen-gevraagd`, conventie
`<proces-id>-gevraagd`; de naam moet engine-breed uniek zijn).
- De schrijver zet één `bpmn:message` per naam op definitions-niveau en een
  `messageRef` op de eventdefinitie.
- De regelset (`berichten.werpen`) zet op de definitie van het werpende event
  een expressie die het bericht correleert via de engine-API
  (`createMessageCorrelation(…).processInstanceBusinessKey(…).setVariables(…)
  .correlateStartMessage()`), plus `asyncAfter`. Dezelfde businessKey is het
  dossier, dus Valtimo koppelt het nieuwe proces aan hetzelfde dossier. Er is
  geen `calledElement` meer om te volgen, dus de dossierexport werkt
  (FUNDAMENT, proef op cg-test 30-10).
- Alle procesvariabelen gaan mee; een smallere overdracht kan later per bericht.
- Toets `BPMN-BERICHT` (waarschuwing): een geworpen bericht moet een message
  start event raken in een ander bpmn-artefact van de e-dienst.
  `maakBpmnArtefact` geeft die processen terug als `gestart`.

De call activity blijft ondersteund, voor een specifiek deel dat de aanroeper
wél afwacht (generiek beoordelen → specifiek beoordelen; bezwaar en herziening
roepen hetzelfde deel aan, besluit Mark).

**Regelset 0.7.0: variabelen van een call activity (FUNDAMENT 08-11).** Een taak
met een aangeroepen proces tekent nu als call activity: dikke rand en ⊞ onderaan
(BPMN 2.0; `bpmn/vormen.js`). Twee velden zeggen welke procesvariabelen meegaan:
- `aangeroepenIn`, *variabelen erheen*: namen met komma's, `naam:andere` voor
  een andere naam aan de overkant, of `alle`. Leeg = alle (zoals vóór 0.7.0).
- `aangeroepenUit`, *variabelen terug*: hetzelfde. Leeg = niets; voor het
  generieke beoordelen minimaal `uitkomst`.

De regelset (`taken.callActivity.variabelen`) maakt er `camunda:in`/`camunda:out`
met `source`/`target` van, of `variables="all"`. `camunda:in businessKey` blijft
altijd staan: zonder hangt het aangeroepen proces niet aan het dossier. Het
aangeroepen proces moet een vaste proces-id zijn (`BPMN-AANGEROEPEN`, 0.2.0),
dus geen `${expressie}`. Het generieke proces noemt dan één specifiek proces;
een generiek proces dat per aanvraagtype iets anders aanroept, vraagt een eigen
oplossing: zie 0.8.0.

**Regelset 0.8.0: generiek en specifiek met berichten (besluit Mark 08-11).** Mark
kiest voor het generieke beoordelen de berichtaanpak in plaats van een dynamische
call activity (die de dossierexport van Valtimo niet aankan). De keten:
1. Aanvraag oppakken zet met een taak de vaste procesvariabele
   `beoordelingsbericht` en werpt "behandeling-gevraagd": dat start Aanvraag
   behandelen.
2. Aanvraag behandelen werpt `${beoordelingsbericht}`: dat start het specifieke
   beoordelen (bv. gehandicaptenparkeerkaart-beoordelen). Daarna wacht het op een
   vangend tussen-event "beoordeling-afgerond".
3. Het specifieke proces werpt "beoordeling-afgerond". Dat wekt het wachtende
   generieke proces van hetzelfde dossier; `uitkomst` gaat mee met alle
   procesvariabelen.

Wat de schrijver en de regelset daarvoor doen:
- **Starten of wekken.** `maakBpmnArtefact` kijkt in alle bpmn-artefacten van de
  e-dienst. Wacht een vangend tussen-event op de berichtnaam, dan krijgt het
  werpende event `berichten.wekken`: `…correlate()` in plaats van
  `…correlateStartMessage()`. Het gewekte proces staat in `gewekt`. Heeft een naam
  zowel een message start event als een wachtend event, dan wekt hij, met een
  melding `BPMN-BERICHT`.
- **Variabele berichtnaam.** `${naam}` als berichtnaam van een werpend event wordt
  `createMessageCorrelation(execution.getVariable('naam'))` (`berichten.variabel`);
  een andere expressie gaat letterlijk mee. Welk proces start, blijkt pas bij
  uitvoeren: een melding `BPMN-BERICHT`, geen fout. Een variabele naam start altijd,
  hij wekt niet.
- **Vaste procesvariabelen.** Een taak heeft het veld `zetVariabelen`
  ("naam=waarde, …"; een komma zonder nieuwe `naam=` hoort bij de waarde). De
  regelset (`variabelenZetten`) maakt er `camunda:outputParameter`s van, in
  hetzelfde `camunda:inputOutput` als de invoer van een beslistabel.
  Een waarde is tekst, tenzij ze een expressie is: `spoed=${false}` en `termijn=${60}` zetten ja/nee
  en een getal, `spoed=false` zet de tekst "false". Sinds 18-12 (`bpmn/zetVariabelen.js`, na de derde
  proefrun) meldt de export `BPMN-ZET`: een fout als de tekst geen `naam=waarde` is (JSON, of
  `naam: waarde`; die variabelen vallen weg), met de goede schrijfwijze erbij, en een waarschuwing bij
  `true`, `false` of een getal zonder `${…}`. Een waarde met een voorloopnul (`0518`) is een code en geen
  getal. Het lezen zelf is niet veranderd.
- **Pools als deelnemer.** Een pool als "Klantportaal" (met start, taak en einde
  erin via `bevat`) is documentatie. Staan er stroomelementen buiten elke pool, dan
  is dát het proces; anders de pool met de meeste stroomelementen. Een andere pool
  valt met zijn leden weg, ook uit de toetsen op berichten en de proceskoppeling.
  Pools, lanes en message flows geven een info-melding `BPMN-SCHRIJVER`.
- **Een actie met een eigen plugin.** Een actie in `proceskoppeling.plugin.acties`
  mag `definitie`, `configuratie` en `voor` (bv. `activityType`
  `bpmn:UserTask:create`) noemen; anders geldt die van de Zaken API-plugin. Ook een
  gebruikerstaak mag een `actie` hebben: dan krijgt hij een plugin-koppeling in
  plaats van een formulier.
- **Portaaltaak** (actie `portaaltaakAanmaken`, op een gebruikerstaak): plugin
  `portaaltaak`, `create-portaaltaak`, `bpmn:UserTask:create`. Eigenschappen uit
  PortaaltaakPlugin.kt (FUNDAMENT): `formType` "id", `formTypeId` = het `formulier`
  van de taak (zonder formulier: fout `PL-FORMULIER`), `receiver` "zaakInitiator" (de JSON-waarde; 0.8.1),
  `sendData`/`receiveData` leeg, `verloopDurationInDays` 14. FUNDAMENT controleert
  ze na de eerste uitrol.

**Hash.** De payload is de XML-tekst; payloadHash = sha256 over de UTF-8-tekst
(niet JCS, afspraak FUNDAMENT). bronmodelHash = sha256 over JCS van het
BPMN-model.

Nog niet in de schrijver: notities en de inhoud van subprocessen
(melding `BPMN-SCHRIJVER`). Een boundary event gaat sinds 20-12 wel mee, ook in de uitvoer voor een
engine: `boundaryEvent` met `attachedToRef` op zijn gastheer.

**Timer (20-12, akkoord Mark).** Een event met soort timer draagt in het model `data.timer` (de
waarde) en `data.timerSoort` (leeg = duur, `tijdstip`, `herhaling`); dat kan op het start-, het
tussen- en het boundary-event. De schrijver zet de waarde als kind onder de definitie, de lezer
haalt haar er weer uit (`transformatie/bpmnTimer.js` is de ene plek voor de drie soorten):

| `timerSoort` | BPMN | voorbeeld |
|---|---|---|
| leeg (duur) | `timeDuration` | `P6W`, `PT5M`, `P1DT12H` |
| `tijdstip` | `timeDate` | `2027-01-31T12:00:00Z` |
| `herhaling` | `timeCycle` | `R3/PT10M`, `R/P1D` |

De waarde is ISO 8601, of een expressie die de engine uitrekent als de timer start, bijvoorbeeld
een termijn uit een procesvariabele: `${termijn}`. Een expressie toetst de schrijver niet. Een
waarde die niet bij de soort past, en een timer zonder waarde, geven een melding
(`BPMN-SCHRIJVER`); de timer zonder waarde blijft een lege definitie, zoals voorheen.
Nagegaan op een kale Operaton 2.1.0 (20-12): duur op een tussen-event, duur, expressie en tijdstip
op een onderbrekend boundary-event, een herhaling op een niet-onderbrekend boundary-event en op een
start-event lopen af zoals bedoeld. Een lege timer weigert de engine bij het uitrollen
("Timer needs configuration"), een foute waarde pas bij het starten van het proces.
De simulatie in de Studio speelt een timer niet na: het token blijft erop staan. Pools, lanes en message flows zijn notatie (info).

**Data-objecten (16-11, ontwerp Simulatie §11.8).** De schrijver schrijft data in de
vorm die bpmn.io ook schrijft:

| Omnium | BPMN 2.0 |
|---|---|
| data-object (intern) | `dataObject` + `dataObjectReference` |
| data-object met rol invoer / uitvoer | `dataInput` / `dataOutput` in de `ioSpecification` van het proces (met `inputSet`/`outputSet`) |
| data store | `dataStore` (definitions) + `dataStoreReference` |
| type (`{profielId, elementId}`) | `itemDefinition` met `structureRef` = de naam van het type (`typeNaam`, standaard het elementId), via `itemSubjectRef` |
| toestand | `dataState` |
| lijn data → taak | `dataInputAssociation`, doel een property `__targetRef_placeholder` op de taak |
| lijn taak → data | `dataOutputAssociation` |
| lezen en schrijven | allebei |

Met een **engine-regelset** alleen als die `data: true` zet; anders blijft data notatie
(info-melding). Operaton maakt van een `dataObject` met een type procesvariabelen, en
de GZAC-uitrol mag daar niet ongemerkt door veranderen. De **lezer** leest de invoer
en uitvoer van het proces terug als data-object met rol, en `dataState` als toestand;
het type komt terug als naam (`typeNaam` op de knoop). De import (`bpmnXmlImport.js`,
`typeZoeker`) koppelt die naam weer aan een element in het project met M3-aard
`gegevens` (cm-entiteit, UML-klasse, MIM-objecttype, ERD-entiteit; hoofdletters tellen
niet). Eén treffer wordt het type; geen treffer geeft een info-melding, meer treffers
een waarschuwing (kies het type dan in de inspector). Melding `BPMN-DATATYPE`. Tests: `bpmnXmlSchrijverData.test.js`
(ook tegen het schema van bpmn-moddle, zonder waarschuwingen).

### 11.12 Ontvankelijkheid: beslistabel (DMN) in het oppakproces (2026-10-30)

Besluit Mark (plan Beslissing en beschikking §6.1): een aanvraag die te
onvolledig is om te beoordelen, start geen zaak. Dat is geen besluit en geen
afwijzing. Het oppakproces toetst daarom eerst de ontvankelijkheid met een
beslistabel; buiten behandeling stellen (Awb 4:5) blijft een uitkomst in de
zaak, voor wat het oppakken niet afving.

**Route.**

    DMN-model (profiel dmn-drd) ─ beslissing.beslistabel ─▶ dmnXmlSchrijver ─▶ DMN 1.3 XML ─▶ dmn-artefact
    objecttype-artefact (traceregels) ─▶ invoer per kolom ───────────────────▶ BPMN-schrijver (businessRuleTask)

- **Beslistabel** in de vorm van `dmn/dmnModel.js` op het element `decision`
  (`data.beslistabel`). Elke kolom bindt aan een modelveld (`fieldRef.veldpad`);
  `naam` is de variabele, `expressie` een FEEL-expressie als de kolom meer doet
  dan het veld lezen, bijvoorbeeld `bijlagen != null and (some b in bijlagen
  satisfies b.naam = "pasfoto")`. De haakjes zijn nodig: feel-scala (Operaton)
  parset een kwantor (`some`, `every`) naast `and` of `or` alleen tussen haakjes. Let op null: ontbreekt een lijst, dan is
  `some …` null, en null matcht een regel met `false` niet. Zonder die
  controle viel een aanvraag zonder bijlagen door naar "ontvankelijk"
  (FUNDAMENT, cg-test 31-10). Fixture: `fixtures/cg-test/gpk-beslissingen.dmn-model.json`,
  beslissing "Aanvraag ontvankelijk" (hitPolicy FIRST, uitkomsten
  `ontvankelijk` en `reden`), met de demoregels die Mark bevestigde:
  - de aanvrager is geïdentificeerd (BSN);
  - er is een pasfoto;
  - bij een eerdere kaart is het kaartnummer ingevuld;
  - bij een bestuurderskaart is het rijbewijsnummer ingevuld.
- **Waar de engine elke kolom vindt**, volgt uit de traceregels van het
  objecttype-artefact (`dmnArtefact.js`, `invoerVoorVeld`): een veld wordt een
  JSON-pointer in de dossierinhoud (`/soort`), een veld in een meervoudig GE de
  lijst (`/bijlagen`), en een envelopveld (`envelop:bsn`) een procesvariabele
  (de Verzoek-plugin zet `bsn`). Een veld dat niet in het objecttype staat,
  geeft `DMN-VELD` (waarschuwing). Het rijbewijsnummer staat sinds 31-10 in het
  model (datatype Rijbewijsnummer, statuslijst van de aanvraag: ingediend,
  inBehandeling, nietInBehandeling, afgehandeld; besluit Mark). Getallen krijgen typeRef `number`: Valtimo geeft ze als Double door.
- **Naam en uuid** (besluit Mark 31-10, BACKLOG §40): binnen het model bindt
  een kolom via de `uuid` van het veld, zodat een hernoeming meegaat. Bij de
  export is het naampad van dát moment de identificatie (Operaton, documentatie,
  register). De aansluiting krijgt daarom het V3-model mee (`v3Model`) en
  ververst elke `fieldRef` met uuid (`verversFieldRef`, `fieldRefsOpUuid`,
  `pickerTypesUitV3`); een ref zonder uuid werkt op zijn naampad. Staat de uuid
  niet meer in het model, dan `DMN-UUID` (waarschuwing) en het opgeslagen
  naampad. De ModelPicker schrijft het veldpad met de collectienaam
  (`Entiteit.gpkaanvraag_kaarten.soort`), de traceregels van het objecttype met
  de GE-naam (`Entiteit.GpkAanvraagKaart.soort`); de aansluiting zoekt beide
  (via `typenaam` + `veldnaam`). Traceregels van het dmn-artefact dragen
  `bronUuid`, zodat het artefact ook na een hernoeming naar zijn bron terug te
  voeren is.
- **dmn-artefact:** identifier = decision-id = `decisionRef`, formaat
  `dmn-xml`, payloadHash = sha256 over de XML-tekst (zoals bpmn). FUNDAMENT zet
  het als `dmn/<decision-id>.dmn` in de GZAC-dossierbundel.
- **BPMN (bpmn-naar-gzac 0.4.0, 0.4.1):** een taak met taaktype business rule krijgt
  `beslissing` (decision-id) en `resultaat` (variabele). De regelset schrijft
  een vaste `camunda:decisionRef` (een expressie is een fout, net als bij
  calledElement), `mapDecisionResult="singleResult"` en `resultVariable`, en per
  dossierkolom een `camunda:inputParameter` met
  `documentDelegateService.findValueByJsonPointerOrDefault(<pointer>, execution,
  null)`. Een procesvariabele die de tabel leest, zoals `bsn`, krijgt sinds
  0.4.1 ook een input-parameter, `${execution.getVariable('bsn')}`. De
  Verzoek-plugin zet `bsn` alleen als het verzoek hem heeft, en feel-scala
  faalt op een ontbrekende variabele; nu wordt het null en vangt de regel het af.
  Een servicetaak met `dossierstatus` zet de interne status van het
  dossier (`setInternalStatus`). Toets `BPMN-BESLISSING`: de beslistabel is een
  dmn-artefact van de e-dienst en is meegegeven.
- **Beslissing op id of naam (17-12):** `beslissing` op de taak mag ook het element-id of de naam van de
  beslissing zijn. De export zoekt er het dmn-artefact bij dat haar als bron heeft en schrijft diens identifier
  als `decisionRef` (melding `BPMN-BESLISSING`, info). De identifier gaat voor. Zonder zo'n artefact, of met
  meer dan één, is het een fout.
- **Conditie op de uitkomst (17-12):** de uitkomst is door `singleResult` een rij met kolommen. Een conditie die
  de variabele zelf vergelijkt, of een kolom noemt die de tabel niet heeft, is een fout (`BPMN-CONDITIE`) met
  de goede schrijfwijze erbij. `== null` mag wel. Zet een andere taak dezelfde variabele, dan is er geen toets.
- **Herkomst van de invoer (18-12, `dmn-drd/herkomst.js`, `bpmn/herkomstInProces.js`; besluit Mark "per soort",
  modelleerregel P13).** Elk invoergegeven heeft één herkomst (eigenschap `herkomst`, profiel dmn-drd 1.2.0):

  | Herkomst | Waar de beslistaak het leest | Wat het model erbij zegt |
  |---|---|---|
  | opgave | het dossier (JSON-pointer) | `gegeven`: het veld |
  | oordeel | het dossier (JSON-pointer) | `gegeven`: het veld; een gebruikerstaak vóór de beslissing heeft het op haar formulier |
  | register | een procesvariabele met de naam van de kolom | `register` (code, bv. `brp`), `gegeven` (het veld in het model van dat register), `zoeksleutel` (het veld waarmee gezocht wordt) |
  | leeg | zoals vóór 18-12: het dossier | |

  Een feit uit een register krijgt geen veld in het dossier. Een servicetaak met de actie
  `registerOphalen` en dezelfde registercode (profiel bpmn 1.3.0) haalt het vóór de beslissing op en zet de
  variabele. De regelset `bpmn-naar-gzac` 0.9.0 heeft er een eigen sjabloon voor
  (`businessRuleTask.invoer.register`: `${naam}`). Dat is met opzet streng: bestaat de variabele niet (het
  register gaf geen antwoord), dan stopt de taak met een incident en pakt een medewerker het op (besluit Mark
  18-12). Met `null` zou "niet bereikbaar" ongemerkt een afwijzing worden. **Er is geen terugval** van de ene
  bron op de andere.

  Lees een feit zoals het register het levert (de gemeente van inschrijving) en maak de afleiding naar ja of
  nee een eigen beslissing in de keten (besluit Mark 18-12: het feit zelf bewaren).

  Meldingen: `DMN-HERKOMST` (fout: een opgave of oordeel zonder veld, een registerfeit zonder register,
  gegeven of zoeksleutel), `BPMN-REGISTER` (fout: de ophaaltaak komt na de beslissing, of noemt geen register;
  waarschuwing: geen ophaaltaak in dit proces, want de variabele kan uit een eerder proces komen),
  `BPMN-VERDRONGEN` (waarschuwing: een taak zet een procesvariabele met de naam van een dossierkolom; de
  dossierwaarde gaat voor), `BPMN-OORDEEL` (waarschuwing: geen gebruikerstaak met een formulier vóór de
  beslissing) en `PL-REGISTER` (waarschuwing: de regelset kent nog geen plugin voor het register).

  **Nog niet (deel B en C van het ontwerp):** de gebruikte waarde met datum bewaren bij de Beslissing in het
  canonieke model, en het echte ophalen in GZAC. Tot dan doet de ophaaltaak in de engine niets en stopt het
  proces op de beslistaak; in de simulatie vul je de waarde in. Het type van een veld buiten het canonieke
  model komt nog niet op de kolom. De GPK-payloads zijn ongewijzigd; alleen `regelsetVersie` in de herkomst
  van de bpmn-artefacten en proceskoppelingen is 0.9.0.
- **Proef op een kale Operaton 2.1.0 (18-12, lokale container, zonder GZAC).** Met de eigen export (DMN en BPMN,
  regelset bpmn-naar-gzac) en kolommen die procesvariabelen lezen. Bevestigd: de variabelenaam uit een naam met
  spaties; `${false}` en `${60}` worden Boolean en Long, zonder `${…}` tekst (de tabel kiest dan stil de
  verkeerde regel); met `singleResult` is de uitkomst een object en is `besluit.besluit == "…"` waar,
  `besluit == "…"` stil onwaar; een ontbrekend registerfeit geeft een incident ("Unknown property used in
  expression") en het proces blijft staan. Het incident hangt aan de taak vóór de beslistaak, waar het
  wachtpunt zit.
  - **Geen typeRef zonder type.** Een kolom zonder type kreeg `typeRef="string"`. De engine zet de waarde dan
    om naar tekst, en een cel `false` of `60` past niet meer op een echte ja/nee of een echt getal. De
    schrijver laat de typeRef nu weg als het type onbekend is (in- en uitvoer); de engine vergelijkt dan de
    waarde zoals ze is. Het type van een veld buiten het canonieke model komt op de kolom waar de Studio of de
    MCP het veld kan vinden (`bronnenVan`, `typeVan`); de export laat een opgeslagen type staan.
  - **Niet getest, want een kale engine kan het niet:** het dossier lezen (`documentDelegateService`), de
    dossierstatus, plugin-acties en de proceskoppeling. Dus ook niet: opgave en oordeel uit het dossier.
  - **Opgelost (18-12, bewaartermijn):** Operaton 2.1.0 weigert een proces of beslissing zonder
    `historyTimeToLive`; voor de proef is hij met de hand toegevoegd. De export zet hem nu als het
    e-dienstmodel een bewaartermijn noemt, zie hieronder.
- **Rekenen en datums in een beslistabel (18-12, akkoord Mark; `transformatie/celOmzetting.js`).** De
  expressietaal van het model kent nu `-`, `*`, `/` en de unaire min, en naast `leeftijd` de functie
  `dagenTussen(van, tot)` (docs/afgeleide-velden.md). Naar de engine:
  - rekenen gaat met dezelfde tekens naar FEEL (beslistabel) en JUEL (conditie);
  - `leeftijd(geboortedatum, peildatum)` wordt in FEEL
    `years and months duration(date(geboortedatum), date(peildatum)).years`;
  - `dagenTussen(van, tot)` wordt `(date(tot) - date(van)).days`;
  - **de peildatum is verplicht**: `leeftijd(x)` zonder peildatum is een fout, er is geen "vandaag";
  - JUEL kan niet met datums rekenen: zo'n conditie is een fout met de raad het in een beslistabel te doen;
  - een functie die niet bestaat is een fout die noemt welke er wel zijn.

  **Een uitkomstcel met een expressie gaat nu als FEEL naar de engine** (`uitkomstNaarFeel` in
  `dmnXmlSchrijver.js`), net als de invoerexpressie. Een waarde (`"tekst"`, `12`, `true`) gaat ongewijzigd
  door; daardoor blijft de GPK gelijk. Voorheen ging de tekst van de cel zo door.
  **Het gereedschap keurt af wat de export niet kan omzetten:** een uitvoercel in `beslistabel_vullen` is
  dan een fout, een conditie in een plan wordt niet gezet (NIET GEDAAN), beide met de reden.
  **Proef op Operaton 2.1.0 (18-12, lokale container):** een tabel met `leeftijd`, `dagenTussen`,
  `inkomen * 0.1 - 5`, `(inkomen - 100) / 4`, `-inkomen` en `leeftijd(…) >= 18` als uitkomst, met drie
  gevallen (de dag voor de verjaardag, de verjaardag, een schrikkeldag). De engine en de simulatie geven
  dezelfde uitkomsten. Eén verschil gevonden en opgelost: de engine rekent decimaal (`4.95`), de simulatie
  gaf `4.950000000000001`; uitkomsten gaan nu op 15 cijfers. Niet geprobeerd: een halve datum
  (`1990-00-00`); die geeft in de simulatie de BRP-middenwaarde en in FEEL naar verwachting `null`.
  **Het plusteken (19-12, besluit Mark):** `+` telt in het model op als beide kanten een getal zijn en plakt
  anders tekst aan elkaar (docs/afgeleide-velden.md). Daarmee is het verschil met de engine bij twee getallen
  weg. **Proef op Operaton 2.1.0 (19-12, kale lokale container):**

  | Expressie | Model en simulatie | FEEL (beslistabel) | JUEL (conditie, proces) |
  |---|---|---|---|
  | getal + getal | telt op | telt op | telt op |
  | tekst + tekst | plakt | plakt | **fout** ("Cannot coerce"), het proces start niet of krijgt een incident |
  | tekst + getal | plakt (`"x2"`) | **`null`**, zonder melding | **fout** |
  | getal als tekst + getal (`"5" + 2`) | plakt (`"52"`) | `null` | telt op (`7`) |
  | tekst + `string(getal)` | plakt | plakt | niet geprobeerd |

  Wat de export eraan doet: staat in een beslistabel zeker tekst naast zeker een getal (een tekst tussen
  aanhalingstekens naast een getal, een som of `leeftijd(…)`), dan schrijft hij `string(…)` om het getal
  (`"nr " + 5` wordt `"nr " + string(5)`); op de engine gecontroleerd. **Wat blijft:** bij een naam weet de
  export niet of het tekst of een getal is, dus `"nr " + aantal` gaat ongewijzigd door en geeft in de engine
  `null`; schrijf in het model `"nr " + string(aantal)`. En tekst plakken in een conditie (JUEL) kan de engine
  niet met `+`; daar keurt het gereedschap nog niets voor af. De vertaler van toestandsdiagrammen naar JS
  (live motor van digitale chips) weigert `+` nog; in de gewone simulatie telt `n = n + 1`.
  Een timer draagt sinds 20-12 een duur, tijdstip of herhaling (§11.11, *Timer*). De plancontrole meldt
  ("Let op") een timer zonder waarde en een waarde die niet bij de soort past, net als een gebruikerstaak
  zonder formulier.
- **Bewaartermijn van de geschiedenis (18-12, besluit Mark: "zonder standaard";
  `transformatie/bewaartermijn.js`).** Hoe lang de engine de geschiedenis van een afgerond proces of een
  genomen beslissing bewaart, staat in het e-dienstmodel:
  - `edienst.bewaartermijn` geldt voor alle processen en beslissingen van de e-dienst;
  - `bewaartermijn` op een bpmn- of dmn-artefact wijkt voor dat ene artefact af.

  De waarde is een periode in hele jaren, maanden, weken of dagen (`P5Y`, `P30D`, `P1Y6M`) of een heel aantal
  dagen (`30`). De export schrijft haar als `camunda:historyTimeToLive` op het proces (attribuut uit de
  regelset bpmn-naar-gzac 0.10.0, `bewaartermijn`) en op elke beslissing in het DMN-bestand, ook de vereiste
  beslissingen uit de keten (dmn-beslistabel 0.2.0; in DMN heeft de prefix `camunda` een eigen namespace).
  **Er is geen standaard in de code.** Zonder waarde schrijft de export niets, blijft de XML zoals ze was, en
  krijgt elk proces en elke beslissing de waarschuwing `BPMN-BEWAARTERMIJN` of `DMN-BEWAARTERMIJN`. Een
  onleesbare waarde is een fout en wordt niet geschreven. De GPK noemt nog geen termijn: haar payloads en
  hashes zijn ongewijzigd, alleen de regelsetversie in de herkomst is nieuw.
  Let op: de engine ruimt alleen op als het opruimen daar aanstaat (history cleanup); dat is een instelling
  van de omgeving. GZAC eist geen termijn en bewaart zonder termijn onbeperkt, met de procesvariabelen erin.
- **Variabelenamen (17-12, `transformatie/feelNaam.js`):** een invoerkolom uit het DRD heet naar het
  invoergegeven, bv. "Kaarthouder soort". In de export wordt dat `kaarthouderSoort`, gelijk in de invoerexpressie
  van de tabel en in de input-parameter op de taak; het label houdt de naam. Een naam die al geldig is verandert
  niet. Komen twee verschillende gegevens op dezelfde naam uit, dan krijgt het tweede een nummer. Nog niet op
  Operaton uitgevoerd.
- **Oppakproces** (`gpk-processen.bpmn-model.json`): start → Ontvankelijkheid
  toetsen → Ontvankelijk? → ja: zaak aanmaken (het bestaande pad) / nee:
  Dossierstatus Niet opgepakt → Aanvraag niet opgepakt. Er is geen bericht naar
  de aanvrager en geen status in Open Object; dat komt later.
- **Bundel:** dmn komt vóór bpmn; een bpmn-artefact dat van een dmn-artefact
  afhangt (`afhankelijkVanSoort: "dmn"`), haalt die beslistabel mee. DMN-modellen
  komen in dezelfde map als de BPMN-modellen (`bron.model`).

FUNDAMENT probeerde de constructie op cg-test (30-10). De FEEL-engine van
Operaton leest de dossierwaarden als Map en List, dus de toets op de bijlagen
werkt. Een dossier zonder pasfoto kreeg de status niet-opgepakt.

Sinds 16-11 is de beslistabel in de Studio te bewerken (`studio/BeslistabelEditor.jsx`, STUDIO.md
"Beslistabel in het project"). Nog niet: de reden in het dossier bewaren (vraagt een veld in het
dossierschema).

**Keten van beslissingen (16-11).** De invoerkolommen volgen uit het DRD; een kolom kan het resultaat
van een andere beslissing lezen (`bron.soort === "beslissing"`). `maakDmnArtefact` loopt die keten
af (ook verder terug) en zet alle beslissingen in één `dmn:definitions`: de hoofdbeslissing met de
identifier van het artefact, de vereiste beslissingen met een id uit hun naam. Elke beslissing krijgt
per vereiste een `informationRequirement` met `requiredDecision`. De engine rekent de vereiste eerst
uit en biedt haar uitvoer aan onder de naam van de uitvoerkolom; de invoerexpressie van de kolom is
die naam (het label blijft de naam van de beslissing). `invoer` (de procesvariabelen op de
businessRuleTask) bevat de dossierwaarden van de hele keten, niet de tussenresultaten. Een vereiste
beslissing zonder tabel is een fout (`DMN-KETEN`). Nog niet op cg-test geprobeerd.

**CEL in het model, JUEL en FEEL als uitvoer (besluit Mark 12-11).** De conditie op een sequence flow en de
invoerexpressie van een beslistabel staan in het model in CEL, net als de afgeleide velden van het canonieke model.
De schrijvers zetten om met `transformatie/celOmzetting.js`: `bpmnXmlSchrijver` schrijft `${…}` (`celNaarJuel`),
`dmnXmlSchrijver` schrijft FEEL (`celNaarFeel`: `==` wordt `=`, `&&`/`||`/`!` worden `and`/`or`/`not()`,
`l.exists(x, p)` wordt `some x in l satisfies p`, `l.all` wordt `every`, `size` wordt `count`, `? :` wordt
`if then else`). Wat de doeltaal niet kan uitdrukken is een fout op het element (`BPMN-CONDITIE`, `DMN-EXPRESSIE`):
een lambda of functie in een conditie kan JUEL hier niet. Overgang: een conditie die al met `${` begint gaat
ongewijzigd door; een invoerexpressie die geen geldige CEL is gaat door als FEEL, met een waarschuwing. De cellen van
een beslistabel blijven een waarde of een lijst van waarden. De GPK-fixtures zijn omgezet; de XML is gelijk gebleven.
Nog JUEL in het model: `zetVariabelen` en een berichtnaam als variabele, en wat `bpmnXmlImport` uit XML leest.
Ontwerp: `docs/plans/2026-11-12 Simulatie van BPMN en DMN met cm-objecten (ontwerp).md` §3.6.

### 11.13 Proceskoppeling: wat de engine aan een taak hangt (2026-11-05)

De process-link van GZAC zegt per taak van een proces wat eraan hangt: een
formulier bij een gebruikerstaak, een plugin-actie bij een servicetaak. Dat was
handwerk in de Fundament-repo. Het is nu een artefact uit het BPMN-model
(besluit Mark 05-11), voor zover het model het weet.

**Route.**

    BPMN-model (profiel bpmn-motor) ─ taken van het diagram ─▶ engine-regelset ─▶ koppelingen ─▶ proceskoppeling
    e-dienst (bpmn-artefact met dezelfde identifier: model, diagram, engine)

- **Artefact** `proceskoppeling`, formaat `gzac-process-link-json`, bestand
  `process-link/<proces-id>.process-link.json`. De identifier is de proces-id,
  dezelfde als van het bpmn-artefact; de soort onderscheidt ze. Model, diagram
  en engine komen van dat bpmn-artefact, zodat ze maar op één plek staan
  (`procesLinkArtefact.js`, schrijver `gzac-process-link-schrijver@0.1.0`,
  payloadHash over JCS).
- **Gebruikerstaak → formulier.** Het BPMN-profiel (M2) heeft op een
  gebruikerstaak de eigenschap `formulier`: de identifier van een
  dossierformulier van de e-dienst. De regelset `bpmn-naar-gzac` 0.5.0 maakt er
  een formulierkoppeling van (`proceskoppeling.formulier`: `bpmn:UserTask:create`,
  paneel, groot). `subtitles` is een lege lijst: zo geeft GZAC hem terug, en met
  null zou elke uitrol "bijgewerkt" melden (FUNDAMENT 05-11).
- **De activityId** is de id die de BPMN-schrijver in de XML zet; koppeling en
  proces passen dus altijd op elkaar.
- **Servicetaak → plugin-actie (regelset 0.6.0).** Het BPMN-profiel (M2) heeft
  op een servicetaak de eigenschap `actie`: wat de taak doet, in gewone termen
  (besluit Mark 05-11). De regelset vertaalt de actie naar de plugin-actie van
  GZAC en zijn eigenschappen (`proceskoppeling.plugin`):

  | Actie in het model | Verwijzing (`actieDoel`) | Plugin-actie in GZAC |
  |---|---|---|
  | zaak aanmaken | geen | `create-zaak` |
  | rol koppelen | een roltype van het zaaktype, op naam ("Aanvrager") | `create-natuurlijk-persoon-zaak-rol` |
  | document koppelen | geen | `link-document-to-zaak` |
  | zaakstatus zetten | een statustype van het zaaktype, op naam ("Ontvangen") | `set-zaakstatus` |

  Het model blijft los van de engine: welke plugin het doet en uit welke
  procesvariabele (`pv:…`, gezet door de Verzoek-plugin) een waarde komt, is
  kennis van de regelset. De status wordt `${STATUSTYPE_URL:<zaaktype>:<volgnummer>}`
  (het volgnummer volgt de volgorde van de statustypen in de e-dienst), de
  plugin `${PLUGINCONFIG_ID:zakenapi}`; `actieToelichting` wordt de
  statustoelichting. De rol is nu alleen de initiator (een natuurlijk persoon
  uit het verzoek). Het zaaktype is het enige zaaktype van de e-dienst, of
  `zaaktype` bij het bpmn-artefact. De koppeling heeft de vorm die GZAC zelf
  teruggeeft (met `referenceType`, `pluginDefinitionKey`, `actionResultMappings`).
  Een servicetaak die alleen de dossierstatus zet, heeft geen koppeling: dat
  staat in de XML (§11.9). Verwijzen gaat op naam; via de uuid kan pas als het
  zaaktype zelf een model is.
- **Toetsen.** `PL-FORMULIER`: waarschuwing bij een gebruikerstaak zonder
  formulier, fout als het formulier geen dossierformulier van de e-dienst is.
  `PL-ACTIE`: waarschuwing bij een servicetaak zonder actie (en zonder
  dossierstatus), fout bij een actie die de regelset niet kent. `PL-ROL` en
  `PL-STATUS`: de rol of status ontbreekt of staat niet in het zaaktype (fout);
  een andere rol dan de initiator krijgt geen koppeling (waarschuwing).
  `PL-ZAAKTYPE`: de e-dienst heeft niet precies één zaaktype. `PL-LEEG`
  (info): het proces heeft geen taken waar de regelset een koppeling voor maakt.
- **Afhankelijkheden**: het bpmn-artefact met dezelfde identifier en het
  dossierformulier. Omdat de identifier gelijk is aan die van het bpmn-artefact,
  telt voor de proceskoppeling alleen een afhankelijkheid die de soort noemt.
- **GPK**: `gehandicaptenparkeerkaart-beoordelen`, één koppeling (taak
  "Aanvraag beoordelen" → formulier `aanvraag-beoordelen`), gelijk aan het
  handwerk op `subtitles` na; `aanvraag-oppakken`, vier plugin-koppelingen,
  gelijk aan het handwerk op de plaatshouder voor de plugin en de velden van
  GZAC na. De lijst `activityIds` bij een bpmn-artefact in de e-dienst is
  daarmee overbodig en uit de GPK-e-dienst gehaald; de toets `BPMN-ACTIVITYID`
  blijft als losse controle.

Besluiten en achtergrond: docs/plans/2026-11-05 Servicetaken en dossierstatus
uit het model.

### 11.14 Bronnen als artefacten (2026-11-05)

Besluit Mark 05-11 (voorstel van INRICHTEN_VIZ in de Fundament-repo,
`docs/inrichtingsmodel-wijziging-bronnen.md`): de bronnen van de transformaties
komen als artefacten in het inrichting-register. Het register legt zo vast
waaruit een artefact is gemaakt, en kan van een bron met diagrammen een
tekening (SVG) maken. De exportstap levert de bronbestanden mee
(`transformatie/bronArtefacten.js`); de tekening maakt het registratiescript
met de render-API, niet de transformatie.

**Bronbestanden, versie 1.** Per e-dienst, in dezelfde zip als de artefacten,
vooraan:

| Soort | Formaat | Inhoud |
|---|---|---|
| `edienstmodel` | `omnium-edienstmodel-json` | het e-dienstmodel, zoals gelezen |
| `logisch-model` | `omnium-studio-json` | het canonieke model: elementen en diagrammen |
| `bpmn-bron` | `omnium-studio-json` | het BPMN-model: elementen en diagrammen |
| `dmn-bron` | `omnium-studio-json` | het DMN-model, met de beslistabel op het element `decision` |

- **Identifier** = de code van de e-dienst (`edienst.code` in het e-dienstmodel:
  `gehandicaptenparkeerkaart-aanvragen`, `aanvraag-voorbeeld`); de soort maakt
  hem uniek, en hij verandert niet als een diagram of map een andere naam
  krijgt. Leest een e-dienst meer dan één BPMN- of DMN-modelbestand, dan komt
  de naam van het bestand erachter. Zonder code: `BRON-CODE` (waarschuwing), de
  code komt dan uit de naam.
- **Bestand** `<identifier>.<soort>.artefact.json`, zelfde vorm als de andere
  artefacten, zonder doelcomponent (een bron wordt niet uitgerold).
- **`omnium-studio-json`** is een Studio-project met één profiel:
  `{formaat, versie, profielen: {<profiel-id>: {elements, diagrams}}}`, met de
  profiel-id's van een project (`diagram05`, `bpmnMotor05`, `dmnDrd05`). Dat is
  rechtstreeks de invoer van de render-API (`taal=studio`, docs/RENDER_API.md);
  de diagrammen staan in `profielen.<profiel-id>.diagrams`.
- **payloadHash** = sha256 over JCS van de payload. Er staat geen tijdstip in:
  dezelfde bron geeft dezelfde hash. De opmaak telt mee: een verschoven vakje
  is een andere bron. Omdat er één bron per profiel is, raakt een wijziging in
  een proces het logisch model niet.
- **Zelfstandig** (Mark 05-11): een bron bevat alles wat hij toont, ook
  elementen die uit een gedeeld domein geleend zijn. Elk canoniek element
  draagt zijn domein (`data.domein`), zodat te zien is wat eigen is en wat
  geleend.
- **Logisch model.** Draait de stap in de Studio op een map, dan is de bron het
  canonieke profiel van die map, met zijn diagrammen. Bij een gekozen
  V3-bestand (en in de CLI) komt hij uit V3, met alleen het diagram dat V3
  draagt.

**Op elk gegenereerd artefact.**

- `bronnen: [{soort, identifier, payloadHash}]`: het e-dienstmodel, en wat de
  soort verder leest (objecttype, formulier, dossierschema en dossierformulier
  het logisch model; bpmn en proceskoppeling het BPMN-model dat ze noemen; dmn
  het DMN-model en het logisch model; de dossierstatussen het logisch model en
  alle processen). Het register maakt er de relatie ArtefactBron van.
- `artefactHerkomst.bronmodelHash` blijft de hash van de hoofdbron zoals de
  regelset die las (V3, of het BPMN-/DMN-model). Bestaande herkomst verandert
  dus niet.
- Elke traceregel krijgt waar het kan `bronElementId` naast `bronGE`: het
  id van het element zoals de Studio en de tekeningen het kennen
  (`data-element-id`). Bij BPMN en DMN is dat het element-id in dat model, bij
  het canonieke model het Studio-id van het modelelement (gegevenselement
  bijvoorbeeld `GehandicaptenparkeerkaartAanvraag_GpkAanvraagKaart`). Een veld
  krijgt het id van zijn gegevenselement (de tekening heeft geen element per
  veld), een enumwaarde dat van haar enumeratie. Een naampad dat over een
  relatie loopt (`Aanvraag.AanvraagPartij.Partij.PartijNaam`) wijst naar het
  element aan het eind. Een pad met een naam van vóór een hernoeming (een ouder
  e-dienstbestand noemt nog `Aanvraag.AanvraagPartij`, nu `Aanvraagpartij`) vindt
  het element via zijn id; eerst gelden de huidige namen (`studioIdIndex`).
  De uuid van het modelelement gaat apart mee als
  `bronUuid`, als het model uuid's heeft (die krijgt het pas bij een V3-export
  uit de Studio).
  **Contractwijziging 08-11 (besluit Mark, keuze b):** tot 08-11 was
  `bronElementId` bij het canonieke model de uuid. Dat bleef leeg in project
  Inrichten (geen uuid's), en na een hernoeming (GehandicaptenparkeerkaartAanvraag
  → Gehandicaptenparkeerkaartaanvraag) vond Imprint de elementen niet meer op
  naam. Een element houdt zijn Studio-id bij hernoemen. Het besluit van 31-10
  (uuid = identiteit) blijft voor de delta-import en codegen; voor de link naar
  de tekening telt het Studio-id. Alleen de traceregels veranderen: payload,
  payloadHash, paden en bestandsnamen blijven gelijk, dus er is geen uitrol nodig.

**Nog niet (uitgesteld, besluit ligt later bij Mark).**

- Het canonieke model (CM) staat in Marks project los van de e-diensten, in
  domeinen; een logisch model van een e-dienst leent er alles of bijna alles
  uit. Het CM is dus van geen e-dienst en kan niet aan een e-dienstversie
  hangen. Of het een eigen bron per domein wordt, of uit het modelregister
  komt, is niet besloten.
- Een verwijzing naar een bron van een andere eigenaar. Lezen twee e-diensten
  hetzelfde modelbestand, dan krijgen ze elk een eigen bron met dezelfde
  payloadHash; daaraan is te zien dat het dezelfde is.
- BPMN en DMN uit de map lezen in plaats van uit gekozen bestanden. Dat volgt
  als er per e-dienst een map is, met mapjes voor het logisch model, de
  processen enzovoort (Mark 05-11). Een markering op een map die zegt welke
  e-dienst het is, bestaat nog niet; tot dan is de map waarop de stap draait de
  e-dienstmap.
- CMMN en een formulierdefinitie zijn nog geen bron van een transformatie; de
  referentielijsten en de bibliotheek met gegevenstypen gaan nog niet mee.

### 11.15 Referentielijst achter een relatie, en het versiebereik van het doel (2026-11-07)

**Aanvraagtype als relatie.** Besluit Mark 07-11 bij de doorloop van het
registermodel: een gegevenselement verwijst nooit naar een entiteit. Het veld
`AanvraagIdentificatie.aanvraagtype` (`$ref: Aanvraagtype`) is vervangen door
de relatie `AanvraagAanvraagtype → Aanvraagtype` (kardinaliteit 1, enkelvoudig,
niet materieel); `partijrol` blijft een veld. In het objecttype wil Mark het
aanvraagtype **met omschrijving**. Dat is geen nieuw motorwerk: de lezer
`v3Graaf` kende een ingebedde relatie zonder velden al (het doel wordt een
object met de gekozen velden, verplicht als de kardinaliteit met 1 begint). De
e-dienst kiest:

```json
"relaties": { "AanvraagAanvraagtype": { "als": "ingebed", "naam": "aanvraagtype" } },
"velden": [ "Aanvraag.AanvraagAanvraagtype.Aanvraagtype.AanvraagtypeGegevens.code",
            "Aanvraag.AanvraagAanvraagtype.Aanvraagtype.AanvraagtypeGegevens.omschrijving" ]
```

en krijgt `aanvraagtype: {code, omschrijving}` (object, verplicht; de velden
erin niet, zoals bij elk relatiedoel; de code houdt de lengte van AN40). De
projectie `referentielijsten.Aanvraagtype` vervalt; de verzoek-envelop houdt
`type` = de code uit de e-dienst. Dossierschema en -formulier volgen het
objecttype (geneste objecten kenden ze van `partijen`).

Nieuw in de lezer: elk veld draagt `entiteit` (van wie het is),
`referentielijst` (die entiteit is een referentielijst-item) en `sleutel`
(V3 `uniek: "entiteit"`). Daarmee herkent `formulierGraaf` de code van een
referentielijst-item achter een relatie en maakt er dezelfde keuzelijst van als
van een `$ref`-veld met projectie code (waarde = code, label = omschrijving).

- **Formulier GPK**: het aanvraagtype ligt vast; `vasteWaarden` zet code én
  omschrijving (`vast_aanvraagtype_code`, `vast_aanvraagtype_omschrijving`, in
  het geneste object `data.aanvraagtype`). Of Open Formulieren het
  tussenliggende object zelf aanmaakt, bevestigt FUNDAMENT op cg-test (bij een
  lijst deed het dat niet, §11.6).
- **Formulier aanvraag-voorbeeld**: de invuller kiest de code uit de
  keuzelijst; de omschrijving zet het formulier niet (ze hangt van de keuze af
  en is niet verplicht). Vullen uit de referentielijst is aan een ontvanger
  (aanvraagservice), niet aan het formulier.
- **Zaaktype**: de controle ZTT-AANVRAAGTYPE herkent de vaste waarde nu ook op
  het pad `….Aanvraagtype.<GE>.code`.
- De fixture `omnium-model-cg-test-v3.json` is de stand van Fundament f837496
  (met GpkKaartStatus, PartijNaam materieel en rijbewijsnummer); de
  `bronmodel.hash` van beide e-dienstmodellen is mee veranderd. Van die
  wijzigingen raakt alleen de relatie de artefacten: geen e-dienst leest de
  Kaart of PartijNaam.

**Versiebereik van het doel.** Besluit Mark 07-11 (via FUNDAMENT): `uitrol.ps1`
toetst vóór elke uitrol de draaiende componentversie tegen
`artefactIdentificatie.doelVersieRange`; het bereik per e-dienstversie leidt
de uitrol zelf af als doorsnede over de artefacten (dat leveren wij niet mee).
Het bereik hoort bij de regelset — het zegt tegen welke doel-API de schrijver
is gebouwd — en staat in `transformatie/doelVersie.js`, per doelcomponent:
openobject `^4.3`, openzaak `^1.31`, openforms `^4.0`, gzac `^13.50` (stand
cg-test 07-11). Elk gegenereerd artefact draagt het; een e-dienst kan het per
artefact overschrijven met `doelVersieRange`; onbekend doel = `*` (geen eis).
Bronnen (§11.14) krijgen geen bereik, ze worden niet uitgerold. Het
`OVERZICHT.md` toont per artefact de kolom *Doel* (component + bereik).

### 11.16 Export uit een Studio-project, en de referentielijst als veldtype (2026-11-08)

**Studio-project als bron.** Besluit Mark 07-11/08-11: de Studio is de bron,
V3 wordt afgeleid; in het register komen alleen de relevante stukken. Het
script `scripts/maak_inrichtingsexport.mjs` maakt de hele levering van een
e-dienst (artefacten, bronnen, OVERZICHT.md; dezelfde stap als de zip uit het
transformatiepaneel, `voerInrichtingsExportUit`) uit het Studio-project:

```
OMNIUM_TOKEN=omt_… node scripts/maak_inrichtingsexport.mjs --edienst gpk-edienst.json \
  --omnium https://omnium.fundament.common-ground-lab.nl --project Inrichten --map Domeinen \
  --referentielijst aanvraag-aanvraagtypen.json --referentielijst relatiebeheer-partijrollen.json \
  --bpmn gpk-processen.bpmn-model.json --bpmn gpk-beslissingen.dmn-model.json --uit <map>
```

- **Rechtstreeks uit Omnium** (Mark 08-11: "het best kijken ze in het model
  zelf, niet via een export"): het script leest de snapshot en de ops met een
  persoonlijk API-token (`OMNIUM_TOKEN`, of de naam in `--token-env`; Studio →
  Gebruikers → Mijn API-tokens), zoals de MCP. Op schijf kan ook:
  `--project <studio-project.json> [--ops <ops.json>]`.

- **Wat meegaat** (`transformatie/studioProject.js`): de genoemde mappen en
  domeinen (packages; `--map Domeinen`, `--map Overig/org-geo`, ook een pad),
  recursief door submappen en door wat onder een element hangt (het diagram
  GPK onder Gehandicaptenparkeerkaart). Daarbij wat die elementen nodig
  hebben, langs `bevat`, `compositie`, `generalisatie`, `gebruik` en
  `relatie`: GE's, ouders, gebruikte gegevenstypen en enumeraties, doelen van
  relaties. Een connector komt mee als beide uiteinden er zijn. De diagrammen
  zijn die in de genoemde mappen: met `--map Domeinen` krijgt de bron
  `logisch-model` van de GPK precies Aanvraag, GPK, Zorg en Partij (geen
  inrichting, Artefact, Component of het overzicht); 317 kB in plaats van
  551 kB. De tekening maakt het registratiescript met de render-API.
- **Snapshot + ops.** Het veld `inhoud` van GET /api/studio/projecten/<id> is
  een snapshot tot `tot_volgnummer`; latere wijzigingen staan alleen in het
  ops-log (`…/ops?vanaf=<tot_volgnummer>`, vanaf is exclusief, per pagina
  zolang `meer`). Het script speelt ze na met `ea/sidecarImport.js`
  (maakStand → speelOpsNa → bouwWerkbestand), zoals de MCP; met een
  projectbestand alleen als je `--ops` meegeeft.
- **`verplicht` uit goType.** Een V3 uit een opgeslagen project mist soms de
  V3.1-sleutels (`v31Sleutels` ontbreekt in `data.bron`; gemeld aan
  OMNIUM-UI). De lezer valt dan terug op de V3-regel van de adapter: een
  goType zonder `*` is verplicht.
- Met `--model <V3>` werkt het script ook op een V3-bestand (zoals de oude
  route). De tests lezen een kopie van het project als V3:
  `fixtures/cg-test/inrichten-domeinen-v3.json` (project Inrichten t/m op
  3113, map Domeinen); de e-diensten noemen die als `bronmodel` met de hash
  ervan. Het oude samengestelde model (`omnium-model-cg-test-v3.json`) blijft
  voor de tests van terugreis, delta-import en binding.

**Referentielijst als veldtype.** Sinds studio 0.34.0 kiest een veld de
items-relatie van een referentielijst als type (plan Referentielijst-
instanties §8): `Aanvraag.Aanvraagtype.type` met `$ref: "Aanvraagtype"`, de
items-relatie AanvraagtypeDefinitie → Referentielijst. De lezer (`v3Graaf`):

- een `$ref` noemt een entiteit of een items-relatie; bij een items-relatie is
  het doel het item (AanvraagtypeDefinitie). De projectie in de e-dienst mag
  de relatie of het item noemen;
- `als: "code"`: zoals een `$ref` naar een entiteit (Partijrol);
- `als: "ingebed"` (of de e-dienst kiest velden onder het veld): een object
  met de gekozen velden van het item, onder `naam` uit de projectie; dezelfde
  vorm als de relatie van §11.15, dus `aanvraagtype: {code, omschrijving}`.
  Paden: `Aanvraag.Aanvraagtype.type.AanvraagtypeDefinitie.AanvraagtypeGegevens.code`;
- het formulier zoekt de items onder de naam van de lijst, het item of de
  items-relatie (`Aanvraagtype` bij AanvraagtypeDefinitie).

**E-diensten (08-11).** Mark zette ook Partijrol om: item PartijrolDefinitie,
items-relatie Verzoekpartijrol, instantie Verzoekpartijrollen (later ook
Zaak- en Taakpartijrollen); het aanvraagtype is de GE AanvraagAanvraagtype met
het veld `type`. De e-diensten volgen: paden
`Aanvraag.AanvraagAanvraagtype.type.AanvraagtypeDefinitie.AanvraagtypeGegevens.code`
en `.omschrijving`, projectie `referentielijsten.Aanvraagtype: {als:
"ingebed", naam: "aanvraagtype"}` en `Verzoekpartijrol: {als: "code"}`; de
lijst heet in de e-dienst Verzoekpartijrol (testbestand
`relatiebeheer-verzoekpartijrollen.json`). ZTT-AANVRAAGTYPE herkent het nieuwe
pad.

Proef 08-11, live uit Omnium op Fundament: formulieren, zaaktype en
GZAC-bundel gelijk aan de levering van 07-11; objecttypen en dossierschema
alleen met de nieuwe beschrijving van `aanvraagtype` uit het model.

**Na de rebuild (08-11, schema-versie 6).** FUNDAMENT bouwde het register op
cg-test opnieuw uit het project Inrichten (versie 28, t/m op 3426). Mark
hernoemde daarbij ook GE's en entiteiten, en de e-diensten volgen:

| Was | Nu |
|---|---|
| AanvraagtypeDefinitie / AanvraagtypeGegevens | Aanvraagtypedefinitie / Aanvraagtypegegevens |
| PartijrolDefinitie / PartijrolGegevens | Partijroldefinitie / Partijrolgegevens |
| AanvraagIdentificatie, AanvraagIndiening, AanvraagBijlage | Aanvraagidentificatie, Aanvraagindiening, Aanvraagbijlage |
| GE AanvraagStatus, enum AanvraagStatus | GE AanvraagAanvraagstatus, enum Aanvraagstatus |
| GehandicaptenparkeerkaartAanvraag | Gehandicaptenparkeerkaartaanvraag |
| GpkKaartGegevens / GpkKaartStatus | GpkGegevens / GpkStatus (enum Parkeerkaartstatus) |

- **Referentielijst = instantie.** De e-dienst noemt per lijst de bron (het
  pad van de item-entiteit), de `instantie` en het `lidmaatschap` (de meervoud
  van de items-REL):
  `"Verzoekpartijrol": {"bron": "register: /full/partijroldefinities",
  "instantie": "Verzoekpartijrollen", "lidmaatschap": "verzoekpartijrollen"}`.
  `leesReferentielijst` (inrichtingsRegister.js) zoekt het id van de instantie
  op in `/full/referentielijsten/referentielijsten` (naam onder
  `referentielijstnamen`) en houdt alleen de items met een voorkomen met dat
  `referentielijst_id`: zonder afvoer, aanvang uiterlijk op de peildatum, geen
  einde vóór de peildatum (einde = laatste geldige dag, inclusief; een
  afgevoerde aanvang of einde telt niet). De opties-route van de API filtert
  een `$ref` naar een items-REL (nog) niet (400). Een meegegeven bestand is al
  de lijst en wordt niet gefilterd.
- **Gegevens-GE.** Het item heeft nu `aanvraagtypegegevens` in plaats van
  `aanvraagtype_gegevens`; de lader neemt de sleutel die op `gegevens` eindigt.
- **De property `bijlagen` blijft.** De GE Aanvraagbijlage kreeg het meervoud
  `aanvraagbijlagen`; zonder meer zou de lijst in objecttype, formulier,
  documentdefinitie en de BPMN/DMN-pointers `aanvraagbijlagen` heten. De
  projectie zet `namen: {"Aanvraag.Aanvraagbijlage": "bijlagen"}`, zodat het
  contract met Open Formulieren, Objecten-API en GZAC gelijk blijft.
- ZTT-AANVRAAGTYPE herkent ook `…Aanvraagtypedefinitie.Aanvraagtypegegevens.code`.

Proef 08-11, live uit Omnium t/m op 3441 (op 3441 kreeg de relatie
GpkKaartAanvraag het hernoemde doel; de rebuild t/m 3426 had nog de oude
naam): formulieren, zaaktype, BPMN, DMN en GZAC-configuratie gelijk aan de
levering van 08-11 ochtend. De objecttypen en het dossierschema verschillen
alleen in de beschrijving van `partijen` en de titel van het GPK-schema.

Open: de instantie Aanvraagtypen heeft in het project nog geen domein
(Verzoekpartijrollen wel: relatiebeheer). De levering haalt de lijsten nog uit
bestanden; uit het register lezen kan de Studio (haalJson), het script nog niet.

**Generiek behandelen met berichten (08-11, voor de demo).** Mark koos berichten
in plaats van een call activity (die maakt het dossier in GZAC onexporteerbaar)
en vroeg de processen direct in het project te zetten. In het project Inrichten
(ops 4409–4412, via POST …/ops, nooit PUT) staan nu:
- **Aanvraag oppakken**: na Status Ontvangen zet "Beoordelingsproces bepalen"
  (`zetVariabelen`) `beoordelingsbericht = gehandicaptenparkeerkaart-beoordelen-gevraagd`,
  daarna werpt het `behandeling-gevraagd`.
- **Aanvraag behandelen** (Marks tekening, omgezet): start op
  `behandeling-gevraagd`, werpt `${beoordelingsbericht}`, wacht op
  `beoordeling-afgerond` en kiest op `uitkomst`: Stel beschikking op, Wijs af, of
  "Vraag aanvulling bij klant" (portaaltaak, formulier `aanvulling-gpk`) en terug
  naar het beoordelen. De pool Klantportaal blijft notatie; de dubbele verborgen
  verbindingen en het vangende "Taak uitgevoerd (klant)" zijn weg.
- **Gehandicaptenparkeerkaart beoordelen**: na Aanvraag beoordelen zet
  "Uitkomst vastleggen" `uitkomst` uit het behandelveld `beoordeling`
  (toegekend, afgewezen, aanvulling); het einde werpt `beoordeling-afgerond`
  (correlate op de business key).

De e-dienst noemt de processen als `bron.model: "project:bpmnMotor05"`; het
script biedt elk niet-canoniek profiel van het project zo aan, de Studio neemt het
uit de geladen store, en een gekozen bestand met die naam gaat voor (de tests
gebruiken de kopie `inrichten-bpmn.bpmn-model.json`). Nieuw in de e-dienst: het
bpmn-artefact en de proceskoppeling `aanvraag-behandelen`, de taakformulieren
`beschikking-opstellen` en `afwijzing-opstellen` met de behandelvelden
`beschikkingToelichting` en `afwijzingReden`. De schrijver (regelset bpmn-naar-gzac
0.8.0, berichten, `zetVariabelen`, pools, portaaltaak) is van OMNIUM-UI. Open: de
portaaltaak vraagt op cg-test het objecttype taak, objectbeheer en de
pluginconfiguratie (FUNDAMENT); er is nog geen klantportaal.

### 11.17 Vervolg

1. Formulier: machtigen (gemachtigde + subject) en eHerkenning; de documenttitel
   van een bestandscomponent uit het label (FUNDAMENT 30-10).
2. Zaaktype: termijnen en resultaten in het model (bv. bij het aanvraagtype)
   zodra meer e-diensten ze delen; nu letterlijk in de e-dienst.
3. BPMN: lanes (rollen → candidateGroups), boundary events, ad-hoc subproces;
   het generieke beoordeelproces met call activity naar het specifieke deel;
   een smallere variabelenoverdracht per bericht (§11.11).
4. Dossier: Beslissing en Beschikking in het canonieke model (docs/plans/
   2026-10-30), zodat de behandelvelden (§11.9) uit het model komen; labels als
   modeleigenschap.
5. Server-side draaien: dezelfde modules in een Node-runner (render-svc-patroon),
   geen Go-port. Kan `transformatie/inrichtingsExport.js` ongewijzigd aanroepen.
6. Studio: registreren vanuit de browser (schrijfkant van §11.10) zodra BACKEND
   een service-account en CORS voor de app-origin heeft; daarna een modeltaal
   voor de e-dienst (stap c) en het formulierdiagram als bron (stap d).
7. Studio als bron (Mark 31-10): het canonieke model, het BPMN-model en het
   DMN-model in een Studio-project; de fixtures zijn dan kopieën voor de tests.
   De beslistabel heeft daarvoor een bewerkscherm aan het element `decision`
   nodig (§11.12).
8. Zaakgericht werken als aanvulling op het BPMN-profiel: de acties van een
   servicetaak (§11.13) staan nu als optioneel veld in het profiel zelf. De
   status- en roltypen van het zaaktype als model, zodat een taak er via de
   uuid naar verwijst en de statussen van de zaak uit dezelfde lijst komen als
   die van de aanvraag (Mark 05-11: later).

### 11.18 Werkplaats: generatie, modelvelden en neutraal formulier (2026-11-09)

Drie aanvullingen voor de werkplaats per dienst (Fundament `docs/werkplaats-plan.md` §4A, §5.3, §5.6, §5.8;
akkoord Mark 09-11). Geen payload van een bestaand artefact verandert; de payloadHash blijft gelijk.

**Generatie aanwijsbaar (§5.6).** `voerInrichtingsExportUit({…, generatie})` zet in `artefactHerkomst` van
elk artefact en elke bron:

| Veld | Register (ArtefactHerkomst) | Waarde |
|---|---|---|
| `generatie` | AN40 | label van de levering; de CLI neemt `--generatie`, anders de naam van de `--uit`-map (bv. `2026-11-08g`) |
| `studioProjectId` | AN200 | het Studio-project waaruit gelezen is (bij een branch: het afgeleide project) |
| `totVolgnummer` | Geheel | het volgnummer t/m waar de ops gelezen zijn |

Alleen bekende velden komen mee (een export uit een V3-bestand heeft geen project). OVERZICHT.md noemt ze ook.
Het register kent de drie velden pas na een modelwijziging plus rebuild (FUNDAMENT); tot dan negeert de
registratie ze. Twee generaties vergelijk je op `bronElementId` en payloadHash, niet op tijdstippen.

**Modelvelden: gekozen of weggelaten (§5.3).** De bron `edienstmodel` krijgt traceregels (zijn payload blijft de
e-dienst): per veld van elk gegevenselement, elke relatie en entiteit `regel: "modelveld"`, per enumwaarde
`regel: "modelwaarde"`, met

- `bronGE` = naampad (`Eigenaar.GE.veld`, `Enumeratie.waarde`), `bronElementId` = Studio-id van het element (een
  veld heeft geen eigen id);
- `actie` = `gekozen` als een gegenereerd artefact het leest (een traceregel met dat `bronElementId` en die
  veldnaam als laatste deel van `bronGE`), anders `weggelaten`. Een enumwaarde is gekozen als een gekozen veld de
  enumeratie als type heeft (`enumNaam`);
- `doelPad` = de soorten artefacten die het lezen (`dossierschema, formulier, objecttype`), `-` als geen. Wélk
  artefact staat in diens eigen traceregels.

Per e-dienst, niet per artefact (INRICHTEN_VIZ: genoeg voor Fase A).

**Neutrale formulierbeschrijving (§5.8, contract 0.1).** Bij elk formulier van de e-dienst maakt de bundel een
artefact `formulier-neutraal` met dezelfde identifier (`<id>.formulier-neutraal.artefact.json`), formaat
`omnium-formulier-json`, `doelcomponent: null` (niet uitgerold), `doelVersieRange: "^0.1"`, bronnen
`edienstmodel` + `logisch-model`. Het komt uit hetzelfde plan als de Open Formulieren-export
(`transformatie/neutraalFormulier.js`, naast `openformsSchrijver.js`); WordPress/OWC en Nextcloud Forms kunnen er
later uit volgen. De voorbeeldweergave van de werkplaats (IMPRINT-CORE, `fromNeutraal()`) leest het.

```jsonc
{
  "versie": "0.1",
  "formulier": { "key": "<slug>", "naam": "…", "inloggen": ["digid"], "inleiding": "…", "verzendtekst": "…" },
  "stappen": [
    { "key": "<slug>", "titel": "…", "vragen": [
      { "key": "soort", "label": "…", "hulptekst": "…",
        "type": "tekst|tekstvak|email|telefoon|getal|datum|datumtijd|vinkje|keuze|bestand|anders",
        "verplicht": true,
        "keuzes": [{ "waarde": "bestuurder", "label": "Bestuurder" }],   // keuze
        "keuzeWeergave": "rondjes|lijst",                                // keuze: enum → rondjes, referentielijst → lijst
        "voorwaarde": { "vraag": "<key>", "gelijkAan": true, "toon": false }, // toon ontbreekt = tonen als …
        "tekst": { "maxLengte": 200, "patroon": "…" },
        "getal": { "decimalen": 0 },
        "bestand": { "typen": ["image/jpeg"], "verkleinTot": { "breedte": 600, "hoogte": 800 }, "titel": "Pasfoto" },
        "bron": { "pad": "Gehandicaptenparkeerkaartaanvraag.GpkAanvraagKaart.soort", "elementId": "<Studio-id>" },
        "formio": "<type>"                                               // alleen bij type anders
      } ] }
  ]
}
```

Regels: optionele eigenschappen ontbreken, nooit `null`; de volgorde is die van de inwoner; `gelijkAan` houdt het
type uit de e-dienst (een vinkje: `true`); `inleiding` en `verzendtekst` komen uit `inleiding`/`verzendtekst` van
het formulier in de e-dienst. De traceregels hebben `doelPad` = `/stappen/i/vragen/j`, en `bron.elementId` is
altijd gelijk aan het `bronElementId` van die traceregel. Een groep met geneste vragen (`type: "groep"`,
`vragen[]`) volgt als de GZAC-schermen neutraal worden.

### 11.19 Het e-dienstformulier als FormulierDefinitie (2026-11-10)

Besluit Mark 10-11 (Fundament `docs/werkplaats-plan.md` §5.11): de stappen en vragen van een
e-dienstformulier staan niet meer in de e-dienst-JSON (`formulier.stappen`) maar in een Omnium
**FormulierDefinitie** (FD) in het Studio-project, Studio-profiel `formulierdiagram` (het diagramtype heet `formulier`, het profiel in het project `formulierdiagram`; ops gaan naar store `model:formulierdiagram`), in een map per e-dienst
(`E-diensten/<dienst>`). De werkplaats bewerkt die FD per vraag (op de branch van de dienst); de
generator leest hem. Het FD-formaat met de uitbreidingen voor e-diensten (stap, key, verplicht,
elementId, vorm `bestand`, invoegen) staat in `FORMULIERDEFINITIES.md` §2.6 (OMNIUM-UI, studio 0.37.0).

**In de e-dienst** wijst het formulier naar de FD in plaats van stappen te noemen:

```json
{ "identifier": "gehandicaptenparkeerkaart-aanvragen", "soort": "formulier", …,
  "formulierDefinitie": { "model": "project:formulierdiagram", "code": "gehandicaptenparkeerkaart-aanvragen" },
  "inloggen": ["digid"], "registratie": { … } }
```

Naam, inloggen en registratie (vaste waarden, uit de inlog, bij afronden, variabelen van Open
Formulieren) blijven in de e-dienst: dat zijn instellingen van het doel, geen vorm van het formulier.

**Lezen** (`transformatie/fdFormulier.js`): `fdsUitProfiel` splitst het profiel per formulier
(op `code`), `formulierModelNaarLayout` (profiel-adapter) geeft de layout, `losInvoegingenOp`
(`shared/formulierInvoegen.js`) voegt sjablonen in, en `fdNaarStappen` maakt er de stappen van die
formulierGraaf al kent. `voerInrichtingsExportUit({…, formulierDefinities})` vervangt de stappen
vóór het genereren; het e-dienstmodel (de bron) is dan de e-dienst mét die stappen. CLI en
Studio-activiteit lezen de FD's uit het project, net als de processen (`project:<profiel>`).

| FD | e-dienst (stappen) |
|---|---|
| `stap {key, label}` | stap `{slug, naam}`; zonder stappen is het hele formulier één stap |
| `veld {key, label, beschrijving, verplicht, elementId, veld}` | vraag `{key, label, toelichting, verplicht, veld}`; `veld` = naampad uit **elementId** + veldnaam |
| `conditioneel {conditie: {veld, op: "==", waarde}, dan}` | `toonAls {<key van dat veld>: waarde}` op elke vraag erin |
| `lijst {bron, min: 1, max: 1}` met vaste rij-waarden | de vragen erin op rij 0 (zo wijst de FD de bijlage "pasfoto" aan) |
| vorm `bestand` + `vormConfig {accept, resizeTo, documentTitle}` | `component: "file"`, `bestand {typen, verkleinTot, registratie.titel}` |
| vorm `text-area` / `radio-group` / `combobox` | `component` textarea / radio / select |

Wat het e-dienstformulier nog niet kent, meldt de lezer: een voorwaarde met een andere operator dan
`==` (FD-CONDITIE), een lijst met meer dan één rij (FD-LIJST, herhaalbare groep), een vaste waarde
buiten een lijst (FD-VAST), een element zonder elementId (FD-ELEMENT); een FD die de e-dienst noemt
maar die er niet is, is een fout (FD-ONTBREEKT). Het veldpad in de FD (`ENT.rol.veld`, rol =
JSON-rolnaam = meervoud van het GE) is leesbaarheid; een geërfd GE staat onder zijn eigenaar
(`Aanvraag.aanvraagbijlagen.documentUrl`, BACKEND 10-11). De identiteit is `elementId`.

**Omzetten** (eenmalig, en de toets): `stappenNaarFd(keuzes, {core, studioIds})` maakt van de
stappen van een e-dienst een FD-layout. Voor GPK geldt: stappen → FD → stappen is gelijk, en de
export uit de FD geeft voor elk artefact dezelfde payloadHash als uit de JSON (`fdFormulier.test.js`).

## 12. Losse export naar open standaarden: ArchiMate, BPMN, DMN (2026-12-02)

Aanleiding: de exit-garantie. Een gebruiker moet zijn modellen zonder ons kunnen meenemen in het
uitwisselformaat van de taal zelf. Voor ArchiMate bestond alleen de import; BPMN en DMN gingen
alleen als inrichtingsartefact voor een engine de deur uit (§11.11, §11.12), gebonden aan een
e-dienst. Deze drie exports staan in **Modelleren ▸ Transformeren ▸ Exporteren** en vragen niets
anders dan een map.

| Export | Schrijver (puur) | Aansluiting | Uitvoer |
|---|---|---|---|
| ArchiMate-model → ArchiMate Model Exchange | `diagramprofielen/archimate/exchange/schrijfExchange.js` | `archimateExport.js`; wiring `studio/activities/archimateTransformaties.js` | één `.xml` voor de map |
| BPMN-model → BPMN 2.0 XML | `transformatie/bpmnXmlSchrijver.js` (zonder engine-regelset, `volledig`) | `diagramprofielen/bpmn/bpmnXmlExport.js`; wiring `bpmnDmnTransformaties.js` | één `.bpmn` per diagram (het diagram van een subproces zit in het bestand van zijn ouder); meer diagrammen in een zip |
| DMN DRD-model → DMN XML | `diagramprofielen/dmn-drd/drdXmlSchrijver.js` | `dmnXmlExport.js`; wiring `bpmnDmnTransformaties.js` | één `.dmn` voor de map |

### 12.1 ArchiMate Model Exchange

De terugweg van `parseExchange.js` + `naarCoreModel.js`. Namespace `…/archimate/3.0/` met het
3.1-schema als `schemaLocation`, zoals Archi schrijft.

- **Elementen en relaties**: de omgekeerde typetabel van de import (`typeMapping.js`); een junction
  wordt `AndJunction` of `OrJunction` naar `data.soort`; `toegang` → `accessType`, `invloed` →
  `modifier`. Een relatie mag een relatie als uiteinde hebben.
- **Wat een eerdere import bewaarde** (`data.exchange`) gaat terug: de oorspronkelijke identifier,
  meertalige namen en de properties met hun definities. Is de naam of beschrijving in Omnium
  gewijzigd, dan wint die, in de exporttaal (optie `taal`, standaard `nl`).
- **Identifiers** zijn `xs:ID`'s: een id die geen NCName is (bv. `amx:…` of een id die met een
  cijfer begint) krijgt een voorvoegsel en wordt uniek gemaakt over het hele bestand.
- **Views**: een node per voorkomen (positie, maat, vulkleur uit `data.kleur`), een connection per
  zichtbare relatie tussen twee voorkomens (`connectorVoorkomens` kiest het paar,
  `verborgenConnectoren` laat haar weg), knikpunten (`data.knikken`) als bendpoints. Een notitie
  wordt een `Label`, een kader een `Container`, een notitielijn een kale `Line`.
- **Niet-negatieve coördinaten**: het schema staat geen negatieve x/y toe. Een view met negatieve
  posities schuift als geheel op; de onderlinge afstanden blijven gelijk.

- **Nesting in de view** (03-12): een node die geheel binnen een andere ligt, staat in het bestand
  ín die node (de kleinste die hem omvat); coördinaten blijven absoluut. Het model kent geen
  nesting op het diagram, dus de plek op het diagram bepaalt het. Een notitie of junction omvat
  niets. Een voorkomen uit een eerdere import dat niet verplaatst is, houdt de nesting uit de bron
  (de import bewaart `exchange.ouder` op het voorkomen), ook als het daar los over een andere node
  lag. Optie `nesting` uit schrijft alles naast elkaar.
- **Mappen** (`organizations`, 03-12). De export neemt de submappen van de bronmap mee (optie
  `submappen`): één bestand met de inhoud van de map en alles eronder, ook de relaties tussen
  elementen uit verschillende mappen. Een **view** staat in het bestand in de map van het project
  waarin het diagram staat (het pad van mapnamen onder de bronmap). Een **element of relatie**
  staat in de map uit een eerdere import (`exchange.map`) en anders in de map van het project. Die
  volgorde is bewust: in het project volgt een element zijn diagram en staat het dus altijd in de
  map van dat diagram, terwijl Archi elementen in eigen mappen ordent; zo blijft de indeling van
  het bronpakket behouden. Wat direct in de bronmap staat en geen map uit een import heeft, krijgt
  geen item: het ontvangende pakket zet het in zijn standaardmap.
- **Mappen bij de import** (optie `mappen`, standaard aan): een view en een element zonder view
  komen in een submap van de doelmap met de naam uit het bestand (een bestaande submap met die
  naam wordt hergebruikt). Elementen op een view volgen hun diagram in de boom; hun map uit het
  bestand blijft bewaard als bronmetadata.

Getoetst op de GEMMA-doelarchitectuur (98 views, 1108 elementen): import → export geeft dezelfde
nesting (1723 geneste nodes) en dezelfde mappen (2533 verwijzingen) als de bron, en het bestand is
geldig tegen het schema.

Niet mee, elk met een melding of bewust: elementtypen die ArchiMate niet kent (superprofiel) en
lijnstijlen. Verplaatst iemand in het project een geïmporteerd element naar een andere map, dan
schrijft de export nog steeds de map uit de import.

### 12.2 BPMN 2.0 XML

Geen tweede schrijver: `schrijfBpmn` heeft een modus **`volledig`** (03-12), alleen zonder
engine-regelset. De aansluiting roept hem per diagram aan, met de naam van het diagram als
process-id. Het type van een data-object gaat mee als de naam van het element waarnaar het verwijst.

Zonder `volledig` is de uitvoer die voor een engine (§11.11): pools, lanes, message flows en
notities zijn daar notatie, en dat blijft zo. De uitvoer voor een engine is door deze wijziging
niet veranderd: op alle BPMN-fixtures, met en zonder regelset, zijn XML, meldingen en id's
byte-gelijk aan die van vóór de wijziging (33 vergelijkingen).

Wat `volledig` schrijft:

| In het model | In het bestand |
|---|---|
| pool | `participant` in een `collaboration`; heeft de pool inhoud, dan een eigen `process` (`processRef`); een lege pool is een black box |
| lane (ook genest) | `laneSet`/`lane` met `flowNodeRef` per lid; een geneste lane in een `childLaneSet` |
| boundary event (`data.randVan`) | `boundaryEvent` met `attachedToRef`, `cancelActivity="false"` als hij niet onderbreekt, en zijn event-definitie; het hoort in het proces en de lane van zijn gastheer |
| message flow | `messageFlow` in de collaboration, tussen knopen of pools |
| notitie en notitie-lijn | `textAnnotation` en `association` (de notitie is de bron), in de collaboration of in het proces |
| data-object, data store, data-lijn | zoals §11.11, nu in het proces van hun pool |
| subproces met een eigen diagram (`gedragDiagramId`) | de inhoud staat ín het `subProcess`; het subproces staat samengevouwen op het diagram van zijn ouder en zijn inhoud op een eigen `BPMNDiagram` (het vlak wijst naar het subproces, zoals bpmn.io dat doet) |

- **Processen en id's.** Elementen buiten elke pool vormen het proces met het gevraagde id; staat
  alles in pools, dan krijgt de pool met de meeste stroomelementen dat id en de andere pools een id
  uit hun naam. Een sequence flow die een pool- of subprocesgrens kruist is geen geldige BPMN en
  wordt met een melding overgeslagen.
- **De id's uit de XML blijven staan**, ook met hoofdletters (de engine-uitvoer schrijft kleine
  letters). De regelset van de import (versie 4) bewaart daarvoor `bpmnId` ook op een boundary
  event, pool, lane, notitie en message flow, en **`bronId`** op een gateway, subproces en
  data-element. `bronId` leest alleen de losse export: zo krijgt een rondreis dezelfde id's zonder
  dat de id's in de uitvoer voor een engine veranderen.
- **Diagramlaag.** Een boundary event staat in het model relatief aan zijn gastheer; BPMNDI krijgt
  de plek op het vlak. Pools en lanes zijn horizontaal. Het diagram draagt zijn naam.

**Import bijgewerkt** (nodig voor de rondreis): een `BPMNDiagram` met alleen de inhoud van een
subproces gaf er een leeg hoofddiagram bij (`planNaarCoreModel.js`); een notitie in een subproces
kwam op het hoofddiagram (`bpmnXml.js`); een boundary event met een bericht verloor de berichtnaam
(regelset).

Niet mee, met een melding: een pool of lane binnen een subproces, een boundary event zonder
gastheer op het diagram, een message flow zonder pools, en een data-lijn naar iets anders dan een
activiteit. Een conditie die geen CEL is gaat ongewijzigd door (melding `BPMN-CONDITIE`). Bij een
import worden event-subprocessen, groepen en choreografieën niet gelezen; die komen dus ook niet
terug.

### 12.3 DMN XML (het hele DRD)

`dmnArtefact.js` schrijft één beslissing met haar keten, en eist een e-dienst en een objecttype.
`schrijfDrd` schrijft het model zoals het is: elke beslissing (ook zonder tabel, met `question` en
`description`), invoergegevens, business knowledge models, kennisbronnen, de drie soorten
requirements bij het element dat ze draagt, notities als `textAnnotation` met een `association`,
en per diagram een `DMNDiagram` met vormen en lijnen (knikpunten als waypoints).

Een beslissing met een beslistabel krijgt haar `decisionTable` van dezelfde code als het artefact:
`schrijfBeslistabel` is daarvoor uit `schrijfBeslissing` gehaald (`transformatie/dmnXmlSchrijver.js`;
de uitvoer van het artefact is byte-gelijk gebleven). Invoerexpressies gaan dus van CEL naar FEEL,
en een kolom die het resultaat van een andere beslissing leest, heet naar de uitvoer daarvan.

Id's komen uit de naam (de import bewaart de id's uit de XML niet): een rondreis geeft dezelfde
inhoud met andere id's. Kaders (`boundary`) en kleuren gaan niet mee; een verbinding die DMN niet
kent (bv. een knowledge requirement vanaf een invoergegeven) wordt gemeld en overgeslagen.

**Lezer bijgewerkt**: DMN schrijft de uiteinden van een `association` als kind
(`<sourceRef href="#id"/>`); de lezer (`dmnXml.js`) las alleen het attribuut (de BPMN-vorm, zoals in
de fixture). Hij leest nu beide.

### 12.4 Toetsen

- **Rondreis** per formaat (import → export → import geeft hetzelfde model, zonder ids):
  `schrijfExchange.test.js` (alle vier de Exchange-fixtures), `drdXmlSchrijver.test.js`
  (`kredietbeoordeling.dmn`), `bpmnXmlExport.test.js` (de GZAC-processen: dezelfde knopen en
  stromen als de bron) en `bpmnRondreis.test.js` (`bestelling.bpmn`: pools, lanes, boundary event,
  subproces, message flow, notitie en data; hetzelfde model en dezelfde id's).
- **bpmn.io**: de uitvoer van `bestelling.bpmn` is op 03-12 gelezen met bpmn-moddle (de parser van
  bpmn.io en Camunda Modeler): geen waarschuwingen, geen losse verwijzingen. Handmatig, zoals de XSD.
- **XSD**: de uitvoer van de fixtures en van een eigen model per formaat is op 02-12 gevalideerd
  tegen de officiële schema's (ArchiMate 3.1 `archimate3_Diagram.xsd`, DMN 1.3 `DMN13.xsd`,
  BPMN 2.0 `BPMN20.xsd`) met lxml: alle geldig, op 03-12 opnieuw voor de volledige BPMN. Dat is een handmatige controle; de
  suite draait haar niet (de ArchiMate-schema's staan in `model-exchange/import/`, die van DMN en
  BPMN niet in de repo).
- **In de Studio**: `tests/e2e/85-studio-export-archimate-bpmn-dmn.spec.js` importeert elk formaat
  en exporteert het via het paneel (download).

Niet beproefd: het inlezen van de uitvoer in Archi, Camunda Modeler of Sparx EA zelf.

**Import gerepareerd (03-12): geneste nodes staan absoluut.** De import telde bij een geneste node
de positie van de ouder op. Het Exchange-formaat geeft elke node zijn plek op de view; in de
GEMMA-doelarchitectuur uit Archi liggen alle 1723 geneste nodes met hun eigen coördinaten binnen
hun ouder. Geneste nodes kwamen daardoor verschoven binnen. `naarCoreModel.js` neemt de
coördinaten nu zoals ze zijn; de fixture `voorkomens-label-container.xml` is daarop aangepast.
Een model dat eerder is geïmporteerd houdt zijn verschoven posities; opnieuw importeren herstelt ze.
