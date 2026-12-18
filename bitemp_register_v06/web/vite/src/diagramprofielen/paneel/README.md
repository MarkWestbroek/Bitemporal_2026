# Profiel Paneel (`paneel05`)

Het paneel van een apparaat of module als model: wat een speler ziet en bedient, los van wat erachter zit.
Ontwerp en besluiten: [plan Profiel Paneel](<../../../../../docs/plans/2026-12-17 Profiel Paneel — een paneel tekenen en koppelen (voorstel).md>).

| Begrip | In het model |
|---|---|
| Module | element `module`: de plaat; bevat controls, poorten en vakken |
| Control | `draaiknop`, `schuif`, `tuimelschakelaar`, `keuzeschakelaar`, `drukknop` (bedienen); `led`, `display`, `meter` (tonen) |
| Poort | element `poort`, met richting en signaal (cv, audio, gate, trigger, midi) |
| Vak | element `vak`: een kader met een kop |
| Front | een **diagram** met de module en een keuze uit haar controls |
| Realisatie | element `realisatie` met een regel per control of poort: naar welk onderdeel hij wijst |

## Bestanden

| Bestand | Wat |
|---|---|
| `descriptor.js` | de typen, verbindingen en eigenschappen |
| `vormen.js` | de tekening, in millimeters (`MM` = 4 beeldpunten per mm) |
| `controle.js` | bij welke module iets hoort, de sleutel, en de meldingen in de inspector |
| `omzetten.js` | model → bespeelbaar paneel (`paneelUitModel`) en paneel uit code → model (`modelUitPaneel`) |
| `uitSchema.js` | een voorstel voor een paneel uit een schema (`paneelUitSchema`) |
| `iconen.jsx`, `index.js` | iconen en registratie |

## Goed om te weten

- **De sleutel** van een control is zijn naam in een patch. Zonder eigen sleutel volgt hij uit de naam; hernoemen
  breekt dan oude patches. Zet dus een sleutel voordat je patches bewaart.
- **Een control hoort bij één vak**, ook als hij op meer fronts staat.
- **Omgekeerd en gemeten waarden** staan op de regel in de realisatie, want ze zeggen iets over dát schema.
  `gemetenBij` op de realisatie is de vingerafdruk van het schema waar ze gelden; klopt die niet, dan toont het
  paneel procenten.
- **De simulatie** (`studio/simulatie-weergaven/paneelBron.js`) kiest het paneel waarvan een realisatie naar onderdelen
  van het gekozen schema wijst. Is er geen, dan geldt het vaste paneel van de stem in `panelen.js`.
- **De figuur van een control** zit in een groep `paneel-figuur`. In de simulatie wijkt die voor de bespeelbare knop;
  de naam en de plaat blijven van de tekenaar.

## Een paneel maken uit een schema

In de simulatie staat bij een schema zonder paneel de knop **Maak een paneel** (`maakPaneel` in
`studio/activities/simulatieSchakeling.jsx`). Die zet in het model:

- een module met de naam van het schema, in de map van dat schema;
- een draaiknop per potmeter, een tuimelschakelaar per schakelaar, een led per led en een poort per stekker;
- één front waarop alles in rijen staat, en een realisatie waarin elke regel al naar zijn onderdeel wijst.

De naam komt uit de *functie* van het onderdeel, anders uit zijn nummer. Richting en signaal van een poort zijn
geraden uit de naam van de stekker (UIT, GATE, CV) en dus een voorstel. Er is niets gemeten: de knoppen tonen procenten.
Hoort er een vast paneel uit de code bij (de stem), dan heet de knop **Zet paneel in het model** en wordt dát paneel het
model, met zijn fronts en gemeten waarden. Heeft het schema eenmaal een paneel in het model, dan is de knop weg.

Krijgt een onderdeel later een functie, dan biedt de simulatie **Namen uit het schema** aan (`namenUitSchema` in
`paneelBron.js`): een control die nog het nummer van zijn onderdeel draagt, krijgt die functie als naam. De sleutel
blijft, dus patches blijven werken. Een naam die je zelf gaf, blijft staan.

## Een los venster

In de simulatie kan het paneel in een los venster staan (keuze *Los*; `ZweefVenster.jsx` in
`studio/simulatie-weergaven/`). Het is niet blokkerend. Het klavier kan hetzelfde. Dit is de opstap naar meer panelen
naast elkaar.

## Nog niet

- Een paneel maken vanuit Modelleren (het menu van een schema): de knop staat alleen in de simulatie.

- Een keuzeschakelaar is te tekenen, maar doet in de simulatie niets: Schakeling kent geen onderdeel met meer standen.
- Een paneel of schema uit een gebruikt project: de simulatie kiest alleen schema's uit het eigen project.
- Een melding bij een draaiknop aan een schakelaar. Die staat in de simulatie wel bleek en doet niets.
- Bereik, eenheid en verloop van een control: je kunt ze invullen, maar de simulatie gebruikt ze nog niet.
