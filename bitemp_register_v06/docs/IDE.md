# IDE — Online Metamodel-ontwerp omgeving

> Doelstelling: een Eclipse-achtige IDE-shell rondom de bestaande UML editor,
> met dockbare vensters, een project browser tree, multi-diagram tabs, en
> gecentraliseerd state management. Alleen voor metamodel-ontwerp, niet voor
> inhoudelijke data-entry.

## Architectuur

```
┌────────────────────────────────────────────────────────────────┐
│  FlexLayout Shell  (flexlayout-react)                          │
├──────────┬─────────────────────────────┬───────────────────────┤
│ Project  │  Diagram Tabs               │  Details Panel        │
│ Browser  │  ┌─────────┬──────────┐     │  (bewerkbaar          │
│ (react-  │  │ Diag. 1 │ Diag. 2  │    │   properties form)    │
│ arborist)│  ├─────────┴──────────┤     │                       │
│          │  │ React Flow Canvas  │     │                       │
│ Domeinen │  │ (bestaande node-   │     │                       │
│ ├ Elem.  │  │  componenten)      │     │                       │
│ └ Diag.  │  └────────────────────┘     │                       │
└──────────┴─────────────────────────────┴───────────────────────┘
│  Zustand Stores: useModelStore + useUIStore                    │
└────────────────────────────────────────────────────────────────┘
```

Alle panels zijn verplaatsbaar, resizable en dockable (Eclipse-stijl via FlexLayout).

## Technologiekeuzen

| Library              | Versie  | Doel                                         |
|----------------------|---------|----------------------------------------------|
| `flexlayout-react`   | ^0.7    | Docking window manager (tabs, splits, resize)|
| `react-arborist`     | ^3.4    | Tree view voor project browser               |
| `zustand`            | ^5.0    | State management met `persist` middleware     |
| `zundo`              | latest  | Undo/redo temporal middleware voor Zustand     |
| `@xyflow/react`      | ^12     | React Flow (bestaand, voor diagram canvas)   |

### Waarom deze keuzen?

- **FlexLayout** i.p.v. zelf bouwen: bewezen Eclipse-stijl docking met serialiseerbaar layout model. Persistentie in localStorage is ingebouwd.
- **react-arborist** i.p.v. MUI TreeView: virtualisatie uit de doos, drag & drop support, betere performance bij 100+ nodes.
- **Zustand** i.p.v. Redux: lichter, minder boilerplate, `persist` middleware voor auto-save, past bij de bestaande codestijl van het project.

## Ontwerpbeslissingen

1. **Wrapper-aanpak**: de IDE leeft in `web/vite/src/ide/` en `web/vite/src/store/`, *niet* in de `uml-editor/` subtree. Bestaande node-componenten (EntiteitNode, GegevensElementNode, etc.) worden hergebruikt via imports, niet gekopieerd of gewijzigd.
2. **EditorV2 blijft intact**: de bestaande `/editor-v2` route werkt ongewijzigd. De IDE is een volledig nieuwe route (`/ide`).
3. **Element/diagram-scheiding**: posities zitten in diagrammen, niet in elementen. Eén element kan op meerdere diagrammen voorkomen.
4. **Lokale persistentie eerst**: Zustand `persist` → localStorage. Database-sync en multi-user is een latere fase.
5. **V3 model format**: wordt gebruikt als import/export formaat. De IDE werkt intern met een flat `Record<id, element>` voor snelle lookups.

## Bestandsstructuur

```
web/vite/
├── ide.html                     # Entry point
├── src/
│   ├── store/
│   │   ├── useModelStore.js     # Zustand: elementen, edges, diagrammen, domeinen
│   │   ├── useUIStore.js        # Zustand: selectie, clipboard, actief diagram
│   │   └── adapters.js          # V3 ↔ Store transformatie
│   ├── ide/
│   │   ├── layoutConfig.js      # FlexLayout model + tab management
│   │   ├── ProjectBrowser.jsx   # react-arborist tree + zoek + sync
│   │   ├── BrowserContextMenu.jsx # Rechtermuisklik-menu
│   │   ├── DiagramCanvas.jsx    # React Flow wrapper (per diagram, met sync)
│   │   ├── DetailsPanel.jsx     # Bewerkbaar properties panel (inline-edit)
│   │   ├── ActionDialog.jsx     # Publiceer/Rebuild/Pub+Rebuild modale dialoog
│   │   └── ide-diagram.css      # Scoped dark theme voor diagram
│   └── pages/
│       └── IdePage.jsx          # Hoofd-IDE pagina met toolbar + FlexLayout
```

## Data-architectuur

### Zustand Model Store (`useModelStore`)

```
{
  elements: Record<id, {          // Flat lookup — alle types door elkaar
    id, naam, type, domein,
    data: { ...type-specifiek }
  }>,
  structuralEdges: [{             // Entiteit → GE/Relatie verbindingen
    id, source, target, data
  }],
  diagrams: Record<diagramId, {   // Visuele representaties
    id, naam, domein,
    nodes: [{ elementId, position }],
    edges: [{ id, source, target, type, data }],
    viewport: { x, y, zoom }
  }>,
  domains: string[],              // Gesorteerde domeinnamen
  domainMeta: Record<string, {    // Metadata per domein
    beschrijving, kleur, prefix
  }>,
  modelMeta: { bron, build_versie, go_module, id, indiener, versie }
}
```

Persist-key: `"ide-model-store"`, partialiseert naar elements + structuralEdges + diagrams + domains + domainMeta + modelMeta.

### Zustand UI Store (`useUIStore`)

Niet gepersisteerd. Bevat: `selectedElementId`, `selectedEdgeId`, `activeDiagramId`, `actiefDomein`, `clipboard`.

### V3 ↔ Store adapter (`adapters.js`)

