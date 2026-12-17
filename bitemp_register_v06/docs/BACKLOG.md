# Backlog — Bitemporeel Register v06

## Hoge prioriteit (Mark, 14-10-2026)

Bovenaan op verzoek van Mark. Volgorde van bouwen: help → kennismakingstour → meldingen; AI
daarna (of tussendoor). **10-11: LIJN-1 (lijnen tekenen) en TRANS-1 (transformaties als
configuratie) erbij, met hogere prioriteit** (Mark). **03-12: standen nagelopen** (TEST-1, HELP-5, ADR-1, PROF-1, PROF-2, TRANS-1; PSET-1 erbij). De triage van de review van 30-09 hieronder is niet nagelopen.

| Id | Onderwerp | Stand |
|---|---|---|
| PROJ-1 | **Gebruikte projecten: verwijzen naar een ander project, en projecten naast elkaar** (Mark 10-12). Een werkproject gebruikt een ander project by reference, zonder kopiëren (onderdeelbibliotheek van Schakeling, gegevenstypen en basisdomeinen van het CM), gepind op een uitgebrachte versie; daarnaast meerdere projecten in één venster. Zie `docs/plans/2026-12-10 Gebruikte projecten — verwijzen naar een ander project en projecten naast elkaar (plan).md` | fase 0 t/m 2 gebouwd 10-12 (laden, tonen, verwijzen in een element-verwijzing); rest plan, zie §15 |
| LIJN-1 | **Het tekenen van lijnen** (Mark 10-11, hoge prioriteit). Eerst kijken wat er misgaat en waar, dan kiezen. Bekend: (a) rechte lijnen lopen dwars door kaarten (§36, "Lijnen die door kaarten lopen"); (b) lijnen in dezelfde kolom gaan door een element heen (LAYOUT-2b); (c) aanhechtpunten en lijnvorm verschillen tussen het canvas en de server-tekenaar, terwijl het plan "Eén tekenaar" één weergave vraagt; (d) orthogonaal routeren met omwegen om elementen heen is een kandidaat, per profiel of diagramtype aan of uit (M2), zodat een sequence- of DMN-diagram zijn eigen lijnen houdt; (e) **zoals EA** (Mark 06-12, met schermafbeeldingen): *Hoekig* = EA's *Auto Routing* (Ctrl+Shift+A), een lijn die recht blijft, op het midden van het smalste element; *Recht* = *Direct* (Ctrl+Shift+D) — **gebouwd 06-12** (`feat/lijnen-ea`, zie STUDIO.md §Lijnvormen), net als (f) de lijn stopt onder het buitenlabel van een vorm (het label hoort bij de vorm). **Nog te bouwen:** EA's *Orthogonal - Square*: altijd haaks, elk stuk lijn vrij te verslepen, en bij slepen ontstaan hoeken vanzelf en klappen ze weer in (Marks reeks van 06-12). Het canvas kan al een haaks stuk verslepen (`startSegmentSleep` in `ConnectorEdge.jsx`, legt knikken vast); wat ontbreekt: de uiteinden haaks houden als een element verschuift, en collineaire hoeken inklappen. Plan: `docs/plans/2026-12-06 Orthogonal Square — lijnen die haaks blijven (plan).md`. **(g) Orthogonal Square gebouwd 06-12** (hoekig mét knikken; `haakseLijn.js`, canvas + tekenaar, ook het oortje; scherpe hoeken, Ctrl+klik = haakse bult). Stap 4 (knikken bijwerken na het verslepen van een element) en 5 (rondreis met EA, ook via EA's XMI 1.1: `xmi11NaarQea.js`) gebouwd 07-12. Oortje klein en bij de rustigste hoek gebouwd 07-12. Geheel en deel in UML zoals EA (puur-uml 2.0.0: deel = bron, ruit aan het geheel, migratie met merkteken `geheelAanDoel`; plan `plans/2026-12-07 Geheel en deel — UML zoals EA (plan).md`) gebouwd 07-12; MIM en SysML eerst nagaan met een EA-voorbeeld, CM blijft zoals het is (Mark 07-12). Nog open: *Rounded* als eigen stijl, knikken bijwerken bij een vastgezette zijde | open, hoge prioriteit; (e), (f) en (g) gebouwd 06-12 |
| TRANS-1 | **Transformaties als configuratie, niet als code** (Mark 10-11, hoge prioriteit): regelsets (Mermaid, BPMN-/DMN-XML, ODRL, de inrichtingsartefacten objecttype/zaaktype/formulier/dossier, …) staan nu als `.js`-bestanden in de broncode (`*Regels.js`), en een nieuwe of gewijzigde afbeelding vraagt een release. Doel: bekijken, proefdraaien en bewerken in de UI, en bewaren in het register als configuratie — bitemporeel, met historie en replay. Ontwerp ligt er: `TRANSFORMATIES.md` §9 (regelset als JSON-drager, de entiteit `Transformatie` in het configuratiedomein, de live view "Transformaties" in de Studio, volgorde in §9.5). Open beslissing uit §9.0: regelsets leven waar de profielen (M2) leven, dus dit hangt samen met profielen in het register. Code blijven de lezers, schrijvers en de generieke toepasser | **stap 1 gebouwd 18-11** (activiteit *Transformaties*: tien regelsets bekijken, zeven met regels in woorden, vier proef te draaien; `TRANSFORMATIES.md` §9.6). **Bijgesteld 18-11 (Mark): transformaties worden modelelementen in het profielenproject (PROF-1), geen bestanden; nieuwe volgorde in §9.5.** **Stap 2 gebouwd 18/19-11**: het profiel *Transformatie* (een M2, geen deel van het M3; Mark 19-11, §9.0) en de omzetting regelset ↔ model zonder verlies (`diagramprofielen/transformatie/`, `transformatie/regelsetModel.js`, §9.8); ingebouwde regelsets laden en aanmelden bij de catalogus (vindplaats model). Open, hoge prioriteit: stap 3 (profielenproject, = PROF-1 stap 1), stap 4 (catalogus laadt uit het project, transformaties laden via de catalogus), stap 5 (bewerken als modeloperaties), en de proefbron voor de samengestelde regelsets. Was: eerste stap: §9.5 stap 1 (live view als lezer over de ingebouwde regelsets) en stap 2 (regelset als JSON-bestand) **Let op (03-12):** deze stand is van 19-11; stap 3 is met het sidecar-project (21-11) gebouwd, en TRANSFORMATIES heeft sindsdien verder gewerkt (regelsets, ZAC-route, exports). De actuele stand van stap 4 en 5 is hier niet nagelopen; zie `TRANSFORMATIES.md` §9 |
| PROF-1 | **Profielen (M2) als project** (Mark 10-11). **Naam (Mark 18-11): het sidecar-project** — het project met de M2's en de transformaties, half vastgegroeid aan de tool: zonder profielen valt de tool om, zonder transformaties werkt hij beperkt. Een profiel is ook gewoon een model: de Profiel-ontwerper tekent het al (ElementType ◆ CompartmentType ◆ FieldType, verbindingsregels; `profielOntwerp.js`, heen en terug), maar een eigen profiel staat nu alleen in de browser (localStorage). Doel: een **profielenproject** met een map per profiel, zodat serveropslag, live samenwerken, historie, kopiëren/plakken en branches er vanzelf bij komen; een branch is dan een conceptversie van een profiel en mergen het uitbrengen (modellen veranderen niet mee met elk concept). Hooks, resolvers en adapters blijven code, op id aangewezen (zelfde scheiding als TRANS-1; **besluit Mark 18/19-11: de regelsets komen in dit project als modellen in het profiel Transformatie**, een optioneel M2, met bron en doel als kruisverbanden naar de profielen — `TRANSFORMATIES.md` §9.0 en §9.8). Het echte werk: de Studio laadt één project tegelijk (één set stores, één sync, één outbox); een tweede project ernaast vraagt een eigen set. Tussenstap: de profielenmap alleen-lezen mee laden (past bij "profielen alleen-lezen voor de modelleur", besluit Mark 16-10). **Gemeten 19-11:** alle 27 profielen als ontwerp waren 42.584 elementen (14 MB), waarvan 40.996 van ArchiMate: elke relatie tussen elk paar typen, één verbindingsregel per paar. ArchiMate heeft daarom een abstract basistype `archimate-element` gekregen met de elf relaties daarop (Mark 19-11; profiel 1.1.0); nu 1.726 elementen en 574 kB voor alles samen, dus het past in een project. Mocht ooit "alles mag, behalve" nodig zijn: een constraint "mag niet" op een regel (Mark 19-11; nu nergens nodig). **Volgorde (akkoord Mark 19-11, na overleg met M3-MOF):** de ontwerptaal ís het M3 (een M2 is een model in M3, zoals een M1 een model in M2 is), dus (a) de tekentaal van het Profiel-ontwerp wordt uit `types/m3.js` gegenereerd, met de profielwaarden in een eigen naamruimte en de M3-namen (nu 16 van de 51 eigenschappen van ElementType, deels omgedoopt); M3-MOF levert de indeling (`studio/metamodellen/indeling.js`) en het pakket Transformatie in het M3; (b) de rondreis descriptor → ontwerp-model → descriptor wordt **exact** voor alle 27 profielen, met code op id; (c) export naar het sidecar-project: profielen, transformaties, daarna de weergaven (vormen, iconen als SVG, shape-sets); (d) de tool laadt uit het project in plaats van uit `.js`-bestanden, met een duidelijke fout als een code-id ontbreekt; (e) een projectbrowser op het sidecar-project in de activiteiten Profielen en Transformaties (de tweede boom). Doel: een hele profielinrichting kan naar een instantie van de tool. **Weergaven: besluiten Mark 21-11** (plan `docs/plans/2026-11-21 Sidecar-project — weergaven en starten uit het project (voorstel).md`): vier soorten project (M1 → weergaven → M2 + transformaties → M3), centraal op één server, klantversies als gegenereerde aanpassing; **stap 1 gebouwd 21-11**: profiel *Weergave* (0.1.0) en het weergaveproject met alle vormen, rondreis exact (STUDIO.md "Het weergaveproject"); **stap 2 gebouwd 22-11**: de 187 ingebouwde iconen als SVG-tekst (gegenereerd uit de JSX, die de reserve blijft; `render-svc: npm run iconen`, rondreistest), ook in het weergaveproject; **stap 3 gebouwd 22-11**: de koppeling elementtype → vorm (Weergave 0.2.0, per profiel en shape-set, rondreis exact); weergave- en sidecar-project openen als eigen project; **stap 4 gebouwd 22-11**: soort, versie (alleen omhoog bij uitbrengen, keuze A Mark 22-11) en `gebruikt` in de projectkop, met waarschuwing (`studio/projectGebruik.js`); **stap 6 lokaal gebouwd 22-11**: starten met de profielen en weergaven uit een project (IndexedDB, code als reserve; `studio/startUitProject.js`); **stap 9 eerste deel gebouwd 22-11**: Profiel als container in de M3-taal (1.1.0), diagrammen zijn views, JSON afgeleid en alleen-lezen (`profielContainer.js`); **stap 9 tweede deel gebouwd 22-11** = (e): de activiteiten *Profielen* en *Transformaties* als zicht (gefilterde boom) op het ene project (`projectZicht.jsx`, `boomZicht.js`); **stap 5 gebouwd 23-11** (nog niet uitgebracht): uitbrengen, centrale versies, spiegel met leestoken, vastpinnen (`handlers/studio_centraal.go`, `studio/centraal.js`); **stap 5 als voorstel** met open vragen (plan §8: welke instantie centraal, toegang, vastpinnen of volgen, klant-centrale). **(d) eerste deel gebouwd 21-11 (opt-in):** *Profiel (M3) → Laad de profielen uit dit project in de tool* vervangt bekende profielen op hun plek en registreert onbekende (`studio/profielenUitProject.js`); test: alle 27 uit het sidecar-project laden geeft dezelfde tool (vingerafdrukken, objecten). Open: starten uit het project, de weergaven, kruisverbanden taal ↔ profiel, (e) de projectbrowser. **Code op id gebouwd 21-11:** `diagramcore/types/codeRegister.js` geeft hooks, resolvers en eigen layouts een vaste id bij de registratie; het ontwerp draagt de id's, `vertaalHooks` zet ze terug. De rondreis is exact voor alle 28 profielen (meetlat 0, was 1.725). Volgende: (d) laden uit het project, en de weergaven. **(c) gebouwd 21-11:** het sidecar-project als export (`studio/sidecarProject.js`; Profiel-ontwerp → Exporteer het sidecar-project), met de M3-taal ook als modelleertaal *Profiel (M3)* (`m3Profiel05`) zodat het project te openen en te bewaren is; test dat elk profiel op code na terugkomt. Open in (c): kruisverbanden taal ↔ profiel en de weergaven. STUDIO.md "Het sidecar-project". **(a) en het gegevensdeel van (b) gebouwd 20-11:** de ontwerptaal wordt uit `m3.js` gegenereerd (`studio/activities/ontwerptaal.js`, M3-namen achter `m3:`, dekkingstest), en de rondreis is voor alle gegevens van de 28 profielen exact; wat overblijft is code (115: hooks als functie, resolvers, eigen layouts), de stap "code op id". STUDIO.md "De ontwerptaal is het M3". **Meetlat voor (b), gebouwd 19-11:** `studio/activities/profielRondreis.js` + `render-svc/profielRondreis.*` (`npm run profielrondreis`); stand 19-11: 76 soorten verschil, 1.713 in totaal. De test faalt als het ontwerp meer verliest dan vastgelegd, en vraagt bijwerken als het beter wordt. Code die code blijft: hooks (ca. 150 in 14 soorten, ruim de helft `edgeLabels`), eigen invoervelden, resolvers, vormtekenaars, lezers en schrijvers. Eerdere stappen: (1) ingebouwde profielen als ontwerpdiagram exporteren naar een profielenproject; (2) eigen profielen uit dat project laden in plaats van uit localStorage; (3) het tweede project als parallelle view in de boom. **Gedaan 11-11 (stap 0):** elk profiel heeft een `versie` en het project noteert per profiel de versie waarmee het is bewaard (`profielVersies`; melding bij een nieuwer project, bewaking in render-svc; STUDIO.md "Profielversie in het project"). Met het profielenproject wordt die verwijzing "profiel X, versie N uit dat project": een uitgebrachte versie is een vast punt dat het register altijd kan teruggeven, beter dan insluiten. Keuze Mark 11-11: M1 en M2 blijven apart (één actief project; het profielenproject open je als gewoon project, eventueel in een tweede tab); stap 3 alleen als twee tabs te krap blijken | grotendeels gebouwd (bijgewerkt 03-12): het sidecar-project (21-11, STUDIO.md "Het sidecar-project"), de vier projectsoorten en de centrale plek (ADR 0001, 0003, 0005, 0014), uitgebracht t/m studio 0.48.0–0.50.0. Wat nog open is, staat in `plans/` bij de centrale projecten en de centrale server; deze regel is niet per stap nagelopen |
| KLEM-1 | **Klembord over tabs en projecten** (Mark 11-11). Kopiëren en plakken van elementen (`_klembord` in `maakDiagramActiviteit.jsx`) en van hele diagrammen (`_diagramKlembord` in `modellerenActivity.jsx`) leeft nu in het geheugen van één tab. Zet de inhoud (elementen, relaties, posities, profiel-id, profielversie, bronproject) op een gedeelde plek voor dezelfde Studio (localStorage of BroadcastChannel; het systeemklembord vraagt toestemming), zodat je van project 1 in de ene tab naar project 2 in de andere plakt. Dat is de goedkope vorm van "meer projecten tegelijk"; een tweede project in de boom (zoals Archi) vraagt een tweede set stores, sync en outbox. **De uuid-keuze bij het plakken:** *als hetzelfde ding* (uuid blijft; bestaat hij al in het doelproject, dan bijwerken of conflict, zoals de V3-delta-import) voor de gedeelde kern die in beide projecten hetzelfde element moet zijn, of *als kopie* (nieuwe uuid's, zoals "plakken met kopieën" nu). Regel: dezelfde uuid betekent hetzelfde ding (uuid = identiteit, 31-10). Plakken blijft binnen dezelfde taal; verschilt de profielversie van bron en doel in major, dan weigeren **Gebouwd 11-11:** `studio/klembord.js` (klembord in localStorage met inhoud; keuze "zelfde element" of "kopie" voor elementen en diagrammen; conflict bij zelfde id met andere uuid; STUDIO.md "Klembord over projecten en tabs"). Niet gebouwd: bijwerken van een bestaand element vanuit het klembord (bestaande blijven staan), en kruisverbanden reizen niet mee | gebouwd 11-11 |
| TAB-1 | **Werkkopie per tab of per project** (gevonden 11-11 bij KLEM-1). De werkkopie van de Studio is per browser: de modellen staan in IndexedDB onder `studio05-<profiel>` en de projectidentiteit in localStorage onder `studio-modelleren`, zonder project-id in de sleutel. Twee tabs met twee verschillende projecten schrijven dus naar dezelfde plek; na herladen kan een tab de identiteit van het ene project met modellen van het andere krijgen, en een snapshot stuurt dat mengsel naar de server. Niet nagelopen hoe de Studio zich dan precies gedraagt; wel dat er geen bewaking is. Opties: (a) de opslagsleutels per project-id; (b) bij het laden en vóór een snapshot controleren dat de bewaarde projectidentiteit die van deze tab is, en anders eerst van de server ophalen; (c) een tweede tab met een ander project waarschuwen (BroadcastChannel). Nodig voordat "twee tabs, twee projecten" een aanbevolen werkwijze wordt **Nagespeeld en opgelost 11-11 met (a):** na herladen had tab 1 de naam van project twee met de inhoud van project één, ook in wat een snapshot stuurt. De werkkopie is nu per project (`<basis>::<projectId>`), een tab onthoudt zijn project in sessionStorage, de oude werkkopie verhuist één keer mee, en werkkopieën ouder dan 30 dagen worden opgeruimd (STUDIO.md "Werkkopie per project"; e2e 62). Open: twee tabs op hetzelfde project delen één werkkopie; een lijst "lokale werkkopieën" om er zelf een te openen of weg te gooien; een projectwissel terwijl de stores nog laden is niet afgedekt | opgelost 11-11 (a); rest open |
| AI-1 | **MCP-API voor Omnium** | in uitvoering: stap 1 gebouwd 14-10 (persoonlijke API-tokens + `tools/omnium-mcp` met meldingen en projecten, `.mcp.json`); stap 2 gebouwd 14-10: modellen lezen en wijzigen (`modeltalen`, `project_bekijken`, `model_wijzigen` — zelfde regelset en toepasser als de assistent, als projectsync-operaties); volgende: MCP op afstand (HTTP) |
| AI-2 | **AI-assistent in context (rechtsklik in de projectboom)** | in uitvoering: stap 1 + 1b gebouwd 14-10 (rechtsklik op map of element → gesprek over de map: meerdere talen, submappen, bestaande elementen, doorpraten na Toepassen; velden); stap 2 gebouwd 16-10: vanaf het canvas (rechtsklik op een element of het lege vlak — nieuwe elementen komen op het open diagram) en weghalen (`verwijderen`: element met relaties uit model, diagrammen en boom; ook via de MCP); volgende: bestaande elementen verplaatsen, nieuw diagram passend in beeld; zie `plans/2026-10-14 AI-hulp …` |
| AI-3 | **Sequence via `model_wijzigen`: berichten vouwen samen** (wens ARCHITECTUUR via GQL-ODRL-EXEC, akkoord Mark 08-11) | gebouwd 08-11: `controleerPlan` ontdubbelt op type, paar én naam; een taal met `assistent.herhaling` ontdubbelt niet en met `assistent.zelfVerbindingen` mag een verbinding naar zichzelf (sequence: beide; `profielen.json` opnieuw gegenereerd). Punten en activaties voor berichten uit een plan bestonden al (06-11, `sequence/plaatsUitPlan.js`); de MCP zegt nu welke code hij draait (`tools/omnium-mcp/codestand.mjs`: commit bij het starten vs. nu, in `omnium_wie_ben_ik` en als waarschuwing boven `model_wijzigen`). Zelf herladen doet hij niet: herstarten. |
| BOOM-1 | **Elementen leven in de projectboom** (geen losse elementenlijst meer; Mark 14-10: "vanzelf waar de context is: het diagram") | stap 1 + 2 gebouwd 14-10: boomregel `volgDiagram` — een niet-ingedeeld element volgt het eerste geplaatste diagram waarop het staat; bij lokale wijzigingen (tekenen, slepen, import), bij het plaatsen van een diagram en bij het laden (migratie). Stap 3 gebouwd 15-10: M3 `ElementType.uitwerking` — een use case (collaboratie, actie/aanroep, subproces, toestand, requirement) is ouder in de boom: diagrammen en elementen hangen eronder (slepen, assistent/MCP via `map`, dubbelklik opent de eerste uitwerking). Stap 4 gebouwd 16-10: de elementenlijst onderin toont alleen wezen (anders "alle elementen staan in de boom"), onder "Niet ingedeeld" alleen profielen met zwervende diagrammen plus één ＋, `uitwerking`/`gedragsVerwijzing` als vinkje in de profiel-ontwerper. Open: de elementenlijst helemaal weg zodra ook importen en de EA-lezer alles plaatsen |
| ERFT-1 | **Overerving als modelgegeven na een V3-import** (FUNDAMENT/Mark 06-11, project Inrichten op cg-test: `GehandicaptenparkeerkaartAanvraag.erft = "Aanvraag"` stond na de import alleen als diagramlijn `gen-…` met `bron.isGeneralization` op de twee import-diagrammen; een nieuw diagram met beide entiteiten toont geen overerving, en de export verliest hem zodra die diagrammen weg zijn). Oorzaak: de heenreis (`store/adapters.js` → `canoniek-uml/adapter.js`) maakt van `erft` een presentatie-edge per diagram, niet een connector `generalisatie`, net als composities vóór 15-09. Voorstel: heenreis → `generalisatie`-connector (één per `erft`, getekend op elk diagram waar beide staan), plus een migratie die oude `isGeneralization`-edges vouwt tot connectoren (zoals `vouwOudeComposities`); de terugreis leest connectoren al | gebouwd 06-11 (`afgeleideConnectoren.js`, branch feat/erft-gebruik) |
| GEBR-1 | **«gebruikt» naar een referentielijst-item (RLI)** (Mark/FUNDAMENT 06-11, doorloop model: AanvraagPartij.partijrol is van type RLI Partijrol). (a) **Automatisch**: de Studio legt nu nergens vanzelf een «gebruikt»-lijn bij het kiezen van een veldtype — ook niet voor enumeratie of gegevenstype; zulke lijnen komen alleen uit de V3-heenreis (`store/adapters.js`, incl. ref-items). Voorstel: een veldtype naar een enumeratie/gegevenstype/RLI legt (of hergebruikt) een `gebruik`-connector van het element naar dat type, en haalt hem weg als geen veld het type meer gebruikt; getekend op elk diagram waar beide staan. (b) **Handmatig**: `gebruik` staat RLI als doel al toe; vanaf een **relatie die als lijn met anker** getekend is (AanvraagPartij) weigert het canvas een nieuwe lijn — bron moet het anker/de doos van de relatie kunnen zijn. V3-export ongewijzigd (integer met `$ref`) | gebouwd 06-11 (`synchroniseerGebruik`, hook `magVerbinden`; branch feat/erft-gebruik) |
| UNDO-1 | **Eén Ctrl+Z voor boom en diagram** (Mark 06-11: "de boom en het diagram hebben een andere undo. Moet dat eigenlijk?"). Nu heeft elk profiel een eigen model-undo (zundo per store) en de boom een eigen structuur-undo; een handeling die beide raakt (element in een package slepen: relatie + plaats in een map) draait met één Ctrl+Z maar half terug. Voorstel: één projectbrede stapel van handelingen, elk een stap over alle stores (zoals de operaties van de projectsync al per handeling gebundeld zijn); Ctrl+Z draait de laatste eigen handeling terug, waar de focus ook is | open; ~2–3 dagen; de dubbele weergave is per 06-11 afgevangen (`GeplaatstElement`) |
| TEST-1 | **Wankele e2e** `10-studio-selectie` "klik met een paar pixels muisbeweging" (16-10): slaagt ~2 van 3 keer; muistiming, los van functionaliteit. Stabiliseren (wachten op selectie i.p.v. vaste pauze) | **niet meer reproduceerbaar (03-12)**: 150 runs van spec 10 zonder fout (30× en 20× herhaald, 4 en 8 workers, verse server); de spec wacht al op de selectie met `expect.poll`. Verwant en opgelost 01-12: specs 35 en 61 (`await import()` in `page.evaluate`, `web/vite/README.md`) |
| LAYOUT-3 | **Use case-layout: kruisingen en secundaire actoren** (18-10, meting ARCH-PROJECT op "Omnium architectuur": auto 6–14 kruisingen vs. Mark 0–3, secundaire actoren altijd links, lijnen 1,3–1,8× langer). (a) secundaire actoren rechts van het kader op de hoogte van hun use cases — M3-MOF: "secundair" hoort bij de rol in de use case (de associatie: wie initieert), niet als vaste eigenschap van de actor; de stijl leidt "rechts" daaruit af (een actor zonder initiërende associatie staat rechts); (b) barycenter-ordening actoren ↔ use cases (2–3 vegen) tegen kruisingen; (c) actor op de gemiddelde y van zijn use cases, generalisatie-kind onder de ouder; (d) use cases in één kolom in het kader, include/extend-doelen in een tweede kolom; (e) kader strak om de use cases. Referentie: Marks handwerk in `docs/architectuur/omnium-architectuur.studio-project.json` (usecase05) | later |
| LAYOUT-2 | **Auto-layout vervolg** (na 18-10): (a) sequence: levenslijnen van links naar rechts in de afgeleide afhankelijkheidsvolgorde (Mark), berichten blijven op hun volgorde; (b) lijnen in dezelfde kolom niet door een element laten lopen (routeren); (c) DMN, GraphQL en OAS ook de richtingen van de leesvolgorde aanbieden naast hun eigen layout; (d) posities en maten in één undo-stap | later |
| LAYOUT-4 | **Omhangen tussen groupings (ArchiMate)** (22-10, vraag van ARCH-PROJECT na `containerVoor` als lijst): een lid dat van grouping A naar grouping B gesleept wordt, verliest nu zijn aggregatie uit A — "omhangen" zoals bij packages (`hangOmNaarContainer`). Bij ArchiMate kan een element in meer groupings zitten (thema én domein; aggregatie met meer gehelen mag). Mark 23-10 (via ARCH-PROJECT): omhangen blijft de standaard; wens is een tweede gebaar dat het lid óók in B hangt zonder het uit A te halen (gedeeld lidmaatschap). Let op: Alt+slepen is al "uit de container tillen" (`canvas/nesting.js`), dus Ctrl+slepen of een menukeuze. Niet in de release van studio 0.24.0 | wens |
| TRANS-2 | **T-sets of T-scripts** (Mark 23-11): een transformatie die stappen combineert, eerst t1, dan t2, dan t3 (bv. in → tussen → uit). Nu is elke transformatie één stap in, tussen of uit (`TRANSFORMATIES.md` §9.9). Vorm nog open: een element in het profiel Transformatie met een geordende lijst verwijzingen naar transformaties, en de toepasser die het plan van de ene als bron van de volgende geeft | later |
| STUDIO-REG | **Studio-opslag in het register (EYODF)** (Mark 23-11): `studio_projecten`, de ops, `studio_project_uitgaven` (stap 5) en de metadata van de gedeelde plaatjes (SHARE-1 e) zijn gewone tabellen buiten het register. Kandidaat om ze in één keer als register-entiteiten in het configuratiedomein te zetten: toegang via beleid, GraphQL en API, historie (een uitgave intrekken, met notificatie aan de instanties die haar vastpinnen). Bewust niet in stap 5: één stuk los verhuizen helpt niet, en het vraagt een rebuild op elke instantie | later |
| PROF-2 | **Ordening van de profielen** (Mark 23-11): eerste indeling in groepsmappen gebouwd (`studio/profielGroepen.js`); Mark denkt na over de definitieve. Te bevestigen: Canoniek datamodel bij Gegevensmodellering, SysML + Requirements als eigen groep, OWL komt bij Linked data. Wens: statisch/dynamisch (en zo de groep) als **eigenschap van het profiel** in het M3, zoals `aard` op een elementtype, zodat de mappen eruit volgen | open. Besluit Mark 03-12: de groepen (`profielGroepen.js`, ordening naar herkomst) en de profielsets (`profielsets.js`, wat een gebruiker aangeboden krijgt) blijven naast elkaar bestaan; de definitieve indeling van de groepen is nog aan Mark |
| ADR-1 | **Architectuurbeslissingen als ADR** (Mark 23-11): de vele besluiten (centrale plek, versies, projectsoorten, in/tussen/uit, ordening, …) als ADR's vastleggen, in het architectuurproject in Omnium (EYODF). Idee: een **ADR-profiel** (M2), familie van Requirements; ArchiMate heeft geen element voor een beslissing (de motivatielaag kent principle, requirement, constraint, assessment), het Enterprise Metamodel van TOGAF ook niet (wel de buren: principle, constraint, assumption, requirement, gap; besluiten staan daar in het Decision Log van de governance, niet als entiteit; rechtgezet 03-12). Eerste stap: een wrap-up van de sessie van 21–23-11 als ADR's. **Gedaan 23-11**: veertien ADR's als document in `docs/architectuur/adr/` (Mark: eerst als document). Ook 23-11: de veertien ADR's op app in het project *Omnium architectuur* (map *4 Besluiten (ADR)*), bij gebrek aan een ADR-profiel als requirement. Volgende: een ADR-profiel, en de veertien daarnaar omzetten | eerste stap gedaan 23-11 (veertien ADR's als document in `docs/architectuur/adr/` 0001–0014 en als requirement op app); **03-12: het ADR-profiel is gebouwd** (`adr05`, MADR, besluit Mark; nog niet uitgebracht). Dezelfde dag omgebouwd naar een kaart met compartimenten (profiel 2.0.0: betrokkenen, beslisfactoren, gevolgen als regels, met optionele verwijzing). **06-12: de veertien op app omgezet naar besluiten** (Mark; diagram *Besluiten centrale projecten (21–23-11)*, requirements weggehaald, het lege Requirements-diagram moet nog met de hand weg). Open: een documentsjabloon dat een besluit als MADR-markdown afdrukt, kruisverbanden naar TOGAF zodra dat profiel er is (M2, `togaf05`) |
| SHARE-1 | **Gedeelde plaatjes — vervolg** (gebouwd 16-10, api 0.17.0): (a) bijwerken zonder open Studio (server tekent na een MCP-wijziging; vraagt een server-tekenaar voor alle profielen); (b) beheeroverzicht over alle projecten voor de admin; (c) eventueel verlooptermijn per link; (d) bij een privé-model waarschuwen vóór delen (Common Ground is open, elders misschien niet); (e) na FTV: metadata als register-entiteit (eat your own dog food), rechten via beleid, bytes blijven in MinIO; (f) eventueel versies van een actueel plaatje bewaren | later |
| HELP-5 | **Meldingen-overzicht voor de beheerder** (Mark 16-10): tabel met filter op status/soort, sorteren, badge met aantal open in de activiteitenbalk, antwoorden vanuit het overzicht; plus een status **"klaar om op te pakken" (gerefined)** tussen nieuw en in behandeling (Mark 16-10) — raakt de enum Meldingstatus in het domein `meldingen` (codegen, dus api-release) | **gebouwd 03-12** (branch `feat/help-5-meldingenoverzicht`): knop met teller in de activiteitenbalk, tabel met tellers, filter op status en soort, zoeken, sorteren, behandelen vanuit het overzicht (STUDIO.md "Meldingen-overzicht voor de beheerder"; e2e 86). De status `klaar` in de enum Meldingstatus en `statussen` in `GET /api/meldingen` zijn door BACKEND gebouwd (03-12, branch `feat/meldingstatus-klaar`, wordt api 0.39.0; geen schemawijziging, geen rebuild); de Studio toont de status zodra de server hem noemt. Open: beide uitbrengen. Een register dat het domein meldingen uit een eigen Studio-project genereert, kent `klaar` pas als de enum ook in dat project staat |
| HELP-1 | Gewone help afmaken volgens `plans/2026-09-10 Begeleiding in de Studio` | ✅ fase 1 + eerste tips (14-10); checklist open (§28.4) |
| HELP-2 | Kennismakingstour (zoals de MusicBrain-editor) | ✅ gebouwd (14-10) |
| HELP-3 | Bugs en wensen melden vanuit Omnium (formulier + schermafbeelding, F8 en een kader trekken), gedogfood als register-entiteit | ✅ gebouwd (14-10); vervolg: mail via NotificatieDefinitie, regel in de PEP-bundel |
| HELP-4 | **Help → Over Omnium: link naar de releaselogs** (studio-CHANGELOG en RELEASE.md, bij de draaiende versie) | ✅ 14-10: Help → Releaselog en Wat is er nieuw; plus de strook "nieuwe versie" |
| CG-1 | **Codegen: zelf-relaties** (A → A, bv. Melding "dubbel van"): nu twee keer `<a>_id`; de doelkant heeft een eigen kolomnaam nodig (bv. `doel_melding_id`) | **opgelost 23-10** — verwijskolom `doel_<a>_id`, doeltype expliciet in `TypeMeta.DoelTypenaam` (`docs/CODEGEN.md` §7.3c) |
| AUD-1 | **Wie registreerde?** Een registratie legt het tijdstip vast, niet de gebruiker (alleen indirect in `request_body`). Voor audit en "wie meldde/reageerde" een kolom `door` op `registratie`, gevuld uit de claims | open (gevonden 14-10) |
| PSET-1 | **Profielsets: een voorinstelling van talen per gebruiker** (Mark 02-12; plan `plans/2026-12-02 Profielsets …`). Acht sets; de gebruiker kiest in *Studio-instellingen → Talen*, de beheerder stelt voor in *Gebruikers*; een voorkeur, geen beperking; een taal met inhoud in het project blijft zichtbaar | **gebouwd en uitgebracht 03-12** (stap 1–2 in studio 0.53.0, stap 4 in 0.54.0, stap 3 in api 0.38.0). Open: de proef van stap 4 tegen de echte api (Mark kijkt zelf op app); sets beheerbaar maken door de beheerder (niet gepland) |

**AI-1, stap 1 (14-10, gebouwd):** persoonlijke API-tokens (`gebruikers/token.go`, *Gebruikers →
Mijn API-tokens*) en de MCP-server `tools/omnium-mcp` (stdio, SDK 1.32): `omnium_wie_ben_ik`,
`meldingen_lijst`, `melding_bekijken` (met schermafbeeldingen als afbeelding), `melding_reageren`,
`melding_behandelen`, `projecten_lijst`. Gekoppeld via `.mcp.json` in de repo-root; token als
omgevingsvariabele `OMNIUM_TOKEN`. Zie `tools/omnium-mcp/README.md`.

**AI-1 — MCP-API.** Een MCP-server (Model Context Protocol) op Omnium, zodat een AI-client
(Claude Desktop/Code, een eigen assistent) projecten, modellen en registergegevens kan lezen en,
met rechten, wijzigen. Zelfde opzet als MusicBrain (navragen: SDK, transport, auth). Tools op M1
(model: elementen, relaties, diagrammen, mappen; via de projectsync-operaties, zodat het gewoon
operaties zijn die iedereen live ziet) en op M0 (registreren/lezen via de bestaande API, door de
PEP). Auth: dezelfde gebruiker en rol, plus "alles dicht tenzij" per project; schrijven alleen
met recht schrijven. Eerder idee: TD2 (MCP voor testdata).

**AI-2 — AI-assistent in context.** Rechtsklik op een map, element of diagram → "Vraag de
assistent…". De assistent krijgt die context (de selectie en het profiel/M2) en stelt operaties
voor op het model, die je ziet en bevestigt voordat ze worden toegepast (één ongedaan te maken
stap). AI-aanpak: BYOK + proxy met codes, zoals de MusicBrain-editor; later lokale/EU-LLM.
Voorbeelden van Mark:

- *"Maak een use case-model met de actoren gebruiker en beheerder. Gebruiker: maak feature
  request, bekijk status meldingen (extended door voeg foto of document toe), bekijk help.
  Beheerder: behandel meldingen."*
- *"Voeg de volgende attributen toe aan deze klasse: aap: string, noot: int, mies: tekst."*

Bouwt op dezelfde gereedschapsset als AI-1 (één set modeloperaties, twee ingangen: MCP van
buiten, assistent van binnen).

**Zo doet MusicBrain het** (nagekeken 14-10, `D:\Git\Muziek\MusicBrain`): één toolset
(`editor/src/modular-mb/recipe/tools.ts`, `TOOLS` + `runTool`, per tool `mutating`) voedt
zowel de assistent als de MCP-server (`tools/mmb-mcp/src/server.ts`: low-level `Server` uit
`@modelcontextprotocol/sdk`, alleen stdio, geen auth, importeert de editor-code via tsx en werkt
op een project-JSON). De assistent werkt **preview-first**: leestools direct, wijzigende tools op
een kopie (`sim`) en verzameld als voorstel; *Toepassen* = één undo-stap. BYOK (DeepSeek, Claude
via `@anthropic-ai/sdk` in de browser, OpenAI, Ollama) of de eigen proxy met codes (`/ai/*`).
Voor Omnium: tools op de projectsync-operaties (dan zijn toepassingen gewone operaties die
iedereen live ziet), en voor de MCP liever streamable HTTP met de Omnium-sessie/token en
projectrechten dan alleen stdio, zodat hij ook tegen app werkt.

**Ontwerp HELP-3:** `plans/meldingen/2026-10-14 Bugs en wensen melden vanuit Omnium (voorstel).md`.

## Actuele triage: integrale review 2026-09-30

De [integrale review](reviews/2026-09-30-omnium-integrale-review.md) bevat
bewijs, bronverwijzingen en acceptatiecriteria. Dit zijn **open voorstellen**;
de review heeft geen applicatiefixes uitgevoerd. Onderstaande triage gaat voor
de historische volgorde verderop in dit document.

| Prioriteit | Items | Eerstvolgende uitkomst |
|---|---|---|
| P0 | SEC-01, SEC-02 | SVG-sanitization en geen GraphQL-mutaties via GET |
| P1 | READ-01, TIME-01, VAL-01 | consistente reads, doorgegeven peilmomenten, presence/ref-validatie |
| P1 | ST-01, ST-02 | betrouwbare dirty/opslagstatus en atomaire imports met conflicten |
| P1 | QA-01, QA-02, LIMIT-01, REL-01 | echte cross-platform tests, Omnium-E2E, resourcebudgetten en releasebeleid |
| P1 | PERF-01, DOC-01, BIZ-01 | reproduceerbare nulmeting, actuele onboarding, licentie-/pilotkeuze |
| P1/P2 | TIME-02, RT-01/02/03, MM-01/02/03 | materiele queries en gefaseerde model-/toolroundtrips; volgorde op klantbehoefte |
| P2 | READ-02, UX-01 | historische paginering en toetsenbordbediening |

Review uitgevoerd: normale Go-tests groen; 718 frontendtests groen bij expliciete
testdiscovery. Let op: `npm test` zelf draaide op Windows nul tests (QA-01).
Aanwezig maar nog geen volledige roundtrip: MIM-profielimport, ArchiMate Exchange-
import, OAS naar canoniek en ERD-notatie. Zie de capabilitymatrix in het rapport.

[Walkthrough voor nieuwe lezers](OMNIUM_WALKTHROUGH.md).

## Historisch overzicht

> **Samengesteld**: 2026-04-07 (laatst bijgewerkt 2026-04-28)
> **Bron**: alle `.md` bestanden, Go-code TODOs, planbestanden, ontwerpgedachten en frontend-code in de v06 codebase.
> **Doel**: één overzicht van alle openstaande features, ideeën, verbeterplannen en toekomstige stappen.

---

## 0. Acute issues — IDE / editor (2026-04-27)

### 0.0 Studio — geïntegreerde werkbank (VS Code-stijl) — ✅ RAAMWERK GEREED (2026-06-17)
- Nieuwe geïntegreerde werkbank op `/studio` (`web/vite/studio.html`) die de losse functie-pagina's onder één VS Code-achtige schil brengt: uitbreidbare iconenbalk links + centrale werkvlakken met auto-hide tree-browser (links) en eigenschappen-paneel (rechts).
- Architectuur in `src/studio/`: `activityRegistry.js` (uitbreidbaar register), `useStudioStore.js` (Zustand, paneel-stand + pin-stand per activiteit, persist), `ActivityBar.jsx`, `SidePanel.jsx` (auto-hide overlay + resize + pin), `StudioShell.jsx`, `MenuBar.jsx` + `buildMenus.js` + `menuBus.js` (menubalk), `icons.jsx`, `studio.css`.
- Activiteit-contract (`Sidebar`/`Main`/`Inspector` + optionele `Provider`/`menus`) houdt de onderliggende modules (`dmn/`, `bpmn/`, `bericht/`, `umleditor/`) ongewijzigd en gescheiden.
- **Auto-hide panelen**: pin/unpin per paneel per activiteit. Unpinned = rail in de layout; hover toont een overlay die vanzelf inklapt bij focusverlies (~350 ms, behalve bij focus op een invoerveld). Te bedienen via menu **Beeld**.
- **Menubalk bovenin** (Bestand · Beeld · Ga naar · [activiteit] · Help), flexibel per activiteit via `menus` (override/extend) + `menuBus` voor ontkoppelde acties. Voorbeeld: DMN "Tabel → Nieuwe beslistabel".
- **Menubalk per activiteit uitgebreid** (2026-06-17): submenu-ondersteuning (flyout) in `MenuBar.jsx`; verankerde volgorde in `buildMenus.js` (Bestand · [activiteit] · Beeld · Ga naar · Help). UML-IDE heeft nu **Bestand** (importeer/exporteer/upload), **Bewerken** (undo/redo + **Maak ▸** alle REP-typen + notitie/constraint), **Publiceer** (publiceer/delta/rebuild/publiceer+rebuild) en **Beeld** (nieuw diagram, herlaad, bestanden-paneel, auto-layout, **Uitlijnen ▸**). `IdePage` luistert op `uml:*`-events; `DiagramCanvas` op `uml:layout` (alleen actief diagram); `voegNieuwRepToe`/undo-redo direct op de store. DMN/BPMN/Bericht kregen eigen menu's met export.
- **Index-link**: `SchemaIndexHeader.jsx` linkt nu naar `/viz/react/studio.html`.
- Geregistreerd: UML-model (fullMain → `IdePage`), DMN-tabellen, BPMN-processen, berichtdefinities (allen herbruikt). Placeholders (concept): API's, Toegangverlening (FTV/PBAC), Rollen, Referentielijsten.
- Volledige uitleg: `docs/STUDIO.md`. Hergebruikt bestaande libs (React, Zustand, FlexLayout via IdePage, bpmn-js).
- Vervolg: placeholders invullen (API/OpenAPI-beheer, FTV-policies, rollen-data, referentielijst-beheer); DMN-modellering t.z.t. bij de UML-activiteit voegen.

### 0.0.1 Beslissing: DMN-representatie — dmn-js vs. zelfgebouwde tabel-editor (open, 2026-06-30)
- **Situatie**: de DMN-activiteit gebruikt nu **beide** naast elkaar als tabs: de **DRD-tab** draait op `dmn-js` (Camunda/bpmn.io, `src/dmn/DmnModeler.jsx`) voor de DRD-graaf + standaard beslistabel-viewer en DMN 1.3 XML import/export; de **Tabel-tab** draait op de **zelfgebouwde** `src/dmn/DmnTableEditor.jsx`, waarvan de kolommen binden aan velden uit het canoniek model (drag-drop FieldRef, enum/type-inferentie uit het metamodel).
- **Afweging**:
  - *dmn-js*: standaard-conform (DMN 1.3, FEEL), interop/export naar Camunda e.d., DRD-graaf gratis, vendor-onderhoud. Maar: zware bundle (~1 MB), eigen styling die we niet beheren (geen dark-thema → "papier"-workaround toegepast), kent het canoniek model niet.
  - *DmnTableEditor*: diepe integratie met het canoniek model + metamodel, volledige controle over UX/thema, lichter. Maar: zelf onderhouden, geen DMN-standaard-interop tenzij we zelf naar DMN-XML serialiseren, geen DRD-graaf.
- **Voorlopige richting** (te bevestigen): omdat de kern van dit project *model-gedreven generatie vanuit het canoniek model* is, is de zelfgebouwde, model-gebonden representatie het strategische middel en is `dmn-js` het best te positioneren als optionele *view/export-laag* (DRD tekenen, naar DMN-XML exporteren) i.p.v. bron van waarheid. Twee representaties synchroon houden is de echte onderhoudslast → één bron aanwijzen (het model).
- **Vervolg**: keuze maken; bij "model = bron" een serializer model → DMN-XML overwegen zodat dmn-js puur als viewer kan draaien.

### 0.0.2 OAS 3.0-ondersteuning in het oas31-profiel — ✅ KERN GEREED (2026-07-11), restpunt: volledige transformatie
- Het `oas31`-profiel is per 2026-07-10 een vrijwel volledige **OAS 3.1**-representatie (api/servers, parameters/responses op operaties, property-details, benoemde componenten als pass-through — zie `docs/STUDIO.md`).
- **Gekozen aanpak (2026-07-11)**: géén apart `oas30`-profiel maar één adapter met een **versie-schakelaar** — de descriptor is voor beide dialecten gelijk. Bij de import volgt na de bestandskeuze een dialectkeuze (auto/3.0/3.1, default auto = volg het openapi-veld); de keuze landt als **oas-version**-property op het api-element (metamodel) en stuurt de export: 3.0 vouwt `type: [T,"null"]` terug naar `nullable: true` en laat `$ref`-siblings weg. Het interne model is 3.1-vormig (`nullable` → `|null`-type; `example` en `examples` beide gelezen).
- **Bijvangst**: de oas-version op het api-element omzetten transformeert de export al tussen de dialecten op de beheerde onderdelen (nullable/type-arrays, $ref-siblings, voorbeeld-vorm).
- **Restpunt (t.z.t., "leuk voor later")**: volledige 3.0↔3.1-transformatie — `exclusiveMinimum/Maximum` (boolean ↔ getal), content-/mediatype-vormen, `example` → `examples`-array bij promotie naar 3.1, en pass-through-delen (benoemde componenten in `meta`) meevertalen.

### 0.1 Editor-v2 `removeChild` crash blijft levensgroot in beeld
- Symptoom: `Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node` toont na elke pagina-edit; alleen Vite-dev-server herstart helpt voorlopig.
- Eerdere RAF-deferral fix in `MetamodelEditor.jsx` werkt niet voor alle render-paden (HMR vs cold load).
- Onderzoek: ResizeObserver in XyFlow vs HMR-replace, eventueel `key`-strategie of strict-mode toggling per pagina-load.

### 0.2 IDE mermaid-import is "kapot" — ✅ OPGELOST (2026-04-27)
- Was: alleen klassen kwamen binnen, geen velden, geen edges, geen default diagram.
- Root cause: IDE-pad ging `rawUMLNaarEditor` → `editorNaarV3Model` → `v3ModelNaarStore`. `editorNaarV3Model` (`src/umleditor/metamodel/types.js:669`) ondersteunt geen velden op entiteit-niveau (V3 EntiteitModel kent alleen GE's) en geen directe entiteit→entiteit edges, dus die werden stilletjes weggegooid.
- Oplossing — "rawUML"-pad zonder V3-tussenstap, lossless:
  - Nieuwe `rawEditorNaarStore(graaf, opts)` in `src/store/adapters.js`: 1-op-1 mapping van editor-nodes/edges naar IDE-store; behoudt velden op entiteiten en directe ent→ent edges; één overzicht-diagram met posities uit de bron.
  - `ImportDialog.jsx`: textuele UML-imports worden ingepakt als `_format: "raw-editor"` (niet meer als V3-envelope).
  - `pages/IdePage.jsx` `handleImportResult`: extra case `"raw-editor"` → `rawEditorNaarStore`.
  - `DetailsPanel.jsx`: voor entiteit met losse velden tonen we `VeldenEditor` met een waarschuwingsbanner ("gebruik B6 om te splitsen"). Bewerkbaar — kleine opschoning vóór splitsen blijft mogelijk.
  - Nieuwe `valideerVoorV3(state)` in `adapters.js`: vlagt entiteit met velden (V3-001) en directe ent→ent edges (V3-002). Pas bij export/build af te dwingen.
  - 19 nieuwe unit-tests in `src/store/rawEditorAdapter.test.js`, inclusief end-to-end tegen alle 5 demo-`.mmd`-bestanden. Totaal 110/110 groen.
- Vervolg (apart op te pakken): UI-banner bij "Exporteer V3" en "Publiceer/Rebuild" die `valideerVoorV3` aanroept en overtredingen toont met directe links naar B5/B6/B7.

### 0.3 Orphan-testbestanden 01–04 falen bij IDE-import — ✅ OPGELOST (2026-04-27)
- Direct gevolg van 0.2; opgelost via dezelfde `rawEditorNaarStore`-route.
- End-to-end tests toegevoegd in `src/store/rawEditorAdapter.test.js` voor alle 5 demo-bestanden (orphan-detectie + placeholder-roundtrip).

### 0.4 B5/B6/B7 alleen in IDE, niet in editor-v2 — ✅ OPGELOST (2026-04-28)
- B5 (Cast entiteit naar GE) en B6 (Splits velden naar GE's) zijn nu ook beschikbaar in de editor-v2 via een rechtsklik-contextmenu op losse entiteitnodes.
- Rechtsklik op enkelvoudige entiteit → nieuw "Refactor"-menu (menuType `"refactor"`) met:
  - **✂️ Splits velden naar GE's...** (B6): opent dialoog met checkboxes per veld → maakt per veld een nieuw GE-node + compositie-edge; verwijdert velden uit de entiteit.
  - **🔄 Cast entiteit naar GE...** (B5): opent dialoog met dropdown voor de parent-entiteit → converteert node-type naar `gegevenselement`; verwijdert losstaande entiteit-edges; voegt parent-edge toe.
- Implementatie: `MetamodelEditor.jsx` (`handleSplitsBevestigen`, `handleCastBevestigen`, dialoog-state); `ContextMenu.jsx` (nieuw `"refactor"` menuType); `editor.css` (`.refactor-dialoog-overlay`, `.refactor-dialoog-*`, dark-mode).
- Undo-integratie: beide acties pushen een canvas-snapshot → `Ctrl+Z` werkt.
- Bij meervoudige selectie toont rechtsklik op entiteit nog steeds het domein-menu (ongewijzigd).
- B7 (nieuwe relatie tussen twee entiteiten) is in editor-v2 al ingebouwd via de drag-connect-flow; geen aparte actie nodig.

### 0.5 IDE B5 Cast-naar-GE: window.prompt → modal dropdown — ✅ OPGELOST (2026-04-28)
- Was: `handleCastNaarGE` in `DiagramCanvas.jsx` delegeerde naar `promptCastNaarGE` (window.prompt + genummerde tekstlijst).
- Opgelost: inline modal met `<select>` dropdown, analoog aan de B5-modal in editor-v2 en de B6-splits-modal in de IDE.
  - `castDialoog` state: `{ entId, entNaam, kandidaten: [{id, naam, domein}], parentId }`.
  - Kandidaten: alle entiteiten uit de store, gesorteerd op zelfde-domein-eerst, daarna alfabetisch, met domeinnaam als suffix.
  - `handleCastDialoogBevestigen` roept `castEntiteitNaarGE` uit `transformations.js` aan, verwerkt warnings via `window.confirm`, past lokale RF-state aan (node-type → `gegevenselement`), en roept `passToePatch`.
  - Import `promptCastNaarGE` verwijderd; `castEntiteitNaarGE` toegevoegd aan import uit `./transformations`.
  - Theming via CSS-variabelen (`--ide-panel-bg`, `--ide-input-bg`, etc.) — werkt in zowel light als dark mode.
- Bestanden: `DiagramCanvas.jsx`.

### 0.6 Node-tekstleesbaarheid in dark mode — ✅ OPGELOST (2026-04-28)
- Was: in dark IDE-modus waren `.node-typenaam`, `.veld-naam` en `.veld-type` licht van kleur (`#e2e8f0`, `#cbd5e1`, `#64748b`). Omdat node-achtergronden altijd lichte user-defined kleuren zijn (bijv. `#bbf7d0`), was de tekst slecht leesbaar.
- Opgelost: dark-mode CSS-overrides voor node-tekstkleuren zetten tekst altijd op donker:
  - `.node-typenaam`: `#0f172a` (was `#e2e8f0`).
  - `.veld-naam`: `#1e293b` (was `#cbd5e1`).
  - `.veld-type`: `#475569` (was `#64748b` — zelfde waarde maar nu bewust als "donker op lichte achtergrond").
  - `.node-veld.enum-waarde`: `#92400e` donkere amber (was `#fcd34d` geel — onleesbaar op lichte achtergrond).
  - `.node-veld.leeg`: `#64748b` (was `#475569` — iets lichter maar nog steeds leesbaar op wit/lichtgroen).
- Motivatie: node-achtergronden zijn altijd lichte, user-defined `kleur`-waarden; de dark-mode-state geldt voor de IDE-omgeving (panelen, toolbars, canvas), niet voor node-inhoud.
- Bestand: `editor.css`.

### 0.7 Project Browser — domein hernoemen + verwijderen
- Hernoemen: prompt voor nieuwe naam → controle of doelnaam al bestaat → alle elementen + diagrammen met `domein === oud` updaten.
- Verwijderen: confirm-dialoog met telling van te raken elementen + diagrammen → cascade delete of verplaatsen naar `(geen domein)`.
- Beide via rechter-muisklik op het domein-mapje in de Project Browser.

### 0.9 IDE-fixes: tab-naam sync + validatie scope & leesbaarheid + verwijder-acties (2026-04-29)

#### Tab-naam sync bij hernoemd diagram — ✅ OPGELOST
- Was: `renameDiagram()` in de Zustand-store updaten de diagramnaam in de store, maar de FlexLayout-tab hield zijn oude naam.
- Opgelost: nieuwe helper `renameDiagramTab(model, diagramId, nieuweNaam)` in `layoutConfig.js` loopt via `model.visitNodes()` alle tabs af, vergelijkt `node.getConfig().diagramId` en vuurt `FlexLayout.Actions.renameTab` af.
- Twee aanroeppaden gedekt: rechtsklik in Project Browser (`ProjectBrowser.jsx` prop `onRenameDiagram`) en F2-toets in `IdePage.jsx`.
- Bestanden: `src/ide/layoutConfig.js`, `src/ide/ProjectBrowser.jsx`, `src/pages/IdePage.jsx`.

#### Rebuild-validatie: domein-scope + leesbare foutmeldingen — ✅ OPGELOST
- Was: `validateV3Model()` valideerde altijd het volledige model, ook wanneer in de publiceer/rebuild-dialoog slechts één domein geselecteerd was. Foutmeldingen gebruikten index-context (`entiteiten[17].relaties[3]`) — onleesbaar.
- Opgelost:
  - Nieuwe optionele parameter `domeinFilter?: string[]` in `validateV3Model(v3, domeinFilter)`. Entiteiten waarvan `ent.domein` niet in de filter staat worden overgeslagen; cross-referentie-checks idem.
  - Context-strings gebruiken nu typenamen: `Trefwoord`, `Trefwoord.Rel_KA` i.p.v. `entiteiten[17].relaties[3]`.
  - `handleDialogChange` in `IdePage.jsx` hervalideert met de geselecteerde domeinen wanneer de `beschikbareDomeinen`-checkbox wijzigt.
- Bestanden: `src/validation/validateV3Model.js`, `src/pages/IdePage.jsx`.

#### A3: afgeleide velden op relatie triggeren ASOC-expansie — ✅ OPGELOST
- Was: in `DiagramCanvas.jsx` werd de forward/reverse ASOC-trigger berekend op basis van `(el.data?.velden || []).length`. Een afgeleid veld toevoegen aan een relatie zonder gewone velden expandeerde de relatie niet.
- Opgelost: trigger-formule telt nu zowel `velden` als `afgeleideVelden` mee — één regel wijziging in de `useEffect`. De canonieke `relatieVorm()`-helper in `shared/asoc.js` (al correct) blijft single source of truth voor de uiteindelijke vorm.
- Bestanden: `src/ide/DiagramCanvas.jsx`.

#### B6 + 0.7: diagram + domein verwijderen via PB-rechtsklik — ✅ OPGELOST
- Was: rechtsklik in de Project Browser kon alleen elementen verwijderen. Diagrammen en domeinen waren alleen via omwegen weg te krijgen.
- Opgelost:
  - `BrowserContextMenu.jsx`: twee nieuwe menu-items "🗑️ Verwijder diagram…" (op `diagram`-nodes) en "🗑️ Verwijder domein…" (op `domain`-nodes).
  - `layoutConfig.js`: nieuwe helper `closeDiagramTab(model, diagramId)` (analoog aan `renameDiagramTab`) sluit alle FlexLayout-tabs die op het diagram wijzen.
  - `ProjectBrowser.jsx`:
    - **Diagram verwijderen**: confirm met telling van nodes/edges + duidelijke melding dat elementen in het model blijven; daarna `deleteDiagram` + `onDeleteDiagram` callback voor tab-sluiten.
    - **Domein verwijderen**: tweetraps-confirm. Eerste vraag toont telling van elementen + diagrammen en bevestigt verwijdering van het domein-label (elementen verhuizen impliciet naar "(geen domein)"). Tweede vraag biedt cascade-delete (alle elementen + diagrammen ook weg). "(geen domein)" pseudo-domein wordt expliciet geweigerd.
  - `IdePage.jsx`: `handleDeleteDiagram` callback + `closeDiagramTab` import + nieuwe `onDeleteDiagram`-prop op `<ProjectBrowser>`.
- Bestanden: `src/ide/BrowserContextMenu.jsx`, `src/ide/ProjectBrowser.jsx`, `src/ide/layoutConfig.js`, `src/pages/IdePage.jsx`.

#### Visuele e2e-tester (Playwright) — ✅ SKELET TOEGEVOEGD (2026-04-30)
- Doel: agent (en mens) kan visueel UI-flows verifiëren met screenshots, traces en headless/UI-runs.
- Toegevoegd:
  - `web/vite/playwright.config.js`: chromium-project, baseURL via `PLAYWRIGHT_BASE_URL` (default `http://localhost:5173`), trace + screenshot on failure.
  - `web/vite/tests/e2e/01-ide-laadt.spec.js`: smoke — `/ide/` laadt en window-hook is beschikbaar.
  - `web/vite/tests/e2e/02-verwijder-diagram-context-menu.spec.js`: rechtsklik op diagram → "Verwijder diagram" zichtbaar → annuleren → diagram blijft staan.
  - `web/vite/tests/e2e/helpers/model.js`: `injectMinimaalModel(page)` — vult store met 2 entiteiten + 1 diagram via `window.__useModelStore`.
  - Dev-only hook in `src/store/useModelStore.js`: in `import.meta.env.DEV` exposeren we `window.__useModelStore` voor test-injectie. In productie tree-shaked.
  - npm scripts: `test:e2e`, `test:e2e:ui`, `test:e2e:install`.
  - `.gitignore`: `playwright-report/`, `test-results/` uitgesloten.
- Setup eenmalig: `cd web/vite && npm i -D @playwright/test && npm run test:e2e:install`.
- Voorwaarde: vite dev-server moet draaien (taak `vite: dev server (v06)`).

---

### 0.8 Verzamelde UML-UI-issues / vragen (2026-04-29)

Inventarisatie van een batch vragen en bugs over editor-v2 én IDE. Ge­ordend op grootte; onderlinge afhankelijkheden gemarkeerd.

**A. Bugs (klein–middelgroot)**

1. **ASOC edge-labels worden niet getoond.** Eerder werkte de spiegel-conventie: het label *aan de ankerkant* van de A→anker edge is feitelijk het label *bij B*, en omgekeerd. Daarbij hoort: alleen de relatie­eigenschappen (multipliciteit bij A, multipliciteit bij B, naamLabelHeen, naamLabelTerug) bewerken op de relatie-node; edges zijn slechts visualisatie. Status: regressie — ergens gesneuveld.
2. **Lege veld-compartiment in entiteit-nodes** geeft een dubbele lijn. Wanneer een entiteit géén directe velden heeft (normale situatie in V3) moet het lege compartiment verborgen worden zodat er nog één scheidings­lijn overblijft.
3. **Afgeleid veld toevoegen aan een relatie expandeert deze niet naar associatie­klasse.** ✅ OPGELOST (2026-04-29) — trigger in `DiagramCanvas.jsx` telt nu ook `afgeleideVelden` mee.
4. **V3-import in IDE bouwt diagram niet op.** Bij import van een V3 JSON die uit editor-v2 komt (mét layout) wordt in de IDE geen diagram gereconstrueerd. Doel: editor-v2 als schetsblok kunnen gebruiken en naar IDE exporteren *inclusief* layout (posities, edges, anker-posities).

**B. Features (middelgroot)**

5. **Verplaatsbare edge-labels.** Labels (rolnamen, multipliciteiten, anker-labels) moeten met de muis verplaatst kunnen worden, met persistente offset. Persistentie­paden:
   - V3 JSON (per edge: `labelOffset`, eventueel per label-type)
   - IDE-store / IDE-export
   - DB-publicatie + MetaRegistry round-trip
   - Beide UI's (editor-v2 en IDE) moeten lezen/schrijven
6. **Diagram verwijderen via rechtsklik in IDE Project Browser.** ✅ OPGELOST (2026-04-29) — confirm met telling, sluit ook open tabs.
7. **Domein verwijderen via rechtsklik in IDE Project Browser.** ✅ OPGELOST (2026-04-29) — tweetraps-confirm met cascade-keuze; "(geen domein)" geweigerd.

**C. Backlog / nieuwe features (groter)**

8. **Notes en constraints als element.** UML-stijl note + constraint nodes met stippellijn-anchor naar een element of (liefst) ook naar een edge. Zowel in editor-v2 als IDE; persistentie in V3 + IDE-store + DB.
9. **Afgeleide associaties / GE's / RELs.** Analoog aan afgeleide velden: een relatie of GE die compleet door regels berekend wordt (CEL-expressie over andere model­elementen). Vraagstukken om uit te werken:
   - Berekening: live (FE) vs. gematerialiseerd (BE) — instelling per item
   - Cache-invalidatie bij wijziging van bron-elementen (lijkt op view-refresh in DB)
   - Effect op API/GraphQL: read-only veld vs. virtueel endpoint
   - Visuele markering in UML (oranje + cursief, analoog aan afgeleide velden, maar dan op edge/node-niveau)
   - Round-trip via V3 JSON + MetaRegistry
   - Ontwerpdocument apart maken voordat er code geschreven wordt
   - **Relaties: ontwerp + structuur 2026-10-11** (branch `feat/afgeleide-relaties-backend`): live berekend bij lezen, geen tabel; V3/codegen/MetaRegistry/rondreis/schemadiff/schema-API gebouwd; evaluator (`celexpr` + `afleiding`) in /full en GraphQL gebouwd. Doelobjecten in GraphQL (`<rol>_doelen`) gebouwd. Open: materieel peilmoment, inverse navigatie, zelf-relatie (doelkolom valt samen met eigen FK). Zie `docs/plans/2026-10-11 Afgeleide relaties backend — ontwerp.md`. GE's nog open.
10. **Taal als fundamenteel aspect (i18n / meertaligheid).** Discussie­stuk in `docs/2026-04-29 taal aspect.md`: moet meertaligheid een **core-aspect** worden van representaties (à la `materieel` → optioneel `aanvang/einde`; analoog `talig` → optioneel `taal`-veld op _Data, met multipliciteit "enkelvoudig per taal"), of blijft het een per-register modellerings­keuze (zoals nu de `Taalvariant`-cluster in het kennis-domein)? Onderzoek nodig naar:
    - Bestaande patronen / standaarden in CMS-, API- en register-wereld (Drupal/Magnolia/Adobe AEM, OData, JSON-LD `@language`, IETF BCP 47, ICU, INSPIRE, ISA²)
    - Impact op MetaRegistry, codegen, schema-API, querystring (`?taal=nl`), GraphQL en frontend-rendering
    - Multipliciteit-semantiek: "enkelvoudig in tijd én in taal" als gecombineerde constraint
    - Migratie-pad voor bestaande registers

---

### 0.9 V3 uitwisseling: A4-rev (diagrammen), B5 (label-offsets), C8 (notes/constraints) — datalaag IMPLEMENTED (2026-05)

Voortgang op punten A4 (V3-import diagrammen), B5 (verplaatsbare edge-labels) en C8 (notes/constraints) op het niveau van het V3-uitwisselingsformaat en de IDE-adapter:

- **A4-rev (V3 ↔ IDE diagram-roundtrip):**
  - Go: `V3Diagram` / `V3DiagramNode` / `V3DiagramEdge` toegevoegd in `model/v3_format.go`; veld `Diagrammen` in `V3Model`.
  - IDE: `storeNaarV3Model` exporteert benoemde diagrammen (`Overzicht` blijft afgeleid en wordt geskipt); `v3ModelNaarStore` importeert ze terug naar de zustand-store.
  - Codegen blijft transparant: kent het veld niet, maar bewaart het door JSON-roundtrip.
- **B5 (verplaatsbare edge-labels — datalaag + UI):**
  - Go: `V3LabelOffsets { heen?, terug? }` met `V3Offset { x, y }` per `V3DiagramEdge`.
  - IDE-store: edge `data.labelOffsets.{heen,terug}.{x,y}`; geüpdatet via bestaande `updateDiagramEdge(diagramId, edgeId, patch)`.
  - Adapter: serialiseert offsets alleen als ze gezet zijn (≠ {0,0}).
  - UI: `MetamodelEdge.jsx` rendert nu twee extra labels (`naamLabelHeen` en `naamLabelTerug`) met UML-driehoekjes (▶ / ◀), schaal-bewust draggable (zoom-correct), en met dubbelklik-reset naar default-positie. Werkt op compositie- én associatie-edges.
  - Test: `v3_b5_c8_roundtrip.test.js` valideert dat offsets behouden blijven door storeNaarV3Model + v3ModelNaarStore.
- **C8 (notes en constraints — datalaag):**
  - Go: `V3Notitie` (gele post-it: tekst, positie, kleur, breedte, hoogte) en `V3Constraint` (lichtblauwe rounded-rect: naam, expressie, taal, scopeRefs[]) toegevoegd; velden `Notities` en `Constraints` op `V3Model`.
  - IDE-store: nieuwe element-types `notitie` en `constraint`. Scope-edges van een constraint naar elementen (`structuralEdges` met `data.kind === "scope"`) worden bij export omgezet naar `scopeRefs` en bij import teruggevormd. Scope-edges zijn semantisch altijd zichtbaar en kunnen niet verborgen worden.
  - Adapter-roundtrip getest in `v3_b5_c8_roundtrip.test.js`.

**Open follow-ups:**
- B5: cross-platform — editor-v2 leest/schrijft `labelOffsets` nog niet; idem MetaRegistry/DB-publicatie.
- C8: UI-rendering ontbreekt nog (palette-icons voor "notitie" en "constraint", node-componenten in IDE-canvas, scope-edge styling als gestippelde grijze lijn). Datalaag is klaar zodat dit zonder format-wijziging kan worden aangevuld.

---

## 1. README.md — TODO-sectie (lijnnummers 811+)

### API & Backend

```
05  Log àlle requests en responses? (hoe?)
08  Loop tijdsreizen nog eens na (KVK voorbeelden) want corrigeren is nu nog hetzelfde als wijzigen. Je hebt twee soorten tijdreizen (of 3).
10  Testdata, bootstrap
11  Autogen testdata vanuit model
```

### Drie extra registratiemanieren (plan 2026-04-28)

Plan: één gedeelde engine `RegistreerCore` met drie schrijflagen.
Sessieplan: zie `/memories/session/plan.md`.

- ✅ **Fase 1 (geneste full-payload, 2026-04-28).** Een `WijzigingRequest.opvoer/afvoer` mag een geneste boom bevatten (zelfde shape als `GET /full/{padnaam}/:id`-response). De server splitst die in platte wijzigingen, één per representatie. Audit-granulariteit blijft fijnmazig; de originele geneste payload wordt letterlijk in `Registratie.RequestBody` bewaard. Implementatie: [handlers/registration_normalizer.go](../handlers/registration_normalizer.go), `RepresentatiePlusNaam.RawPayload` in [model/REST request models.go](../model/REST%20request%20models.go), wiring + raw-body-capture in [handlers/registration_handlers.go](../handlers/registration_handlers.go). Tests: [handlers/registration_normalizer_test.go](../handlers/registration_normalizer_test.go) + [handlers/registration_normalizer_nploc_test.go](../handlers/registration_normalizer_nploc_test.go).
- ✅ **FK-propagatie (2026-04-28, cross-cutting).** Client hoeft de parent-FK (`{ent}_id`) **nooit** mee te sturen in geneste children — de normalizer injecteert die automatisch via `injecteerParentFK` in `registration_normalizer.go`. Geldt voor Fasen 1/2/3. E2E geverifieerd: POST NatuurlijkPersoon zonder FK in children → response bevat `natuurlijkpersoon_id` in alle child-records.
- ✅ **Padnaam-fallback in flat format (2026-04-29).** `GetByVeldnaamMetPayload` valt nu terug op `Padnaam` (meervoud) als de outer key niet als `Veldnaam` (enkelvoud) bekend is. Hierdoor werkt het klassieke platte format ook met `"persoonsidentificaties"`/`"namen"` (consistent met geneste format). Implementatie + nieuwe `GetAllByPadnaam` in [model/metaregistry_plumbing.go](../model/metaregistry_plumbing.go); 4 subtests in [model/metamodel_test.go](../model/metamodel_test.go).
- ✅ **Input-structs gesaneerd (2026-04-29).** `_Input`-structs van materiële GE's/relaties (`NatuurlijkPersoon_Burgerschap_Input`, `Bereikbaarheid_Input`, en CG-types `Initiatief_Planning/Product/Bijdrage/Beoordeling_Input`) hadden directe `Aanvang *Date`/`Einde *Date` velden, terwijl de MetaRegistry deze al als onderliggende GE's (`*_Aanvang`/`*_Einde`) definieert. Resultaat: payloads met `"aanvang": {"datum": "..."}` faalden op unmarshal (object → string). Velden verwijderd; de normalizer splitst `aanvang`/`einde` nu correct uit als aparte wijzigingen — conform Hub+_Data ontwerp.
- ✅ **Fase 0 (refactor, 2026-04-29).** Pure engine `RegistreerCore(ctx, db, req, audit) (RegistreerResult, *RegistreerError)` geëxtraheerd in [handlers/registration_core.go](../handlers/registration_core.go). Alle helpers in [handlers/registration_helpers_generiek.go](../handlers/registration_helpers_generiek.go) gebruiken nu `context.Context` i.p.v. `*gin.Context` (mechanische refactor; helpers gebruikten `c` enkel voor `c.Request.Context()`). De ONGEDAANMAKING-tak leeft in `verwerkOngedaanmaking`. `RegistreerMetNieuweAanpak` in [handlers/registration_handlers.go](../handlers/registration_handlers.go) is nu een dunne Gin-adapter (~75 regels, was ~513): rawBody lezen → normaliseren → `AuditMeta` bouwen → Core aanroepen → JSON-response. Response-shape (incl. `registratieId`-alias) ongewijzigd. Tests: 4 nieuwe core-tests in [handlers/registration_core_test.go](../handlers/registration_core_test.go) (happy path, BeginTx-fout, Insert-fout/rollback, audit-velden); bestaande gin-handler-tests blijven groen.
- 🟡 **Fase 2 (REST/CRUD per padnaam, deels af).**
  - ✅ **DELETE per padnaam (2026-04-29).** `MakeDeleteEntityByMetaHandler` in [handlers/crud_handlers.go](../handlers/crud_handlers.go) laadt het record, bouwt een `RegistreerRequest` met één `Afvoer`-wijziging en delegeert naar `RegistreerCore`. Audit-trail + transactiegedrag identiek aan POST `/registratie/`. Geregistreerd in [routes/addroutes_helper.go](../routes/addroutes_helper.go); OpenAPI uitgebreid in [handlers/openapi_generator.go](../handlers/openapi_generator.go) (`delete`-operatie op `{padnaam}/{id}`). PFK-types worden expliciet afgewezen met 400 (composite key niet adresseerbaar via één URL-id) — gebruik daar POST `/registratie/`. Tests: 3 nieuwe scenario's in [handlers/crud_handlers_test.go](../handlers/crud_handlers_test.go) (PFK afwijzing, 404, happy-path delegatie).
  - ✅ **PATCH /full/{padnaam}/:id (2026-04-29).** JSON Merge Patch (RFC 7396) op onderliggende GE's/RELs. Pure wijziging-builder in [handlers/wijziging_builder.go](../handlers/wijziging_builder.go) (`BouwWijzigingen(input) → []WijzigingRequest + meldingen[]`); handler `MakePatchFullEntityByMetaHandler` in [handlers/crud_handlers.go](../handlers/crud_handlers.go) delegeert naar `RegistreerCore`. Hybride wrapper-detectie (variant A mét, B zonder ENT-wrapper). `?modus=registratie|correctie` (default `registratie`); correctie vereist `rel_id` per GE/REL. ENT-velden zelf zijn niet patchable (400). Response bevat `meldingen[]` met niet-fatale waarschuwingen (genegeerde `rel_id` in registratie, no-op items in correctie). Route en OpenAPI bijgewerkt. **Parent-context disambiguatie**: bouwt `RepresentatiePlusNaam` direct vanuit `og.Doeltype` i.p.v. globale `GetByVeldnaamMetPayload` — lost veldnaam-collisions op (bv. `"naam"` = `NatuurlijkPersoon_Naam` én `ApiStandaard_Naam`). Tests: 12 scenario's in [handlers/wijziging_builder_test.go](../handlers/wijziging_builder_test.go). Foutcodes en design gedocumenteerd in [docs/REST_CRUD.md](REST_CRUD.md).
  - 🟡 **ETag / If-Match (concurrency, optioneel, follow-up).** Ontwerp gedocumenteerd in [docs/REST_CRUD.md](REST_CRUD.md) (sectie "Concurrency"). Niet in code in deze iteratie — implementatie vergt een query die de hoogste `registratie_id` voor een entiteit bepaalt over meerdere onderliggende GE-tabellen.
- **Fase 3A (GraphQL: directe core-calls, 2026-04-30).** De HTTP-roundtrip in `dynql/mutation_resolvers.go` is verwijderd. Mutations `registreer` / `corrigeer` / `maak_ongedaan` roepen nieuwe `handlers.RegistreerJSONCore` direct aan (één audit/transactie-pad). Pure cores `WijzigEntiteitCore` en `VoerEntiteitAfCore` geëxtraheerd; PATCH/DELETE-handlers zijn nu dunne Gin-adapters.
- 🟢 **Fase 3B-light (per-ENT typed mutations, 2026-04-30).** Voor elk entiteit-type registreert [dynql/typed_mutations.go](../dynql/typed_mutations.go) drie mutations: `wijzig<Typenaam>(id, patch: JSON!)`, `corrigeer<Typenaam>(id, patch: JSON!)`, `voer<Typenaam>Af(id)`. Modus zit in de naam (geen `modus`-arg). Hergebruikt PATCH/DELETE-cores. Tests in [dynql/typed_mutations_test.go](../dynql/typed_mutations_test.go).
- 🟢 **Fase 3B-full (typed `<Typenaam>PatchInput`, 2026-05-xx).** Het `JSON!` scalar in `wijzig<X>`/`corrigeer<X>` is vervangen door dynamisch gebouwde `*graphql.InputObject` types. Nieuw bestand [dynql/input_type_builder.go](../dynql/input_type_builder.go): `BuildPatchInputTypes()` bouwt bij startup `<GETypenaam>Input` (via reflectie op `_Data`-structs) en `<Typenaam>PatchInput` (via `OnderliggendeGegevenselementen`). Materieel: `aanvang`/`einde` sub-inputs (`PlumbingDatumInput`). Relaties: secundaire FK opgenomen. Tests in [dynql/input_type_builder_test.go](../dynql/input_type_builder_test.go) (8 cases). Resolvers onveranderd — graphql-go deserialiseert InputObject naar `map[string]interface{}`.

Out-of-scope (BACKLOG): server-side ID-allocatie; optimistic concurrency (`If-Match`/ETag); `Idempotency-Key` deduplicatie; bulk-operaties op collections.

- 🟡 **Domein/parent-context filter op `GetByVeldnaamMetPayload` (2026-04-29).** De huidige globale lookup faalt bij veldnaam-collisions tussen domeinen (`"naam"` = `NatuurlijkPersoon_Naam` én `ApiStandaard_Naam`); de payload-key disambiguatie (`<ent>_id`) helpt alleen als de juiste FK-kolom in de payload zit. Voorgestelde uitbreidingen:
  - `GetByVeldnaamBijOuder(ouderMeta, jsonRolnaam)` — kijkt alleen in `ouderMeta.OnderliggendeGegevenselementen`. Sterkste vorm; al gebruikt in PATCH-builder via `og.Doeltype`.
  - `GetByVeldnaamWithinDomein(veldnaam, domein, payloadKeys)` — beperkt tot één domein. Nuttig in `RepresentatiePlusNaam.UnmarshalJSON` als parent al bekend is (POST `/registratie/` met geneste payload, normalizer).
  - Doel: ook in POST `/registratie/`, full-POST en GraphQL-mutations parent-context-aware disambigueren in plaats van te leunen op `<ent>_id` in de payload of de WARN-fallback. Verwijdert een hele klasse "verkeerd type gekozen"-bugs.

### Validatie (R1 + R2, input-structs, gegevenstypen-testmodel)

**Validatie-walker** (`model/validation_walker.go`): reflecteert over exported fields op zoek naar `schema:"datatype:X"` tags; voor string-kinded velden wordt `ValideerWaarde(datatypeNaam, s, veldPad)` aangeroepen. Gecombineerd resultaat = één `ValidationResult` met alle fouten. Aanroeppad: `ValideerRepresentatie(rep)` → walker → `ValideerWaarde` per veld.

- ✅ **R1: BSN 11-proef + IBAN mod-97 + NLPostcode regex (sessie 2026-04).** `ValideerWaarde` dispatcht op datatypeNaam; eigen implementaties voor BSN (11-proef), IBAN (mod-97), NLPostcode, Emailadres, URL, Kleur, GeoPunt enz. in `gegevenstypen_datatype_registry.go`. Tests in `model/validation_test.go`.
- ✅ **R2: Validatie-walker + `ValideerRepresentatie` (sessie 2026-04).** Walker reflecteert `_Input`-structs; groepeert foutmeldingen per veldpad; retourneert HTTP 422 bij eerste ongeldige request in `registration_core.go`. `ValideerRepresentaties([]Representatie) error` als batch-helper. Tests: `TestValideerRepresentatie_Walker` + `TestValideerRepresentatie_InputStructBSN` in `model/validation_test.go`.
- ✅ **Normalizer-regressions gefixed (sessie 2026-04).** Twee bugs in batch-registraties:
  1. FK-injectie (`injecteerParentFK`) gebruikte `GetID()` i.p.v. `leesIntUitRawMap(rawMap, childMeta.EntiteitIDKolom)` — nieuwe helper in `handlers/registration_normalizer.go`.
  2. `leidRelIDVoorHubKindAf` gaf "niet eenduidig"-error bij >1 actieve hub; nu `max(actieveHubIDs64)` retourneren (normalizer interleaved [hub, aanvang, hub, aanvang]). Test bijgewerkt: `TestLeidRelIDVoorHubKindAf_ErrorsOnAmbiguousActiveHub`.
- ✅ **`_Input`-structs missen `schema:"datatype:..."` tag (sessie 2026-04).** Walker werkt op de `_Input`-struct (die gematerialiseerd wordt in `registration_core.go`), niet op `_Data`. Oplossing: (1) tag handmatig toegevoegd aan `NatuurlijkPersoon_Persoonsidentificatie_Input.Bsn`; (2) `inputContentField` in `cmd/codegen/conventions.go` propageert nu `schema:`-tags (datatype, enum) naar gegenereerde `_Input`-structs. Test: `TestValideerRepresentatie_InputStructBSN`.
- ✅ **`TestEntiteitGegevenstypen` + Postman collection (sessie 2026-04).** Handmatig aangemaakt testmodel in het gegevenstypen-domein:
  - 6 nieuwe Go-bestanden: `model/gegevenstypen_modellen_entiteiten.go`, `_ge_rel.go`, `_methods.go`, `_input.go`, `gegevenstypen_metaregistry.go`, `gegevenstypen_enum_registry.go`.
  - Entiteit `TestEntiteitGegevenstypen` + Hub GE `TestEntiteitGegevenstypen_TestGEGegevenstypen` met één `_Data`-struct die elk string-gebaseerd valideerbaar gegevenstype (BSN, KvK, NLPostcode, IBAN, Emailadres, Telefoonnummer, URL, UrlHttps, Kleur, GeoPunt, KorteTekst, AN40, AN200, Datum, Duur) als apart veld met `schema:"datatype:X"` tag bevat.
  - Init-functies gekoppeld in `model/metaregistry_plumbing.go` (na `initGegevenstypenDatatypeRegistry`).
  - Postman-collectie: `postman/validatietest-gegevenstypen.postman_collection.json` met 13 requests: entity aanmaken, happy path, één invalid request per datatype (requests 2–11), en multi-fout test (request 12). Verwacht HTTP 422 bij elke invalid request.

### Afgeleide velden

```
15  *Afgeleide velden*
    - opnemen in:
      a. de wijzigings handler: de nu-staat uitrekenen m.b.v. go packages voor CEL etc.
      b. de database (liever niet)
    - opnemen in de API's of niet?
    - maken voor NP naam incl. naamgebruik
```

### Referentielijsten

```
16  Referentielijsten
    - vullen met data
    - meer lijsten
```

### React frontend (bestaande pagina's)

```
20  react - edit popups
    - corrigeren en afvoeren hebben heel weinig met elkaar te maken en staan gebroederlijk naast elkaar
      - functioneel scheiden
        - door niet te klikken maar rechts te klikken: bekijk | bewerk | voer af
        - door eerst een popup met alle data te tonen in een view-kaart
        - op die kaart:
          1 bewerk (= afvoer + nieuwe opvoer) (enkelvoudig is eigenlijk altijd dit)
          2 corrigeer (= corrigeer)
          3 voer af zonder opvolger

21  react pagina's
    - enkelvoudig meervoudig tonen (1 of *)
    - corrigeert registratie r ook een lijntje tekenen?
    - enkele view:
      - inhoudelijke info over wijzigingen
      - Klikken op gerelateerde record: record ophalen en ook tonen, inclusief kinderen en relaties
      - Dan kun je het hele model doorklikken
      - inklappen inclusief kinderen tonen (klein, maar zonder data)?

25  react pagina's uitbreiden met:
    - (latere!) ongedaangemaaktheid van regs tonen
    - dit is een soort 'blik op de toekomst'
```

### UML Model versies

```
30  UML model versies
    - ~~delta tussen een nieuwe en de huidige bepalen~~ ✅ (schemadiff + IDE Delta-knop)
    - ~~impact van de delta bepalen (breaking of niet)~~ ✅ (ernst-classificatie in schemadiff)
    - Export naar MIM linked data json iets
    - kleur uit EA importeren
```

### UML Editor (EditorV2)

```
31  UML editor
    - meerdere canvassen, per domein één (of naar keuze)
    - afhankelijkheid kunnen instellen
    - overerving zelf kunnen tekenen ✅
    - ~~alignen~~ ✅ (context menu align-acties)
    - relatie-visualisatie:
      - ~~met velden: associatieklasse~~ ✅ (ASOC-patroon: anker + 3 edges)
        - ~~probleem: de lijnen tussen A en REL en REL en B zijn geen relaties, maar alleen maar de link~~ ✅
          - ~~ze hebben een richting: hoe visualiseren?~~ ✅ (directioneel checkbox + pijl op anker→B)
      - ~~zonder: alleen een lijn met een label "relatie"~~ ✅ (collapsed badge)
      - labels bij rollen verplaatsbaar (hoe in V3 en metareg?)
    - ~~V3 import ASOC alleen bij velden~~ ✅
    - ~~reverse ASOC behoudt directioneel~~ ✅
    - ~~default bestandsnaam opslaan = versie~~ ✅
    - ~~normaliseer alle relaties (toolbar + context menu)~~ ✅
    - ~~snap alle elementen naar grid (toolbar + context menu)~~ ✅
    - ~~auto-layout: logische ordening van alle REPs (ENT centraal, GE's eronder/ring, RELs tussen ENTs, per domein gegroepeerd) — toolbar `🎯 Auto-layout` + rechtsklik op canvas~~ ✅
    - ~~kopiëren/plakken van nodes tussen diagrammen (Ctrl+C/V + rechtsklik)~~ ✅
    - ~~Shift+drag entiteit vanuit PB = ENT + alle onderliggende GE's/relaties~~ ✅
    - edge-eigenschappen conceptueel incorrect: A-anker en anker-B zijn geen relaties maar links
      - Toekomst: edit via relatie-node, niet via edges
    - grid-grootte instelbaar (optioneel)
```

### IDE

```
35  IDE
    - ~~multiselect in PB~~ ✅ (Ctrl+click toggle, Shift+click range)
    - ~~drag and drop GE en ENT is er al: relaties moeten getekend~~ ✅ (auto-add owner + doel entiteiten)
      - ~~niet altijd (reproduce)~~ ✅
    - ~~drag and drop - complete (shift?): ENT + alle GE's (en RELs) mee?~~ ✅ (Shift+drag entiteit bevat alle onderliggende + doel-entiteiten worden auto-toegevoegd)
    - ~~Ctrl+click multi-select + multi-drop~~ ✅
    - auto-order
    - ~~dubbelklik op edge: straighten~~ ✅ (berekenKortsteHandles)
    - undo / redo doet het niet ✅ 
    - edge types: ~~compositie~~✅, ~~overerving~~✅, ~~associatieklasse~~✅ (!)
    - ~~diagram of any element rename in PB~~ ✅ (tab-naam sync via `renameDiagramTab` + PB-prop + F2-handler — 2026-04-29)
    - domeinkleur instellen, uberhaupt properties van domein instellen mogelijk ✅
      - welke properties allemaal?
    - layout bar verplaatsbaar ✅
    - any bar
    - afgeleide velden CEL expressie breakout met kleurcodes en autocomplete enzo? Proberen met testwaarden
    - voorbeelden en testwaarden in REPs (t.b.v. expressies bijv. maar ook als document bij example)
    - velden (attr) ook omschrijving
      - meer dan dat: [0..*] enz
    - ~~normaliseer alle relaties~~ ✅ (gedeeld via MetamodelEditor)
    - ~~snap naar grid~~ ✅ (gedeeld via MetamodelEditor)
```

### Codegenerator

```
40  Generator
    - optie om project leeg te halen voor het genereren
      - optie database drop tables of migreer
      - oppassen met reflijst plumbing in generiek!
```

### Database migratie

```
45  Database migratie / backup naar json
    - dat dus
```

### Overige uit README

```
- Error handling and TODO validation of input data  (lijn 11)
- TODO: implement and enforce singularity/plurality constraints  (lijn 529)
- Reeds afgevoerde records kunnen niet weer afgevoerd worden (todo: goed testen)  (lijn 703)
- Een _data element op een GE (todo, punt 2 eerst)  (lijn 745 — DONE in DB)
```

---

## 2. docs/TODO.md — API Logging

```
## API logging
- [ ] Voeg file-based API logging toe voor requests en responses.
- [ ] Schrijf logs naar een configureerbaar pad via env var (bijv. `API_LOG_FILE`).
- [ ] Voeg logrotatie toe (max size / aantal backups / age).
- [ ] Log minimaal: timestamp, method, path, status, latency, request-id.
- [ ] Maak body logging configureerbaar (uit in productie, aan in debug).
- [ ] Voeg redactie toe voor gevoelige velden (bijv. tokens, bsn, auth headers).
- [ ] Documenteer alle env vars en defaults in README.
```

---

## 3. docs/IDE.md — Toekomstige fasen

### Fase 3 (Multi-diagram) — onvoltooide items

```
- Meerdere diagram-tabs naast elkaar
- Node toevoegen aan diagram ≠ element aanmaken
- Node verwijderen van diagram ≠ element verwijderen
- Diagram-scoped viewport persistentie
```

### Latere-fase items (uit ontwerpbeslissingen)

```
- Lokale persistentie eerst: Zustand persist → localStorage. Database-sync en multi-user is een latere fase.
```

---

## 4. docs/DEVLOOP.md — Geen expliciete TODO's

Documentatie is actueel. Geen openstaande items gevonden.

---

## 5. plans/2026-03-29 Forms plan 01.md — Content Editor Plan

### Toekomstige features (expliciet "buiten scope Iteratie 1-2")

```
- Inline editing in tabeloverzicht
- Bulk-operaties
- Export CSV/Excel
- Tijdreis in editor (peil-/tijdstipkiezer)
- Audit-trail weergave per record
- RBAC op veld-/formulierniveau
- Visuele drag-and-drop formulier-builder
```

---

## 6. plans/2026-03-29 Forms plan 02.md — Content Editor Plan (uitgebreid)

### Iteratie 2 — Custom Formulieren (nog niet geïmplementeerd)

```
15. Formulierdefinitie-schema — JSON-formaat dat layout en veldgroepering beschrijft
16. <CustomFormulier> — Renderer die formulierdefinitie + schema-API data combineert
17. Conditionele zichtbaarheid — Velden/secties tonen/verbergen op basis van andere veldwaarden
18. Formulierdefinities opslaan — In database of als JSON, gekoppeld aan entiteittype
```

### Toekomstige features (buiten scope Iteratie 1-2)

```
- Inline editing in tabeloverzicht
- Bulk-operaties (meerdere records tegelijk bewerken/verwijderen)
- Export naar CSV/Excel
- Formele/materiële tijdreis in de editor (peil-/tijdstipkiezer)
- Audit-trail weergave per record
- Role-based access control op veld-/formulierniveau
- Drag-and-drop formulier-builder (visueel, à la form.io)
```

---

## 7. plans/2026-03-29 referentielijsten PLAN.md

### Openstaande overwegingen

```
- Cross-model referentielijsten: nu buiten scope, maar structuur moet dit niet blokkeren.
  Referentielijsten en gegevenstypen zijn potentieel generiek over modellen heen. Toekomstige iteratie.
- Items-relatie FK constraint: referentielijst_id is altijd het ID van de gebonden instantie.
  Nu via applicatielogica afgedwongen; in toekomstige iteratie evt. DB CHECK constraint.
- Codegenerator aanpassen voor referentielijsten (buiten scope huidig plan).
```

---

## 8. plans/2026-03-31 dynamic graphql plan — Dynamische GraphQL

Volledig plan voor vervanging van de huidige gqlgen-implementatie:

```
Fase 1: Infrastructuur — dependency graphql-go/graphql, directory dynql/ met 7 bestanden
Fase 2: Output types bouwen — per MetaRegistry entry met reflectie
Fase 3: Query resolvers — full entity, lijst, registraties, formeel tijdreizen
Fase 4: Mutation resolvers — registreer mutation → hergebruik registratie-flow
Fase 5: Integratie — vervang gqlgen, verwijder graph/ (~10.300 regels)
Fase 6: Verfijning — field selection, enum types, afgeleide velden, referentielijsten

Verder overwegen:
- Typed mutations later? Generieke data:JSON mutation aanvullen met typed input-types per domein.
- Subscriptions? graphql-go/graphql ondersteunt geen subscriptions out of the box.
```

---

## 9. ontwerpgedachten/2026-04-03 domeinen — Domeinbeheer

```
Uitgangspunten:
- Een schema heeft een primair domein
- "domein" in alle top level elementen opnemen (ENT, enum, gegevenstype)
- schema_domeinen tabel in database met endpoint
- Bij opslaan schema: primair domein checken en toevoegen als het niet in de tabel staat

Editor:
- Domein als "actief domein"
- Nieuwe base types automatisch het domein geven
- GE met domein Y niet koppelbaar aan ENT uit domein X → melden, vragen om verplaatsing
- Validatie vóór publish/rebuild:
  o waarschuwing als meerdere domeinen door elkaar staan
  o waarschuwing als domein leeg is
- Rebuild alleen toestaan voor het geselecteerde domein

Visualisatie:
- Niet-actieve domein-elementen fletser
- Domein-boundary (dashed rounded-corners-rechthoek) als hulp-element
```

---

## 10. UML_EDITOR_INTEGRATIE.md — Editor toekomst

### uml-editor/README.md — Toekomstige mogelijkheden

```
- MetaRegistry-generatie: editor-output omzetten naar Go-code (MetaRegistry entries + struct definities)
- Validatie: controle op naamconventies, verplichte velden, referentiële integriteit
```

---

## 11. GRAPHQL.md — Next Steps

```
1. Implement Task Resolvers — Start with the existing Task model since you already have it
2. Implement Entity Resolvers — Use Entity A/B as templates
3. Add Filtering — Enhance queries with filter inputs
4. Add Sorting — Support ordering results
5. Batching — Use DataLoader for N+1 query prevention
6. Authorization — Add middleware for security
```

N.B. deze worden potentieel vervangen door het dynamische GraphQL plan (item 8).

### 11a. Trusted Documents (ontwerp 2026-06-12) 🟡

Ontwerp: [`docs/trusted-documents.md`](trusted-documents.md)

- **Fase 1**: `dynql/trusted_documents.go` — DocumentRegistry + startup-generatie + handler-aanpassing voor `documentId`
- **Fase 2**: AST parse-cache + manifest-endpoint `/graphql/documents`
- **Fase 3**: Strict mode (`--strict-documents`) + security-integratie met PBAC
- **Fase 4**: Client-side integratie (frontend gebruikt `documentId` i.p.v. query-string)
- **Fase 5**: HTTP/CDN-caching met `Cache-Control` headers voor GET TD-requests

---

## 12. afgeleide-velden.md — Toekomstige doorontwikkeling

```
1. Code-generatie: afgeleide velden vertalen naar berekende Go-methoden op de entiteit-struct,
   zodat de API ze automatisch meelevert bij GET-responses.

4. CEL-evaluatie in Go: implementatie van een CEL-runtime (github.com/google/cel-go)

5. Validatie: afleidingsregels valideren bij opslaan in de editor (syntax-check via CEL-compiler)
```

---

## 13. CEL-evaluatie-js.md — Frontend CEL

```
Korte termijn: Huidige subset-evaluator behouden, gericht uitbreiden.
Middellange termijn: Proof of concept met @marcbachmann/cel-js of cel-js library.
Lange termijn: Overweeg afleiding backend-first te maken.
```

---

## 14. materiele_tijd.md — Toekomstige uitbreidingen

```
- Materiële tijdreizen: queryparameter geldig_op=2023-06-15 om de toestand op een
  materieel peiltijdstip te bevragen (combinatie met formeel peiltijdstip → volledige bitemporaliteit).
- Aanvang/einde voor gegevenselementen en relaties: tabellen bestaan al (bijv. a_w_aanvang),
  maar de handler-, struct- en UI-ondersteuning is nog niet uitgewerkt.
- Materiële validatie: controle dat einde >= aanvang, en dat periodes niet overlappen
  bij een nieuw opgevoerde aanvang/einde.
```

---

## 15. RELEASE.md — Runtime fix

```
- TODO: na Bun-upgrade opnieuw valideren en callback-filter op geneste relaties herstellen.
```

---

## 16. Go code TODOs

### handlers/core_handlers.go (lijn 22)

```go
// TODO: full entity get and post to include all fields, not just ID.
```

### dbsetup/createmodeltables.go (lijn 4)

```go
/*
TODO: omschrijven naar een meer generieke aanpak,
waarbij de tabellen automatisch worden gemaakt op basis van
- de metadata in model/metamodel.go en
- de structuren in model/modellen_ge_rel.go en model/modellen_entiteiten.go
*/
```

### handlers/full_handlers.go (lijn 18)

```go
/* GENERAL TODO:
Full entity get and post to include all fields, not just ID.
This will require changes to the model structs and the handlers
to bind JSON to the full struct instead of just an ID field.
*/
```

### handlers/registration_handlers.go (lijn 284)

```go
/* ### TODO ###
ONGEDAANMAKING VAN EEN ONGEDAANMAKING
- check of de te ongedaan maken registratie zelf een ongedaanmaking is
- dat is op zich te doen, want je doet dan gewoon weer het omgekeerde van de eerste ongedaanmaking
- check of er wijzigingen zijn doorgevoerd sinds de ongedaanmaking die we nu willen ongedaan maken
*/
```

### handlers/registration_handlers.go (lijn 368)

```go
// TODO: hier komt de nieuwe aanpak van registratie, waarbij we de registratie en
// wijziging(en) in één endpoint verwerken
```

---

## 17. model/ontwerpkeuzen.md — Delta-analyse ✅ GEÏMPLEMENTEERD

**Status**: volledig geïmplementeerd in `schemadiff/` package + `cmd/schemadiff/` CLI + `--diff`/`--diff-only` in codegen + IDE integratie via `POST /admin/diff/:password`.
Zie [docs/schemadiff.md](schemadiff.md) voor volledige documentatie.

Oorspronkelijk plan:
```
Bij een upgrade van het metamodel is het waardevol om een delta te bepalen tussen de
huidige en de voorgestelde versie. Deze delta kan achterhalen of de upgrade breaking of
non-breaking is.

Dit kan later als aparte CLI tool (cmd/schemadiff/) naast cmd/codegen/, die twee
v3-JSON's vergelijkt en een migratierapport genereert. Eventueel ook DDL-migratiescripts
(ALTER TABLE ADD COLUMN ...).
```

---

## 18. docs/API-standaarden-analyse.md — Aanbevelingen

```
- gRPC/Connect als toekomstige optie: als er behoefte komt aan sterk getypeerde,
  gegenereerde clients voor de command-kant, dan is gRPC/Connect een sterkere kandidaat
  dan GraphQL-mutations
- Voeg pas in een latere fase aparte corrigeer en maakOngedaan mutations toe,
  of modelleer die eerst als varianten van registreer via registratietype.
```

---

## 19. docs/codegen_analyse_roundtrip.md — Volgende stappen

```
1. Fix alle 9 gaps in de codegen
2. Definieer V3 JSON voor RegisterDomein (4 GE's: Naam, Omschrijving, Code, Schema)
3. Genereer RegisterDomein code via codegen
4. Roundtrip-test: exporteer np-loc model → genereer → diff met hand-geschreven code
5. Itereer tot diff leeg is (of alleen verwachte volgorde-verschillen bevat)
```

---

## 20. docs/overerving-analyse.md — Volgende stappen

```
1. TypeMeta uitbreiden met SupertypeRef en IsAbstract
2. Database createtables aanpassen voor PFK-structuur
3. Generieke handler uitbreiden voor supertype-join
4. Schema-API uitbreiden met overervingsvelden
5. Editor: generalisatie-edge visueel weergeven (driehoek-pijl)
6. Frontend: geërfde velden tonen in formulieren
```

- [x] 1–6 gebouwd (zie `docs/overerving-analyse.md` §7); 26-10-2026: subtype met eigen GE's over
      domeinen heen gerepareerd (§7.9).
- [ ] **20.7 GraphQL: `parent_<ouder>` getypeerd.** `/full/<subtype>` geeft de volledige ouder onder
      `parent_<ouder>`; in GraphQL is dat veld een ongetypeerde tekst zonder inhoud (`dynql/type_builder.go`
      kent de belongs-to niet). Nodig zodra een afnemer subtypen via GraphQL leest (FUNDAMENT, gpk-aanvraag).
- [ ] **20.8 Codegen valideert `erft`:** de ouder moet bestaan (in het model of de MetaRegistry van de
      build); een lege enum-`baseType` moet een validatiefout zijn in plaats van ongeldige Go.

---

## 21. docs/inhoud-editor-technisch.md — Bekende aandachtspunten

```
1. CSS-bundlegrootte: Utrecht CSS + design tokens ~553 KB (49 KB gzip). Overwegen: tree-shaking.
2. API-paginering: client-side max 1000 records. Bij grote datasets: server-side paginering nodig.
3. Registratie-payload: test met werkelijke backend.
4. Toetsenbordnavigatie: verdere ARIA-attributen kunnen worden toegevoegd.
5. Responsive design: zijbalk 240px vast. Op smalle schermen: uitklapbare/hamburger variant.
6. Secondaire entiteit-ID: Optie B (toekomstig): Select Combobox / zoekinterface voor >100 opties.
7. Ongedaan maken: andere interface nodig dan per-GE acties. Wordt apart ontworpen.
```

---

## 22. docs/inhoud-editor-handleiding.md — FAQ-items

```
- Records verwijderen: In de huidige versie (Iteratie 1) nog niet beschikbaar via de editor.
- Tijdreizen: Nog niet. Gepland voor een toekomstige iteratie.
```

---

## 23. Referentielijsten.md — Openstaande items

```
- Fase B t/m H: Gepland maar status uit plan zegt ✅ Compleet (check: de Referentielijsten.md
  zelf toont nog "Gepland" maar het plan-bestand zegt ✅ Compleet → deze md is mogelijk achterhaald)
- Cross-model referentielijsten: toekomstige iteratie
- Items-relatie FK constraint: later evt. DB CHECK constraint
- Code generator aanpassen: buiten scope huidig plan
- Referentielijst-omschrijvingen updaten naar logische definities (NP, Locatie, Adres, BAGLocatie)
```

---

## 24. web/vite/src/ide/ActionDialog.jsx

```
Lijn 4: "Gebaseerd op het patroon uit EditorV2 ActionDialog, aangepast voor de IDE."
```

Geen expliciete TODOs in de IDE .jsx/.js bestanden gevonden.

---

## 25. Samenvatting per categorie

### Backend / API

| # | Item | Bron |
|---|------|------|
| B1 | API file-based logging met logrotatie | docs/TODO.md |
| B2 | Validatie van input data | README.md |
| B3 | Enforce singularity/plurality constraints | README.md |
| B4 | Afgeleide velden in wijzigingshandler (CEL evaluatie in Go) | README.md, afgeleide-velden.md |
| B5 | Afgeleide velden meegeven in API responses | afgeleide-velden.md |
| B6 | Afleidingsregels valideren bij opslaan (syntax-check) | afgeleide-velden.md |
| B7 | Materiële tijdreizen (queryparameter geldig_op) | materiele_tijd.md |
| B8 | Aanvang/einde voor GE's en relaties (handler+struct+UI) | materiele_tijd.md |
| B9 | Materiële validatie (einde >= aanvang, geen overlap) | materiele_tijd.md |
| B10 | Bun-upgrade + callback-filter op geneste relaties herstellen | RELEASE.md |
| B11 | Ongedaanmaking van een ongedaanmaking | registration_handlers.go |
| B12 | Nieuwe registratie-aanpak (één endpoint) | registration_handlers.go |
| B13 | Testdata bootstrap / autogen vanuit model | README.md |
| B14 | Tijdsreizen nalopen (KVK voorbeelden, 2-3 soorten) | README.md |
| B15 | Database migratie / backup naar JSON | README.md |
| B16 | Server-side sort/filter op lijstendpoints | Forms plan 02 |
| B17 | Zoek-endpoint referentielijsten (?q= met ILIKE) | Forms plan 02 |
| B18 | gRPC/Connect als toekomstige command-API | API-standaarden-analyse.md |
| B19 | enums hebben ook een beschrijving van de term | |
| B20 | ✅ Domein-tracking in registraties: `domeinen TEXT[]` kolom, afgeleide domein-set per wijziging, GIN index | nieuw |
| B21 | ✅ Backfill script bestaande registraties: `cmd/backfill_registratie_domeinen/` | nieuw |
| B22 | ✅ API domein-filter: `?domein=` queryparameter op `GET /full/registraties` met `@>` array containment | nieuw |
| B23 | ✅ GraphQL `domeinen` veld op RegistratieType | nieuw |
| B24 | Extra endpoint voor registratie (per domein?) dat wijziging niet nodig heeft: kan alleen als alle wijzigingen gelijkvormig zijn: alle opvoer of afvoer | nieuw |
| B25 | 'backward'-compatible REST PATCH / DELETE mapping naar wijziging | nieuw |
| B26 | ✅ **Sterkere typering**: uitbreiding aantal first-class datatypes (Telefoon, IBAN, GeoPunt, GeoVlak, Kleur, Bestand-FK, Bedrag, Percentage, …); koppelt direct aan widget-laag (D.2) en validatie (B27). *Eerste iteratie 2026-05-13: Kleur, Duur, UrlHttps, GeoPunt toegevoegd. Tweede iteratie 2026-05-14: ISBN10, ISBN13, LEI toegevoegd. Derde iteratie 2026-05-15: DatumIncompleet, RSIN, Vestigingsnummer, Bestand, GeoLijn, GeoVlak, BAGLigplaatsID, BAGStandplaatsID toegevoegd in `model/datatype_aliases_extra.go` + `model/gegevenstypen_datatype_registry.go`. Validatiefuncties `geolijn_geojson` en `geovlak_geojson` in `model/regels_eval.go`. Unit tests in `model/validation_test.go`. Alle types gedocumenteerd in `docs/validatie.md` (40 types, alles ✅).* | ✅ 2026-05-15 |
| B27 | 🟡 **Validatieregels op alle typen**: per-datatype regels (regex, range, checksum, lengte) + optionele veld- en cross-veld-CEL-regels op MetaRegistry; *opt-in* uitvoering in registratie-API met response-melding (warning vs hard fail). *Fundament geleverd 2026-05-13: `model/validation.go` + walker + integratie in `RegistreerCore` met query-flag `?validatiestrengheid=strict\|lenient\|warnings-only`. Builtin: BSN-11-proef, IBAN mod-97, NLPostcode, Email, GeoPunt range, Kleur. Open: per-veld `Validatieregels`, cross-veld CEL (afh. B4), client-side preview (B6).* | brainstorm 2026-05-13 |
| B28 | **Modelvarianten verder doortesten**: combinaties materieel × overerving × Hub+_Data × meervoudig × cross-domein-relatie systematisch dekken met test-fixtures | brainstorm 2026-05-13 |
| B29 | **Berekende klassen** (afgeleide entiteiten/GE's/REL's): analoog aan afgeleide velden, complete representatie wordt door regels berekend uit andere model-elementen. Beslispunten: live (FE) vs gematerialiseerd (BE), cache-invalidatie, read-only API (zie 0.8 C9) | brainstorm 2026-05-13 |
| B30 | **Afgeleide velden optioneel materialiseren in DB**: actuele aanvang/einde projecteren naar Hub-record (analoog aan opvoer/afvoer), eventueel andere afgeleide velden ook. Vereist dependency-tracking: bij wijziging van bron-record alle records die het in afgeleid veld gebruiken hertriggeren. Beslissing of dit wenselijk is per veld vastleggen. | brainstorm 2026-05-13 |
| B31 | ✅ **Materieel tijdreizen** (was B7) — `?geldigOp=` (datum of tijdstip; term besluit Mark 27-10-2026) op `GET /full/{pad}`, `GET /full/{pad}/:id` en GraphQL `full_<pad>`/`full_<pad>_list`, combineerbaar met `peiltijdstip`; `model/materieel_tijd.go`, scenario 23, API_REFERENCE §5. *Precisie per representatie: ✅ 27-10 (V3 `tijdprecisie`, plan 2026-10-25 §8). Open: `geldigOp` op de platte `GET /{pad}`-routes en opgeslagen documenten; Studio-kant van `tijdprecisie` (M3-MOF, OMNIUM-UI).* | ✅ 2026-10-27 |
| B32 | ✅ **Operaton-provenance op Registratie**: `bron` en `bron_kenmerk` nullable VARCHAR-kolommen op `registratie`-tabel; `Registratie`-struct in `model/model_plumbing.go`; idempotente migratie `ensureRegistratieBronMigrated` in `dbsetup/createtables.go`. Go-worker injecteert `bron="operaton"` + `bron_kenmerk=<process-instance-id>` automatisch bij elke registratie. | ✅ 2026-05-21 |
| B33 | **Enkelvoudig op een materieel GE = één materieel geldig record tegelijk**, niet één formeel actieve hub. De exclusieconstraint `ux_<tabel>_enkelvoudig_actief` (dbsetup) en `sluitActieveEnkelvoudigeVoorgangersAf` dwingen nu "één formeel actieve hub" af, waardoor stagen (nieuwe status met aanvang 1 oktober naast de huidige) onmogelijk is en de geschiedenis niet formeel actueel kan blijven (vgl. woongeschiedenis: actueel, maar één adres tegelijk). Gewenst: constraint op niet-overlappende materiële periodes; de opvolger-afsluiting zet dan het materiële einde i.p.v. formele afvoer. De uitvoerder van opgeslagen documenten kiest al per GE het materieel geldige record (`dynql.kiesGeldigeHub`) en werkt in beide werelden. Zie plan 2026-09-22 §7.4.2. **✅ 27-10-2026 gebouwd** (besluit Mark 25/27-10, plan 2026-10-25): opvolger mét aanvang → voorganger blijft formeel actief en krijgt automatisch einde (aanvang − 1 dag); 422 bij terugwerkende kracht/invoegen; constraint vervalt voor materieel enkelvoudige hubs; `handlers/registration_opvolging.go`, scenario 23. *Open: (a) ✅ besloten 27-10: opvolger zonder aanvang → 422 `opvolging_zonder_aanvang` (Studio-meldingen en FUNDAMENT geven een aanvang mee); (b) invoegen/periode splitsen; (c) ✅ tijdstipprecisie per representatie gebouwd 27-10 (V3 `tijdprecisie`; MeldingStatus/MeldingBehandelaar op tijdstip); (d) Studio-formulieren tonen een enkelvoudig element nog als "max 1 actief record" (OMNIUM-UI); (e) overlap bij gelijktijdige opvolgingen wordt alleen via de `_einde`-constraint (409) gevangen.* | Mark/Claude 24-09-2026, ✅ 2026-10-27 |
| B34 | **Formulier-niveau validatie voor lijsten (min-rijen, verplichte vaste rij)**. In nieuw-modus wordt een lijstrij waarin buiten de vaste waarden niets is ingevuld overgeslagen; `min` op een lijst stuurt alleen de weergave (virtuele rijen), niet de verplichting. Het aanmeldformulier vraagt een contactorganisatie (*) die nu leeg mag blijven. Gewenst: `min` ook als validatie in `bouwNieuwWijzigingen` (→ `ontbrekend`), en de verplichte-veld-meldingen bij het veld tonen i.p.v. alleen onder de knop. Zie plan 2026-09-22 §9 | Claude 24-09-2026 |
| B35 | **Exclusiviteitsconstraint over GE's (UML {xor})** — wens Mark 27-10-2026 (relatiebeheer op Fundament: Partij met per bron één optioneel "is"-GE — PartijNatuurlijkPersoon{bsn}, PartijVestiging{vestigingsnummer}, PartijOverheidsorganisatie{oin}, … — waarvan op elk materieel moment precies één (of ten hoogste één) actief mag zijn; een verkeerde keuze wordt met een correctie rechtgezet). V3 kent dit niet: `uniek` is per veld, kardinaliteit is alleen metadata (§33), B27 heeft cross-veld-CEL nog open. Voorstel: `constraints` op een V3-entiteit als CEL-regel over de entiteit (bv. `size([PartijNatuurlijkPersoon, PartijVestiging, …].filter(x, x != null)) <= 1`), afgedwongen in `RegistreerCore` ná de wijzigingen-lus op de samengestelde toestand én **over de hele materiële tijdlijn** (Mark 27-10 via FUNDAMENT: op geen enkel materieel moment overlap van de "is"-GE's, bezien vanuit de actuele formele stand — dus niet alleen op "nu"; evalueren op elk aanvangs-/eindemoment van de betrokken voorkomens) (haakpunt bestaat sinds de uitgestelde opvolging, `registration_opvolging.go`) → 422 problem+json; in M3 als constraint-element in het superprofiel (notities/constraints = modelinhoud, 20-10). Tot die tijd: bedrijfsregel in de description en in de aanvraagservice (FUNDAMENT). Verwant: een afgeleid veld met enum-`goType` (bv. `PartijSoort`) wordt nu als tekst getypeerd in GraphQL (`afgeleideVeldType`) en OpenAPI; enum-typering van afgeleide velden is een kleine aanvulling. | Mark 27-10-2026 |
| B35 | **`Initiatiefinfo.PbiID` verplicht blokkeert vraag 30 van het aanmeldformulier**. `informatie` en `PbiID` zijn beide verplicht (niet-pointer in het CG-model); een vrije opmerking bij de aanmelding kan daardoor niet in `Initiatiefinfo` zonder een PBI-nummer. Modelkeuze: `PbiID` optioneel maken, of de opmerking in het aanmeld-logboek (plan §6.4) opnemen | Claude 24-09-2026 |
| B36 | **`EntiteitCombobox` laadt de hele `/full`-lijst van de doelentiteit** (gepagineerd, max 2000) om labels via het weergaveveld te berekenen; voor Organisatie (~130) prima, voor grote ENT's niet. Gewenst: een server-side zoekendpoint voor gewone entiteiten zoals `/api/viz/reflijst/:type/opties` (met `q=`), of `secondaire-ids` uitbreiden met weergavenamen | Claude 24-09-2026 |
| B37 | 🟡 **Afvoer van een entiteit cascadeert maar één niveau** — *fix op branch `fix/afvoer-cascade-hubkinderen` (BACKEND 30-11, uitgebracht in api 0.34.0): de entiteitslus roept bij elk hub-kind `voerActieveHubKinderenAf` aan; test `regressie_afvoer_cascade_test.go` (faalt zonder fix met 7 actieve kindrijen). Opruiming: `scripts/sql/2026-11-30-b37-hubkinderen-afvoeren.sql` (generiek, droog met ROLLBACK, controles vooraf/achteraf; beproefd: oude code + script = gerepareerde engine). Uitvoeren op common-ground alleen met Marks akkoord.* (gezien op common-ground 29-11, INRICHTEN_VIZ; voor BACKEND). Entiteit-afvoer (`registration_helpers_generiek.go`, "ENTITEIT AFVOER") voert de entiteit en haar directe kinderen af (_Aanvang, GE- en relatiehubs), maar niet de `_Data`/`_Aanvang`/`_Einde` van die hubs; het commentaar zegt "recursief". Een losse hub-afvoer doet dat wel (`voerActieveHubKinderenAf`: "een afgevoerde hub mag geen actieve kinderen houden"). Lezen via de hub (/full, GraphQL) klopt; wie kindtabellen rechtstreeks leest of tijdreist ziet nog actieve rijen. **Fix:** in de entiteitslus bij een hub-kind ook `voerActieveHubKinderenAf` aanroepen (met wijziging-records). **Plus eenmalige opruiming:** afgevoerde hubs met actieve kinderen afvoeren op het afvoertijdstip van de hub, in één transactie met controles vooraf/achteraf (common-ground: koppeling 1; straks component 8). | Claude 29-11-2026 |
| B38 | **`diagram.svg` en `views.json` tonen de laatste snapshot, niet de actuele stand** (gezien door IMPRINT-CORE 17-12, pagina "Voorstel bekijken"). De Studio zet pas na 200 operaties een nieuwe snapshot (`SNAPSHOT_NA`), dus een voorstel van een agent geeft een oud plaatje, of een 404 als het profiel er nog niet in zit. **Voorstel:** naspelen in `renderProjectDiagram` (`handlers/render_project.go`), zoals `GET …/model/:profiel` al doet (profiel + operaties op `model:<profiel>` → sidecar `/materialiseer`), met het laatste volgnummer in de cachesleutel; zonder operaties na de snapshot blijft het zoals nu. `views.json` vraagt naspelen van alle profielen (iets groter). Alleen api (Go): klein, wel een api-release, geen schemawijziging of rebuild. Openbare links (`/api/beeld/<token>.svg`) blijven op de snapshot, tenzij Mark anders kiest: naspelen maakt een wijziging daar meteen openbaar. **Omweg die nu werkt:** de stand uit `GET …/model/:profiel` naar `POST /api/render/svg` (`taal: "studio"`) sturen. Niet dringend; meenemen met de eerstvolgende api-release (INRICHTEN_VIZ 17-12). | Claude 17-12-2026 |

### Database / DDL

| # | Item | Bron |
|---|------|------|
| D1 | createmodeltables.go → meer generieke aanpak | dbsetup/createmodeltables.go |
| D2 | Generator: optie om project leeg te halen / drop tables / migreer | README.md |
| ~~D3~~ | ~~Delta-analyse CLI tool (cmd/schemadiff/)~~ **✅ DONE** — zie docs/schemadiff.md | model/ontwerpkeuzen.md |
| ~~D4~~ | ~~DDL-migratiescripts genereren (ALTER TABLE ADD COLUMN)~~ **✅ DONE** — schemadiff/migration.go | model/ontwerpkeuzen.md |
| D5 | Items-relatie FK constraint (DB CHECK) | Referentielijsten.md |

### GraphQL

| # | Item | Bron |
|---|------|------|
| G1 | Dynamische GraphQL-laag vanuit MetaRegistry (volledig plan) | plans/2026-03-31 dynamic graphql plan |
| G2 | Implement entity resolvers | GRAPHQL.md |
| G3 | Add filtering op queries | GRAPHQL.md |
| G4 | Add sorting op queries | GRAPHQL.md |
| G5 | DataLoader batching (N+1 preventie) | GRAPHQL.md |
| G6 | Authorization middleware | GRAPHQL.md |
| G7 | Typed mutations (per domein, naast generieke) | dynamic graphql plan |
| G8 | Subscriptions | dynamic graphql plan |

### Codegenerator

| # | Item | Bron |
|---|------|------|
| C1 | Fix alle 9 gaps in de codegen | codegen_analyse_roundtrip.md |
| C2 | V3 JSON voor RegisterDomein genereren | codegen_analyse_roundtrip.md |
| C3 | Roundtrip-test np-loc model | codegen_analyse_roundtrip.md |
| C4 | Codegenerator aanpassen voor referentielijsten | Referentielijsten.md |

### Overerving

| # | Item | Bron |
|---|------|------|
| O1 | ✅ TypeMeta uitbreiden met `IsAbstract` en `ParentTypenaam` | overerving-analyse.md |
| O2 | ✅ Database + Codegen voor PFK-structuur: codegen genereert PFK-veld + belongs-to relatie op subtypes, `entiteitRelatieFieldPK` voor has-many joins met juiste PK-kolom, `createmodeltables` met topologische sort (parent-before-child) + `ensureSubtypeFK` voor FK-constraint | overerving-analyse.md |
| O3 | ✅ Generieke handlers voor supertype-join: `addOnderliggendeRelations` laadt parent via `Relation("Parent{Type}")`, `laadHubKinderenNaQuery` recursief voor parent hub-children, `ensureParentRecordBijOpvoer` maakt transparant parent-record aan in registratie-handler (TPT) | overerving-analyse.md |
| O4 | ✅ Schema-API met overervingsvelden: `IsAbstract`, `ParentTypenaam`, `GeerfdeVelden` (recursief) in DTO + builder | overerving-analyse.md |
| O5 | ✅ Editor: generalisatie-edge (driehoek-pijl) — rendering ✅, sidebar-dropdown ✅, toolbar edge-mode ✅ | overerving-analyse.md |
| O6 | ✅ Frontend: geërfde velden in formulieren. Codegen: parent belongs-to JSON tag fix (`json:"-"` → `json:"parent_{lower},omitempty"`). RepresentatieFormulier: geërfde velden boven eigen velden, bewerkbaar, twee-wijziging patroon (parent vóór child). EntiteitFormulier: cross-GE save met parent velden (isParentVeld marker, shared PK), standaard-weergave met aparte parent sectie. | overerving-analyse.md |
| O7 | ✅ V3 JSON roundtrip: `isAbstract` + `erft` velden op V3Entiteit, export/import generalisatie-edges | — |
| O8 | ✅ Codegen: schrijft `IsAbstract` + `ParentTypenaam` naar gegenereerde MetaRegistry | — |
| O9 | ✅ Exporters: XMI (dynamisch isAbstract + UML:Generalization), Mermaid (--|>), PlantUML (<|--) | — |
| O10 | ✅ Bugfix: afgeleide velden in subklassen tonen nu correct (shallow equality fix in useOvergeerfdeVelden) | — |
| O11 | ✅ Schemadiff: `isAbstract`-wijziging (→ modificatie), `erft`-wijziging (toevoegen → modificatie, verwijderen/wijzigen → destructief), DDL-migratie voor PFK-constraints. 7 tests. | — |

### UML Editor (EditorV2)

| # | Item | Bron |
|---|------|------|
| E1 | Meerdere canvassen per domein | README.md |
| E2 | Afhankelijkheid instellen | README.md |
| E3 | ✅ Overerving zelf tekenen | README.md |
| E4 | Relatie-visualisatie: associatieklasse | README.md |
| E5 | Labels bij rollen verplaatsbaar | README.md |
| E6 | MetaRegistry-generatie vanuit editor | uml-editor/README.md |
| E7 | Validatie: naamconventies, verplichte velden, referentiële integriteit | uml-editor/README.md |
| E8 | Export naar MIM linked data JSON | README.md |
| E9 | Kleur uit EA importeren | README.md |
| E10| (ook IDE) Extra REP veld "Alias" | nieuw |
| E11| ✅ Node resize: gebruiker kan nodes groter/kleiner maken (React Flow `<NodeResizer>`) + CSS max-width verwijderd | nieuw |
| E12| ✅ ENT-node dikkere rand als standaardstijl (border-width 3px vast) | nieuw |
| E13| ✅ ENT→ENT edge trekken = nieuwe REL aanmaken (collapsed/ASOC-small, geen velden) + genormaliseerde handles | nieuw |
| E14| ✅ Alt-drag vanuit ENT source-handle naar canvas = nieuwe GE aanmaken, genormaliseerde edge (was Ctrl-drag, gewijzigd wegens conflict met multiSelectionKeyCode) | nieuw |
| E15| ✅ Edge-mode toolbar: Compositie (◆) en Generalisatie (▷) knoppen — selecteer mode, sleep edge, auto-reset | nieuw |
| E16| ✅ Edge-mode indicator: visuele banner + crosshair cursor bij actieve mode, Escape om te annuleren | nieuw |
| E17| ✅ rechtsklik domein wijzigen voor selectie | nieuw |
| E18| ✅ importeren uit mermaid neemt ook overerving mee | nieuw |
| E19| ✅ Auto-layout: hiërarchische ordening van alle (zichtbare) REPs op het canvas — ENT centraal/bovenaan, GE's eronder (rij of grid; ring bij ≥ 8 GE's), enums/datatypes/reflijsten als kleine boxen onder de bijbehorende GE, RELs op halverwege tussen ENT-uiteinden, ankers tussen REL en ENT, ENT-clusters per **domein** gegroepeerd in eigen blokken. Inclusief toolbar-knop `🎯 Auto-layout` en context-menu item `🎯 Auto-layout (alles)` (canvas-rechtsklik werkt nu ook zonder selectie). Implementatie in [`metamodel/autoLayout.js`](../web/vite/src/umleditor/metamodel/autoLayout.js) | nieuw |
| E20| ✅ Auto-layout: directionele ordening — binnen een domein worden ENT's gesorteerd op netto-flow (uitgaand vs. inkomend op REL-niveau) en met een swap-pass uitgelijnd, zodat REL-pijlen zoveel mogelijk van bron→doel (links→rechts) lopen. Inclusief compactere secundair-grid (≈√(N) kolommen i.p.v. lange verticale stack) bij veel enum/datatype/reflijst-instanties per ENT. | nieuw |
| E21| ✅ Auto-layout (selectie): rechtsklik bij 2+ geselecteerde nodes → `🎯 Auto-layout (selectie)`. Reorganiseert alleen de selectie-subgraaf, gecentreerd in de bounding-box van de oorspronkelijke selectie zodat de rest van het diagram visueel op zijn plek blijft. Edges met een eindpunt in de selectie worden mee-genormaliseerd. Optie `selectie` in [`pasAutoLayoutToe`](../web/vite/src/umleditor/metamodel/autoLayout.js). | nieuw |
| E22| ✅ Sticky / locked nodes voor auto-layout: nodes met `data.layoutLocked === true` blijven door auto-layout (alles én selectie) op hun plek staan; andere nodes plaatsen zich daar omheen. Optie `respecteerLocked` (default `true`). UI-toggle (rechtsklik → "🔒 Vergrendel positie") staat als follow-up open. | nieuw |
| E23| ✅ Notities & constraints landen bij hun onderwerp: auto-layout plaatst float-nodes (notitie/constraint) met dependency-edge(s) rechts naast het zwaartepunt van hun buren, met conflict-shift; notities zonder edges vallen terug op de oude rechts-stapel. | nieuw |
| E24| ✅ Auto-layout ook in de IDE: dezelfde `pasAutoLayoutToe`-implementatie wordt gebruikt door [`ide/DiagramCanvas.jsx`](../web/vite/src/ide/DiagramCanvas.jsx). Toolbar krijgt twee knoppen (`🎯` voor alles, `🎯ˢ` voor selectie ≥ 2) en het rechter-muisknop-menu krijgt dezelfde items. Posities worden direct in de diagram-store opgeslagen via `updateDiagramNodes`. | nieuw |
| E25| ✅ Auto-layout — follow-ups doorgevoerd: (a) richting-keuze `TB`/`BT`/`LR`/`RL`/`radial` via nieuwe `richting`-optie + toolbar-dropdown in editor én IDE (gepersisteerd in `localStorage`); (b) lichte force-directed nabewerking (springs + Coulomb-repulsie, ~80 iteraties, max 25 px/stap) als laatste pass van `pasAutoLayoutToe` — respecteert locked nodes en (bij selectie-mode) de niet-geselecteerde nodes als pins; (c) hub-ringmodus voor ENT's met ≥ `hubDrempel` (=6) verbindingen waarvan de tegenpartijen in ≥ 2 domeinen leven: eigen RELs op een cirkel rond de hub-ENT; (d) `data.layoutLocked` toggelbaar via rechtsklik → `🔒 Vergrendel positie` / `🔓 Ontgrendel positie` in editor (selectie-context-menu) en IDE (node-context-menu, valt terug op selectie). Aanvullend: scale-to-fit (`vulSelectie`) bij `Auto-layout (selectie)` zodat de subgraaf de oorspronkelijke selectie-bounding-box maximaal vult (factor ≤ 2.5×) — lost het "opgepropt"-effect op. | nieuw |
| E26| ✅ Lock-status persistent gemaakt over de **volledige roundtrip** (editor ↔ V3 ↔ codegen ↔ MetaRegistry ↔ V3-export ↔ editor). In de **IDE** wordt `layoutLocked` per diagram opgeslagen op `DiagramNode` (`ref.layoutLocked`), zodat een 🔒 een tab-wissel of pagina-reload overleeft én per diagram verschillend kan zijn. In de **UML editor** wordt `layoutLocked` opgenomen in V3 JSON op alle node-typen (entiteit, GE, relatie, anker via `ankerLayoutLocked`, enum, gegevenstype, referentielijst-instantie, notitie, constraint). In de **backend** is `EditorLayout` uitgebreid met `LayoutLocked` + `AnkerLayoutLocked`; codegen (`gen_registry.go`, `gen_enum_registry.go`, `gen_datatypes.go`) emit deze velden in de gegenereerde `_metaregistry.go`/`_enum_registry.go`/`_datatype_registry.go` bestanden, en `v3_exporter.go` schrijft ze terug naar V3 zodat de lock-status het rebuild-traject overleeft. Notities en constraints lopen via de opgeslagen V3 JSON (geen MetaRegistry-tussenstap). Auto-layout respecteerde `data.layoutLocked` al. | nieuw |
| E27| ✅ Secundairen (enum / datatype / referentielijst) worden bij auto-layout direct **onder hun consumer-GE in dezelfde kolom** geplaatst, in plaats van in één globaal blok onderaan het ENT-cluster. RELs die zelf een secundair consumeren (bv. `Bereikbaarheid.soort → Bereikbaarheidssoort`) krijgen hun secundair direct ónder de REL. Dit voorkomt de lange kruisende dependency-lijnen die ontstonden wanneer BSN/Naamgebruiksoort/Bereikbaarheidssoort ver van hun owner werden gestapeld. Topologie uitgebreid met `relNaarSecundair`. | nieuw |


### IDE (metamodel-ontwerp omgeving)

| # | Item | Bron |
|---|------|------|
| I1 | Multi-diagram: tabs naast elkaar | docs/IDE.md |
| I2 | Node toevoegen ≠ element aanmaken | docs/IDE.md |
| I3 | Node verwijderen ≠ element verwijderen | docs/IDE.md |
| I4 | Diagram-scoped viewport persistentie | docs/IDE.md |
| I5 | Database-sync en multi-user | docs/IDE.md |
| I6 | Drag & drop: Complete ENT + alle GE's drag & drop (shift D&D?) | README.md -> testen |
| I7 | PB: Auto-order; custom order;  | README.md |
| I8 | CEL expressie breakout met kleurcodes en autocomplete | README.md |
| I9 | Voorbeelden en testwaarden in REPs | README.md |
| I10 | Velden: kardinaliteit [0..*] enz | README.md |
| I11 | ✅Layout bar verplaatsbaar | README.md |
| I12 | Any bar: custom bar met functies? | README.md |
| I13 | ✅ Edge types: compositie, overerving, associatieklasse — rendering ✅, toolbar edge-mode (comp+gen) ✅ | README.md |
| I14 | Document by example compartiment in klassen | readme.md |
| I15 | Testwaarden in REPs (t.b.v. expressies bijv. maar ook als document bij example) | README.md |
| I16 | ✅IDE toolbar: knoppen voor aanmaken nieuwe REPs (ENT, GE, REL, reflijst, type, enum) | nieuw |
| I17 | ✅IDE toolbar + rechtsklik: normaliseer en snap-to-grid knoppen toevoegen | nieuw |
| I18 | ✅ Verplaatsbare toolbars: drag naar gewenste positie, snap verticaal bij zijranden / horizontaal bij boven-/onderrand | nieuw |
| I19 | PB rechtsklik: "Nieuw element" per type (rechtsklik op ENT → nieuw GE, etc.) | nieuw |
| I20 | ✅ PB rechtsklik: "Verwijder uit model" element verwijderen inclusief alle diagrammen | nieuw |
| I21 | ✅ Domein auto-toevoegen: updateElement voegt nieuw domein automatisch toe aan domeinlijst | nieuw |
| I22 | ✅ AlignToolbar verticale layout: toolbar wisselt correct naar kolom-layout bij verticale snap | nieuw |
| I23 | ✅ Lege veldencompartimenten verbergen: ENT toont geen velden-compartiment, GE/REL tonen leeg vak i.p.v. "— geen velden —" | nieuw |
| I24 | ✅ NodeEditPanel: velden-sectie verborgen voor entiteiten (alleen afgeleide velden beschikbaar) | nieuw |
| I25 | ✅ PB diagrammen onder domeinen: domein-specifieke diagrammen verschijnen als 📐 Diagrammen subfolder per domein | nieuw |
| I26 | ✅ Import-dialoog: bestand/API bron, domeinfilter, merge/vervang, auto-diagram aanmaken bij import | nieuw |
| I27 | ✅ PB rechtsklik import/export: importeer/exporteer domein met pre-ingevuld domeinfilter | nieuw |
| I28 | meerdere edge-typen (rond, hoekig, direct, zelf zoeken, kneedbaar) | nieuw |
| I29 | edge knikbaar / duw- en trekbaar | nieuw |
| I30 | ? edge verbergbaar | klaar: beter testen: alle edges of allen dependencies kunnen dat? |
| I31 | edges zoeken (ivm verbergen kunnen ze weg zijn) | nieuw |
| I32 | match size (hoogte / breedte / beide) | nieuw |
| I33 | meer nodes (per element instelbaar / automatisch bij vergroten) | nieuw |
| I34 | edges naar andere handle trekken of anderszins | nieuw |
| I35 | domein selectie ; boundary element introduceren? | nieuw |
| I36 | Refactor in model → refactor in db? (Ook data, nu alleen structuur SQL in Delta) | nieuw |
| I37 | Link referentie data content: file (t.b.v. vulling) / live view | nieuw |
| I38 | Jump naar view / edit pagina's data | nieuw |
| I39 | Relatie naam labels tonen op diagram (rechtsklik toon/hide) | nieuw |
| I40 | Model geheel (bi?)temporeel in database? | nieuw |
| I41 | ✅ IDE diagram-positie synchronisatie: posities werden alleen in het actieve diagram opgeslagen, maar V3-export leest uit `overzicht`. Fix Round 3 + 4 (2026-05-01): `handleNodesChangeWrapped` synchroniseert posities naar Overzicht; bij V3-import wordt een `namedDiagPos` map gebouwd uit alle named diagrams als fallback voor entiteiten zonder `positie`-veld. Tevens scope-edge dedup. Zie RELEASE.md. | nieuw |
| I42 | business rule in model | nieuw |
| I43 | complex types achtig iets = combi gegevenstypen? | nieuw |
| I44 | import IDE: meerdere diagrammen? Hele IDE setup? | testen |
| I45 | import V3: naam overnemen in diagram naam | nieuw |
| I46 | verwijderen van diagrammen | nieuw |
| I47 | attributen vak verbergen indien leeg | nieuw |
| I48 | importeer UML, MIM en mermaid weer | nieuw |
| I49 | auto route model | nieuw |
| I50 | ✅ PB nesting: ent→ent compositie-edges produceerden dubbele entries (Plan onder OverkoepelendPlan **én** als losse entiteit) → react-arborist key-collision → visuele overlap bij domein-toggle. Fix: entiteit-typed children worden niet meer als sub-knoop getoond, en `idAccessor` gebruikt een composite `treeKey` voor child-rows. (2026-04-28) | nieuw |
| I51 | ✅ B5/B6/B7 (cast/splits/relatie) faalden op raw-imported elementen met "Element X is geen entiteit" omdat `rawNodeNaarElement` geen top-level `metatype` zette. Fix: metatype op top-level én in `data`; transformations.js `isEntiteit/isGE/isRelatie` accepteren nu ook `el.type` en `el.data.metatype` als fallback. Regression-test toegevoegd. (2026-04-28) | nieuw |
| I52 | Editor-v2 `Failed to execute 'removeChild'` treedt nog steeds op na openen. De huidige defer (rAF + null-data-mount) is onvoldoende; vermoedelijk XyFlow ResizeObserver vs React 18 concurrent commits. Onderzoek: aparte `key` op `<MetamodelEditor>` per data-load; downgrade React-Flow; of `<Suspense>`-grens rond editor. Zie todo #2. | nieuw |
| I53 | Select elementen op een canvas - rechtsklik domein wijzigen -> of via I54?| vanuit editor |
| I54 | ✅ Verplaatsen elementen in PB → domein wijzigen. Rechtsklik > "↪️ Verplaats naar domein…" én drag & drop naar domein-map. Multi-select (Ctrl+klik) wordt meegenomen. Bevestigingsdialoog; updates via `updateElement(id, { domein })`. Bugfixes: `setTimeout(0)` in onDrop (confirm-suppression in drag), `treeData` uit effect-deps (scroll-back fix), `effectAllowed="copyMove"` (drop-handler mismatch). (2026-05-02) | ✅ |
| I |  | nieuw |
| I |  | nieuw |
| I |  | nieuw |


### Frontend — Content Editor (Inhoud-editor)

| # | Item | Bron |
|---|------|------|
| F1 | ✅ Iteratie 2: custom formulierdefinities in JSON — FormulierDefinitie als bitemporale entiteit (configuratie-domein) + CustomFormulierRenderer + useFormulierDefinitie hook + integratie in EntiteitFormulier | Forms plan 02, F1-Q1Q2Q3 plan |
| F2 | ✅ Conditionele zichtbaarheid — `evalueerConditie()` in CustomFormulierRenderer (==, !=, truthy, falsy) | Forms plan 02, F1-Q1Q2Q3 plan |
| F3 | Inline editing in tabeloverzicht | Forms plan 02 |
| F4 | Bulk-operaties | Forms plan 02 |
| F5 | Export CSV/Excel | Forms plan 02 |
| F6 | Tijdreis in editor (peil-/tijdstipkiezer) | Forms plan 02, handleiding |
| F7 | Audit-trail weergave per record | Forms plan 02 |
| F8 | RBAC op veld-/formulierniveau | Forms plan 02 |
| F9 | Drag-and-drop formulier-builder | Forms plan 02 |
| F10 | Records verwijderen via editor | inhoud-editor-handleiding.md |
| F11 | Ongedaan maken registraties: aparte interface | inhoud-editor-technisch.md |
| F12 | Secondaire entiteit-ID: Select Combobox voor >100 opties | inhoud-editor-technisch.md |
| F13 | Responsive design / hamburger menu | inhoud-editor-technisch.md |
| F14 | Verdere ARIA-attributen / toetsenbordnavigatie | inhoud-editor-technisch.md |
| F15 | CSS tree-shaking Utrecht components | inhoud-editor-technisch.md |
| F16 | Server-side paginering bij grote datasets | inhoud-editor-technisch.md |
| F17 | Zoek-endpoint referentielijsten (?q= met ILIKE) | inhoud-editor-technisch.md |
| F18 | Labels-configuratie voor veldnamen e.d. (InitiatiefDomein -> domein) | nieuw |
| F19 | ✅ Betekenisvolle gegevenstypen (MIM): presentatie-datatypes + weergave-hints | F1-Q1Q2Q3 plan |
| F20 | ✅ API endpoint `/api/viz/schema/datatypes` | F1-Q1Q2Q3 plan |
| F21 | ✅ SchemaFormField: widget-rendering op basis van datatype weergave-hints | F1-Q1Q2Q3 plan |
| F22 | ✅ Custom tabelweergaven (WeergaveDefinitie ENT + PublicatieTabel + TabelConfig kolom-selectie/sortering) | F1-Q1Q2Q3 Fase Q2 |
| F23 | ✅ Server-side zoek/filter endpoint: `?filter.*`, `?sort=`, `?order=`, `total_count` in response | F1-Q1Q2Q3 Fase Q2 |
| F24 | ✅ Detail-pagina template renderer (PublicatieDetail met `{{veldpad}}` inserts via CEL-paden; sinds 22-09-2026 ook `{{#if}}`/`{{#unless}}`, zie `PUBLICATIE_TEMPLATES.md`) | F1-Q1Q2Q3 Fase Q2 |
| F31 | ✅ WeergaveDefinitie bitemporale entiteit (codegen configuratie-domein: ENT + Meta/TabelConfig/DetailTemplate GE's) | F1-Q1Q2Q3 Fase Q2 |
| F32 | ✅ useWeergaveDefinitie hook + publicatie.html apart entrypoint (HashRouter, server-side paginering) | F1-Q1Q2Q3 Fase Q2 |
| F33 | ✅ Replay file: standaard WeergaveDefinities voor NatuurlijkPersoon, Initiatief, A en Land (v0.1, hub-veldnamen, definitie_versie) | F1-Q1Q2Q3 Fase Q2 |
| F25 | ✅ FormulierDefinitie bitemporale entiteit (codegen configuratie-domein: ENT + Meta GE + Layout GE) | F1-Q1Q2Q3 Fase B |
| F26 | ✅ CustomFormulierRenderer.jsx (layout JSON → formulier met groep/rij/veld/conditioneel) | F1-Q1Q2Q3 Fase B |
| F27 | ✅ useFormulierDefinitie hook (fetch actieve FormulierDefinitie voor een doeltype) | F1-Q1Q2Q3 Fase B |
| F28 | ✅ EntiteitFormulier integratie: toggle custom/standaard weergave bij actieve FormulierDefinitie | F1-Q1Q2Q3 Fase B |
| F29 | ✅ Custom formulier: editable modus met cross-GE save (één registratie, meerdere GE-wijzigingen) | F1-Q1Q2Q3 Fase B vervolg |
| F30 | Visuele FormulierDefinitie layout-editor (drag-and-drop veldindeling) → **plan**: `plans/2026-07-16 Formulier-editor Studio-activiteit (plan).md` (zie F41) | F1-Q1Q2Q3 Fase B vervolg |
| F34 | ✅ JSON- en Markdown-widget: side-by-side editor + live preview, full-width grid spanning, `widget: "json"` en `widget: "markdown"` in layout | inhoud-editor-technisch.md |
| F41 | ✅ CEL evaluator uitbreiding met lijstoperaties: `celEvaluator.js` herschreven met tokenizer-ondersteuning voor `>=`, `<=`, `>`, `<`, `[`, `]`, `,`; parser met `parsePostfix` voor `.field`, `.method(args)`, `[key]`; lambda-methoden `filter(x, pred)`, `map`, `exists`, `all`; `size()`; `evaluate()` voor `index`, `methodcall`, `gt/gte/lt/lte`. `bouwCelContext` exposeert nu full actieve lijst onder `group.rolnaam` (naast enkelvoudig via `klassenaam`) zodat expressies als `Lijst.filter(x, x.veld == "v")[0].veld` werken. `childWeergave()` in `EntiteitFormulier` omgezet van minimale `ctx[klassenaam]` naar `bouwCelContext` voor uniforme lijstondersteuning. (2026-05-12) | CEL-evaluatie-js.md |
| F42 | ✅ Afgeleide velden kennis2-domein: `AfgeleideVelden` in `kennis2_metaregistry.go` gevuld voor `Kennisartikel` (`nl-titel` via `KennisartikelTaalvarianten.filter(...)`), `KennisartikelTaalvariant` (`taal` en `titel` via enkelvoudige GE-klassenaam), `Trefwoord` (`nl-trefwoord` via `Trefwoordtaalvarianten.filter(t, t.taal == "nl")[0].woord`). Alle met `IsWeergaveVeld: true`. (2026-05-12) | afgeleide-velden.md |
| F35 | Geïntegreerde code-editor (één paneel, type "in" de gekleurde code). Opties: **react-simple-code-editor** (~3 KB, licht), **CodeMirror 6** (~150 KB, volledig), **Monaco** (~2 MB, overkill). Zie §12.8 in inhoud-editor-technisch.md | inhoud-editor-technisch.md |
| F36 | Code splitting per doelgroep: publicatie (mobiel/licht), inhoud-editor (desktop), IDE (zwaar/desktop). Vite multi-entry is al ingericht. | inhoud-editor-technisch.md |
| F37 | Inhoud.html (content editor): export data als Bootstrap / replay file / sql | nieuw |
| F38 | zelfde loading en filtering als de publicatie pagina | nieuw  |
| F39 | validatie bij opvoer waarden |   |
| F40 | edit widgets — invoer-widgets per datatype (default + afwijkbaar), incl. rijke widgets zoals geo-kaart-picker voor `GeoPunt`. Widget-register (pluggable) opgenomen in F41-plan §4c. | zie F41 |
| F41 | 🟢 Visuele formulier-definitie editor — **P1-MVP gebouwd** (2026-07-16, branch `feat/formulier-editor-studio`): nieuwe Omnium Studio-activiteit "Formulieren" (palette=ModelPicker · canvas=dnd-kit · inspector · live-preview via CustomFormulierRenderer). Fasen P1 (editor+label/conditie-uitbreiding, geen backend), P2 (regels + virtuele/voorinvul-velden), P3 (=F42 wizard). Veld-adressering wordt **padgebaseerd** (`ENT.GE.veld`, universeel model-adres zoals CEL/berichten/DMN) i.p.v. kale namen (GE-namen niet uniek), met `context`-shorthand + legacy-fallback. Layout-vocabulaire verder uitgebreid met `label`/object-`conditie`/`virtueelVeld`/`regel`/`zetWaarde`, backwards compatible. Activiteit in nieuwe balkgroep **"presentatie"**. Meegenomen: **domein** als primaire context + **cross-domein** formulieren (klant/onderwerp/geo), **databronnen** (referentielijsten als keuze-bron via RefCombobox), en **widget-register** incl. rijke widgets (geo-kaart-picker → raakt F40). **P1 gebouwd**: module `web/vite/src/formuliereditor/` (layoutModel + test, store, canvas, inspector, preview) + `studio/activities/formulierActivity.jsx`; renderer-uitbreiding label/beschrijving/object-conditie. Geverifieerd (unit 7/7 + build + Playwright-smoke). **Ook gebouwd (2026-07-16)**: DB-save (opslaan als nieuwe FormulierDefinitie via max-id + opvoer, knop/menu, geverifieerd tegen backend); **meervoudigheid via `lijst`-element** (auto-wrap van meervoudige velden, array-collectieveld → lege lijst, herhaalbare sectie in de renderer; `momentvoorkomen` op de FieldRef); **runtime-integratie in `EntiteitFormulier`**: mapping/save geëxtraheerd naar pure `customFormMapping.js` (11 unit-tests), veld-adressering op korte naam **én** vol pad (nieuwe editor-defs werken in de echte inhoud-editor, legacy ongewijzigd — Playwright-regressie groen), en **`lijst` runtime-save** (meervoudige GE's laden als array + per-item opvoer/afvoer). Doeltype vult automatisch uit het eerste veld. **Open**: nieuwe versie van bestaande definitie (laden-uit-DB + legacy-resolver), doeltype-gebonden palette-filter, dnd-kit. (2026-07-16) | `plans/2026-07-16 Formulier-editor Studio-activiteit (plan).md` |
| F42 | Formulier invul-wizard — = P3 van F41-plan (stap-modus over dezelfde definitie, checkvragen als navigatie-gate; UX-ref SurveyJS) | zie F41 |
| F43 | **Formulier-index**: lijst met filter van beschikbare `FormulierDefinitie`s (de *definities*, niet de ingevulde formulieren — die data leeft elders/nergens). Basis om te openen/bewerken → prerequisite voor "nieuwe versie van bestaande" (legacy-resolver). | nieuw |
| F44 | **Aparte formulierboom in Studio** (beslist 2026-07-xx): formulieren zijn een andere *laag* dan het model — ze leunen erop maar horen er niet bij → eigen boom (niet in de modelboom), met filter. Geïdentificeerd per **hoofdentiteit via de entiteitnaam** (aangenomen uniek over domeinen). Let op: er zijn nu twee bomen (IDE + Studio); in Studio de nieuwe gebruiken (domeinen zitten daar nog niet echt in). Combineert met F43/F45. | nieuw |
| F45 | Versies van een formulierdefinitie (bitemporeel: `definitie_versie` + registratie-historie) zichtbaar/uitklapbaar in de formulierboom. Cluster met F43/F44. | nieuw |
| F46 | **Picker: technische velden standaard uit + read-only op formulier.** `id`/`rel_id`/`versie` zijn plumbing (staan niet in het getekende model, wél in de metaregistry) → in de ModelPicker **standaard verborgen, met toggle om ze te tonen** (geldt op meer plekken: berichten/DMN/formulieren). Wanneer gekozen (of een afgeleid/weergaveveld) → toevoegen als **read-only veld** (nuttig in testfase), nooit een bewerkbaar invulveld. **Interim (2026-07-16)**: nu hard geweigerd met melding (voorkomt "Onbekend veld"); read-only-rendering + palette-toggle nog te bouwen. | nieuw |
| F47 | Visueel: naast rijen ook kolommen? (past in het formulier-profiel als tweede layout-container of richting-property op rij — zie F48-plan §4) |   |
| F48 | **Formulier-profiel op de diagram-motor ("dogfood")**: layout_json als metamodel → diagramprofiel; formdef wordt modelleerbaar document in de Modelleren-boom (mappen gratis), `veld`→`ENT.GE.veld` als kruisverband-trace (impactanalyse), publiceren via saveFormulierDefinitie. Register blijft bron van waarheid; formulier-editor blijft als tweede control (P3: op hetzelfde documentmodel). Fasen: P1 read-only projectie, P2 bewerken+publiceren, P3 één documentmodel. | `plans/2026-07-16 Formulier-profiel op de diagram-motor (dogfood-plan).md` |
| F |  |   |
| F |  |   |
| F |  |   |
| F |  |   |


### Frontend — Bestaande pagina's (Index/Tijdlijn/Registraties)

| # | Item | Bron |
|---|------|------|
| V1 | Edit popups: functioneel scheiden (bekijk/bewerk/voer af) | README.md |
| V2 | Enkelvoudig/meervoudig tonen (1 of *) | README.md |
| V3 | Corrigeert registratie: lijntje tekenen | README.md |
| V4 | Doorklikken naar gerelateerd record | README.md |
| V5 | Ongedaangemaaktheid van registraties tonen | README.md |
| V6 | ✅ Domein-badges en domeinfilter op RegistratieReplayPage: gekleurde chips per registratie, dropdown-filter, klikbare badges | nieuw |

### Domeinen

| # | Item | Bron |
|---|------|------|
| DM1 | schema_domeinen tabel in database met endpoint | ontwerpgedachten/domeinen |
| DM2 | Domein als "actief domein" in editor | ontwerpgedachten/domeinen |
| DM3 | ✅ Validatie vóór publish: scope beperkt tot geselecteerd domein + leesbare foutmeldingen (typenamen i.p.v. indices) — `validateV3Model(v3, domeinFilter)` + `handleDialogChange` hervalidatie (2026-04-29) | ontwerpgedachten/domeinen |
| DM4 | ✅ Rebuild alleen voor geselecteerd domein — dialoog filtert validatie op gekozen domeinen (2026-04-29) | ontwerpgedachten/domeinen |
| DM5 | Domein-boundary visualisatie | ontwerpgedachten/domeinen |
| DM6 | Cross-model referentielijsten | Referentielijsten.md |
| DM7 | Domein verwijderen: flow in frontend + opschoning codegen-bestanden, `datatype_aliases.go` en `metaregistry_plumbing.go` init-calls. Basisdomein `register` kan nooit verwijderd. | DEVLOOP.md §3 rebuild-scenario's |
| DM8 | **Meertaligheid als domein-instelling** (uitwerking van punt 10 in 0.8): per domein aan/uit. Indien aan, krijgen *talige* content-velden op _Data een **taal-as** naast de formele tijds-as: extra kolommen `taal` (BCP 47) + `taaltype` (eigen / automatisch / juridisch / variant) op het _Data-record (geen extra tabellen). Multipliciteit-constraint: enkelvoudig in tijd én per taal — er kan dus per moment per taal maar één geldige waarde zijn; meervoudige GE's hebben die constraint niet. | brainstorm 2026-05-13 |

### CEL / Evaluatie

| # | Item | Bron |
|---|------|------|
| CEL1 | CEL-evaluatie in Go (github.com/google/cel-go) | afgeleide-velden.md |
| CEL2 | Frontend CEL: evalueren overstap naar library | CEL-evaluatie-js.md |
| CEL3 | Afleiding backend-first overwegen (lange termijn) | CEL-evaluatie-js.md |
| CEL4 | Check: condities in velden in expressie | t.b.v. detailpagina's |

### Referentielijst-specifiek

| # | Item | Bron |
|---|------|------|
| R1 | Referentielijsten vullen met data | README.md |
| R2 | Meer referentielijsten toevoegen | README.md |
| R3 | Cross-model referentielijsten | Referentielijsten.md |
| R4 | Items-relatie FK constraint (DB CHECK) | Referentielijsten.md |
| R5 | Codegenerator aanpassen voor referentielijsten | Referentielijsten.md |
| R6 | Omschrijvingen updaten (NP, Locatie, Adres, BAGLocatie) | Referentielijsten.md |
| R7 | Ref lijst id uniek maken: hoe? Unieke shorthand code, id of uuid? | nieuw |
| R8 | **Aparte registreer-variant voor ref-lijst-items**: simpeler en-masse-opvoer; verbergt de complexiteit van een replay-file zoals nu gebruikt | brainstorm 2026-05-13 |
| R9 | **Ref-lijst items wijzigen**: standaard-flow voor de meeste gevallen; specifieker pad voor uitzonderingen (correctie vs. opvolger) | brainstorm 2026-05-13 |
| R10 | **Materiele tijd in ref-lijsten**: typisch oneindig aan beide kanten, maar soms niet — visueel duidelijk maken (icoon / tooltip / kleur) wanneer aanvang/einde bewust beperkt zijn | brainstorm 2026-05-13 |

### Publicatie site

> Aparte Vite-entry (`publicatie.html`), eindgebruikersgerichte weergave van registerdata via WeergaveDefinities. Fundament (F22–F24, F31–F33) is ✅ gebouwd.

| # | Item | Bron |
|---|------|------|
| P1 | Meervoudige items tonen in tabelweergave (GE's met momentvoorkomen meervoudig) | nog doortesten |
| P2 | ✅ Doorzoekbare / filterbare tabelweergave voor eindgebruikers | nieuw |
| P3 | ✅ Navigatie vanuit detailpagina naar gerelateerde entiteiten (doorklikken) | nieuw |
| P4 | Tijdreis-kiezer (formeel/materieel peiltijdstip) in publicatieweergave | nieuw |
| P5 | Responsive / mobiel-vriendelijk ontwerp | nieuw |
| P6 | WeergaveDefinitie beheer-UI (aanmaken, bewerken, archiveren) | nieuw |
| P7 | ad P1: meervoudig formaat "A, B en C" | nieuw |
| P8 | Widgets kunnen gebruiken voor speciale gevallen | nieuw |
| P9 | ✅ Zoeken over alle rijen: preload alle rijen | Nieuw |
| P10 | Doorklikken naar detailpaginavariatie x (speciale link) | Nieuw |
| P11 | Lijstjes in detailweergave simpel (A, B en C) notatieformaat: CEL? | Nieuw |
| P12 | condities in detailweergave (gem, rol=maker) + lijstjes (CEL?)| Nieuw |
| P13 | Filter ingewikkelder: uitsluitingen enz. | Nieuw |
| P14 | Sorteren | Nieuw |
| P15 | Bij een enum-veld een dropdownfilter / datum een range enz. | Nieuw |
| P16 | Bij een lijst-veld een dropdownfilter afh. v lengte lijst? | Nieuw |
| P17 | websites vanzelf ook als link tonen | Nieuw |
| P | | Nieuw |
| P | | Nieuw |
| P | | Nieuw |
| P | | Nieuw |

### Requirements Management (RM)

| # | Item | Bron |
|---|------|------|
| RM1 | Requirements management (RM) opzetten | nieuw |
| RM2 | req ENT met type, inhoud, fase | nieuw |
| RM3 | REL naar opvoeder, bijwerker, uitvoerder | nieuw |
| RM4 | REL naar zichzelf met type link: aggregatie, realisatie, zelf aangeven | nieuw |
| RM5 | Im/exporteer reqs als: linked data, mim, ea | nieuw |
| RM6 | Visualiseer reqs als boomstructuur pagina / verslepen / inline edit / relaties maken (IDE specialisatie: nodes / edges / tree) | nieuw |
| RM7 | Per project / domein / werkgroep | nieuw |

### Gebruiker

| # | Item | Bron |
|---|------|------|
| GB1 | Gebruiker en Werkgroep ENT'n maken | nieuw |
| GB2 | Rollen tabel | nieuw |

### Data-universum

> Overkoepelend inzicht in alle instanties en hun onderlinge samenhang, over entiteitstypes heen.

| # | Item | Bron |
|---|------|------|
| DU1 | Dashboard: aantallen per entiteitstype, actief vs. afgevoerd | nieuw |
| DU2 | Cross-entity zoeken: vrije tekst doorzoekt alle entiteitstypes tegelijk | nieuw |
| DU3 | Tijdreis over het gehele register (combinatie formeel + materieel peiltijdstip) | nieuw |
| DU4 | Export van het complete register (JSON / CSV) | nieuw |
| DU5 | Graaf-visualisatie van instantie-relaties (wie is verbonden met wie) | nieuw |


### Model: inhoudelijk
- type datum incompleet
- kaart: geo iets

### Autorisatie / FTV / PBAC

> Aansluitend op het ontwerp in `autoriseren/autoriseren.md` (PxP-patroon op basis van XACML 3.0).

| # | Item | Bron |
|---|------|------|
| AUTH1 | **FTV-policy editor aansluiten en gebruiken** in v06: niet alleen ontwerp maar ook in de IDE/admin-UI policies bewerken en publiceren | brainstorm 2026-05-13 |
| AUTH2 | **Experimenteren met policies, rollen, gebruikers**: meerdere policy-sets, rolovererving, attribuut-gedreven scenario's | brainstorm 2026-05-13 |
| AUTH3 | **Organisatieregister opzetten** (bitemporeel, eigen domein): Organisatie, OrganisatieEenheid, Functie, Gebruiker, Lidmaatschap, met aanvang/einde | brainstorm 2026-05-13 |
| AUTH4 | **PBAC ophangen aan organisatieregister**: PIP haalt principal-attributen direct uit het org-register; tijdsdimensie maakt "wie was er bevoegd op tijdstip t" beantwoordbaar | brainstorm 2026-05-13 |
| AUTH5 | **AuthZEN tokens experimenteren**: PEP→PDP via OpenID AuthZEN evaluatie-API; vergelijken met directe Go-PDP | brainstorm 2026-05-13 |
| AUTH6 | **FTV op gegevenstype: rechten per entiteit**, zodat een account alleen bij bepaalde typen kan, bv. een collega die alleen de Mijlpalen van de tijdlijn bijhoudt (§44). Nu kan dat alleen met een rol per domein (dan ziet ze heel CG) of met `REGISTRATIE_SCHRIJFFILTER="<account>=mijlpaal*"` (alleen schrijven, per account in `.env`, geen beleid). Gewenst: het beleid (PAP) zegt per gebruiker of rol welke typen gelezen/geschreven mogen worden; de PEP filtert schrijven op registratie en lezen op /full, GraphQL en de inhoud-editor (zijbalk alleen toegestane typen) | Mark 2026-12-01 |

### Documentatie by example

| # | Item | Bron |
|---|------|------|
| DOC1 | **Voorbeelden als first-class element op REPs**: per ENT/GE/REL een lijst voorbeeld-instanties met JSON-payload + label; roundtrippen in V3 + MetaRegistry; tonen op detailpagina's en in API-docs | brainstorm 2026-05-13 |
| DOC2 | **Data-scenario's als object-diagrammen**: scenario beschrijft een verzameling instanties + relaties, gerenderd als UML-object-diagram (lollipop met instantienaam:Klassenaam); zelfde editor als metamodel maar met *instances* als nodes; basis voor testdata-generatie (TD1) en uitleg (DOC1) | brainstorm 2026-05-13 |

### Testdata-generatie

| # | Item | Bron |
|---|------|------|
| TD1 | **Testdata genereren via UI/IDE**: kies groepje REPs, geef variatie-eisen (aantal, distributie, randwaarden, talenmix), genereer en publiceer als replay-file of direct via registratie-API | brainstorm 2026-05-13 |
| TD2 | **MCP-koppeling voor AI-gestuurde testdata**: Model Context Protocol-server zodat een LLM met sampled schema-context realistische data kan voorstellen; aandachtspunten: kostenbegrenzing, authenticatie, rate-limit, dry-run-preview | brainstorm 2026-05-13 |
| TD3 | **Bij rebuild ook data-variaties binnenhalen**: data-bootstrap vanuit replay-files in `replay files/`, met variant-keuze (leeg / minimaal / demo / stress) | brainstorm 2026-05-13 |
| TD4 | Data-scenario's (DOC2) als bron voor TD1: scenario → fixture → replay-file → DB | brainstorm 2026-05-13 |

### Backlog-hygiëne

| # | Item | Bron |
|---|------|------|
| BH1 | **Backlog opschonen**: meerdere items zijn al gebouwd maar niet afgevinkt. Aanpak: per increment-afsluiting backlog-pass; ✅-marker + datum + verwijzing naar implementatie-bestand. Optioneel: `cmd/backlog-check/` script dat per item zoekt naar "BACKLOG_REF: B27" o.i.d. in code-comments en automatisch open/dicht-status bijhoudt | brainstorm 2026-05-13 |

---

## Visie & Plan — Increment 2

Onderstaande indeling is een voorstel voor de volgende ontwikkelfasen, gebaseerd op de afhankelijkheden en de waarde die elk blok levert.

### Increment 2A — IDE verdiepen (fundamenten)

Focus: de IDE robuust en productief maken voor dagelijks modelwerk.

| Prio | Items | Reden |
|------|-------|-------|
| 1 | **I1–I4** Multi-diagram (tabs, node ≠ element, viewport) | Ontgrendelt werken met grotere modellen |
| 2 | **I10** Kardinaliteit [0..*] op velden | Essentieel voor correcte modellering |
| 3 | ~~**O5** Generalisatie-edge in IDE~~ **✅ DONE** | Rendering + toolbar edge-mode knoppen |
| 4 | **I6** Drag & drop: ENT + alle GE's mee | Kwaliteit van leven bij herindelen |
| 5 | **I7** Auto-order | Layout-kwaliteit bij grotere diagrammen |
| 6 | **DM2–DM5** Domein als actief domein, validatie, boundary | Domeinscheiding zichtbaar en afdwingbaar |
| 7 | **E11** Node resize | Gebruiker kan nodes groter/kleiner maken |
| 8 | **E13** ENT→ENT edge = maak REL | Snelle relatie-creatie op canvas |
| 9 | ~~**E14** Alt-drag vanuit ENT → maak GE~~ **✅ DONE** | Snelle GE-creatie op canvas |
| 10 | ~~**I16–I17** IDE toolbar: create-knoppen + normaliseer/snap~~ **✅ DONE** | Volledige IDE-werkbalk |
| 11 | ~~**E15–E16** Edge-mode toolbar (comp+gen)~~ **✅ DONE** | Associatietype kiezen en tekenen |
| 11 | **I18** Verplaatsbare toolbars | Professionele IDE-layout |
| 12 | **I19** PB rechtsklik: nieuw element per type | Creëren vanuit projectbrowser |

### Increment 2B — Codegenerator betrouwbaar

Focus: van IDE-model naar werkende Go-code zonder handmatig bijwerken.

| Prio | Items | Reden |
|------|-------|-------|
| 1 | **C1** Fix alle 9 gaps in codegen | Basisbetrouwbaarheid |
| 2 | **C3** Roundtrip-test np-loc model | Bewijs dat codegen correct is |
| ~~3~~ | ~~**O1** ✅, **O7–O10** ✅, **O2–O4** ✅ Overerving in DB, handlers, schema-API~~ **✅ DONE** | Foundations voor generalisatie |
| ~~4~~ | ~~**D3–D4** Delta-analyse CLI + DDL-migratie~~ **✅ DONE** | Veilig upgraden van modellen |
| 5 | **C4** Codegen voor referentielijsten | Referentielijsten mee laten genereren |

### Increment 2C — Backend verrijking

Focus: de API sterker en completer maken.

| Prio | Items | Reden |
|------|-------|-------|
| 1 | **B7–B9** Materiële tijdreizen + validatie | Kernvaardigheid bitemporeel register |
| 2 | **B4–B6** Afgeleide velden (CEL in Go, validatie, API) | Modelgedreven berekende waarden |
| 3 | **B11–B12** Nieuwe registratie-aanpak + ongedaanmaking² | Registratie-flow compleet |
| 4 | **G1** Dynamische GraphQL-laag | Vervangt gqlgen, minder code |
| 5 | **B1** API logging met logrotatie | Operationele volwassenheid |
| 6 | **B14** Tijdsreizen nalopen (KVK voorbeelden) | Validatie van het bitemporele model |

### Increment 2D — Frontend: content editor iteratie 2

Focus: content editor (formulieren) doorontwikkelen.

| Prio | Items | Reden |
|------|-------|-------|
| 1 | **F1** Custom formulierdefinities in JSON | Flexibele formulieren |
| 2 | **F2** Conditionele zichtbaarheid | Gebruiksvriendelijkheid |
| 3 | **F6** Tijdreis in editor (peil-/tijdstipkiezer) | Kernfeature voor eindgebruikers |
| 4 | **F7** Audit-trail weergave per record | Transparantie |
| 5 | **F10–F11** Records verwijderen + ongedaan maken | Basis CRUD afronden |
| 6 | **V1–V5** Bestaande pagina's verbeteren | Views, doorklikken, corrigeren |

### Increment 2E — Publicatie site

Focus: de publicatieweergave geschikt maken voor eindgebruikers.

| Prio | Items | Reden |
|------|-------|-------|
| 1 | **P1** Meervoudige items in tabelweergave | Correcte weergave van meervoudige GE's |
| 2 | **P2** Doorzoekbare / filterbare tabel | Bruikbaarheid voor eindgebruikers |
| 3 | **P3** Navigatie naar gerelateerde entiteiten | Doorklikken binnen het register |
| 4 | **P4** Tijdreis-kiezer in publicatieweergave | Kernfeature bitemporeel register |
| 5 | **P5** Responsive / mobiel ontwerp | Bereikbaarheid op alle apparaten |
| 6 | **P6** WeergaveDefinitie beheer-UI | Zelfbeheer door functioneel beheerder |

### Horizon (later, bewust geparkeerd)
### Horizon (later, bewust geparkeerd)

| Items | Reden om te wachten |
|-------|---------------------|
| **I5** Multi-user / database-sync | Eerst lokaal solide maken |
| **F8** RBAC op veldniveau | Pas relevant bij multi-user |
| **F9** Drag-and-drop formulier-builder | Hoge complexiteit, lage urgentie |
| **B18** gRPC/Connect | Pas overwegen bij typed-client behoefte |
| **G7–G8** Typed mutations, subscriptions | GraphQL eerst basaal werkend |
| **CEL3** Afleiding backend-first | Eerst CEL in Go en frontend stabiel |
| **DU2–DU5** Cross-entity zoeken, tijdreis register-breed, export, graaf | Pas waardevol bij voldoende data en stabiele registers |


## 26. Process Engine (Operaton) integratie

Toegevoegd 2026-05-21 — externe integratie via BPMN-workfloworkestratie bovenop bitemp_register_v06.

### Gereed (PoC smoke-test geslaagd 2026-05-21)

| # | Item | Status |
|---|------|--------|
| PE1 | Operaton 2.1.0 als Docker-sidecar met eigen PostgreSQL-backend | ✅ |
| PE2 | Go external-task worker v2 (long-poll, **6 topics**) | ✅ |
| PE3 | BPMN v2: 
egistreer_inwoner_v2 — multi-branch locatie+NP-flow | ✅ |
| PE4 | check-locatie topic — GET /full/locaties/{id} met bestaat/actueel variabelen | ✅ |
| PE5 | check-np topic — GET /full/natuurlijk_personen/{id} met 
p_bestaat/
p_actueel | ✅ |
| PE6 | 
egistreer-np-bereikbaarheid topic — nieuw NP + bereikbaarheid in 1 registratie | ✅ |
| PE7 | 
egistreer-bereikbaarheid topic — alleen bereikbaarheid (NP bestaat al, historisch) | ✅ |
| PE8 | bron/bron_kenmerk Operaton-provenance in elke registratie (zie B32) | ✅ |

### Openstaand / toekomstig

| # | Item | Prio |
|---|------|------|
| PE9 | CallActivity registreer_locatie sub-process deployen (locatie bestaat niet-pad) | ✅ |
| PE10 | Error-handling op AL_INWONER BPMN-fout (persoon al geregistreerd als actueel inwoner) | Hoog |
| PE11 | DMN-tabel voor beslissingslogica (bijv. welk bereikbaarheidstype) | Midden |
| PE12 | CMMN / ad-hoc taken voor niet-gestructureerde gemeenteprocessen | Laag |
| PE13 | Worker-retry-strategie voor transiënte fouten (HTTP 5xx, timeout) — nu 0 retries bij zakelijke fout | Hoog |
| PE14 | BSN-generatie in testdata-helpers (geldige 11-proef BSN's) | Laag |
| PE15 | Operaton Cockpit Tasklist koppelen aan bitemp-formulieren | Laag |
| PE16 | Landen-referentielijst vullen (nu leeg); land=0 is tijdelijke waarde in locatie-adres | Midden |

### Referentie

- process_engine_v01/README.md — volledige architectuurbeschrijving, worker-setup, smoke-test resultaten
- process_engine_v01/deployments/poc/registreer_inwoner_v2.bpmn — BPMN v2 definitie (versie 2, met locatie-adresvelden + camunda:in/out)
- process_engine_v01/deployments/poc/registreer_locatie.bpmn — CallActivity sub-proces
- process_engine_v01/deployments/poc/start_locatie_nieuw.json — testpayload voor locatie_bestaat=false pad
- process_engine_v01/internal/worker/service_task.go — external-task worker implementatie (6 topics)
- Padnamen: zie MetaRegistry — altijd snake_case + meervoud (bijv. locaties, 
atuurlijk_personen)

## 27. Productie-hardheid — de Studio zonder git-checkout (2026-09-10)

Aanleiding: de eerste uitrol op een eigen VPS (`app.omnium-ide.nl`, zie
`VPS_DEPLOYMENT.md`) legde twee bugs bloot die in dev onzichtbaar zijn omdat
de ontwikkelomgeving stilzwijgend meer biedt dan de productie-image: een
git-checkout op schijf en een Vite-plugin die naar bestanden schrijft.
Rode draad: **alles wat de Studio nodig heeft moet in de image of op de
server staan, niet in de map waaruit hij toevallig gestart wordt.**

### 27.1 Documentatie in de image — help-menu weer via `/docs` (open)

- `handlers/docs_handler.go` → `findProjectRoot` klimt naar een `.git`-map en
  serveert vandaaruit. In `Dockerfile.api` zit alleen de binary in `/root`,
  dus `/docs/<pad>` geeft "Markdown file not found". Sinds studio 0.7.2 wijst
  het help-menu daarom naar STUDIO.md op GitHub (tijdelijk; linkt naar `main`
  terwijl de build van een feature-branch kan komen).
- Te doen: (a) `DOCS_ROOT`-omgevingsvariabele met voorrang op het
  `.git`-gezoek; (b) `Dockerfile.api` kopieert een **gecureerde** set
  `.md`-bestanden naar bijv. `/app/docs` — `docs/` is 135 MB incl. pptx,
  `CG PF` en chat-exports, dus niet integraal; (c) frontend-link terug naar
  `/docs/STUDIO.md` zonder monorepo-prefix, zodat de help altijd bij de
  draaiende versie hoort.

### 27.2 Modellen bitemporeel opslaan — werk overleeft de browser niet (open)

- Elke activiteit persisteert zijn diagrammen in `localStorage`
  (`studio05-<profiel>`), per browser, per apparaat. Een geleegde cache, een
  ander browserprofiel of een incognitovenster en het werk is weg; een
  collega ziet nooit wat jij tekent. Gedeeld is alleen wat expliciet naar de
  server gaat: schemaversies (`/api/schema/versies`) en bestanden in MinIO
  (`/api/bestanden`).
- De 0.7.1-bug (profiel-editor materialiseert alle profielen en liep tegen
  de ~5 MB-limiet van `localStorage`) is hetzelfde probleem van de andere
  kant: de browser is geen opslagplaats.
- Richting: modellen (diagrammen, zelfgemaakte profielen/vormen/iconen) als
  registraties in het bitemporele register zelf, via de bestaande API — met
  formele én materiële tijd. Dan wordt "laat dit model zien zoals het op
  1 juni was" een gewone query, en is `localStorage` nog hooguit een cache
  voor onopgeslagen werk. Dezelfde beweging als de `BitempContentStore` voor
  Imprint (zie imprint-engine `docs/backlog.md`); ontwerp eerst de
  `ContentStore`-achtige laag, dan pas de UI.
- **Ontwerpvoorstel (2026-10-06):** `plans/2026-10-06 Modelregister — het
  model in het register (ontwerpvoorstel).md` — eigen register-instantie op
  dezelfde motor met domein `omnium` (Project, Map met soort `domein`,
  Diagram, Element, Veld, REL `Voorkomen` als plaatsing, Publicatie), M2 als
  JSON-ENT's in een tweede stap, delta van het M3 t.o.v. het EA-metamodel,
  `--tabelprefix` in codegen tegen naamsbotsingen. Randvoorwaarden: §32
  (snapshot-consistente reads), bulk-lezen op `t`, actor op registratie.
- **Tussenstap gedaan (2026-10-07, branch `feat/projectsync`):** `plans/2026-10-07
  Projectsync — eenmalig naar de server, daarna operaties als events (plan).md`.
  Stap 1 staat: projectnaam + id in de Studio, werkbestand v2, tabel
  `studio_projecten` (één JSONB-blob, versiecontrole) met
  `/api/studio/projecten`, menu *Naar server sturen* / *Van server ophalen…*.
  Samenwerken "om de beurt". Stap 2 (operaties als events via SSE + POST, het
  operatievocabulaire = de latere registraties) is in het plan uitgewerkt, nog
  niet gebouwd.

### 27.3 Help als Imprint-site in plaats van markdown (idee)

- Een Imprint-imprint voor de Studio-documentatie geeft widgets, navigatie
  en een redactionele workflow in plaats van platte `.md`. Hangt af van
  Imprint op dezelfde VPS (`imprint-engine.nl` is nog vrij, zie
  `VPS_DEPLOYMENT.md` §11). Als 27.2 er is, kan die site zelf ook op het
  register draaien — dan is de cirkel rond.

## 28. Begeleiding in de Studio — palette, lege staten, hints, checklist (2026-09-10)

Ontwerp: [`plans/2026-09-10 Begeleiding in de Studio — palette, lege staten, hints, checklist (ontwerp).md`](plans/2026-09-10%20Begeleiding%20in%20de%20Studio%20%E2%80%94%20palette%2C%20lege%20staten%2C%20hints%2C%20checklist%20%28ontwerp%29.md)

Vervangt het eerdere backlogidee "wizards". Uitgangspunt: hulp die aanwezig
en toestandsbewust is maar nooit modaal — de gebruiker houdt de besturing.

- [x] **28.1 Command palette (Cmd+K)** (✅ 14-10: uitleg, groepen, "Meer…") — tweede weergave van de acties uit
      `buildMenus.js`, met `uitleg` en sneltoets, fuzzy zoeken. Eerst.
- [x] **28.2 Lege staten** (✅ 14-10: `LegeCanvas.jsx`) — generiek `LegeStaat` in `maakDiagramActiviteit`,
      gevoed door `previewTekst`/`laadVoorbeeld` + startacties per activiteit.
- [~] **28.3 Contextuele hints** (14-10: mechanisme + eerste twee tips; meer afgeleide tips open) — op toestandsovergangen, één keer,
      niet-blokkerend; `studio05-hints-gezien`. Zoveel mogelijk **afgeleid**
      uit het actieve profiel (verbindingsregels, elementtypen).
- [ ] **28.4 Checklist publiceerpad** — model → schemaversie → rebuild, in
      elke volgorde, met *toon me*.
- [x] 28.5 Rondleiding eerste minuut (✅ 14-10, toch nu: `Tour.jsx`, zoals MusicBrain).
- Hangt samen met §27.3 (help als Imprint-site: de referentie waar "Meer…"
  naartoe linkt).

## 29. Demo-model np-loc-org+geo en codegen-hygiëne (2026-09-14)

Opdracht: [`plans/2026-09-10 Opdracht demo-model np-loc-org-geo en OAS-naar-canoniek.md`](plans/2026-09-10%20Opdracht%20demo-model%20np-loc-org-geo%20en%20OAS-naar-canoniek.md).
Deel A is uitgevoerd, zie [`demo-model-np-loc-org-geo.md`](demo-model-np-loc-org-geo.md).

- [x] **29.1 Demo-model** — np-loc uitgebreid (`Geslacht`, `Aanspraak`,
      `Woonlocatie`, `Gebiedsligging`) en nieuw domein `org-geo` (`Afdeling`,
      `Medewerker`, `Gemeentedeel`). De draaiboek-beleidstekst parseert zonder
      controle-meldingen; bewaakt door `model/demo_model_test.go` en
      `studio/activities/toegangDemoModel.test.js`.
- [x] **29.2 Doorkijk over relaties in de modelboom** — `bouwModelTree`-optie
      `relatieDiepte` (default 0; toegang-activity 2), `ModelPicker`-prop
      idem, `modelpicker/veldenlijst.js` gedeeld met de activity.
- [ ] **29.3 Codegen: `_Input`-structs zonder materiële plumbing.**
      `cmd/codegen/gen_input.go` genereert `Aanvang`/`Einde` als platte velden
      in elke `_Input`; alle ingecheckte `*_modellen_input.go` hebben ze met de
      hand weer verwijderd (de normalizer splitst ze af). Elke regeneratie
      herintroduceert ze. Laat codegen ze weglaten, of maak het een expliciete
      optie — en beslis in dezelfde slag wat er met de `schema:"…"`-tags op
      `_Input`-velden moet gebeuren (nu inconsistent: `BSN` wél, `NLPostcode`
      niet). Zie `docs/CODEGEN.md` §7.4b.
- [ ] **29.4 Codegen: `datatype_aliases.go` mag `datatype_aliases_extra.go`
      niet dubbelen.** Een volledige export bevat ook de 29 handmatig
      onderhouden datatypes; codegen schrijft daar Go-type-aliassen voor die al
      bestaan → de build breekt. Laat codegen de handmatige aliassen
      overslaan (of markeer ze in de `DatatypeRegistry`). Zie §7.4a.
- [x] **29.5 OAS → canoniek model (deel B van de opdracht).** Transformatie
      *"OpenAPI (components.schemas) → canoniek model"*: `oasNaarV3.js` (puur)
      + `oasCanoniekImport.js` (descriptor) in
      `diagramprofielen/canoniek-uml/`. Zie `docs/STUDIO.md` →
      "OpenAPI → canoniek model".
- [x] **29.6 Casus OpenOrganisatie gedraaid** (`~/Documents/GitHub/CG/Registers/open-organisatie/src/`).
      Legde twee echte bugs bloot, beide gerepareerd + regressietest:
      `allOf: [$ref X]` op property-niveau werd een tekstveld in plaats van een
      verwijzing (6 relaties platgeslagen), en `oneOf: [Enum, BlankEnum]` werd
      stil genegeerd zodat de enum onverbonden bleef. Resultaat nu: 27 schemas →
      25 entiteiten, 33 GE's, 28 relaties, 1 enum.
- [ ] **29.7 OAS → canoniek: vervolgstappen.** Wat de eerste stap bewust laat
      liggen: `paths`/operations (nu alleen `components.schemas`);
      `allOf`/`oneOf` op schema-niveau als echte generalisatie in plaats van
      platslaan (vraagt overerving in het canonieke model, zie
      `docs/overerving-analyse.md`); `format` → bestaand gegevenstype herkennen
      in plaats van een nieuw datatype maken; een *merge*-modus die bij
      herimport bestaande elementen bijwerkt in plaats van een nieuwe id-prefix
      te gebruiken.
- [ ] **29.8 REST-schil herkennen bij de OAS-import (idee).** In een
      gegenereerde OAS komen `Paginated…List`, `Patched…` en `Nested…` als
      volwaardige schemas voor; de import maakt er entiteiten van, want zo staan
      ze er. Overweeg een *optionele* filterstap ("envelope-schemas overslaan")
      met een diagnostic per overgeslagen schema — nadrukkelijk als keuze van de
      gebruiker, niet als stille aanname.
- [x] **29.9 Verdwenen compositielijnen in het canonieke diagram (2026-09-15).**
      Twee defecten, beide gerepareerd + regressietests (515/515 groen):
      (a) kale oude handle-namen (`"left"`, `"bottom"`) lieten React Flow de
      edge stil weigeren — `normaliseerHandle()`; (b) ENT ◆ GE bestond alleen
      als presentatie-edge per diagram, dus op een nieuw diagram kwam de lijn
      nooit mee — nu een `compositie`-connector. Zie `docs/STUDIO.md` →
      "Composities zijn connectoren".
- [ ] **29.10 Label-offsets van composities meenemen.** Bij het vouwen tot
      connector vallen de handmatig versleepte label-posities van de oude
      edge (`rolnaamDst`/`heen`/`terug`) weg; connectoren kennen alleen
      offsets per zijde (`bron`/`doel`/`midden`). Afbeelden vraagt een keuze
      bij botsingen (heen en rolnaam delen soms een zijde).
- [ ] **29.11 Handles per diagram in plaats van per connector.** Een
      connector draagt één handle-paar voor álle diagrammen; bij het vouwen
      wint de eerste gezette waarde. Hetzelfde geldt al voor relaties. Een
      handle hoort eigenlijk bij het voorkomen (vgl. `connectorVoorkomens`).

## 30. Opname van GE's in de entiteit, profielvelden en de profiel-editor (2026-09-17)

Branch `feat/ge-opname-in-entiteit`, gemerged naar `main` (`3b22d01`). Zie
`docs/STUDIO.md` en `plans/2026-07-29 Overdracht Notaties — diagramprofielen (status).md`.

- [x] **30.1 Opname — GE als sub-vak in de ENT.** Derde gedaante van een
      samenstel (na ASOC en samentrekking): per GE en per diagram te kiezen
      via het contextmenu. `ElementType.opname` + `diagramcore/canvas/opname.js`
      + core-viewer `sub-vak`.
- [x] **30.2 Migratie van opgeslagen sandboxen.** Profiel-hook
      `hooks.migreerModel` vouwt oude presentatie-composities tot connectoren
      en vult ontbrekende velden aan uit `data.bron`.
- [x] **30.3 Bewerkbare velden zoals de oude IDE.** Compositie (rolnaam, JSON
      rolnaam, momentvoorkomen, kardinaliteit), GE, entiteit en relatie; het
      profiel is de bron van de veldnamen (`mappingV3Canoniek.js`). Stereotype
      volgt het subtype via de core-hook `hooks.stereotype`.
- [ ] **30.4 Profiel-editor laten bijhalen.** Inventarisatie:
      [`PROFIELEDITOR-GAP.md`](PROFIELEDITOR-GAP.md) (peildatum 2026-09-17).
      Drie soorten gat: (a) code kan niet in data — de benoembare
      `HOOK_CATALOGUS` heeft twee ids, diagram-hooks worden zelfs niet
      vertaald; (b) de tekening kent maar een deel van de definitie
      (vormgrammatica, `samentrekking`/`opname`, viewers, rijkere
      PropertyTypes); (c) stille verliezen bij een round-trip — property-`key`s
      worden `slug(label)`, `style`/taakbalken/layouts vallen weg, onbekende
      shapes worden `class-box`. Eerste kandidaat: (c), want dat maakt de
      tekening nu onbruikbaar om een bestaand profiel te beheren.
- [ ] **30.5 Metamodel-tekening bijwerken.** De mermaid in
      `STUDIO-05-diagramcore-plan.md` §2 (en het EA-plaatje) missen
      `DiagramNode.gedaante`, de gedaanteregels (`samentrekking`/`opname`) en
      `PropertyType.label`/`opties`/`placeholder`. Open vraag van Mark
      (17-09): een gedaanteregel werkt op 1..* elementtypen en hoort misschien
      eerder in **Style** dan in Definition.
- [ ] **30.6 Restpunten opname.** Klik op een sub-vak selecteert de ENT en
      niet de GE; de opname-keuze reist niet mee in de V3-export (net als
      maten en `gedaanteOverrides`); een ENT met vaste maat groeit niet mee.

## 31. Diagrameditor in de Studio — bevindingen uit gebruik (2026-09-17)

Bevindingen van Mark bij het tekenen van een BPMN-diagram op de eigen motor
(`diagramcore` + profiel `bpmn`). De eerste vier zijn defecten/gaten, de laatste
drie gaan over het bewerken van lijnen. **Stand 2026-09-18:** alles behalve 31.6
(vindbaarheid van knikpunten) en de restpunten in 31.9 is gebouwd. Ontwerp
en afwegingen: [ontwerpnotitie](plans/2026-09-18%20Diagrameditor%20%E2%80%94%20containers%2C%20afbakening%20%28pools%29%2C%20reconnect%20en%20magic%20link%20%28ontwerp%29.md). Zie `docs/STUDIO.md` en
`STUDIO-05-diagramcore-plan.md`.

- [x] **31.1 Horizontaal verdelen geeft een rare uitkomst.** *(opgelost
      2026-09-18)* Gemeld met schermafbeeldingen: na *Horizontaal verdelen* op
      een rij start-event → Task → event → eind-event stonden de vormen scheef
      en schoof een boundary-event over de sequence flow. Twee oorzaken, beide
      gerepareerd: (a) `layout/uitlijnen.js` verdeelde op de **linkerrand**
      (`x`) — breedtes telden niet mee, dus ongelijke gaten bij een brede Task
      naast smalle ringen. Nu: gelijke **tussenruimte**, uitersten blijven
      staan (ook `distribute-v`); (b) `lijnUit` in `DiagramCanvas.jsx` nam
      álle geselecteerde nodes mee, ook aangehechte **rand-elementen** — die
      hebben een `parentId` en dus een positie *relatief* aan hun gastheer;
      als absolute coördinaat meegerekend raakten ze los. Nodes met
      `parentId` en label-ankers worden nu uitgefilterd. Tests in
      `uitlijnen.test.js`.
- [x] **31.2 Deselecteren op het diagram.** *(opgelost 2026-09-18)* Bij
      natesten bleek klikken op het lege vlak wél te deselecteren; het echte
      probleem zat elders: (a) binnen een **container** (lane die het canvas
      vult) bestaat geen leeg vlak — elke klik selecteert de lane; (b)
      `Escape` liet een kader-selectie (Shift+slepen) staan. `Escape` maakt nu
      altijd de hele selectie leeg (nodes + edges + kader), behalve tijdens
      typen of met een open contextmenu. Zie `docs/STUDIO.md` → "Deselecteren".
- [x] **31.3 Een container houdt zijn elementen vast.** *(gebouwd
      2026-09-18)* Leden die ín hun container liggen renderen als kind ervan:
      ze reizen mee en blijven binnen de rand; **Alt+slepen** tilt eruit.
      Presentatie relatief, opslag absoluut (geen migratie). Geldt voor álle
      containers (lane, pool, partitie, package, stage, samengestelde
      toestand). `diagramcore/canvas/nesting.js` + tests; zie `docs/STUDIO.md`.
- [x] **31.4 Pool — het primitief "afbakening".** *(gebouwd 2026-09-18)*
      Geen regeltaaltje maar een motor-primitief: `ElementType.afbakeningVoor`
      (verbinding blijft binnen dezelfde afbakening) en
      `ConnectorType.overbrugt` (verbinding móet de grens kruisen).
      BPMN-pool als eerste afnemer; message flow mag ook aan de poolrand
      (black box). Het menu noemt de reden van een weigering.
      `diagramcore/canvas/afbakening.js` + tests. BPMN-spec en afweging:
      [ontwerpnotitie](plans/2026-09-18%20Diagrameditor%20%E2%80%94%20containers%2C%20afbakening%20%28pools%29%2C%20reconnect%20en%20magic%20link%20%28ontwerp%29.md).
- [x] **31.5 Lijnen lostrekken en elders aanhechten (reconnect).** *(gebouwd
      2026-09-18)* React Flow `onReconnect`; het type blijft gelijk, knikpunten
      vervallen, alleen de directe gedaante; weigering wordt uitgelegd.
- [ ] **31.6 Lijnen op een andere plek leggen — knikpunten zijn onvindbaar.**
      *(gecorrigeerd 2026-09-18: de eerste versie van dit punt stelde ten
      onrechte dat knikpunten niet bestaan.)* Ze bestaan wél, in
      `diagramcore/canvas/ConnectorEdge.jsx`: **Ctrl-klik** op een lijn voegt
      een knikpunt toe, slepen verplaatst het, dubbelklik wist ze; haakse
      lijnen kun je per segment duwen/trekken. Opslag: `data.knikken` op de
      connector. Wat er schort: (a) **vindbaarheid** — geen menu-item, hint of
      cursor die het verraadt, tot 18-09 ook niet gedocumenteerd; voeg
      "Knikpunt toevoegen" toe aan het edge-contextmenu en neem het mee in de
      hints van §28.3; (b) het werkt alleen op de **directe** gedaante (niet
      op de drie edges van een ASOC-box); (c) `knikken` hangt aan de
      connector en geldt dus voor **alle** diagrammen — hoort per voorkomen
      (vgl. §29.11); (d) de **eindpunten** verleggen kan niet — dat is 31.5.
- [x] **31.7 "Magic link" — sleep een lijn en kies uit wat mag.** *(gebouwd
      2026-09-18)* Trek een lijn van A naar B zonder vooraf een connectortype
      te kiezen: één passend type → direct gelegd; meerdere → keuzemenu op de
      losplek. Met een gekozen type dat hier niet mag verdwijnt de lijn niet
      meer stil: het menu legt uit en biedt de alternatieven aan.
      `vindConnectorTypes()` (alle treffers) naast `vindConnectorType()`;
      `onConnect` zet de keuze klaar, `onConnectEnd` opent het menu. Zie
      `docs/STUDIO.md` → "Magic link". Hangt samen met §28.3 (dezelfde
      afgeleide kennis kan de hints voeden).
- [x] **31.8 Magic link — vervolg.** *(gebouwd 2026-09-18)* Loslaten op het
      lege vlak (of het vlak van een container) → *"Nieuw na …"*: element +
      lidmaatschap + verbinding in één keer. Canvasmenu's met het toetsenbord
      (eerste optie voorgeselecteerd, ↑/↓, Enter, Escape).
- [x] **31.10 Lijnen hangen alleen aan de vier handles.** *(gebouwd
      2026-09-18, ter beoordeling)* Gemeld door Mark: "extra handles of vrije
      aanhechting krijg ik niet (meer) voor elkaar". Oorzaak: zwevende
      aanhechting bestaat sinds 08-08, maar (a) BPMN deed niet mee, en (b) élke
      nieuw getekende lijn sloeg de toevallige handles op en gold daardoor als
      "met de hand vastgezet" — zweven werkte alleen na *normaliseer
      relaties*. Nu: tekenen/omhangen/magic link zetten bij zwevende types
      niets vast (Shift = wél vastzetten), en BPMN-taak, -subproces,
      -data-object, -pool en -lane zweven. Echte extra handles zijn er nooit
      geweest. Zie `docs/STUDIO.md`. Bevalt het niet: terugdraaien is één
      commit.
- [x] **31.11 Inline hernoemen en lijnen vanaf het hele vlak.** *(gebouwd
      2026-10-07, ter beoordeling)* Gemeld door Mark: werkt F2/enkelklik om
      een naam inline te wijzigen? (nee — alleen via inspector of
      boom-contextmenu) en "lijnen trekken vanaf een use case gaat moeilijk,
      hij grijpt slechts op één punt" (ja, door de vorm: de stippen liggen
      op de omsluitende rechthoek, niet op de ellipsrand). Gebouwd: F2 en
      dubbelklik openen een naamveld op de node; Shift+slepen vanaf élke
      plek op een vorm begint een lijn, en tijdens het slepen is élke plek op
      een doelvorm losplek (vlak-handle, zijde automatisch); loose-modus +
      vangstraal 24. Zie STUDIO.md "Inline hernoemen" en "Verbind-modus".
      Vervolg (zelfde dag, feedback Mark): het naamveld lag bij de actor
      midden op de figuur i.p.v. op de naam → het veld volgt nu het
      naam-element van de shape (`data-dc-naam`/`.dc-naam`). Inline
      hernoemen ook in de projectboom en de elementen-/diagramlijst (F2,
      klik op de al geselecteerde regel, contextmenu), zonder prompt-popup.
      Vervolg 2 (zelfde dag): enkelklik op de naam of op een attribuut-regel
      = inline bewerken (ook veldnamen); hernoemen trekt naam-verwijzingen
      door (`hernoemen.js`, melding "NieuweDatatype → NieuwDatatype ververst
      niet in de klasse"); naamloze begin/eind tonen "(Begin)" i.p.v. de id;
      diagram verwijderen via projectboom-contextmenu voor elk profiel;
      slepen uit boom/lijst naar canvas en in containers; boomstijl één
      undo-stap; taakbalken starten bovenin, compacte chips even groot.
      Vervolg 3: relatienaam inline (klik op label / F2 op lijn); lijn wordt
      bij selectie niet dikker (pijlpunt groeide mee) maar krijgt een gloed;
      veldeditor binnen de node; `minBreedte` stuurt ook de shape (actie 100).
      Vervolg 4: taakbalken automatisch op een rij bovenin (auto-vlag,
      menu-item om te herstellen), breedte alleen bewaard bij de hoekgreep,
      compacte knoppen 30×30; informeel kader in het use case-profiel.
      Vervolg 5: kader sleept inhoud mee (`sleeptInhoudMee`), kader inline
      hernoemen, resize-positie bewaard (links/boven trekken), resizer nooit
      onder het shape-minimum (mp4 "trekken aan de randen is raar").
      Restpunt: rolnamen/kardinaliteiten op lijnen inline bewerken.
- [ ] **31.13 Documentsjablonen — documenten genereren uit een map.** Mark (09-10):
      "uit een map met diagrammen en use cases een use case-overzichtsdocument
      genereren; een template-mechanisme". Ontwerpvoorstel met stappenplan:
      `docs/plans/2026-10-09 Documentsjablonen …`. Kern: sjabloon-renderer
      (publicatie-syntax + `#elk` + `svg`), contextbouwer op `collectMapModel`
      + graafbeeld, ingebouwde sjablonen per profiel, Markdown/HTML-uitvoer,
      later DOCX en Imprint.
- [ ] **31.12 Attribuuttype als referentie i.p.v. naam-string.** Mark (07-10):
      "verbaasd dat het type geen referentie is naar het datatype". Nu: een
      PropertyType met `referenceTypes` (bv. `typeLabel` in canoniek-uml) slaat
      de **naam** op; de adapter (`parseTypeLabel`) zoekt bij export op naam,
      en basistypen (String, Boolean) zijn geen elementen. Hernoemen trekt de
      naam nu door (`hernoemen.js`), maar een echte verwijzing is robuuster
      (dubbele namen, verplaatsen, verwijderen → dangling). Voorstel: de
      kiezer bewaart `{ elementId }` náást het label (`typeRef`), de node en
      de adapter lossen op via id met naam als fallback; migratie: bestaande
      labels bij eerste bewerking of via "normaliseer verwijzingen" aan een id
      koppelen. Raakt M1-opslag (V3 JSON) en de canoniek-uml-adapter.
- [ ] **31.9 Restpunten containers en afbakening.**
      (a) De begrenzing laat een lid over de **kopregel/naamband** van de
      container schuiven — de binnenruimte zou de kop moeten uitsluiten.
      (b) Geen "pas grootte aan inhoud aan"; een container krimpen laat leden
      erbuiten vallen (ze worden dan vrij en tonen hun lidmaatschapslijn).
      (c) *Verplaats naar package…* in het contextmenu gebruikt nog
      `window.prompt` en zegt "package" waar het een pool/lane kan zijn.
      (d) De afbakening toetst alleen **nieuwe** verbindingen; een validatie
      die bestaande overtredingen in een diagram aanwijst ontbreekt.
      (e) `afbakeningVoor`/`overbrugt` zijn nog niet tekenbaar in de
      profiel-editor (past in §30.4: twee vinkjes/keuzelijsten).
      (f) Andere profielen kunnen het primitief benutten: region van een
      samengestelde toestand, CMMN-stage, uitgeklapt BPMN-subproces.
      (g) BPMN: pool zonder `processRef`, geen verticale pools, en
      data-associaties worden niet begrensd.

## 32. Leesconsistentie op het formele leesmoment (2026-09-21)

**Prioriteit: hoog — raakt de kernbelofte van het register. Geparkeerd tot na de merge van
`chore/be-code-review` naar `main`.** Volledige beschrijving, afgevallen alternatieven, plan en
acceptatiecriteria: `test/2026-09-21-bevinding-002-full-read-niet-snapshot-consistent.md`.

Probleem: `/full` bestaat uit meerdere losse queries in `READ COMMITTED`. Commit een schrijver
daartussen, dan krijgt de lezer een toestand die nooit heeft bestaan (actieve hub met al afgevoerde
data, nieuwe hub ontbreekt). Gemeten: ~1% van de NP-full-reads in loadtest sc 33. De opgeslagen
data is correct; het antwoord niet.

Uitgangspunt: de afgeleide actuele toestand (`afvoer IS NULL`) blijft het goedkope leespad; een
actuele opvraging wordt **geen** tijdreis.

- [ ] **32.1 Eén momentopname per opvraging:** alle queries van één request in een read-only
      `REPEATABLE READ`-transactie (helper + `bun.IDB` doorgeven). Queries zelf ongewijzigd.
- [ ] **32.2 Stand benoemen:** hoogste zichtbare registratie-id binnen dezelfde momentopname lezen
      en teruggeven (`X-Register-Stand`), zodat het antwoord met `?t=N` reproduceerbaar is.
- [ ] **32.3 Zelfde patroon elders:** publicatieweergave, GraphQL-queries, lijst-`/full`.
- [ ] **32.4 Gerichte test** die de scheefheid afdwingt en borgt: volledig oud óf volledig nieuw.
- [ ] **32.5 Meten** met sc 32 en sc 33 op de dikke seed, vóór en na.
- [ ] **32.6 Apart beoordelen: tijdreizen dicht bij nu.** In klokmodus wordt het tijdstip bij de
      start gezet en de registratie pas zichtbaar bij de commit; een tijdreis naar "net geleden"
      kan later anders uitvallen. Marge, markering "voorlopig", of tijdstip vlak vóór de commit.
- [ ] **32.7 Hub-guard geeft 500** bij opvoer onder een niet-actieve hub; hoort 409 of 422
      (patroon: `handlers/db_conflict.go`).

## 33. Verplichte velden en verwijzingen afdwingen (2026-09-21)

**Geparkeerd tot na de merge van `chore/be-code-review` naar `main`.** Volledige beschrijving:
`test/2026-09-21-bevinding-003-verplichte-velden-en-verwijzingen-niet-afgedwongen.md`.

De API controleert niet op verplichte velden: een weggelaten verplicht veld wordt stilzwijgend de
nulwaarde (`0`, `""`, `false`) en zo opgeslagen. Voorbeeld: `adres.land` is verplicht, ontbreekt in
alle testdata en staat als `0` in de database, een verwijzing naar een land dat niet bestaat.
Verwijzingen (`ref:`) worden evenmin gecontroleerd.

- [ ] **33.1 Model nalopen op verplicht.** Besluit 2026-09-21: `adres.land` wordt **optioneel**, en
      "geen land" betekent Nederland (het model is een benadering; adressen zijn een wereld op
      zich). Welke andere velden zijn ten onrechte verplicht?
- [ ] **33.1b Seedvolgorde:** referentietabellen altijd eerst, dan de rest (`defaultSeeds`,
      load-seed, replay-recepten). Voorwaarde voor 33.4.
- [ ] **33.2 Aanwezigheid controleren op de ruwe JSON** (in de normalizer), op basis van
      `Verplicht` uit de MetaRegistry; melden als 422 problem+json met veldpad.
- [ ] **33.3 Correctie en merge patch:** het resultaat na samenvoegen controleren, niet de
      aangeleverde deelverzameling.
- [ ] **33.4 Verwijzingen controleren** (bestaat het doel, en is het actief), gebundeld per type.
- [ ] **33.5 Testdata mee:** seeds, replay-bestanden en scenario's aanvullen; nieuwe sc's voor
      422 bij ontbrekend veld en bij een dode verwijzing.
- [ ] **33.6 Overwegen:** `NOT NULL` als vangnet in de database, na een telling van bestaande
      nulwaarden.

## 34. Registratiefouten en oude dataresten (2026-09-27)

- **Correctie op een afgevoerde hub geeft een kale 500.** Voorbeeld: een `correctie` met
  `opvoer formulierdefinitie_meta { rel_id: 1 }` terwijl hub 1 al is afgevoerd. Weigeren is
  goed, maar het hoort een 409/422 te zijn met een melding ("hub rel_id 1 is afgevoerd"), in
  het NL API-foutformaat zoals bij validatiefouten.
- **Resten van een fout uit juli (lokale database).** FD 3 ("Initiatief test 01") en FD 18
  ("RAW-v2"), en ook FD 19 (al afgevoerd), hebben een afgevoerde Meta-hub 1 met een nieuwe
  dataversie van hetzelfde moment die nooit is afgesloten, plus een lege, actieve Meta-hub 2.
  Ze komen uit de update-in-place-tests van de visuele formuliereditor (Claude-chat
  2026-07-15). De huidige backend doet het goed: een registratie met `rel_id` op een
  enkelvoudig GE voert hub én data af en zet de nieuwe versie in een nieuwe hub (getest
  27-09). De frontend liet deze resten tot 27-09 toch zien, omdat hij terugviel op
  afgevoerde data (opgelost: `shared/actueleData.js`). Opruimen = de entiteiten afvoeren.
  FD 15 is een ander geval: een actieve entiteit waarvan de meta netjes is afgevoerd,
  dus zonder actuele meta.
- ✅ **Opgelost 27-09** (`uniek=entiteit` op de code-velden, 422 `uniek`). Was: **`code` op definities is niet uniek afgedwongen** (sinds 27-09, `FORMULIERDEFINITIES.md` §1.1).
  Bij een dubbele code wint de laatst opgevoerde. Een uniekheidscontrole in de registratie
  (per soort definitie, alleen actuele meta) zou een dubbele code bij opslaan weigeren.

## 35. Uitleg bij een vraag: het (i)-rondje (2026-09-28)

**Vraag (Mark, 28-09):** een info-rondje bij elke vraag in een formulier. Liefst een losse,
vertaalbare lijst met uitleg die je aan een veld koppelt (een adres staat op veel formulieren).
Ook een vorm kan uitleg hebben (de kleurkiezer), naast de inhoud ("de kleur van de bekleding").

- ✅ **Gebouwd 28-09** (`feat/uitleg`). Zie `FORMULIERDEFINITIES.md` §2.5.
  - Entiteit `Uitleg` in het configuratiedomein, via de V3 en de codegen (additief). Code + taal
    is het adres, per taal een tekst, en de `code` is uniek.
  - `uitleg` en `uitlegTekst` op veld, groep en lijst, en de bediening uit het vormenregister
    (uit te zetten met `vormUitleg: false`).
  - Een toegankelijk (i)-rondje (disclosure, geen tooltip), en velden in de formuliereditor.
  - Een enum `soort` met de waarden `inhoud` en `vorm` (idee van Mark, 28-09). Ook de bediening
    van een vorm staat nu in de lijst (`vorm-<naam>`), vertaalbaar; het register is de terugval.
  - Replay met zes inhoud-uitleggen, dertien vorm-uitleggen en het formulier `voorbeeld-uitleg`.
  - Opgelost: een klik op (i) markeerde het veld als aangeraakt, waardoor *verplicht* verscheen
    (`data-uitleg`).
  - Getest: unittests, Playwright (muis, Tab, Enter, Escape) en de uniekheid (422).
- **Open:**
  - **Uitleg koppelen aan een attribuut in het model** (`Adres.postcode` → standaard op elk
    formulier). Dat raakt het profiel, dus pas na een besluit. De modelbeschrijving blijft dan de
    technische onderlaag, en de uitleg de vertaling ervan.
  - **Taal kiezen:** nu volgt de uitleg `<html lang>`. Een `?taal=` of een taalkeuze op het
    formulier ontbreekt nog, net als vertaalde labels.
  - **Uitleg in de publicatie** (bij een kop in een WeergaveDefinitie) en in de Studio.
  - **Een eigen LijstDefinitie voor Uitleg** (code, titel, talen). ✅ Een tekst wijzigen in één
    stap kan sinds 28-09 met `scripts/maak_uitleg_correctie.py` (een replay met afvoer + opvoer).
    In de inhoud-editor gaat het nog in twee stappen.
  - **Codegen neemt veldbeschrijvingen niet mee.** `description` op een veld in de V3 komt niet in
    de Go-code, en dus ook niet terug in een export. Gezien bij Uitleg en LijstDefinitie.
    Mogelijke oplossing: een `schema_desc`-tag per veld, zoals bij de id-velden.

## 36. Render-API voor modeldiagrammen — opdracht van Imprint (2026-09-29)

**04-11: `taal=studio` tekent met de ene tekenaar** (plan Eén tekenaar, stap 5): `diagramsvg/studio.js`
roept `diagramcore/tekenaar` aan in plaats van de schets; tekenaar en descriptors komen uit één
bundel, zodat ze hetzelfde ShapeType-register delen. Zie `docs/RENDER_API.md`.

**Vraag (Imprint, 25-09, aangevuld 29-09):** een HTTP-API die een modeldiagram als SVG
teruggeeft, zodat Imprint niet zelf tekent (`v3-diagram.tsx` vervalt). Contract, eisen en
tekenkeuzes: `docs/RENDER_API.md`.

- ✅ **Stap a+b gebouwd 29/30-09** (`feat/render-api-svg`).
  - Pure SVG-tekenaar `web/vite/src/diagramsvg`, zonder DOM. Hij hergebruikt de mapping en
    autoLayout van de UML-editor en is byte-gelijk, ook over platforms.
  - Node-sidecar `render-svc` (besluit Mark 29-09) met `Dockerfile.render` en een service in
    `docker-compose.yml`.
  - Go-route `POST /api/render/svg`: ETag/304, problem+json en 502 als de sidecar weg is.
  - Kleine fix in `v3ModelNaarEditor`: `goType` `integer`, `number` en `boolean` (JSON-Schema-namen
    uit Imprints `/api/meta?format=v3`) werden `string`.
  - Getest: 19 unittests plus golden (MusicBrain-model), 3 sidecar-tests, 3 Go-handlertests en de
    PEP-test.
- ✅ **Stap c gebouwd 30-09:** `GET /api/models/{naam}/diagram.svg` en `…/views.json` met
  `versie` en `asOf`, uit `schema_versies`. Besluit Mark: adres = naam + versie + tijdstip.
  Getest met mock-opslag én tegen de lokale DB (np-loc + register 1.5).
- ✅ **End-to-end geaccepteerd door Imprint (30-09)** tegen de lokale keten (API :8083 + sidecar):
  - views.json en diagram.svg werken, met diagram, domein, versie, asOf en LR.
  - De 400- en 404-meldingen verschijnen goed in de widget.
  - De SVG's, ook Overzicht van 110 kB, komen byte-gelijk door Imprints sanitizer.
- ✅ **Gemerged naar `main` 30-09** (`cf017099`). **05-10:** *Render-svc v06* zit in de F5-compound
  *Start frontend and debug API v06* (root-`launch.json`), zodat de sidecar niet meer wegvalt;
  README en VPS_DEPLOYMENT §11 noemen de render-API en `RENDER_SVC_URL`.
- ✅ **Stap 6 van *Eén tekenaar* gebouwd 05-11 (BACKEND, `feat/render-get-toegang`):** een diagram
  uit een Studio-project als SVG, met toegang. Privacy-besluit Mark 05-11: ingelogd met leesrecht
  op het project (ook met een persoonlijk API-token), én met een token of link zoals de gedeelde
  plaatjes. `GET /api/studio/projecten/{id}/diagram.svg` en `…/views.json`; een link van soort
  `svg` (`POST …/beelden`) op `GET /api/beeld/<token>.svg`. De server tekent de snapshot; de
  database knipt het profiel uit de blob; de openbare link geeft geen detail van de sidecar door.
  Beproefd tegen de echte keten met de 35 diagrammen van het architectuurproject. Wordt api 0.19.0.
  Zie RENDER_API §Projectdiagram. **Open:** een knop in de Studio voor de SVG-link (OMNIUM-UI);
  operaties ná de snapshot meetekenen (nu loopt de tekening tot 200 operaties achter); `HEAD`.
- **Open:**
  - **API-sleutel** voor niet-publieke modellen (`Authorization: Bearer`, opdracht §5).
  - **VPS-uitrol:** config klaar (05-10: `render-svc` + `RENDER_SVC_URL` in `docker-compose.vps.yml`).
    Wacht op Marks akkoord: render-image én een nieuwe API-image (routes zitten pas ná `api/v0.8.0`),
    stappen in VPS_DEPLOYMENT §11. De pf-instantie heeft de sidecar nog niet.
    **05-10:** de VPS-API is nog van 16-09 (`b1fe996`), dus de uitrol is een release van ~224
    commits (model + `dbsetup`). Besluit Mark: uitrol later, als release met backup vooraf.
  - **Studio-export overzetten op `diagramsvg`**, zodat Studio en Imprint één tekenaar delen.
    **04-11:** omgedraaid tot een plan voor één tekenaar — ShapeType (gegevens) en ShapeRenderer
    (VormBoom) in het M2, inhoud door de motor, dezelfde view op canvas, in documenten en in
    render-svc; `diagramsvg` (V3) gaat er als laatste onder; de schets blijft als lichte stand.
    Besluit Mark 04-11, zie `docs/plans/2026-11-04 Eén tekenaar — vormen als sjablonen in het M2
    (plan).md`. Stap 0 (M3-MOF, 2544907d) en stap 1 (RENDER-API, 7ff76176) zijn gemerged.
  - **Andere talen/profielen:** 🟡 **04-11 opstap gebouwd** (`feat/render-taal-studio`):
    `POST /api/render/svg` met `taal=studio` tekent elk ingebouwd profiel met de schets (zeven
    vormfamilies; zie RENDER_API). **Vormtrouw komt later**, via vormen als SVG-sjablonen in het M2
    (plan OMNIUM-UI). Open: de CORS-lijst (`routes/addroutes.go`) staat vast, dus een los scherm op
    een ander adres kan de route nog niet vanuit de browser aanroepen; eigen profielen uit de ontwerper.
  - **Lijnen die door kaarten lopen** (rechte lijnen). Eventueel orthogonaal routeren. Opgepakt
    als **LIJN-1** (hoge prioriteit, bovenaan).

## 37. GraphQL-schema-profiel (M2) op de diagram-motor (2026-10-02)

**Aanleiding:** de GBO-discussie over GraphQL en FTV (analyse 30-09). Ontwerp, besluiten en wat er
gebouwd is: `docs/plans/2026-10-01 GraphQL-schema-profiel (M2) op de diagram-motor (voorstel).md`.

- ✅ **Stap 1 + SDL gebouwd 02-10** (`feat/graphql-profiel`): descriptor, type-expressies, eigen
  SDL-parser en -serializer, adapter met afgeleide veldlijnen, schema-validatie, activiteit "GraphQL"
  (preview via Modelleren). 24 unit-tests; GBO-schema byte-gelijk heen en terug.
- Besluiten Mark 02-10: naamgeving `kort` (uniek binnen een domein); argumenten en filters leven
  in het GraphQL-model, als aanvulling op het logisch model.
- Open:
  - **Introspectie-import** (het draaiende `dynql`-schema tekenen) en `extend …`.
  - **Projectie canoniek → GraphQL** met de padtabel als kruisverbanden (stap 3), en waar de
    aanvullingen (argumenten, filters) bij herprojectie blijven.
  - **Drift-check** introspectie versus projectie, digest op het schema-element (stap 4).
  - **Toegangsregel → veldsleutels** via koppelingen, bundel-compiler leest die (stap 5).
  - **Herafleiden van veldlijnen bij elke veldwijziging** in de editor, en een meldingenpaneel
    voor `valideerSchema`.

## 38. Gebruikersbeheer als bitemporeel model (2026-10-06)

**Aanleiding:** er is geen gebruikersbeheer-UI; accounts gaan met de hand in de tabel `gebruiker`
(`AUTH_DEVELOPER_GUIDE.md` §11). Voorstel, model en open besluiten:
`docs/plans/gebruikersbeheer/2026-10-06 Gebruikersbeheer als bitemporeel model (voorstel).md`.

- Aanpak: dogfooding. `Gebruiker` als V3-model (domein `beheer`: GebruikerIdentiteit,
  GebruikerStatus, GebruikerRoltoewijzing), backend uit codegen. De wachtwoord-hash en laatste
  login blijven in de plumbing-tabel `gebruiker_inlog`.
- ✅ **06-10:** model als V3-JSON (`docs/plans/gebruikersbeheer/gebruiker — v3-model.json`),
  codegen-proefrun geslaagd.
- Besluiten Mark 06-10: bestaande tabel `gebruiker` migreren naar `gebruiker_inlog` + hub
  (typenaam blijft `Gebruiker`); login en middleware lezen status en rol "nu" uit het register
  **per request** (blokkade en verlopen rol werken direct); admin-only rechten zijn een
  autorisatiespoor, geen codegen.
- ✅ **06-10 backend:** codegen domein `beheer`, migratie van de oude tabel bij de opstart,
  login/seed/wachtwoorden in package `gebruikers`, rol en status per verzoek (cache 30 s),
  admin-eis voor `beheer` in de routes én de registratie-engine, `beheer` niet in GraphQL.
  Gebruik: `AUTH_DEVELOPER_GUIDE.md` §11.
- Open:
  - ✅ **06-10 Studio-activiteit *Gebruikers*** (`gebruikersActivity.jsx`).
  - **PATCH /full laat `aanvang`/`einde` van een nieuw meervoudig item vallen** (algemeen; het
    scherm gebruikt daarom `/registratie/`). Uitzoeken in `wijziging_builder.go`.
  - **Zelfbescherming in de API**: een admin kan zichzelf via de API nog blokkeren of de
    admin-rol afnemen (het scherm verhindert het); herstel kan dan alleen met SQL.
  - **Actor op de registratie** (wie registreerde wat); nu alleen bron `gebruikersbeheer` voor
    seed en migratie.
  - Rollen per domein laten meetellen (autorisatiespoor, FTV/PIP).
  - ✅ Uitnodiging per e-mail (studio 0.19.0 / api 0.14.0, `gebruikers/uitnodiging.go`);
    wachtwoordherstel per e-mail nog niet.
  - **Mail-vlag belooft te veel** (bevinding FUNDAMENT 03-11, voor BACKEND): het overzicht
    `GET /api/gebruikers/uitnodigingen` geeft `"mail": true` zodra alleen `SMTP_HOST` is gezet
    (`uitnodiging.go`, `cfg.SMTP.Host != ""`); de Studio zegt dan "wordt gemaild" terwijl
    `SMTP_USER`/`SMTP_PASS`/`SMTP_FROM` ontbreken. Versturen faalt dan netjes (mailfout, link
    blijft zichtbaar), dus niet kapot. Voorstel: pas `true` bij host + afzender + inlog, of de
    uitkomst van `POST /notificaties/testmail` meewegen. FUNDAMENT omzeilt het met alle
    SMTP-waarden in één Secret.

## 39. Rondreis V3 ↔ canoniek profiel verliest verplicht/uniek/type van velden (2026-10-30)

Gevonden bij de exportstap Inrichtingsartefacten (TRANSFORMATIES §11.10). De
omzetting in `store/adapters.js` (`convertV3Veld` heen, `veldNaarV3` terug) kent
alleen de oude schrijfwijze, waarin verplicht = `goType` zonder `*`. De nieuwere
veldsleutels gaan bij importeren in de Studio en weer exporteren verloren:

| Sleutel | Wat er misgaat |
|---|---|
| `verplicht: true` | weg; daarmee verdwijnen `required` en de `anyOf`-vorm in het objecttype |
| `uniek` | weg; daardoor vindt de V3-lezer geen code voor referentielijsten (`V3-LEZER … geen uniek veld`) |
| `type` | wordt `goType` |

- Gevolg: een model dat in een Studio-project getekend is, geeft nog niet
  dezelfde inrichtingsartefacten als het V3-bestand. Van GPK verschillen het
  objecttype en het dossierschema.
- Oplossing (voorstel):
  - de expliciete sleutels heen en terug bewaren, inclusief door het canonieke
    core-model;
  - een rondreistest op `omnium-model-cg-test-v3.json`;
  - de e2e-fixme in `37-studio-inrichtingsartefacten` aanzetten.
- Let op: `verplicht: true` niet blind bij álle velden schrijven, want dat
  verandert de V3 van oude modellen (codegen).
- **Opgelost (30-10, M3-MOF, branch `feat/v31-veldsleutels`):**
  - heen (`convertV3Veld`): een expliciete `verplicht`/`type`/`format` wint van
    goType en datatype; `uniek` gaat mee. Het store-veld onthoudt in
    `v31Sleutels` welke V3.1-sleutels de bron had;
  - terug (`veldNaarV3`): `goType` altijd, zoals voorheen (de Go-codegen leest
    type/format/verplicht alleen als goType ontbreekt); daarnaast precies de
    V3.1-sleutels die de bron had, en `uniek` als hij gevuld is. Oude modellen
    blijven zo zonder V3.1-sleutels; een nieuw Studio-veld krijgt ze wel;
  - het canonieke core-model hield ze al (`veldTerug` begint bij het
    bronveld); `uniek` is nu ook een eigenschap van het attribuut (keuze
    entiteit/domein/register), te zien en te zetten in de inspector;
  - test: `terugreis.test.js`, alle 117 velden van het cg-test-model gelijk op
    verplicht/uniek/type/format, het demo-model krijgt er niets bij.
  - Afgerond (30-10, OMNIUM-UI): de e2e-test "zelfde payloads als uit het
    bestand" in `37-studio-inrichtingsartefacten` draait (geen fixme meer), en
    de waarschuwing `INR-MODEL-UIT-MAP` is weg.

## 40. V3 direct in de projectboom: delta-import, UUID's en de rest van de rondgang (2026-10-31)

Wens van Mark (via TRANSFORMATIES, 31-10): het cg-test-model in de Studio modelleren en een
V3-bestand of een model van de API **direct in de projectboom** importeren, met behoud van de
diagrammen, en alleen wat gewijzigd is (zoals de EA-merge op GUID). Gebouwd op
`feat/v3-delta-import` (OMNIUM-UI).

**1. Rondgang V3 → Studio → V3 (vervolg op §39).** Op `omnium-model-cg-test-v3.json` bleef
na de rondgang verlies over. Dat is nu dicht (test in `terugreis.test.js`):

| Was | Nu |
|---|---|
| `doelKardinaliteit` (3 relaties) en `bronKardinaliteit`/`directioneel` vielen weg | gaan heen in de relatie-data en terug in `buildV3Relatie`, alleen als ze van de standaard afwijken |
| enum-`constNaam` werd steeds opnieuw afgeleid (`InrichtingLaag12Gegevensbronnen`) — raakt de Go-constanten | de constNaam van de bron blijft; alleen een nieuwe waarde krijgt een afgeleide naam |
| `model_naam`/`model_beschrijving` (envelop) weg | blijven in de envelop |
| `domein` op GE's/relaties weg als gelijk aan de entiteit | blijft als de bron hem expliciet had |
| `goType` erbij bij V3.1-velden met `type` of `enum` | alleen als de bron goType had |

Over blijft (onschuldig): lege lijsten, een expliciete `isMaterieel: false`, `naam` ook in het
model, en layout (posities, handles, diagrammen). Referentielijst-**instanties** zijn geen
modelinhoud: in V3 staat alleen welke lijst er is (systeemnaam, naam); de waarden zijn eerste
vulling (replay/e-dienst), niet het model (Mark, 31-10).

**2. Delta-import.** Modelleren → Bestand → *Importeer V3 in project (alleen wijzigingen)…*
(bestand of API: actief model of een versie). Zelfde vorm als de EA-import: vergelijken →
review (nieuw/gewijzigd aan, verdwenen uit) → toepassen met behoud van ids, dus diagrammen,
plaatsingen in mappen, kruisverbanden en verwijzingen blijven staan.
- Code: `diagramprofielen/canoniek-uml/v3DeltaImport.js` (puur), `studio/activities/v3ImportProject.js` (UI).
- `vergelijkMetStore`/`pasPlanToe` (EA) zijn generiek gemaakt: sleutelfunctie, terugval op id,
  verdwenen-kandidaten, verbindingen die op hun uiteinden matchen, Studio-eigen data behouden.
- Vergelijken in V3-ruimte: de store gaat eerst door dezelfde rondgang, zodat een in de Studio
  bewerkt element niet als gewijzigd telt om een oude heenreis-kopie.
- Diagrammen alleen als de V3 ze meebrengt (het afgeleide Overzicht alleen bij een lege
  store). "Verdwenen" alleen voor V3-soorten in de domeinen van de import, standaard uit.
- Dubbele naampaden worden gemeld: artefacten verwijzen op naampad (Mark, 31-10).

**3. UUID's.** `uuid` op entiteit, gegevenselement, relatie, veld, enumeratie, gegevenstype en
referentielijstinstantie (niet `id`: dat is op GE/relatie al een edge-id).
- Identiteit binnen de tool (zandbakken, experimenten, voorstellen naast elkaar; delta, merge);
  besluit Mark 31-10. Artefacten verwijzen **niet** naar de uuid, maar op naampad.
- Bedacht bij een V3-export uit de Studio (`uuids.js`, `vulUuids`), nooit bij een import;
  daarna stabiel. **Sinds projectformaat 4 (15-11)** vult de Studio ze zelf aan, na het openen en na
  elke eigen wijziging, afgeleid (uuid v5; `studio/uuidAanvulling.js`); voor bestaande projecten op
  een server: `scripts/projecten-uuids-aanvullen.mjs`. De delta matcht eerst op uuid (een hernoeming wordt "gewijzigd · naam"),
  dan op het uit de namen afgeleide id.
- ✅ **BACKEND (31-10):** `UUID string json:"uuid,omitempty"` op V3Entiteit, V3Gegevenselement,
  V3Relatie, V3Veld, V3Enum, V3Datatype en V3ReferentielijstInstantie (`model/v3_format.go`); de
  her-marshal in `POST /api/schema/model` → `schema_versies` → `GET /api/schema/model[/:id]` laat
  hem nu door (test `model/v3_uuid_test.go`). Op wens van Mark (31-10: "dan is duidelijk uit precies
  welk model het komt") neemt codegen hem ook over in de code: `TypeMeta.UUID` (entiteit, GE-hub,
  relatie-hub), `EnumUUIDs`, `DatatypeRegistry[].UUID`, `ReferentielijstInstantieInfo.UUID` en een
  tag `uuid:"…"` op `_Data`-velden; de V3-exporter geeft ze terug, zodat ook
  `GET /api/schema/model/code` uuid's heeft zodra het model met uuid's is gebouwd. De engine
  gebruikt de uuid nergens (tests `cmd/codegen/gen_uuid_test.go`, `model/v3_exporter_uuid_test.go`).
  Het platte schema (`/api/viz/schema`, `/api/schema/model/code`) geeft `uuid` door op type en
  veld (`vizSchemaTypeDTO`/`vizSchemaFieldDTO`; vraag OMNIUM-UI 31-10 voor de ModelPicker-fallback
  zonder projectmodel; test `handlers/viz_schema_uuid_test.go`).
- **Open:** versies van elementen (en mogelijk mappen/diagrammen) — Mark beslist.

**4. Binding via de uuid en altijd-actieve naamtoets (31-10, OMNIUM-UI, `feat/naam-uuid-binding`).**
Regels van Mark (31-10): binnen het model loopt een link via de uuid (DMN-kolom → modelveld,
berichtveld, probeersel → echt model), en hernoem je het origineel dan gaat de link mee; bij een
export (Operaton, documentatie, register) zijn naam en pad van dát moment de identificatie; namen
en paden zijn uniek per domein en die toets is **altijd** actief; een harde kopie krijgt nieuwe
uuid's met dezelfde namen (versies, probeersels en kopieën: nog open).
- **Naamtoets** (`canoniek-uml/uniekeNamen.js`, `hooks.valideer`, niveau "fout"): entiteit,
  enumeratie, gegevenstype, referentielijstinstantie en relatie uniek per domein (één naamruimte),
  gegevenselement uniek onder zijn entiteit, velden uniek per element. Melding bovenaan de
  inspector én een ⚠ op het canvas (motor: `DiagramCanvas` geeft fouten van de valideer-hook aan
  de node; alleen niveau "fout" krijgt de badge, waarschuwingen blijven inspector-only).
- **FieldRef.uuid** (`modelpicker/modelTree.js maakFieldRef`) naast het naampad;
  `fieldRefsOpUuid`/`verversFieldRef` zetten het naampad bij vanuit de uuid.
- **Picker leest het projectmodel** (`modelpicker/pickerTypesUitV3.js`): zelfde vorm als
  `types` van `/api/schema/model/code` (pariteit gecontroleerd: 228 van 228 veldpaden van het
  cg-test-model gelijk aan het register op Fundament); DMN-, bericht- en BPMN-activiteit krijgen
  `injectedTypes` via `useProjectTypes()` en vallen zonder projectmodel terug op de API.
- **Binding** (`studio/fieldRefBinding.js`, gestart in StudioShell): na laden en na elke wijziging
  in het canonieke model worden alle FieldRefs met uuid in de andere profielstores bijgewerkt
  (buiten de undo-historie), en in de lokale state van bericht en de oude DMN-tabel.
- **Open:** een indicator "primair canoniek model" per project (Mark: mogelijk nodig zodra er
  meer canonieke modellen in één project staan; nu = de hele canoniek-uml-store).
- Picker zonder projectmodel (API-fallback): het platte schema draagt `uuid` sinds 1a45fe8a
  (zie hierboven), maar pas na een build met een V3 mét uuid's; een FieldRef zonder uuid blijft
  gewoon werken op het naampad.
- **TRANSFORMATIES:** `dmnArtefact.js` zoekt op de uuid en schrijft het naampad van het
  exportmoment; traceregels krijgen de uuid als extra veld.

**Gevonden (31-10), opgelost door TRANSFORMATIES:** sinds a8e0a74e heeft de GPK-e-dienst een
DMN-artefact (`aanvraag-ontvankelijk`). De exportstap kan het DMN-model al kiezen (optie "BPMN- en
DMN-modellen" neemt meerdere bestanden), maar e2e 37 gaf alleen het BPMN-bestand mee ("9 van 10
artefacten gemaakt, 1 mislukt"). De test geeft nu ook `gpk-beslissingen.dmn-model.json` mee.

## 41. Simulatie van BPMN en DMN met cm-objecten (2026-11-13)

Ontwerp en stand: `docs/plans/2026-11-12 Simulatie van BPMN en DMN met cm-objecten (ontwerp).md` (§8 vragen, §10
stand, §11 vervolg). Fase 1 (de kern zonder scherm, `web/vite/src/simulatie/`) en fase 2 (de activiteit
Simulatie, STUDIO.md) zijn gebouwd op de branch
`claude/simulatie-bpmn-dmn-cm`; de vijf GPK-scenario's van FUNDAMENT slagen als test. Daarbij: CEL is de
expressietaal in het BPMN- en DMN-model, JUEL en FEEL zijn uitvoer (`transformatie/celOmzetting.js`,
TRANSFORMATIES §11.12).

Open:

- Het scherm: een startformulier naar het cm-type (nu JSON), de vulwijze met knoppen, twee open gaten tegelijk,
  en op het BPMN-canvas een verwijzing naar de lopende run.
- Objecten van een run als objectdiagram in plaats van JSON (ontwerp §11.2; hangt aan vraag 14, de cm-vorm).
- GPK in vier processen (ontwerp §11.6, besloten en in de simulatie gebouwd 13-11): de BPMN-export van
  signaalnaam (`signalRef`), filter en kandidaatgroep (`candidateGroups`), en een signaal of een
  zaken-notificatie als trigger in GZAC (regelset bpmn → GZAC; TRANSFORMATIES via FUNSIM). Een router-proces als
  tweede luisteraar in het voorbeeld. De nieuwe velden brachten het profiel bpmnMotor05 naar versie 1.1.0
  (minor, alleen uitbreiding; `render-svc/profielVersies.vast.json` bijgewerkt).
- "Naar CEL" (JUEL-condities omzetten) zit nu in Simulatie; een vaste plek bij de BPMN-eigenschappen of de
  modelcontrole ligt meer voor de hand (Mark 14-11: "zit een beetje verstopt, goed voor nu").
- Een run als sequence diagram, en daarna een sequence diagram naspelen en vergelijken (ontwerp §11.3).
- De vragen 1, 3 tot 6 en 8 tot 14 uit het ontwerp; vraag 12 (Beslissing en beschikking als cm-objecten) na het
  binnenhalen van main.
- Het Studio-project Inrichten op omnium.fundament omzetten naar CEL (afspraak met FUNDAMENT).
- `zetVariabelen` en de berichtnaam naar CEL, met de aanroep van de GZAC-bean in de regelset (`bpmnGzacRegels.js`).
- FEEL → CEL bij de DMN-import. (JUEL → CEL bij de BPMN-import en de knop Naar CEL: gedaan 13-11.)
- Fase 3: ketens met een andere partij (kopie, Berichttype en Procescontract), de semi-permanente store.

## 42. Referentielijst-instanties: richting van de items-relatie, binding en domein (2026-11-07)

Bij het indelen in domeinen bleek `register` aan `np-loc` te hangen via `AdellijkeTitelsTitel`
(CODEGEN §12). Oorzaak: de items-relatie is een kind van `Referentielijst` (sleutel
`referentielijst_id + rel_id`) en krijgt diens domein, zodat de pijl omlaag wijst;
`VoegOnderliggendGEToe` compenseert dat maar vuurt niet (de codegen leest `V3Relatie.Domein` niet).
Daarnaast bestaat de referentielijst-instantie alleen op M1: geen systeemnaam op de tabel, geen
seed, geen afgedwongen binding (D5/R4). **Besluit Mark 07-11:** richting omdraaien (item → lijst,
REL in het domein van het item), instantie echt maken (seed via de registratieflow, systeemnaam ↔
id, 422 bij verkeerde `referentielijst_id`, `domein` in V3), meerdere lijsten per item-type als
meerdere RELs. Plan met zeven stappen:
`plans/2026-11-07 Referentielijst-instanties — richting, binding en domein (plan).md`. Na de demo
van 09-11, vóór de rebuild uit het Studio-project (stap 1 raakt de Studio).

## 43. Kolomnaam van datumvelden wijkt af van andere velden (2026-11-18)

De codegen geeft een veld van type `Date` een expliciete bun-tag met de veldnaam zoals hij in JSON
staat (`cmd/codegen/conventions.go`, `bun:"<naam>,type:date"`). Andere velden hebben geen tag en
krijgen van bun de snake_case-naam. Een veld `uitgebrachtOp` heet als datum dus `"uitgebrachtOp"`
(met hoofdletter, altijd tussen aanhalingstekens in SQL) en als tekst of tijdstip
`uitgebracht_op`. Gevonden op cg-test door FUNDAMENT: toen zulke velden van tekst naar datum
gingen, kwam er een tweede kolom naast de oude te staan.

Het werkt wel: de API leest en schrijft de datumkolom. De gevolgen zijn een inconsistente
naamgeving en een vervallen tekstkolom na een typewijziging.

**Besluit Mark 18-11: nu laten staan.** Rechtzetten betekent in elk bestaand register kolommen
hernoemen (alle datumvelden met een naam van meer dan één woord), in één stap met de codegen.
Open: of en wanneer; een nieuw register zou het zonder migratie goed kunnen krijgen. Zie ook
`docs/KOLOMTYPEN.md`.

## 44. Tijdlijn van Common Ground op commonground.nl (2026-11-30)

**Vraag (Mark, 30-11):** de tijdlijn "van idee tot gezamenlijke basis" (een HTML-ontwerp met een
zijbalk die meeloopt met het scrollen) als iframe vanaf pf op een Pleio-pagina. De data staat in pf,
niet in Pleio of Imprint: één bron, dezelfde route als het portfolio (QueryDefinitie → weergave →
embed), en de bitemporele historie laat zien hoe de tijdlijn er op een eerdere datum uitzag. De
beheerders hebben toch al een pf-account voor het portfolio.

- ✅ **Stap 1, het model (30-11)**, op `feat/cg-mijlpaal`. De entiteit `Mijlpaal` in het CG-domein,
  niet materieel. Gegevenselementen:
  - `Mijlpaalinhoud`: titel en tekst;
  - `Mijlpaalmoment`: `mijlpaaldatum` als `DatumIncompleet` (dus 2017 of 2027-06), een label
    (bv. "Tot en met 2028"), een `raillabel` voor de zijbalk, en de status (enum `Mijlpaalstatus`:
    gerealiseerd, gepland, verwacht);
  - `Mijlpaalplaats`: tijdlijn (code, dus meer tijdlijnen mogelijk), volgorde en openbaar.

  Zie CODEGEN §7.5 punt 10.
- ✅ **Stap 2, formulier en eerste invoer (30-11).**
  `replay files/registraties-replay-init-mijlpalen-tijdlijn-common-ground-2026-11-30.json`:
  - **FormulierDefinitie** `mijlpaal-common-ground`, standaard voor Mijlpaal:
    - groepen *Op de tijdlijn*, *Wanneer* en *Publicatie*;
    - de datum met de vorm onvolledige datum (uit het datatype), de status als knoppenvlak,
      volgorde als plus-min en openbaar als schakelaar;
    - de tijdlijn als vaste waarde `common-ground`;
    - (i)-uitleg bij datum, status, labels, volgorde en openbaar.
  - **De negen mijlpalen** uit het ontwerp, met volgorde 10..90 (zo kun je tussenvoegen), **niet
    openbaar**. Na het nalezen zet je *Openbaar* per mijlpaal aan. De ledenvergadering van
    11-12-2026 staat als *gepland*; zet hem na afloop op *gerealiseerd*.
  - **Lokaal getest:** de replay gaf 201, en het formulier werkt in de nieuw- en de bewerkmodus
    (via *Bewerken via*).
  - **Op pf:** de replay pas afspelen na de deploy van het model.
- ✅ **Stap 3, publieke QueryDefinitie (30-11).**
  `replay files/registraties-replay-init-querydefinitie-publieke-mijlpalen-2026-11-30.json`:
  - `publieke-mijlpalen` (publiek, `$tijdlijn` standaard `common-ground`);
  - filter op `Mijlpaalplaats.openbaar = true` en de tijdlijn;
  - `sorteer` op volgorde en dan op mijlpaaldatum (api 0.29.0+).

  Lokaal getest:
  - nu nog niets openbaar: een lege lijst;
  - dezelfde query met `eq: false`: alle negen, in de goede volgorde;
  - een andere tijdlijn: niets.
- **Let op, de leespoort staat open op pf** (gezien 30-11). `openbaar` beschermt alleen de embed.
  Een anonieme losse GraphQL-query of `GET /full/mijlpalen` leest ook de niet-openbare
  mijlpalen. Dat geldt al voor het portfolio: niet-geaccepteerde aanmeldingen (bv. initiatief 144)
  zijn anoniem leesbaar. `LEESTOEGANG=documenten` sluit dat, maar breekt de anonieme zoeklijsten
  van het aanmeldformulier (organisatie, gemeente, domein, API-standaard). Eerst daar publieke
  QueryDefinities of een open uitzondering voor referentielijsten maken, dan de poort dicht.
  Besluit van Mark.
- ✅ **Stap 4, de weergave (30-11).** `"weergave": "tijdlijn"` in de tabelconfig: de lijstpagina
  toont dan `TijdlijnWeergave`, een port van het HTML-ontwerp. Zie PUBLICATIE_TEMPLATES.md.
  - **WeergaveDefinitie** `tijdlijn-common-ground` (standaard voor Mijlpaal): replay
    `registraties-replay-init-weergavedefinitie-tijdlijn-common-ground-2026-11-30.json`.
  - **Getest met Playwright, desktop en telefoon:** negen momenten, de zijbalk, de stippellijn
    voor de toekomst, en een klik in de zijbalk die naar het moment scrolt. Omdat alles nog niet
    openbaar was, kwamen de gegevens uit dezelfde query met `eq: false`; de data is niet gewijzigd.
  - **Nog open:** testen in Pleio. Wat mag de iframe aan hoogte, en hoe scrolt het op een
    telefoon? Een iframe die zo hoog is als de tijdlijn (met een hoogtebericht naar Pleio) kan
    alleen als Pleio dat toestaat; anders een vaste hoogte, met scrollen binnen de iframe.
- **Uitrol op pf**, in volgorde:
  1. de branch naar main, en deployen (nieuwe tabellen, frontend);
  2. de replays van stap 2, 3 en 4;
  3. de teksten laten nalezen, en *Openbaar* per mijlpaal aanzetten;
  4. de iframe op een testpagina in Pleio zetten.
- **Simpel voor een collega (01-12):** de lijst `mijlpalen-common-ground` legt het formulier vast
  (studio 0.51.0, replay op pf), en `inhoud.html?kaal=1#/t/mijlpalen` laat het zijmenu weg.
  Rechten alleen op Mijlpaal kan nog niet: zie AUTH6 (FTV op gegevenstype).
## 45. Modelpaden: één notatie, en wat de Studio nog niet kent (2026-11-07)

Plan: `docs/plans/2026-11-07 Toegangsspraak rechtstreeks uitvoeren — verzoekzijde, residu naar SQL en
loont compileren (plan).md`; notatie: `docs/MODELPADEN.md`; Go: `modelpad/` met conformiteitstoets.

- [ ] **Studio-veldenlijst: materiële tijd van GE's en relaties.** Een materiële hub heeft
  `_Aanvang`/`_Einde` als eigen onderliggende; GraphQL en OAS tonen `burgerschappen[].aanvang.datum`,
  de Go-index kent `NatuurlijkPersoon.burgerschappen.aanvang.datum`, maar `modelTree.js` daalt niet in
  hub-kinderen af. Gevolg: Toegangsspraak kan niet naar de aanvang van een burgerschap verwijzen.
  Te doen: in `bouwKinderen` de kinderen van een GE/relatie met `ge_subtype` aanvang/einde als groep
  `rol.aanvang`/`rol.einde` meenemen; fixture `testdata/toegang/np-loc-velden.json` opnieuw maken; de
  uitzondering `materieleTijdVanHub` in `modelpad_test.go` dan weghalen.
- [x] **Stap A — GraphQL-afbeelder** (`toegang/afbeelder/`, 07-11). Nog: A' OAS/REST-route → paden.
- [x] **Stap B — subschema-cache** (`toegang/subschema.go`, 07-11): definitief/voorwaardelijk per
  profiel, 17 ns per gecachte beslissing; de PEP van fase 1b gebruikt hem al.
- [x] **Stap E — PEP vóór de database (GraphQL)** (`pep/graphql.go`, `toegang/afbeelder/snoei.go`,
  `dynql/handler.go`, 07-11): document één keer geparsed, selectieset herschreven tot het toegestane
  deel, 403 bij niets toegestaan of een filter op een verboden veld, vangnet alleen nog onder
  voorwaardelijke paden. Besloten (Mark 07-11): bij doorkijk moeten **beide** paden toestaan (context
  in Studio-notatie én het eigen pad van de entiteit). Schakelaar `TOEGANG_VOORAF=uit`.
- [x] **Stap C — residu naar SQL** (`toegang/residu.go`, `dynql/residu.go`, 08-11): de voorwaarde
  over de betrokkene wordt symbolisch uitgerekend (drieweg in de polariteit van de atomen) en als
  `EXISTS`-keten op de lijst-query gezet, ook door relaties heen; telling en paginering kloppen, het
  vangnet per record valt weg als het residu alle voorwaardelijke velden dekt. Conformiteitstoets
  tegen `Beslis`. Open: twee velden van de betrokkene in één vergelijking, tekstoperatoren.
- [x] **Stap A' + E' — REST vóór de query** (`toegang/afbeelder/rest.go`, `pep/rest.go`, 08-11): route → modelpaden,
  403 als niets van de route mag of filter/sort een verboden kolom raakt, residu als WHERE op lijst én telling
  (`total_count` klopt) en op het detail; na een dekkend residu beslist het snoeien niet meer per record.
  Gedragsverandering: `/full`-detail zonder iets toegestaans is 403 (was 404).
- [ ] Nog open uit het plan: residu op de relatie-resolvers van GraphQL (heen/terug) en op de platte GE-/data-routes
  (geen entiteitstabel); twee velden van de betrokkene in één vergelijking; tekstoperatoren naar SQL. Zie het plan §3–4.
- [x] **Doel van de aanvraag** (besluit Mark 20-11, gebouwd 21-11): header `X-Omnium-Doel` →
  `Verzoek.Aanvraag["doel"]` (REST en GraphQL); `Doel:` in de kop is een binding op elke toestemming
  (`bundel.js` `metDoelbinding`); het subschema cachet per subject en doel (`SubschemaVoor`).
  Nog open: andere kenmerken van de aanvraag (grondslag), kenmerken van de aanvrager buiten rol.
- [x] **Reikwijdte per beleid** (besluit Mark 24-11, optie 1): een bundel geldt alleen voor de entiteittypen
  die het beleid noemt (`reikwijdte` in de bundel, of afgeleid uit de gegevenspaden). Daarvoor zette elk
  beleid met `Standaard: weigeren` het hele register dicht, ook beheer en inrichting (gemeten 23-11: 403 op
  `/full/gebruikers`, formulier-/lijstdefinities, referentielijsten — al op main, los van het doel).
  Nog open: de reikwijdte in Toegangsspraak zelf kunnen verruimen (een type noemen zonder regel, "dicht
  tenzij"); meerdere bundels tegelijk.
- [ ] **Twee domeinen met dezelfde entiteitsnaam** op één instantie: een pad is nu per domein
  eenduidig (besluit 31-10, namen uniek per domein), niet per register. Pas relevant als dat voorkomt.

## 46. Verbanden op een veld als lijn op het diagram (2026-12-17, uitgesteld)

Fase 3 van het Koppeldiagram-plan (`plans/2026-10-12 Koppeldiagram …`, §9 en §9a), deel C van
punt 5b van de dienstenmodule. **Uitgesteld door Mark (17-12, via INRICHTEN_VIZ): "lijnen op
diagram later".** INRICHTEN_VIZ meldt het als Mark het oppakt.

Wat er al is (OMNIUM-UI, op main 1aefec4f): een kruisverband kan uitkomen op een deel van een
element (`deel {soort: veld|regel|invoer|uitvoer, id, naam, inhoud?}`, `studio/koppelDeel.js`).
Zien en leggen kan bij een veld (Eigenschappen) en bij een regel of kolom (beslistabel), ook via
de MCP; een veld krijgt bij het leggen een uuid (`legVerband` in `studio/verbandActies.js`, een
gewone operatie zonder stempel). Verhuist het veld binnen de taal, dan volgt het verband
(`zoekUiteinde`, `volgVerhuisd`). Op een diagram is het nog een lijn tussen de elementen.

Wat open is (M3-MOF, afgesproken met OMNIUM-UI 17-12):
- [ ] **C1, M3:** een verbindingsregel mag een deel als uiteinde hebben (`{Veldtype}`):
  `ConnectorEindpunt` in `diagramcore/types/schema.js` krijgt iets als `delen: ["veld"]` naast
  `elementTypes`; ook `m3.js`, M3-profielversie 1.12.0, `npm run metamodellen`. Klein.
- [ ] **C2, canvas:** aanhechtpunten per veldregel (compartimentrijen en de bolletjes in de graaf),
  het gebaar uit §9a (veldregel selecteren of Alt+klik, aan beide uiteinden); de lijn wordt een
  kruisverband met deel. `metKoppelingen` moet het deel leren kennen. Grootste deel.
- [ ] **C3, tekenaar en render-API:** hetzelfde ankerpunt per veldregel in de SVG
  (canvasPariteit). Middelgroot.
- Uuid's niet vooraf voor alle talen; een veld krijgt er een bij het leggen (afgesproken).
- Later, als een andere taal eigen deelsoorten krijgt: de lijst `soort` in het M2 (het compartiment
  zegt welke deelsoort zijn rijen zijn) in plaats van in `koppelDeel.js`.
