# Paneel op een WASM-module — een tweede realisatie (voorstel, 2026-12-18)

Voorstel van SIMSCH, op vraag van Mark (18-12). Het bouwt voort op het plan *Profiel Paneel* (17-12) en op wat er
over WASM al besloten is in *Simulatie van software en hardware* (11-12, §5.1) en *C++ als UML* (11-12, §6.1).
Er is nog niets gebouwd.

## 1. Wat het oplevert

Achter een paneel zit nu een schema. Met dit voorstel kan er ook een **WASM-module** achter zitten: dezelfde code
die op de hardware van MusicBrain draait. Je speelt dan op hetzelfde front, met dezelfde patches, en kiest wat je
hoort: de analoge schakeling of de digitale module. Zo vergelijk je een emulatie met haar voorbeeld, en kun je een
module van MusicBrain in Omnium horen zonder dat er een schema van bestaat.

## 2. Wat er al ligt

**In MusicBrain** (nagekeken in de repo op deze pc, 18-12):

- Eén vaste interface voor elke module (`tools/mmb-wasm/mmb_abi.h`). De module **beschrijft zichzelf**: haar
  type, klok (samplerate en blokgrootte), ingangen en uitgangen met hun soort (audio, cv, gate), en haar controls
  met een id en een waarde. Rekenen gaat per blok (`mmb_render`).
- **114 gebouwde modules** in `editor/public/wasm/`, samen 13,5 MB: filters (VCF, MS-20), oscillatoren, enveloppen,
  echo's, de kernen van Mutable Instruments, een DX7.
- Afspraken over signalen: cv in volt met 1 V per octaaf en 0 V op de middelste C, een gate is hoog vanaf 0,5,
  audio loopt van −1 tot 1.
- Een algemene gastheer voor de browser (`mmb-worklet.js`) die elke module laadt en omrekent naar de samplerate
  van de geluidskaart.

**In Omnium:**

- Een module in de taal Paneel kan **meer dan één realisatie** hebben; het paneel kent zijn schema niet.
- Het **artefact** in component & deployment heeft sinds 1.1.0 een pin: repo, versie (commit of tag) en pad.
- Besloten op 11 en 12-12: Omnium compileert niet, het bouwende project levert het bestand, de pin is de
  git-commit, en de klok hoort bij de component.
- De C++-lezer herkende 121 van de 123 moduletypen van MusicBrain met hun poorten; die staan in het project
  MusicBrain op app.

Niet nagekeken: of elke control van 0 tot 1 loopt, en de licentie van elke overgenomen kern afzonderlijk (de repo
zelf is MIT).

## 3. Het voorstel

### De realisatie krijgt een soort

Een realisatie is nu altijd een schema. Ze krijgt een eigenschap **soort**: *schema* of *WASM-module*. Bij een
WASM-module wijst ze naar een **artefact** (het `.wasm`-bestand met zijn pin). Een regel zegt dan niet "deze knop
hangt aan P1" maar "deze knop hangt aan control `cutoff`": het veld *hangt aan* bestaat al en krijgt het id uit de
module. Voor een poort is dat het id van de ingang of uitgang.

Omdat de module zichzelf beschrijft, controleert de Studio de regels bij het laden: een id dat de module niet kent
geeft een waarschuwing, net als nu een control zonder onderdeel.

Dit is taal Paneel **1.1.0**. M3 en de motor veranderen niet.

### Paneel maken uit een module

Zoals *Maak een paneel* bij een schema: de Studio leest de module en zet een knop per control en een poort per
ingang en uitgang klaar, al gekoppeld. De soort van een poort (audio, cv, gate) en de richting komen uit de module
en hoeven dus niet geraden te worden. Bestaat het paneel al, zoals bij de stem, dan maak je alleen een tweede
realisatie en koppel je de knoppen aan de controls.

### Spelen

- De simulatie krijgt een kleine **gastheer** die één module laadt en in de geluidsketen zet, op de plek waar nu
  de live motor van het schema staat.
- Het klavier geeft de toonhoogte als cv en de aanslag als gate, volgens de afspraken van MusicBrain. De invoer
  die er al is (toon, ruis) gaat naar een audio-ingang.
