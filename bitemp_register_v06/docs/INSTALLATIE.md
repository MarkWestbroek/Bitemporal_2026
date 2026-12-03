# Omnium zelf installeren

Deze handleiding is voor een beheerder die Omnium Studio met het bitemporele register op een eigen
server wil draaien. Je hebt er de broncode niet voor nodig: alles draait uit kant-en-klare images
met Docker Compose. Reken op een half uur voor de eerste installatie.

De stappen zijn op 3 december 2026 van begin tot eind beproefd op een lege Compose-omgeving
(installeren, inloggen, back-up maken en terugzetten), met de images `bitemp-go-api` 0.37.0 en
`bitemp-viz-frontend` 0.53.0. Wat niet beproefd is, staat erbij.

Het runbook van de eigen omgeving van de maker staat in [VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md);
dat is uitgebreider en gaat ook over DNS, een firewall en het inrichten van een kale server.

## 1. Wat je krijgt

| Onderdeel | Image | Rol |
|---|---|---|
| `frontend` | `markwestbroek/bitemp-viz-frontend` | Omnium Studio (nginx); stuurt `/api` door naar de API |
| `api` | `markwestbroek/bitemp-go-api` | het register, REST en GraphQL, gebruikers en projecten |
| `render-svc` | `markwestbroek/bitemp-render-svc` | tekent diagrammen als SVG voor de API |
| `postgres` | `postgres:16-alpine` | de database |
| `minio` | S3-opslag, zie §3 | bestanden van de Studio |

Alleen de frontend luistert, en alleen op de server zelf (`127.0.0.1:8083`). Je zet er zelf een
reverse proxy met HTTPS voor (§5). De database en de opslag zijn van buiten niet bereikbaar.

## 2. Wat je nodig hebt

- Een Linux-server met een x86-64-processor. De images bestaan alleen voor `linux/amd64`.
- Docker met Compose (`docker compose version` geeft v2 of hoger).
- Een domeinnaam die naar de server wijst, en een reverse proxy die HTTPS regelt. Zonder HTTPS
  kun je niet ingelogd blijven: de inlogcookie is alleen voor HTTPS (`COOKIE_SECURE`).
- Twee bestanden uit de repository, uit `bitemp_register_v06/deploy/vps/`:
  `docker-compose.vps.yml` en `.env.example`.

Eén installatie per server: de containers hebben vaste namen (`bitemp-go-api-06` enzovoort), dus
een tweede kopie van deze Compose-file op dezelfde machine botst.

## 3. Let op: het MinIO-image

De Compose-file gebruikt standaard `minio/minio:latest`. **Dat image is op 3 december 2026 niet
meer op te halen** (`pull access denied`, ook voor `minio/mc` en de variant op quay.io). Een
server die het image nog heeft, blijft werken; een nieuwe installatie strandt hierop.

Zet daarom in `.env` een image dat je wel kunt ophalen:

```bash
MINIO_IMAGE=coollabsio/minio:latest
```

Met dit image is de installatie hieronder beproefd: de opslag start, wordt gezond en de API maakt
er zijn bucket in aan. Het is een heruitgave van MinIO door een andere partij; beoordeel zelf of
je die vertrouwt. Omnium praat het S3-protocol, dus een andere S3-opslag zou ook moeten kunnen.
Dat is niet beproefd, en de Compose-file gaat uit van een image dat zich als MinIO gedraagt
(startcommando `server /data`, gezondheidscontrole met `mc`).

## 4. Installeren

Maak een map en zet de twee bestanden erin. De naam van de map wordt de naam van het
Compose-project en komt terug in de namen van de volumes; hieronder is dat `omnium`.

```bash
sudo mkdir -p /srv/omnium && sudo chown "$USER" /srv/omnium && cd /srv/omnium
# kopieer docker-compose.vps.yml en .env.example hierheen
cp .env.example .env && chmod 600 .env
```

Vul `.env` in. Vijf waarden zijn verplicht en moeten geheim en verschillend zijn; zonder start de
stack niet:

| Variabele | Waarvoor |
|---|---|
| `POSTGRES_PASSWORD` | wachtwoord van de database |
| `MINIO_SECRET_KEY` | wachtwoord van de bestandsopslag |
| `JWT_SECRET` | sleutel waarmee inlogsessies worden ondertekend |
| `ADMIN_PASSWORD` | wachtwoord van de eerste beheerder |
| `ADMIN_DROP_PASSWORD` | extra wachtwoord voor het leegmaken van tabellen (staat uit, maar is verplicht) |

```bash
for i in 1 2 3 4 5; do openssl rand -base64 30 | tr -d '/+=$'; done   # vijf geheimen
```

Gebruik geen `$` in een wachtwoord: Compose leest dat als een variabele.

Zet verder in `.env`:

| Variabele | Waarde |
|---|---|
| `MINIO_IMAGE` | zie §3 |
| `ADMIN_USERNAME` | de naam van de eerste beheerder |
| `STUDIO_BASIS_URL` | het adres van jouw installatie, bijvoorbeeld `https://omnium.voorbeeld.nl`. Uitnodigingslinks beginnen hiermee; zonder deze regel wijzen ze naar de omgeving van de maker |
| `API_IMAGE`, `FRONTEND_IMAGE`, `RENDER_IMAGE` | bij voorkeur een versienummer in plaats van `latest`, bijvoorbeeld `markwestbroek/bitemp-go-api:0.37.0`. Dan bepaal je zelf wanneer je bijwerkt en kun je terug |

Starten:

```bash
docker compose -f docker-compose.vps.yml pull postgres api render-svc frontend
docker compose -f docker-compose.vps.yml up -d
docker compose -f docker-compose.vps.yml ps
```

`postgres`, `minio` en `render-svc` horen na een halve minuut `healthy` te zijn; `api` en
`frontend` `Up`. Controleer daarna:

```bash
curl -s http://127.0.0.1:8083/version                                  # {"build_time":…,"commit":…}
curl -sI http://127.0.0.1:8083/viz/react/studio.html | head -1         # HTTP/1.1 200 OK
docker logs bitemp-go-api-06 2>&1 | grep -E "Admin-gebruiker|MinIO"
```

In het log staat `Admin-gebruiker '<naam>' aangemaakt` en `MinIO verbonden`. De database, de
tabellen en de bucket maakt de API bij de eerste start zelf aan. De stap met `minio-init` uit
oudere beschrijvingen is niet nodig.

Na de eerste start mag `ADMIN_PASSWORD` uit `.env`: de beheerder wordt alleen aangemaakt als hij
nog niet bestaat.

## 5. HTTPS ervoor

Zet een reverse proxy voor `127.0.0.1:8083`. Met Caddy is dit genoeg; het certificaat regelt Caddy
zelf, mits het domein naar de server wijst en poort 80 en 443 open staan:

```caddyfile
omnium.voorbeeld.nl {
    reverse_proxy 127.0.0.1:8083
}
```

Open daarna `https://omnium.voorbeeld.nl/viz/react/studio.html` en log in als de beheerder. Blijf
je na verversen ingelogd, dan klopt het.

Deze stap is in de proef van 3 december niet meegenomen (die draaide zonder domein). De maker
gebruikt Caddy op deze manier; zijn volledige configuratie staat in `deploy/vps/Caddyfile`.

## 6. Wat standaard uit staat

- **AI-hulp.** Uit zolang `AI_UPSTREAM_KEY` leeg is. Gebruikers kunnen wel een eigen sleutel in hun
  browser zetten; die gaat dan rechtstreeks naar de AI-dienst, niet via jouw server.
- **E-mail.** De Compose-file geeft geen mailserver door. Een uitnodiging stuurt dus geen mail: de
  link verschijnt in het scherm van wie uitnodigt. Uitnodigen helemaal uit: `UITNODIGEN_ENABLED=false`.
