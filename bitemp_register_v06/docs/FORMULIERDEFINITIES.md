# FormulierDefinities — naslag

Naslag voor het maken van formulieren op het register: de **FormulierDefinitie** (configuratiedomein),
de **layout** (`layout_json`), de **widgets**, en de twee manieren waarop een formulier gebruikt
wordt: een bestaand record bewerken, of een nieuw record opvoeren (ook anoniem, via het openbare
aanmeldformulier). Tegenhanger van `PUBLICATIE_TEMPLATES.md` (de WeergaveDefinitie).

In MVC-termen: de **FormulierDefinitie is de control** op het model — hoe je gegevens invoert.
De selectie (welke rijen) is een QueryDefinitie, de weergave een WeergaveDefinitie. Een widget
verandert de editor, nooit de data.

Achtergrond en ontwerpkeuzes: `docs/plans/2026-09-22 Aanmeldformulier CG PF als formulierdefinitie (analyse).md`
(§5 widgets, §9–11 wat gebouwd is).

## 1. De FormulierDefinitie

| GE | Velden | Betekenis |
|---|---|---|
| `Meta` | `naam`, `code`, `beschrijving`, `doeltype`, `status`, `is_standaard` | `code` = leesbare sleutel, zie §1.1. `doeltype` = de entiteit (bv. `Initiatief`); alleen `status = actief` telt. `is_standaard` = het formulier dat de bewerk-pagina van dat doeltype gebruikt. De `beschrijving` staat boven het openbare formulier, dus schrijf hem voor de invuller. |
| `Layout` | `layout_json`, `definitie_versie` | de boom van elementen, zie §2 |

**Let op:** `Meta` en `Layout` zijn (nog) *meervoudig* in het configuratiemodel. Wie een nieuwe
layout opvoert, moet de oude layout-hub afvoeren; anders zijn er twee actief (de frontend neemt
dan de laatst opgevoerde). Zie replay 17 en 19 voor het patroon (`afvoer layout {formulierdefinitie_id, rel_id}` + `opvoer layout`).

### 1.1 `code`: een leesbare sleutel in plaats van het id

Het id van een FD verschilt per instantie: "Nieuwe organisatie" is FD 3 op pf, maar lokaal iets
anders. Wie een formulier aanwijst met een id (in een layout, een link of een `.env`) wijst dus
per instantie iets anders aan. Daarom heeft `Meta` sinds 27-09-2026 een optioneel veld **`code`**,
bv. `nieuwe-organisatie`, `aanmelding-initiatief`, `voorbeeld-vormen-2`. Die code is op elke
instantie gelijk.

Overal waar een FD wordt aangewezen mag **het id óf de code** staan:

| Waar | Voorbeeld |
|---|---|
| `veld.nieuwFormulier` in een layout | `"nieuwFormulier": "nieuwe-organisatie"` |
| URL's | `inhoud.html#/t/initiatieven/nieuw?formulier=aanmelding-initiatief-vormen`, `aanmelden.html?formulier=aanmelding-initiatief` |
| Openbaar indienen | `POST /aanmelding/aanmelding-initiatief`, `OPENBARE_FORMULIEREN=aanmelding-initiatief,nieuwe-organisatie` |

De regels:
- Een waarde van **alleen cijfers is een id**, al het andere een code. Een code bestaat daarom
  uit kleine letters, cijfers en koppeltekens en is nooit alleen cijfers. De formuliereditor
  controleert dat.
- Een code hoort **uniek** te zijn per soort definitie. Dat wordt (nog) niet afgedwongen; bij een
  dubbele code wint in de backend de laatst opgevoerde.
- De keuzelijsten (*Invoer via*, *Bewerken via*) zetten de code in de URL als die er is, anders
  het id. Oude links met een id blijven dus werken.
- Code: frontend `shared/definitieSleutel.js` (`vindDefinitie`, `sleutelVan`, `isGeldigeCode`),
  backend `zoekFormulierDefinitie` in `handlers/aanmelding_handler.go`.
- Een bestaande instantie krijgt de codes met `scripts/geef_definities_code.py`, dat een replay
  schrijft met een nieuwe meta-versie per definitie (op naam) en `nieuwFormulier`-id's omzet
  naar codes. Nieuwe instanties krijgen de codes via de init-replays.
- De kolom komt in een bestaande database vanzelf. Bij het opstarten voegt de API elke kolom toe
  die wel in het model staat maar nog niet in de tabel (`ensureNieuweKolommen` in
  `dbsetup/createmodeltables.go`). Alleen PK- en `notnull`-kolommen slaat hij over.

Maken en bewerken: in de Studio (formuliereditor / formulierprofiel op de diagram-motor), in de
inhoud-editor als gewone configuratie-entiteit, of als replay (`replay files/registraties-replay-init-formulierdefinitie-*.json`).

## 2. De layout (`layout_json`)

Een boom van elementen. Code: renderer `web/vite/src/components/editor/CustomFormulierRenderer.jsx`,
editor-model `web/vite/src/formuliereditor/layoutModel.js`, profiel `web/vite/src/diagramprofielen/formulier/`.

### 2.1 Elementen

| `type` | Eigenschappen | Betekenis |
|---|---|---|
| `formulier` | `elementen[]` | de wortel |
| `groep` | `label`, `context`, `elementen[]` | sectie met kop. Een groep zonder zichtbare inhoud wordt niet getoond. |
| `rij` | `richting`, `elementen[]` | velden naast elkaar; geef velden een `breedte` (`50%`, `33%`, …) |
| `veld` | zie §2.2 | één invoerveld |
| `conditioneel` | `conditie {veld, op, waarde}`, `dan[]` | toon de inhoud alleen als de conditie waar is. `op`: `nietleeg`, `leeg`, `==`, `!=`. (Oudere vorm: `als: "veld == 'x'"`.) |
| `lijst` | zie §2.3 | herhaalbare sectie voor een **meervoudig** GE of een relatie |
| `stap` | `key`, `label`, `beschrijving`, `elementen[]` | een pagina (sinds 10-11, §2.6). Alleen direct onder `formulier`; heeft het formulier stappen, dan bestaat het helemaal uit stappen. |
| `invoegen` | `formulier` (code) | de elementen van een ander formulier op deze plek, opgelost bij het lezen (sinds 10-11, §2.6) |
| `tekst` | `tekst`, `soort`, `key` | een tekstblok: werkinstructie, waarschuwing, samenvatting (sinds 09-12, §2.7) |
| `knop` | `label`, `actie`, `key` | een knop met een eigen label (sinds 09-12, §2.7) |

### 2.2 Veld

