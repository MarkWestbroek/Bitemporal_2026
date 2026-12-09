# Schakeling — instructie voor OMNIUM-UI: tekenen na de eerste proef

*09-12-2026 — van M2-ELECTRONICA, op besluit van Mark. Mark heeft het tekenen (stappen A en B)
lokaal geprobeerd; zijn observaties staan met oorzaak in §3c van `2026-12-09 Schakelingen tekenen
en wijzigen in de Studio (plan).md`. Zeven punten zitten in de motor. Wat erbij hoort in het
profiel bouw ik zelf.*

Het raster per diagramtype (`raster`) en `knopLabel` gebruik ik al in het profiel; die wachten op
jouw werk dat nu ongecommit op main ligt.

## Eerst: drie fouten bij verwijderen

### 1. Ctrl+Delete slaat de opruiming van het profiel over

**Waar:** `studio/activities/maakDiagramActiviteit.jsx`, de sneltoets
`canvas:verwijder-uit-model` (rond regel 3416): `for (const { elementId } of sel) s.deleteElement(elementId)`.

**Wat:** laat de sneltoets dezelfde weg nemen als de knop in de inspector: `verwijderUitModel(elementId)`,
dus met `hooks.naVerwijderen`, en de hele selectie in één undo-stap.

**Waarom:** een onderdeel neemt in `naVerwijderen` zijn pootjes mee (en een naamloos net waar daarna
niets meer aan hangt). Via de inspector werkt dat; via Ctrl+Delete blijven de pootjes als wezen in
het model en op het diagram staan. Nagebootst in de browser: één weerstand aanklikken, Ctrl+Delete,
bevestigen: de weerstand is weg, zijn twee pootjes staan er nog.

Let op de volgorde bij een selectie waarin ook de pootjes zelf zitten: de hook kan een element
willen weghalen dat de lus daarna nog tegenkomt (`deleteElement` op een onbekend id doet niets, dat
is goed).

### 2. Delete (van het diagram) laat de randelementen staan

**Wat:** haalt Delete een gastheer van het diagram, dan gaan de voorkomens van zijn randelementen
(`data.randVan` = dat element) mee van het diagram. Het model verandert niet.

**Waarom:** anders staan er losse pootjes op het diagram zonder onderdeel. Dat geldt ook voor een
BPMN-grensgebeurtenis zonder taak.

### 3. Een knoop met lijnen van het diagram halen maakt die lijnen onvindbaar

**Wat er gebeurde:** Mark haalde met Delete de stip van een net van het diagram. Het net bleef in
het model, met acht aansluitingen. Elke draad die hij daarna naar een pootje van dat net trok kwam
in het model, maar er was niets om naartoe te tekenen: "lijnen trekken wil niet meer".

In het profiel is dit gerepareerd (aansluiten op een net dat niet op het diagram staat zet het
erop). De vraag aan jou is algemener: een elementtype moet kunnen zeggen dat zijn voorkomen niet los
van het diagram mag zolang er zichtbare lijnen aan hangen. Voorstel: `ElementType.verwijderen:
"metLijnen"` of een hook `magVanDiagram(el, {s, diagramId})` die een reden teruggeeft; bij Delete
een melding in plaats van stil weghalen. Kies wat bij de motor past; de bestaande `verwijderen:
"model"` voor connectoren is het voorbeeld.

## Dan: vier gebaren

### 4. Een randelement dat vastzit — `randElement.vast`

**Waar:** `diagramcore/canvas/DiagramCanvas.jsx`, `verwerkRandAanhechting` en de sleep van een node.

**Wat:** met `randElement: { ouderTypes: [...], vast: true }`:

- het randelement is niet te verslepen (niet langs de rand, niet los);
- slepen vanaf het randelement begint altijd een verbinding, zonder Shift, over het hele vlak van
  het element (het is zelf het handvat);
- de vier bolletjes eromheen vervallen.

**Waarom:** een pootje is 6 px. Nu pak je het al snel zelf vast: de motor klemt het dan op de
omtrek van de gastheer (de loper van een potmeter schuift naar de rand) of maakt het los na 28 px.
Marks woorden: "de poorten laten gemakkelijk los" en "de bolletjes liggen vrij ver om de poort heen".

### 5. Plaatsen als gebaar

**Wat:** een knop in de balk Maken kiest het gereedschap; het element komt waar je daarna op het
canvas klikt (of waar je de knop naartoe sleept). Escape breekt af. Nu valt het element op een vrije
plek, soms onder de draden, waar het lastig te pakken is.

Dit mag voor alle profielen gelden, of per diagramtype aan te zetten zijn (`plaatsen: "klik"`); voor
Schakeling is het de gewone manier. `naPlaatsen` krijgt dan de gekozen plek.

### 6. Handelingen van een elementtype op de selectie

**Wat:** een elementtype kan handelingen opgeven die in het rechtsklikmenu van zo'n element komen
en een sneltoets kunnen hebben:

```js
acties: [
  { id: "draai-rechts", label: "Kwartslag rechts", toets: "R", doe: (el, { s, diagramId, nodeId }) => … },
  { id: "draai-links", label: "Kwartslag links", toets: "Shift+R", doe: … },
  { id: "spiegel", label: "Spiegelen", toets: "X", doe: … },
]
```

- `doe` loopt in één undo-stap, per geselecteerd element van dat type (de toets werkt op de hele
  selectie).
- Erft mee via `erft`, zoals hooks.
- De toets geldt alleen als het canvas de focus heeft en de selectie zo'n element bevat; de
  instelbare sneltoetsen van de Studio winnen.

**Waarom:** draaien en spiegelen (stap C). De draaiing zelf bouw ik in het profiel (symbool, plek van
de pootjes); er is nu geen manier voor een profiel om een handeling aan een geselecteerd element te
hangen. Ook bruikbaar voor "Draden opnieuw leggen" op een net.

### 7. Een lijn tekenen met een klik per hoek

**Wat:** tijdens een verbindsleep (of na een klik op het beginpunt) legt elke klik op een lege plek
een knik vast; de lijn eindigt op een element of op een lijn (`naVerbindenMetLijn`). De knikken
komen in `diagram.lijnen[connectorId].knikken`, zoals nu met Ctrl-klik achteraf. Dubbelklik op een
lege plek eindigt daar (dan biedt `onMaakEnVerbind` het nieuwe element aan).

**Waarom:** Mark: "de lijnen zijn nog autorouting: je hebt er weinig invloed op". In een schema
bepaalt de tekenaar de loop van de draad. Dit is het grootste punt; het mag als laatste.

Voor de hook `naVerbinden` heb ik dan de getekende knikken nodig (het profiel zet het punt van het
nieuwe net op de laatste knik): geef ze mee in de context, bv. `{ s, diagramId, knikken }`.

## Volgorde

1, 2 en 4 eerst: die maken het tekenen betrouwbaar. Dan 6 (draaien), 5, 3 en 7.

## Wat ik in het profiel doe

- De pootjes van een chip en een subschakeling op de rand van de doos (besluit Mark).
- "Draden opnieuw leggen", een knop Label voor een benoemd net, velden voor de waarde.
- Zodra 6 er is: draaien en spiegelen.

Bezwaren of een andere vorm: meld het aan Mark, hij beslist.