- `v3ModelNaarStore(v3Full)` → converteert hiërarchisch V3 JSON naar flat store format. Maakt automatisch een "Overzicht" diagram aan met posities uit de V3 elementen.
- `storeNaarV3Model(state)` → inverse: converteert flat store format terug naar V3 JSON. Gebruikt structuralEdges om GE's en relaties bij hun parent-entiteit te nesten. Behoudt posities uit het overzicht-diagram en edge-handles voor roundtrip-fidelity.
- `exportStoreAsJson(state)` → IDE-native JSON export (`_format: "ide-v1"`).
- `importStoreFromJson(json)` → laadt IDE-native JSON.

## Fasen & Status

### Fase 1: Fundament ✅

| Component            | Status | Beschrijving                                        |
|----------------------|--------|-----------------------------------------------------|
| Zustand stores       | ✅     | useModelStore + useUIStore met persist               |
| V3→Store adapter     | ✅     | Converteert V3 model naar flat store format          |
| FlexLayout shell     | ✅     | 3-panel layout: browser, diagram, details            |
| Project Browser      | ✅     | Domein-gegroepeerde boom, inklapbaar, dark theme     |
| Diagram Canvas       | ✅     | React Flow met alle bestaande node/edge types        |
| Details Panel        | ✅     | Read-only properties weergave                        |
| Entry point + routing| ✅     | `/viz/react/ide.html` + route in App.jsx             |
| Layout persistentie  | ✅     | FlexLayout serialiseert naar localStorage            |
| Model persistentie   | ✅     | Zustand persist → localStorage auto-save             |
| Toolbar              | ✅     | Herlaad, Nieuw diagram, Importeer, Exporteer knoppen |
| Dark theme           | ✅     | Donkere IDE-shell met lichte nodes (EditorV2-stijl)  |

### Fase 2: Browser ↔ Diagram interactie 🔜

| Component                | Status | Beschrijving                                        |
|--------------------------|--------|-----------------------------------------------------|
| Zoekbalk in browser      | ✅     | Filter-input bovenaan; matcht op elementnaam         |
| Browser→Diagram sync     | ✅     | Klik in browser → node selecteert + centreert op diagram |
| Diagram→Browser sync     | ✅     | Klik op node in diagram → browser opent parent-takken en scrollt naar element |
| Rechtermuisklik-menu     | ✅     | "Toon op diagram", "Toon details", "Kopieer ID", "Open diagram", "Nieuw diagram" |
| Drag & drop browser→diag | ✅     | Native HTML5 drag/drop met drag ghost en `application/ide-element` payload |
| Verbindingen tekenen     | ✅     | ENT→GE / ENT→relatie en dependency-edges kunnen direct op het canvas getrokken worden |
| Uitlijnen/alignment      | ✅     | Toolbar + contextmenu voor uitlijnen en verdelen      |
| Edge selectie/contextmenu| ✅     | Geklikte edge highlight zichtbaar; RC op edge → selecteer bron/doel of verwijder edge van diagram |
### Fase 2.5: Bewerkbaar Properties Panel ✅

| Component                     | Status | Beschrijving                                                    |
|-------------------------------|--------|----------------------------------------------------------------|
| Element properties bewerken   | ✅     | Naam, domein, beschrijving, meervoud, kleur etc. inline editen |
| Velden bewerken (GE/relatie)  | ✅     | Toevoegen, verwijderen, herordenen, type/format/verplicht wijzigen |
| Enum waarden bewerken         | ✅     | Toevoegen, verwijderen, herordenen van enumeratiewaarden        |
| Edge properties bewerken      | ✅     | Rolnaam, JSON-rolnaam, momentvoorkomen, kardinaliteit           |
| Gegevenstype properties       | ✅     | Basistype en format selecteren                                  |
| Referentielijst-instantie     | ✅     | Systeemnaam en omschrijving bewerken                            |
| Afgeleide velden              | ✅     | Naam, goType, beschrijving, afleidingsregelTaal, afleidingsregel, isWeergaveVeld bewerken |
| Dynamische veld-types         | ✅     | Dropdown combineert primitieven + ✦ datatypes + ◇ enums + ▣ ref-items uit het model |
| Gegevenstype validatie        | ✅     | Pattern, min/maxLength, min/max, multipleOf, foutmelding, voorbeelden, validatieregels |
| Gegevenstype weergave         | ✅     | Placeholder, inputMask, prefix, suffix                         |
| Live doorvoering naar canvas  | ✅     | Naamwijzigingen worden direct zichtbaar op diagram-nodes        |

Het Details Panel is nu een volledig bewerkbaar inline-formulier. Tekstvelden worden
bijgewerkt bij blur of Enter; checkboxes en dropdowns werken direct. Wijzigingen gaan
via de Zustand store en zijn daarmee automatisch gepersisteerd in localStorage.
### Fase 3: Multi-Diagram �

- ✅ Nieuw diagram aanmaken via browser/toolbar
- ✅ Bestaand diagram opnieuw openen hergebruikt de bestaande tab in plaats van duplicaten te maken
- Meerdere diagram-tabs naast elkaar
- Node toevoegen aan diagram ≠ element aanmaken
- Node verwijderen van diagram ≠ element verwijderen
- Diagram-scoped viewport persistentie

### Fase 4: Persistentie & API ✅

| Component                     | Status | Beschrijving                                                      |
|-------------------------------|--------|------------------------------------------------------------------|
| storeNaarV3Model()            | ✅     | Inverse adapter: flat store → hiërarchisch V3 JSON met posities  |
| V3 Export button              | ✅     | "📄 V3 Export" knop in toolbar — download als `v3-model-*.json`   |
| Publiceer naar API            | ✅     | "🚀 Publiceer" knop → POST naar `/api/schema/model` (proposed versie) |
| Rebuild (devloop)             | ✅     | "⚙️ Rebuild" knop → POST naar `/admin/rebuild/:password` (codegen + herstart) |
| Unsaved changes indicator     | ✅     | Gele "● Gewijzigd" badge in toolbar + isDirty tracking in store  |
| Dirty tracking in store       | ✅     | Alle mutatie-acties zetten `isDirty: true`, load/publish reset   |

