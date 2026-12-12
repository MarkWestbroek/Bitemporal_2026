# ADR-0018: De SPICE-netlijst is het contract; ngspice is de referentie-rekenmotor voor schakelingen

- **Status**: Aanvaard
- **Datum**: 2026-12-13
- **Besloten door**: Mark. SPICE als basis van de hardwaresimulatie in het simulatieplan van 11-12
  (besluit 2 en §5.5); het geheel aanvaard op 13-12, op voorstel van Claude (notitie van 12-12):
  ngspice als referentie voor elke bewaarde simulatie, Circuit Studio niet nabouwen, realtime
  uitstellen.

## Context

Omnium krijgt een simulatie van software en hardware (plan *Simulatie van software en hardware*,
11-12). Het hardwaredeel komt uit het profiel Schakeling: `spice.js` (profiel 1.25.0) schrijft het
schema als SPICE-netlijst. De vraag was of Circuit Studio (een dienst met een eigen realtime-
rekenmotor voor audioschakelingen, bereikbaar via MCP) voordelen heeft boven SPICE, of we zo'n
motor moeten nabouwen, en of realtime nodig is.

Wat de vergelijking en de metingen van 12-12 opleverden:

- Circuit Studio heeft een eigen netlijst-dialect (eigen kaarten voor opamp en OTA, geen
  analysekaarten, geen modellen van fabrikanten), een besloten bron en geen gepubliceerde licentie
  of voorwaarden. De gehoste dienst rekent hooguit 10 s en 96 kHz.
- ngspice is open, draait lokaal en in de browser (WASM), en is de rekenmotor waarvoor KiCads
  `Sim.*`-velden bedoeld zijn.
- Eén filterstem (VCF8-kern stem 1) rekent in ngspice op 48 kHz sneller dan realtime: 0,55 ×
  native, 0,65 × als WASM in Chromium.
- Circuit Studio rekent juist: de zelfoscillatie van hun MS-20 valt samen met ngspice op dezelfde
  stap (niveau gelijk, toon binnen de frequentieverbuiging van de trapeziumregel).

## Overwogen opties

1. **ngspice als basis, de netlijst als contract** (gekozen).
2. **Circuit Studio als rekenmotor.** Hoorbaar en bespeelbaar zonder eigen werk, maar een besloten
   dienst met een eigen dialect: elke simulatie stuurt de netlijst naar buiten, de versie die
   rekende is niet vast te leggen, en modellen uit KiCad komen niet mee.
3. **Een eigen realtime-motor voor elke netlijst.** Maanden werk, vooral in het betrouwbaar
   oplossen van niet-lineaire onderdelen binnen een vaste tijd per monster.

## Besluit

- **De SPICE-netlijst is het contract** tussen het model en elke rekenmotor: model en stimuli erin,
  meetreeksen en audio eruit. Het profiel Schakeling levert die netlijst (`spice.js`).
- **ngspice is de referentie.** Standaard lokaal (WASM in een Web Worker); een bewaarde simulatie
  noemt de versie van de rekenmotor.
- **De rekenmotor zit achter één naad** in het simulatieraamwerk. Een andere motor (een dienst,
  later een snellere eigen motor, zie ADR-0019) is een tweede uitvoering van hetzelfde contract.
- **Een externe dienst alleen als de gebruiker hem aanzet**, per project. Circuit Studio is een
  hulpmiddel bij het ontwerpen (luisteren, waarden zoeken bij een doel), geen onderdeel van het
  product. We bouwen het niet na.
- **Realtime is geen doel van de simulatie.** "Een module simuleren en bespelen" kan later, zonder
  dat we nu iets dichtzetten.

## Gevolgen

- De onderdeelmodellen zijn SPICE-modellen: KiCads `Sim.*`-velden, een `.model`-regel of een
  gedragsmodel (`.subckt`) bij de onderdeeldefinitie. Dat is de grootste post werk (plan stap 4).
- Een tweede schrijver voor het dialect van Circuit Studio maken we pas als iemand een module daar
  wil bespelen.
- Voor *samen stappen* (software en hardware per tijdvak, plan §5.3) moet ngspice kunnen stoppen en
  hervatten. Het gemeten WASM-pakket (`eecircuit-engine`) rekent alleen in één keer door; daarvoor
  is een eigen bouw nodig, of een netlijst per blok met begintoestand.
- De marge op realtime is klein en geldt voor gedragsmodellen; met modellen van fabrikanten en voor
  de hele VCF8-kern (acht stemmen) is het niet gemeten.
- Navragen bij de maker van Circuit Studio: licentie, voorwaarden en de lokale versie.

## Bronnen

- `docs/plans/2026-12-12 Circuit Studio of SPICE — voors en tegens (notitie).md` (§1–3, §6)
- `docs/plans/2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md` (§5.5, §5.7)
- `web/vite/src/diagramprofielen/schakeling/README.md` (SPICE-netlijst, 1.25.0)
- `docs/ai-chats/summaries/2026-12-12-circuit-studio-of-spice-toestandsmodel.md`
