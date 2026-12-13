# Toegangsspraak — functionele en technische beschrijving

**Status:** v0 (werkend prototype, branch `feat/toegangsspraak`)
**Ontwerp & besluiten:** `docs/plans/2026-07-22 Klare-taal Toegangsbeleid — Toegangsspraak (ontwerp).md`
**Info-paper (extern deelbaar):** `docs/toegangsspraak-infopaper.html` (+ pdf) — compacte
uitleg van taal, parser/grammatica (EBNF), ODRL-mapping, profiel en editor; screenshots
en diagram-exports (svg) staan in `docs/img/toegangsspraak/`; pdf opnieuw maken met
Chrome headless (`--headless=new --no-pdf-header-footer --print-to-pdf=…`).
**Context:** Werkgroep FTV / Register Toegangsbeleid; ODRL-ontwerp in
`docs/plans/ODRL-Register-Toegangsbeleid.md` en de whitepaper ernaast.
**Vooruitblik:** `docs/plans/2026-08-18 ODRL 3.0 — W3C-workshop en gevolgen voor
Toegangsspraak.md` — wat de voorgestelde ODRL 3.0 (o.a. FORCE-evaluatie, DPV-brug,
policy-templates) betekent voor de exporter en de editor.
**Uitvoerbaarheid in de PDP / GBO:** `docs/plans/2026-09-30 FTV GraphQL-profiel (GBO)
versus modelpaden — uitvoerbaarheid van ODRL in de PDP.md` — registerpad versus GBO-veldsleutel,
ODRL compileren naar Rego (meting), en welke voorwaarden niet vóór het endpoint beslisbaar zijn
(veldwaarde-condities).

---

## 1. Functionele beschrijving

### Wat is het?

Toegangsspraak is een **klare-taal beleidstaal** voor toegangsbeleid: leesbaar
voor leken (beleidsmakers, juristen, burgers), met de dekking van de
NLGov-ODRL-subset en daarmee vertaalbaar naar runtime-engines
(OPA/Cedar/XACML). Het is een *gecontroleerde natuurlijke taal*: elke zin
volgt een vast patroon en heeft precies één betekenis.

Eén kernzin draagt de taal:

> **\<wie\> mag \<gegevens\> \<handeling\>** — of **mag … niet** —
> **[ als \<voorwaarden\> ] [ waarbij: \<verplichtingen\> ]**

```
Beleid "Inzage inkomen bij schuldhulp".
  Geldig vanaf 1 mei 2026.
  Grondslag: de Wet gemeentelijke schuldhulpverlening.
  Doel: "schuldhulpverlening".

  Begrippen.
    Een schuldhulpverlener is: iemand met rol "schuldhulpverlener".
    Inkomensgegevens zijn: alle gegevens van het inkomen van een natuurlijk persoon.

  Regel "inzage bij lopend dossier".
    Een schuldhulpverlener mag de inkomensgegevens bekijken
    als aan alle volgende voorwaarden is voldaan:
      - het doel van de aanvraag is "schuldhulpverlening";
      - de achternaam van de naam van de betrokkene begint met "A";
    waarbij: elke raadpleging wordt vastgelegd in het logboek.

  Regel "geen export".
    Een schuldhulpverlener mag de inkomensgegevens niet exporteren.
```

Dit is het voorbeeld uit de whitepaper (`VOORBEELD_BELEID`, het anker van de tests). Het
past niet op het canonieke model van het register: daar is geen "inkomen" onder een
natuurlijk persoon.

**Het voorbeeld in de Studio** (`VOORBEELD_STUDIO`, sinds 20-11 de starttekst en *Beleid →
Voorbeeldbeleid laden*) past er wel op (np-loc: `NatuurlijkPersoon.namen`). Het geeft geen
controle-meldingen en levert een beleidsbundel zonder meldingen:

```
Beleid "Inzage naam bij schuldhulp".
  Geldig vanaf 1 mei 2026.
  Grondslag: de Wet gemeentelijke schuldhulpverlening.
  Doel: "schuldhulpverlening".

  Begrippen.
    Een schuldhulpverlener is: iemand met rol "schuldhulpverlener".
    Naamgegevens zijn: alle gegevens van de namen van een natuurlijk persoon.

  Regel "inzage naam".
    Een schuldhulpverlener mag de naamgegevens bekijken
    als de achternaam van de namen van de betrokkene met "A" begint
    waarbij: elke raadpleging wordt vastgelegd in het logboek.

  Regel "geen export".
    Een schuldhulpverlener mag de naamgegevens niet exporteren.
```

Wat de API er vandaag mee doet (de bundel draait als proef, alleen met `TOEGANG_BUNDEL` bij
het starten): wie de rol *schuldhulpverlener* in zijn inlogtoken heeft **en** het doel
*schuldhulpverlening* in de header `X-Omnium-Doel` meestuurt, ziet bij het lezen de namen van
personen van wie de achternaam met A begint; de andere namen worden weggesnoeid. Zonder dat doel
(of met een ander) geldt de toestemming niet: 403. Het verbod op exporteren en de plicht om te
loggen staan in de bundel, maar de API dwingt ze nog niet af.

