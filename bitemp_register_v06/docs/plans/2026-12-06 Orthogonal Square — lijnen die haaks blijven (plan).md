# Orthogonal Square — lijnen die haaks blijven (plan)

*06-12-2026, OMNIUM-UI (Claude). Aanleiding: Mark, 06-12, met een reeks EA-schermen: "orthogonal
square, dat altijd haaks blijft, maar bij slepen vanzelf hoeken maakt en hoeken weer inklapt."
Backlog: LIJN-1. Voorgaand werk op dezelfde branch (`feat/lijnen-ea`): Ctrl+Shift+A/D en de lijn
onder het buitenlabel (STUDIO.md §Lijnvormen).*

> **Stand 06-12:** stap 1–3 en 6 gebouwd op `feat/lijnen-ea` (Mark: scherpe hoeken; Ctrl+klik =
> haakse bult; bestaande lijnen haaks bij de eerste bewerking). Ook het oortje valt eronder. Stap 4
> (knikken bewaren na een elementsleep) en stap 5 (rondreis met EA) gebouwd 07-12; de rondreis
> loopt ook via EA's XMI 1.1 (`xmi11NaarQea.js`, Marks OrthSquareTestUML.xml).
> **08-12:** *Rounded* gebouwd als lijnvorm *Hoekig, afgerond* (`hoeken: "rond"`, STUDIO.md
> §Lijnvormen). Open: knikken bij een vastgezette zijde; Mark wil vastzetten eerst opnieuw bekijken
> (relatief aan het element in plaats van een vast punt).

## 1. Wat EA doet

*Orthogonal - Square* (EA: `Mode=3;TREE=OS`) is een lijn met vaste hoeken die je met de hand legt.
Er gelden drie regels:

1. **Altijd haaks.** Elk stuk lijn is horizontaal of verticaal, ook de stukken aan de uiteinden
   (die staan haaks op de rand van het element).
2. **Hoeken ontstaan vanzelf.** Versleep je een stuk zo dat het niet meer haaks bij het element
   uitkomt, dan zet EA er een hoek bij. Versleep je een element, dan schuift het eerste of laatste
   stuk mee en blijft het haaks.
3. **Hoeken klappen in.** Komen twee stukken in elkaars verlengde te liggen (of bijna), dan
   verdwijnt de hoek ertussen. Een lijn die je recht trekt, wordt weer één recht stuk.

## 2. Wat er al is

| Onderdeel | Waar | Stand |
|---|---|---|
| Vorm *hoekig* zonder knikken = EA Auto Routing | `zwevendeRand.orthogonaleUiteinden` | klaar (Ctrl+Shift+A) |
| Een haaks stuk verslepen, vorm vastleggen als knikken | `ConnectorEdge.startSegmentSleep` | klaar; zet bij een uiteinde een hoek erbij |
| Lijn met knikken: elk uiteinde mikt op zijn knik | `zwevendeRand.richtpuntOfAanhechtpunt` | **schuin** zodra een element verschuift |
| Knikken als polylijn tekenen | `ConnectorEdge.knikPad`, `tekenaar/lijnen.js knikPad` | klaar |
| EA-import `TREE=OS` → knikken haaks gemaakt | `qeaKern.knikkenVoor` / `maakHaaks` | klaar |
| Export *hoekig* → `Mode=3;TREE=OS` | `schrijfXmi.js STIJL_VOOR_VORM` | klaar |

Het gat zit dus in regels 2 en 3: na een verschuiving of een sleep worden de knikken niet
bijgewerkt. Dat gebeurt nergens.

## 3. Voorstel: *hoekig mét knikken* is Orthogonal Square

Ik stel geen nieuwe lijnvorm voor. Een hoekige lijn zonder knikken is Auto Routing. Zodra je er
een stuk van versleept, krijgt hij knikken, en dan geldt Orthogonal Square. Zo past het op EA:

- Ctrl+Shift+A maakt een lijn hoekig en wist de knikken.
- De export schrijft *hoekig* al als `TREE=OS`, en de import leest `TREE=OS` al als hoekig.

Vrije knikken (Ctrl+klik, schuine stukken; EA *Custom*) blijven horen bij *recht* en *krom*.

**Bestaande diagrammen:** een hoekige lijn waarvan de knikken niet allemaal haaks zijn (oude data,
of Ctrl+klik op een hoekige lijn), tekenen we zoals nu. De nieuwe regels gaan pas gelden als
iemand de lijn bewerkt. Zo verschuift er bij het openen niets.

## 4. De rekenkern (puur, gedeeld door canvas en tekenaar)

Een nieuwe module `diagramcore/canvas/haakseLijn.js`, naast `zwevendeRand.js`, met tests:

```js
/** Route van een Orthogonal Square-lijn: uiteinden haaks op de rand, hoeken zo nodig erbij, dan ingeklapt. */
haakseRoute({ bronRect, doelRect, knikken, bronOnder, doelOnder })
  → { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, knikken }

/** Dubbele punten weg, stukken in elkaars verlengde samenvoegen, bijna-gelijke x/y gelijktrekken. */
vereenvoudigHaaks(punten, tolerantie = 4) → punten
```

