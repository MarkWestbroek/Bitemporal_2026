# Versionering — conventie

> Datum: 2026-07-13
> Doel: één afspraak voor versienummers, tags en de branch→PR→merge-werkwijze,
> zodat we betekenisvolle labels hebben zonder rommelige branch-/tag-lijsten.

## 1. Twee lagen: generatie vs. release

We onderscheiden bewust twee dingen die allebei "versie" heten:

| Laag | Wat | Waar | Bumpt wanneer |
|------|-----|------|---------------|
| **Generatie** | de architectuur-generatie van het register | de map: `bitemp_register_v06/` (v04, v05 = archief) | alleen bij een volledige herarchitectuur (zeldzaam) |
| **Release** | de semver van de actieve app | `bitemp_register_v06/web/vite/package.json` → `"version"` | bij elke betekenisvolle mijlpaal |

De **single source of truth** voor het release-nummer is `package.json` van de actieve app.
Op dit moment: **generatie v06, release `0.2.1`**.

## 2. Semver (pre-1.0)

Formaat: **`vMAJOR.MINOR.PATCH`**. Zolang we vóór 1.0 zitten gebruiken we `0.MINOR.PATCH`:

- **PATCH** (`0.2.x`): bugfixes en kleine, niet-brekende dingetjes. Bv. `0.2.0 → 0.2.1` (de Prism-fix).
- **MINOR** (`0.x.0`): nieuwe features. Vóór 1.0 mogen hier ook **breaking changes** in.
- **`1.0.0`**: de eerste stabiele/productiewaardige mijlpaal. Vanaf dan gelden strikte semver-regels
  (breaking → MAJOR).

## 3. Werkwijze

1. **Werk op een branch** met een sprekende naam (`feat/…`, `fix/…`, `docs/…`, `refactor/…`).
2. **PR naar `main`** → reviewen (desnoods jezelf) → **merge** → **branch opruimen**
   (lokaal `git branch -d <naam>`; op GitHub *Delete branch*). De historie blijft in `main` +
   de PR blijft als permanent archief bestaan.
3. **Bij een betekenisvolle mijlpaal op `main`:**
   - werk `"version"` in `package.json` bij;
   - zet een **annotated tag** die daaraan gelijk is:
     ```sh
     git tag -a v0.2.2 -m "Korte omschrijving van de mijlpaal"
     git push origin v0.2.2
     ```
   - GitHub maakt van de tag automatisch een **Release**-pagina (optioneel met changelog-notities).

De `package.json`-versie en de git-tag horen **altijd gelijk** te zijn.

## 4. Tags

- Gebruik **annotated tags** (`-a`, met boodschap/datum/auteur), geen lightweight tags.
- `git tag -l` geeft in één oogopslag alle versies; `git checkout v0.2.1` brengt je naar die
  exacte toestand.
- **Historische tags van vóór deze conventie** (bv. `v0.5-fase-4` uit de v05-generatie) volgen dit
  schema niet — laat ze staan, maar hergebruik het fase-schema niet.

## 5. Branches weggooien kost geen historie

Een branch is slechts een verplaatsbaar naamlabel. Na een merge zitten de commits permanent in
`main`; `git log --graph` toont nog steeds welke commits bij die lijn hoorden, en de PR bewaart de
volledige diff en discussie. Merged branches opruimen is dus veilig en houdt de lijst overzichtelijk.
Alleen een **niet-gemergede** branch verwijderen verweest commits — daarom weigert `git branch -d`
dat, en forceert `git branch -D` het (met opzet).

## 6. Huidige stand

