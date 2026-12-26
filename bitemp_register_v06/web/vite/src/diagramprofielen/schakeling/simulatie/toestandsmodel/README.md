# Toestandsmodel — de tweede rekenmotor (live)

De afleiding van een SPICE-netlijst naar een **toestandsmodel**, en de kern die daaruit volgt, in
JavaScript. Dit is stap 3 uit het plan
[Live simulatie van een schakeling](../../../../../../../docs/plans/2026-12-13%20Live%20simulatie%20van%20een%20schakeling%20—%20bespelen%20in%20realtime%20(plan).md);
het besluit staat in [ADR-0019](../../../../../../../docs/architectuur/adr/0019-toestandsmodel-als-tweede-rekenmotor.md)
(voorgesteld). ngspice blijft de referentie (ADR-0018); deze motor is er om te bespelen en te
luisteren.

De module heeft **geen afhankelijkheden**: geen Studio, geen React, geen npm-pakket. Ze draait in
de pagina, in een worker, in een AudioWorklet en in Node.

## Gebruik

```js
import { leidAf, maakKern, NietAfleidbaar } from "./toestandsmodel/index.js";

try {
  const model = leidAf(netlijst, { fs: 48000, uitgangen: ["N3", "N6"] }); // de tussenvorm (JSON)
  const kern = maakKern(model);        // de browser compileert de stapfunctie
  kern.inslingeren();                  // rekenen op de beginwaarden tot de schakeling in rust is
  kern.blok(128, [links, rechts]);     // 128 monsters verder; een rij per uitgang
  kern.zet("Vstuur", 2.5);             // bedienen: een ingang vastzetten (null geeft haar terug)
} catch (fout) {
  if (fout instanceof NietAfleidbaar) toon(`${fout.onderdeel}: ${fout.reden}`);
}
```

| Bestand | Wat |
|---|---|
| `netlijst.js` | De netlijst lezen tot onderdelen; subcircuits uitschrijven; diode en transistor als B-bronnen |
| `uitdrukking.js` | De uitdrukking van een B-bron lezen, afleiden en vereenvoudigen (bomen van gewone objecten) |
| `afleiden.js` | `leidAf`: knooppuntanalyse, per schakelaarstand de matrices, de keuze van de oplosser |
| `schrijfJs.js` | `schrijfKern` (vorm en getallen), `schrijfJs`, `schrijfModule`, `maakKern`: de tussenvorm als JavaScript-tekst |

## Woordenschat

| Kaart | Wat de afleiding ermee doet |
|---|---|
| `R`, `C` | Weerstand; condensator (een toestand, trapeziumregel) |
| `L`, `K` | Spoel en gekoppelde spoelen (transformator); zie Spoelen (22-12) |
| `V` | Een ingang: `DC`, `SIN`, `PULSE`, `PWL`. Elke V is live te bedienen met `kern.zet` |
| `I` | Stroombron (DC, SIN, PULSE, PWL), een ingang zoals `V`; de stroom gaat van de eerste knoop door de bron naar de tweede (14-12) |
| `E`, `G` | Spanningsgestuurde spannings- en stroombron (lineair) |
| `T … Z0= TD=` | Verliesvrije lijn met een vaste vertraging; zie Vertraging (25-12) |
| `B … I=<uitdrukking>` | Niet-lineaire stroom: `+ - * /` (ook delen door een uitdrukking met `V()`), `exp`, `tanh`, `ln` (ook als `log`), `sqrt`, `atan`, `abs` (25-12, als `max(x, −x)`), `pow(x, getal)`, `min`, `max`, `V(a)`, `V(a,b)`, `I(Vx)` (de stroom door een spanningsbron) |
| `B … V=<uitdrukking>` | Niet-lineaire spanningsbron, met dezelfde uitdrukkingen |
| `.param` | Namen met een waarde, per subcircuit of voor de hele netlijst |
| `S` met een `SW`-model | Schakelaar; hooguit zes, per stand een stel matrices |
| `D`, `Q` (NPN, PNP) | Shockley (met doorslag bij `bv`) en Ebers-Moll; zonder Early-effect en capaciteiten |
| `J` (NJF, PJF), `M` (NMOS, PMOS) | Kwadratische wet (Shichman-Hodges, MOSFET level 1) in symmetrische vorm, met `RD`/`RS` en bij de JFET de gate-diodes; zonder capaciteiten (14-12) |
| `X` | Uitgeschreven uit zijn `.subckt` (genest mag); `TL07X` heeft een vaste lineaire vorm |
| `.options rshunt` | Een lek op elke knoop, zoals ngspice |

Wat er niet in zit (een MOSFET boven level 1 of met body-effect los van de
source, een JFET met doping-staart `B ≠ 1`, een functie buiten dit rijtje, `.include`) geeft een
`NietAfleidbaar` met het onderdeel en de reden. Richtlijnen in de netlijst vullen de opties aan:
`* @uitgang <knoop>`, `* @klem <volt>`, `* @inslingeren <s>`.

## Waar het model van een onderdeel vandaan komt

De motor kent **kaarten, geen onderdelen**. Wat een chip doet staat in de netlijst die hij krijgt,
niet in deze map:

| Waar | Wat daar staat | Voorbeeld |
|---|---|---|
| De definitie of de bibliotheek van het onderdeel (M1, in het project) | De modeltekst: een `.subckt` met het gedrag | het gedragsmodel van de SSI2140 |
| `chipmodellen.js` (profiel Schakeling) | Ingebouwde gedragsmodellen voor gangbare chips | 4051, LM311, spanningsreferentie, 555, 74-serie |
| `spice.js`, `naarSpice` | Zet het schema om in kaarten en voegt de modelteksten in | de ideale opamp, de led per kleur |
| Deze map | Leest de kaarten, schrijft elk subcircuit uit en rekent | — |

Een nieuwe chip live laten rekenen is dus een model schrijven (bij de definitie of in
`chipmodellen.js`), geen werk aan de motor, zolang het model binnen de woordenschat blijft. Valt
het erbuiten, dan zegt `NietAfleidbaar` welke kaart het tegenhoudt, en is de keus: de
woordenschat uitbreiden (zoals op 13-12 met `V=`, `min`/`max`, `I(Vx)` en `.param`, voor de
SSI2140) of het model anders schrijven.

Drie dingen weet de motor wél zelf, en dat zijn de plekken waar hij aan een model vastzit:

- **Diode, transistor en FET** (`D`, `Q`, `J`, `M`): de vergelijkingen staan in `netlijst.js`
  (Shockley, Ebers-Moll, Shichman-Hodges); alleen de getallen komen uit de `.model`-kaart. Wat ngspice daar meer van kent
  (Early-effect, capaciteiten) rekent de motor niet.
- **De opamp `TL07X`**: op naam herkend en vervangen door een lineaire vorm met een klem, omdat
  zijn eigen subcircuit (een tanh in een lus met grote versterking) Newton liet klappen. Dit is
  de enige chip die de motor bij naam kent; de ideale opamp van de Studio is een gewoon subcircuit.
- **De vorm van een junctie**: de stapbegrenzing (pnjlim) herkent `exp(V/c)` aan de vorm van de
  uitdrukking. Een model dat een diode anders opschrijft, rekent wel maar zonder die begrenzing.
- **Digitale chips als gebeurtenis** (`DIGITAAL` in `netlijst.js`): de 4017 (`CNT4017`) rekent de
  motor niet uit zijn gedragsmodel maar als telwerk naast de kern (zie hieronder). Hij herkent de
  chip aan de naam van het subcircuit; dat subcircuit moet in de netlijst blijven staan, want
  ngspice rekent het (het gedragsmodel is het contract, besluit Mark 14-12).

## De tussenvorm

Het ijkpunt tussen de afleidingen: `afleiden.py` (de proef, buiten deze repo) schrijft op dezelfde
netlijst dezelfde JSON. Uit dezelfde vorm kan later een C++-schrijver (`mmb-dsp`) komen.

| Veld | Inhoud |
|---|---|
| `fs`, `inslingeren` | De stap waarvoor de matrices gelden; seconden inslingeren |
| `ingangen` | Per V-bron: naam, knopen, en de bron uit de netlijst |
| `toestanden` | Per condensator: naam, integratieregel, en `ha`, `hb` (h ← ha·vC + hb·h) |
| `stuurspanningen` | De paren (a, b) waar de niet-lineaire bronnen van afhangen; `["I(Vx)", "0"]` is de stroom door een bron |
| `stromen` | Per niet-lineaire bron: de uitdrukking `f` en haar afgeleiden `df` als boom; `spanning: true` bij een B met `V=` |
| `uitgangen`, `schakelaars` | Knoop en klem; per schakelaar de ingang die hem stuurt en de drempel |
| `standen` | Per stand van de schakelaars de matrices `WL`, `WI`, `CL`, `CI`, `YL`, `YI` |
| `oplosser` | `stroom` (Newton in de stromen) of `spanning` (in de junctiespanningen, met pnjlim) |
| `standen[].rust` | Dezelfde matrices voor het werkpunt: condensatoren open, zonder toestanden (alleen hier, niet in `afleiden.py`) |
| `deelstappen`, `fijn` | K en dezelfde tussenvorm op K × fs, voor de monsters zonder oplossing (alleen hier) |

Per monster: `w = WL·[u; h] + WI·i`, `i = f(w)` (Newton), `y = YL·[u; h] + YI·i`,
`vC = CL·[u; h] + CI·i`, en dan de toestanden bijwerken.

**Wat vooraf kan.** Een stuurgrootheid waar geen niet-lineaire bron op inwerkt, ligt per monster
vast; een bron die alleen van zulke grootheden afhangt is dan ook bekend, en zo verder (`volgorde`).
Die keten rekent de kern één keer per monster uit, buiten Newton om: de frequentiestroom van een
filterchip uit zijn stuurspanning, de adreslogica van een multiplexer.

