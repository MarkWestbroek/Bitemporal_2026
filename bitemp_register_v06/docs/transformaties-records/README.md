# Transformaties als records

Stand: 25-11-2026, TRANSFORMATIES. Gemaakt op verzoek van Mark voor de omgevingswizard van de
inrichtingstool (INRICHTEN_VIZ) en de AI-assistent voor transformaties (AI-INRICHTEN).

Deze map levert twee dingen:

1. **De bestaande inrichtingstransformaties als records**, in de vorm van de entiteiten
   `Transformatie` en `Transformatieversie` van het inrichtingsmodel (voorstel FUNDAMENT, 25-11).
2. **Wat een assistent nodig heeft** om een transformatie voor te stellen: de regeltaal, de lijst
   schrijvers en per transformatie een voorbeeld van bron en resultaat.

Niets hiervan is geregistreerd. Registreren in het inrichtingsregister doet FUNDAMENT.

## 1. De records

`transformaties.json` wordt gemaakt door `scripts/transformaties-als-records.mjs`. Wijzig het niet
met de hand. Opnieuw maken, vanuit `web/vite`:

```
node --import ./test/register-aliases.mjs ../../scripts/transformaties-als-records.mjs [bronmap]
```

`bronmap` is de map `web/vite/src` waaruit de regelsets komen. De stand in deze map is gemaakt
uit de branch `feat/bpmn-naar-zac`, omdat de proef voor ZAC alleen daar staat. Zonder die branch
maakt het script zes records in plaats van zeven.

| Identifier | Versie | Vorm | Status | Component | Artefactsoorten |
|---|---|---|---|---|---|
| `canoniek-naar-objecttype` | 0.4.0 | regels (14) | actief | openobject | objecttype |
| `canoniek-naar-formulier` | 0.2.0 | regels (4) | actief | openforms | formulier |
| `canoniek-naar-zaaktype` | 0.1.0 | instellingen | actief | openzaak | zaaktype |
| `canoniek-naar-gzac-dossier` | 0.7.0 | instellingen | actief | gzac | tien dossiersoorten |
| `bpmn-naar-gzac` | 0.8.1 | instellingen | actief | gzac | bpmn, proceskoppeling |
| `dmn-beslistabel` | 0.1.0 | code | actief | gzac | dmn |
| `bpmn-naar-zac` | 0.1.0 | instellingen | proef | zac | bpmn |

De identifier en het versienummer zijn gelijk aan `regelsetId` en `regelsetVersie` in
`ArtefactHerkomst`. Bestaande artefacten zijn daarmee aan een record te koppelen.

### Wat in de records zeker is en wat niet

- **Uit de code:** identifier, versienummer, naam, vorm, het pad van de regelset, de schrijvers
  met hun versie, en de `codeHash`.
- **Uit het dienstmodel van cg-test:** de component per artefactsoort (`doelcomponent` in
  `gpk-edienst.json`). Er is geen andere bron die dit zegt.
- **Indeling van TRANSFORMATIES, niet uit de code:** `bronSoorten`. De enum `ModelelementSoort`
  heeft geen waarde voor het dienstmodel, terwijl de zaaktype- en dossiertransformatie daar
  vooral uit lezen. Dat staat in de omschrijving van die records.
- **Leeg gelaten:** `verwijzing` (het GitAdres van de repo), `revisie` (de commit of tag) en
  `versieRange`. Die vult wie registreert. Voor geen enkele transformatie is een versiebereik
  van de component vastgelegd.
- **Aanname:** de componentnaam `zac` bij `bpmn-naar-zac`. Die proef staat niet op main, is niet
  in de Studio te kiezen en is niet op ZAC beproefd.

De `codeHash` is de sha-256 van de regelset als JSON in JCS-vorm (RFC 8785). De schrijver zit er
niet in. Een wijziging in de schrijver verandert de uitkomst dus zonder de hash te veranderen;
daarvoor staan `schrijverId` en `schrijverVersie` in het record. `dmn-beslistabel` heeft geen
hash, omdat er geen regelset als data is.

## 2. Twee vormen van regelset, en code

Een transformatie is altijd: **regelset (data) plus schrijver (code)**. Geen enkele bestaande
inrichtingstransformatie is alleen data.

| Vorm | Wat de regelset is | Welke |
|---|---|---|
| **regels** | Een geordende lijst regels in de regeltaal (§3). Een toepasser voert ze uit; een schrijver maakt van het plan het doelformaat. | objecttype, formulier |
| **instellingen** | Een stand van de parameters van één schrijver. Een JSON Schema beschrijft welke parameters er zijn. | zaaktype, GZAC-dossier, bpmn-naar-gzac, bpmn-naar-zac |
| **code** | Alleen een id en een versie. Al het werk zit in de schrijver. | dmn-beslistabel |

