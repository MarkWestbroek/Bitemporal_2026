# Toegangsspraak rechtstreeks uitvoeren — verzoekzijde, residu naar SQL, en loont compileren? (plan)

*2026-11-07, Claude-sessie GQL-ODRL-EXEC, op vraag van Mark.* Vervolg op
`2026-09-30 FTV GraphQL-profiel (GBO) versus modelpaden — uitvoerbaarheid van ODRL in de PDP.md`
(de meting met OPA en pyodre) en `2026-10-12 Toegang op beleid — PAP, PDP en PEP (plan).md` (B4:
een eigen Toegangsspraak-uitvoerder; fase 1a/1b gebouwd en gemerged op 13-10, `a7c513d8`).

## 0. De vraag, en het korte antwoord

Vraag: kan Toegangsspraak rechtstreeks geparseerd of gecompileerd worden naar een vorm die
(1) de canonieke modelelementen kent als compacte, CEL-compatibele paden en die precies herkent
in een GraphQL-query of OAS-verzoek, (2) het beleid zo uitvoerbaar mogelijk bij de hand heeft, en
(3) daardoor hypersnel is in een PDP — desnoods in Go of Rust, met een compilatiestap na elke
beleidswijziging? En: is het zinloos om sneller te willen zijn dan Rego?

Kort antwoord:

- **Dat bestaat grotendeels al**, sinds 13-10: `web/vite/src/toegangsspraak/bundel.js` compileert
  het geresolvede beleid tot een bundel (regels als data, paden = canonieke veldpaden), en het
  Go-package `toegang/` voert die bundel uit; `pep/` dwingt af op het leespad (`/full`, platte
  routes, GraphQL). De bundel is de "compilatiestap": de Studio (PAP) publiceert hem, de API
  laadt hem (`TOEGANG_BUNDEL`). Geen tweede parser in Go.
- **Rego is al verslagen, ruim.** Gemeten vandaag (`go test -bench ./toegang/`): **0,44 µs per
  veldbeslissing** (11 allocaties, 240 B). OPA deed in de meting van 30-09 158–179 µs per query
  van zes veldrecords, dus ± 26–30 µs per record; pyodre ± 2 ms. De Go-uitvoerder is dus 60×
  sneller dan de geïndexeerde Rego-variant, zónder HTTP-hop naar een losse PDP (die hop alleen
  al kost 0,3–1 ms).
- **Nog verder compileren (bundel → Go- of Rust-code) loont niet.** Het haalt de evaluatie van
  ± 0,4 µs naar misschien 0,05–0,1 µs; tegen een JWT-check (± 10 µs), één databasevraag (ms) en
  JSON-serialisatie is dat ruis. Het kost wél: hot-swap van beleid, bitemporele opslag van de
  bundel (fase 1c), en één uitvoerder voor alle instanties. Rust als losse PDP brengt de hop
  terug die we net kwijt zijn.
- **Waar de tijd wél zit** is niet de regelevaluatie maar *hoe vaak* en *wanneer* hij draait: nu
  per record × per veld, ná het lezen uit de database (snoeien van het antwoord). Bij 1 000
  records × 30 velden is dat 30 000 beslissingen ≈ 13 ms per verzoek — en alle records zijn al
  opgehaald. Dat is de echte winst: **beslissen op het verzoek in plaats van op het antwoord**,
  en de waardeafhankelijke rest als SQL-predicaat meegeven. Precies Marks PS: het verzoek is
  logischer; de antwoordcontrole blijft als vangnet.

De rest van dit plan gaat dus niet over een snellere uitvoerder, maar over de **verzoekzijde**:
paden herkennen in GraphQL en OAS, in één keer beslissen, de query herschrijven, en wat
overblijft naar SQL.

## 1. Wat er staat (stand 2026-11-07)

