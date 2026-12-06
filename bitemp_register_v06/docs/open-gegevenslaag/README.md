# Open Gegevenslaag (Maykin) als UML-model

> 05-12-2026 · sessie CG-DV (Claude), op vraag van Mark · status: op app.omnium-ide.nl

**Op app.omnium-ide.nl** (eigenaar `claude`, id `6f3c2a10-…-0a6e9b7c0915`; iedereen leest, Mark schrijft).
Daar staat de bron, zoals bij Waterstede: na wijzigingen op de server haal je het werkbestand op met
`node docs/open-gegevenslaag/naar-server.mjs https://app.omnium-ide.nl OMNIUM_TOKEN_CLAUDE van-server`.
Draai `bouw.mjs` dan niet meer over het bestand heen, want dat schrijft de server-stand weg.

Het informatiemodel "op hoofdlijnen" van de **Open Gegevenslaag** van Maykin Media, als UML-klassediagram in
Omnium. De bron is de draw.io-plaat in
[maykinmedia/open-gegevenslaag](https://github.com/maykinmedia/open-gegevenslaag)
(`assets/open-gegevenslaag.drawio.xml`, stand van 05-12-2026).

| Bestand | Wat |
|---|---|
| `open-gegevenslaag.studio-project.json` | het project (`studio-project` v3, taal **Puur UML**, `puurUml05`). Openen in de Studio met *Project → Importeer project…* |
| `open-gegevenslaag.svg` | het diagram, getekend door de render-sidecar (dezelfde tekenaar als de Studio) |
| `bouw.mjs` | bouwt het project opnieuw. Het model staat erin als tabel, met de id's uit de draw.io |
| `naar-server.mjs` | zet het werkbestand als nieuw project op een server (`nieuw`) of haalt de stand op (`van-server`) |

```
node docs/open-gegevenslaag/bouw.mjs              (vanuit bitemp_register_v06/)
node docs/demo-project/teken.mjs <uitmap> docs/open-gegevenslaag/open-gegevenslaag.studio-project.json
```

`bouw.mjs` volgt dezelfde weg als de MCP-tool `model_wijzigen`: een plan, gecontroleerd tegen de modeltalen
en uitgevoerd tegen een server in het geheugen (zoals `docs/demo-project/bouw.mjs`). Wat een plan niet
meeneemt, zet een nawerk-stap erbij als operaties: kleur en beschrijving, de maat van de packages en de
notities.

## Inhoud

Eén diagram, *Open Gegevenslaag — informatiemodel op hoofdlijnen*, met 10 packages, 67 klassen,
104 associaties en 2 notities. De opstelling was eerst die van de bron, op schaal (×1,45 breed, ×1,25 hoog).
Mark heeft haar op 06-12-2026 op app herschikt en de packages naar achteren gezet (z-order −1), omdat de namen
op de relaties anders onder de packages vielen. Die stand is opgehaald (t/m operatie 227) en is de geldende.

## Hoe de tekening op UML is afgebeeld

| In de draw.io | In het UML-model |
|---|---|
| component-frame (Open Klant, Open Zaak, …) | **package**. De klassen liggen erin (`bevat`). De API's en kanalen staan in de beschrijving |
| paarse infrastructuurblokken | packages *Open Notificaties* en *Open Zaak — Autorisaties* |
| oranje blok | **klasse**. Een ondertitel en de tooltip worden de beschrijving |
| band "Typen & configuratie" / "Instanties", geel extern, paars infra | kleur van de klasse: blauw `#dae8fc` = type, oranje `#ffe6cc` = instantie, geel `#fff2cc` = extern register, paars `#e1d5e7` = infrastructuur |
| open pijl met kardinaliteit en eventueel een naam | **associatie**: de naam als associatienaam (`evalueert`, `ZTIOT`, `CategorieRelatie`, …), de kardinaliteit aan de doelkant, navigeerbaar naar het doel. `0-1` wordt `0..1`, `1-*` wordt `1..*` |
| open pijl zonder label (instantie → type) | associatie zonder naam; beschrijving "is van soort" |
| holle pijl: verwijzing naar een ander component of register | associatie met het label als **rolnaam aan de doelkant** (`zaaktypen *`, `eigenaar`, …) |
| holle pijl aan beide kanten | associatie die in beide richtingen navigeerbaar is; het label wordt de associatienaam |
| Basisregistraties, Selectielijst, UPL, DMN-engine | losse klassen buiten de packages. Basisregistraties krijgt de identificatoren uit het label als attributen |
| paarse stippellijnen (component publiceert notificaties) en "autorisatie via" | een **notitie** met notitielijnen naar Kanaal en CloudEvent; "autorisatie via" staat in de beschrijving van Open Notificaties. UML kent geen relatie vanaf een package |
| legenda | notitie |

Elke associatie noemt in haar beschrijving de draw.io-id (`e1` … `e100`), zodat je haar naast de bron kunt
leggen.

## Open punten

- **Samengestelde blokken.** De bron zet soms meerdere resources in één blok, bijvoorbeeld
  *StatusType · RolType · ResultaatType · Eigenschap*, *Status · Rol · Resultaat · ZaakEigenschap*,
  *Prijs · Actie · Content · Link* en *Organisatie · Locatie · Contact*. Die zijn hier één klasse gebleven,
  net als in de bron. Uitsplitsen naar losse klassen kan, maar dan moet je per relatie kiezen welke
  klasse ermee bedoeld is.
- **Attributen** staan er alleen in waar de bron velden noemt (ObjectRecord, Basisregistraties). De
  OAS-specificaties (zie de README van de bron) geven de volledige attributen. Een import via het
  OAS 3.1-profiel met een transformatie naar UML of het canonieke model is een logische vervolgstap.
- **Geen canoniek model.** Dit is puur UML: een beschrijving, geen model waar Omnium code uit
  genereert. Een canonieke variant (`canoniekUml`) is een aparte afbeelding.

## Wijziging in het profiel Puur UML

Bij het bouwen bleek dat het puur-UML-profiel de lidmaatschapslijn van een package (`bevat`) altijd
tekende, ook als de klasse al ín het package ligt. Daardoor liep er een stippellijn naar elke klasse. Het
profiel draagt nu `verbergBijNesting: true`, net als BPMN, ERD, SysML en de andere profielen met containers.
Ligt een klasse buiten haar package, dan blijft de lijn wel staan
(`web/vite/src/diagramprofielen/puur-uml/index.js`).
