# Elementsubtype en de associatie in puur-uml (plan)

**Datum:** 09-12-2026 · **Sessie:** M2 (Claude), met M3-MOF · **Besluiten Mark:** 08-12-2026.

**Status:** gebouwd op branch `feat/elementsubtype`. Open punten in §6.

## 1. Aanleiding

Een ingelezen UML-model gebruikt veel associatieklassen die zelf weer relaties hebben (het geheel
van een compositie, het begin van een associatie) en die aan een lijn met een ruit hangen. In
puur-uml kon dat niet op het canvas: een associatie was geen mogelijk uiteinde, en aggregatie en
compositie waren losse lijntypen zonder attributen. Een import kon het wel, want het inlezen
toetst geen verbindingsregels.

## 2. Wat UML zegt (UML 2.5.1, formal/2017-12-05)

- **Associatieklasse** (§11.8.2): erft van Class én Association, "both an Association and a
  Class". Het vak en de lijn zijn één modelelement met één naam. Regel `cannot_be_defined`: ze mag
  niet tussen zichzelf en iets anders liggen.
- **Aggregatie en compositie** zijn geen eigen metaklassen maar een eigenschap van een uiteinde:
  `Property.aggregation` met `none`, `shared`, `composite` (§9.9.1, §9.9.17). Alleen een binaire
  associatie mag een ruit hebben, aan één kant (`binary_associations`). Bij composite is de
  kardinaliteit aan de kant van het geheel hooguit 1 (`multiplicity_of_composite`): een deel hoort
  op één moment bij hooguit één geheel.
- **Abstract** zit op Classifier (§9.9.4); **afgeleid** op Association en op een uiteinde.
- Elke associatie mag als ruit met een lijn per uiteinde getekend worden (§11.5.4).

## 3. Besluiten

1. **De associatie is een soort klasse, met een bron en een doel** (het patroon van het canonieke
   model, waar de relatie van het gegevenselement erft). `associatie` erft `klasse` en is zelf een
   connector. Geen meervoudige overerving: in ons M3 is een connectortype een elementtype met een
   vlag, dus één ouder is genoeg. Notitie van Mark bij het type: *een associatie zonder attributen
   of operaties is onze oplossing voor de gewone associatie, en die met voor de associatieklasse.*
2. **De ruit is een eigenschap, geen type**, zoals UML. Reden (Mark): je zet een aggregatie vaak
   om in een compositie en terug, en dat mag geen typewisseling zijn.
3. **Nieuw M3-begrip: het elementsubtype** (`ElementSubtype`, lijst `subtypes` op het
   `ElementType`). Mark herkende het uit het CM (`entiteitSubtype`, `relatieSubtype`), waar het nog
   met hooks is gemaakt; dat hoeft niet meteen om. In het M3 Engels, in Studio en docs
   "elementsubtype".
4. **Een ruit mag ook tussen interfaces en enumeraties** (het bereik van de associatie).
5. **Taakbalk:** een elementsubtype kan een eigen knop hebben.

## 4. Het elementsubtype (M3)

Een verbijzondering van een elementtype die geen eigen type is. Eén eigenschap van het element
(`property`) kiest met haar waarde (`value`) het elementsubtype; het noemt alleen wat afwijkt
(label, kort, icoon, omschrijving, stereotype, kleur, taakbalkGroep, edgePresentatie, aard,
ouderAanDoel). `inPalet` (standaard uit) geeft een eigen knop in de taakbalk.

- Kern: `diagramcore/types/subtype.js` — `subtypeVan`, `effectiefType` (het type met het
  elementsubtype eroverheen), `soortSleutel` ("associatie#compositie"), validatie.
- Regels: één eigenschap per type; elke waarde en elk id één keer; de eigenschap bestaat en de
  waarde is een van haar keuzes; geen waarde is het type zelf.
- Volgorde bij een lijn: type → elementsubtype → hook `edgePresentatie`.
- Erfenis: per id samenvoegen, het kind wint (het hele elementsubtype, niet per veld). Vingerafdruk: alleen als een type elementsubtypen
  heeft (property, value, aard, ouderAanDoel); profielen zonder houden hun vingerafdruk.
- Wie per soort een lijst bijhoudt, gebruikt de soortsleutel: de leesvolgorde
  (`regelsVoorStijl`), de boomstijl (per element), de hiërarchie van de boom (een regel mag
  `{type, subtype}` noemen; bij registratie leidt de motor de voorwaarde `waar` af, niet
  opsombaar, zodat ze niet in een geschreven profiel komt).
- Taakbalk: een knop per elementsubtype met `inPalet`; de verbindingsmodus onthoudt type plus
  elementsubtype, en het nieuwe element krijgt de eigenschap gezet.
