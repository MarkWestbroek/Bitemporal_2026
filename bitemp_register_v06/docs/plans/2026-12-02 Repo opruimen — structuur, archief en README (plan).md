# Repo opruimen — structuur, archief en README (plan)

*2 december 2026 — sessie REPO (Claude). Status: voorstel, er is nog niets gewijzigd.*

Aanleiding: wie de repo op GitHub opent, ziet zeventien mappen en vijftien losse scripts in de
root en kan niet zien waar het product zit. Dit plan beschrijft wat er staat, wat ermee kan en
in welke volgorde, met per stap het risico.

## 1. Samenvatting

- **Van de 770 MB in de werkmap is ruim de helft dood gewicht**: de versies v01–v05 (378 MB),
  een meegecommitte `node_modules`-backup, zes ingecheckte binaries en drie kopieën van dezelfde
  demovideo.
- **Opruimen kan zonder de geschiedenis te herschrijven.** Verwijderen of verplaatsen is een
  gewone commit; alles blijft terug te halen. Dat is de aanbevolen route (fasen 1–4).
- **v01–v05 parkeren in een eigen archief-repo mét geschiedenis** kan, en raakt deze repo niet.
  Antwoord op de git-vraag staat in §3.
- **De map `bitemp_register_v06` niet hernoemen** en de levende documenten (`STUDIO.md`,
  `DEVLOOP.md`, `BACKLOG.md`, …) niet verplaatsen: daar hangen de Go-modulenaam, 442 bestanden,
  de uitrolscripts en 26 worktrees aan. De winst zit in een index en een goede README, niet in
  andere paden.
- **Geen geheimen gevonden**, wel vijf getrackte `.env`-bestanden in v01–v05 (alleen lokale
  standaardwaarden).

## 2. Wat er nu staat

### 2.1 Root

| Onderdeel | Bestanden | Omvang | Laatste wijziging | Oordeel |
|---|---:|---:|---|---|
| `bitemp_register_v06/` | 7.158 | 359 MB | vandaag | het product |
| `bitemporal_go_API_v01`…`v05/` | 6.047 | 378 MB | feb–mrt 2026 | archief |
| `process_engine_v01/` | 36 | 26 MB | 1 juni | archief; bevat drie `worker*.exe` (25 MB) en één document dat nog leeft (zie §4.2) |
| `HRv4-SQLLite/` | 22 | 1,7 MB | 28 jan | het begin van het project; bewaren als historie |
| `Bitemp2026-PG/` | 24 | 1,8 MB | 16 apr | kopie van `HRv4-SQLLite` plus twee bestanden (`DDL PG v3 …sql`, `tijdreizen.md`) |
| `Source_material/BRP/` | 31 | 7,5 MB | 3 apr | bronmateriaal (LO BRP, landelijke tabellen); bewaren |
| `doc/` | 38 | 2,3 MB | 16 juli | 37 oude Copilot-chats en één beschouwing; hoort in `v06/docs` |
| `scripts/` | 5 | klein | 1 juni | oude chat-exportscripts; nieuwere versies staan in `v06/scripts` |
| `_tmp/`, `z_backup/` | 17 | klein | apr–juni | pptx-hulpscripts en oude DDL/Word-bestanden; weg |
| 15 losse `*.py`, `prompts.txt` | 16 | klein | juni | eenmalige pptx-scripts voor apidays; weg |
| `IMBOR-top-uml.xmi` | 1 | klein | apr | voorbeeldmodel; naar `v06/model-exchange/` |
| `.DS_Store` | 1 | — | — | weg, en in `.gitignore` |

### 2.2 Binnen `bitemp_register_v06/`

- **Ingecheckte binaries (79 MB):** `bitemp_register_v06.exe` (28 MB), `bitemporal_go_API_v01.exe`
  (14 MB), `codegen.exe`, `schemadiff.exe`, `bitemp-go-api_v04.tar` (15,5 MB). Geen script of
  Dockerfile gebruikt ze; ze worden gebouwd.
- **`web/vite/node_modules_backup_20260326_181141/`: 3.769 getrackte bestanden.** De
  `.gitignore` sluit de map uit, maar ze was al gecommit en is dus blijven staan. Dit is meer dan
  de helft van alle bestanden in de actieve map.
