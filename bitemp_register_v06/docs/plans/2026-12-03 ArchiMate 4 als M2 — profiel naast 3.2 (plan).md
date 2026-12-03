# ArchiMate 4 als M2 — een profiel naast 3.2 (plan)

**Datum:** 03-12-2026 · **Sessie:** M2 (Claude) · **Besluit Mark (03-12):** een nieuw profiel naast
het bestaande, met de typen van 3.2 als specialisaties.

**Status:** fase 1–3 op main (88ebc95f). Van fase 4 is de import in één stap gebouwd (branch `feat/archimate4-import`); een eigen formaat voor ArchiMate 4 wacht op The Open Group.

## 1. Aanleiding

The Open Group heeft ArchiMate 4 uitgebracht (The Open Group Standard, 2026). Ons profiel
`archimate05` is ArchiMate 3.2. Mark vroeg (via OMNIUM-UI, 03-12) wat er verandert en of dat een
nieuw profiel is of een versie van het bestaande.

Bron: de specificatie zelf, als evaluatiekopie bij Mark (niet verspreiden). In de repo staan
daarom alleen namen en regels, geen teksten of figuren uit het document.

## 2. Wat verandert (bijlage E.4 van de specificatie)

| Onderwerp | 3.2 | 4 |
|---|---|---|
| Concepten | 60 | 42 |
| Indeling | lagen × aspecten (matrix) | domeinen (de "hexagonion"); aspecten bestaan nog, maar staan niet meer in het plaatje |
| Gedrag | service, proces, functie, event per laag | één keer, in het nieuwe Common Domain |
| Rol en collaboratie | business rol; collaboratie per laag | generieke rol (toe te wijzen aan elk intern actief structuurelement) en collaboratie |
| Pad | technologielaag | Common Domain; realisatie van actief structuurelement naar pad (was aggregatie) |
| Verwijderd | — | de drie interacties, constraint, contract, gap, representatie; het implementatie-event gaat op in event |
| Relaties | elf | dezelfde elf, plus **multipliciteit** op elk uiteinde (`n`, `*`, `n..m`) |
| Uitwisselformaat | Model Exchange File Format 3.1 | de specificatie noemt alleen dat bestaande formaat |

De 42 concepten: Common 9 (rol, collaboratie, pad, service, proces, functie, event, grouping,
locatie), Motivation 9, Strategy 4, Business 4, Application 3, Technology 10 (met de fysieke
elementen), Implementation & Migration 3.

**Specialisatie (§14.2).** Wat verdween of samenviel, gebruik je als specialisatie van het generieke
concept, standaard getekend met het stereotype («Business Service»). De specificatie geeft daar
zelf voorbeelden van. De overgang van 3.2 naar 4 volgens bijlage E.4:

| 3.2 | wordt in 4 een specialisatie van |
|---|---|
| business/applicatie/technology service, proces, functie, event | service, proces, functie, event |
| business rol; de drie collaboraties | rol; collaboratie |
| de drie interacties | functie of proces (hier: **proces**) |
| implementatie-event | event |
| constraint | requirement |
| contract | business object |
| gap | assessment of deliverable (hier: **assessment**) |
| representatie | data-object, artifact of materiaal (hier: **data-object**) |
| een relatie die niet meer mag | associatie |

## 3. Besluit: een nieuw profiel, de oude typen als specialisatie

- **Nieuw profiel `archimate4`** naast `archimate05`. Een versie hoort te passen op bestaande
  modellen; hier verdwijnen concepten die in bestaande modellen staan (GEMMA, Waterstede, het
  architectuurproject). Die modellen blijven 3.2 en werken ongewijzigd.
- **Elk elementtype-id van 3.2 bestaat ook in `archimate4`**: 36 als concept, 24 als specialisatie
  (`erft` van het generieke concept, stereotype op het element, oude domeinkleur). Een 3.2-model
  past dus zonder omnummeren, en "dienst = Business service" (besluit Mark 23-11) blijft een eigen
  type. Nieuw zijn zes ids: `rol`, `collaboratie`, `service`, `proces`, `functie`, `event`.
- **Gedeelde bouwstenen.** Basistype, elementtype uit een tabelrij, junction, kader en de elf
  relaties staan in `diagramprofielen/archimate/typen.js`; beide profielen gebruiken ze. Iconen en
  vormen zijn dezelfde.

## 4. Fasen

### Fase 1 — het profiel (gebouwd 03-12)