Ook bij de vorm *regels* doet de schrijver veel. Bij het formulier bijvoorbeeld bepalen vier
regels alleen welke bronstukken een stap, een veldgroep of een veld worden; de opbouw van de
Open Formulieren-export zit in `formulierArtefact.js` en `openformsSchrijver.js`.

### Wat een assistent dus kan voorstellen

- **Kan:** regels toevoegen of wijzigen in een regelset van de vorm *regels*, en instellingen
  wijzigen binnen het schema van een bestaande schrijver. Beide zijn te controleren zonder iets
  uit te rollen (§5).
- **Kan niet:** een transformatie voorstellen die iets vraagt wat geen schrijver kan. Voorbeeld
  van 24-11: voor ZAC moest de BPMN-schrijver zelf worden uitgebreid, omdat ZAC een actie als
  delegate met velden in de XML wil. Dat is werk in code, niet in de regelset.

## 3. De regeltaal (vorm *regels*)

De volledige beschrijving staat in [`../TRANSFORMATIES.md`](../TRANSFORMATIES.md) §3; de
toepasser is `web/vite/src/transformatie/regels.js`. In het kort:

Een bron is een **graaf**: knopen, groepen (containers) en verbindingen, elk met eigenschappen.
Een regelset is een geordende lijst regels. Per bronstuk wint de **eerste** regel die past. Past
er geen, dan komt er een waarschuwing en wordt het stuk niet overgenomen; de toepasser raadt
nooit.

```js
{ naam: "Wolk met een label → notitie",
  bij: "knoop",
  als: { vorm: "wolk", tekst: { leeg: false } },
  maak: { type: "notitie", naam: "{tekst|eenregel}", data: { kleur: "geel" } } }
```

Dit voorbeeld is verzonnen en komt in geen enkele regelset voor. Dat is met opzet: een assistent
die een bestaande regelset opnieuw moet voorstellen, krijgt zo geen regel cadeau.

| Sleutel | Betekenis |
|---|---|
| `naam` | Naam van de regel; staat in de trace en in meldingen. |
| `bij` | `knoop`, `groep` of `verbinding`: op welk soort bronstuk de regel past. |
| `als` | Voorwaarden op eigenschappen van het bronstuk. Bij een verbinding ook op de uiteinden: `bron: {…}`, `doel: {…}`. |
| `maak` | Maakt een element of connector: `{ type, naam?, data?, omgekeerd? }`. |
| `zet` | Zet een eigenschap op een uiteinde: `{ op: "bron" \| "doel", data, vervalt? }`. |
| `negeer` | `true`: bewust niets doen. |
| `meld` | `true`: de toepassing verschijnt als melding (voor een regel die een interpretatie is). |

Een regel heeft precies één van `maak`, `zet` of `negeer`.

**Toetsen in `als`:** een waarde (gelijk, hoofdletterongevoelig), een lijst (één van), `true` of
`false`, `{ patroon: "regex" }`, `{ leeg: true | false }`, `{ niet: toets }`.

**Sjablonen in waarden:** `"{tekst}"`, `"{doel.romp}"`, met een filter `"{tekst|eenregel}"`. Een
waarde die uit precies één placeholder zonder filter bestaat, geeft een getal, boolean of object
ongewijzigd door.

**Volgorde:** eerst knopen en groepen, dan verbindingen. Een verbindingsregel kan daardoor
toetsen op het doeltype dat de knoopregels net gaven (`bron: { type: "actor" }`).

**Gereserveerde namen** die de toepasser zelf zet (`soort`, `type`, `klasse`, `romp`, `inGroep`,
en bij een verbinding `bron` en `doel`): zie de tabel in `TRANSFORMATIES.md` §3.

Welke eigenschappen een bronstuk heeft (`aard`, `meervoudig`, `geselecteerd`, …) bepaalt de
**lezer** van die bron, niet de regeltaal. Voor het objecttype is dat `transformatie/v3Graaf.js`,
voor het formulier `transformatie/formulierGraaf.js`; de regelsets zelf zijn het beste voorbeeld
van wat er te toetsen is.

## 4. De schrijvers