- **Video's (84 MB):** `demos/…Demo visualisatietool.mp4` (35 MB, staat ook in v04 en v05) en twee
  opnamen in `docs/plans/3D universe/` (49 MB).
- **Presentaties:** twaalf `.pptx` in `docs/presentaties/`, waarvan negen tussenversies
  (`fout oud/`, `Deepseek/`, `… - Copy.pptx`), samen ± 25 MB.
- **Dertien losse `.md` in de root van v06** (`GRAPHQL.md`, `ONTWERP_DATA_PATTERN.md`,
  `materiele_tijd.md`, `taal_aspect.md`, `mermaid-layout.md`, `performance_test.md`, …) naast
  `README.md` en `RELEASE.md`.
- **`docs/`: 650 bestanden, waarvan 86 los in de map zelf**, zonder index. Levende documenten
  (`STUDIO.md`, `BACKLOG.md`) staan tussen afgesloten werk (`STUDIO-05-*.md`, `BACKLOG copy.md`,
  `TODO.md`).
- **`regressie_*_test.go` in de root** (de vraag bij de schermafbeelding): die horen daar. Het
  zijn tests van `package main` en Go eist dat tests in de map van hun pakket staan. Verplaatsen
  kan alleen door de server uit `package main` te halen; dat is een refactor, geen opruimwerk.
- **Hulpmappen** `_baseline`, `_pre_rebuild`, `_tmp`, `perf-results`, `json`, `visuals`,
  `replay files`: deels in gebruik (`_baseline` door codegen, `replay files` tot gisteren
  gewijzigd), deels sinds maart onaangeraakt. Per map nakijken in fase 3.

### 2.3 Documentatie: waar staat wat

| Plek | `.md` | Opmerking |
|---|---:|---|
| `bitemp_register_v06/docs/` | 329 | de hoofdplek; `ai-chats/` (169 bestanden, 9 MB) en `plans/` (103) zijn het grootst |
| `bitemp_register_v06/web/` | 114 | bij de code; laten staan |
| v04 + v05 | 185 | archief |
| `doc/` (root) | 38 | oude chats |
| root van v06 | 14 | zie hierboven |
| root | 2 | `README.md`, `CLAUDE.md` |

### 2.4 README's

- **Root-`README.md`** (204 regels, bijgewerkt 30 september): inhoudelijk goed, maar begint met de
  ontstaansgeschiedenis. Een bezoeker leest pas na een scherm tekst wat Omnium Studio is, en ziet
  geen plaatje en geen link naar de draaiende omgeving.
- **`bitemp_register_v06/README.md`** (1.019 regels): de eerste helft is een Engelstalige
  installatiehandleiding uit de v01-tijd met latere aanvullingen. Vanaf regel 532 staat er
  geplakte chatuitvoer ("GraphQL API Complete… 🚀"), daarna voorbeelden met Entity A/B uit v01 en
  een DONE/BUGS/TODO-logboek van 280 regels. De tweede helft is verouderd.

### 2.5 Geschiedenis

1.903 commits sinds 28 januari, 302 branches, 134 tags, 26 worktrees. De `.git`-map is 692 MB.
Het grootste deel daarvan zijn debug-binaries die ooit gecommit zijn (`__debug_bin.exe`, tientallen
versies van elk ± 32 MB) en al lang uit de werkmap zijn. Dat krimpt alleen door de geschiedenis te
herschrijven (§3, optie C).

### 2.6 Geheimen

`bitemporal_go_API_v01`…`v05/.env` zijn getrackt. Ze bevatten een wachtwoord van vier tekens en
verbindingen naar `localhost`; hetzelfde wachtwoord staat als ontwikkelstandaard in 475 andere
bestanden (voorbeelden, tests). Het is dus geen lek, maar het staat slordig in een publieke repo
en verdwijnt met fase 2.

## 3. Hoe werkt archiveren in git

Git bewaart elke commit. Een map verwijderen of verplaatsen haalt haar alleen uit de *huidige*
toestand; in oudere commits blijft ze staan. Daaruit volgen drie mogelijkheden.

