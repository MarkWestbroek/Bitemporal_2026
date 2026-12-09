# ADR-0016: Het elementsubtype: een verbijzondering op een eigenschap, geen eigen type

- **Status**: Aanvaard
- **Datum**: 2026-12-08
- **Besloten door**: Mark. De keuze voor een eigenschap in plaats van overerving, de naam en de
  taal zijn van hem. M3-MOF adviseerde het gedrag als gegeven in het M3 vast te leggen (optie 3
  boven optie 2); M2 (Claude) geraadpleegd.

## Context

Aggregatie en compositie waren in puur-uml eigen connectortypen. Een associatieklasse op een lijn
met een ruit kon daardoor niet, en van een aggregatie een compositie maken was een typewisseling.
UML doet het anders: één metaklasse Association, met op een uiteinde de eigenschap
`aggregation` (none, shared, composite; UML 2.5.1 §9.9.1 en §9.9.17). De specificatie noemt
compositie daarbij "a strong form of aggregation".

Ons M3 hing betekenis, weergave en gedrag aan het type: de ruit, dat het geheel aan het doel zit,
de leesrichting voor de auto-layout, de knop in de taakbalk.

## Overwogen opties

1. **Overerving**: aggregatie erft van associatie, compositie van aggregatie. Past op het M3, en
   inhoudelijk klopt de trap. Maar omzetten blijft een typewisseling. Dit was eerst het advies
   van M3-MOF en M2; Mark koos anders.
2. **Een eigenschap, met code per type** (hooks) die het gedrag eruit afleidt. Onzichtbaar voor
   het Profiel-ontwerp, het sidecar-project, de assistent en de MCP.
3. **Een eigenschap, met het gedrag als gegeven in het M3**: per waarde van de eigenschap wat er
   afwijkt van het type.

## Besluit

Optie 3. Het M3 krijgt het **elementsubtype** (`ElementSubtype`, lijst `subtypes` op het
`ElementType`): een verbijzondering van een elementtype die **geen eigen type** is. Eén
eigenschap van het element kiest met haar waarde het elementsubtype; het noemt alleen wat afwijkt
van zijn type (naam, icoon, weergave, aard, of het geheel aan het doel zit). Omzetten is een
eigenschap wijzigen. Reden van Mark: je zet een aggregatie vaak om in een compositie en terug, en
dat wil je niet als typewisseling.

- **Naam**: elementsubtype, niet "variant". Het patroon bestond al in het canonieke model
  (`entiteitSubtype`, `relatieSubtype`), daar nog met code per geval.
- **Taal**: in het M3 Engels (`ElementSubtype`, `subtypes`); in de Studio, het Profiel-ontwerp en
  de documentatie "elementsubtype". Bestaande Nederlandse namen in het M3 blijven.
- **Taakbalk**: een elementsubtype kan een eigen knop krijgen. Die maakt het type met de
  eigenschap alvast gezet. Dat dient ook linked data (Mark: "owl enz."), waar veel
  voorkomende relatiesoorten een snelknop verdienen.
- **In puur-uml**: de ruit is de eigenschap `aggregatie` van de associatie (geen, gedeeld,
  samengesteld). Het geheel blijft het doel. Een ruit mag ook tussen interfaces en enumeraties.

## Gevolgen

- De elementtypen `aggregatie` en `compositie` vervallen in puur-uml (3.0.0); bestaande modellen
  worden bij het laden omgezet. Wie een oudere Studio open heeft, ziet een omgezette lijn tot het
  verversen zonder ruit.
- Wie gedrag per type opzocht (leesvolgorde, boomstijl, projectboom, lijntekenaar), vraagt het nu
  per element.
- UML laat de ruit aan elk van beide uiteinden toe, maar aan hooguit één. Bij ons ligt het vast:
  het deel is de bron, het geheel het doel.
- Een compositie met een kardinaliteit boven 1 bij het geheel geeft een waarschuwing, geen
  weigering: een import mag het overtreden (UML: `multiplicity_of_composite`).
- Het canonieke model gebruikt voor zijn subtypen nog code; omzetten is een eigen stap.
- Een snelknop die meer dan één eigenschap zet, is geen elementsubtype. Dat bouwen we pas als het
  zich voordoet.

## Bronnen

- `docs/plans/2026-12-09 Elementsubtype en de associatie in puur-uml (plan).md`
- UML 2.5.1 (OMG formal/2017-12-05) §9.5.3, §9.9.1 AggregationKind, §9.9.17 Property, §11.8.1
- `web/vite/src/diagramcore/types/subtype.js`, `schema.js` (ElementSubtype), `m3.js`
- Werkt ADR-0015 uit; hangt samen met ADR-0017
