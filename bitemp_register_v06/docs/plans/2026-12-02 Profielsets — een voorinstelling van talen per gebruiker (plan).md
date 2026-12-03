# Profielsets — een voorinstelling van talen per gebruiker (plan)

**Status:** stap 1 en 2 uitgebracht in studio 0.53.0 (03-12-2026). Stap 3 gebouwd door BACKEND (branch `feat/gebruiker-voorkeuren`, wordt api 0.38.0) en stap 4 gebouwd (branch `feat/profielsets-server`), beide nog niet uitgebracht. Vraag van Mark, 02-12-2026; besluiten van Mark op 02-12 in §7.
**Niveau:** dit gaat over welke **M2-profielen** (modeltalen) de Studio een gebruiker aanbiedt. Het
raakt geen M1-model en geen M3.

## 1. Aanleiding

De Studio kent ruim dertig talen. Een nieuwe gebruiker ziet ze allemaal: in de boom, in *Nieuw
diagram*, in de rechtsklikmenu's. Sommige gebruikers worden daardoor overdonderd.

## 2. Wat we willen

- Een globaal begrip **profielset**: een naam met een lijst talen.
- Per gebruiker staat vast welke sets en losse talen **aan** staan.
- De beheerder kiest dat bij het aanmaken of uitnodigen van het account.
- De gebruiker kan het zelf veranderen.
- Het is een **voorinstelling, geen beperking**. Er hangen geen rechten aan. (Het besluit van
  16-10, profielen alleen-lezen voor de modelleur, is iets anders en staat hier los van.)

## 3. Uitgangspunten

1. **Uitzetten verbergt, het schakelt niets uit.** Een taal die uit staat, blijft geladen. Trace,
   doorklikken, kruisverbanden, simulatie, import en export werken er gewoon mee.
2. **Je raakt nooit iets kwijt.** Heeft het open project inhoud in een taal die uit staat, dan
   blijft die taal in dat project zichtbaar. Uit betekent dus: verborgen zolang hij in dit project
   leeg is.
3. **Het filter zit alleen waar je iets kiest**, niet waar de Studio rekent.
4. **Zonder keuze verandert er niets**: wie niets instelt, ziet alles zoals nu.

## 4. Voorstel voor de sets

Een taal mag in meer dan één set staan. Een taal staat aan als minstens één van zijn sets aan
staat, of als hij los is aangezet.

| Set | Talen |
|---|---|
| **Gegevens** | Canoniek model, MIM, UML, ERD, Object |
| **Processen en regels** | BPMN, DMN DRD, CMMN, Activity, Use case, State machine, Sequence |
| **Koppelvlakken** | OAS, GraphQL, XML Schema, WSDL, SHACL |
| **Toegang** | Toegangsregels, Cedar |
| **Architectuur** | ArchiMate, Requirements, Component & deployment, Business (EP) |
| **Inrichten** | Formulier (diagram), Simulatiemodel, BPMN, DMN DRD |
| **UML uitgebreid** | Communication, Composite structure, SysML |
| **Ontwerper** | Profiel (M3), Weergave, Transformatie, eigen profielen uit de profiel-ontwerper |

Besluit Mark (02-12): deze indeling is akkoord. Voor een nieuw account staan **Gegevens** en
**Processen en regels** aan, tenzij de beheerder anders kiest.

De klassieke editors (dmn-js, bpmn.io) blijven zoals nu alleen voor de beheerder
(`beheerZichtRegels.js`); dat filter komt er vóór.

## 5. Ontwerp

### 5.1 Waar de sets staan

Stap 1: een vaste lijst in de code, `web/vite/src/studio/profielsets.js` (naam, id, talen). Een
eigen profiel uit de profiel-ontwerper valt in de set *Ontwerper*.

Later, als daar vraag naar is: de sets beheerbaar maken door de beheerder. Dat is een eigen
onderdeel met opslag op de server en hoort niet bij dit plan.

### 5.2 De keuze van een gebruiker

Eén waarde: `{ sets: ["gegevens", …], aan: ["oas05"], uit: ["erd05"] }`. `aan` en `uit` zijn de
losse uitzonderingen op de sets. Ontbreekt de waarde, dan staat alles aan (uitgangspunt 4).