**Wat lineair is.** Een bron die recht evenredig is met een stuurgrootheid, met een factor die per
monster vastligt (een schakelaar van een multiplexer: stroom = spanning × geleiding), hoeft niet
in Newton. De kern lost die bronnen samen op als een lineair stelsel en verwerkt de uitkomst in de
koppeling van de rest; dat stelsel rekent hij alleen opnieuw als een factor verandert (een andere
stand), niet per monster. Verder slaat het vegen nullen over en staan de onbekenden in een
volgorde die weinig nullen vult.

**Blokken.** Wat overblijft, valt meestal uiteen in delen die elkaar maar één kant op beïnvloeden:
een klok stuurt een teller, de teller een decoder, de decoder een led en een VCO. De kern zoekt die
delen bij het schrijven (de sterk samenhangende componenten van de koppeling, Tarjan) en geeft elk
blok een eigen Newton, in de volgorde waarin ze bekend worden. Wat een eerder blok heeft opgelost,
is voor een later blok een vast getal; wat daar alleen van afhangt, staat buiten zijn lus. Een blok
dat stilstaat (een teller tussen twee klokflanken) is na één ronde klaar, en het vegen gaat over
kleine stelsels in plaats van één groot. Het antwoord is hetzelfde als bij één stelsel: de blokken
maken alleen zichtbaar waar de Jacobiaan nul is. Dat geldt voor elk gedragsmodel uit C en B-bronnen
in de netlijst, zonder eigen element in de kern (ADR-0018: de netlijst blijft het contract).
`zonderBlokken: true` rekent alles in één stelsel (ter vergelijking). Bij lineaire bronnen buiten
Newton (hierboven) blijft het één stelsel. `teller.rondes` telt per monster het blok met de meeste
rondes.

## De kern

| Lid | Wat |
|---|---|
| `u`, `y` | De ingangen en uitgangen van het laatste monster (Float64Array) |
| `stap()`, `bronnen(t)` | Eén monster uit `u`; de ingangen vullen uit de bronnen van de netlijst |
| `blok(aantal, uit, vanaf)` | `aantal` monsters verder met de eigen klok; `uit` is een rij per uitgang |
| `zet(naam, waarde)` | Een ingang vastzetten of (met `null`) teruggeven aan haar bron |
| `werkpunt()` | Begint in het werkpunt (gelijkstroom, condensatoren open), zoals ngspice; `false` als het niet gevonden is |
| `inslingeren(s)` | Rekenen op de beginwaarden; de klok blijft op nul |
| `filterAlleen(lijst)` | Bij overbemonsteren: welke uitgangen door het filter gaan (`null` is alle) |
| `toestand()`, `zetToestand(s)` | De hele toestand, als gewoon object, om vanaf daar verder te rekenen |
| `neemOver(s)` | De toestand van een kern uit een **andere afleiding** overnemen, op naam |
| `teller` | `stappen`, `rondes`, `nietGeconvergeerd`, `meesteRondes`, `slechtste` (restfout²), `deelstappen`, `omklappen`, `gedempt` (zie Nadreunen) |

De toestand is de **eigen** vector van het model (de geschiedenis van elke condensator, de spanning
erover, de laatste stromen en junctiespanningen), geen lijst knoopspanningen: een stand van ngspice
is er niet in te zetten.

**Deelstappen.** Vindt Newton voor een monster geen oplossing, dan zet de kern de toestand terug en
rekent dat monster opnieuw in 32 stappen van een 32e (`leidAf`-optie `deelstappen`; 1 is uit), met
de ingangen lineair van het vorige naar dit monster. Dat is een omklap: een comparator waarvan de
uitgang binnen één stap over 30 V springt en in dezelfde stap terugkomt op zijn eigen ingang. Zo'n
lus heeft op de grote stap geen eenduidige oplossing; op de kleine stap houdt de condensator in de
comparator de vorige stand vast. De tussenvorm draagt daarvoor een tweede model (`fijn`, dezelfde
netlijst op 32 × fs) en de kern een tweede kern; die rekent alleen bij zo'n monster. De toestand
van een condensator gaat om naar de kleine stap en terug: `h = g·v + i` (trapezium), `h = g·v`
(Euler), met g evenredig met 1/T. `teller.deelstappen` telt de monsters die zo gerekend zijn;
`nietGeconvergeerd` telt alleen nog wat ook in de deelstappen geen oplossing vond.

**Omklapmoment.** Ook een monster dat wél een oplossing heeft, rekent de kern in deelstappen als er
een drempel in omklapt (`teller.omklappen`). Op de grove stap valt een omklap altijd op de rand van
het monster: een VCO met een comparator kreeg dan een periode van een heel aantal monsters. In
deelstappen valt het omklapmoment op een 32e monster (op 4× in de live motor 8 deelstappen: even
fijn in tijd). Herkend aan de tanh's van drempels: een tanh die bij een getal opgeteld wordt, zoals
`0.5*(1+tanh(k*x))` (de vorm van `drempel()` in de chipmodellen). Een tanh die met iets
vermenigvuldigd wordt (de stroom van een OTA) telt niet mee; die beweegt bij ruis elk monster ver.
De kern bewaart het argument van elke drempel (`ga`) en vergelijkt het na het monster met ervoor:
een sprong van meer dan 1 (`schrijfJs`-optie `omklap`), met een tekenwissel of met één kant nog in
het werkzame deel (|x| < 5), is een omklap. Dat laatste is nodig omdat een comparator met
reactietijd vaak pas in het monster daarna echt omklapt: zijn drempel gaat dan van −0,6 naar −4, en
vlak bij "uit" is de geleiding zo gevoelig dat de uitgang tientallen volts springt. Vindt een
deelstap geen oplossing, dan probeert de kern die deelstap nog één keer vanuit de oplossing van de
grove stap; lukt ook dat niet, dan houdt hij bij een omklap het grove monster.

**Bedienen.** Een V-bron zet je live met `kern.zet`. Een schakelaar of potmeter schrijft
`naarSpice` als weerstand; een andere stand is dus een andere netlijst. Leid die opnieuw af (enkele
milliseconden) en laat de nieuwe kern de toestand overnemen:

```js
const nieuw = maakKern(leidAf(netlijstMetNieuweStand, { fs, uitgangen }));
nieuw.neemOver(kern.toestand());   // condensatoren, stromen, junctiespanningen, vastgezette ingangen en de klok
kern = nieuw;
```

Alles gaat op naam; wat de oude kern niet had begint op nul en komt terug als lijst. De
condensator houdt zijn lading over de wissel heen, zoals bij een `S` in één model.

**Uitgangen.** Een knoop geeft zijn spanning (`"N3"`). Een stroom vraag je in de spelling van
ngspice: `"@dd1[id]"` (diode of led), `"@rr1[i]"` (weerstand), `"@qt1[ic]"`, `[ib]`, `[ie]`
(transistor, de stroom het pootje in).

**Beginnen.** `kern.werkpunt()` lost de schakeling in rust op bij de beginwaarden van de bronnen:
dezelfde vergelijkingen, met de condensatoren open. Lukt Newton niet rechtstreeks, dan voert hij de
bronnen in stappen op (zoals SPICE). Tegenover ngspice (13-12-2026): de versterkertrap 0,07 mV
verschil op 5,5 V, de basdrum 4 µV, de multivibrator 1 µV; daarna volgt de trap ngspice binnen
4 mV op een zwaai van 2,5 V, vanaf het eerste monster. De multivibrator staat in zijn werkpunt in
een labiel evenwicht: het model begint 25 ms eerder te knipperen dan ngspice (52 tegen 77 ms),
daarna lopen de flanken gelijk op. `inslingeren` blijft voor wie vanaf nul wil beginnen.

**Overbemonsteren.** Op 48 kHz vervormt de trapeziumregel de frequentie-as: een filter dat hoog
zingt klinkt te laag, en boventonen boven 24 kHz vouwen terug. Leid het model af op een veelvoud
en geef dat veelvoud aan de kern mee:

```js
const kern = maakKern(leidAf(netlijst, { fs: 4 * 48000, uitgangen }), { overbemonster: 4 });
kern.fs;                    // 48000: naar buiten blijft het de frequentie van de uitvoer
kern.filterAlleen([0]);     // alleen de uitgang waar je naar luistert door het filter
```

`blok` rekent dan vier monsters per monster dat het afgeeft, met een laagdoorlaatfilter ertussen
(een sinc met een Blackman-venster). Een gefilterde uitgang komt precies acht monsters later; een
uitgang zonder filter krijgt het monster van zijn eigen tijdstip. Gemeten op de zelfoscillatie van
stem 1, tegenover ngspice:

| Toonhoogte (ngspice) | 1× | 4× | 8× |
|---|---|---|---|
| 307 Hz | 0 cent | 0 cent | 0 cent |
| 1200 Hz | 0 cent | 0 cent | 0 cent |
| 2374 Hz | −10 cent | −2 cent | −1 cent |
| 4695 Hz | −72 cent | −4 cent | −1 cent |

Een blok van 128 monsters van stem 1 kost in Chromium (Worker) 90 µs op 1× en 330 µs op 4×
(mediaan; p99 145 en 600 µs) van de 2667 µs.

## Glijden: een potmeter zonder tik (`menger.js`)

Een potmeter verdraaien is een nieuwe afleiding: andere getallen in de matrices. Rekent de nieuwe
kern meteen alleen verder, dan verspringt een stuurspanning in één monster, en dicht bij een knik
(Vto van een JFET) is dat hoorbaar ("zipper"). Opnieuw afleiden per tussenstand kost 7–12 ms per keer.