| | A. Verplaatsen naar `historie/` | B. Eigen archief-repo, hier verwijderen | C. Geschiedenis herschrijven |
|---|---|---|---|
| Wat gebeurt er | `git mv` van de vijf mappen naar één map | een kopie van de repo terugbrengen tot alleen v01–v05 (met hun commits), die naar een nieuwe repo pushen; hier `git rm` | de mappen uit *alle* commits halen |
| Root wordt overzichtelijk | ja (één map) | ja (nul mappen) | ja |
| Clone wordt kleiner | nee | werkmap wel (−378 MB), `.git` niet | ja, sterk |
| Geschiedenis van de oude code | hier, via `git log --follow` | in de archief-repo én nog steeds hier | alleen in de archief-repo |
| Risico | geen | geen | groot: alle commit-hashes veranderen |
| Terugdraaien | `git revert` | `git revert` | niet |

**Aanbeveling: B, met een tag.** In stappen:

1. Zet op `main` een tag, bijvoorbeeld `archief/v01-v05`, op de laatste commit waarin de mappen
   nog staan. Vanaf die tag is alles altijd terug te halen:
   `git checkout archief/v01-v05 -- bitemporal_go_API_v05`.
2. Maak een **verse clone** in een aparte map en draai daar
   `git filter-repo --path bitemporal_go_API_v01 --path … --path process_engine_v01`.
   Dat gooit in die clone alles weg behalve deze mappen en hun commits. De gewone repo blijft
   onaangeroerd.
3. Push die clone naar een nieuwe GitHub-repo (bijvoorbeeld `Bitemporal_2026-archief`) en zet
   hem op *Archived* (alleen-lezen). Privé of publiek is een keuze (§7).
4. Verwijder de mappen hier met `git rm -r` en verwijs in de README naar het archief.

`git filter-repo` is een losse tool (`pip install git-filter-repo`). Stap 2–3 zijn optioneel: wie
het archief alleen voor zichzelf wil houden, heeft aan de tag genoeg.

**Optie C nu niet doen.** Ze zou `.git` van ± 690 MB terugbrengen tot naar schatting minder dan 150 MB,
maar elke hash verandert. Dat breekt de 26 worktrees en 302 branches van de lopende sessies, de
134 release-tags, de clones op de VPS en bij Fundament, en alle hashes in docs en release-notities.
Met GitHub Desktop erbij (dat spontaan synchroniseert) is de kans op een dubbele geschiedenis
reëel. Als het ooit gebeurt: op een moment dat alle zijbranches gemerged zijn, als afzonderlijke
actie.

## 4. Voorstel

### 4.1 Doelbeeld van de root

```
README.md            inleiding voor een nieuwe lezer
LICENSE
CLAUDE.md
bitemp_register_v06/ het product: register (Go), Omnium Studio (web/), docs/
historie/            het begin: HRv4-SQL + README met het verhaal en de link naar het archief
bronmateriaal/       BRP (was Source_material)
.github/ .vscode/ .mcp.json .editorconfig .gitattributes .gitignore
```

Van 17 mappen en 24 bestanden naar 5 mappen en 9 bestanden. `historie/` en `bronmateriaal/`
kunnen ook onder `bitemp_register_v06/docs/` als de root nog kaler moet; dan blijft er één
zichtbare map over.

### 4.2 Fasen

Elke fase is één commit (of een kleine reeks) op een eigen branch en is los van de andere te doen.

**Fase 0 — voorbereiding.** Tag `archief/voor-opruiming` op `main`. Lopende sessies melden dat de
opruiming komt. Verwijderen van mappen waar niemand in werkt geeft geen merge-conflicten;
verplaatsen van docs waar wel in gewerkt wordt wel. Daarom zit dat laatste in een latere fase.

**Fase 1 — rommel weg (geen risico).**
- Root: de 15 `*.py`, `prompts.txt`, `_tmp/`, `z_backup/`, `.DS_Store` verwijderen.
- v06: de vier `.exe` en de `.tar` verwijderen; `web/vite/node_modules_backup_…/` verwijderen
  (`git rm -r --cached`, de lokale map mag daarna ook weg).
