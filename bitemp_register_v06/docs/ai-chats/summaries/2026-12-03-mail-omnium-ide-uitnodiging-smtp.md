# Chat Samenvatting

## Metadata

- Datum: 2026-12-03 / 04
- Titel: Mail op omnium-ide.nl — uitnodigingen vanuit de Studio per mail (Claude-sessie OMNIUM-MAIL)
- Bestandstamnaam: 2026-12-03-mail-omnium-ide-uitnodiging-smtp
- Gerelateerde export: `../exports/2026-12-03-mail-omnium-ide-uitnodiging-smtp.md` (geredigeerd, zie de kop daar)
- Gerelateerde branch/commit: `main` — `edaf7fea` (SMTP in de app-compose + docs), `be16713e` (mailtekst)

## Doel

De uitnodiging voor Omnium Studio rechtstreeks vanuit de Studio per mail versturen op
app.omnium-ide.nl. De code kon het al (zodra `SMTP_HOST` gevuld is); er ontbrak een mailbox
`noreply@omnium-ide.nl` en de SMTP-instellingen op app.

## Beslissingen

- **Mail via het Quickhost-Plesk-pakket**, niet via een mailpakket van mijn.host. Het is gratis en
  pf verstuurt al via dezelfde server. De DNS van omnium-ide.nl blijft bij mijn.host.
- Mailbox `noreply@` voor de app; `mark@` is een forwarder (was de gratis forwarding van mijn.host,
  die stopt bij de MX-wissel).
- DNS bij mijn.host: MX `cordelia.exsilia.net`, SPF `v=spf1 include:_spf.exsilia.net ~all`, DKIM
  als TXT op `default._domainkey`, DMARC eerst `p=quarantine` en na een geslaagde test terug naar
  `p=reject; sp=reject`. De A-records (website, `app`) wijzen naar de VPS en blijven zo.
- `SMTP_HOST=cordelia.exsilia.net`, niet `mail.omnium-ide.nl`: dat wijst naar de VPS en de
  mailserver heeft er geen certificaat voor (`*.exsilia.net` klopt wel).
- Uitrol zonder `update.sh`: alleen de compose vervangen en de api-container opnieuw aanmaken, zodat
  er geen nieuwe images meekomen.
- De mail noemt de uitnodiger bij de **weergavenaam** van het account, met de gebruikersnaam als
  terugval. Het wijzigen van een weergavenaam is als vraag naar BACKEND (routes) en OMNIUM-UI
  (veld in de Studio) gegaan; BACKEND bouwde `PUT /api/gebruikers/:id/weergavenaam` en
  `PUT /api/auth/weergavenaam` voor api 0.40.0.

## Waarom deze keuze

Quickhost kost niets extra en het patroon was bewezen op pf; het vraagt alleen eenmalig handwerk in
de DNS omdat de nameservers bij mijn.host blijven. Een eigen mailserver op de VPS is nooit een optie
geweest (reputatie/spam). mijn.host heeft wel een API (Bearer-token met rechten per onderdeel), maar
de records zijn met de hand in het paneel gezet; er is geen token uitgegeven.

## Gewijzigde onderdelen

- Bestanden: `deploy/vps/docker-compose.vps.yml` (SMTP_* doorgegeven uit `/srv/omnium/.env`,
  standaard afzendernaam "Omnium Studio", HELO `app.omnium-ide.nl`), `docs/VPS_DEPLOYMENT.md`
  (inrichting beschreven), `gebruikers/uitnodiging.go` + `uitnodiging_test.go`.
- API routes: geen nieuwe in deze sessie (de weergavenaam-routes zijn van BACKEND).
- DB/SQL: geen.
- Frontend: geen.

Gevonden fout: de vervaldatum in de uitnodigingsmail zei **altijd "januari"**. De Go-layout
`"2 januari 2006 15:04"` drukt het woord "januari" letterlijk af (Go kent alleen Engelse
maandnamen), en de tijd stond in UTC. Hersteld met `datumTijdNL` (Nederlandse maandnaam,
Europe/Amsterdam) en `import _ "time/tzdata"`, omdat de alpine-image geen tijdzonedatabase heeft.

Valkuil bij de DNS: de DKIM-waarde uit Plesk is een hele zoneregel
(`default._domainkey.<domein>. IN TXT "..."`). In het paneel van mijn.host hoort alleen
`default._domainkey` in het veld Naam en alleen `v=DKIM1; p=…;` in Content; een leeg naamveld
betekent het hoofddomein (`@`).

## Open punten

- De herstelde mailtekst komt pas op app met de api-image van 0.40.0; tot dan zegt de mail "januari".
- Weergavenaam invullen zodra 0.40.0 en het veld in de Studio er zijn.
- De testuitnodiging uit deze sessie intrekken als die niet gebruikt wordt.

## Volgende stap

Na de uitrol van api 0.40.0 een uitnodiging sturen en nakijken dat de maand, de tijd en de naam van
de uitnodiger kloppen.
