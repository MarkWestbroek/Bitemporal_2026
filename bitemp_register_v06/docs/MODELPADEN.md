# Modelpaden — de notatie van een adres in het canonieke model

*Sinds 2026-11-07 (plan "Toegangsspraak rechtstreeks uitvoeren", stap D). Go-package `modelpad/`,
Studio `web/vite/src/modelpicker/modelTree.js`, toets `modelpad/conformiteit_test.go`.*

Een **modelpad** (ook: registerpad, veldpad, beleidspad) is het adres van een veld of groep in het
canonieke model (M1), onafhankelijk van het protocol waarin het veld verschijnt. Toegangsspraak
en de beleidsbundel, de PEP, CEL-afleidingsregels, de Studio-veldenlijst, GraphQL en OAS bedoelen
er allemaal hetzelfde element mee. Dit document legt de notatie vast; `modelpad/` is de ene
implementatie in Go, en de conformiteitstoets bewijst dat de andere vier erop uitkomen.

## 1. Notatie

```
Entiteit(.rol)*.veld        NatuurlijkPersoon.namen.achternaam
Entiteit(.rol)*             NatuurlijkPersoon.namen              een groep (GE of relatie)
Entiteit                    NatuurlijkPersoon                    de entiteit zelf
```

| Regel | |
|---|---|
| eerste segment | de **typenaam van de entiteit**, in de schrijfwijze van het model |
| tussensegmenten | de **JSON-rolnaam** waaronder een GE of relatie onder zijn ouder hangt (`jsonRolnaam`, anders `rolnaam`): `namen`, `woonlocatie` |
| Hub + `_Data` | bestaat in een pad **niet**: `NatuurlijkPersoon.namen.achternaam`, nooit `…namen.data.achternaam`. De velden van de `_Data` horen bij de rol van de hub |
| doorkijk | na de rol van een **relatie** volgen de rollen van de doel-entiteit, **zonder** segment voor die entiteit: `NatuurlijkPersoon.woonlocatie.adressen.straatnaam` (Woonlocatie → Locatie → adressen). Diepte: twee relatie-hops (Toegangsspraak, `RELATIE_DIEPTE = 2`); cycli worden niet gevolgd |
| laatste segment | de **JSON-veldnaam**, ook van een afgeleid veld (`weergavenaam`) |
| materiële tijd | wél een pad: `NatuurlijkPersoon.aanvang.datum`, `NatuurlijkPersoon.burgerschappen.aanvang.datum` (zie §4) |
| technisch | **geen** pad: `id`, `rel_id`, `versie`, `*_id` (identiteit) en `opvoer`, `afvoer` (formele tijd). Ze reizen mee met de inhoud waar ze bij horen (`modelpad.IsTechnisch`) |
| collecties | een collectie-veld (`namen` als lijst op de entiteit) is geen veld maar de groep `NatuurlijkPersoon.namen` |
| vergelijken | hoofdletterongevoelig per segment; de schrijfwijze van het model wint (`modelpad.Normaliseer`, `Index.Zoek`) |
| dekking | in beleid dekt een pad zichzelf en alles eronder, per segment: `NatuurlijkPersoon.namen` dekt `…namen.achternaam`; `*` dekt alles (`toegang/`) |

## 2. Waar de vier notaties vandaan komen

| Bron | Hoe het veld daar heet | Afbeelding naar het pad |
|---|---|---|
| **Studio / bundel** (`modelTree.js`, `veldenlijst.js`, `bundel.js`) | `veldpad` van een FieldRef | is het pad zelf; `modelpad.Bouw` bouwt dezelfde lijst in Go uit de MetaRegistry |
| **GraphQL** (`dynql/type_builder.go`) | objecttype = typenaam, veld = JSON-naam; `_Data`-velden plat in het hubtype; GE/relatie = `jsonRolnaam`; doorkijk = veldnaam van de doel-entiteit; omgekeerd = `gerelateerde_<padnaam>` | `modelpad.VanType(typenaam, veld)` → pad + rol (veld, groep, navigatie, technisch) |
| **OAS** (`handlers/openapi_generator.go`) | schema = typenaam (`…Full` met de onderliggende als properties), property = JSON-naam | idem `VanType` |
| **CEL** (afleidingsregels, `model.PadSegmentMatcht`) | segmenten op rolnaam, JSON-rolnaam, klassenaam of staart van de typenaam: `Naam.roepnaam` | `modelpad.VanCEL(typenaam, "Naam.roepnaam")` → `NatuurlijkPersoon.namen.roepnaam` |