- `.gitignore`: `*.exe`, `*.exe~`, `__debug_bin*`, `.DS_Store`, `*.tar` toevoegen.
- Effect: ± 3.800 bestanden en ± 100 MB minder; de bestandslijst van v06 op GitHub wordt leesbaar.

**Fase 2 — v01–v05 en `process_engine_v01` archiveren (§3, optie B).**
- Vooraf `process_engine_v01/docs/driehoek-proces-regels-data.md` naar
  `bitemp_register_v06/docs/ontwerpgedachten/` verplaatsen: twaalf bronbestanden in
  `web/vite/src` (bpmn, dmn, bericht, lineage, modelpicker) verwijzen ernaar. Die verwijzingen
  meteen bijwerken.
- `HRv4-SQLLite/` → `historie/hrv4-sql/`; de twee unieke bestanden uit `Bitemp2026-PG/` erbij,
  de rest van die map is dubbel en vervalt.
- `Source_material/` → `bronmateriaal/`.
- Bijwerken: `.github/instructions/v05-reference.instructions.md` (vervalt of verwijst naar het
  archief), `.github/instructions/README.md`, `v06-active.instructions.md`, `CLAUDE.md`
  (§Actieve versie), `.vscode/launch.json` (uitgecommentarieerde v04/v05-blokken weg),
  `RELEASE.md`, `docker.md`, `performance_test.md`.
- Effect: werkmap van ± 770 MB naar ± 260 MB.

**Fase 3 — documentatie op één plek.**
- `doc/copilot-chats/` → `bitemp_register_v06/docs/ai-chats/` (zelfde indeling exports/summaries);
  `doc/beschouwing-…md` → `docs/ontwerpgedachten/`. Root-`scripts/` vervalt; controleren dat
  `docs/copilot-chat-sync.md` en de pre-commit-hook naar `v06/scripts` wijzen.
- De losse `.md` uit de root van v06 naar `docs/`. Uitzonderingen: `README.md` en `RELEASE.md`
  blijven. `ONTWERP_DATA_PATTERN.md` wordt in `CLAUDE.md` en de Copilot-instructies genoemd; die
  verwijzingen gaan mee.