`Menger` laat daarom oude en nieuwe kern even naast elkaar rekenen: de nieuwe neemt de toestand
over (`neemOver`), en elke uitgang (geluid, meters, oscilloscoop) vloeit lineair over. Een nieuwe
stand tijdens het overvloeien vloeit over de lopende menging heen; na afloop blijft één kern over
(hooguit vier tegelijk). `live.wissel(tekst, { glijden: 0.008 })` en dezelfde optie in
`liveGeluid.js` (de worklet neemt de klasse als tekst over); zonder `glijden` springt de stand
meteen om, zoals bij een schakelaar.

Fysisch is het een benadering, maar gemeten (14-12-2026) gelijk aan een echte helling van de waarde
(16 tussenstanden van 0,5 ms):

| Proef | Kromming na een wissel (× de gewone toon) |
|---|---|
| phaser-jfet zonder C61, P2 in stappen van 0,02: direct | 3,5 – 7,3 |
| idem, glijden 8 ms | 0,7 – 1,0 |
| idem, echte helling | 0,7 – 1,0 |
| Sallen-Key P2 0,9 → 0,98: direct | 9,3 – 12,9 |
| idem, glijden 8 ms en echte helling | 1,1 – 1,7 (de toon zelf groeit met de resonantie) |

Na het overvloeien wijkt de uitgang even veel af van de echte helling als na een directe sprong
(Sallen-Key 0,5 → 1: 8,5 % van de top, bij zelfoscillatie vooral fase). Dat is geen tik maar een
iets andere naslinger; een echte helling (afleiden per tussenstand) zou dat wegnemen, tegen
afleidtijd. Niet nodig gebleken.

## Externe ingang: ruis, microfoon, poortsignaal

Een spanningsbron kan zijn waarde per monster van buiten krijgen: `kern.blok(n, rijen, 0, { VINVOER: buffer })`
(de naam van de bron, hoofdletters of niet; één waarde per monster). De buffer vervangt wat de netlijst
zegt; zet in de netlijst iets dat ngspice ook slikt, bv. `VINVOER n5 0 DC 0` (of een PWL uit een
opname om na te rekenen). `Menger.blok(n, rijen, extern)` geeft dezelfde buffer aan elke kern
tijdens het glijden; `live.verder(punten, { extern })` neemt een buffer van `punten × live.perPunt`.

Bij overbemonsteren interpoleert de kern lineair tussen twee monsters van buiten en loopt hij dus
één monster achter. Getoetst: dezelfde ruis als PWL in de netlijst geeft dezelfde uitgang (verschil
< 1e-9, op 1× en 4×). Daarbij gevonden: een PWL-bron rekende vóór haar eerste punt de lijn naar
achteren door; nu houdt ze daar de eerste waarde aan, zoals ngspice.

## Digitale chips: gebeurtenissen naast de kern

Plan *2026-12-14 Digitale onderdelen*, stap 1 en 2. Een digitale chip uit gedragsmodellen kost de
kern veel: de 4017 is vijf flipflops van elk twee geheugenknopen (tien condensatoren) en zeventien
niet-lineaire bronnen, en rond elke flank moet Newton door een omklap heen. Wat de chip doet is
eenvoudig: tellen op een flank. Dat rekent de motor nu apart.

- **Lezen** (`netlijst.js`, `digitaalDeel`): van de aanroep `XU1 … CNT4017` blijven naar de analoge
  kant alleen de pootjes. Een ingang is een lek van 1 GΩ naar VSS; een uitgang is een spanningsbron
  `VSS + (VDD − VSS) × logisch` achter 500 Ω, zoals in het gedragsmodel (een analoge uitgang:
  `VSS + volt`, zie Vertraging). De logische waarde komt uit
  een bron `VXU1_q0` (enz.) die de kern zet.
- **Afleiden** (`afleiden.js`): wat de chip leest (CLK, CKEN, RESET, VDD, VSS) wordt een extra
  uitgang achter de gevraagde. De tussenvorm krijgt `digitaal`: per chip het nummer van de uitgang
  per gelezen pin en het nummer van de bron per uitgang. `digitaal: false` rekent het gedragsmodel
  (om te vergelijken).
- **Rekenen** (`digitaal.js`): na elk monster leest de chip zijn pootjes en rekent hij zijn logica;
  de 4017 telt op een opgaande flank (met een schmitt-trigger op de klok, 0,4 en 0,6 × VDD, zoals de echte chip); RESET hoog zet
  hem op 0, CKEN hoog houdt de klok tegen. De uitgangen gelden vanaf het volgende monster: één stap
  vertraging (5 µs bij 4×, 21 µs bij 1×). Het eerste monster neemt de chip de stand van zijn klok
  over zonder te tellen: een klok die hoog begint is geen flank. De stand zit in `toestand()` en gaat
  op naam mee bij `neemOver`, dus over een verdraaide potmeter of een wissel heen.

**Een chip toevoegen.** De kern kent de chips zelf niet, alleen hun vorm (`Chip` in `digitaal.js`,
16-12-2026):

| Veld | Wat |
|---|---|
| `lees`, `uit` | de pinnen, met de namen uit het subcircuit; hun volgorde is die van `inp` en `uit` |
| `schmitt` | welke gelezen pinnen een schmitt-trigger hebben (0,4 en 0,6 × VDD); de andere schakelen op 0,5 × VDD |
| `analoog` | welke gelezen pinnen een spanning zijn (1.48.0, voor een A/D-converter): `inp` krijgt daar volt ten opzichte van VSS |
| `analoogUit` | welke uitgangen een spanning zijn (25-12, voor een D/A-converter of een emmertjeslijn): de chip zet daar volt ten opzichte van VSS in `uit` |
| `uitWeerstand` | de weerstand achter een analoge uitgang, in ohm (standaard 500) |
| `lengte` | hoeveel getallen de toestand `s` van één chip telt |
| `js` | de tekst van `{ begin(s, inp, uit) { … }, stap(s, inp, uit) { … } }` |
| `extern` | in plaats van `js` (26-12, een softwareonderdeel): de naam waaronder de gastheer de code levert |
| `tik` | hoe vaak per seconde de chip rekent (26-12); zonder: elk monster |

De kern doet de elektrische kant (spanning naar 0 of 1 en terug), de chip alleen de logica: `inp` en
`uit` zijn nullen en enen (behalve een `analoog` pootje in `inp`). Een flank herkent de chip zelf, met de vorige waarde in `s`. `begin` loopt
bij het maken van de kern (alle ingangen 0, want het werkpunt heeft al uitgangen nodig) en nog eens op
het eerste monster, met de echte ingangen; na `neemOver` en `zetToestand` niet.

**Chips in het werkpunt (26-12).** `werkpunt()` laat de chips meedoen: na de oplossing lezen ze hun
pootjes uit het werkpunt (`begin` op een gewiste toestand, met de echte ingangen), zetten ze hun
uitgangen en wordt het werkpunt opnieuw gezocht, tot geen uitgang meer verandert. Een chip zonder
geheugen (een decoder, een poort) heeft zo op het eerste monster al de uitgang die bij zijn ingangen
hoort. Daarvoor begon hij op de uitgang van alle ingangen 0 en klopte hij pas op het tweede monster:
een teller erachter zag dan een flank die er niet is (gemeten door ONDERDEELBIEB: een 74HC138 als chip
met een CD4017 op Y0 begon op 1). `begin` loopt dus meer dan eens en moet op een gewiste toestand
herhaalbaar zijn. Een ring van chips komt niet tot rust: na 16 ronden (`CHIP_RONDEN`) blijft de laatste
stand staan. Vindt Newton na een ronde geen werkpunt meer, dan geldt de ronde ervoor. Het rustmodel
geeft daarvoor achter de condensatoren en de lijnen ook de spanning van elke uitgang (`chipRijen` in
`afleiden.js`). Zonder `werkpunt()` (inslingeren) is er niets veranderd. `toestand()` bewaart
per chip `s`, `inp` en `uit` achter elkaar.

### Softwareonderdeel: code midden in de schakeling (26-12-2026)

Stap 5 van het plan *Digitale onderdelen* (§6): een kleine microcontroller die een ADSR doet, met de
gate als ingang en de CV als uitgang. Het gedrag is code, geen formule. In de kern is dat een chip met
twee dingen erbij:

- **`extern`**: de code komt van buiten. De kern vraagt per chip `extern[naam](chipnaam)` en krijgt een
  object met `begin` en `stap`. `maakKern(model, { extern })` geeft ze mee; `schrijfModule` maakt
  `maakKern(extern)`; een kern die uit zijn vorm gebouwd wordt (de voorraad, de worklet) leest
  `globalThis.omniumSoftware`. Ontbreekt de code, dan zegt de kern welk onderdeel welke code mist.
- **`tik`**: de chip rekent op zijn eigen frequentie. Tussen twee tikken leest hij niet en houdt hij
  zijn uitgangen vast. Het deel van een tik dat verstreken is, gaat mee in `toestand()`.

`software.js` (`mmbSoftware`) maakt zo'n chip van een WASM-module met het ABI van MusicBrain
(`tools/mmb-wasm/mmb_abi.h`: poorten met id en soort, knoppen, `mmb_init`, `mmb_render`):

| Wat | Hoe |
|---|---|
| tik | `mmb_native_rate / mmb_block` (de ADSR: 1 kHz) |
| ingang `gate` | hoog boven `drempel` (standaard 2,5 V) |
| ingang en uitgang `cv` | volt, maal `schaal` per poort (een omhullende van 0 tot 1 met schaal 5 geeft 0 tot 5 V) |
| `audio` | ±1 is ±`audioVolt` (standaard 5 V) |
| uitgang `gate` | 0 of `hoog` (standaard 5 V) |
| `adc`, `dac` | per poort bits en bereik: de spanning wordt begrensd en afgerond |
| `poorten` | welke poorten een pootje zijn; een ingang die er niet bij staat is voor de module niet aangesloten |
| `knoppen`, `zetKnop` | de stand van de knoppen van de module, ook terwijl het loopt |