| Schrijver | Versie | Maakt | Code | Instellingen beschreven in |
|---|---|---|---|---|
| `json-schema-schrijver` | 0.1.0 | objecttype (JSON Schema 2020-12) | `canoniek-uml/objecttypeArtefact.js`, `transformatie/jsonSchemaSchrijver.js` | geen: vorm *regels* |
| `openforms-schrijver` | 0.2.0 | formulier (Open Formulieren-export) | `canoniek-uml/formulierArtefact.js`, `transformatie/openformsSchrijver.js` | geen: vorm *regels* |
| `catalogi-schrijver` | 0.1.0 | zaaktype (Catalogi API) | `canoniek-uml/zaaktypeArtefact.js` | `canoniek-uml/inrichtingSchemas.js` (`ZAAKTYPE_SCHRIJVER_SCHEMA`) |
| `gzac-dossier-schrijver` | 0.1.0 | de dossierbundel van GZAC | `canoniek-uml/dossierArtefact.js` | `canoniek-uml/inrichtingSchemas.js` (`DOSSIER_SCHRIJVER_SCHEMA`) |
| `bpmn-xml-schrijver` | 0.1.0 | uitvoerbare BPMN | `transformatie/bpmnXmlSchrijver.js`, `bpmn/bpmnArtefact.js` | `bpmn/bpmnSchrijverSchema.js` |
| `gzac-process-link-schrijver` | 0.1.0 | proceskoppeling van GZAC | `bpmn/procesLinkArtefact.js` | `bpmn/bpmnSchrijverSchema.js` (deel `proceskoppeling`) |
| `dmn-xml-schrijver` | 0.1.0 | beslistabel (DMN-XML) | `transformatie/dmnXmlSchrijver.js`, `dmn-drd/dmnArtefact.js` | geen: vorm *code* |

Paden zijn relatief aan `web/vite/src/` (en `diagramprofielen/` voor `canoniek-uml`, `bpmn` en
`dmn-drd`). Een schema gebruikt naast JSON Schema de sleutels `x-titel`, `x-omschrijving`,
`x-groep` en `x-placeholders`; zie `vormen/schemaPaneel.js`.

De versie van een schrijver wordt met de hand opgehoogd. Niet elke wijziging in een schrijver
heeft een nieuwe versie gekregen.

### 4.1 Wat elke schrijver doet

"Het dienstmodel" is hier het bestand dat per dienst zegt welke artefacten er zijn en met welke
keuzes (in de code heet het nog `edienst`).

**`json-schema-schrijver` (objecttype).** Leest het canonieke model en de keuze in het
dienstmodel: welke entiteit de bron is en welke velden geselecteerd zijn. De lezer maakt er een
graaf van; de regels zeggen welk stuk van de graaf een object, een array of een property wordt.
De schrijver bouwt het JSON Schema uit het plan, zet `required` gesorteerd neer en laat lege
waarden weg. De envelop voor een verzoek (GZAC) zit in de aansluiting, niet in de regels.

**`openforms-schrijver` (formulier).** Leest het canonieke model, de keuze in het dienstmodel
(stappen, velden per stap, labels, inloggen) en het objecttype-artefact van dezelfde dienst. De
regels kiezen alleen per veld het soort component. De schrijver maakt de volledige export van
Open Formulieren: de zes bestanden, de uuid's, de stappen en de registratie naar Open Object met
de mapping per veld.

**`catalogi-schrijver` (zaaktype).** Leest vrijwel alles uit het dienstmodel: zaaktype,
statustypen, roltypen, resultaattypen, catalogus en informatieobjecttypen staan daar letterlijk.
Uit het register komt het aanvraagtype (identificatie en onderwerp van het zaaktype); de naam
van de dienst wordt de omschrijving. De schrijver doet zelf de afleidingen, de volgnummers uit
de volgorde, en de toetsen (bijlagen, initiator, selectielijst). De instellingen sturen alleen
welke afleidingen gelden en wanneer (`afleidingen`, `volgnummers`). **Identificatie en onderwerp
uit het aanvraagtype, omschrijving uit de dienst en volgnummers uit de volgorde doet deze
schrijver dus al.**

**`gzac-dossier-schrijver` (dossierbundel).** Leest het objecttype-artefact (het schema van de
dossierinhoud en de trace naar het model), het dienstmodel (behandelvelden, panelen, labels) en
voor statussen en processen de BPMN-modellen. Maakt één artefact per bestand van de bundel: tien
soorten. De instellingen sturen de vaste delen en de namen per soort.

**`bpmn-xml-schrijver` (uitvoerbare BPMN).** Leest één procesdiagram uit een BPMN-model in
Omnium; het dienstmodel kiest het diagram en de engine. De schrijver maakt de BPMN 2.0-XML met
de tekening. De instellingen zijn de engine: namespaces, attributen per taaksoort, berichten,
wachtpunten, en hoe een actie of formulier op een taak landt. Wat een stand niet omzet, meldt de
schrijver per element.