| Laag | Bestand | Wat |
|---|---|---|
| PAP (Studio) | `toegangsspraak/parser.js`, `metamodel.js`, `bundel.js` | parse → resolve tegen de veldindex → bundel `omnium-toegangsbundel/1` (regels als data, superpolicy `standaard`/`conflict`, paden `Entiteit.rol.veld`) |
| PDP (Go) | `toegang/bundel.go`, `pdp.go` | `LaadBundel` (index handeling → pad → regels), `Beslis(verzoek, pad)`, `ToegestanePaden(verzoek, paden)` (subschema per subject), `KanIetsZien` (grove voorcheck), drieweglogica fail-closed |
| PEP (Go) | `pep/pep.go`, `filter.go` | subject uit JWT, 403 als zeker niets, snoeien per record/veld met het record als betrokkene; GraphQL: `dynql/query_resolvers.go` snoeit ná het lezen, `filter.go` sluit het filter/sort-zijkanaal met `mag(pad)` |
| Uitwisseling | `odrl.js`, `odrlExport.js` | ODRL(-AP-NL) = uitwisseling + conformiteitstoets, niet uitvoering |

Paden: de bundel gebruikt de veldpaden van de Studio (`modelpicker/veldenlijst.js`): entiteit,
jsonRolnaam-keten, JSON-veldnaam — `NatuurlijkPersoon.woonlocatie.wijk`. Dat is dezelfde
puntnotatie die de afgeleide velden (CEL) en de MetaRegistry gebruiken. "CEL-compatibel" is dus
al waar; wat ontbreekt is één plek waar die notatie formeel staat en een toets dat GraphQL-veld,
OAS-property, bundelpad en CEL-pad op hetzelfde element uitkomen (§3, stap D).

Wat ontbreekt ten opzichte van de vraag:

1. **Herkenning op het verzoek.** GraphQL: de selectieset wordt nu pas na het lezen tegen
   `mag(pad)` gelegd; de beslissing per pad gebeurt per record opnieuw. OAS/REST: de route
   bepaalt het type, de velden komen uit het antwoord. Er is geen "verzoek → verzameling
   modelpaden" als eerste stap.
2. **Residu naar SQL.** Voorwaarden over de betrokkene ("de gemeente van de betrokkene is de
   gemeente van de aanvrager") worden per record geëvalueerd ná het lezen. Ze zijn in de bundel
   al data (pad, operator, term) en kunnen als `WHERE` mee.
3. **Cache per subjectprofiel.** `ToegestanePaden` is daarvoor bedoeld maar wordt nog per
   verzoek berekend.
4. **Formele padnotatie + conformiteit** over GraphQL, OAS, bundel en CEL.

## 2. Doelbeeld: drie stappen per verzoek

```
verzoek (GraphQL-document + variabelen | OAS-route + query + body)
   │
   ▼  A. afbeelder (Go, per protocol): verzoek → { handeling, paden[], aanvraag-context }
   │     GraphQL: selectieset × dynql-schema → canonieke paden; argumenten → aanvraag
   │     OAS:     route × MetaRegistry → paden (type, ?fields, filter/sort, body bij schrijven)
   ▼
   B. PDP: ToegestanePaden(subject, handeling, paden)  — uit cache per (bundelversie, handeling,
   │     subjectprofiel); onbekend pad = fail-closed
   │     uitkomst per pad: toegestaan | geweigerd | voorwaardelijk(residu)
   ▼
   C. afdwingen vóór de database:
         niets toegestaan            → 403, geen query
         deels                       → selectieset / kolommen herschrijven tot het toegestane deel
         voorwaardelijk              → residu als SQL-predicaat (WHERE … ) op de _Data-kolommen;
                                       niet-vertaalbaar residu (PIP-vraag, meervoudig veld)
                                       → vangnet: snoeien op het antwoord zoals nu
```

Antwoordcontrole blijft bestaan, in twee rollen: (a) **vangnet** voor residu dat niet naar SQL
kan (een "bestaat er een toestemming"-vraag aan een PIP, een voorwaarde over een meervoudig
veld), en (b) **garantie** in de testsuite: elk antwoord uit de E2E-tests gaat alsnog door het
snoeifilter en moet ongewijzigd blijven — dan weet je dat de verzoekzijde niets lekt. In productie
staat (b) uit; de kosten van (a) zijn evenredig met het residu, niet met het antwoord.

## 3. Stappen

**A. Verzoekafbeelder (Go)** — *GraphQL gedaan 07-11: `toegang/afbeelder/` (`GraphQL(schema, document, variabelen, operationName)` → `Verzoekbeeld{Handeling, Wortels, Paden{Pad, Eigen, Gebruik, Plek}, Onbekend}`): aliassen, fragmenten, variabelen, filter-zijkanaal, doorkijk (contextpad in Studio-notatie náást het eigen pad van het veld), introspectie en mutaties herkend. **A' (REST) gedaan 08-11:** `afbeelder.REST(meta, vol, query)` — `/full/<padnaam>`: alle eigen paden van de entiteit uit de modelpad-index (velden, GE's en relaties met hun velden en materiële tijd, geen doorkijk) plus per relatie de `weergavenaam` van de doel-entiteit die de API in relatie-items zet (contextpad `Entiteit.rol.weergavenaam`, eigen pad `Doel.weergavenaam`); de platte route: de JSON-kolommen van de rij via `modelpad.VanType` (ook hub, _Data, _Aanvang/_Einde); `filter.<kolom>` en `sort` → gebruik filter; onbekende kolommen → Onbekend.* — `toegang/afbeelder/` met twee implementaties achter één
interface `Afbeelden(ctx, verzoek) (Verzoekbeeld, error)`; `Verzoekbeeld = { Handeling, Paden
[]string, Aanvraag map[string]any }`.
- GraphQL: loop over het gevalideerde document (graphql-go `ast`), per veld het ouderpad +
  veldnaam → canoniek pad via de dynql-metadata (die weet al welk GraphQL-veld welk
  `TypeMeta`/kolom is). Argumenten (`filter`, `peil`, `limit`) → `Aanvraag`. Fragmenten en
  aliassen volgen; introspectievelden (`__typename`) zijn technisch.
