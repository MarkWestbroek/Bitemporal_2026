# Chat Samenvatting

## Metadata

- Datum: 2026-12-12
- Titel: circuit-studio-of-spice-toestandsmodel
- Bestandstamnaam: 2026-12-12-circuit-studio-of-spice-toestandsmodel
- Gerelateerde export: ../exports/2026-12-12-circuit-studio-of-spice-toestandsmodel.md
- Gerelateerde branch/commit: main (c56dcc60, eaed082a, 1198cca2); kopie op
  `origin/docs/circuit-studio-of-spice`
- Soort sessie: Claude Code (sessie CC-SPICE)

## Doel

Uitzoeken of Circuit Studio voor de simulatie van schakelingen voordelen heeft boven SPICE, hoe
moeilijk het na te bouwen is en of realtime nodig is. Daarna: kan het voor de onderdelen van
MusicBrain effectiever dan met SPICE?

## Beslissingen

- ngspice blijft de basis en de referentie voor de simulatie; Circuit Studio is een aanvulling
  (horen, bespelen, waarden zoeken), geen vervanger, en wordt niet nagebouwd.
- Realtime in Omnium is uitgesteld; de SPICE-netlijst blijft het contract en de rekenmotor blijft
  verwisselbaar.
- Het toestandsmodel (netlijst → vaste stap → klein niet-lineair stelsel per monster) is als
  tweede rekenmotor het overwegen waard; nog geen besluit om het te bouwen.
- Mark wil in 2027 de echte MS-20, de Korg Prologue en de SID's meten als ijkpunt.

## Waarom deze keuze

- Circuit Studio heeft een eigen rekenmotor en netlijst-dialect, een besloten bron en geen
  gepubliceerde licentie; ngspice is open, draait lokaal en sluit aan op KiCad en `spice.js`.
- Gemeten: stem 1 van de VCF8-kern rekent in ngspice op 48 kHz 0,55 × realtime native en 0,65 × als
  WASM in Chromium. Een afgeleid toestandsmodel rekent dezelfde stem 60 keer sneller dan realtime,
  met een verschil van −46 dB (48 kHz) tot −80 dB (192 kHz) tegenover ngspice.
- Voor de beperkte set onderdelen van MusicBrain is de vereenvoudiging een klein, deterministisch
  programma; de moeite zit in de onderdeelmodellen en de regels per soort onderdeel.

## Gewijzigde onderdelen

- Bestanden: `docs/plans/2026-12-12 Circuit Studio of SPICE — voors en tegens (notitie).md` (nieuw,
  §1–6); verwijzing in §5.5 van het simulatieplan van 11-12.
- API routes: geen.
- DB/SQL: geen.
- Frontend: geen.
- Buiten de repo: meetscripts in `Omnium-musicbrain/simulatie/` (`ngspice`, `toestandsmodel`,
  `ms20-circuit-studio`, `korg35-ngspice`).

## Open punten

- Snelheid van ngspice op de hele VCF8-kern (wacht op de chipmodellen, plan stap 4).
- ngspice als WASM per tijdvak laten stoppen en hervatten (het gemeten pakket kan dat niet).
- Licentie en lokale versie van Circuit Studio navragen bij de maker.
- Toestandsmodel: regels per soort onderdeel (schakelaar, DAC, VCA), vastlopen binnen de
  schakeling, en een tweede module als toets.
- Meten aan de echte MS-20, Prologue en SID's (2027).

## Volgende stap

Mark kiest of het toestandsmodel een vervolg krijgt (optimaliseren en een tweede module), of dat
eerst de keten uit het simulatieplan (stap 4 en 6) met ngspice wordt afgemaakt.

## Vervolg (13-12 t/m 18-12)

De sessie liep door na de eerste export; de export is op 18-12 opnieuw gemaakt en bevat nu alles.

- Het toestandsmodel is gebouwd als live rekenmotor in JavaScript naast ngspice
  (`web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/`, zie de README daar).
  ADR-0018 is aanvaard, ADR-0019 is nog een voorstel.
- Uitgebreid met onder meer deelstappen, het fijne model, digitale chips en de koppeling met de
  zichtbare simulatie (sessie SIMSCH).
- Warme kernen (17-12, `e2fe4696`): de code van een kern is gesplitst in vorm en getallen, zodat een
  andere stand van een potmeter dezelfde, al opgewarmde functie hergebruikt. Gemeten in de browser
  over 360 standen: de onderbrekingen bij het draaien gingen van 1969 naar 0 (stem) en van 4 naar 0
  (fuzz met ruis). Uitgebracht in studio 0.68.0.
- Open: ongeveer twintig monsters in de fuzz met ruis die 7–9 ms kosten, een schakelaar die de vorm
  verandert (koude kern), de multivibrator, ADR-0019, en de toets van de digitale chips tegen
  ngspice.