- De scoop, de meters op de poorten, *Neem op* en de patches werken zoals nu: ze zien alleen het paneel.
- Heeft een module twee realisaties, dan kies je in de simulatie welke je hoort. Wisselen houdt de standen van de
  knoppen vast.

### Waar het bestand vandaan komt

Het model legt vast **welk** bestand het is (repo, versie, pad, en een hash zodat een ander bestand opvalt). Het
bestand zelf staat niet in het model. Voor de eerste versie: je kiest het bestand op je pc en de Studio onthoudt het
in de browser. Later kan het uit de opslag van de server komen, zoals bij bewaarde simulaties.

### Veiligheid

Een WASM-module draait in de zandbak van de browser en kan niet bij bestanden of het netwerk. De Studio laadt
alleen een bestand dat de gebruiker zelf kiest, geeft de module geen andere functies dan de interface vraagt, en
begrenst de grootte. Dat past bij de eerdere regel: lezen ja, uitvoeren alleen in de zandbak.

## 4. Niet in dit voorstel

- **De keten firmware → chips → schakeling** (simulatieplan stap 6): de bus-frames van MusicBrain naar een
  chipmodel en dan naar SPICE. Dat is ander werk; hier klinkt de module zelf.
- **Meer modules met kabels ertussen.** Dat is het rack uit het plan Profiel Paneel. Hier speelt één module.
- **Meerstemmigheid, MIDI en samples.** De interface heeft er ingangen voor; de eerste versie gebruikt ze niet.
- **Waarden in Hz en ms.** Zonder meten tonen de knoppen procenten. Meten (stap 4 van Profiel Paneel) werkt
  straks voor beide soorten realisatie.

## 5. Stappen

1. **Een module laden en horen**, los van het paneel: de gastheer, met het MS-20-filter op de toon of ruis die
   er al is. Dit toont of het klinkt en wat het de processor kost.
2. **De realisatie van soort WASM-module**, met *Paneel maken uit een module* en de controle van de regels.
3. **Spelen**: klavier naar cv en gate, patches, scoop en meters.
4. **Naast elkaar**: een schema en een module achter hetzelfde paneel, en wisselen tijdens het spelen.

Na stap 1 weten we of de aanpak klopt; na stap 3 speel je elke module van MusicBrain op een paneel.

## 6. Besloten door Mark (18-12)

- **Een eigen gastheer in Omnium.** De speler van MusicBrain is gericht op meer modules tegelijk en op
  meerstemmigheid; dat is hier niet nodig.
- **De proef: het MS-20-filter, en daarna een module die zelf klinkt.** De oscillatoren van MusicBrain zijn digitaal
  (de gewone VCO maakt zijn golfvorm met `AudioSynthWaveform`), geen emulatie van een analoge schakeling. De stem
  *acid* (`tp_mmb_acid`, naar de TB-303) is wel een nagebouwde analoge stem en is klein: toonhoogte en gate erin,
  acht knoppen, geluid eruit. Die is de tweede proef, in stap 3 met het klavier.

- **Het bestand: eerst proberen of het werkt.** Je kiest het `.wasm`-bestand op de pc en de Studio onthoudt het in
  de browser. Daarna komt er een voorziening op de server. De server van MusicBrain bewaart al bestanden (patches
  en banken); dat is een voorbeeld van hoe het kan.

## 7. De drums van de CR-78 (Mark, 18-12)

Mark noemde de CR-78 als nagebouwde analoge schakelingen. Nagekeken in `firmware/lib/mmb-dsp/mmb_dsp/cr78.h`:

- `tp_mmb_cr78` is één module met twaalf drums (kick, snare, rim, claves, cowbell, hihat, cymbal, maracas, guiro,
  bongo, conga, tamboerijn) en vijf knoppen: drum, toon, uitsterven, buiging en volume. Gate erin, geluid eruit.
- Het is een **model van het gedrag**, niet van elk onderdeel: een gedempte sinus voor wat in de schakeling een
  bridged-T-oscillator is, en gefilterde ruis met een omhullende voor snare, hihat en bekken.
