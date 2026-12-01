# Centrale server — openen en branchen vanaf elke instantie (plan)

**Datum:** 30-11-2026 · **Vraag van:** Mark · **Status:** stap 1 t/m 5 en het vinkje van stap 6 uitgebracht (api 0.36.0, studio 0.50.0, 30-11); pf is aan app gekoppeld (30-11, §6c); het beheer op de centrale (rest van stap 6) is uitgebracht (01-12: api 0.37.0, studio 0.51.0)

Vervolg op [Sidecar-project — weergaven en starten uit het project](<2026-11-21 Sidecar-project — weergaven en starten uit het project (voorstel).md>) §8
en [ADR-0003](../architectuur/adr/0003-centrale-plek-leestoken-vastpinnen.md).

## 1. De vraag

Er zijn drie instanties van Omnium: app, pf en Fundament (tijdelijk). Mark wil dat een gebruiker
van elke instantie een model op één centrale server kan openen en er een branch van kan maken,
als hij daar recht op heeft. Die branch blijft op de centrale. Gebruikers krijgen daarvoor naast
een naam een instantie: de server waar ze "leven". (In de vraag heette dat "organisatie"; Mark koos
30-11 het woord **instantie**, omdat "omgeving" al bij het uitrollen wordt gebruikt.)

## 2. Keuze: openen op de centrale, niet syncen tussen servers

| | Wat het is | Oordeel |
|---|---|---|
| A | Elke instantie synct haar projecten naar de centrale | **Niet doen.** Hetzelfde model staat dan op twee servers; botsingen tussen servers oplossen is een eigen, zwaar onderwerp. |
| B | Elke instantie opent en bewerkt een project dat op de centrale staat | **Dit plan.** Het model staat op één plek. De instantie is de deur, niet de opslag. |

B past bij het besluit van 21-11: centraal op één server, de centrale is app.

## 3. Wat er al is

- Een instantie kent de centrale via `CENTRAAL_URL` en `CENTRAAL_TOKEN` (`handlers/studio_centraal.go`).
  Dat is alleen-lezen, alleen voor uitgebrachte versies, en met één token per instantie: de
  centrale ziet de instantie, niet de persoon.
- Samenwerken op één server: operatielog, live kanaal (SSE), werkruimte per gebruiker.
- Branches met versiegraaf, afsplitsen en terugmergen.
- Rechten per project op gebruikersnaam (`studio_project_toegang.subject`, `studio_projecten.eigenaar`).

## 4. Ontwerp

### 4.1 Instantie bij de gebruiker

Op de eigen instantie verandert niets: anna blijft `anna`. Op de centrale heet zij `anna@pf`.
Een `@` mag niet in een gewone gebruikersnaam, dus zo'n naam botst nooit met een lokaal account
van de centrale. De tabellen voor eigenaar, toegang en werkruimte kunnen deze namen zonder
schemawijziging aan.

De naam van de instantie (`INSTANTIE_NAAM`, bv. `pf`): kleine letters, cijfers en koppeltekens.

### 4.2 De instantie staat in voor haar gebruikers

Geen dubbele accounts en geen wachtwoorden op de centrale. De instantie geeft een **instantiebewijs**
af: een kort geldig, ondertekend bericht "dit is anna van pf, rol modelleur, bedoeld voor deze
centrale". De centrale kent de publieke sleutel van elke instantie en controleert de handtekening.

- Vorm: een JWT met een Ed25519-handtekening, voorvoegsel `omi_` (naast `omt_` voor persoonlijke tokens).
- Hooguit tien minuten geldig, want een bewijs is niet in te trekken. De Studio vraagt op tijd een nieuw.
- Gebonden aan het adres van de centrale: een bewijs voor de ene server werkt niet op een andere.
- De centrale kent de instanties uit `CENTRAAL_INSTANTIES="pf=<sleutel>:modelleur;fundament=<sleutel>:lezer"`.
  Een fout in die waarde betekent: geen enkele instantie wordt vertrouwd.

