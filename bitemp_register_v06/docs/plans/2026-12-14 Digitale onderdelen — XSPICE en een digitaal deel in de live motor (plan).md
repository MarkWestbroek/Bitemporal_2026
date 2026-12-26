# Digitale onderdelen — XSPICE en een digitaal deel in de live motor (plan)

*14-12-2026 · CC-SPICE (Claude), op vraag van Mark · status: voorstel*

Verwant: [ADR-0018](../architectuur/adr/0018-spice-netlijst-als-contract-ngspice-als-referentie.md)
(de SPICE-netlijst als contract, ngspice als referentie),
[ADR-0019](../architectuur/adr/0019-toestandsmodel-als-tweede-rekenmotor.md) (het toestandsmodel),
[Live simulatie van een schakeling](2026-12-13%20Live%20simulatie%20van%20een%20schakeling%20%E2%80%94%20bespelen%20in%20realtime%20(plan).md),
de README van `web/vite/src/diagramprofielen/schakeling/simulatie/toestandsmodel/`.

## 1. Aanleiding

De opstellingen van MusicBrain mengen analoog en digitaal: een DAC, een teller (4017), een
multiplexer (4051), een comparator (LM311), later schuifregisters en de analoge schakelmatrix.
De chips staan nu in `chipmodellen.js` als **gedragsmodel**: B-bronnen met formules (een
D-flipflop als twee vergrendelingen met een steile drempel, een CMOS-uitgang als bron achter 500 Ω).
Dat werkt overal, in ngspice en in het toestandsmodel, maar het telwerk gaat mee in de
vergelijkingen: bij elke flank moet Newton een omklap volgen. Daar komen in de live motor de
monsters zonder oplossing vandaan, en het meeste rekenwerk van de sequencer.

Mark vroeg of **XSPICE** (de digitale bouwstenen van ngspice) het gedragsmodel van de 4017 kan
vervangen.

## 2. Wat XSPICE is

XSPICE zit in ngspice: onderdelen met de letter `A`, waaronder digitale (`d_dff`, `d_and`,
`d_inverter`, `d_state`, …). Die rekenen niet met spanningen maar met 0/1 op het moment van een
verandering (gebeurtenissen). Op de grens zitten bruggen: `adc_bridge` (spanning → 0/1, met een
lage en een hoge drempel) en `dac_bridge` (0/1 → spanning, met stijg- en daaltijd). Een 4017 is
geen kant-en-klare bouwsteen, maar wel te maken: vijf `d_dff` in een Johnson-ring en tien
poorten voor de uitgangen, zoals ons gedragsmodel van binnen ook is.

## 3. Gemeten (14-12-2026)

| Motor | XSPICE | Hoe |
|---|---|---|
| ngspice van KiCad 10 (`ngspice.dll`, 46) | **ja**, als de bouwstenen geladen zijn | `codemodel <pad>/digital.cm` (en `analog.cm`); een pad met een spatie laadt niet, dus kopie of kort pad. Proef: klok van 1 kHz door een `d_dff` als deler: vijf wissels in 5 ms, klopt |
| ngspice in de browser (`eecircuit-engine` 1.9.0, ngspice 45.2) | **nee** | "unknown device type" bij de eerste `A`-regel; er zitten geen bouwstenen in de WASM |
| toestandsmodel (live motor) | nee | kent alleen R, C, L, D, Q, J, B, V, I, S, E/G |

Dat laatste weegt zwaar: de **referentierun in de Studio** draait op de ngspice in de browser.
Een chipmodel in XSPICE zou daar niet meer rekenen. Wat de KiCad-ngspice kan, helpt de rondreis
naar KiCad, niet de Studio.

## 4. Voorstel: twee lagen

**Het contract blijft het gedragsmodel.** De netlijst die de Studio maakt, rekent overal: in de
browser, in KiCad, in het toestandsmodel. Daar verandert niets aan (ADR-0018).

**De live motor krijgt een digitaal deel.** Het toestandsmodel herkent een digitale chip aan zijn
subcircuit (`CNT4017`, later andere) en rekent die niet als formules, maar als gebeurtenissen,
naast de kern:

1. Na elk monster leest het digitale deel de ingangsspanningen van de chip (klok, reset, enable),
   met een drempel en hysterese, zoals de echte CMOS-ingang (de helft van VDD).
2. Bij een flank rekent het de nieuwe stand: een teller is een getal, geen vijf flipflops.
3. De uitgangen zijn spanningsbronnen achter 500 Ω, net als nu. Hun waarde komt via de **externe
   ingang** (gebouwd op 14-12, `kern.blok(…, { naam: buffer })`) in de kern.

Het analoge deel lost dan alleen nog analoog op. Wat dat moet opleveren: geen monsters zonder
oplossing door het telwerk, en minder rekenwerk (de sequencer rekent nu 43 niet-lineaire bronnen;
de 4017 alleen al een groot deel daarvan).

**Kosten van die keuze.**

