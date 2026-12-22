# Studio — geïntegreerde werkbank (VS Code-stijl)

> Toegevoegd: 2026-06-17. Route: `/studio` (build: `/viz/react/studio.html`).
>
> **Code review (2026-06-30):** zie [`STUDIO-code-review-2026-06-30.md`](STUDIO-code-review-2026-06-30.md)
> voor bevindingen over onderhoudbaarheid, dubbelingen, veiligheid en toegankelijkheid.
>
> **Actuele integrale review (2026-09-30):** zie
> [rapport en roadmap](reviews/2026-09-30-omnium-integrale-review.md) voor de huidige
> backend-/Studio-bevindingen, roundtrips, performance en positionering. De normale
> Go-suite en 718 expliciet gestarte frontendtests slagen; SVG-veiligheid,
> dirty/undo, opslagconflicten, map-import en toetsenbordmenu's vragen vervolgwerk.
> Voor nieuwe lezers: [Omnium walkthrough](OMNIUM_WALKTHROUGH.md).
>
> **Verslag Studio 0.5 (2026-07-04):** zie [`STUDIO-05-verslag.md`](STUDIO-05-verslag.md)
> voor het complete overzicht van fase 0 t/m de meta-editor (architectuur,
> screenshots, stand van zaken).
>
> **Plan Studio 0.5 (2026-07-02):** zie [`STUDIO-05-diagramcore-plan.md`](STUDIO-05-diagramcore-plan.md)
> voor het voorstel om de UML-editor te veralgemeniseren naar een configureerbare
> diagram-kern (diagramcore + profielen), parallel naast de huidige versie.

De **Studio** is een geïntegreerde werkbank die de losse functie-pagina's onder één
VS Code-achtige schil brengt: een uitbreidbare **iconenbalk** links (activity bar) en
centrale werkvlakken met een uniforme UX (links een tree-browser, rechts een
eigenschappen-paneel, beide *auto-hide*).

## Waarom

De frontend had losse full-page apps (`ide.html`, `dmn-demo.html`, `bpmn-demo.html`,
`bericht-demo.html`, …). Elk met een eigen indeling. De Studio voegt ze samen tot
één werkbank met consistente bediening, terwijl de onderliggende modules
(`dmn/`, `bpmn/`, `bericht/`, `umleditor/`, …) **code-technisch gescheiden blijven**.

## Hoe de pagina's hierin passen

De losse pagina's worden **geen losse pagina's meer**, maar **activiteiten** binnen de
werkbank. De scheiding blijft netjes via een dun *contract*:

- Elke functie levert een **activiteit-descriptor** aan (`id`, `label`, `icon`, slots).
- De shell (`StudioShell`) kent alleen dat contract — niet de interne werking.
- De echte editor-componenten (DmnTableEditor, BpmnEditor, BerichttypeEditor,
  IdePage, ModelPicker …) blijven **onveranderd** in hun eigen module en worden
  hergebruikt als slot-inhoud.

De oude standalone HTML-pagina's (`dmn-demo.html`, enz.) blijven bestaan voor directe
links; ze delen dezelfde onderliggende componenten, dus er is geen duplicatie.

## Architectuur

```
src/studio/
  activityRegistry.js     ← uitbreidbaar register (registreer + ophalen)
  useStudioStore.js       ← Zustand: actieve activiteit + paneel-stand (persist)
  icons.jsx               ← inline SVG-iconenset (uitbreidbaar)
  ActivityBar.jsx         ← verticale iconenbalk (leest het register)
  SidePanel.jsx           ← inklapbaar/auto-hide zijpaneel (links én rechts)
  StudioShell.jsx         ← de schil: menubalk + activity bar + topbar + 3 regio's
  MenuBar.jsx             ← applicatie-menubalk bovenin (Bestand, Beeld, …, Help)
  buildMenus.js           ← stelt de menu's samen (standaard + per activiteit)
  menuBus.js              ← ontkoppelde event-bus voor activiteit-menu-acties
  studio.css              ← thema-bewuste opmaak (data-studio-theme)
  activities/
    index.jsx             ← registreert alle activiteiten (= iconvolgorde)
    PlaceholderActivity.jsx← fabriek voor nog-te-bouwen functies
    umlActivity.jsx        ← UML-IDE (fullMain: IdePage)
    dmnActivity.jsx        ← DMN-beslistabellen met DRD/Tabel-tabs + tree browser
    bpmnActivity.jsx       ← BPMN-processen (bpmn.io)
    berichtActivity.jsx    ← berichtdefinities
src/pages/StudioPage.jsx  ← instappunt (importeert activiteiten + css)
studio.html               ← Vite-entry
```

### Schematische opbouw van de shell

```
┌─────────────────────────────────────────────────────────────┐
│ Menubalk:  Bestand  Beeld  Ga naar  [activiteit] … Help      │  ← MenuBar (volledige breedte)
├──┬──────────────────────────────────────────────────────────┤
│A │ Topbar: paneel-toggles · titel · thema                   │
│c ├──────────┬───────────────────────────┬───────────────────┤
│t │ Sidebar  │          Main             │    Inspector      │
│i │ (tree)   │        (editor)           │   (properties)    │
│v │ pin/auto │                           │   pin/auto-hide   │
│  │  -hide   │                           │                   │
└──┴──────────┴───────────────────────────┴───────────────────┘
 ActivityBar (iconenbalk, uitbreidbaar)
```

De shell kent alleen het activiteit-*contract*; welke activiteiten bestaan en in welke
volgorde komt volledig uit het `activityRegistry`.

### Activiteit-contract

```js
{
  id, label, icon,            // identiteit + iconenbalk
  groep,                      // groepering ("modelleren" | "diensten" | "data" | "beheer")
  Provider?,                  // optioneel: deelt state tussen de slots via context
  Sidebar?,                   // links (tree-browser). null → geen linkerpaneel
  Main,                       // midden (editor/canvas) — verplicht
  Inspector?,                 // rechts (eigenschappen). null → geen rechterpaneel
  sidebarLabel?, inspectorLabel?,
  fullMain?,                  // true → activiteit brengt eigen volledige layout mee
  menus?,                     // array of (ctx)=>array: extra/override menubalk-menu's
  status?,                    // "preview" (in aanbouw, bruikbaar) of "concept"
                              // (nog te maken) — getoond als badge in topbar/menu
  verborgenInBalk?,           // true → niet in de activity bar, wél in Ga naar
}
```

Activiteiten met gedeelde state tussen de drie slots (DMN, BPMN, berichten) leveren een
`Provider` aan die de state via een lokale React-context beschikbaar maakt. De
UML-IDE brengt zijn eigen FlexLayout-docking mee en is daarom `fullMain` (de shell
toont dan alleen de menubalk + iconenbalk).

### Auto-hide zijpanelen

`SidePanel` (links én rechts) kent **twee knoppen** in de titelbalk:

- **📌 pin / 📍 unpin** — schakelt tussen *vast gedockt* en *auto-hide*.
- **‹ / ›** — klap het paneel handmatig in tot een rail.

Drie standen:

1. **Gepind (default)** — vast gedockt; neemt layout-ruimte in. Sleep de binnenrand
   om de breedte te wijzigen.
2. **Auto-hide (na unpin)** — in de layout staat alleen een smalle **rail**. Zodra je
   die rail *aanwijst* verschijnt het paneel als **overlay** boven de canvas; het
   **klapt vanzelf weer in** zodra de muis het paneel verlaat (na ~350 ms) én er geen
   invoerveld in het paneel focus heeft. Dit is het klassieke auto-hide gedrag zoals
   in Visual Studio. *(Dit is wat eerder ontbrak: panelen krompen niet vanzelf bij
   focusverlies — nu wel, mits het paneel op auto-hide staat.)*
3. **Handmatig ingeklapt** — altijd een rail; klik om weer te tonen.

Open/dicht-stand én pin-stand worden **per activiteit** onthouden in `useStudioStore`
(localStorage). Beide panelen zijn ook te bedienen via menu **Beeld**.

### Menubalk (bovenin)

Een klassieke applicatie-menubalk (`MenuBar.jsx`), **flexibel per activiteit**:

- **Standaardmenu's** (`buildMenus.js`): **Bestand** (overzicht/herladen), **Beeld**
  (panelen tonen/verbergen, vastpinnen, thema), **Ga naar** (wisselen tussen
  activiteiten), **Help** (documentatie via de `/docs`-server, over).
- **Per-activiteit menu's**: een activiteit levert optioneel `menus` aan (array of
  `(ctx) => array`). De volgorde is verankerd: **Bestand** vooraan, daarna de
  activiteit-eigen menu's (bv. **Bewerken**, **Publiceer**, **Tabel**), gevolgd door
  **Beeld**, **Ga naar** en **Help**. Een activiteit-menu met een bestaand id
  (`bestand`/`beeld`) *overschrijft* de standaard op die ankerplek.
- **Submenu's (flyout)**: een item met een geneste `items`-array opent een flyout naar
  rechts (gebruikt voor o.a. **Bewerken → Maak ▸** en **Beeld → Uitlijnen ▸**).
- **Ontkoppeling**: activiteit-menu-acties bereiken de interne state van een activiteit
  via de `menuBus` (bv. `menuBus.emit("dmn:nieuw")`), zodat de shell de interne
  werking niet hoeft te kennen. Acties die op globale stores werken (undo/redo,
  representatie aanmaken) worden direct aangeroepen, zonder bus.

Het menu-itemmodel:
`{ id, label, onClick, shortcut?, disabled?, checked? }`,
`{ id, label, items: [ … ] }` (submenu) of `{ type: "separator" }`.

#### UML-menubalk (rijk, `fullMain`)

Omdat de UML-IDE `fullMain` is, vervangt zij vrijwel de hele menubalk:

| Menu          | Items                                                                                   |
|---------------|-----------------------------------------------------------------------------------------|
| **Bestand**   | Importeer… (bestand of API), Exporteer…, Upload bestand…, Overzicht (index), Pagina herladen |
| **Bewerken**  | Ongedaan maken (Ctrl+Z), Opnieuw (Ctrl+Y), **Maak ▸** (Entiteit, Gegevenselement, Relatie, Referentielijst, Enumeratie, Gegevenstype, Notitie, Constraint) |
| **Publiceer** | Publiceer schema-versie…, Delta-analyse…, Rebuild…, Publiceer + Rebuild…                 |
| **Beeld**     | Nieuw diagram…, Herlaad uit database, Bestanden-paneel, Auto-layout (heel/selectie), Uitlijnen op raster, Relaties normaliseren, **Uitlijnen ▸** (links/rechts/boven/onder, centreren, verdelen), thema |

De koppeling loopt op drie manieren:
- **Direct op de store**: undo/redo (`useModelStore.temporal`), en **Maak** via
  `voegNieuwRepToe(kind)` (werkt op het actieve diagram — `useUIStore.activeDiagramId`).
- **`menuBus` → `IdePage`**: dialoog-/paneel-acties. `IdePage` abonneert zich op
  `uml:import`, `uml:export`, `uml:upload`, `uml:nieuw-diagram`, `uml:herlaad`,
  `uml:bestanden`, `uml:publiceer`, `uml:delta`, `uml:rebuild`, `uml:publiceer-rebuild`.
- **`menuBus` → actief `DiagramCanvas`**: `uml:layout` met een mode (align/distribute/
  auto-layout/snap-grid/normaliseer). Alleen het actieve diagram reageert.

#### Menu's van de overige activiteiten

| Activiteit  | Menu       | Items                                                       |
|-------------|------------|-------------------------------------------------------------|
| DMN         | **Tabel**  | Nieuwe beslistabel (`dmn:nieuw`), Exporteer als JSON (`dmn:export`) |
| BPMN        | **Proces** | Nieuw berichttype (`bpmn:nieuw-bericht`), Exporteer BPMN XML (`bpmn:export-xml`) |
| Bericht     | **Bericht**| Nieuw berichttype (`bericht:nieuw`), Exporteer als JSON (`bericht:export`) |

Elke activiteit-`Provider` abonneert zich in een `useEffect` op zijn eigen
`menuBus`-events en voert de actie uit op de lokale context-state (export gebruikt een
ref voor de actuele waarde). Zo blijven de onderliggende modules ongewijzigd.

## Een nieuwe functie toevoegen

1. Maak een descriptor (eigen bestand in `src/studio/activities/` of via
   `maakPlaceholderActiviteit`).
2. Hergebruik bestaande editor-componenten als `Main`/`Sidebar`/`Inspector`.
3. Voeg een icoon toe in `icons.jsx` (of gebruik een bestaand).
4. Registreer de descriptor in `activities/index.jsx` (volgorde = iconvolgorde).
5. (Optioneel) Voeg `menus` toe voor activiteit-specifieke menubalk-items.

De iconenbalk, menubalk en routing passen zich automatisch aan; de shell hoeft niet
te wijzigen.

## Geregistreerde activiteiten

> **Consolidatie fase 0 (2026-07-11):** zie het
> [consolidatieplan](plans/2026-07-11%20STUDIO%20consolidatie.md). Labels dragen
> geen bouwfase meer ("(0.5)"/"(concept)") — status is een **badge** (topbar +
> Ga naar-menu; open ringetje = preview, gevulde stip = concept op een
> balk-icoon). **Concept-activiteiten staan niet meer in de activity bar**: een
> icoon dat een lege pagina opent is een valse belofte; ze blijven bereikbaar
> via **Ga naar** (gedempt, met badge). Het Ga naar-menu heeft **groepskoppen**
> (Modelleren · Diensten · Data · Beheer), de balk-tooltips noemen de groep, en
> de **beheer-groep zit onderaan** de balk (VS Code-tandwielpatroon).
>
> **Consolidatie fase 1 (2026-07-11) — configureerbare complexiteit:**
> **Studio-instellingen → Activiteiten** bepaalt per gebruiker (localStorage)
> wat de balk toont: activiteiten aan/uit, **★ favorieten** (gepind bovenin,
> in pinvolgorde, met amber scheidingslijn) en de **Labs**-schakelaar (uit →
> preview-activiteiten uit de balk; favorieten winnen van Labs-uit). Alles
> blijft bereikbaar via Ga naar en het **opdrachtenpalet** (`Ctrl+K`, ook via
> Ga naar → Opdrachtenpalet…): één zoekveld over alle activiteiten én de
> menubalk-acties van de actieve activiteit ("Menu › Submenu › Item").
> Componenten: `CommandPalette.jsx`, `ActiviteitenInstellingen.jsx`; state in
> `useStudioStore` (`balkVerborgen`, `labsAan`, `favorieten`).
>
> **Meldingen app 16-10 (#4, #7, #8):** velden in het assistent-plan (`velden` op nieuwe en
> `bestaand`-elementen; `veldCompartimenten` kent nu ook `viewer: "waarde"` — enumeratiewaarden,
> literals; `profielSamenvatting.elementen[].velden`; `wijziging.voegVeldenToe`); *op raster*
> (`useStudioStore.opRaster` → `DiagramCanvas` `snapToGrid`/`snapGrid` 16, plaatsen afgerond;
> knop # in Uitlijnen); documentdiagram `schets.lijnTussen` (recht bij overlap) en
> uiteinde-labels via de `edgeLabels`-hook; sjabloontaal `{{#if lijst params}}`.
>
> **Auto-layout en submenu's (2026-10-18, Mark):** het canonieke profiel
> (`diagramprofielen/canoniek-uml/index.js`) heeft zes `layouts`, één per richting van
> `umleditor/metamodel/autoLayout.js` (TB, BT, LR, RL, radial, hierarchisch; de eerste is de
> standaard). Generalisatie- en compositieconnectoren krijgen voor de hiërarchische modus de
> vlaggen `isGeneralization`/`isCompositie` uit de umleditor. Elke strategie heeft `label` en
> `kort` (symbool voor de taakbalk). Het contextmenu (`DiagramCanvas`) kent nu items met
> `sub: [...]` (één niveau, eigen portaal naast het ouder-item, toetsenbord → ← Escape);
> `bouwContextMenu` zet de strategieën onder *Auto-layout ▸* (één strategie: gewone regel). Het
> IDE-algoritme kent alleen de canonieke elementtypen; andere profielen (use case, ArchiMate) hebben
> nog geen generieke layout. Debuglog van de hiërarchische modus alleen met `opts.debug`. Tests:
> `canoniek-uml/layouts.test.js`, e2e `31-studio-auto-layout`.
>
> **Doorklikken (2026-10-20, OMNIUM-UI na M3-MOF `verwijstNaar`):** canvas en node gebruiken
> `doorklikVan` (model/verwijstNaar.js) voor dubbelklik en ⧉-badge, dus de gedragsverwijzing én de
> vaste doorklik via één pad. `maakDiagramActiviteit`: `openVerwijzing({profielId, diagramId})`
> (zet het diagram actief in dat profiel en emit `studio:open-diagram` → tab in Modelleren),
> `alleDiagrammen()` en `naamVanVerwijzing()`; de editorcontext krijgt `profielId`,
> `alleDiagrammen` en `openDiagram`. `DiagramVerwijzingEditor`: optgroups per profiel; waarde
> `{profielId, diagramId}` — behalve een gedragsverwijzing binnen het eigen profiel, die blijft
> een kale id (EA-lezer, XMI). Contextmenu-item *Open <diagram>*. Assistent/MCP: plan-veld
> `verwijstNaar` op een element (diagram uit het plan of bestaand, ook andere taal), `bestaandTekst`
> toont `→ verwijst naar`. e2e `33-studio-doorklikken`. De Studio-helpers staan in
> `studio/doorklik.js` (`openVerwijzing`, `alleDiagrammen`, `naamVanVerwijzing`,
> `profielenUitRegistry`); de andere kant op, **Verwezen door**, is `model/verwezenDoor.js` (puur,
> getest) en `studio/VerwezenDoorPaneel.jsx` (in `DiagramEigenschappen` en in de lege inspector
> van het actieve diagram; hertekent als ergens een element verandert). *Zoek in projectboom* voor een
> diagram: canvas-contextmenu → `studio:zoek-diagram-in-boom` (modellerenActivity klapt mappen en
> element-ouders open via `boomUitklap`, flits `diag:<profiel>::<diagram>` op `DiagramRegel`).
> e2e `34-studio-zoek-diagram`.
>
> **Diagramverwijzing (2026-10-20, OMNIUM-UI na M3-MOF superprofiel):** het superprofieltype
> `diagramverwijzing` is een object dat naar een ander diagram wijst, ook in een andere taal. Het
> is een **gewoon modelelement** (Mark, 20-10: "houd het simpel en enkelvoudig" — kleur en
> verwijzing zijn van het modelelement; het ontwerp met `hoortBij: "diagram"` is losgelaten): in de
> boom, op meer diagrammen te zetten, blijft bestaan als je hem van een diagram haalt. *Plaatsen*
> (Maken-balk ⧉) vraagt eerst het doel (`vraagKeuze`, annuleren = niet plaatsen); het doel staat in
> `data.verwijstNaar`, dus dubbelklik, *Open …* en **Verwezen door** werken via `doorklikVan`. De
> inspector-kiezer *verwijst naar* is de gewone `VerwijzingsKiezer` (keuzelijst per taal + 🔍-
> minibrowser met zoekveld; Mark 21-10: "die hebben we op veel plaatsen al", een volwassen model
> heeft honderden diagrammen); `.dc-minibrowser` is nu `box-sizing: border-box`, want de klemming
> rekende met 240 px en de popup was 254 — tegen de rechterrand stak hij 2 px buiten beeld. De
> vorm (ShapeType `diagramverwijzing`, op het canvas via `SjabloonShape`) toont de naam van het doel **live** via
> `diagramcore/model/diagramNamen.js` (`useDiagramNaam`; de Studio zet de bron in
> `studio/doorklik.js`), doorgestreept en rood als het doel weg is; een eigen naam (inspector) gaat
> voor. In boom en lijsten heet een naamloze ⧉ naar zijn doel (`weergaveNaam` → "⧉ Uitlenen" via
> `diagramNaamVan`; was "(sp_…)"). Klik op die tekst hernoemt niet (geen `.dc-naam`); dubbelklik op de naam van élk element
> met een doorklik opent het doel (het hernoemen wacht 320 ms op een tweede klik,
> `DiagramCanvas.hernoemTimerRef`). De schets (documenten, plaatje-link) tekent hem met de doelnaam
> via `verwijzingNaam`. Iconen: `typeIconen.perShape` kent `diagramverwijzing` en `constraint`
> (22-10; in de compacte Maken-balk viel de ⧉-knop terug op het doosje en was onvindbaar). Nog
> open: de annotatie-lijn naar een *relatie* (plek 0..1 langs de lijn;
> motorwerk) en een diagram uit de boom op het canvas slepen als verwijzing. Tests:
> `sjabloon/schets.test.js`, e2e `33-studio-doorklikken` (tweede scenario).
> **Lagen met afhankelijkheden (2026-10-20, Mark):** in de lagen-modus (`regels.lagen`, ArchiMate
> `rijen: "laag"`) is de rang nu `begin(laag) + sublaag`: binnen een hoofdlaag de langste weg over de
> pijlen tussen elementen van díe laag (cycli in vaste volgorde gebroken); elke hoofdlaag krijgt
> zoveel rijen als hij diep is. `LayoutStijl.maxPerRij` (ArchiMate 6) laat een te volle rij omslaan
> (volgorde blijft). Getoetst op "Technologie en uitrol (VPS)" (was één strook van 3808×118, nu een
> boom VPS → Caddy/Compose/NAS → instanties → containers) en "Applicatiecomponenten en
> interfaces". Open: lijnen die over lagen springen lopen soms door een element (tussenknopen).
>
> **Een deel in de buik van het geheel (2026-12-06, Mark):** een compositie of aggregatie zegt
> niet "zit in". Compositie gaat over ontstaan en ophouden, en een deel kan bij meer gehelen
> horen; in de projectboom staat alles naast elkaar en ordenen alleen de mappen (zoals in Archi).
> Een ArchiMate-component is dus **geen container** (`containerVoor` blijft bij grouping en
> locatie). Het deel binnen het geheel tekenen is een **weergave van de relatie**, per diagram:
> de lijn verdwijnt (`verbergBijNesting`, al sinds 20-10), de box zet de naam bovenaan in een
> kopstrook (`ShapeRenderer.leestDelen` → `ctx.delenBinnen`, `tekenaar/delenBinnen.js`), het
> geheel ligt onder zijn delen (`stapelVanGehelen`, zIndex −9 … −1) en bij het verslepen schuift
> mee wat binnen het vlak ligt (`sleeptInhoudMee` op de ArchiMate-elementen: het gebaar, geen
> lidmaatschap). Sleep je het deel eruit, dan staat de lijn er weer en de naam in het midden. Het
> model verandert niet. Meeslepen neemt sindsdien alleen mee wat **kleiner** is dan het kader:
> het midden van een groter vlak kan ook binnen het kader vallen, en een deel sleepte anders zijn
> geheel mee. Canvas en tekenaar (documenten, plaatje-link) volgen dezelfde regel. e2e
> `89-studio-archimate-deel-in-geheel`. Open: de lagen-layout nest alleen via `containerVoor`
> (een optie "delen in het geheel tekenen" per diagram), en of grouping en locatie ook weergave
> horen te zijn in plaats van bevatter.
>
> **Leden van een grouping (2026-10-20, besluit Mark via ARCH-PROJECT; ArchiMate 3 §4.5):**
> `ElementType.containerVoor` mag nu een **lijst** zijn (M3, `schema.js`): een grouping of locatie
> is container voor `["aggregatie", "compositie"]`. Elke lezer gaat via `types/containerVoor.js`
> (`lidConnectoren`, `isLidConnector`, `eersteLidConnector`): canvas-nesting (lid reist mee met zijn
> grouping), de lagen-layout (`invoerVanCanvas` nest het lid, de grouping groeit mee; de eerste
> ouder wint, een tweede kandidaat of een kring blijft een gewone lijn), de boom, de transformaties
> en de assistent/MCP (`container` = de eerste, dus slepen in een grouping legt een aggregatie, zoals
> EA). Compositie en aggregatie hebben in ArchiMate `verbergBijNesting` (zoals Archi): ligt het deel
> in het geheel, dan is de lijn weg; erbuiten blijft hij. De schets (documenten, plaatje-link) volgt
> dezelfde geometrische regel (vroeger liet hij zulke lijnen altijd weg). `hangOmNaarContainer`
> ruimt bij het omhangen alleen échte lidmaatschapslijnen op (vanuit een container-type met dat
> connectortype in zijn `containerVoor`); een compositie vanuit een gewoon component blijft staan
> (Mark, 22-10: de compositie Omnium Studio → EA-lezer verdween bij slepen in de grouping). e2e
> `35-studio-archimate-grouping`. Gemeten op de negen views
> van "Omnium architectuur" (alleen lezen): "Gebruik (runtime)" 1 → 0 kruisingen met Frontend en
> Backend als kaders om hun leden.
>
> **Use case-layout (2026-10-18, meting ARCH-PROJECT):** `legLeesvolgordeUit` draait de kern
> (`legEenmaal`) vier keer: elke ronde krijgt per element een volgorde-hint = het gemiddelde dwars-
> midden van zijn buren (alle verbindingen, ook over kadergrenzen) uit de vorige ronde. Daarna
> uitlijnen op het bovenste niveau: per laag gesorteerd op het gewenste midden, gretig geplaatst met
> tussenruimte, en als blok verschoven naar gemiddeld nul afwijking (nazaten schuiven mee).
> LayoutStijl-opties: `secundairAchteraan` (een beginpunt van wie elke buur een sterker beginpunt
> heeft — meer verbindingen, bij gelijkspel wie eerder staat — komt achter zijn buren) en
> `kaderKolommen` (in een container hoogstens n kolommen; wat met iets buiten het kader verbonden
> is vooraan). Use case: beide aan, plus regel `{aard: specialisatie} → volgorde: negeer`. Meting:
> 4 diagrammen, kruisingen hand/auto 1/1, 0/1, 0/0, 0/0 (was 1/5, 0/2, 0/2, 0/4). Open: of een actor
> *initieert* staat niet in het model (M3-MOF: eigenschap op de associatie); Imprint/webhook als
> externe systemen rechts herkent de heuristiek nog niet.
>
> **Primair en meldingen (2026-10-18):** `LayoutStijl.secundairUit` (use case: `"primair"`, de
> eigenschap die M3-MOF op de associatie zet): een beginpunt zonder verbinding met
> `data[secundairUit] === true` is secundair; staat die eigenschap nergens op het diagram, dan
> `secundairAchteraan`. `invoerVanCanvas` geeft daarvoor `data` van de connector mee. Validatie:
> `kaderKolommen` geheel getal ≥ 1, `secundairAchteraan` boolean, `secundairUit` naam.
> Inspector: `diagramcore/model/validatie.js` (`valideerElement`, `normaliseerMeldingen`) roept
> `ElementType.hooks.valideer(element, {elements})` aan; de uitkomst (niets, tekst, of lijst van
> teksten / `{niveau, tekst}`) staat bovenaan de ElementInspector (`.dc-inspector-meldingen`). Een
> hook die gooit telt als geen melding. e2e `32-studio-valideer-melding`.
>
> **LayoutStijl in de renderer (2026-10-18, OMNIUM-UI na M3-MOF):** `leesvolgordeLayouts(dt)` maakt
> per `layoutStijl` (renderer "leesvolgorde") vier strategieën met `regelsVoorStijl(dt, stijl)` als
> regels, `minimaal` uit `ElementType.minBreedte/minHoogte` en `afstanden` uit de stijl
> (`legLeesvolgordeUit({…, afstanden})`). Strategie-id = `<stijl-id>-<richting>` (de generieke
> standaard heet `leesvolgorde-…`). `vulLayoutsAan` kijkt niet meer naar `leesvolgorde` (veld weg);
> `layoutStijlen: []` = geen. `kolommen` leest de renderer nog niet. Profielontwerper
> (`profielOntwerp.js`): `aard`/`facetten` op elementDef, `aard` op verbindingsregel, knopen
> `facetDef` en `layoutStijlDef` (DiagramType ◆ facetten, ◆ layoutStijlen). MCP:
> `profielen-voor-mcp.mjs` schrijft `layoutStijlen`, `facetten` en per type aard/facetten/erft/
> minimale maten; `model.mjs` bouwt daaruit de strategieën. De onderstaande alinea beschrijft het
> algoritme; zijn invoer komt nu uit de stijl in plaats van een `leesvolgorde`-veld.
>
> **Auto-layout op leesvolgorde (2026-10-18, Mark):** `diagramcore/layout/leesvolgorde.js` is een
> algemene, deterministische gelaagde layout. Een profiel beschrijft zijn **leesvolgorde** (M3:
> `Leesvolgorde` in `types/schema.js`): `richting` (standaard TB/LR), `stroom`, `omgekeerd`,
> `negeer`, `start`, `eind`, `banen`, `lagen`, `minimaal`. `typeRegistry.vulLayoutsAan` geeft elk
> profiel zonder eigen `layouts` vier strategieën (`leesvolgordeLayouts`, de standaardrichting
> eerst); `leesvolgorde: false` = geen (sequence, formulier). Algoritme per groep (diagram of
> container): containers van binnen naar buiten (de container groeit mee), lagen = langste weg
> vanaf de beginpunten (cycli in vaste volgorde gebroken), eindpunten achteraan, losse elementen
> erachter; volgorde in een laag = huidige plek + barycentrum; **banen** (lane, partitie): lagen
> gedeeld over alle banen, één strook per baan. De strategie geeft `{posities, maten}`;
> `voerLayoutUit` zet de maten met `onNodeMaten`. Lidmaatschap komt uit de container-connector
> (`containerVoor`); rand-elementen doen niet mee (ze hangen relatief aan hun gastheer). Profielen
> met een eigen leesvolgorde: activity (TB, partities), bpmn (LR, lanes, message flow telt niet),
> usecase (LR, actoren eerst), statemachine (TB), cmmn (LR), archimate (TB, zeven lagen); de rest
> de standaard (alle verbindingen, generalisatie e.d. omgekeerd: de ouder eerst). Bekend: een lijn
> kan door een element in dezelfde kolom lopen (lijnrouteren, niet de opstelling). Tests:
> `layout/leesvolgorde.test.js`, e2e `31-studio-auto-layout`.
>
> **Diagrammen hernoemen via de assistent en de MCP (2026-11-06, Mark):** de assistent beloofde
> "het tweede diagram wordt 'Klank bewerken'", maar het plan kende alleen hernoemde elementen.
> Nu: een `diagrammen`-regel met `bestaand` en een andere `naam` = hernoemen
> (`plan.diagramHernoemd`, toegepast in `maakWijziging`, als `patchDiagrammen`); het voorstel
> toont "Diagram hernoemd: oud → nieuw".
>
> **Verplaatsen via de assistent en de MCP (2026-10-18):** het plan kent `posities` (`{diagram,
> element, x, y}` of `{…, naast, kant, afstand}`; leden van een container schuiven mee) en
> `nietGedaan` (wat de AI niet kan; apart getoond); een opstel-actie mag ook een layout van de taal
> zijn (`layout:<id>`, de samenvatting noemt `layouts`). `bestaandTekst` toont per element `op
> <diagram> @ x,y (b×h)`. `maakWijziging` krijgt `layouts: (profielId) → strategieën` (Studio uit de
> registry; MCP uit de profielmodule of, bij JSX, uit `profielen.json`: `leesvolgorde` +
> `layoutTypen`) en geeft `nietUitgevoerd` terug.
>
> **Handeling op een selectie (2026-12-12):** een elementhandeling op een selectie draait nog
> steeds per element in één undo-stap, maar krijgt nu `ctx.selectie` mee: de ids van alle
> elementen in die ronde die de handeling kennen (M3 `ActionType.doe`; Studio
> `doeHandeling`, MCP `voerHandelingUit`). Zo kan een handeling het werk één keer voor de hele
> selectie doen, zoals *Draden opnieuw leggen* in Schakeling 1.20.0.
>
> **Wetsverwijzing (2026-12-15, dienstenmodule inrichten):** requirement en constraint hebben drie
> optionele velden: `iri`, `url` (juriconnect) en `bwbVerwijzing` (juriconnect zonder host,
> `jci1.3:c:BWBR…&artikel=…&lid=…`; nog geen strenge controle). Een wetsartikel is een constraint;
> de element-uuid is de identiteit in Omnium, de BWB-verwijzing die buiten. De MCP-tool
> `elementen_zoeken` vindt een artikel exact op die waarde (`veld: "bwbVerwijzing"`), zodat een
> agent het niet dubbel maakt; `model_wijzigen` zet de velden ook op een bestaand element
> (`archimate/typen.js`, `WETSVERWIJZING_VELDEN`).

> **Rand-elementen en voorrang (2026-12-11):** `bestaandTekst` zet een rand-element (M3
> `randElement`, `data.randVan`; bv. een pootje) niet als los element in de lijst, maar op de
> regel van zijn gastheer met waar het aan vastzit (`— rand: 1→GND, 2→CAP21`); relaties van
> rand-elementen staan daar en niet nog eens los. `bestaandInMap` houdt ze in de structuur
> (`randVan`), dus `controleerPlan` kent hun ids nog. Optie `voorrang` (diagram-id's) zet de
> elementen van die diagrammen vooraan; de Studio geeft het open diagram en de diagrammen die de
> opdracht bij naam noemt. Aanleiding: in een map met tien bladen van een schema vulden de pootjes
> van de andere bladen de 200 regels, en de assistent "kende de onderdelen niet" van stem1.
>
> **Gedeelde plaatjes (2026-10-16, Mark — Confluence):** Confluence Cloud laat data-URI-plaatjes
> bij plakken weg, maar houdt een extern `<img>` als link (getest 16-10 op
> commongroundprogramma.atlassian.net: het adres bleef `omnium-ide.nl`). Geen CORS (een `<img>` valt
> er niet onder) en geen domein-goedkeuring nodig in Confluence Cloud.
> - **Server** (`handlers/studio_beeld_handler.go`, tabel `studio_gedeeld_beeld`):
>   `POST/GET /api/studio/projecten/:id/beelden`, `DELETE …/beelden/:token`, openbaar
>   `GET /api/beeld/<token>.png` (token 24 bytes base64url = de toegang; `Cross-Origin-Resource-Policy:
>   cross-origin`, `noindex`). Momentopname: zelfde PNG-hash = zelfde adres, `immutable`.
>   Actueel: één rij per project+profiel+diagram (gedeeltelijke unieke index), `no-cache` + ETag;
>   `alleen_bijwerken` geeft 404 als het adres ingetrokken is. Rechten: lezen op het project om te
>   delen; intrekken door wie deelde of wie schrijven mag. Project weg = plaatjes weg.
> - **SVG-link (05-11, soort `svg`; privacy-besluit Mark)**: `POST …/beelden` met `soort: "svg"`
>   zonder `png` geeft `/api/beeld/<token>.svg`. Daar tekent de **server** het diagram bij elke
>   aanvraag uit de snapshot van het project (render-sidecar, `taal=studio`); er wordt geen plaatje
>   bewaard. Eén link per diagram (eigen gedeeltelijke unieke index), zelfde lijst en zelfde
>   intrekken. **In de Studio (06-11):** rechtsklik op het lege canvas → *Kopieer als SVG-link
>   (de server tekent)* (`gedeeldeBeelden.js` `kopieerDiagramAlsSvgLink`): het adres als tekst en
>   een `<img>` met dat adres als opgemaakte tekst. Omdat de server uit de **snapshot** tekent,
>   brengt Studio die bij het maken van de link eerst bij (`sync/verzender.js` `snapshotNu`:
>   eigen wachtende operaties sturen, dan een snapshot zonder de grens van `SNAPSHOT_NA`); loopt
>   het project niet live met de server, dan zegt de melding dat de link de laatst bewaarde stand
>   toont. Latere wijzigingen volgen pas bij de volgende snapshot (na 200 operaties, of bij een
>   nieuwe link); de beeld-wachter doet voor deze soort niets. Het paneel noemt de soort
>   "SVG — de server tekent" (`soortLabel`). Zie `docs/RENDER_API.md` §Projectdiagram.
> - **Opslag** zoals de bijlagen van meldingen: de PNG in **MinIO** (`beelden/<token>.png`) als de
>   filestore beschikbaar is (VPS), anders in de kolom `inhoud`. De tabel is plumbing, geen
>   register-domein. **Geen versies**: een actueel plaatje overschrijft het vorige object;
>   intrekken verwijdert het object, de rij blijft (wie, wat, wanneer ingetrokken). Later, na FTV:
>   de metadata als register-entiteit (rechten via beleid, historie), de bytes blijven in MinIO.
> - **Studio maakt de PNG** (de render-sidecar kent alleen V3): dezelfde tekenaar als de
>   documenten (`diagramcore/tekenaar`, sinds 04-11; daarvoor `schets.js`), `svgNaarPng` op
>   schaal 2. `documentContext.svgVan` merkt elke `<svg>` met
>   `data-omnium-profiel/-diagram/-naam` (`rijkKopieren.merkHerkomst`/`svgHerkomst`), zodat de
>   kopieerknop per diagram een adres vraagt (`gedeeldeBeelden.deelSvg`).
> - **Bijwerken** (`gedeeldeBeelden.startBeeldWachter`, gestart in modellerenActivity bij een
>   project op de server): luistert naar de profielstores met een actueel plaatje, tekent na
>   4 s stilte opnieuw en stuurt alleen wat veranderd is (kern: `gedeeldeBeeldenKern.js`). Bij
>   openen één keer, voor wijzigingen buiten Studio om (MCP). Dus: bijgewerkt zolang iemand het
>   project open heeft.
> - **Klembord**: de `ClipboardItem` krijgt beloftes, zodat de klik geldig blijft terwijl de
>   plaatjes uploaden. `text/plain` bevat dan `![Diagram n](adres)`.
> - UI: keuzelijst naast *Kopieer voor Teams/Confluence* (onthouden in localStorage
>   `studio-kopieer-plaatjes`), `GedeeldeBeeldenPaneel.jsx`, canvas-rechtsklik *Kopieer als
>   plaatje-link*. Tests: `handlers/studio_beeld_handler_test.go`, `gedeeldeBeeldenKern.test.js`,
>   e2e `29-studio-plaatje-link`.
>
> **Gebruik van een element (2026-10-16, melding #5):** `diagramcore/model/gebruik.js`
> (`gebruikVan`, `gebruikteIds`; gebruikt = knoop op een diagram, ingebed telt mee),
> `diagramcore/inspector/GebruikPaneel.jsx` onder de relaties; cursief in `ElementRegel`
> (`.studio-project__ongebruikt`) en in de ElementenBrowser (cursief betekende daar eerst "niet
> op het actieve diagram").
>
> **Assistent vanaf het canvas (2026-10-16, AI-2 stap 2):** `maakDiagramActiviteit` zet in het
> rechtsklikmenu van een knoop én van het lege vlak *✨ Vraag de assistent…* → `assistent:open`
> {soort: "model", diagram: {profielId, diagramId}, focus?}; `AssistentHost` zoekt de map van dat
> diagram op (map of element-ouder) en vertelt de AI welk diagram open is (nieuwe elementen daarop
> via `bestaand`). Plan-veld `verwijderen` (ids): `controleerPlan` §6 (alleen bestaand; relaties
> naar wat weggaat vervallen), `wijziging.js` §7 (`wis` per profiel incl. connectoren, knopen en
> lijndata van alle diagrammen weg, `plaatsingWis`), Studio: `pasWijzigingToe` + `patchElementen({wis})`
> + `plaatsPerMap({null})`; MCP: `naarOps` → patchDiagrammen, patchElementen met `wis`, plaatsPerMap.
>
> **Boom opgeruimd (2026-10-16, BOOM-1 stap 4):** `ProfielSectie` zwijgt zonder wezen-diagrammen
> (`NietIngedeeldLeeg` zegt "alle diagrammen staan in een map"), één ＋ in de kop via
> `nieuwDiagramItems(null)`; `ElementenBrowserMetFilter` toont alleen wezen (niet-connector,
> niet verborgen) of één regel. Profiel-ontwerper (werklijst M3-MOF, 16-10): `uitwerking`, `gedragsVerwijzing`,
> `meerdereVoorkomens`, `inPalet` (vinkje "niet in het palet"), `beschrijving: false`,
> `layoutDimensie` op het elementtype, `verwijderen: "model"` op de verbindingsregel en
> `PropertyType.betekenis` op de eigenschapsregel (`profielOntwerp.js`, heen en terug;
> `oudeBeschrijvingSleutels` bewust niet: migratie, geen ontwerp).
>
> **Uitwerking — een element als ouder in de boom (2026-10-15, M3 `ElementType.uitwerking`):**
> use case, collaboratie, actie/aanroep, subproces, toestand en requirement (M2) kunnen
> diagrammen en elementen onder zich dragen: `plaatsing[key] = "el::profiel::id"`. De boom
> (`ElementRegel`) toont die rijen in een uitklap, is sleepdoel (`kanUitwerking`), en ouder-ketens
> lopen over mappen én elementen (`ouderVanBoomId`, `meldPad`, `ouderBereik` bij map verwijderen,
> `isWees` als de ouder verdwijnt, `herplaatsUitwerking` → terug naar de map). Dubbelklik op het
> canvas: `studio:open-uitwerking` opent de eerste uitwerking. Assistent/MCP: `map` mag de naam of
> het id van zo'n element zijn (`wijziging.js` 3b); `bestaandInMap` telt wat eronder hangt mee.
>
> **Boomregel BOOM-1 (2026-10-14):** `studio/boomRegels.js` (`volgDiagram`, zuiver): een
> niet-ingedeeld element komt in de map van het eerste geplaatste diagram waarop het staat
> (hiërarchie-kind → zijn top-voorouder; geen connectoren). `modellerenActivity` draait hem bij
> (1) een lokale modelwijziging (abonnement per profielstore op `diagrams`, alleen de gewijzigde
> diagrammen), (2) een diagram dat in een map komt (abonnement op `plaatsing`), (3) het laden
> (hydratatie, en `pasProjectToe` → `ruimNietIngedeeldOp`). Niet tijdens andermans operaties of
> een snapshot (`operaties.isStil`). De plaatsing gaat als `plaatsPerMap` de sync in.
> **Fout tot 14-11 (gemeld door Mark):** die `plaatsPerMap` liep binnen de omwikkelde actie die
> de trigger afvuurde (addElementToDiagram, plaatsDiagram). De sync legt alleen de buitenste actie
> vast (`actieDiepte` in `sync/operaties.js`, over álle stores), dus de plaatsing bleef lokaal: de
> boom toonde het element in de map, de server en *Verschil met MAIN* niet. Nu draait
> `plaatsBijDiagrammen` haar als microtaak ná de actie, als eigen operatie. Bestaande projecten
> herstellen bij het openen (trigger 3). Test: `operaties.test.js` ("actie in een andere store").
>
> **AI-assistent stap 1b (2026-10-14):** de dialoog is een gesprek over een map. De assistent
> krijgt mee wat er al is (`bestaandInMap`: diagrammen, elementen, relaties met ids) en mag in
> één plan meerdere talen, submappen, bestaande elementen (`bestaand`), hernoemen en
> kruisverbanden gebruiken. Controle: `assistentKern.controleerPlan` (profielsamenvatting als
> data, plus `descriptor.assistent.aanwijzingen`/`paren`); toepasser: `wijziging.js`
> (`maakWijziging` → mappen, per profiel `pasWijzigingToe` (één undo-stap), `plaatsPerMap`,
> `patchLinks`; `naarOps` → dezelfde wijziging als projectsync-operaties voor de MCP).
>
> **AI-assistent in context (2026-10-14, AI-2 stap 1):** rechtsklik op een map of element →
> *✨ Vraag de assistent…* (`studio/assistent/AssistentHost.jsx`). De AI levert een plan; het
> profiel controleert het (`assistentKern.js`: alleen bestaande typen en toegestane relaties);
> Toepassen gaat via `planNaarCoreModel` + `importeerModel` (één undo-stap, gesynct). Ontwerp en
> vervolg: `plans/2026-10-14 AI-hulp — MCP-server en assistent in context`.
>
> **Nieuwe versie en wat is er nieuw (2026-10-14):** de build schrijft `versie.json` (vite-plugin
> `versieBestand`, met de kopjes uit de CHANGELOG); `studio/VersieWachter.jsx` kijkt elke 5 minuten
> en bij terugkeer in het tabblad, en toont bij een andere build een strook met **Herladen**. Na een
> update één keer *Wat is er nieuw* (CHANGELOG van de build, `releaseNotities.js`;
> localStorage `studio05-versie-gezien`). De Docker-build krijgt de commit via
> `--build-arg VITE_GIT_SHA`.
>
> **Melden (2026-10-14, plan `plans/meldingen/`):** *Help → Melden…* (Alt+M), *Melden met
> schermafbeelding…* (F8: kader trekken), *Mijn meldingen…* en rechtsklik *Melden over dit item…*
> op map, diagram of element; `melden.html` als de Studio hangt. Code: `src/meldingen/`,
> `studio/MeldenHost.jsx`; de context komt uit `studio/meldContext.js` (Modelleren levert project,
> pad en onderwerp-id). Backend: package `meldingen`.
>
> **Talen in groepen in de menu's (2026-12-04, Mark):** *Nieuw diagram ▸* en *Nieuw element ▸* in de
> boom tonen bij negen of meer talen eerst de groepen van de startpagina (`profielGroepen.js`,
> `inGroepen` in `modellerenActivity.jsx`). Een groep met één taal blijft een gewone regel, een
> korte lijst blijft plat, en *Meer talen…* staat onderaan buiten de groepen.
>
> **Profiel Besluiten (ADR) (2026-12-03, BACKLOG ADR-1):** architectuurbeslissingen zijn een eigen
> M2-profiel (`diagramprofielen/adr/`, activiteit `adr05`), in de vorm van **MADR** (Markdown
> Architectural Decision Records; besluit Mark 03-12). MADR is een sjabloon, geen norm.
> **Indeling (Mark 03-12, profiel 2.0.0):** wat één keer voorkomt is een eigenschap van het *besluit*
> (nummer, status, datum, context, besluit en reden, bevestiging, meer informatie); wat meer keer
> voorkomt is een regel in een compartiment, zoals een attribuut in UML: *betrokkenen* (met de rol
> beslisser, geraadpleegd of geïnformeerd), *beslisfactoren* en *gevolgen* (goed, slecht, neutraal).
> Een overwogen *optie* is een eigen element met de compartimenten *voordelen* en *nadelen*; de
> gekozen optie staat alleen in de lijn *kiest*. Tussen besluiten lopen *vervangt*, *werkt uit* en
> *hangt samen met*.
> **Een regel kan verwijzen** naar een element in een andere taal: een betrokkene naar een actor of
> rol (ArchiMate 3.2, ArchiMate 4, TOGAF), een beslisfactor naar een driver of eis, een gevolg naar
> een requirement, gap of work package. Zo hoort één gevolg bij meer besluiten zonder eigen
> elementtype. Het is een afgeleid kruisverband van het besluit: het tekent als lijn zodra beide
> uiteinden op een diagram staan en *Gerelateerde elementen* volgt het (in de koppelingen-matrix
> staat een afgeleid kruisverband nog niet). Daarvoor leest `afgeleideKoppelingen.js` sinds 03-12
> ook de eigenschappen van een `FieldType`; dat werkt voor elk profiel.
> **De kaart:** bovenaan het nummer links en de datum met de status rechts, dan de naam, het besluit
> in hooguit vier regels en de compartimenten. Wat niet past eindigt op …; de volledige tekst staat
> als hint op de regel (aanwijzen met de muis). Dat zijn drie algemene uitbreidingen van de
> inhoud-tekenaar (`tekenaar/inhoud.js`), voor elk profiel te gebruiken: een `InhoudsRegel` met
> `plek: "kop"` en `anker: "uiteinden"`, `maxRegels` op lopende tekst, en de vormparameter
> `veldAfkappen`. De hint is een `<title>` in de VormBoom (nieuw toegestane tag).
> Nog niet gedaan: een migratie van besluiten uit profiel 1.0.0 (beslisfactoren en gevolgen als
> tekst; alleen op 03-12 uitgebracht, er is geen inhoud mee gemaakt), een documentsjabloon dat een
> besluit als MADR-markdown afdrukt, een rijkere hint dan die van de browser, een melding als de
> status *vervangen* en een lijn *vervangt* elkaar tegenspreken, en het omzetten van de veertien
> ADR's op app (nu requirements).
>
> **Meldingen-overzicht voor de beheerder (2026-12-03, BACKLOG HELP-5):** wie alle meldingen mag
> zien, krijgt onderin de activiteitenbalk een knop met het aantal openstaande meldingen
> (`MeldingenKnop` in `ActivityBar.jsx`; telt opnieuw na een wijziging in deze Studio en elke vijf
> minuten). Het overzicht (`MijnMeldingen.jsx`) is voor de beheerder een tabel: tellers per status
> (klik = filter), filter op status en soort, zoeken in titel, tekst, melder en `#nummer`, en
> sorteren op de kolomkoppen. Een rij klapt open voor het gesprek en het behandelen. De regels
> staan zuiver in `meldingApi.js` (`filterEnSorteer`, `telMeldingen`, `statussenVan`). Een melder
> houdt de eenvoudige lijst. De status **klaar om op te pakken** (`klaar`, tussen nieuw en in
> behandeling) biedt de Studio pas aan als de server hem noemt in `statussen` van
> `GET /api/meldingen`; dat vraagt de enum Meldingstatus in het domein `meldingen` (codegen, dus
> een api-release). E2E `86-studio-meldingenoverzicht.spec.js`.
>
> **Begeleiding (2026-10-14, ontwerp `plans/2026-09-10 Begeleiding in de Studio` §7):**
> het palet toont per opdracht een regel `uitleg` (veld op het menu-item) en groepeert
> zonder zoekterm per menu. **Help** bevat Rondleiding (`Tour.jsx`, ankers `data-tour`),
> Sneltoetsen… (`HelpHost.jsx`), Tips opnieuw tonen (`hints.js`) en de documentatie. Een
> leeg diagram toont `LegeCanvas.jsx` (afgeleid uit het profiel, `startActies` per
> activiteit). Tips en "rondleiding gezien" staan per browser in localStorage
> (`studio05-hints-gezien`, `studio05-tour-v1`).
> De stappen (`tourStappen.js`, 16-11 uitgebreid): welkom, activiteiten, Project → Van server
> ophalen, de projectboom (met bundels), eerste diagram, elementen maken, eigenschappen, de
> AI-assistent, de Labs-activiteiten Toegangverlening en Simulatie, het opdrachtenpalet, melden en
> Help. `tourStappen.test.js` controleert dat elk anker in de code bestaat.
>
> **Consolidatie fase 2 (2026-07-11) — Modelleren als één ingang:** nieuwe
> activiteit **Modelleren** (bovenaan de balk, preview) met een
> **projectbrowser** (per profieltype zijn diagrammen, ＋ voor nieuw) en een
> **tab-host**: open diagrammen als tabs met profiel-icoon en accentkleur,
> persist per browser; inspector en menubalk volgen het profiel van de
> actieve tab. Onder water: `studio/profieltypeRegistry.js` — elk
> `maakDiagramActiviteit`-profiel (groep "modelleren", incl. live
> meta-editor-profielen) registreert zich met zijn store, slots, menu's en
> `kleur`. De losse profiel-activiteiten blijven bestaan en delen dezelfde
> store: de inhoud is identiek, hoe je hem ook opent. Zie
> `activities/modellerenActivity.jsx`.
>
> **Beslistabel in het project (Mark, 16-11):** de beslistabel van een DMN-beslissing (profiel
> `dmn-drd`) leeft op het element, in `data.beslistabel` (vorm van `dmn/dmnModel.js`). De descriptor
> heeft daarvoor de eigenschap `beslistabel` met het profiel-eigen datatype `"beslistabel"`; de editor
> (`studio/BeslistabelEditor.jsx`, geregistreerd in `dmnDrdActivity.jsx`) toont in Eigenschappen een
> samenvatting en opent een dialoog met de ModelPicker op het canonieke projectmodel en de
> `DmnTableEditor`. Bewerken gebeurt op een kopie; *Opslaan* schrijft één wijziging. De naam van de
> beslissing is leidend voor de tabelnaam. Lezers van dezelfde tabel: `dmnArtefact` (DMN-XML) en de
> simulatie; FieldRefs volgen hernoemingen via de uuid (`fieldRefBinding.js`). De klassieke
> DMN-activiteit (dmn-js + losse tabel) is hiervoor niet meer nodig en is alleen nog voor beheerders
> zichtbaar. Nog niet: een ad-hoc-uitvoer promoveren tot afgeleid veld vanuit deze dialoog.
>
> **Invoer uit het DRD (Mark, 16-11):** het diagram is leidend voor de invoer
> (`diagramprofielen/dmn-drd/invoerUitDrd.js`, puur). Elke `infoReq`-pijl naar de beslissing is een
> bron: een **invoergegeven** geeft één kolom, een **beslissing** (DMN: required decision) één kolom
> per uitvoer van haar tabel. Zo'n kolom draagt `bron: {soort, elementId, uitvoerId?}`. Wáár de
> waarde vandaan komt staat op het invoergegeven: eigenschap `gegeven`, M3-datatype
> **`veld-verwijzing`** (`{profielId, elementId, veldNaam, uuid?}`, editor in
> `studio/elementVerwijzing.jsx`; een veld heeft geen eigen id, dus de uuid is de binding en de naam
> de terugval). Met `koppelsoort: "traceert naar"` volgt er een afgeleide koppeling naar het element
> uit (`afgeleideKoppelingen.js`). De dialoog brengt de kolommen bij het openen in lijn met het
> diagram (`metInvoerUitDrd`); wijkt dat af van wat er stond, dan is de tabel meteen op te slaan.
> Overgang: een kolom zonder `bron` (koppeling op de kolom zelf) gaat over op het invoergegeven met
> dezelfde naam of hetzelfde veld en houdt haar id en cellen; zolang het invoergegeven geen veld
> heeft, blijft de `fieldRef` van de kolom gelden. Een kolom waarvan de pijl verdween blijft staan
> met `bronWeg` en een melding. *Tabel wissen…* (met bevestiging) zet `data.beslistabel` op leeg; met
> *Maken…* begin je opnieuw, met de invoer uit het diagram. De export (`dmnArtefact`) werkt bestaande bronkolommen bij
> (`alleenBestaand`) en voegt niets toe. Een kolom uit een beslissing neemt die beslissing mee in
> hetzelfde artefact (keten, zie TRANSFORMATIES.md §11.12); de simulatie leest haar uitvoer via
> `bron.uitvoerId` (`simulatie/beslistabel.js`). Nog niet: een modelveld
> op de tabel slepen dat zelf het invoergegeven met pijl maakt.
>
> **Vullen via de MCP (17-12, dienstenmodule 4a):** de tool `beslistabel_vullen` vult de tabel van
> een beslissing vanuit een agent (`diagramprofielen/dmn-drd/beslistabelVullen.js`, puur; de MCP-kant
> in `tools/omnium-mcp/model.mjs`). De invoerkolommen komen uit het DRD, net als in de dialoog
> (`metInvoerUitDrd`); de opdracht maakt alleen uitvoerkolommen (ad-hoc, binden aan een veld blijft
> in de Studio). Controle: kolom bestaat (naam, label of id), cel in de notatie van de simulatie
> (`invoerCelFout`), type (getal, waar/onwaar) en vaste waarden, en bij UNIQUE geen twee regels met
> dezelfde invoer. Kale tekst wordt `"tekst"`; een uitvoercel mag een CEL-expressie zijn. Id's volgen
> uit de inhoud: `rule_<h>_<inhoud>` en `out_<h>_<naam>`, met `<h>` een korte hash van de beslissing
> (uniek in één DMN-document). Voorstel en toepassen geven dus dezelfde id's, een gelijke regel houdt
> bij opnieuw vullen zijn id (ook een regel uit de Studio), en twee branches die elk een andere regel
> toevoegen krijgen niet hetzelfde id.
> Standaard vervangt de opdracht de regels; met `erbij` komen ze erbij en werkt een regel met een
> bestaande id alleen de genoemde cellen bij. Met fouten gaat er niets naar de server. Een vaste
> waarde staat sindsdien ook vanuit de keuzelijst van de editor tussen aanhalingstekens (`"vol"`),
> zoals simulatie en FEEL hem lezen; oude kale cellen worden nog herkend.
>
> **Kruisverband op een deel (17-12, dienstenmodule 5a):** een uiteinde van een kruisverband kan
> uitkomen op een deel van het element: `deel: {soort: veld|regel|invoer|uitvoer, id, naam, inhoud?}`
> (`studio/koppelDeel.js`, puur). Gebruik: een beslisregel *komt voort uit* een wetsartikel. Een veld
> gaat op zijn uuid (anders zijn naam), een regel of kolom op zijn id. Het deel zit in het link-id, dus
> elke regel heeft zijn eigen verband; wie het deel niet kent (lijnen op een diagram, de matrixcel)
> leest het element, zoals altijd. Een regel krijgt bij het koppelen een vingerafdruk mee (`inhoud`).
> Daaruit volgt de stand: goed, **gewijzigd** (zelfde id, andere cellen) of **los** (het deel bestaat
> niet meer). Er wordt niets stil verwijderd of omgehangen: de lijst *Alle kruisverbanden* en de
> inspector van een koppeling tonen de stand, `beslistabel_vullen` noemt de verbanden die erdoor los
> raken of veranderen, en bij het samenvoegen van een branch is een verband dat dáárdoor los raakt of
> op een gewijzigde regel uitkomt een samenhangfout (`samenhangFouten`; de merge stopt met de reden).
> De beslistabel is bij samenvoegen één veld: wijzigen MAIN en de branch hem allebei, dan is dat een
> conflict en wint één tabel in zijn geheel. De matrix toont *+n* in een cel met verbanden op een deel.
> Leggen kan via de MCP (`model_wijzigen`, `verbanden` met `vanDeel`/`naarDeel`; opnieuw leggen
> ververst de vingerafdruk) en in de Studio, zie hieronder. Als lijn van veldregel naar veldregel op een
> diagram: Koppeldiagram fase 3 (nog niet gebouwd). Een «traceert
> naar» van een invoergegeven op een veld maakt dat veld het gegeven.
>
> **Verbanden zien en leggen in de Studio (17-12, 5b):** `studio/Verbanden.jsx` (schermdelen) en
> `studio/verbandActies.js` (leggen, bevestigen). In Eigenschappen staat de sectie *Verbanden* met alles
> van en naar het element en zijn delen; klik op het andere uiteinde om daarheen te gaan. Onder een veld
> staat 🔗 met het aantal, en zonder verband in de details (⋯). In de beslistabel-dialoog heeft elke
> regel en kolom 🔗: wijzig je een regel met een verband, dan zie je dat meteen (*!*); leggen en *Klopt
> nog* (de vingerafdruk van nu overnemen) kan op wat al is opgeslagen. *Verband leggen…* vraagt soort,
> taal, element en eventueel een deel; een taal met wetsverwijzingen staat voorop en zoeken kan op naam
> of wetsverwijzing. Ligt er tussen dezelfde twee al een verband, dan krijgt dat de nieuwe soort.
>
> *Uuid bij het leggen* (`studio/veldUuid.js`, ook voor de MCP en de assistent): een veld zonder uuid
> krijgt er een op het moment dat er een verband op komt, niet vooraf. Dat is een gewone operatie in de
> sync, zonder stempel en zonder undo-stap. *Verhuisd veld:* een veld dat naar een ander element van
> dezelfde taal gaat (een formulier herindelen) houdt zijn verband. `zoekUiteinde` zoekt het op zijn uuid
> in de hele taal; `volgVerhuisd` geeft lijnen, matrix en lijsten het element waar het nu staat. Het
> bewaarde verband verandert daar niet van.
>
> **Getekende «traceert naar» → gegeven (Mark, 16-11):** een met de hand getekende koppeling
> «traceert naar» van een invoergegeven naar een element wordt omgezet in het gegeven
> (`studio/traceNaarGegeven.js`, plan puur; `traceNaarGegevenKoppeling.js` draait het na elke
> wijziging van de koppelingen of een DMN-model, ook bij het laden). Eén veld op het element: dat
> veld; meer: alleen het element, het veld blijft open. De getekende lijn gaat weg (het gegeven is de
> bron, de lijn volgt eruit). Heeft het invoergegeven al een gegeven naar hetzelfde element, dan
> verdwijnt alleen de lijn; naar een ander element blijft de lijn staan.
>
> **Root in plaats van "Niet ingedeeld" (Mark, 16-11):** een diagram zonder map staat in de
> **root** van de projectboom, onder de mappen; de kop "Niet ingedeeld" is weg. Het projectformaat
> verandert niet: geen plaatsing = root. Een nieuw diagram van de lege startpagina of via de ＋ bij
> "Mappen" (*Nieuw diagram (in de root)*) komt daar; slepen naar de "Mappen"-kop of het vlak onder de
> mappen haalt een diagram uit zijn map. De vaste documenten van de **klassieke editors** (Canoniek
> model IDE (v1), DMN-model met dmn-js, BPMN-proces met bpmn.io, Berichtdefinities; `klassiek: true`)
> lopen niet mee in het project: ze staan alleen nog voor een **beheerder** (of met de login uit) in de
> boom, op de startpagina en in *Nieuw diagram* (`studio/beheerZicht.js`). Het elementenvak onderaan
> heet nu "<taal> — niet op een diagram" (de wezen) en verdwijnt zolang er geen wezen zijn.
>
> **Profielsets (2026-12-03, plan `docs/plans/2026-12-02 Profielsets …`, stap 1 en 2):** de
> gebruiker kiest in *Studio-instellingen → Talen* welke talen de Studio aanbiedt: per set
> (Gegevens, Processen en regels, Koppelvlakken, Toegang, Architectuur, Inrichten, UML uitgebreid,
> Elektronica, Ontwerper) of per taal. Het is een voorkeur, geen beperking. De regels staan in
> `studio/profielsets.js` (zuiver, met tests): zonder keuze alles; een taal staat aan als een van
> haar sets aan staat of als ze los is aangezet; een taal met inhoud in het open project blijft
> altijd zichtbaar (`profielInGebruik`). De keuze staat in localStorage per gebruikersnaam
> (`studio05-profielkeuze:<naam>`); voorinstellen door de beheerder vraagt een veld bij het account
> (stap 3 en 4, nog niet gebouwd).
> Het filter zit **alleen waar je een taal kiest**: de boom, de startpagina en *Nieuw diagram*
> (`aangebodenProfielen` in `beheerZichtRegels.js`), *Nieuw element* in de boom, de taalkeuze in
> Koppelingen (matrix en grafisch) en de talen van de assistent (`metProfielkeuze`). Waar de Studio
> rekent (trace, doorklikken, verwezen-door, simulatie, import, export, sync, MCP) blijven alle talen
> meedoen; gebruik daar `getProfieltypen()` en nooit het filter. De zichten Profielen en
> Transformaties negeren de keuze. Onderaan *Nieuw diagram* en op de startpagina staat *Meer talen…*
> zodra er iets verborgen is. Een nieuwe taal deel je in door haar id in een set in `PROFIELSETS` te
> zetten; zonder indeling valt ze in *Ontwerper*. E2E `85-studio-profielsets.spec.js`.
>
> **Profielsets bij het account (2026-12-03, stap 4; vraagt api 0.38.0):** de server bewaart per
> account een vrij object `voorkeuren`; de keuze van talen staat erin als `profielkeuze`. De
> inlogstatus geeft het mee (`AuthContext`: `gebruiker.voorkeuren`), en `profielsets.js`
> (`neemServerVoorkeuren`) maakt de server dan de bron; een wijziging gaat terug met
> `PUT /api/auth/voorkeuren` (andere sleutels blijven staan). De browser houdt een kopie. Een keuze
> die iemand al in de browser had van vóór de server ze bewaarde, gaat één keer mee. Mislukt het
> bewaren (offline, of `naam@instantie` op een centrale: 409), dan geldt de keuze in deze browser.
> Met een api zonder `voorkeuren` blijft alles zoals in stap 1 en verschijnt er niets in
> *Gebruikers*. De beheerder stelt in *Gebruikers* de sets in (`TalenKeuze.jsx`): bij aanmaken en
> uitnodigen (standaard Gegevens en Processen en regels) en per gebruiker met *Talen…*
> (`PUT /api/gebruikers/:id/voorkeuren`). Het geldt voor de gebruiker bij de volgende keer inloggen
> of herladen. Bestaande accounts houden alle talen.
>
> **Consolidatie fase 3 v0 (2026-07-12) — vrije mappen + bewerkbare
> profielstijl:** de Modelleren-browser heeft nu een **vrije mappenboom**
> (Sparx-principe: de indeling is van de gebruiker) — mappen maken/nesten,
> hernoemen via dubbelklik, verwijderen (inhoud valt terug naar de ouder),
> en diagrammen **slepen** naar mappen of terug naar de root (tot 16-11 de kop "Niet ingedeeld"; zie
> hieronder);
> geplaatste diagrammen dragen hun profiel-icoon. Structuur persist in
> localStorage. Daarnaast is de **visuele identiteit per profieltype
> bewerkbaar**: Studio-instellingen → **Profieltypen** (kleurkiezer +
> embleem 1–3 tekens + herstel) als override op de code-defaults —
> `profieltypeRegistry.zetStijlOverride`/`effectieveStijl` +
> `ProfielIcoon.jsx`, direct zichtbaar in browser en tabs. Onder de
> mappenboom staat de **elementen-boom van het actieve tab-profiel** (de
> bestaande 0.5-ElementenBrowser: zoekveld, hiërarchie, ＋ naar het actieve
> diagram) — per profieltype geregistreerd en wisselend met de tab.
> Mappen zijn te **hernoemen** (✎/dubbelklik) en zelf te **verslepen**
> (nesten, of via de "Mappen"-kop terug naar de wortel; cycli geweigerd);
> **elementen** zijn uit de elementen-boom **naar mappen te slepen** en
> een klik erop heropent zonodig een tab van hun profiel en selecteert ze
> in de inspector (menuBus `<profiel>:selecteer-element`).
>
> **Fase 2-sluitstuk (2026-07-12):** ook de **klassieke editors** staan in
> de Modelleren-browser en openen als tab — dmn-js (DRD+tabel), BPMN,
> Berichtdefinities en de klassieke UML-IDE — via
> `activities/activiteitAlsProfieltype.jsx` (store-façade met vaste
> documenten; de eigen sidebar van de activiteit verschijnt in het
> ondervak van de browser; niet in de project-export).
>
> **Project-werkbestand (2026-07-12):** menu **Project →
> Exporteer/Importeer project…** — één JSON ("studio-project" v1) met de
> projectstructuur (mappen, plaatsingen, tabs) én de inhoud van alle
> niet-lege profiel-sandboxes; import vervangt na bevestiging (onbekende
> profielen overgeslagen). Verder: klikmodel (klik = eigenschappen,
> dubbelklik = openen), structuur-undo (Ctrl+Z/Y in de boom, los van de
> model-undo), Ctrl-klik-multiselect (boom én elementen-browser, bundel-
> sleep), contextmenu's met "Verplaats naar ▸", handmatige mapvolgorde,
> auto-scroll bij slepen en "Zoek in projectboom" vanaf de canvas.
> Sinds 2026-10-12 vindt "Zoek in projectboom" ook kinderen zonder eigen
> plaatsing (elementen onder een domein-package, GE's en — in canoniek —
> relaties onder hun bron-entiteit, via `hooks.hierarchieParen`): de
> voorouders klappen open (`boomUitklap`) en de kindregel zelf licht op.
>
> **Elementregels in de boom (2026-10-07, na 0.13.0):** hernoemen werkt nu
> ook voor elementen zoals voor mappen en diagrammen (klik = selectie,
> nog eens klikken of F2 = hernoemen, dubbelklik, contextmenu);
> `elementSelectie` in de modelleren-store. Slepen van een element uit de
> boom op het canvas gaf een verbodsbord: de boom sleept met
> `effectAllowed "copyMove"` en de canvas zette `dropEffect "link"`, wat de
> browser weigert; de canvas kiest nu een dropEffect binnen wat de bron
> toestaat (`DiagramCanvas.jsx`, handleExternDragOver). Multiselectie in de
> boom: **Shift+klik** selecteert een bereik binnen dezelfde lijst
> (map-inhoud of profielsectie, `data-lijst`/`data-sleutel`, volgorde uit de
> DOM, anker = laatst geklikte regel); de eerste **Ctrl+klik** neemt de al
> geselecteerde regel mee (Explorer-gedrag), anders sleepte die ene niet
> mee met de bundel. Slepen van een regel buiten de bundel verplaatst
> alleen die regel.
>
> **Project op de server (2026-10-07, plan *Projectsync* stap 1):** het
> project heeft nu een naam en een id (`project` in `studio-modelleren`; het
> werkbestand is daarmee "studio-project" **v2**, v1 wordt bij import
> opgewaardeerd). Menu **Project** toont de naam en de sync-stand ("alleen
> lokaal" / "server v3 · 12:04") en heeft *Hernoem project…*, *Nieuw project…
> (huidige parkeren)* (optioneel eerst als JSON exporteren, dan alle stores
> leeg), *Naar server sturen* (POST/PUT op `/api/studio/projecten`, met
> versiecontrole: bij een conflict kies je overschrijven of afbreken) en *Van
> server ophalen…* (dialoog `activities/ProjectServerDialoog.jsx` met alle
> projecten van ingelogde gebruikers; ophalen vervangt het huidige project).
> API-laag en formaat-normalisatie: `activities/projectSync.js`. Samenwerken
> is hiermee "om de beurt"; live operaties volgen in stap 2 van het plan.
> Eigen profielen/vormen/iconen (M2) en klassieke editors reizen niet mee.
>
> **Operatielaag (2026-10-07, plan *Projectsync* stap 2, onderdeel 1–2):**
> `studio/sync/operaties.js` wikkelt de model-, structuur- en kruisverband-
> acties om tot benoemde operaties `{store, op, args}` die in een
> gepersisteerde outbox (`sync/outbox.js`, sleutel `studio-outbox`) landen;
> een diff-vangnet meldt wat buiten de acties om verandert (undo/redo,
> migraties) als `patch…`-operaties. `pasOperatieToe` voert een operatie van
> een ander uit via dezelfde actie, met de undo gepauzeerd **en gerebased**
> (anders zou je eigen Ctrl+Z andermans werk wissen).
>
> **`laadModel` via het vangnet (2026-11-06, besluit Mark: "Nu liever defensief").**
> Een hele vervanging als één operatie zette een wijziging van buitenaf terug: een
> open tab stuurde zijn oude kopie, en een PUT van FUNDAMENT op project Inrichten
> was weg. `laadModel` staat daarom niet meer in `MODEL_OPS`; het vangnet stuurt
> alleen wat inhoudelijk verschilt (`diffMap` vergelijkt bij een andere referentie
> ook de inhoud, `gelijk`). Een tab die zijn eigen kopie herlaadt, stuurt niets.
> Oude `laadModel`-ops in een serverlog blijven naspeelbaar. Aan de serverkant
> weigert een volledige PUT zolang er iemand in het project bezig is (BACKEND,
> api 0.20.0: 409 `reden: "project_in_gebruik"` met `anderen`). De Studio noemt
> daarvoor de eigen tab in elke PUT (`clientId` in body en `X-Omnium-Client`), vraagt
> bij "in gebruik" niet om te overschrijven maar meldt wie er bezig is, en laat de
> stille compactie het later opnieuw proberen.
>
> **Stempels op een gedeeld project (2026-12-12, besluiten Mark; serverkant BACKEND).**
> `aangemaakt`/`gewijzigd` (datatype Stempel in `projectMetamodel.js`) reizen niet mee in de
> args van een operatie. De Studio leidt ze bij het toepassen af uit de kop die de server zet:
> `door` = `actor` (token), `namens` (alleen `OMNIUM_NAMENS_ACCOUNTS`), `tijdstip` = `tijd`
> (servertijd, UTC, op milliseconden), en `via` zoals de client die in de batch opgaf. Elke client
> komt zo op dezelfde stempel uit. De schrijvende client krijgt zijn eigen ops niet via SSE terug
> en vervangt zijn voorlopige stempel met de kop uit de `201`. Bij een snapshot-`PUT` laat de
> server elke stempel weg die niet al in de vorige stand stond en niet de kop is van een op in het
> log (keuze Mark: weglaten, geen 422; antwoord `stempelsWeggelaten`). Een nieuw project of import
> (`POST`) houdt zijn stempels als lokale geschiedenis (keuze Mark: bewaren). Wat niet wordt
> afgevangen: een echte stempel die naar een ander element verschuift (dat vraagt modelkennis).
> Elementen uit een gebruikt project staan alleen als verwijzing in de blob, dus zonder stempels.
> Code: `handlers/studio_stempel.go`.
>
> **Stempels in de Studio (2026-12-12, OMNIUM-UI).** `studio/sync/stempels.js` zegt per soort wat
> inhoud is: een element alles behalve de weergavesleutels in `data` (kleur, achtergrondKleur,
> randStijl, zOrde) en `data.uuid`; een diagram naam, beschrijving en welke elementen erop staan
> (niet posities, maten, lijnen); een map naam, beschrijving en wat erin staat (verhuist iets,
> dan zijn oude en nieuwe map gewijzigd; niet kleur of volgorde); een kruisverband soort en
> richting. Nieuw = `aangemaakt`, inhoudelijk anders = `gewijzigd`; weghalen stempelt niets.
> `studio/sync/operaties.js` bepaalt wanneer:
> - **Een handeling** is een omwikkelde actie, een `patch…`-operatie met `handeling: true` in haar
>   eerste argument, of een vangnet-wijziging van een store met `netIsHandeling` (de
>   kruisverbanden: die hebben geen omwikkelde acties). De assistent past zijn voorstel toe in
>   `alsHandeling({via: "assistent · <model>"})`; de MCP markeert zijn patches in `naarOps` en
>   stuurt `via` mee (de naam van de MCP-client, bv. "Claude Code (MCP)", of `OMNIUM_MCP_VIA`).
>   Undo/redo en andere vangnet-patches zijn geen handeling: ze brengen de stempels mee die er waren.
> - **Geen stempel:** wat binnen `alsAfleiding` gebeurt (migreerModel na elke wijziging, de
>   afgeleide connectoren, SHACL/Cedar, het bijwerken van veldkopieën) en de uuid-aanvulling.
> - **Zetten** gebeurt stil (`zetStil`): geen operatie, geen undo-stap, en `isStil()` is waar,
>   zodat boomregels er niet op reageren.
> - **Eigen handeling:** een voorlopige stempel (ingelogde gebruiker of leeg, eigen klok). De
>   operatie krijgt een `stempelSleutel`; na de `201` vervangt `vervangVoorlopig` de stempels die
>   er nog onveranderd staan door de kop van de server. De verzender splitst een batch waar `via`
>   wisselt. **Van een ander:** `verwerkOp` geeft de kop door aan `pasOperatieToe`, dat de stempel
>   zet vóór de undo-rebase. Een lokaal project houdt de voorlopige stempel.
> - **Tonen:** `diagramcore/inspector/StempelRegels.jsx` onder de kop van een element, in de
>   eigenschappen van een diagram en van een map ("Aangemaakt door … op …", "Laatst gewijzigd …").
> - **Exporteer project** vraagt, als er stempels zijn, of de bewerkers mee moeten (vinkje, standaard
>   aan); een reservekopie vóór het vervangen neemt alles mee. `projectMetamodel.test.js` bewaakt
>   dat de `*.studio-project.json` in de repo geen stempels hebben (de repo is publiek).
> - **Formaat:** elementen, diagrammen en mappen worden overal met spread gekopieerd, dus ook een
>   oudere Studio houdt de stempels; alleen de kruisverbanden lieten ze bij het normaliseren vallen
>   (nu niet meer). `PROJECT_FORMAAT_VERSIE` blijft 4.
> Tests: `sync/stempels.test.js`, `sync/verzender.test.js` (batch per werktuig, vervangen na de
> 201), e2e `108-studio-stempels.spec.js`.
>
> **Register bouwen (2026-11-07, besluit Mark 07-11: "het model is de bron voor het
> genereren").** *Project → Register bouwen…* laat de server het register uit dit project
> bouwen. Volgorde in `studio/registerBouwen.js`: snapshot bijzetten (`snapshotNu`; de server
> bouwt uit de snapshot en weigert bij achterstand met 409), beheerwachtwoord vragen (verborgen
> invoer), `POST /admin/rebuild {project_id}` met header `X-Beheer-Wachtwoord` (rol admin). De
> API haalt de V3 bij de render-sidecar (`POST /export/v3`, RENDER_API.md), draait codegen en
> herstart; de Studio wacht tot `/health` weer antwoordt en toont stappen, bron
> (`project_versie`, `tot_volgnummer`) en meldingen. Het item verschijnt alleen als
> `GET /admin/rebuild/status` bestaat (devloop); op app geeft die 404 en blijft het weg. Het is
> uit zolang het project niet op de server staat. Let op: de rebuild in de IDE gebruikt nog de
> oudere vorm met het wachtwoord in het pad (`/admin/rebuild/{wachtwoord}`).
>
> **Werkruimte en live-sync (2026-10-07, onderdeel 3–4):** de projectboom-store
> is in twee lagen gesplitst: project (mappen, plaatsing, identiteit; sleutel
> `studio-modelleren`) en werkruimte (tabs, actieve tab, open/dicht mappen;
> sleutel `studio-werkruimte:<projectId>`, per project bewaard). Het werkbestand
> is v3, zonder tabs en viewports. Staat het project op de server en is
> *Project → Live synchroniseren* aan, dan stuurt `sync/verzender.js` de outbox
> in batches naar `POST /api/studio/projecten/:id/ops` en haalt hij elke 5 s (en direct na elke eigen verzending)
> de operaties van anderen op (`GET …/ops?vanaf=`), toegepast via
> `pasOperatieToe`. *Naar server sturen* maakt eerst de outbox leeg en zet de
> snapshot met `tot_volgnummer`; *Van server ophalen* laadt de snapshot en
> daarna de operaties erna. De menu-kop toont de stand (gesynchroniseerd, N te
> verzenden, offline, niet op de server). **SSE (onderdeel 5):** `startKanaal()`
> opent een `EventSource` op `GET …/events`; operaties komen dan direct binnen
> ("live" in de menu-kop), de poll blijft als terugval zolang het kanaal
> verbroken is en voor het verzenden zelf. **Compactie (onderdeel 6):** staat het
> log 200 operaties voorbij de snapshot-grens en is de client bij, dan zet hij
> stil een nieuwe snapshot; de server ruimt de operaties t/m de grens op. Wie
> met een ouder volgnummer binnenkomt krijgt "snapshot nodig" en laadt de
> snapshot opnieuw (tabs blijven), daarna de operaties ná de grens.
> **Projectwissel (10-11):** `haalBinnen` en de SSE-handlers onthouden voor welk project ze
> ophalen. Wisselt de Studio intussen van project (MAIN ↔ branch, *Van server ophalen*), dan
> wordt het antwoord van het vorige project genegeerd: geen operaties en geen volgnummer van het
> ene project in het andere (een poll of event die nog onderweg was tot het kanaal dicht ging).
> **Wie is online (onderdeel 7):** het SSE-kanaal meldt aan- en afmeldingen
> (`event: presence`); rechts in de menubalk staat "N anderen online" met de
> namen in de tooltip (`StudioAanwezig.jsx`), en het Project-menu toont
> "Online: …". Zonder auth heet iedereen "anoniem".
> **Geen volledige PUT zolang anderen bezig zijn (2026-11-06, besluit Mark: "nu liever
> defensief"):** `PUT /api/studio/projecten/:id` vervangt de hele blob, en open tabs merken
> dat niet. Op cg-test draaide een script zo'n PUT terug, doordat een open tab later een
> `laadModel`-op met zijn oude kopie stuurde. De server weigert de PUT nu met **409**,
> `reden: "project_in_gebruik"` en `anderen: [{clientId, actor, bron, laatst?}]`, zodra een
> **andere** client bezig is: een open SSE-verbinding (`bron: "verbonden"`) of een operatie in
> de laatste 5 minuten (`bron: "recent"`). Er verandert dan niets. De eigen tab noemt zich met
> `clientId` in de body of de header `X-Omnium-Client`. Zonder clientId, bij een script of een
> oudere Studio, telt elke verbinding als een ander. De gewone versie-409 heet nu
> `reden: "versie_verouderd"`; beide antwoorden geven `server` mee. **Uitzondering** (ook
> besluit Mark 06-11): een snapshot van een tab die zelf live verbonden is (open SSE) en alle
> operaties al heeft (`tot_volgnummer` ≥ het laatste volgnummer), mag wel. Die stand is gelijk
> aan wat de anderen hebben. Zo blijven compactie en de snapshot voor *Kopieer als SVG-link*
> werken als je samenwerkt. Een script zonder SSE of een tab die achterloopt valt er niet
> onder; de server vertrouwt hierbij een bijgewerkte, verbonden tab en controleert de inhoud
> zelf niet. Studio 0.31.0 stuurt `clientId` al mee. Hele modellen vervangen
> hoort eigenlijk bij versiebeheer; dat is nog niet uitgewerkt. Code:
> `handlers/studio_project_in_gebruik.go`.
> **Branch = afgeleid project (in aanbouw, stap 1; besluit Mark 09-11, werkplaats-plan §4B in
> de Fundament-docs).** De werkplaats werkt op een branch van een projectmap, niet op MAIN. Een
> branch is een **afgeleid project**: afsplitsen kopieert het hele project op volgnummer N, met
> herkomst `{ouderProject, basisVolgnummer, mapId}` en een onveranderlijk bewaarde basis
> (BACKEND: snapshot + staart-ops). De ids blijven gelijk, zodat generatie, render, export en de
> traceregels (bronElementId) zonder kennis van branches werken. De map is de scope. Binnen een
> branch werk je live samen (SSE per project); MAIN-wijzigingen zie je pas na bijwerken of mergen.
> Stap 1 = herkomstregel en de lijst *verschil met MAIN*; mergen gaat dan nog met de hand.
> Terugmergen via de Studio (vinkjes per wijziging, samenhang, uitgangspunt na de merge): plan
> `docs/plans/2026-11-14 Branch terugmergen — keuze per wijziging en samenhang (plan).md`.
> **Samenvoegen naar MAIN (stap 1, 14-11):** knop in *Verschil met MAIN…*. Alles uit de branch
> gaat mee; een conflict blokkeert (knop uit); eigen wijzigingen moeten eerst verzonden zijn;
> wijzigingen buiten de map gaan alleen na bevestiging mee. Daarna haalt de branch MAIN op (optie
> A, bijwerken): branch en MAIN zijn gelijk en de samengevoegde stand is de nieuwe basis. De API
> (`POST …/samenvoegen`) laat de sidecar samenvoegen (`/samenvoegen`, `samenvoegProjecten` in
> `render-svc/studioProfielen.js`): de zuivere kern is `studio/takken/samenvoegen.js`
> (`voegSamen` = drieweg per eenheid, `opsVoorVerschil` = de patch-ops van stand naar stand). De
> sidecar speelt beide lijsten ops na op de echte stores en weigert (422) als de uitkomst niet
> klopt. De API schrijft ze in één transactie weg (ouder en branch op slot, controle op hun laatste
> volgnummer) en vervangt de basis; via SSE krijgen open Studio's de ops. Tests:
> `samenvoegen.test.js`, render-svc `server.test.mjs`, Go `studio_project_samenvoegen_test.go`, e2e
> `63-studio-samenvoegen-naar-main`. **Grenzen:** volgorde-alleen-wijzigingen in de boom (omhoog/
> omlaag) uit de branch gaan niet mee; de nieuwe volgorde is die van MAIN met nieuwe plaatsingen
> achteraan.
>
> **Kiezen met vinkjes (stap 2a, 14-11):** het verschil staat in een boom (`studio/takken/keuzeBoom.js`):
> map → submap → diagram of element → relatie onder haar bron. Een vinkje op een ouder zet alles
> eronder; half gekozen toont een half vinkje. Gekozen gaat naar MAIN; niet gekozen blijft in de branch
> en komt bij de volgende vergelijking terug. Een conflict staat standaard uit (MAIN houdt de zijne);
> aangevinkt wint de branch. Wat buiten de map ligt staat standaard uit. De keuze gaat als
> `keuze: {sleutel: bool}` naar `POST …/samenvoegen`; `voegSamen` maakt daarmee de nieuwe MAIN én de
> nieuwe stand van de branch (`nieuwTak`). Zolang de samenhanggraaf (stap 3) er niet is, weigert de
> server een keuze die een verwijzing stuk maakt (`409 samenhang`, `samenhangFouten`). Sinds 14-11
> (voorstel Mark) is het vinkje een **schuifje met drie standen**: ↶ MAIN overnemen in de branch
> (keuze `"terug"`, letterlijk: ook een veld dat MAIN niet heeft, bv. geen `kleur`, verdwijnt),
> – niets doen, → naar MAIN (bij een conflict: MAIN overschrijven). De tekst per stand hangt af van
> de status (`schuifTeksten` in `keuzeBoom.js`); op een map is de stand "gemengd" als de kinderen
> verschillen.
> **Per veld (stap 2b, 15-11):** een element in alle drie de standen wordt per veld samengevoegd
> (`veldenVan`; verschillende velden aan beide kanten = geen conflict); met twee of meer gewijzigde
> velden krijgt het in de boom een regel per veld (keuze `<elementsleutel>#<veld>`). Ook de velden
> binnen een compartiment, gekoppeld op hun uuid (`data.uuid`, zie projectformaat 4 hieronder), anders op naam
> (een hernoeming op dezelfde plek, zelfde type, blijft één veld: `lijnVeldenUit`). Een beheerder kan
> de uuid's in de eigenschappen laten tonen (Studio-instellingen → Modelleren; `studio/uuidZichtbaar.js`).
> **Projectformaat 4 (15-11):** elk modelelement en elk veld van canoniek-uml heeft een uuid. De
> Studio vult een ontbrekende uuid zelf aan, na het openen van een project en na elke eigen wijziging
> (`studio/uuidAanvulling.js`), als gewone operatie maar zonder undo-stap; met alleen leesrecht niet.
> De uuid is **afgeleid** (uuid v5, `afgeleideUuidMaker` in `canoniek-uml/uuids.js`): uit de stam van
> het project (bij een branch zijn MAIN) en het element-id, en voor een veld uit de uuid van het
> element, het compartiment en de veldnaam van dat moment. Twee clients die tegelijk een oud project
> openen, komen zo op dezelfde uuid's; eenmaal gezet blijft een uuid staan, ook bij hernoemen. Na de
> wijziging van een ander vult een client niets aan (dat doet de maker), zodat een late aanvulling
> geen gelijktijdige hernoeming terugdraait. Alle projecten op een server in één keer:
> `scripts/projecten-uuids-aanvullen.mjs --omnium <url> [--toepassen]` (beheerderstoken; zonder
> `--toepassen` alleen kijken), dat dezelfde uuid's als operaties stuurt.
> De vergelijking is `studio/takken/verschilMetMain.js`: een zuivere drieweg op drie
> gematerialiseerde werkbestanden (basis, tak, MAIN) met per element, diagram, map en
> kruisverband `nieuw`/`gewijzigd`/`weg`/`conflict`/`main` (alleen op MAIN veranderd), de
> verschillende velden (`data.*` uitgesplitst) en `inScope` (plaatsing, een relatie volgt haar
> bron, een kind zijn boomouder). Materialiseren (`sidecarImport.maakStand` + `speelOpsNa`) kan
> niet in de browsertab zelf, want `maakStand` ontkoppelt de gekoppelde stores: dat doet de
> render-sidecar (`POST /vergelijk {basis, tak, main, mapId}`, elk `{profiel: werkbestand, ops}`;
> `vergelijkProjecten` in `render-svc/studioProfielen.js`). De Studio vraagt het aan de API
> (`GET /api/studio/projecten/:id/vergelijk`, BACKEND), die basis (`…/basis`), branch en MAIN
> ophaalt en de sidecar aanroept. In de Studio: het Project-menu toont bij een branch de regel
> *Branch van "…" · map "…" · basis #N · afgesplitst … door …* (`takken/herkomst.js`; de herkomst
> komt mee bij het ophalen, en wordt voor een eerder geladen project eenmalig nagevraagd) en het
> item *Verschil met MAIN…* (`takken/VerschilMetMainDialoog.jsx`): telling per status, per status
> een lijst met soort, naam, profiel en velden, het merk *buiten de map*, filters (alleen in de
> map; wat alleen op MAIN veranderde) en een waarschuwing als er nog eigen wijzigingen te verzenden
> zijn. Een diagram opent met een klik, een element via het eerste diagram waarop het staat. In
> *Van server ophalen…* staat bij een branch "branch van …".
> **Maat per diagram (10-11, Mark):** het Studio-canvas heeft geen `key` per diagram; de
> node-rebuild in `DiagramCanvas.jsx` hergebruikt per id het bestaande React Flow-node-object
> (measured, dragging, …). Omdat de node-id het elementId is, nam een element bij een
> diagramwissel zijn React Flow-maat van het vorige diagram mee (width/height na met de muis
> resizen): vak smal, omhulling en aanhechtpunten breed, lijnen in het niets. Nu alleen
> hergebruik binnen hetzelfde diagram (`nodesDiagramRef`); e2e `59-studio-maat-per-diagram`.
> **Klembord over projecten en tabs (KLEM-1, 11-11, Mark):** het klembord voor elementen
> (Ctrl+C/Ctrl+V op het canvas) en voor diagrammen (*Kopieer diagram* in de boom) staat in
> `studio/klembord.js`: in het geheugen én in localStorage (`studio-klembord:elementen`,
> `studio-klembord:diagram`), met het bronproject, de profielversie en de **inhoud**: de
> gekopieerde elementen, hun kinderen in de boom (de GE's van een ENT) en de connectoren
> ertussen. Zo plak je na een projectwissel, of in een andere tab, in een ander project. Binnen
> hetzelfde project is alles als voorheen (verwijzing, of kopie met "(kopie)"). Uit een ander
> project (`uitAnderProject`) is er een keuze, omdat de uuid de identiteit is: **als hetzelfde
> element** = id en uuid blijven; staat het er al (zelfde id, of zelfde uuid onder een ander
> id) dan wordt het bestaande hergebruikt en **niet overschreven**; zelfde id met een andere
> uuid is een conflict en wordt niet geplakt (melding: plak als kopie). **Als kopie** = nieuwe
> id's, uuid's weg (ook van velden), namen blijven. Op het canvas vraagt Ctrl+V de keuze en
> kiest Ctrl+Shift+V meteen de kopie; in de boom staan beide onder *Plak diagram "…" uit "…"*.
> Plakken blijft binnen dezelfde taal en weigert bij een andere hoofdversie van het profiel.
> Zuivere regels: `bereidPlakVoor`, `verzamelInhoud`, `vervangIdsInElement` (getest); e2e
> `61-studio-klembord-ander-project`. Twee tabs met twee projecten kan sinds de werkkopie
> per project (hieronder).
> **Gebruikte projecten (10-12, Mark; plan `docs/plans/2026-12-10 Gebruikte projecten …`, fase 0
> t/m 2):** een project kan een ander project **gebruiken, by reference**: je verwijst naar zijn
> elementen, ze worden niet gekopieerd. *Project → Gebruikte projecten…* voegt er een toe (van de
> server of uit een bestand), laadt opnieuw of haalt weg. De regel staat in het werkbestand,
> `structuur.gebruikt` (id → `{id, naam, versie?, concept?, bron?}`), en reist als
> `zetGebruikt`/`wisGebruikt` in `patchStructuur` mee in de projectsync (zoals de bundels: buiten
> de structuur-undo). De **inhoud** staat niet in het werkproject: `studio/gebruikt/
> gebruikteProjectenStore.js` laadt haar bij het openen (snapshot plus operaties, nagespeeld op
> losse stores) en houdt haar alleen-lezen vast. In de zijbalk staat onder de mappen de sectie
> *Gebruikte projecten*: per project een wortel met een slotje, met zijn mappen, elementen en
> diagrammen. **Verwijzen** kan in een eigenschap van het datatype `element-verwijzing`: de kiezer
> toont dan eerst het project, en de waarde is `{projectId, profielId, elementId}`
> (`diagramcore/model/projectVerwijzing.js`; oplossen via `resolveerElementRef`). Wie een model wil
> lezen zonder te weten of het het werkproject is, vraagt het aan `studio/projectContext.js`
> (`standVan`, `elementVan`). Regels: niet zichzelf, geen kring. **Op het diagram (fase 3, 11-12):**
> sleep een element uit de sectie naar een diagram. De knoop krijgt de verwijzing als id
> (`@<project>::<taal>::<element>`, `diagramcore/model/vreemd.js`), een slotje met de naam van het
> project, en is alleen-lezen (`GebruiktElementPaneel` in de inspector). In de taal van het diagram
> zelf houdt het element zijn elementtype, dus de verbindingsregels gelden en je tekent er een
> relatie naartoe; die staat in het werkproject met de verwijzing als `target`. Wat nog niet kan
> (versies en pinnen, index van de server, `referenceResolvers`, de tekenaar en de render-API,
> exports, MCP, takken) staat in §15 van het plan. **Versies (fase 4, Studio-kant, 11-12):** een
> modelproject brengt een versie uit met een index (`uitgaveIndex`, schema
> `docs/api/studio-uitgave-index.schema.json`); een werkproject pint een versie
> (`structuur.gebruikt[id] = {id, naam, lijn, versie, bron: "centraal"}`), laadt eerst alleen de
> index en haalt elementen op verzoek (`laadGepind`, `vraagElementen`); bijwerken toont een
> overzicht (`indexVerschil`). De serverroutes staan in §16 van het plan (sinds api 0.43.0 op de
> server). **Diagrammen bekijken (12-12):** een diagram van een gebruikt project opent alleen-lezen
> in `GebruiktDiagramVenster.jsx` (stand in `gebruiktDiagram.js`), getekend met `diagramSvg` van de
> ene tekenaar. Openen kan vanuit de sectie, met ↗ in een diagramverwijzing, met de knop in
> `GebruiktElementPaneel`, en met dubbelklik op een element (ook op een geplaatst element uit een
> gebruikt project) waarvan de doorklik naar zo'n diagram wijst. Een diagramverwijzing over
> projecten heen is `{projectId, profielId, diagramId}` (`normaliseerVerwijzing` houdt `projectId`
> vast; zonder `projectId` wijst hij binnen het project van het element). `alleDiagrammen({
> metGebruikt: true })` geeft de keuzelijst van de inspector ook de groepen van gebruikte
> projecten. Bij een vastgezette versie haalt `laadVolledig` (`GET …/model/:lijn/:versie`) eerst
> de hele uitgave; daarna heeft het project de volledige stand (`volledig: true`).
>
> **Werkkopie per project (TAB-1, 11-11, Mark):** tot 11-11 had de browser één werkkopie
> (modellen in IndexedDB onder `studio05-<profiel>`, projectlaag in localStorage onder
> `studio-modelleren`). Twee tabs met twee projecten schreven naar dezelfde plek; nagespeeld:
> na herladen heette tab 1 "GPK" met de entiteiten van Evenementen, en dat is ook wat een
> snapshot naar de server stuurt. Nu staat het project-id achter elke bewaarde sleutel
> (`<basis>::<projectId>`): de modelstores (`studio05-<profiel>::…` in IndexedDB), de
> projectlaag (`studio-project::…`), de kruisverbanden (`studio-kruisverbanden::…`) en de
> outbox (`studio-outbox::…`); de werkruimte was al per project. Een tab onthoudt zijn project
> in `sessionStorage["studio-tab-project"]` (overleeft herladen); een nieuwe tab opent
> `localStorage["studio-laatste-project"]`: het project van de tab die je het laatst gebruikte
> of bewerkte. Bij een projectwissel (`zetProject` met een ander id → `zetOpslagRuimte`)
> schrijven alle stores eerst wat nog wacht naar de sleutel van het vorige project en gaan dan
> verder onder de nieuwe; de werkkopie van het vorige project blijft staan. *Nieuw project*
> wisselt daarom eerst en maakt dan leeg. **Verhuizing:** de oude sleutels zonder project
> horen bij het project dat in `studio-modelleren` stond; dat id wordt één keer vastgelegd
> (`studio-werkkopie-oud-project`) en alleen dát project neemt ze over (de modelstores
> verhuizen en de oude sleutel verdwijnt; `studio-modelleren` wordt alleen nog gelezen).
> **Opruimen:** `studio/werkkopie.js` houdt in `studio-werkkopieen` bij welke werkkopieën er
> zijn; bij het starten verdwijnt wat 30 dagen niet is bewerkt (nooit het project van de tab
> zelf). Een project dat alleen lokaal bestond is dan weg; vóór 11-11 was het al weg zodra je
> een ander project opende. **Grenzen:** twee tabs op *hetzelfde* project delen nog steeds
> één werkkopie (de laatste schrijver wint lokaal; de server-sync houdt ze gelijk); de
> klassieke editors met eigen opslag doen niet mee; een oudere Studio-versie leest de nieuwe
> sleutels niet. Regels en tests: `diagramcore/model/opslagRuimte.js` (+ test, ook
> `opslag.js` `oudeNaam`/`geladen`), `studio/werkkopie.js` (+ test); e2e
> `62-studio-werkkopie-per-project` (twee tabs; verhuizing van de oude werkkopie).
> **Profielversie in het project (11-11, Mark):** een model (M1) leunt op zijn profiel (M2), en
> de profielen zitten vast in de Studio. Daarom heeft elk profiel een eigen versie
> (`DiagramType.versie`, semver; zonder eigen versie zet de registratie "1.0.0") en noteert het
> werkbestand per profiel met inhoud de versie waarmee het is bewaard: `profielVersies`
> (`{diagram05: "1.0.0", …}`, naast `profielen`). Bij *Van server ophalen* en *Importeer
> project* vergelijkt de Studio de notitie met zijn eigen profielen. Alleen een project dat
> **nieuwer** is dan de Studio geeft een melding: andere hoofdversie = het model kan hier iets
> anders betekenen, niet bewerken; nieuwere minor = typen of eigenschappen kunnen hier
> ontbreken. Een ouder project gaat zoals altijd door `hooks.migreerModel`; een project zonder
> notitie is van vóór deze regeling. Bij het bewaren blijft een nieuwere notitie staan (hier
> bewaren maakt de inhoud niet ouder), net als de notitie van een profiel dat deze Studio niet
> kent. We verwijzen en sluiten niet in: een profiel is ook code (hooks, adapters), en kopieën
> per project lopen uit elkaar. Insluiten past later alleen bij een export voor archief.
> **Wanneer verhogen:** major = bestaande modellen veranderen van betekenis of vragen een
> migratie; minor = uitbreiding; patch = alleen weergave. De bewaking staat in render-svc
> (de enige plek waar alle profielen in Node laden): `profielVersies.vast.json` met per
> profiel versie + vingerafdruk van de structuur; `npm test` faalt bij een structuurwijziging
> zonder versieverhoging, `npm run profielversies` legt vast na een verhoging. Logica:
> `diagramcore/types/profielVersie.js` (zuiver, getest); e2e `60-studio-profielversie`.
> Vervolg op de backlog: PROF-1 (profielen als project; de verwijzing wordt dan "profiel X,
> versie N uit dat project") en KLEM-1 (klembord over tabs).
> **Projectnaam in de menubalk (10-11, Mark):** achter de menutitel *Project* staat de naam van
> het open project; bij een branch "⑂ naam (van MAIN-naam)" in paars, met de volledige
> herkomstregel als tooltip (`projectKop` in `takken/herkomst.js`, menu-veld `naast` in
> `MenuBar.jsx`).
> **Branch maken (10-11, Mark):** rechtsklik op een map → *Branch maken…*
> (`maakBranchVanMap` in `modellerenActivity.jsx`, pure hulp in `takken/branchMaken.js`). Alleen
> vanuit MAIN en voor een project op de server. Eerst zoekt de Studio in de projectenlijst een
> niet-gearchiveerde branch van dit project met dezelfde `herkomst.mapId`; bestaat die (ook een van
> de werkplaats, die per dienst-map onder E-diensten een branch maakt en hem zo terugvindt), dan
> biedt hij die aan om te openen in plaats van een tweede te maken. Daarna gaan eigen wijzigingen
> eerst naar de server (anders mist de branch ze), vraagt hij de naam (standaard
> "<project> — <map>") en roept `POST …/afsplitsen {naam, mapId}` aan; daarna kun je de branch
> meteen openen (zelfde weg als *Van server ophalen…*, `openServerProject`). Een 409
> `branch_bestaat` met `projectId` (BACKEND, voorgesteld) behandelt de Studio als "open de bestaande".
> Stap 2 (3-weg-merge naar ops op MAIN met
> `verwachtLaatsteVolgnummer`, scope afdwingen, bijwerken vanaf MAIN) en stap 3 (verschil in
> diagram en inspector, `/vergelijk` en `/samenvoegen`) wachten op Mark.
>
> **Werkruimte op de server (2026-10-08):** tabs, actieve tab en open/dicht
> mappen gaan per gebruiker per project naar `…/werkruimte` (laatste schrijver
> wint, `sync/werkruimte.js`); bij het openen van een project neemt de Studio
> de serverwerkruimte over als die nieuwer is dan de lokale, zodat je op een
> andere computer verdergaat waar je was.
>
> **Tabs en diagrambundels (2026-11-06, Mark):** tabs zijn te verslepen (de
> volgorde hoort bij de werkruimte) en hebben een rechtsklikmenu: *Sluiten*,
> *Sluit andere tabs*, *Sluit alle tabs links/rechts*, *Sluit alle tabs* en
> *Bewaar open tabs als bundel…*. Een **diagrambundel** is een benoemde set
> diagrammen. Een eigen bundel staat in je werkruimte (`inhoud.bundels`, een
> lijst; geen Go-wijziging: de server bewaart de werkruimte als vrije JSON).
> *Deel met het project* zet een **kopie** in de projectstructuur
> (`structuur.bundels`, id → bundel); die gaat als `patchStructuur`
> (`zetBundels`/`wisBundels`) via het vangnet naar de anderen, en speelt na in
> `structuurKern` (MCP, EA-sidecar). Een gedeelde bundel staat niet in de
> structuur-undo (`structuurFoto` = mappen + plaatsing). **Openen voegt toe**:
> de diagrammen van de bundel komen bij de open tabs, de eerste wordt actief;
> een verwijderd diagram valt stil weg. De sectie *Bundels* staat boven *Mappen*
> in de zijbalk (👥 = gedeeld). Bewust (nog) niet: taakbalkposities in de
> werkruimte (die zijn per apparaat), en rechten per bundel (wie het project
> mag bewerken, mag een gedeelde bundel wijzigen).
>
> **Elementen maken en nesten in de boom (2026-11-06, fase 0 van het plan "Linked
> data als M2" §8, akkoord Mark).** Een element hoeft niet op een diagram te staan.
> - Menu's zo kort als het kan (Mark, 06-11): lost *Nieuw …* op tot één type, dan
>   meteen *Nieuw gegevenselement hierin*; bij één taal met meer typen vervalt de
>   taal-laag; pas bij meer talen *Nieuw element ▸ taal ▸ type* (`nieuwMenu`).
> - *Nieuw element ▸ taal ▸ type* op een map maakt het element in die map (naam
>   vragen, geen diagram-voorkomen). Zet je het later op een diagram, dan blijft de
>   plaatsing staan: de boomregel (BOOM-1) raakt alleen niet-ingedeelde elementen.
> - *Nieuw element hierin* op een element maakt een **échte relatie** die ook de
>   `hierarchie` van het profiel is: een lidmaatschap (M3 `containerVoor`; xsd, wsdl,
>   packages met `bevat`) óf een insluitende relatie (M3-aard `insluiting`; een GE ín
>   een entiteit = compositie in het canonieke model, Mark 06-11). Beide zijn
>   exclusief: een deel hoort bij één geheel. Een hiërarchie zonder die aard (OAS
>   `ref`, GraphQL `veldtype`) is een graaf en doet niet mee; anders zou de boom het
>   kind na het maken nergens tonen, of zou omhangen andere verwijzingen weghalen. Een element naar een ander element slepen hangt het om (zijn eigen
>   plaatsing vervalt: het reist met de container mee); een kind naar een map slepen
>   haalt het uit de container (de relatie gaat weg) en zet het in die map. Ook
>   *Uit de container halen* in het menu zet het in de map van de oude container.
> - **Vaste keuze bij een type met zowel `containerVoor` als `uitwerking`:** wat het
>   type kan bevatten (zelfde taal) wordt een echte relatie (*Nieuw element hierin*,
>   slepen); al het andere is alleen ordening (*Nieuw element als uitwerking*, of een
>   diagram/element erop slepen). Een uitwerking ziet een export niet; een relatie wel.
> - De regels van omhangen (alleen boomrelaties, verbindingsregels, geen kring,
>   één ouder) staan in `diagramcore/model/omhangen.js`: `hangOmNaarContainer`
>   (canvas, lidmaatschap) en `hangOmOnder` (boom, lidmaatschap of insluiting). Het
>   profieltype geeft `maakElement`, `hangOmNaarContainer` en `hangOmOnder` door.
> - **Eén boomouder** (besluit Mark 04-11): `bouwHierarchie` (`studio/boomRegels.js`)
>   kiest bij meer hiërarchie-ouders de **eerste in vaste volgorde** (relaties op
>   connector-id, daarna de hook `hierarchieParen`); tot 06-11 won de laatste in
>   elementvolgorde, en die verschilt per client. Een kandidaat die een kring sluit
>   telt niet en staat in `kringen`. De **weergave** toont een kind nog onder elke
>   ouder: OAS (`ref`) en GraphQL (`veldtype`) gebruiken de hiërarchie bewust als
>   graaf (een schema onder elke operatie die het gebruikt). De weergave kapt een
>   kring af op diepte 8; een echte validatie van kringen hoort bij het M2.
> - **"Op geen enkel diagram"** is in de boom geen cursief meer (dat klonk als een
>   fout, terwijl je elementen nu bewust in de boom maakt) maar een rustig teken ◌ met
>   uitleg; weghalen blijft veilig. In de elementen-browser van het canvas blijft
>   cursief, daar wijst het op wezen.
> - **Diagram starten vanuit de boom** (Mark, 06-11): rechtsklik op een element →
>   *Nieuw diagram hiermee (met n kinderen)* zet het element met zijn directe kinderen
>   (bv. een ENT met zijn GE's) op een nieuw diagram in dezelfde map, opent het en
>   draait de eerste auto-layout van de taal. Met een Ctrl-selectie: *Nieuw diagram met
>   de selectie (n)*. Kinderen zonder eigen plaats in een map zijn niet Ctrl-selecteerbaar.
> - **Klikken springt niet meer naar een ander diagram** (Mark, 06-11): een klik op een
>   element toont het in de inspector en selecteert het op het actieve diagram als het
>   daar staat; je blijft waar je bent. Rechtsklik → *Toon gebruik (n) ▸* noemt de
>   diagrammen waarop het staat; kiezen opent dat diagram en selecteert het element.
> - **Kinderen selecteren en meeslepen** (Mark, 06-11): ook een kind zonder eigen
>   plaats (GE onder ENT) is Ctrl/Shift-selecteerbaar (sleutel `el::profiel::id`); bij
>   verplaatsen naar een map gaan alleen de geselecteerde regels mét eigen plaatsing mee
>   (`meeTeNemen`). Naar een diagram slepen neemt de Ctrl-selectie van die taal mee; met
>   **Ctrl (of Alt) bij het begin van het slepen** ook alle kinderen in de boom (bv. een
>   ENT met zijn GE's). Wat al op het diagram staat, slaat over.
> - **Diagram onder een package** (Mark, 06-11): packages (canoniek, puur UML, en de
>   gedeelde `pakket()` van business/component/composite/object/requirements) hebben nu
>   M3 `uitwerking`. Een diagram op een package slepen hangt het eronder, zoals onder een
>   UC-realisatie; een element dat het package kan bevatten blijft een bevat-relatie.
>   Beperking: alleen een package met een eigen plaats in een map (geen genest package).
> - **Kopiëren en plakken op het canvas** (Ctrl+C / Ctrl+V, Mark 06-11, "werkte in de
>   IDE"): de geselecteerde elementen gaan naar een Studio-klembord (niet het
>   systeemklembord, dat draagt de plaatje-acties). Plakken zet **dezelfde elementen**
>   op het actieve diagram van dezelfde taal (verwijzing, geen kopie in het model), met
>   hun onderlinge posities, midden in beeld. Op een ander diagram slaat over wat er al
>   staat; op hetzelfde diagram geeft plakken een extra voorkomen als de taal dat
>   toestaat. Connectoren tussen de elementen tekent het canvas zelf. Niet in de boom
>   (focus in `.studio-project`) en niet als er tekst geselecteerd is. Ook via rechtsklik
>   (*Kopiëren*, *Plakken (n)*). **Plakken als kopie** (Ctrl+Shift+V of rechtsklik, na een
>   bevestiging): nieuwe elementen met "(kopie)" achter de naam en zonder `data.uuid` (een
>   kopie is een ander ding), plus de connectoren tússen de gekopieerde elementen; ze landen
>   via de boomregel in de map van het doeldiagram. Elke plak is één Ctrl+Z. Kopiëren is
>   stil (de Studio heeft geen toast; een melding met OK zat in de weg).
> - **Eén keer in de boom** (Mark, 06-11: "control sleep ENT en daarna control Z een paar
>   keer leverde een kopie op"): de relatie (model) en de plaats in een map (structuur)
>   hebben elk een eigen Ctrl+Z, dus een oude plaats kan terugkomen terwijl de relatie
>   blijft. Hangt een element onder een ouder die in de boom staat, dan toont de boom het
>   alleen daar (`GeplaatstElement`); de oude plaats blijft bewaard en telt weer als de
>   relatie wegvalt. Eén undo voor boom en diagram staat open (zie BACKLOG).
> - Onder een element met `uitwerking` (package, UC-realisatie): ook *Nieuw diagram ▸
>   taal* voor een leeg diagram eronder, naast *Nieuw diagram hiermee*.
> - **Diagram kopiëren en plakken** (Mark, 06-11; "dupliceren in dezelfde map wordt een
>   puinhoop"): rechtsklik op een diagram → *Kopieer diagram* (`kopieerDiagram`); op een map of
>   een element met `uitwerking` → *Plak diagram ▸* (`plakDiagram`):
>   *Elementen niet dupliceren* = een gekloond diagram met dezelfde elementen;
>   *Elementen kopiëren naar deze plek* = de elementen op het diagram plus hun kinderen in
>   de boom worden gekopieerd (ids als heel woord vervangen in diagram en kopieën,
>   `vervangIds`), met de connectoren tússen de kopieën, zonder `data.uuid`; kopieën zonder
>   gekopieerde ouder krijgen een plek onder het plakdoel. Namen blijven; plakken op de
>   plek van het origineel geeft "(kopie)". Elementen via `zetElementen` (één diff-op) en
>   het diagram in dezelfde undo-stap.
> - **Lijnen verschuiven en spreiden** (Mark, 06-11): een lijn zonder knikken die recht is
>   (niet hoekig, of hoekig maar één recht stuk) zijwaarts slepen zet
>   `diagram.lijnen[connector].verschuiving` (px): `verschuifUiteinden` (`zwevendeRand.js`)
>   schuift beide uiteinden langs hun zijde (boven/onder in x, links/rechts in y, 8 px van de
>   hoek), dus de lijn blijft recht en evenwijdig. De verschuiving stopt waar het eerste uiteinde
>   zijn rand raakt (`begrensVerschuiving`, 19-12): tussen een breed en een smal element schoof
>   anders alleen het brede uiteinde door, kreeg de lijn een knik en liep de bewaarde waarde op,
>   zodat terugslepen niets leek te doen. Een andere lijnvorm kiezen (menu, Ctrl+Shift+A/D) wist de
>   verschuiving, net als de knikken. Zonder eigen verschuiving waaieren meer kale
>   lijnen tussen hetzelfde paar uit (`spreidParallel`, 28 px, op connector-id). Hoekige lijnen
>   met meer stukken houden het segment-duwen (knikken). Canvas (ConnectorEdge) en tekenaar
>   (lijnen.js) rekenen hetzelfde.
> - **Klik op de achtergrond = het diagram** (Mark, 06-11): `DiagramCanvas` krijgt
>   `onAchtergrondKlik` (in de bestaande `onPaneClick`); de activiteit meldt
>   `studio:diagram-achtergrond`, en Modelleren zet dat diagram als selectie, zodat de
>   inspector naam, beschrijving en type van het diagram toont. Een element-klik laat het
>   weer los (`studio:element-geselecteerd`).
> - Taal: **omhangen**, niet "verhangen" (Mark, 06-11); in identifiers splitst het
>   werkwoord (`hangOmNaarContainer`, `onHangConnectorOm`).
>
> **Hele groepen naar een map (2026-10-06):** in de elementen-browser is
> rechtsklik op een typekop ("Actor 13") → *Selecteer alle N* of *Verplaats
> alle N naar map ▸* (bestaande mappen of *Nieuwe map…*, voorgesteld met het
> typelabel), en op een regel *Verplaats naar map ▸* (de Ctrl-klik-
> multiselectie gaat als bundel mee). Eén structuur-undo-stap per bundel
> (`plaatsMeerdere`), zodat Ctrl+Z "alle actoren naar Actoren" in één keer
> terugdraait.
>
> **ArchiMate Model Exchange-import (2026-09-01):** via **Project →
> Transformeren → Importeren** leest Studio standaard Exchange XML
> (`.xml`/`.archimate`) in een gekozen projectmap. De import neemt ondersteunde
> elementen, alle elf relaties en views mee, inclusief meerdere voorkomens,
> posities/maten, Label/Container-annotaties en bewust verborgen relaties.
> Voorkeurstaal en het overnemen van viewkleuren zijn opties; onbekende typen
> en presentatieverlies verschijnen als diagnostics. De volledige import is
> één model-undo-stap. Ontwerp, subset en bewijsbeelden:
> [`ArchiMate Model Exchange import-export`](plans/2026-08-31%20ArchiMate%20Model%20Exchange%20import-export%20%28ontwerp%29.md).
>
> **Gedragsdiagram-primitieven (2026-07-17):** de motor kent twee nieuwe
> declaratieve primitieven (zie
> [`STUDIO-05-gedragsdiagrammen.md`](STUDIO-05-gedragsdiagrammen.md)) —
> **rand-aanhechting** (`elementType.randElement`: element klikt vast op de
> omtrek van een gastheer en beweegt mee; entry/exit-points, straks pins en
> BPMN boundary-events) en **gedragsverwijzing**
> (`elementType.gedragsVerwijzing` + datatype `diagram-verwijzing`:
> dubbelklik op de node opent het gekoppelde diagram, in Modelleren als tab;
> ⧉-badge). **State machine v1** gebruikt beide (keuze/junction/historie,
> samengestelde toestand als container, submachine met doorklik, entry/exit);
> nieuw profiel **Use case** (actor/use case/systeemkader,
> associatie/«include»/«extend»/generalisatie). Notatie-roadmap:
> [`plans/2026-07-17 ArchiMate en verdere notaties (plan).md`](plans/2026-07-17%20ArchiMate%20en%20verdere%20notaties%20%28plan%29.md).

| Groep        | Functie (label)    | Status   | Hergebruikt                        |
|--------------|--------------------|----------|------------------------------------|
| modelleren   | UML-model          | actief   | `IdePage` (FlexLayout, fullMain)   |
| modelleren   | Canoniek model     | preview  | `diagramcore` + `diagramprofielen/canoniek-uml` (bewerkbare sandbox; heette "Diagrammen (0.5)") |
| modelleren   | UML                | preview  | `diagramcore` + `diagramprofielen/puur-uml` (fase 5-lakmoesproef) |
| modelleren   | OAS                | preview  | `diagramcore` + `diagramprofielen/oas31` (fase 5-vuurproef) |
| modelleren   | MIM                | preview  | `diagramcore` + `diagramprofielen/mim12` (MIM 1.2, pas-toe-of-leg-uit) |
| modelleren   | State machine      | preview  | `diagramcore` + `diagramprofielen/statemachine` (v1: pseudostates, composiet, submachine, entry/exit) — **niet in de balk** |
| modelleren   | Use case           | preview  | `diagramcore` + `diagramprofielen/usecase` (actor/use case/systeemkader) — **niet in de balk** |
| modelleren   | Activity           | preview  | `diagramcore` + `diagramprofielen/activity` (acties, fork/join, pins, aanroep-doorklik, partities) — **niet in de balk** |
| modelleren   | BPMN               | preview  | `diagramcore` + `diagramprofielen/bpmn` (eigen motor: events incl. boundary, gateways, lanes; naast de bpmn.io-activiteit) — **niet in de balk** |
| modelleren   | ArchiMate          | preview  | `diagramcore` + `diagramprofielen/archimate` (v0: vier lagen, elf relaties; tweede notatie "Iconen als vorm" via **Beeld → Shape-set**) — **niet in de balk** |
| modelleren   | ArchiMate 4        | preview  | `diagramcore` + `diagramprofielen/archimate4` (ArchiMate 4 naast 3.2: 42 concepten in zeven domeinen met het Common Domain; de 24 typen die in 3.2 een eigen concept waren als specialisatie met stereotype, onder dezelfde ids; de elf relaties met multipliciteit op beide uiteinden; alleen de relaties die de relatietabel van de specificatie toestaat (hook `magVerbinden`), direct en afgeleid; transformatie *ArchiMate 3.2-model → ArchiMate 4* en import *ArchiMate Model Exchange (3.x) → ArchiMate 4-model* in het transformatiepaneel; plan *2026-12-03 ArchiMate 4 als M2*) — **niet in de balk** |
| modelleren   | Sequence           | preview  | `diagramcore` + `diagramprofielen/sequence` (v0+: levenslijnen met kop object/actor/boundary/control/entity of de weergave van hun type; berichten met guard/retour, verticaal te slepen met wegduwen; activaties afgeleid uit de berichten; zelf-bericht als haakje; punten onzichtbaar — plan `2026-10-13 Sequence — volgorde in het model`) — **niet in de balk** |
| modelleren   | GraphQL            | preview  | `diagramcore` + `diagramprofielen/graphql` (schema-profiel/M2: typen, interfaces, unions, enums, inputs, directives; eigen SDL-parser, import/export `.graphql`; veldlijnen afgeleid uit de velden) — **niet in de balk** |
| modelleren   | SHACL              | preview  | `diagramcore` + `diagramprofielen/shacl` (linked data/M2: node shapes, property shapes als regels, `sh:class`/`sh:node`-pijlen afgeleid, `sh:or`/`xone`/`sparql` als constraint met body en taal; eigen Turtle-lezer `transformatie/turtleLezer.js`, import `.ttl` met lint-meldingen; export `.ttl` met `diagramprofielen/shacl/schrijver.js`, semantische rondreis; transformaties *Canoniek model → SHACL-shapes* en *SHACL-shapes → canoniek model (UML)* in het transformatiepaneel, met kruisverbanden) — **niet in de balk** |
| modelleren   | Cedar              | preview  | `diagramcore` + `diagramprofielen/cedar` (toegangsbeleid/M2: policies als kaarten «permit»/«forbid» met annotaties, scope en condities afgeleid uit de Cedar-tekst; schema als entiteittypen en acties, of afgeleid uit de policies; eigen lezer/schrijver zonder cedar-wasm; in: Cedar-tekst, -JSON, Open FTV-lijst; uit: tekst, JSON, Open FTV-lijst, schema; ↔ Toegangsspraak en → ODRL-AP-NL via Transformeren, met een woord per actie (`handeling`) en een kenmerk per attribuut; plan *2026-11-25 Cedar als M2*) — **niet in de balk** |
| modelleren   | ERD                | preview  | `diagramcore` + `diagramprofielen/erd` (kraaienpoten; kardinaliteit per uiteinde, sleutel-compartiment) — **niet in de balk** |
| modelleren   | SysML              | preview  | `diagramcore` + `diagramprofielen/sysml` (bdd, ibd met poorten op de rand, requirements + traceerrelaties) — **niet in de balk** |
| modelleren   | CMMN               | preview  | `diagramcore` + `diagramprofielen/cmmn` (casusmodel; sentries op het rand-primitief) — **niet in de balk** |
| modelleren   | Component & deployment | preview | `diagramcore` + `diagramprofielen/component-deployment` (UML 2: component, interface/lollipop, poort op de rand, artifact, node/device/execution environment; assembly, «deploy», «manifest») — **niet in de balk**; zie `docs/PROFIELEN-EA-AANVULLING.md` |
| modelleren   | Object             | preview  | `diagramcore` + `diagramprofielen/object` (instanties naam : Klasse met slots, links; klasse via cross-profiel verwijzing) — **niet in de balk** |
| modelleren   | Requirements       | preview  | `diagramcore` + `diagramprofielen/requirements` (EA-stijl: requirement/feature/issue/change, trace/derive/verify/refine, aggregatie) — **niet in de balk** |
| modelleren   | TOGAF              | preview  | `diagramcore` + `diagramprofielen/togaf` (TOGAF Enterprise Metamodel: 36 entiteiten in vijf domeinen (facet `domein`, layoutstijl *Domeinen*), een relatiesoort per genoemde associatie met een verbindingsregel per paar, *realizes*; los van ArchiMate, met per entiteit *komt overeen met* naar een ArchiMate-element als afgeleid kruisverband; zie `diagramprofielen/togaf/README.md`) — **niet in de balk** |
| modelleren   | Schakeling         | preview  | `diagramcore` + `diagramprofielen/schakeling` (elektronisch schema: onderdelen met pootjes op de rand, het net als knoop met een stip waar drie of meer draden samenkomen, draden van pootje naar net; subschakeling met doorklik; import uit KiCad getoetst tegen de netlijst van KiCad; vijftien voorbeeldschakelingen, ook met buizen — zie de README in de profielmap) |
| modelleren   | Paneel             | preview  | `diagramcore` + `diagramprofielen/paneel` (het paneel van een apparaat: knoppen, schakelaars en aansluitingen op een plaat; elk front is een diagram; een realisatie koppelt de controls aan een schema, en de simulatie speelt erop — zie de README in de profielmap) |
| modelleren   | Business (EP)      | preview  | `diagramcore` + `diagramprofielen/business` (Eriksson-Penker: proces-pijl, doel, resources, gebeurtenis; «input»/«output»/«control»/«supply») — **niet in de balk** |
| modelleren   | XML Schema         | preview  | `diagramcore` + `diagramprofielen/xsd` (schema, complex-/simpleType, element, attribute, group, enumeration; extension/restriction) — **niet in de balk** |
| modelleren   | WSDL               | preview  | `diagramcore` + `diagramprofielen/wsdl` (service, portType, binding, message, types) — **niet in de balk** |
| modelleren   | Composite structure | preview | `diagramcore` + `diagramprofielen/composite-structure` (parts, poorten op de rand, connectoren; collaboraties, collaboration use + rolbinding) — **niet in de balk** |
| modelleren   | Communication      | preview  | `diagramcore` + `diagramprofielen/communication` (objecten, links met genummerde berichten; sequence-zus via transformatie) — **niet in de balk** |
| modelleren   | DMN-beslissingen   | actief   | `dmn/DmnTableEditor` + dmn-js DRD + ModelPicker (heette "DMN-tabellen") |
| modelleren   | DMN DRD            | preview  | `diagramcore` + `diagramprofielen/dmn-drd` — **niet in de balk** (één DMN-ingang; via Ga naar) |
| modelleren   | BPMN-processen     | actief   | `bpmn/BpmnEditor` + ModelPicker    |
| modelleren   | Berichtdefinities  | actief   | `bericht/BerichttypeEditor`        |
| diensten     | API's              | concept  | placeholder — alleen via Ga naar   |
| diensten     | Toegangverlening   | preview  | Toegangsspraak-editor (`toegangsspraak/` + `toegangActivity`): klare taal, ontleding, autocomplete, Diagram-tab (toegangsregel-profiel), ODRL |
| data         | Rollen             | concept  | placeholder — alleen via Ga naar   |
| data         | Referentielijsten  | concept  | placeholder — alleen via Ga naar   |
| beheer       | Profiel-editor     | preview  | meta-editor trede 1 (JSON, plan §8.9; heette "Profiel (0.5)") |
| beheer       | Profiel-ontwerp    | preview  | meta-editor trede 2: profielen tékenen en genereren (plan §8.9) |
| beheer       | Studio-instellingen| actief   | vorm-/icoon-galerij + eigen data-shapes |

De profiel-editors zijn gereedschap (geen modelleeractiviteit) en staan daarom
in de beheer-groep. Zelfgemaakte profielen (meta-editor) registreren als
preview-activiteit in de modelleren-groep. DMN-modellering komt later bij de
UML-activiteit (zelfde IDE), zoals gewenst.

### Canoniek model — de generieke diagram-motor (bewerkbare sandbox)

> **Sparx EA importeren (2026-10-09).** *Bestand → Importeer Sparx EA (.qea)…* in
> Modelleren leest één EA-pakket en zet elk diagram in zijn eigen profiel (UML of MIM,
> Activity, Use case), als "toevoegen" met undo per profiel. De EA-boom komt mee als
> mappen: pakketten, en de use cases/activities die diagrammen bezitten; het diagram
> staat in de map van zijn eigenaar met de knopen ernaast. **Review als boom**: profiel →
> EA-pakket → diagrammen/elementen, standaard alles aan; een tak uitvinken haalt alles eronder
> uit de import (nieuw/gewijzigd/verdwenen per regel). **Lijndata per diagram** (2026-10-10):
> pad, lijnvorm, vastgezette uiteinden en labelposities van een lijn horen bij het diagram
> (`diagram.lijnen`), zoals in EA — dezelfde relatie ligt op elk diagram anders, en alles wat je
> op de canvas aan een lijn doet (knikken, lijnvorm, boomstijl, uiteinden, labels) geldt voor
> het diagram waarop je werkt. EA's Auto Routing en Orthogonal worden *Hoekig*. Kleuren
> komen van het diagramobject. De profielstores staan sinds 10-10 in **IndexedDB**
> (`diagramcore/model/opslag.js`): geen plafond van 5 MB meer, bewaren gebundeld en buiten de
> hoofddraad, met een eenmalige migratie uit localStorage; mislukt bewaren toch, dan werkt het
> model in het geheugen en meldt het verslag dat. Sequence-diagrammen landen in het
> sequence-profiel: levenslijnen met kop (Actor, stereotype boundary/control/entity, ook
> business-), berichten met EA's conditie als guard, `retval`/`params` als retourwaarde en
> argumenten, een zelf-bericht als twee punten (PtStartY/PtEndY); activaties rekent het profiel
> zelf uit, zoals EA (14-10). Her-importeren werkt op de EA-GUID, ook voor de punten. **Terugweg**: *Bestand → Exporteer naar Sparx EA (XMI 2.1)…* in UML en MIM
> schrijft het model mét diagrammen en de bewaarde EA-GUIDs in EA's XMI-vorm.
> **EA's XMI 1.1-export** (sinds 07-12, Mark: rondreis met *Orthogonal - Square*): de import in
> UML neemt naast een .qea ook EA's XMI 1.1 (.xml/.xmi) aan. `diagramprofielen/ea/xmi11NaarQea.js`
> zet die om naar dezelfde rijen als een .qea (`t_object`, `t_connector`, `t_diagramlinks`, …;
> `ea_localid` als id, `ea_stype` als type, het pad `x:y$x:y$` → `x:y;x:y;`, Top/Bottom
> gespiegeld), en daarna loopt alles via `qeaNaarPuurUml`. Een EA-lijn met knikken en `TREE=OS`
> (of `OR`) wordt *hoekig*, dus Orthogonal Square (tot 07-12 kreeg een lijn met knikken geen
> lijnvorm). De export schrijft voor zo'n lijn de route zoals Omnium hem tekent: alleen de
> waypoints, met de offsets van de uiteinden (`SX/SY/EX/EY`) en de zijde (`EDGE`). Test:
> `xmi11NaarQea.test.js` met Marks `fixtures/OrthSquareTestUML.xml`. Het pad komt exact terug, in
> omgekeerde volgorde: bij een compositie is in Omnium het geheel de bron, in EA het deel.
> EA's primitieve typen (`UML:DataType` met `xmi.id="eaxmiid…"`) zijn geen elementen.
> **Exporter (07-12):** de XMI 2.1-export zegt `exporter="Enterprise Architect"`; met "Omnium
> Studio" importeerde EA de klassen maar sloeg het zijn eigen `xmi:Extension` over, en daarmee
> de diagrammen (Marks eerste rondreis). Een XML-commentaar bovenaan noemt Omnium als maker.
> Sindsdien leest EA die Extension wel, en gaf het elk attribuut `{bag}` (dubbelen toegestaan): een
> ontbrekende waarde vult EA niet met de UML-default in. Daarom schrijft de export per attribuut
> `isOrdered`/`isUnique` altijd uit, en in de Extension per element een `<attributes>`-blok zoals EA
> zelf (`properties type/derived/duplicates/changeability`, `coords ordered`, `bounds`).
> **GUIDs voor bijwerken in EA (07-12):** wie in EA importeert *zonder* "strip GUIDs", werkt de
> bestaande elementen bij. Daarvoor: een diagram houdt zijn EA-GUID letterlijk (`diagram.eaGuid`
> uit de import; afgeleid uit het id werd hij in hoofdletters), en staat er bovenaan precies één
> pakket (zo komt een EA-import binnen), dan is dat pakket zelf de wortel van de export, met zijn
> eigen GUID. Daarvoor kwam er een pakket `<naam>` omheen met bij elke export een nieuwe GUID.
> **Geheel en deel (07-12):** EA trekt een aggregatie/compositie van het deel naar het geheel;
> Omnium heeft het geheel als bron. De import draait om (`omgedraaid`), de export draait sindsdien
> terug (`naarEaRichting`): EA krijgt dezelfde bron, hetzelfde doel en hetzelfde pad als het
> aanleverde. Of Omnium zelf EA's richting gaat volgen: plan `docs/plans/2026-12-07 Geheel en deel …`.
> **Diagraminstellingen van EA (07-12):** de import bewaart EA's twee stijlregels letterlijk op het
> diagram (`diagram.eaStijl`: `pdata` = EAStyle/style1, `styleEx` = style2) en de export schrijft ze
> ongewijzigd terug, ook alle schakelaars die Omnium niet kent (Mark: "dom bewaren"). Alleen wat
> Omnium zelf heeft gaat eroverheen: compartimenten verbergen (HideAtts/HideOps) en *Beeld →
> Zichtbaarheid tonen (+ - #)* (`diagram.verbergZichtbaarheid` ↔ HideQuals, "Show Qualifiers and
> Visibility Indicators"). Die schakelaar staat bij talen met een zichtbaarheid op hun velden (UML);
> canvas en tekenaar laten dan de + - # ~ weg (`zonderZichtbaarheid`, `model/afgeleid.js`). *Beeld →
> Compartimenten verbergen op dit diagram* (en per voorkomen in het contextmenu) toont alleen de
> koppen, zoals EA's "Hide attributes"; de import neemt EA's instelling over. Zonder browser:
> `npm run importeer-qea -- --qea … --pakket … --project <server-id>` (node-sidecar, zelfde
> lezers, verschil als operaties naar het operatielog; `scripts/importeer-qea-uit-git.sh` haalt
> eerst de git-checkout bij). Vanuit de Studio: *Project → EA-import via de server (uit git)…*
> laat de api diezelfde sidecar draaien: repo → `.qea` → pakket (`STUDIO_EA_IMPORT_MAPPEN`)
> en volgt de taak. Details en EA-schema:
> `docs/plans/2026-10-07 Sparx EA-sync — vier routes vergeleken (onderzoek).md` §7–7.2.
>
> **Map verwijderen mét inhoud (2026-10-09).** Het kruisje en *Verwijderen met inhoud…* op een
> map halen de map, haar submappen en alle erin geplaatste diagrammen en elementen weg
> (elementen uit het model, dus ook van andere diagrammen), achter een dialoog met de
> aantallen en een verplicht vinkje. *Opheffen (inhoud naar het niveau erboven)…* is het oude
> gedrag, nu een aparte keuze in het contextmenu. Wat niet in de map geplaatst was (bv.
> naamloze notities) blijft in het model. Ctrl+Z werkt per profiel.
>
> **Alles openen en Alles sluiten (2026-12-09).** Rechtsklik op een map: de map met al haar
> submappen gaat in één keer open of dicht (`zetMapMetSubmappenOpen` in de modelleren-store).
> Elke map krijgt daarbij een eigen stand; de standaard per diepte geldt alleen voor mappen die
> nog nooit open of dicht zijn gezet.
>
> **Profielen alleen-lezen onder de rol ontwerper (2026-12-17; besluit Mark 16-10: "Profielen read-only
> voor modelleur is beter. Hij mag ze wel zien.").** Wijzigen mag vanaf **ontwerper**, of als de login uit
> staat. Een modelleur of lezer ziet de talen *Profiel (M3)*, *Weergave* en *Transformatie* alleen-lezen,
> net als de *Profiel-editor*, het *Profiel-ontwerp* en de eigen vormen en iconen in de
> Studio-instellingen. Openen, bekijken, kopiëren en exporteren blijft (ook het sidecar-project).
> `studio/ontwerpRecht.js` kent de regel; de schermen vragen `magTaalWijzigen(taal)`, en een actie met
> `ontwerp: true` (activeren, laden in de tool, ermee starten) staat er dan niet. Daaronder zit een
> grendel op de modelstores (`zetActieWacht` in `sync/operaties.js`): een eigen actie in zo'n taal doet
> niets en meldt waarom, ook vanuit de boom of de assistent. Een project laden en het werk van anderen
> vallen er niet onder. **Grens:** dit is de Studio. De server toetst alleen schrijfrecht op het project,
> niet de taal; via de API of de MCP kan een modelleur in een eigen project dus nog wel een profiel
> wijzigen. De MAIN van het centrale profielenproject is op de server al van de beheerder.
>
> **Rechtsklik op de kop "Mappen" (2026-12-17, Mark).** Daar kwam het menu van de browser; nu een
> eigen menu met wat voor het hele project zin heeft: *Nieuwe map*, *Nieuw diagram (in de root)*,
> *Plak diagram* (als er een gekopieerd is), *Alles openen* en *Alles sluiten* (alle mappen,
> `zetAlleMappenOpen`) en *✨ Vraag de assistent (hele project)…*. Die laatste geeft de assistent
> het hele project als context (`bestaandInMap(…, {heelProject: true})`: de hoofdmap met alle
> mappen eronder); nieuwe dingen komen in de hoofdmap of, via het plan, in een map naar keuze.
> Bij een groot project wordt die context groot; kies dan liever een map.
>
> **Metamodel v2026 in het profiel (2026-10-09).** Het canonieke profiel heeft een
> abstracte wortel `representatie` (niet instantieerbaar, geen knop) met wat
> entiteit, gegevenselement en relatie delen: beschrijving, meervoud, tijdlijn
> (materieel, met tijdprecisie datum/tijdstip sinds 27-10), kleur en de velden-compartimenten. `entiteit` en
> `gegevenselement` erven ervan; `relatie` erft van `gegevenselement` — een
> relatie ís een gegevenselement met bron en doel, zoals in de backend
> (`Representatie`-interface) en in Marks EA-metamodel. De motor vlakt dat bij
> registratie uit (`types/erfenis.js`, `ElementType.erft`/`isAbstract`, zie
> STUDIO-05-diagramcore-plan.md §4.2b); een bron of doel van een relatie is
> nooit zelf een relatie. Zichtbaar gevolg: de inspector van een relatie toont
> ook de geërfde velden (o.a. `typenaam`); in V3 is dat de naam.
>
> **Tijdprecisie (2026-10-27, besluit Mark met BACKEND).** `tijdprecisie` naast `materieel`:
> leeg = datum (standaard), `"tijdstip"` = aanvang en einde als RFC 3339-tijdstip (einde
> exclusief), zodat wisselingen op één dag gewone opvolgingen zijn. V3 kent de sleutel alleen
> naast `isMaterieel: true`; "datum" wordt nooit geschreven (`canoniek-uml/adapter.js`
> `metTijdprecisie`, `store/adapters.js` `tijdprecisieVan`). De inspector toont het veld pas
> bij materieel (M3 `PropertyType.zichtbaarAls`, `diagramcore/model/zichtbaarAls.js`); staat
> tijdstip toch zonder materieel (import, MCP), dan waarschuwt `hooks.valideer`. De relatielijn
> toont «materieel, tijdstip».


> Toegevoegd: 2026-07-03 (fase 1+2 van [`STUDIO-05-diagramcore-plan.md`](STUDIO-05-diagramcore-plan.md)).

De activiteit **Canoniek model** (tot 2026-07-11 "Diagrammen (0.5)") draait op de nieuwe generieke motor
(`src/diagramcore/` + profiel `src/diagramprofielen/canoniek-uml/`) en is sinds
fase 2 een **bewerkbare sandbox**:

- **Eigen persistente store** (localStorage `studio05-canoniek-uml`, met
  undo/redo via zundo). Het UML-model wordt alleen ingeladen als de sandbox
  leeg is, of expliciet via **Diagram (0.5) → Herlaad uit UML-model** (met
  bevestiging bij lokale wijzigingen). Er wordt **nooit** ongevraagd
  teruggeschreven naar het UML-model.
- **Serialisatie (fase 4A)**: **Bestand → Exporteer V3 JSON…** downloadt
  het sandbox-model als V3-JSON; **Bestand → Importeer V3 JSON…** laadt een
  V3-bestand in de sandbox (met bevestiging — vervangt alles). In Modelleren is er daarnaast
  **Bestand → Importeer V3 in project (alleen wijzigingen)…** (bestand of API): een delta met
  review, zoals de EA-import, die niets vervangt — diagrammen, mappen en verwijzingen blijven
  staan; identiteit via `uuid`, anders de naam (BACKLOG §40). `erft` wordt daarbij een
  `generalisatie`-connector (`gen_<sub>__<super>`), ook als de store niet leeg is (fix 10-11; eerder
  ging overerving verloren met het afgeleide Overzicht). De connector komt rechtstreeks uit `erft`,
  ook voor een entiteit die op geen meegebracht diagram staat. Een in de Studio **hernoemd** element
  houdt in de store zijn oude id (`ComponentVersie`, naam *Componentversie*), terwijl de vergelijking
  ids uit de huidige namen afleidt; `naarStoreIds` zet die via `uuid` (verbindingen zonder uuid via
  hun uiteinden) terug op de echte store-ids, zodat een wijziging of nieuwe relatie daar landt (fix
  25-11, melding FUNDAMENT). Wat `pasPlanToe` toch niet kan toepassen (een patch op een id dat niet
  bestaat, een relatie naar een ontbrekend uiteinde) staat in `overgeslagen` en komt in de
  slotmelding, ook bij de EA-import; eerder viel het stil weg. Een V3.1-veld zonder `goType` en zonder
  `verplicht` is optioneel; alleen een goType zonder `*` maakt een veld zonder `verplicht` verplicht
  (`store/adapters.js`, conform `docs/v3_1_runtime.md`). De **veldkiezer** (ModelPicker) in DMN, bericht en BPMN leest
  het canonieke model van het project (met uuid's); een FieldRef volgt een hernoeming via zijn uuid,
  en dubbele namen per domein geven altijd een ⚠ (BACKLOG §40, punt 4). De activiteit
  levert daarvoor een eigen Bestand-menu (zelfde patroon als de UML-IDE). Onder water werkt dit via
  **spiegel + delta**: de heenreis-adapter bewaart de volledige oude data als
  `bron`-bijlagen plus model-meta, de terug-adapter (`naarCanoniekModel`)
  reconstrueert daaruit de oude storevorm en de bestaande
  `storeNaarV3Model`/`v3ModelNaarStore` doen de rest — georkestreerd door
  `diagramprofielen/canoniek-uml/serialisatie.js` (`exporteerV3`/
  `importeerV3`), die bovendien het **default-diagram** ("overzicht", vaak
  hernoemd en zelf samengesteld) als gewone diagrammen-entry meeneemt en bij
  import terugzet, en alle diagram-verwijzingen hernoemt naar de canonieke
  V3-ids (V3 kent geen vrije element-ids). Elementen zonder
  V3-tegenhanger (zoals kaders) worden bij export gemeld en overgeslagen.
  Round-trip-tests: `diagramprofielen/canoniek-uml/terugreis.test.js`.
- **API-koppeling (fase 4B)**: **Bestand → Laden vanaf API…** haalt de
  versielijst op en laadt het actieve model of een gekozen versie in de
  sandbox (met bevestiging); **Bestand → Publiceer naar API…** maakt een
  nieuwe schema-versie aan (`POST /api/schema/model`, bron "studio-0.5",
  status "proposed") met daarna een optionele **Activeer #id…**-knop
  (`PUT /api/schema/model/{id}/activeer`, met bevestiging).
  Dialogen in `studio/activities/diagram05ApiDialogen.jsx`; de V3-vertaling
  loopt via dezelfde `exporteerV3`/`importeerV3`.
- **Terugschrijven (fase 4B)**: **Diagram (0.5) → Zet terug naar
  UML-model…** vervangt het model in de klassieke UML-activiteit door de
  sandbox (met bevestiging; de API blijft onaangeroerd) — de inverse van
  "Herlaad uit UML-model".
- **0.5-werkbestand**: elk 0.5-profiel heeft **Bestand →
  Exporteer/Importeer 0.5-werkbestand…** — het eigen formaat integraal als
  JSON (elements + diagrammen incl. viewports + meta, met profiel-check bij
  import). Zo is een handmatig geschoven view (bv. een OAS-import) deelbaar
  en niet aan localStorage gebonden.
- **Composities zijn connectoren (2026-09-15).** Tot deze datum bestond
  ENT ◆ GE na een V3-import alleen als *presentatie-edge per diagram*
  (plus `meta.compositieEdges` voor de terugreis). Gevolg: zette je een
  entiteit en haar gegevenselementen op een nieuw diagram, dan kwam er geen
  lijn mee. De heenreis-adapter (`vanCanoniekModel`) vouwt nu elke
  structurele ENT→GE-edge tot een `compositie`-connector — net als relaties
  sinds fase 3B — en de core leidt de lijn af op elk diagram waar beide
  uiteinden staan. De dubbele presentatie-edge wordt weggefilterd; labels
  (rolnaam, kardinaliteit, `{enkelvoudig}`, heen/terug) komen uit
  `hooks.edgeLabels` van het `compositie`-type. De terugreis bewaart
  edge-id en edge-data en schrijft de presentatie-edge per diagram terug,
  zodat `storeNaarV3Model` de GE-handles blijft vinden.
  *Label-offsets* van de oude edge (`rolnaamDst`/`heen`/`terug`) gaan
  daarbij verloren: die passen niet op de per-zijde-offsets van een connector.
- **Handle-normalisatie (2026-09-15).** Modellen uit de eerste umleditor
  bewaren kale zijden als handle (`"left"`, `"bottom"`); de nodes kennen
  alleen `source-left`/`target-top`. React Flow weigert zo'n edge **stil** —
  de lijn verdwijnt zonder melding. `normaliseerHandle()` in
  `diagramcore/canvas/materialiseerConnectoren.js` zet ze om (onherkenbaar →
  `null` → kortste weg), zowel voor connectoren als voor opgeslagen
  presentatie-edges in `DiagramCanvas`. Een V3-export schrijft ze voortaan in
  de genormaliseerde vorm terug (de oude editor gebruikt die vorm zelf ook).
  **Let op:** de sandbox persisteert en spiegelt het model alleen als hij
  leeg is. Een vóór deze datum geladen sandbox hield daardoor de oude vorm
  (lijn wel zichtbaar, maar niet selecteerbaar en zonder compositie-menu's).
  **Sinds 2026-09-17 gaat dat automatisch:** de profiel-hook
  `hooks.migreerModel` (`canoniek-uml/migratie.js`, `vouwOudeComposities`)
  vouwt bij het laden — en na elke latere laad/import — de oude
  presentatie-edges én `meta.compositieEdges` tot connectoren, buiten de
  undo-historie. `meta.compositiesGevouwen` markeert dat het gebeurd is, zodat
  een daarna zelf verwijderde compositie niet uit meta terugkomt. De
  handle-fix werkte al direct.
- **Compositie-velden bewerkbaar (2026-09-17).** Het `compositie`-type heeft
  dezelfde velden als *Edge* in de oude IDE-details: rolnaam, JSON rolnaam,
  momentvoorkomen en kardinaliteit (keuzelijst `0..1`/`0..*`/`1..1`/`1..*`).
  De terugreis schrijft in 0.5 bewerkte waarden over de heenreis-kopie
  (`data.bron`) heen naar de structurele edge. Connectoren die eerder gevouwen zijn krijgen een
  ontbrekende `jsonRolnaam` aangevuld uit `data.bron`. De core-`keuze`-editor
  toont een opgeslagen waarde buiten de lijst (bv. `1`) als eigen optie in
  plaats van stil de eerste optie.
- **GE-velden bewerkbaar (2026-09-17).** `gegevenselement` toont dezelfde
  velden als *Details* in de oude IDE: typenaam, beschrijving (domein sinds 08-11 afgeleid)
  (`description`), meervoud, materieel, kleur, label heen/terug. De sleutels
  zijn die van de oude datavorm; de heenreis zet ze in `data`, de terugreis schrijft bewerkte waarden terug
  (typenaam valt bij leegmaken terug op de klassenaam). Eerder ingeladen GE's
  krijgen ontbrekende sleutels aangevuld uit `data.bron`. **Leesrichtingen
  horen bij de GE:** de `edgeLabels`-hook krijgt nu `ctx.elements` en de
  compositie leest label heen/terug van haar GE (de connector-kopie is alleen
  terugval). `PropertyType.placeholder` is nieuw in de core.
- **Het profiel is de bron van de veldnamen (2026-09-17).** Heenreis,
  terugreis en migratie lezen welke velden 1-op-1 meegaan uit de
  `properties` van het elementtype (`canoniek-uml/mappingV3Canoniek.js`,
  `vertaalbareVelden`); er is geen aparte veldlijst meer. Een property erbij in
  `index.js` verschijnt dus in de inspector én gaat mee naar IDE-store en V3.
  Twee bewuste uitzonderingen, allebei adapter-kennis:
  `EIGEN_VERTALING` (`kleur`, `materieel` ↔ `isMaterieel`, `domein` naast
  `data`) en `GENERIEKE_TYPES` (`entiteit`, `gegevenselement`, `relatie`,
  `compositie`; gegevenstype/enumeratie hebben een eigen structuur in de oude
  vorm). `mappingV3Canoniek.test.js` bewaakt dat élke profiel-property van die
  typen heen én terug gaat — de test leest de properties rechtstreeks uit het
  profiel, zodat hij faalt als een type uit `GENERIEKE_TYPES` valt.
  De migratie krijgt de elementtypen mee (`migreerModel: (state) =>
  vouwOudeComposities(state, elementTypes)`) — geen import van `index.js`,
  dus geen importkring.
  Sinds 06-11 zet dezelfde hook ook het label van de gebruik-lijnen om («use» →
  «gebruikt», `hernoemGebruikLabels`), en past de tekenaar (`diagramcore/tekenaar`)
  de hook vóór het tekenen toe: een snapshot op de server van vóór de migratie
  tekent zo hetzelfde als het canvas.
- **GE-kardinaliteit (besluit Mark 2026-11-06).** Een GE is formeel en dus meervoudig in de
  tijd: de compositie ENT ◆ GE heeft 0..\* (optioneel) of 1..\* (verplicht). Of het GE op enig
  moment één of meer voorkomens heeft, zegt {enkelvoudig}/{meervoudig} (`momentvoorkomen`);
  de 0 of 1 volgt nooit uit de velden. Standaard 0..\*: bij tekenen (hook `naVerbinden` op de
  compositie) en bij de V3-import (V3 kent geen GE-kardinaliteit). Wat de gebruiker zet, blijft.
- **Subtype zonder eigen tijdlijn (2026-11-06, besluit Mark via BACKEND, CODEGEN §7.3d).**
  `supertypeVan(element, elements)` (generalisatie sub → super). Bij een subtype zet de hook
  `eigenschapUit` (M3, nieuw: de inspector toont de eigenschap uitgeschakeld met de reden)
  `materieel` en `tijdprecisie` uit; `valideer` waarschuwt als ze toch gezet zijn; de terugreis
  schrijft `isMaterieel: false` en geen `tijdprecisie` voor een subtype (ook als de generalisatie
  nog een ongevouwen presentatie-edge is). Codegen weigert ze sinds d3f43afc.
- **Overerving en «gebruikt» als connectoren (2026-11-06, ERFT-1 en GEBR-1, Mark via
  FUNDAMENT).** `canoniek-uml/afgeleideConnectoren.js`, via `hooks.migreerModel` (dus bij laden,
  na elke wijziging en in de tekenaar):
  - `vouwOudeGeneralisaties`: presentatie-edges met `isGeneralization` (V3-import) → één
    `generalisatie`-connector per paar (`gen_<sub>__<super>`); de edges gaan weg. De terugreis
    leest de connector (met labels heen/terug) en de V3-export houdt `erft`.
  - `synchroniseerGebruik`: een veld (`typeLabel`, zonder `{…}`/`«…»`) met als type een
    enumeratie, gegevenstype of ref.lijst-item → `gebruik`-connector `gebr_<bron>__<doel>`
    met `data.afgeleid: "veldtype"`; weg als geen veld het type nog gebruikt. Handmatige
    «gebruikt» (zonder `afgeleid`) blijft altijd. Oude `isDependency`-edges vervallen; een
    verborgen exemplaar wordt `verborgenConnectoren`. Een afgeleide lijn niet willen zien:
    verbergen op het diagram (weghalen komt terug zolang het veld het type heeft).
  - Handmatig: `gebruik` heeft nu ook `entiteit` als doel, met de nieuwe M3-hook
    `magVerbinden(bron, doel)` (`passendOpType`, `handlerCatalogus`): alleen een
    ref.lijst-item. Daarmee kan ook vanaf een relatie (AanvraagPartij → Partijrol).
- **Een veld dat een referentielijst gebruikt (2026-11-08, plan *Referentielijst-instanties —
  richting, binding en domein* §8, besluit Mark 07/08-11; FUNDAMENT meldde dat de items-relatie
  "Aanvraagtype" niet te kiezen was).** Het type van zo'n veld is de **items-relatie**
  (`relatieSubtype referentielijst_items`, item → Referentielijst): `$ref` = de naam van de REL
  (bv. `LandenlijstLand`), het veld bevat het item-id. Bij twee lijsten over één item-type
  (Landenlijst, EULidstaten over Land) is de REL het enige onderscheid.
  - **Kiezer:** de type-keuze heeft een groep *Referentielijsten* (referenceType `reflijst`,
    label "LandenlijstLand (items: Land)", in welke richting de REL ook loopt), vóór
    *Referentielijst-items (zonder lijst)* (`refitem`, de item-entiteit; blijft als overgang,
    zoals Gemeente).
  - **Rondreis:** een `$ref`-veld toont de naam van wat het noemt (REL of item), niet meer
    "integer" (`typeLabel` in `adapter.js`); `parseTypeLabel` herkent een REL. Het oude label
    "integer" uit een bestaand project telt als "niet aangeraakt" (anders ging de `$ref` bij de
    export verloren), en `herstelRefTypeLabels` (`afgeleideConnectoren.js`, in `migreerModel`
    vóór GEBR-1) zet het bij het laden om naar de verwijzingsnaam.
  - **«gebruikt»:** `synchroniseerGebruik` leidt ook een lijn af van het veld naar de REL; handmatig
    mag `gebruik` naar een items-relatie (`magVerbinden`). Een REL die als kale lijn getekend is,
    heeft geen doos om naar te wijzen; de lijn verschijnt pas waar de REL een doos heeft.
  - **Verbindingsregel:** een items-relatie loopt van het ref.lijst-item naar de referentielijst;
    andersom geeft een waarschuwing "draai de richting om" (`controleerItemsRichting`, in de
    validatie van representatie). Het demo-model np-loc staat nog andersom.
  - Tests: `canoniek-uml/reflijstVeld.test.js` (op het demo-model np-loc: Adres.land →
    LandenlijstLand, Adres.gemeente → Gemeente). Backend (opties-route REL → items/leden,
    codegen-controle van het `$ref`-doel, controle bij registratie §33.4) volgt na api 0.22.0.
- **Tabnaam cursief bij onverzonden wijzigingen (2026-11-08).** Zolang de outbox van de projectsync
  een operatie heeft die het diagram raakt (het diagram-id of het id van een element of connector
  erop), staat de tabnaam cursief (`.studio-tab.is-onverzonden`), met een regel in de tooltip.
  Alleen met live-sync (`useSyncStore.stand !== "uit"`). Bij een grote outbox (>200, een import)
  wordt niet gezocht: dan is elke tab van die taal cursief. Logica: `studio/sync/onverzonden.js`
  (+ test). De `isDirty` van de profielstore werd nooit teruggezet en is daarvoor onbruikbaar.
- **Geen preview-strook meer (2026-11-08).** De strook "0.5 preview — Bewerkbare sandbox …" boven
  het canvas stamde uit de tijd dat het canonieke model een sandbox naast de klassieke UML-editor
  was, en klopte niet meer. `previewTekst` van `maakDiagramActiviteit` is nu de beschrijving van de
  taal (`omschrijving` op het profieltype) en verschijnt als tooltip op het tabblad in Modelleren.
- **Domein: één bron (2026-11-08, Mark: "wat domineert?").** Het domein van een element is
  het **package** waarin het in de boom staat; een gegevenselement volgt zijn entiteit
  (compositie), een relatie haar bron. Alleen een element zonder package of eigenaar valt terug
  op het geïmporteerde `data.domein`. Eén functie rekent het uit
  (`canoniek-uml/uniekeNamen.js` → `domeinVanElement`) en die gebruiken de inspector, de
  naamcontrole per domein, de minibrowser-kolom, de V3-export (`adapter.js` `domeinVoor`) en
  SHACL. Het vrije veld *domein* bij GE en relatie is weg: de codegen keek er nooit naar (die
  bouwt GE's en relaties in de run van hun entiteit) en je kon er fouten in maken. De inspector
  toont het domein als alleen-lezen regel met de herkomst (nieuwe M3-hook
  `hooks.afgeleideEigenschappen`, ook in de ondertitel); omhangen doe je in de boom. Tests:
  `canoniek-uml/domein.test.js`, e2e `57-studio-domein`.
- **Entiteit- en relatievelden bewerkbaar (2026-09-17).** Zoals *Details* in
  de oude IDE. Entiteit: beschrijving, meervoud, materieel, kleur, subtype.
  Relatie: beschrijving, meervoud, materieel, kleur, subtype (domein: zie hierboven, 08-11),
  kardinaliteit bron/doel, label heen/terug, gericht, geordend. Bewust géén
  aparte *typenaam* (de oude IDE houdt die gelijk aan de naam; de terugreis zet
  `typenaam := naam`, en bij een entiteit is dat ook de V3-id — hernoemen is
  getest) en bij de entiteit géén *domein* (dat is het package). Het
  **stereotype volgt het subtype** via de nieuwe core-hook
  `ElementType.hooks.stereotype(element)` (`undefined` = het opgeslagen
  `data.stereotype`, voor sandboxen zonder subtype-sleutel);
  `isRefLijstItem()` in `index.js` vervangt de losse stereotype-vergelijkingen.
  De terugreis telt kardinaliteit `1..1` nu ook als enkelvoudig.
- **Lijnvormen**: edges kennen `presentatie.vorm` — bezier (default),
  hoekig (orthogonaal) of recht. Het puur-UML-profiel gebruikt hoekig voor
  de klassieke UML-look. **Sinds 06-12 (Mark, naar EA):**
  - *Hoekig* is EA's *Auto Routing*: haaks en zo recht als het kan, en dat blijft zo bij
    verschuiven (`orthogonaleUiteinden` in `diagramcore/canvas/zwevendeRand.js`). Overlappen twee
    elementen in x (of y), dan wordt het één rechte lijn op het **midden van het smalste
    element**; het bredere volgt. Even breed, of dat midden valt niet ruim in de overlap: het
    midden van de overlap (de regel tot 06-12).
  - Sneltoetsen op de geselecteerde lijnen, zoals in EA: **Ctrl+Shift+A** = hoekig (Auto
    Routing), **Ctrl+Shift+D** = recht (Direct). Instelbaar in Studio-instellingen → Sneltoetsen
    (groep *Lijnen*); ze staan ook achter de keuzes in het contextmenu. Knikpunten gaan weg, zoals
    bij de menukeuze.
  - Een vorm met zijn **naam eronder** (buitenlabel: ArchiMate-figuren, BPMN-events) neemt het
    label mee als deel van de vorm: een lijn aan de onderkant stopt onder het label
    (`onderLabel`); links, rechts en boven blijft de lijn op de vorm. Het canvas meet het label in
    de pagina, de tekenaar kent de hoogte zelf (`labelOnder`).
    Een **randelement** (BPMN boundary event, pin) draagt zijn label aan de buitenkant van zijn
    gastheer: boven bij de bovenrand, links of rechts bij de zijranden, onder bij de onderrand
    (`diagramcore/model/buitenlabel.js`, canvas en tekenaar; 09-12). Onder de timer op de
    bovenrand van een taak ligt de taak zelf, en het label viel in de taaknaam.
  - *Hoekig mét knikken* is EA's **Orthogonal - Square** (`diagramcore/canvas/haakseLijn.js`,
    gedeeld door canvas en tekenaar; plan `docs/plans/2026-12-06 Orthogonal Square …`):
    - De uiteinden worden niet bewaard maar uit de eerste/laatste knik afgeleid (`haakseRoute`):
      haaks op de rand, en ze schuiven mee als een element verschuift. Ligt de knik schuin naast
      het element, dan komt er vanzelf een hoek bij. Een vastgezette zijde (`bronVast`/`doelVast`
      uit materialiseerConnectoren) blijft op zijn handle.
    - Knikken die in het element vallen gaan weg; stukken die minder dan 4 px afwijken worden
      recht getrokken; stukken in elkaars verlengde worden één (de hoek klapt in).
    - Een stuk slepen verschuift alleen knikken (een eindstuk schuift langs de rand); een hoek
      slepen neemt de buren mee; dubbelklik op een hoek klapt hem om; **Ctrl+klik** zet een
      haakse bult (vier hoeken) in plaats van een losse knik. Ook een hoekige lijn zonder knikken
      wordt zo bij het eerste slepen Orthogonal Square.
    - Bewaard wordt de genormaliseerde route (`teBewarenKnikken`); een lijn die helemaal recht
      is geworden houdt één knik midden op de lijn, zodat Auto Routing hem niet verplaatst.
    - Geldt ook voor het **oortje** (zelf-lus): voorheen liep het laatste stuk schuin naar de
      hoek van het element zodra het knikken had.
    - Hoeken zijn scherp. Oude hoekige lijnen met schuine knikken tekenen zoals vroeger tot je ze
      bewerkt.
    - **Hoekig, afgerond** (sinds 08-12) is EA's **Orthogonal - Rounded**: dezelfde lijn (route,
      knikken, bediening), met een boogje van hooguit 10 px in elke hoek (`afgerondPad`; de straal
      is nooit meer dan de helft van de twee stukken aan de hoek). Op de lijn staat het als
      `hoeken: "rond"` naast `vorm: "hoekig"` (`model/lijnvorm.js`: `stijlLijn`, `stijlVan`), dus
      alles wat op `vorm === "hoekig"` rekent blijft werken. Het rechtsklikmenu wisselt tussen
      *Hoekig* en *Hoekig, afgerond* zonder de knikken te wissen; ook het oortje en een hoekige
      lijn zonder knikken krijgen de ronde hoeken. Een type kan het als standaard zetten
      (`edgePresentatie.hoeken`). De assistent en de MCP kennen de vorm `afgerond`. EA: `TREE=OR`
      komt binnen als afgerond en gaat zo terug. E2e: `91-studio-orthogonal-rounded`.
    - Na het verslepen van een **element** (sinds 07-12, plan stap 4) werkt het canvas de bewaarde
      knikken van de hoekige lijnen eraan bij (`herrouteerNaVerplaatsing`), in dezelfde store-stap
      als de verplaatsing (`updateNodePositions(diagramId, posities, lijnen)`): één Ctrl+Z zet
      beide terug. Verschuiven beide uiteinden even ver (meer elementen samen, een container met
      inhoud), dan schuiven de knikken mee, zoals in EA. Daarvoor bleef een knik die in een element
      viel bewaard en kwam hij terug zodra het element weer wegging. Lijnen met een vastgezette
      zijde doen (nog) niet mee. E2e: `54-studio-haaks-element-slepen`.
  - **Het oortje** (zelf-lus, Mark 07-12: "niet kruisen met andere lijnen … mag kleiner"): zonder
    eigen knikken of vastgezette zijden kiest `materialiseerConnectoren` de hoek waar de minste andere
    lijnen aankomen (`kiesLusHoek`; gelijk = rechtsboven, linksboven, rechtsonder, linksonder), en
    `lusGeometrie` legt het oortje daar: vertrek en aankomst op hooguit een kwart van de zijde en
    ten hoogste 30 px van de hoek, 24 px uit (`presentatie.lusHoek`; canvas en tekenaar). Daarvoor
    liep het van het midden van de bovenkant naar het midden van de rechterkant, 56 px uit: bij een
    hoge klasse enorm. Met knikken blijft het een Orthogonal Square-lijn (haakseLijn.js).
  - **Labels boven containers** (Mark 06-12, via CG-DV; "Open Gegevenslaag": associatie- en
    rolnamen lagen onder de packages). React Flow tilt een lijn tussen twee leden van een
    container boven die container uit (de lijn krijgt de z van zijn uiteinden), maar de labellaag
    (`.react-flow__edgelabel-renderer`) staat in de DOM vóór de nodes en heeft geen eigen z-index:
    een label viel onder elke node met z ≥ 0. Nu krijgt elk label in `ConnectorEdge` een z-index
    van één boven zijn uiteinden, en minstens 4 (`LABEL_Z_MIN`): boven drie niveaus containers,
    onder notities (5), poorten (20) en de naambewerker (30). De lijn zelf kan nog onder een
    container doorlopen; zet het package naar achteren als je dat niet wilt. De tekenaar
    (render-svc) tekende de lijnen met hun labels al ná alle vormen. E2e:
    `53-studio-label-boven-container`.
  - **Geheel en deel in UML zoals EA** (puur-uml 2.0.0, Mark 07-12: "zoals EA is meer mijn
    stijl"; plan `plans/2026-12-07 Geheel en deel — UML zoals EA (plan).md`). Bij een aggregatie
    of compositie is het **deel de bron** en het **geheel het doel**, de ruit aan het doel
    (`markerEnd: "ruit"`; canvas en tekenaar kennen de ruit nu aan beide uiteinden). Het type
    draagt M3 `ouderAanDoel: true`, zodat de boomstijl, de leesvolgorde en de assistent weten dat
    de lijn naar de ouder wijst; de elementenboom nest via `{type: "compositie", omgekeerd: true}`
    (omhangen kent een omgekeerde hiërarchie sinds dezelfde dag). Het canonieke model, MIM,
    SysML en ArchiMate houden het geheel als bron.
    - **De boom nest niet meer op een compositie** (puur-uml 3.1.1, Mark 19-12). Een klasse kan
      deel zijn van meer dan één geheel (Module, Rack en Patch zijn alle deel van Project), dus hij
      zit er niet "in": de compositie is een relatie tussen klassen, geen plek in de boom. De
      hiërarchie van het Klassediagram is nu alleen `["bevat"]` (package-lidmaatschap). Klassen
      die onder hun geheel meereisden krijgen bij het openen de map van hun diagram (de boomregel
      in `boomRegels.js`). Het canonieke model houdt de regel: daar is het deel eigendom van
      zijn geheel.
    - **Migratie met een merkteken.** Elke aggregatie/compositie in de nieuwe richting draagt
      `geheelAanDoel: true` op het element. De migratie (`puur-uml/geheelDeel.js`,
      `hooks.migreerModel`) draait alleen om wat dat mist: bron en doel, de `bron…`/`doel…`-
      gegevens, en per diagram de knikken, vaste zijden, labelverschuivingen en de boomstijl. De
      profielversie alleen was niet genoeg: die staat op projectniveau, niet in de operaties, en
      de render-service krijgt hem niet. Met het merkteken is de migratie idempotent, ook over de
      sync en in de tekenaar (snapshots van vóór 2.0.0 tekenen goed).
    - **Nieuw = al goed.** De migratie draait na elke wijziging; een getrokken compositie zou
      ze dus meteen omdraaien. Daarom maakt de nieuwe DiagramType-hook `nieuwElement` een element
      af zodra het via een handeling in de store komt (`createDiagramStore({nieuwElement})`:
      toevoegen, wijzigen, plakken, een plan); laden gaat daar niet langs. De assistent en de MCP
      (`wijziging.js`) zetten het merkteken zelf bij een type met `deelNaarGeheel` in de
      taalsamenvatting; de EA-import ook. Wat zonder merkteken binnenkomt (de repo-modeller,
      een oude Studio) geldt als oude richting en draait om.
    - **EA:** de import draait EA's lijn niet meer om (EA trekt al van deel naar geheel); de
      export laat gemerkte lijnen staan (`naarEaRichting`). E2e: `90-studio-geheel-deel-uml`.
- **Vormgeving (plan §8.5b/§8.5c/§8.6a)**: rechtsklik op een
  connector geeft **"Lijnvorm"** (kromme/hoekig/recht, per connector bewaard
  in `data.vorm`); de core kent **StyleType-tokens v2** (CSS-variabelen
  `--dc-*` voor lijnen/randen/selectie/marker-vullingen plus
  canvas-/label-achtergrond; selectie in merk-indigo `#4f46e5`) en een
  **icoon-registry per ElementType** (`shapes/typeIconen.jsx`:
  `elementType.icoon`-id of shape-fallback). De **integrale iconenset** uit
  de vormgevingssessie (2026-07-04/05) staat in
  `shapes/iconenVocabulaire.jsx`: 30 iconen (outline + één gevuld accent,
  14×14, currentColor) die alle elementtypen van de vier profielen dekken;
  gedeelde concepten delen een icoon-id (Entiteit en Klasse → `klasse`).
  Het 0.5-canvas **volgt het studio-thema** (`dc-canvasvlak`, sessiebesluit
  2026-07-05): donker canvas met lichte pastel-kaarten; alleen de
  third-party-canvassen (bpmn/dmn-js) houden het vaste witte
  `.studio-paper`. De **activity bar** draagt sinds dezelfde sessie eigen
  0.5-emblemen (`studio/icons.jsx`: `IconDiagram05`, `IconUML05`,
  `IconOAS05`, `IconProfiel05`, `IconProfielOntwerp05`) — familie-embleem
  per profiel, met het ene gevulde accent als 0.5-kenmerk naast de puur
  outline-getekende klassieke activiteiten.
- **Elementen-browser** (plan §8.8): onder de diagrammenlijst staat in elk
  0.5-profiel een boom van álle model-elementen, met zoekveld. Wijst de
  descriptor een **hiërarchie-connectortype** aan (`hierarchie:
  "compositie"`, P02/E01) dan nest de browser de elementen langs die
  bevat-relatie (canoniek-uml: GE's onder hun entiteit — ook gespiegelde
  composities via de `hierarchieParen`-hook; de profiel-ontwerper: VT's
  onder CT's onder ET's); zonder hiërarchie of bij zoeken groepeert hij
  plat per elementtype. Klik = selecteren in de inspector; elementen die niet op het
  actieve diagram staan zijn cursief/gedempt en hebben een ＋-knop om ze in
  het zichtbare viewport-midden toe te voegen.
- **Fabriek + tweede profiel (fase 5)**: de activiteit-mechaniek zit in
  `studio/activities/maakDiagramActiviteit.jsx` (descriptor + opties →
  complete activiteit; model-/V3-/API-koppeling optioneel). De activiteit
  **"UML (0.5)"** (`diagramprofielen/puur-uml/`) is de lakmoesproef: pure
  UML-klassediagrammen (klasse/interface/enumeratie/«dataType»,
  attributen/operaties met typen uit primitieven + datatypes + enumeraties,
  associatie mét attributen → associatieklasse via de ASOC-materialisatie,
  aggregatie ◇ én compositie ◆, generalisatie, realisatie, dependency) —
  eigen persistente store, start leeg. Associaties hebben bewerkbare
  kardinaliteiten en een **"gericht (→ doel)"**-vinkje (open pijl aan de
  doelzijde) via de nieuwe `hooks.edgePresentatie` op connector-typen:
  presentatie-overrides o.b.v. connector-data; markers reizen in de
  ASOC-gedaante mee naar de bron-/doel-edge.
- **Meta-editor: "Profiel (0.5)"** (trede 1, plan §8.9): bewerk een
  profiel-descriptor (JSON, de serialiseerbare Definitie-kern) en registreer
  hem live als activiteit — hooks op id uit de `HOOK_CATALOGUS`, profielen
  persistent in localStorage (overleven herlaad), sjablonen "leeg" en
  "Graaf-demo". Die demo gebruikt de nieuwe **"bol"-ShapeType** (§8.10-POC):
  naam in een ronde kern, velden als satelliet-bolletjes eromheen.
  **Wat de editor (nog) niet kan** t.o.v. wat een profiel-descriptor toestaat:
  zie `docs/PROFIELEDITOR-GAP.md` (peildatum 2026-09-17) — code-hooks buiten de
  twee catalogus-ids, vormgrammatica, `samentrekking`/`opname`, viewers, rijkere
  PropertyTypes, en de stille verliezen bij een round-trip via de tekening.
- **Meta-editor trede 2: "Profiel-ontwerp (0.5)"** — conform het metamodel:
  teken **Elementtypen ◆ Compartimenttypen ◆ Veldtypen** (elk met eigen
  properties; de ◆-connector legt de bevat-relaties) plus verbindingsregels
  (lijnstijl/markers, kardinaliteiten-, richting- en
  bevat-relatie-vinkjes — dat laatste zet `hierarchie` van het doelprofiel).
  **Verbindingsregels zijn 1..*** per connectortype (metamodel:
  ConnectorType ◆ Verbindingsregel): regel-lijnen met dezelfde náám
  bundelen bij het genereren tot één connectortype dat zich als meerdere
  lijnen manifesteert, en de core staat een verbinding toe zodra één regel
  de bron×doel-combinatie dekt (de verkorte bron/doel-vorm = cartesiaans
  product blijft ondersteund). *Ontwerp →
  Genereer & registreer profiel…* maakt er live een activiteit van (zelfde
  kanaal als trede 1); *Bekijk bestaand profiel als ontwerp…* laadt elk
  geregistreerd profiel als diagram, en een lege sandbox start met het
  voorbeeld-ontwerp. De minimap volgt tegenwoordig de ShapeType (bol →
  cirkel; kader → transparant vlak, ook met eigen achtergrondkleur).
- **Derde profiel: "OAS (0.5)"** (`diagramprofielen/oas31/`, vuurproef op een
  niet-UML-domein, sinds juli 2026 een **vrijwel volledige OAS
  3.1-representatie**): «api» (het info-object: titel/versie/description/
  licentie/contact, met versie-regel op de node), «server» (één per
  servers-item, de url als naam), «schema»-elementen met properties
  (JSON-typen/formats incl. 3.1-type-arrays zoals `string|null`, required,
  én description/example/pattern/default per property), primitieve schemas
  (bv. `TraceID: string «uuid»` — type als weergave-regel), externe
  $ref-schemas (`./bestand.json` als weergave-regel), «enum», «operation»
  (method/pad/summary/description/tag/deprecated als element-properties, met
  live signatuurregel plus bewerkbare **parameters**- en
  **responses**-compartimenten — álle statussen, ook 4xx/5xx), en de
  connectoren **$ref** (met property-naam als rolnaam), **allOf**
  (overerving), **items** (array-elementtype), **oneOf/anyOf** en
  **servers** (api → server). Ook hier: alleen een descriptor +
  fabriek-aanroep. **Bestand → Importeer OAS 3.0/3.1 (YAML/JSON)…** leest
  een echt OpenAPI-document in (`oas31/adapter.js`, parser: `yaml`); na de
  bestandskeuze volgt de **dialectkeuze** — auto (default: volg het
  openapi-veld), 3.0 of 3.1 — die als **oas-version** op het api-element
  landt. Het interne model is 3.1-vormig (3.0-`nullable` wordt een
  `|null`-type, `example` én 3.1-`examples` worden gelezen); lokale $refs
  naar benoemde componenten (components.requestBodies/responses/parameters)
  worden voor de wéérgave gevolgd, terwijl de componenten zelf — net als
  tags, security en andere document-sleutels — als pass-through in `meta`
  meereizen. Naast het totaaloverzicht komt er **per tag** (of pad-groep)
  een eigen diagram met de operaties plus de (transitief) geraakte schemas —
  zo blijft een grote OAS leesbaar. Er is een **gelaagde auto-layout**
  (api/servers → operaties → per $ref-stap een rij) en **Bestand →
  Exporteer OAS (YAML)…** schrijft het model terug in het dialect van de
  oas-version (spiegel + delta: info/servers/tags, properties/required/
  allOf/oneOf/paths/parameters/responses gereconstrueerd, $refs naar
  benoemde componenten blijven staan; 3.0 vouwt `type: [T,"null"]` terug
  naar `nullable: true` en laat $ref-siblings weg — de oas-version op het
  api-element omzetten transformeert dus meteen tussen de dialecten;
  round-trip-getest in beide). Nog niet: securitySchemes/headers/links als
  eigen elementen, inline oneOf-varianten, volledige 3.0↔3.1-transformatie
  (exclusiveMinimum/Maximum, content-vormen).
- **Tijdlijnvoorkomen & geordend (LGM)**: entiteit, gegevenselement en
  relatie hebben een **materieel (tijdlijn)**-vinkje (mapping op
  `isMaterieel`; formeel = uit) — op de node als MATERIEEL-badge, op de
  relatie-lijn als «materieel»-label; relaties hebben daarnaast
  **geordend** ({ordered}-label aan de doelzijde, 0.5-eigen).
- **Gegevenstype-validatie bewerken**: validatie, normalisatie en weergave
  zijn element-properties van het gegevenstype met eigen PropertyTypeEditors
  (`ValidatieEditors.jsx`, datatypes "validatieregels"/"weergaveregels"):
  pattern, min/max-lengte (string) of minimum/maximum/veelvoud (numeriek —
  volgt het basistype), foutmelding, voorbeelden en checksum-regels;
  placeholder, invoermasker, prefix en suffix. De validatie-/weergave-regels
  op de node bewegen live mee (`extraCompartimenten`-hook, met
  `verbergInInspector` zodat de inspector ze niet dubbel toont) en de
  wijzigingen gaan als delta mee in de V3-export.
- **Taakbalken** (zwevend, versleepbaar, aan/uit via Diagram (0.5) →
  Taakbalken ▸): **Maken** (één knop per elementtype) en **Verbinding**
  (kies een connector-type; zonder keuze wordt het type automatisch afgeleid
  uit de verbindingsregels van het DiagramType). Ongeldige verbindingen worden
  op de canvas geweigerd. De knoptekst van een connectortype is zijn korte
  naam plus label, of het eigen `knopLabel` van het type (09-12: "Draad" bij
  het type Aansluiting van het profiel Schakeling). De maat van **Op raster**
  en van het puntenraster is 16 px, of de `raster` van het diagramtype
  (Schakeling: 10) — `diagramcore/canvas/raster.js`.
- **Tekenen van schakelingen (09-12).** Vijf M3-eigenschappen waarmee een profiel het
  tekenen stuurt, zonder motorwerk per profiel:
  - `randElement.vast` — een randelement dat vastzit (pootje): niet te verslepen,
    slepen vanaf het element begint altijd een verbinding, de bolletjes vervallen;
  - `ElementType.acties` — handelingen op de selectie (`{ id, label, shortcut?, doe }`; sinds
    10-12 een `ActionType`, de klasse `ElementActie` is daarin opgegaan en `toets` heet
    `shortcut`):
    een regel in het rechtsklikmenu en een toets op het canvas, één undo-stap voor
    de hele selectie; de instelbare sneltoetsen van de Studio winnen. `doe` is code
    op id (`<profiel>:<elementtype>.acties.<actie>`, `codeRegister.js`), zodat de
    handelingen meereizen in het Profiel-ontwerp en het sidecar-project;
    Sinds 11-12 staan ze ook in het rechtsklikmenu van een element in de **projectboom**
    (*Handelingen*), voor een element dat op geen diagram staat (bv. "Binnenkant maken" op een
    onderdeeldefinitie); ze draaien daar op het actieve diagram van de taal, of zonder diagram;
  - `DiagramType.acties` (10-12, M3-profiel 1.8.0) — handelingen op een **heel diagram**
    (`ActionType` met `doe({ s, diagramId })`, bv. alle draden opnieuw leggen): een regel in
    het rechtsklikmenu van het lege canvas (onder *Diagram*) en in het menu van het profiel,
    met `shortcut` een toets op het canvas; één undo-stap, en "Er is niets veranderd" als de
    handeling niets doet. Code op id `<profiel>:acties.<actie>`. Dit is geen nieuwe klasse:
    het M3 had `ActionType` (definitie) en `ActionHook` (code) al (advies M3-MOF).
    Een handeling heeft sinds 10-12 een `omschrijving` (één zin, voor de
    assistent en de MCP). **Een `doe` gebruikt alleen de store**, geen canvas, DOM of
    dialoog: de assistent en de MCP draaien dezelfde code zonder browser op een tijdelijke
    store en sturen het verschil als wijziging (`diagramcore/types/handelingen.js`:
    `voerHandelingUit`, `standVerschil`). Een test in `tools/omnium-mcp/tools.test.mjs`
    draait elke `doe` van Schakeling zo;
  - `DiagramType.plaatsen: "klik"` — een knop van **Maken** kiest het gereedschap,
    de volgende klik op het canvas bepaalt de plek (Esc breekt af); ook de knoppen
    in de hint van een leeg diagram doen dat. `naPlaatsen` krijgt de klik als `klik`
    (ook de losplek van een nieuw element aan het eind van een lijn). Het nieuwe
    element komt met zijn midden op dat punt, gerekend met de ondergrens van zijn
    vorm (`diagramcore/canvas/plaatsMaat.js`);
  - hook `neerzettenAls` op een elementtype (10-12) — een element van dat type uit de boom
    op het canvas laten vallen zet niet het element zelf neer, maar een **nieuw** element dat
    de hook beschrijft (`{elementType, data?, naam?}`, of null = gewoon plaatsen). Het nieuwe
    element gaat de weg van een knop in de taakbalk (`maakElement`, `naPlaatsen`), in één
    undo-stap, met zijn midden op de losplek (`zetNeerAls` in `maakDiagramActiviteit.jsx`).
    Schakeling 1.9.0: een onderdeeldefinitie (NE555) uit de map Bibliotheek wordt een onderdeel
    dat ernaar verwijst, met symbool en pootjes;
  - hook `naHernoemen` op een elementtype (11-12) — na het hernoemen (`hernoemElement`, ook de
    pure `elementenNaHernoeming`) mag het type andere elementen meenemen, in dezelfde stap:
    `(element, {elements, oudeNaam}) → Record<id, element> | null`. Schakeling 1.14.0: een
    behuizing U3 hernoemt haar delen U3A, U3B;
  - hook `keuzeBijPlaatsen` op een elementtype (11-12) — een knop van **Maken** vraagt eerst een
    keuze uit een (zoekbare) lijst: `(elementTypeId, {elements}) → null | {titel, label, zonder?,
    opties, naarElement(waarde) → {elementType, data?}}`. `zonder` staat bovenaan en geeft het
    gewone element; annuleren plaatst niets (`plaatsNieuwElement`). Schakeling 1.12.0: Onderdeel
    en IC bieden de onderdeeldefinities uit de bibliotheek aan;
  - `ElementType.vanDiagram: "nietMetLijnen"` — Delete laat het voorkomen staan
    zolang er lijnen aan hangen, met een melding;
  - `DiagramType.lijnTekenen: "hoeken"` — klik op een aansluitpunt begint een lijn,
    elke klik op een lege plek is een hoek, een klik op een element of lijn eindigt,
    dubbelklik op leeg biedt een nieuw element aan, Esc of rechtsklik breekt af. De
    hoeken worden de knikken van de lijn en gaan als `knikken` mee naar de hooks
    `naVerbinden` en `naVerbindenMetLijn`. Slepen blijft werken.
- **Draden recht leggen (09-12).** Drie M3-punten waarmee een profiel zijn lijnen zelf legt:
  - hook `naVerplaatsen` op het diagramtype — `(voorkomens, { s, diagramId })` met
    `voorkomens: [{ nodeId, elementId }]`, nadat knopen op het canvas een nieuwe plek
    kregen (slepen, pijltjes, uitlijnen, alles op raster), in dezelfde undo-stap. Niet bij
    een plan, een layout of laden;
  - `DiagramType.rasterVast` — het raster van het profiel is verplicht; de voorkeur
    "Op raster" telt niet en de schakelaar staat vast aan (`opRasterVoor` in
    `diagramcore/canvas/raster.js`);
  - `ElementType.lijnVast` op een connectortype — geen lijnvorm, boomstijl, "uiteinde
    vastzetten" of "Knikpunten wissen" in het lijnmenu, en de sneltoetsen voor de lijnvorm slaan de lijn over.
  Het vinkje bij de lijnvorm volgt de vorm van het type als de lijn geen eigen keuze
  heeft (`getoondeStijl` in `diagramcore/model/lijnvorm.js`).

  Verder: **Ctrl+Delete** (uit het model) volgt `hooks.naVerwijderen`, en **Delete**
  op een gastheer neemt zijn randelementen mee van het diagram. De instructie staat in
  `docs/plans/2026-12-09 Schakeling — instructie OMNIUM-UI, tekenen na de eerste proef.md`.
- **Magic link (2026-09-18).** Sleep een lijn van A naar B **zonder** vooraf
  een type te kiezen: past er precies één connectortype, dan ligt de lijn er
  direct; passen er meerdere, dan opent op de losplek een keuzemenu
  ("Start event → Task": Sequence flow / Message flow). Is er wél een type
  gekozen dat tussen deze twee niet mag, dan verdwijnt de lijn niet meer
  stil: het menu zegt *"Sequence flow mag hier niet — wel mogelijk:"* en
  biedt de alternatieven aan (of meldt dat niets is toegestaan). Volledig
  afgeleid uit het profiel: `vindConnectorTypes(diagramType, bron, doel)` in
  `diagramcore/canvas/materialiseerConnectoren.js` geeft álle passende typen
  in descriptor-volgorde (`vindConnectorType` is er nu een dunne schil
  omheen). In `DiagramCanvas.jsx` zet `onConnect` de keuze klaar en opent
  `onConnectEnd` het menu — alleen dát event kent de losplek. Het menu is het
  bestaande contextmenu (`kop` + items met `kort` als icoon).
- **Connectoren zijn elementen** met source/target (metamodel); de motor
  materialiseert ze als kale edges (compositie ◆, generalisatie ▷, «use»,
  relatie) — en een connector **mét velden** automatisch als het
  **ASOC-patroon** (anker + relatiebox + drie edges). ENT→ENT slepen maakt
  een REL; klik op een connector-edge of -anker selecteert de connector in
  de inspector; velden toevoegen laat de box live verschijnen ("normaliseer
  relaties" is ingebouwd gedrag).
- **Gegenereerde inspector**: het eigenschappen-paneel wordt opgebouwd uit
  `FieldType.editor`-regels van het profiel — naam, element-datavelden
  (notitietekst, constraint-expressie) en compartiment-velden met
  toevoegen/verwijderen.
- Multi-diagram: aanmaken (＋), hernoemen (✎) en verwijderen (×) in de sidebar;
  sneltoetsen Ctrl+Z/Ctrl+Y (undo/redo) en Delete (element van diagram,
  connector uit het model). Elementen zijn resizebaar (grootte wordt per
  diagram onthouden); de inspector heeft een colorpicker en een
  type-keuzelijst via het **PropertyType/ReferenceType-patroon** (plan §2,
  vierde iteratie): widgets uit de datatype-registry (string, tekst, boolean,
  colour, cel-expressie) en verwijzende properties via de
  **VerwijzingsKiezer** — keuzelijst met optgroups (✦ ◇ ▣) én een
  🔍-**minibrowser** met zoekveld en pad (domein), gevoed door de
  ReferenceResolvers van het profiel. Afleidingsregels openen de bestaande
  **CEL-ExpressieEditor** (hergebruikt uit de umleditor, lazy). Pan/zoom en
  het actieve diagram vallen buiten de undo-history.
- **Layout (fase 3A)**: core-taakbalk **Uitlijnen** (links/rechts/boven/onder,
  centreren, verdelen — op de selectie via Ctrl-klik — plus alles-op-raster)
  en de **Auto-layout**-taakbalk met de gelaagde plaatsingsstrategie van het
  profiel; ook via menu Diagram (0.5). Iedere layout-actie is één undo-stap.
  **OAS: het CRUD-recept (2026-12-06, Mark):** de Auto-layout van het OAS-profiel
  (`oasRijenPosities`, ook gebruikt bij het importeren van een OAS-document) stelt per
  resource (tag, of het eerste padsegment) een blok op: de operaties op een rij in de volgorde
  create, retrieve, list, update, partial update, destroy, met de onderkanten op één lijn;
  het hoofdschema `XXX` eronder, `PatchedXXX` onder de PATCH en wat die twee delen ertussen;
  de gepagineerde lijst tussen de lijst-operatie en `XXX`. De maat van een blok wordt geschat
  uit zijn inhoud (`oasSchatMaat`), zodat een operatie met twintig parameters niet over het
  blok eronder ligt. Dit is een vormregel van de taal (M2); opstellen op betekenis is iets anders
  (zie het plan van de repo modeller, §15).
  **Verdelen = gelijke tussenruimte** (2026-09-18): de uitersten blijven
  staan en de gaten ertussen worden even groot, ook bij ongelijke breedtes
  (voorheen werden de *linkerranden* gelijk verdeeld, wat bij een brede taak
  naast kleine events scheve gaten of overlap gaf). Aangehechte
  rand-elementen (boundary events, `parentId` → positie relatief aan de
  gastheer) en label-ankers doen niet mee aan uitlijnen/verdelen — ze reizen
  met hun gastheer mee.
- **Containers houden hun inhoud vast (2026-09-18, backlog §31.3).** Een lid
  (lidmaatschaps-connector via `containerVoor`) dat geometrisch ín zijn
  container ligt rendert als React Flow-kind daarvan: het **reist mee** als
  je de container versleept (ook dieper genest, en met aangehechte
  rand-elementen) en blijft **binnen de rand**. **Alt+slepen** tilt een lid
  over de rand; buiten elke container loslaten = losmaken, in een andere =
  omhangen (*Losmaken uit "…"* staat ook in het contextmenu). De store
  blijft **absolute** posities voeren — de canvas rekent om bij het opbouwen
  en bij dragstop — zodat connector-materialisatie, auto-layout en export
  ongewijzigd doorrekenen en bestaande diagrammen niet migreren. Een lid dat
  búiten zijn container ligt blijft vrij en toont zijn lidmaatschapslijn
  (dezelfde regel als `verbergBijNesting`). Een nieuw element dat via
  *Maken* of de magic link ín een container belandt wordt er meteen lid van.
  Pure logica + tests: `diagramcore/canvas/nesting.js`.
- **Afbakening — containers die verbindingen begrenzen (2026-09-18, §31.4).**
  Motor-primitief naast `containerVoor` en `randElement`. Er zijn twee
  soorten containers: een **partitie** deelt alleen in (BPMN-lane,
  activity-partition, package), een **afbakening** begrenst wat verbonden mag
  worden (BPMN-pool/proces, region van een samengestelde toestand,
  CMMN-stage, block-context in SysML). Het profiel wijst alleen aan, de
  betekenis zit in de core (`diagramcore/canvas/afbakening.js`):
  `ElementType.afbakeningVoor: [connectortypen]` = bron en doel in
  **dezelfde** afbakening; `ConnectorType.overbrugt: [elementtypen]` = bron en
  doel in **verschillende**. De afbakening van een element is de
  dichtstbijzijnde voorouder van dat type (via lidmaatschap, en voor een
  rand-element via zijn gastheer); geen voorouder = de impliciete deelnemer.
  De toets zit in `vindConnectorTypes(…, elements)`, dus slepen, magic link en
  omhangen geven dezelfde uitkomst — en het menu noemt de **reden**:
  *"Sequence flow mag de grens van een Pool niet kruisen — wel mogelijk:
  Message flow"*. Eerste afnemer: **BPMN-pool** (`pool.afbakeningVoor =
  ["sequence-flow"]`, `message-flow.overbrugt = ["pool"]`; message flow mag
  ook aan de poolrand = black box). Achtergrond uit de BPMN-spec en de
  afweging: [ontwerpnotitie](plans/2026-09-18%20Diagrameditor%20%E2%80%94%20containers%2C%20afbakening%20%28pools%29%2C%20reconnect%20en%20magic%20link%20%28ontwerp%29.md).
- **Uiteinden lostrekken — reconnect (2026-09-18, §31.5).** Sleep het uiteinde
  van een connectorlijn naar een ander element. Het **type blijft gelijk**;
  geldig als dat type tussen het nieuwe paar mag (typeregels + afbakening).
  Mag het niet, dan springt de lijn terug en zegt een menu waarom. Alleen op
  de directe (kale) gedaante; knikpunten vervallen, de handle wordt de zijde
  waar je loslaat. Eén `updateElement` = één undo-stap.
  Sinds 10-12 volgt ook het voorkomenpaar van de lijn (`diagram.connectorVoorkomens`) het
  voorkomen waarop je loslaat, in dezelfde undo-stap: als het diagram voor die lijn al een paar
  had, of als bron of doel er vaker dan één keer op staat (`paarNaOmhangen` in
  `diagramcore/model/voorkomens.js`). Eerder bleef het oude paar staan.
- **Magic link op het lege vlak (2026-09-18, §31.8).** Laat je de lijn los op
  het lege vlak — of op het vlak van een container, want binnen een pool ís
  dat het lege vlak — dan opent *"Nieuw na …"* met de elementtypen die vanaf
  deze bron bereikbaar zijn (gangbaarste connectortype eerst). Kiezen maakt
  het element gecentreerd op de losplek, maakt het lid van de container
  eronder en legt de verbinding. Loslaten op een **handle** van een pool blijft
  een gewone verbinding naar die pool. Alle canvasmenu's zijn met het
  **toetsenbord** te bedienen: eerste optie voorgeselecteerd, ↑/↓, Enter,
  Escape.
- **Ovalen en ruiten hechten aan op hun toppen (2026-10-10).** Mark: "de
  kortste lijn leidt bij use cases niet tot het gewenste resultaat". Zwevend
  aanhechten mikte middelpunt op middelpunt, dus een lijn raakte een brede
  ovaal schuin ergens op de boog, en pijlpunten landden onder rare hoeken.
  Nu kiest de motor bij een vorm met `omtrek: "ellips"` of `"ruit"` een van de
  vier **toppen** (links, rechts, boven, onder): het paar met de kortste
  afstand, bij bijna gelijkspel links/rechts. Een rechthoek aan de andere
  kant mikt zwevend op die top. Dit is generiek M3: het nieuwe
  ElementType-attribuut `aanhechtpunten` ("toppen" | "snijpunt") heeft als
  default de waarde die uit `omtrek` volgt, dus use case, activiteit en BPMN
  doen mee zonder profielcode. Hoekige lijnen houden hun eigen route
  (`orthogonaleUiteinden`: recht boven of naast elkaar één rechte lijn, anders
  beide uiteinden op de zijde van de dominante as en een Z — sinds 05-11,
  daarvoor een L met één hoek die het doel op het midden van de dwarse zijde
  inging en daar botste met rechte buren, de "dubbele pijl"; dezelfde regel als
  de tekenaar voor documenten en de render-API), en een uiteinde met knik mikt
  op zijn knik. Code:
  `kortsteToppen()`/`toppenVan()` in `zwevendeRand.js`,
  `aanhechtpuntenVan()` in `materialiseerConnectoren.js`. *Normaliseer
  relaties* (↔) wist de vaste handles; daarna geldt deze regel.
- **Tekenen zet de aanhechting niet meer vast (2026-09-18).** Bij een
  elementtype met `randAanhechting: "zwevend"` bewaart de canvas bij tekenen,
  omhangen en de magic link **geen** handle meer. Je sleept nu eenmaal altijd
  van handle naar handle; die toevallige keuze opslaan pinde elke nieuwe lijn
  op het midden van een zijde, zodat zweven alleen werkte na *normaliseer
  relaties*. Nu zweeft een nieuwe lijn meteen (uitwaaieren over de rand,
  meeglijden bij slepen). **Vastzetten is een bewuste handeling:** houd
  **Shift** ingedrukt bij het loslaten, of kies in het contextmenu van de lijn
  *Bron-/Doel-uiteinde vastzetten* ("automatisch" laat weer los). Bij
  "zijden"-types (events, gateways) blijft de handle gewoon bewaard. Code:
  `handleVoorOpslag()` in `DiagramCanvas.jsx`. **BPMN:** taak, subproces,
  data-object, pool en lane zweven nu; events en gateways houden hun vier
  punten (klein en rond/ruit — een rechthoekige omtrek zou naast de rand
  vallen).
- **Lijnen verleggen — knikpunten**: **Ctrl-klik** op een connectorlijn
  voegt een knikpunt toe, slepen verplaatst het, dubbelklik op de lijn wist
  ze weer (en normaliseert de lijn). Haakse lijnen kun je daarnaast per
  segment duwen/trekken. Werkt op de directe (kale) gedaante; opslag in
  `data.knikken` op de connector (`ConnectorEdge.jsx`). Eindpunten lostrekken
  en elders aanhechten kan nog niet — backlog §31.5/§31.6.
- **Sjabloonvormen — één tekenaar op het canvas** (05-11, plan `docs/plans/2026-11-04 Eén
  tekenaar`, stap 3): een shape-id met een ShapeType + ShapeRenderer (`types/shapeType.js`,
  `tekenbareVorm`) tekent op het canvas als `<svg>` uit dezelfde tekenaar als documenten,
  gedeelde plaatjes en de render-API (`canvas/SjabloonShape.jsx` → `tekenaar/voorkomen.js`,
  `tekenaar/naarReact.js`). `ElementNode` kiest per id: sjabloon als `sjabloonOpCanvas(id)` het
  geeft, anders (tot de opruimstap, zie onder) de oude React-component uit de shape-registry (toen nog: de profielvormen
  zonder ShapeType en de `diagramverwijzing`). Maat = bewaarde maat van het voorkomen, tijdens
  resizen de live maat, anders de gemeten inhoud; thema via `--diagram-*` → canvas-tokens;
  selectie kleurt de omtrek (`.dc-sjabloon.is-geselecteerd .dc-omtrek`). De inline-editor werkt
  ongewijzigd op `data-dc-naam`/`data-dc-veld`, nu op `<text>`-regels. Stap 4 (05-11): de vormen
  van **use case, activity en ArchiMate** (beide shape-sets) zijn ShapeTypes in een `vormen.js`
  naast de descriptor — bibliotheek-renderer + parameters, een eigen renderer waar de vorm van
  het element afhangt (`act-balk`, `am-box`, `am-laag`, `am-junction`), of de vorm als gegevens
  (`parameters.figuur` op renderer `figuur`: de ArchiMate-symbolen). Een vorm zonder inhoudsvak
  draagt zijn naam als buitenlabel. De ArchiMate-iconen zijn gegevens (`archimate/glyphs.js`)
  voor taakbalk én tekenaar. Deel 2 (05-11): **BPMN, state machine en sequence** (events,
  gateways, taak/subproces, data, pool/lane, pseudotoestanden, composiet, punt/activatie/
  fragment); de sequence-levenslijn tekende op het canvas toen nog met de oude component
  (`SjabloonShape.UITGEZONDERD`; sinds de levenslijn-stap hieronder niet meer). Deel 3
  (05-11): **CMMN, SysML, component/deployment, Eriksson-Penker, object, requirements en
  toegangsregel** — daarmee heeft elke profielvorm een ShapeType. Vormen met eigen inhoud leveren
  die als **inhoudsregels** (`hooks.inhoudsregels`: lopende tekst, chips, vaste breedte,
  scheidslijn, gecentreerd) en als **weergavenaam** (`hooks.naamWeergave`: object "jan : Persoon",
  voorwaarde "links · teken · rechts"); de motor tekent ze. Wat alleen de host weet (de naam van
  een element in een ander profiel, `instantieVan`) vraagt de tekenaar via `tekenaar/host.js`,
  dat de Studio registreert in `studio/elementVerwijzing.jsx`; de server krijgt `null`.
  **Lijnen (05-11):** de tekenaar (`tekenaar/lijnen.js`) bepaalt de lijngeometrie met dezelfde
  bouwstenen als `ConnectorEdge.jsx`: `zwevendeRand.zwevendeUiteinden` voor de uiteinden (vaste
  handles op de buitenkant van de handle-stip — 5 px, op een punt-node 12,5 px —, zwevend,
  toppen, knikken, de Z-regel), de React Flow-padfuncties (`@xyflow/system`) voor bezier,
  hoekig (smoothstep, radius 4) en recht, en eigen spiegelingen van `lusPad`, `boomPad` en
  `knikPad`; markers met de canvas-maten en `markerUnits="strokeWidth"`, de ruit als polygon,
  labels als chip op het labelpunt (bron/doel op 70 %). Wat je in de Studio aan een lijn doet
  (omweg via knikken, lijnvorm uit het contextmenu, vaste handle, lus) rendert de server dus
  identiek; de proef `naast-elkaar.mjs` vergelijkt de `d`-paden van canvas en render per
  connector (65 lijnen in tien diagrammen gelijk op 0,5 px, daarna ook de sequence-berichten).
  Pas `ConnectorEdge` en `lijnen.js` samen aan.
  **Levenslijn (05-11):** ook de sequence-levenslijn tekent nu via het sjabloon; op het canvas
  gebruikt alleen de `diagramverwijzing` de oude route nog. Een renderer die uit het diagram
  tekent zet `leestDiagram: true`: `SjabloonShape` geeft hem dan het **levende** diagram (de
  nodes uit de React Flow-store, dus ook tijdens slepen) en de elementen uit `TekenContext`
  (gezet door `DiagramCanvas`); andere vormen krijgen geen diagram en hertekenen niet bij elke
  verplaatsing. De levenslijn leidt daaruit haar activaties af (`activatiesVan`,
  `rect.dc-seq-activatie` met `data-diepte`) en haar lengte (500, of tot 120 onder haar laagste
  punt; `ondergrens` geldt ook bovenop een bewaarde maat en als minimum voor de resizer). De
  kop: rechthoek, icoon-kop, of de vorm van het type uit een ander profiel — de host levert
  element + ElementType (`verwijzingVorm` in `tekenaar/host.js`, geregistreerd in
  `studio/elementVerwijzing.jsx`) en de levenslijn-renderer tekent die vorm met de tekenaar
  zelf (`bouwVoorkomen` in het klein). Buiten een canvas (vormvoorbeelden) en op de server is
  er geen host: rechthoek met de naam.
  **Opruimstap (05-11): alleen nog de tekenaar.** De React-vormen per profiel
  (`shapes.jsx`), `shapes/basisShapes.jsx`, `shapes/dataShape.jsx` en de shape-registry zijn
  weg. `ElementNode` tekent elk voorkomen met `SjabloonShape`; `sjabloonOpCanvas(shape, type)`
  geeft het ShapeType of, voor een id zonder ShapeType, dezelfde terugval per familie als
  documenten en de server (`tekenaar/vormen.js`, `vormVoor`). Een nieuwe vorm is dus altijd een
  ShapeType in `<profiel>/vormen.js` (pure `.js`), nooit een React-component. Verder:
  - **Eigen vormen** (Studio-instellingen → *Eigen vormen*, `web/vite/vormen/*.json`) zijn
    ShapeTypes op de renderer `data-vorm` (`tekenaar/dataVorm.js`): de definitie staat in
    `parameters` (grondvorm, hoekRadius, clipPath als CSS-`polygon`, silhouet, randStijl,
    randDikte, vulling). Het silhouet (rauwe SVG) leest een kleine eigen lezer naar een
    VormBoom, zonder DOM, dus ook in documenten. Een eigen vorm overschrijft nooit een
    ingebouwd ShapeType met dezelfde id.
  - **Voorbeelden buiten het canvas** tekent `canvas/VormVoorbeeld.jsx` (galerij,
    shape-sets, vormkiezer): de vorm op zijn natuurlijke maat in een ontwerpvlak van 150 × 74,
    als geheel geschaald. Zonder gekozen kleur neemt het voorbeeld het eerste elementtype dat
    de vorm gebruikt. `alleShapeTypeIds()` (types/shapeType.js) is de lijst voor kiezers.
  - **Diagramverwijzing**: `SjabloonShape` leest de naam van het doel live uit
    `model/diagramNamen.js` en geeft `{naam, weg}` door aan de tekenaar; `weg` streept de naam
    door en kleurt de rand rood. De naam is daar niet inline bewerkbaar
    (`parameters.naamBewerkbaar: false`).
  - **Regressietest**: `tests/e2e/41-studio-tekenaar-pariteit.spec.js` (vier tests, ±25 s).
    Voor élk plaatsbaar elementtype van élk geregistreerd profiel: getekend door de tekenaar,
    geen terugval, canvasmaat = tekenaarmaat. Voor lijnen: het `d`-pad op het canvas = het pad
    dat `tekenDiagram` geeft (lijnvormen, knikken, vaste handles, zelf-lus, punt-nodes,
    sequence-berichten) en de **plaats van de labels** is gelijk (twee labels op dezelfde zijde
    stapelen 18 px, zoals `ConnectorEdge`). Plus de sequence-activaties en de voorbeelden in de instellingen. Een
    nieuw profiel of elementtype doet vanzelf mee. De test laadt de tekenaar in de pagina via
    de dev-server; de render-svc is er niet voor nodig.
- **Inline hernoemen** (2026-10-07): **F2** op de geselecteerde node, of
  **dubbelklik** op een node zonder gedragsverwijzing, opent een naamveld óp
  de vorm (bovenaan bij compartiment-vormen, gecentreerd bij de rest, onder
  de vorm bij een buitenlabel). Enter of focus verliezen bevestigt, Escape
  annuleert. Dubbelklik op een node mét gevulde gedragsverwijzing opent nog
  steeds het gekoppelde diagram. Het veld ligt óp het naam-element van de
  shape (`data-dc-naam` of `.dc-naam`: onder de strekfiguur van een actor,
  in de kop van een klasse, midden in een ellips) en neemt maat en letter
  daarvan over; zonder zo'n element valt het terug op midden/boven/buiten.
  Motor: `InlineNaamContext` in `canvas/inlineNaam.js`, het veld in
  `ElementNode.jsx`, de activiteit koppelt `onHernoem` aan `updateElement`.
  **Ook in de lijsten** (projectboom: mappen en diagrammen; elementenlijst
  en diagramlijst van de activiteit) hernoem je inline, zoals in de oude
  IDE: **F2** op de geselecteerde regel, **nog eens klikken** op een al
  geselecteerde regel (Verkenner-gedrag; in de projectboom met 320 ms
  uitstel zodat dubbelklik = openen blijft), dubbelklik/✎ waar dat al was,
  of het contextmenu. De `window.prompt`-popup "Nieuwe naam" is weg. Na
  Enter/Escape keert de focus terug naar de lijst, zodat een volgende F2
  meteen landt. Code: `hernoemDoel`/`vraagHernoem` + `useKlikHernoem` in
  `modellerenActivity.jsx`, `NaamInvoer` + `hernoemId` in
  `maakDiagramActiviteit.jsx`.
  **Klik op de tekst** (vervolg, zelfde dag): op het canvas start een
  enkele klik op de naam van een node (`data-dc-naam`/`.dc-naam`) of op een
  veldregel (`data-dc-veld`, bv. een attribuut van een klasse) meteen het
  tekstveld — niet na een sleep (pointer verplaatst > 4 px), en de handles
  liggen in de DOM bovenop de tekst en winnen dus. Een veldsleutel is
  `<compartmentType>:<index>`; alleen eigen velden (niet overgeërfd/opname,
  gemarkeerd met `extra: true` door `verrijk()`) zijn zo te bewerken.
- **Hernoemen trekt naam-verwijzingen door** (2026-10-07): velden verwijzen
  bij **naam** naar andere elementen (PropertyType met `referenceTypes`, bv.
  het attribuuttype `typeLabel` in canoniek-uml). Een hernoeming van zo'n
  element — canvas, lijst, projectboom of inspector — vervangt in één
  store-stap (één Ctrl+Z) ook alle verwijzende veldwaarden, met behoud van
  een `{…}`-suffix. Kern: `elementenNaHernoeming()` in
  `diagramcore/model/hernoemen.js` (getest), store-actie `zetElementen`.
- **Naamloze kleine vormen** (begin/eind, gateway: `naamLabel` "buiten" of
  "geen") heten in lijsten naar hun type, "(Begin)", niet naar hun id —
  `weergaveNaam()` in `diagramcore/model/weergaveNaam.js`.
- **Diagram verwijderen** kan nu voor elk profiel via het contextmenu van de
  diagramregel in de projectboom (elementen blijven in het model; bij
  documentenbeheer-editors gaat de inhoud mee); de open tab sluit.
- **Slepen naar het diagram**: een element uit de elementenlijst of de
  projectboom op het canvas slepen plaatst het; op een **container**
  (systeemkader, package, pool) geplaatst wordt het meteen lid. De
  boomrijen van de elementenlijst gaven de element-referentie niet mee
  (bug, 2026-10-07) — nu wel. **Kindrijen in de projectboom** (elementen
  onder een package/V3-domein, GE's onder hun entiteit) waren niet
  sleepbaar, omdat ze geen eigen plaatsing hebben; sinds 2026-10-12 geven ze
  alleen de canvas-referentie mee (`ELEMENT_REF_MIME`, geen
  `PLAATSING_MIME`). Het domeinlidmaatschap blijft ongemoeid.
- **Eén undo-stap** voor "Kinderen in boomstijl" (store-actie
  `updateElementen`, één `set` voor alle connectoren); **taakbalken**
  starten gestapeld bovenin links i.p.v. verspreid over het canvas, en de
  compacte chips hebben een vaste maat (24 px) zodat Maken en Verbinding
  even hoog zijn.
- **Relatienaam inline** (2026-10-07): klik op het naamlabel van een lijn, of
  **F2** op de geselecteerde lijn (ook zonder label: het veld komt op het
  midden), bewerkt de connector-naam — zelfde `NaamEditor.jsx` als de nodes,
  via `InlineNaamContext.start()`; de naam-deel van het label draagt
  `veld: "naam"` (materialiseerConnectoren) en `data-dc-naam`. Rolnamen en
  kardinaliteiten nog niet.
- **Selectie van een lijn** maakt hem niet meer dikker (de SVG-markers met
  `markerUnits="strokeWidth"` groeiden mee: de pijlpunt werd bijna dubbel zo
  groot), maar kleurt hem en legt een zachte gloed (brede, transparante
  path) eronder.
- **Minimumbreedte per elementtype**: `ElementType.minBreedte` stuurt naast
  de resizer nu ook de CSS-minimumbreedte van de shape (`--dc-node-min` op
  de node-wrapper, `.dc-node { min-width: var(--dc-node-min, 180px) }`); een
  activity-actie (100 px) kan daardoor smal.
- **Het veldeditor-veld** blijft binnen de node (links uitgelijnd op links
  uitgelijnde tekst, gecentreerd op gecentreerde tekst; een uitstekende
  actornaam mag wél buiten de figuur).
- **Geen browser-popups meer** (2026-10-07): alle `window.prompt`/`confirm`/
  `alert` in de Studio zijn vervangen door de eigen dialoogservice
  (`studio/naamDialog.jsx`: `vraagNaam`, `vraagBevestiging`, `toonMelding`),
  die bij de laatste muisklik verschijnt in plaats van midden op het scherm
  (gemeld: "ze staan meestal ver van waar je klikte"). Waar een naam alleen
  nodig was om iets aan te maken is er geen dialoog meer: **Nieuwe map** en
  **Nieuwe submap** maken de map direct aan en zetten de regel in inline
  hernoemen (`vraagHernoem`); de ouder gaat daarbij open. Bevestigingen
  hebben een rode knop (`gevaar`) bij verwijderen/vervangen; een
  bestands-`verwerk` van een profiel mag async zijn (OAS vraagt het dialect
  via de dialoog). Submappen kunnen willekeurig diep. Sinds 2026-10-10 zijn de
  dialogen **verplaatsbaar** (slepen aan de titel), tellen klikken ín een
  dialoog niet als "laatste klik" (een reeks pakket → map → review blijft bij
  de menukeuze staan in plaats van steeds verder naar rechtsonder te schuiven)
  en wordt de hoogte geklemd op het venster, zodat een uitklappende
  review-boom scrolt in plaats van onder de rand te verdwijnen. `vraagKeuze`
  kent een optioneel tekstveld `nieuw` (uitkomst `{waarde, nieuw}`); de
  mapkeuze van de EA-import gebruikt het voor **een nieuwe map in de gekozen
  map**.
- **Sorteren in de projectboom** (2026-10-07): **Ctrl+↑/↓** verplaatst de
  geselecteerde map, het geselecteerde diagram of element een plek tussen
  zijn broers; het contextmenu heeft *Omhoog*/*Omlaag*. Mappen hadden al
  `volgorde`; voor geplaatste regels ís de sleutelvolgorde van `plaatsing`
  de volgorde (`schuifPlaatsing`, één structuur-undo-stap).
- **Pijltjes in de projectboom**: ↑/↓ lopen door de zichtbare regels (mappen,
  diagrammen, elementen, in DOM-volgorde via `data-boomsleutel`), ← sluit een
  map of springt naar de ouder, → opent een map of gaat naar het eerste
  kind, Enter opent een diagram. Bijvangst: twee mappen die in dezelfde
  milliseconde ontstonden kregen hetzelfde id (`map_<tijd>`), de tweede
  overschreef de eerste — nu met een teller. Sinds 2026-10-12 volgt ook de
  **inspector** een element dat je met de pijltjes kiest (net als bij een
  klik, via `<menuPrefix>:selecteer-element`), mits het in het profiel van de
  actieve tab zit; pijltjes wisselen geen tabs. Daarvóór bleef het
  eigenschappenpaneel bij elementen leeg (mappen en diagrammen hebben een
  eigen inspector en werkten wel). **Ook zonder open diagram** (2026-10-12):
  zit het geselecteerde element in een ander profiel dan de actieve tab, of
  is er geen tab, dan toont de inspector het in een eigen Provider van zijn
  profiel (`LosElementInspector`). Omgekeerd meldt het canvas zijn selectie
  mét element (`studio:element-geselecteerd`), zodat de boomselectie het
  canvas volgt en de inspector geen oude boomselectie vasthoudt.
- **Scheiding Mappen/Elementen** is een versleepbare splitter
  (`.studio-project__splitter`); de hoogte van de elementenlijst wordt per
  browser bewaard (`studio05-project-elementen-hoogte`, default 260 px) —
  de vaste 45% liet de boom te krap.
- **Velden herordenen** (attributen, operaties, enum-waarden, …): in de
  inspector met ↑/↓ naast het veld of **Ctrl+↑/↓** met de focus in de regel;
  op het canvas met **Ctrl+↑/↓** in het inline-veld van een attribuut (de
  getypte naam gaat mee, het veld opent op de nieuwe plek — pas ná de
  rebuild: de node-data loopt via de React Flow-store één render achter op
  onze nodes-state, en te vroeg heropenen toonde de naam van de buur en
  schreef die bij bevestigen over het verplaatste veld). In de inspector
  volgt de focus het verplaatste veld (`focusPlek`/`focusNaarRij`), zodat je
  in een lange lijst door kunt drukken. Pure helper
  `schuifVeld()` in `diagramcore/model/velden.js` (getest); één
  `updateElement` = één undo.
- **Zelfde breedte / hoogte / maat** in de Uitlijnen-balk en het
  contextmenu (`berekenMaten()` in `layout/uitlijnen.js`): de selectie
  krijgt de maat van de **laatst geselecteerde** node (zoals EA; de canvas
  houdt de selectievolgorde bij in `selectieVolgordeRef`), zodat je ook
  kleiner kunt maken; store-actie `updateNodeSizes` (één stap). Volgorde in
  balk en menu: links / verticaal centreren / rechts, boven / horizontaal
  centreren / onder, verdelen, maat.
- **Sneltoetsen** (`studio/sneltoetsen.js`, instelscherm Studio-instellingen
  → Sneltoetsen): instelbaar per browser, standaard naar Enterprise
  Architect — Ctrl+Alt+←/→/↑/↓ randen uitlijnen, Alt+V verticaal centreren
  (= boven elkaar, zelfde x-midden; mode `center-h`), Alt+H horizontaal
  centreren (= naast elkaar; mode `center-v`) — de EA-benaming, Mark zag
  het andersom dan de oude labels,
  Alt+-/Alt+= verdelen, Alt+W/Alt+E/Alt+R zelfde breedte/hoogte/maat, Alt+Z
  maat aanpassen aan inhoud, Ctrl+Delete verwijderen uit model, Alt+G zoek in
  projectboom. Een binding is Ctrl/Alt + toets of een F-toets (kale letters
  botsen met typen); een dubbele binding verhuist. Vast: F2, Delete,
  Ctrl+Z/Y, pijltjes verplaatsen, Shift+slepen, Ctrl+↑/↓. De uitlijn-knoppen
  tonen de toets in hun tooltip, het contextmenu rechts in de regel.
- **Activity bar standaard**: dynamische profielen (de gebundelde demo's
  Graaf en SP, eigen profielen) en de tekstuele Profiel-editor staan
  standaard niet in de balk (`standaardVerborgen`); via Modelleren, *Ga
  naar* en Studio-instellingen → Activiteiten blijven ze bereikbaar.
- **ArchiMate: gedaante "Blokken (informeel)"** (2026-10-09): Beeld →
  Shape-set → *Blokken (informeel)* tekent dezelfde ArchiMate-elementen als
  effen afgeronde blokken zonder type-icoon, en Grouping als licht laagkader
  met de naam linksboven — voor overzichtsplaten voor een breder publiek
  (zoals de CGV-lagenplaat). Het model blijft ArchiMate. Buiten scope: geef
  het element een eigen kleur (grijs). `archimate/blokSet.js` + `blokShapes.jsx`.
  Ook de **leesrichting**: een bedieningsrelatie (serving) krijgt in deze
  gedaante de pijlpunt aan de bron, zodat "OpenKlant bedient Klant" leest als
  "Klant gebruikt OpenKlant" (van boven naar beneden). Daarvoor kent de
  canvas nu `markerStart: "pijl-open" | "pijl-dicht"` (SVG
  `orient="auto-start-reverse"`), net als de documenttekenaar.
  **Grouping in de standaardnotatie** is nu een gestippeld kader met de naam
  linksboven, áchter de inhoud (`archimate-grouping`, `achtergrond`); als
  gewoon blok bedekte hij de lijnen en zat de naam tussen de elementen.
- **Exporteren zonder selectie** (2026-10-09): *Download PNG/SVG* en *Kopieer
  als afbeelding* heffen de selectie tijdelijk op (geen selectiekleur,
  resize-hoekjes of handles in het plaatje) en zetten hem daarna terug. In een
  diagram vol kaders/groeperingen deselecteert een klik op het lege binnenvlak
  van een kader (zie *Klik-door in achtergrondkaders* hieronder), en altijd met
  **Escape**.
- **Klik-door in achtergrondkaders** (2026-10-09, Mark: "ik klik toch echt op
  leeg, naast een element"): het binnenvlak van elk elementtype met
  `achtergrond` (systeemkader, Kader, ArchiMate-Grouping, laagkader in
  "Blokken") laat de muis door naar het canvas. Een klik daar deselecteert en
  slepen trekt een selectiekader in plaats van het kader te verschuiven. Het
  kader pak je bij de **naam** (`[data-dc-naam]`) of de **rand** (8px
  grijpstrook, `.dc-kaderrand` in ElementNode); resize-hoekjes, contextmenu en
  hernoemen werken daar zoals altijd. Techniek: node-klasse
  `dc-achtergrond-node` met `pointer-events: none`, en `auto` op de
  grijpzones (`diagramcore.css`). Lidmaatschap bij slepen en droppen uit de
  boom blijft geometrisch en werkt dus ook in het binnenvlak; een drop op een
  kader zonder lidmaatschap (Kader, Grouping) plaatst het element nu ook
  (voorheen gebeurde er niets). **Rand: verplaatsen óf vergroten**
  (2026-10-10): de verplaatsstrook loopt van net buiten tot 13px binnen de
  rand; bij een geselecteerd kader ligt de resizer (z-index 3, ±5px) erboven,
  dus de rand vergroot en het binnenste deel verplaatst. De resizer is voor
  alle vormen beter grijpbaar: hoekpunten 9px, zijlijnen 10px klikvlak met
  een zichtbare lijn van 1px (React Flow: 5px en 1px). De verbindingshandles
  (midden van elke zijde) liggen daarboven (z-index 4), anders ving de
  verbrede zijlijn het trekken van een relatie af. Op het midden van een zijde
  trek je dus een relatie; ernaast vergroot je.
  **De gekozen shape-set is nu per diagram** (`diagram.shapeSetId`, via
  `updateDiagramStijl`); de browser-voorkeur geldt alleen nog voor diagrammen
  zonder eigen keuze. De skin-logica staat gedeeld in
  `diagramcore/model/shapeSet.js` (canvas én documenttekenaar), zodat een
  gegenereerd document de gedaante van het diagram volgt.
- **Documenten uit sjablonen** (2026-10-09): rechtsklik op een map →
  *Document maken…* → "Document: Use case-overzicht / Gegevenswoordenboek /
  Map-overzicht" → voorbeeldvenster met de diagrammen als schets-SVG,
  download als Markdown of HTML, afdrukken naar PDF. Zie `docs/DOCUMENTEN.md`.
- **Taakbalken op een rij bovenin** (2026-10-07): balken met `auto: true`
  in hun voorkeur (de standaard, en balken zonder voorkeur) worden na elke
  render op gemeten breedte links→rechts op één rij bovenin gelegd; past
  de rij niet in het canvas, dan loopt hij door op een tweede rij. Zelf
  slepen zet `auto` uit (de positie wordt dan bewaard); **Beeld →
  Taakbalken op een rij bovenin** zet alles terug. De balkbreedte wordt
  alleen nog bewaard als je zélf aan de hoekgreep trekt — de
  ResizeObserver vuurde ook bij inhoudswijzigingen (compacte stand) en
  legde dan een toevallige breedte vast. **Compacte balken**: elke knop
  30×30 (`.dc-taakbalk.is-compact .dc-taakbalk-knop`), dus Maken,
  Verbinding en Uitlijnen even hoog.
- **Use case-profiel: informeel kader** (`boundary`, zoals in puur-uml):
  gestippeld, achter de rest, zonder lidmaatschap — alles mag er visueel in
  liggen. Het systeemkader blijft de formele grens met "bevat" (actoren
  horen daar per UML buiten).
  **Een kader sleept zijn inhoud mee** (`ElementType.sleeptInhoudMee`, M3):
  bij dragstart bepaalt de canvas welke losse nodes met hun middelpunt in
  het kader liggen, die schuiven tijdens de sleep visueel mee en gaan bij
  loslaten in dezelfde store-stap mee (ook hun geneste leden) — geen
  modelrelatie, alleen het gebaar. Het kader is ook inline te hernoemen
  (klik op het label, F2); het label had `pointer-events: none`.
- **Resizen** (2026-10-07, mp4 van Mark): trekken aan de linker-/bovenrand
  verschuift de node; die positie wordt nu samen met de maat bewaard
  (`updateNodeSize(…, size, position)`, één stap) — eerder sprong de node
  na de rebuild terug naar zijn oude plek met de nieuwe maat. Ook tíjdens
  het trekken bleef de positie hangen (resizen hermeet de node → rebuild →
  store-positie), zodat de bovenrand omlaag trekken de onderrand omhoog
  haalde: de rebuild laat nu bij `resizing` (net als bij `dragging`) de
  live positie winnen. En de
  resizer gaat niet meer onder het minimum van de shape zelf
  (`ShapeResizer` leest de computed min-width/height van de shape-root):
  het blauwe resize-kader en de vorm vallen nu altijd samen; eerder kromp
  het kader terwijl de gestippelde vorm rechts/onder bleef uitsteken. Het
  kader (`boundary`) heeft `minBreedte: 140, minHoogte: 90`; de shape leest
  die via `--dc-node-min`/`--dc-node-min-h`.
- **Verbind-modus — lijnen vanaf en naar het hele vlak** (2026-10-07).
  Gemeld door Mark: vanaf een use case (ellips) greep een lijn slecht — de
  vier stippen liggen op de omsluitende rechthoek, bij een ellips raakt
  alleen links/rechts de rand. Nu draagt elke gewone node een onzichtbare
  **vlak-handle** ter grootte van de hele vorm (`source-vlak`). Met **Shift**
  ingedrukt begint een sleep vanaf élke plek op de vorm een lijn (cursor
  wordt een kruis); zolang er een lijn gesleept wordt is ook zonder Shift
  élke plek op een doelvorm losplek. De aanhechtzijde wordt dan automatisch
  gekozen (`besteZijde`); de vier stippen blijven werken voor wie een zijde
  wil kiezen. Containers (pool, lane, package, systeemkader) hebben geen
  vlak-handle: loslaten op hun vlak blijft de magic link "nieuw element
  hierbinnen". Daarnaast staat React Flow nu in `connectionMode="loose"`
  (een lijn mag op een source-stip eindigen; `handleVoorOpslag` normaliseert
  de soort) met `connectionRadius` 24 (loslaten vlak náást een stip telt).
  Let op: React Flow's Shift = kader-selectie slikt pointerdowns in; de
  handles dragen daarom de klasse `nokey`, anders start Shift+slepen vanaf
  een handle nooit een lijn.
- **Donker thema: vaste grijzen via thema-variabelen** (2026-10-10). Profielen
  kozen lijnkleuren en `DONKER`-constantes (`#334155`, `#475569`, …) voor een
  wit canvas; op donker verdwenen lijnen, actoren en startknopen bijna.
  ConnectorEdge zet die slate-tinten om met `themaLijnKleur()` naar
  `var(--dc-lijn-slate-NNN, <oude kleur>)`, en de `DONKER`-constantes in
  activity/archimate/bpmn/sequence/statemachine/usecase zijn
  `var(--dc-lijn-slate-700, #334155)`. Alleen het donkere thema definieert die
  variabelen (diagramcore.css), dus licht is ongewijzigd. Uitzondering: iconen
  óp een lichte vulling (BPMN-taaktype, subproces-plus) houden `DONKER_INKT`.
  Zoomknoppen en minimap krijgen donkere `--xy-*`-variabelen.
- **Relaties: van het diagram of uit het model** (2026-10-13). **Delete** haalt een selectie
  van het diagram, ook een lijn (verbinding): die wordt alleen op dít diagram verborgen
  (`diagram.verborgenConnectoren`), het model houdt de relatie. **Ctrl+Delete** haalt elementen
  én geselecteerde lijnen uit het model, na bevestiging. "Van diagram halen" in de inspector werkt
  nu ook voor een verbinding. De inspector van een element heeft een **relatiepaneel**: alle
  relaties van/naar het element met type, richting (→ uit, ← in), het andere uiteinde en de stand
  op dit diagram (op dit diagram / verborgen / andere kant niet op dit diagram), met *van diagram*,
  *toon* en *× uit model*; een klik op de relatie selecteert hem. Code: `RelatiesPaneel.jsx`,
  `haalConnectorVanDiagram`/`relatiesVan` in `maakDiagramActiviteit.jsx`, store-actie
  `toonConnectorOpDiagram` (in `MODEL_OPS`). Alles terug: menu Beeld → *Toon verborgen relaties*.
  **Voorkeuren per gebruiker** (Studio-instellingen → *Modelleren*, `useStudioStore`, per browser):
  *verborgen relaties komen mee terug* als je een element weer op een diagram zet (standaard aan;
  uit = zoals in Archi, de relatie blijft verborgen) — via `naTerugzetten` bij slepen uit boom/lijst
  en de +-knop; en *relatiepaneel standaard uitgeklapt* (standaard ingeklapt; in- of uitklappen in
  het paneel zelf zet de voorkeur ook).
- **Navigeren via relaties** (2026-11-07, Mark: "Locatie is onderstreept, maar ik kom in de
  relatie; en daar kom ik niet meer bij Locatie"). Een rij in het relatiepaneel heeft twee
  klikdoelen: het type/label selecteert de relatie, de naam van het andere element selecteert dát
  element (`relatiesVan` levert `anderId`). In de inspector van een verbinding zijn de uiteinden
  "A → B" knoppen (`ElementInspector` prop `onSelecteerElement`). Selecteren kan ook als het
  element niet op dit diagram staat: de inspector toont het dan toch.
- **Gerelateerde elementen toevoegen…** (2026-11-07, rechtsklik op een element; bij een selectie
  van meer elementen geldt de hele selectie als start). Een venster met wat via een verbinding,
  van elk soort, aan het element hangt en nog niet op dit diagram staat, per niveau gegroepeerd
  en aan te vinken. Een relatie is geen kandidaat maar "expandeert": je krijgt haar andere
  uiteinde, en de lijn verschijnt vanzelf. Start je op een relatie als associatieklasse-box, dan
  zijn haar uiteinden niveau 1. Keuzes: *diepte* (1 = direct verbonden, 2, 3 of alles wat
  bereikbaar is; wat al op het diagram staat telt mee voor de afstand) en *daarna auto-layout*
  (hele diagram, standaard uit). Wat via een package/map-verbinding hangt, staat standaard uit.
  Nieuwe elementen komen in de vrije ruimte rechts van de start: per niveau een kolom, van boven
  naar beneden vanaf de hoogte van de start, zonder over een bestaand element te vallen en nooit
  erboven (16-11; de eerdere ringen zetten elementen onder de werkbalken). In één undo-stap. Code:
  `diagramcore/model/gerelateerd.js` (`gerelateerdeElementen`, `vrijePosities`; tests
  `gerelateerd.test.js`), `voegGerelateerdeToe` in `maakDiagramActiviteit.jsx`; de dialoog is
  `vraagReview` met `instellingen` + `herbereken` (`naamDialog.jsx`).
- **Boomstijl naar alle kanten** (2026-11-07): "Kinderen in boomstijl" en de boomstijl van één
  lijn kennen nu ouder boven, onder, links en rechts (`BOOM_KANTEN`/`boomLijn`). **Overerving**:
  een generalisatie wijst van kind naar ouder, dus daar is het doel de ouder (Mark: "overerving
  wordt andersom geïnterpreteerd"). Welke verbindingen zo lopen, zegt de M3-functie
  `wijstNaarOuder(connectortype)` (`types/layoutStijl.js`): aard specialisatie of realisatie, of
  zonder aard de oude ids (generalisatie, subtype, implements). Dat geldt dus voor CM, UML, MIM,
  use case (ook al negeert de layoutstijl daar de generalisatie) en ArchiMate (specialisatie); de
  leesvolgorde gebruikt dezelfde functie. "Kinderen in boomstijl" op de ouder neemt die verbindingen nu mee, met de handles
  gespiegeld en `boomOuder: "doel"` in de lijndata; `zwevendeRand.boomPunten` (canvas én tekenaar)
  legt de lat dan bij het doel en houdt het pad van bron naar doel, zodat de pijl op de ouder blijft.
- **Elementen uit een andere taal** (2026-11-07, Mark; stap 1 van het koppeldiagram, plan
  *2026-10-12 Koppeldiagram* §9a): sleep een element uit de projectboom van een andere taal op
  een diagram, en het staat er, getekend in de notatie van zijn eigen taal en met de taal als
  klein label linksboven. Het element blijft in zijn eigen taal; het diagram heeft alleen een
  verwijzing: een node met de samengestelde id `<profielId>::<elementId>` (bv.
  `archimate05::ea`). Het project blijft één JSON; de bestaande store-acties (verplaatsen, maat,
  Delete = van het diagram halen) werken ongewijzigd. Relaties van die taal tussen elementen die
  er staan, verschijnen vanzelf. Selecteren toont het element in de inspector van zijn eigen taal
  (`LosElementInspector`), dus daar bewerk je het; hernoemen op het canvas (F2) schrijft ook naar
  die taal; dubbelklik zoekt het op in de boom. In die inspector staat dan "Staat als verwijzing
  op een diagram van …", is **Verwijder uit model uitgegrijsd** (met de reden als tooltip; prop
  `verwijderUitModelUit` van `ElementInspector`) en haalt **Van diagram halen** de verwijzing van
  het diagram waar je naar kijkt, niet van een diagram van de eigen taal. De canvas-activiteit
  zet daarvoor de context in `studio/vreemdeSelectie.js`; die geldt alleen binnen de
  `LosElementInspector` (`LosGetoondContext`), dus op een diagram van de eigen taal is hetzelfde
  element gewoon een eigen element. Nog niet: "ook andere talen" bij *Gerelateerde elementen toevoegen*, de render-API/tekenaar (slaat de
  verwijzing over, zoals elke node zonder element). **Gebruik** telt de verwijzingen mee:
  *Toon gebruik ▸* in de projectboom en *Gebruikt op* in de inspector tonen ook de diagrammen
  van andere talen (met de taal erachter; kiezen opent dat diagram en selecteert de verwijzing),
  en een element dat alleen als verwijzing ergens staat krijgt geen ◌ (`gebruikInProject` in
  `model/gebruik.js`, `studio/gebruikInProject.js`). Code:
  `diagramcore/model/vreemd.js` (`metVreemdeElementen`: kopieën met samengestelde id en
  elementType, typen zonder verbindingsregels, weergave-hooks op het origineel; tests
  `vreemd.test.js`), in `maakDiagramActiviteit.jsx` de bron per taal (`vreemdeBron`), het
  abonnement op de stores van die talen en de drop; e2e `54-studio-vreemde-elementen.spec.js`.
- **Koppelingen als lijnen** (2026-11-07, Mark; stap 2 van het koppeldiagram): een koppeling
  (kruisverband uit *Koppelingen*, de matrix) waarvan beide uiteinden op een diagram staan, staat
  daar als violette **dependency** (gestippeld, open pijl, de soort als «stereotype»; Mark: "zoals
  EA, dan zie je de richting en ligt er geen associatie"); alleen «realiseert» is een realisatie
  (holle driehoek). Matrix en diagram zijn twee weergaven van dezelfde koppelingen-store.
  **Soorten**: komt voort uit, heeft te maken met, genereert, realiseert, en (EA) traceert naar,
  verfijnt, is afgeleid van, voldoet aan; plus een **vrije soort** via *Andere soort…* (matrix,
  lijn trekken) of door te typen in de inspector. Een vrije soort komt daarna in de
  **soortenlijst van het project** en dus in alle keuzelijsten (matrix, grafische weergave,
  canvas, inspector). Die lijst is te bewerken in de zijbalk van *Koppelingen* (Mark: "dan moet
  je die lijst wel ergens kunnen bewerken"): toevoegen, hernoemen (de koppelingen gaan mee; naar
  een bestaande naam = samenvoegen), stijl wisselen met een klik op het symbool
  (dependency/realisatie), default-richting in de matrix (→/←), omhoog, verwijderen (uitgegrijsd
  zolang een koppeling hem gebruikt) en *standaardlijst herstellen*. Opslag: `koppelsoorten` in
  de project-JSON naast `kruisverbanden` (ontbreekt = standaardlijst); de projectsync stuurt bij
  elke wijziging de hele lijst (`kruis/zetSoorten`, vóór de `patchLinks`); de sidecar-import
  speelt die operatie ook na. Logica in `studio/activities/koppelsoorten.js` (+ test); in de
  store `useKruisStore.soorten` met `voegSoortToe`, `hernoemSoort`, `wijzigSoort`,
  `verwijderSoort`, `schuifSoort`, `standaardSoorten`, `zetSoorten`. De matrix toont bij elke rij en
  kolom het elementtype, zodat twee elementen met dezelfde naam te onderscheiden zijn. **Een lijn
  trekken** tussen een element van taal A en een van taal B biedt de koppelsoorten aan
  (en verder niets: de eigen relatietypen gelden alleen binnen de taal); de keuze komt via
  `legLink` in de matrix, niet als element in de taal van het diagram. Binnen één taal biedt het
  canvas geen koppeling aan. **Selecteren** toont een eigen inspector: van → naar met hun
  taal, de soort (wijzigbaar), *Richting omdraaien*, *Van diagram halen* (verbergt de lijn op dit
  diagram, `diagram.verborgenConnectoren`) en *Verwijder koppeling* (ook uit de matrix).
  **Delete** verbergt, **Ctrl+Delete** verwijdert (met bevestiging). Delete op een relatie van een
  andere taal verbergt die nu ook op dit diagram (deed eerst niets). Code:
  `diagramcore/model/koppellijnen.js` (`metKoppelingen`, `koppelTypen` met `hooks.magVerbinden`
  "verschillende talen", `refVanCanvasId`; tests `koppellijnen.test.js`), in
  `maakDiagramActiviteit.jsx` `verbind` (koppeltype → `useKruisStore.legLink`),
  `haalConnectorVanDiagram`, Ctrl+Delete en `KoppelingInspector`. Nog niet: koppelingen tussen
  **velden** (stap 3), koppelingen in het relatiepaneel van een element, de render-API.
- **Delete is één undo-stap** (2026-11-07, Mark: "A van het diagram halen, Ctrl+Z gaf eerst
  alleen A terug en pas daarna de associatie"). Het canvas gebruikt React Flow's `onDelete` (één
  melding voor nodes en lijnen) in plaats van `onNodesDelete` + `onEdgesDelete`. Lijnen die
  alleen meegaan omdat hun uiteinde van het diagram gaat, worden niet meer apart verborgen (ze
  verdwijnen vanzelf en komen met hun uiteinde terug); losse geselecteerde lijnen gaan als tweede
  argument mee in `onVerwijder(ids, losseConnectorIds)`. De activiteit doet alles binnen
  `inEenUndoStap(useStore, fn)` (`createDiagramStore.js`): historie op pauze, daarna precies één
  stap. e2e `55-studio-undo-van-diagram.spec.js`.
- **Leesrichtingspijl langs de lijn** (2026-11-07, Mark: "horizontaal goed, verticaal draait
  niet, diagonaal ook niet"). Een profiel zet de leesrichting als teken vóór de naam in een label
  (canoniek-uml `edgeLabels`: `▶ naamLabelHeen`, `◀ naamLabelTerug`). Beide tekenaars halen dat
  teken eraf en tekenen een gevulde driehoek die langs de lijn wijst, zoals EA: heen = van bron
  naar doel, terug = andersom; bij een hoekige lijn zonder knikken op de dominante as (stappen
  van 90°), anders langs de rechte lijn bron → doel. De tekst blijft horizontaal. Code:
  `diagramcore/canvas/leesrichting.js` (`splitsLeesrichting`, `leesrichtingHoek`,
  `driehoekPunten`; test), gebruikt in `ConnectorEdge.jsx` (inline-SVG, `.dc-leesrichting`
  met `data-hoek`) en `tekenaar/lijnen.js` (polygon in de labelchip). e2e
  `56-studio-leesrichting.spec.js`.
- **Deselecteren**: klik op het lege vlak, of **Escape** (2026-09-18).
  Escape is nodig binnen een container zonder `achtergrond` (lane, package,
  stage): daar is geen leeg vlak — elke klik selecteert de container. In
  achtergrondkaders gaat een klik wél door (zie hierboven).
  **Geen groepskader meer** na een selectie-rechthoek (Shift+slepen) of
  Ctrl+A (2026-10-09): React Flow tekende een blauw kader om de hele
  selectie, en dat ving elke klik erbinnen, ook op de lege plekken tussen de
  elementen. DiagramCanvas zet `nodesSelectionActive` daarom meteen terug
  (store-abonnement; `onSelectionEnd` komt te vroeg). De nodes blijven
  geselecteerd, slepen aan één ervan verplaatst ze allemaal, en een klik op
  leeg deselecteert.
  **Klik met een paar pixels beweging** (2026-10-09): een echte muis beweegt
  vaak tussen indrukken en loslaten. d3-zoom (React Flow's pan) maakte daar
  een pan van en slikte het click-event in; het pan-einde schreef de viewport
  naar de store, en de daaropvolgende rebuild selecteerde de node uit de nog
  oude `selectieId`-prop opnieuw (vangregel "niets geselecteerd → selecteer
  selectieId"). Nu: (1) DiagramCanvas deselecteert zelf op `pointerup` als de
  klik op `.react-flow__pane` begon en minder dan 8px bewoog;
  (2) `paneClickDistance={6}`; (3) de vangregel is vervangen door een
  *wachtende selectie* (`wachtendeSelectieRef`), alleen voor een element dat
  programmatisch geselecteerd werd vóór zijn node bestond (net geplaatst).
  Playwright-kliks bewegen niet; test deselecteren daarom ook met
  `mouse.down` → `move(+3px)` → `up`. Ook een kader-selectie
  (Shift+slepen) ging met Escape niet weg. Escape wordt genegeerd tijdens
  typen en zolang een contextmenu open is (dat sluit eerst zichzelf).
  Verder is er een **Kader**-element (boundary, §8.6b): gestippeld resizebaar
  kader dat achter de andere elementen rendert.
- Taakbalken zijn **resizebaar** (hoekgreep: breed & plat of smal & hoog,
  persistent) en blijven bij het slepen binnen het canvas; het
  Taakbalken-menu toont ✓ voor zichtbare balken. De CEL-editor kent de
  **familie-context**: velden van de eigen en gerelateerde GE's
  (`Naam.roepnaam`) met autocomplete.
- **Rechtsklik** op canvas, nodes én edges opent een contextmenu (uitlijnen
  — grijs bij <2 geselecteerd —, auto-layout, normaliseer relaties, snap).
  **Normaliseren = kortste weg**: expliciete handles en de anker-positie
  worden gewist, waarna de materialisatie automatisch de beste zijden en
  het middelpunt kiest. Te bereiken via menu, contextmenu, de ↔-knop in de
  Uitlijnen-balk, of dubbelklik op een connector-edge (alleen die ene).
  Nieuwe elementen landen in het zichtbare viewport-midden.
  **Overgeërfde velden** verschijnen in het kind (generalisatie-keten,
  ↑-kopregel, cursief) — weergave-compartiment via de profiel-hook, geen
  modeldata.
- Nog niet (bekend): rebuild vanuit 0.5, clipboard,
  validatie-hook, domein-overlay, eigen tokensets per StyleType-id
  (plan §8.5b — het register bestaat; zolang "uml-klassiek" de enige is,
  ís de default die set), overerving in de gespiegelde weergave
  (generalisaties uit het oude model zijn daar nog presentatie-edges),
  YAML-export en oneOf/anyOf in het OAS-profiel.
  Het incidentele **transient lege canvas** is vermoedelijk opgelost
  (2026-07-04): node-rebuilds reconciliëren nu per id zodat React Flow de
  nodes niet her-initialiseert (fout #015) — graag melden als het nog
  optreedt. Na de fase 4-update een bestaande sandbox eerst verversen via
  "Herlaad uit UML-model" — anders missen de `bron`-bijlagen die de export
  verliesvrij maken.

**Marks (2026-11-18).** Marks (MDA: aanwijzingen op een modelelement voor een transformatie) staan
los van het model in het werkbestand, als `marks: {lagen, contexten, marks}` naast
`kruisverbanden`; alleen aanwezig als er iets is. Kern: `web/vite/src/marks/` (puur: lagen met
labels, contexten, `effectieveMarks`, `marksBijlage`, marksoorten per transformatie). Store:
`studio/marksStore.js`, gekoppeld als store `marks`; de netto wijziging is één operatie
`marks/patchMarks` (`{lagen?, contexten?, marks?}` elk `{zet, wis}` op id). De sidecar speelt hem
na (`sidecarImport.speelOpsNa`); vergelijken en samenvoegen van een branch nemen de drie
onderdelen mee (`marklaag`, `markcontext`, `mark`). `actieveContext` is van de gebruiker en zit
niet in het werkbestand. Scherm: de sectie *Marks* in Eigenschappen (`studio/MarksPaneel.jsx`,
regels `marks/marksPaneel.js`), het lagenbeheer daarin, en het teken ◆ op het canvas (afgeleid
gegeven `data._marks` in het canvasmodel, zoals `vreemd`; `ElementNode` stuurt bij een klik
`omnium:marks-toon`), het kaartje `studio/MarksPopup.jsx`, en eigen marksoorten van het project
(`marks.soorten`, naamruimte `project.`). Plan en stand:
`docs/plans/2026-11-18 Marks — markeringen op het model (plan).md`.

### OpenAPI → canoniek model (transformatie)

Naast het `oas31`-profiel (dat een OAS als *eigen notatie* toont) is er een
transformatie die de schemas van een OAS omzet naar het **canonieke model**, in
de map van de modelleeromgeving: *Transformeren → importeren →* **"OpenAPI
(components.schemas) → canoniek model"**. Route:

```
OAS (JSON/YAML) ──oasNaarV3──▶ V3 ──importeerV3──▶ core-model ──▶ profiel diagram05
```

Modules: `diagramprofielen/canoniek-uml/oasNaarV3.js` (puur, geen stores) en
`oasCanoniekImport.js` (de descriptor, stores geïnjecteerd zoals bij de
ArchiMate-import); de wiring staat in
`studio/activities/oasCanoniekTransformatie.js`.

De heuristiek in het kort — een object-schema wordt een **entiteit** als het een
`id`-achtige property heeft, nergens ge-`$ref`d wordt (top-level) of door meerdere
schemas gedeeld wordt; anders een **gegevenselement** van zijn enige verwijzer.
Scalars van een entiteit belanden in één GE `<Entiteit>Gegevens`; `$ref` naar een
entiteit wordt een relatie; arrays worden meervoudigheid; `required` stuurt de
optionaliteit (en de `*`-prefix op het goType); property-enums en top-level enums
worden V3Enums; primitieve top-level schemas worden gegevenstypen.

Generatoren **verpakken** verwijzingen graag; die worden afgepeld, anders
verdwijnen echte relaties als tekstveld:

| Patroon (drf-spectacular e.d.) | Betekenis | Wordt |
|---|---|---|
| `allOf: [$ref X]` + `description` | een $ref mét extra sleutels | verwijzing naar X |
| `oneOf: [$ref Enum, $ref BlankEnum]` | "deze enum, of leeg" | veld met die enum, optioneel |
| enum-schema met alleen `''` | "mag leeg zijn" | géén enumeratie |
| `oneOf` met meerdere echte varianten | een keuze | de eerste, mét diagnostic |

Uitgangspunt is **eerlijk tonen wat er in het document staat**, niet mooi
normaliseren: `allOf` op schema-niveau wordt platgeslagen, technische velden
(`id`, `rel_id`, `versie`, `*_id`) vallen standaard weg (optie om ze te houden),
en alles wat niet past komt als diagnostic terug in plaats van stil te
verdwijnen. Opschonen doe je daarna met de hand. Elke import krijgt een eigen
id-prefix, zodat hetzelfde document twee keer importeren niet botst.

Gedraaid op twee echte documenten. **OpenOrganisatie** (`Registers/open-organisatie/src/`,
niet in deze repo): *Organisatie API* — 27 schemas → 25 entiteiten, 33
gegevenselementen, 28 relaties, 1 enum; *Identiteit API* — 4 schemas → 3
entiteiten. En de eigen `docs/OAS/np-loc.yaml` — 19 entiteiten. Wat je in beide
ziet: de REST-schil komt gewoon mee. `Paginated…List`, `Patched…` en `Nested…`
worden entiteiten, want zo staan ze in het document. Dat is opzet — de import
verzint niets — maar het betekent wel dat er ná de import handwerk zit.

Buiten scope: `paths`/operations, security en de terugweg naar OAS (die heeft het
`oas31`-profiel al voor zijn eigen notatie).

### Mermaid flowchart → use case-model (transformatie)

*Transformeren → importeren →* **"Mermaid flowchart → use case-model"** leest een
Mermaid flowchart (bestand of geplakte tekst) als use case-model in het
`usecase05`-profiel: cirkels worden actoren, stadions use cases, subgraphs
(geneste) systeemkaders, en een notitie aan een element wordt de toelichting van
dat element.

Dit is de eerste transformatie in de vorm **lezer → regelset → toepasser**: de
afbeelding zelf staat als leesbare `als … maak …`-regels in
`diagramprofielen/usecase/mermaidRegels.js`, niet in code. De terugweg bestaat
ook: *Transformeren → exporteren →* **"Use case-model → Mermaid flowchart"**
schrijft de diagrammen van een map als `.mmd` (één flowchart per diagram), en
leest via de import weer terug als hetzelfde model (roundtrip getest). De vorm, de
stand van alle transformaties en de regeltabel staan in
[TRANSFORMATIES.md](TRANSFORMATIES.md).


## Diepe link naar een modelonderdeel (2026-12-15)

Een andere toepassing (bv. de inrichtingssite van de dienstenmodule) linkt rechtstreeks naar een
onderdeel van een model:

```
https://<instantie>/viz/react/studio?project=<project-id>&diagram=<diagram-id>&element=<element-id>&map=<map-id>
```

De Studio staat onder `/viz/react/studio` (op app én op Fundament); `/studio` zonder dat voorvoegsel geeft 404.

| Parameter | Betekenis |
|---|---|
| `project` | Het project op de server. Staat er in deze tab een ander project open, dan haalt de Studio dit op (zoals *Van server ophalen…*); eigen wijzigingen gaan eerst naar de server, en lukt dat niet, dan vraagt de Studio het (ze blijven in de browser bij dat project). |
| `diagram` | Het diagram-id, of `<profielId>::<diagramId>` (de sleutel uit de projectboom). Zonder profiel zoekt de Studio in alle talen. |
| `element` | Het element-id of de uuid van het element (`data.uuid`, projectformaat 4). Zonder `diagram` opent het eerste diagram (op naam) waarop het element staat. Het element wordt geselecteerd en, als het buiten beeld valt, in beeld geschoven. |
| `map` | Het map-id. De map en zijn oudermappen gaan open; zonder diagram of element wordt de map ook geselecteerd. |

Alle parameters zijn optioneel; gebruik ids, geen namen (een naam verandert, een id niet). Wat niet
in het project staat, meldt de Studio in een melding.

Werking (`studio/diepeLink.js`): `App.jsx` bewaart de link bij het laden van `/studio` in
sessionStorage, zodat hij het inlogscherm overleeft. Is er een link, dan schakelt de Studio naar
Modelleren; daar volgt `volgDiepeLink` (`modellerenActivity.jsx`) hem één keer en haalt hem uit de
URL, zodat herladen het project niet opnieuw ophaalt. Het canvas krijgt het element via een
"wachtende focus" (`zetWachtendeFocus`/`neemWachtendeFocus`) zodra het diagram open en getekend is.
E2E: `tests/e2e/111-studio-diepe-link.spec.js`.

## Diagram exporteren als afbeelding

> Toegevoegd: 2026-07-14. Geldt voor elk diagramcore-canvas (Modelleren én de
> losse 0.5-activiteiten).

**Rechtsklik op de canvas → sectie Exporteren** biedt drie acties:

- **Kopieer als afbeelding** — PNG naar het **klembord** (voor plakken in een
  chat of Word/document; PNG is het formaat dat overal betrouwbaar plakt).
- **Download PNG** en **Download SVG** — naar je downloads. SVG is vector,
  ideaal voor markdown of verdere bewerking.

Er wordt de **selectie** geëxporteerd als er iets geselecteerd is, anders het
**hele diagram**. Het beeld wordt strak om de inhoud bijgesneden (met marge),
met de canvas-achtergrond zodat lichte tekst op het donkere thema leesbaar
blijft; connectie-handles en canvas-chrome (minimap, controls, raster) vallen
weg — net als de blauwe resize-lijntjes van een geselecteerde node.

Bij een **selectie**-export tekent de plaat alléén de geselecteerde nodes, de
lijnen waarvan beide uiteinden in de selectie zitten en hun labels. Buren die
toevallig in het kader vallen liften dus niet half-afgesneden mee.

### Voorkeuren — Studio-instellingen → Diagram-export

- **Achtergrond**: *Canvas (thema)* · *Wit* · *Transparant*. Let op:
  transparant + donker thema geeft lichte tekst — kies dan Wit of Canvas.
- **Schaal (PNG)**: 1–4× (hoger = scherper/groter, bv. voor print). SVG negeert
  de schaal (vector).
- **Marge**: pixels rondom de inhoud.

Zo stel je het één keer in; het contextmenu blijft de drie schone acties.

### Implementatie

- `diagramcore/export/exporteerCanvas.js` — `exporteerViewport(...)` op basis
  van **html-to-image** (`toPng`/`toSvg`): de viewport wordt op zoom 1 met een
  vaste marge verschoven, een `filter` laat de chrome weg.
- `diagramcore/export/tekenBounds.js` — het **kader**, gemeten aan de DOM
  (unie van de client-rects van alles wat mee-exporteert, gedeeld door de
  zoomfactor). Dit verving `getNodesBounds` (2026-08-18), dat alleen de
  node-boxen uit het model kent en daardoor stelselmatig te krap was: de
  graaf-bol (`shape: "bol"`) tekent zijn satelliet-velden ~56 px búiten de
  kern-cirkel, `naamLabel: "buiten"` hangt de naam ónder de node, edges lopen
  met bocht of knik buiten de rechthoek van hun eindpunten, edge-labels staan
  daar weer naast, en rand-elementen (poorten, sentries, boundary-events)
  hebben een positie relatief aan hun gastheer die `getNodesBounds` als
  absoluut leest. Al die tekening viel buiten het kader en werd afgesneden.
  `getNodesBounds` is nog wel de terugval als er niets te meten valt.
  Een `<svg>` met `overflow: visible` telt niet als eigen vlak mee maar alleen
  zijn inhoud: de bol hangt zijn satellieten in een vierkant van 204x204,
  terwijl de bolletjes op een cirkelbaan staan en de hoeken leeg laten — anders
  krijgt zo'n plaat een onnodig royale rand.
- `diagramcore/export/exportFilter.js` — één predicaat voor zowel de
  serialisatie als de kadermeting (chrome eruit, en bij een selectie-export
  alles buiten de selectie). Meet je een ander kader dan je tekent, dan valt er
  per definitie iets buiten beeld.
  **SVG-valkuil:** html-to-image kloont een `<svg>` in één keer diep en loopt
  de inhoud daarna níet meer langs het `filter` (`clone-node.js`,
  `cloneChildren`). React Flow zet elke edge in een eigen `<svg>`-wikkel, dus
  een `<g class="react-flow__edge">` uitfilteren heeft géén effect — de
  beslissing moet op de wikkel vallen. Vandaar `edgeIdVan()`, dat vanaf de
  wikkel naar de `<g>` erbinnen kijkt.
- **Kader-selectie en lijnen** (2026-08-18): React Flow selecteert bij
  Shift+slepen élke lijn die aan een geselecteerde node hangt — ook lijnen naar
  elementen búiten het kader. `DiagramCanvas` laat die select-changes vallen
  (`onEdgesChange` zolang `userSelectionActive`, plus een naveeg op
  `onSelectionEnd`): een lijn hoort pas bij de selectie als beide uiteinden
  erin zitten. Dat scheelt niet alleen in de export — verwijderen sloopte
  anders stilletjes een verbinding met een element dat je niet had
  geselecteerd.
- `DiagramCanvas` stelt `layoutApi.exporteerAfbeelding({ formaat,
  alleenSelectie, doel, achtergrondModus, schaal, marge })` beschikbaar
  (imperatief); het canvas-contextmenu (`maakDiagramActiviteit`) roept dit aan
  en leest de voorkeuren uit `studio/exportInstellingen.js`
  (UI: `studio/ExportInstellingen.jsx`).

## DMN-activiteit: DRD + Tabel met dmn-js

> Toegevoegd: 2026-06-18. dmn-js v17.8.1 integratie.

De DMN-activiteit (`dmnActivity.jsx`) combineert nu twee views in tabs:

- **DRD-tab**: de volledige dmn-js Modeler voor Decision Requirements Diagrams
- **Tabel-tab**: de bestaande DmnTableEditor voor beslistabellen met FieldRef-binding

### Architectuur

```
src/dmn/
  DmnModeler.jsx          ← React-wrapper voor dmn-js Modeler (forwardRef)
  DmnTreeBrowser.jsx      ← Tree-view van DRD-elementen + diagrammen
  DmnTableEditor.jsx      ← Bestaande beslistabel-editor (ongewijzigd)
  starterDmn.js           ← Voorbeeld DMN 1.3 XML met DRD
  dmnModel.js             ← Helpers voor tabel-model (ongewijzigd)
  index.js                ← Module-exports
```

### DmnModeler component

De `DmnModeler` is een React-wrapper die dmn-js integreert via `forwardRef`:

- **Import**: laadt DMN XML via `importXML(xml)`
- **Export**: haalt XML op via `exportXML()`
- **View-management**: `getViews()`, `openView(viewId)`, `getActiveView()`
- **Events**: luistert naar `views.changed` en roept `onViewChange` callback
- **CSS**: importeert alle dmn-js assets (diagram-js, dmn-font, dmn-js-shared)

De component gebruikt `useImperativeHandle` om een imperative API bloot te geven, vergelijkbaar met het BPMN-patroon.

### DmnTreeBrowser component

De sidebar toont een tree-browser (react-arborist) met twee secties:

1. **Diagrammen** (40% hoogte): DRD-views uit de Modeler
   - Klik op een view opent die view in de Modeler
   - Iconen: 📐 voor DRD, 📊 voor Decision Table, 📝 voor Literal Expression
2. **Canoniek model** (60% hoogte): ModelPicker voor veld-binding

De tree wordt dynamisch opgebouwd vanuit `dmnViews` (uit de Modeler) en groepeert views per type.

### Tab-systeem

De main-area heeft twee tabs:

- **DRD**: toont de dmn-js Modeler met volledige editing-capaciteiten
- **Tabel**: toont de DmnTableEditor met FieldRef-binding

Tab-state wordt gedeeld via de lokale React-context (`Ctx`).

### Menu-integratie

Het "Tabel"-menu exporteert context-afhankelijk:

- **DRD-tab actief**: exporteert DMN XML (`diagram.dmn`)
- **Tabel-tab actief**: exporteert tabel als JSON

### Starter DMN

`starterDmn.js` bevat een voorbeeld DMN 1.3 document met:

- 2 input data: `Leeftijd`, `Inkomen`
- 2 decisions: `Bepaal categorie` (4 regels), `Bepaal korting` (4 regels, chained)
- Volledige DMNDI layout met shapes en edges

### Volgende stappen

- Input/output variabelen mappen op metamodel-velden (FieldRef-binding voor DRD)
- DMN-evaluatie integratie met process engine
- Cross-referentie tussen DRD en tabel (decision → table mapping)

## Demo-project: Omnium demo — gemeente Waterstede (2026-11-16)

Voor nieuwe gebruikers staat op app het project **Omnium demo — gemeente Waterstede** (verzonnen
gemeente, casus evenementenvergunning): 28 diagrammen in alle 26 talen, 42 kruisverbanden,
doorklikken tussen talen en een simulatie die werkt op het BPMN- en DMN-model van het project zelf.
Ophalen: *Project → Van server ophalen…*. De server is de bron; het werkbestand, de plannen waarmee
het gebouwd is, de drie simulatiescenario's en de test staan in `docs/demo-project/` (zie de
`README.md` daar).

## Activiteit Simulatie: BPMN en DMN doorlopen met cm-objecten (2026-11-13)

De activiteit **Simulatie** (groep Modelleren) doorloopt een BPMN-proces met zijn beslistabellen, stap voor
stap, met een startobject uit het canonieke model. Het is een denk- en demonstratiehulp, geen process engine;
uitvoeren blijft bij Operaton.

Een eigen activiteit en geen paneel onder een diagram: een run is één afhandeling over meerdere processen en
hoort bij geen enkel diagram (de eerste versie, een onder-dock van de BPMN-activiteit, is om die reden dezelfde
dag vervangen).

- **Links, scenario en bronnen**: bij welk proces de run start, het scenario (startobject, antwoorden,
  vulwijze) en waar de run op draait: het BPMN-model van het project, de beslistabellen uit de DMN-profielen
  op de motor, en een e-dienstmodel uit een bestand. Het GPK-voorbeeld is te laden.
- **Midden**: de bediening, het open gat met een formulier naar de verwachte velden, het procesdiagram met het
  token, en het log (een klik op een regel spoelt terug). **Stap** zet één stap, **Afspelen** stapt in een
  gekozen tempo door tot een gat of het einde (pauzeerbaar; de klok leeft in `simulatieRun.js`, dus wisselen
  van activiteit laat hem doorlopen; wisselen naar het subject *Schakeling* pauzeert hem, 13-12), **Doorlopen**
  gaat in één keer. Het beeld volgt het token naar een ander
  proces; een melding boven het diagram zegt waar het naartoe ging (en via welk bericht). Na afloop blijft het
  proces van de laatste stap in beeld.
- **Tekens over het diagram** (13-12): de rand om een taak, de bollen en de versies van een data-object zijn
  SVG-elementen met de klasse `sim-teken` in de tekening van `tekenDiagram`. De hulpjes (`maakTeken`, `groepVan`,
  `omvangVan`, `wisTekens`) staan in `studio/activities/simulatieTekens.js`, gedeeld met de simulatie van een
  schakeling. `omvangVan` telt de transform van een kind mee (een event of gateway is geschaald; een onderdeel
  kan gedraaid zijn).
- **Scenario's** hebben een `naam` en een `beschrijving`; de keuzelijst toont de naam, onder de lijst staat de
  beschrijving van het scenario in de tekst.
- **Ingebakken scenario's:** de vijf **GPK**-scenario's; ze brengen de beslistabel en het e-dienstmodel van het
  GPK-voorbeeld mee (`VOORBEELDEN` in `simulatieRun.js`). De Waterstede-scenario's (buurtfeest, jaarmarkt,
  festival) stonden hier op 16-11 ook; ze staan nu als model in het demo-project *Omnium demo — gemeente
  Waterstede* (map "9 Simulatie") en verschijnen daar onder *Uit het project*.
- **Feiten uit een register** (18-12). Een servicetaak met de actie *registergegevens ophalen* vraagt de
  waarden die de beslistabellen uit dat register lezen en zet ze als procesvariabele. Laat je een waarde leeg,
  dan gaf het register geen antwoord: de beslissing erna is dan niet uit te rekenen en vraagt haar uitkomst.
  Een waarde met dezelfde naam in het object telt niet mee (TRANSFORMATIES §11.12, herkomst).
- **Bewaarbeleid van simulaties** (13-12, plan *Simulaties bewaren in het register* stap 1a). Op het
  project via *Project → Bewaarbeleid van simulaties…* (`studio/simulatieBewaarbeleid.js`):
  `project.simulatie = {bewaarbeleid: "laatste" | "ouderdan", bewaarAantal}`; ontbreekt = alles. In de
  Studio staat het bij de structuur (`useModellerenStore.simulatie`), zodat het met de projectsync
  meegaat (`patchStructuur` met `zetSimulatie`) en een snapshot van een andere tab het niet terugzet.
  Een scenario (profiel simulatie) met `data.bewaarbeleid` gaat voor, ook bij "alles"; leeg volgt het
  project. De opruimtaak van BACKEND zoekt het scenario op element-id of `data.uuid`.
  `bewaarAantal` is sinds 14-12 een getal: de inspector heeft een editor voor datatype `integer`
  (`diagramcore/inspector/geheelGetal.js`). Een ouder werkbestand kan nog tekst hebben ("5"); de
  opruimtaak leest beide, en een ontbrekend of onleesbaar aantal betekent daar "alles".
- **Een toestandsdiagram uitvoeren** (16-12, `simulatie/toestandsmachine.js`; nog zonder scherm). Los van BPMN:
  `leesToestandsmachine(model, diagram)`, `begin(machine, {signalen})` en `stap(machine, toestand,
  {gebeurtenis, signalen})` geven de nieuwe toestand en de acties. Op een transitie:
  - *trigger*: de naam van een gebeurtenis, of `when(<CEL>)`: gaat af op het moment dat de uitdrukking waar wordt
    (opgaande flank `when(clk)`, neergaande `when(!clk)`);
  - *guard*: CEL over signalen en variabelen, of `else`;
  - *effect*: `naam = <CEL>`, `n++`, `n--` of een vrije actie, gescheiden door `;`. `n = n + 1` telt sinds 19-12 ook,
    want `+` telt op bij twee getallen; sinds 23-12 ook in de live motor (digitale chips), met hele getallen.

  Samengestelde toestanden, keuze, junction, historie, entry- en exit-point en interne transities werken volgens
  UML; een submachine telt als gewone toestand en `after(…)` gaat niet af (beide met een melding). Aanleiding:
  digitale onderdelen in de schakelingsimulatie (vraag Mark via M2-ELECTRONICA, 13-12). De test legt de teller
  4017 als toestandsdiagram monster voor monster naast de live motor.
- **Van toestandsdiagram naar code voor de live motor** (16-12, `simulatie/toestandsmachineNaarJs.js`; stap 2 van
  vier, besluit Mark 16-12). `vertaalNaarJs(machine, {lees, uit})` geeft `{lees, uit, lengte, js, meldingen}`: `js` is
  een object met `begin(s, inp, uit)` en `stap(s, inp, uit)`, dat in de kern past (vorm afgesproken met
  CC-SPICE). De hele toestand zit in `s`; er is geen allocatie en er komt geen tekst uit het model in de code. De
  pinnen heten in het diagram zoals in het subcircuit (`clk`, `q0`). De motor levert 0 en 1: drempels en
  schmitt-trigger horen bij de elektrische kant.
  - *Geweigerd* (`NietTeVertalen`), omdat het in de audiolus een fout zou geven: een trigger zonder `when(…)`, een
    keuze of begin zonder uitgang die altijd geldt, transities zonder trigger in een kring, andere waarden dan
    getal en waar/onwaar, en `+` met iets anders dan hele getallen (een som met breuken rondt de CEL af via tekst,
    en dat is allocatie).
  - *Toets*: 600 willekeurige diagrammen lopen stap voor stap naast de uitvoerder. In de live motor (optie `chips`
    van `leidAf`, zie `toestandsmodel/digitaal.js`) geeft de 4017 uit het diagram op elk monster bit voor bit
    dezelfde uitgangen als de ingebouwde: 15 V, 1× en 4×, reset, CKEN, trage flanken en een klok die hoog begint.
  - *Gemeten* (Node, 4017): 5 ns per monster vertaald, 440 ns met de uitvoerder; een monster op 48 kHz duurt 21 µs.
  - *In de Studio* (16-12, stap 3 en 4): wijst de onderdeeldefinitie van een chip naar een toestandsdiagram, in
    het project of in een gebruikte bibliotheek, dan rekent de live motor daaruit, ook bij het ijken
    (`studio/activities/simulatieChips.js`, één keer per run). Lukt dat niet, dan staat de reden in de zijbalk
    onder *Digitale chips* en rekent de chip uit zijn gedragsmodel. Zonder diagram verandert er niets. ngspice
    gebruikt altijd het gedragsmodel: dat is het contract. De 4017 en de 4013 zijn zo getoetst.
  - *Nog niet*: een bewaarde run noemt niet welke chips uit een diagram rekenden.
- **Scenario's in het project: het profiel Simulatiemodel** (16-11, ontwerp §12). Een simulatie is een model
  (M1) in de modeltaal `simulatie` (M2, `diagramprofielen/simulatie/`, in het project profiel
  `simulatiemodel05`). Het staat in het project, gaat mee in bewaren en synchroniseren, en is te tekenen.
  - **Elementtypen:** *Simulatie* heeft *Simulatiesubjecten* (elk wijst naar een dynamisch modelonderdeel: nu
    een BPMN-diagram, later een activity- of sequencediagram of een use case-realisatie) en *Scenario's*. Een
    scenario *start met* een *Instantie* (de startgegevens), en heeft *Stubs* (het antwoord bij een gat; het
    volgnummer zegt bij welk bezoek van de taak) en een *Verwachting* (waar de run moet uitkomen).
  - **Instantie:** de gegevens van één instantie van een type uit het model, als json (M0, beschreven in een
    M1-model). Het elementtype heeft de M3-aard `instantie`; *instantie van* wijst naar een element met de
    aard `gegevens`. Het object uit het object-profiel heeft dezelfde aard (profiel Object 1.1.0). De aard
    staat op het elementtype, niet op het profiel, en is één waarde (`AARD_ELEMENT` in `layoutStijl.js`).
  - **Bewaarbeleid** (13-12, profiel 1.1.0; plan "Simulaties bewaren in het register", stap 1a): hoeveel runs
    van een scenario het register bewaart. `bewaarbeleid` is `alles`, `laatste` of `ouderdan`, met
    `bewaarAantal` als aantal runs (laatste) of aantal dagen (ouder dan). Een waarde op het scenario gaat voor
    het project, ook `alles`; leeg volgt `werkbestand.project.simulatie`, en zonder projectinstelling geldt
    `alles`. De opruimtaak van de backend vindt het scenario op element-id of `data.uuid`.
  - **Bewaar in het project** (onder het scenario): zet het scenario uit het tekstvak in het model. Een
    scenario met dezelfde naam wordt bijgewerkt; de instantie, de verwachting en de stubs blijven dezelfde
    elementen, zodat hun plek op het diagram blijft. De eerste keer ontstaat de simulatie, met de processen
    van het project als subjecten. Het overzicht (simulatie, subjecten, scenario's) en elk scenario krijgen een
    eigen diagram, opgesteld als boom (Mark 20-11, naar zijn opstelling van GPK 4 en 5): de ouder
    gecentreerd bovenaan, de «heeft»-lijnen in boomstijl. Op het overzicht staan de subjecten en scenario's in
    één rij. Op een scenariodiagram staan de stubs en de verwachting eronder: tot vier in één rij, meer
    verspringend over twee rijen. Bij één kind is de lijn recht. De instantie (de startgegevens) hoort niet
    in de boom: die staat links naast het scenario, met een rechte «start met»-lijn langs de kortste weg.
    Komt er later iets bij, dan schuift het rechts in de rij en de ouder mee naar het midden, tenzij je de
    ouder zelf verplaatst hebt. Nieuwe diagrammen komen in de projectboom in een map met de naam van de simulatie; wat je
    daarna verplaatst blijft staan. Een scenario-diagram heet zoals het scenario zelf, dus in de boom zie je die
    naam twee keer: het diagram, en het scenario-element onder het overzicht. Verwijzingen naar andere talen worden gelegd waar de naam gevonden wordt: het type van de
    instantie, de taak van een stub, het startevent, het einde; anders blijft de tekst staan.
  - **Voorbeeld:** *GPK-voorbeeld laden* zet ook de vijf GPK-scenario’s als model in het project: één
    simulatie met vier subjecten, vijf scenario’s en een diagram per scenario.
  - **Kiezen:** de keuzelijst toont de scenario's van het project in de groep *Uit het project*. De
    interpreter krijgt hetzelfde json-scenario als altijd (`simulatie/scenarioModel.js`:
    `scenarioUitModel`, `scenarioNaarModel`).
  - **Het scenario als test:** staat de run stil, dan staat onder de stand of de afloop klopt met `verwacht`:
    het `einde` of het `gat` waar hij stopt, `via` (een stap waar hij langs moet komen) en verwachte
    waarden (in de procesvariabelen, op het startobject, of één niveau diep in een variabele). De `reden` is
    uitleg en wordt niet getoetst (`toetsVerwachting`).
  - **Voorwaarden in de verwachting** (24-11, naar de run state van EA): een verwachte waarde is óf een gewone
    waarde (precies gelijk), óf een object met operatoren als sleutel. Meer operatoren gelden samen.
    `{"leges": {">": 100}}`, `{"bedrag": {">=": 50, "<=": 150}}`, `{"status": {"≠": "afgewezen"}}`,
    `{"status": {"in": ["a", "b"]}}` (en `niet in`), `{"kenmerk": {"gevuld": true}}` (`false` = leeg),
    `{"naam": {"bevat": "Jan"}}` (tekst of lijst). Getallen vergelijken als getal, ook als tekst (`"120" > 100`);
    de rest als tekst, zodat ISO-datums op volgorde staan. Een object met andere sleutels is een gewone
    samengestelde waarde. De tekening, de regel onder de stand en de testset tonen de voorwaarde leesbaar
    (`bedrag ≥ 50 en ≤ 150`, `kenmerk is gevuld`). Code: `simulatie/voorwaarde.js`.
  - **Subjecten:** een scenario uit het project draait op de subjecten van zijn simulatie: alleen die
    BPMN-diagrammen doen mee als proces. In het paneel Objecten staat "Draait op N processen (de subjecten
    van …)". Een simulatie zonder subjecten, of een scenario uit de ingebakken lijst, draait op alle processen
    van het project. Een call activity naar een proces dat geen subject is, loopt vast met de reden erbij.
  - **Alle scenario's toetsen** (onder de keuzelijst): draait elk scenario van het project door tot een gat of
    een einde en toetst de afloop aan zijn verwachting. Per scenario ✓, ✗ met wat afwijkt, of – (geen
    verwachting); een klik kiest het scenario. De run in beeld verandert niet (`draaiTestset`).
  - **Nog niet:** een scenario laten starten met een getekend object uit het object-profiel; formele en
    materiële tijd in de serialisatie.
  - Tests: `simulatie/scenarioModel.test.js` (rondgang van alle acht ingebakken scenario's), e2e
    `65-studio-simulatiemodel`.
- **GPK-voorbeeld** (13-11): vier processen, Aanvraag oppakken → signaal *zaak in de werkbak* → Kies zaak om te
  behandelen (kandidaatgroep, claim via een onderbrekend boundary event) → signaal *medewerker aan zaak
  gekoppeld* → Zaak behandelen, met beoordelen als call activity. Een signaal staat in het log met wie het
  hoorde (△ naam → ontvangers) en wie het weigerde (filter, of "er loopt al een instantie").
- **Condities naar CEL**: staan er in het BPMN-model van het project nog JUEL-condities (`${…}`), dan biedt de
  zijbalk **Naar CEL** aan (één undo-stap). Een BPMN-import zet ze zelf om
  (`diagramprofielen/bpmn/conditiesNaarCel.js`, `juelNaarCel` in `transformatie/celOmzetting.js`); wat geen CEL
  wordt (bv. `empty x`) blijft JUEL, met een melding.
- **Rechts, objecten**: de objecten met hun state, de procesvariabelen en wat buiten het cm gebeurde.
  **Cm-vorm (POC 14-11):** een object waarvan het type een objecttype van het e-dienstmodel is (de GPK-aanvraag)
  staat in de vorm van het canonieke model: de entiteit, *erft van* de ouder, de GE's met hun velden (`*` =
  verplicht; *onbekend* = niet in het objecttype), relaties met hun velden en doel (een leeg alternatief, zoals
  de andere GE's van een Partij, op één regel). Bovenaan de toets op de state: verplichte velden ingevuld,
  relaties met een bekend doel. Onderaan *Buiten het cm*: velden op het object die nergens in het cm staan (de
  behandelvelden). Knop *JSON* toont de platte vorm. De structuur komt uit het canonieke model van het project
  als de bron-entiteit daarin staat, anders uit het cg-test-model. Code: `simulatie/cmVorm.js` (de omkering van
  de traceregels van het objecttype-artefact, met `v3Graaf`), `studio/activities/simulatieCmVorm.jsx`.
  **Versies (14-11):** elke stap die een object raakt (maak, zet, overgang, verbind) is een versie, zoals een
  registratie met een wijziging in het bitemporele register; het nummer staat naast de naam (`v5`). Wat in de
  laatste stap veranderde is geel gemarkeerd. Klik op een versie (`v1` … `v5`) om het object te zien zoals het na
  die stap was, met de velden van die stap gemarkeerd; *nu* gaat terug. De run zelf blijft staan (dat is Terug of
  een klik in het log). Geen kopieën per stap: de versie is het log tot en met die stap, opnieuw afgespeeld
  (`store.js`, `versiesVan`). Correctie en ongedaanmaking (formele tijd) doet de simulatie niet.
- **Data-objecten in de tekening (15-11, ontwerp §11.8 stap 3):** een data-object of data store met een type
  (zie *BPMN: het data-object met een type*) toont het object van de run dat bij dat type hoort: zijn type
  heeft de naam van het type of van een subtype (generalisatie, ook over meer stappen; de
  GehandicaptenparkeerkaartAanvraag hoort bij het data-object *Aanvraag*). Rechtsboven een kenmerk met de
  versie (`v5`, `×2` bij meer objecten); geel omrand als het object in de laatste stap veranderde; rood
  gestippeld als de toestand van het object (`state`/`status`) niet klopt met de toestand op het model
  (*[ingediend]*). Een klik toont het object (cm-vorm, versies) onder het diagram; de tooltip noemt id, type,
  versie en toestand. Puur: `simulatie/dataObjecten.js` (`objectenBijDataObjecten`, `typeNamen`). E2E: spec 63.
- **Lijnen en objecten (16-11, ontwerp §11.8 stap 4):** de run toetst de data-associaties: een taak die leest
  wat er nog niet is, een schrijvende lijn zonder schrijven, en schrijven zonder schrijvende lijn (naar een
  data-object van dat type op het diagram). Rode stippellijn over de lijn, rood uitroepteken op de taak (tooltip:
  de reden), en de lijst *Lijnen en objecten* onder het diagram. Alleen data-objecten met een type. Puur:
  `simulatie/dataLijnen.js` (`toetsLijnen`). E2E: spec 63.
- **Startobject (16-11, §11.8 stap 4):** onder het scenario staat of het type van het startobject past bij het
  invoer-data-object van het startproces (groen vinkje of rood uitroepteken; `toetsStartobject`).
- **Kaart (16-11, §11.8 stap 4):** bij een object naast *cm-vorm* en *JSON* de weergave *kaart*: de entiteit als vak
  met de GE's erin en de waarden, zoals de ENT in het cm-diagram (`CmKaart` in `simulatieCmVorm.jsx`).
- **Log (16-11):** met de greep erboven groter of kleiner te slepen (dubbelklik: standaardhoogte; de hoogte
  blijft bewaard in de browser), en hij schuift mee zodat de nieuwste regel in beeld is. De meldingen van
  *Lijnen en objecten* staan boven de tekening; een proces met meldingen heeft een rood getal op zijn knop.
- **Cm-vorm zonder e-dienstmodel (16-11):** is er geen e-dienstmodel, of kent het het type van een object niet,
  dan komt de structuur rechtstreeks uit het canonieke model van het project (`maakCmBeeldDirect` in
  `cmVorm.js`): elk veld staat in het object op zijn veldnaam (zoals de beslistabel het leest), een meervoudig
  gegevenselement is een lijst onder zijn meervoud. De boom, de kaart en de toets op verplichte velden werken
  dan ook; relaties staan er als onbekend bij. Onder het object staat waar de structuur vandaan komt.
- **Objecten in de tekening (16-11):** een klik op een data-object met een object zet dat object als een klein
  objectdiagram naast het data-object (rechts, en links als daar geen plaats is), zonder venster
  (`simulatie/objectVorm.js`, `ZwevendObject`):
  - **Het hoofdobject** heeft de vorm van "neem op in Entiteit" uit het cm, met waarden: de kop «entiteit» en
    onderstreept `naam : Type` met de toestand en de versie, daaronder de enkelvoudige gegevenselementen genest
    (de naam vet, de velden ingesprongen als `veld = waarde`). De gegevenselementen van de ouder en het subtype
    staan samen in hetzelfde object. Zonder kardinaliteit, typen en "materieel". `:` wijst naar het type en
    staat alleen in de kop; `=` geeft de waarde (UML).
  - **Een meervoudig gegevenselement** is per voorkomen een los object «gegevenselement», met een compositielijn
    naar het hoofdobject.
  - **Een relatie** met eigen velden is per voorkomen een los object «relatie» (`partijrol = aanvrager`), met
    een pijl naar haar doel; het doel is een eigen object «entiteit» eronder. Zonder eigen velden is het alleen
    de pijl, met de naam van de relatie erbij.
  - **Een referentielijst** binnen een gegevenselement is een waarde op het veld:
    `type = GPK (Gehandicaptenparkeerkaart)`.
  - **Lege velden** staan er nooit in; een verplicht veld zonder waarde blijft staan als fout. De kleur van een
    entiteit komt uit het cm.
  - **Bediening:** het hoofdobject slepen verplaatst het geheel, een los object alleen zichzelf; de lijnen
    bewegen mee. Een tweede object komt erbij. Rechtsklik: *Toon in het objectenpaneel* (het object licht daar
    op; daar staan de versies en de json), *Opnieuw opstellen*, *Sluiten*, *Alle objecten sluiten*. Het toont de
    stand van nu; wat in de laatste stap veranderde is gemarkeerd. De objecten blijven hangen als het beeld naar
    een ander proces gaat, en verdwijnen bij Stop.
  - Zonder type in het cm: één object met de platte velden.
- **Wat er niet is, staat er niet (16-11):** een gegevenselement of relatie zonder waarden die niet in het
  objecttype zit, of een leeg alternatief binnen een doel (de GE's van een Partij), komt niet meer in de
  cm-vorm en de kaart; het verschijnt zodra het er is. Met het vinkje **lege velden verbergen** boven in het
  paneel Objecten verdwijnen in het paneel (cm-vorm en kaart) ook de lege optionele velden, en de
  gegevenselementen waar dan niets van overblijft. In de kaart staat bij een veld nu `=` in plaats van `:`. Een verplicht veld zonder waarde blijft altijd staan. De
  keuze wordt bewaard.
- **Pijltjestoetsen (16-11):** → is een stap, ← een regel terug; niet in een invoerveld en niet tijdens het
  afspelen. Alleen als het paneel Simulatie in beeld is.
- **Token**: een rand en een bolletje op het element waar het token staat (indigo = kan verder, oranje = wacht
  op invoer, cyaan = wacht op een bericht of ander proces, rood = vastgelopen); waar het geweest is blijft een
  dunne cyaan rand staan. Op het BPMN-canvas in Modelleren staat het token alleen als je **ook op het
  modeldiagram** aanvinkt (standaard uit, Mark 14-11: de run hoort bij de simulatie, niet bij het model). Het
  model verandert nooit; het is een stijlblok in die ene browsertab, dus andere tabs en gebruikers zien niets.
  Zolang het aan staat neemt een PNG/SVG-export van het canvas het token mee (een plaatje van de stand).

Code: `web/vite/src/studio/activities/simulatieActivity.jsx` (scherm), `web/vite/src/studio/simulatieRun.js`
(de run, gedeeld door de activiteit en het canvas) en `web/vite/src/simulatie/` (de kern, pure modules). Het
diagram in de activiteit komt van de tekenaar (`tekenDiagram`), het token op het canvas via een stijlblok op
element-id (`simulatie/weergave.js`); de motor is er niet voor gewijzigd. Let op bij een tekening in de pagina:
de canvasregel `.dc-buitenlabel` (een transform) geldt ook voor de buitenlabels in de SVG en moet daar uit.
En: een event of gateway in de tekening is een `<g transform="scale(…)">`; `getBBox()` van een kind telt die
eigen transform niet mee, dus wie er iets omheen tekent moet de transform zelf toepassen.
Ontwerp, keuzes en open vragen: `docs/plans/2026-11-12 Simulatie van BPMN en DMN met cm-objecten (ontwerp).md`
(§10.5 en §11). E2E: `tests/e2e/63-studio-simulatie.spec.js`.

## BPMN: het data-object met een type (2026-11-15)

Een BPMN-data-object of data store kan een **type** krijgen: een verwijzing naar een element in een taal die
gegevens draagt — een cm-entiteit, UML-klasse, MIM-objecttype of -gegevensgroeptype, ERD-entiteit. Welke
elementen dat zijn bepaalt de **M3-aard `gegevens`** op het elementtype (`AARD_ELEMENT` in
`diagramcore/types/layoutStijl.js`), niet een lijst per profiel; een activiteit valt er vanzelf buiten. De kiezer
is de bestaande `element-verwijzing` (`studio/elementVerwijzing.jsx`, eerst de taal, dan het element) met
`regel.aard`. Waarde `{profielId, elementId}`; in BPMN-XML wordt het `itemSubjectRef`.

Verder op het data-object: **rol** (intern, invoer = Data Input met open pijltje, uitvoer = Data Output met dicht
pijltje; de parameters van het proces) en **toestand** (BPMN `dataState`, onder de naam als *Aanvraag
[ingediend]*, ook op de data store). Op de data-associatie: **richting** "lezen en schrijven" (één lijn met twee
pijlen; BPMN kent alleen in- en uitvoerassociaties, de export maakt er twee van). Velden in
`diagramprofielen/bpmn/dataVelden.js`. Profielversies: BPMN 1.2.0; canoniek, puur-UML, MIM en ERD 1.1.0 (de aard).
Nog niet: de BPMN-XML-export en -import van type, rol, toestand en richting, en het gebruik in de simulatie
(ontwerp Simulatie §11.8). E2E: `tests/e2e/64-studio-bpmn-dataobject.spec.js`.

**Het type is ook de tracering (15-11).** Een eigenschap met datatype `element-verwijzing` en een `koppelsoort`
(M3 PropertyType, `schema.js`) levert een **afgeleide koppeling** op: het type van het data-object
«traceert naar» het cm-element (`diagramcore/model/afgeleideKoppelingen.js`). Niet los bewaard: de waarde van de
eigenschap is de bron, dus lijn en type kunnen niet uit elkaar lopen; wijzigen of wissen gaat via de eigenschap
(de inspector van de lijn zegt dat, `koppeling-afgeleid`). De koppeling tekent als paarse lijn zodra het
cm-element als verwijzing op het diagram staat, en **Gerelateerde elementen toevoegen** volgt nu ook
kruisverbanden (matrix én afgeleid) naar een andere taal: het andere uiteinde komt als verwijzing op het diagram
(`gerelateerdeElementen({koppelingen, vreemdeKnopen})`). En **in die andere taal verder** (Mark 15-11):
`kruisGraaf` (`diagramcore/model/gerelateerd.js`) neemt van elke taal die via een kruisverband meedoet alle
elementen en verbindingen mee, dus vanaf de cm-Aanvraag op een BPMN-diagram komen Partij en verder erbij (ook
als verwijzing). De titel noemt de naam, niet de canvas-id. Automatisch op het diagram zetten doen we bewust
niet. De afgeleide koppelingen staan (nog) niet in de Koppelingen-matrix.

**Doorklik via het type (15-11).** Zonder eigen *verwijst naar* opent een dubbelklik op het data-object het
eerste cm-diagram (op naam) waarop zijn type staat; het contextmenu biedt *Open …* voor elk zo'n diagram
(`diagrammenViaType` in `studio/doorklik.js`; geldt voor elke element-verwijzing met een koppelsoort).

**Inperken op taal en type (03-12, TOGAF).** Een `element-verwijzing` kan in het M3 nu ook `profielen` (profiel-ids
in het project) en `elementTypes` (type-ids in dat profiel) dragen; de picker (`studio/elementVerwijzing.jsx`)
kende ze al. TOGAF gebruikt het voor *komt overeen met*: een TOGAF-Goal kiest alleen uit de Goals van een
ArchiMate-model (`archimate05`). De ids horen bij een ánder profiel, dus het M3 typeert ze als tekst en de
erfenis-expansie raakt ze niet. Profiel-ontwerp 1.2.0.

**Elementsubtype (09-12).** Een elementtype kan elementsubtypen hebben (M3 `ElementSubtype`, lijst `subtypes`;
`diagramcore/types/subtype.js`): een verbijzondering die **geen eigen type** is. Eén eigenschap van het element
kiest met haar waarde het elementsubtype, en dat noemt alleen wat afwijkt (label, icoon, weergave van de lijn, aard,
`ouderAanDoel`). Omzetten is dus een eigenschap wijzigen, geen typewisseling. Een elementsubtype met `inPalet` krijgt
een eigen knop in de taakbalk. Eerste toepassing: de ruit van de UML-associatie. In puur-uml 3.0.0 zijn aggregatie en
compositie de eigenschap `aggregatie` van de associatie (zoals UML `Property.aggregation`), en is de associatie een
soort klasse met een bron en een doel: met attributen of operaties is het de associatieklasse, en ze mag zelf uiteinde
van een lijn zijn. Een connector waar een lijn aan vastzit, toont altijd als vak. Bestaande modellen worden bij het
laden omgezet. Plan: `docs/plans/2026-12-09 Elementsubtype en de associatie in puur-uml (plan).md`.

**Puur-uml 3.1.0: wat code nodig heeft (12-12).** Stap 1 van het plan *C++ als UML* (gaten 1–4), alleen
eigenschappen erbij:

- **Stereotype op de classifier** (`data.stereotype`): «struct», «utility», «variant», «concept» … Het
  staat boven de naam, samen met dat van het type («interface, concept»). De hook `stereotype` op de
  abstracte `classifier` erft mee naar klasse, interface, enumeratie, datatype en associatie.
- **Templateparameters** (`data.templateparameters`): de naam toont als `KernelStream<Kernel, AudioIns: int>`
  (hook `naamWeergave`). Het gestippelde vakje rechtsboven uit UML is er nog niet. De binding is een
  dependency «bind», met de invulling als naam van de lijn.
- **Operatie**: zichtbaarheid, statisch (onderstreept), abstract (cursief; C++ `= 0`) en query (`{query}`;
  C++ `const`). **Attribuut**: statisch. Daarvoor kreeg de M3-opsomming `Betekenis` drie waarden erbij:
  `statisch`, `abstract` en `query`. De tekenaar onderstreept of cursiveert de hele regel
  (`model/afgeleid.js` `veldAanvulling`, `tekenaar/inhoud.js`).
- **Soort dependency** (`data.soort`): use (leeg, zoals vóór 3.1.0), bind, instantiate, call, create,
  import, trace. Het label op de lijn volgt de soort.

**Component & deployment 1.1.0: poortsoort, klok en pin (12-12).** Stap 2 van het plan *C++ als UML* (gat 7).
Een poort heeft `soort` (signaal: audio, cv, gate, trigger; bericht: midi, spi, i2c; `poortGroep`) en `klok`;
een artifact heeft de pin `repo`, `versie` en `pad`. `operatiesVan` van het profiel laat een component in een
sequence zijn poorten (niet de uitgaande) en daarna zijn operaties aanbieden als bericht: de levenslijn die
instantie is van een component, kiest zo een poort (doordrillen, simulatieplan). De soort is nog niet zichtbaar
op het diagram.
1.2.0 (12-12, besluit Mark): de klok hoort bij de component; een poort vult alleen een klok in als hij
afwijkt, anders erft hij die van zijn component of node (`klokVan`).

## Het M3 als gegevens (2026-11-16)

Stap 1 van het plan *M3 en projectmetamodel als modellen in Omnium* (docs/plans/2026-11-15;
besluiten Mark 15-11). Het M3 staat nu ook als gegevens naast de code, als bron voor een
alleen-lezen puur-uml-model (generator: stap 3).

- `diagramcore/types/m3.js`: per metaklasse het pakket (Definitie, Stijl, Implementatie), de
  eigenschappen met type en kardinaliteit, operaties (code) apart. Een eigenschap met een
  metaklasse als type is een associatie. Enumeraties komen uit de code (`AARD_*`,
  `VORMBOOM_TAGS`, `LAYOUT_RENDERERS`, `SUPERPROFIEL_IDS`) of uit de letterlijke typen van
  `schema.js`. Hooks zijn een associatie naar **Hook**; de soorten (**HookSoort**) komen uit
  `handlerCatalogus.js` (`handlersVan("hook")`, met `plek`: DiagramType of ElementType).
- `diagramcore/types/leesTypedefs.js`: leest de typedefs van `schema.js` als gegevens. De uitleg
  blijft daardoor op één plek, in `schema.js`.
- Controletests: `m3.test.js` (elke typedef = een metaklasse met precies dezelfde eigenschappen;
  optioneel ↔ ondergrens 0; `"a"|"b"` ↔ enumeratie; HookSoort = catalogus) en
  `render-svc/m3Dekking.test.mjs` (elke sleutel en hook van alle 26 profielen staat in het M3, op de
  goede metaklasse).

De tests vonden gaten die nu in `schema.js` beschreven staan: `DiagramType.hooks` en `shapeSets`,
`ElementType.hoekStijl`, `icoon` en `verbindingsregels`, `PropertyType.aard`,
`LayoutStrategie.stijl`, en de typedefs `Verbindingsregel`, `EdgePresentatie` (LineStyle),
`ShapeSet`, `RandElement`, `Samentrekking` en `Opname`. In de catalogus kwamen de hooks
`magVerbinden`, `ontvangtDrop`, `eigenschapUit` en `afgeleideEigenschappen` erbij.

**Nieuwe M3-eigenschap?** Zet hem in de typedef in `schema.js` én in `m3.js`; de tests wijzen aan
wat ontbreekt.

**Het M3 als model (stap 3, 16-11).** `npm run metamodellen` (web/vite) maakt van `m3.js` het
werkbestand `docs/metamodel/omnium-m3.studio-project.json` in puur-uml: per pakket een package
met een diagram eronder; een eigenschap tussen twee klassen wordt een associatie (compositie bij
samenstelling), de rest een attribuut, code een operatie; de uitleg uit `schema.js` staat als
beschrijving op elementen en velden. Klassen uit een ander pakket staan als kop op het diagram;
lijnen tussen twee koppen zijn daar verborgen (`verborgenConnectoren`). Eerste layout gelaagd
(eigenaar boven zijn delen), daaronder datatypes en enumeraties; daarna blijft elke positie en
breedte staan en krijgen alleen nieuwe klassen een plek. Code: `studio/metamodellen/`
(`metamodelWerkbestand.js` generiek, `m3Metamodel.js`, `genereer.js` met de maat uit de tekenaar);
tests `metamodellen.test.js` (o.a. "actueel") en e2e `65-studio-metamodel-m3.spec.js`. Zie
`docs/metamodel/README.md`.

**Het projectmetamodel (stap 2, 16-11).** `studio/projectMetamodel.js` beschrijft het werkbestand in
dezelfde vorm: pakket Werkbestand (project, structuur met mappen, plaatsing en bundels,
kruisverbanden, koppelsoorten, profielVersies), Model (profielinhoud: element met `data`,
compartiment, veld, diagram, voorkomen, edge, lijn) en, apart, Werkruimte (tabs, open mappen,
eigen bundels, viewports: niet in het werkbestand). `versie = PROJECT_FORMAAT_VERSIE` (4); de eis
van formaat 4 staat bij `ElementData.uuid` en `VeldData.uuid`, met de enumeratie UuidSoort uit
`UUID_SOORTEN`. Test `projectMetamodel.test.js`: versie en formaat uit de code; elke sleutel in
echte werkbestanden (het voorbeeld van formaat 4 van OMNIUM-UI in
`studio/metamodellen/fixtures/`, de architectuur en de metamodellen zelf) is beschreven; elke
beschreven sleutel staat in de code; het voorbeeld houdt zich aan de uuid-eis. Het model:
`docs/metamodel/omnium-projectmetamodel.studio-project.json` (e2e 65 opent beide modellen).

**Eén indeling voor elke projectie (19-11).** Wat een eigenschap van een metaklasse ís, bepaalt
`studio/metamodellen/indeling.js`: `indelingVan(model, klasse, eigenschap)` geeft "operatie",
"samenstelling", "associatie" of "attribuut" (tussen twee klassen een associatie, met
`samenstelling` een compositie; een datatype als type is een waarde en dus een attribuut, ook met
`samenstelling`), en `typeSoortVan(model, type)` zegt of een type een klasse, datatype, enumeratie
of primitief is. Het puur-uml-model hierboven en de ontwerptaal van het Profiel-ontwerp (het M3 als
taal waarin een profiel een model is; volgorde akkoord Mark 19-11) gebruiken dezelfde regel, zodat
ze niet uit elkaar lopen. Een transformatie hoort niet in het M3: de transformatietaal is een M2
(een profiel), een regelset een M1 daarin (Mark 19-11).

**De ontwerptaal is het M3 (20-11).** De inspector van het Profiel-ontwerp komt niet meer uit een
handgeschreven lijst maar uit `m3.js` (`studio/activities/ontwerptaal.js`). Per knoop- of lijnsoort
één metaklasse: «elementtype» = ElementType, een verbindingsregel-lijn = ElementType als
connector, «compartimenttype» = CompartmentType, «veldtype» = FieldType, een regel in het vak
eigenschappen = PropertyType, «facet» = Facet, «layoutstijl» = LayoutStijl. De eigenschappen van
het profiel zelf (DiagramType: versie, hiërarchie, taakbalken, …) staan op het ontwerp-diagram
(`m3Profiel`), naast de shape-sets; er is geen «profiel»-knoop.

| Een M3-eigenschap … | wordt in het ontwerp |
|---|---|
| die de tekening draagt (naam, ◆, erft-pijl, lijnen, vak) | tekening; de reden staat in `ONTWERP_SOORTEN` |
| code (operatie, of een klasse uit het pakket Implementatie) | niet tekenbaar; ter informatie in het vak *implementatie*. Hook-id's (tekst) reizen wel mee |
| ja/nee, tekst, keuze uit een enumeratie, getal | een veld met die bediening |
| een verwijzing naar een niet-getekende metaklasse (shape, style) | een id |
| een lijst, een map of een datatype (bron, randElement, edgePresentatie, …) | JSON (`m3-json`) |

- **De M3-naam achter `m3:`** (`m3:kleur`, `m3:stereotype`, `m3:isAbstract`): het voorvoegsel houdt
  de waarden van het profiel gescheiden van die van de ontwerp-knoop zelf. De oude omdopingen
  (`doelKleur`, `doelStereotype`, `abstract`, `nietInPalet`, `geenBeschrijving`) zijn weg.
- **Echte waarden**: getallen, lijsten en objecten blijven wat ze zijn; alleen de invoer is tekst.
  Ongeldige JSON wordt niet opgeslagen (`studio/activities/m3Editors.jsx`).
- **Geladen of zelf getekend**: een knoop met `m3:id` komt uit een profiel en gaat letterlijk
  terug (ook `null`, lege lijsten en een ontbrekend label); een knoop zonder is zelf getekend en
  krijgt bij de bouw wat een nieuw type nodig heeft (korte code, kleur). De gemak-vinkjes
  (container, kardinaliteiten, richting, hiërarchie) gelden alleen als het M3-veld leeg is.
- **Dekkingstest** `ontwerptaal.test.js`: elke eigenschap van de betrokken metaklassen is in de
  ontwerptaal een eigenschap, tekening of code. Een nieuwe M3-eigenschap verschijnt dus vanzelf,
  of de test zegt waar hij heen moet.
- **Rondreis**: alle gegevens van de 28 profielen komen exact terug. De meetlat
  (`profielRondreis.js`, `npm run profielrondreis` in render-svc) vergelijkt nu na dezelfde stappen
  als het activeren (hook-id's → code, erfenis uitvlakken, superprofiel, standaard-layouts) en
  zonder op de volgorde van sleutels te letten. Stand 20-11: 115 verschillen, allemaal code:
  hooks als functie (105), resolvers (5) en eigen layouts (5). Was 1.725.

## Het sidecar-project: profielen en transformaties als één project (2026-11-21)

Mark 18-11: het sidecar-project is het project waarin de M2's en de transformaties vastliggen. Het
zit half vastgegroeid aan de tool: zonder geladen profielen valt de tool om, zonder transformaties
werkt hij beperkt. Profielen en transformaties leunen op elkaar en staan daarom samen in één
project. Stap 3 van de volgorde in BACKLOG PROF-1 (akkoord Mark 19-11).

- **Exporteren**: *Profiel-ontwerp → Ontwerp → Exporteer het sidecar-project* (of hetzelfde in
  *Profiel (M3)*) downloadt `omnium-sidecar.studio-project.json`: alle geregistreerde profielen en
  alle regelsets uit de catalogus. Openen met *Project → Importeer project…*.
- **Indeling**: map *Profielen* met per profiel een submap en één diagram in de M3-taal
  (`ontwerptaal.js`); map *Transformaties* met één diagram in het profiel Transformatie. De id's zijn
  vast (afgeleid van profiel-id en regelset-id), zodat een volgende export dezelfde elementen houdt.
- **Profiel (M3)** (`m3Profiel05`, Modelleren, standaard verborgen): dezelfde taal als het
  Profiel-ontwerp, maar als gewone modelleertaal in een project, dus bewaard, gesynchroniseerd en
  te vertakken. Het Profiel-ontwerp blijft het kladblok dat zich vult met alle geregistreerde
  profielen. Beide delen de descriptor uit `studio/activities/m3Profiel.js`. Vanuit *Profiel (M3)*
  activeer je een profiel net als in het Profiel-ontwerp.
- **Code**: `studio/sidecarProject.js` (puur), in render-svc `sidecarVanAlles()` en
  `sidecarVerschillen()`. De test `render-svc/sidecar.test.mjs` bouwt het project uit alle 27
  profielen en 11 regelsets en eist dat elk profiel eruit terugkomt, op code na. Ongeveer 1,4 MB
  (1.727 + 47 elementen).
- **Niet in de repo**: zolang de tool zijn profielen uit de code laadt, is het project een afgeleide;
  een gecommitte kopie zou bij elke profielwijziging mee moeten.

**Code op id (21-11).** Een model kan geen functie bevatten, wel een verwijzing ernaar.
`diagramcore/types/codeRegister.js` geeft bij de registratie van een profiel elk stuk code een vaste
id naar zijn plek: `<profiel>:<elementtype>.hooks.<soort>`, `<profiel>:hooks.<soort>`,
`<profiel>:referenceResolvers.<type>` en `<profiel>:layouts.<layout>` (alleen eigen layouts; de
afgeleide uit de layoutstijlen maakt de registratie opnieuw). Het ontwerp en het sidecar-project
dragen die id's (`m3:hooks`, en op het diagram `referenceResolvers` en `layouts`); een hook uit de
catalogus houdt zijn catalogus-id (`kardinaliteiten`). Bij het activeren zet `vertaalHooks` de id's
terug om naar de code; een id die deze tool niet kent, is een duidelijke fout. Wie het eerst
registreert geeft de naam: een functie die twee profielen delen, heet naar de eerste.

Daarmee is de rondreis **exact**: alle 28 profielen komen uit het ontwerp en uit het sidecar-project
(ook na JSON) volledig terug, code vergeleken op id. De meetlat staat op nul
(`render-svc/profielRondreis.vast.json` is `{}`), dus elke achteruitgang laat de test falen; het
sidecar-project wordt ook streng getoetst (`sidecar.test.mjs`).

**Laden uit het project (21-11, opt-in).** *Profiel (M3) → Laad de profielen uit dit project in de
tool* maakt van elk profiel-diagram weer een profiel (`studio/profielenUitProject.js`):

- een profiel dat de tool kent, wordt **op zijn plek** vervangen: het geregistreerde
  descriptor-object krijgt de nieuwe inhoud, dus de activiteiten die het vasthouden tekenen
  voortaan met het profiel uit het project (ze worden opnieuw aangemeld zodat ze hertekenen);
- een onbekend profiel wordt een eigen profiel (een activiteit erbij, zoals bij *Activeer profiel*);
- een profiel dat niet te bouwen of niet geldig is (bv. een code-id die deze tool niet kent), wordt
  niet geladen en staat in de melding;
- een leeg diagram is nog geen profiel en wordt stil overgeslagen.

**Het sidecar-project van de tool openen (22-11).** *Profiel (M3) → Open het sidecar-project van de
tool* (ook als startactie) opent alle profielen en regelsets als **eigen project** (`omnium-sidecar`,
met de mappen), in plaats van het open project. De Studio heeft één project tegelijk: eerst de vraag
of het huidige project als bestand bewaard moet worden als het niet op de server staat
(`openAlsProject` in modellerenActivity.jsx). Is het sidecar-project al open, dan zet de actie elk
profiel dat er nog niet staat erbij (zelfde id's); wat er al staat, blijft, zodat eigen wijzigingen
niet verloren gaan. Het rondje: openen, een profiel wijzigen, *Laad de profielen uit dit project in de
tool*.

**Nooit in een gewoon project (Mark 22-11).** De eerste versie van deze actie (en van *Laad de
weergaven van de tool*) zette alles in het open project, en zo belandden profielen en weergaven in
een gewoon M1-project. Opruimen: *Profiel (M3) → Haal de profielen uit dit project* en *Weergave →
Haal de weergaven uit dit project* verwijderen alles in die taal uit het open project (via de
gewone verwijderacties, dus ook naar de server bij live sync).

Het geldt tot een herlaad; de tool start nog met de profielen uit de code. De test
`render-svc/sidecarLaden.test.mjs` laadt alle 27 profielen uit het sidecar-project in de tool en eist
dat de tool daarna dezelfde is: dezelfde vingerafdruk per profiel, dezelfde objecten, en de rondreis
nog steeds nul. Daarvoor moest de rondreis twee dingen meer bewaren: de volgorde van de
elementtypen en veldtypen (het palet; waar een notitielijn heen mag), met de typen uit het
superprofiel op hun plek, en geen vangnet-veldtype als niets het nodig heeft. De meetlat ziet die
nu ook (`type erbij`, `volgorde`).

**Nog niet**: kruisverbanden tussen een «taal» en het profiel waar hij naar wijst (een profiel heeft
geen eigen element), de iconen als SVG, en starten uit het project in plaats van uit de code. De
vormen staan sinds 21-11 in een eigen weergaveproject (hieronder).

## Het weergaveproject en het profiel Weergave (2026-11-21)

Plan: `docs/plans/2026-11-21 Sidecar-project — weergaven en starten uit het project (voorstel).md`.
Besluiten Mark 21-11: vier soorten project in volgorde van afhankelijkheid, **M1 → weergaven → M2 +
transformaties → M3**; de onderste drie mogen ontbreken (dan tekent de code). Inhoud en vorm zijn
gescheiden: een profiel zegt *wat* er is, het weergaveproject *hoe* het eruitziet. "Weergave":
één weergave, meer weergaven.

**Stap 1 (gebouwd 21-11): de vormen.**

- Profiel **Weergave** (`diagramprofielen/weergave/`, versie 0.1.0, activiteit `weergave05`,
  standaard verborgen): elementtypen **icoon** (SVG-tekst, monochroom) en **vorm** (een ShapeType:
  renderer op id, `parameters`, `minMaat`, `ankers`, en overige sleutels als JSON). De naam van het
  element is de id van de weergave. De renderer blijft code (zoals de graaf-bol, die de velden van
  een element als satellieten tekent); het project wijst hem alleen aan.
- Een weergave **tekent zichzelf** (`weergave/vormen.js`): een vorm in zijn eigen gedaante (de
  renderer `weergave-vorm` geeft door aan de renderer die het element noemt; een onbekende geeft
  een rood gestippeld vak), een icoon als tegel met de SVG erin.
- **SVG alleen geschoond**: `diagramcore/shapes/svgSchoon.js` leest SVG-tekst naar een VormBoom
  met alleen de toegestane elementen, zonder `style`, `on…`-attributen of verwijzingen naar buiten.
  Het gegevenstype *svg* heeft een eigen editor met voorbeeld en de lijst van wat niet getekend
  wordt (`studio/activities/weergaveEditors.jsx`).
- **Het project** (`studio/weergaveProject.js`, id `omnium-weergaven`): map *Vormen* met een map per
  profiel (vormen die alleen dat profiel gebruikt), *Gedeeld* en *Niet in een profiel*; per map een
  diagram, en het diagram van een profiel toont ook de gedeelde vormen. Element-id `wv_<vorm-id>`.
- **Menu Weergave**: *Open het weergaveproject van de tool* (als eigen project `omnium-weergaven`;
  is dat al open, dan bijwerken), *Laad de weergaven uit dit project in de tool* (vervangt op id, tot een herlaad: een concept uitproberen), *Exporteer het
  weergaveproject*. Importeren gaat als elk project (*Project → Importeer project…*), met de mappen.
- **Tests**: `render-svc/weergave.test.mjs` (elke vorm precies één keer; rondreis exact: uit het
  project laden geeft dezelfde vormen; een wijziging verandert de tool, een onbekende renderer
  niet; een weergave tekent zichzelf zonder scripts), unit-tests `svgSchoon.test.js` en
  `weergaveProject.test.js`, e2e `73-studio-weergave-profiel`.

Gemeten: 97 vormen in render-svc (meer in de browser, met de eigen vormen), 56 kB.

**Stap 2 (gebouwd 22-11): de iconen als SVG-tekst.**

- De iconen blijven in de code als JSX (`typeIconen.jsx`, `diagramprofielen/*/iconen.jsx`): dat is
  de **reserve** (niveau 3, volledig voor alles). Daarnaast staat elk icoon als SVG-tekst in
  `diagramcore/shapes/ingebouwdeIconen.js`, **gegenereerd** met `cd render-svc && npm run iconen`
  (renderToStaticMarkup van elke component, `render-svc/iconenSvg.mjs`; React komt uit
  `web/vite/node_modules`, dus alleen in de ontwikkelomgeving). 187 iconen, 65 kB: 175
  geregistreerde plus 12 **standaardiconen per vorm** (`vorm:<shape>`, het icoon van een elementtype
  zonder eigen icoon).
- **Wijzig je een JSX-icoon, draai dan `npm run iconen`**: `npm test` in render-svc
  (`iconenSvg.test.mjs`) faalt als code en tekst uit elkaar lopen, eist dat svgSchoon niets weglaat,
  en doet de **rondreis** SVG-tekst → data-icoon (zoals de Studio tekent) → dezelfde SVG-tekst.
- Vorm van de tekst (`iconenAlsSvg.js`): de presentatie van de buitenste `<svg>` (fill none, stroke
  currentColor, lijndikte) staat in een `<g>`, want een data-icoon neemt alleen de viewBox en de
  binnenkant over. **`$vlak`** (een vlak dat open moet ogen, bv. bij de ArchiMate-component) is een
  afspraak van het data-icoon: bij het tekenen wordt het de paneelkleur.
- Een **data-icoon** tekent nu altijd geschoonde SVG (`dataIcoon.jsx` via svgSchoon); de eigen
  data-iconen in `web/vite/iconen/` komen er ongeschonden door.
- `TypeIcoon` zoekt eerst een geregistreerd `vorm:<shape>` en valt dan terug op de code; zo kan een
  weergaveproject ook de standaardiconen vervangen. `alleIcoonIds` (de icoon-kiezer) laat ze weg.
- Het **project** heeft nu ook een map *Iconen*: *Standaard per vorm*, een map per profiel (op
  `ElementType.icoon`), *Gedeeld* en *Niet in een profiel*. Element-id `wi_<icoon-id>`.
- Menu: *Open het weergaveproject van de tool* (vormen, ingebouwde iconen en de eigen data-iconen) en
  *Laad de weergaven uit dit project in de tool* (vormen en iconen; een icoon wordt een data-icoon,
  tot een herlaad).
- Niet als icoon in het project: het icoon van een relatie zonder eigen icoon, dat uit zijn
  `edgePresentatie` getekend wordt (de markers en het streepjespatroon). Dat hangt van het
  elementtype af en is daarmee een renderer: code, zoals de graaf-bol.

**Stap 3 (gebouwd 22-11): de koppeling elementtype → vorm.**

- Profiel Weergave **0.2.0**: elementtype **koppeling** — hoe de elementtypen van één profiel
  getekend worden. Per elementtype `{shape, icoon, kleur, achtergrond}`, per relatie zijn
  `edgePresentatie` (lijn, uiteinden, kleur, …), en de `typeWeergave` van het profiel. Zonder `set`
  is het de **standaard**; elke **shape-set** van het profiel (zoals ArchiMate "Iconen als vorm") is
  een koppeling met een set-id, met de shapes van de set (overlay, zoals nu).
- **Het M2 blijft de standaard**: `koppelingenVan(descriptor)` maakt de koppelingen uit de waarden
  in het M2; in het project staat per profiel een diagram *Koppeling van X* (map *Koppelingen*).
- **Tabel-editor** (`weergaveEditors.jsx`, gegevenstype *weergave-koppeling*): een rij per
  elementtype; vorm en icoon kiezen uit dit project of een id uit de code typen; leeg = de waarde
  uit het profiel. Op het canvas tekent een koppeling zich als kaart met de regels.
- **In de tool laden** (*Laad de weergaven uit dit project in de tool*): `pasKoppelingToe` zet de
  koppeling op het geregistreerde profiel, op zijn plek. Wat de koppeling voor een elementtype
  noemt, vervangt de M2-waarde (een sleutel die ontbreekt, valt weg; `shape` blijft); een
  elementtype dat ze niet noemt, houdt de M2-waarde; een onbekend elementtype of profiel wordt
  gemeld. Een set vervangt of maakt de shape-set met die id. Tot een herlaad.
- **Rondreis exact** (`render-svc/weergave.test.mjs`): de koppelingen van alle profielen naar het
  project en terug in de tool geven dezelfde profielen; een gewijzigde koppeling verandert het
  profiel (de BPMN-taak als ruit). E2e: de tabel invullen en laden.
- Niet in de koppeling: de vormen per diagram (shape-sets die een gebruiker op een diagram maakt,
  `diagram.shapeSets`); die horen bij het model (M1).

**Stap 4 (gebouwd 22-11): de projectkop noemt wat een project gebruikt** (`studio/projectGebruik.js`).

- **Soort**: `project.soort` is `profielen` (het sidecar-project), `weergaven`, of ontbreekt (een
  gewoon project, "model"). De tool weet zo zelf dat iets een weergaveproject is.
- **Versie**: alleen bij profielen en weergaven (`project.versie`). Besluit Mark 22-11 (keuze A):
  de versie gaat alleen omhoog bij **uitbrengen** door de beheerder; daartussen is het een concept
  ("0.3.0 + concept"). Een project dat de tool uit de code maakt (*Open het weergaveproject / het
  sidecar-project van de tool*), krijgt de versie van de Studio: release en projecten gaan samen.
- **Gebruikt**: bij elk bewaren noteert de kop wat er geladen is — een model `{profielen,
  weergaven}`, een weergaveproject `{profielen}` (de koppeling noemt elementtype-id's), een
  profielenproject niets (het M3 is nog code). Elk is `{bron: "code", versie}` of `{bron:
  "project", id, naam, versie, concept}`. Standaard is dat de code; *Laad de weergaven/profielen
  uit dit project in de tool* zet het open project als geladen, als concept (er is nog geen
  uitbrengen).
- **Waarschuwing bij het openen** (importeren, van de server, *Open … van de tool*): wijkt
  `gebruikt` af van wat er nu geladen is, dan een melding ("weergaven: gemaakt met 0.3.0 uit
  Omnium weergaven, nu uit de code (Studio 0.47.0)"); het project opent gewoon. Code tegenover code
  in een andere Studio-versie waarschuwt niet: dat doen de profielversies per profiel al.
- **Project → Projectinformatie…** toont soort, versie, wat er nu geladen is en wat bij het laatste
  bewaren genoteerd stond.
- `normaliseerProjectData` laat `soort`, `versie` en `gebruikt` in de kop staan (voorheen alleen id
  en naam). Tests: `projectGebruik.test.js`, e2e `74-studio-projectkop-gebruikt`.

**Stap 6, het lokale deel (gebouwd 22-11): starten uit het project** (`studio/startUitProject.js`).

- Na *Laad de weergaven/profielen uit dit project in de tool* vraagt de Studio: **ook bij het
  starten gebruiken?** (in deze browser). Zo ja, dan bewaart hij het model (elementen en
  diagrammen) met de kop in IndexedDB, per soort één stand.
- **Bij het starten** (`studio/activities/index.jsx`) zet de Studio die standen in de tool: eerst de
  profielen (`zetProfielenInDeTool`), dan de weergaven (`zetWeergavenInDeTool`; de koppeling noemt
  elementtypen van de profielen). Per soort apart; lukt het niet, dan blijft voor die soort de code
  gelden en volgt een melding. `gebruikt` in de projectkop noemt dan het project, als concept.
- **Terug naar de code**: *Weergave → Start weer uit de code (weergaven)* en *Profiel (M3) → Start
  weer uit de code (profielen)*; vanaf de volgende keer (of na een herlaad).
- **Projectinformatie** toont per soort ook waarmee de Studio start.
- Dit wordt de "laatst opgehaalde versie" uit het besluit van 21-11 zodra de centrale plek er is
  (stap 5; voorstel en open vragen in het plan, §8).
- Tests: `startUitProject.test.js`; e2e `74-studio-projectkop-gebruikt` (bewaren, herladen: de tool
  tekent met de bewaarde vorm; zonder stand weer de code).

**Stap 9, eerste deel (gebouwd 22-11): het profiel is een container** (`studio/activities/profielContainer.js`).

Mark 22-11: het M3 definieert *Profiel* als container, met de vorm map, zoals het domein (package)
in het canonieke model; de diagrammen zijn views, het model is één.

- **M3-taal 1.1.0** (`profielOntwerp.js`): elementtype *Profiel* (`profielDef`, «profiel», vorm
  package, `containerVoor: bevat`, `uitwerking`) met de DiagramType-eigenschappen (`m3:*`), en de
  lijn *Bevat (profiel)*. De hiërarchie is `[bevat, compositie]`: in de boom hangt een elementtype
  onder zijn Profiel, een compartiment- en veldtype onder zijn elementtype.
- **Lidmaatschap** (`ledenVan`): wat het Profiel `bevat`, wat daaraan hangt via ◆, en de knopen op
  zijn views (`diagram.profiel`), zodat wat je op een view tekent meteen meetelt.
- **Kop**: `m3Profiel`, `shapeSets` en `typeWeergave` staan op het Profiel-element, niet meer op het
  diagram. Het paneel *Shape-sets* schrijft bij een view naar het Profiel.
- **JSON** is een afgeleide, alleen-lezen eigenschap van het Profiel (inspector, met kopieerknop;
  Mark: niet bewerken, te veel constraints). De afgeleide-eigenschappen-hook krijgt nu ook
  `diagrams` mee; een regel met `blok: true` toont als schuifbaar blok.
- **Sidecar-project**: per profiel een Profiel-element in de map Profielen, zijn diagram eronder
  (uitwerking); geen submap per profiel meer. Laden (`kernenUitProject`) maakt één profiel per
  Profiel, hoeveel views het ook heeft; *Activeer profiel* op een view activeert het hele Profiel.
- Een oud project (profiel op het diagram) laadt nog zoals voorheen.
- Tests: `profielContainer.test.js`, `sidecarProject.test.js`, render-svc `sidecar.test.mjs` (de
  rondreis van alle profielen via de container is exact); e2e `75-studio-profiel-container`.

**Stap 9, tweede deel (gebouwd 22-11): Profielen en Transformaties als zicht op één project**
(`studio/activities/projectZicht.jsx`, `studio/boomZicht.js`).

Mark 22-11: één profielen- en transformatieproject; de activiteiten blijven gescheiden, elk met een
gefilterde boom.

- **Profielen** en **Transformaties** (onderaan de balk, groep beheer) zijn de Modelleren-host
  (tabs, canvas, eigenschappen, menu's) met een **zicht** op de boom: alleen de mappen waarin iets
  van hun taal staat (met de voormappen), en daarin alleen de diagrammen en elementen van die taal
  (Profiel (M3) resp. Transformatie). Het zicht filtert alleen; model en structuur blijven gelijk.
  Modelleren toont nog steeds alles.
- De kop van het zicht noemt het open project en zijn versie. Is dat geen profielen- en
  transformatieproject (soort `profielen`), dan zegt hij dat, met de knop *Open het profielen- en
  transformatieproject* (als eigen project). Profielen heeft de knop *Laad in de tool*,
  Transformaties de knop *Proefdraaien…*.
- De oude ingangen staan standaard niet meer in de balk (via Ga naar en de balkinstellingen nog
  bereikbaar): de JSON-editor *Profiel-editor* (stond al uit), het *Profiel-ontwerp* (blijft als probeerhoek
  zonder project, Mark 23-11), en de lezer, die nu *Regelsets proefdraaien* heet.
- Tests: `boomZicht.test.js`; e2e `76-studio-profielen-transformaties-zicht`. De e2e-tests die het
  kladblok of de lezer via de balk openden, gebruiken nu `kiesActiviteit` (helpers/studio.js).

Nog open: de startpagina in een zicht toont alle talen; *Beeld → Typering* schrijft nog op het
diagram; een nieuwe view krijgt nog geen plaats onder zijn Profiel.

**Stap 5 (gebouwd 23-11, nog niet uitgebracht): de centrale plek.** Besluiten Mark 22-11: de
centrale is app, andere instanties lezen met een leestoken, een release pint exact vast, een
klant-centrale is een spiegel (plan §8).

- **Server** (`handlers/studio_centraal.go`, tabel `studio_project_uitgaven`, model
  `StudioProjectUitgave`):
  - `POST /api/studio/projecten/:id/uitbrengen {versie, inhoud, totVolgnummer, notitie?, ouders?}`
    (rol beheerder): het werkbestand wordt een **onveranderlijke** versie, met de versie in de
    projectkop en zonder `concept`. Ook de kop van het project zelf krijgt het nummer (rooktest
    23-11: de kop gaat niet als operatie mee). Geweigerd (409, `reden`): `achterstand` (het werkbestand mist
    operaties), `versie_niet_hoger` (bestaat al, of past op geen lijn; zie stap 10),
    `ander_project` (de hoofdlijn komt uit één project per soort), `spiegel`.
  - Elke versie noemt vanaf de eerste haar **ouders** (stap 10): zonder opgave de hoogste vorige.
  - `GET /api/studio/centraal` (de versies, zonder inhoud) en `GET /api/studio/centraal/:soort/:versie`
    (met inhoud), voor iedereen die is ingelogd. Alleen profielen en weergaven; modelprojecten
    hebben eigen routes en eigen leesrecht (hieronder).
  - Een uitgave blijft bestaan als het project wordt verwijderd.
- **Uitgaven van een modelproject** (plan *Gebruikte projecten* §16, fase 4; besluiten Mark 11-12;
  server gebouwd 11-12, `handlers/studio_centraal_model.go`). Een project zonder soort in de kop
  (een bibliotheek, gegevenstypen) brengt uit met dezelfde `POST …/uitbrengen`, plus `index`
  (`docs/api/studio-uitgave-index.schema.json`, `"formaat": 1`).
  - **Eigen versielijn per bibliotheek**: kolom `lijn` in `studio_project_uitgaven` (sleutel
    (soort, lijn, versie)) en tabel `studio_uitgave_lijnen`. De lijn is een vast id: bij de eerste
    uitgave het id van het project, dat het **hoofdproject** van de lijn wordt. De versiegraaf
    (hoofdlijn, onderhoud, terugmergen) geldt per lijn. Een onderhoudsversie mag uit een ander
    project, maar alleen van wie ook het hoofdproject mag beheren. De beheerder kan een ander
    hoofdproject aanwijzen (`PUT /api/studio/centraal/model/:lijn/hoofdproject {projectId}`).
  - **Uitbrengen** mag wie het project mag **beheren** (eigenaar of beheerder), ook op een
    spiegel (de lijn is dan van die instantie). Een uitgebracht modelproject is **geen** centraal
    project: de eigenaar blijft het bewerken (`studio_centraal_rol.go` telt alleen profielen en
    weergaven). De server controleert de index (verplichte velden, en elk element-id staat in het
    werkbestand; anders 400 met `reden: "index"`), bewaart hem als één JSON
    (`studio_uitgave_index`) en zet elk element van het werkbestand in een eigen rij
    (`studio_uitgave_elementen`), zodat het op id te halen is zonder het werkbestand uit te pakken.
  - **Lezen**: `GET /api/studio/centraal/model/:lijn` (versies), `GET …/:versie/index` (ETag
    `"<lijn>@<versie>"`, `Cache-Control: private, immutable`, 304 bij `If-None-Match`),
    `POST …/:versie/elementen {ids: ["<profielId>::<id>", …]}` (hooguit 500 ids, anders 400 met
    `max`; onbekende ids ontbreken) en `GET …/:versie` (de volledige uitgave met inhoud en index,
    voor een spiegel).
  - **Leesrecht**: wie het hoofdproject mag lezen. Is het verwijderd, dan de toegang die bij de
    laatste uitgave is vastgelegd (eigenaar en toegangsrijen, kolommen `eigenaar` en `toegang`).
    Geen recht of geen lijn → 404 met `reden: "geen_lijn"` (geen 403: een privéproject lekt niet
    uit); onbekende versie → 404 `geen_versie`.
  - **Spiegel**: een lijn die hier niet bestaat, haalt de API bij de centrale met haar leestoken en
    bewaart een opgehaalde versie, met index en element-rijen. De centrale toetst het
    **leestoken-account** van de instantie; wat dat account mag lezen, krijgt elke ingelogde
    gebruiker van de spiegel (per instantie, niet per gebruiker). Geef dus op de centrale het
    lezer-account van die instantie leesrecht op het project.
  - Nog niet: voorstellen van een andere instantie aan de eigenaar (eigen ontwerp), en een
    rebuild die een gepinde uitgave met gegevenstypen leest (fase 5).
- **Andere instanties en spiegels**: zet `CENTRAAL_URL` (het adres van app, zonder `/api`) en
  `CENTRAAL_TOKEN`. Het leestoken is een persoonlijk API-token van een account met de rol *lezer*
  op app, één account per instantie (*Mijn API-tokens*). De API haalt een gevraagde versie dan bij
  de centrale en bewaart haar (onveranderlijk, dus veilig); de lijst toont ook wat daar staat. Een
  spiegel brengt niet uit. De Studio kent het token niet: hij vraagt alles aan zijn eigen API.
- **Gebruikers van een andere instantie op de centrale** (plan 30-11, in opbouw): de centrale
  aanvaardt een instantiebewijs en kent zo iemand als `naam@instantie`, alleen voor de
  Studio-projecten. Een instantie geeft zo'n bewijs af aan een gebruiker met de permissie "mag
  naar de centrale" (`POST /api/centraal/bewijs`). Zie AUTH_DEVELOPER_GUIDE §11 (*Gebruikers van
  een andere instantie*).
- **Een project op de centrale openen** (stap 4, gebouwd 30-11): *Project → Open van de centrale…*
  staat in het menu als de instantie aan een centrale hangt (`GET /api/centraal/toegang`). De lijst
  en het project komen rechtstreeks van de centrale; het project blijft daar staan, een branch ook.
  - **Herkennen**: de titelbalk toont `naam · centrale`, het menu `centrale v… · live`.
  - **Routering**: het open project draagt `opCentrale`. `roep` in `activities/projectSync.js`
    stuurt elke aanroep voor dat project-id naar de centrale, met `Authorization: Bearer omi_…`
    en zonder cookies. Een aanroep zonder project-id (de lijst) of voor een ander project kiest
    met `opCentrale(() => …)`. Buiten `/api/studio/projecten` gaat er nooit iets naar de centrale.
  - **Bewijs**: `sync/centrale.js` bewaart het in het geheugen (niet in localStorage), vernieuwt
    het een minuut voor het verloopt en haalt na een 401 van de centrale één keer een vers. Bij
    uitloggen is het weg.
  - **Live kanaal**: `EventSource` kan geen `Authorization`-header sturen. Voor een centraal
    project leest `sync/sseStroom.js` het kanaal met `fetch` als stroom en verbindt zelf opnieuw.
  - **Versiebewaking** (stap 5, gebouwd 30-11): elk verzoek aan de centrale draagt de versie van
    deze Studio (`X-Omnium-Studio`, uit `package.json`). Vraagt de centrale een nieuwere, dan is
    alles daar alleen-lezen: één melding, een regel in het menu bij het project, en `recht` is
    `lezen`. De stand staat in `projectSync.js` (`studioTeOudVoorCentrale()`).
  - **Permissie geven** (stap 6, het lokale deel, gebouwd 30-11): in *Gebruikers* staat bij elke
    gebruiker het vinkje *naar de centrale* (`PUT /api/gebruikers/:id/centraal`), alleen als de
    instantie aan een centrale hangt. E2E `83-studio-gebruikers-centrale.spec.js`.
  - **Beheer op de centrale** (rest van stap 6, gebouwd 30-11): `sync/centrale.js`
    `centraleInstanties()` leest `GET /api/centraal/instanties`. *Gebruikers* toont het blok
    *Instanties* (naam, hoogste rol, laagste Studio-versie). Het toegangspaneel
    (`ProjectToegang.jsx`, regels in `toegangSubject.js`) herkent `naam@instantie`, meldt een
    instantie die niet gekoppeld is, en heeft per instantie de knop *+ iedereen van …* (`*@instantie`).
    E2E `84-studio-centrale-instanties.spec.js`.
  - **Nog niet**: wat de eigen server met een project doet (rebuild, werkplaats, EA-import) werkt
    niet voor een project op de centrale (plan §6a).
  - Tests: `sync/centrale.test.js`, `sync/sseStroom.test.js`,
    `activities/projectSyncCentrale.test.js`, e2e `82-studio-open-van-centrale.spec.js`.
- **Studio**:
  - *Project → Breng versie uit…* (profielen- of weergaveproject op de server): eerst de outbox
    leeg, dan minor/patch/major na de laatst uitgebrachte (eerste: 1.0.0, of 0.1.0), een notitie; de
    projectkop krijgt het nummer.
  - *Project → Centrale versies…*: de versies met ouders, wie en wanneer, en wat deze Studio
    vastpint; een versie in de tool laden (tot een herlaad) of als project openen.
- **Vastpinnen**: `web/vite/src/studio/centraalVersies.js` noemt per soort de versie waarmee deze
  build start (`null` = de code; zo staat het nu). Bij het starten
  (`startUitProject.js`, `pasStartToe`) geldt per soort:
  1. een lokale keuze in deze browser (een concept);
  2. anders de vastgepinde versie, opgehaald en lokaal bewaard als reserve;
  3. lukt ophalen niet, dan de laatst opgehaalde kopie van dezelfde versie;
  4. anders de code, met een melding.
- **Tests**: Go `handlers/studio_centraal_test.go` (zuiver, en tegen PostgreSQL: uitbrengen,
  achterstand, ouders, ophalen, en de spiegel tegen een nep-centrale met leestoken); unit
  `centraal.test.js` en `startUitProject.test.js`; e2e `77-studio-centrale-versies`.

Nog open voor stap 5:
- de eerste versies echt uitbrengen op app en vastpinnen;
- de leesaccounts en tokens per instantie (Fundament, pf) aanmaken en `CENTRAAL_*` zetten;
- de transformaties uit het project laden bij het starten (nu alleen profielen en weergaven);
- interne voorstellen van een klant-centrale.

**Stap 9, derde deel (23-11): ordening in mappen; transformaties in, tussen en uit.** Mark 23-11:
nu een profiel een container is, kun je er mappen omheen zetten; en een transformatie is altijd
*in* (van buiten naar een of meer M1's), *tussen* (M1 → M1) of *uit* (M1 → buiten), en binnen die
indeling een container. Het sidecar-project (`studio/sidecarProject.js`) ziet er nu zo uit:

```
Profielen
  UML / Statisch, Dynamisch · Gegevensmodellering · Architectuur · Schema's · Business · UI ·
  Linked data · SysML · Plumbing · Overig          (studio/profielGroepen.js)
    Profiel <naam>   (container in de M3-taal, met zijn diagrammen als views)
Transformaties
  In · Tussen · Uit
    «transformatie»  (container: uitwerking in het profiel Transformatie 1.1.0)
      bron, doel     (eigen elementen per transformatie, niet gedeeld)
      diagram        bron → transformatie → doel
```

- De **indeling van de profielen** is een eerste voorstel (Mark denkt erover na). Niet door Mark
  genoemd en door Claude ingedeeld: Canoniek datamodel bij Gegevensmodellering, SysML en
  Requirements als eigen groep. Een profiel zonder groep (een eigen profiel) komt in *Overig*.
  Statisch/dynamisch is nu een map, nog geen eigenschap van het profiel (BACKLOG PROF-2).
- Het **profiel Transformatie** staat nu ook in het project (Plumbing), om te bekijken en te
  bewerken; net als het M3 laadt het niet uit het project in de tool.
- De **richting** van een regelset heet nu `in`, `tussen` of `uit` (was import, export en
  inrichting; oude waarden lezen als de nieuwe, `normaliseerRichting`). Tussen is nog leeg: OAS →
  canoniek en SHACL ↔ canoniek zijn nog code, geen regelset.
- De eerste uitgebrachte versie wordt voorgesteld als **1.0.0** (0.1.0 blijft te kiezen).
- Het **overzicht in Modelleren** (geen open diagrammen: "begin met een nieuw diagram") volgt dezelfde
  groepen, op het bovenste niveau (UML in één groep; `overzichtPerGroep`).
- Tests: `profielGroepen.test.js`, `sidecarProject.test.js`, `regelsetModel.test.js` (rondreis als
  uitwerking voor elke ingebouwde regelset), e2e 68, 72, 76.

**Stap 7 (gebouwd 23-11): de rol ontwerper.** Een **centraal project** is het profielen- of
weergaveproject waarvan op deze instantie een versie is uitgebracht. Zijn MAIN is van de
beheerder (`handlers/studio_centraal_rol.go`):

| Wie | Op MAIN van een centraal project | Branch maken | In de eigen branch | Samenvoegen naar MAIN | Uitbrengen |
|---|---|---|---|---|---|
| lezer, modelleur | lezen | nee (403 `centraal_ontwerper`) | — | nee | nee |
| ontwerper, bouwer | lezen (ook als eigenaar) | ja | ja (eigenaar) | nee | nee |
| beheerder | alles | ja | ja | ja | ja (alleen vanaf MAIN) |

- Het mechanisme is één regel: `projectRechtVan` topt het recht op zo'n MAIN af tot *lezen* voor
  wie geen beheerder is. Daardoor weigeren PUT, POST …/ops, samenvoegen (dat schrijven op de ouder
  vraagt) en verwijderen vanzelf (403, `reden: "centraal"`, met uitleg), en tonen de lijst en de
  projectmeta `recht: "lezen"` en `centraal: true`.
- Vóór de eerste uitgebrachte versie is een project nog niet centraal; de server kijkt niet in de
  blob (de soort in de kop), want elke operatie gaat door deze controle.
- Uitbrengen vanaf een branch wordt geweigerd (409 `branch`): eerst samenvoegen.
- De Studio meldt bij het openen van zo'n MAIN met alleen leesrecht dat je als ontwerper in een
  branch werkt (rechtsklik op een map → *Branch maken…*).
- Tests: Go `studio_centraal_rol_test.go` (de regel; en tegen PostgreSQL: eigenaar-ontwerper wordt
  lezer na uitbrengen, modelleur mag geen branch, ontwerper wel en schrijft erin, uitbrengen vanaf
  een branch geweigerd); e2e `78-studio-centraal-ontwerper`.
- Een release van de API is nodig (geen schemawijziging).

**Stap 8 (gebouwd 23-11): klantaanpassingen als delta.** Besluit Mark 22-11: van een klant
bewaren we alleen de **delta** op de vastgepinde basisversie; de klantversie is basis + delta.

- **De delta** (`web/vite/src/studio/takken/klantDelta.js`, puur): een lijst eenheden, dezelfde
  als bij het samenvoegen van een branch (element, diagram, map, plaatsing, bundel,
  kruisverband, koppelsoorten, marks, en de kop van een profiel), per eenheid de waarde van de
  klant of `weg`. Geen operaties: basis + delta (`pasDeltaToe`) gaat zonder stores, overal.
- **Op een nieuwe basis** (`zetOpNieuweBasis`): per eenheid **past** (de basis liet haar staan, of
  veranderde andere velden van hetzelfde element), **botst** (de basis veranderde hetzelfde
  anders; de beheerder kiest basis of klant) of **al opgenomen** (de nieuwe basis heeft de
  wijziging zelf; ze valt uit de delta). Het samenvoegen zelf is `voegSamen`, per veld. Een
  delta kan zo leeg worden: dan gebruikt de klant de centrale versie.
- **Server** (`handlers/studio_klantaanpassing.go`, tabel `studio_klant_aanpassingen`,
  onveranderlijk): `POST /api/studio/klantaanpassingen {klant, soort, versie, basisVersie, delta,
  notitie}` (beheerder, ook op een spiegel; de basisversie moet hier staan; versie hoger dan de
  vorige van die klant en soort, die als ouder meegaat); `GET /api/studio/klantaanpassingen` en
  `…/:klant/:soort/:versie` (met delta). De server speelt niets af.
- **Studio** (`activities/klantActies.jsx`):
  - *Project → Klantaanpassing vastleggen…*: in een geopende centrale versie (of klantversie)
    is de delta wat er anders is dan de basisversie uit de projectkop; klant, versie, notitie.
  - *Project → Klantaanpassingen…*: de klantversie openen als project of in de tool laden, of
    de aanpassing **op een nieuwe basis zetten** (verslag past/botst/al opgenomen, keuze bij een
    botsing, vastleggen als nieuwe versie op de nieuwe basisversie).
  - Een gegenereerde klantversie draagt `klant: {naam, versie}` in de projectkop.
- Tests: `klantDelta.test.js` (heen en terug, past/botst/opgenomen, per veld, leeg worden),
  Go `studio_klantaanpassing_test.go` (ook tegen PostgreSQL), e2e `79-studio-klantaanpassing`
  (een net geopende centrale versie geeft een lege delta: geen schijnverschillen).
- Release: nieuwe tabel `studio_klant_aanpassingen` (de API maakt hem bij het starten aan;
  schemawijziging ja, additief; geen rebuild).

Nog open voor stap 8: starten met een klantversie (pin = basisversie + klantaanpassing, bv. per
instantie in de configuratie), keuze per botsing in plaats van één keuze voor alle, en de
"interne voorstellen" van een klant-centrale (§8).

**Stap 10 (gebouwd 23-11): de versiegraaf.** Mark 22-11: geen stamboom maar een graaf van
uitgebrachte versies, liefst lineair, met forks en terugmergen; nummering volgens het voorstel van
22-11 (semver per lijn, een nummer komt één keer voor).

- **Regels bij uitbrengen** (`handlers/studio_versiegraaf.go`, zuiver en getest):
  - *hoofdlijn*: hoger dan alle vorige; ouder de hoogste; alleen vanuit het project van de
    hoogste versie (één hoofdproject per soort);
  - *onderhoud*: een patch op een oudere lijn X.Y die al een versie heeft, hoger dan de hoogste
    in die lijn (0.4.1 terwijl de hoofdlijn op 0.5.0 staat); ouder de hoogste in die lijn; mag
    vanuit een eigen project. Een nieuwe minor of major onder de hoofdlijn bestaat niet;
  - *terugmergen*: hooguit twee ouders, die bestaan en lager zijn (0.6.0 na 0.5.0 en 0.4.1).
  - Het antwoord noemt de `lijn` (hoofd of onderhoud).
- **Studio** (`studio/versieGraaf.js` puur, `activities/VersieGraafDialoog.jsx`):
  - *Project → Versiegraaf…*: per soort de graaf (kolom = volgorde van uitbrengen, rij = lijn,
    gestippeld = de tweede ouder), met de vastgepinde versie en het aantal klantaanpassingen per
    basisversie; per oudere lijn *Onderhoudslijn X.Y.x starten*: een eigen project op de server
    (`<project>-X-Y`, kop `onderhoudslijn: "X.Y"`) met de inhoud van de hoogste versie in die lijn.
  - *Breng versie uit…* in een onderhoudsproject: alleen de volgende patch op die lijn. In het
    hoofdproject: vraagt bij reparaties die nog niet in de hoofdlijn zitten of er een is
    opgenomen; dan gaan twee ouders mee.
- **Hersteld**: een project dat je van de server opende, verloor zijn kop (soort, versie): het
  werd als modelproject gezien. Nu blijft de kop staan (ook `klant` en `onderhoudslijn`, ook bij
  importeren).
- Tests: Go `studio_versiegraaf_test.go` (regels; en tegen PostgreSQL: onderhoud uit een eigen
  project, hoofdlijn daaruit geweigerd, merge met twee ouders); unit `versieGraaf.test.js`,
  `projectSync.test.js` (kop); e2e `80-studio-versiegraaf`.
- Release: nieuwe API (geen schemawijziging) en Studio.

Nog open voor stap 10: de reparatie inhoudelijk overnemen in het hoofdproject (nu doet de
beheerder dat zelf en noemt haar daarna als tweede ouder; kan met de delta-machinerie van stap 8:
de delta van 0.4.0 → 0.4.1 op de huidige stand zetten), en een graaf die ook branches (concepten)
en releases (welke instantie pint wat) laat zien.

**Na de stappen**: een wrap-up met de besluiten van 21–23-11 als ADR's (BACKLOG ADR-1).

## Activiteit Transformaties: regelsets bekijken en proefdraaien (2026-11-18)

Onderaan de activiteitenbalk (groep beheer, preview). Een regelset is M2: hoe elk model in taal A
in taal B of in een extern formaat uitkomt. De activiteit is een **lezer** over de regelsets uit de
catalogus (`transformatie/regelsetCatalogus.js`); bewerken en bewaren komen later (backlog TRANS-1,
`TRANSFORMATIES.md` §9.5 en §9.6).

**Een regelset als model (18/19-11).** Het profiel *Transformatie* (in Modelleren; een M2 zoals
elk ander) is de taal waarin je een regelset schrijft: een element «transformatie» met zijn regels
in volgorde, tussen een bron en een doel («taal» voor een profiel, «formaat» voor een extern
formaat). *Transformatie → Laad de ingebouwde regelsets* zet ze op een diagram; *Transformatie →
Meld de transformaties van dit diagram aan* geeft de getekende versie aan de catalogus (vindplaats
`model`), zodat je haar hier ziet en proefdraait. Zie `TRANSFORMATIES.md` §9.0 en §9.8.

- **Links** de regelsets, ingedeeld op richting: *Import* (extern formaat → model), *Export*
  (model → extern formaat) en *Inrichting* (model → artefact voor een component). Per regelset het
  aantal regels (of "instellingen"), de versie en de vindplaats.
- **Rechts** de gekozen regelset: de kop, de uitkomst van de validator, *Proefdraaien* en de regels
  in volgorde. De volgorde is de voorrang: per bron-item wint de eerste regel die past.
- **Proefdraaien**: plak een bron (Mermaid, BPMN-XML, DMN-XML) of kies een map of het hele model
  (use case). De uitkomst toont de telling, de bron-items zonder regel, per regel de treffers, de
  meldingen, en wat er gemaakt zou worden. Er wordt niets in het model geschreven.
- Een regelset met **instellingen** is de stand van een schrijver (BPMN voor GZAC, de
  GZAC-dossierbundel, het zaaktype). Die toont de activiteit als **paneel**
  (`vormen/SchemaPaneel.jsx`): in groepen, met een schakelaar voor ja/nee, tabellen voor attributen
  en regellijsten, en gekleurde placeholders in sjabloonwaarden; alleen-lezen, met de JSON eronder.
  Proefdraaien kan bij instellingen niet. Voor objecttype, formulier en ODRL zijn de regels te lezen; hun
  proefbron volgt.

Een regelset toevoegen aan de view: meld hem aan in `studio/activities/regelsetsIngebouwd.js`
(`registreerRegelset`), met een `proef` als hij één bron heeft.