**`gzac-process-link-schrijver` (proceskoppeling).** Leest dezelfde taken van hetzelfde
diagram, plus het zaaktype in het dienstmodel voor de rol of status waar een actie op wijst.
Maakt per gebruikerstaak met een formulier een formulierkoppeling en per servicetaak met een
actie een plugin-koppeling. De instellingen (deel `proceskoppeling` van de BPMN-stand) zeggen
welke plugin-actie bij welke actie hoort.

**`dmn-xml-schrijver` (beslistabel).** Leest een beslistabel uit een DMN-model in Omnium en de
trace van het objecttype, om per kolom te weten waar de waarde in de dossierinhoud staat. Maakt
DMN 1.3-XML, met de beslissingen waar de tabel van afhangt in hetzelfde bestand. Er zijn geen
regels of instellingen.

### 4.2 De woordenschat van het plan (vorm *regels*)

Een regel maakt een element met `maak.type`. Elke schrijver kent een vaste lijst typen; een
ander type wordt niet geschreven en geeft een waarschuwing. Geen van beide schrijvers leest
connectoren, en de lezers geven geen verbindingen: **`zet` en regels met `bij: "verbinding"`
doen bij deze twee transformaties niets.**

Een element komt in het element van zijn groep. Is de regel van die groep `negeer`, dan komen de
kinderen in het eerstvolgende omvattende element dat wel gemaakt is. Dat doet de toepasser.

**`json-schema-schrijver`**

| `maak.type` | Wordt in het schema | `naam` | `data` |
|---|---|---|---|
| `schema` | het wortelobject; precies één | `title` | sleutelwoorden van JSON Schema op de wortel, bijvoorbeeld `$schema`, `additionalProperties` |
| `object` | een property van het type object | de naam van de property | sleutelwoorden op het object |
| `array` | een property van het type array, met objecten als items | de naam van de property | `description` komt op de array, de rest op `items` |
| `property` | een blad | de naam van de property | sleutelwoorden van JSON Schema: `type`, `description`, `format`, `pattern`, `minLength`, `maxLength`, `enum` |

Twee sleutels in `data` zijn geen JSON Schema en worden niet geschreven:

- `verplicht` (boolean): zet de naam in `required` van de ouder.
- `leegToegestaan` (boolean): bij een niet-verplichte string met eisen is ook `""` geldig.

Een lege waarde (`""`, `null`, lege lijst) wordt weggelaten. Een regel mag dus elk sleutelwoord
noemen, ook als de bron het niet heeft.

**`openforms-schrijver`**

| `maak.type` | Wordt in de export | `naam` | `data` |
|---|---|---|---|
| `formulier` | het formulier; precies één | `name` | `slug`, `inloggen` (lijst van inlogmethoden) |
| `stap` | een stap met zijn formulierdefinitie, in de volgorde van het plan | de naam van de stap | `slug` |
| `component` | een Form.io-component in de stap van zijn groep | de `key`, als `data.key` leeg is; het label komt uit `data.label` | `type`, `key`, `label`, `hulptekst`, `verplicht`, `valideerVerplicht`, `maxLength`, `pattern`, `waarden`, `conditional`, `decimalLimit`, `bestand` |

`data.type` van een component is het Form.io-type. De regelset gebruikt nu: `textfield`,
`textarea`, `email`, `phoneNumber`, `number`, `date`, `datetime`, `checkbox`, `radio`, `select`
en het type dat het dienstmodel zelf noemt (bijvoorbeeld `file`). `waarden` is de lijst keuzes
van `radio` en `select`; `bestand` hoort bij een bestandsveld.

### 4.3 Waarop een regel kan toetsen (per lezer)

Een toets in `als` kijkt naar een eigenschap die **rechtstreeks op het bronstuk** staat:
`als: { aard: "ge", meervoudig: true }`. Een toets op een eigenschap onder `eigenschappen`
bestaat niet; `als: { eigenschappen: { … } }` is ongeldig. In een **sjabloon** kan het wel:
`"{eigenschappen.pattern}"`.

**`v3Graaf` (objecttype).** Alle stukken hebben `id`, `aard`, `tekst` (de naam) en `groep`.