- Een flank valt op een monster: de uitgang verandert één monster na de klok (21 µs op 48 kHz).
  Voor een sequencer onhoorbaar; voor een deler op audiofrequentie (octaafdeler uit een VCO) geeft
  dat jitter en dus boventonen. Later op te lossen met het tijdstip binnen het monster en een
  bandbegrensde stap.
- Twee modellen van dezelfde chip (de formules voor ngspice, de gebeurtenissen voor de live
  motor) moeten gelijk lopen. Daarom per chip een toets die beide naast elkaar legt (telvolgorde,
  periode, uitgangsniveaus).

**XSPICE als uitvoer, niet als contract.** Voor wie in KiCad of met de desktop-ngspice rekent, kan
de bibliotheek een XSPICE-variant van een chip meegeven. Dat is werk van M2-ELECTRONICA en
optioneel.

**Later, als het de moeite is: een eigen ngspice-WASM met XSPICE.** Dan kan het contract wél naar
XSPICE. Of de bouwstenen in een WASM-build te laden zijn (ngspice laadt ze normaal als gedeelde
bibliotheek), is niet onderzocht.

## 5. Stappen

| Stap | Wat | Wie |
|---|---|---|
| 1 | Digitaal deel in het toestandsmodel: herkenning van `CNT4017`, telwerk als gebeurtenis, uitgangen via de externe ingang; toets tegen het gedragsmodel en ngspice (sequencer: telvolgorde, klokperiode) | CC-SPICE — **klaar 14-12** |
| 2 | Meten: monsters zonder oplossing en rekentijd van de sequencer, voor en na | CC-SPICE — **klaar 14-12** |
| 2b | Algemene koppelvorm voor een chip in de kern (`digitaal.js`: pinnen, `begin`, `stap`, toestand als rij getallen), de 4017 daarin; bit voor bit gelijk aan stap 1. Besluit Mark 16-12: het gedrag mag uit een toestandsdiagram komen, dat naar deze vorm vertaald wordt | CC-SPICE — **klaar 16-12**; vertaler: SIMULATIE |
| 3 | Een tweede chip, om de vorm te toetsen: de 4013 (D-flipflop) of een schuifregister, als die in een opstelling komt | M2-ELECTRONICA (gedragsmodel), CC-SPICE (gebeurtenis) |
| 4 | XSPICE-variant van de 4017 als uitvoer naar KiCad; ngspice van KiCad met `codemodel` in de toetsen | M2-ELECTRONICA |
| 5 | Softwareonderdeel (§6): WASM met tik, bits en bereik, via dezelfde weg als het digitale deel | M2-ELECTRONICA (onderdeelsoort), CC-SPICE (live motor) — **live motor klaar 26-12**; **onderdeelsoort gebouwd 26-12** (Schakeling 1.71.0, op een branch); open: aanleveren in Studio en worklet, herkomst van het artefact |
| 6 | Pas bij behoefte: flank binnen het monster (voor audiodelers); eigen ngspice-WASM met XSPICE | later |

Het scherm (SIMSCH) hoeft niets te veranderen: de leds en meters lezen dezelfde knopen.

**Het diagram in de live motor (SIMSCH, 16-12; stap 3b van de opdracht via SIMULATIE).** Bij het starten
van een live run leest de Studio de toestandsdiagrammen van de chips (`studio/activities/simulatieChips.js`
om `digitaleChips` van M2-ELECTRONICA heen) en geeft ze als `chips` aan `liveOpzet`; pagina, worklet en
ijken krijgen dezelfde. Dat gebeurt één keer per run: een draai aan een knop gebruikt ze opnieuw. Een
diagram uit een gepinde bibliotheek wordt eerst volledig opgehaald. Lukt een chip niet, dan staat de reden
in de zijbalk onder *Digitale chips* en rekent hij uit zijn gedragsmodel. *Vergelijk met ngspice* blijft op
het gedragsmodel: dat is het contract. Toets: de sequencer met de 4017 uit het diagram geeft bit voor bit
dezelfde tonen, ook na een draai aan het tempo.
Open: een bewaarde run noemt nog niet welke chips uit een diagram rekenden (M2-ELECTRONICA, *Bewaar run*).

**Stap 1 en 2 (14-12).** Besluit Mark: het gedragsmodel blijft het contract. De 4017 rekent in de
live motor als gebeurtenis; uitwerking en metingen in de README van het toestandsmodel (§Digitale
chips). Bij de sequencer: van 43 naar 26 niet-lineaire bronnen en van 14 naar 4 toestanden, rekentijd
1,6 tot 1,8 keer zo kort, dezelfde tonen. Anders dan gehoopt bleven de monsters zonder oplossing
(74 per 10 s op 1×): die komen van de LM311's, niet van de teller. Een comparator als gebeurtenis
zou dat oplossen, maar een comparator heeft een analoge ingang; dat is een eigen vraag.

