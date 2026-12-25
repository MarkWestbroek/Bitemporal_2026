# Gitaar als fysiek model — taal en voorbeeldmodel (voorstel)

*25-12-2026, SIMSCH, op vraag van Mark. Een voorstel om de taal aan een voorbeeld te beoordelen; er is
niets gebouwd. De getallen in §3 zijn uitgerekend met de formules in §4, niet gemeten.*

## 1. Waarom

Mark (25-12): de gitaar die de use case bespeelt moet een eigen model krijgen. Je modelleert dingen
(snaar, hals, brug, kam), die gemaakt zijn van spul (staal, hout, been), en die afmetingen hebben. Het
model moet zoveel weergeven dat de berekening ermee uit de voeten kan. Een eigen taal is duidelijker
dan een sprong naar een synthesizermodule, en ze is specifiek genoeg om dat waard te zijn; SysML of UML
kan het ook uitdrukken, maar toont en controleert de afgeleide waarden niet.

Het model is het logisch model van het systeem *Gitaar (simulatie)* uit het use case-model in het
project MusicBrain (map *40 Gitaar (simulatie)*).

## 2. De taal

Vier soorten elementen en vier relaties. Wat de speler doet (aanslag, hardheid van het plectrum,
dempen met de hand) hoort niet in het model van de gitaar: dat is de handeling van de actor in de
use case.

| Element | Wat het is | Eigenschappen |
|---|---|---|
| **Ding** | een onderdeel van het instrument: snaar, hals, body | afmetingen (zie hieronder), en *rekent mee als* |
| **Materiaal** | waar een ding van gemaakt is | dichtheid, stijfheid (elasticiteitsmodulus), magnetisch ja/nee |
| **Steunpunt** | de plek waar een snaar een ding raakt: topkam, brug, fret | positie langs de snaar, hoogte, verlies |
| **Opnemer** | het element dat de snaar aftast | afstand tot de brug, soort; verwijst naar het onderdeel in de schakeling |

| Relatie | Van → naar |
|---|---|
| *is gemaakt van* | ding → materiaal; steunpunt → materiaal |
| *rust op* | snaar → steunpunt |
| *zit op* | steunpunt → ding (hals, body); opnemer → ding |
| *tast af* | opnemer → snaar |

**Eén soort ding.** Een hals is natuurkundig ook een trillend ding, alleen zwaar en stijf. Het
verschil dat telt is of de berekening zijn beweging uitrekent, en dat is een keuze van de modelleur.
Daarom de eigenschap *rekent mee als*:

- **trilling**: de beweging wordt uitgerekend (de snaar);
- **afsluiting**: het ding telt alleen als verlies op de plek waar de snaar erop rust (hals en body
  van een elektrische gitaar);
- **star**: het doet niet mee.

Bij een akoestische gitaar wordt de klankkast *trilling*, zonder dat de taal verandert.

**Een snaar** is een ding met: diameter, kaal of omwonden (met de diameter van de kern), en de
stemming (een toon) óf de spanning; de een volgt uit de ander. De mensuur is geen eigenschap van de
snaar maar de afstand tussen de steunpunten waar hij op rust.

**Verlies is gemeten, niet berekend.** MODULES (25-12): de demping van een snaar is niet betrouwbaar
uit materiaaleigenschappen te berekenen; de verliezen van brug, kam en vinger zijn gemeten
grootheden. Een steunpunt en een snaar krijgen daarom een uitsterftijd (T60, in seconden) per
frequentieband, die je invult uit een meting of uit een standaardwaarde bij de materiaalnaam.

## 3. Het voorbeeldmodel: een elektrische gitaar met twee elementen

Dezelfde gitaar als de schakeling *Gitaar (bedrading)* (Schakeling 1.58.0): twee enkelspoels
elementen, één volume, één toon.

### Materialen