De module draait in de zandbak van WebAssembly: elke import is een functie die niets doet.

**Opnieuw beginnen en doorlopen.** De toestand van de software zit in de module, niet in `s`. `begin`
loopt ook bij het maken van een kern en in elke ronde van het werkpunt, dus de module begint pas echt
opnieuw bij de eerste tik daarna. `s[0]` is het nummer van de stand van de module waar de kern bij
hoort. Een kern die de toestand overneemt (een verdraaide potmeter) krijgt dat nummer mee en laat
dezelfde module doorlopen. Rekenen de oude en de nieuwe kern even samen (ze vloeien in elkaar over),
dan rekent de nieuwste en krijgt de andere dezelfde uitgangen: de software loopt niet dubbel zo snel.

**Na een wissel in de worklet stond de software stil (hersteld 26-12, gevonden door SIMSCH).** De
worklet rekent drie kernen warm voor het geluid begint en haalt bij een wissel een warme reserve uit
de voorraad. Die reserve had al eens gerekend en gold daardoor als meeloper van een kern die niet meer
rekende: de uitgang bleef voor altijd staan. Nu telt een kern die opnieuw begonnen is (`begin`) weer
als nieuw. Twee dingen erbij: het nummer van een stand begint op een toevallig getal, zodat een
toestand van de pagina in de worklet nooit bij toeval bij een module daar hoort (de module begint dan
opnieuw, ook na het warm rekenen); en een meeloper neemt het na 1024 tikken zelf over als de kern die
rekende ophoudt. Warm rekenen met een toestand van dezelfde plek laat de module wel meelopen.

**Geprobeerd met de echte ADSR** (`tp_mmb_ahdsr.wasm` uit MusicBrain, niet in deze repo; attack 20 ms,
decay 100 ms, sustain 0,5, release 200 ms, schaal 5, DAC van 8 bits over 0–5 V, 100 Ω naar 10 kΩ): een
gate van 200 ms geeft na 20 ms 4,95 V, zakt naar 2,49 V, en valt na het loslaten in 200 ms naar 0.
0,6 s geluid kost 5 ms rekenen.

**Wat het niet doet:**

- `zetToestand` naar een eerder moment zet de module niet terug: zij loopt door vanaf waar ze is.
- De worklet en de Studio leveren de code nog niet aan (`globalThis.omniumSoftware`), en er is nog
  geen onderdeelsoort die naar een module verwijst. Dat is werk van SIMSCH en M2-ELECTRONICA.
- ngspice kent het onderdeel niet. Zonder terugkoppeling kan de uitvoer als PWL-bron nagespeeld
  worden (plan §6); dat is niet gebouwd.
- Modules die op de bus schrijven (`MMB_BUS`) worden uitgevoerd, maar hun frames worden niet gelezen.

De ingebouwde chips staan in `CHIPS`, met de hand geschreven: de 4017 en (24-12-2026, Schakeling 1.44.0) de
logica van de 74x595 en 74x165 (`SR595`, `SR165`; met een T erachter voor HCT), en (1.47.0) de flipflops en tellers
van `digitaleTellers.js` (`FF74`, `REG8`, `CNT161`, `CNT163`, `CNTB4` … `CNTB14`), en (1.48.0) de MCP3208 en (1.49.0) de AD7606 (`ADC3208`, `ADC7606`, `digitaleOmzetters.js`), en (1.50.0) de 128 grendels van de MT8816 (`SW8816`, `schakelmatrix.js`) en (1.51.0) het anker van een relais (`RELAIS`, `relais.js`, met de spoelstroom als analoge ingang), en (1.65.0) de MT8816 als kiezer (`KIES8816YX`, `KIES8816XY`) en (1.67.0) de decoders 138, 238 en 154 (`DEC138` …, `digitaleModellen.js`) en (1.68.0) de hele 595 met OE aan VSS (`SR595AAN`), en (1.69.0) de hele 165 (`SR165`). Een uitgang die los kan
(OE) past niet in deze vorm; die zit in het subcircuit eromheen (`digitaleModellen.js`). Een andere chip gaat mee als
`leidAf(tekst, { chips: { <SUBCKT>: chip } })` en gaat vóór een ingebouwde met dezelfde naam. Zo komt
ook een chip binnen die uit een toestandsdiagram vertaald is (`simulatie/toestandsmachine.js`), en
later een softwareonderdeel (plan §6). `js` wordt code in de kern: geef alleen tekst die een vertaler
zelf opbouwt, nooit tekst die rechtstreeks uit een project of netlijst komt.

Gemeten bij de overstap (16-12-2026): de 4017 rekent in deze vorm bit voor bit zoals ervoor, op 1× en
4×, bij 5 en 15 V, met reset, CKEN, een trage klok met ruis en een wissel halverwege.

**Gemeten** (sequencer van SIMSCH, 10 s, 14-12-2026):

| | gedragsmodel | gebeurtenis |
|---|---|---|
| niet-lineaire bronnen / toestanden | 43 / 14 | 26 / 4 |
| rekentijd 1× (deel van echte tijd) | 10,6 % | 5,8 % |
| rekentijd 4× | 32,5 % | 20,2 % |
| monsters zonder oplossing 1× / 4× | 79 / 0 | 74 / 0 |

Dezelfde klokflanken en dezelfde tonen per tiende seconde. De monsters zonder oplossing blijven:
die komen van de twee LM311's (de klok en de VCO), niet van de 4017. Tegen ngspice is niet
opnieuw gemeten: de gebeurtenis telt als het gedragsmodel (toets op 1× en 4×, met reset en CKEN),
en dat is met ngspice vergeleken.

## Getoetst

`node --test src/diagramprofielen/schakeling/simulatie/toestandsmodel/toestandsmodel.test.js`
rekent elke uitkomst langs een onafhankelijke weg na: de trapeziumregel met de hand (RC), een
eigen integratie (OTA-cel, en een potmeter die draait), de vergelijking van Shockley (diode), een
spiegeling (PNP tegenover NPN), dezelfde schakeling met een `S` (een schakelaar die omgaat), de
wet van Kirchhoff (stromen als uitgang) en de periode en niveaus van ngspice (multivibrator).

Buiten de repo, tegen `afleiden.py` en zijn C++-kern (13-12-2026, 48 kHz):

| Netlijst | Tussenvorm gelijk | Grootste verschil met de C++-kern | Snelheid JavaScript / C++ |
|---|---|---|---|
| Stem 1 van de VCF8 (OTA-cellen, opamps) | ja (393 getallen) | 6·10⁻¹⁰ V op 9,1 V | 72× / 121× realtime |
| Stem 1 met twee schakelaars | ja (1192 getallen) | 2·10⁻⁹ V op 9,1 V | 66× / 109× |
| Basdrum CR-78 (diode, transistor) | ja (185 getallen) | 4·10⁻¹⁴ V op 0,11 V | 155× / 223× |
| Multivibrator (twee transistors, leds) | ja (294 getallen) | loopt uiteen na de eerste omklap | 42× / 73× |

Bij de multivibrator convergeert de omklap niet (plan §8.4); de kern neemt dan de beste
tussenstand, en die keuze is gevoelig voor de laatste decimaal. Periode (557,2 ms; ngspice 556,2)
en niveaus kloppen, het tijdstip van een flank schuift tot enkele milliseconden.

In Chromium (zonder venster) draait de gegenereerde kern van stem 1 in een AudioWorklet, zowel
geladen als module uit een blob-URL als met `new Function` binnen de worklet. Een blok van 128
monsters kost in een Worker 50 µs (mediaan; p99 95 µs) van de 2667 µs; de WASM-kern uit de proef
deed 25 µs. Niet getoetst: andere browsers, en een beveiligingsbeleid (CSP) dat `new Function` of
blob-URL's verbiedt (de Studio heeft er nu geen).

**Bibliotheekmodellen (13-12-2026).** Stem 1 van de VCF8 zoals de Studio haar schrijft, met het
gedragsmodel van de SSI2140 uit de bibliotheek en de 4051 uit `chipmodellen.js`: 31 niet-lineaire
bronnen, waarvan 14 vooraf en 17 in Newton. Tegenover ngspice (stap 1/384000 s) op 48 kHz:

| Instelling | Grootste verschil | Op een piek van |
|---|---|---|
| Sinus 220 Hz, 1 V, zonder resonantie | 0,09 mV | 0,69 V |
| Afsnijfrequentie omhoog (VCUT −2 V) | 0,17 mV | 0,97 V |
| Andere filterstand (MODE0 hoog) | 0,08 mV | 0,75 V |
| Resonantie (VQ 2,5 V) en zelfoscillatie (3,5 V) | 0,65 mV | 0,96 V |
| 5 V op de ingang, tegen de klem van ±1 V | 1,0 mV | 0,99 V |

Newton convergeert overal (hooguit drie rondes). De rekentijd is 30 keer realtime in Node (eerst
7 keer; de acht schakelaars van de 4051 zijn lineair en staan niet meer in Newton, dat van 17 naar
9 onbekenden ging). Ook de LM311 en de
spanningsreferentie uit `chipmodellen.js` zijn af te leiden; een LM311 met terugkoppeling
(relaxatie-oscillator) oscilleert tussen de juiste drempels, waar ngspice zonder aanzet in het
labiele werkpunt blijft staan.

