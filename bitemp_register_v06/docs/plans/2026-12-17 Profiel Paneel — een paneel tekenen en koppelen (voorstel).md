# Profiel Paneel — een paneel tekenen en koppelen (voorstel)

**Status:** akkoord van Mark op 17-12-2026 (§9); sessie SIMSCH. Stap 1 en 2 zijn gebouwd, zie §10.
**Hoort bij:** [Speel en verander patch](<2026-12-16 Speel en verander patch — paneel, rack en patch als grens (notitie).md>),
stap 3. Stap 1 (het paneel van de stem) en stap 2 (patches) staan er al, met het paneel vast in de code.

## 1. Wat het oplevert

Je tekent een paneel in Omnium, koppelt het aan een schema, en speelt erop in de simulatie. Nu heeft alleen de
stem een paneel, omdat het in `panelen.js` staat. Met het profiel krijgt ook de fuzz er een, zonder code.

Het paneel blijft de grens: het weet niet wat erachter zit. Daardoor kan later een WASM-module of een echt apparaat
achter hetzelfde paneel, en blijven patches werken.

## 2. De begrippen

| Begrip | Wat het is | Voorbeeld |
|---|---|---|
| **Module** | het apparaat of de kaart waar het paneel op zit; bevat controls, poorten en vakken | Stem |
| **Control** | iets dat je bedient of afleest | Cutoff |
| **Poort** | een aansluiting, met een richting en een soort signaal | GATE, in |
| **Vak** | een kader met een kop, om controls te groeperen | Envelop |
| **Front** | een diagram met een keuze uit de controls, in een eigen indeling | Spelen, Alles |
| **Realisatie** | wat er achter het paneel zit, en welke control aan welk onderdeel hangt | het schema van de stem |

**Controls**, acht soorten in twee groepen:

- **bedienen:** draaiknop, schuif, tuimelschakelaar, keuzeschakelaar, drukknop;
- **tonen:** led, display, meter.

Dat zijn de soorten die MusicBrain in zijn modules gebruikt, met onze meter erbij. De joystick uit de notitie laat ik
weg: het type bestaat in MusicBrain, maar in zijn vaste modules (`seedModules.ts`) staat er geen.

**Poorten** hebben als signaal audio, cv, gate, trigger of midi. Een cv kan analoog zijn, of digitaal met 12 of 16 bit.

**Eigenschappen van een control:** naam, sleutel, uitleg, bereik met eenheid, verloop, beginstand, maat, en
*afstellen* (hoort bij het instrument, niet bij een patch). De **sleutel** is de vaste naam in een patch (`attack`).
Hernoem je Attack, dan blijft de sleutel gelijk en doen oude patches het nog.

## 3. Drie keuzes

### Een front is een diagram

Een front is een keuze uit de controls met een eigen indeling. Dat is precies wat een diagram in Omnium is: hetzelfde
element kan op meer diagrammen staan, steeds op een andere plek. Er is dus geen apart begrip nodig. Op elk front staat
de module als rand, in millimeters (1 mm is 4 beeldpunten); de controls liggen erin.

### De koppeling staat in de realisatie, niet op de control

Je zou op elke control een veld "hangt aan P7" kunnen zetten. Dat is eenvoudiger, maar dan kent het paneel zijn
schema, en past er maar één ding achter. Daarom een eigen element **Realisatie**, met één regel per control of poort:

| Control of poort | Onderdeel | Omgekeerd | Gemeten waarden |
|---|---|---|---|
| Attack | P1 | nee | 2,3 ms … 1,08 s |
| Cutoff | P7 | ja | 79,5 Hz … 14,9 kHz |
| Naar filter | S1 | | |
| UIT | UIT | | |

*Omgekeerd* en de gemeten waarden horen hier ook. Ze zeggen iets over dít schema, en zijn anders zodra er iets anders
achter het paneel zit. Een module kan meer realisaties hebben; in de simulatie kies je er één.

Een regel wijst naar een onderdeel in een andere taal en is daarmee vanzelf een **kruisverband**. Dat kan de motor al
(`element-verwijzing` met een `koppelsoort`, ook op een regel; het profiel voor besluiten gebruikt het).

### Eén tekening

Het canvas, documenten en de simulatie tekenen een front met dezelfde tekenaar. In de simulatie ligt daar een laag met
draaibare knoppen overheen, zoals nu al bij een schema. Zo lopen het getekende en het bespeelbare paneel niet uit elkaar.
De huidige `FrontPaneel.jsx` vervalt dan.

## 4. De niveaus

| Niveau | Hier |
|---|---|
| **M2** | het profiel: soorten control, poort en signaal |
| **M1** | een module met fronts en realisaties; later ook een rack |
| **M0** | een patch: de standen, en later de kabels. Die staat niet in het model maar in een patchbestand, en later in het register |

In de vorm van een profiel is het een descriptor met een adapter. Ik heb het typecontract nagelopen en voorzie **geen
uitbreiding van M3**: een module als container, een control op meer diagrammen, regels met een verwijzing en handelingen
op een element bestaan al.

## 5. Wat je ermee doet

1. **Paneel maken uit een schema.** Een handeling zet van elke potmeter, schakelaar, led en aansluiting een voorstel
   klaar: een module met een front, en een realisatie die al gekoppeld is. De naam komt uit de *functie* van het
   onderdeel (attack), anders uit het nummer (P1). Daarna schuif je alles op zijn plek.