- OAS/REST: route-tabel → `TypeMeta` → alle veldpaden van dat type (of `?fields`), plus de paden
  uit `filter`/`q`/`sort`. Schrijfpad (fase 2 van het 12-10-plan): body → paden.
- Dit is de "mapper" uit GBO's FTV-profiel, maar dan op het canonieke model in plaats van op
  `ParentType.field`; de bindingssleutel is het canonieke pad. Ons antwoord op §1 en §4 van de
  analyse van 30-09: nesting is geen probleem omdat het pad de nesting *is*.

**B. Subschema-cache** — *gedaan 07-11: `toegang/subschema.go`. `Bundel.Subschema(subject,
handeling, peildatum)` geeft per profiel een cache; `Subschema.Beslis(pad)` → `PadBesluit{Uitkomst
toegestaan | geweigerd | voorwaardelijk, Regel, Plichten, AfhankelijkVan}`; `Verdeel(paden)` splitst
een padenlijst; `BeslisMet(verzoek, pad)` combineert cache en context. "Voorwaardelijk" wordt
bepaald door te meten, niet te raden: `beslis` registreert welke regels de aanvraag of de
betrokkene raadpleegden (`Verzoek.afhankelijk`), en alleen paden zonder zo'n regel zijn definitief.
Het profiel bevat uitsluitend de kenmerken die het beleid noemt (`kenmerkenIn`), dus gebruikers met
dezelfde rollen delen één subschema. De cache leeft op de `Bundel` (nieuwe bundel = lege cache);
`Bundel.Hash` (sha256 van de bundeltekst) is er voor logregels en caches buiten het package — de
Studio hoeft geen hash in de bundel te zetten. Gemeten: cache-hit 17 ns / 0 allocaties (was 444 ns
per `Beslis`), subschema opzoeken 360 ns per verzoek. De PEP van fase 1b gebruikt hem al
(`recordFilter.mag`, `MagKolom`, `MagPadCtx`): per record worden alleen nog voorwaardelijke paden
geëvalueerd. Conservatief: een pad is al voorwaardelijk als een dekkende regel de context
raadpleegde, ook als de uitkomst er niet van afhing; dat kost één `Beslis`, nooit een fout.*
— `ToegestanePaden` cachen op sleutel (bundel-hash, handeling,
genormaliseerd subjectprofiel = gesorteerde kenmerken). Alleen de *onvoorwaardelijke* uitkomsten
komen in de cache; voorwaardelijke paden blijven per verzoek met de context. Invalideren bij een
nieuwe bundel (hash in de sleutel, dus vanzelf). Verwachte kosten per verzoek: één map-lookup per
pad → tientallen ns.