| Eigenschap | Betekenis |
|---|---|
| `veld` | **veldpad** `ENT.rol.veld`, bv. `Initiatief.producten.naam` (rol = JSON-rolnaam). Binnen een `lijst` relatief: alleen de veldnaam (`schaal`). |
| `key` | stabiele sleutel van de vraag (sinds 10-11); leeg = de veldnaam. Component-sleutel in Open Formulieren, adres in de werkplaats; blijft gelijk als het label of het pad verandert. Uniek binnen het formulier. |
| `label` | eigen label; leeg = de veldnaam uit het model. Vraagnummers horen hier (`"1. Naam van het initiatief"`). |
| `verplicht` | `true` = verplicht, ook als het model het niet verplicht maakt (sinds 10-11). Alleen strenger: `false` op een veld dat het model verplicht maakt is een fout. |
| `elementId` | het Studio-id van het GE in het model, naast het veldpad (sinds 10-11). Het veldpad blijft de betekenis; loopt de naam van het element uit de pas met het pad, dan waarschuwt de lezer (naamtoets). Blijft gelijk in een branch. |
| `beschrijving` | helptekst onder het label |
| `uitleg`, `uitlegTekst`, `vormUitleg` | het (i)-rondje naast het label: een code uit de uitleglijst, een eigen tekst, en of de bediening van de vorm meekomt (§2.5). Ook op `groep` en `lijst`. |
| `breedte` | `50%`, `33%`, `25%`, `100%` (binnen een `rij`) |
| `widget` | zie §3; leeg = afgeleid uit het model |
| `readonly` | alleen lezen |
| `vasteWaarde` | het veld wordt **niet getoond**; de waarde gaat vast mee bij opvoeren. Binnen een lijst is het óók het **filter** van die lijst (§2.3). Voorbeeld: `Initiatief.aanmeldstatussen.status` = `nieuwe_aanmelding`. |
| `kopieerNaar` | één invoer, twee doelen: de waarde gaat ook naar dit volle pad. Voorbeeld: `Initiatief.planningen.startdatum` → `Initiatief.aanvang.datum` (de materiële aanvang). |
| `validatie` | eigen validatie van het veld, **aanvullend** op die van het datatype (§2.4): `{ pattern, minLength, maxLength, minimum, maximum, foutmelding, regels }`. Voor een bron zonder datatype, of om strenger te zijn dan het model; opheffen kan niet. |
| `nieuwFormulier` | alleen op de secundaire id van een **relatie naar een gewone entiteit** (bv. `organisatie_id`): de code of het id van een FormulierDefinitie waarmee de invuller een **nieuwe** doelentiteit aanmaakt, ingebed in dit formulier (§5). |

### 2.3 Lijst

| Eigenschap | Betekenis |
|---|---|
| `bron` | het meervoudige GE of de relatie, `ENT.rol` (bv. `Initiatief.bijdragen`, `Initiatief.initiatief_gemeenten`) |
| `label`, `beschrijving` | kop en helptekst |
| `elementen[]` | het sjabloon van één rij; velden relatief aan de bron |
| `min`, `max` | aantal rijen. `min` rijen worden altijd getoond; bij `max` verdwijnt *toevoegen*, bij `min` het verwijderkruisje. |
| `widget` | leeg = rijen; `meerkeuze` = zie §3 |

**Vaste waarde als filter.** Meerdere lijsten mogen dezelfde `bron` hebben. Elke lijst toont dan
alleen de rijen die bij haar vaste waarden passen, en voert nieuwe rijen op mét die waarden. Zo
worden:

- **vaste rijen**: drie lijsten op `Initiatief.bijdragen`, elk met `type_bijdrage` als vasteWaarde
  (*Wendbaarheid*, *Dienstverlening*, *Regie*) en `min = max = 1`;
- **dezelfde relatie per rol**: twee lijsten op `Initiatief.initiatief_gemeenten`, met `rol` =
  *Realiseert* resp. *Maakt gebruik van*.

Dit is dezelfde predicaattaal als het GraphQL-filter (`initiatief_gemeenten: { rol: { eq: "Realiseert" } }`).
Een rij waarin buiten de vaste waarden niets is ingevuld, wordt niet opgevoerd.

### 2.4 Validatie komt uit het datatype

Een veld wordt tijdens het invullen gecontroleerd volgens zijn **datatype** in het model: patroon,
lengte, normalisatie en regels (`checksum`, `formula`, `function`). Een BSN-veld doet dus de
11-proef, een IBAN-veld de mod-97-controle. Dat geldt overal: in inhoud, in een formulier en op
aanmelden. De server controleert hetzelfde (`model/validation.go`, `model/regels_eval.go`).

- **Code:** `shared/datatypeValidatie.js` roept de bestaande bibliotheek `umleditor/validatie`
  aan, die ook het paneel *Test invoer* van de metamodel-editor gebruikt. De datatypes komen van
  `/api/viz/schema/datatypes`; de koppeling zit in `validatieMeldingVoorVeld`.
- **Foutmelding:** de `foutmelding` van het datatype als die er is, anders de eerste fout.
- **Een `function` die de browser niet kent** keurt niets af: de server beslist.
- **Gedeelde testset:** `testdata/validatie/vectoren.json`. Go
  (`model/validatie_vectoren_test.go`) en JS (`shared/validatieVectoren.test.js`) halen dezelfde
  gevallen. Elk voorbeeld (`validatie.voorbeelden`) in het model telt als geldig geval.
  `testdata/validatie/datatypes.json` is een momentopname van de datatypes voor de JS-test;
  bijwerken met `UPDATE_GOLDEN=1 go test ./model -run TestValidatieDatatypesMomentopname`.
- **Normaliseren op de server** (sinds 27-09). De normalisatie van het datatype (bv.
  `uppercase_letters` bij NLPostcode) gebeurt ook op de server, vóór het controleren. De waarde
  wordt dan zo **opgeslagen**: `1234 ab` → `1234 AB` (`model/normalisatie.go`,
  `NormaliseerRepresentatie`). De browser toont de genormaliseerde vorm zodra je het veld verlaat.
  De testset bevat ook normalisatiegevallen.
- **Validatie-API.** `POST /api/valideer` normaliseert en controleert een waarde (of tot 200
  tegelijk) volgens een datatype, zonder te registreren. Dat is een vangnet voor clients die een
  regel niet zelf kunnen uitvoeren; zie `API_REFERENCE.md`.
- **Uniekheid.** Een veld kan in het model `uniek` zijn: `entiteit`, `domein` of `register`,
  gecontroleerd tegen de actuele stand. De `code` van formulier-, weergave- en lijstdefinities is
  uniek binnen de entiteit. Een botsing geeft een 422 met code `uniek`.

### 2.5 Uitleg bij een vraag: het (i)-rondje (sinds 28-09)

Naast het label van een vraag kan een **(i)** staan. Een klik (of Tab en Enter) toont de uitleg
eronder, en nog een klik (of Escape) sluit hem. De `beschrijving` is kort en altijd zichtbaar; de
uitleg is langer en verschijnt alleen op verzoek.

**Drie soorten uitleg, van drie eigenaren:**

