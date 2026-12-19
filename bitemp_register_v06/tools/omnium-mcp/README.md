# omnium-mcp — Omnium als MCP-server

Een MCP-server (Model Context Protocol) waarmee een AI-client — Claude Code in VS Code, Claude
Desktop, … — Omnium kan lezen en meldingen kan behandelen, **met de rechten van één gebruiker**.
Eerste stap van AI-1 (BACKLOG, 14-10-2026); opzet zoals de MusicBrain-MCP (stdio, de officiële SDK).

## Tools

| Tool | Wat |
|---|---|
| `omnium_wie_ben_ik` | met welke gebruiker, rol en instantie de server werkt |
| `meldingen_lijst` | meldingen (open of alle); een melder ziet de eigen, een beheerder alle |
| `melding_bekijken` | één melding: beschrijving, context (versie, browser, plek, pad), gesprek **en de schermafbeeldingen** |
| `melding_reageren` | een reactie plaatsen |
| `melding_behandelen` | status (nieuw, klaar = klaar om op te pakken, in_behandeling, opgelost, afgewezen, dubbel), toelichting, prioriteit, behandelaar (beheerder) |
| `projecten_lijst` | de Studio-projecten waar je bij mag, met je recht |
| `modeltalen` | de modelleertalen (M2): typen, relaties met hun regels, aanwijzingen |
| `project_bekijken` | de projectboom; of wat er in een map staat, **met ids**, met de beslistabellen (regel-ids) en de verbanden tussen talen |
| `elementen_zoeken` | elementen in het hele project op naam of eigenschap; met `veld` (bv. `bwbVerwijzing`) een exacte waarde, zodat je een bestaand element (een wetsartikel) niet dubbel maakt (15-12) |
| `project_afsplitsen` | een branch van een map maken (een voorstel naast MAIN); een bestaande open branch voor die map komt terug in plaats van een tweede (15-12) |
| `project_vergelijken` | het verschil van een branch met MAIN: in de map, buiten de map en alleen op MAIN; met `vorm: "json"` gestructureerd voor een site (15-12). Een pijl heet naar zijn uiteinden (A → B) en bij een beslistabel staat hoeveel regels nieuw, gewijzigd of weg zijn (17-12, vraagt een render-svc van die datum). Samenvoegen zit er bewust niet in: dat doet een modelleur in de Studio |
| `model_wijzigen` | een plan (JSON) laten controleren en, met `toepassen: true`, doorvoeren; ook eigenschappen van een bestaand element (`bestaand` + `eigenschappen`), en verbanden op een veld, beslisregel of kolom (`vanDeel`/`naarDeel`, 17-12) |
| `formulier_vullen` | een formulier of taakformulier lezen (layout als JSON, met ids) of vullen, gecontroleerd; elk veld krijgt een vaste id naast de wijzigbare key. Zie `docs/FORMULIERDEFINITIES.md` §2.9 (17-12, dienstenmodule 4b) |
| `beslistabel_vullen` | de beslistabel van een DMN-beslissing vullen: uitvoerkolommen en regels, gecontroleerd (kolomnamen, cel-notatie, type en vaste waarden, UNIQUE zonder dubbele invoer). Invoerkolommen volgen uit de pijlen in het DRD. Id's (`rule_…`, `out_…`) volgen uit de inhoud: voorstel en toepassen geven dezelfde en een gelijke regel houdt zijn id. Het antwoord noemt verbanden die door de nieuwe tabel los raken of op een gewijzigde regel uitkomen; met fouten verandert er niets (17-12, dienstenmodule 4a) |

Alles gaat via de gewone Omnium-API (`/api/meldingen`, `/api/studio/projecten`), dus dezelfde
afscherming als in de Studio.

### Modellen (stap 2, 14-10)

Sinds 06-11 kan het plan ook een **bestaand diagram hernoemen**: `{sleutel, bestaand: <diagram-id>,
naam: "<nieuwe naam>"}` in `diagrammen` (de tekst toont `~ diagram hernoemd: oud → nieuw`).

`model_wijzigen` gebruikt **dezelfde regelset en toepasser als de ✨ assistent in de Studio**
(`web/vite/src/studio/assistent/assistentKern.js` en `wijziging.js`): de AI-client levert het
plan, de server-kant van de MCP controleert het tegen de taal (onbekende typen en verboden
relaties eruit, omgekeerde associaties gedraaid) en maakt er projectsync-operaties van
(`nieuweMap`, `patchElementen`, `patchDiagrammen`, `plaatsPerMap`, `patchLinks`). Die gaan naar
`POST /api/studio/projecten/:id/ops`; een open Studio ziet ze live. Zonder `toepassen` krijg je
alleen het voorstel. De stand van een project = snapshot + operaties, nagespeeld in Node-stores
(zoals de EA-import uit git).

Het plan:

