# Voorbeeld: grote ICT-activiteiten van het Rijk (domein `rijksict`)

> 04-12-2026 · sessie BI (Claude), op vraag van Mark · status: werkt lokaal, niet op app

Een klein, losstaand voorbeeld om dashboards mee te laten zien: een tabel met doorklikken,
kengetallen, grafieken, een spider-diagram en kruistabellen, op **echte gegevens**. Aanleiding
was de vraag van BZK naar "Power BI-functionaliteit" (verkenning:
`../plans/2026-12-03 BI-weergaven — componenten en transformatie naar een BI-component (verkenning).md`).

## De gegevens

Bron: de open data van het [Rijks ICT-dashboard](https://www.rijksictdashboard.nl/)
(`https://rijksictdashboard.nl/api/opendata/json`, licentie CC0, vermeld op
[data.overheid.nl](https://data.overheid.nl/dataset/rijks-ict-dashboard)). Op 04-12-2026 bevatte
het bestand 517 ICT-activiteiten van veertien ministeries, waarvan 175 lopend.

De gegevens staan **niet** in de repo: het laadscript haalt ze op. Wat het register bevat is
een momentopname van de dag van laden.

## Het model

Eén entiteit, zes gegevenselementen, vijf enumeraties. Geen verwijzingen naar andere domeinen.

| Gegevenselement | Inhoud | Uit de bron of afgeleid |
|---|---|---|
| `Projectgegevens` | naam, ministerie, organisatie, onderwerp, soort activiteit, startdatum, startjaar, doelstelling, AcICT-advies | bron; `startjaar` afgeleid uit de startdatum |
| `Projectaanpak` | maatwerk, ontwikkelwijze, realisatie, open source | `maatwerk` uit de bron; de rest: zie hieronder |
| `Projectstatus` | status, peildatum | bron |
| `Projectkosten` | geschatte en werkelijke kosten (mln euro), eerste schatting, kostenontwikkeling in %, geschatte einddatum, doorlooptijd en uitloop in maanden, aandeel extern in %, aantal rapportages | laatste rapportage, plus afleidingen |
| `Rapportage` (meervoudig) | per rapportage of herijking: datum, geschatte en werkelijke kosten, geschatte einddatum, reden | bron |
| `Ontwikkelpartij` (meervoudig) | naam, rol, intern of extern | bron |

### Het project is de bron

Het model staat in een eigen Studio-project, **Voorbeeld Rijks-ICT**
(`voorbeeld-rijks-ict.studio-project.json` in deze map: het canonieke model met één diagram
*Overzicht*). De keten is:

```
Studio-project  →  V3-model (export)  →  codegen  →  model/rijksict_*.go
```

- `node scripts/rijksict/maak-project.mjs <bundel> export` schrijft
  `../Model files (V3)/rijksict 2026-12-04 — v3-model.json` uit het project; daarna de codegen
  (CODEGEN §7.5 punt 13). `<bundel>` is `render-svc/dist/studio-profielen.mjs`.
- Gecontroleerd op 04-12: de export van het project geeft na codegen byte-gelijk dezelfde code
  als in `model/` staat, ook in een tweede ronde.
- Het project is eenmalig **gezaaid** uit een geschreven model (`scripts/rijksict/maak-model.mjs`,
  richting `zaai`). Dat script is de herkomst, niet meer de bron: wijzig het model in het project.
- Het projectbestand staat nog op geen enkele server. Importeer het in de Studio, of zet het met
  een API-token neer zoals `docs/demo-project/naar-server.mjs` dat voor Waterstede doet.

### Wat bij het laden wordt afgeleid

De bron is rommelig: vrije tekst, lege velden, rapportages door elkaar. Het laadscript brengt
dat terug tot vaste waarden en leidt een paar getallen af. **Er wordt niets bij verzonnen**;
waar de bron niets zegt, is de waarde `onbekend` of leeg.

| Veld | Regel |
|---|---|
| `ontwikkelwijze` | De bron is een lijst met puntkomma's of vrije tekst. Het script zoekt agile (ook scrum, SAFe), waterval, DevOps en standaard product: precies één → die, meer → `gemengd`, geen → `onbekend` (232 van 517). |
| `soort_activiteit` | De zes waarden van de bron; leeg → `onbekend` (268 van 517). |
| bedragen | De gecorrigeerde kolom van de bron (`… (correct)`) gaat voor de oudere. Afgerond op twee decimalen. |
| `eerste_schatting`, `kostenontwikkeling_pct` | De eerste en de laatste rapportage met een schatting boven nul; het verschil in procenten. |
| `doorlooptijd_maanden` | Van de startdatum tot de laatst geschatte einddatum. |
| `uitloop_maanden` | Van de eerste tot de laatste geschatte einddatum. Negatief = eerder klaar. |
| `aandeel_extern_pct` | Extern personeel als deel van intern plus extern, in de werkelijke kosten van de laatste rapportage die ze noemt. |
| `realisatie` | Naar het aandeel extern: tot en met 33% `overwegend_intern`, vanaf 67% `overwegend_extern`, daartussen `gemengd`, zonder cijfers `onbekend`. Dit is een **eigen indeling**, geen gegeven van het dashboard. |
| `open_source` | Staat niet in de bron. Het veld bestaat en blijft leeg tot iemand het invult. |

De regels staan in `scripts/rijksict/normaliseer.mjs`, met tests in `normaliseer.test.mjs`.

**Let op bij het tonen:** enkele uitschieters zijn echt maar vertekenen een gemiddelde (een
kostenontwikkeling van +16.767%, een geschatte einddatum in 2033 bij een systeem dat tien jaar
in gebruik blijft). Het dashboard toont daarom de uitloop en niet de kostenontwikkeling.

## Laden

Het domein moet in de backend zitten (het zit in `model/`, dus in elke bouw vanaf deze stand).
De tabellen komen er bij de opstart vanzelf bij.

```bash
# vanuit bitemp_register_v06/
node scripts/rijksict/laad-rijksict.mjs --droog                       # tellen, niets schrijven
node scripts/rijksict/laad-rijksict.mjs --naar http://localhost:8082   # 517 registraties, ca. 20 s
node scripts/rijksict/maak-dashboard.mjs --naar http://localhost:8082  # 3 QueryDefinities + het dashboard
```

Tegen een register met login: zet een persoonlijk API-token in `OMNIUM_TOKEN` (of geef met
`--token-env` een andere variabele op). Het account moet mogen registreren.

Beide scripts mogen opnieuw gedraaid worden: wat er al staat wordt overgeslagen (een project op
naam, ministerie en startdatum; een QueryDefinitie en het dashboard op naam). Ze **werken niets
bij**: een project dat in de bron veranderd is, blijft in het register zoals het geladen is.

Daarna: `<register>/viz/react/dashboard.html?dashboard=rijksict`.

### Op een andere instantie: als replay

Voor een instantie waar je niet met een token bij wilt of kunt (app, pf) staan dezelfde
registraties als replay-bestand in `replay files/`:

| Bestand | Inhoud |
|---|---|
| `registraties-replay-init-rijksict-projecten-2026-12-04.json` | 517 registraties, één per project (2,1 MB) |
| `registraties-replay-init-rijksict-dashboard-2026-12-04.json` | 3 QueryDefinities en het dashboard |

```bash
python3 scripts/speel_replay_af.py --host https://<host> --env-file <.env met de admin>   "replay files/registraties-replay-init-rijksict-projecten-2026-12-04.json"   "replay files/registraties-replay-init-rijksict-dashboard-2026-12-04.json"
```

Vereist: een backend met het domein `rijksict` en de tegelvelden `gestapeld` en `vergelijk_met`
(api 0.41.0), en voor de pagina een frontend met kengetal, kruistabel en bladeren (studio 0.57.0).
**Speel elk bestand één keer af**: een replay kijkt niet wat er al staat, een tweede keer geeft
alles dubbel. De bestanden zijn gemaakt met `--replay <bestand>` op de twee scripts hierboven en
bevatten precies de registraties die de scripts anders zelf zouden versturen. De projecten zijn
de stand van de bron op 04-12-2026; opnieuw maken geeft de stand van dat moment.

### Bronvermelding op het dashboard

De beschrijving van het dashboard noemt de bron met het adres en de licentie
(`scripts/rijksict/dashboard-tekst.mjs`); de pagina maakt van een adres in de beschrijving een
link (`web/vite/src/dashboard/tekstMetLinks.js`, alleen http en https, geen HTML uit de tekst).
Het eerste replay-bestand van het dashboard had de bron nog zonder adres. De correctie is een
eigen replay die het naam-voorkomen afvoert en met de nieuwe tekst opvoert:

```bash
node scripts/rijksict/corrigeer-beschrijving.mjs --id <dashboard-id> --rel <rel_id> --replay <bestand>
```

De id's verschillen per instantie (lees ze uit `GET /full/dashboard_definities`). Voor app
(dashboard 1, voorkomen 1) staat hij klaar als
`replay files/registraties-replay-correctie-rijksict-dashboard-bron-app-2026-12-04.json`.
Beproefd op een lege database na het dashboard-replay: HTTP 201, voorkomen 1 afgevoerd,
voorkomen 2 actief, twaalf tegels ongewijzigd, twee links op de pagina.

## Het dashboard

Drie QueryDefinities: `rijksict-projecten` (alles), `rijksict-lopend` (in uitvoering, in
heroriëntatie of nog niet gestart) en `rijksict-bzk-lopend`. Elk document neemt `$limit`,
`$offset` en `$peiltijdstip` aan.

| Tegel | Weergave |
|---|---|
| Lopende activiteiten; geschatte kosten; gemiddelde uitloop; gemiddeld aandeel extern | vier kengetallen, de eerste twee met het verschil t.o.v. een maand geleden |
| Activiteiten per ministerie, naar status | gestapelde staaf |
| Lopend: maatwerk of niet | taart |
| Lopend: geschatte kosten per ministerie | staaf (som) |
| Ministerie tegen ontwikkelwijze | kruistabel |
| Wie doet het werk: ministerie tegen realisatie | kruistabel |
| Gemiddelde uitloop per soort activiteit | radar (spider-diagram) |
| Gestarte activiteiten per jaar, maatwerk of niet | lijn |
| Lopende activiteiten van BZK | tabel; de naam klikt door naar het project in INHOUD |

## Wat hiervoor in de dashboardpagina is veranderd

- **Tegels lezen alle pagina's** (`web/vite/src/dashboard/rijen.js`). Een GraphQL-lijst geeft
  hooguit 100 rijen per aanroep; alleen al "lopend" is 175. De tegel bladert nu door met
  `$limit` en `$offset`, tot hooguit 2000 rijen (daarboven een melding in de tegel). Een tegel
  met een eigen `limit` van hooguit 100 blijft één aanroep. Een document dat niet bladert geeft
  de eerste pagina: dat is te zien aan een pagina die gelijk begint als de vorige.
- **Categorieën die allemaal getallen zijn staan oplopend** (jaartallen op een tijdas).
- **Kommagetallen in een tabel** staan in Nederlandse notatie met hooguit twee decimalen.

## Getest

Lokaal, 04-12-2026, backend uit de worktree op een eigen poort. Het laden met de scripts zonder
login, de replays met login aan:

- Unittests: 9 op de normalisatie, 28 op het dashboard (waarvan 7 op het bladeren).
- Laden: 517 van 517 projecten opgevoerd (6323 wijzigingen) in ongeveer 20 seconden, geen
  enkele geweigerd. Een tweede keer draaien: 0 opgevoerd, 517 overgeslagen.
- Dashboard: twaalf tegels, zonder fouten in de console, geladen in ongeveer 4 seconden.
  175 lopende activiteiten, 9.280 mln euro geschatte kosten.

- Replays: beide bestanden afgespeeld met `speel_replay_af.py` op een **lege database**, met login
  aan en ingelogd als admin: 521 van 521 registraties HTTP 201, in 27 seconden. Daarna 517
  projecten en `rijksict-lopend` zonder login op te vragen (175 rijen over twee pagina's).

**Niet getest:** met een API-token; op app; een verschil t.o.v. een eerder
moment met echte historie (lokaal loopt de registratietijd niet met de klok mee, dus de tegel
toont "gelijk"); het bewerken van een project in INHOUD; `go test ./...` (alleen `./model`).

## Grenzen en wat nog kan

- **Optellen gebeurt in de browser.** Het dashboard haalt per tegel alle rijen op (vier tegels
  elk 517 projecten). Dat gaat hier goed; bij tienduizenden rijen niet. Optellen op de server
  blijft de volgende stap (verkenning §6).
- **Enumwaarden staan er zoals ze zijn opgeslagen** (`in_uitvoering`, `overwegend_extern`). Een
  leesbaar label per waarde is er nog niet.
- **Het verloop per project** (de rapportages) zit in het register maar nog niet in een tegel:
  een lijn van de schatting per rapportagedatum, op de detailpagina van een project.
- **Materiële tijd** is niet gebruikt: een rapportage is hier een rij met een datum. Het had
  ook een materieel gegevenselement kunnen zijn (de schatting *geldt* vanaf de rapportagedatum).
- **Bijwerken** uit een nieuwere versie van de bron: het laadscript voert alleen op.