De pure regel komt naast de bestaande in `beheerZichtRegels.js`:

```js
// De talen die deze gebruiker te kiezen krijgt.
zichtbareProfielen(profielen, { beheer, keuze, inGebruik })
```

`inGebruik` is de verzameling talen met inhoud in het open project (uitgangspunt 2). De functie
bestaat al en wordt al gebruikt in de boom, de startpagina en *Nieuw diagram*; ze krijgt er twee
argumenten bij.

### 5.3 Waar het filter komt

Wel (plekken waar je kiest):

- de boom, de startpagina en *Nieuw diagram* (lopen al door `zichtbareProfielen`);
- de rechtsklikmenu's op een element en op het canvas ("voeg toe uit …", "maak … van");
- *Transformeer naar…*;
- de talen in de koppelingen-matrix en het kruisverbanden-diagram (`traceerbaar`);
- de kiezer van een verwijzing naar een element (`elementVerwijzing.jsx`);
- de talen die de assistent aangeboden krijgt (`AssistentHost.jsx`).

Niet (plekken waar de Studio rekent): `doorklik.js`, `VerwezenDoorPaneel.jsx`, `fieldRefBinding.js`,
`traceNaarGegeven*.js`, `simulatieRun.js`, `gebruikInProject.js`, import en export, de projectsync.
De MCP-modeltools blijven alle talen zien: die werken namens een beheerder of een script.

### 5.4 Scherm

- **Voor de gebruiker**: in *Instellingen → Profieltypen* (`ProfieltypenInstellingen.jsx`, nu kleur
  en embleem) per set een vinkje, uitklapbaar naar de talen. Bovenaan *Toon alles*.
- **In het menu waar je een taal kiest**: onderaan één regel *Meer talen…* die naar dat scherm
  gaat. Zo vindt iemand een verborgen taal terug.
- **Voor de beheerder**: in *Gebruikers* bij aanmaken, uitnodigen en bewerken dezelfde vinkjes.

### 5.5 Opslag

Stap 1 bewaart de keuze in de browser (localStorage, per gebruikersnaam). Stap 2 bewaart haar bij
het account op de server, zodat de beheerder kan voorinstellen en de keuze meereist naar een ander
apparaat. De server is dan de bron; de browser houdt een kopie voor het geval de server niet
antwoordt.

Voor stap 2 is nodig (werk voor BACKEND):

- een veld bij het account voor Studio-voorkeuren (JSON); **schemawijziging: ja**, rebuild uit het
  Studio-project: nee;
- `GET /api/auth/me` geeft de voorkeuren mee;
- `PUT /api/auth/voorkeuren` voor de gebruiker zelf;
- aanmaken, uitnodigen en bewerken van een gebruiker nemen de voorkeuren aan.

De server controleert de inhoud niet op bestaande talen: het is een voorkeur, en de Studio negeert
wat ze niet kent.

**Gebouwd door BACKEND op 03-12** (uitgebracht als api 0.38.0). Het
veld heet overal `voorkeuren` en is altijd een object. Zetten gaat met `{"voorkeuren": {…}}` op
`PUT /api/auth/voorkeuren` (zelf) of `PUT /api/gebruikers/:id/voorkeuren` (beheerder); `me`,
`status` en `GET /api/gebruikers` geven het terug; de uitnodiging neemt het mee. Aanmaken gaat
via het register en neemt geen voorkeuren aan: de Studio zet ze direct daarna, zoals het
wachtwoord. Bewerken is dezelfde PUT. Contract en grenzen: `AUTH_DEVELOPER_GUIDE.md` §11
*Studio-voorkeuren per account*.

Op een centrale: een gebruiker `naam@instantie` is daar geen account. Zijn voorkeuren komen van
zijn eigen instantie; de centrale bewaart er niets over.

## 6. Stappen