> **Publiceer vs Rebuild**: dit zijn twee aparte functies. *Publiceer* stuurt het V3 model
> naar `/api/schema/model` als voorgestelde versie (proposed). *Rebuild* stuurt het model
> naar `/admin/rebuild/:password` voor codegen + server herstart (alleen in devloop-modus).
> Beide tonen een bevestigingsdialoog.

### Fase 5: Polish & UX ✅

| Component                     | Status | Beschrijving                                                    |
|-------------------------------|--------|----------------------------------------------------------------|
| Undo/redo                     | ✅     | Zustand temporal middleware (zundo), 50-stappen historie voor model én diagramlayout (excl. viewport) |
| Undo/redo toolbar knoppen     | ✅     | ↩ Undo / ↪ Redo knoppen in toolbar                             |
| Keyboard shortcuts            | ✅     | Ctrl+S (publiceer), Ctrl+Z (undo), Ctrl+Y/Ctrl+Shift+Z (redo), F2 (hernoemen) |
| Element hernoemen (F2)        | ✅     | Prompt-dialoog voor hernoemen van geselecteerd element           |
| Color picker                  | ✅     | HTML5 kleurkiezer + hex-input voor kleur-velden in DetailsPanel |
| Multi-select in browser       | ✅     | Ctrl+klik voor multi-selectie, multi-drag naar diagram          |
| Auto-create edges on drop     | ✅     | Bij drop op diagram: structurele edges automatisch aangemaakt als beide kanten zichtbaar zijn |
| Cross-panel live sync         | ✅     | Naamwijzigingen in DetailsPanel direct zichtbaar op canvas (via Zustand) |

### Fase 6: EditorV2-pariteit & UX-verbeteringen ✅

Naar aanleiding van een vergelijkende test van de IDE tegen EditorV2 zijn de volgende
functionaliteiten toegevoegd om feature-pariteit te bereiken en de gebruikerservaring
te verbeteren.

| Component                           | Status | Beschrijving                                                                       |
|-------------------------------------|--------|------------------------------------------------------------------------------------|
| Compositie-edges bij drop           | ✅     | Automatisch aangemaakte edges bij drop gebruiken nu `type: "metamodel"` met juiste data (rolnaam, momentvoorkomen, kardinaliteit) zodat compositie-diamanten en labels correct renderen |
| Shift-select in Project Browser     | ✅     | Shift+klik selecteert een bereik van elementen tussen de laatste klik en de huidige, aanvullend op bestaande Ctrl+klik toggle |
| Edge dubbelklik → kortste weg       | ✅     | Dubbelklik op een edge berekent de optimale handle-combinatie (top/right/bottom/left) via Euclidische afstand en past source/targetHandle aan |
| Edge types (compositie/dependency)  | ✅     | `MetamodelEdge` rendert compositie-diamant (◆) bij ENT→GE/relatie, stippellijn bij dependency, driehoekpijl bij generalisatie |
| Diagram hernoemen                   | ✅     | Rechtsklik → "✏️ Hernoem" in Project Browser + F2 sneltoets werkt nu ook voor diagrammen |
| Cross-panel sync op diagram         | ✅     | useEffect op `elements` store: wijzigingen in DetailsPanel (naam, kleur, beschrijving) worden direct doorgespeeld naar React Flow nodes |
| Rijke Publiceer-dialoog             | ✅     | `ActionDialog.jsx`: modal met versie, naam, indiener, API-base, opmerking — vervangt simpele `window.prompt` |
| Rijke Rebuild-dialoog               | ✅     | Zelfde ActionDialog: bron-selectie, wachtwoord, domein-checkboxes met alles/geen, prefix en mode per domein |
| Publiceer + Rebuild combi           | ✅     | "🚀⚙️ Pub+Rebuild" knop voert eerst publiceer uit, daarna automatisch rebuild     |
| Element-kleuren in Project Browser  | ✅     | Gekleurde stip (8×8 cirkel) naast het icoon in de boomstructuur, indien het element een kleur heeft |
| Domein als bewerkbaar element       | ✅     | Klik op domein-map in PB → DomainEditor in DetailsPanel: beschrijving, kleur, prefix. `domainMeta` in de store met `addDomain`/`removeDomain`/`updateDomainMeta` acties |

### Fase 6.5: Diagram-productiviteit & snelle creatie ✅

| Component                              | Status | Beschrijving |
|----------------------------------------|--------|--------------|
| Resizable nodes                        | ✅     | ENT, GE, REL, ENUM, TYPE en referentielijst-instanties hebben resize-handles zodra een node geselecteerd is. |
| Dikkere ENT-rand                       | ✅     | Entiteiten krijgen visueel meer nadruk door een iets zwaardere rand. |
| ENT→ENT maakt direct een REL           | ✅     | Een verbinding van entiteit naar entiteit op canvas maakt automatisch een lege relatie-representatie aan. |
| Ctrl-drag vanaf ENT → nieuw GE         | ✅     | Sleep met `Ctrl` vanaf een ENT-handle naar lege canvasruimte om snel een nieuw gegevenselement onder die entiteit te maken. |
| Twee verplaatsbare IDE-toolbars        | ✅     | De IDE heeft losse `Maken`- en `Layout`-toolbars die naar een rand gesleept kunnen worden en daar horizontaal/verticaal snappen. |
| Normaliseer + snap in IDE              | ✅     | `↔ Normaliseer relaties` en `⊞ Snap naar grid` zitten nu in de layout-toolbar én in het canvas-contextmenu. |
| Nieuwe elementen vanuit Project Browser| ✅     | Rechtsklik op een domein of entiteit om direct nieuwe entiteiten, GE's, relaties of referentielijst-sets aan te maken. |
| Versievaste export/publiceer defaults  | ✅     | Opslaan/publiceren/rebuild gebruikt nu de geladen modelmetadata (`versie`, `naam`, `beschrijving`) in plaats van een generieke fallback zoals `v3`. |
| Veld-omschrijvingen (OAS 3.1)      | ✅     | Description-invoerveld per veld in VeldEditBlock, placeholder "Omschrijving (OAS 3.1 description)…" |
| Afgeleide velden CEL expand/collapse| ✅     | Afleidingsregel-textareas hebben een ▼/▲ toggle-knop voor compact (28–36px) of uitgebreid (120px, 6 regels) |

