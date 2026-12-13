# Simulatieweergaven — onderdelen tonen en bedienen in de simulatie (notitie)

**Status:** voorstel, 13-12-2026, sessie SIMSCH. Nog niets gebouwd.
**Vervangt:** laag 1 van §5.9 in [het simulatieplan](<2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md>)
en punt 1 van §6 in [de overdracht](<2026-12-13 Schakeling — overdracht zichtbare simulatie (aan SIMSCH).md>).
Daar stond dat wat een onderdeel toont of bedient een gegeven bij het elementtype wordt (M2).
Mark (13-12) wil het andersom.

## 1. Het uitgangspunt

> Een onderdeel hoeft niet te weten hoe het gevisualiseerd of gesimuleerd wordt, tenzij het een
> heel concreet onderdeel is (een display van type XYZ, een rode led type x, diameter y). Anders
> voegt de simulatie dat toe, op basis van kennis van onderdelen. De simulatie hangt af van het
> schema en niet andersom. (Mark, 13-12)

Dus:

- **Het schema blijft abstract.** Een led, een schakelaar, een potmeter: het profiel Schakeling
  (M2) en het schema (M1) krijgen er niets bij. Het M3 blijft ongemoeid.
- **De simulatie kiest de vorm** uit een eigen bibliotheek van *simulatieweergaven*, met de
  bedienelementen van de MusicBrain-editor als basis (besluit Mark 13-12: overnemen).
- **Een concreet onderdeel mag zijn eigen weergave meebrengen**: de onderdeeldefinitie in de
  bibliotheek (waar ook `simModel` staat) kan een weergave en, waar nodig, een gedragsmodel noemen.
  Dat is de uitzondering, niet de regel.

## 2. Begrippen

| Begrip | Wat het is | Voorbeeld |
|---|---|---|
| **Onderdeel** | Een element in het schema (M1), abstract | D1, een led, waarde "rood" |
| **Simulatieweergave** | Een soort uit de bibliotheek: hoe iets getoond of bediend wordt | `led`, `display`, `meter`, `knob`, `toggle` |
| **Signaal** | Wat de motor levert of aanneemt, met eenheid en bereik | stroom door D1 (A), spanning op knoop N3 (V), stand van RV1 (0..1) |
| **Koppeling** | Onderdeel of plek → weergave + signaal | D1 → `led` op de stroom door D1, vol bij 5 mA |
| **Plek** | Waar de weergave staat | *op het onderdeel* (over het symbool heen) of *op een paneel* naast het schema |
| **Opstelling** | Alle koppelingen en het paneel van één simulatie samen | zie §6 |

Een probe is in deze termen een koppeling zonder onderdeel: een meter op een plek (draad, pootje,
net), op de spanning van die knoop.

## 3. De bibliotheek van weergaven

Overgenomen uit de MusicBrain-editor (`editor/src/modular-mb/types.ts` en de glyphs in
`ModulePanel.tsx`, MIT), aangevuld waar de simulatie meer vraagt:

| Soort | Toont of bedient | Uit MusicBrain | Wat erbij moet |
|---|---|---|---|
| `led` | toont: helderheid uit een signaal | `LedControl` (aan/uit, kleur, maat) | helderheid 0..1 in plaats van aan/uit; later RGB (drie signalen) |
| `display` | toont: een getal of tekst | `DisplayControl` (cijfers, stijl led/oled, formaat) | binden aan een signaal in plaats van een control; zevensegment per segment (punt 4 van de overdracht) |
| `meter` | toont: een waarde, digitaal of analoog | — (MusicBrain heeft alleen `OutVuMeter`) | nieuw: digitaal = een `display` met eenheid; analoog = een wijzer met schaal |
| `knob`, `slider` | bedient: een waarde in een bereik, met verloop lin/log/exp | `KnobControl`, `SliderControl`, `taper.ts` | — |
| `toggle`, `switch` | bedient: aan/uit, of een stand uit een lijst | `ToggleControl`, `SwitchControl` | — |
| `button` | bedient: zolang ingedrukt (of drukken = om) | `ButtonControl` | — |

`joystick` en `exotic` laten we voorlopig weg.

Per soort leggen we vast wat het signaal moet zijn (eenheid, bereik). Dat is het advies van
MODULES: neem het kanaal van de motor terug naar de weergave meteen in het contract op (id,
eenheid, bereik, hoe vaak).

## 4. De koppeling: standaard, en per simulatie te veranderen

De simulatie kent de onderdelen van het profiel Schakeling en geeft elk een **standaardweergave**.
Dat is de "kennis van onderdelen" van Mark, en die staat aan de kant van de simulatie:

| Elementtype (Schakeling) | Standaardweergave | Signaal |
|---|---|---|
| `led` | `led`, kleur uit de waarde (rood, groen, …) | stroom door het onderdeel, vol bij 5 mA |
| `schakelaar` | `toggle` | stand dicht/open |
| `drukknop` (nog te tekenen) | `button` | stand dicht zolang ingedrukt |
| `potmeter` | `knob`, verloop uit de waarde (`B10k` lin, `A10k` log) | loper 0..1 |
| een probe | `meter`, digitaal | spanning op de knoop |

**Per simulatie** kan de gebruiker het anders zetten: een potmeter als schuif, een meter analoog,
een led op een paneel in plaats van op het schema. **Een concreet onderdeel** uit de bibliotheek
gaat voor de standaard: noemt de definitie een weergave (bv. `display`, 4 cijfers, rood
zevensegment), dan is dat de standaard.

## 5. Waar een weergave staat

Twee plekken, en een weergave mag op allebei staan:

1. **Op het onderdeel.** De weergave tekent over het symbool heen of in plaats ervan, op dezelfde
   plek in het schema. Zo werkt de led nu al (het symbool kleurt mee). Een knop of een meter krijgt
   hier een kleine vorm naast het symbool.
2. **Op een paneel naast het schema.** Een paneel zoals in MusicBrain: een vlak in millimeters met
   de weergaven erop, vrij te schikken. Handig om een schakeling te bespelen zoals het echte
   apparaat, en de plek voor wat in het schema niet past (een display van 128×64).

Het paneel volgt de vorm van een MusicBrain-modulepaneel (`ControlPlacement`: een id, een
positie in mm, een maat). Een bestaand MusicBrain-paneel als paneel gebruiken, met de controls
gekoppeld aan onderdelen van het schema, is daarmee later mogelijk. Dat werken we nu niet uit.

## 6. Het formaat: de opstelling, en het scenario erbij

Eén JSON-vorm voor de opstelling. Zo ziet ze eruit voor de multivibrator:

```json
{
  "formaat": "omnium-simulatie-opstelling/1",
  "schema": "<diagram-id>",
  "koppelingen": [
    { "id": "d1", "onderdeel": "<id van D1>", "weergave": { "soort": "led" },
      "signaal": { "stroom": "<id van D1>", "vol": 0.005 }, "plek": ["onderdeel", "paneel"] },
    { "id": "m1", "plek-in-schema": "<id van een draad>", "weergave": { "soort": "meter", "stijl": "analoog", "min": -10, "max": 10 },
      "signaal": { "spanning": "<id van de draad>" }, "plek": ["onderdeel"] }
  ],
  "paneel": { "breedte": 60, "hoogte": 40, "plaatsing": { "d1": { "x": 10, "y": 12, "maat": "medium" } } }
}
```

Alleen wat afwijkt van de standaard (§4) hoeft erin; een lege opstelling geeft wat de simulatie
nu laat zien.

**Een scenario** (punt 5 van de overdracht, afspraak met SIMULATIE) voegt daar de tijd aan toe:

```json
{
  "start": { "standen": { "<id van RV1>": { "pos": 0.3 }, "<id van SW1>": { "dicht": false } } },
  "stimuli": [ { "t": 0.3, "onderdeel": "<id van SW1>", "stand": { "dicht": true } } ],
  "verwachtingen": [
    { "van": 0.5, "tot": 2.0, "signaal": { "stroom": "<id van D1>" }, "voorwaarde": { ">": 0.005 } }
  ]
}
```

De voorwaarden zijn die van `simulatie/voorwaarde.js`, zoals bij de proces-simulatie. Waar het
scenario staat:

- **In het simulatiemodel** (profiel `simulatiemodel05`). Een simulatiesubject wijst met
  `verwijstNaar` naar het Schakeling-diagram. Start, stubs en verwachting van het scenario dragen
  de standen, de stimuli en de metingen. Dat is de afspraak met SIMULATIE. Een sequentiediagram
  (SEQ) als bron past daar ook in: een bericht op de levenslijn van een onderdeel is dan een
  stimulus.
- **Als los bestand** met dezelfde vorm, voor wie zonder simulatiemodel wil werken of een
  scenario wil uitwisselen.

Bij een bewaarde run hoort de opstelling erbij (in `opname`, afstemmen met M2-ELECTRONICA): wat je
op het moment van rekenen zag, is deel van wat er gebeurd is.

## 7. De MusicBrain-componenten overnemen

Besluit Mark 13-12: overnemen. Hoe:

- **Een kopie, eenmalig, niet als afhankelijkheid.** De MusicBrain-editor is een privé-pakket en
  de glyphs zitten in `ModulePanel.tsx` (1400 regels), verweven met de bank-, Teensy- en
  tekst-context van de editor. We halen de glyphs voor led, display, knob, slider, toggle, switch
  en button eruit, met `taper.ts`.
- **Naar JavaScript.** De Studio gebruikt geen TypeScript; de typen worden JSDoc, zoals elders in
  `web/vite`.