**Schakelmatrix.** Tot zes `S`-schakelaars krijgt elke stand een eigen stel matrices. Zijn het er
meer, dan wordt elke schakelaar een lineaire bron en lost de kern ze samen op; de stand komt uit
de stuuringangen. Een matrix van 4×4 geeft op elke uitgang precies het mengsel van de ingangen
die erop staan (toets). Rekentijd in Node, met een OTA-cel achter één uitgang:

| Matrix | Schakelaars | Rekentijd | Een kruispunt omzetten |
|---|---|---|---|
| 4×4 | 16 | 80× realtime | 0,3 ms |
| 8×8 | 64 | 32× realtime | 1,6 ms |
| 8×16 | 128 | 17× realtime | 1 tot 5 ms |

Het omzetten kost een keer het opnieuw oplossen van het lineaire stelsel; bij 128 schakelaars is
dat langer dan een audioblok (2,7 ms) en zou je het horen als een tik. Niet getoetst: een
schakelmatrix tegenover ngspice, en het echte model van de matrixchip uit de Matrix.

**Alleen wat dicht staat (25-12).** Een schakelaar die open staat heeft geleiding nul: haar stroom is
nul en ze verandert niets aan de rest. De kern houdt sindsdien bij welke lineaire bronnen een geleiding
hebben, en rekent zowel bij het omzetten als per monster alleen over die. Een bron met een vast deel
naast haar geleiding doet altijd mee. De uitkomst is dezelfde (toets tegen `zonderLineair`).
Aanleiding: het gedragsmodel van de MT8816 van ONDERDEELBIEB, 128 kruispunten per chip. Gemeten in
Node, 48 kHz, één tot twee kruispunten dicht:

| | eerst | nu |
|---|---|---|
| één chip, last | 11,7 % van realtime | 5,0 % |
| twee chips | 31,6 % | 9,9 % |
| vier chips | niet gemeten | 21,2 % |
| een kruispunt omzetten (99e percentiel van een monster) | 0,21 ms | 0,03 ms |

De last groeit nu evenredig met het aantal chips in plaats van kwadratisch. Wat per chip overblijft
(5 %) zijn de 128 grendels zelf: elk een bron en een stuurspanning per monster. Het maken van de kern
is niet sneller geworden en groeit met de derde macht: één chip 0,8 s, twee 3,6 s, vier 35 s. Acht
chips (de matrixkaart) zijn daarmee nog niet bruikbaar; dat vraagt een ijle oplosser in de afleiding.
(Voor een matrix die alleen routeert is er sinds 26-12 het kiezermodel van ONDERDEELBIEB, zonder
schakelaars in de vergelijkingen.)

**Nullen overslaan (26-12).** Wat de lineaire bronnen en de bronnen van Newton betekenen voor elke
uitgang en elke toestand stond in volle rijen (`YB`, `YK`, `CB`, `CK`), en de kern vermenigvuldigde
per monster elke rij met alle actieve lineaire bronnen en alle bronnen van Newton. Een condensator op
de voeding heeft niets te maken met een bron op een logische lijn: het meeste daarvan was nul. Bij een
andere stand maakt de kern nu van elke rij een lijst van wat niet nul is (`dun`: het begin per rij, de
plek in `sv`, de waarde), en per monster loopt `vouwRl` alleen die lijst af. `sv` is het rechterlid van
de actieve lineaire bronnen met daarachter de stromen van Newton. De uitkomst is dezelfde, op de
volgorde van optellen na (toets tegen `zonderLineair`, verschil onder 1e-9).

Aanleiding: de matrixkaart van MusicBrain (acht MT8816 als kiezer, twee 74HCT595, een 74HC238, drie
regelaars, 24 condensatoren). De 18 tri-state-uitgangen van de schuifregisters zijn lineaire bronnen,
13 bronnen van de decoder staan in Newton, en er zijn 101 uitgangen en 24 toestanden: 3900 producten
per monster. Gemeten in Node over 5 s geluid, 48 kHz:

| | eerst | nu |
|---|---|---|
| de matrixkaart | 33 % van realtime | 17 % |
| de 38 voorbeelden samen | 107 % | 109 % (binnen de ruis van de meting) |

Wat overblijft is vooral Newton over de decoder (één stelsel van 13 per monster) en de 64 sinusbronnen
van de meetopstelling. Meet de last over seconden, niet over tienden: de eerste 0,3 s is vooral het
opwarmen van V8 en gaf voor deze kaart 64 % in plaats van 33 %.

### FET tegen ngspice (14-12-2026)

Het kanaal is één B-bron: `I(d→s) = k·(max(Vgs − Vto, 0)² − max(Vgd − Vto, 0)²)·(1 + λ·|Vds|)`. Dat
is afknijpen, het lineaire gebied en verzadiging in één uitdrukking, ook bij een omgekeerde
`Vds` (drain en source wisselen van rol), en één keer continu af te leiden. JFET: `k = BETA·area`;
MOSFET: `k = KP/2·W/(L − 2·LD)`. Een PJF gebruikt `VTO` zoals opgegeven, een PMOS met het teken
omgekeerd: beide zoals ngspice. Tegen ngspice 46 (48 kHz, werkpunt als begin):

| Schakeling | Werkpunt | Grootste verschil in de beweging | Op 192 kHz |
|---|---|---|---|
| JFET-trap met source-weerstand (J201), 1,5 V tot in afknijpen | 27 µV | 8,2 mV op 12 V (in de eerste 0,5 ms) | 0,23 mV |
| JFET als variabele weerstand (phaser-trap), `Vds` wisselt van teken | < 1 µV | 0,5 µV | — |
| PJF-bronvolger aan −12 V | < 1 µV | 16 µV op 2,7 V | — |
| CMOS-inverter (PMOS + NMOS) onder een zaagtand, 1 nF last | 1 µV | 74 mV op 9 V (op de flank) | 6 mV |