| Soort | Waar | Voorbeeld |
|---|---|---|
| **Inhoud, herbruikbaar** | de **uitleglijst**: entiteit `Uitleg` (configuratiedomein). Het veld verwijst ernaar met `"uitleg": "<code>"`. | *Postcode: vier cijfers en twee letters.* Op elk formulier met een adres. |
| **Inhoud, alleen hier** | `"uitlegTekst": "…"` op het veld zelf. Gaat vóór de code. | *Alleen gemeenten die zelf meebouwen of meebetalen.* |
| **Bediening van de vorm** | ook de **uitleglijst**, als uitleg van **soort `vorm`** met code `vorm-<naam>` (bv. `vorm-nl-map`). Komt vanzelf mee bij elke vraag met die vorm; uitzetten met `"vormUitleg": false`. Ontbreekt hij in de lijst, dan de standaardtekst uit het vormenregister (`VORMEN[vorm].bediening`). | *Klik op een stip; pijltjes en spatie werken ook.* |

**De uitleglijst** (`/full/uitleggen`):
- **Meta:** `code` (uniek binnen de entiteit), `soort` (`inhoud` of `vorm`; leeg = inhoud), een
  interne `naam`, `beschrijving` en `status`. Alleen `actief` telt.
- **Soort `vorm`:** zo is ook de bediening content. Je kunt hem vertalen en aanpassen zonder de
  code te wijzigen, en hij heeft historie. De lijst wordt opgehaald zodra de layout een `uitleg`
  of een `vorm` bevat. Een vorm die alleen uit het datatype volgt (bv. `masked`) krijgt de
  standaardtekst.
- **Tekst**, één per taal: `taal` (nl, en, de, fr, fy), `titel` en `tekst`.

**Het adres is code + taal.**
- **Welke taal:** die van de pagina (`<html lang>`). Anders Nederlands, anders de eerste die er is.
- **Tekst:** eenvoudige markdown (vet, cursief, links, opsomming), veilig weergegeven
  (`publicatie/markdown.js`).
- **Schrijf voor de invuller (B1).**

**Waarom een losse lijst, en niet de beschrijving uit het model?** De beschrijving van een
attribuut in het model is de onderste laag (data), en vaak technisch. De uitleg is de vertaling
daarvan voor de invuller (inhoud). De lijst is herbruikbaar (hetzelfde adres op tien formulieren),
vertaalbaar, en **bitemporeel**: je ziet welke uitleg er stond toen iemand het formulier invulde.

**Een tekst wijzigen:** `Tekst` is meervoudig. Voer de oude tekst-rij af en een nieuwe op, in één
registratie. De oude versie blijft in de historie staan. Een `rel_id` op het opvoeren maakt bij
een meervoudig GE géén nieuwe versie van dezelfde rij, maar een extra rij (getest 28-09). Het script `scripts/maak_uitleg_correctie.py` doet dit in één stap. Het zoekt per code + taal
de actuele rij op bij een instantie, en maakt een replay met de afvoer en de opvoer (zie
`--help`).

**Toegankelijk:** een echte knop met `aria-expanded` en `aria-controls`, met een label *Uitleg
bij <vraag>*. Het paneel staat in de gewone leesvolgorde. Het werkt op mobiel en in de iframe,
dus het is geen tooltip die alleen bij aanwijzen verschijnt.

**Beheren:**
- **In de formuliereditor:** een code (met suggesties uit de lijst en een waarschuwing bij een
  onbekende code), een eigen tekst, en het vinkje *Bediening van de vorm tonen*.
- **De lijst zelf:** in de inhoud-editor onder *configuratie → Uitleg*.

**Code:**
- `shared/uitleg.js` (puur, getest);
- `hooks/useUitleggen.js` (haalt de lijst één keer per pagina op, en alleen als de layout ernaar
  verwijst);
- `components/editor/Uitleg.jsx`;
- `CustomFormulierRenderer` (legendes van groep en lijst) en `SchemaFormField` (velden).

**Model:** `docs/Model files (V3)/configuratie 2026-09-28 Uitleg — v3-model.json`.

**Proberen:**
1. Speel de replay `registraties-replay-init-uitleg-en-voorbeeldformulier-2026-09-28.json` af. Het
   formulier daarin heet sinds 05-10 *Aanmelding portfolio Common Ground* (code
   `aanmelding-portfolio`; op pf FD 10, het openbare aanmeldformulier):
   zes van soort inhoud en dertien van soort vorm (eerst gelijk aan het register; `vorm-nl-map`
   en twee inhoud-uitleggen ook in het Engels), plus het formulier.
2. Open `inhoud.html#/t/initiatieven/nieuw?formulier=aanmelding-portfolio`, of
   `aanmelden.html?formulier=aanmelding-portfolio` als het in `OPENBARE_FORMULIEREN` staat.

### 2.6 Uitbreidingen voor e-diensten (sinds 10-11)

De vorm van een e-dienstformulier is een gewone FormulierDefinitie (besluit Mark 10-11), in het
Studio-project. De inrichtingsgenerator leest hem (en maakt er het Open Formulieren-formulier en
formulier-neutraal van), de werkplaats bewerkt hem in de branch van de dienst.

> **Welk id?** In een project is het profiel **`formulierdiagram`** (het id van de activiteit,
> `studio/activities/formulierDiagramActivity.jsx`); operaties gaan dus naar store
> **`model:formulierdiagram`**. `formulier` is alleen het id van het *diagramtype* (de descriptor in
> `diagramprofielen/formulier/`). Een store `model:formulier` toont de Studio niet. De activiteit is
> `standaardVerborgen`, maar dat verbergt alleen het icoon in de activiteitenbalk: de projectboom
> toont de diagrammen gewoon in hun map.

Daarvoor kwam er bij, allemaal optioneel (oude definities blijven geldig):

- **`stap`**: een pagina. Omniums eigen renderer toont de stappen nog onder elkaar, als sectie met
  een kop; bladeren per stap komt later. De formuliereditor plaatst een nieuwe stap altijd onder de
  wortel.
- **`verplicht`, `key`, `elementId`** op een veld (§2.2).
- **vorm `bestand`** (§3.1): een upload. `vormConfig`: `accept` (MIME-typen), `maxBytes`,
  `resizeTo {width, height}` (afbeelding vooraf verkleinen) en `documentTitle` (titel bij de
  registratie). Sleutels Engels, zoals elke vormConfig (gedeeld contract met Imprint). Omniums
  renderer heeft nog geen upload en valt terug op een invoerveld.
- **`invoegen {formulier: <code>}`**: een sjabloon (bv. een algemeen aanvraagformulier) op deze
  plek. Het element wordt bij het **lezen** vervangen door de `elementen` van de wortel van dat
  formulier, niet bij het opslaan gekopieerd. Code: `shared/formulierInvoegen.js`
  (`losInvoegingenOp`, `invoegCodes`); `useFormulierDefinitie(s)` lost het op met de
  definities die al opgehaald zijn. Een cyclus, een onbekende code of een lege code is een fout;
  de renderer toont dan "niet ingevoegd". De preview in de formuliereditor lost (nog) niet op.