### 4.3 Rechten in twee lagen

Een lokale beheerder kan iedereen elke naam en rol geven. De centrale kan dat niet controleren en
legt daarom een plafond op.

1. **Plafond per instantie** (centrale beheerder): de hoogste rol die iemand van die instantie
   op de centrale kan hebben. Hooguit ontwerper; bouwer en beheerder bestaan op de centrale alleen
   als eigen account.
2. **Recht per project** (centrale beheerder of eigenaar van het project): een toegangsrij voor
   `anna@pf` of voor de hele instantie (`*@pf`).
3. **Wie mag naar de centrale** (lokale beheerder): een permissie per lokale gebruiker. Zonder die
   permissie geeft de instantie geen bewijs af. Dit is de "permissie voor de centrale server naast
   de lokale" uit de vraag.

De toegangsrij `*` (iedereen die is ingelogd) geldt op de centrale alleen voor de eigen accounts,
niet voor gebruikers van een andere instantie.

### 4.4 De Studio opent een project op de centrale

De browser praat rechtstreeks met de centrale (besluit Mark 30-11), met het bewijs in de `Authorization`-header. De
eigen instantie hoeft het verkeer dan niet door te geven (het live kanaal is een lange verbinding).
De centrale staat de adressen van de bekende instanties toe (CORS).

In de Studio: *Project → Open van de centrale…* toont de projecten waar je bij mag. Een centraal
project draagt een herkenbaar teken in de titelbalk. Afsplitsen maakt een branch op de centrale,
met `anna@pf` als eigenaar.

### 4.5 Versieverschil tussen instanties

Dit is het grootste risico. Fundament loopt soms releases achter op app. Een oudere Studio kent
nieuwe bewerkingen of profielversies niet en zou een centraal project kunnen beschadigen.

De Studio stuurt haar versie mee. De centrale vergelijkt die met de laagste versie die mag
schrijven en biedt een te oude Studio alleen-lezen aan, met een melding. Lezen blijft werken zolang
het werkbestand leesbaar is.

## 5. Stappen

| # | Stap | Stand |
|---|---|---|
| 1 | **Instantiebewijs**: maken, controleren, vertrouwde instanties lezen, naam op de centrale, rol aftoppen. Zuivere functies met tests; nog nergens aangesloten. `middleware/instantiebewijs.go` | op main (30-11) |
| 2 | **De centrale accepteert een bewijs**: de middleware herkent `omi_` en maakt er `anna@pf` met de afgetopte rol van, zonder opzoeken in het register en **alleen op `/api/studio/projecten/…`**. De projectrechten kennen `anna@pf` en `*@pf`. Geen nieuwe projecten, wel branches. CORS voor de opgegeven origins, zonder cookies. Hulpprogramma `cmd/instantiesleutel`. `middleware/instantiebewijs_toegang.go` | op main (30-11), nagekeken door BACKEND |
| 3 | **De instantie geeft een bewijs af**: `INSTANTIE_NAAM` en `INSTANTIE_SLEUTEL`, de permissie "mag naar de centrale" per gebruiker (`PUT /api/gebruikers/:id/centraal`, tabel `gebruiker_centraal`), `GET /api/centraal/toegang` en `POST /api/centraal/bewijs` (vijf minuten geldig, alleen met de login-cookie). `middleware/instantiebewijs_uitgifte.go`, `gebruikers/centraal.go` | gebouwd (30-11), keten beproefd met twee servers |
| 4 | **Studio**: *Project → Open van de centrale…*, werken en branchen op de centrale, het bewijs op tijd vernieuwen, het live kanaal met `fetch`. `studio/sync/centrale.js`, `studio/sync/sseStroom.js`, routering in `studio/activities/projectSync.js` | gebouwd (30-11), beproefd in een browser met twee servers |
| 5 | **Versiebewaking**: te oude Studio = alleen-lezen. De Studio stuurt `X-Omnium-Studio` mee; de centrale vergelijkt met `CENTRAAL_MIN_STUDIO` en topt de rol af op lezer. `middleware/studio_versiebewaking.go` | gebouwd (30-11), beproefd met twee servers |
| 6 | **Beheer**: op de centrale de instanties en hun plafond in een scherm (nu een omgevingsvariabele); lokaal wie naar de centrale mag. | uitgebracht (30-11): het vinkje *naar de centrale* in Gebruikers. Gebouwd (30-11): op de centrale het blok *Instanties* in Gebruikers en `naam@instantie` / *+ iedereen van …* in het toegangspaneel (`GET /api/centraal/instanties`). De instanties en hun plafond wijzig je nog in de configuratie van de server, niet in een scherm |