> **`Doel:` in de kop is een binding** (besluit Mark 20-11). Elke toestemming van het beleid
> geldt alleen voor een aanvraag met dat doel (AVG-doelbinding); een verbod geldt ongeacht het
> doel (een doelvoorwaarde op een verbod zou het ruimer maken). `Grondslag:` is daarentegen een
> vermelding. De ODRL-export schrijft de binding zo (`odrl:purpose` als verfijning op elke
> toestemming), en de bundel ook: `compileerBundel` zet `aanvraag.doel eq <doel>` vooraan op elke
> toestemming, niet dubbel als de regel dezelfde voorwaarde al heeft (`bundel.js`,
> `metDoelbinding`).
>
> **Het doel van de aanvraag** komt binnen als header **`X-Omnium-Doel`** (besluit Mark 20-11;
> `pep.DoelHeader`), op REST en GraphQL; ook in de CORS-lijst. De waarde is dezelfde tekst als in
> het beleid (`schuldhulpverlening`, geen code of IRI); hoofdletters en randspaties tellen niet,
> niet-ASCII mag procent-gecodeerd. Zonder header is het doel onbekend: een toestemming die het
> vraagt telt niet, een verbod dat het noemt geldt wel (drieweg). Het subschema van de PDP cachet
> per subject **en doel** (`Bundel.SubschemaVoor`), zodat een doel in de kop de beslissingen niet
> per record maakt. Voorbeeld:
>
> ```
> curl -H "X-Omnium-Doel: schuldhulpverlening" http://localhost:8082/full/natuurlijk_personen
> ```

### Taaleigenschappen (voor de auteur)

- **Van-vorm**: naar gegevens verwijs je in woorden — "de achternaam van de
  naam van een natuurlijk persoon". "Van" volgt de compositie in het model
  omgekeerd. Ketens mogen **verkort** zolang ze eenduidig zijn; het technische
  registerpad wordt als shorthand ook geaccepteerd.
- **Begrippen**: definieer rolgroepen en gegevensverzamelingen één keer en
  gebruik ze in regels. Onbepaalde termen mogen ("Mail is: …",
  "Inkomensgegevens zijn: …").
- **Voorwaarden zonder en/of-ambiguïteit**: meerdere voorwaarden gaan in een
  opsomming ("aan alle / aan ten minste één van / aan precies één van de
  volgende voorwaarden is voldaan"), nestbaar.
- **Existentie**: "er is [geen] een lopend dossier [voor de betrokkene]" —
  in ODRL een PIP-vraag (`nlgov:bestaat:…`); de runtime beantwoordt hem.
- **Nederlandse woordvolgorde**: na "als"/"waarvan" de bijzinsvolgorde
  ("… niet "nl" **is**"), in opsommingen de stellingsvorm; beide worden
  geaccepteerd, herformatteren normaliseert.
- **Iedereen** (sinds 12-10-2026): "Iedereen mag de namen van een natuurlijk
  persoon bekijken." geldt voor elk subject, ook een onbekend (anoniem,
  openbaar). In ODRL een regel zonder assignee; in de beleidsbundel een regel
  zonder subject-eisen.
- **Superpolicy** (sinds 12-10-2026): twee optionele kopregels bepalen hoe de
  regels samen uitpakken. `Standaard: weigeren.` (zonder kopregel ook zo) of
  `Standaard: toestaan.` — alles dicht tenzij, of alles open tenzij.
  `Bij conflict: verbod gaat voor.` (zonder kopregel ook zo),
  `… toestemming gaat voor.` of `… de eerste regel geldt.` — bij die laatste is
  de volgorde van de regels de prioriteit. Vergelijkbaar met de *combining
  algorithms* van XACML (deny-overrides, permit-overrides, first-applicable).
- **"Is" bij een kenmerk met meer waarden** (besluit Mark 25-11): "de rol van de aanvrager is
  behandelaar" betekent bij een persoon met meer rollen "heeft de rol behandelaar", dus één van
  de waarden is behandelaar. Toegangsspraak schrijft geen `contains` of `in`: dat is de
  programmeervorm (Cedar: `principal.functioneleRollen.contains("behandelaar")`). De vertaling
  naar Cedar (plan *Cedar als M2*, fase 2; TRANSFORMATIES.md §8.3, gebouwd) zet "is" op een meerwaardig kenmerk om in
  `.contains(…)` en terug.