- **De ruis** komt uit een rekenregel die willekeurige getallen maakt, niet uit een model van de ruistransistor.
  Mark verwachtte dat al: een transistor met een open pootje ruist door wat er in het echte onderdeel gebeurt, en
  dat ontstaat in een simulatie niet vanzelf. Ook in een schema in Omnium moet de ruis dus als bron worden
  ingevoerd; de invoer *ruis* van de live simulatie doet dat nu al.

De CR-78 is daarmee een goede derde proef: een drum met een gate, naast een schema van dezelfde drum zodra dat er
is. Voor het vergelijken telt dat de twee kanten elk hun eigen ruis hebben en dus nooit gelijk klinken; je
vergelijkt de klankkleur en het verloop, niet de golfvorm.

## 8. Stap 1 (SIMSCH, 18-12)

Branch `feat/wasm-gastheer`. In de activiteit Simulatie staat naast *Proces* en *Schakeling* de keuze **Module**:
kies een `.wasm`-bestand, zie wat de module zegt, laat haar klinken op ruis of een toon en zet haar controls. De code
staat in `web/vite/src/studio/simulatie-wasm/` (zie de README daar).

Wat de proef met het MS-20-filter laat zien:

- **Het werkt.** De module laadt zonder iets van buiten te vragen en klinkt in de browser. De afsnijfrequentie
  verandert het geluid, in een unittest en in een browsertest gemeten.
- **Het kost weinig.** Op deze pc rekent het filter ongeveer 300 tot 400 keer sneller dan de werkelijke tijd.
- **Het bereik van een control staat niet in de module.** §2 zei "niet nagekeken of elke control van 0 tot 1
  loopt": dat is niet zo. `cutoff` is in Hz, `cv_amt` begint op 2, `type` is een nummer. Voor stap 2 betekent dit
  dat het paneel het bereik moet dragen (de eigenschappen laagste en hoogste waarde en verloop bestaan al), of dat
  het uit de moduledefinitie van MusicBrain komt. De schuif in het proefscherm is geraden.

Nog niet: toonhoogte en gate (dus *acid* en de CR-78 klinken nog niet), meer dan één uitgang tegelijk, en de koppeling
met een paneel.

## 9. Klavier op de module, en losse vensters (SIMSCH, 18-12)

Branch `feat/invoer-en-zwevend-paneel`, op vraag van Mark: de invoer van de schakeling hergebruiken, en het paneel
los kunnen neerzetten.

- **Het klavier van de schakeling speelt nu ook de module.** Met een ingang voor toonhoogte of gate gaat de noot
  daarheen; *acid* klinkt daarmee, gemeten in een browsertest. Een filter kan zijn toon van het klavier krijgen.
- **Dezelfde vormen** voor de invoer: zaagtand, blok, sinus, ruis. Gedeeld zijn het klavier, de stapel van
  ingedrukte toetsen en de vormen. De keuze *Toon op* van een schakeling is niet gedeeld: die kiest een knoop in
  het schema, en dat heeft een module niet.
- **Losse vensters** voor het paneel en het klavier (`ZweefVenster.jsx`), niet blokkerend. Dit is de opstap naar
  meer panelen met kabels ertussen.
- **Dezelfde scoop** (Mark, na het proberen: "een andere oplossing en layout voor twee soortgelijke simulaties
  is verwarrend"). De scoop staat nu los van zijn bron in `simulatie-weergaven/Scoop.jsx`: schaal per vakje, AC,
  toon volgen, perioden en de greep om hem groter te maken. De schakeling levert de meters, de module haar
  invoer en haar uitgang. De indeling van het modulescherm is die van een schakeling: klavier en scoop onderaan,
  de plek van het paneel in het midden.
- **Grondruis.** Het MS-20-filter kwam met de resonantie open niet aan het oscilleren; de schakeling wel. De
  oorzaak: het model oscilleert wel (boven q ≈ 0,93, op de afsnijfrequentie), maar begint niet uit volkomen
  stilte, en zonder ingedrukte toets was de invoer precies nul. Een schakeling heeft altijd ruis. De gastheer
  legt daarom een miljoenste aan ruis (−120 dB) onder elke invoer. Getoetst met de echte module: 1000 Hz bij een
  afsnijfrequentie van 1000 Hz, zonder invoer.