```json
{"uitleg": "…",
 "diagrammen": [{"sleutel": "d1", "taal": "usecase05", "naam": "…", "map": "Submap"}, {"sleutel": "d2", "bestaand": "<diagram-id>"}],
 "elementen": [{"sleutel": "u1", "type": "usecase", "naam": "…", "diagram": "d1", "in": "<container>"}, {"bestaand": "<element-id>", "naam": "nieuwe naam"}],
 "connectoren": [{"type": "associatie", "bron": "a1", "doel": "<bestaand id>"}],
 "verbanden": [{"van": "x1", "naar": "u1", "soort": "realiseert"}],
 "opstelling": [{"diagram": "<id>", "actie": "naast-elkaar", "elementen": ["…"]}, {"diagram": "<id>", "actie": "leesvolgorde-lr"}],
 "posities": [{"diagram": "<id>", "element": "<id>", "x": 400, "y": 200}, {"diagram": "<id>", "element": "<id>", "naast": "<id>", "kant": "rechts", "afstand": 60}],
 "verwijderen": ["<id van een bestaand element of een bestaande relatie>"],
 "nietGedaan": ["Kleuren kan ik niet zetten."]}
```

**Grenzen (18-10).** De server-instructies en de beschrijving van `model_wijzigen` zeggen wat
níet kan: diagrammen of mappen weghalen, kleuren, knikpunten of eigen lijnroutes, elementmaten.
**De projectboom (11-12)**: `boom` maakt mappen (ook genest), hernoemt en verschuift ze, en zet
bestaande elementen en diagrammen in een map; zie `docs/AI_ASSISTENT.md`. Mappen weghalen kan niet.
**Handelingen (10-12)**: `handelingen` voert een handeling van de taal uit (M3 `acties` op het
diagramtype of op een elementtype; `modeltalen` noemt ze onder *Handelingen*), zonder `elementen`
op het hele diagram. De code van het profiel draait hier op een tijdelijke store
(`diagramcore/types/handelingen.js`); het voorstel zegt wat ze verandert. Dat vraagt dat de
profielmodule in Node laadt (`index.js`, anders `descriptor.js`); lukt dat niet, dan staat de
handeling onder *NIET GEDAAN*.
**Lijnen (07-11)** kunnen wél: `lijnen` met een relatie of een `ouder` (al zijn kinderen) zet de
lijnvorm (krom, hoekig, recht, boom), de boomstijl (ouder boven/onder/links/rechts; bij overerving
is het doel de ouder, via `naarOuder` in `profielen.json`) en vaste uiteinden — dezelfde lijndata
als het rechtsklikmenu (`diagramcore/model/lijnvorm.js`). Wat het plan vraagt
maar niet doorgaat, staat in het antwoord onder *Weggelaten* of *NIET GEDAAN*, zodat de
aanroepende AI het niet als gedaan meldt. `project_bekijken` met een map toont per element waar het
staat (`op <diagram> @ x,y (b×h)`). Layouts per taal staan in `modeltalen` (`Layouts …`); de
MCP laadt de strategie uit de profielmodule, of bouwt de algemene layout op de leesvolgorde uit
`profielen.json`.

**Sequence (06-11).** Een plan voor een sequence-diagram noemt alleen levenslijnen en berichten
van levenslijn naar levenslijn, in de volgorde van het gesprek. De gedeelde wijzigingscode zet de
levenslijnen op één rij en maakt bij elk bericht de twee punten op de lijn, onder elkaar in
planvolgorde, zoals het canvas dat doet (`web/vite/src/diagramprofielen/sequence/plaatsUitPlan.js`).
De Studio leidt daaruit de activaties af. Een AI-client maakt zelf geen punten of activaties; dat
staat ook in `modeltalen` voor `sequence05`. Diagrammen van vóór 06-11 hebben die punten niet.

Vereisten: de Studio-code in `web/vite` moet zijn afhankelijkheden hebben (`npm install` daar).
De talen staan in `profielen.json`; **na een wijziging aan een profiel opnieuw genereren** met
`node scripts/profielen-voor-mcp.mjs` (vanuit `web/vite`).

**Welke code draait de server?** Hij laadt de Studio-code en `profielen.json` één keer, bij het
starten. `omnium_wie_ben_ik` noemt de commit waarop hij startte en waarschuwt als de repo verder
is; `model_wijzigen` zet die waarschuwing boven zijn antwoord (`codestand.mjs`, AI-3 08-11). Dan
de server herstarten (in Claude Code: `/mcp` → herstarten, of een nieuwe sessie).

## Het antwoord op een voorstel

