# Simulaties bewaren in het register — domein Simulatie (plan, 2026-12-12)

**Status:** plan, keuzes van Mark verwerkt (12-12, §6); nog niet gebouwd.
**Aanleiding:** besluit 8 in
`2026-12-11 Simulatie van software en hardware — scenario, doordrillen, WASM en SPICE (plan).md`
(een simulatie bewaren in het register, bestanden via S3) en uitgangspunt 11 in
`2026-11-12 Simulatie van BPMN en DMN met cm-objecten (ontwerp).md` (het formaat
voorbereiden, nog niet bewaren).

## 1. Waarom en hoe

Een simulatie levert nu alleen iets op zolang de Studio openstaat. De scenario's zijn al
modelelementen en staan dus in het project. Wat een scenario oplevert, de **run**, gaat
verloren:

- de BPMN-, cm- en DMN-simulatie maakt met `web/vite/src/simulatie/formaat.js` een
  M1-set, een scenario en een run als losse JSON, maar bewaart die niet;
- de Schakeling exporteert sinds 1.25.0 een SPICE-netlijst (`.cir`). Een run is er nog
  niet; die komt met stap 6 van het plan van 11-12.

Mark wil runs in het register bewaren, **eat your own dogfood**: Omnium breidt zichzelf uit met
Omnium. We maken een canoniek M1-model in een eigen domein, genereren de code (CODEGEN §6)
en bouwen de backend opnieuw. Zo komen er vanzelf tabellen, een API en GraphQL bij, met
bitemporele registratie zoals overal.

**Eigen domein `simulatie`.** Het hoort niet bij Inrichten of een ander bestaand domein: runs
van BPMN, Schakeling en straks de hele keten (MIDI → firmware → hardware → audio) komen
hier samen.

## 2. Het model (voorstel)

Vier objecttypen. Een run is een feit over een berekening, een soort log: hij wordt eenmaal
geregistreerd en is in principe altijd goed. De materiële tijd is het moment van rekenen.
Wanneer je toch corrigeert, ongedaan maakt of afvoert: §2.6.

> **Stand 12-12: het model staat er als V3-JSON**, `docs/plans/simulatie/simulatie — v3-model.json`
> (stap 1). Getoetst met een proefrun van de codegen (`--mode additive --domein simulatie
> --prefix simulatie`): het genereert zonder waarschuwingen, `go build ./...` slaagt en de tests
> van `model` en `cmd/codegen` slagen. De gegenereerde code is **niet** bewaard; codegen en
> rebuild zijn stap 2. Waar het model afwijkt van de tabellen hieronder:
>
> | Afwijking | Waarom |
> |---|---|
> | Twee entiteiten in plaats van vier: `SimulatieRun` en `SimulatieModeldeel`. **Stap en Bestand zijn meervoudige gegevenselementen van de run** (zoals de bijlagen van een Melding) | Ze horen bij precies één run. Zo volgen ze vanzelf de rechten van de run en vervalt voor hen de relatiesprong in de policy (§4c, punt 7); die blijft alleen voor het gedeelde Modeldeel |
> | Namen met voorvoegsel `Simulatie` | Typenamen zijn uniek over alle domeinen; `Bestand` bestaat al als gegevenstype |
> | Geen veld *gestart* | De run is materieel met precisie tijdstip: de **aanvang** is het moment waarop het rekenen begon. Afvoeren van een deelrun (§2.6) is het materiële einde |
> | Geen veld *artefacten* | Een artefact (bv. het WASM-bestand) is een modeldeel met rol `firmware`, met versienummer, hash en momentopname (§2.2); een tweede lijst zou hetzelfde dubbel vastleggen |
> | `versie` van het modeldeel heet `versienummer`, als vrije tekst | De veldnaam `versie` is gereserveerd (een systeemkolom in elke `_Data`-tabel, CODEGEN §10). Het gegevenstype **Versie** (domein `configuratie`, m.n tot m.n.o.p) is hergebruikt voor *projectversie* op de run; voor het modeldeel past het niet, omdat een extern component ook op een commit gepind kan zijn (MusicBrain) |
> | *eindtoestand*, *mutaties* en de gegevens van een invoer zijn JSON in een lange tekst | Het V3-model kent geen JSON-type |
> | *vastgezet* is een eigen gegevenselement | Het verandert later, los van de rest van de run |
>
> Nog niet in het model: de eigen bucket `simulatie` (het veld gebruikt het gegevenstype
> `Bestand`; de bucket is backendwerk, stap 2a) en het tekenen in de Studio (het model
> importeren als V3 in een project).

### 2.1 Run

Eén keer rekenen aan één scenario.