#### Technische details Fase 6

##### ActionDialog (`ide/ActionDialog.jsx`)

Nieuwe modale dialoog-component die drie modi ondersteunt:

- `"publish"` — Publiceer-sectie: versie, naam, indiener, apiBase, opmerking
- `"rebuild"` — Rebuild-sectie: bron (dropdown), schemaVersieID, rebuildApiBase, wachtwoord, domein-checkboxes (per domein: prefix + mode) met alles/geen selectieknoppen
- `"publishAndRebuild"` — Beide secties in één dialoog

De dialoog gebruikt inline styles in het donkere IDE-thema. De Publiceer API-call stuurt:
```json
POST {apiBase}/api/schema/model?opmerking=...
{ "bron": "editor", "indiener": "ide-v1", "model": { "versie": "v3", "naam": "...", ...v3Model } }
```

De Rebuild API-call stuurt:
```json
POST {apiBase}/admin/rebuild/{wachtwoord}
{ "model": v3Model, "domeinen": [{ "naam": "register", "prefix": "a", "mode": "register" }, ...] }
```

##### berekenKortsteHandles (`DiagramCanvas.jsx`)

Brute-force berekening over 4×4 = 16 combinaties van handle-posities (top, right, bottom, left) voor source en target nodes. Per combinatie wordt het Euclidisch afstandspunt berekend op basis van nodecentrum ± halve breedte/hoogte. De combinatie met de kleinste afstand wordt als optimale sourceHandle + targetHandle teruggegeven.

##### Domain metadata (`useModelStore.js` + `adapters.js`)

Naast de bestaande `domains: string[]` is nu een `domainMeta: Record<string, { beschrijving, kleur, prefix }>` toegevoegd:

- Gepersisteerd in localStorage en in undo/redo partialize
- Acties: `addDomain(naam)`, `removeDomain(naam)`, `updateDomainMeta(naam, patch)`
- Meegenomen in IDE export/import (`_format: "ide-v1"`)
- V3 import retourneert lege `domainMeta: {}`
- ActionDialog leest `prefix` uit domainMeta voor pre-fill van rebuild-configuratie

##### Stabiliteit & undo/redo-bugfixes (2026-04-07)

Naar aanleiding van praktijktesten in de IDE zijn twee gerichte fixes doorgevoerd en gedocumenteerd:

- **Domain click crash** — In `DetailsPanel.jsx` gebruikt `DomainEditor` nu een stabiele `EMPTY_DOMAIN_META` fallback in plaats van `|| {}`. Daarmee wordt voorkomen dat de Zustand-selector bij elke render een nieuw object teruggeeft, wat eerder kon leiden tot `Maximum update depth exceeded` bij klikken op een domein zonder metadata.
- **Undo/redo voor node-verschuivingen** — In `useModelStore.js` staat de middleware-volgorde nu correct als `persist(temporal(...))`. Daarnaast neemt de temporal `partialize` nu ook de `diagrams` mee, maar expliciet **zonder** `viewport`, zodat node-posities en diagram-edges wel undoable zijn, terwijl pan/zoom geen ruis in de history geven.
- **Geen 'lege' undo-stappen meer** — De temporal-config gebruikt een `equality` check op de geprojecteerde undo-state, zodat wijzigingen die alleen `isDirty` of viewport raken geen zichtbare maar inhoudsloze undo-stap meer toevoegen.
- **React Flow sync na undo/redo** — In `DiagramCanvas.jsx` wordt de store-state na undo/redo teruggesynchroniseerd naar de canvas-nodes en -edges. Daardoor springen verschoven nodes nu ook visueel terug naar hun vorige positie.

> Opmerking: bestaande localStorage-data uit een oudere sessie kan nog oude history bevatten. Bij twijfel kan `localStorage.removeItem("ide-model-store")` in de browserconsole helpen om schoon te herstarten.

##### Veld-omschrijvingen

De `description` property bestond al in het velddata-model (aangemaakt in `addVeld()` en verwerkt in de V3 adapter `convertV3Veld()`), maar had geen UI. Nu wordt een invoerveld getoond tussen de naam/type-rij en de afgeleid-toggle in `VeldEditBlock`. Dit correspondeert met het `description` veld in OAS 3.1 schema-objecten.

## Styling & Thema-toggle (donker / licht)

De IDE ondersteunt zowel een **donker** als een **licht** thema. Het thema kan gewisseld worden via de **☀️ Licht / 🌙 Donker** knop in de toolbar. De keuze wordt opgeslagen in `localStorage` onder de sleutel `ide-theme` en blijft dus behouden na herladen. Een nieuw account (een browser zonder eerdere Studio-gegevens) begint sinds 17-12-2026 **licht**; wie de Studio al gebruikte zonder te kiezen, houdt donker (`beginThema` in `useUIStore.js`).

Diagram nodes behouden hun **lichte achtergrondkleuren** in beide thema's — identiek aan EditorV2.

### Thema-architectuur

Het thema-systeem draait op **CSS custom properties** die geswitcht worden via een `data-ide-theme` attribuut op `<body>`:

```css
body[data-ide-theme="dark"]  { --ide-body-bg: #1e1e1e; --ide-body-color: #ccc; ... }
body[data-ide-theme="light"] { --ide-body-bg: #f5f5f5; --ide-body-color: #1e293b; ... }
```

Er zijn ~50 CSS variabelen die alle IDE-oppervlakken bestrijken: achtergronden, tekst, inputs, menus, panels, boomstructuur, veld-edit-blokken, knoppen, tabellen en dialogen.

### Componenten die schakelen

| Component         | Mechanisme                                                                |
|-------------------|---------------------------------------------------------------------------|
| **IDE CSS**       | `ide-diagram.css` — twee sets CSS variabelen (dark/light) op `body[data-ide-theme]` |
| **FlexLayout**    | Dynamische `<link>` swap tussen `dark.css` en `light.css` via Vite `?url` imports |
| **React Flow**    | `colorMode={theme}` prop op `<ReactFlow>` — ingebouwde ondersteuning     |
| **Inline styles** | Alle component-bestanden (DetailsPanel, ProjectBrowser, BrowserContextMenu, ActionDialog, DiagramCanvas) gebruiken `var(--ide-...)` in hun style-objecten |

