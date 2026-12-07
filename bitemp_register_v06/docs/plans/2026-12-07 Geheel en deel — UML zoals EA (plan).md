# Geheel en deel — UML zoals EA (plan)

*07-12-2026, OMNIUM-UI (Claude). Aanleiding: rondreis EA ↔ Omnium (OrthSquareTestUML). Mark: "zoals EA
is meer mijn stijl. In ArchiMate lopen alle lijnen voor mijn gevoel andersom … mijn stijl is meer op
UML en dependency naar gebaseerd."*

## 1. Waar het om gaat

Bij een aggregatie of compositie is in Omnium het **geheel de bron** (de ruit aan het begin van de lijn,
`markerStart: "ruit"`). In EA is het **deel de bron**: je trekt de lijn van het deel naar het geheel, net
als een generalisatie van kind naar ouder, en de ruit staat aan het doel.

| | bron | doel | ruit |
|---|---|---|---|
| EA (UML) | deel | geheel | aan het doel |
| Omnium nu (puur-uml, MIM, SysML, CM, …) | geheel | deel | aan de bron |
| ArchiMate (specificatie) | geheel | deel | aan de bron |

UML zelf kent bij een associatie geen bron en doel: alleen twee uiteinden, waarvan er één "composite"
is. Bron en doel zijn een afspraak van het tool.

Sinds 07-12 vangt de export dit op (`schrijfXmi.naarEaRichting`): EA krijgt zijn eigen richting terug.
Dit plan gaat over de **richting in Omnium zelf**.

## 2. Voorstel

UML-talen volgen EA: **deel = bron, geheel = doel, ruit aan het doel**. Dat sluit aan op hoe Omnium een
generalisatie al ziet (de verbinding wijst naar de ouder, `layoutStijl.wijstNaarOuder`, ook bij de
boomstijl). ArchiMate blijft zoals de specificatie het wil.

### Welke talen

| Taal | Ruit nu | Voorstel |
|---|---|---|
| puur-uml (aggregatie, compositie) | bron | **omdraaien** (fase 1) |
| MIM 1.2 (gegevensgroep, …) | bron | omdraaien, mits EA-MIM-modellen het zo tekenen: eerst nagaan met een MIM-.qea |
| SysML (deel-eigenschap) | bron | nagaan; volgt waarschijnlijk UML |
| CM / canoniek-uml (compositie ENT → GE) | bron (ENT) | **apart besluit** (fase 2), zie §4 |
| formulier, toegangsregel | bron | niet: geen UML, geen EA-rondreis |
| ArchiMate | bron | niet: specificatie |

## 3. Fase 1: puur-uml

1. **Descriptor**: ruit naar het einde (`markerEnd: "ruit"` / `"ruit-open"`); `navigatiePresentatie`
   en de verbindingsregels nalopen (bron en doel zijn nu beide klasse; bij datatype/interface checken).
   Aggregatie/compositie krijgen `wijstNaarOuder` (boomstijl: de lat bij het geheel).
2. **Motor**: de tekenaar zet de ruit nu als polygon op het **begin** van de lijn (`tekenaar/lijnen.js`);
   ook op het einde mogelijk maken (het canvas kan dat al via `markerEnd`). Pariteitstest.
3. **EA**: import zonder omdraaien voor puur-uml (`qeaNaarPuurUml.aggregatie` → `omgedraaid: false`);
   `naarEaRichting` alleen nog voor talen die de oude richting houden (vlag per profiel).
4. **Migratie** van bestaande puur-uml-modellen: per aggregatie/compositie source ↔ target, de
   `bron…`/`doel…`-gegevens (multipliciteit, rol, navigeerbaar, geordend, …) wisselen, en op elk diagram
   de knikken omkeren (`lijnen[id].knikken`), plus vaste handles (`sourceHandle`/`targetHandle`) en
   labelposities per zijde. Als **profielmigratie** bij het laden (versie van puur-uml omhoog, zoals
   andere profielmigraties), zodat ook projecten op app en pf meegaan; via de sync wordt het een
   gewone operatie. Eerst een droge run die telt wat er verandert.
