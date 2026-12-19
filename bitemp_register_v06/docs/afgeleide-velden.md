# Afgeleide velden (Derived Fields)

Afgeleide velden zijn velden waarvan de waarde niet direct wordt opgeslagen, maar **berekend** wordt uit andere velden — vergelijkbaar met *derived attributes* (`/attribuut`) in UML-klassendiagrammen.

## Inhoudsopgave

- [Concepten](#concepten)
- [Twee niveaus van afleidingen](#twee-niveaus-van-afleidingen)
  - [isWeergaveVeld](#isweergaveveld)
- [V3 metamodel JSON-structuur](#v3-metamodel-json-structuur)
- [Ondersteunde afleidingstalen](#ondersteunde-afleidingstalen)
- [CEL syntax en voorbeelden](#cel-syntax-en-voorbeelden)
  - [CEL switch/case](#cel-switchcase-conditionele-toewijzing)
  - [Enum-velden](#enum-velden)
- [ExpressieEditor breakout-modal](#expressieeditor-breakout-modal)
- [Visuele weergave in de UML-editor](#visuele-weergave-in-de-uml-editor)
- [Opslag In Database En Roundtrip](#opslag-in-database-en-roundtrip)
- [Codestructuur en bestanden](#codestructuur-en-bestanden)
- [Toekomstige doorontwikkeling](#toekomstige-doorontwikkeling)
- [Inhoud-detailpagina: weergavevelden in meervoudige tabellen](#inhoud-detailpagina-weergavevelden-in-meervoudige-tabellen-april-2026)
- [CEL-context voor referentielijst-velden](#cel-context-voor-referentielijst-velden-mei-2026)

---

## Concepten

In een bitemporeel register worden gegevens geregistreerd op twee tijdsassen (formeel en materieel). Sommige waarden worden echter niet direct geregistreerd maar **afgeleid** uit andere geregistreerde waarden. Denk aan:

- Een **weergavenaam** die samengesteld is uit roepnaam, tussenvoegsel en achternaam
- Een **leeftijd** berekend uit de geboortedatum en de huidige datum
- Een **volledig adres** samengesteld uit straat, huisnummer, postcode en plaats

Afgeleide velden worden in het metamodel gedefinieerd met een **afleidingsregel** in een expressietaal, zodat de afleiding formeel beschreven is en machineleesbaar kan worden geëvalueerd.

## Twee niveaus van afleidingen

### 1. Veld-niveau (binnen een gegevenselement of relatie)

Een individueel veld in een GE of relatie kan als *afgeleid* worden gemarkeerd. Het veld verwijst dan alleen naar andere velden **binnen hetzelfde gegevenselement**.

```json
{
  "naam": "volledig_adres",
  "goType": "string",
  "afgeleid": true,
  "afleidingsregelTaal": "cel",
  "afleidingsregel": "straatnaam + ' ' + huisnummer + ', ' + postcode + ' ' + plaats"
}
```

### 2. Representatie-niveau (entiteit, GE-hub of relatie-hub)

Op representatie-niveau kunnen afgeleide velden worden gedefinieerd die verwijzen naar velden **uit onderliggende gegevenselementen en relaties**. Dit is typisch voor samengestelde weergavewaarden.

Afgeleide velden worden ondersteund op:
- **Entiteiten** — verwijzen naar velden in onderliggende GE's/relaties (bijv. `Naam.roepnaam`)
- **GE-hubs** — verwijzen naar velden in de hub's data-child (bijv. `Burgerschap_Data.nationaliteit`)
- **Relatie-hubs** — verwijzen naar velden in de relatie's data-child

```json
{
  "afgeleideVelden": [
    {
      "naam": "weergavenaam",
      "description": "Samengestelde weergavenaam van de persoon",
      "goType": "string",
      "afleidingsregelTaal": "cel",
      "afleidingsregel": "Naam.roepnaam != null ? Naam.roepnaam : Naam.voorletters + (Naam.tussenvoegsel != null ? ' ' + Naam.tussenvoegsel : '') + ' ' + Naam.achternaam",
      "isWeergaveVeld": true
    }
  ]
}
```

De **padvorm** `GegevensElement.veld` (bijv. `Naam.roepnaam`) maakt duidelijk uit welk GE het bronveld komt.

### isWeergaveVeld

Elk afgeleid veld kan een `isWeergaveVeld: true` vlag krijgen. Dit betekent dat het veld op visuele kaarten wordt getoond:

- **Entiteitskaart**: weergavevelden verschijnen onder het entiteitlabel
- **GE-kaarten**: weergavevelden verschijnen onder de korte samenvatting
- **Relatiekaarten**: idem

Meerdere weergavevelden worden gescheiden door ` | `.

Dit is herbruikbaar in zowel de Index- als de Tijdlijnvisualisatie.

## V3 metamodel JSON-structuur

### Veld-niveau property's

| Property              | Type    | Standaard | Beschrijving                                       |
|-----------------------|---------|-----------|---------------------------------------------------|
| `afgeleid`            | boolean | `false`   | Markering dat het veld afgeleid is                |
| `afleidingsregelTaal` | string  | `"cel"`   | De expressietaal van de afleidingsregel           |
| `afleidingsregel`     | string  | `""`      | De expressie waarmee de waarde wordt berekend     |

### Entiteit/GE/Relatie-niveau `afgeleideVelden[]`

| Property              | Type    | Standaard | Beschrijving                                       |
|-----------------------|---------|-----------|---------------------------------------------------|
| `naam`                | string  | verplicht | Naam van het afgeleide veld (snake_case)           |
| `description`         | string  | `""`      | Omschrijving van het afgeleide veld               |
| `goType`              | string  | `"string"`| Go-type van de berekende waarde                   |
| `afleidingsregelTaal` | string  | `"cel"`   | De expressietaal                                   |
| `afleidingsregel`     | string  | verplicht | De expressie                                       |
| `isWeergaveVeld`      | boolean | `false`   | Toon op visuele kaarten (Index/Tijdlijn)          |

### Compleet voorbeeld uit `testdata/metamodel_v3.json`

```json
{
  "typenaam": "NatuurlijkPersoon",
  "isMaterieel": true,
  "kleur": "#bfdbfe",
  "afgeleideVelden": [
    {
      "naam": "weergavenaam",
      "description": "Samengestelde weergavenaam van de persoon, afgeleid uit voornaam/tussenvoegsel/achternaam.",
      "goType": "string",
      "afleidingsregelTaal": "cel",
      "afleidingsregel": "Naam.roepnaam != null ? Naam.roepnaam : Naam.voorletters + (Naam.tussenvoegsel != null ? ' ' + Naam.tussenvoegsel : '') + ' ' + Naam.achternaam",
      "isWeergaveVeld": true
    }
  ],
  "gegevenselementen": [
    {
      "naam": "Naam",
      "velden": [
        { "naam": "voorletters", "goType": "string" },
        { "naam": "roepnaam",    "goType": "*string" },
        { "naam": "tussenvoegsel","goType": "*string" },
        { "naam": "achternaam",  "goType": "string" }
      ]
    }
  ]
}
```

## Ondersteunde afleidingstalen

| Waarde       | Naam                             | Opmerkingen                                  |
|--------------|----------------------------------|----------------------------------------------|
| `cel`        | CEL (Common Expression Language) | **Aanbevolen** — type-safe, Go-native        |
| `expr`       | Expr                             | Lightweight, Go-gebaseerd                    |
| `jsonlogic`  | JsonLogic                        | JSON-serialiseerbaar, platform-onafhankelijk |
| `pseudo`     | Pseudo-code                      | Vrije tekst, niet evalueerbaar               |

CEL is de standaard omdat het:
- een open standaard is van Google (gebruikt in o.a. Kubernetes, Firebase, GCP IAM)
- type-safe is en goed integreert met Go via `github.com/google/cel-go`
- een compacte, leesbare syntax heeft die dicht bij gangbare expressietalen staat

## CEL syntax en voorbeelden

### Basisprincipes

CEL (Common Expression Language) is een niet-Turing-complete expressietaal, ontworpen voor veilige evaluatie van regels. Er zijn geen side effects, loops of assignments mogelijk — alleen expressies die een waarde opleveren.

### Typen en literals

| Type     | Literals                          | Voorbeeld                     |
|----------|-----------------------------------|-------------------------------|
| `string` | `"tekst"`, `'tekst'`             | `"Hallo"`                     |
| `int`    | `42`, `-1`                        | `leeftijd + 1`                |
| `double` | `3.14`                            | `bedrag * 1.21`               |
| `bool`   | `true`, `false`                   | `actief == true`              |
| `null`   | `null`                            | `waarde != null`              |
| `list`   | `[1, 2, 3]`                       | `"NL" in landcodes`          |
| `map`    | `{"key": "value"}`               | `config.maxRetries`           |

### Operatoren

| Operator                    | Betekenis               | Voorbeeld                              |
|-----------------------------|-------------------------|----------------------------------------|
| `-`, `*`, `/`, `-x`         | Rekenen (sinds 18-12-2026) | `prijs * aantal - korting`          |
| `+`                         | Optellen bij **twee getallen** (`1 + 2` is `3`, sinds 19-12-2026); anders tekst samenvoegen | `prijs + toeslag`, `voornaam + " " + achternaam` |
| `==`, `!=`                  | Gelijkheid              | `status == "actief"`                   |
| `<`, `<=`, `>`, `>=`       | Vergelijking            | `leeftijd >= 18`                       |
| `&&`, `\|\|`, `!`          | Logisch                 | `actief && !geblokkeerd`               |
| `? :`                       | Ternary / conditioneel  | `x > 0 ? x : -x`                      |
| `in`                        | Bevat (list/map)        | `"NL" in landcodes`                    |

**Rekenen (18-12-2026).** `-`, `*`, `/` en de unaire min werken alleen met getallen. Is een van beide
geen getal (tekst, leeg, ja/nee), of deel je door nul, dan is de uitkomst `null`. `*` en `/` gaan voor `+`
en `-`; haakjes mogen. Delen geeft een breuk (`10 / 4` is `2.5`). Een uitkomst wordt op 15 cijfers gebracht,
zodat `99.5 * 0.1 - 5` gewoon `4.95` is. Een min vlak voor een cijfer hoort bij het getal, behalve na een
waarde: `a -1` is een aftrekking. `%` bestaat niet. 

**Het plusteken (19-12-2026, besluit Mark: "1 + 1 lijkt me goed om dat mogelijk te maken. Als je strings
wil concateneren, moet je ze gewoon in quotes zetten").** `+` telt op als **beide** kanten een echt getal zijn.
In elk ander geval plakt het tekst aan elkaar, zoals altijd: `"a" + 1` is `"a1"`, een getal als tekst (`"5" + 1`)
is `"51"`, en leeg telt als lege tekst (`leeg + 1` is `"1"`). Het gaat van links naar rechts: `1 + 2 + "x"` is
`"3x"`, `"x" + 1 + 2` is `"x12"`. Twee getallen plakken doe je met een lege tekst ertussen (`1 + "" + 2`) of met
`string(…)`. Voorheen plakte `+` ook twee getallen (`"12"`); in de modellen in de repo kwam dat nergens voor.
De frontend (`shared/celEvaluator.js`) en de backend (`celexpr`) rekenen gelijk; dezelfde
pariteitsgevallen toetsen beide.

### Null-handling

CEL ondersteunt null-checks, wat belangrijk is voor optionele velden (`*string`, `*bool` in Go):

```cel
// Null-safe conditie: gebruik roepnaam als die er is, anders voorletters
Naam.roepnaam != null ? Naam.roepnaam : Naam.voorletters
```

```cel
// Null-safe concatenatie met tussenvoegsel
Naam.voorletters + (Naam.tussenvoegsel != null ? " " + Naam.tussenvoegsel : "") + " " + Naam.achternaam
```

### String-functies

| Functie                          | Beschrijving                     | Voorbeeld                         |
|----------------------------------|----------------------------------|------------------------------------|
| `s.contains("sub")`             | Bevat substring                  | `naam.contains("Berg")`           |
| `s.startsWith("pre")`           | Begint met                       | `postcode.startsWith("10")`       |
| `s.endsWith("suf")`             | Eindigt met                      | `email.endsWith("@gov.nl")`       |
| `s.matches("regex")`            | Regex-match                      | `bsn.matches("^[0-9]{9}$")`      |
| `s.size()`                       | Lengte van de string             | `naam.size() > 0`                 |
| `string(x)`                     | Conversie naar string            | `string(huisnummer)`              |

### Datum-/leeftijdfuncties

| Functie                              | Beschrijving                                  | Voorbeeld                              |
|--------------------------------------|-----------------------------------------------|----------------------------------------|
| `leeftijd(geb)`                      | Leeftijd in hele jaren op vandaag             | `leeftijd(Persoonsgegevens.geboortedatum)` |
| `leeftijd(geb, peildatum)`           | Leeftijd op een expliciete peildatum          | `leeftijd(geb, "2026-07-09")`          |
| `dagenTussen(van, tot)`              | Hele dagen van `van` tot `tot` (sinds 18-12-2026) | `dagenTussen(ontvangen, peildatum)` |

`dagenTussen` is positief als `tot` later is, 0 op dezelfde dag en negatief als `tot` eerder is. Beide
datums zijn verplicht en moeten volledig zijn en bestaan (`JJJJ-MM-DD`; een tijd erachter telt niet mee);
anders is de uitkomst `null`. Er is geen "vandaag".

**In een beslistabel of proces is de peildatum verplicht** (besluit Mark 18-12-2026): `leeftijd(geb)` zonder
peildatum gaat niet naar de engine en het gereedschap keurt het af. Een beslissing die van "vandaag"
afhangt is niet te herhalen. In een afgeleid veld bestaat de vorm zonder peildatum nog wel.

Zie [Leeftijdsberekening — `leeftijd()`](#leeftijdsberekening--leeftijd-juli-2026) voor
DatumIncompleet-gedrag en peildatum-semantiek.

### Voorbeelden voor bitemporeel register

#### Weergavenaam NatuurlijkPersoon (BRP-naamgebruik)

```cel
(Naam.roepnaam != null ? Naam.roepnaam : Naam.voorletters)
  + " "
  + (
      Naamgebruik.naamgebruik == "PartnerNaam"
        ? (Partnernaam.achternaam != null
            ? Partnernaam.achternaam
            : ((Naam.tussenvoegsel != null ? Naam.tussenvoegsel + " " : "") + Naam.achternaam))
        : Naamgebruik.naamgebruik == "EigenNaam-PartnerNaam"
          ? ((Naam.tussenvoegsel != null ? Naam.tussenvoegsel + " " : "") + Naam.achternaam)
            + (Partnernaam.achternaam != null ? "-" + Partnernaam.achternaam : "")
          : Naamgebruik.naamgebruik == "PartnerNaam-EigenNaam"
            ? (Partnernaam.achternaam != null ? Partnernaam.achternaam + "-" : "")
              + ((Naam.tussenvoegsel != null ? Naam.tussenvoegsel + " " : "") + Naam.achternaam)
            : ((Naam.tussenvoegsel != null ? Naam.tussenvoegsel + " " : "") + Naam.achternaam)
    )
```

Levert bijvoorbeeld:

- `EigenNaam` → `"Jan van den Berg"`
- `PartnerNaam` → `"Jan Jansen"`
- `EigenNaam-PartnerNaam` → `"Jan van den Berg-Jansen"`
- `PartnerNaam-EigenNaam` → `"Jan Jansen-van den Berg"`

> N.B. dit volgt het BRP-concept `naamgebruik`. In het huidige model is voor de partner alleen de `achternaam` gemodelleerd; een partner-`tussenvoegsel` kan dus pas worden meegenomen als dat veld later ook wordt toegevoegd.

#### Volledig adres (veld-niveau in GE Adres)

```cel
straatnaam + " " + huisnummer + ", " + postcode + " " + plaats
```

Levert bijv. `"Keizersgracht 100, 1015 AA Amsterdam"`.

#### Ingezetene-weergave (boolean naar tekst)

```cel
PersoonsIdentificatie.ingezetene != null && PersoonsIdentificatie.ingezetene
  ? "Ingezetene"
  : "Niet-ingezetene"
```

Voor GE-/hub-kaarten mag dit ook in de korte, platte vorm zonder prefix, omdat de UI
het actuele item direct in de CEL-context zet:

```cel
bsn + (ingezetene == true ? " ingezetene" : "")
```

Beide varianten werken nu ook met booleans en logische operatoren zoals `&&`, `||` en `!`.

#### Nationaliteit-samenvatting (GE-hub-niveau)

Op het GE-hub-niveau `NatuurlijkPersoon_Burgerschap` kan een afgeleide weergave worden gedefinieerd die velden uit de `_Data` child combineert:

```cel
Burgerschap_Data.nationaliteit + ' (' + Burgerschap_Data.landcode + ')'
```

Levert bijv. `"Nederlandse (NL)"`.

#### Leeftijdsberekening — `leeftijd()` (juli 2026)

Er is een ingebouwde functie `leeftijd()` die de leeftijd in **hele jaren**
berekent uit een geboortedatum. Er is bewust géén generieke `now()`/`today()`:
leeftijd is de enige afgeleide die "vandaag" nodig heeft, en die zit ingekapseld
in `leeftijd()`.

```cel
leeftijd(geboortedatum)                 // leeftijd op vandaag (wandklok)
leeftijd(geboortedatum, "2026-07-09")   // leeftijd op een expliciete peildatum
```

- **Argument 1** — de geboortedatum. Een `Datum` (`JJJJ-MM-DD`) óf een `DatumTijd`
  (ISO date-time; het tijd-deel wordt genegeerd) is toegestaan.
- **Argument 2** (optioneel) — de peildatum. Weggelaten → **vandaag** (wandklok).
  De peildatum is *geen* tijdreis-peiltijdstip: dat is kennistijd (opvoer/afvoer),
  terwijl leeftijd op geldigheidstijd hoort te draaien. Wie op een bepaald moment
  wil peilen, geeft dat expliciet als tweede argument mee.
- **Retour** — een geheel getal, of `null`/leeg als de leeftijd niet bepaalbaar is
  (jaar onbekend, lege of onparsbare datum, of peildatum vóór de geboorte).

**DatumIncompleet (BRP).** Onbekende componenten zijn `00`. `leeftijd()` volgt de
midpoint-conventie:

| Bekend            | Aangenomen geboortedatum | Voorbeeld                    |
|-------------------|--------------------------|------------------------------|
| alleen jaar       | 1 juli van dat jaar      | `1990-00-00` → `1990-07-01`  |
| jaar + maand      | de 15e van die maand     | `1990-06-00` → `1990-06-15`  |
| volledig onbekend | — (niet bepaalbaar)      | `0000-00-00` → `null`        |

`leeftijd()` werkt ook binnen een concatenatie, bijv. in een weergavenaam
(`string(...)` maakt er een tekst van):

```cel
Naam.achternaam + " (" + string(leeftijd(Persoonsgegevens.geboortedatum)) + " jr)"
```

> **Implementatie.** De berekening staat gedeeld in `model/leeftijd.go`
> (`BerekenLeeftijd` / `BerekenLeeftijdVanArgs`) en wordt aangeroepen door de
> full-REST-API (`handlers/full_handlers.go`) én de GraphQL-resolvers
> (`dynql/query_resolvers.go`). De front-end heeft een equivalente implementatie
> in `web/vite/src/shared/celEvaluator.js` — houd die in de pas. Een niet-weergave
> afgeleid veld zoals `leeftijd` wordt door de backend als eigen veld in de
> `/full/...`-response en het GraphQL-type geïnjecteerd; als `GoType: "int"` is
> gezet komt het als getal terug.

### CEL switch/case (conditionele toewijzing)

CEL heeft geen `switch`- of `case`-statement. Het equivalent is een keten van ternary-expressies:

```cel
veld == "Waarde1" ? resultaat1 :
veld == "Waarde2" ? resultaat2 :
standaard
```

Voorbeeld met naamgebruik-enum:

```cel
Naamgebruik.naamgebruik == "PartnerNaam" ? Partnernaam.achternaam :
Naamgebruik.naamgebruik == "EigenNaam"  ? Naam.achternaam :
Naam.achternaam
```

Elke `veld == "Waarde" ? ... :` is één "case". De laatste waarde zonder `?` is de default.

### Enum-velden

Velden met een `enumNaam` (bijv. `naamgebruik : NaamgebruikSoort`) vergelijk je met string literals:

```cel
status == "Actief"    // Juist: string vergelijking
status == Actief      // Fout: Actief wordt als variabele geïnterpreteerd
```

De enum-waarden zijn zichtbaar in de ExpressieEditor (zie hieronder) en worden met aanhalingstekens ingevoegd.



Bij afleidingstaal `"pseudo"` wordt de regel niet geëvalueerd maar alleen als documentatie opgeslagen. Dit is handig voor complexe afleidingen die (nog) niet in CEL uit te drukken zijn:

```
Als roepnaam gevuld is, gebruik roepnaam.
Anders: voorletters + eventueel tussenvoegsel + achternaam.
```

## Visuele weergave in de UML-editor

### UML-conventie

In UML worden afgeleide attributen geschreven als `/attribuutnaam : type`. De editor volgt deze conventie:

- Afgeleide velden krijgen een **oranje `/`** prefix (kleur `#f59e0b`)
- Velden worden weergegeven in **cursief** (italic)
- In het edit-paneel hebben ze een **oranje linkerborder**
- Het afgeleid-checkbox toont `/` als label (UML-notatie)

### Waar zichtbaar

| Locatie                        | Weergave                                                     |
|--------------------------------|--------------------------------------------------------------|
| Entiteitnode (canvas)          | `/weergavenaam` in oranje, cursief, onder de velden          |
| GE/Relatienode (canvas)        | `/veldnaam` met oranje `/` prefix (ook afgeleideVelden)      |
| NodeEditPanel (sidebar)        | Checkbox `/`, details-paneel met taal + regel + isWeergaveVeld |
| V3 JSON export                 | `afgeleideVelden[]` op entiteit/GE/relatie, `afgeleid: true` op veld |
| Index visueel (entiteitskaart) | Weergavevelden onder het label, gescheiden door ` \| `        |
| Index visueel (GE/rel-kaart)   | Weergavevelden onder de korte samenvatting                   |
| Tijdlijn visueel               | Idem als Index, op alle kaarttypes                           |

### Screenshot-beschrijving

In de entiteitnode op het canvas verschijnt een extra sectie (gescheiden door een lijn) met de afgeleide velden in cursief:

```
┌─────────────────────────────┐
│     NatuurlijkPersoon       │
├─────────────────────────────┤
│  bsn : string               │
│  ingezetene : *bool          │
│  voorletters : string        │
│  ...                         │
├─────────────────────────────┤
│  /weergavenaam : string      │  ← oranje, cursief
└─────────────────────────────┘
```

## Opslag In Database En Roundtrip

### Verwacht gedrag

Bij publicatie via de editor (`POST /api/schema/model`) moet het volgende roundtrip-veilig zijn:

- entiteit-niveau `afgeleideVelden[]`
- veld-niveau `afgeleid`
- veld-niveau `afleidingsregelTaal`
- veld-niveau `afleidingsregel`

Na refresh (editor laadt nieuwste versie via `GET /api/schema/versies` -> `GET /api/schema/model/:id`) moeten deze velden ongewijzigd terugkomen.

### Gevonden issue en fix (maart 2026)

Issue:

- Afgeleide velden verdwenen na publiceren + refresh, terwijl opslaan/laden via lokaal JSON-bestand wel werkte.

Root cause:

- In de backend ontbraken afgeleide-velden-property's in de Go V3-structuur, waardoor JSON bij `POST /api/schema/model` wel geaccepteerd werd maar afgeleide properties tijdens unmarshal wegvielen.

Fix:

- In [model/v3_format.go](../model/v3_format.go) zijn toegevoegd:
  - `V3Entiteit.AfgeleideVelden []V3AfgeleidVeld`
  - `V3Veld.Afgeleid`
  - `V3Veld.AfleidingsregelTaal`
  - `V3Veld.Afleidingsregel`
  - nieuw type `V3AfgeleidVeld`

Validatie:

- End-to-end POST -> GET roundtrip getest: afgeleide velden blijven behouden in `schema_json` en komen terug in de editor.

### CORS/no-load fallback naar demo

Als editor v2 op `http://localhost:5174/viz/react/editor-v2.html` op `[demo]` blijft staan, is de oorzaak vaak geen modelverlies maar laadfout:

- De eerste DB-load gebruikt `GET /api/schema/versies`.
- Als die call door CORS wordt geblokkeerd, valt editor v2 terug op demo-model.

Daarom staat CORS-middleware nu vroeg in de routerregistratie (voor alle routes), zodat ook `/api/schema/versies` de juiste `Access-Control-Allow-Origin` header terugstuurt.

Checklist bij troubleshooting:

1. Controleer in console op `Failed to fetch` of CORS-fouten.
2. Controleer of de statusbadge `[DB #..]` of `[demo]` toont.
3. Verifieer endpoint handmatig: `GET /api/schema/versies` moet 200 geven en CORS-header bevatten voor `localhost:5174`.

## Codestructuur en bestanden

### Metamodel-definities

| Bestand | Rol |
|---------|-----|
| `testdata/metamodel_v3.json` | Productie V3-model met afgeleide velden op NatuurlijkPersoon |
| `uml-editor/src/metamodel/types.js` | `AFLEIDINGSTALEN` constante, factory-functies `maakLeegVeld()` en `maakLeegAfgeleidVeld()` (met `isWeergaveVeld`), `afgeleideVeldNaarV3()` helper, V3-export (`veldNaarV3()`, `editorNaarV3Model()`) en import (`schemaResponseNaarEditor()`) |

### Converters

| Bestand | Rol |
|---------|-----|
| `web/vite/src/v3ModelNaarEditor.js` | V3 JSON → editor-formaat converter (de versie die door de v06 Vite-app wordt gebruikt). Mapped `afgeleid`, `afleidingsregelTaal`, `afleidingsregel` op veldniveau en `afgeleideVelden[]` (met `isWeergaveVeld`) op entiteit-, GE- en relatieniveau. |
| `uml-editor/src/metamodel/v3ModelNaarEditor.js` | Zelfde converter voor standalone editor-gebruik |

**Let op:** er bestaan twee kopieën van de converter. Bij wijzigingen moeten **beide** worden bijgewerkt.

### UI-componenten

| Bestand | Rol |
|---------|-----|
| `uml-editor/src/components/panels/NodeEditPanel.jsx` | Edit-paneel met: afgeleid-checkbox per veld, afleidingstaal-selector, afleidingsregel-textarea, isWeergaveVeld-checkbox, en een aparte sectie "Afgeleide velden" (voor entiteit, GE en relatie) met CRUD. Bevat knop **✎ Bewerken** die de `ExpressieEditor` modal opent. |
| `uml-editor/src/components/panels/ExpressieEditor.jsx` | **Breakout-modal voor het bewerken van CEL/expr/jsonlogic-expressies.** Zie sectie [ExpressieEditor](#expressieeditor-breakout-modal) hieronder. |
| `ide/src/DetailsPanel.jsx` | IDE-versie van het edit-paneel: zelfde **✎ Bewerken** knop voor zowel veld-niveau als afgeleide-velden-niveau, via `ExpressieEditor` met context uit de model-store. |
| `uml-editor/src/components/nodes/EntiteitNode.jsx` | Oranje `/` prefix en cursieve weergave van afgeleide velden in de entiteitnode |
| `uml-editor/src/components/nodes/GegevensElementNode.jsx` | Oranje `/` prefix bij afgeleide velden in GE-nodes |
| `uml-editor/src/components/nodes/RelatieNode.jsx` | Oranje `/` prefix bij afgeleide velden in relatie-nodes |

### Backend-evaluatie (sinds 11-10-2026)

| Bestand | Rol |
|---------|-----|
| `celexpr/celexpr.go` | De CEL-subset in Go, één-op-één met `web/vite/src/shared/celEvaluator.js` (plus `lijst.veld` als collect). Vervangt de twee eigen evaluators die op `+` splitsten. |
| `afleiding/` | Entiteit-context (klassenaam → actief voorkomen, rolnaam → lijst, doorkijk via relaties), afgeleide velden (`AfgeleidVeld`, `Weergavenaam`) en afgeleide relaties. Gebruikt door `/full` en GraphQL. |
| `testdata/cel-pariteit.json` | Gedeelde pariteitsgevallen voor de Go- en de JS-evaluator. |

Zie `docs/plans/2026-10-11 Afgeleide relaties backend — ontwerp.md` (§3 syntaxis, §8 stand).

---

## ExpressieEditor breakout-modal

De `ExpressieEditor` is een verplaatsbare popup-modal voor het bewerken van afleidingsregels. Hij is geïntegreerd in zowel de UML-editor (via `NodeEditPanel`) als de IDE-detailpaneel (via `DetailsPanel`).

### Functionaliteit

| Feature | Beschrijving |
|---------|--------------|
| **Syntax highlighting** | Prism.js met eigen CEL-grammatica (keywords, operators, strings, getallen, comments) |
| **Autocomplete** | Dropdown bij typen: suggereert velden uit de context (TypeNaam.veldnaam), max 10 items, gefilterd op het huidige woord |
| **Contextpaneel** | Rechterkolom toont alle beschikbare variabelen, gegroepeerd per brontype. Klikken voegt in op cursorpositie. |
| **Enum-waarden** | Velden met `enumNaam` tonen hun enum-waarden als aparte groep (`◇ EnumNaam`) met amber kleur. Klikken voegt `"Waarde"` in (inclusief aanhalingstekens). |
| **Validatie** | Lichtgewichte design-time validatie: controleert of `TypeNaam.veldnaam` patronen voorkomen in de contextlijst. Toont fouten als rood in de footer. |
| **Drag** | Modal verplaatsbaar via de header (cursor: grab). |
| **Hint-tekst** | Taalspecifieke hints, inclusief switch/case chained ternary voorbeeld voor CEL. |

### Context-berekening

De context (beschikbare variabelen) wordt automatisch berekend uit het grafiek-model:

**`berekenContextVelden(node, allNodes, edges)`** — voor UML-editor (React Flow):
- Eigen velden van het geselecteerde GE/entiteit → eenvoudige naam (`roepnaam`) + hidden alias (`Naam.roepnaam` voor validatie)
- Sibling-GEs van dezelfde parent → gekwalificeerde naam (`Naam.roepnaam`)
- Velden van de parent-entiteit zelf → gekwalificeerde naam

**`berekenContextVeldenFromStore(elementId, elements, structuralEdges)`** — voor IDE (Zustand store):
- Zelfde logica, maar leest uit de IDE model-store in plaats van React Flow nodes/edges

**Enum-waarden**: als een veld een `enumNaam` heeft, zoekt de context-builder automatisch de bijbehorende enum-node op en voegt de waarden toe als `{ soort: "enumwaarde", invoegTekst: '"Waarde"' }` entries.

**Validatie-alias**: eigen velden worden dubbel opgenomen — als `roepnaam` én als `Naam.roepnaam` (met `verborgen: true`). Daardoor zijn beide schrijfwijzen geldig in de validator, terwijl de alias niet in de UI-lijst verschijnt.

### Invoegen

| Wijze | Gedrag |
|-------|--------|
| Autocomplete-klik / Tab/Enter | Vervangt het huidige woord op cursor; voor enum: insert `"Waarde"` (met quotes) |
| Klik in contextpaneel | Voegt in op cursorpositie; voor enum: insert `"Waarde"` (met quotes) |

### Locatie in de code

```
web/vite/src/umleditor/components/panels/ExpressieEditor.jsx
web/vite/src/umleditor/styles/editor.css  (stijlen, incl. enum amber-tint)
```

### Geëxporteerde functies

```javascript
// Hoofd-component (default export)
export default function ExpressieEditor({ value, taal, onChange, onClose, contextVelden })

// Context helpers (named exports)
export function berekenContextVelden(node, allNodes, edges)
export function berekenContextVeldenFromStore(elementId, elements, structuralEdges)
```



### Frontend visualisatie

| Bestand | Rol |
|---------|-----|
| `web/vite/src/shared/celEvaluator.js` | CEL-evaluator met `evalueerWeergaveVeldenVoorItem()` — evalueert isWeergaveVelden voor GE/relatie items met correcte CEL-context (hub-aware) |
| `web/vite/src/components/index/IndexRepresentatieVisual.jsx` | Weergavevelden op entiteitskaart, GE-kaarten en relatiekaarten in de Index-visualisatie |
| `web/vite/src/components/tijdlijn/TijdlijnRepresentatiePaneel.jsx` | Weergavevelden op alle kaarten in de Tijdlijn-visualisatie |
| `web/vite/src/components/editor/EntiteitFormulier.jsx` | Inhoud-detailpagina: weergavevelden in meervoudige GE/relatie-tabellen + doelentiteit-resolutie voor cross-entiteit CEL-expressies |
| `web/vite/src/components/editor/RepresentatieTabel.jsx` | Weergavevelden als kolom in overzichtslijst van representaties |

### Go backend

| Bestand | Rol |
|---------|-----|
| `model/metaregistry_plumbing.go` | `AfgeleidVeld` struct met `IsWeergaveVeld bool` |
| `model/v3_format.go` | `V3AfgeleidVeld` met `IsWeergaveVeld`; `V3Gegevenselement` en `V3Relatie` met `AfgeleideVelden` |
| `handlers/viz_schema_handler.go` | Schema-API DTO met `isWeergaveVeld` in `afgeleideVelden` |
| `cmd/codegen/gen_registry.go` | Codegen `writeAfgeleideVelden()` helper voor entiteit, GE-hub en relatie-hub |

## Toekomstige doorontwikkeling

1. **Code-generatie**: afgeleide velden vertalen naar berekende Go-methoden op de entiteit-struct, zodat de API ze automatisch meelevert bij GET-responses.
2. ~~**MetaRegistry-integratie**~~: ✅ Gerealiseerd — afgeleide velden (met `isWeergaveVeld`) zitten in de MetaRegistry en worden via de schema-API geëxposeerd.
3. ~~**Frontend-weergave**~~: ✅ Gerealiseerd — weergavevelden worden getoond op entiteits-, GE- en relatiekaarten in zowel Index als Tijdlijn, gescheiden door ` | `. Vanaf april 2026 ook in de inhoud-detailpagina (meervoudige tabellen) met doelentiteit-resolutie voor cross-entiteit CEL-expressies.
4. **CEL-evaluatie in Go**: implementatie van een CEL-runtime

    ```go
    import "github.com/google/cel-go/cel"

    env, _ := cel.NewEnv(
        cel.Variable("Naam", cel.ObjectType("Naam")),
    )
    ast, iss := env.Compile(`Naam.roepnaam != null ? Naam.roepnaam : Naam.voorletters + " " + Naam.achternaam`)
    prg, _ := env.Program(ast)
    out, _, _ := prg.Eval(map[string]interface{}{
        "Naam": map[string]interface{}{
            "roepnaam":      "Mark",
            "voorletters":   "M.W.",
            "tussenvoegsel": nil,
            "achternaam":    "Westbroek",
        },
    })
    // out.Value() == "Mark"
    ```

5. **Validatie**: afleidingsregels valideren bij opslaan in de editor (syntax-check via CEL-compiler).

---

## Inhoud-detailpagina: weergavevelden in meervoudige tabellen (april 2026)

### Probleem

De inhoud-detailpagina (`EntiteitFormulier.jsx`) toonde meervoudige GE/relatie-records (zoals `InitiatiefDomein`, `InitiatiefOrganisatie`, `InitiatiefGemeente`) in een compacte tabel met alleen de ruwe veldwaarden: `rel_id`, `domein_id`, `rol`, etc. **Geen enkel afgeleid weergaveveld** was zichtbaar, waardoor de herkenbaarheid van records slecht was — een `rel_id` zegt niets over welk domein, welke gemeente of welke organisatie het betreft.

De root cause bestond uit twee lagen:

1. **Structureel**: de meervoudige tabel in `EntiteitFormulier.jsx` had überhaupt geen weergaveveld-kolom. De `actueleItems.map()` iteratie renderde alleen `inhoudsvelden` (ruwe data-velden), zonder enige CEL-evaluatie.

2. **Data**: de CEL-expressies op relatie-hubs verwijzen naar **doelentiteiten** die niet in de `/full/{padnaam}/{id}` API-response zitten. Voorbeeld: `InitiatiefDomein` heeft als CEL-expressie `Domein.DomeinGegevens.naam`, maar de full-entity response van een `Initiatief` bevat alleen de hub-records (met `domein_id`), niet de volledige `Domein`-entiteit met zijn `DomeinGegevens` GE.

### Contrast met andere pagina's

| Pagina | Weergaveveld zichtbaar? | Hoe? |
|--------|------------------------|------|
| Index-overzicht (`RepresentatieTabel.jsx`) | ✅ Ja | Roept `evalueerWeergaveVeldenVoorItem()` aan per rij |
| Tijdlijn (`TijdlijnRepresentatiePaneel.jsx`) | ✅ Ja | Idem, met correct plat-slaan en CEL-context |
| Index visueel (`IndexRepresentatieVisual.jsx`) | ✅ Ja | Idem |
| **Inhoud-detail** (`EntiteitFormulier.jsx`) | ❌ Nee (was) → ✅ Ja (nu) | Nieuw: weergave-kolom + doelentiteit-resolutie |

### Oplossing: drie wijzigingen in `EntiteitFormulier.jsx`

#### 1. Weergaveveld-kolom in meervoudige tabel

De meervoudige-tabel-rendering is uitgebreid met een `heeftWeergave`-check en een extra kolom:

```jsx
const heeftWeergave = safeArray(childMeta?.afgeleideVelden)
  .some((av) => av.isWeergaveVeld || av.weergaveVeld);

// In de thead:
{heeftWeergave && <th style={{ fontStyle: "italic" }}>weergave</th>}

// In elke tbody-rij:
const weergaveTekst = heeftWeergave
  ? berekenWeergaveVoorItem(childMeta, item, typeMetaByTypenaam, doelEntiteitCache)
  : null;

{heeftWeergave && (
  <td style={{ fontStyle: "italic", color: "var(--cg-donkergrijs)" }}>
    {weergaveTekst || "—"}
  </td>
)}
```

De kolom verschijnt **alleen** als het child-type minstens één `isWeergaveVeld: true` heeft. Records zonder berekend resultaat tonen "—".

#### 2. Doelentiteit-resolutie via `useEffect`

Een nieuw `useEffect` in de component:

1. Itereert over alle `onderliggende` child-types van de entiteit.
2. Filtert op relaties met `doelEntiteit` + `secondaireEntiteitIDKolom` + `isWeergaveVeld`.
3. Verzamelt unieke FK-IDs per doeltype (bijv. `Domein:5`, `Domein:8`).
4. Fetcht elke doelentiteit via `GET /full/{padnaam}/{id}`.
5. Slaat de child-GE-data plat (met `platSlaHubItems`) en berekent de doelentiteit's eigen `weergavenaam`.
6. Cachet alles in `doelEntiteitCache` state (`Map<"Typenaam:id", platgeslagenData>`).

```jsx
const [doelEntiteitCache, setDoelEntiteitCache] = useState({});

useEffect(() => {
  // Verzamel benodigde doelentiteit-fetches
  const teHalen = {}; // { Typenaam → Set<id> }
  // ... filter op doelEntiteit/secondaireEntiteitIDKolom/isWeergaveVeld ...
  // Fetch alle doelentiteiten parallel
  const fetches = [];
  for (const [doelTypenaam, ids] of Object.entries(teHalen)) {
    for (const doelId of ids) {
      fetches.push(
        fetch(`${baseUrl}/full/${doelPad}/${doelId}`)
          .then(r => r.json())
          .then(json => {
            // Platslaan child-GE's + berekenen weergavenaam
            nieuweCacheEntries[`${doelTypenaam}:${doelId}`] = platData;
          })
      );
    }
  }
  await Promise.all(fetches);
  setDoelEntiteitCache(prev => ({ ...prev, ...nieuweCacheEntries }));
}, [entity, typeMeta, ...]);
```

De fetch gebruikt een `AbortController` voor cleanup bij unmount.

#### 3. Verrijkte CEL-context via `berekenWeergaveVoorItem()`

Nieuwe helperfunctie die:

1. Eerst de standaard `evalueerWeergaveVeldenVoorItem()` probeert (voor eenvoudige expressies op eigen velden).
2. Als die leeg terugkomt en er doelentiteit-data in de cache is, een **verrijkte context** bouwt:
   - Alle velden van het platgeslagen item als root-keys.
   - De doelentiteit-data onder haar klassenaam (bijv. `{ Domein: { DomeinGegevens: { naam: "Dienstverlening" } } }`).
   - De typenaam als alias als die verschilt van de klassenaam.
3. De CEL-expressie opnieuw evalueert met deze verrijkte context.

### CEL-expressie audit (CG-domein)

| Relatie-type | CEL-expressie | Verwijst naar | Status |
|-------------|--------------|---------------|--------|
| `InitiatiefDomein` | `Domein.DomeinGegevens.naam` | Doelentiteit `Domein` → GE `DomeinGegevens` → veld `naam` | ✅ Opgelost via doelentiteit-fetch |
| `InitiatiefGemeente` | `Gemeente.weergavenaam + " - " + rol` | Doelentiteit `Gemeente` (met eigen afgeleide weergavenaam) + eigen veld `rol` | ✅ Opgelost (weergavenaam van Gemeente wordt meeberekend) |
| `InitiatiefAPIStandaard` | `ApiStandaard.Naam.naam` | Doelentiteit `ApiStandaard` → GE `Naam` → veld `naam` | ✅ Opgelost via doelentiteit-fetch |
| `InitiatiefOrganisatie` | **(niet gedefinieerd)** | — | ⚠️ Moet via UML-editor worden toegevoegd |

#### Andere entiteiten (NP/Loc-domein)

| Type | CEL-expressie | Status |
|------|--------------|--------|
| `Organisatie` | `Organisatienaam.naam` | ✅ Werkt (eigen GE, geen doelentiteit nodig) |
| `NatuurlijkPersoon` | `(Naam.roepnaam != null ? ...) + ' ' + Naam.achternaam` | ✅ Werkt (eigen GE's) |
| `Domein` | `DomeinGegevens.naam` | ✅ Werkt (eigen GE) |
| `Gemeente` | `GemeenteGegevens.naam + " (" + GemeenteGegevens.code + ")"` | ✅ Werkt (eigen GE) |
| `ApiStandaard` | `Naam.naam` | ✅ Werkt (eigen GE) |

### Patroon: twee soorten CEL-expressies

De implementatie onderscheidt nu twee patronen:

1. **Eigen-GE-expressies** (bijv. `Naam.roepnaam + " " + Naam.achternaam`): verwijzen naar GE's van de eigen entiteit of het eigen platgeslagen hub-item. Deze werken direct met `evalueerWeergaveVeldenVoorItem()`.

2. **Cross-entiteit-expressies** (bijv. `Domein.DomeinGegevens.naam`): verwijzen naar child-GE's van een **andere entiteit**, bereikbaar via de FK (`domein_id`). Deze vereisen doelentiteit-resolutie: de doelentiteit wordt apart gefetcht en in de CEL-context geïnjecteerd.

Het verschil wordt automatisch gedetecteerd door te kijken of de eerste evaluatie iets oplevert. Alleen als die leeg is én er een `doelEntiteit` gedefinieerd is, wordt de verrijkte context gebruikt.

### Visueel resultaat

Na de wijziging ziet de meervoudige tabel er zo uit:

```
 InitiatiefDomein (meervoudig) — 3 actueel

  rel_id   domein_id   weergave
  1        5           Dienstverlening
  2        8           Zaakgericht werken
  3        12          Gegevensmanagement
```

In plaats van alleen:

```
  rel_id   domein_id
  1        5
  2        8
  3        12
```

---

## CEL-context voor referentielijst-velden (mei 2026)

### Probleem

CEL-expressies op entiteiten kunnen verwijzen naar ref-FK-velden in onderliggende GE's via een gesynthetiseerde naam: `{veldnaam}_naam`. Voorbeeld:

```cel
Adres.straatnaam + ' ' + Adres.huisnummer + (Adres.postcode != null ? ', ' + Adres.postcode : '') + (Adres.gemeente_naam != null ? ' ' + Adres.gemeente_naam : '')
```

Het veld `gemeente` in `Locatie_Adres_Data` is een `int` (FK naar `Gemeente`). De expressie verwacht `gemeente_naam` — een gesynthetiseerde string die de weergavenaam van de gemeente bevat.

Zonder expliciete verrijking is `gemeente_naam` in de CEL-context `null`, waardoor het gemeente-gedeelte stilletjes wordt overgeslagen.

### Wortel: Hub + _Data namespacing in reflijst-opties

Een tweede, verwant probleem deed zich voor bij de RefCombobox die opties uit de reflijst-opties API toont. De Gemeente-entiteit heeft een afgeleide weergavenaam:

```cel
GemeenteGegevens.naam + " (" + GemeenteGegevens.code + ")"
```

De reflijst-opties API retourneert opties als afgevlakte objecten: `{ id, velden: { naam, code } }`. Wanneer de CEL-evaluator dit evalueert met context `{ naam: "Utrecht", code: "GM0344" }` (plat, zonder `GemeenteGegevens`-namespace), wordt `GemeenteGegevens` undefined. CEL geeft dan lege strings terug — het resultaat is letterlijk `" ()"` in plaats van een foutmelding, waardoor de bug onzichtbaar was.

### Oplossing: gedeelde helper `bouwReflijstOptieLabel`

Toegevoegd aan `web/vite/src/shared/celEvaluator.js`:

```js
// Bouwt een CEL-context voor een reflijst-optie waarbij ook de hub-Klassenaam
// en rolnaam als namespace beschikbaar zijn.
export function bouwReflijstOptieContext(optie, refMeta, typeMetaByTypenaam) {
  const velden = optie?.velden || {};
  const ctx = { ...velden, id: optie?.id };
  // Voeg ook de hub-GE klassenaam als key toe (bijv. "GemeenteGegevens" → velden)
  for (const child of safeArray(refMeta?.onderliggende)) {
    const childMeta = typeMetaByTypenaam?.[child.doeltype];
    const klassenaam = childMeta?.klassenaam;
    if (klassenaam && !(klassenaam in ctx)) ctx[klassenaam] = velden;
    if (child.rolnaam && !(child.rolnaam in ctx)) ctx[child.rolnaam] = velden;
  }
  return ctx;
}

// Berekent het weergave-label voor een reflijst-optie:
// 1. Probeer de CEL isWeergaveVeld-expressie met correcte namespace-context
// 2. Fallback: velden.naam || velden.name
// 3. Fallback: alle veld-waarden samengevoegd
// 4. Fallback: String(optie.id)
export function bouwReflijstOptieLabel(optie, refMeta, typeMetaByTypenaam) { ... }
```

De helper wordt gebruikt door: `RefCombobox`, `RepresentatieTabel`, `EntiteitFormulier`, `PublicatieTabel`.

### Verrijking met `{veldnaam}_naam` voor entiteit-weergaveadressen

Zowel `EntiteitFormulier.jsx` als `RepresentatieFormulier.jsx` verrijken platgeslagen GE-items nu vóór CEL-evaluatie:

```js
// Voor elk ref-veld (bijv. gemeente: int met schema:"ref:Gemeente")
// wordt het label uit de refcache als extra veld toegevoegd:
for (const veld of refVelden) {
  const naam = refLookup[veld.ref]?.[String(item[veld.naam])];
  if (naam) extra[`${veld.naam}_naam`] = naam;  // bijv. gemeente_naam = "Utrecht (GM0344)"
}
```

Daarna evalueert de expressie `Adres.gemeente_naam` correct.

### RepresentatieFormulier: secondaire entiteit-dropdown

De dropdown voor het secondaire entiteits-ID (bijv. `locatie_id` in Bereikbaarheid) toont de weergavenaam van de doelentiteit. De berekening hiervan gebruikt ook CEL-expressies op de doelentiteit (bijv. Locatie's `weergaveadres`).

Vóór deze fix haalde `RepresentatieFormulier.jsx` de doelentiteiten op en evalueerde CEL, maar **zonder** de reflijst-namen op te halen. Het resultaat: Locatie-opties toonden alleen straatnaam + huisnummer, zonder gemeente.

De fix in `RepresentatieFormulier.jsx` voegt twee stappen toe vóór de entiteit-fetch:

1. Verzamel alle `ref:`-velden uit de data-types van de doelentiteit.
2. Haal de reflijst-opties parallel op en bouw een `refLookup`.
3. Verrijk elk platgeslagen item met `{veldnaam}_naam` vóór CEL-evaluatie.

### Betrokken bestanden

| Bestand | Wijziging |
|---------|-----------|
| `web/vite/src/shared/celEvaluator.js` | Nieuwe exports `bouwReflijstOptieContext`, `bouwReflijstOptieLabel` |
| `web/vite/src/components/editor/RefCombobox.jsx` | Gebruikt `bouwReflijstOptieLabel` ipv lokale `maakWeergavenaam`; `inputValue` controlled met `userTypingRef` voor sync |
| `web/vite/src/components/editor/RepresentatieTabel.jsx` | Refcache-builder gebruikt `bouwReflijstOptieLabel` |
| `web/vite/src/components/editor/EntiteitFormulier.jsx` | Ref-verrijking van child-items met `{veldnaam}_naam` vóór CEL; refcache via `bouwReflijstOptieLabel` |
| `web/vite/src/components/editor/RepresentatieFormulier.jsx` | Secondaire entiteit-dropdown: reflijst-opties ophalen + verrijking vóór CEL |
| `web/vite/src/publicatie/PublicatieTabel.jsx` | Refcache-builder gebruikt `bouwReflijstOptieLabel` |
| `handlers/viz_reflijst_opties_handler.go` | `zoekbareKolommenVanFactory` gebruikt `json`-tag als fallback wanneer `bun`-tag ontbreekt |

### Vuistregel

Elke CEL-expressie die verwijst naar `X.naam` (bijv. `Adres.gemeente_naam`) vereist dat het frontend-component de naam-string vóór evaluatie injecteert. De expressie mag **niet** verwachten dat de API dit automatisch doet — de API retourneert ruwe FK-integers.

---

## Verdere technische afweging frontend-CEL

Voor een uitgebreidere afweging over:

- zelf een volledige CEL-evaluator bouwen,
- bestaande JavaScript-libraries,
- bundle-size en dependency-impact,
- en de voor- en nadelen ten opzichte van de huidige subset-aanpak,

zie ook:

- [`CEL-evaluatie-js.md`](CEL-evaluatie-js.md)
