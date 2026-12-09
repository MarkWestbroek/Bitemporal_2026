# ADR-0017: Een relatie als ding: een lijn eindigt op een vak of een punt, nooit op een lijn

- **Status**: Aanvaard
- **Datum**: 2026-12-08
- **Besloten door**: Mark voor de connector als vak (de associatieklasse). De knoop als
  verbinding en "geen connector met meer dan twee uiteinden" zijn een voorstel van M3-MOF en M2
  (Claude) dat Mark niet tegensprak; het begon met zijn eigen gedachte dat een verbinding "een
  speciaal soort classifier met 2..* doelen" kan zijn.

## Context

Twee vragen kwamen op hetzelfde uit. In UML moet een relatie zelf weer relaties kunnen hebben
(de associatieklasse). En in een elektronisch schema raakt één verbinding vaak meer dan twee
pootjes, terwijl een connector in ons M3 precies een bron en een doel heeft. Eerder leek daardoor
"UML een graaf en een schema niet".

## Overwogen opties

1. **Een connector met meer dan twee uiteinden** in het M3. Dan moet alles wat nu op bron en doel
   rekent mee: canvas, tekenaar, router, projectformaat, de sync-operaties, de kruisverbanden.
2. **De relatie wordt zelf een ding**, en de lijnen eraan blijven binair.

## Besluit

Optie 2, als één patroon met twee vormen:

- **Connector als vak**: een relatie tussen twee dingen, met eigen gegevens. Het type is een
  connector, en met gegevens (of als er iets aan vastzit) toont ze als vak. Voorbeelden: de
  associatieklasse in puur-uml, de relatieklasse in het canonieke model.
- **Knoop als verbinding**: een relatie tussen meer dan twee dingen. Het type is een knoop, en
  elk uiteinde hangt eraan met een gewone, binaire lijn. Voorbeelden: de junction in ArchiMate,
  een associatie tussen drie klassen (in UML de ruit), een net in een elektronisch schema.

Voor beide geldt: **een lijn eindigt op een vak of een punt, nooit op een lijn.** Een connector
waar een andere lijn aan vastzit, toont dus altijd als vak, ook als hij leeg is. En een connector
mag niet zichzelf als uiteinde hebben, direct of via een keten (UML 2.5.1 §11.8.2,
`cannot_be_defined`).

Een connector met meer dan twee uiteinden bouwen we niet.

## Gevolgen

- Hoe diep relaties aan relaties kunnen hangen, ligt niet vast in het M3. Het profiel noemt per
  lijnsoort welke uiteinden mogen; daar houdt het op.
- UML zegt hetzelfde over notatie: elke associatie mag als ruit met een lijn per uiteinde
  getekend worden (§11.5.4).
- **Richting voor een elektronisch schema, nog niet besloten en niet beproefd:** het model is de
  netlijst, het diagram is de bedrading. Een net is een knoop (een stip), een draad een binaire
  lijn van een pootje naar het net, een pootje een poort op de rand van zijn onderdeel, de
  binnenkant van een IC ligt in het IC-blok, en aarde en voeding zijn een net met een eigen
  symbool. Het werk zit in het tekenen: een stip pas bij drie of meer draden, stippen op
  splitsingen, draden met een gedeelde stam, draaien en spiegelen van een onderdeel. Wat daarvoor
  in het M3 ontbreekt, is nog niet uitgezocht. De sessie M2-ELECTRONICA werkt dit uit.
- Een kring van connectoren is een waarschuwing bij het element, geen weigering bij het verbinden:
  een nieuwe lijn kan geen kring sluiten, een import of het omhangen van een uiteinde wel.

## Bronnen

- `docs/plans/2026-12-09 Elementsubtype en de associatie in puur-uml (plan).md`
- `web/vite/src/diagramcore/types/schema.js` (uitleg bij `isConnector`)
- `web/vite/src/diagramcore/canvas/materialiseerConnectoren.js` (`uiteindeConnectoren`)
- UML 2.5.1 (OMG formal/2017-12-05) §11.5.4, §11.8.2
- Hangt samen met ADR-0015 en ADR-0016