| Gegeven | Type | Toelichting |
|---|---|---|
| soort | enum `bpmn-dmn`, `schakeling`, `keten` | Welke motor(en) |
| deel van | relatie → Run (optioneel) | De overkoepelende run waar deze run een deelrun van is (§2.6) |
| project | tekst (projectId) | Het Studio-project waarin het scenario staat |
| projectversie | tekst (optioneel) | De vastgelegde versie van het project, als de run daarop draaide. Tijdens het testen is die er meestal niet; dan ligt het subject vast in de modeldelen (§2.2) |
| scenario | tekst (uuid) | Het scenario-element in dat project |
| scenarionaam | tekst | Om te lezen zonder het project te openen |
| uitgevoerd door | relatie → Gebruiker (domein `beheer`) | Wie de run deed. Informatie, geeft geen rechten (§4a). Een registratie legt dat zelf niet vast, daarom een eigen veld, zoals melder bij een Melding |
| motor | tekst | Bv. `simulatie-kern 0.1`, `ngspice 45`, `Circuit Studio` |
| artefacten | tekst, meervoudig | Gebruikte artefacten op versie, bv. het WASM-bestand van de MusicBrain-firmware |
| gestart | tijdstip | Wanneer het rekenen begon |
| duur | getal (s) | Rekentijd |
| simulatietijd | getal (s) | Opgetelde relatieve tijd van het scenario (besluit 7 van 11-12) |
| einde | enum `zakelijke-uitkomst`, `uitzondering`, `vastgelopen`, `afgebroken` | De drie soorten einde uit het BPMN-ontwerp (§2.2), plus `afgebroken` voor een gebruiker die stopt |
| vastgezet | ja/nee | De opruimtaak slaat een vastgezette run over (§6, besluit 3) |
| verwachtingen | samengesteld, meervoudig | Per verwachting uit het scenario: tekst, gehaald ja/nee, gemeten waarde |
| eindtoestand | JSON | `simulatie.stand()`; voor SPICE de meetwaarden |
| invoer | samengesteld, meervoudig | De invoer die gebruikt is (§2.5), met de hash van een invoerbestand |

### 2.2 Modeldeel: het subject van een run

Het scenario blijft gelijk terwijl alles eronder verandert: je test een functie droog, vindt
een fout, past het schema, het model of de code aan en draait hetzelfde scenario nog eens.
Waar de run op draaide, het **subject**, moet dus per run vastliggen. Dat is de M1-set uit
`formaat.js` (`beschrijfM1Set`): per model, schema of stuk code één **modeldeel**.

| Gegeven | Type | Toelichting |
|---|---|---|
| rol | enum `scenario`, `cm`, `proces`, `beslissingen`, `edienst`, `schakeling`, `onderdeeldefinitie`, `firmware`, `invoer` | |
| naam | tekst | |
| hash | tekst | sha256 over de inhoud (modellen: over JCS, `transformatie/jcs.js`, net als bij de inrichtingsartefacten). De hash **is** de identiteit van deze stand |
| onderwerp | tekst (verplicht) | De **stabiele sleutel** van het ding waarvan dit een stand is: de uuid van het diagram of element in het project; voor een extern component de repo met het pad; voor een invoerbestand de naam. Alle standen van hetzelfde ding hebben hetzelfde onderwerp |
| herkomst | tekst | Leesbare toelichting: de projectnaam, voor code de commit waaruit het gebouwd is |
| versie | tekst | Voor een model: de projectversie als de run op een vastgelegde versie draaide; leeg = de werkstand van dat moment. Voor een **extern component** (bv. C++ als WASM) **verplicht**: het versienummer van het component |
| inhoud | bestand (optioneel) | Een momentopname van deze stand, bewaard in de bucket onder zijn hash |

**Geen relatie tussen modeldelen** (besluit Mark 12-12). Wat in één run bij elkaar hoort, legt
de run vast (*draaide op*, met per modeldeel zijn rol); hoe de delen inhoudelijk samenhangen
staat in het model zelf en gaat mee in de momentopname. Twee standen van hetzelfde ding vind
je op hun gelijke **onderwerp**; de volgorde volgt uit de runs. Een relatie *volgt op* zou
niet altijd kloppen: je kunt terug naar een oudere stand.

**Besluit Mark 12-12: een modeldeel is gedeeld, niet van één run, met een momentopname.** Een stand
met dezelfde hash wordt één keer vastgelegd; runs verwijzen ernaar (Run *draaide op*
Modeldeel, veel-op-veel). Dat geeft drie dingen:

1. **Zien wat er veranderd is.** Twee runs van hetzelfde scenario vergelijken = hun
   modeldelen vergelijken (`verschilM1Set`): "zelfde scenario, schakeling gewijzigd,
   firmware gelijk; verwachting 2 nu wel gehaald". Het scenario is zelf ook een modeldeel
   (rol `scenario`), zodat ook een gewijzigd scenario zichtbaar wordt.
2. **Terug kunnen naar hoe het was.** Alleen een hash zegt *dat* iets veranderd is, niet
   *wat het was*. Tijdens het testen leg je niet bij elke wijziging een projectversie vast.
   Daarom de momentopname: bij het bewaren van een run gaat van elk modeldeel waarvan de
   hash nog niet bekend is de inhoud mee. Ongewijzigde delen kosten niets extra; een
   reeks van tien runs met één gewijzigd schema bewaart dat schema tien keer niet, maar de
   twee standen elk één keer.
3. **Runs groeperen op subject.** Runs met dezelfde set hashes draaiden op hetzelfde
   subject. Bij een scenario toont de Studio dan: stand A (runs 1–3), stand B (runs 4–5),
   met per overgang wat er wijzigde.

Per soort subject:

| Subject | Hoe de stand vastligt |
|---|---|
| Model of schema in het project (ook het hardwareschema) | Hash + momentopname van het diagram of de modelset; de projectversie erbij als die er is |
| Onderdeeldefinities uit een gebruikt project (bibliotheek) | De vastgezette versie van het gebruikte project + hash |
| Extern component (code, bv. de firmware in C++) | Versienummer van het component (verplicht) + hash over het WASM-bestand + de commit waaruit het gebouwd is. De hash gaat over het bestand zelf, niet over het versienummer: een ander bestand onder hetzelfde nummer geeft een andere hash en dus een ander modeldeel. **Het WASM-bestand wordt als momentopname bewaard** (besluit Mark 12-12), zodat de hele stand op elk moment te herleiden en opnieuw te draaien is. De broncode blijft in de repo |
| Invoerbestand (audio, MIDI) | Hash + het bestand (§2.5) |

De opruimtaak (§6) ruimt een momentopname pas op als geen bewaarde run er meer naar
verwijst.

**Opmerkingen van BACKEND bij het model (12-12; alleen gelezen, niets gebouwd).** Niets
blokkeert de codegen. Vijf punten:

| # | Punt | Gevolg |
|---|---|---|
| 1 | *hash* op het modeldeel is **uniek** (`uniek: entiteit`, `docs/INDEXEN.md`) | Verwerkt in het model. Een tweede opvoer met dezelfde hash wordt geweigerd met `bezetDoor`, het id van het bestaande modeldeel. Zo vindt een schrijver het bestaande modeldeel zonder dat hij het hoeft te mogen lezen |
| 2 | "Je mag een modeldeel zien als je één van zijn runs mag zien" loopt **tegen de relatie in** (de relatie *draaide op* staat op de run) | Of het residu-naar-SQL een omgekeerde relatie als EXISTS kan zetten is niet nagekeken: toetspunt bij §4c punt 7. Een modeldeel zonder run ziet alleen een beheerder. **Registreer de run en zijn nieuwe modeldelen dus in één registratie**, of de run eerst (stap 3) |
| 3 | *Uitgevoerd door* wijst naar Gebruiker in het beheerdomein | Een gewone lezer ziet de relatie, maar kan de Gebruiker zelf niet lezen via de generieke routes en GraphQL. **Besluit Mark 12-12:** de relatie krijgt een tekstveld *gebruikersnaam* (zoals *auteur* bij een reactie op een melding); verwerkt in het model |
| 4 | `simulatie` is geen standaarddomein | Op een instantie met `precies` (DEVLOOP.md) moet het via de rebuild uit het Studio-project of in `gebouwde_domeinen` komen, anders haalt de opstart-rebuild de tabellen weer weg. **Besluit Mark 12-12:** het domein hoort bij de rebuild van app, pf en common-ground. Voorstel BACKEND: in het standaardpakket, net als meldingen (gegenereerde `model/`-bestanden in de repo, `simulatie` in `standaardDomeinPrefixen`) |
| 5 | De bucket staat niet in het model | Het gegevenstype `Bestand` is alleen een UUID naar de filestore. Voor stap 2a maakt BACKEND een koppeling domein/veld → bucket in de backend; het model verandert daar niet voor |

**Stand van stap 2 (melding BACKEND 12-12; op main en gepusht, nog niet uitgebracht).** De codegen is
gedraaid van het model op main: 26 tabellen, de routes werken, een run met kenmerk, *draaide op*
en aanvang komt terug via `/full`. Wat de Studio (stap 3) moet weten:

- **Voorlopig alleen voor beheerders** (besluit Mark 12-12), net als meldingen: lezen en
  schrijven vraagt de rol admin, en het domein staat niet in GraphQL. Dat gaat eruit zodra de
  regel "rechten volgen het project" er is (§4b). Moet een gewone gebruiker eerder runs kunnen
  bewaren, dan is een eigen route nodig, zoals `/api/meldingen`.
- **Bewaar in de platte vorm** (`{"simulatie_modeldeel_standen":[{rol, naam, hash, …}]}` of via
  `/registratie/`). In de geneste vorm met `data` slaat de uniekheidscontrole op de hash over;
  dat gat bestond al en geldt voor elk uniek veld.
- **De client geeft de id's mee.**
- **Geen bestanden bij een run zolang stap 2a er niet is** (afspraak op Marks woord, 12-12,
  doorgegeven door BACKEND). Bestandsvelden (de momentopname van een modeldeel, een
  WASM-bestand, een invoerbestand, golfvorm en audio) blijven leeg: ze zouden nu in de
  algemene opslag komen, waar iedereen met de UUID een bestand kan ophalen. Runs en modeldelen
  met alleen de hash mogen wel. Stap 2a (policy, eigen bucket, opruimtaak) komt na de
  eerstvolgende release.
- Een tweede modeldeel met dezelfde hash geeft 422 met code `uniek` en het id van het bestaande.