**Uiteinde (bron; doel gespiegeld).** Neem rechthoek R en de eerste knik k:

1. Ligt k **in** R (het element is eroverheen geschoven), laat die knik dan vallen en neem de
   volgende. Zijn er geen knikken meer, dan wordt het Auto Routing.
2. Valt k.x binnen R (met een marge van 6, gelijk aan `MARGE_RECHT`) en ligt k boven of onder R,
   dan loopt het eerste stuk **verticaal** en zit de aanhechting op (k.x, boven- of onderrand).
3. Valt k.y binnen R en ligt k links of rechts van R, dan loopt het eerste stuk **horizontaal**
   en zit de aanhechting op (linker- of rechterrand, k.y).
4. Ligt k schuin van R, dan komt er **een hoek bij**: c = (midden R.x, k.y) als k boven of onder
   R ligt, anders (k.x, midden R.y). Daarna klapt `vereenvoudigHaaks` c of k in als die in het
   verlengde ligt van het volgende stuk.
5. Een uiteinde aan de onderkant schuift omlaag met het buitenlabel (`onderLabel`, zoals sinds
   vandaag).

**Inklappen.** Na stap 1–4 doet `vereenvoudigHaaks` drie dingen:

- punten op minder dan 2px van elkaar weghalen;
- twee stukken in hetzelfde verlengde samenvoegen;
- een stuk dat bijna recht is (afwijking kleiner dan 4px) recht trekken, zodat de hoeken eromheen
  inklappen.

Dat laatste is EA's "klapt weer in".

## 5. Stappen

1. **Rekenkern + tests.** De gevallen uit Marks reeks worden testgevallen:
   - een element schuift opzij;
   - een stuk wordt in het verlengde gesleept (de hoek klapt in);
   - een stuk wordt voorbij de rand gesleept (er komt een hoek bij);
   - een knik komt in het element te liggen;
   - het element staat links, rechts, boven of onder.
2. **Canvas (`ConnectorEdge.jsx`).** Voor *hoekig + haakse knikken*: `haakseRoute` in plaats van
   `richtpuntOfAanhechtpunt`.
   - Tijdens het slepen van een element rekent elk frame opnieuw, uit de bewaarde knikken. Dat
     geeft het live meeschuiven.
   - Segment slepen: het voorbeeld loopt tijdens de sleep al door `vereenvoudigHaaks`, en bij
     loslaten worden de vereenvoudigde knikken bewaard.
   - Een eindstuk slepen schuift de aanhechting langs de rand (regel 2/3). Voorbij de rand komt
     er een hoek bij (regel 4); dat vervangt het vaste extra hoekpunt van nu.
3. **Tekenaar (`tekenaar/lijnen.js`).** Dezelfde aanroep, plus een pariteitstest in render-svc
   (SVG gelijk aan het canvas).
4. **Bewaren na een elementsleep.** De weergave rekent zelf, maar de bewaarde knikken lopen
   achter. Bij het loslaten van een element bewaren we de vereenvoudigde knikken van de hoekige
   lijnen die eraan hangen, in **dezelfde** store-stap als de verplaatsing (één ongedaan maken).
   Anders verschilt de export (XMI/qea) van wat je ziet.
5. **Import/export.**
   - qea/XMI: `TREE=OS` heen en terug, met een rondreistest.
   - ArchiMate exchange: bendpoints.
   - Een *hoekig* uit de import met niet-haakse knikken blijft vallen onder de regel voor
     bestaande diagrammen (§3).
6. **Docs + e2e.** STUDIO.md §Lijnvormen, BACKLOG LIJN-1, CHANGELOG. Eén Playwright-test: sleep
   een element en controleer dat alle stukken van de lijn horizontaal of verticaal blijven.

Volgorde: 1 → 2 → 3 kan zelfstandig uit en is al bruikbaar. Stap 4 maakt het af. Stap 5 is vooral
controleren.

## 6. Vragen aan Mark

1. **Hoeken: scherp of licht afgerond?** EA kent *Square* (scherp) en *Rounded*. *Hoekig* heeft
   nu afgeronde hoekjes van 4px. Voorstel: scherp, zoals de naam zegt.
2. **Ctrl+klik op een hoekige lijn.** Nu zet dat een vrije knik, en dan kan de lijn schuin
   worden. Voorstel: op een hoekige lijn zet Ctrl+klik een haakse hoek (twee punten), zodat de
   lijn haaks blijft.
3. **Mag een bestaande hoekige lijn met schuine knikken bij de eerste bewerking haaks worden?**
   Voorstel: ja, dat is wat je met hoekig bedoelt.

## 7. Buiten dit plan

- Automatisch om andere elementen heen routeren (EA doet dat ook niet bij Square).
- Lussen (bron = doel): die houden hun eigen hoekige oor.
- *Lateral* (`TREE=LH/LV`) en de boomstijl: blijven zoals ze zijn.