- **"Een van" met een gegeven met meer waarden** (Mark 12-12): "als het project van de betrokkene
  een van de leesprojecten van de aanvrager is". Na "is een van" staat een opsomming tussen
  haakjes ("een van ("klaar", "mislukt")") óf één verwijzing naar een gegeven dat meer waarden
  heeft. Dat is de vorm om twee gegevens te vergelijken waarvan er één een lijst is; "is de
  leesprojecten van de aanvrager" is geen Nederlands. "Eén van" met accenten mag ook; de
  canonieke vorm schrijft "een van". In ODRL: `odrl:isAnyOf` met `odrl:rightOperandReference`;
  in de beleidsbundel `isAnyOf` met een lijst van één term, waarvan de PDP alle waarden neemt.
  Zo schrijf je "de rechten van het project gelden voor zijn runs": het projectrecht is een
  kenmerk van de aanvrager (de lijst projecten waarop hij mag lezen), geen opzoeking per object.
- **De weg terug over een relatie: "een van de …"** (13-12, vraag van BACKEND op Marks woord): "als
  het project van een van de simulatie runs van de betrokkene een van de leesprojecten van de
  aanvrager is". Een relatie staat bij haar bron (de run draaide op een modeldeel); vanuit het
  doel gezien zijn er nul of meer bronnen. De groep "een van de <bron in het meervoud>" in een
  van-keten is die stap terug, en zegt wat hij betekent: er is er ten minste één waarvoor de
  voorwaarde geldt. Het registerpad krijgt het segment `gerelateerde_<padnaam van de bron>`,
  gelijk aan het GraphQL-veld en aan `modelpad` in de API:
  `SimulatieModeldeel.gerelateerde_simulatie_runs.simulatie_run_kenmerken.project`.
  - Na "van" (of aan het begin van een verwijzing) is "een van de …" deze stap; elders is het de
    vergelijking "is een van". In één zin kunnen ze dus allebei staan.
  - De stap mag **niet worden overgeslagen** door de keten-verkorting: "het project van de
    betrokkene" bij een modeldeel betekent het eigen veld, en dat bestaat niet. De compiler meldt
    een gegeven van de betrokkene dat niet in het model staat, in plaats van een regel te
    schrijven die nooit geldt.
  - Omgekeerd leest een pad met `gerelateerde_` altijd als "een van de …" (ODRL-import uit de
    structuur, suggesties in de editor).
  - Uitvoeren: per record kan de PDP dit niet beslissen (het record bevat zijn bronnen niet); de
    uitkomst is dan onbepaald en het filter in de query beslist (BACKEND: `EXISTS` over de relatie).
- **Handelingen van meer woorden** (Mark 12-12): "… mag alle gegevens van een run ongedaan maken",
  en als verbod "… niet ongedaan maken". De handeling is de infinitief aan het einde van de zin;
  een scheidbaar werkwoord blijft daar aaneen. Als term wordt het lowerCamel (`ts:ongedaanMaken`,
  met het woord als label); de import leest de term terug als het woord.
- **De registratiehandelingen** volgen het register: **registreren** (iets nieuws vastleggen),
  **corrigeren** (het was verkeerd vastgelegd, bijvoorbeeld een run die door een fout in de
  simulator verkeerd is weggeschreven) en **ongedaan maken** (het had niet vastgelegd mogen
  worden: de run heeft niet gelopen). **Afvoeren** gaat over de geldigheid, niet over de
  registratie: het gegeven houdt op te gelden (een deelrun die over moet: beëindigen en opnieuw
  draaien; de overkoepelende run blijft geldig).
- **Uitbreidbaar per domein**: vergelijkingen ("valt geheel binnen"),
  handelingen en plichten komen uit registers, niet uit de grammatica.

### De editor (Omnium Studio → Toegangverlening, status concept)

- **Live parsen** met foutmeldingen in klare taal (regel + kolom) en een
  statusregel; tab "Canonieke vorm" toont de geherformatteerde tekst (met
  dezelfde ontleding); tab "Diagram" toont de regels als read-only
  regelkaarten (toegangsregel-profiel, zelfde kleuren);
  menu Beleid: voorbeeld laden, herformatteren, ODRL-export (ODRL-AP-NL, als Turtle of
  JSON-LD) en ODRL-import (Turtle). Het paneel rechts toont dezelfde export, met de keuze
  Turtle of JSON-LD.
- **Zinsontleding** (schakelaar): zinsdelen krijgen kleur — subject groen,
  gegevens geel, waarde blauw, vergelijking paars, handeling oranje, plicht
  zeegroen, mag/niet vet.
- **Autocomplete, twee kanten op**: een woord typen stelt van-vormen voor;
  "de naam van " typen stelt de bases voor die zo'n veld hebben. Labels tonen
  het overslabare deel tussen haakjes. **Tab** bladert, **Ctrl+Space** voegt
  de korte vorm in, **Shift+Ctrl+Space** de volledige keten. Binnen een
  bestaande keten vervangt een suggestie de héle keten. **Ctrl+Z** werkt op
  alle invoegingen.