- `diagramprofielen/archimate4/`: `elementen.js` (tabel: concepten, specialisaties, domeinen),
  `descriptor.js`, `index.js`, test. Activiteit `archimate4` (preview, niet in de balk).
- Facet `domein` (motivatie, strategie, common, business, applicatie, technologie, implementatie)
  en de layoutstijl *Domeinen*; facet `aspect` als in 3.2.
- Multipliciteit: twee eigenschappen op elke relatie, getoond bij het uiteinde; een ongeldige
  waarde geeft een waarschuwing in de inspector.
- Typeweergave "tekst": een specialisatie toont haar stereotype; een concept heeft er geen.
- De twee gedaanten (*Iconen als vorm*, *Blokken*) werken ook hier.
- TOGAF: *komt overeen met* wijst nu naar een 3.2- of een 4-model (`togaf05` 1.1.0).
- Relaties in fase 1 nog permissief, zoals in 3.2; sinds fase 2 volgens de relatietabel.
- Tests: unit (`archimate4.test.js`), e2e `88-studio-archimate4.spec.js`.

### Fase 2 — de relatietabel (bijlage B.5) (gebouwd 03-12)

- **Gegevens:** `archimate4/relatietabel.js`: per paar concepten (42 × 42) de letters van de tabel.
  Een hoofdletter is een directe relatie, een kleine letter een afgeleide. 668 directe relaties
  buiten de associatie; associatie mag overal.
