# Speel en verander patch — paneel, rack en patch als grens (notitie)

**Status:** voorstel van 16-12-2026, sessie SIMSCH; Mark is het ermee eens (17-12). Stap 1 en 2 zijn gebouwd, zie §12 en §13.
**Bouwt voort op:** [het simulatieplan](<2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md>) (§1 punt 5 en §6: use cases als kapstok),
[Simulatieweergaven](<2026-12-13 Simulatieweergaven — onderdelen tonen en bedienen in de simulatie (notitie).md>) (§5 en §6: paneel en opstelling) en
[Live simulatie](<2026-12-13 Live simulatie van een schakeling — bespelen in realtime (plan).md>) (§8.24: de stem met LFO, mod wheel en DAC).

## 1. De kern

Een muzikant ziet geen schakeling en geen code, maar een **paneel**: poorten, knoppen, schakelaars,
leds en displays. Erachter kan van alles zitten: een schema, een stuk software, of het echte apparaat.

> **Het paneel is de grens.** Wat de gebruiker doet en ziet, loopt via het paneel. Wat erachter zit,
> realiseert het paneel, en is daarom te vervangen.

Daarmee wordt simuleren over de talen heen hanteerbaar. Een use case, een sequentie, een schema en
een component hoeven elkaar niet te kennen. Ze kennen alleen het paneel waar ze aan vastzitten.

Het past ook bij Marks uitgangspunt van 13-12: de simulatie hangt af van het schema en niet andersom.
Het schema weet niets van het paneel; de koppeling ertussen hoort bij de simulatie.

## 2. De use cases

| Use case | Wat de gebruiker doet | Verband |
|---|---|---|
| **Kies patch** | Kiest een patch; de standen, kabels en fronts worden gezet | zelfstandig |
| **Speel** | Speelt noten en modulatie (MIDI, toetsen) en hoort de klank | zelfstandig; er is een patch gekozen |
| **Verander patch** | Draait aan een knop, zet een schakelaar om, legt een kabel | «extend» op *Speel* |
| **Bewaar patch** | Legt de veranderde patch vast, onder dezelfde of een nieuwe naam | «extend» op *Verander patch* |

*Verander patch* is een uitbreiding, want *Speel* is ook zonder haar compleet. Zo zag Mark het ook.
Veranderen zonder te spelen kan gewoon: dan staat er geen noot aan. Dit vervangt *Speel en bedien
patch* uit het simulatieplan (§6), met zijn twee parallelle stromen: de noten horen nu bij *Speel*, de
controls bij *Verander patch*.

*Verander patch* is de kapstok voor alles wat een control doet, in twee richtingen:

- **erin:** de gebruiker zet een control, en het systeem neemt de nieuwe stand over;
- **eruit:** het systeem laat iets zien op een led, een display of een meter.

Het mod wheel hoort bij *Speel* en niet bij *Verander patch*. Het beweegt de klank, maar verandert de
patch niet: na het loslaten is de patch dezelfde, en er is niets te bewaren.

## 3. De lagen

Marks indeling, met wat MusicBrain er al voor heeft (`editor/src/modular-mb/types.ts`):

| Niveau | Wat | In MusicBrain |
|---|---|---|
| **M2** | Welke soorten poort en control er bestaan | `SignalType`, `Port`, `Control` (negen soorten) |
| **M1** | Een module: "audio-ingang *draaggolf*, tien schuiven voor de frequentiebanden" | `ModuleType`, met het uiterlijk in `ModuleVisual` |
| **M1** | Een rack: welke modules er bij elkaar staan | `Rack`, `ModuleInstance` |
| **M0** | Een patch: de standen, de kabels en de fronts | `Patch` |

Vier dingen die daarbij opvallen:

- **Kabels horen bij de patch.** Een rack of een opstelling met meer modules legt geen verbindingen vast.
- **Een patch heeft een rack nodig**, of meer dan één: `Patch.rackIds` is een lijst. Dat is nodig omdat
  de digitale modules in een eigen, virtueel rack zitten.
- **Een front hoort ook bij de patch** (`Patch.fronts`), en een patch kan er meer hebben. Het paneel is
  alles wat de module heeft; een front is een keuze daaruit, met eigen labels en een eigen indeling. Het
  bewaart zelf geen standen: draai je op het front, dan verandert de patch.
- **Een patch heeft in MusicBrain geen versienummer.** Er is alleen een laatst bewaarde stand naast de
  bewerkte (`saved`). Zie §7.