- **Modelboom-koppeling**: velden klikken/slepen uit de ModelPicker voegt de
  van-vorm in; een groep gegevens (entiteit of gegevenselement) wordt
  "alle gegevens van …" (sinds 20-11; "de namen van een natuurlijk persoon"
  zou de taal als één veld lezen); dubbelklik op een gegevens-keten in de tekst kadert hem,
  toont het registerpad en focust het exacte element in de boom (boom blijft
  staan; context zichtbaar).
- **Controle tegen het canonieke model** (M1 van het register, uit de schema-API; in de
  code nog `metamodel.js`): keten-resolutie met verkorting,
  typebewaking ("begint met" kan alleen met tekst; enum-waarden bewaakt) als
  niet-blokkerende "Controle"-meldingen. Wijst een tekst een groep aan waar een veld hoort,
  dan zegt de melding wat er moet staan: "alle gegevens van …" bij gegevens, een veld eronder
  bij een voorwaarde; de ODRL-uitvoer gebruikt de
  geresolvede registerpaden.

### Wat het (nog) niet is

Geen runtime-engine (de PDP beslist), geen identiteitsbeheer, geen opslag —
bitemporele registratie van beleidsteksten en de vertalers naar Rego/Cedar
zijn de fase 2/3-sporen uit de whitepaper. Existentie-voorwaarden ("er is een
lopend dossier") en een nette plicht-subgrammatica staan op de rol (ontwerpdoc
§10/§12).

---

## 2. Technische beschrijving

### Plaats in de architectuur

```
klare tekst ──parser──▶ AST (+ spans) ──validatie/resolutie──▶ ODRL (ODRL-AP-NL)   
   ▲                          │   (metamodel: schema-API)          │
   └────── renderer ◀─────────┘                     vertalers → Rego/Cedar (fase 3)
```

De tekst is de bron; de canonieke van-vorm en de ODRL-weergave zijn twee
projecties van dezelfde AST. Round-trip is een geteste wet:
`render(parse(t))` is de canonieke schrijfwijze en `parse(render(b)) = b`.

### Modules — `web/vite/src/toegangsspraak/` (plain JS, geen dependencies)

| Module | Rol |
|---|---|
| `woorden.js` | CamelCase ↔ woorden, lidwoord-heuristiek, NL-datums, slugs |
| `operatoren.js` | registers: vergelijkingen (met `typen` voor typebewaking), handelingen, plichten; `registreer*()` voor domeinprofielen (geo meegeleverd) |
| `parser.js` | tokenizer + recursive-descent parser → AST + `spans` (bronposities per element-soort); accepteert stelling- én bijzinsvolgorde; pad-shorthand; `padNaarVerwijzing`/`verwijzingNaarPad` |
| `renderer.js` | AST → canonieke tekst; bijzinsvorm na als/waarvan, stellingsvorm in opsommingen |
| `graaf.js` · `odrlApNlRegels.js` · `odrlExport.js` | De ene ODRL-export, met twee schrijfvormen uit dezelfde triples: Turtle en JSON-LD (`transformatie/jsonldSchrijver.js`). De oudere losse JSON-LD-export `odrl.js` (NLGov-termen) is hierin opgegaan (19-11). AST → ODRL in **Turtle volgens ODRL-AP-NL** en de ODRL Visualisation Note, in de transformatievorm graafbeeld → regelset → schrijver (zie `TRANSFORMATIES.md` §8). Verschil met `odrl.js`: elke regel, voorwaarde en plicht heeft een eigen IRI en een naam; elk label is de zinsnede uit de klare taal; rol en doel zijn verfijningen op de handeling (`apnl:rolAanvrager`, `odrl:purpose`); het register is een `partOf`-hiërarchie (een pad met delen eronder is `odrl:AssetCollection`, een blad `odrl:Asset`); geldigheid met `schema:validFrom`. De trace is het verliesrapport. Voorbeelden voor de ODRL-viewer van de werkgroep FTV: `authz/odrl-viewer-voorbeelden/` |
| `odrlNaarToegangsspraakRegels.js` · `odrlNaarBeleid.js` · `odrlImport.js` | De terugweg: **ODRL in Turtle (ODRL-AP-NL) → beleid in klare taal** (zie `TRANSFORMATIES.md` §8.1). Lezer, graaflaag en regelset geven een plan; de bouwer maakt daar de AST van. De export geeft de klare taal mee (`ts:brontekst`); de import neemt die over als ze hetzelfde zegt als de ODRL, en bouwt anders uit de structuur. Wat niet overkomt staat in het verliesrapport. Leest ook **ODRL van anderen** als concept (§8.2): eigen operanden, handelingen en partijen worden naar de taal gelezen, en het resultaat wordt nooit ongemerkt ruimer dan de ODRL |
| `bundel.js` | AST (geresolved) → **uitvoerbare beleidsbundel** (`omnium-toegangsbundel/1`) voor de PDP in de Go-API (`toegang/`): regels als data, gedekte registerpaden, voorwaarden als boom, betrokkene-paden volledig opgelost binnen de entiteit van de regel. Contract met de PDP: `testdata/toegang/*.bundel.json` + `vectoren.json`. Zie hieronder *Uitvoeren* |
| `metamodel.js` | veldindex over de schema-API-velden; keten-resolutie (verkorting, dubbelzinnigheids-fouten, metamodel-casing); typebewaking; `suggereerVanVormen`/`suggereerBases` |
| `editorSuggesties.js` | autocomplete-context: binnen-keten (span-vervanging), achterstevoren, vooruit (met lidwoord-meevervanging) |
| `voorbeeld.js` | canoniek voorbeeldbeleid (round-trip-anker) |