**Stand van stap 2a (melding BACKEND 13-12; op main, merge f41bf234, nog niet uitgebracht).**
Dit vervangt de twee voorlopige afspraken hierboven ("alleen voor beheerders" en "geen
bestanden bij een run"):

- **Het beleid "Simulatie volgt het project" geldt**, ingebouwd: lezen = leesrecht op het
  project; registreren, corrigeren, ongedaan maken en afvoeren = schrijfrecht. De rol modelleur
  is genoeg.
- **Een modeldeel zie je** als er een actieve run op draait die jij mag zien. Registreer een run
  en zijn nieuwe modeldelen in één registratie; een los modeldeel wordt geweigerd.
- **Bestanden** gaan via een eigen route: `POST /api/simulatie/bestanden` (multipart, veld
  `bestand`) geeft `{id, hash, …}`; dezelfde inhoud geeft hetzelfde id. Dat id komt in het
  bestandsveld (`inhoud` op `SimulatieRunBestand` en `SimulatieModeldeelStand`; een onbekende
  veldnaam negeert het register zonder melding). Lezen: `GET /api/simulatie/bestanden/:id`.
- **Opruimtaak:** het bewaarbeleid staat op het scenario (`data.bewaarbeleid`: alles, laatste of
  ouderdan, met `data.bewaarAantal`), anders op het project, anders alles. Het scenario wordt
  gezocht op element-id of `data.uuid` = het veld *scenario* van de run.
- Details: `docs/API_REFERENCE.md` §16 en `docs/TOEGANGSSPRAAK.md` (ingebouwd beleid). De
  Studio-velden voor het bewaarbeleid (stap 1a) legt OMNIUM-UI aan Mark voor.

**Bewaren vanuit de Studio (13-12, Schakeling 1.30.0; eerste soort run: de schakeling).**

- **De recordvorm** staat in `web/vite/src/simulatie/runRecord.js` (`runRegistratie`): één
  registratie in de platte vorm met plaatshouders (`$nieuw.run`, `$nieuw.md1`), naar het
  voorbeeld dat BACKEND tegen de API testte (API_REFERENCE §16 "Een run bewaren"). Voor elke
  soort run gelijk; de proces-simulatie (sessie SIMULATIE) kan erop aansluiten.
- **De aanroepen** staan in `web/vite/src/studio/simulatieOpslag.js` (`bewaarRun`): bestanden
  uploaden, per modeldeel op zijn hash zoeken (`GET /api/simulatie/modeldelen/hash/<hash>`),
  de momentopname alleen meesturen bij een stand die het register nog niet kent, en dan de
  registratie. Wie de run deed komt uit `/api/auth/me` (`gebruiker_id`).
- **Een schakeling** levert twee modeldelen: het schema (rol `schakeling`; onderdelen, pootjes,
  draden en netten zonder tekening; onderwerp = het diagram) en de standen van schakelaars en
  potmeters (rol `invoer`). De soorten invoer van §2.5 zijn precondities; een stand is geen
  preconditie maar hoort bij waar de run op draaide, vandaar een modeldeel. Bestanden: de
  netlijst en de golfvormen (CSV). Het veld *scenario* is het diagram, zolang er geen scenario
  boven het schema staat.
- **Getoetst** met unit-tests en een e2e-test tegen een nagebootst register (de aanvragen en
  hun inhoud). **Niet** tegen een echte API: de hash-route en `gebruiker_id` staan nog op een
  branch van BACKEND.
- **Digitale chips** (17-12): rekende een chip live uit zijn toestandsdiagram, dan is dat diagram een
  modeldeel (rol `onderdeeldefinitie`, herkomst het gebruikte project) en staat in
  `<naam>.chips.json` wat de motor ervan maakte. Het V3-model is niet veranderd.
- **Nog niet:** eerdere runs teruglezen en vergelijken (§4), verwachtingen, stappen bij een
  gebeurtenis, de rest van onderdeeldefinities uit een gebruikt project als modeldeel, een run vastzetten.

### 2.3 Stap

Een regel uit het log van een run, voor runs met een kort log. Hoort bij precies één run.

| Gegeven | Type | Toelichting |
|---|---|---|
| volgnummer | geheel getal | |
| tijd | getal (s) | Relatief, vanaf de start van het scenario |
| plek | tekst | Element-id in het model (BPMN-taak, onderdeel, bericht in het sequentiediagram) |
| mutaties | JSON | De mutaties van deze stap (BPMN-ontwerp §3.1) |

Het BPMN-ontwerp (§3.4) laat een stap al lijken op een registratie en een mutatie op een
wijziging; dat blijft zo. **Een lang log gaat niet in Stap maar als bestand** (`log.jsonl`);
de grens is een keuze bij het bouwen (voorstel: meer dan 1000 stappen = bestand).

### 2.4 Bestand

Wat een run oplevert en niet in een tabel past. Hoort bij precies één run.

| Gegeven | Type | Toelichting |
|---|---|---|
| soort | enum `invoer`, `netlijst`, `golfvorm`, `audio`, `log`, `afbeelding`, `overig` | `invoer` = een audio- of MIDI-bestand dat de run in ging (§2.5); verder `.cir`, `.raw`/`.csv`, `.wav`, `.jsonl`, `.png`/`.svg` |
| naam | tekst | |
| hash | tekst | sha256 van de inhoud |
| grootte | geheel getal | bytes |
| inhoud | bestand in de eigen bucket `simulatie` | Zie §3 |

### 2.5 Invoer: precondities in het scenario

Tot nu toe is het model de enige invoer. Een testopstelling wordt schoner als de invoer
**in het scenario** staat in plaats van als extra onderdeel in de schakeling: een
**preconditie** van de use case of het scenario (besluit Mark 12-12). Bijvoorbeeld:

- "op de ingang staat witte ruis, −20 dBFS";
- "op de ingang staat een sinus van 1 kHz, 1 V";
- "dit audiobestand speelt af, 3× / herhaald";
- "dit MIDI-bestand speelt af".

Een oscillator of ruisgenerator als onderdeel blijft mogelijk; dat is dan een keuze van de
ontwerper, niet van de test.

Een preconditie heeft: **plek** (het element waarop ze aangrijpt: een net, poort of
subschakelingpoort in de Schakeling, een bericht of lifeline in het sequentiediagram),
**soort** (sinus, blok, ruis wit/roze, constante spanning, audiobestand, MIDI-bestand) en de
gegevens per soort (frequentie en niveau; of het bestand met aantal keer / herhalen).

Waar het leeft:

| Niveau | Wat |
|---|---|
| M2 | Het scenario-profiel (simulatiemodel) krijgt het elementtype *preconditie* met deze velden; een audio- of MIDI-bestand is een verwijzing naar een bestand (§3) |
| M1 | De precondities van een concreet scenario, in het project |
| SPICE | Een bron op het net: `V… SIN(…)`, ruis als PWL met vast zaadje, een audiobestand als PWL-bestand (ngspice `filesource` of PWL uit de samples) |
| M0 | De run legt vast welke invoer gebruikt is (§2.1 *invoer*), het bestand met hash als Bestand van soort `invoer` |

Ruis krijgt een **zaadje** in het scenario (zoals de vulwijze bij BPMN), zodat dezelfde run
dezelfde ruis geeft en twee runs te vergelijken zijn.

### 2.6 Corrigeren, ongedaan maken, afvoeren en opnieuw draaien

Besluit Mark 12-12. Een run is een log van een berekening en dus in principe altijd goed.
De drie soorten registratie van het register (REG, COR, ONG) en het afvoeren krijgen bij
runs deze betekenis:

| Wat | Wanneer | Voorbeeld |
|---|---|---|
| **Corrigeren** (COR) | De run is verkeerd weggeschreven | Een fout in de simulatorcode schreef een verkeerde eindtoestand of verkeerde stappen weg; de berekening zelf liep wel |
| **Ongedaan maken** (ONG) | De registratie had niet mogen gebeuren | De code schreef een run weg die helemaal niet gelopen heeft, of die niet bewaard had mogen worden |
| **Afvoeren** (einde geldigheid) | Een deel van een grote run moet over | Een grote simulatie bestaat uit deelruns. Het meeste ging goed, een stukje moet over: je voert die deelrun af en draait dat deel opnieuw (*rerun*). De overkoepelende run blijft geldig, de oude deelrun niet meer |

Een hele run afvoeren heeft weinig zin; afvoeren is er voor deelruns. Daarom heeft een run
een optionele relatie **deel van** naar een overkoepelende run (§2.1). Een rerun is een nieuwe
deelrun onder dezelfde ouder; de Studio toont per deel de geldige deelrun, en de afgevoerde
in de geschiedenis.

**Proef tegen een echte api (13-12).** BACKEND zette een wegwerp-api op (eigen database en
MinIO, het beleid "Simulatie volgt het project" aan). Vanuit de Studio twee runs van het
dimmervoorbeeld bewaard als beheerder: de bestanden en de registratie kwamen goed aan, en bij de
tweede run werd het schema op zijn hash herkend en niet opnieuw geüpload. Twee bevindingen:

- Het beleid telt alleen projecten die **op de server** bestaan, ook voor een beheerder bij het
  lezen. Een run bij een lokaal project-id is dus wel te schrijven maar door niemand terug te
  lezen. De knop bewaart daarom alleen nog bij een project op de server
  (`werkprojectIdOpServer` in `studio/projectContext.js`).
- Een filter op project gaf 403 als de gebruiker geen enkel leesproject had; dat hoort een lege
  lijst te zijn. BACKEND herstelt dat (branch `fix/filter-zonder-leesprojecten`).

GraphQL staat op `/graphql/query`; de lijst van één run heet `simulatie_run_verlopen` (meervoud).

## 3. Bestanden: aansluiten op wat er is

Het register kan al bestanden aan (`handlers/bestanden_handlers.go`, domein `ide-bestanden`):
tot 1 MB inline in de database, groter in MinIO (S3), via `POST /api/bestanden/upload` en
`GET /api/bestanden/:id/download`. Besluit Mark 12-12: **Bestand** krijgt een eigen
bestandsveld met hetzelfde mechanisme, in **een eigen bucket** `simulatie` (niet via
`IdeBestand`). Zo zijn simulatiebestanden apart te beheren en op te ruimen.

## 4. Hoe de Studio het gebruikt

1. Na een run vraagt de Studio "bewaren?". Met de standaard *fire and forget* (BPMN-ontwerp
   §3.4) verandert er niets aan hoe je nu werkt.
2. Bewaren = één registratie: de run met zijn modeldelen, stappen en bestanden.
3. Bij een scenario toont de Studio de bewaarde runs: datum, einde, gehaalde verwachtingen,
   en of het model sindsdien is veranderd (hashes).
4. Een run opnieuw bekijken: het log afspelen (terugspoelen werkt al op het log), de
   golfvorm tonen, de audio afspelen.
5. Twee runs naast elkaar: welke verwachtingen verschillen er, welke modeldelen zijn anders.

Hoe de registratiesoorten op runs werken staat in §2.6.

## 4a. Wie mag wat

Besluit Mark 12-12: **rechten op het project geven rechten op zijn scenario's, en dus op
hun runs.** Er is nog geen uitgebreide autorisatie op register of project; dat is nu niet
erg.

- De projectrechten staan in dezelfde database (`studio_project_toegang`, regels in
  `handlers/studio_project_toegang.go`: beheerder en eigenaar beheren, verder lezen of
  schrijven per gebruiker of iedereen). Een run verwijst naar zijn project, dus dezelfde
  regel is op runs toe te passen.
- **Lezen** op het project = runs zien; **schrijven** = runs bewaren.
- **Geen aparte route, maar een policy op het domein** (Mark 12-12): de generieke
  registerroutes en GraphQL blijven werken; de toegang op beleid (PxP) past de rechten van
  het project toe. Zie §4b voor hoe en wat er nog voor nodig is.
- **Wie de run uitvoerde geeft geen rechten** (besluit Mark 12-12). Simuleren is een
  groepsinspanning en een run starten is op een knop drukken; *uitgevoerd door* (§2.1) is
  informatie. **Corrigeren, ongedaan maken en afvoeren mag iedereen met schrijfrecht op het
  project.**
- **De auteur van een scenario is wie het maakte** (besluit Mark 12-12, doorgegeven door
  OMNIUM-UI). Er komt **geen eigen veld *auteur*** in het scenario-profiel. In plaats daarvan
  krijgt elk element, diagram, map en kruisverband in het projectmetamodel twee optionele
  velden, *aangemaakt* en *gewijzigd*, beide van het datatype **Stempel**:

  | Veld | Betekenis |
  |---|---|
  | door | het account dat schreef; op een gedeeld project vult de server dit in |
  | namens | voor wie een serviceaccount werkte |
  | via | het werktuig, bv. "assistent · DeepSeek Flash" of "Claude Code (MCP)" |
  | tijdstip | wanneer |

  Alleen inhoudelijke handelingen tellen; schuiven, kleur en automatische afleidingen niet.
  De auteur van een scenario is dus *aangemaakt.door* (scenario A is van Jan, B van Petra).
  Elkaars scenario's zien en gebruiken mag; de auteur is informatie en een filter ("mijn
  scenario's"), geen slot.
- **Waarom niet uit het logboek.** `studio_project_ops` legt per bewerking wel gebruiker, tijd
  en soort vast, maar is een synchronisatiemiddel, geen archief: de compactie draait sinds
  07-10 en verwijdert bewerkingen zodra het log 200 voorbij de snapshot staat. De Stempel
  overleeft de compactie, gaat mee in export en git, en werkt ook voor een project dat alleen
  lokaal staat. Aandachtspunten: *gewijzigd* geeft ruis in git-diffs en kan bij een merge
  botsen (de nieuwste wint); een element uit een gebruikt project houdt zijn eigen stempels.
- **De Stempel bestaat** (buiten dit plan gebouwd; melding OMNIUM-UI 12-12): het Studio-deel
  staat op main (merge af370c1e) en de inspector toont *aangemaakt* en *gewijzigd*. Op een
  gedeeld project werkt het pas na de volgende uitrol van api en Studio samen. Dit plan hangt
  er niet van af: zonder Stempel is er alleen geen filter op auteur.
- ***Uitgevoerd door* blijft een eigen veld op de run.** De `Registratie` in het register
  heeft een tijdstip en een bron, maar geen gebruiker (`model/model_plumbing.go`); komt die er
  via het stempelen op de server wel, dan kan het veld vervallen.

## 4b. De policy: projectrecht als kenmerk van de aanvrager

Antwoord BACKEND (12-12; kosten zijn schattingen, niets gebouwd of gemeten):

**Vorm van de regel.** Geen opzoeking per object (een PIP-vraag "Bestaat" in de bundel;
daar is nog geen PIP voor, de PDP geeft dan "onbepaald" en dat wordt geweigerd), maar de
projectrechten vooraf als **kenmerk van de aanvrager**: *leesprojecten*, *schrijfprojecten*
en *beheerprojecten* (namen van ODRL: een kenmerknaam is in Toegangsspraak één samengesteld
woord; bundel en opzoeking gebruiken dezelfde naam). Dat zijn lijsten met
projectId's uit `studio_project_toegang` plus eigenaarschap, per verzoek opgezocht en kort
gecachet (zoals `GebruikerStand` in `middleware/gebruiker_stand.go`). De regel luidt dan:

> lezen van Run als `Run.project` een van de leesprojecten van de aanvrager is

Dat past bij het besluit van 07-11 over het residu: in fase 1 gaan scalaire vergelijkingen
en "is een van" naar SQL (`project IN (…)`), "Bestaat" niet. Modeldeel, Stap en Bestand
volgen hun run met een EXISTS-keten door de relaties.

**Wat er nog niet is:**

| | Wat | Schatting |
|---|---|---|
| a | Branch `feat/toegang-verzoekzijde` (residu → SQL, beslissen vóór de database, reikwijdte per bundel) mergen en de hele suite draaien; vermoedelijk conflicten in dynql | 1–2 dagen |
| b | De kenmerken lees-, schrijf- en beheerprojecten van de aanvrager (opzoeking + cache) | ½ dag |
| c | Schrijfpad: een vooraf-toets in de registratie-engine (403 als `Run.project` niet in de schrijfprojecten; corrigeren, ongedaan maken en afvoeren met dezelfde toets). Minimaal voor dit domein; het algemene fase 2 is veel groter | 1 dag |
| e | `TOEGANG_BUNDEL` per instantie aanzetten (uitrolbesluit) plus een E2E-test | — |

Samen ongeveer 4 dagen (het taalstuk dat BACKEND eerst als d noemde is niet nodig, zie
§4c). **Reikwijdte is nodig:** zonder reikwijdte geldt "standaard:
weigeren" voor alle typen en zit de rest van het register ook dicht (gemeten 23-11).
Projecten die met iedereen gedeeld zijn maken de lijst groot; die vragen een eigen kenmerk
of regel (uit te zoeken).

**Tussenstap** als het eerder nodig is: dezelfde kenmerken (b) met een vaste toets in code
op het domein `simulatie`, zoals `IsBeheerdomein` meldingen afschermt, maar met een filter
in plaats van "alleen beheerder". Ook dan geen aparte route. Later gaat de toets naar de
bundel. Voor het lijstfilter blijft (a) het aanknopingspunt, dus (a) staat hoe dan ook
vooraan.

**Te beslissen door Mark:** of `feat/toegang-verzoekzijde` gemerged wordt en of
`TOEGANG_BUNDEL` aan gaat. BACKEND begint niet zonder dat woord.

## 4c. De regel in Toegangsspraak

Antwoord ODRL (12-12), uitgeprobeerd met de parser, de bundel, de ODRL-export en de PDP op
`feat/toegang-verzoekzijde`; niets gebouwd. **De regel is nu al te schrijven**; wat mist zit
aan de uitvoerkant.

```
Beleid "Simulatie volgt het project".
  Standaard: weigeren.

  Regel "runs zien".
    Iedereen mag alle gegevens van een run bekijken
    als het project van de betrokkene een van de leesprojecten van de aanvrager is.

  Regel "runs registreren".
    Iedereen mag alle gegevens van een run registreren
    als het project van de betrokkene een van de schrijfprojecten van de aanvrager is.

  Regel "run corrigeren".
    Iedereen mag alle gegevens van een run corrigeren
    als het project van de betrokkene een van de schrijfprojecten van de aanvrager is.

  Regel "run ongedaan maken" en Regel "deelrun afvoeren".
    (zelfde vorm, met "ongedaan maken" en "afvoeren")
```

Correctie ODRL (12-12, na reactie van Mark); dit vervangt de eerste versie van dit antwoord.
De voorwaarde bij corrigeren, ongedaan maken en afvoeren is daarna door Mark vereenvoudigd tot
schrijfrecht (§4a). ODRL heeft ook die vorm geprobeerd (tekst heen en terug gelijk, bundel
met `isAnyOf` per regel, ODRL-export en -import zonder verlies). Een gedeeld modeldeel: de
PDP vergelijkt bij meer waarden op "ten minste één komt overeen", dus de zin betekent al
"als je één van zijn runs mag zien" (in de code gelezen, niet gedraaid). Niet geprobeerd:
de schrijfhandelingen in de API, want die dwingt alleen bekijken af.

- **"een van"**: "… een van de leesprojecten van de aanvrager is". ODRL heeft de taal
  daarvoor uitgebreid: na *is een van* mag naast een opsomming tussen haakjes ook één
  gegeven met meer waarden staan. In ODRL `odrl:isAnyOf` met
  `odrl:rightOperandReference ts:aanvrager.leesprojecten`; het lijstfilter wordt
  `project IN (…)`. De PDP voert het uit (getest).
- **De handelingen volgen het register** (§2.6): *registreren* (vervangt *opvoeren*; vraagt
  schrijfrecht op het project), *corrigeren*, *ongedaan maken* (nieuw in de taal, twee
  woorden; in ODRL `ts:ongedaanMaken`) en *afvoeren* (voor een deelrun).
- Het beleid parseert; bundel en ODRL geven geen meldingen, ODRL heen en terug is gelijk.
- De uitbreiding van de taal staat in worktree `Bitemporal_2026_tstaal`, branch
  `feat/ts-een-van-ongedaan-maken` (ongecommit, wacht op Mark).
- Modeldeel, Stap en Bestand: "als het project van de run van de betrokkene een van de
  leesprojecten van de aanvrager is" (pad `run.project`). De reikwijdte wordt vanzelf Run,
  Modeldeel, Stap en Bestand; de rest van het register blijft open.
- **PDP-proef:** Jan met leesprojecten p1, p2 en beheer op p2 leest runs van p1, niet van
  p3; anoniem of zonder projecten: geweigerd. Eigen run afvoeren: ja; die van een ander in
  p1: nee; in p2 (beheert hij): ja. Residu voor de lijst: `Run.project in [p1 p2]` als
  WHERE, dus telling en paginering kloppen.
- **ODRL-export** zonder verlies: elke voorwaarde wordt een `odrl:Constraint` met
  `odrl:rightOperandReference ts:aanvrager.leesprojecten`. De verwijzing naar de projectrechten zit in de
  betekenis van de profielterm, ingevuld door de runtime; een constraint die zelf door een
  ander register navigeert kent ODRL niet. (De variant "als er een leesrecht op het project
  is" wordt een PIP-vraag *bestaat*, die de PDP nog weigert.)
- **Eigenaar = voorwaarde, geen partij:** "wie deze run uitvoerde" hangt af van het object.

**Nog te regelen:**

| | Wat | Wie |
|---|---|---|
| 1 | ~~Wie mag corrigeren, ongedaan maken en afvoeren~~ Besluit Mark 12-12: iedereen met schrijfrecht op het project. De regels voor corrigeren, ongedaan maken en afvoeren krijgen dus dezelfde voorwaarde als registreren (schrijfprojecten); de voorwaarde op *uitgevoerd door* vervalt, en daarmee ook punt 2 | ODRL |
| 2 | **Uitgevoerd door = id of naam.** Als relatie naar Gebruiker staat er waarschijnlijk een id in het record; dan klopt "de gebruikersnaam van de aanvrager" niet. Of de aanvrager krijgt een kenmerk met dezelfde sleutel (bv. gebruikerId), of de zin loopt door de relatie (vraagt een relatiesprong in het residu) | BACKEND |
| 3 | Schrijven wordt nog niet afgedwongen (de PEP toetst alleen bekijken): §4b c | BACKEND |
| 4 | De PDP onthoudt beslissingen per subjectprofiel; met projectlijsten krijgt elke gebruiker een eigen profiel en loopt de cache (maxSubschemas) sneller vol | BACKEND |
| 5 | Projecten gedeeld met iedereen (`*`): in de lijst, of een apart kenmerk | BACKEND |
| 6 | De bundel compileren met de veldindex van het domein `simulatie` (anders relatieve paden) | ODRL / BACKEND |
| 7 | De relatiesprong in het residu voor Modeldeel, Stap en Bestand (EXISTS-keten) is niet getest. Wordt een modeldeel gedeeld tussen runs (§2.2), dan mag je het zien als je één van zijn runs mag zien | BACKEND |

## 5. Stappen

| Stap | Wat | Wie |
|---|---|---|
| 1 | ~~Dit model als canoniek M1-model, domein `simulatie`~~ Klaar als V3-JSON (12-12, `docs/plans/simulatie/`, §2); in de Studio importeren kan daarna | M2-ELECTRONICA |
| 1a | Scenario-profiel: elementtype *preconditie* en veld *bewaarbeleid* (M2); de auteur komt uit de Stempel (§4a). **Bewaarbeleid gebouwd 13-12** (Simulatiemodel 1.1.0: `bewaarbeleid`, `bewaarAantal`); preconditie open | OMNIUM-UI / simulatie |
| 2 | Codegen (`--mode additive --domein simulatie --prefix simulatie`) en backend-rebuild | BACKEND |
| 2a | Toegang via policy (§4b: a–c, e; §4c 2–5, 7); bucket `simulatie`; opruimtaak volgens het bewaarbeleid (§6) | BACKEND |
| 2b | De bundel met de regel van §4c, gecompileerd met de veldindex van `simulatie` | ODRL |
| 3 | ~~Een run als registratie aanbieden aan de API~~ Gebouwd 13-12: `simulatie/runRecord.js` en `studio/simulatieOpslag.js` (zie §2) | M2-ELECTRONICA |
| 4 | De BPMN-simulatie: knop "bewaren" en de lijst runs bij een scenario | OMNIUM-UI / simulatie |
| 5 | De Schakeling: precondities als bron in de netlijst; een SPICE-run bewaren, met netlijst, golfvorm en audio als bestand | M2-ELECTRONICA (na stap 6 van het plan van 11-12) |
| 6 | Ketenruns: één run met modeldelen uit meerdere talen en de firmware als artefact | Na stap 6 van het plan van 11-12 |

## 6. Besluiten van Mark (12-12)

1. **Wie mag runs zien:** rechten op het project gelden voor zijn scenario's en runs (§4a),
   als policy op het domein, niet via een aparte route (§4b).
2. **Bestand:** een eigen bestandsveld met **een eigen bucket** voor simulaties, niet via
   `IdeBestand`. Het mechanisme (klein inline, groot in MinIO) blijft hetzelfde als bij de
   bestaande bestanden.
3. **Bewaartermijn:** een opruimtaak ruimt oude runs op. Het beleid stel je **niet bij elke
   run** in, maar één keer, tussen scenario en run: als instelling bij het scenario, met de
   instelling van het project als standaard. Voorstel voor de keuzes: *alles bewaren*,
   *laatste n runs*, *runs ouder dan n dagen weg*. Een run die je wilt houden zet je
   **vast** (een vinkje op de run); de opruimtaak slaat die over.
4. **Eén domein voor alle projecten.** Een run moet over profielen heen kunnen: in het
   uiterste geval van een BPMN-proces via C++ tot SPICE. Voor MusicBrain is BPMN minder van
   toepassing, maar in het klassieke UML-voorbeeld van de geldautomaat (ATM, jaren negentig)
   loop je van het bedrijfsproces naar de ATM-applicatie naar de elektronica van de machine.
   Eén run, met modeldelen uit drie talen (§2.2): de M1-set kent daarom elke rol, en een
   run verwijst naar één scenario, niet naar één taal.
