# Chat Samenvatting

## Metadata

- Datum: 2026-10-06 t/m 2026-12-18
- Titel: M3-MOF — adviessessie over het M3, oktober–december (Claude Code)
- Bestandstamnaam: 2026-10-06-m3-mof-adviessessie-oktober-december
- Gerelateerde export: ../exports/2026-10-06-m3-mof-adviessessie-oktober-december.md
- Gerelateerde branch/commit: main (o.a. 514d80a8, 919520d7, e52e9564, 93f915e9, 85db9447)

## Doel

Een langlopende Claude-sessie (M3-MOF) als adviseur en bouwer voor het M3 (metametamodel) van
Omnium: begon met centrale opslag van modellen in het register en liep door tot het M3 en het
projectmetamodel als modellen, met advies aan andere sessies (M2, OMNIUM-UI, BACKEND, INRICHTEN_VIZ).

## Beslissingen

- M3 en projectmetamodel zijn zelf alleen-lezen modellen in Omnium (`npm run metamodellen`); stap 2+3 op main.
- Naamregel (Mark 08-12): M3-namen Engels (`ElementSubtype`), weergave in de Studio Nederlands (elementsubtype).
- Elementsubtype als M3-begrip; puur-uml 3.0.0: associatie erft klasse, de ruit is een eigenschap (ADR-0015–0017).
- ElementActie samengevoegd met `ActionType` (M3 1.9.0); `withoutDiagram` (1.11.0).
- Stempel (wie maakte, wie wijzigde) hoort in het projectmetamodel, niet in het M3; server vult door/namens/tijdstip, client `via`.
- Bewaarbeleid van simulaties: `Project.simulatie` (alles | laatste | ouderdan + bewaarAantal).
- Dienstenmodule 5b: OMNIUM-UI bouwt verbanden op een veld/regel (op main); de lijnen op het diagram (fase 3 Koppeldiagram, C1–C3) zijn uitgesteld ("lijnen op diagram later"), BACKLOG §46.

## Waarom deze keuze

Het M3 blijft klein en algemeen: werkbestandszaken (stempels, bewaarbeleid) horen in het
projectmetamodel, taalzaken in M2-descriptors. Uuid's per veld worden pas gegeven als er een
verband op komt, zodat er geen massale migratie nodig is.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/studio/projectMetamodel.js`, `docs/metamodel/*`, `docs/BACKLOG.md` §46,
  M3-bestanden via peer-sessies (`diagramcore/types/schema.js`, `m3.js`, `profielOntwerp.js`).
- API routes / DB: geen door deze sessie (de Stempel-kolom `via` kwam van BACKEND).
- Frontend: via OMNIUM-UI.

## Open punten

- Stap 4 (M3 en projectmetamodel publiceren op app) en stap 5 (EA-pakket bevriezen) wachten op Mark.
- BACKLOG §46: C1–C3 wachten tot Mark de lijnen op het diagram oppakt.

## Volgende stap

Wachten op Mark (via INRICHTEN_VIZ voor de dienstenmodule).

## Redactie

Lokale Windows-accountnaam in paden vervangen door `<gebruiker>`. Geen tokens, wachtwoorden,
hostnamen of e-mailadressen aangetroffen; tool-uitvoer is door het exportscript weggelaten.