- **Koppeling met een centrale server.** Uit zolang de `CENTRAAL_*`-variabelen leeg zijn. Je
  installatie werkt op zichzelf en neemt met niets contact op.
- **Toegangsbeslissingen met Open FTV.** Alleen met `--profile authz`; niet nodig voor de Studio.

Er is geen licentiesleutel en geen activatie.

## 7. Back-up en terugzetten

Alles wat je moet bewaren staat op drie plekken: de database, de bestandsopslag en `.env`.

```bash
cd /srv/omnium && set -a && . ./.env && set +a
# database
docker compose -f docker-compose.vps.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "${POSTGRES_DB:-bitemp_go_db_v06}" -Fc > postgres.dump
# bestandsopslag (het volume heet <mapnaam>_bitemp_minio_data)
docker run --rm -v omnium_bitemp_minio_data:/data:ro -v "$PWD":/out alpine:3.21 \
  tar czf /out/minio.tgz -C /data .
```

Bewaar `postgres.dump`, `minio.tgz` en `.env` op een andere machine. Het script
`deploy/vps/backup.sh` doet hetzelfde, met een bewaartermijn, en is bedoeld voor een nachtelijke
taak; het gaat uit van de map `/srv/omnium`.

Terugzetten van de database:

```bash
docker compose -f docker-compose.vps.yml exec -T postgres \
  pg_restore -U "$POSTGRES_USER" -d "${POSTGRES_DB:-bitemp_go_db_v06}" --clean --if-exists < postgres.dump
```

Het maken en terugzetten van de databasedump is beproefd. Het terugzetten van `minio.tgz` (uitpakken
in het volume terwijl `minio` stilstaat) is niet beproefd.

## 8. Bijwerken en terug

Zet in `.env` de nieuwe versienummers en haal ze op:

```bash
docker compose -f docker-compose.vps.yml pull api render-svc frontend
docker compose -f docker-compose.vps.yml up -d api render-svc frontend
curl -s http://127.0.0.1:8083/version
```

Maak eerst een back-up. De database en de opslag blijven staan. Terug naar de vorige versie: zet de
oude versienummers terug in `.env` en draai dezelfde twee regels. Of een release een wijziging van
het databaseschema of een extra stap vraagt, staat in de releasemelding van die versie; lees die
voor je bijwerkt.

De versienummers staan in de repository: `bitemp_register_v06/web/vite/CHANGELOG.md` voor de Studio
en de git-tags `api/v…`, `studio/v…` en `render/v…`. De afspraken over images en tags staan in
[DOCKER_RELEASE.md](DOCKER_RELEASE.md).

## 9. Als het niet werkt

| Wat je ziet | Oorzaak |
|---|---|
| `… ontbreekt in .env` bij het starten | een van de vijf verplichte geheimen is leeg |
| `pull access denied for minio/minio` | zie §3 |
| inloggen lukt, maar na verversen ben je uitgelogd | je gebruikt geen HTTPS (§5) |
| `502` op `/api/…` vlak na het bijwerken | de API start nog; wacht een halve minuut en kijk in `docker logs bitemp-go-api-06` |
| een wachtwoord met `$` werkt niet | Compose leest `$` als variabele; kies een wachtwoord zonder |
| uitnodigingslinks wijzen naar een ander adres | `STUDIO_BASIS_URL` ontbreekt in `.env` |

Meer valkuilen, met hun achtergrond, staan in [VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md) §9.

## 10. Stoppen en je gegevens meenemen

`docker compose -f docker-compose.vps.yml down` stopt de containers en laat de gegevens staan. Met
`down -v` gooi je de volumes weg, en daarmee alles.

Je gegevens zijn een gewone PostgreSQL-database en een map met bestanden; de back-up van §7 is
tegelijk je uitweg. Modellen neem je per project mee uit de Studio, als projectbestand of in het
uitwisselformaat van de taal (XMI, ArchiMate Model Exchange, BPMN 2.0 XML, DMN XML, OpenAPI,
Turtle); zie [TRANSFORMATIES.md](TRANSFORMATIES.md) §12.