- **Hoe overgenomen.** De tabellen staan als figuur in het document (zes pagina's). Een script
  (niet in de repo; het werkt alleen met het document) vond het raster, sneed de 1764 cellen uit
  en groepeerde de lettervormen; die 58 vormen zijn één keer met de hand benoemd. Hoofd- en kleine
  letter verschillen in hoogte, dus dat onderscheid is gemeten en niet geschat. Alleen bij de i
  ging het drie keer mis (de punt viel weg); de plaats ten opzichte van de O beslist daar.
- **Controle** (in `archimate4.test.js`): elke cel heeft een O; de letters staan in de volgorde
  van de tabel; geen dubbele of onbekende letters; een steekproef tegen het metamodel (proces
  realiseert service, actor → rol → proces, de nieuwe toewijzingen aan passieve structuur,
  realisatie van node naar pad).
- **Toepassing:** de M3-hook `magVerbinden` op elke relatie: bovenop de ene verbindingsregel
  "tussen alle elementen" mag een relatie alleen waar de tabel haar toestaat, **direct of
  afgeleid** (de tabel geeft "alle toegestane relaties"). Een specialisatie volgt haar concept; de
  junction mag aan elk element. Het canvas biedt bij verbinden dus alleen de toegestane relaties.
- **Waarom geen verbindingsregel per paar.** Eerst zo gebouwd (hooguit 41 regels per relatie). Het
  Profiel-ontwerp en het sidecar-project tekenen echter elk paar (bron, doel) als eigen lijn: dat
  werden er duizenden, en het sidecar-project groeide van 1,8 MB naar 18 MB (grens 2,5 MB). De
  hook is het middel dat het M3 hiervoor heeft. Gevolg: de tabel is code bij het profiel, geen
  M2-gegeven in het sidecar-project; een klantversie kan haar niet aanpassen. Een compacte
  M3-vorm voor zo'n matrix is een open punt (§5).
- **Niet gedaan:** relaties van en naar relaties en de bijzondere regels voor grouping en plateau
  (bijlage B.6); het onderscheid direct/afgeleid in de Studio tonen. Bestaande lijnen die niet
  mogen, worden niet gemeld (alleen nieuwe verbindingen worden geweigerd). De structuur van het
  profiel verandert niet (hooks zijn code), dus `archimate4` blijft 1.0.0.

### Fase 3 — transformatie 3.2 → 4 (gebouwd 03-12)

*ArchiMate 3.2-model → ArchiMate 4* in het transformatiepaneel (richting transform; bron = een map
met een 3.2-model, doel = een map). Pure omzetting in `archimate4/van32.js`, aansluiting in
`studio/activities/archimate4Transformatie.js`.

- **Elementen** één op één: zelfde type-id (concept of specialisatie), nieuwe ids per bronmap
  (`a4_<map>_…`), zonder uuid (het is een ander ding).
- **Relaties.** Wat de relatietabel toestaat, blijft. De rest, in deze volgorde:
  1. aggregatie of compositie van een pad naar een actief structuurelement → realisatie van dat
     element naar het pad;
  2. realisatie tussen twee services → specialisatie, van de realiserende naar de gerealiseerde
     (de specificatie noemt ook aggregatie de andere kant op);
  3. anders → associatie, met het oude type in `data.was32`.
  Elke omzetting geeft een melding; alleen de derde is een waarschuwing.
- **Diagrammen** met dezelfde opstelling (knopen, verborgen connectoren, voorkomenparen).
- **Kruisverbanden:** elk 4-element krijgt "genereert" vanaf zijn 3.2-element. Het 3.2-model
  blijft staan, en bestaande kruisverbanden (TOGAF *komt overeen met*, een doel in het
  toegangsbeleid) blijven naar het 3.2-element wijzen. Omhangen is een eigen stap (§5).
- **Opnieuw uitvoeren werkt bij:** wat een eerdere run maakte wordt vervangen, verplaatste knopen
  in het 4-diagram blijven staan, wat in 3.2 verdween gaat weg. Wie in het 4-model verder werkt
  aan omgezette elementen, verliest dat bij opnieuw uitvoeren.
- Tests: `van32.test.js`, e2e `88-studio-archimate4.spec.js`.

### Fase 4 — uitwisseling

**Stand (04-12).** Er is geen uitwisselformaat voor ArchiMate 4: het nieuwste Model Exchange File
Format hoort bij 3.1, en de specificatie van 4 verwijst alleen daarnaar. Archi ondersteunt
ArchiMate 4 nog niet. De opties, voorgelegd aan Mark:

| | Optie | Oordeel |
|---|---|---|
| A | een 3.x-bestand importeren in 3.2 en dan de transformatie draaien | werkt al, twee stappen |
| B | **import in één stap**: 3.x-bestand → ArchiMate 4-model | **gekozen en gebouwd** |
| C | export naar het 3.1-formaat | afgeraden: de zes generieke concepten kent dat formaat niet (gokken of weigeren), multipliciteit gaat verloren, en geen gereedschap leest een 4-model |
| D | het officiële formaat voor 4, zodra het er is | later; lezer en schrijver van 3.x zijn dan grotendeels te hergebruiken (zelfde ids) |
| E | linked data (RDF/Turtle) | alleen als ArchiMate-modellen als linked data gepubliceerd moeten worden; eigen besluit |

**Gebouwd (optie B).** *ArchiMate Model Exchange (3.x) → ArchiMate 4-model* in het
transformatiepaneel (`archimate4/exchangeImport.js`): de bestaande import van 3.x
(`archimate/exchange/archimateImport.js`, nu met een `variant` voor een ander profiel), met daarna
de omzetting van de relaties uit fase 3 (`relatiesNaar4`, ter plekke, zonder nieuwe ids). Views,
mappen en stijlen komen mee zoals bij de 3.2-import. Er komt geen 3.2-model in de map, dus ook
geen kruisverbanden. Bij het herkennen van een bestand blijft de 3.2-import de eerste keus; de
import naar 4 kies je zelf. Test: `exchangeImport.test.js` met `fixtures/dienst-32.xml`.

Export van een ArchiMate 4-model is er niet (optie C afgeraden, D wacht).

## 5. Open punten

- **Relatiematrix in het M3.** De tabel zit nu in een hook. Als M2-gegeven vraagt zij een
  compacte vorm (een matrix op het connectortype, of regels op abstracte tussentypen), anders
  wordt het Profiel-ontwerp onleesbaar.
- **Controle van bestaande relaties** tegen de tabel (melding in de inspector).
- **Omhangen van kruisverbanden** van het 3.2-element naar het 4-element, als een project
  definitief overgaat. Tot dan wijst alles naar 3.2 en loopt het spoor via "genereert".
- **Geen regelset als gegeven.** De omzetting is code met de relatietabel als gegeven; zij staat
  niet in de regelsetcatalogus (TRANSFORMATIES.md).
- **Keuzes bij de specialisaties** (interactie → proces, gap → assessment, representatie →
  data-object): de specificatie laat ze open; ter bevestiging aan Mark.
- **Labels.** De concepten houden de labels van ons 3.2-profiel (deels Nederlands). De generieke
  heten Rol, Collaboratie, Service, Proces, Functie, Event.
- **Eigen specialisaties** van een gebruiker (een profiel met attributen, §14.1) zijn er niet; dat
  is het Profiel-ontwerp (klantversie van een profiel).
- **Doel en dienst.** Toegangsspraak zoekt een Goal en een Business service in het
  architectuurproject (`zoekDoel`); dat blijft op 3.2 tot het architectuurproject overgaat.