Daarnaast: `diagramprofielen/toegangsregel/` — het **toegangsregel-profiel**
op de generieke motor (vormentaal + ontleding-kleuren als profielstijl) met
`adapter.js` (AST → profielmodel → core-model, stabiele ids, layout-behoudende
merge), `terugweg.js` (diagram-model → tekst: de volledige round-trip),
`archimateKoppeling.js` (begrippen/grondslag/doel → Business object/rol,
Constraint, Goal + kruisverbanden), de diagramweergave
`studio/activities/ToegangDiagram.jsx` (zelfde vormen) én de motor-activiteit
`studio/activities/toegangsregelsActivity.jsx` (canvas + projectboom).
Menu Beleid: *Publiceer naar Modelleren* (layout blijft behouden), *Lees
terug uit Modelleren*, *Kruisverbanden registreren*, *Koppel aan ArchiMate*.
Ontwerp en stappenplan: `docs/plans/2026-07-24 Toegangsregel-profiel
(ontwerp).md`.

**Het doel is een ArchiMate Goal (2026-11-25).** `Doel:` in de kop van een beleid
verwijst naar een Goal in het ArchiMate-model (besluit Mark 23-11; plan
`docs/plans/2026-11-23 Doel als kruisverband naar ArchiMate Goal (voorstel).md`,
stap 1). `zoekDoel` in `archimateKoppeling.js` zoekt het Goal op naam
(hoofdletterongevoelig), of op uuid als het beleid een uuid noemt. De activiteit
Toegang toont de uitkomst als melding *Doel:* onder de tekst:

| Uitkomst | Melding | Gevolg |
|---|---|---|
| één Goal met een uuid | geen | het doel is gekoppeld |
| één Goal zonder uuid | het Goal heeft nog geen uuid | de binding blijft de naam |
| geen Goal | het doel staat niet in het ArchiMate-model | het doel is vrije tekst |
| meer dan één Goal met die naam | geef de Goals een eigen naam of noem de uuid | *Koppel aan ArchiMate* legt geen kruisverband |

De melding blokkeert niets: de bundel en de ODRL-export werken zoals voorheen.
*Koppel aan ArchiMate* hergebruikt het gevonden Goal en maakt bij een onbekende
naam nog steeds een nieuw Goal; bij een onbekende uuid of bij meer dan één Goal
maakt het niets en meldt het dat.

Nog niet gebouwd: de bundel en de ODRL-export binden nog op de tekst van het doel,
niet op de uuid (stap 2 van het plan). En `zoekDoel` kijkt in het ArchiMate-model
van het **eigen project**; Goals in een apart architectuurproject van de
organisatie vindt het nog niet.

Ontwerpkeuzes: LL(1)-achtige grammatica (één functie per regel), operatoren
als data (longest match; bijzins-grenswoorden afgeleid uit het register),
nesting via bullet-insprong uit de tokenizer, spans los van de AST (AST blijft
positie-onafhankelijk vergelijkbaar). Zie ontwerpdoc §12.1 voor het
activity-diagram.

### Uitvoeren — beleidsbundel en PDP (fase 1a, 12-10-2026)

Plan: `docs/plans/2026-10-12 Toegang op beleid — PAP, PDP en PEP (plan).md`. De Studio is de
PAP: zij parseert en resolveert het beleid en compileert het met `bundel.js`. De PDP is het
Go-package `toegang/` in de API (`LaadBundel`, `Beslis`, `ToegestanePaden`, en sinds 07-11
`Subschema`: per subjectprofiel een cache van wat zonder verzoekcontext al vaststaat — toegestaan,
geweigerd of voorwaardelijk; plan 2026-11-07 stap B); het parseert geen Toegangsspraak maar
evalueert de bundel. ODRL blijft het uitwisselformaat.