Stap 2 en 3 raken de api (BACKEND meekijken); stap 4 en 5 de Studio. Geen van de stappen vraagt
een rebuild. Stap 3 en 6 vragen een kleine schemawijziging (permissie per gebruiker; later een
tabel voor instanties).

## 6. Besluiten en open punten

Besloten door Mark op 30-11:

- **De centrale is app** (zoals op 22-11). De gebruikers van app zijn op de centrale dus "lokaal".
- **Rechtstreeks**: de browser praat zelf met de centrale (§4.4).
- **Het woord is "instantie"**, in de Studio en in de code.

- **Plafond hooguit ontwerper.** Bouwer en beheerder bestaan op de centrale alleen als eigen account.
- **Alleen branches.** Een gebruiker van een andere instantie maakt op de centrale geen nieuw
  project; later kan dat per instantie worden toegestaan.

Bij het bouwen van stap 2 erbij gekomen (bevestigd door Mark 30-11):

- **Alleen de Studio-projecten.** Het bewijs geldt niet voor het register, de gebruikers, de
  meldingen of andere routes van de centrale. Anders zou een lezer van pf het register van app
  kunnen lezen.
- **De rij `*` (iedereen) geldt alleen voor eigen accounts.** Voor een hele instantie is er `*@pf`.
- **De eigenaar van een branch beheert hem volledig**, ook als dat een gebruiker van een andere
  instantie is: verwijderen en toegang geven, ook aan `*` of een andere instantie.

Bij het bouwen van stap 3 gekozen (bevestigd door Mark 30-11):

- **Een bewijs alleen met de login-cookie**, niet met een persoonlijk token. Een token dat uitlekt,
  reikt dan niet tot de centrale. De MCP-server kan daardoor nog niet bij centrale projecten.
- **De permissie is plumbing** (tabel `gebruiker_centraal`), geen gegeven in het register: geen
  geschiedenis en geen rebuild. Na een herbouw van de gebruikers vervallen de permissies.
- **Het bewijs geldt vijf minuten.** Ontnemen van de permissie werkt dus binnen vijf minuten.

Voor stap 4: de Studio vraagt `GET /api/centraal/toegang` (tonen of niet) en vernieuwt het bewijs
ruim voor `verloopt`.

Aandachtspunt voor stap 4: het live kanaal (`EventSource`) kan geen `Authorization`-header
meesturen. De Studio leest het kanaal voor een centraal project dan met `fetch` als stroom, of
valt terug op pollen.

## 6a. Hoe stap 4 werkt, en wat nog niet

Het open project draagt zelf waar het staat (`project.opCentrale`). Elke aanroep voor dat project
gaat dan naar de centrale, met het bewijs in de header en zonder cookies; al het andere blijft bij
de eigen server. De keuze zit op één plek (`roep` in `projectSync.js`), dus opslaan, operaties,
werkruimte, toegang, verschil met MAIN en samenvoegen werken zonder eigen code. Het bewijs staat
alleen in het geheugen van de tab en wordt een minuut voor het verloopt vernieuwd.

Grenzen van deze stap:

- **Wat de eigen server met het project doet, werkt niet voor een project op de centrale**: een
  rebuild uit het Studio-project, de werkplaats, de EA-import via de server en *Breng versie uit…*
  (de laatste twee weigert de centrale op de rol). De Studio verbergt die menu-items nog niet.
- **Gedeelde plaatjes** van een centraal project staan op de centrale, op haar adres.
- **De MCP-server** kan er niet bij (geen bewijs met een persoonlijk token, stap 3).
- De versiebewaking is stap 5 (§6b).
- Hetzelfde project-id op de eigen server én op de centrale kan in één browser maar één keer open
  staan; de werkkopie in de browser hoort bij het id.

## 6b. Hoe stap 5 werkt

De beheerder van de centrale zet `CENTRAAL_MIN_STUDIO=0.50.0`: de laagste Studio-versie die mag
schrijven. De Studio stuurt bij elk verzoek aan de centrale haar versie mee. Is die lager, of
ontbreekt zij, dan telt de gebruiker voor dat verzoek als **lezer**. Daaruit volgt alles: geen
operaties, geen snapshot, geen branch, geen samenvoegen, geen toegang wijzigen, niet verwijderen.
Lezen blijft werken. De centrale zegt in een antwoordheader welke versie nodig is; de Studio meldt
dat één keer en toont het in het menu bij het project.

- Zonder `CENTRAAL_MIN_STUDIO` is er geen bewaking. Een waarde die geen versie is, maakt alles
  alleen-lezen (de opstartregel meldt `FOUT`).
- De bewaking geldt alleen voor gebruikers van een andere instantie. De Studio van de centrale
  zelf wordt met haar API uitgerold.
- Het is een vangnet tegen ongelukken, geen beveiliging: de Studio meldt zelf haar versie.
- Wat een lezer mag, mag een te oude Studio ook: de eigen werkruimte (tabs) bewaren en een
  gedeeld plaatje maken. Dat raakt de inhoud van het project niet.
- De beheerder verhoogt het minimum met de hand, als een release iets toevoegt dat een oudere
  Studio niet aankan (een nieuwe bewerking, een hogere formaatversie van het werkbestand).

## 6c. Stand van de koppeling (30-11)

pf is als instantie `pf` gekoppeld aan app, de centrale, met plafond ontwerper (Mark 30-11). BACKEND
heeft pf bijgewerkt (api 0.36.0, studio 0.50.1), het sleutelpaar op de server van pf gemaakt en de
variabelen in de `.env` van beide servers gezet. De compose-bestanden geven ze door
(`deploy/vps/`, AUTH_DEVELOPER_GUIDE §11).

- Gecontroleerd: de opstartregels op app en pf; de CORS-regels van app voor het adres van pf; een
  vals bewijs geeft 401.
- Beproefd door Mark (30-11): op pf het vinkje gezet, op app toegang gegeven aan `mark@pf`, en het
  project (Waterstede) staat op pf in *Open van de centrale…*.
- Bevinding van die proef: op de centrale zie je `mark@pf` niet bij Gebruikers, het toegangspaneel
  waarschuwde bij `mark@pf`, en `*@pf` was niet in te typen (een `*` wordt meteen "iedereen").
  Daarvoor is de rest van stap 6 gebouwd.
- `CENTRAAL_MIN_STUDIO` staat nog niet op app; Mark koos 0.50.0 (30-11), BACKEND zet het na zijn
  eigen akkoord.
- Fundament is niet gekoppeld.

## 7. Risico's

- **Vertrouwen**: wie de sleutel van een instantie heeft, kan elke gebruiker van die instantie
  zijn. De sleutel hoort in het geheimenbeheer van de instantie; het plafond beperkt de schade.
- **Afhankelijkheid**: ligt de centrale plat, dan kan niemand bij de centrale modellen. Lokale
  projecten blijven werken.
- **Klokverschil**: een bewijs leeft kort; de centrale rekent met een halve minuut speling.