- **`docs/README.md` als index** (nieuw): de levende documenten gegroepeerd naar lezer —
  *beginnen* (walkthrough), *gebruiken* (Studio, formulieren, transformaties), *bouwen* (devloop,
  codegen, regressietest), *API* (REST, GraphQL, OpenAPI, render), *beheren* (VPS, Docker, HTTPS),
  *ontwerp en besluiten* (ADR's, plannen), *werkjournaal* (ai-chats).
- Afgesloten werk naar `docs/archief/`: `STUDIO-05-*.md`, `BACKLOG copy.md`, `TODO.md`,
  `generate_presentatie*.py`, de oude `.pptx` in de docs-root. De levende documenten blijven op
  hun pad.
- Presentaties: per presentatie de eindversie bewaren, `fout oud/`, `Deepseek/` en kopieën weg.
  Video's uit git halen en als bijlage bij een GitHub-release of op een videoplatform zetten, met
  een link in de docs.
- Hulpmappen in v06 nalopen (`_pre_rebuild`, `_tmp`, `perf-results`, `json`, `visuals`): weg of
  naar `docs/archief/`. `replay files` hernoemen naar `replay/` alleen als de scripts die het pad
  gebruiken meegaan.

**Fase 4 — README's.**
- **Root-`README.md` opnieuw opbouwen** voor iemand die het project niet kent:
  1. één alinea: wat is Omnium Studio en voor wie;
  2. een schermafbeelding van de werkbank en een link naar de draaiende omgeving en de landing page;
  3. wat kun je ermee (vier of vijf punten: modelleren in zestien talen, register genereren,
     tijdreizen, transformaties, toegang);
  4. zelf draaien in drie commando's (Docker);
  5. waar staat wat (de mappentabel uit §4.1);
  6. verder lezen: walkthrough, docs-index, ADR's;
  7. status en licentie.
  De ontstaansgeschiedenis die er nu staat verhuist naar `historie/README.md`.
  De pitch-tekst afstemmen met OMNIUM-MARKETING, zodat README en landing page hetzelfde zeggen.
- **`bitemp_register_v06/README.md` terugbrengen tot ± 150 regels**: wat zit in deze map, vereisten,
  starten (Docker en lokaal), testen, devloop, en verwijzingen naar `docs/`. De nog kloppende
  hoofdstukken (referentielijsten, afgeleide velden, codegen, admin-beveiliging) gaan naar het
  bijbehorende document in `docs/`, voor zover ze daar nog niet staan. Regel 532 e.v. (geplakte
  chatuitvoer, Entity A/B-voorbeelden, DONE/BUGS/TODO) naar `docs/archief/`.
- GitHub-instellingen (handwerk in de web-UI): beschrijving, website-link en topics invullen; een
  social-preview-afbeelding uit `web/omnium-studio/`.

**Later, apart beslissen.**
- Geschiedenis herschrijven (§3, optie C).
- `bitemp_register_v06` hernoemen (naar bijvoorbeeld `omnium/`): raakt de Go-modulenaam en dus
  alle imports, 442 bestanden, de uitrolscripts op de VPS, Fundament en alle worktrees.
- Frontend en backend in aparte repo's: nu niet, conform de wens.

## 5. Risico's en afspraken

- **Parallelle sessies.** Fase 1 en 2 raken geen bestanden waar aan gewerkt wordt. Fase 3
  verplaatst docs; git volgt een verplaatsing bij een merge meestal, maar niet als een zijbranch
  hetzelfde bestand zwaar heeft gewijzigd. Daarom: levende documenten blijven staan, en fase 3 bij
  voorkeur op een moment met weinig open zijbranches.
- **Uitrol.** Dockerfiles en compose-bestanden staan in `bitemp_register_v06/` en veranderen niet.
  Geen schemawijziging, geen rebuild; voor FUNDAMENT is er geen extra stap.
- **Chat-exports** verwijzen in oude tekst naar oude paden. Die blijven zoals ze zijn: het is een
  journaal.
- **Controle per fase:** `go build ./... && go vet ./...` in v06, `npm run build` in `web/vite`,
  de regressiesuite, en een zoektocht naar dode links in de `.md`-bestanden.

## 6. Verwacht resultaat

| | Nu | Na fase 1–3 |
|---|---:|---:|
| Mappen in de root | 17 | 5 |
| Losse bestanden in de root | 24 | 9 |
| Getrackte bestanden | ± 13.400 | ± 3.500 |
| Werkmap | ± 770 MB | ± 150 MB |
| `.git` | 692 MB | 692 MB (krimpt alleen met optie C) |

## 7. Besluiten (Mark, 3 december 2026)

- **v01–v05 gaan naar een eigen archief-repo, privé**, met een tag in deze repo. Het enige wat
  er inhoudelijk nog toe doet is de handgeschreven aanvangscode waarmee het bitemporele register
  begon; die kan later uit het archief geoogst worden voor een historie-presentatie.
- **README-taal:** Nederlands, met bovenaan één Engelse alinea.
- **Video's:** nog open. Het gaat om vijf bestanden in v06, samen 93 MB, waar geen document naar
  verwijst: `demos/2026-03-12 23u37 Demo visualisatietool.mp4` (35 MB; kopieën in v04 en v05 gaan
  mee naar het archief), drie opnamen in `docs/plans/3D universe/` (39, 10 en 8 MB) en
  `_tmp/2026-07-24_01-56-36 align.mp4` (0,8 MB).
- **`historie/` en `bronmateriaal/`** komen in de root.

### Stand fase 1 (3 december)

Uitgevoerd op branch `chore/repo-opruimen-fase1` in worktree `D:\Git\Bitemporal_2026_repo`,
nog niet gecommit: 3.812 bestanden verwijderd (15 scripts en `prompts.txt`, `_tmp/`, `z_backup/`,
`.DS_Store`, vier `.exe`, de `.tar`, de `node_modules`-backup, vijf video's), `IMBOR-top-uml.xmi`
verplaatst naar `bitemp_register_v06/model-exchange/`, root-`.gitignore` aangevuld. Getrackt:
13.408 → 9.596 bestanden; werkmap 770 → 568 MB. `go build ./...` en `go vet ./...` slagen.
De video's staan als losse kopie in `D:\Git\Bitemporal_2026\_videos\` (niet getrackt).

### Stand fase 2 (3 december)

- **Archief:** privé-repo `Bitemporal_2026-archief` gevuld met v01–v05, `process_engine_v01`,
  `HRv4-SQLLite` en `Bitemp2026-PG` (115 commits, per map gecontroleerd identiek aan de bron) plus
  een README. Tag `archief/v01-v05` staat op `f1d856e7` en is gepusht.
- **Valkuil bij `git filter-repo` op Windows:** de vroege geschiedenis bevat een mapnaam met een
  spatie aan het eind (`bitemporal_go_API_v01/model/nested `, afkomstig van de Mac). `git
  fast-import` weigert die en filter-repo stopt met `OSError: [Errno 22]`. Oplossing: in de
  wegwerpkloon `git config core.protectNTFS false`.
- **Branch `chore/repo-opruimen-fase2`** (worktree `D:\Git\Bitemporal_2026_repo`): de
  gearchiveerde mappen verwijderd; `HRv4-SQLLite` → `historie/hrv4-sql/` met de drie afwijkende
  PostgreSQL-bestanden in `postgres/`; `Source_material` → `bronmateriaal/`; vier
  ontwerpdocumenten van de procesmotor naar `docs/ontwerpgedachten/process-engine-v01/`;
  verwijzingen bijgewerkt (twaalf bronbestanden, twee plannen, `CLAUDE.md`, de
  Copilot-instructies, `launch.json`, root-`README.md`, `docker.md`). Getrackt: 9.612 → 3.513
  bestanden; werkmap 568 → 151 MB.
- **Bewust niet aangeraakt:** `.vscode/tasks.json` (verwijst in de getrackte versie nog naar v05,
  maar staat lokaal op skip-worktree), `performance_test.md` (v05-paden; gaat mee in fase 3), en
  historische vermeldingen in `BACKLOG.md`, `RELEASE.md` en oude plannen.

### Stand fase 4 (3 december)

Fase 4 is vóór fase 3 gedaan, op branch `chore/repo-opruimen-fase4`.

- **Root-`README.md`** opnieuw opgebouwd (132 regels): banner, één Engelse alinea, wat het is,
  links naar website en werkbank, status, wat je ermee kunt, het lagenplaatje, zelf draaien,
  waar staat wat, verder lezen. De statuskolom per gebied is vervallen: die dateerde van
  30 september en klopte op meerdere punten niet meer (toegang op beleid, ArchiMate-export).
- **Ontstaansgeschiedenis** verhuisd naar `historie/README.md`.
- **`bitemp_register_v06/README.md`** teruggebracht van 1.019 naar 161 regels: wat zit waar,
  vereisten, starten, testen, van model naar register, beheer, documentatie-index. De oude
  README staat ongewijzigd in `docs/archief/README-v06-tot-2026-12.md`; hoofdstukken zijn niet
  over andere documenten verdeeld, omdat `CODEGEN.md`, `OPENAPI.md`, `API_REFERENCE.md` en
  `DEVLOOP.md` dezelfde stof al uitgebreider bevatten.
- **Afgestemd (3 december):** de pitch met OMNIUM-MARKETING (eerst wat het oplevert, open
  standaarden en zelf hosten genoemd, geen aantal talen); de schermafbeelding is vervangen door
  `assets/shots/studio-overzicht.png` van OMNIUM-UI (studio 0.53.0, demo-project Waterstede);
  beschrijving, website en topics op GitHub gezet.
- **Nog open:** de kernzin (banner zegt "rondom blik", marketing stelt "Van informatiemodel naar
  werkend register" voor) en de social-preview-afbeelding op GitHub.

### Stand fase 3 (3 december)

Op branch `chore/repo-opruimen-fase3`. Kleiner gehouden dan het oorspronkelijke voorstel: wat
nog leeft blijft op zijn plek.

- **`doc/` vervalt.** De 37 Copilot-chats bleken niet gelijk aan hun naamgenoten in
  `docs/ai-chats/exports/` (andere exportversie) en staan daarom in
  `docs/ai-chats/archief/exports-uit-doc/`; de beschouwing staat in `docs/ontwerpgedachten/`.
- **Root-`scripts/` vervalt:** oudere kopieën van de chat-exportscripts; de actuele staan in
  `bitemp_register_v06/scripts/`. Er is geen actieve git-hook die ernaar wees.
- **Root van v06:** acht documenten naar `docs/` (`ONTWERP_DATA_PATTERN`, `GRAPHQL`, `docker`,
  `Referentielijsten`, `afgeleide-velden`, `materiele_tijd`, `UML_EDITOR_INTEGRATIE`,
  `CEL-evaluatie-js`), vier naar `docs/archief/` (`COPILOT_MAC_WERKWIJZE`, `mermaid-layout`,
  `taal_aspect`, `performance_test`). Alleen `README.md` en `RELEASE.md` blijven in de root.
- **`docs/`:** `BACKLOG copy.md` en `TODO.md` naar `docs/archief/`; de losse presentaties en hun
  generatoren naar `docs/presentaties/bitemporeel-register/`; de negen tussenversies in
  `presentaties/Deepseek/` en `presentaties/apidays/fout oud/` verwijderd (nog te vinden onder de
  tag `archief/v01-v05`).
- **`docs/README.md`** is de nieuwe wegwijzer: alle 84 losse documenten en de submappen,
  gegroepeerd naar doel.
- **Links:** 42 relatieve links en de padvermeldingen in `CLAUDE.md` en de Copilot-instructies
  zijn herschreven. Een linkcontrole over alle `.md` (zonder de chats) geeft vóór en na 79 kapotte
  links: er is er geen bijgekomen. Die 79 bestonden al en zijn een aparte klus.
- **Niet gedaan:** de reeks `STUDIO-05-*.md` blijft staan (in oktober nog gewijzigd, tien
  verwijzers); de hulpmappen `_baseline`, `_pre_rebuild`, `perf-results`, `json`, `visuals`,
  `_tmp` en de mapnaam `replay files` zijn niet aangeraakt.

### Kernzin (besluit Mark, 3 december)

**"Wat je modelleert, werkt."** met als vaste ondertitel *"Register en API's uit je
informatiemodel. Processen, regels en formulieren uit BPMN en DMN."* (Engels: *"What you model,
runs."*). Voorstel van OMNIUM-MARKETING, nadat Mark "van informatiemodel naar werkend register"
te smal vond: Omnium levert ook processen en regels. De lange vorm zegt dat het register en de
API's in Omnium draaien en dat processen, beslistabellen en formulieren worden uitgerold naar
een zaak- en procesplatform. Verwerkt in de root-README, `publiccode.yml`, de GitHub-beschrijving
en de banners (`og-image`, `og-square`). **Nog niet** in de landing page (`index.html`).

### Restanten in de root van v06 (3 december)

Op branch `chore/v06-root-restanten`. Verplaatst: `json/` → `docs/archief/json-voorbeelden-2026-03/`,
`visuals/` → `docs/img/common-ground/`, `test/` → `docs/bevindingen/`, `demos/` →
`docs/voorbeelden/demos/`, `metamodel_v3.json` → `testdata/`, `configuratie_model.json` en
`ide_bestanden_model.json` → `docs/voorbeelden/modellen/`, het ene bestand uit `_tmp/` naar
`docs/archief/`. `Makefile` verwijderd (drie triviale doelen, door niets gebruikt). Twee tests en
`launch.json` lezen `metamodel_v3.json` en de orphan-demo's op hun nieuwe plek; `go build`,
`go test ./celexpr/` en de twee frontend-tests (29 gevallen) slagen. De root van v06 gaat van 40
naar 35 mappen en van 47 naar 43 bestanden.

### Vervolgopties (bewaard, niet uitgevoerd)

De root van `bitemp_register_v06` telt daarna nog 35 mappen, waarvan 19 Go-pakketten, en 43
losse bestanden, waarvan 20 Go-bestanden van `package main` en 14 Docker-bestanden.

1. **Weinig gebruikte compose-bestanden naar `deploy/`** (middelmatig). `docker-compose.yml` en
   `docker-compose.devloop.yml` blijven in de root; `truenas`, `auth`, `split` en de vier
   `*-only`-varianten verhuizen. Vraagt aanpassing van de relatieve paden (build-context,
   volumes, de `authz/`-koppelingen) en van `docs/docker.md`. Moet nagelopen worden door wie de
   varianten gebruikt; ze zijn niet allemaal te testen vanuit één werkplek.
2. **De server naar `cmd/`** (middelmatig tot groot). De enige manier om de 20 Go-bestanden
   (`main.go`, `db_*.go`, `invarianten_cmd.go`, de tests en de elf `regressie_*_test.go`) uit de
   root te krijgen: Go staat niet toe dat één pakket over mappen verdeeld is. Raakt alle
   Dockerfiles, `launch.json`, de scripts, de documentatie (`go run .`) en de zelf-herbouwende
   devloop (`handlers/rebuild_core.go`). Werk voor BACKEND, met de hele regressiesuite erna.
3. **De Go-pakketten onder `internal/`** (groot, nu niet). De root toont dan alleen `cmd`,
   `internal`, `web`, `docs` en enkele andere. Elk importpad verandert, ook in wat de
   codegenerator uitschrijft en in `_baseline/`; botst met elke openstaande branch.
4. **Testgegevens bundelen**: `testdata/`, `regressie/`, `replay files/` en `perf-results/` onder
   één map. Vijftien tot twintig bestanden verwijzen naar die paden.
5. **Geschiedenis herschrijven** (§3, optie C): `.git` is 692 MB, vooral door oude
   debug-binaries. Alleen op een moment zonder open zijbranches.
6. **CI**: er is geen GitHub-workflow. Een eenvoudige (`go build`, `go test ./...`, `npm test`)
   geeft een bezoeker een groen vinkje en vangt kapotte merges.
7. **`bitemp_register_v06` hernoemen** en **frontend en backend splitsen**: zie §4.2, later.
8. **Resterende kapotte links** (15): tien zijn geen links, twee staan in `docs/backups/`, drie
   wijzen naar iets dat niet meer bestaat.

### Branches nagelopen (3 december)

Lokaal 298 branches, op GitHub 9. De wildgroei is dus lokaal; GitHub is al klein.

- **271 lokale branches zijn gemerged in `main` en nergens uitgecheckt**: veilig te verwijderen
  (`git branch -d` weigert zelf als er toch iets ontbreekt).
- **22 gemergde branches staan uitgecheckt in een worktree** van een andere sessie: laten staan.
- **Vier lokale branches zijn niet gemerged:**
  - `feat/toegang-verzoekzijde` (24-11, 14 commits, worktree `_toegangD`): lopend werk.
  - `feat/ai-voorbeeld-portfolio` (05-10, 2 commits): de inhoud zit al in `main` (via
    cherry-pick); veilig te verwijderen met `-D`.
  - `chore/env-uit-git` (16-09, 1 commit: `.env` uit git, `.env.example` aangevuld): niet in
    `main`; beoordelen.
  - `docs/backend-structuur-review-2026-10-31` (08-11, 1 commit: een chat-export van 982
    regels): niet in `main`; beoordelen.
- **Op GitHub:** zes gemergde branches (`feat/gebruikersbeheer-model`, `feat/ea-merge-review`,
  `feat/ea-qea-lezer`, `feat/popups-inline`, `claude/simulatie-bpmn-dmn-cm`, `feat/cg-mijlpaal`)
  kunnen weg. `origin/odrl-viewer-voorbeelden` (05-10, 1 commit) is niet gemerged. De remote
  `uml-editor` (maart) is een aparte, oude koppeling met drie eigen commits.
- Er staat één stash.

## 8. Oorspronkelijke keuzes

1. **v01–v05:** archief-repo mét tag (aanbevolen), alleen een tag, of toch één map `historie/` in
   deze repo.
2. **Archief-repo publiek of privé.** Publiek past bij het verhaal "zo is het gegroeid"; privé is
   netter zolang er `.env`-bestanden en binaries in zitten.
3. **`historie/` en `bronmateriaal/` in de root** of onder `bitemp_register_v06/docs/`.
4. **Video's:** GitHub-release, videoplatform, of weg.
5. **README-taal.** De root-README is Nederlands, die van v06 Engels. Voorstel: Nederlands als
   hoofdtaal, met bovenaan een Engelse alinea voor buitenlandse lezers (apidays, ODRL-werkgroep).