**C. Residu naar SQL** — *gedaan 08-11.* `toegang.Bundel.Residu(verzoek, pad)` evalueert de
regels voor een pad gedeeltelijk: subject, aanvraag en peilmoment worden uitgerekend, wat van de
betrokkene afhangt blijft een `Formule` (en/of/niet over atomen `pad op waarden [zeker waar|onwaar]`,
of een constante, of onvertaalbaar). De drieweg van de PDP zit in de polariteit van de atomen:
een toestemming telt alleen als haar voorwaarde *zeker waar* is, een verbod geldt tenzij *zeker
onwaar* — zo klopt de conflictregel (verbod-wint, toestemming-wint, eerste-geldt) ook symbolisch,
en een ontbrekende of NULL-waarde valt aan geen van beide kanten. `dynql/residu.go` maakt van elk
atoom één `EXISTS` over de keten van tabellen van de entiteit naar het veld, ook door relaties heen
(woonlocatie → locatie → gebiedsligging → gemeentedeel → wijkaanduiding + data), met de formele
tijd per schakel; *zeker onwaar* = `EXISTS(bekende waarde) AND NOT EXISTS(waarde die voldoet)`.
Tekst vergelijkt als de PDP (`LOWER(TRIM(kolom))`, enum op eigen schrijfwijze), ordening alleen op
getal/datum/tijdstip. De PEP (`pep.Oordeel.Residu`) legt per rootentiteit de *of* van de residu's
van de gevraagde eigen velden klaar ("het record heeft iets zichtbaars"); `lijstQuery` zet die als
WHERE en meldt dat (`MetResiduToegepast`), waarna `VangnetNodigCtx` het snoeien per record
overslaat als het residu alles dekt (alle voorwaardelijke velden hetzelfde residu). Constant
geworden voorwaarden (Bestaat zonder PIP, onbekende aanvraagsleutel, pad van een andere entiteit)
hoeven ook geen vangnet meer. Conformiteitstoets `TestResiduConformBeslis`: over vier bundels,
vijf subjecten, drie paden en 45 records is het residu nooit ruimer dan `Beslis`, en bij complete
gegevens gelijk (2700 beslissingen). Meting: één residu ≈ 1,8 µs / 48 allocaties. **E2E 08-11** (lokale API uit de worktree, np-loc-data met vijf personen, bundel met twee regels voor iedereen: *namen als achternaam is een van [vries, JONG]* en *geslacht als straatnaam van de adressen van de woonlocatie 'domplein' is*): met het residu geeft `full_natuurlijk_personen_list { namen }` precies Jong en Vries, `{ geslacht }` precies de bewoner van het Domplein (doorkijk door woonlocatie → locatie → adres in SQL), `limit: 1, offset: 1` één vol record, en een filter op een verboden pad 403; met `TOEGANG_VOORAF=uit` komt dezelfde pagina leeg terug (record weggesnoeid ná de paginering) en blijft het geslacht overal onzichtbaar (de doorkijkwaarde is onbekend in het vangnet). Vraagt een query beide groepen, dan filtert de WHERE op de *of* en snoeit het vangnet de velden — de doorkijkwaarde blijft daar onbekend, dus het geslacht verdwijnt dan nog (vangnet-beperking, geen lek). Nog niet: twee velden van de betrokkene in één vergelijking, tekstoperatoren,
residu op relatie-resolvers en `/full` (E').* — oorspronkelijk: een `Voorwaarde` uit de bundel met anker
`betrokkene`/`gegevens` → bun-predicaat op de `_Data`-kolom van het pad, met de aanvrager- en
aanvraagwaarden als parameters. Dekking in volgorde: `is`, `is niet`, `is een van`, `<`/`>`/
`tussen` op scalaire kolommen; `En`/`Of` → `AND`/`OR`; meervoudige velden en `Bestaat` →
niet-vertaalbaar → vangnet. De bitemporele filter (`applyFormeleTijdFilter`) blijft eerst.
Belangrijk: ook de *telling* en de *paginering* kloppen dan (nu kan een pagina na snoeien
korter worden).

**D. Padnotatie formeel + conformiteit** — *gedaan 07-11: `docs/MODELPADEN.md`, package `modelpad/` (`Bouw`, `Zoek`, `VanType`, `VanCEL`, `PrefixVanType`), vier conformiteitstoetsen; `pep.Prefix`/`IsTechnisch` delegeren. Gevonden verschil: materiële tijd van hubs ontbreekt in de Studio-veldenlijst (BACKLOG §44).* — één paragraaf in `docs/TOEGANGSSPRAAK.md` (of
`MODELPADEN.md`): grammatica `Entiteit(.rolnaam)*.veldnaam`, hoofdlettergevoeligheid, wat
technisch is (`id`, `opvoer`, `afvoer`, `rel_id`, `versie`, `*_id`), hoe een pad een subboom
dekt, en hoe GraphQL-veld, OAS-property en CEL ernaar afbeelden. Toets `testdata/paden/`: voor
elk veld in de MetaRegistry het pad via (1) veldenlijst.js, (2) de GraphQL-afbeelder, (3) de
OAS-afbeelder — alle drie gelijk. Patroon als `testdata/cel-pariteit.json`.

**E. PEP ombouwen** — *GraphQL gedaan 07-11.* `dynql/handler.go` parset het document nu één
keer (`parseDocument`) en gebruikt dezelfde AST voor de guards (`bevatMutatie`, `isIntrospectie`),
de PEP en `graphql.Execute` (validatie apart, zoals `graphql.Do` het doet; parsen was 3× per
verzoek). `pep.BeoordeelGraphQL(ctx, bundel, schema, doc, variabelen, operationName)` (pep/graphql.go):
afbeelder (`GraphQLAST`) → per leespad een besluit uit het subschema → `Verzoekbeeld.SnoeiGraphQL`
herschrijft de selectieset ter plekke (`toegang/afbeelder/snoei.go`): geweigerde velden weg, een
groep zonder overgebleven inhoud weg (zoals het antwoordsnoeien een record zonder zichtbare inhoud
weglaat), een groep met alleen technische velden blijft als `KanIetsZien`, leeggesnoeide fragmenten
weg; velden in een fragment tellen in elke context (geweigerd in één = weg). Uitkomsten: een filter
op een niet-toegestaan veld of niets toegestaan → `*pep.Weigering` → **403**; rootvelden die
helemaal verdwenen → `Oordeel.Weggelaten` → als fout in het GraphQL-antwoord (lezen = snoeien,
besluit Mark); de rest wordt uitgevoerd. Het `Oordeel` hangt aan de context; `FilterMapsCtx`/
`FilterMapCtx` slaan het snoeien per record over als `!VangnetNodig(prefix)`: alles afgebeeld en
geen voorwaardelijk pad onder het prefix. **Doorkijk: beide paden moeten toestaan** (context én
eigen pad; geweigerd als één geweigerd is, toegestaan als beide, anders voorwaardelijk).
Schakelaar `TOEGANG_VOORAF=uit` → alleen antwoordsnoeien (fase 1b). Mutaties en introspectie gaan
ongewijzigd door (schrijfpad fase 2). Meting: brede query (45 paden, filter, doorkijk) afbeelden +
beslissen + herschrijven incl. parsen ≈ 53 µs. **E' (REST) gedaan 08-11:** `pep.BeoordeelREST(c, bundel, meta, vol)` vóór de query in de vier leeshandlers (plat en `/full`, lijst en detail): 403 als niets van de route toegestaan is (ook als alleen technische kolommen overblijven en het subject van het type niets mag zien) of als `filter.`/`sort` een verboden kolom raakt; het oordeel in de gin-context. De lijst-handlers zetten het residu (stap C) via `pep.PasResiduToe` als WHERE op de data- én de telquery (`total_count`/`has_more` kloppen), de detail-handlers en de enkelvoudige GraphQL-resolver op de query van het ene record (voldoet het niet: 404). REST heeft geen selectieset om te herschrijven: het snoeien per record blijft de vorm waarin geweigerde velden verdwijnen, maar na een dekkend residu beslist het niet meer per record over de voorwaardelijke paden (`recordFilter.dekt`), en geweigerde doorkijkpaden uit het oordeel (de weergavenaam van een doel-entiteit die het subject niet mag zien) blijven geweigerd (`Oordeel.geweigerd`). De SQL-vertaling bereikt handlers via `pep.ResiduNaarSQL`, gezet door dynql (handlers kan dynql niet importeren). Gedragsverandering: een `/full`-detail waarvan niets toegestaan is, was 404 (gesnoeid) en is nu 403 zoals bij GraphQL. E2E 08-11 (lokale API, bundel met één regel op de entiteit met een doorkijkvoorwaarde op de straatnaam van de woonlocatie): `/full/natuurlijk_personen` geeft `total_count` 1 en alleen de Domplein-bewoner met al haar gegevens, de weergavenaam van de locatie weggelaten; het detail van die persoon 200, van een ander 404; de GraphQL-lijst geeft hetzelfde record.* —
`pep.FilterMapsCtx`-aanroepen in `dynql/query_resolvers.go` en de
`/full`-handlers vervangen door: afbeelden → beslissen → herschrijven (+ residu) → lezen →
vangnet alleen als er niet-vertaalbaar residu was. Schakelaar per route om terug te kunnen.

**F. Meten** — *eerste meting 07-11 (`go test ./toegang/afbeelder/ -bench .`): afbeelding van een
brede query (45 paden, met filter en doorkijk) 34 µs, waarvan 8 µs het parsen van het document;
PDP-beslissing per pad 0,44 µs. Het parsen gebeurt nu drie keer per verzoek (`BevatMutatie`,
`IsIntrospectieDocument`, `graphql.Do`); in stap E één keer parsen en de AST aan
`graphql.Execute` geven.* **Meting 08-11 (na C, A', E'; `go test ./pep/ ./toegang/... -bench .`):** PDP-beslissing per pad 0,48 µs, uit het subschema 17 ns (opzoeken 0,4 µs); residu per pad 1,9 µs; GraphQL afbeelden + beslissen + herschrijven incl. parsen 60 µs (45 paden); REST afbeelden 7 µs (paden per type gecachet, was 31 µs), `BeoordeelREST` voor `/full/natuurlijk_personen` 39 µs (45 paden, alle voorwaardelijk → residu). Snoeien per record van 100 volledige personen (`FilterLijst`): 1,26 ms alles definitief, 1,47 ms met dekkend residu, 1,89 ms vangnet per record — het snoeien zelf wordt gedomineerd door de JSON-rondgang (`naarJSON`), niet door de PDP; GraphQL slaat die stap bij een dekkend residu helemaal over. E2E-latency (lokale API, 5 personen, 300 verzoeken, mediaan): `/full`-lijst 14,0 ms zonder bundel, 13,3 ms met bundel en residu (1 record), 14,6 ms met alleen vangnet; GraphQL volle lijst 9,7 / 8,3 / 9,2 ms; platte lijst ≈ 1,0 ms in alle standen. De beleidslaag kost dus tienden van milliseconden op verzoeken van 10–15 ms; het verschil zit in de databasequery (het residu snoeit de query, het vangnet laadt eerst alles). Volgende winst voor REST: het snoeien zonder JSON-rondgang (direct op de structs of op de maps), zoals GraphQL al doet.* — benchmarks per stap, met vaste doelen: verzoekbeslissing voor een query met 50
paden < 20 µs (cache warm), nul per-recordkosten zonder residu, residu-query niet trager dan
de huidige query zonder beleid (de WHERE snoeit juist). Plus een E2E-vergelijking oud (snoeien)
versus nieuw (herschrijven) op dezelfde fixtures: identieke antwoorden.

**G. Niet doen (bewust)** — bundel → Go/Rust-codegeneratie; een losse Rust-PDP; OPA als
runtime. Wél bewaren: de Go-PDP kan later als **AuthZEN-endpoint** (`/access/v1/evaluation`)
naar buiten, voor GBO/FTV of een tweede API; de hop is dan de prijs, niet de evaluatie.
ODRL-AP-NL blijft de uitwisseling en de conformiteitstoets (zelfde testvectoren door Go én
door een ODRL-evaluator op de export).

## 4. Volgorde en omvang

| Stap | Afhankelijk van | Omvang (schatting) |
|---|---|---|
| D padnotatie + conformiteitstoets | — | klein; eerst, want A en C bouwen erop — *gedaan 07-11* |
| A afbeelder GraphQL | D | middel — *gedaan 07-11* |
| B subschema-cache | — | klein — *gedaan 07-11* |
| E PEP-ombouw GraphQL (herschrijven selectieset, 403 vooraf) | A, B | middel — *gedaan 07-11* |
| C residu naar SQL (scalaire operatoren) | A | middel; de winst zit hier — *gedaan 08-11* |
| A' afbeelder OAS/REST + E' ombouw `/full` en platte routes | D | middel — *gedaan 08-11* |
| F metingen + E2E-vergelijking | alles | klein, doorlopend |

Alles in Go, binnen de API; geen nieuwe afhankelijkheden. De bundel blijft het contract tussen
Studio en API, dus de Studio-kant verandert niet (de hash voor de cache berekent de API zelf
bij het laden: `Bundel.Hash`).

## 5. Open vragen voor Mark

1. **Herschrijven of weigeren** bij een deels toegestane GraphQL-query: stilzwijgend snoeien
   (zoals nu, GBO's keuze ook) of 403 met de lijst geweigerde paden? Voorstel: snoeien voor
   lezen, 403 voor schrijven. — **Besluit Mark 07-11: akkoord.** Schrijven moet als transactie
   kloppen; "deels" levert hoe dan ook een falende transactie op, dus daar is 403 vooraf de
   eerlijke uitkomst.
2. **Residu-dekking fase 1**: alleen scalaire vergelijkingen (één waarde tegen één waarde:
   `is`, `is niet`, `<`, `>`, `tussen`), of meteen ook `is een van` over een aanvrager-kenmerk
   met meerdere waarden (`IN (…)`)? Voorstel: beide, `Bestaat` (PIP-vraag) niet. — **Besluit
   Mark 07-11: beide.**
3. **Fase 1c (beleid als bitemporeel register)** staat nog open sinds 13-10 — los van dit plan,
   maar de cache-sleutel (bundel-hash) is erop voorbereid. — **Besluit Mark 07-11:** het beleid
   (de Toegangsspraak-tekst als bron, de bundel als afgeleide) moet bitemporeel opgeslagen
   worden; er is nog geen tabel voor. **Voor nu plat**: één record per beleidsversie met de tekst
   en de bundel als JSON, in een gewoon hub + `_Data`-register (zodat geldigheid en registratie
   er al zijn). **Later, in een eigen PAP, uitgesponnen** als bitemporeel model (regel, subject,
   gegeven, voorwaarde als elementen), zodat een wijziging aan één stukje van een beleid als
   nette delta wordt vastgelegd. De bundel blijft in beide vormen het contract naar de PDP.
