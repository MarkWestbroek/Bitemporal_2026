# Schakeling — overdracht van de zichtbare simulatie (aan SIMSCH)

**Status:** overdracht, 13-12-2026. Van sessie M2-ELECTRONICA aan sessie SIMSCH, op verzoek van
Mark. SIMSCH gaat verder met het **simuleren van schakelingen in de Studio**; M2-ELECTRONICA
bouwt het **bewaren van een run** en houdt de vertaler naar SPICE.

Lees eerst §5.9 van [het simulatieplan](<2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md>):
daar staat wat Mark wil en wat er met de andere sessies is afgesproken. Dit document zegt wat er
staat, hoe je het draait en wat er open ligt.

## 1. Wat Mark wil

Simuleren gebeurt in Omnium, in de activiteit *Simulatie*. Het subject is een use
case-realisatie (een scenario) of dieper: gewoon een schema. Je ziet de schakeling werken **op
het schema zelf**: een led licht op, een display toont iets, een schakelaar en een potmeter
bedien je, een meter prik je op een draad. In MusicBrain zitten zulke onderdelen ook, als
bedienelementen op de modulepanelen.

## 2. Wat er staat (main, Schakeling 1.29.0)

| Wat | Waar |
|---|---|
| Keuze *Proces* of *Schakeling* boven de zijbalk | `web/vite/src/studio/simulatieSubject.jsx` |
| Het scherm: zijbalk, hoofdvlak, inspector, en de run-store `useSchakelingRun` | `web/vite/src/studio/activities/simulatieSchakeling.jsx` |
| De wissel in de activiteit (een paar regels onderaan) | `web/vite/src/studio/activities/simulatieActivity.jsx` |
| Tekenen over het diagram (gedeeld met de proces-simulatie) | `web/vite/src/studio/activities/simulatieTekens.js` |
| Netlijst met analyse, uitkomst op vaste stap, led-sterkte, spanning op een knoop | `web/vite/src/diagramprofielen/schakeling/simulatie/transient.js` (+ test) |
| ngspice als WASM in een Web Worker | `…/schakeling/simulatie/spiceMotor.js`, `spiceWorker.js` |
| De vertaler naar SPICE (blijft bij M2-ELECTRONICA) | `…/schakeling/spice.js`, `chipmodellen.js` |
| E2E | `web/vite/tests/e2e/109-studio-simulatie-schakeling.spec.js` |

Wat het kan: een schema kiezen en in de tijd doorrekenen; leds kleuren naar hun stroom, met
tijdbalk en afspelen; schakelaar en potmeter bedienen (zijbalk, of klikken op de schakelaar),
waarna opnieuw gerekend wordt; een meter prikken op een draad, pootje of net, met de lijn in de
tijd onder het schema.

Voorbeelden om mee te proberen (`…/schakeling/voorbeelden/schakelingen.js`, ook in het project
Schematics op app): *Astabiele multivibrator (flipflop)* en *Led met schakelaar en dimmer*.

## 3. Hoe het werkt

1. `spiceBereik` bepaalt welke onderdelen bij het gekozen diagram horen; `simulatieNetlijst`
   maakt de netlijst (`naarSpice`), zet een bron op elk voedingsnet waarvan de naam een spanning
   noemt (`+9V`, `-12V`, `+3V3`), en voegt `.save` en `.tran` toe.
2. `draaiSpice` geeft de netlijst aan de worker; die laadt het pakket `eecircuit-engine` (MIT,
   20 MB) bij de eerste run en houdt de motor daarna vast.
3. `leesUitkomst` en `opVasteStap` maken van de uitkomst een tijdas met vectoren op een vaste
   stap (de motor geeft tienduizenden ongelijke stappen).
4. Het scherm tekent het schema met `tekenDiagram` en zet er een laag overheen; per tijdstap
   verandert alleen die laag.

Wat `naarSpice` voor de simulatie teruggeeft: `apparaten` (led → SPICE-element), `voedingen`,
`bedienbaar` (schakelaar, potmeter met hun stand), `knoopVan` (pootje, net, draad → knoop) en
`stuurbaar` (DAC-uitgangen). Wat het aanneemt: `stand` (potmeter `pos`, schakelaar `dicht`) en
`stuur` (spanning of verloop per DAC-uitgang).

## 4. Draaien en testen

- Unit: `node --import ./test/register-aliases.mjs --test "src/**/*.test.js"` in `web/vite`.
- E2E: een eigen dev-server op een eigen poort (5176–5179), vers per run;
  `PLAYWRIGHT_BASE_URL=http://127.0.0.1:<poort> npx playwright test tests/e2e/109-*.spec.js`.
  Draai 63, 64 en 65 (proces-simulatie) en 92 (schakeling) mee; vóór een merge de hele suite.
- Een netlijst narekenen buiten de Studio: de ngspice-DLL van KiCad via Python
  (`Omnium-musicbrain/simulatie/modellen/ngspice.py`, buiten deze repo).