| Materiaal | Dichtheid | Stijfheid | Magnetisch |
|---|---|---|---|
| Snaarstaal | 7850 kg/m³ | 200 GPa | ja |
| Nikkelstaal (omwikkeling) | (via massa per meter van de snaar) | n.v.t. | ja |
| Esdoorn (hals) | 700 kg/m³ | 12 GPa | nee |
| Els (body) | 450 kg/m³ | 9 GPa | nee |
| Been (topkam) | n.v.t. | n.v.t. | nee |
| Staal (brugzadel, fret) | n.v.t. | n.v.t. | n.v.t. |

De waarden van hout zijn gangbare handboekwaarden; ze doen in dit model nog niet mee, omdat hals en
body als *afsluiting* rekenen.

### Dingen

| Ding | Rekent mee als | Gemaakt van | Afmetingen |
|---|---|---|---|
| Snaar 1 t/m 6 | trilling | snaarstaal (4 t/m 6 omwonden met nikkelstaal) | zie de tabel hieronder |
| Hals | afsluiting | esdoorn | 22 frets |
| Body | afsluiting | els | n.v.t. |

De snaren (een gangbare set 10–46), met wat het model eruit afleidt:

| Snaar | Stemming | Diameter | Kern | Massa per meter | Spanning | Inharmoniciteit B | 10e boventoon |
|---|---|---|---|---|---|---|---|
| 1 | E4, 329,63 Hz | 0,25 mm | (kaal) | 0,398 g/m | 72,6 N | 1,3 × 10⁻⁵ | +1,1 cent |
| 2 | B3, 246,94 Hz | 0,33 mm | (kaal) | 0,672 g/m | 68,9 N | 4,0 × 10⁻⁵ | +3,4 cent |
| 3 | G3, 196,00 Hz | 0,43 mm | (kaal) | 1,150 g/m | 74,2 N | 1,1 × 10⁻⁴ | +9,2 cent |
| 4 | D3, 146,83 Hz | 0,66 mm | 0,41 mm | 2,263 g/m | 81,9 N | 7,7 × 10⁻⁵ | +6,6 cent |
| 5 | A2, 110,00 Hz | 0,91 mm | 0,46 mm | 4,279 g/m | 87,0 N | 1,2 × 10⁻⁴ | +9,9 cent |
| 6 | E2, 82,41 Hz | 1,17 mm | 0,51 mm | 6,825 g/m | 77,8 N | 2,0 × 10⁻⁴ | +16,8 cent |

Ingevuld zijn stemming, diameter en kern; voor de omwonden snaren ook de massa per meter (uit de
opgave van een snarenfabrikant, hier uit het hoofd genomen en niet nagezocht) en de kerndiameter (een
aanname). De rest is afgeleid. De spanningen, 7,0 tot 8,9 kg per snaar, zijn wat zo'n set in
werkelijkheid heeft; dat is de enige controle op deze tabel.

### Steunpunten

| Steunpunt | Zit op | Gemaakt van | Positie | Verlies |
|---|---|---|---|---|
| Topkam | hals | been | 0 mm | in te vullen (gemeten T60) |
| Brugzadel (per snaar) | body | staal | 648 mm (de mensuur) | in te vullen |
| Fret 1 t/m 22 | hals | staal | afgeleid uit de mensuur | n.v.t. zolang de snaar er niet op rust |

De frets volgen uit de mensuur; een paar ter controle:

| Fret | Afstand tot de topkam | Trillende lengte |
|---|---|---|
| 1 | 36,4 mm | 611,6 mm |
| 5 | 162,5 mm | 485,5 mm |
| 7 | 215,5 mm | 432,5 mm |
| 12 | 324,0 mm | 324,0 mm |
| 22 | 466,2 mm | 181,8 mm |

Een snaar *rust op* de topkam en zijn brugzadel. Drukt de gitarist hem af, dan rust hij op die fret
in plaats van op de topkam: dat is toestand van het spelen, niet van het model. De hoogte van de
snaar boven de frets (de actie) is een eigenschap van de steunpunten en bepaalt of hij ratelt.

### Opnemers

| Opnemer | Zit op | Afstand tot de brug | Soort | In de schakeling |
|---|---|---|---|---|
| Halselement | body | 162 mm | enkelspoels | EL1 in *Gitaar (bedrading)* |
| Brugelement | body | 41 mm | enkelspoels | EL2 in *Gitaar (bedrading)* |