- **Conditie met een type**: `conditie.waarde` mag `true`/`false` of een getal zijn (een vinkje
  vergelijkt met `true`). Het profiel bewaart het type in `conditieWaardeType`.
- **`code` op het formulier** in het profiel (de `code` uit §1.1), zodat een e-dienst ernaar kan
  wijzen.

**Profiel en round-trip.** `diagramprofielen/formulier/adapter.js` kent al deze eigenschappen.
Wat het profiel niet kent (bv. `uitleg`, `validatie`, of iets van later) gaat als JSON in
`data.overig` mee en komt er ongeschonden weer uit: layout → model → layout is gelijk. Velden zijn
compartiment-regels van hun container (geen eigen element), met een `volgorde`-index; een vraag
verplaatsen is dus het bijwerken van één of twee containers.

**Waarden van buiten het formulier** (BSN uit DigiD, moment van indienen, referentie van Open
Formulieren) horen niet in de FD van een dienst: dat zijn instellingen van het doel (OF), in de
e-dienst. Voor een taakformulier ligt dat anders, zie §2.7: daar wijzen condities en teksten naar
procesvariabelen, dus die staan als (verborgen) veld in het formulier.

### 2.7 Taakformulieren (sinds 09-12)

Een **taakformulier** is het formulier van een behandelaar bij een taak in een proces (zoals de
form.io-formulieren van GZAC). Het is dezelfde FormulierDefinitie, met een paar uitbreidingen;
allemaal optioneel, een bestaand formulier verandert niet. Besluit Mark 09-12: het profiel wordt
uitgebreid, er komt geen apart form.io-profiel. Aanleiding: een meting door AI-INRICHTEN van 118
taakformulieren (1835 componenten); wat daar al paste (invoervelden, kolommen, groepen, lijsten,
bestand, tonen-als, verplicht) blijft zoals het was.

**Stand:** het profiel, de adapter (round-trip), de toets op de layout, de renderer en de
formuliereditor kennen dit. De lezer form.io → profiel staat in §2.8. Omnium voert zelf
geen taak uit: de renderer toont het formulier, het proces draait elders (GZAC).

**Renderer** (`CustomFormulierRenderer`):
- een veld met een bron bewaart zijn waarde in `values` onder zijn **adres** (`dossier:/advies/antwoord`);
  een conditie of een `{{…}}` wijst er met datzelfde adres naar;
- bindt het veld niet aan het model, dan is er geen velddefinitie en is het een tekstveld; bindt het
  wel, dan gelden vorm en validatie van het datatype;
- `verborgen` toont niets; `leesUit` geeft de beginwaarde zolang het veld zelf leeg is; een
  `afleiding` wordt berekend en is alleen-lezen (prop `gebruiker` voor de huidige gebruiker);
- een `knop` roept de prop `onActie(actie, element)` aan; zonder die prop doet hij niets.

**Formuliereditor:** knoppen *+ Tekst*, *+ Knop* en *+ Veld (dossier/proces)*; de inspector heeft
bij de definitie de *Soort*, en bij een veld *Bron*, het pad, *Lees uit*, *Verborgen* en de
*Afleiding* (JSON, getoetst tijdens het typen). E2e: `101-studio-taakformulier.spec.js`.

**Soort.** `soort: "taak"` op de wortel (`{ "type": "formulier", "soort": "taak", … }`); leeg is het
gewone formulier voor de invuller. De keten naar het e-dienstformulier (`fdNaarStappen`) slaat een
taakformulier over met de melding `FD-TAAK`.

