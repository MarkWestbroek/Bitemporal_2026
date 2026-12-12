# Chat Samenvatting

## Metadata

- Datum: 2026-10-07 (start van de sessie; dit deel loopt van begin december tot 13-12-2026)
- Titel: gebruikte-projecten-stempels-release-api-0440
- Bestandstamnaam: 2026-10-07-gebruikte-projecten-stempels-release-api-0440
- Gerelateerde export: ../exports/2026-10-07-gebruikte-projecten-stempels-release-api-0440.md
- Eerder deel van dezelfde sessie (07-10 t/m 02-12): ../exports/2026-10-07-omnium-ui-projectsync-tot-centrale-server.md
- Claude Code-sessie (OMNIUM-UI), samen met de sessies BACKEND, M3-MOF, M2-ELECTRONICA, CODE-PR en FUNDAMENT
- Gerelateerde commits: af370c1e (stempels Studio), d990ea44 (diagram uit gebruikt project), 4243fff4 (release api 0.44.0 / studio 0.65.0 / render 0.6.13)

## Doel

Projecten naast elkaar gebruiken (by reference, zoals de onderdeelbibliotheek), vastleggen wie een
element maakte en wijzigde, en dat samen met de serverkant uitbrengen.

## Beslissingen

- **Gebruikte projecten**: verwijzen naar een ander project zonder kopiëren. Een basisdomein in een
  eigen project heeft een eigen register; gegevenstypen mogen over registers heen gedeeld worden
  (Mark). Fases 0–4: versies uitbrengen en pinnen (api 0.43.0). Daarna een alleen-lezen venster
  voor een diagram uit een gebruikt project (verwijzing `{projectId, profielId, diagramId}`).
- **Stempel** (besluiten Mark 12-12): `aangemaakt` en `gewijzigd` met `{door, namens, via, tijdstip}`
  op Element, Diagram, Map en Kruisverband. Het staat in het projectmetamodel, niet in het M3: het gaat
  over instanties.
- De server bepaalt `door`, `namens` en `tijdstip` uit het token en zijn klok. De Studio leidt de
  stempel af uit de kop van elke operatie (weg b van BACKEND); `via` komt van de client.
- De assistent: `door` = wie op toepassen klikt, `via` = het model. De MCP: `via` = de naam van de client.
- Ongeldige stempels in een snapshot worden weggelaten (geen 422). Lokale stempels blijven bij het uploaden.
- Exporteer project kan zonder bewerkers. De projectbestanden in de repo (publiek) hebben geen stempels.
- **Release**: api en Studio altijd samen uitbrengen zolang de stempels in beide zitten; nooit de
  Studio vóór de api.

## Waarom deze keuze

- De stempel niet in de args van een operatie: zo valt er niets te vervalsen en hoeft de server geen
  modelkennis te hebben.
- Het operatielog is geen archief (compactie na 200 ops), dus herkomst moet in het model zelf.
- Alleen handelingen van een gebruiker tellen. Migraties en afgeleide elementen (`alsAfleiding`)
  stempelen niet, anders zegt de stempel niets.

## Gewijzigde onderdelen

- Bestanden:
  - `studio/sync/stempels.js`: wat inhoud is per soort.
  - `studio/sync/operaties.js`: wanneer: handeling, `alsHandeling`, `alsAfleiding`, voorlopig en vervangen; geneste undo-pauze.
  - `studio/sync/verzender.js`: een batch per werktuig, vervangen na de 201.
  - `diagramcore/inspector/StempelRegels.jsx`.
  - `studio/gebruikt/*`: het venster voor een gebruikt diagram.
- API routes: `POST …/ops` krijgt een batchveld `via` en geeft een kop terug in de 201; `PUT` van een snapshot laat stempels weg die niet kloppen (BACKEND).
- DB/SQL: kolom `studio_project_ops.via` en de tabellen van het domein simulatie (beide automatisch bij de opstart).
- Frontend: de inspector, de eigenschappen van diagram en map, de vraag bij Exporteer project, de assistent.

## Open punten

- Stempels bij een import uit EA overnemen (Author, CreatedDate): later.
- Fases 5 en 6 van gebruikte projecten (naast elkaar bewerken), en gebruiken over instanties heen.
- Mark: `AI_UPSTREAM_KEY_2_VPS` vervangen (de waarde stond eerder leesbaar in tool-uitvoer; niet in deze export).

## Volgende stap

BACKEND bouwt devloop 0.47.0 op 4243fff4 en meldt FUNDAMENT. CODE-PR zet het firmwaremodel in MusicBrain op app.

Geredigeerd in de export:
- 9 IP-adressen;
- een Tailscale-inloglink;
- het e-mailadres van Mark;
- de mailserver (4×);
- de naam van de pc (31×);
- 3 sleutels, al door het exportscript.