| Semantiek | |
|---|---|
| standaard | `weigeren` (default) of `toestaan` — kopregel `Standaard:`; geldt alleen binnen de reikwijdte |
| conflict | `verbod-wint` (default), `toestemming-wint` of `eerste-geldt` (volgorde = prioriteit) — kopregel `Bij conflict:`. De ODRL-export (ODRL-AP-NL, Turtle en JSON-LD) schrijft `odrl:prohibit`, `odrl:perm` of `ts:eersteRegel`, en standaard-toestaan als `ts:standaard` (`TRANSFORMATIES.md` §8.1) |
| dekking | een regel dekt zijn registerpad en alles eronder, per padsegment; `*` dekt alles |
| reikwijdte | het beleid geldt alleen voor de **entiteittypen die het noemt**: het eerste segment van elk gegevenspad, van toestemmingen én verboden (besluit Mark 24-11). `compileerBundel` schrijft ze als `reikwijdte` in de bundel; een oudere bundel zonder dat veld leidt ze bij het laden af. Over een type buiten de reikwijdte zegt het beleid niets: geen standaard, geen doelbinding, ook niet buiten de geldigheid; de gewone rol- en leestoegang beslist. Zo zet een beleid over persoonsgegevens het beheer- en inrichtingsdomein (gebruikers, formulier-, lijst- en weergavedefinities, referentielijsten) niet dicht. Een doorkijk vanuit een type binnen de reikwijdte (persoon → woonlocatie → adres) blijft onder het beleid via het contextpad. Een regel op `*` ("alle gegevens van de betrokkene") maakt de reikwijdte het hele register; de compiler meldt dat |
| subject | `null` = iedereen (ook anoniem); anders moeten alle kenmerken aanwezig zijn (hoofdletterongevoelig) |
| voorwaarden | drieweg: waar / onwaar / onbepaald. Kenmerken van de **aanvrager** zijn een gesloten wereld (ontbreken = leeg). Gegevens van de **betrokkene** en PIP-vragen (`bestaat`) zijn onbepaald zolang de PDP ze niet kent. Fail-closed: een toestemming met een onbepaalde voorwaarde geldt níet (staat dan in `Voorwaardelijk`), een verbod met een onbepaalde voorwaarde geldt wél |
| geldigheid | `geldigVanaf` (inclusief) en `geldigTot` (exclusief) van het beleid tegen het peilmoment |

**Een bundel maken** (er is nog geen PAP die publiceert; de API laadt bij het starten één
bundel uit `TOEGANG_BUNDEL`, een andere bundel = herstarten):

- *Studio:* activiteit Toegang › menu **Beleid › Exporteer beleidsbundel voor de API
  (TOEGANG_BUNDEL)…** — compileert tegen het schema van de API waarmee de Studio praat.
- *Terminal* (08-11, zelfde parser/resolver/compiler, kale Node, vanuit `web/vite`):

  ```
  node scripts/toegangsbundel.mjs beleid.toegangsspraak --api http://localhost:8080
  node scripts/toegangsbundel.mjs beleid.toegangsspraak --velden ../../testdata/toegang/np-loc-velden.json -o beleid.bundel.json
  ```

  Exitcode 1 bij parseer- of controle-meldingen (bv. een onbekend veld). Voor de vijf
  testbeleiden geeft het script exact de contractbundels in `testdata/toegang/`.

**Lokaal proberen:** start de API met `TOEGANG_BUNDEL=<pad>` (en `PORT`), bv. met
`testdata/toegang/openbaar.bundel.json`, en vraag `/full/<padnaam>`, een platte route of
`/graphql/playground`. Met `AUTH_ENABLED=false` is iedereen anoniem: dan werken alleen regels
voor iedereen. Regels per rol vragen `AUTH_ENABLED=true` + `JWT_SECRET` en een ingelogde
gebruiker; de PEP kent uit de JWT alleen `rol` (met rangorde) en `gebruikersnaam` — andere
kenmerken (afdeling, dienst, kanaal) komen er nog niet in. `TOEGANG_VOORAF=uit` vergelijkt met
het snoeien achteraf.