- **Herkomst vastleggen.** Bovenaan elk bestand: de MIT-licentie van MusicBrain, het bronbestand
  en de commit (`6f3eb6ce`, 13-12). Een kopie loopt uit de pas met het origineel. Dat nemen we
  bewust voor lief: de simulatie heeft andere wensen (helderheid in plaats van aan/uit, binden aan
  een signaal in plaats van een control).
- **Plek:** `web/vite/src/studio/simulatie-weergaven/` (de componenten en de bibliotheek), los van
  het profiel Schakeling. Zo komen ze niet in de bundel van de render-service.

De overdracht zegt "niets van MusicBrain of KiCad in de repo". Dat gaat over gegevens en modellen
van MusicBrain. Deze componenten zijn code van Mark onder MIT, en het overnemen is zijn besluit.

## 8. Wat dit van anderen vraagt

| Sessie | Wat |
|---|---|
| M2-ELECTRONICA | `naarSpice`: de stroom door elk onderdeel kunnen bewaren, niet alleen door een led (een `.save @x[i]` per gevraagd onderdeel); de opstelling mee in `opname`; grenswaarden uit de datasheet bij de onderdeeldefinitie, voor waarschuwingen (bv. VEBO van de BC547) |
| SIMULATIE | Het scenario voor een schakeling in het simulatiemodel (§6) |
| MODULES | Meekijken naar de overgenomen controls; of een MusicBrain-paneel later als paneel kan dienen |
| M3-MOF | Niets: het M3 blijft ongemoeid |

## 9. Stappen

1. **De bibliotheek**: de glyphs overnemen (§7). Led met helderheid, meter nieuw.
   **Gebouwd 13-12** in `web/vite/src/studio/simulatie-weergaven/`: `taper.js` (overgenomen),
   `weergaven.js` (de soorten, de standaardkoppeling, `weergaveVoor`, en wat een weergave op een
   tijdstip toont: helderheid, meting met voorvoegsel, wijzerstand, meterschaal, displaytekst; met
   tests) en `glyphs.jsx` (knob, slider, toggle, switch, button, display, led, meter; `Weergave`
   kiest op soort). Een concreet onderdeel brengt zijn weergave mee als `data.simWeergave`. Nog
   nergens gebruikt: dat is stap 2.
2. **De standaardkoppeling** (§4) in het scherm, met de nieuwe weergaven op het onderdeel. Het
   gedrag blijft gelijk aan Schakeling 1.29.0; de e2e-test 109 moet groen blijven.
   **Gebouwd 13-12** in `studio/activities/simulatieSchakeling.jsx`: een laag `g.sim-weergaven`
   bovenin de `<svg>` van het schema, waarin React de weergaven tekent (een portal). De plek komt
   uit de omvang van het onderdeel, omgerekend naar de ruimte van de `<svg>` (een gedraaid
   onderdeel geeft geen gedraaide knop); de glyphs staan op schaal 3. De potmeter is een
   draaiknop (slepen, wieltje) en de schakelaar een tuimelschakelaar, over hun symbool. Een meter
   is een digitale meter naast het punt waarop hij prikt, met voorvoegsel (105 mV). De led blijft
   zijn symbool kleuren: dat is de led-weergave op het onderdeel. In de inspector kies je per
   potmeter draaiknop of schuif, en per meter digitaal of analoog (een analoge meter krijgt een
   ronde schaal rond wat hij in de run te zien krijgt). Die keuzes staan in de store als
   `opstelling` en `meters[].stijl`, nog niet bewaard (stap 5). E2E 109 dekt knop, wieltje, schuif
   en analoge meter.
   Na de eerste blik van Mark (13-12): de meter staat groter (schaal 4,5) en een klik op de meter
   zelf wisselt tussen digitaal en analoog; de stip op de draad blijft de plek om hem weg te halen.
3. **Het paneel** naast het schema: weergaven erop zetten, schikken, bedienen.
4. **De meter**: digitaal en analoog, op een plek of op het paneel; een stroommeter erbij.
5. **De opstelling bewaren**, als bestand en bij een run.
6. **Het scenario**: start, stimuli in de tijd en verwachtingen (met SIMULATIE). Stimuli in de tijd
   vragen rekenen in stukken, of de stand als bron in de tijd in de netlijst (punt 3 van de
   overdracht).
7. **Meer onderdelen**: drukknop, RGB-led, zevensegmentdisplay; daarna displays met een bus.

## 10. Besloten (Mark 13-12)

- Een weergave *op het onderdeel* staat **over het symbool heen**; het schema blijft leesbaar.
- Een opstelling die niet in een scenario staat, blijft **bij de gebruiker in de Studio**, met
  exporteren als bestand. Pas in een scenario of een run komt ze in het register.
- Een paneel naast het schema (stap 3) komt **later, als het nodig is**. Eerst stap 1.
