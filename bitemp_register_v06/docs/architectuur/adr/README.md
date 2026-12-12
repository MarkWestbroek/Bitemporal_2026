# Architectuurbeslissingen (ADR's)

Besluiten over de architectuur van Omnium, één per bestand, in de vorm Context → Besluit → Gevolgen.
Eerst als document (Mark 23-11); later mogelijk als model in een ADR-profiel (familie van
Requirements; BACKLOG ADR-1), in het project *Omnium architectuur* (zie `../README.md`).

De eerste reeks is de wrap-up van 21–23 november 2026: de centrale projecten (plan *Sidecar-project
— weergaven en starten uit het project*), uitgebracht als api 0.32.0 / studio 0.48.0 / render 0.6.0.
Waar een besluit een voorstel van Claude was dat Mark niet tegensprak, staat dat bij *Besloten door*.

**Ook op app**: in het project *Omnium architectuur*, map *4 Besluiten (ADR)*, diagram *Besluiten
centrale projecten (21–23-11)* in het profiel Besluiten (`adr05`). Sinds 06-12 (Mark: "Zet de ADR's
op app maar om naar besluiten") staat elk ADR daar als **besluit**: nummer, status en datum op de kaart;
context, besluit en meer informatie (wie besloot, de bronnen en een link naar dit bestand) als
eigenschappen; de gevolgen en de betrokkenen (Mark beslisser, Claude geraadpleegd waar het bestand
dat noemt) als regels. Onderling: *werkt uit* (was *refine*) en *hangt samen met* (was *trace*).
Van 23-11 tot 06-12 stonden ze er als requirement; die zijn weggehaald, het lege Requirements-diagram
*ADR's centrale projecten (21–23-11)* moet nog met de hand weg (de modeltools kunnen geen diagram
weghalen). ADR-0011 (*Voorlopig*) staat op app als *voorgesteld*: MADR kent geen "voorlopig".
Deze bestanden blijven de volledige tekst; een nieuw of gewijzigd ADR zet je op beide plekken.

| Nr | Besluit | Status | Datum |
|---|---|---|---|
| [0001](0001-vier-soorten-project.md) | Vier soorten project: M1, weergaven, M2 + transformaties, M3 | Aanvaard | 2026-11-21 |
| [0002](0002-weergaven-als-profiel-reserve-in-code.md) | Weergaven als elementen in een eigen profiel; volledige reserve in de code | Aanvaard | 2026-11-21 |
| [0003](0003-centrale-plek-leestoken-vastpinnen.md) | Eén centrale plek; lezen met een leestoken; een release pint exact vast; een klant-centrale is een spiegel | Aanvaard | 2026-11-22 |
| [0004](0004-versie-alleen-omhoog-bij-uitbrengen.md) | De projectversie gaat alleen omhoog bij uitbrengen; daartussen is het een concept | Aanvaard | 2026-11-22 |
| [0005](0005-een-project-profielen-transformaties.md) | Eén project voor profielen en transformaties; de activiteiten zijn zichten | Aanvaard | 2026-11-22 |
| [0006](0006-profiel-is-container.md) | Een profiel is een container in het M3; diagrammen zijn views; de JSON is afgeleid | Aanvaard | 2026-11-22 |
| [0007](0007-klantaanpassing-als-delta.md) | Een klantaanpassing is een delta op de vastgepinde basisversie | Aanvaard | 2026-11-22 |
| [0008](0008-versiegraaf-onderhoudslijnen.md) | Een graaf van versies: semver per lijn, onderhoudslijnen, terugmergen | Aanvaard | 2026-11-22 |
| [0009](0009-rol-ontwerper-main-van-beheerder.md) | De ontwerper werkt in een branch; MAIN van een centraal project is van de beheerder | Aanvaard | 2026-11-21 |
| [0010](0010-transformaties-in-tussen-uit.md) | Transformaties: in, tussen of uit; een transformatie is een container | Aanvaard | 2026-11-23 |
| [0011](0011-profielen-ordenen-in-groepen.md) | Profielen in groepsmappen (voorlopige indeling) | Voorlopig | 2026-11-23 |
| [0012](0012-eerste-versie-1-0-0.md) | De eerste uitgebrachte versie is 1.0.0; het projectnummer staat los van de profielversies | Aanvaard | 2026-11-23 |
| [0013](0013-studio-opslag-gewone-tabellen.md) | De opslag van de Studio blijft voorlopig in gewone tabellen, niet in het register | Aanvaard | 2026-11-23 |
| [0014](0014-weergave-en-sidecar-als-eigen-project.md) | Het weergave- en sidecar-project open je altijd als eigen project | Aanvaard | 2026-11-22 |
| [0015](0015-associatie-is-een-soort-klasse.md) | Een associatie is een soort klasse, met een bron en een doel; geen meervoudige overerving | Aanvaard | 2026-12-08 |
| [0016](0016-elementsubtype.md) | Het elementsubtype: een verbijzondering op een eigenschap, geen eigen type | Aanvaard | 2026-12-08 |
| [0017](0017-relatie-als-ding.md) | Een relatie als ding: een lijn eindigt op een vak of een punt, nooit op een lijn | Aanvaard | 2026-12-08 |
| [0018](0018-spice-netlijst-als-contract-ngspice-als-referentie.md) | De SPICE-netlijst is het contract; ngspice is de referentie-rekenmotor voor schakelingen | Aanvaard | 2026-12-13 |
| [0019](0019-toestandsmodel-als-tweede-rekenmotor.md) | Een toestandsmodel, afgeleid uit de netlijst, als tweede rekenmotor naast ngspice | Voorgesteld | 2026-12-13 |

**Profiel Besluiten (ADR)** (03-12, Mark): het formaat wordt **MADR**, en er is een eigen profiel
(`adr05`, zie `docs/STUDIO.md`): een besluit is een kaart met nummer, status en datum, en met
betrokkenen, beslisfactoren en gevolgen als regels in een compartiment. De veertien hieronder staan nog in de vorm van Nygard (Context →
Besluit → Gevolgen); dat past zonder verlies in MADR, alleen de overwogen opties ontbreken. Op app
staan ze sinds 06-12 als besluit (zie boven).

ADR-0015 tot en met 0017 (08-12, de associatie en het elementsubtype) hebben daarom ook het kopje
*Overwogen opties*. Op app staan ze sinds 09-12 in dezelfde map, op het diagram *Besluiten associatie
en elementsubtype (08-12)*: elk besluit met zijn overwogen opties als **optie** aan de lijnen
*overweegt* en *kiest*.

ADR-0018 en 0019 (13-12, de simulatie van schakelingen) komen uit de notitie *Circuit Studio of
SPICE*. Mark aanvaardde 0018 op 13-12; 0019 (het toestandsmodel) blijft **voorgesteld** tot hij kiest
of het een vervolg krijgt. Op app staan ze sinds 13-12 in dezelfde map, op het diagram *Besluiten
simulatie van schakelingen (13-12)*, met hun overwogen opties.

## Nieuwe ADR

Volgnummer + korte slug (`0015-…md`), met de kopjes Status, Datum, Besloten door, Context, Besluit,
Gevolgen en Bronnen. Een vervangen besluit krijgt status *Vervangen door ADR-xxxx*; het blijft staan.