- Assistent en MCP: de taalbeschrijving noemt de elementsubtypen bij hun relatie; een plan mag
  een elementsubtype bij zijn naam noemen ("compositie") en krijgt dan het type met de eigenschap.
- Profiel-ontwerp 1.5.0; `docs/metamodel/` opnieuw gegenereerd. De rondreis door het
  Profiel-ontwerp en het sidecar-project is exact: `subtypes` en `{type, subtype}` in de
  hiërarchie komen terug (de meetlat `profielRondreis` blijft leeg).

## 5. Puur-uml 3.0.0

- `classifier` (abstract): kleur en `abstract`. Klasse, interface, enumeratie en datatype erven
  ervan. Zichtbaar gevolg: interface, enumeratie en datatype hebben nu ook het vinkje abstract.
- `associatie` erft `klasse`: attributen, operaties, abstract. Eigen aard "associatie". Uiteinden:
  klasse, interface, enumeratie én associatie.
- Eigenschap `aggregatie` (geen, gedeeld, samengesteld) met de elementsubtypen `aggregatie` en
  `compositie` (open en dichte ruit aan het doel, `ouderAanDoel`, aard "insluiting", eigen knop).
  Het geheel blijft het doel (2.0.0).
- De elementtypen `aggregatie` en `compositie` zijn weg. **Migratie** in `migreerModel`
  (`geheelDeel.js`): eerst de oude richting omdraaien (2.0.0), dan het type omzetten naar een
  associatie met de eigenschap. Idempotent: het oude type-id is het kenmerk. Het merkteken
  `geheelAanDoel` vervalt. Wat nog met het oude type binnenkomt (een lezer, plakken), wordt bij
  het toevoegen omgezet. Niet via `hernoemdeTypen`: dat draait vóór de migratie en neemt weg of
  het een aggregatie of een compositie was.
- Generalisatie en dependency mogen ook van en naar een associatie(klasse); de notitielijn ook
  (bevestigd door Mark, 09-12).
- **Een lijn eindigt op een vak, nooit op een lijn.** Een connector waar op het diagram een
  andere lijn aan vastzit, toont als vak, ook leeg en ook als de keuze "lijn" was
  (`uiteindeConnectoren`, `effectieveConnectorGedaante`). De tekenaar verwerkt eerst de lijnen
  tussen knopen en dan de lijnen die aan zo'n vak hangen.
- **Controles** (waarschuwing in de inspector, een import mag het overtreden): een compositie met
  een kardinaliteit boven 1 bij het geheel; een associatie die zichzelf als uiteinde heeft, direct
  of via een keten.
- EA-lezer en XMI-schrijver volgen: een EA-aggregatie wordt een associatie met de eigenschap, en
  de export schrijft `aggregation` uit de eigenschap. Het M3-model in puur-uml en de
  repo-modeller volgen ook.

## 6. Open punten

- **Profiel-ontwerp.** Een connectortype is daar een lijn per (bron, doel)-paar; het compartiment
  van de associatie en de elementsubtypen staan alleen als JSON in het eigenschappenpaneel.
  Voorstel M3-MOF: een connectortype dat ook een knoop is, tekenen als vak met een bron- en een
  doellijn. Af te stemmen met OMNIUM-UI.
- **Import waarschuwt nog niet** voor lijnen buiten de verbindingsregels.
- **XMI-export** schrijft een associatie met velden nog als uml:Association, niet als
  uml:AssociationClass; een lijn naar een associatieklasse gaat niet mee.
- **De boom** toont een associatieklasse niet als knoop; haar delen blijven daarom wortels.
- **Assistent:** een lijn naar een associatieklasse plannen kan nog niet.
- **Naam van het type in boom en inspector:** een compositie heet daar "Associatie".
- **Keuzemenu na het trekken van een lijn** noemt de elementsubtypen nog niet.
- **LayoutSelector** kan niet op een elementsubtype kiezen: een regel op het type geldt voor al
  zijn elementsubtypen.
- **De ruit staat twee keer** in puur-uml: in het elementsubtype en in een tabel voor de hook
  `edgePresentatie` (de navigeerbaarheid moet weten dat het uiteinde bezet is). Geeft de kern de
  presentatie van type plus elementsubtype aan de hook mee, dan kan die tabel weg.
- **Eigen vorm per elementsubtype** voor een vak (raakt gedaanten en ShapeSets): niet uitgezocht.
- **CM** gebruikt voor zijn subtypen nog hooks; omzetten naar elementsubtypen is een eigen stap.
- **Bizzdesign-lezer** (TRANSFORMATIES) maakt nog de oude typen; die worden bij het toevoegen omgezet.
