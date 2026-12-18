# Chat Samenvatting

## Metadata

- Datum: 2026-12-13 t/m 2026-12-18
- Titel: SIMSCH — de zichtbare simulatie van schakelingen, het paneel en de taal Paneel
- Bestandstamnaam: 2026-12-13-simsch-simulatie-schakelingen-paneel
- Gerelateerde export: `../exports/2026-12-13-simsch-simulatie-schakelingen-paneel.md` (Claude-sessie)
- Gerelateerde branch/commit: main t/m `eb5ba8f0`; o.a. `3c46c619` (schermtoetsenbord), `ced723a3` (paneel van de
  stem), `4104230b` (patches), `b040b5c3` (taal Paneel), `eb5ba8f0` (paneel uit een schema)

## Doel

De simulatie van een schakeling in Omnium Studio bespeelbaar maken: live geluid, een toetsenbord, een scoop, een
paneel met knoppen in plaats van onderdeelnummers, patches, en het paneel als model in een eigen taal.

## Beslissingen

- **Schermtoetsenbord** met muis, de toetsen AWSEDFTGYHUJKL en + en − voor het octaaf.
- **Scoop:** *Toon volgen* als vinkje (geen frequentieknop), tijd en volt per vakje, en een verstelbaar venster.
- **Paneel:** de speler ziet attack en cutoff, niet P1 en P7. Een onderdeel kan een *functie* dragen (Schakeling
  1.38.0, gebouwd door M2-ELECTRONICA).
- **Patches** in het formaat van MusicBrain; waarden in ms en Hz waar ze gemeten zijn. ADR-0019 aanvaard.
- **Taal Paneel (M2, `paneel05`):** een front is een diagram; de koppeling met het schema staat in een realisatie,
  niet op de control; één tekening voor Modelleren en de simulatie. M3 en de motor bleven ongewijzigd.
- **Paneel maken uit een schema** staat als knop in de simulatie; bij de stem wordt haar vaste paneel het model.
- **Schematics** mag negen rubrieken hebben plus de map TEST.

## Waarom deze keuze

De koppeling in een realisatie houdt het paneel los van één schema: dezelfde module kan door een ander schema of
later door een digitale emulatie worden uitgevoerd. Eén tekenaar voor Modelleren en de simulatie voorkomt dat het
front op twee plekken anders uitziet.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/diagramprofielen/paneel/`, `web/vite/src/studio/simulatie-weergaven/`,
  `web/vite/src/studio/activities/simulatieSchakeling.jsx`, `docs/plans/2026-12-17 Profiel Paneel …`,
  `docs/plans/2026-12-13 …` (§8.25–8.28)
- API routes: geen
- DB/SQL: geen
- Frontend: Simulatie (schakeling), nieuwe taal Paneel in de set Elektronica; render-service en MCP kennen het profiel

## Open punten

- "Soms ruisig" geluid: mogelijk de geluidsoverdracht van een verbinding op afstand; nog niet vastgesteld.
- Een keuzeschakelaar doet nog niets in de simulatie; panelen uit gebruikte projecten werken nog niet.
- Het paneel van de stem staat nog niet in het project Schematics op app.

## Volgende stap

Stap 4 van het plan Profiel Paneel: meten (richting van elke knop, waarden in ms en Hz). Daarna de lezer en schrijver
voor het paneelformaat van MusicBrain.