## 4. Het paneel als modeltaal (M2)

Voorstel: een klein, nieuw profiel **Paneel**, met de begrippen van MusicBrain. Volgens de vuistregel
van het project is dat een descriptor met een adapter, en geen werk aan de motor.

**Poorten** hebben een richting (in of uit) en een soort signaal:

| Soort | Wat het draagt | Waarden |
|---|---|---|
| audio | klank | spanning of monsters, op audiosnelheid |
| cv | een waarde die verandert | analoog, of digitaal in 12 of 16 bit |
| gate | aan zolang hij hoog is | hoog of laag |
| trigger | een moment | een korte puls |
| midi | berichten | noot, regelaar, programma |

Gate en trigger zijn elektrisch ook een stuurspanning, maar ze betekenen iets anders. Daarom zijn het
eigen soorten, zoals Mark zei en zoals MusicBrain het doet. Digitale cv is geen eigen soort maar een
vorm van cv (`cvFormat`): **16 bit voor frequenties** (toonhoogte, afsnijfrequentie) **en 12 bit voor de
rest**. Een kabel neemt de vorm over van de poort waar hij begint. Gaat hij van digitaal naar analoog of
terug, dan zit daar een DAC of ADC. Die simulatie hebben we al: de DAC per poort (§8.24 van Live simulatie).

**Controls** zijn er in twee groepen, en dat onderscheid is precies de richting uit §2:

| Groep | Soorten |
|---|---|
| **Bedienen** (de gebruiker zet) | draaiknop, schuif, tuimelschakelaar, keuzeschakelaar, drukknop, joystick |
| **Tonen** (het systeem zet) | led, display, meter |

De meter bestaat in MusicBrain niet; die komt uit onze simulatieweergaven. MusicBrain heeft verder een
soort `exotic` voor wat nergens past. Die neem ik niet over: wie iets bijzonders heeft, voegt een soort toe.

**Verder in het profiel:** module, rack en front. Het uiterlijk (maat, kleur, plaats in millimeters) is
diagramgegeven, zoals bij elk ander profiel.

## 5. De koppeling: wie het paneel realiseert

Elke poort en elke control krijgt een verband met wat erachter zit. Dat is een **kruisverband** tussen
twee profielen, en niets in het paneel of in het schema zelf.

| Erachter | Poort hangt aan | Control hangt aan |
|---|---|---|
| **Schema** (profiel Schakeling) | een aansluiting (GATE, CV, UIT) | een potmeter, schakelaar of led |
| **Software** (component, WASM) | een in- of uitgang van het component | een parameter |
| **Model** (toestandsdiagram) | een signaal of gebeurtenis | een variabele |
| **Echt apparaat** (Teensy, Eurorack) | een jack, via MIDI of audio | een MIDI-regelaar (`MidiBinding`) |

Een module kan er dus meer dan één hebben. Dat is juist nuttig: dezelfde patch spelen op het analoge
schema, op de digitale nabootsing en later op het echte apparaat, en het verschil horen. MusicBrain doet
dit al beperkt: met `simulatedBy` speelt een interne module voor een externe.

Bij een control hoort ook de **omrekening**. Het paneel zegt "afsnijfrequentie, 20 Hz tot 20 kHz"; het
schema kent alleen de loper van P7, van 0 tot 1, met een lineair of logaritmisch verloop. In een patch
staat de waarde van het paneel, zodat hij niet breekt als er iets anders achter komt. Waar een schema geen
natuurlijke eenheid heeft, is dat gewoon 0 tot 100%.

## 6. Wat er over de grens gaat

Zes berichten zijn genoeg om beide use cases te dragen:

| Bericht | Richting | Use case |
|---|---|---|
| kies patch | gebruiker → systeem | Kies patch |
| noot aan of uit | gebruiker → systeem | Speel |
| modulatie (mod wheel, pitch bend) | gebruiker → systeem | Speel |
| zet control | gebruiker → systeem | Verander patch |
| leg of verwijder kabel | gebruiker → systeem | Verander patch |
| toon waarde | systeem → gebruiker | Verander patch, Speel |

Bewaren zit er niet bij: dat gebeurt in de Studio of de editor, en raakt de klank niet.

