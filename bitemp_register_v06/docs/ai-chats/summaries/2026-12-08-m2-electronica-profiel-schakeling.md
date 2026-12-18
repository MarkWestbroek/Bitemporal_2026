# Chat Samenvatting

## Metadata

- Datum: 2026-12-08 t/m 2026-12-18
- Titel: M2-ELECTRONICA — het profiel Schakeling (Claude-sessie)
- Bestandstamnaam: 2026-12-08-m2-electronica-profiel-schakeling
- Gerelateerde export: `../exports/2026-12-08-m2-electronica-profiel-schakeling.md`
- Gerelateerde branch/commit: main t/m ee7a64d5 (Schakeling 1.38.1)

## Doel

Een M2-profiel voor elektronische schakelingen: een schema tekenen in de Studio, heen en terug naar
KiCad, een SPICE-netlijst voor de simulatie, en een run bewaren in het register.

## Beslissingen

- Een schakeling is een **M2-descriptor plus adapter**, geen motorwerk: onderdeel, pootje, net en
  draad; de naam en waarde tekent de vorm zelf, omdat de draden lopen waar de motor zijn tekst zet.
- **KiCad is een rondreis** inclusief symbolen; KiCad-bibliotheken worden ingelezen van de eigen
  installatie en niet meegeleverd (licentie).
- **Bibliotheken zijn gebruikte projecten**, alleen-lezen: een onderdeeldefinitie met pootjes,
  grenswaarden en gedrag.
- **Gedrag van een chip** staat op de definitie: een SPICE-gedragsmodel (LM311, 4017, 4013), en
  sinds 1.37.0 ook een toestandsdiagram waar de live motor uit rekent.
- **Bewaar run** legt vast waarop de run draaide (schema, standen, toestandsdiagrammen) als
  modeldelen op hash, plus netlijst, golfvorm en chipoverzicht als bestand. Het V3-model van het
  domein simulatie bleef gelijk.
- **Functie van een onderdeel** (1.38.0): de naam blijft de referentie (P1), de functie ("attack")
  is een eigen eigenschap en een eigen veld in KiCad.
- **Tekstkleur op de plek** (1.38.1): een tekst op een gevuld vlak van het symbool krijgt de kleur
  van dat vlak, een tekst ernaast die van het canvas.

## Waarom deze keuze

De netlijst is de waarheid voor de simulatie en KiCad voor de print; Omnium voegt het model eromheen
toe (definities, bibliotheken, gedrag, runs). Daarom blijft alles wat KiCad of ngspice al kan daar,
en gaat het heen en terug zonder verlies. Het zichtbare simulatiescherm is van de sessie SIMSCH; de
vertaler en het bewaren zijn van deze sessie.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/diagramprofielen/schakeling/` (descriptor, vormen, spice, chipmodellen,
  grenswaarden, digitaleChips, functie, opVlak, runModeldelen, kicad/, voorbeelden/),
  `web/vite/src/studio/activities/simulatieSchakelingBewaren.jsx`, `web/vite/src/studio/simulatieOpslag.js`,
  `web/vite/src/diagramsvg/studio.js`, `docs/schematics/`, plannen in `docs/plans/`.
- API routes: geen nieuwe; gebruikt `POST /api/simulatie/bestanden`, `POST /registratie/`.
- DB/SQL: geen.
- Frontend: profiel Schakeling 1.0.0 → 1.38.1; voorbeelden in het project Schematics op app.

## Open punten

- Bewaarde runs teruglezen, vergelijken of narekenen in de Studio.
- Een blok toevoegen aan een schema uit KiCad; een geïmporteerd onderdeel koppelen aan zijn definitie.
- Een behuizing met delen (een gesplitste 4013 uit KiCad heeft nog geen gedragsmodel).

## Volgende stap

Geen lopend werk. De eerste bewaarde run op app (run 1, de deler met de 4013) is gecontroleerd.

## Geredigeerd in de export

Het id van een privéproject op app (3×) en de gebruikersnaam van een proefaccount (1×). Het
exportscript vond geen tokens; er staan geen wachtwoorden, sleutels of e-mailadressen van personen in.