Tests: `node --test src/toegangsspraak/bundel.test.js` (compiler; `BIJWERKEN=1` schrijft de
bundels opnieuw) en `go test ./toegang/` (24 vectoren + benchmark, ± 0,4 µs per veldbeslissing,
17 ns uit het subschema).
**PEP op het leespad (fase 1b):** met `TOEGANG_BUNDEL=<bundel.json>` snoeit de API de
antwoorden van `/full`, de platte routes en GraphQL per veld (package `pep/`; zie
`docs/AUTH_DEVELOPER_GUIDE.md` §TOEGANG_BUNDEL). Beleidspaden = de veldpaden van de Studio (notatie: [`MODELPADEN.md`](MODELPADEN.md), Go-package `modelpad/`); in
een `/full`-antwoord valt het Hub+_Data-niveau `data` weg en zijn technische sleutels (`id`,
`opvoer`, `afvoer`, `rel_id`, `versie`, `*_id`) geen beleidspad. **Verzoekzijde (07-11, plan
"Toegangsspraak rechtstreeks uitvoeren" stap E):** voor GraphQL beslist de PEP vóór de query —
`toegang/afbeelder/` zet het document om in modelpaden, het subschema beslist per pad en de
selectieset wordt herschreven tot het toegestane deel (403 bij niets toegestaan of een filter op
een verboden veld); per record wordt alleen nog gesnoeid waar een voorwaarde over de betrokkene
speelt. **Residu naar SQL (08-11, stap C):** die voorwaarde over de betrokkene gaat als WHERE
mee in de lijst-query (`Bundel.Residu` → `dynql/residu.go`, één `EXISTS` per vergelijking, ook
door relaties heen), zodat telling en paginering kloppen en het snoeien per record alleen nog
nodig is als velden verschillende voorwaarden hebben. **REST (08-11, stap A'+E'):** dezelfde beoordeling vóór de query voor `/full` en de platte routes (403 als niets van de route mag; residu op lijst, telling en detail). `TOEGANG_VOORAF=uit` schakelt de GraphQL-herschrijving terug. Nog niet: de bundel als
bitemporeel register en publiceren vanuit de Studio (fase 1c), het schrijfpad (fase 2).

### Ingebouwd beleid, projectrechten en het schrijfpad (13-12-2026)

Besluiten Mark 12/13-12 (plan *Simulaties bewaren in het register* §4a–§4c).

- **Ingebouwd beleid.** Bundels in `pep/standaardbeleid/` (bron `.toegangsspraak` + gecompileerde
  `.bundel.json`) zitten in elke image. Een eigen beleid van de server (`TOEGANG_BUNDEL`) geldt
  ernaast. `toegang.Combineer` maakt er één bundel van die per pad doorverwijst. Een deel dat het
  type expliciet in zijn reikwijdte noemt, gaat vóór een deel voor het hele register. Zonder
  `AUTH_ENABLED` wordt het ingebouwde beleid niet geladen (dan mag iedereen alles).
  Eerste ingebouwde beleid: **"Simulatie volgt het project"** (domein `simulatie`).
- **Alleen waar het geldt.** Handlers vragen `pep.ActiefVoor(meta)`. Een type buiten elke
  reikwijdte gaat precies zoals zonder beleid: geen snoeien, selectief laden in GraphQL. Plumbing
  en bestanden gaan alleen dicht voor anoniem bij een eigen beleid van de server.
- **Projectrechten als kenmerken.** De aanvrager krijgt `leesprojecten`, `schrijfprojecten` en
  `beheerprojecten`: de Studio-projecten waarop hij minstens dat recht heeft (dezelfde regel als
  bij het openen van een project; `handlers/studio_project_kenmerken.go`). De lijsten worden
  30 s per gebruiker gecachet en gewist bij het opslaan van projecttoegang
  (`pep/projectkenmerken.go`). Regel: `als het project van de betrokkene een van de
  leesprojecten van de aanvrager is` → residu `project IN (…)`.
- **Relatie terug.** Een registerpad mag een stap `gerelateerde_<padnaam van de bron>` hebben,
  gelijk aan GraphQL, bv. `SimulatieModeldeel.gerelateerde_simulatie_runs.simulatie_run_kenmerken.project`.
  In Toegangsspraak: "het project van een van de simulatie runs van de betrokkene" (ODRL).
  - **SQL:** het residu wordt een EXISTS over de relatierij (secundaire kolom = het record) en de
    bron-entiteit (`dynql/residu.go`). Alleen als eerste stap, en precies één relatie van bron
    naar doel.
  - **Per record:** de PDP kan zo'n pad niet beslissen (onbepaald, dus verborgen); daar beslist
    het SQL-residu.
- **Bestaan en onderdelen.** Een route met alleen technische kolommen (de platte rij, of
  GraphQL `{ id }`) krijgt het residu van de entiteit als geheel. Een route van een onderdeel
  (GE, `_Data`, relatie) krijgt het residu van zijn hoofdentiteit, via de entiteit-id. Zo lekken
  id's en koppelingen niet.
- **Schrijfpad** (`handlers/registration_schrijfbeleid.go`). Per geraakte hoofdentiteit
  (`wijziging.entiteitnaam`/`entiteit_id`) en met de handeling van de registratie (registreren,
  corrigeren, ongedaan maken, of afvoeren als de registratie iets afvoert):
  - de stand vóór moet het toestaan als de entiteit al bestond. Bij ongedaan maken is dat vóór
    het terugdraaien;
  - de stand ná moet het toestaan bij registreren en corrigeren;
  - de toets is het residu als SQL in de transactie. Een weigering geeft 403 en draait alles
    terug. Een beheerder en een systeemaanroep worden niet getoetst.