| Stap | Wat | Wie | Omvang |
|---|---|---|---|
| 1 | `profielsets.js`, de regel in `beheerZichtRegels.js` met tests, het scherm voor de gebruiker, keuze in de browser | OMNIUM-UI | klein |
| 2 | Het filter op de kiesplekken uit §5.3, met *Meer talen…*; e2e | OMNIUM-UI | klein tot middel |
| 3 | Veld en routes voor voorkeuren per account | BACKEND | klein |
| 4 | De Studio leest en schrijft de voorkeuren op de server; vinkjes in *Gebruikers* | OMNIUM-UI | klein |

Na stap 2 is het bruikbaar voor de gebruiker zelf en uit te brengen zonder nieuwe api. Stap 3 en 4
voegen de voorinstelling door de beheerder toe.

## 7. Besluiten van Mark (02-12-2026)

1. De indeling in sets (§4) is akkoord; een nieuw account krijgt *Gegevens* en *Processen en
   regels*.
2. Bestaande accounts houden alles aan.
3. De tour (`Tour.jsx`) toont altijd de standaardtalen, los van de keuze van de gebruiker.

## 8. Gebouwd in stap 1 en 2 (03-12-2026)

- `studio/profielsets.js` (sets, regels, de keuze in de browser) met tests; `beheerZichtRegels.js`
  (`aangebodenProfielen`, `metProfielkeuze`, `profielInGebruik`); hooks in `beheerZicht.js`.
- Scherm: *Studio-instellingen → Talen* (`ProfielsetsInstellingen.jsx`).
- Filter op: de boom, de startpagina, *Nieuw diagram*, *Nieuw element* in de boom, de taalkeuze in
  Koppelingen (matrix en grafisch) en de talen van de assistent. *Meer talen…* staat onderaan
  *Nieuw diagram* en op de startpagina.
- Afwijkingen van §5.3:
  - *Transformeer naar…* bestaat niet als taalkeuze: transformaties kies je per regelset in de
    activiteit Transformaties. Daar is niets gefilterd.
  - De kiezer van een verwijzing (`elementVerwijzing.jsx`) toont al alleen talen met passende
    elementen, dus talen die in gebruik zijn. Daar is niets veranderd.
  - *Meer talen…* staat niet in *Nieuw element*: dat menu wordt per plek samengevoegd.
- Een nieuw account krijgt nog niet vanzelf de standaardsets: dat is de voorinstelling van stap 4.
  Tot dan begint iedereen met alle talen, en geeft *Toon alle talen* uitzetten de standaardsets.
- De demo-profielen (`dyn-…`) en eigen profielen vallen in *Ontwerper*.
- De startpagina groepeert de knoppen al langs een andere indeling (`profielGroepen.js`: UML,
  Gegevensmodellering, Business, …, zoals de mappen in het profielenproject). Die is niet
  veranderd; de sets bepalen alleen wat er staat.
  Besluit Mark (03-12): zo laten, de twee indelingen blijven naast elkaar bestaan.

## 9. Gebouwd in stap 4 (03-12-2026)

Contract van BACKEND (03-12): het veld heet overal `voorkeuren` en is altijd een object.
`GET /api/auth/status` en `/api/auth/me` geven het mee; `PUT /api/auth/voorkeuren` (de gebruiker
zelf) en `PUT /api/gebruikers/:id/voorkeuren` (beheerder) vervangen het geheel;
`GET /api/gebruikers` geeft het per gebruiker; `POST /api/gebruikers/uitnodigingen` neemt het aan.
Aanmaken via `POST /full/gebruikers` neemt het niet aan: de Studio zet het direct daarna.

- `profielsets.js`: `neemServerVoorkeuren`, `voorkeurenMetKeuze`, verzenden bij elke wijziging.
  De server is de bron zodra hij `voorkeuren` kent.
- Overgang: een keuze uit de browser van vóór de server gaat één keer mee naar de server, als daar
  nog niets staat. Daarna wint de server.
- *Gebruikers*: `TalenKeuze.jsx` bij aanmaken, bij uitnodigen en per gebruiker (*Talen…*). De
  beheerder zet sets; losse talen zet de gebruiker zelf, en die blijven staan.
- Alleen met mocks beproefd (e2e `85-studio-profielsets.spec.js`), nog niet tegen de echte api van
  BACKEND.