**Bron van een veld.** Een veld bindt bij voorkeur aan een gegevenselement in het model (veldpad +
`elementId`). Kan dat (nog) niet, dan volstaat een bron met een pad (Mark 09-12: "als het te binden
is aan het model, is dat natuurlijk beter; als dat niet kan, is alleen een sleutel goed en kan het
later eventueel gemapt worden").

| Eigenschap | Betekenis |
|---|---|
| `bron` | leeg = het model. `dossier` = een pad in het dossier (het JSON-document van de zaak). `proces` = een procesvariabele. |
| `bronPad` | het pad in het dossier (`/adviesvraag/antwoord`) of de naam van de procesvariabele (`huidigeGebruiker`). Verplicht bij een bron. |
| `veld`, `elementId` | met een bron **niet verplicht**. Een dossierveld zonder binding geeft een **waarschuwing** ("niet gebonden aan een gegevenselement"), geen fout: zo blijft zichtbaar wat nog gebonden moet worden. Is het dossierschema als model ingelezen, dan komen `veld` en `elementId` erbij; `bron`, `bronPad` en `key` blijven gelijk. Een procesvariabele bindt nooit. |
| `leesUit` | een **adres** waar het veld zijn beginwaarde leest, als dat een andere plek is dan waar het schrijft. |
| `verborgen` | het veld draagt een waarde mee en wordt niet getoond (meestal een procesvariabele waar een conditie naar wijst). Anders dan `vasteWaarde`: de waarde komt van buiten. |
| `afleiding` | de waarde wordt berekend; zie hieronder. |

Een **adres** is de verwijzing als één tekst: `dossier:/adviesvraag/antwoord`,
`proces:huidigeGebruiker`, of een kaal veldpad (`Zaak.advies.antwoord`).

**Afleiding: een vaste set, geen code.** JavaScript uit een bronformulier komt het model niet in.

| `soort` | Verder | Betekenis |
|---|---|---|
| `samenvoegen` | `delen: [adres, …]`, `scheiding` | de waarden achter elkaar (voornaam + achternaam) |
| `huidigeGebruiker` | `eigenschap` | wie het formulier invult |
| `datumPlus` | `dagen`, `vanaf` (adres; standaard vandaag) | een datum plus een aantal dagen |

Wat een bronformulier meer doet (eigen validatie in code, een veld onder voorwaarde verplicht of
uitgeschakeld), vertaalt een lezer niet: dat gaat ongewijzigd mee in `overig`, zoals elke onbekende
eigenschap (§2.6). Een patroon of een proef (BSN) hoort in het datatype (§2.4) en volgt zodra het
veld aan het model bindt.

**Tekstblok** (`tekst`): `tekst` is eenvoudige markdown (zoals de uitleg, §2.5); `soort` is leeg,
`instructie` of `waarschuwing`. `{{adres}}` vult een waarde in: alleen een adres, geen expressie
(de toets waarschuwt bij iets anders). In het profiel is dit het elementtype `tekst`; de `notitie`
hoort bij het diagram en komt niet in de layout.

**Knop** (`knop`): `label` en `actie` (`indienen` is de standaard, `opslaan`, of een eigen sleutel
die het proces kent).

**Voorbeeld:**

```json
{ "type": "formulier", "soort": "taak", "elementen": [
  { "type": "tekst", "soort": "instructie", "tekst": "Beoordeel het advies van {{dossier:/advies/auteur}}." },
  { "type": "veld", "bron": "proces", "bronPad": "behandelaar", "verborgen": true,
    "afleiding": { "soort": "huidigeGebruiker" } },
  { "type": "veld", "bron": "dossier", "bronPad": "/advies/antwoord", "key": "antwoord",
    "label": "Antwoord", "verplicht": true, "leesUit": "dossier:/adviesvraag/concept" },
  { "type": "knop", "label": "Advies geven", "actie": "indienen" }
] }
```

**Code:** `shared/formulierBron.js` (bron, adres, afleiding, plaatshouders; puur, getest),
`diagramprofielen/formulier/` (profiel en adapter), `formuliereditor/layoutModel.js` (`valideer`),
`transformatie/fdFormulier.js` (`FD-TAAK`, `FD-BRON`, `FD-VERBORGEN`).

### 2.8 Lezer: form.io → taakformulier (sinds 09-12)

Een form.io-formulier (zoals de taakformulieren in een GZAC-pakket, `*.form.json`) is in te lezen
als taakformulier. In de Studio: *Formulier-diagram → Importeer form.io-formulier (.form.json)…*.
Code: `diagramprofielen/formulier/formioNaarLayout.js` (de lezer, puur) en `importFormio.js` (het
bestand eromheen); test `formioNaarLayout.test.js` met een zelf opgesteld formulier.

    form.io-JSON ─ formioNaarLayout ─▶ layout (soort "taak") ─ adapter ─▶ formulier-profiel

**De lezer gooit niets weg.** Wat de layout kent, wordt vertaald. Wat hij niet kent, blijft met
zijn form.io-naam op het element staan en reist via de adapter mee in `overig` (§2.6). Het
oorspronkelijke type staat altijd in `formioType`. Ruis van de formulierbouwer (`tableView`, `id`,
`data-testid`, standaardwaarden) komt niet mee. De naam van het formulier is de bestandsnaam zonder
`.form.json`; dat is ook de `code`, zodat een taak in een proces hem terugvindt.

**Waar een waarde woont** (Valtimo):

| In form.io | In de layout |
|---|---|
| sleutel `a.b` (ook een kale sleutel) | `bron: "dossier"`, `bronPad: "/a/b"` |
| sleutel `pv.naam` of `pv:naam` | `bron: "proces"`, `bronPad: "naam"` |
| sleutel `doc:/a/b` | `bron: "dossier"`, `bronPad: "/a/b"` |
| `properties.targetKey` (`doc:/…`, `pv:…`) | wint van de sleutel |
| `properties.sourceKey` (`doc:/…`, `pv:…`) | `leesUit`, als het een andere plek is dan waar het veld schrijft |
| een `container` | zijn sleutel staat vóór die van zijn kinderen |

De `key` van het veld is de volledige form.io-sleutel. Geen enkel veld bindt bij het lezen aan het
model; de toets waarschuwt dus bij elk dossierveld ("niet gebonden"). Binden kan later, met dezelfde
`key`.

**Vertaald:**

| form.io | layout |
|---|---|
| `textfield`, `email`, `phoneNumber`, `number`, `currency`, `datetime`, `checkbox` | `veld` (het type staat in `formioType`) |
| `textarea`, `radio`, `select`, `selectboxes`, `documenten-api-file`/`file` | `veld` met vorm `text-area`, `radio-group`, `combobox`, `checkbox-group`, `bestand` |
| `hidden` | `veld` met `verborgen` |
| `validate.required`, `disabled`, `description`, `tooltip` | `verplicht`, `readonly`, `beschrijving`, `uitlegTekst` |
| `validate.pattern`, `minLength`, `maxLength`, `min`, `max`, `customMessage` | `validatie` |
| `columns` | `rij`; een kolom met één veld geeft dat veld een `breedte`, met meer een `groep` |
| `fieldset`, `panel`, `container` | `groep` |
| `datagrid` | `lijst` met als `bron` een adres (`dossier:/a/b`), de velden relatief |
| `htmlelement`, `content` | `tekst` (HTML → eenvoudige markdown; `alert-warning`/`-danger` → waarschuwing, `alert-info` → instructie) |
| `{{ data.a?.b }}` in een tekst | `{{dossier:/a/b}}` |
| `button` | `knop`; indienen (ook via `form.submit()` in code) → `actie: "indienen"` |
| `conditional {when, eq, show}` | `conditioneel` eromheen; buren met dezelfde conditie delen één blok |

**JavaScript: alleen vaste vormen.** Code komt niet als betekenis het model in. De lezer herkent
een handvol vormen op de letter en vertaalt die:

| In het formulier | Wordt |
|---|---|
| `show = data.x !== null && data.x !== undefined && data.x !== ''`, `show = !!data.x && String(data.x).trim().length > 0`, `show = data.x` | conditie `nietleeg` (bij een vinkje: `== true`) |
| `show = data.x == 'waarde'` (ook `===`, `!=`, `!==`) | conditie `==` of `!=` |
| `Formio.getUser()` → `user.name`/`user.email`, `token.name`/`token.email` | afleiding `huidigeGebruiker` |
| `[data.a, data.b].filter(Boolean).join(' ')` | afleiding `samenvoegen` |
| `moment().add(3, 'days')…` | afleiding `datumPlus` |
| `new Date().toISOString()` | afleiding `datumPlus` met 0 dagen. Het tijdstip valt weg; de code blijft er daarom bij |

Een beginwaarde in code (`customDefaultValue`) wordt alleen een afleiding als de invuller het veld
niet kan wijzigen (verborgen of alleen-lezen); anders is het geen berekende waarde.

**Niet vertaald, wel bewaard** (elk met een melding in het verslag):

- ander JavaScript: tonen-als met `||` of meer velden, berekeningen, eigen validatie (`FORMIO-JS`);
- een expressie in een tekst die geen kaal data-pad is, zoals een datumopmaak of een keuze met
  `? :` (`FORMIO-TEKST-EXPRESSIE`); de tekst blijft staan zoals hij er stond;
- `logic`: verplicht of uitgeschakeld onder voorwaarde (`FORMIO-LOGICA`);
- een keuzelijst uit een API of uit code (`FORMIO-KEUZELIJST`); de vaste keuzes (`values`) van
  een `radio` of `select` staan in `overig`, want een veld zonder binding heeft geen keuzelijst
  uit het model;
- een `sourceKey` met een ander voorvoegsel dan `doc:` of `pv:`, zoals `zaak:` en `case:`
  (`FORMIO-BRON`);
- een `conditional` zonder vergelijkwaarde (`FORMIO-CONDITIE`).

**Open punten:**
- een `lijst` met een adres als bron (`FORMIO-LIJST`) is een keuze van de lezer; de renderer toont
  hem nog als een lijst op een relatie uit het model;
- het veldtype van een ongebonden veld (getal, datum, vinkje) en zijn keuzes hebben geen plek in
  de layout; de renderer toont zo'n veld als tekstveld tot het aan het model bindt;
- formulieren met stappen (`display: "wizard"`) komen op één pagina (`FORMIO-WEERGAVE`);
- de koppeling taak → formulier uit een GZAC-pakket (`process-link`) leest deze lezer niet: dat
  hoort bij een lezer voor het hele pakket.

**Meting** (09-12, 118 taakformulieren uit 12 pakketten van de GZAC exchange, 1835 componenten):
alle 118 gelezen, geen fout van de toets, en layout → profiel → layout geeft bij alle 118 hetzelfde.
Van de 380 eenvoudige tonen-als-condities zijn er 372 vertaald, van de 155 in JavaScript 116. Van
de 126 berekeningen in code werden er 78 een afleiding (30 daarvan zijn het moment van invullen,
waar het tijdstip wegvalt). 176 expressies in teksten bleven staan.

### 2.9 Vullen via de MCP, en een vaste id per veld (sinds 17-12)

De MCP-tool `formulier_vullen` (dienstenmodule 4b) laat een agent een formulier in het
Studio-project lezen en vullen, in de layout van §2. Code: `diagramprofielen/formulier/formulierVullen.js`
(puur, getest); de MCP-kant in `tools/omnium-mcp/model.mjs`.

- **Lezen:** zonder `layout` komt de huidige layout terug, met een `id` per onderdeel.
- **Vullen:** de layout beschrijft het hele formulier. Wat er niet in staat gaat weg en wordt genoemd.
  Standaard een voorstel; met `toepassen` één wijziging. Het formulier zelf maak je eerst met
  `model_wijzigen`.
- **Controle:** het type en de plek van elk onderdeel, de toets van de formuliereditor (`valideer`),
  veldpaden tegen het canonieke model van het project, en of condities en `{{…}}` naar een veld in het
  formulier wijzen. Met fouten gaat er niets naar de server.
  De veldpaden komen uit het model in het project zelf, niet uit het register. (Tot later op 17-12 mislukte
  vullen zodra het project een canoniek model had; de tests hadden er geen.)

**Vaste id.** Een veld is een regel op zijn onderdeel en had geen id: naam en `key` mogen allebei
wijzigen, en `key` is niet verplicht. `formulier_vullen` geeft elk veld daarom een **uuid**
(`data.uuid`), zoals een veld van het canonieke model; de kruisverbanden op een veld, het samenvoegen
per veld en het klembord gebruikten die al. Geef bij een wijziging de `id` mee, dan blijft het hetzelfde
veld met een andere key, een ander label of op een andere plek. De uuid staat niet in de layout en komt
dus niet in een artefact. Voegen MAIN en een branch een veld met dezelfde key toe, dan is dat bij het
samenvoegen een zichtbaar conflict. Een veld dat alleen met de hand in de Studio is gemaakt, krijgt zijn
uuid pas bij de eerste keer vullen; alle talen automatisch is het plan *Uuid voor de elementen van alle
talen* (18-11).

Een kruisverband op een veld blijft bij dat veld, ook als het naar een ander onderdeel verhuist: het
wordt op zijn uuid in de hele taal gezocht (`studio/koppelDeel.js`, `zoekUiteinde`). Haal je het veld
weg, dan raakt het verband los; `formulier_vullen` noemt dat vooraf.

## 3. Widgets

Zonder `widget` kiest de renderer op basis van het model (`web/vite/src/components/editor/SchemaFormField.jsx`):

| Veld in het model | Standaardwidget |
|---|---|
| tekst / getal / datum | invoerveld (datum: datumkiezer); prefix/suffix uit het datatype (bv. €) |
| `LangeTekst`-datatype | tekstvak |
| enum | keuzelijst |
| enum met datatype `EnumLijst` (bv. `CG_laag`: `"Laag 1;Laag 2"`) | vinkjes: meer uit een lijst, opgeslagen in één veld (ook `image-map`, `button-group`) |
| boolean | radio *Ja / Nee / (leeg)* |
| verwijzing naar een **referentielijst-item** (Gemeente, Domein, ApiStandaard) | zoekende combobox, server-side (`RefCombobox`) |
| secundaire id van een relatie naar een **gewone entiteit** (Organisatie) | zoekende combobox over de bestaande records (`EntiteitCombobox`), met *＋ Nieuwe …* als `nieuwFormulier` gezet is |

Expliciet te kiezen op een **veld**:

| `widget` | Effect |
|---|---|
| `radio` | enum als radiogroep (schaal 1–4, producttype) |
| `textarea` | meerregelig tekstvak |
| `json`, `markdown` | code-editor met syntaxkleuring (voor configuratievelden) |

Op een **lijst**:

| `widget` | Sjabloonveld | Effect |
|---|---|---|
| *(leeg)* | willekeurig | een blok per rij, met *toevoegen* en ✕ |
| `meerkeuze` | één **enum**-veld | een checkbox per optie; elk vinkje is een rij |
| `meerkeuze` | één **referentielijst**-veld | chips met een zoekveld (`RefMeerkeuze`): typen, kiezen, ✕ haalt weg |

Bij `meerkeuze` telt het eerste sjabloonveld zonder vasteWaarde als het keuzeveld; vaste waarden
van de lijst gaan mee in elke rij (bv. `rol` = *Realiseert* + chips van gemeenten).

### 3.1 Vorm (opvolger van `widget`)

`widget` wordt **`vorm`** (+ `vormConfig`): de scheiding tussen de *inhoud* (invoersoort: één/meer
uit een lijst, tekst, …, volgt uit het model) en de *vorm* (hoe het eruitziet). Vormnamen zijn een
met Imprint gedeelde woordenlijst: `radio-group`, `text-area`, `checkbox-group`, `combobox`, en
nieuw `image-map` (klikbare gebieden op een afbeelding, op een veld én op een lijst) en
`rating-grid` (matrix: per rij één keuze uit dezelfde schaal, op een lijst) en `button-group`
(knoppenvlak, één of meer uit een lijst, met sorteerwissel).

Sinds 27-09 een bibliotheek van 22 vormen, elk met een configSchema:
- keuzekaarten, kaart van NL, schakelaar, schuif, draaiknop, stappenbalk;
- sorteren in manden;
- op een **groep**: `period` en `address-search`;
- alleen weergave: `scale-bars`, `chips`.

Bekijk ze op `vormen.html`. In de Studio kies je de vorm in de inspector (gefilterd op wat bij
het veld past), met de vormConfig als JSON die tegen het schema wordt gecontroleerd. Details:
ontwerp §7e. De oude
`widget`-waarden blijven als alias werken. Zie `docs/plans/2026-09-26 Invoersoort en vorm (ontwerp).md`.

## 4. Gebruik: bewerken en nieuw

| | Bewerken | Nieuw (ingelogd) | Nieuw (openbaar) |
|---|---|---|---|
| Waar | `inhoud.html#/t/<padnaam>/<id>` — de FD met `is_standaard`, of een andere actieve FD via `?formulier=<id of code>` (keuzelijst *Bewerken via*) | `inhoud.html#/t/<padnaam>/nieuw?formulier=<id of code>` (keuzelijst *Invoer via*) | `aanmelden.html?formulier=<id of code>` |
| Code | `EntiteitFormulier` + `customFormMapping.bouwCustomWijzigingen` | `NieuwFormulierPagina` + `nieuwFormulierMapping.bouwNieuwWijzigingen` | idem, `openbaar`-modus |
| Registratie | `POST /registratie/` met de gewijzigde GE's | `POST /registratie/`, één registratie: entiteit, aanvang, GE's, een opvoer per lijstrij | `POST /aanmelding/<id of code>` |
| Id | bestaand | plaatshouder `$nieuw.<entiteit>`; de server kent het id toe (`toegekendeIds`) | idem |
| Verplicht | direct gemeld | pas na aanraken of na een klik op *Verzenden* | idem |

**Openbaar indienen** (`handlers/aanmelding_handler.go`, `API_REFERENCE.md` §8) werkt alleen voor
FD's waarvan het id of de code in de omgevingsvariabele `OPENBARE_FORMULIEREN` staat: een formulier openbaar maken is een
besluit van de beheerder van de instantie, geen FD-instelling. De server dwingt af: alleen opvoeren,
alleen op plaatshouder-id's (nooit schrijven op bestaande records), alleen het doeltype en de
doeltypen van subformulieren, de `vasteWaarde`s uit de layout (een gemanipuleerde status wordt
overschreven), bron `aanmeldformulier`, rate-limit per IP. In een iframe (of met `&embed=1`)
verdwijnt de kop.

### 4.1 Handleiding: een formulier invullen of openstellen

Er zijn twee ingangen naar hetzelfde formulier:

| Wie | Link | Schrijft via | Voorwaarde |
|---|---|---|---|
| **Ingelogd** (beheerder, redacteur) | `/viz/react/inhoud.html#/t/<entiteiten>/nieuw?formulier=<id of code>` | `POST /registratie/` (eigen account) | FD actief; account met schrijfrecht |
| **Anoniem** (iframe, bv. Pleio) | `/viz/react/aanmelden.html?formulier=<id of code>` | `POST /aanmelding/<id of code>` | FD actief **én** in `OPENBARE_FORMULIEREN` |

Een formulier dat niet openbaar is, kun je dus altijd zelf gebruiken als je ingelogd bent, via
de eerste link. Voorbeeld op pf: het AI-voorbeeld (FD 9, `voorbeeld-ai-assist`, doeltype
Initiatief) staat op `…/viz/react/inhoud.html#/t/initiatieven/nieuw?formulier=voorbeeld-ai-assist`.
Via `aanmelden.html` krijg je voor zo'n formulier altijd 403 ("niet opengesteld voor openbare
indiening"), ook als je ingelogd bent: die pagina schrijft altijd anoniem.

**Een formulier openstellen** (een besluit van de beheerder van de instantie):

1. Zorg dat de FD een `code` heeft en `status` actief. Gebruik in de lijst liever de code dan het
   id: de code is op elke instantie gelijk, het id niet.
2. Zet de code (of het id) in `OPENBARE_FORMULIEREN`, komma-gescheiden, en herstart de API (de
   lijst wordt bij de start gelezen; het logboek meldt `openbare formulieren (POST /aanmelding/:id): …`).
   - **pf** (`pf.common-ground-lab.nl`): de regel staat in `/srv/omnium-pf/.env`, bv.
     `OPENBARE_FORMULIEREN=2,aanmelding-portfolio`; daarna `pf.sh deploy` (maak eerst een
     predeploy-dump). Zonder regel geldt `2` (`docker-compose.pf.yml`). Zie `VPS_DEPLOYMENT.md`.
   - **Andere instanties** (app, Fundament): de omgevingsvariabele van de API-container; zie
     `.env.example`.
3. Controleer zonder een record te maken: een lege anonieme indiening
   `curl -X POST <host>/aanmelding/<code> -H 'content-type: application/json' -d '{}'` geeft nu
   **400** ("de aanmelding bevat geen nieuwe …") in plaats van **403**. Open daarna de
   `aanmelden.html`-link in een privévenster.

**Sluiten** gaat andersom: de code uit de lijst halen en de API herstarten. Ingelogd blijft het
formulier gewoon bruikbaar.

Let op: anoniem indienen is iets anders dan anoniem lezen. Keuzelijsten in een openbaar formulier
(bv. organisaties) lezen via de gewone leesroutes; met `LEESTOEGANG=documenten` zijn die voor
anonieme bezoekers dicht (BACKLOG §44).

## 4a. LijstDefinitie: het overzicht vóór het formulier

Een FormulierDefinitie is het detail. Een **LijstDefinitie** (configuratiedomein, sinds 27-09)
is het overzicht in de inhoud-editor: welke kolommen, welke sortering, en met welk formulier een
rij opent. Zonder lijstdefinitie blijft het overzicht automatisch: ID, het weergaveveld per GE,
en aanvang/einde.

| GE | Velden | Betekenis |
|---|---|---|
| `Meta` | `naam`, `code`, `beschrijving`, `doeltype`, `status`, `is_standaard` | zoals bij de FormulierDefinitie; de actieve standaard wordt het overzicht van dat doeltype |
| `Lijstconfig` (enkelvoudig) | `lijst_config_json`, `formulier`, `formulier_kiesbaar`, `definitie_versie` | zie hieronder |

- **`lijst_config_json`** heeft hetzelfde formaat als de tabelconfig van een WeergaveDefinitie:
  `{ kolommen: [{ veldpad, label, breedte, sorteerbaar, filterbaar }], standaardSortering: { veld, richting }, rijenPerPagina }`.
  De veldpaden worden ook op dezelfde manier opgelost (`publicatie/publicatieData.js`
  `resolveVeldpad`).
- **`formulier`** is de code (of het id) van de FormulierDefinitie waarmee een rij opent, via
  `?formulier=`. Leeg betekent de standaard van het doeltype.
- **`formulier_kiesbaar`** (boolean) bepaalt of de gebruiker daarna via *Bewerken via* een ander
  actief formulier mag kiezen. Het formulier hierboven is dan alleen de standaardkeuze. Staat hij
  uit, dan verdwijnt de keuzelijst.
  Sinds studio 0.51.0 (01-12-2026) toont de detailpagina dan **alleen het formulier**: geen samenvattingskaart en
  geen GE-blokken met *Wijzigen / Corrigeren / Beëindigen*, alleen *Opslaan*. *Terug naar
  overzicht* gaat terug naar dezelfde lijst. Bedoeld voor wie één soort gegevens bijhoudt, zoals de
  mijlpalen van de tijdlijn (`replay files/registraties-replay-init-lijstdefinitie-mijlpalen-common-ground-2026-11-30.json`,
  code `mijlpalen-common-ground`). Alle gegevenselementen blijven bereikbaar via de lijst *automatisch*.
  Wil je ook het zijmenu kwijt, gebruik dan de **kale stand**: `inhoud.html?kaal=1#/t/mijlpalen`
  (smalle balk met alleen logo en gebruiker; navigeren houdt de stand vast). Rechten alleen op één
  gegevenstype kunnen nog niet: zie BACKLOG AUTH6. Tot dan: geef het account de rol **bouwer** (de
  inhoud-editor en `POST /registratie/` vragen die; *modelleur* is niet genoeg) en beperk het met
  `REGISTRATIE_SCHRIJFFILTER="<account>=mijlpaal*"` in de `.env` van de instantie (op pf doorgegeven
  in `docker-compose.pf.yml`; zie AUTH_DEVELOPER_GUIDE, *Schrijffilter per account*). Dan mag het
  account alleen Mijlpaal-typen registreren en krijgt elke andere schrijfroute 403.
- **In de inhoud-editor** staat boven het overzicht een keuzelijst *Lijst*:
  - `?lijst=<code of id>` kiest een lijst;
  - `?lijst=automatisch` geeft het automatische overzicht;
  - een rij opent met `?formulier=<code>&lijst=<code>`.
- **Code:** `hooks/useLijstDefinitie.js`, `shared/lijstDefinities.js` (puur, getest),
  `RepresentatieTabel.jsx`, `EntiteitFormulier.jsx`.
- **Voorbeelden** in `replay files/registraties-replay-init-lijstdefinities-2026-09-27.json`:
  - Formulierdefinities, Weergavedefinities en Lijstdefinities: naam, code, doeltype, status en
    standaard, zonder de JSON;
  - Organisaties: opent met `nieuwe-organisatie`.
- **Model:** `docs/Model files (V3)/configuratie 2026-09-27 LijstDefinitie — v3-model.json`. De
  Studio haalt hem op via de API.
- **Later:** een WeergaveDefinitie kan naar een LijstDefinitie verwijzen in plaats van een eigen
  tabelconfig te hebben; het formaat is al gelijk.
- **Nog niet:** *+ Nieuw* vanuit een lijst gebruikt het formulier van de lijst nog niet.

## 5. Nieuwe doelentiteit vanuit een relatie (`nieuwFormulier`)

Op de secundaire id van een relatie naar een gewone entiteit, bv. `organisatie_id` in
`Initiatief.initiatief_organisaties`. De combobox toont onderaan *＋ Nieuwe organisatie "zoekterm"*.
Kiest de invuller die, dan verschijnt de sub-FD ingebed (de zoekterm is dan al de naam), en voert
de registratie de nieuwe organisatie met een plaatshouder-id vóór de relatie op
(`registration_plaatshouders.go`).

`nieuwFormulier` is de code (aanbevolen, bv. `"nieuwe-organisatie"`) of het id van de sub-FD, zie §1.1.

Regels:
- **Maak-diepte 1**: in een ingebed formulier kan de invuller relaties kiezen, maar niet zelf weer
  een nieuwe entiteit aanmaken.
- Alleen voor gewone entiteiten; referentielijst-items zijn beheerde lijsten en niet aanvulbaar.
- De sub-FD moet actief zijn en het juiste doeltype hebben; bij openbaar indienen worden alleen
  de doeltypen van zulke sub-FD's toegelaten.

## 6. Voorbeeld

Uit FD 2 *Aanmelding initiatief* (replay 16, 17, 19):

```json
{ "type": "formulier", "elementen": [
  { "type": "groep", "label": "Product", "elementen": [
    { "type": "veld", "veld": "Initiatief.producten.naam", "label": "1. Naam van het initiatief" },
    { "type": "veld", "veld": "Initiatief.producten.type", "widget": "radio", "label": "2. Type product" },
    { "type": "conditioneel", "conditie": { "veld": "Initiatief.producten.type", "op": "==", "waarde": "Toepassing" },
      "dan": [ { "type": "veld", "veld": "Initiatief.producten.pitch", "widget": "textarea", "label": "5. Pitch" } ] }
  ]},
  { "type": "lijst", "bron": "Initiatief.initiatief_gemeenten", "label": "8. Gemeenten die realiseren", "widget": "meerkeuze",
    "elementen": [ { "type": "veld", "veld": "rol", "vasteWaarde": "Realiseert" }, { "type": "veld", "veld": "gemeente_id" } ] },
  { "type": "lijst", "bron": "Initiatief.initiatief_organisaties", "label": "13. Contactorganisatie", "min": 1, "max": 1,
    "elementen": [ { "type": "veld", "veld": "rol", "vasteWaarde": "Contactorganisatie" },
                   { "type": "veld", "veld": "organisatie_id", "nieuwFormulier": "3" } ] },
  { "type": "lijst", "bron": "Initiatief.bijdragen", "label": "Regie", "min": 1, "max": 1,
    "elementen": [ { "type": "veld", "veld": "type_bijdrage", "vasteWaarde": "Regie" },
                   { "type": "veld", "veld": "schaal", "widget": "radio" },
                   { "type": "veld", "veld": "toelichting", "widget": "textarea" } ] },
  { "type": "groep", "label": "Aanmelding", "elementen": [
    { "type": "veld", "veld": "Initiatief.planningen.startdatum", "kopieerNaar": "Initiatief.aanvang.datum" },
    { "type": "veld", "veld": "Initiatief.aanmeldstatussen.status", "vasteWaarde": "nieuwe_aanmelding" }
  ]}
]}
```

## 7. Beperkingen (backlog)

- `min` op een lijst stuurt de weergave, maar dwingt niets af: een lege verplichte vaste rij wordt
  overgeslagen (B34).
- `EntiteitCombobox` laadt alle records van de doelentiteit (tot 2000); voor grote entiteiten is
  een zoekendpoint nodig (B36). Met `LEESTOEGANG=documenten` is die lijst anoniem dicht: vóór de
  leespoort dichtgaat is een publieke lookup nodig (plan §11).
- `Meta`/`Layout` meervoudig in plaats van enkelvoudig (zie §1).

## 8. Tests

`cd web/vite && npm test` — o.a. `nieuwFormulierMapping.test.js` (vaste waarden, vaste rijen,
lijsten per rol, `$nieuw`-subentiteiten), `customFormMapping.test.js` (relaties met secundaire id),
`diagramprofielen/formulier/adapter.test.js` (round-trip van alle layout-eigenschappen).
Backend: `go test ./handlers/ -run 'Aanmelding|Plaatshouder'`.