- **Filteren** op een voorwaardelijk veld mag als zijn residu gelijk is aan dat van de hele
  entiteit (`pep.magFilteren`): het residu staat als WHERE op de query, dus het filter kiest alleen
  tussen records die je helemaal mag zien. Een veld met een eigen, strengere voorwaarde blijft dicht.
  Zie je van het type niets (residu onwaar, bv. nog geen enkel leesproject; ook een beheerder heeft
  alleen de projecten die bestaan), dan mag het filter ook: de lijst is leeg, geen 403.
- **Groepen met alleen technische velden** (een relatie zonder eigen gegevens, zoals draaide-op)
  blijven in het antwoord als het beleid het pad van de groep toestaat.
- **Rol per domein.** `/registratie/` en GraphQL-mutaties laten de laagste schrijfrol door
  (modelleur). De engine toetst per type de rol van zijn domein (`middleware.SchrijfRolVoorDomein`):
  bouwer, in `simulatie` modelleur (besluit Mark 13-12). Daarna beslist het beleid over het project.
  De generieke routes van een type doen hetzelfde. PATCH van een registratie blijft bouwer.
- **Geaccepteerd (Mark 13-12).** Een run mag naar elk bestaand modeldeel verwijzen (een modeldeel
  is gedeeld en herkend aan zijn hash). Wie een id kent of raadt, kan zijn eigen run eraan koppelen
  en ziet het modeldeel daarna. Wie dezelfde hash heeft, heeft de inhoud al.
- **Bestanden** van simulaties: eigen opslag en leesrecht via run of modeldeel; zie
  `docs/API_REFERENCE.md` §16.

### Studio-activiteit — `web/vite/src/studio/activities/toegangActivity.jsx`

Descriptor volgens het `dmnActivity`-patroon (Provider + Sidebar/Main/
Inspector, menu's via `menuBus`), `status: "concept"`. Editor op
`react-simple-code-editor` + Prism (eigen grammar); zinsontleding rendert de
parser-spans als gekleurde HTML (`toegangActivity.css`). Invoegingen lopen via
`document.execCommand("insertText")` zodat de undo-historie intact blijft.
De `ModelPicker` (gedeeld component) kreeg drie optionele props:
`focusVeldpad` (element-focus: openklappen + markeren + scrollIntoView, boom
blijft staan), `externeZoekterm` (gestuurd filteren) en `relatieDiepte`
(doorkijk over relaties, zie hieronder).

### Doorkijk over relaties in de modelboom

Beleidsketens lopen over registergrenzen heen: "de wijk van de woonlocatie van
de betrokkene" gaat van `NatuurlijkPersoon` via een relatie naar `Locatie` en
van daar naar `Gemeentedeel`. De modelboom stopte bij een relatie. `bouwModelTree`
(`modelpicker/modelTree.js`) heeft daarom de optie **`relatieDiepte`**: hoeveel
relatie-hops naar een andere entiteit meegenomen worden. De GE's van de
doel-entiteit komen als extra takken onder dezelfde entiteit, met een
samengesteld rolpad —
`NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk`. De
keten-verkorting in `metamodel.js` doet de rest; cycli worden afgekapt.

Default is 0 (het oude gedrag, voor alle andere activiteiten); de
toegang-activity zet 2, zowel voor de veldindex als voor de `ModelPicker`.
`modelpicker/veldenlijst.js` (`verzamelVelden`) bouwt de platte veldenlijst die
`maakVeldIndex` voedt. Zie `docs/demo-model-np-loc-org-geo.md`.

**De weg terug** (13-12): met de optie **`omgekeerdeRelaties`** hangen onder de doel-entiteit van
een relatie ook de gegevenselementen van de bron, met de rol `gerelateerde_<padnaam van de bron>`
(één stap, zonder verdere doorkijk). Default uit; de toegang-activity zet hem aan voor de
veldindex (resolutie en suggesties), nog niet voor de boom van de `ModelPicker`. Wie een bundel
buiten de Studio compileert, moet de veldenlijst op dezelfde manier bouwen.

### Tests & draaien

- Unit tests naast de code (`*.test.js`, Node test runner):
  `toegangsspraak.test.js` (grammatica, round-trip, ODRL),
  `odrlExport.test.js` en `odrlImport.test.js` (ODRL-AP-NL in Turtle, heen en terug),
  `metamodel.test.js` (resolutie, typebewaking, suggesties),
  `editorSuggesties.test.js` (contexten, span-vervanging, dubbele-de),
  `studio/activities/toegangDemoModel.test.js` (de FTV-demo-beleidstekst tegen
  het demo-model: nul controle-meldingen — zie `docs/demo-model-np-loc-org-geo.md`).
  Draaien: `npm test` in `web/vite` (of `node --import ./test/register-aliases.mjs --test src/toegangsspraak/*.test.js`).
- Editor: `npm run dev` → `/viz/react/studio` → menu *Ga naar* →
  Toegangverlening. Zonder draaiende Go-backend werkt alles behalve de
  metamodel-controle en de modelboom (schema-API `/api/schema/model/code`).
