# Chat Samenvatting

## Metadata

- Datum: 2026-09-26 t/m 2026-12-03 (lange **Claude Code**-sessie, sessienaam FORMULIER-WIDGET)
- Titel: formulier-widget-tijdlijn-cg-mijlpalen-kale-stand
- Bestandstamnaam: 2026-09-26-formulier-widget-tijdlijn-cg-mijlpalen-kale-stand
- Gerelateerde export: ../exports/2026-09-26-formulier-widget-tijdlijn-cg-mijlpalen-kale-stand.md
- Gerelateerde branch/commit: main — o.a. 11920894 (lijst legt formulier vast), f595df76 (kale stand + zijbalk), e7c5d95d (schrijffilter pf), b89221f2 (tijdlijn in vormen.html)

## Doel

Formulierwidgets en vormen (invoersoort/vorm, vormenbibliotheek) uitwerken, en daarna de tijdlijn van
Common Ground op pf neerzetten: model Mijlpaal, formulier, negen mijlpalen, publieke lijstweergave
"tijdlijn", plus een eenvoudige invoerplek voor een collega die alleen de mijlpalen bijhoudt.

## Beslissingen

- Een LijstDefinitie die een formulier vastlegt, toont in de editor alleen dat formulier (studio 0.51.0).
- Kale stand van de inhoud-editor: `inhoud.html?kaal=1#/t/<type>` zonder zijmenu, met smalle bovenbalk;
  zijbalk vast te pinnen / auto-hide en in breedte te slepen (studio 0.52.0).
- Collega-account: rol **bouwer** (modelleur is niet genoeg: `POST /registratie/` vraagt editor) plus
  `REGISTRATIE_SCHRIJFFILTER="<account>=mijlpaal*"`; de compose van pf geeft de variabele nu door.
- Backlog AUTH6: FTV op gegevenstype (rechten per entiteit), als nettere opvolger van het schrijffilter.
- De tijdlijn staat als blok "Lijstweergaven" in vormen.html (geen vorm voor één veld, dus niet in het
  VORMEN-register); meegenomen in studio 0.55.0 door OMNIUM-UI.

## Waarom deze keuze

Het schrijffilter bestond al (api 0.33.0) en geeft zonder nieuwe autorisatiecode precies "alleen
mijlpalen"; FTV per gegevenstype is de structurele oplossing en staat op de backlog. De kale stand via de
query vóór de `#` blijft staan bij elke navigatie in de HashRouter.

## Gewijzigde onderdelen

- Bestanden: `web/vite/src/editor/main.jsx`, `components/editor/EditorNavigatie.jsx`, `EntiteitFormulier.jsx`,
  `styles/common-ground-theme.css`, `vormen/showcase/main.jsx` + `voorbeelddata.js`
- Deploy: `deploy/vps/docker-compose.pf.yml`, `.env.pf.example` (schrijffilter)
- Replays: LijstDefinitie mijlpalen (Common Ground, 2026-11-30)
- Docs: FORMULIERDEFINITIES §4a, PUBLICATIE_TEMPLATES, BACKLOG (AUTH6), CHANGELOG

## Open punten

- Uitrol api op app; studio 0.55.0 (push door OMNIUM-UI na api 0.39.0).
- Testrecords 146/147 op pf opruimen (Mark); LEESTOEGANG-besluit; iframe-hoogte Pleio testen.
- AUTH6 uitwerken.

## Volgende stap

Na de tag van studio 0.55.0 de tijdlijn in vormen.html op app bekijken.

> Geredigeerd in de export: accountnaam van de collega (→ "collega"), ssh-alias (→ `<vps>`) en
> serverpaden (→ `<pf-map>` / `<app-map>`). Geen wachtwoorden, tokens of sleutels aangetroffen.
