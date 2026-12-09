# ADR-0015: Een associatie is een soort klasse, met een bron en een doel; geen meervoudige overerving

- **Status**: Aanvaard
- **Datum**: 2026-12-08 (de uiteinden generalisatie, dependency en notitielijn: 2026-12-09)
- **Besloten door**: Mark (zijn voorstel), met M3-MOF en M2 (Claude) geraadpleegd

## Context

Een ingelezen UML-model gebruikt veel associatieklassen die zelf weer relaties hebben: de
associatieklasse is het geheel van composities en het begin van een associatie. In het profiel
puur-uml kon dat niet. Een associatie was daar een lijn die attributen kon krijgen, maar geen
mogelijk uiteinde van een andere lijn. Een import zette zulke lijnen wel in het model, omdat het
inlezen geen verbindingsregels toetst: het model was strenger op het canvas dan in de import.

In UML 2.5.1 (§11.8.2) erft een AssociationClass van Class én van Association: "both an
Association and a Class". Ons M3 kent één ouder per elementtype.

## Overwogen opties

1. **Klein**: de associatie alleen toevoegen aan het bereik van de andere lijnen. Werkt op het
   canvas, maar de associatie blijft "een lijn die toevallig attributen heeft".
2. **Meervoudige overerving in het M3**: een type dat van klasse en van associatie erft, zoals UML.
   Bouwbaar, maar raakt de overervingsregels, het bevroren metametamodel, het projectformaat en het
   Profiel-ontwerp.
3. **Het patroon van het canonieke model**: een associatie is primair een soort klasse, met een
   bron en een doel. In het CM erft de relatie zo van het gegevenselement.

## Besluit

Optie 3. In puur-uml **erft `associatie` van `klasse`** en is ze zelf een connector, met een bron en
een doel. Ze heeft daardoor attributen, operaties en `abstract`. Boven klasse, interface,
enumeratie en datatype staat een abstracte `classifier` voor wat zij delen.

> Een associatie zonder attributen of operaties is onze oplossing voor de gewone associatie, en
> die met voor de associatieklasse.

**Meervoudige overerving bouwen we niet**, tot er een geval is dat één ouder niet kan dragen. In
ons M3 is een connectortype geen aparte metaklasse maar een elementtype met een vlag
(`isConnector`); de ruit uit UML ontstaat bij ons dus niet.

Een associatie mag uiteinde zijn van een associatie (ook met een ruit), en ook van een
generalisatie, een dependency en een notitielijn (Mark, 09-12: "Eigenlijk mooi"). De rem op eindeloos nesten: wie in een verbindingsregel een
knooptype noemt, krijgt de connectortypen die ervan erven niet vanzelf mee; een connector als
uiteinde noem je uitdrukkelijk.

## Gevolgen

- Formeel is elke associatie een klasse, ook de kale. In UML is alleen de associatieklasse dat;
  een kale Association is daar wel al een Classifier. Bij een export kiezen we per associatie:
  met velden, als uiteinde of abstract wordt het een associatieklasse.
- De associatieklasse kan op een diagram staan zonder haar bron en doel. Dat is geen fout: een
  diagram is een uitsnede.
- Interface, enumeratie en datatype hebben via `classifier` ook de eigenschap `abstract`
  (UML 2.5.1 §9.9.4).
- Het Profiel-ontwerp tekent een connectortype nog als lijn; het vak met attributen van de
  associatie is daar alleen als tekst zichtbaar. Dat is een open punt.

## Bronnen

- `docs/plans/2026-12-09 Elementsubtype en de associatie in puur-uml (plan).md`
- UML 2.5.1 (OMG formal/2017-12-05) §9.9.4 Classifier, §11.8.1 Association, §11.8.2 AssociationClass
- `web/vite/src/diagramprofielen/puur-uml/index.js`, `web/vite/src/diagramcore/types/erfenis.js`
- Hangt samen met ADR-0016 en ADR-0017