- Generatie **v06**; Studio-release = `web/vite/package.json` (bron van waarheid),
  getagd met prefix `studio/` (§7). Laatst getagd: **`studio/v0.73.0`**
  (2026-12-26: Schakeling 1.50.0 → 1.71.0: gitaarpedalen, veergalm, chorus met emmertjeslijn en gitaarbedrading als voorbeeld, luidspreker, jacks, jumpers, draaiknop, MT8816, softwareonderdeel; simulatie: eigen schaal per signaal, compressie en kast bij het beluisteren, bedienen op het schema; met render 0.6.21, api blijft 0.46.0), daarvoor **`studio/v0.72.0`**
  (2026-12-24: Schakeling 1.43.0 → 1.49.0: onderdelen uit de bibliotheek rekenen nauwkeurig en live — 555, SSI2164, regelaars, digitale chips, poorten, flipflops, tellers en A/D-converters; simulatie: een snaar en een geluidsfragment als testsignaal; een onderdeel zonder model wordt overgeslagen in plaats van fout meegerekend; met render 0.6.20, api blijft 0.46.0), daarvoor **`studio/v0.71.0`**
  (2026-12-24: Schakeling 1.42.0: buizenversterker met Drive, toonregeling, Volume en een luidspreker op het blokschema; simulatie: in een blok kijken, VU-meter, sterkte van de toon, narekenen met ngspice te stoppen; met render 0.6.19, api blijft 0.46.0), daarvoor **`studio/v0.70.0`**
  (2026-12-23: BPMN-timer met duur, tijdstip of herhaling en een boundary event in de uitvoer voor een engine (BPMN 1.4.0); Schakeling 1.41.0: triodetrap met de ECC83, de buizenversterker rekent als geheel, bij een onderdeel staat of en waaruit het rekent; de live kern rekent triode, spoelen en atan; een digitale chip telt live met +; met render 0.6.18, api blijft 0.46.0), daarvoor **`studio/v0.69.0`**
  (2026-12-19: rekenen, datums en het plusteken in expressies, herkomst van beslisgegevens, bewaartermijn, één antwoordvorm voor de MCP-tools en een veld weghalen; taal Paneel 1.0.0, paneel en klavier in een los venster, proef met een WASM-module; profielen alleen-lezen voor een modelleur, licht thema als begin; met api 0.46.0 en render 0.6.17), daarvoor **`studio/v0.68.0`**
  (2026-12-17: verbanden op een veld of beslisregel zien en leggen, MCP-tools beslistabel_vullen en formulier_vullen, rechtsklikmenu op Mappen; stempaneel, schermtoetsenbord en toon volgen, live chips uit een toestandsdiagram, geen gaten meer in het geluid; Schakeling 1.38.0; met render 0.6.16, api blijft 0.45.0), daarvoor **`studio/v0.67.0`**
  (2026-12-16: diepe link naar een modelonderdeel, wetsverwijzing op ArchiMate-requirement en -constraint (ArchiMate 1.3.0, ArchiMate 4 1.2.0), MCP-tools elementen_zoeken, project_afsplitsen en project_vergelijken; muzieksimulatie — opnemen, ruis, midi, envelop en stem, ijken, LFO, mod wheel en DAC; live motor zuiverder en sneller; Schakeling 1.36.2; met render 0.6.15, api blijft 0.45.0), daarvoor **`studio/v0.66.0`**
  (2026-12-14: een schakeling simuleren in de Studio — doorlopend en live rekenen, geluid, meters, glijdende potmeters, runs bewaren in het register; Schakeling 1.26.2 t/m 1.36.1 met nieuwe voorbeelden; bewaarbeleid van simulaties op project en scenario; editor voor gehele getallen in de inspector; pakket `eecircuit-engine` 1.9.0; met api 0.45.0 en render 0.6.14.)
  (2026-12-12: stempels (wie maakte en wie wijzigde, met api 0.44.0), een diagram uit een gebruikt project bekijken, puur-uml 3.1.0 (wat code nodig heeft) en component & deployment 1.2.0 (poortsoort, klok, pin), Toegangsspraak "een van" met een verwijzing en "ongedaan maken", Schakeling 1.22.0 t/m 1.26.0 (aarde en voeding per groepje, patronen, binnenkant uit de bibliotheek, SPICE-netlijst met chipmodellen); samen met render 0.6.13)
  (2026-12-12: Schakeling 1.17.0 t/m 1.21.0 (IEEE naar KiCad met het voedingsdeel, aarde en voeding los bij elk pootje, meer ruimte tussen de lijnen, draden van een selectie samen opnieuw, onderdelen uit elkaar schuiven), de assistent ziet de onderdelen van een groot schema, M3 `ctx.selectie` voor handelingen; met api 0.43.1 en render 0.6.12.)
  (2026-12-11: gebruikte projecten fase 4 (versies uitbrengen, pinnen, bijwerken; met api 0.43.0), de projectboom voor de assistent en de MCP, Schakeling 1.10.0 t/m 1.16.0 (schema met bladen, vastleggen in de bibliotheek, binnenwerk, meerdelige onderdelen, vormen), M3-profiel 1.11.0; samen met render 0.6.11 en api 0.43.0), na `studio/v0.62.0`
  (2026-12-11: gebruikte projecten (verwijzen naar een ander project, ook op het diagram), handelingen van een taal voor de assistent en de MCP, ElementActie opgegaan in ActionType (M3-profiel 1.9.0), Schakeling 1.4.1 t/m 1.9.1 met de rondreis naar KiCad en de bibliotheek van onderdeeldefinities; samen met render 0.6.10, api blijft 0.42.0), na `studio/v0.61.0`
  (2026-12-09: tekenen van schakelingen in de motor (hooks, handelingen, plaatsen met een klik, lijn tekenen met hoeken, vast raster, vaste lijn; M3-profiel 1.7.0), Schakeling 1.4.0, taakformulieren en import van form.io, Alles openen/sluiten in de boom, BPMN-gateways recht; samen met render 0.6.9, api blijft 0.42.0), na `studio/v0.60.0`
  (2026-12-09: M3-elementsubtype, puur-uml 3.0.0 (associatie als soort klasse, de ruit als eigenschap), profiel Schakeling, import van UML uit Bizzdesign, de assistent werkt weer met Claude-modellen; samen met render 0.6.8, api blijft 0.42.0), na `studio/v0.59.0`
  (2026-12-08: lijnvorm *Hoekig, afgerond* (EA Orthogonal - Rounded), een lang veldtype schuift niet meer over de naam, modelkeuze bij AI via de Omnium-server; samen met render 0.6.7, api 0.42.0 en devloop 0.45.0), na `studio/v0.58.0`
  (2026-12-07: lijnen zoals in EA met Orthogonal Square, labels boven containers, klein oortje, EA XMI 1.1 en rondreis met EA, geheel en deel in UML zoals EA (puurUml05 2.0.0); samen met render 0.6.6), na `studio/v0.57.2`
  (2026-12-05: puur UML toont geen lijn van een package naar een lid dat erbinnen ligt (puurUml05 1.1.1); samen
  met render 0.6.5), na `studio/v0.57.1`
  (2026-12-04: adressen in de beschrijving van een dashboard zijn een link; alleen frontend, render blijft
  0.6.4), na `studio/v0.57.0`
  (2026-12-04: dashboard met kengetal met verschil, gestapelde staaf en kruistabel, tegels lezen alle rijen,
  Nieuw diagram en Nieuw element in groepen, lege keuze bij de rol van een betrokkene (adr05 2.0.1); samen
  met render 0.6.4, bij api 0.41.0), na `studio/v0.56.0`
  (2026-12-04: profiel ArchiMate 4 met relatietabel, transformatie en import, besluit als kaart met
  compartimenten (adr05 2.0.0), grafiek als tegelweergave in het dashboard, weergavenaam wijzigen, groep
  Architectuur en de naam ArchiMate 3.2; samen met render 0.6.3, bij api 0.40.0), na `studio/v0.55.0`
  (2026-12-03: profielen TOGAF en Besluiten (ADR), meldingen-overzicht voor de beheerder, tijdlijn in de
  vormenbibliotheek; samen met render 0.6.2, bij api 0.39.0), na `studio/v0.54.0`
  (2026-12-03: talen voorinstellen per account (profielsets stap 4, werkt vanaf api 0.38.0), ArchiMate met
  nesting en mappen in import en export, reparatie geneste nodes bij ArchiMate-import; api blijft 0.37.0,
  render blijft 0.6.1), na `studio/v0.53.0`
  (2026-12-03: exporteren naar ArchiMate Exchange, BPMN 2.0 XML en DMN XML, talen kiezen met profielsets,
  registratieroute voor ZAC in het formulier, de frontend-image werkt achter een port-forward; api blijft
  0.37.0, render blijft 0.6.1), na `studio/v0.52.0`
  (2026-12-01: inhoud-editor met kale stand en een zijbalk die je vastpint of versleept, Toegang zoekt het doel
  op als ArchiMate Goal, reparatie formulier met twee inlogmiddelen; api blijft 0.37.0, render blijft 0.6.1),
  na `studio/v0.51.0`
  (2026-12-01: beheer op de centrale (blok *Instanties*, `naam@instantie` in de projecttoegang), een lijst die het
  formulier vastlegt toont alleen dat formulier, bij exporteren zelf map en naam kiezen; bij api 0.37.0, render
  blijft 0.6.1), na `studio/v0.50.1`
  (2026-11-30: patch, de keuzelijst van een relatie koos bij een klik of tik het verkeerde item;
  render blijft 0.6.1), na `studio/v0.50.0`
  (2026-11-30: een project op de centrale openen, versiebewaking, het vinkje *naar de centrale* in Gebruikers,
  de lijstweergave tijdlijn in de publicatie; bij api 0.36.0, render blijft 0.6.1),
  na **`studio/v0.49.0`**
  (2026-11-30: Cedar als profiel, voorwaarden in de simulatie, gebruikersnaam wijzigen en vastleggen in de
  uitnodiging, blokkeren met aanvang, V3-import op hernoemde elementen; samen met render 0.6.1, bij api 0.34.0),
  na **`studio/v0.48.0`**
  (2026-11-23: de centrale projecten — sidecar-project, weergaven, uitbrengen, klantaanpassingen,
  versiegraaf; samen met api 0.32.0 en render 0.6.0), na **`studio/v0.47.0`**
  (2026-11-18: marks — eigen lagen met delen, kiezen op label, beheer in het menu Project; samen met
  render 0.5.1), na **`studio/v0.46.0`**
  (2026-11-18: marks (MDA) — lagen, sectie in Eigenschappen, tekens op het canvas, eigen marksoorten,
  V3-bijlage; samen met render 0.5.0), na **`studio/v0.45.0`**
  (2026-11-16: DMN-beslistabel in het project met invoer uit het DRD en keten, projectboom met root,
  Gebruikers → Projecten…, simulatie met scenario's in het project; samen met render 0.4.9), na **`studio/v0.44.0`**
  (2026-11-15: samenvoegen per veld, projectformaat 4 met afgeleide uuid's, uuid's tonen voor de
  beheerder, BPMN-data-object met een type; samen met render 0.4.8 en devloop 0.30.2), na **`studio/v0.43.0`**
  (2026-11-14: samenvoegen met schuifje, packages en bundels in de boom; fix automatische
  plaatsing naar de server; lidwoord; samen met render 0.4.7 en devloop 0.30.1), na **`studio/v0.42.0`**
  (2026-11-14: branch samenvoegen stap 2a — vinkjes in een boom, terugzetten naar MAIN,
  samenhang-vangnet; samen met render 0.4.6, api 0.27.0 en devloop 0.30.0), na **`studio/v0.41.0`**
  (2026-11-14: branch samenvoegen naar MAIN, stap 1; samen met render 0.4.5, api 0.26.0 en
  devloop 0.29.0), na **`studio/v0.40.0`**
  (2026-11-14: simulatie van BPMN en DMN met cm-objecten, BPMN-profiel 1.1.0, JUEL naar CEL;
  samen met render 0.4.4), na **`studio/v0.39.0`**
  (2026-11-12: versie per profiel genoteerd in het project, klembord over projecten en tabs,
  werkkopie per project; samen met render 0.4.3 en devloop 0.28.4), na **`studio/v0.38.3`**
  (2026-11-10, patch: node-maat per diagram — geen lijnen in het niets na een diagramwissel;
  projectwissel negeert een antwoord van het vorige project; projectnaam in de menubalk; samen met
  devloop 0.28.3), na **`studio/v0.38.2`**
  (2026-11-10, patch: `erft` ook voor een entiteit op geen meegebracht diagram; samen met devloop 0.28.2), na **`studio/v0.38.1`**
  (2026-11-10, patch: V3-delta-import houdt `erft` en maakt een V3.1-veld zonder goType/verplicht
  niet meer verplicht; samen met devloop 0.28.1), na **`studio/v0.38.0`**
  (2026-11-10: *Branch maken…* op een map, e-dienstformulier als FormulierDefinitie, korte
  conditiekop; samen met render 0.4.2 en devloop 0.27.3), na **`studio/v0.37.1`**
  (2026-11-10, patch: mapvolgorde uit de stand in plaats van de klok — geen schijnconflicten na
  afsplitsen; samen met render 0.4.1 en devloop 0.27.2), na **`studio/v0.37.0`**
  (2026-11-10: branch stap 1 — verschil met MAIN —, FormulierDefinitie voor e-diensten,
  werkplaats-herkomst; samen met render 0.4.0 en devloop 0.27.1), na **`studio/v0.36.0`**
  (2026-11-09: dossierlijst en widget-tabblad als artefact, portaaltaak naar `zaakInitiator`
  (bpmn-naar-gzac 0.8.1), tandwiel en smallere BPMN-taken; samen met render 0.3.9 en devloop
  0.25.7), na **`studio/v0.35.0`**
  (2026-11-08: BPMN naar GZAC met berichten — wekken of starten, variabele berichtnaam, vaste
  procesvariabelen, pools als deelnemer, portaaltaak; call activity met variabelen; domein uit het
  package; samen met render 0.3.8 en devloop 0.25.6), na **`studio/v0.34.1`**
  (2026-11-08, patch: V3-export zet `doelEntiteit` op de naam van het doel, niet het element-id;
  inrichtingsexport uit een Studio-project; samen met render 0.3.7 en devloop 0.25.3), na **`studio/v0.34.0`**
  (2026-11-08: elementen uit een andere taal op een diagram, koppelingen als lijnen met een
  soortenlijst per project, leesrichtingspijl langs de lijn, een referentielijst (items-relatie)
  als veldtype, de assistent wijzigt velden, sequence-berichten via plan en MCP, SHACL-profiel
  (preview) en ODRL AssetCollection; samen met api 0.22.0, render 0.3.6 en devloop 0.25.1), na
  **`studio/v0.33.0`**
  (2026-11-07: Project → Register bouwen… — het register uit dít project, via de server; samen
  met api 0.21.0 en render 0.3.5), na **`studio/v0.32.0`**
  (2026-11-06: kopiëren en plakken via rechtsklik en als kopie, diagram kopiëren/plakken in de
  boom, overerving en «gebruikt» als connectoren (ERFT-1, GEBR-1), uiteinden van een verbinding,
  lijnen verschuiven en spreiden, subtype zonder eigen tijdlijn; samen met render 0.3.4, api
  blijft 0.20.0), na **`studio/v0.31.0`**
  (2026-11-06: elementen maken en nesten in de projectboom (fase 0 "Linked data als M2"),
  kopiëren en plakken, tabs verslepen, diagrambundels, «gebruikt», GE-kardinaliteit 0..*,
  laadModel via het vangnet, PUT noemt de eigen tab; samen met render 0.3.3, api blijft 0.19.0),
  na **`studio/v0.30.0`**
  (2026-11-06: de tekenaar tekent wat het canvas tekent — «use»-lijnen, afgeleide vakken,
  opgenomen delen, labeldelen —, levenslijn altijd 14 breed, sequence uit een plan met punten en
  activaties; samen met render 0.3.2, api blijft 0.19.0), na **`studio/v0.29.0`**
  (2026-11-06: Kopieer als SVG-link — de server tekent —, snapshot op verzoek, labels op dezelfde
  zijde stapelen, inrichting: bronnen als artefacten; samen met api 0.19.0, render blijft 0.3.1),
  na **`studio/v0.28.0`**
  (2026-11-05: één tekenaar stap 3 en 4 — het canvas tekent met de tekenaar, alle profielvormen
  zijn ShapeTypes, de oude React-vormen zijn weg; samen met render 0.3.0, api blijft 0.18.0), na
  **`studio/v0.27.0`**
  (2026-11-05: één tekenaar — vormcontract ShapeType/ShapeRenderer in het M3, `diagramcore/tekenaar/`
  voor documenten en gedeelde plaatjes; samen met render 0.2.0, api blijft 0.18.0), na
  **`studio/v0.26.0`**
  (2026-10-31: V3 als delta in het project, `uuid` op modelelementen, namen uniek per domein,
  FieldRef gebonden via de uuid; samen met api 0.18.0), na **`studio/v0.25.0`**
  (2026-10-31: inrichting van e-diensten uit het model — objecttype, formulier, zaaktype,
  GZAC-dossierbundel, uitvoerbare BPMN en een DMN-beslistabel, export als zip voor Fundament; de
  V3.1-veldsleutels overleven de Studio; alleen frontend), na **`studio/v0.24.0`**
  (2026-10-23: auto-layout op leesvolgorde in alle profielen en ArchiMate-lagen op afhankelijkheden,
  use case naar Cockburn, het superprofiel (notitie, constraint, annotatie-lijn, diagramverwijzing),
  doorklikken en Verwezen door, groupings als containers; alleen frontend), na **`studio/v0.23.0`**
  (2026-10-16: plaatjes als link voor Confluence, velden via de assistent, op raster,
  documentdiagram recht, lege rijen weg, instellingen-crash; samen met api 0.17.0), na **`studio/v0.22.0`**
  (2026-10-16: use case als ouder in de boom, boom opgeruimd, assistent op het canvas en weghalen,
  Gebruikt op, kopieer voor Teams/Confluence; alleen frontend), na **`studio/v0.21.0`**
  (2026-10-15: AI-assistent in context, Mijn API-tokens, boomregel, sequence fase 0; samen met
  api 0.16.0), na **`studio/v0.20.1`**
  (2026-10-14: nieuwe versie zonder F5, wat is er nieuw, meldingen #5–#7; alleen frontend), na **`studio/v0.20.0`**
  (2026-10-14: melden vanuit Omnium — F8, Mijn meldingen, melden.html; samen met api 0.15.0),
  na **`studio/v0.19.0`**
  (2026-10-14: uitnodigen en toegang per project, vijf rollen, help en kennismakingstour,
  relatiepaneel, GE-kardinaliteit `0..*` `{enkelvoudig}`; samen met api 0.14.0), na **`studio/v0.18.0`**
  (2026-10-13: beschrijving als vaste M3-eigenschap, inspector altijd bruikbaar, projectboom-fixes,
  beleidsbundel-export; alleen frontend), na **`studio/v0.17.0`**
  (2026-10-12: canvas-fixes — deselecteren, kaders, vergroten, aanhechten op toppen, donker thema,
  slepen uit een domein — afgeleide relaties en UML-Property-kernset; alleen frontend), na
  **`studio/v0.16.0`**
  (2026-10-10: Sparx EA ↔ Omnium, acht nieuwe profielen, M3-overerving, documenten uit sjablonen),
  na **`studio/v0.15.2`** (2026-10-08: patch — snapshot-grens reist mee), na **`studio/v0.15.1`**
  (2026-10-08: patch — boomvolgorde synct en overleeft de snapshot) en **`studio/v0.15.0`**
  (2026-10-08: live samenwerken — projectsync stap 2 — en canvas-bediening vervolg). Daarvoor
  **`studio/v0.14.0`** (2026-10-07: project op de server, operatielaag, projectboom-fixes) en
  **`studio/v0.13.0`** (2026-10-07: canvas-bediening — inline hernoemen, verbind-modus, kaders,
  taakbalken op een rij); zie `web/vite/CHANGELOG.md`.
- Backend: **`api/v0.46.0`** (2026-12-19: de expressietaal rekent (`-`, `*`, `/`), kent `dagenTussen` en telt met `+` twee getallen op; geen schemawijziging; samen met studio 0.69.0.) Daarvoor **`api/v0.45.0`** (2026-12-14: toegang aan de verzoekzijde, ingebouwd beleid "Simulatie volgt het project", simulatie voor modelleurs, bestanden bij runs met eigen bucket, opruimtaak met bewaarbeleid; schemawijziging bij de opstart (`simulatie_bestand`); samen met studio 0.66.0; devloop-image 0.48.0.) Daarvoor **`api/v0.44.0`** (2026-12-12: stempels op een gedeeld project (`via` op het operatielog, kop in de 201, servertijd op ms, snapshot-controle) en het domein `simulatie` in het standaardpakket, voorlopig alleen voor beheerders; schemawijziging bij de opstart; samen met studio 0.65.0; devloop-image 0.47.0.) Daarvoor **`api/v0.43.1`** (2026-12-12: alleen `APIVersion` in `handlers/openapi_generator.go` van 0.42.1 naar 0.43.1; in 0.43.0 vergeten, waardoor de API zich als 0.42.1 meldde.) Daarvoor **`api/v0.43.0`** (2026-12-11: uitgaven van een modelproject (gebruikte projecten fase 4): een versielijn per project, index en elementen op id, leesrecht via het bronproject; schemawijziging bij de opstart; geen devloop-image), na **`api/v0.42.1`** (2026-12-11: `meldingen` in het standaardpakket van de rebuild, zodat melden werkt
  op een register met domeinenlijst; devloop-image 0.45.1 met studio 0.62.0), na **`api/v0.42.0`** (2026-12-08: AI-proxy met meer diensten, modelkeuze en `GET /ai/v1/models`;
  geen schemawijziging; devloop-image 0.45.0 met studio 0.59.0), na **`api/v0.41.0`** (2026-12-04: dashboardtegel met kruistabel, gestapeld en kengetal met vergelijking
  (twee kolommen vanzelf bij de opstart); demodomein `rijksict`; devloop-image 0.44.0 met studio 0.57.0),
  na **`api/v0.40.0`** (2026-12-04: weergavenaam van een account wijzigen: `PUT /api/gebruikers/:id/weergavenaam`
  en `PUT /api/auth/weergavenaam`, `weergavenaam` in `/api/auth/me` en `/status`; vervaldatum in de uitnodigingsmail
  in Nederlandse tijd; configuratiemodel met dashboardweergave `grafiek` (vijf kolommen vanzelf bij de opstart)), na **`api/v0.39.0`** (2026-12-03: meldingstatus `klaar` (klaar om op te pakken); `GET /api/meldingen` geeft
  `statussen` uit het model, `PUT …/behandeling` toetst daartegen; geen schemawijziging; devloop-image 0.42.0
  met studio 0.55.0), na **`api/v0.38.0`** (2026-12-03: Studio-voorkeuren per account: tabel `gebruiker_voorkeuren`,
  `voorkeuren` in `/api/auth/me` en `/status`, `PUT /api/auth/voorkeuren`, `PUT /api/gebruikers/:id/voorkeuren`,
  voorkeuren in de uitnodiging; schemawijziging vanzelf bij de opstart; devloop-image 0.41.0 met studio 0.54.0), na **`api/v0.37.0`** (2026-12-01: `GET /api/centraal/instanties` (centrale server, stap 6),
  bestand-snapshots schrijven juiste wijzigingen, herstelscript voor bestaande rijen, `invarianten`
  toont wijzigingen van vóór een modelwijziging als geschiedenis; geen schemawijziging;
  devloop-image 0.40.0; 0.40.1 = dezelfde api met studio 0.52.0).
- Daarvoor: `api/v0.36.1` (2026-11-30: patch, *Ready for use* van een Initiatief-planning is niet meer
  verplicht; geen schemawijziging).
- Daarvoor: `api/v0.36.0` (2026-11-30: de instantie geeft een instantiebewijs af (stap 3), versiebewaking op
  de centrale (stap 5), entiteit Mijlpaal in het CG-domein; devloop-image 0.39.0).
- Daarvoor: `api/v0.35.0` (2026-11-30, getagd maar niet uitgerold; zit in 0.36.0: bitemporele invarianten en tijdreiscontrole in de regressiesuite,
  commando `bitemp-go-api invarianten`, geen lege Data-rij meer bij de geneste vorm, `total_count` volgt het
  peilmoment; de centrale aanvaardt een instantiebewijs (stap 1 en 2); devloop-image 0.38.0).
- Daarvoor: `api/v0.34.0` (2026-11-30: afvoer van een entiteit cascadeert door de hele compositie
  (B37); gebruikersnaam wijzigen, vaste gebruikersnaam in de uitnodiging; devloop-image 0.37.0).
- Daarvoor: `api/v0.33.0` (2026-11-25: schrijffilter per account, `REGISTRATIE_SCHRIJFFILTER`;
  devloop-image 0.36.0).
- Daarvoor: `api/v0.32.2` (2026-11-25: de weergavenaam van een relatiedoel volgt het formele
  peilmoment; een afgevoerd doel geeft geen naam meer; devloop-image 0.35.2).
  Daarvoor **`api/v0.32.1`** (2026-11-24: de API en de startup-rebuild wachten op een database die
  nog niet klaar is en vallen nooit meer terug op het baseline-model (exit 44); rolnamen in de
  403-melding; devloop-image 0.35.1).
  Daarvoor **`api/v0.32.0`** (2026-11-23: de centrale plek — uitbrengen, centrale versies en spiegel,
  de rol ontwerper op centrale projecten, klantaanpassingen als delta, versiegraaf; twee nieuwe tabellen).
  Daarvoor **`api/v0.31.0`** (2026-11-19: zoektabellen — een `ZoekDefinitie` als inrichting laat de API een
  zoektabel bijhouden voor een lijst binnen één relatie, gesorteerd op één veld; devloop-image 0.34.0).
  Daarvoor **`api/v0.30.1`** (2026-11-18: herstel sorteren bij veel gelijke waarden — index op (waarde,
  entiteit-id), de id volgt de sorteerrichting, met een filter eerst filteren; devloop-image 0.33.1).
  Daarvoor **`api/v0.30.0`** (2026-11-18: zoekprestaties — unieke index niet partieel, GraphQL laadt alleen de
  geselecteerde groepen, omgekeerde relaties per lijst gebundeld, sorteren via een join op de waarde;
  devloop-image 0.33.0). Daarvoor **`api/v0.29.0`** (2026-11-18: sorteren van lijsten in GraphQL, REST-lijsten met vaste volgorde,
  marks zoeksleutel/sorteerbaar naar een index, façade fase 1 en de Lader-naad; devloop-image 0.32.0). Daarvoor **`api/v0.28.0`** (2026-11-18: indexen uit het model, codegen-fix gedeelde enum, validatiefout
  bij type tegenover gegevenstype, melding bij afwijkend kolomtype; devloop-image 0.31.0). Daarvoor **`api/v0.27.0`** (2026-11-14: `keuze` op `POST …/samenvoegen`, 409 `samenhang`;
  devloop-image 0.30.0). Daarvoor **`api/v0.26.0`** (2026-11-14: `POST …/samenvoegen` — branch naar main in één
  transactie, via de render-sidecar; devloop-image 0.29.0). Daarvoor **`api/v0.25.0`** (2026-11-10: `GET …/model/:profiel` via de render-sidecar, één branch
  per ouder + map; devloop-image 0.28.0; 0.28.1 = dezelfde api met studio 0.38.1; 0.28.2 met studio 0.38.2; 0.28.3 met studio 0.38.3; 0.28.4 met studio 0.39.0). Daarvoor **`api/v0.24.0`** (2026-11-10: `GET …/vergelijk` via de render-sidecar en `namens` op het
  operatielog; devloop-image 0.27.0; 0.27.1 = dezelfde api met studio 0.37.0; 0.27.2 met studio 0.37.1; 0.27.3 met studio 0.38.0). Daarvoor **`api/v0.23.0`** (2026-11-10: afgeleide projecten — afsplitsen, basis en herkomst;
  `verwachtLaatsteVolgnummer` op `/ops`; devloop-image 0.26.0). Daarvoor **`api/v0.22.3`** (2026-11-08, patch: de startup-rebuild genereert het
  standaardpakket alleen als het expliciet gegenereerd was — vlag `gegenereerd` op
  `gebouwde_domeinen`; devloop-image 0.25.5; devloop-image 0.25.6 = dezelfde api met studio 0.35.0; 0.25.7 met studio 0.36.0). Daarvoor **`api/v0.22.2`** (2026-11-08, patch: meerregelige beschrijvingen breken het
  gegenereerde Go-commentaar niet meer; devloop-image 0.25.4). Daarvoor **`api/v0.22.1`** (2026-11-08, patch: items-relatie op het item — eigen tabel
  `<item>_<relatie>` en niet meer onder Referentielijst; devloop-image 0.25.2; devloop-image 0.25.3 = dezelfde api met studio 0.34.1). Daarvoor **`api/v0.22.0`** (2026-11-07: de domeinen van het register expliciet — `domeinen`,
  `alle_domeinen`, `precies` op `/admin/rebuild`, `schema_versies.gebouwde_domeinen` voor de
  startup-rebuild, `/admin/wees-tabellen` —, GitAdres naar gegevenstypen, codegen klaar voor
  gegevenstypen uit het model; devloop-image 0.25.0; devloop-image 0.25.1 = dezelfde api met studio 0.34.0). Daarvoor **`api/v0.21.1`** (2026-11-07, patch: vervallen kolommen breken geen insert meer —
  `WithDiscardUnknownColumns`, vervallen NOT NULL nullable —, en de startup-rebuild leest
  `schema_versies` vóór de migratie; devloop-image 0.24.14). Daarvoor **`api/v0.21.0`**
  (2026-11-07: rebuild uit een Studio-project — `POST /admin/rebuild
  {project_id}` met de V3 van de render-sidecar en de herkomst op `schema_versies` —, `GET
  /api/studio/projecten/:id/v3`, en de codegen-weigering van `isMaterieel`/`tijdprecisie` op een
  subtype; devloop-image 0.24.13). Daarvoor **`api/v0.20.0`** (2026-11-06: een volledige PUT op een Studio-project wordt geweigerd
  zolang een andere client bezig is — 409 `project_in_gebruik` —, met een uitzondering voor de
  snapshot van een verbonden tab die bij is; devloop-image 0.24.11). Daarvoor **`api/v0.19.0`** (2026-11-06: projectdiagram als SVG met toegang — `diagram.svg`
  en `views.json` op een Studio-project, soort `svg` bij de gedeelde plaatjes; stap 6 van het
  plan *Eén tekenaar*). Daarvoor **`api/v0.18.0`** (2026-10-31: materieel enkelvoudig met opvolging en `geldigOp`,
  tijdprecisie datum|tijdstip — `date` → `timestamptz` bij het opstarten —, subtype-id in JSON,
  `uuid` uit de Studio in V3/TypeMeta/plat schema, `/api/volgorde`, `/health`, devloop
  startup-rebuild/zelftest/dbproef; devloop-image 0.24.9). Daarvoor **`api/v0.17.0`**
  (2026-10-16: gedeelde plaatjes — tabel `studio_gedeeld_beeld`,
  PNG in MinIO, `/api/studio/projecten/:id/beelden` en openbaar `/api/beeld/<token>.png`).
  Daarvoor **`api/v0.16.0`** (2026-10-15: persoonlijke API-tokens — tabel `gebruiker_token` —,
  `tools/omnium-mcp` met meldingen, projecten en modellen, AI-proxy-instellingen in de
  app-compose). Daarvoor **`api/v0.15.0`** (2026-10-14: domein `meldingen` en `/api/meldingen`, tabel
  `melding_bestand`). Daarvoor **`api/v0.14.0`** (2026-10-14: uitnodigen, vijf rollen en toegang per Studio-project
  — tabellen `studio_project_toegang`, `studio_migraties`, `gebruiker_uitnodiging` en een eenmalige
  toegangsmigratie —, toegangsbeleid fase 1a/1b (PDP en PEP op het leespad), afgeleide relaties
  bij lezen, EUPL-1.2). Daarvoor **`api/v0.13.0`** (2026-10-10: EA-import via de server — node-sidecar uit git —
  en projectinhoud tot 100 MB; geen databasegevolg). Daarvoor **`api/v0.12.0`** (2026-10-08: operatielog, SSE-kanaal, compactie, presence en
  werkruimte voor Studio-projecten; tabellen `studio_project_ops`, `studio_werkruimtes`; geen
  brekende wijzigingen). Daarvoor **`api/v0.11.0`** (2026-10-07: Studio-projecten op de server,
  tabel `studio_projecten`); zie `RELEASE.md`.
- Generator: **`codegen/v0.1.0`**; sindsdien geen release.
- Render-sidecar: **`render/v0.6.1`** (2026-11-30: de code van studio 0.49.0 — profiel Cedar erbij;
  geen wijziging in de routes; image `bitemp-render-svc:0.6.1`), na **`render/v0.6.0`** (2026-11-23: de code van studio 0.48.0 — nieuwe profielversies
  (o.a. Transformatie 1.1.0, Weergave), iconen als SVG; image `bitemp-render-svc:0.6.0`), na **`render/v0.5.1`** (2026-11-18: de code van studio 0.47.0 — eigen lagen van marks;
  geen wijziging in de routes; image `bitemp-render-svc:0.5.1`), na **`render/v0.5.0`** (2026-11-18: de code van studio 0.46.0 — marks in
  `/export/v3` (`marks`, `markContext`) en in het naspelen; image `bitemp-render-svc:0.5.0`), na **`render/v0.4.9`** (2026-11-16: de code van studio 0.45.0 — 27 profielen met
  Simulatiemodel, DMN DRD 1.1.0, Object 1.1.0; image `bitemp-render-svc:0.4.9`), na **`render/v0.4.8`** (2026-11-15: de code van studio 0.44.0 — samenvoegen per veld,
  profielversies BPMN 1.2.0 en 1.1.0; image `bitemp-render-svc:0.4.8`), na **`render/v0.4.7`** (2026-11-14: de code van studio 0.43.0 — packages en bundels
  in vergelijken/samenvoegen; image `bitemp-render-svc:0.4.7`), na **`render/v0.4.6`** (2026-11-14: `keuze` op `/samenvoegen`, samenhang-vangnet,
  sleutel/map/ouder in `/vergelijk`; image `bitemp-render-svc:0.4.6`), na **`render/v0.4.5`** (2026-11-14: `POST /samenvoegen` met naspeel-controle;
  image `bitemp-render-svc:0.4.5`), na **`render/v0.4.4`** (2026-11-14: de code van studio 0.40.0 — BPMN-profiel 1.1.0
  in de bundel; image `bitemp-render-svc:0.4.4`), na **`render/v0.4.3`** (2026-11-12: de code van studio 0.39.0 — profielen met hun
  versie in de bundel, dezelfde tekenaar; image `bitemp-render-svc:0.4.3`), na **`render/v0.4.2`** (2026-11-10: `POST /materialiseer` — één profiel
  nagespeeld, voor `GET …/model/:profiel`; image `bitemp-render-svc:0.4.2`), na **`render/v0.4.1`** (2026-11-10, patch: deterministische mapvolgorde bij het
  naspelen in `/vergelijk` en `/export/v3`; image `bitemp-render-svc:0.4.1`), na **`render/v0.4.0`** (2026-11-10: `POST /vergelijk` voor branch stap 1, eigen
  grens van 32 MB; de tekenaar van studio 0.37.0; image `bitemp-render-svc:0.4.0`), na **`render/v0.3.9`** (2026-11-09: de tekenaar van studio 0.36.0 — tandwiel,
  smallere BPMN-taken; image `bitemp-render-svc:0.3.9`), na **`render/v0.3.8`** (2026-11-08: de code van studio 0.35.0, o.a. de
  domeinafleiding in `/export/v3`; image `bitemp-render-svc:0.3.8`), na **`render/v0.3.7`** (2026-11-08: `/export/v3` met de doelEntiteit-fix van
  studio 0.34.1; image `bitemp-render-svc:0.3.7`), na **`render/v0.3.6`** (2026-11-08: de tekenaar van studio 0.34.0 — leesrichtingspijl
  langs de lijn, een `$ref`-veld toont zijn verwijzing, «gebruikt» naar een items-relatie;
  image `bitemp-render-svc:0.3.6`), na **`render/v0.3.5`** (2026-11-07: `POST /export/v3`, V3 uit een Studio-project
  met de terugreis van de Studio; zustand, zundo en react als devDependencies voor de bundel;
  image `bitemp-render-svc:0.3.5`), na **`render/v0.3.4`** (2026-11-06: de tekenaar van studio 0.32.0 — oude
  generalisaties gevouwen, «gebruikt» uit het veldtype, lijnen spreiden en verschuiven,
  zelf-relatie met associatieklasse; image `bitemp-render-svc:0.3.4`), na
  **`render/v0.3.3`** (2026-11-06: «gebruikt» en de model-migratie van het
  profiel vóór het tekenen, packages met uitwerking; image `bitemp-render-svc:0.3.3`), na
  **`render/v0.3.2`** (2026-11-06: de tekenaar van studio 0.30.0 — «use»-lijnen,
  afgeleide vakken, labeldelen, de kop van de buitenste levenslijn in beeld; image
  `bitemp-render-svc:0.3.2`), na **`render/v0.3.1`** (2026-11-06: labels op dezelfde zijde van een lijn onder
  elkaar, zoals het canvas; image `bitemp-render-svc:0.3.1`), na **`render/v0.3.0`** (2026-11-05: profielvormen van stap 3/4, bouw los van
  web/vite, `data-render-versie` in elke SVG; image `bitemp-render-svc:0.3.0`), na
  **`render/v0.2.0`** (2026-11-05: `taal=studio` met de ene tekenaar) en **`render/v0.1.0`**
  (eerste uitgave, 2026-10-06), zie
  [`DOCKER_RELEASE.md`](DOCKER_RELEASE.md) §4.2a.
- Deze nummers zijn óók de Docker-image-tags (zonder `v`): zie
  [`DOCKER_RELEASE.md`](DOCKER_RELEASE.md).

---

## 7. Meerdere componenten (monorepo)

> Toegevoegd 2026-07-16. De conventie in §1–§6 ging uit van één semver voor "de app".
> De repo bevat in werkelijkheid **meerdere onafhankelijk te versioneren componenten**.

**Belangrijk (git-mechanica):** een git-tag wijst altijd naar een **hele-repo-commit** —
je kunt géén submap taggen. De monorepo-oplossing is een **prefixed tag** per component:
`component/vMAJOR.MINOR.PATCH`. De tag snapshot nog steeds de hele repo; de prefix zégt op
welk component het nummer slaat.

| Component | Map | Bron-van-waarheid | Tag-prefix |
|-----------|-----|-------------------|------------|
| Frontend / **Studio** | `web/vite/` (Studio + inhoud-editor + publicatie + IDE) | `package.json` `"version"` | `studio/` |
| **Backend** (Go API) | Go-code buiten `web/` (`model/`, `handlers/`, `dynql/`, `dbsetup/`, …) | git-tag (evt. later een `VERSION`-bestand) | `api/` |
| **Generator** (codegen) | `cmd/codegen/` | git-tag | `codegen/` |
| **Render-sidecar** | `render-svc/` (+ de tekenaars `web/vite/src/diagramsvg` en `diagramcore/tekenaar`) | git-tag | `render/` |

**Slash, geen hyphen.** We schrijven `studio/v0.4.0`, niet `studio-v0.4.0`. Redenen:
- Git behandelt `/` als ref-hiërarchie (`refs/tags/studio/…`), dus `git tag -l 'studio/*'`
  filtert per component als een map.
- `submap/vX.Y.Z` (slash) is bovendien het formaat dat **Go-module-tooling vereist** voor
  sub-module-tags — relevant in deze Go-monorepo.
- Alternatieven `component@1.2.3` (npm/changesets) en `component-v1.2.3` bestaan, maar slash
  is dominant in monorepos (Go, Nx) en het meest "map-achtig".

Filteren/inspecteren:
```sh
git tag -l 'studio/*'              # alle Studio-releases
git describe --tags --match 'api/*' # dichtstbijzijnde backend-versie vanaf HEAD
```

Componenten bewegen onafhankelijk en mogen op dezelfde óf verschillende commits getagd worden.
Conventional-commit-scopes (`feat(studio):`, `fix(api):`, `feat(codegen):`) maken per-component
filteren en changelog-generatie mogelijk.

**Grandfathered:** de kale tags `v0.2.1` (was de FE-brede release) en `v0.5-fase-4` (v05-generatie)
blijven staan; het prefixed schema geldt vanaf nu.

### 7.1 Retroactieve ankerpunten (2026-07-16)

**Studio (FE)** — logische mijlpalen uit de historie (`git log -- web/vite/src/studio`):

| Tag | Datum | Commit | Mijlpaal |
|-----|-------|--------|----------|
| `studio/v0.1.0` | 2026-06-17 | `baaffae` | Raamwerk: VS Code-schil, activity-registry, eerste activiteiten |
| `studio/v0.2.0` | 2026-07-12 | `78afc70` | Consolidatie fase 0–2: Modelleren-tab-host, projectboom, structuur-undo, shape-editor |
| `studio/v0.2.1` | 2026-07-13 | `b645190` | 07-13-features (Koppelingen-matrix, transformeren-raamwerk) + Prism-fix + versionering-conventie (= bestaande `v0.2.1`) |
| `studio/v0.3.0` | 2026-07-14 | `10c69f9` | Kruisverband grafisch + transformatie-generatoren + state-machine-profiel + beeld-export |
| `studio/v0.4.0` | 2026-07-16 | *bij merge van `feat/formulier-editor-studio`* | Visuele FormulierDefinitie-editor (palette→canvas→preview, DB-save, meervoudigheid/`lijst`, runtime-integratie) |

De anker-datums zijn pragmatisch: `v0.2.1` bundelt enkele 07-13-features die strikt genomen een
minor waren — het nummer stond echter al vast. Nummers mogen bij herziening wijzigen.

**Backend** — `api/v0.5.0` als baseline op `main` (`10c69f9`). Vóór deze baseline: gezamenlijke,
gemengde FE/BE-historie; niet per component te reconstrueren (zie `git log`).

**Generator** — `codegen/v0.1.0` als baseline op `main` (`10c69f9`).

### 7.1a Van git-tag naar Docker-tag

De Docker-image-tag is hetzelfde nummer, zónder component-prefix en zónder `v`:
`studio/v0.6.0` → `markwestbroek/bitemp-viz-frontend:0.6.0`. Elke push zet daarnaast
`latest`. Het volledige beleid staat in [`DOCKER_RELEASE.md`](DOCKER_RELEASE.md).

### 7.2 Release-logs (per component)

- `web/vite/CHANGELOG.md` — FE/Studio (secties per `studio/vX`).
- `RELEASE.md` (repo-root van v06) — backend/overall chronologisch log (bestaand).
- `cmd/codegen/CHANGELOG.md` — generator.

Formaat: [Keep a Changelog](https://keepachangelog.com). Elke tag/Release verwijst naar zijn
changelog-sectie.