### Zustand integratie

In `useUIStore.js`:
- `theme` — state property (`"dark"` of `"light"`), geïnitialiseerd vanuit `localStorage`
- `toggleTheme()` — wisselt thema en schrijft naar `localStorage`
- `IdePage.jsx` leest `theme` en `toggleTheme` uit de store en synchroniseert `document.body.dataset.ideTheme`

### CSS-strategie (volledig)

- `@xyflow/react/dist/style.css` — React Flow basis
- `@editor/styles/editor.css` — node/edge styling uit de uml-editor subtree
- `ide-diagram.css` — thema variabelen (dark + light) + canvas overrides

De `editor.css` bevat globale `*` en `body` resets. Die worden geneutraliseerd via `body:has(.ide-canvas)` in `ide-diagram.css`.

##### UX-fixes Editor & IDE (2026-07-10)

Naar aanleiding van gebruikerstests zijn 11 issues opgelost in zowel de EditorV2 als de IDE:

**Visueel & nodes:**
- **Entiteit-rand duidelijker** — `borderWidth` op EntiteitNode is nu vast 3px (was 2.5, nauwelijks zichtbaar verschil met de 2px basis). Hierdoor zijn entiteiten direct herkenbaar als zwaardere UML class-boxes.
- **NodeResizer werkt correct** — `max-width: 280px` verwijderd uit `.metamodel-node` CSS. `width: 100%; height: 100%` toegevoegd. Daardoor groeit de node-inhoud mee als de gebruiker resized en hangen edges niet meer los.
- **Lege veldencompartimenten** — Entiteiten tonen het velden-compartiment nu alleen als er daadwerkelijk velden aanwezig zijn (in de praktijk nooit, want entiteiten hebben alleen afgeleide velden). GE- en relatie-nodes tonen een leeg vak (`&nbsp;`) in plaats van "— geen velden —".

**Edge-normalisatie:**
- **Ctrl-drag alleen via bottom-handle** — In zowel `MetamodelEditor.jsx` als `DiagramCanvas.jsx` luistert `handleConnectEnd` nu alleen op `source-bottom`. De nieuw aangemaakte edge krijgt direct genormaliseerde handles via `berekenKortsteHandles`.
- **ENT→ENT relatie-edges genormaliseerd** — Bij het aanmaken van een relatie via ENT→ENT verbinding worden de twee structurele edges (bron→relatie, relatie→doel) nu direct met optimale handles aangemaakt, in zowel de EditorV2 (`MetamodelEditor.jsx`) als de IDE (`repCreation.js`). In `repCreation.js` is hiervoor een lokale `berekenKortsteHandles` helper toegevoegd, en de caller in `DiagramCanvas.jsx` geeft nu `bronPositie`/`doelPositie` mee.

**Project Browser & model-beheer:**
- **Element verwijderen uit model** — Nieuw context-menu item "🗑️ Verwijder uit model" in `BrowserContextMenu.jsx`, met bevestigingsdialoog. Roept `deleteElement(id)` aan die het element uit alle diagrammen + structural edges verwijdert.
- **Domein auto-toevoegen** — `updateElement` in `useModelStore.js` voegt nu automatisch een nieuw domein toe aan de `domains` lijst wanneer een element een domein krijgt dat nog niet bestaat. Consistent met het bestaande gedrag van `addElement` en `addElements`.

**Editor panels:**
- **Velden geblokkeerd voor entiteiten** — In `NodeEditPanel.jsx` (EditorV2) is de hele "Velden / attributen" sectie (inclusief "Veld toevoegen" knop) nu verborgen voor entiteiten (`data.metatype !== "entiteit"`). De sectie "Afgeleide velden" blijft beschikbaar voor alle types.

**Toolbar layout:**
- **AlignToolbar verticale modus** — `AlignToolbar` accepteert nu een `isVertical` prop. Wanneer de layout-toolbar tegen een zijrand gesnapt wordt, switcht de flex-direction naar `column` en worden separators horizontale lijnen. De `FloatingToolbar` wrapper geeft de oriëntatie door.

**Gewijzigde bestanden:**
| Bestand | Wijzigingen |
|---------|------------|
| `uml-editor/src/styles/editor.css` | `max-width` verwijderd, `width/height: 100%` |
| `uml-editor/src/components/nodes/EntiteitNode.jsx` | `borderWidth: 3`, velden-compartiment conditioneel |
| `uml-editor/src/components/nodes/GegevensElementNode.jsx` | Leeg vak i.p.v. "geen velden" |
| `uml-editor/src/components/nodes/RelatieNode.jsx` | Leeg vak i.p.v. "geen velden" |
| `uml-editor/src/components/panels/NodeEditPanel.jsx` | Velden-sectie verborgen voor entiteiten |
| `uml-editor/src/components/MetamodelEditor.jsx` | Ctrl-drag bottom-only + edge normalisatie |
| `web/vite/src/ide/DiagramCanvas.jsx` | Ctrl-drag bottom-only + AlignToolbar isVertical |
| `web/vite/src/ide/repCreation.js` | Edge normalisatie bij ENT→ENT relatie-creatie |
| `web/vite/src/ide/BrowserContextMenu.jsx` | "Verwijder uit model" menu-item |
| `web/vite/src/ide/ProjectBrowser.jsx` | Handler voor verwijder-actie |
| `web/vite/src/store/useModelStore.js` | Domein auto-add in `updateElement` |

## Hoe te gebruiken