`model_wijzigen`, `beslistabel_vullen` en `formulier_vullen` werken in twee stappen: eerst een
**voorstel** (er verandert niets), daarna **toepassen** (`toepassen: true`). Hun antwoord heeft één
vorm (19-12, `meldingen.mjs`; Mark: "een voorstel en een definitief uitvoeren", "doe het maar
congruent"). Er is geen standaard die dit voorschrijft; de niveaus zijn de gangbare drie van editors
en controleprogramma's (LSP, SARIF), de opzet "eerst het plan, dan uitvoeren" is die van Terraform.

| Niveau | Betekenis | Kopjes in de tekst |
|---|---|---|
| `fout` | gevraagd, maar het gebeurt niet | *Fouten*, *Weggelaten*, *NIET GEDAAN* |
| `waarschuwing` | het gebeurt, maar er raakt iets los of klopt iets niet | *Let op*, *Verbanden/verwijzingen om na te kijken* |
| `informatie` | iets anders dan letterlijk gevraagd, of iets om te weten | *Bijgestuurd* |

- **Het oordeel** volgt uit het zwaarste niveau: `in orde`, `met waarschuwingen` of `met fouten`. Het
  staat op de tweede regel van de tekst (`Oordeel: met waarschuwingen (2 waarschuwingen).`).
- **Gestructureerd** staat hetzelfde in `structuredContent`:
  `{oordeel, toegepast, toepasbaar, meldingen: [{niveau, code, tekst, element?}]}`. Een agent hoeft dus
  niet op kopjes te zoeken.
- **De code** is vast en zegt om wat voor melding het gaat; de tekst is voor mensen en mag veranderen.
  De meeste meldingen dragen de code van hun groep (`weggelaten`, `niet-gedaan`, `fout`, `let-op`,
  `verband-nakijken`, `bijgestuurd`, `relatie-zonder-diagram`); waar de bron het weet staat er een
  preciezere (`verband-raakt-los`, met het element). Preciezere codes komen erbij waar ze nodig blijken.
- **Fouten**: bij de beslistabel en het formulier verandert er met fouten niets (`toepasbaar: false`).
  Bij `model_wijzigen` gaat de rest van het plan wel door; wat niet gebeurt, staat bij de fouten.
- **Toepassen met waarschuwingen** vraagt `waarschuwingenVoorgelegd: true` in dezelfde aanroep. Dat is
  geen extra stap, wel een uitdrukkelijke verklaring: de agent heeft de waarschuwingen aan de gebruiker
  voorgelegd (of, zonder gebruiker, zelf gewogen). Zonder weigert de tool: er verandert niets, het
  antwoord is een fout (`isError`) en zegt wat er moet gebeuren.

De ✨ assistent in de Studio heeft dit niet nodig: daar ziet de gebruiker het voorstel zelf, met
*Let op* erin, en klikt op *Toepassen*.

## Instellen (eenmalig)

1. **Afhankelijkheden:** `cd bitemp_register_v06/tools/omnium-mcp && npm install`
2. **Token:** Studio → *Gebruikers* → *Mijn API-tokens* → *Token maken*. Kopieer het (je ziet
   het één keer).
3. **Omgevingsvariabelen** (niet in de repo; de repo is openbaar):
   - Windows: `setx OMNIUM_TOKEN "omt_…"` (en eventueel `setx OMNIUM_URL "http://localhost:8082"`
     voor een lokale API; standaard `https://app.omnium-ide.nl`), daarna VS Code opnieuw starten.
   - macOS/Linux: `export OMNIUM_TOKEN=omt_…` in je shellprofiel.
   - Optioneel `OMNIUM_MCP_VIA`: het werktuig in de stempel van wat de MCP maakt of wijzigt
     (Stempel, 12-12-2026). Standaard de naam van de MCP-client, bv. "Claude Code (MCP)".
4. **Claude Code:** de repo heeft een `.mcp.json` met de server `omnium`. Bij de eerste keer vraagt
   Claude Code of je die projectserver vertrouwt; `/mcp` toont de stand.

Daarna kun je in een chat bijvoorbeeld zeggen: *"Welke meldingen staan er open? Pak #5 op."* —
de sessie leest de melding met schermafbeelding, past de code aan, en zet de status met een
toelichting. Of: *"Maak in project Zandbak, map Test, een activiteitendiagram onder use case
test"* — de sessie bekijkt de map, maakt een plan, laat het controleren en past het toe.

## Testen

- `node --test tools.test.mjs` — de tools tegen een nep-API (ook de modeltools: snapshot + ops
  naspelen, voorstel zonder POST, toepassen met de juiste operaties, leesrecht weigert).
- `OMNIUM_URL=… OMNIUM_TOKEN=… node smoke.mjs` — de server echt over stdio (initialize,
  tools/list, tools/call), tegen een draaiende API.

## Veiligheid

- Een token werkt als de gebruiker zelf; rol en status komen per verzoek uit het register (een
  geblokkeerde gebruiker kan ook met een token niets meer).
- Alleen de sha256 van een token staat in de database; intrekken kan in hetzelfde scherm.
- Met een token maak je geen nieuw token (daarvoor log je in).