Deze berichten staan ook op de lijnen van een sequentiediagram. Een scenario ("speel C3, draai na een
seconde de afsnijfrequentie open") is dan een rij berichten met een tijd erbij, en werkt voor elke
realisatie. Dat is meteen het scenarioformaat uit Simulatieweergaven §6, met één verschil: een stimulus
noemt een **control van het paneel** en niet een onderdeel van het schema.

## 7. Een patch bewaren

Het formaat is dat van MusicBrain, zodat een patch heen en weer kan. Nodig zijn: naam, beschrijving,
racks, standen (`controlState`, per module per control), kabels (`connections`) en fronts. Velden die we
niet kennen, zoals `morph`, `tempo` en `cmi`, bewaren we ongewijzigd.

Voor versies is een apart nummer niet nodig als een patch in het register staat. Elke keer bewaren is een
registratie, dus je kunt terug naar hoe de patch op een moment was, en zien wanneer hij veranderde. Zo
krijgt een patch een geschiedenis zonder dat de muzikant versies hoeft bij te houden. Een los
patchbestand heeft dat niet; daar geldt: het bestand is de versie.

Tot die tijd geldt het besluit van 13-12: wat niet in een scenario of run staat, blijft bij de gebruiker
in de Studio, met exporteren als bestand.

## 8. Proef: de stem

De stem uit de voorbeelden is een goede eerste module, want hij is al te bespelen.

| Op het paneel | Soort | In het schema | Op het front *Spelen* |
|---|---|---|---|
| GATE, CV, CUTOFF, MOD | gate in, cv in (16, 16 en 12 bit) | de gelijknamige aansluitingen | nee |
| UIT | audio uit | UIT | nee |
| attack, decay, sustain, release | draaiknop | P1 t/m P4 | ja |
| afsnijfrequentie, resonantie | draaiknop | P7, P8 | ja, groot |
| LFO-snelheid en LFO aan | draaiknop, tuimelschakelaar | P9, S1 | ja |
| schaal, stemming | draaiknop | P5, P6 | nee: afstellen, niet spelen |

Hier zie je meteen waar een front voor dient: P5 en P6 horen wel bij de module, maar een speler moet er
afblijven.

Daarna een tweede module ernaast: een **digitale LFO** met een cv-uitgang, en een kabel van die uitgang
naar CUTOFF. Dan staat Marks digitaal-analoge mix in het klein: digitaal begint, een 16-bits DAC zit op de
kabel, en vanaf het filter is alles analoog. De digitale LFO en de DAC draaien nu al in de simulatie, alleen
nog als vaste bediening in de zijbalk en niet als module.

## 9. Stappen

1. **Paneel en front van de stem**, naast het schema in de simulatie, met de controls uit
   MusicBrain die we al hebben. Nog zonder nieuw profiel: het paneel komt uit het voorbeeld. Dit
   laat zien of het goed speelt.
2. **Patch kiezen en bewaren**, als bestand in het MusicBrain-formaat, met een paar patches voor de stem.
3. **Het profiel Paneel** (M2), met het paneel van de stem als eerste model, en de koppeling als kruisverband.
4. **Twee modules en een kabel**: de digitale LFO naast de stem.
5. **De use cases als scenario**: *Speel* en *Verander patch* als sequentie laten lopen over het paneel
   (met SIMULATIE).
6. **Een tweede realisatie** achter hetzelfde paneel: een WASM-module van MusicBrain, en horen wat het verschil is.

Stap 1 en 2 geven snel iets om te spelen. Ik zou het profiel pas in stap 3 maken, omdat we na het spelen
beter weten wat erin moet.

## 10. Wat dit niet is

- **Geen tweede MusicBrain-editor.** Patches bouwen, de patchpool en de Teensy blijven daar. Omnium
  modelleert wat erachter zit en laat het samen draaien.
- **Geen meerstemmigheid.** MusicBrain heeft daar groepen voor (`polyGroups`). De live motor rekent nu
  één stem.
- **Geen nieuwe bibliotheek van knoppen.** Het paneel gebruikt de simulatieweergaven.

## 11. Voorgelegd aan Mark

**Eens met het voorstel (Mark 17-12):** panelen tekenen in Omnium, een patch later in het register, en
beginnen met stap 1.

1. **Waar wordt een paneel getekend?** Voorstel: in Omnium, met een lezer die een bestaande module uit
   MusicBrain overneemt. Het alternatief is MusicBrain als bron en Omnium alleen als lezer.
2. **Hoort een patch in het register?** Voorstel: ja, maar pas na stap 2, en met *bij de gebruiker* als
   begin. Het betekent een nieuw stuk domein.
3. **Beginnen met stap 1** zonder eigen profiel, of eerst het profiel?

## 12. Stap 1: het paneel van de stem (SIMSCH, 17-12)

Branch `feat/stem-paneel`. Het paneel staat in `studio/simulatie-weergaven/panelen.js` als gegevens, met de
begrippen van §4 (controls, poorten, fronts, maten in millimeters); `FrontPaneel.jsx` tekent een front.

- **Koppeling op naam.** Een control noemt zijn onderdeel (`aan: "P1"`). Een schema krijgt het paneel als alle
  controls en poorten erin te vinden zijn, dus ook een stem in een project, waar de id's anders zijn.
- **Rechtsom is meer.** Vier potmeters van de stem werken andersom: sustain (P3), schaal (P5), stemming (P6) en
  cutoff (P7). Het paneel keert die om (`omgekeerd`); het schema blijft zoals het is. Een test meet van elke knop
  de richting met de live motor. Dit is de eenvoudigste vorm van de omrekening uit §5.
- **Twee fronts.** *Spelen* heeft acht controls; *Alles* ook schaal, stemming en de vijf aansluitingen.
- **Mod wheel naast het klavier.** Het hoort bij *Speel* (§2), en zonder mod wheel doet de schakelaar van de LFO
  niets hoorbaars.
- **De uitgang krijgt een meter** als er nog geen meter staat, anders is er niets om naar te luisteren.

- **Waarden in ms en Hz** (Mark 17-12, gebouwd op `feat/stem-patches`). Elke knop met een natuurlijke eenheid heeft
  elf meetpunten (`waarden`), gemeten met de live motor; een test meet ze na, ook tussen de punten in (binnen 3%).
  Attack is de tijd tot de top, decay en release tot er nog een tiende over is. De afsnijfrequentie volgt uit de
  stroom naar de OTA's; een sinus door het filter bevestigt haar (een kwart periode achter op 242,6, 1087 en 4869 Hz;
  berekend 242,6, 1089 en 4892). De meetpunten gelden voor dit ene schema: het paneel vergelijkt een vingerafdruk
  van alle onderdelen met hun waarde, en toont procenten als er iets anders is. De bedrading telt daarin niet mee.
  Een patch bewaart nog steeds 0 tot 100, niet de ms of Hz.