**Stap 5, de live motor (26-12).** Een chip kan zijn code van buiten krijgen (`extern`) en op een
eigen tik rekenen (`tik`); `software.js` maakt zo'n chip van een WASM-module met het ABI van
MusicBrain. Geprobeerd met de echte ADSR van MusicBrain (1 kHz): attack, decay, sustain en release
kloppen met de knoppen. Uitwerking in de README van het toestandsmodel (§Softwareonderdeel). Nog te
doen, niet bij CC-SPICE: de onderdeelsoort "software" met de verwijzing naar het gepinde artefact
(M2-ELECTRONICA), en het aanleveren van de module aan de live run en de worklet (SIMSCH). Stap 6
(een flank binnen het monster) is voor de emmertjeslijn anders opgelost: ONDERDEELBIEB meet de
klokfrequentie en geeft die als grootheid door (`KLOKTELLER`).

**Stap 5, de onderdeelsoort (26-12, M2-ELECTRONICA).** Geen eigen elementtype: een gewoon onderdeel met een
onderdeeldefinitie die naar de module wijst (`software`, `softwareRepo`, `softwareVersie`,
`softwareInstelling`). De pootjes van de definitie zijn de poorten van de module; per pootje schaal, bits en
bereik. De tik, de soort van de poorten en de knoppen staan niet in het model: de kern leest ze uit de
module. In de netlijst een subcircuit `SW_<REF>` met 1 GΩ per pootje naar vss (anders dan de `DC 0`-bron
van §6: zo is het dezelfde vorm als de andere chips). `softwareOnderdelen` geeft de chips en de code aan de
live run; het artefact zelf levert de aanroeper. Uitwerking: README van het profiel Schakeling,
§Softwareonderdeel. Open: waar het artefact vandaan komt (vraag aan Mark), het scherm (SIMSCH), naspelen
in ngspice, een voorbeeld.

## 6. Software als onderdeel midden in de schakeling

Vraag van Mark (14-12): een kleine microcontroller die een ADSR doet, met de gate als
ingang en de CV als uitgang, midden in een schakeling. Het gedrag is code. Moet dat een
XSPICE-onderdeel worden, of kan het een gedragsmodel zijn waarvan het gedrag code is
(bijvoorbeeld WASM)?

**Geen XSPICE.** Een XSPICE-onderdeel is C-code die voor ngspice zelf gecompileerd wordt,
per onderdeel een bibliotheek. De ngspice in de browser kent XSPICE niet (§3), en de WASM die
het bouwende project levert, zou ngspice niet gebruiken.

**Wel: een softwareonderdeel in de live motor.** Het is dezelfde bouwsteen als het digitale
deel van §4, met code in plaats van een telwerk:

1. op elke tik van de software leest het onderdeel de spanning op zijn ingangspinnen (met
   een drempel, zoals een digitale pin, of als ADC-waarde);
2. het roept de WASM aan, bijvoorbeeld `stap(ingangen) → uitgangen`: de echte code uit de
   firmware;
3. de uitgangen gaan via de externe ingang als spanningsbron de schakeling in.

Wat het onderdeel vastlegt, maakt het realistischer dan een formule: de tikfrequentie van de
software, de vertraging tussen lezen en schrijven, en per uitgang het aantal bits en het
bereik van de DAC. Terugkoppeling werkt met één tik vertraging; die heeft de echte chip ook.
Dit is het "samen stappen" uit §5.3 van het plan van 11-12 (*Simulatie van software en
hardware*), dat daar nog "later" was.

**In de netlijst** blijft het onderdeel een gewone spanningsbron met een plaatshouder
(`DC 0`), zodat ngspice en KiCad de netlijst blijven lezen.

**De referentie (ngspice):**

- zonder terugkoppeling (de ADSR krijgt zijn gate van buiten): de uitvoer van de software uit
  de live run als PWL-bron naspelen, de "twee passen" van het plan van 11-12;
- met terugkoppeling: de ngspice-bibliotheek kent bronnen die per tijdstap hun waarde aan het
  aanroepende programma vragen. Dat kan in de ngspice van KiCad, niet in die van de browser;
  niet getest. Anders is de live motor voor dat geval de enige motor.

**In het model:** een onderdeelsoort "software" met pinnen (digitaal in, analoog uit), een
verwijzing naar het WASM-artefact (gepind, §5.1 van het plan van 11-12), de tikfrequentie en
per uitgang bits en bereik. De onderdeelsoort is voor M2-ELECTRONICA, het onderdeel in de live
motor voor CC-SPICE, na stap 1–2.

## 7. Vragen aan Mark

1. Blijft het gedragsmodel het contract (aanbevolen), of wil je naar XSPICE met een eigen
   ngspice-WASM?
2. Welke digitale chips komen er in de opstellingen? Dat bepaalt of stap 3 de moeite is.
3. Zijn er delers op audiofrequentie (octaafdelers, ringmodulatie met een flipflop)? Dan wordt
   stap 6 nodig.