1. Start de Go API server (`bitemp-go-api` of `go run main.go`)
2. Start Vite dev server: `npm run dev -- --host` in `web/vite/`
3. Open `http://localhost:5174/viz/react/ide.html`
4. Het model wordt automatisch uit de database geladen, of het demo-model als fallback
5. Gebruik ➕ Diagram om een nieuw leeg diagram-tabblad aan te maken
6. Gebruik 🔄 Herlaad om een verse copy uit de DB te halen
7. Gebruik 💾 Exporteer om het export-dialoog te openen (keuze uit IDE/V3 formaat, domein, versienummer)
8. Gebruik 📂 Importeer om een V3 of IDE-JSON bestand te laden

##### Bugfixes & features IDE (2026-07-13)

**1. Verbinding-toolbar niet versleepbaar (bugfix)**

De "Verbinding"-toolbar (Compositie/Generalisatie knoppen) in het diagram was niet versleepbaar, terwijl de "Aanmaken" en "Layout" toolbars dat wel waren.

*Oorzaak*: `DEFAULT_TOOLBAR_LAYOUTS` in `DiagramCanvas.jsx` bevatte geen entry voor `verbinding`, en `leesToolbarLayouts()` spreidde alleen `create` en `layout` uit localStorage. Hierdoor was `toolbarLayouts.verbinding === undefined`, en crashte `handleDragStart` op `layout.x` (TypeError op undefined).

*Fix*: Standaard layout `{ x: 12, y: 152, orientation: "horizontal" }` toegevoegd voor `verbinding` in zowel `DEFAULT_TOOLBAR_LAYOUTS` als `leesToolbarLayouts()`.

**2. Export-dialoog met domein-versienummering (feature)**

Voorheen downloadden de twee exportknoppen (💾 Exporteer / 📄 V3 Export) direct bestanden met datum-gebaseerde bestandsnamen (`ide-export-YYYY-MM-DD.json`). Dit maakte het lastig om versies per domein bij te houden.

*Nieuw*: Eén "💾 Exporteer" knop opent nu een `ExportDialog` met:
- **Formaat**: keuze tussen V3 Model (entiteiten, enums, datatypes) of IDE Snapshot (volledig + diagramposities)
- **Domein**: dropdown met alle domeinen + "Alle domeinen"
- **Versie**: per domein bewaard in `domainMeta[domein].versie`, auto-ingevuld bij domeinkeuze
- **Bestandsnaam**: automatisch gegenereerd als `{domein} v{versie} — {formaat}.json`, maar handmatig aanpasbaar

De versie wordt bij export opgeslagen in de store (`domainMeta`), zodat bij de volgende export de laatst gebruikte versie per domein beschikbaar is.

**3. Domein-metadata (`versie`) in V3 roundtrip (feature)**

`domainMeta` (versie, beschrijving, kleur, prefix) werd eerder alleen in de frontend store bewaard en ging verloren bij een V3 roundtrip. Nu wordt domein-metadata mee geserialiseerd in het V3 model via een nieuw `domeinen`-array:

```json
{
  "versie": "v1.0",
  "domeinen": [
    { "naam": "kern", "versie": "2.1", "beschrijving": "Het kerndomein", "kleur": "#3b82f6", "prefix": "k" },
    { "naam": "extern", "versie": "1.0" }
  ],
  "entiteiten": [ ... ]
}
```

De roundtrip werkt als volgt:
- **Store → V3** (`storeNaarV3Model`): domainMeta wordt geschreven naar `v3Model.domeinen[]` — alleen entries met ten minste één gevuld veld
- **V3 → Store** (`v3ModelNaarStore`): `v3Model.domeinen[]` wordt gelezen en omgezet naar `domainMeta`
- **Go backend**: `V3Domein` struct in `model/v3_format.go` met `json:"domeinen,omitempty"` op `V3Model`
- **MetaRegistry export**: retourneert geen `Domeinen` (MetaRegistry slaat geen domein-metadata op); het veld is `nil`/omitted

**Gewijzigde bestanden:**

| Bestand | Wijziging |
|---------|-----------|
| `web/vite/src/ide/DiagramCanvas.jsx` | `verbinding` entry in `DEFAULT_TOOLBAR_LAYOUTS` + `leesToolbarLayouts()` |
| `web/vite/src/ide/ExportDialog.jsx` | **Nieuw** — modal dialoog voor export met formaat/domein/versie/bestandsnaam |
| `web/vite/src/pages/IdePage.jsx` | Twee export-handlers → één `handleExportDialog`, `ExportDialog` geïntegreerd, `domains`/`domainMeta` selectors |
| `model/v3_format.go` | **Nieuw**: `V3Domein` struct + `Domeinen []V3Domein` op `V3Model` |
| `model/v3_exporter_test.go` | **Nieuw**: `TestV3DomeinRoundtrip` test |
| `web/vite/src/store/adapters.js` | `storeNaarV3Model`: schrijft domainMeta → `domeinen`; `v3ModelNaarStore`: leest `domeinen` → domainMeta |

##### Bugfixes rebuild & enum GoType (2026-04-13)

**4. Rebuild stuurt verkeerd JSON-veld voor domein (bugfix)**

Rebuild vanuit de IDE mislukte altijd met HTTP 500, ongeacht het geselecteerde domein.

*Oorzaak*: `IdePage.jsx` stuurde `{ naam: "abuvwxy", prefix: "", mode: "register" }` in de domeinen-payload, maar de Go handler `RebuildDomeinSpec` verwacht JSON-key `"domein"` (niet `"naam"`). Hierdoor werd het domein als `""` gelezen → codegen filterering werd overgeslagen → alle types inclusief baseline werden gegenereerd → duplicate type definitions → `go build` faalt → HTTP 500.

*Fix*: In `IdePage.jsx` de property `naam` hernoemd naar `domein` in zowel de `.map()` van geselecteerde domeinen als de fallback-waarde.

**5. Enum GoType verloren in V3 export (bugfix)**

Velden met een enum-type (bijv. `ABCEnum`) kregen bij V3 export `goType: "string"` in plaats van `goType: "ABCEnum"`.

*Oorzaak*: `veldNaarV3()` in `adapters.js` gebruikte altijd `veldTypeNaarGoType(type, format)` om het goType af te leiden, wat voor enum-velden `"string"` retourneerde. Het enum-veld werd wel correct als `v3.enum = "ABCEnum"` gezet, maar het goType klopte niet.