De **conformiteitstoets** (`go test ./modelpad/`):
- `TestConformStudioVeldenlijst` — de Go-index geeft exact de veldpaden van de Studio
  (`testdata/toegang/np-loc-velden.json`, gemaakt met `verzamelVelden` op het np-loc-schema);
- `TestConformGraphQL` — elk veld van elk GraphQL-objecttype beeldt af op een pad in de index
  (of is technisch/navigatie);
- `TestConformOAS` — idem voor elke property van elk OAS-schema, per domein;
- `TestConformCEL` — elk veldpad komt via de CEL-notatie op zichzelf uit.

## 3. Gebruik

```go
ix := modelpad.Bouw(modelpad.StandaardOpties)          // alle domeinen, 2 hops, met afgeleide velden
v, ok := ix.Zoek("natuurlijkpersoon.NAMEN.achternaam") // v.Pad = "NatuurlijkPersoon.namen.achternaam"
pad, rol := modelpad.VanType("NatuurlijkPersoon_Naam", "achternaam") // "NatuurlijkPersoon.namen.achternaam", RolVeld
pad, ok  := modelpad.VanCEL("NatuurlijkPersoon", "Naam.roepnaam")
prefix   := modelpad.PrefixVanType("NatuurlijkPersoon_Naam_Data")    // "NatuurlijkPersoon.namen"
```

`pep.Prefix` en `pep.IsTechnisch` zijn sinds 07-11 dunne doorgeefluiken naar dit package.

**Van verzoek naar paden** (`toegang/afbeelder/`, plan 2026-11-07 stap A): `afbeelder.GraphQL`
loopt een GraphQL-document langs het schema en levert per geraakt veld een `Pad` met twee
schrijfwijzen — `Pad` is het contextpad in de notatie hierboven (doorkijk loopt door:
`NatuurlijkPersoon.woonlocatie.adressen.straatnaam`), `Eigen` het pad van het veld in zijn eigen
entiteit (`Locatie.adressen.straatnaam`); ze zijn gelijk zolang er geen relatie doorgekeken is.
`Gebruik` zegt of het veld gelezen wordt, de selectie stuurt (filter-zijkanaal) of een groep is
waarin het verzoek afdaalt. Wat niet afbeeldt staat in `Onbekend` (fail-closed voor de PEP).

## 4. Bekende verschillen en open punten

- **Materiële tijd van een GE/relatie.** Een materiële hub heeft `_Aanvang`/`_Einde` als eigen
  onderliggende; GraphQL en OAS tonen `burgerschappen[].aanvang.datum`. De Studio-veldenlijst
  daalt niet in hubs af en kent dat pad nog niet, dus Toegangsspraak kan er (nog) niet naar
  verwijzen. De Go-index kent het wel (`Entiteit.rol.aanvang.datum`, consistent met het
  entiteitsniveau). Te doen: `modelTree.js` laten afdalen in hub-kinderen met `ge_subtype`
  aanvang/einde (BACKLOG).
- **Doorkijk in GraphQL** heeft wél een segment voor de doel-entiteit
  (`woonlocatie { locatie { adressen { … } } }`); het pad niet. De afbeelder van stap A laat dat
  segment weg (`VanType` meldt het als `RolNavigatie` naar de entiteit).
- **Omgekeerde relaties** (`gerelateerde_<padnaam>`) en **afgeleide relaties** zijn navigatie naar
  een andere entiteit; het pad gaat dan verder onder háár typenaam.
- **Namen zijn uniek per domein**, niet per register (besluit Mark 31-10, `[[uuid-identiteit-vs-naampad]]`);
  een pad is daarom binnen één domein eenduidig. Een instantie met twee domeinen die dezelfde
  entiteitsnaam gebruiken, is nog niet voorzien.
