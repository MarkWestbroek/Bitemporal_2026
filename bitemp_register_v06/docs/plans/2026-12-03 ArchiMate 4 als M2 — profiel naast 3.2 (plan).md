# ArchiMate 4 als M2 — een profiel naast 3.2 (plan)

**Datum:** 03-12-2026 · **Sessie:** M2 (Claude) · **Besluit Mark (03-12):** een nieuw profiel naast
het bestaande, met de typen van 3.2 als specialisaties.

**Status:** fase 1 gebouwd (branch `feat/archimate4-profiel`). Fase 2–4 open.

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
- Relaties nog permissief, zoals in 3.2: elke relatie mag tussen alle elementen.
- Tests: unit (`archimate4.test.js`), e2e `88-studio-archimate4.spec.js`.

### Fase 2 — de relatietabel (bijlage B.5)

De tabel met alle toegestane relaties als gegevens, en daaruit de verbindingsregels (op abstracte
tussentypen waar dat kan, zoals het 3.2-profiel al voorzag). De tabellen staan als figuur in het
document (zeven pagina's); overnemen vraagt een betrouwbare manier van lezen en een controle
(steekproef tegen de metamodel-figuren van hoofdstuk 4–12). Alleen directe relaties (hoofdletters
in de tabel) als regel; afgeleide relaties apart beslissen.

### Fase 3 — transformatie 3.2 → 4

Een transformatie in het transformatiepaneel: een 3.2-model wordt een 4-model. De typen gaan
één op één (zelfde ids). Werk zit in de relaties, na fase 2: wat niet meer mag wordt een
associatie, met een melding; pad-aggregatie wordt realisatie; realisatie tussen services van
verschillende lagen wordt specialisatie of aggregatie. Kruisverbanden blijven wijzen (uuid).

### Fase 4 — uitwisseling

Import en export in het Model Exchange File Format voor ArchiMate 4, zodra duidelijk is of daar
een nieuwe versie van komt. Tot dan: 3.2-bestanden importeren in `archimate05` en met fase 3 omzetten.

## 5. Open punten

- **Keuzes bij de specialisaties** (interactie → proces, gap → assessment, representatie →
  data-object): de specificatie laat ze open; ter bevestiging aan Mark.
- **Labels.** De concepten houden de labels van ons 3.2-profiel (deels Nederlands). De generieke
  heten Rol, Collaboratie, Service, Proces, Functie, Event.
- **Eigen specialisaties** van een gebruiker (een profiel met attributen, §14.1) zijn er niet; dat
  is het Profiel-ontwerp (klantversie van een profiel).
- **Doel en dienst.** Toegangsspraak zoekt een Goal en een Business service in het
  architectuurproject (`zoekDoel`); dat blijft op 3.2 tot het architectuurproject overgaat.