Beide tasten alle zes de snaren af. De afstanden zijn bij benadering die van een gangbare gitaar,
niet opgemeten. Wat de plek doet: een boventoon die boven het element een knoop heeft, ziet het
element niet. Het halselement staat op een kwart van de open snaar en mist dus elke vierde boventoon;
het brugelement mist pas rond de zestiende. Dat is het verschil in klank tussen hals en brug, en het
verandert met elke fret, omdat de snaar korter wordt en het element blijft zitten.

## 4. Wat het model afleidt, en waarmee

| Afgeleid | Formule | Uit |
|---|---|---|
| massa per meter μ (kale snaar) | ρ · π d² / 4 | materiaal, diameter |
| spanning T | 4 L² f² μ | mensuur, stemming, μ |
| toonhoogte bij fret n | f · 2^(n/12) | stemming, fret |
| plek van fret n | L · (1 − 2^(−n/12)) | mensuur |
| inharmoniciteit B | π³ E d⁴ / (64 T L²) | materiaal, kerndiameter, T, L |
| boventoon n | n · f · √(1 + B n²) | f, B |
| boventonen die een opnemer mist | veelvouden van L / x | trillende lengte, afstand tot de brug |

Niet afgeleid maar ingevuld: de verliezen (T60 per frequentieband).

## 5. Wat de taal kan controleren

- De spanning van een snaar ligt buiten wat het materiaal houdt, of onder wat nog zuiver klinkt.
- Een snaar rust niet op precies twee steunpunten.
- Een opnemer tast een snaar af die niet magnetisch is (nylon).
- Een opnemer zit voorbij de brug of de laatste fret.
- De stemming en de spanning zijn allebei ingevuld en spreken elkaar tegen.

## 6. Hoe het aansluit

- **Use case-model** (MusicBrain, map *40 Gitaar (simulatie)*): het systeemkader *Gitaar (simulatie)*
  krijgt dit model als logisch model. De collaboratie *Gitaarsimulatie (cross-taal)* realiseert de
  use case *Speel noot* met dit model en de schakeling samen.
- **Schakeling**: een opnemer verwijst naar een `gitaarelement` in *Gitaar (bedrading)*. De spanning
  die de snaar in de spoel opwekt komt daar binnen op SNAAR. In die schakeling krijgen beide elementen
  nu hetzelfde signaal; met dit model krijgt elk element zijn eigen aftakking.
- **Logisch model van MusicBrain**: de snaarkern is een module met een realisatie in code; dit model
  is zijn invoer. MODULES (25-12): geen bestaande module kan de use case spelen (fret wisselen terwijl
  de snaar klinkt, dempen op een plek, ratelen, een opneemplek los van de aanslagplek); het vraagt
  een nieuwe snaarkern die fysieke grootheden als invoer neemt. Om van af te kijken: de e-piano
  (`tp_mmb_epiano`: wat trilt en wat het element ziet apart) en de scanned string (`tp_mmb_scanned`:
  massa's en veren).

## 7. Open vragen

1. Heet de taal naar het instrument (bijvoorbeeld *Instrument*) of naar de methode (*Fysiek model*)?
   Met alleen ding, materiaal, steunpunt en opnemer is ze breder dan een gitaar: een bas, een piano
   of een viool passen erin; een fluit of een trommel niet zonder een trillend ding van een andere
   vorm (luchtkolom, vel).
2. Zijn de zes snaren zes dingen, of één ding *snaar* met zes exemplaren? Het voorbeeld gaat uit van
   zes dingen, omdat ze verschillen in diameter en stemming.
3. De frets: 22 steunpunten in het model, of één eigenschap *aantal frets* op de hals waaruit ze
   volgen? Het voorbeeld leidt ze af.
4. Hoort de bedrading (de schakeling) bij dit model of ernaast? Het voorbeeld legt alleen een verband
   vanuit de opnemer.
5. Voor later, niet in dit voorstel: twee trilrichtingen van de snaar, het meetrillen van de andere
   snaren via de brug, het schuifgeluid over de wikkeling, en hals en body als *trilling*.