2. **Koppelen of omhangen** in de tabel van de realisatie, met een keuzelijst van onderdelen die passen.
3. **Meten.** Een handeling bepaalt met de live motor de richting van elke knop. Waarden in ms en Hz meet hij waar dat
   vanzelf kan (een oscillator of LFO); bij andere, zoals een afsnijfrequentie, kies je wat er gemeten moet worden.
4. **Spelen.** Kies je in de simulatie een schema waar een realisatie naar wijst, dan verschijnt het paneel.

**Controles:** een control of poort zonder onderdeel; een draaiknop aan een schakelaar; twee keer dezelfde sleutel; gemeten
waarden die niet meer bij het schema passen. Dat zijn waarschuwingen; tekenen kan altijd.

## 6. MusicBrain

MusicBrain kan een paneel los exporteren (`mmb-panel.v1`: het moduletype met zijn poorten, controls en plaatsen in
millimeters). Een lezer maakt daar een module met één front van, en een schrijver doet het omgekeerd. Versiering en
textuur nemen we niet over; de lezer meldt wat hij weglaat. De sleutel van een control is het `id` in MusicBrain, dus
patches passen aan beide kanten.

## 7. Wat er met de stem en je patches gebeurt

Het paneel van de stem wordt het eerste model in het profiel, met dezelfde sleutels. Patches die je al bewaard hebt,
blijven dus werken. Het vaste paneel in de code blijft als reserve voor een project zonder paneel, zodat er op app niets
wegvalt. Daarna volgt de fuzz (P1 = fuzz, P2 = volume) als bewijs dat het ook zonder code kan.

## 8. Stappen

1. **Het profiel**: types, vormen, fronts tekenen, controles, en de stem als voorbeeld.
2. **De simulatie leest het model**: realisatie zoeken, spelen op het getekende front, ook als het paneel in een
   gebruikt project staat.
3. **Paneel maken uit een schema**, met de fuzz als proef.
4. **Meten**: de richting, en de waarden waar dat vanzelf kan.
5. **Lezer en schrijver voor MusicBrain.**

Na stap 2 kun je de stem op een eigen front spelen, na stap 3 elk schema.

**Niet in dit voorstel:** een rack met meer modules, en kabels. Dat is stap 4 van de notitie. De module met haar poorten
is er dan al; erbij komen een plaats in een rack, en kabels in de patch.

## 9. Besloten door Mark (17-12)

Mark is het met alle drie de voorstellen eens:

1. **De koppeling staat in een aparte Realisatie** (§3), en niet op de control.
2. **Het paneel van de stem komt op app in het project Schematics**, naast het schema.
3. **Een rack en kabels komen later**, na stap 5.

## 10. Stap 1 en 2 (SIMSCH, 17-12)

Branch `feat/profiel-paneel`. Het profiel staat in `web/vite/src/diagramprofielen/paneel/` (zie de README daar) en is
aangemeld in de Studio, de render-service en de MCP. M3 en de motor zijn niet veranderd.

- **De stem gaat zonder verlies heen en terug** tussen code en model: fronts, plaatsen, omkering, gemeten waarden en
  sleutels. `docs/schematics/bouw.mjs` zet haar paneel in het project Schematics, in de map van de stem.
- **De simulatie leest het model.** `paneelBron.js` zoekt een realisatie die naar het schema wijst; anders geldt het
  vaste paneel. Ook dat loopt door dezelfde tekenaar, dus er is één weg. Passen er meer panelen, dan kies je er een.
- **De fuzz met een eigen paneel** speelt in een browsertest, met een knop en een schuif. Het paneel maken uit een schema
  is stap 3.

Anders dan in §5 en §8 stond:

- Een paneel uit een **gebruikt project** kan nog niet: de simulatie kiest alleen schema's uit het eigen project.
- `FrontPaneel.jsx` is gebleven, maar tekent zelf geen paneel meer: het legt de bespeelbare knoppen over de tekening.
- De melding bij een **draaiknop aan een schakelaar** is er nog niet. Een profiel ziet de elementen van een andere taal niet;
  in de simulatie staat zo'n knop bleek.

## 11. Stap 3 (SIMSCH, 18-12)

Branch `feat/paneel-uit-schema`. In de simulatie staat bij een schema zonder paneel in het model de knop **Maak een
paneel**. Hij maakt een module met één front en een realisatie die al gekoppeld is, in de map van het schema; daarna
speel je er meteen op. De regels staan in de README van het profiel. De fuzz is de proef, in een unittest en een
browsertest.

Anders dan in §5 stond:

- De handeling staat **in de simulatie**, niet in het menu van een schema in Modelleren. Daar kies je al een schema, en
  het resultaat is er meteen te bespelen. Een handeling in het menu van Schakeling kan erbij; die taal is van
  M2-ELECTRONICA.
- Bij **de stem** maakt de knop geen nieuw voorstel maar zet hij het vaste paneel in het model, zodat fronts en gemeten
  waarden blijven.
- Een **voedingsstekker** wordt ook een poort; het schema zegt niet wat een stekker doet. Die haal je zelf weg.

Volgende: stap 4, meten.