5. **Tests**: rondreis EA (geen omdraaien meer, dezelfde GUID's en uiteinden), migratie (een model voor
   en na), e2e met een compositie op het canvas.

Omvang: een dag, waarvan de migratie het meeste werk is. Op app: alleen projecten met puur-uml-
composities (o.a. Open Gegevenslaag, eigenaar claude).

## 4. Fase 2: het canonieke model (ENT → GE)

In CM is een compositie de structuur van het register: een entiteit (ENT) met haar gegevenselementen
(GE), van ENT naar GE. Omdraaien raakt meer dan de tekening:
- de V3-adapter en de codegen lezen bron = entiteit;
- elk CM-project (ook op Fundament en de inrichting van e-diensten) moet mee;
- CM gaat niet heen en weer met EA via deze route, dus de EA-reden speelt er niet.

Voorstel: CM **niet** in fase 1. Wil je CM toch omdraaien voor de eenheid, dan alleen in de tekening
(ruit en pijlrichting aan de GE-kant tonen) en het model laten zoals het is; dat is een descriptor-
wijziging zonder migratie. Te beslissen door Mark.

## 5. Besluiten (Mark 07-12)

1. **Fase 1 alleen puur-uml.** MIM en SysML later, als aparte stap, na controle met een EA-voorbeeld.
2. **CM blijft zoals het is** (ENT → GE, ruit aan de bron); geen tekening omdraaien, geen migratie.
3. **Migratie bij het openen**, ook voor projecten op de server (app, pf), zodra iemand ze in de
   nieuwe Studio opent. Mark: "Dit kan worden gedetecteerd via de profielversie toch?" — zie §6.

## 6. Gebouwd (fase 1, 07-12)

- **Waarom een merkteken naast de profielversie.** De versie (2.0.0, major) staat in het werkbestand
  (`profielVersies`) en laat een oudere Studio waarschuwen. Maar ze reist niet mee in de operaties
  naar de server (die dragen alleen `elements` en `diagrams`), en de render-service krijgt haar niet.
  Een tweede client zou dan een oude snapshot plus de omdraai-operaties laden en alles nog eens
  omdraaien. Daarom draagt elke aggregatie/compositie in de nieuwe richting `geheelAanDoel: true`,
  en draait de migratie alleen om wat dat mist. Idempotent, en het merkteken gaat in dezelfde
  operatie mee als het omdraaien.
- **Code:** `puur-uml/geheelDeel.js` (migratie, merkteken, `spiegelLijn`, `telOudeRichting`),
  descriptor puur-uml 2.0.0 (`markerEnd`, `ouderAanDoel`, hiërarchie omgekeerd, hooks), M3
  `ouderAanDoel` (profiel-ontwerp 1.4.0), DiagramType-hook `nieuwElement` in de store, ruit aan het
  einde in canvas en tekenaar, omhangen met een omgekeerde hiërarchie, EA-import zonder omdraaien,
  export laat gemerkte lijnen staan, assistent/MCP (`deelNaarGeheel`, merkteken in `wijziging.js`),
  metamodel-generator in de nieuwe richting.
- **Tests:** `geheelDeel.test.js` (7), EA-tests bijgewerkt, e2e `90-studio-geheel-deel-uml`.
- **Bekend:** zolang een oudere Studio open staat (vóór herladen) kan die een compositie in de oude
  richting toevoegen die de nieuwe Studio als nieuw ziet. Na uitrol en herladen speelt dat niet.
  De repo-modeller maakt nog de oude richting zonder merkteken; die draait gewoon om.

## 7. Nog open

- MIM en SysML (fase 1b): nagaan met een EA-voorbeeld (.qea), dan zelfde aanpak.
- Een droge run op app (alleen lezen): hoeveel composities per project omdraaien (`telOudeRichting`).