Het verschil op een snelle flank zakt met de stap in het kwadraat (trapezium): het model klopt,
de stap is grof. Geen monster zonder oplossing. Scripts en netlijsten:
`D:\Git\Muziek\Omnium-musicbrain\simulatie\toestandsmodel\fet\`.

### Stroombron tegen ngspice (14-12-2026)

Een `I` is een ingang zoals een `V`, met een stroom op twee knopen in plaats van een tak; de
stroombronnen komen na de spanningsbronnen, zodat de nummers van bestaande ingangen gelijk blijven.
Tegen ngspice 46 (48 kHz): DC in een RC 4·10⁻¹² V, een SIN in een weerstand met diode 0,14 mV op 5 V.
Een PULSE van 200 µs in 1 nF: 12 mV op 0,21 V, op de flanken; op 192 kHz 2,9 mV (het tijdstip van
de flank, zoals bij een `V`). Een puls korter dan één monster valt ertussen. Netlijsten:
`D:\Git\Muziek\Omnium-musicbrain\simulatie\toestandsmodel\ibron\`.

### Blokken: de sequencer (14-12-2026)

De sequencer van SIMSCH (LM311-klok, 4017, vier stappen met potmeters en leds, een VCO met OTA en
LM311; 43 niet-lineaire bronnen, 40 stuurgrootheden): van 1,24× naar 11× sneller dan realtime
(2,6 s in 0,24 s, één kern). De andere voorbeelden rekenen tot op het bit hetzelfde als zonder
blokken (één blok, of blokken die op dezelfde getallen uitkomen); de 4017 alleen werd 1,6× sneller
(de Johnson-teller is zelf één blok). Bij de sequencer schuift de klok een paar monsters, door de
omklap van de LM311: over twee perioden 52.843 monsters tegen 52.861 zonder blokken, en ngspice
geeft 2 × 26.422 = 52.844. ngspice doet 43 s over dezelfde 2,6 s.

### Afrondingsruis: wanneer Newton klaar is (14-12-2026)

Bevinding SIMSCH: het MS-20-filter met ruis bij P2 = 0,8 gaf ongeveer 0,5 % monsters zonder
oplossing, bij P2 = 1 zelfs 16 %, en rekende dan (met de deelstappen erbij) trager dan realtime.
Het spoor van Newton liet zien dat hij na vier rondes op 2 nV uitkwam en daarna rond 2 tot 9 nV
bleef schommelen: afrondingsruis van drie diodeparen in de lus van een opamp met versterking 2e5.
De eis was 1 nV. Nu is Newton ook klaar als de stap onder 1 µV ligt (de grens van SPICE) en niet
meer kleiner wordt; voor stromen 1e-6 relatief. Gemeten (10 s ruis):

| P1 / P2 | zonder oplossing, voor → na | rekentijd 1× (deel van echte tijd), voor → na |
|---|---|---|
| 0,5 / 0,8 | 0,52 % → 0 | 8,4 % → 4,7 % |
| 0,5 / 1 | 16,4 % → 0 | 158 % → 6,1 % |
| 0,8 / 0,8 | 1,52 % → 0 | 15,3 % → 5,3 % |

Toon en niveau blijven gelijk (P2 = 1 met ruis: 3.463 tegen 3.467 Hz, 0,804 tegen 0,801 V rms); de
golf zelf loopt bij zelfoscillatie met ruis na een tijd uit fase, zoals te verwachten. Alle andere
voorbeelden rekenen tot op het bit hetzelfde. De multivibrator houdt zijn 39 monsters: dat is een
echte omklap, geen afrondingsruis.

### Deelstappen: de omklap van een comparator (14-12-2026)

De relaxatieoscillator van SIMSCH met de LM311 (chipmodel 1.35.2) zonder R5/C2 op de uitgang
rekende 10.148 Hz, met 10.006 van de 24.000 monsters zonder oplossing; met deelstappen 1.020 Hz,
zonder één (ngspice: 1.014 Hz; met R5/C2 954 tegen 940 Hz). Over alle voorbeelden van SIMSCH
(1 s): de oscillator van 71 naar 0 monsters zonder oplossing, de phaser met JFET van 6 naar 0, de
phaser van 8 naar 1, de sequencer van 3 naar 1; twintig voorbeelden ongewijzigd tot op het bit. De
multivibrator met transistors van 161 naar 39: die klapt sneller om dan een 32e stap; de periode
blijft binnen 0,1 % van ngspice. Bij 8 deelstappen bleef de klok van de sequencer (de LM311 met
20k hysterese) soms zonder oplossing, bij 128 nooit; 32 is de standaard. De rekentijd verschilt
binnen de meetruis; het afleiden duurt twee keer zo lang (de sequencer 7 → 10 ms).

### Omklapmoment: de VCO van de stem (14-12-2026)

Vraag SIMSCH: de VCO van de stem (OTA-integrator en LM311) gaf op 1× altijd een periode van een
heel aantal monsters (CV 0 → 48000/181 Hz, CV −0,05 → 48000/185), dus een toon die in stapjes
versprong; zijn stemroutine bleef daardoor op 1× tot 16 cent vals. Gemeten met `maakLive`, GATE
15 V, opgaande nuldoorgangen van SQV over 1 s; ngspice met de Gear-methode (met de trapeziumregel
stopt ngspice bij CV 0 na 50 ms):

| CV | ngspice | 1× voor → na | 4× voor → na | rekentijd 1× / 4× voor → na |
|---|---|---|---|---|
| 0 | 266,22 | 265,19 → 266,30 | 265,94 → 266,30 | 11 → 21 % / 28 → 36 % |
| −0,05 | 257,89 | 258,26 → 257,96 | 257,65 → 257,97 | 18 → 23 % / 30 → 36 % |
| 1 | 520,68 | 523,57 → 521,12 | 520,36 → 521,12 | 11 → 27 % / 31 → 37 % |
| 2 | 1.020,7 | 1.035,8 → 1.022,6 | 1.017,8 → 1.022,6 | 11 → 30 % / 32 → 44 % |
| 3 | 1.965,5 | 2.027,1 → 1.971,7 | 1.979,4 → 1.971,7 | 11 → 45 % / 31 → 50 % |

1× en 4× rekenen nu tot op een halve cent hetzelfde, en komen uit op wat de kern zelf haalt met
een 64 keer kleinere stap (1.022,64 Hz bij CV 2, 1.973,0 bij CV 3). Wat bij hoge tonen overblijft
tegen ngspice (+6 cent bij CV 3) komt dus niet van het omklapmoment. De oscillator (LM311 met
hysterese) tegen ngspice: 176,13 / 350,15 / 1.013,3 Hz tegen 176,15 / 350,12 / 1.012,6 (eerst
176,47 / 350,36 / 1.020,5). Over alle voorbeelden: wat geen drempel heeft rekent tot op het bit
hetzelfde; de stem gaat van 143 naar 209 ms per seconde, de sequencer van 69 naar 116, de oscillator
van 7 naar 12. De multivibrator van 39 naar 14 monsters zonder oplossing (de fijne kern mag nu 100
rondes), de oscillator van 0 naar hooguit 1 per seconde: een deelstap waarin de lus van de
comparator met hysterese omklapt (zie de multivibrator).

### Dieper: een deelstap die ook niet lukt (15-12-2026)

Bij een lage noot (CV −2, C2) vond de kern in de stem ongeveer één keer per twee seconden geen
oplossing, ook niet in de 32 deelstappen: de comparator van de VCO (U4) of van de LFO (U8) klapt dan
binnen één deelstap om, zo steil dat Newton er ook daar niet uitkomt. Met 64 deelstappen waren ze
weg, maar dat kost bij elke omklap het dubbele. Daarom heeft het fijne model nu zelf weer een fijn
model (`dieper`, standaard 4): een deelstap die mislukt, rekent de kern opnieuw in vier stappen van
een kwart. Alleen dan, niet bij een omklap; en niet verder dan die tweede laag.

| (live, het naspel van SIMSCH: noten, wissels van S1, MOD, LFO op CUTOFF, 20 s) | zonder | met |
|---|---|---|
| 1×, 32 deelstappen | 12 | 0 |
| 4×, 8 deelstappen | 9 | 0 |
| stem op CV −2, 2 s | 18 | 0 |

De rekentijd blijft gelijk (het gebeurt een paar keer per seconde); `leidAf` van de stem kost 19 in
plaats van 15 ms. Van de voorbeelden gaan de oscillator en de phaser met JFET's van 1 naar 0 missers,
de multivibrator van 14 naar 8 per seconde; de rest rekent gelijk (grootste verschil 7e-8 V).
`dieper: 1` in `leidAf` zet het uit.

### Een derde poging, vanaf nul (26-12-2026)

Een deelstap die geen oplossing vindt, werd al een tweede keer gerekend vanuit de oplossing van de
grove stap. Lukt dat ook niet (of was er geen grove oplossing), dan zoekt Newton nu een derde keer,
vanaf nul: alle juncties uit, zoals het werkpunt gezocht wordt. `teller.vanNul` telt hoe vaak;
`zonderVanNul` in `maakKern` zet het uit.

Aanleiding: de multivibrator. Gevolgd per ronde (26-12): op het moment van omklappen houdt de
oplossing waar Newton vandaan komt op te bestaan. Vlak daarvoor is de Jacobiaan bijna singulier, en
Newton blijft rond die plek springen: stappen van een halve millivolt, een rest die van 1e-5 naar
0,1 V gaat en terug, honderd ronden lang. De oplossing aan de andere kant ligt volts verderop (de
basis van de transistor die uitgaat zakt 7 V). Vanaf nul loopt Newton niet langs die plek en vindt hij
de andere kant vaak wel.

| | zonder | met |
|---|---|---|
| multivibrator, 3 s, live | 21 monsters zonder oplossing | 6 |
| multivibrator, 6 s, de kern alleen | 40 | 15 |
| stem op CV −2, 1 s, zonder `dieper` | meer dan 3 | 0 |
| de andere 37 voorbeelden, 3 s | 0 | 0, tot op het bit gelijk |

De periode van de multivibrator blijft binnen de toets tegen ngspice (556,2 ms); ze schuift een paar
tienden van een milliseconde, zoals bij elke wijziging in hoe de omklap gevonden wordt.

**Wat niet hielp** (geprobeerd en weer weggehaald):

- *Capaciteiten aan de transistors* (10 pF tot 10 nF op basis en collector): de omklap blijft binnen
  één deelstap, het aantal missers verandert grillig.
- *Meer ronden* (300, 3000): van 21 naar 16 en 7, en drie keer zo traag. Newton springt, hij kruipt niet.
- *Een stoot langs de richting waarin de Jacobiaan singulier is* (0,1 en 0,5 V, naar beide kanten):
  Newton valt terug naar dezelfde plek. De andere oplossing ligt verder weg dan een stoot reikt.
- *Een kleine rest als oplossing laten gelden*: de resten zijn niet klein (mediaan 4 mV, tot 96 mV),
  dus dat zou missers verbergen in plaats van oplossen.

Wat de laatste missers zou wegnemen is de kromme van oplossingen volgen over de omklap heen
(voortzetting langs de booglengte: terug in de tijd over de labiele tak en weer vooruit). Dat is niet
gebouwd: de missers kosten geen nauwkeurigheid die te horen of te meten is (de kern neemt de beste
stand en vindt de andere kant een of twee monsters later).

### Vorm en getallen: warme kernen

Een potmeter verdraaien is een nieuwe afleiding, en tot 17-12-2026 ook een nieuwe `new Function`. V8
begint dan zonder iets te weten: de kern draait eerst onvertaald, en een blok dat 2,7 ms mag duren kostte
tot 30 ms. Bij draaien komt er elk beeldje een stand bij, dus de live motor rekende bijna altijd op koude
code. Met ruis op de fuzz vielen er hoorbare gaten (melding Mark).

Daarom schrijft `schrijfKern` de kern in twee delen: de **vorm** (de code, met `G[12]` waar een coëfficiënt
staat) en de **getallen** die in G horen. Alleen coëfficiënten uit de matrices gaan naar G; constanten uit
de modellen staan gewoon in de vorm. `schrijfJs` is dezelfde tekst met de getallen erbij.

- **`kern.opnieuw(getallen)`** maakt van een gebruikte kern een nieuwe met andere getallen. De uitkomst is
  tot op de bit die van een verse kern; de vertaalde code blijft.
- **`Voorraad`** (menger.js) bewaart kernen per vorm en geeft er een die niet meerekent. Elke kern is apart
  gecompileerd: met één functie die alle kernen maakt, kan V8 de arrays niet vast in de machinecode zetten.
- **`Voorraad.warmOp`** rekent vóór het geluid drie kernen warm (hooguit 0,9 s samen; de fuzz 70 ms, de stem
  0,3 s), met de geluidsklok stil. Tijdens het geluid kan dat niet: een koude kern duurt zelf langer dan een blok.
- **`termen`** houdt de vorm gelijk. Een term die nul hoort te zijn komt uit de afleiding soms als precies 0
  en soms als 1e-19, en stond dan wel of niet in de code: de stem had bij P2 50 vormen op 101 standen. Een term
  die er één keer was, blijft er nu in en telt met 0 mee. `liveOpzet().kern` leidt bij het starten een paar keer
  af met de potmeters op andere plekken, en vindt die termen vooraf (stem: ruim 0,1 s).
  Alleen de potmeters, niet alle weerstanden: dat gaf drie keer zoveel termen en een stem die 40 % trager was.
- **Elke potmeter ook apart** (25-12). Na de standen met alle potmeters tegelijk leidt `liveOpzet().kern` nog
  twee keer per potmeter af, met alleen die ene op een uiteinde van zijn baan: zo draait een gebruiker ook.
  Aanleiding (ONDERDEELBIEB): de stem met een diode met `rs=1` kreeg bij P1 voorbij 0,08 twee termen erbij, een
  afrondingsrest van 1,8e-30 in het werkpunt die met alle potmeters tegelijk verdraaid nooit voorkwam. Gemeten
  op twaalf standen per potmeter: de stem met `rs=1` van 2 vormen (P1, P2, P4) naar 1; de buizenversterker van
  8, 4, 6, 6 en 6 vormen (P1 tot P5) naar 4, 1, 2, 3 en 3. De rekentijd van de kern blijft gelijk (stem 0,24 s
  per seconde geluid); het starten kost meer: de stem 117 → 413 ms, de versterker 84 → 139 ms, de fuzz 8 → 13 ms.
- **Geen drempel voor resten.** Een rest als nul laten gelden onder 1e-15 van rij en kolom is geprobeerd en
  teruggedraaid: tussen resten en echte kleine waarden zit geen gat (de versterker heeft ze van 1e-9 tot 1e-56
  doorlopend), en een andere potmeter (stem P8) ging daardoor van 1 naar 3 vormen.

Een schakelaar kan wel een andere vorm geven; dan is de eerste kern koud, zoals voorheen.

Gemeten in de browser (17-12, pc van Mark, 360 standen achter elkaar, onderbrekingen volgens `playbackStats`):

| | in rust, eerst | in rust, nu | draaien, eerst | draaien, nu |
|---|---|---|---|---|
| fuzz P1, ruis | 0 | 0 | 4 (SIMSCH: 26) | 0 |
| stem P2 | 7 | 0 | 1969 | 0 |
| stem P8 | 9 | 0 | 1957 | 0 |
| MS-20-filter P2, ruis, 4× | 0 | 0 | 1 | 0 |

In eerdere rondes had de fuzz bij draaien soms nog 1 of 2 onderbrekingen. Wat daar overblijft is echt
rekenwerk: ongeveer 20 monsters waar ook de deelstappen geen oplossing vinden, van 7 tot 9 ms per stuk.

### Opdelen: de stapfunctie onder de grens van V8 (14-12-2026)

V8 optimaliseert een functie alleen als haar bytecode kleiner is dan ongeveer 60 KB
(`--max-optimized-bytecode-size`, standaard 61440). Daarboven blijft ze in de snelle interpreter
(Sparkplug/Maglev) en rekent ze twee tot drie keer zo traag. De stem van SIMSCH met een
spanningsgestuurd filter (MS-20, tweede exponentiële omzetter) en een analoge LFO kwam met één
stapfunctie van 59 000 tekens daar net boven: 0,90 s rekentijd per seconde geluid, waar elk deel
eraf het weer naar 0,31 bracht, met gelijke tellers (zelfde aantal rondes en deelstappen). Met de
grens in Node opgerekt was het 0,43 s: zo was het te herkennen. In de browser kun je die grens niet
zetten.

Daarom schrijft de kern elk blok van Newton (hierboven, Blokken) als **eigen functie** `blokN()`,
ook in de kern van de deelstappen en die van het werkpunt. Wat de blokken delen, gaat via drie
arrays: de stuurgrootheden in `WS`, de vaste in `W0`, de voorberekende waarden `p…` in `P`. Binnen
een blok zijn het weer gewone lokale namen (bovenaan gelezen, onderaan teruggeschreven), zodat de
Newton-lus net zo snel blijft. De grootste functie van die stem is nu 14 500 tekens.

| | één stapfunctie | opgedeeld |
|---|---|---|
| stem van SIMSCH (filter + LFO), 1 s na 0,3 s inloop | 0,90 s | 0,24 s |
| stem (main) | 0,22 s | 0,17 s |
| sequencer | 0,12 s | 0,09 s |

Alle voorbeelden rekenen bit voor bit hetzelfde (grootste verschil 0); de kleine worden niet trager.
`zonderOpdelen: true` schrijft de blokken weer binnen de stap, om mee te vergelijken. Een enkel
blok dat zelf boven de grens komt, deelt dit niet verder op; bij het grootste blok van nu is er
nog een factor vier ruimte.

## Wat nog niet

- PNP is alleen op symmetrie getoetst, niet tegen ngspice.
- Een flank van een transistor die omklapt binnen één deelstap (de multivibrator): sinds 26-12 nog
  ongeveer een derde van de missers (zie *Een derde poging, vanaf nul*); de rest vraagt het volgen van de
  oplossingskromme over de omklap. Early-effect en junctiecapaciteiten.
- De afleiding van een grote schakeling (meer dan twee MT8816-chips): de oplosser is vol, niet ijl, en
  kost de derde macht van het aantal knopen. Het omzetten van een kruispunt zelf is sinds 25-12 kort.
- Een potmeter per monster verdraaien zonder opnieuw af te leiden.

## Buizen: het Koren-model van triode en pentode

Sinds 22-12 rekent de kern het Koren-model van een triode (ECC83), geschreven als één stroombron
`B … I=2*pow(max(V(A,K)/kP*ln(1+exp(kP*(1/mu+V(G,K)/sqrt(kVB+V(A,K)*V(A,K))))),0),x)/kG1`.
Daarvoor kwamen `ln`, `sqrt`, `pow` met een vaste exponent en de quotiëntregel in `uitdrukking.js`.

- `ln(1+exp(x))` wordt bij het lezen één knoop (`splus`), met `sigm` als afgeleide. De schrijver
  rekent die uit zonder overloop (boven x = 30 geldt x). Dat is nodig omdat `exp` in de kern boven
  40 een rechte is (`lexp`), en `ln` daarvan het verkeerde antwoord geeft.
- De triode krijgt geen stapbegrenzing (pnjlim herkent alleen `exp(V/c)`); de kromme groeit als een
  macht, en gewone Newton komt er in 3 tot 8 rondes uit. De roosterdiode houdt pnjlim.
- Gemeten tegen ngspice (triodetrap, B+ 250 V, 1 kHz): de zwaai op anode en uitgang scheelt
  hooguit 0,13 % bij 0,1 en 0,5 V top en 0,09 % bij 2 V top (48 kHz). Voeding inschakelen in 1 µs
  en oversturen tot 100 V top blijven eindig; boven 20 V top vallen enkele monsters terug op
  deelstappen. Een blokgolf van 100 V top-top met een flank van 1 µs laat 25 monsters zonder
  oplossing: buiten het gebied waar dit model iets zegt.
- Toelichting voor wie buizen kent, met de verschillen ten opzichte van SPICE:
  `docs/plans/2026-12-22 Buizen in de live kern — verschillen met SPICE (notitie).md`.

### Pentode: `atan` als knie (23-12)

Het Koren-model van een pentode vraagt daarbovenop `atan` (de knie van de anodekromme) en een
hulpspanning op een eigen knoop (`B … V=`, bestond al):

    B1 7 0 V=max(V(G2,K),0.001)/kP*ln(1+exp(kP*(1/mu+V(G1,K)/max(V(G2,K),0.001))))
    B2 A K I=2*pow(max(V(7),0),x)/kG1*atan(V(A,K)/kVB)
    B3 G2 K I=pow(max(V(G1,K)+V(G2,K)/mu,0),1.5)/kG2

Gemeten tegen ngspice (proef van SIMSCH: EL34, B+ 250 V, 470 Ω met 47 µF in de kathode, G2 via 1 kΩ,
uitgangstransformator 5 kΩ : 8 Ω, 1 kHz, 48 kHz zonder overbemonsteren):

| | ngspice | live kern |
|---|---|---|
| rust: anode / G2 / kathode | 250,0 / 248,56 / 17,68 V | 250,000 / 248,564 / 17,677 V |
| 5 V top, anode | 99,96 tot 379,31 V | 99,93 tot 379,21 V |
| 5 V top, secundair | −5,146 tot +5,966 V | −5,146 tot +5,963 V |
| 10 V top, secundair | −6,902 tot +8,024 V | −6,902 tot +8,025 V |
| 20 V top, secundair | −7,387 tot +8,686 V | −7,398 tot +8,686 V |
| 20 V top, anode | 32,33 tot 435,60 V | 32,34 tot 442,87 V |

Newton komt er in hooguit 14 rondes uit, geen monster niet geconvergeerd; de trap kost ongeveer
4,5 % van realtime (Node). Bij 20 V top komt de anodepiek 7 V hoger uit dan in ngspice; aan de
luidsprekerkant is dat niet terug te zien. De parameters van de proef (mu 11, x 1,35, kG1 650,
kG2 4200, kP 60, kVB 24) zijn niet nagezocht: het gaat hier om de vorm.

## Knikgrens: een begrensde bron die omklapt (24-12)

Een bron als `min(grens, max(0, V(uit) − 0.72)/1.7)` (een open collector met stroomgrens, zoals de
ULN2803A en de 6N138) is stuksgewijs recht, met vlakke stukken waar de afgeleide nul is. Newton
rekent op het stuk waar hij staat: vanaf 12 V springt hij naar −43 V, daar is de stroom nul en
springt hij terug. Het schuine stuk ertussen (0,72 tot 1,57 V) ziet hij nooit, en elk monster gold
als niet geconvergeerd (gemeld door ONDERDEELBIEB).

De schrijver zet daarom in elke Newton-lus met een `min` of `max` een **knikgrens** (`knikgrens()`
in schrijfJs.js), naar het algoritme van Katzenelson voor stuksgewijs lineaire netwerken: de stap
van Newton loopt tot de eerste knik, gaat er net overheen, en de volgende ronde rekent op het stuk
erachter. Per knik is `h = a − b` het verschil van de twee takken; de afgeleide van `h` langs de
stap zegt waar `h` van teken wisselt. De grens geldt pas vanaf de vierde ronde, zodat alles wat
eerder convergeert precies rekent zoals voorheen (de hele suite geeft dezelfde uitkomsten, en de
EL34-eindtrap kost evenveel rondes en tijd).

Gemeten (48 kHz, sturing met een flank van 10 µs), tegen ngspice:

| belasting | oplosser | live kern | ngspice |
|---|---|---|---|
| 110 Ω naar 12 V | stroom | 12,000 → 0,892 V, hooguit 6 rondes | 12,000 → 0,892 V |
| led met 470 Ω | spanning | 10,686 → 0,754 V, hooguit 17 rondes | 10,686 → 0,754 V |
| relaisspoel 100 mH met vrijloopdiode | spanning | 0,89 V aan, 12,7 V bij loslaten, hooguit 8 rondes | breekt af (timestep too small) |

Zijn de takken zelf krom (een `exp` binnen een `min`), dan is de plek van de knik een schatting en
werkt de grens als demping. Een oplossing precies op een knik wordt herkend aan twee begrensde
rondes achter elkaar.

## Nadreunen: een stroom die ineens vastligt (24-12)

Bereikt de stroom door een relaisspoel de stroomgrens van zijn bron (een ULN2803A met weinig
sturing), dan ligt die stroom vanaf dat moment vast. De trapeziumregel onthoudt per toestand de
stroom van het vorige monster en rekent `i(n+1) = g·Δv − i(n)`. Verandert de toestand niet meer
(`Δv = 0`), dan blijft er `i(n+1) = −i(n)` over: de spanning over de spoel springt elk monster om,
en dat dooft nooit uit. De uitgang wisselde zo per monster tussen 0,97 en 8,51 V rond de juiste
4,74 V. De stroom zelf klopte wel (129,6 mA). ngspice doet hetzelfde, onregelmatiger door zijn
wisselende stap (ongeveer 2 tot 7 V).

De kern herkent dit aan de stroom van een toestand: haar verandering keert twee monsters achter
elkaar om met dezelfde grootte (`|d(n) + d(n−1)| < 0,1·|d(n)|`). Dan neemt hij dat monster voor
het geheugen van **alle** toestanden van het trapezium het gemiddelde van de laatste twee stromen;
dat is de stroom volgens achterwaarts Euler (`C·Δv/T`). Het trillen is daarmee na drie monsters
weg. `teller.gedempt` telt de monsters waarop dat gebeurde.

Alle toestanden samen, niet alleen de toestand die trilt: de wikkelingen van een transformator
zijn gekoppeld en horen bij elkaar. Een eerste versie dempte per toestand, en daarmee liep de
buizenversterker (uitgangstransformator met een onbelaste wikkeling) binnen 20 ms weg naar
kilovolts.

- **Alleen een kern met een `min` of `max`** krijgt deze code; elke andere kern rekent zoals het
  was. Binnen deelstappen doet de demping niet mee. Uit te zetten met de optie `zonderDempen`.
- **Een gewoon signaal raakt het niet:** de voorwaarde vraagt een stroom op de halve
  bemonsteringsfrequentie. Een enkele omkering (de top van een driehoek) telt niet.
- **Wat blijft:** de eerste drie monsters na het bereiken van de grens springen nog.

Gemeten (ULN2803A uit de bibliotheek, 100 mH, 16 ms, 48 kHz): het aantal monsters waarop de
uitgang om en om springt.

| proef | zonder demping | met demping |
|---|---|---|
| 56 Ω op de grens (sturing 2,05 V) | 204 | 10 |
| 110 Ω, vol aan (sturing 5 V) | 106 | 6 |
| grens die meebeweegt (sturing 2,05 V + 0,3 V sinus van 200 Hz) | 383 | 12 |

De buizenversterker (EL34 met `max`, dus met demping; de onbelaste wikkeling laat haar op ongeveer
5 % van de monsters ingrijpen) verandert weinig: effectieve waarde op de luidspreker bij 10 mV en
500 Hz 0,6091 → 0,6090 V, bij 0,1 V 2,7218 → 2,7220 V, bij 10 mV en 5 kHz 1,0786 → 1,0805 V; zonder
signaal 17,6 mV in beide.

## Vertraging: de T-kaart en een chip met een analoge uitgang (25-12)

Voor een veergalm, een vaste echo en een emmertjeslijn (BBD) heeft de kern een vertraging nodig.
Met weerstanden, condensatoren en bronnen kost tientallen milliseconden honderden toestanden. Er
zijn nu twee wegen, allebei zonder werk voor Newton: de vertraagde waarde is per monster een
bekend getal.

**Vaste vertraging: de T-kaart** (`T1 a+ a- b+ b- Z0=600 TD=33m`, `tlijn.js`). ngspice rekent
dezelfde kaart, dus de netlijst blijft het contract.

- **Naar de schakeling** is elke kant een weerstand Z0 met daarachter een spanningsbron (Branin):
  de golf die TD eerder aan de andere kant vertrok. Na elk monster bewaart de kern per kant de golf
  die vertrekt, `w = 2·v − e`, in een ring.
- **Een gebroken aantal monsters** wordt lineair geïnterpoleerd. Dat dempt hoge tonen licht; op
  een heel aantal monsters is de lijn exact.
- **TD is minstens één monster** (van de kern, dus bij 4× overbemonsteren 5 µs); korter geeft
  `NietAfleidbaar`. Alleen `Z0=` en `TD=`: geen `F`/`NL`, geen lijn met verliezen (`O`).
- **In het werkpunt** geeft de lijn spanning en stroom ongewijzigd door, en blijven haar min-knopen
  los van elkaar, zoals in ngspice. De kern vult de lijn daarna met de golven die daarbij horen,
  zodat er bij gelijkspanning op de lijn geen inschakelverschijnsel is. Zonder werkpunt
  (`inslingeren`) begint de lijn leeg.
- **De inhoud** zit in `toestand()` (`tlijnen`, per lijn de twee richtingen, oudste eerst) en gaat
  op naam mee bij `zetToestand` en `neemOver`. Is TD veranderd (een knop), dan blijft het jongste
  deel staan.
- **Deelstappen:** de bron van de lijn loopt binnen een monster lineair mee, zoals elke ingang; de
  ring wordt pas na het monster bijgewerkt.

Gemeten tegen ngspice (48 kHz, 80 ms, stap van ngspice 5 µs), het grootste verschil op beide
poorten:

| proef | grootste verschil |
|---|---|
| puls met flanken van 100 µs, 33 ms, aangepast afgesloten | 6 mV op 0,5 V, op de flank |
| idem, 10 ms, open eind (weerkaatsing) | 12 mV op 1 V, op de flank |
| sinus 1 kHz, 5,3 ms (254,4 monsters), 2,2 kΩ en 10 nF | 6 mV op 0,59 V |
| 4,29 V gelijkspanning met stroom door de lijn | 0,0 mV |
| zwevende poort (min-knopen op 1,85 V en 0 V) | 6 mV op 1,46 V, op de flank |

De eerste versie verbond in het werkpunt de poorten gewoon door en vulde de lijn met alleen de
spanning. Dat gaf bij gelijkstroom door de lijn een stap van 23 mV die pas na een paar keer TD
uitstierf, en bij een zwevende poort een verkeerd werkpunt (0,53 in plaats van 0,92 V).

**Vertraging die meeloopt: een chip met een analoge uitgang.** Een emmertjeslijn schuift op haar
klok; dat past niet in een T-kaart. Een chip (zie Digitale chips) kan nu naast analoge ingangen
ook analoge uitgangen hebben (`analoogUit`): hij zet volt ten opzichte van VSS in `uit`, en de
kern zet dat als bron achter `uitWeerstand`. Zoals elke uitgang van een chip geldt de waarde
vanaf het volgende monster. De emmers zijn gewoon de toestand `s`. De BBD is er sinds Schakeling 1.57.0
(`BBD128` … `BBD4096` en de frequentiemeter `KLOKTELLER`, `../../bbd.js`): de klok komt als spanning binnen
(1 V = 100 kHz), en de chip zoekt in een ring van 65536 monsters terug wanneer de klok trappen/2 perioden
minder had geteld.

Niet gedaan: het flankmoment van een klok binnen het monster (voor een BBD met een snelle klok),
dispersie (voor het tsjirpen van een veer) en een lijn met verliezen.

## Spoelen en transformatoren

Een spoel `L a b <henry>` wordt bij het lezen een gyrator met een condensator: twee gestuurde
stroombronnen en een extra knoop `<naam>_i`, waarvan de spanning de spoelstroom is (1 V per mA).
Voor de rest van de motor is een spoel daarmee een gewone toestand. Dezelfde trapeziumregel als
ngspice, en in het werkpunt een kortsluiting. Aan afleiden.js en de schrijver veranderde niets.

Gekoppelde spoelen `K <naam> L1 L2 <k>` delen hun condensatoren: de inductiematrix staat er als
capaciteitsmatrix, met M = k·√(L1·L2). Meer dan twee spoelen mag (een middenaftakking is twee
helften met elk hun koppeling naar de secundaire en naar elkaar). De stroom door een spoel is als
uitgang op te vragen: `@l1[i]`.

Getoetst: een RL-kring tegen de trapeziumregel met de hand (verschil < 1e-12 A), een LC-kring op
haar eigenfrequentie, en de uitgangstransformator 5 kΩ : 8 Ω (20 H, 32 mH, k = 0,998) tegen ngspice:
primair ±5,01 V, secundair ±0,199 V, 1,0 mA en 24,9 mA.

Niet meegenomen: verzadiging en verliezen van de kern (de spoel is lineair), en de
beginvoorwaarde `IC=`. Een transformator met koperweerstand, spreiding en wikkelcapaciteit maak je
met gewone R, L en C eromheen.