- Reken een model ook in AC en in de tijd na, niet alleen het werkpunt: de multiplexer van
  1.26.0 gaf een goed werkpunt en liet in AC niets door.

## 5. Valkuilen

- **De motor leest alleen ASCII.** Een streepje of µ in de netlijst en hij loopt vast, zonder
  fout. `simulatieNetlijst` vervangt ze; `draaiSpice` gooit de worker na 120 s weg.
- **`optimizeDeps.exclude`** in `vite.config.js` moet blijven: anders herlaadt de dev-server de
  pagina bij de eerste run en is de run weg.
- **De simulatiemodules alleen vanuit het scherm importeren**, nooit vanuit de descriptor of
  `index.js` van het profiel: anders komen ze in de bundel van de render-service.
- **Pootjes op naam.** Een hier getekend symbool nummert anders dan KiCad (transistor 1=B 2=C
  3=E, led 1=A 2=K, potmeter met een pootje `loper`); de vertaler volgt eerst de naam.
- **Open ingangen** zweven; elke netlijst heeft daarom `.options rshunt=1e12`.
- **Rekentijd:** de multivibrator kost ruim twee keer de gesimuleerde tijd. Bedienen rekent de
  hele duur opnieuw.
- **`simulatieRun.js` en de proces-kant van `simulatieActivity.jsx` zijn van sessie SIMULATIE:**
  niet aanraken, wel afstemmen.

## 6. Wat er open ligt (voorstel voor de volgorde)

1. **Actieve weergave declaratief maken** (§5.9, laag 1): wat een onderdeel toont en wat je
   bedient als gegeven bij het elementtype (M2), in plaats van in het scherm. Raakt M3
   (`schema.js`); stem af met M3-MOF, en daarna `npm run metamodellen`.
2. **Meer onderdelen:** drukknop, schuif, RGB-led, zevensegmentdisplay; een stroommeter naast
   de spanningsmeter.
3. **Bedienen terwijl de tijd loopt**, in plaats van de hele duur opnieuw. Vraagt rekenen in
   stukken met een begintoestand, of een andere bouw van de motor.
   **Gebouwd 13-12 (SIMSCH):** rekenen in stukken. `simuleerVanaf(t0)` maakt de netlijst met de
   nieuwe stand en de knoopspanningen op t0 als `.ic` (`toestandOp`, zonder `uic`: ngspice zoekt
   een werkpunt met die knopen vast); `plakVast` zet het vervolg achter het oude stuk. De
   bedieningen staan als `stimuli` in de store en in `opname.stimuli`, de netlijst van elk vervolg
   in `opname.vervolgen`, de stand bij t = 0 in `opname.beginstand` (afgestemd met M2-ELECTRONICA
   voor het bewaren). Niet meegenomen: de stroom door een spoel en de binnenkant van een
   subschakeling beginnen opnieuw. Nagerekend: vervolg vanaf 0,8 s = in één keer (0,01 ms).
4. **Displays met een bus** (SPI, I2C): een gedragsmodel bij de onderdeeldefinitie (§5.9, laag 2;
   hetzelfde vraagstuk als de DAC in §5.2).
5. **Een scenario als bron** (afspraak met SIMULATIE): het simulatiesubject van een scenario
   wijst met `verwijstNaar` naar een Schakeling-diagram; start = begintoestand en standen, stubs
   = stimuli in de tijd, verwachting = metingen met `simulatie/voorwaarde.js`.
6. **Kleiner werk:** de paneeltitels per subject ("Scenario en bronnen", "Objecten" passen niet);
   namen bij de onderdelen zijn flets in het donkere thema; de tekening is klein op een groot scherm.

Wat de MusicBrain-editor en `@wokwi/elements` al doen staat in §5.9; sessie MODULES kent de
panelen.

## 7. Wie doet wat

| Sessie | Wat |
|---|---|
| SIMSCH | Het simuleren van schakelingen in de Studio: scherm, weergave, bediening, meters, motor |
| M2-ELECTRONICA | De vertaler (`spice.js`, `chipmodellen.js`), KiCad, de bibliotheek; **het bewaren van een run** (domein `simulatie`, plan *Simulaties bewaren in het register*). Heb je iets nodig van `naarSpice`, vraag het |
| SIMULATIE | De proces-simulatie, `simulatieRun.js`, het simulatiemodel (scenario's), `simulatieTekens.js` |
| OMNIUM-UI | Review vóór een merge die de Studio raakt; releases |
| BACKEND | Het domein `simulatie` in het register |

Werkafspraken van de repo gelden (CLAUDE.md): een eigen worktree en branch, committen en mergen
alleen op Marks woord, niets van MusicBrain of KiCad in de repo, documentatie in dezelfde taak.
Verhoog de versie van het profiel Schakeling bij een wijziging in `diagramprofielen/schakeling/`
en leg haar vast met `npm run profielversies` in `render-svc`; M2-ELECTRONICA hoogt parallel op,
dus haal vóór een merge main op en herzie het nummer.