| Soort | `aard` | Te toetsen | Onder `eigenschappen` (voor sjablonen) |
|---|---|---|---|
| groep | `wortel` | | `beschrijving`, `materieel` |
| groep | `ouder` (de entiteit waarvan de bron erft) | | |
| groep | `ge` (gegevenselement) | `geselecteerd`, `meervoudig` | `meervoud`, `beschrijving`, `materieel` |
| groep | `relatie-ingebed` | `geselecteerd`, `meervoudig` | `verplicht`, `beschrijving` |
| groep | `doel` (de entiteit aan het eind van een ingebedde relatie) | `geselecteerd`, `metVelden` | `beschrijving` |
| knoop | `veld` | `geselecteerd`, `inDoel` | `verplicht`, `beschrijving`, `basistype`, `datatype`, `format`, `pattern`, `minLength`, `maxLength`, `enumWaarden`, `veldnaam`, `entiteit`, `referentielijst`, `sleutel`, `refNaar`, `refAls` |

`geselecteerd`, `meervoudig`, `metVelden` en `inDoel` zijn booleans. `geselecteerd` op een groep
betekent: er is in de groep minstens één veld geselecteerd.

**`formulierGraaf` (formulier).**

| Soort | `aard` | Te toetsen | Onder `eigenschappen` (voor sjablonen) |
|---|---|---|---|
| groep | `formulier` | | `slug`, `inloggen` |
| groep | `stap` | | `slug` |
| knoop | `veld` | `vasteVorm`, `refAls`, `heeftEnum`, `basistype`, `datatype`, `format` | `key`, `label`, `hulptekst`, `verplicht`, `valideerVerplicht`, `component`, `bestand`, `waarden`, `conditional`, `pattern`, `minLength`, `maxLength`, `enumWaarden`, `veldnaam`, `entiteit`, `referentielijst`, `sleutel` |

`vasteVorm` is `true` als het dienstmodel het soort component zelf noemt; dat staat dan in
`eigenschappen.component`. `basistype` is `string`, `boolean`, `integer` of `number`.

De tabellen zijn afgeleid uit de twee voorbeeldgrafen in `voorbeelden/` en de code van de
lezers. Een eigenschap die in die voorbeelden niet voorkomt, kan hier ontbreken.

## 5. Een voorstel controleren

| Controle | Functie | Voor |
|---|---|---|
| Is de regelset geldig van vorm? | `valideerRegelset` in `transformatie/regels.js` | regels |
| Wat doet hij op een bron? | `pasRegelsToe(graaf, regelset)`: geeft plan, trace en meldingen | regels |
| Is de stand geldig voor de schrijver? | `valideerSchema` in `vormen/schemaValidatie.js`, en `onbekendePlaceholders` in `vormen/schemaPaneel.js` | instellingen |
| Alles samen, zoals de Studio het doet | `controleer` en `proefdraai` in `transformatie/regelsetCatalogus.js` | beide |

## 6. Voorbeelden

In `voorbeelden/`, gemaakt door hetzelfde script uit de fixtures van de tests. Het bronbestand
is klein gehouden: het is de keuze in het dienstmodel of het proces; het volledige model staat
in de fixture die erbij genoemd is.

| Transformatie | Bron | Resultaat |
|---|---|---|
| `canoniek-naar-objecttype` | `canoniek-naar-objecttype.bron.json` (dienst Aanvraag) | `canoniek-naar-objecttype.resultaat.json` |
| `canoniek-naar-formulier` | `canoniek-naar-formulier.bron.json` (GPK) | `canoniek-naar-formulier.resultaat.json` |
| `bpmn-naar-gzac` | `bpmn.bron.json` (proces Aanvraag oppakken) | `bpmn-naar-gzac.resultaat.bpmn`, met meldingen |
| `bpmn-naar-zac` | hetzelfde proces | `bpmn-naar-zac.resultaat.bpmn`, met meldingen |

Bij de vorm *regels* staat er ook de **brongraaf** bij, zoals de lezer hem maakt
(`canoniek-naar-objecttype.graaf.json`, `canoniek-naar-formulier.graaf.json`): knopen, groepen
en verbindingen met hun eigenschappen. Daarop passen de regels, niet op het V3-model. Wie een
regelset laat voorstellen, geeft dus de graaf als bron mee.

Het paar GZAC en ZAC laat zien wat de vorm *instellingen* doet: dezelfde bron en dezelfde
schrijver, een andere stand, een ander resultaat. De meldingen bij ZAC tonen wat die stand niet
omzet.

Voor zaaktype, dossierbundel en beslistabel is er nog geen voorbeeld in deze map. De tests
(`zaaktypeArtefact.test.js`, `dossierArtefact.test.js`, `dmnArtefact.test.js`) laten zien hoe ze
worden aangeroepen, met de fixtures in `canoniek-uml/fixtures/cg-test/`.