*Fix*: `veldNaarV3()` checkt nu eerst of `veld.enumNaam` is gezet; zo ja, wordt dat als goType gebruikt. Anders de bestaande type/format afleiding.

| Bestand | Wijziging |
|---------|-----------|
| `web/vite/src/pages/IdePage.jsx` | `naam` → `domein` in rebuild payload |
| `web/vite/src/store/adapters.js` | `veldNaarV3()`: enum goType = enumnaam i.p.v. "string" |

**6. Rebuild faalt door ontbrekende ide_bestanden in baseline (bugfix, 2026-04-13)**

Na fix #4 gaf rebuild nog steeds HTTP 500. De foutmelding (na verruiming van de error-truncatie van 200→2000 tekens in `IdePage.jsx`) luidde:

```
model\metaregistry_plumbing.go:418:2: undefined: initIdeBestandenEnumRegistry
model\metaregistry_plumbing.go:419:2: undefined: initIdeBestandenDatatypeRegistry
model\metaregistry_plumbing.go:420:2: undefined: initIdeBestandenMetaRegistry
```

*Oorzaak*: De rebuild-handler herstelt eerst de `model/` directory vanuit `_baseline/model/` alvorens codegen te draaien. De baseline `metaregistry_plumbing.go` bevat `init()` calls naar `initIdeBestandenXxx()` functies, maar de bijbehorende `ide_bestanden_*.go` bestanden (7 stuks, eerder via codegen gegenereerd) waren nooit in `_baseline/model/` gekopieerd. Hierdoor faalde de `go build` na codegen, met als gevolg een rollback en HTTP 500.

*Fix*:
1. De 7 `ide_bestanden_*.go` bestanden hersteld uit git (commit `512781a`) naar `model/`
2. Gekopieerd naar `_baseline/model/` zodat ze bij elke rebuild-restore beschikbaar zijn
3. Error-weergave in `IdePage.jsx` verruimd van `text.slice(0, 200)` naar `text.slice(0, 2000)` + `console.error` voor toekomstige debugging

*Verificatie*: Rebuild via direct HTTP-request naar `/admin/rebuild/1234` retourneert `"status": "succesvol"` met alle stappen doorlopen, inclusief codegen en binary build.

| Bestand / Directory | Wijziging |
|---------------------|-----------|
| `_baseline/model/ide_bestanden_*.go` (7 bestanden) | Toegevoegd aan baseline |
| `model/ide_bestanden_*.go` (7 bestanden) | Hersteld uit git |
| `web/vite/src/pages/IdePage.jsx` | Error-truncatie 200→2000, `console.error` toegevoegd |

**7. Overerving (generalisatie) roundtrip fix (2026-04-13)**

De V3 roundtrip voor entiteitsovererving (generalisatie/supertype) was incompleet. De v2 editor ondersteunde dit al, maar in de IDE (nieuwe editor) ging het supertype verloren bij import, export en codegen-rebuild.

*Analyse*: De backend-structuren (`V3Entiteit.Erft`, `TypeMeta.ParentTypenaam`) en codegen waren al gereed, maar de data werd op drie plekken niet doorgegeven:

| Laag | Status vóór fix | Probleem |
|------|-----------------|----------|
| `V3Entiteit.Erft` (format) | ✅ Aanwezig | — |
| `TypeMeta.ParentTypenaam` | ✅ Aanwezig | — |
| Codegen (`gen_registry.go`) | ✅ Schrijft `ParentTypenaam`, PFK, IDKolom | — |
| V3 exporter (`v3_exporter.go`) | ❌ Schrijft `Erft` niet | `meta.ParentTypenaam` werd niet naar `V3Entiteit.Erft` gemapt |
| V3 import (adapters.js) | ❌ Leest `erft` niet | Generalisatie-edge werd niet gereconstrueerd uit V3 JSON |
| V3 export (adapters.js) | ❌ Schrijft `erft` niet | Generalisatie-edge werd niet terugvertaald naar `erft` veld |
| IDE DetailsPanel | ❌ Toont geen supertype | Geen dropdown, geen aflezen van generalisatie-edge |

*Fixes*:
1. **V3 exporter** (`v3_exporter.go`): `Erft: meta.ParentTypenaam` toegevoegd aan `V3Entiteit` constructie
2. **V3 import** (`adapters.js`): Bij `ent.erft`, generalisatie-edge aanmaken in `diagramEdges` met `data: { isGeneralization: true }`
3. **V3 export** (`adapters.js`): `supertypeLookup` opgebouwd uit diagram generalisatie-edges, `erft` gezet op V3-entiteit
4. **IDE DetailsPanel** (`DetailsPanel.jsx`): Nieuw `SupertypeField` component met dropdown, leest/schrijft generalisatie-edge in diagram

*Referentie*: De v2 editor (`uml-editor/`) had dit al correct geïmplementeerd: `types.js` schrijft `erft` bij export, `v3ModelNaarEditor.js` reconstrueert generalisatie-edges bij import, `NodeEditPanel.jsx` toont supertype-dropdown.

| Bestand | Wijziging |
|---------|-----------|
| `model/v3_exporter.go` | `Erft: meta.ParentTypenaam` toegevoegd |
| `web/vite/src/store/adapters.js` | V3 import: `erft` → generalisatie-edge; V3 export: generalisatie-edge → `erft` |
| `web/vite/src/ide/DetailsPanel.jsx` | `SupertypeField` component met dropdown, import `DEFAULT_DIAGRAM_ID` |

### Fase 7: Diagrammen-roundtrip, verplaatsbare edge-labels & canvas-annotaties

#### A4-rev — Benoemde diagrammen in V3 roundtrip

Voorheen gingen node-posities in benoemde diagrammen verloren bij een V3-export/import-cyclus.
De positie-metadata in de entiteiten/GE's/relaties bewaarde alleen de layout van het **Overzicht**-diagram, niet van handmatig aangemaakte diagrammen.

*Fix*: `storeNaarV3Model()` serialiseert nu alle benoemde diagrammen naar `v3Model.diagrammen[]`:

```json
{
  "diagrammen": [
    {
      "id": "diagram-abc123",
      "naam": "Kernmodel",
      "domein": "kern",
      "nodes": [{ "elementId": "A", "x": 120, "y": 80, "width": 200 }],
      "edges": [{ "id": "e1", "source": "A", "target": "A_U",
                  "sourceHandle": "bottom", "targetHandle": "top" }]
    }
  ]
}
```

`v3ModelNaarStore()` laadt deze diagrammen terug. Het Overzicht-diagram (`DEFAULT_DIAGRAM_ID = "overzicht"`) wordt expliciet **overgeslagen** bij beide kanten van de roundtrip — overzicht wordt altijd opgebouwd vanuit de entiteit-posities.

**Gewijzigde bestanden:**

| Bestand | Wijziging |
|---------|-----------|
| `model/v3_format.go` | Nieuwe types `V3Diagram`, `V3DiagramNode`, `V3DiagramEdge`; `Diagrammen` op `V3Model` |
| `web/vite/src/store/adapters.js` | `storeNaarV3Model`: diagrams → `diagrammen`; `v3ModelNaarStore`: `diagrammen` → diagrams |

---

#### B5 — Verplaatsbare edge-labels (naamLabelHeen / naamLabelTerug)

Associatie- en compositie-edges kunnen twee naam-labels dragen naast hun rolnamen:
- **naamLabelHeen** (▶): de naam van de relatie in leesrichting bron→doel
- **naamLabelTerug** (◀): de naam in de tegengestelde richting (bijv. voor bidirectionele navigatie)

Beide labels waren al aanwezig in het model, maar hadden een vaste positie op de edge.
Nu zijn ze **op het canvas versleepbaar** en wordt hun positie bewaard.

*UI-implementatie* (in `MetamodelEdge.jsx`):
- Labels renderen als `<EdgeLabelRenderer>` blokken met `cursor:move` en klassen `nodrag nopan`.
- **Drag**: `mousedown` start een handler die `mousemove`-deltas accumulteert; elke delta wordt gedeeld door `getViewport().zoom` voor zoom-correctie, zodat het label altijd onder de muiscursor blijft.
- **Reset**: `dblclick` verwijdert de offset-key uit `data.labelOffsets`.
- Updates schrijven via `useModelStore.getState().updateDiagramEdge()` (Zustand outside-React-pattern, voorkomt re-renders).

*Store-representatie*:
```js
// edge.data.labelOffsets
{
  heen:  { x: 15, y: -8 },  // offset in canvas-eenheden
  terug: { x: -20, y: 5 }
}
```

*V3 roundtrip*: labelOffsets worden opgeslagen per diagram-edge in `v3DiagEdge.labelOffsets`:
```json
{ "id": "e1", "source": "A", "target": "Rel_A_B",
  "labelOffsets": { "heen": { "x": 15, "y": -8 } } }
```

**Gewijzigde bestanden:**

| Bestand | Wijziging |
|---------|-----------|
| `model/v3_format.go` | `V3LabelOffsets`, `V3Offset`; `LabelOffsets` op `V3DiagramEdge` |
| `web/vite/src/store/adapters.js` | Serialisatie/deserialisatie van `labelOffsets` per edge |
| `uml-editor/src/components/edges/MetamodelEdge.jsx` | Drag-logica, ▶/◀ labels, zoom-correctie, dblclick-reset |

**Open follow-ups:** editor-v2 (`uml-editor/`) verwerkt labelOffsets nog niet bij V3-import/export. DB-publicatie koppelt de offsets nog niet.

---

#### C8 — Canvas-annotaties: notities en constraints (datalaag)

Twee nieuwe annotatie-types zijn toegevoegd aan de IDE-store en het V3-formaat:

| Type | UML-analogie | Visueel | Gebruik |
|------|-------------|---------|---------|
| `notitie` | UML Note | Gele post-it | Vrije tekst op het canvas |
| `constraint` | UML Constraint `{...}` | Lichtblauwe rounded-rect | Formele restrictie met taal (OCL/CEL/tekst) |

*Store-representatie*:
```js
// elements map
"notitie-123": {
  id: "notitie-123", type: "notitie",
  data: { tekst: "Let op: ...", kleur: "#ffffcc", breedte: 200, hoogte: 80 },
  position: { x: 300, y: 150 }
}

"constraint-456": {
  id: "constraint-456", type: "constraint",
  data: { naam: "geldig postcode formaat", expressie: "postcode.matches(...)",
          taal: "cel", breedte: 240, hoogte: 60, scopeRefs: ["NP_Adres"] },
  position: { x: 500, y: 200 }
}
```

*Scope-edges* (constraints): een constraint kan meerdere `scopeRefs` bevatten — verwijzingen naar element-typenamen. In de store leven deze als `structuralEdges` met `data.kind === "scope"`. Bij V3-export worden ze omgezet naar de `scopeRefs`-array; bij V3-import teruggereconstrueerd.

```
export: structuralEdge { kind:"scope", source:"constraint-456", target:"NP_Adres" }
         → V3Constraint.scopeRefs: ["NP_Adres"]

import: V3Constraint.scopeRefs["NP_Adres"]
         → structuralEdge { kind:"scope", source:"constraint-456", target:"NP_Adres" }
```

*V3 roundtrip getest* in `web/vite/src/store/__tests__/v3_b5_c8_roundtrip.test.js` (115/115 tests passeren).

**Status:** Datalaag ✅. UI-rendering (canvas-nodes, palette-items, scope-edge styling) staat nog open.

**Gewijzigde bestanden:**

| Bestand | Wijziging |
|---------|-----------|
| `model/v3_format.go` | Nieuwe types `V3Notitie`, `V3Constraint`; `Notities`, `Constraints` op `V3Model` |
| `web/vite/src/store/adapters.js` | Export + import van notities, constraints en scope-edges |
| `web/vite/src/store/__tests__/v3_b5_c8_roundtrip.test.js` | **Nieuw** — 3 roundtrip-tests |