## 13. Stap 2: patches kiezen en bewaren (SIMSCH, 17-12)

Branch `feat/stem-patches`. `studio/simulatie-weergaven/patches.js` is het rekenwerk, `PatchBalk.jsx` de balk
naast de fronts.

- **Formaat.** Binnen de Studio is een patch een `Patch` van MusicBrain. Het bestand is een `.patch.json`: een
  MusicBrain-project (versie 2) met het paneel als moduletype (`omnium-stem`), een rack en één patch. Getoetst met
  de code van MusicBrain zelf: `migrateProject`, `addPatchSnapshot`, `admitPatch` en `patchSnapshot` lezen de zes
  patches zonder bevindingen in, en ze komen gelijk terug. In de editor zelf is het nog niet geprobeerd. De module
  is daar te zien en te bedienen, maar maakt geen geluid: MusicBrain heeft er geen simulatie voor (dat is stap 6).
- **Standen van het paneel**, 0 tot 100 en rechtsom meer, niet die van de potmeters (§5).
- **Niet in een patch:** schaal en stemming (`afstellen`). Die horen bij het instrument; een patch die ze zette, zou
  ook de ijking ongeldig maken. Ook het mod wheel (§2) en de digitale LFO uit de zijbalk gaan niet mee; die LFO
  wordt in stap 4 een eigen module.
- **Een patch uit MusicBrain met meer modules of kabels** houdt die: zijn rack gaat mee en staat bij het exporteren
  weer in het bestand. De simulatie gebruikt alleen de standen van de stem.
- **Kiezen is één bediening** (`bedienMeer`): één nieuwe netlijst en één overgang, niet acht.
- **Bewaren** gebeurt in de browser. Een gekozen patch verandert pas met *Bewaar*; de zes vaste patches zijn niet te
  overschrijven. In het register komt een patch later (§7).
- **De zes vaste patches** zijn gekozen op wat de live motor eruit laat komen, niet op gehoor: een test meet dat Pluk
  uitsterft, Zwelling langzaam opkomt, Orgel meteen uit is en Wobbel beweegt. Bijstellen op gehoor is aan Mark.

Volgende: stap 3, het profiel Paneel. Voorstel: [Profiel Paneel](<2026-12-17 Profiel Paneel — een paneel tekenen en koppelen (voorstel).md>).
