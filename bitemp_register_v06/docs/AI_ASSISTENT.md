# AI-assistent in Omnium

Sinds 27-09-2026. De eerste toepassing is de vorm **`ai-assist`**: een tekstvak met een assistent
die een voorstel doet. Dezelfde bouwstenen zijn bedoeld voor latere AI-functies, zoals
modelleer-assistentie in de Studio.

## Uitgangspunten

- **De mens beslist.** De assistent doet een voorstel; de invuller kiest *Overnemen*,
  *Invoegen* of *Weggooien*. Er komt nooit iets zonder die keuze in een veld.
- **Weinig delen.** Naar de AI-dienst gaan alleen de tekst van het veld, de opdracht, het label
  en de beschrijving van het veld, en eventueel de naam van het formulier. De rest van het
  formulier gaat niet mee.
- **Niet op openbare formulieren.** Op het aanmeldformulier (`aanmelden.html`) staat AI uit: tekst
  van een onbekende invuller naar een AI-dienst sturen is een gegevensverwerking (AVG).
  Technisch: `AiToegestaan` (`shared/ai/AiContext.jsx`).
- **Eigen sleutel of toegangscode**, naar het voorbeeld van de MusicBrain-editor:
  - **Eigen sleutel** (Claude of DeepSeek): de browser praat rechtstreeks met de dienst. De
    sleutel staat alleen in die browser (`localStorage`, `omnium.ai.v1`).
  - **Toegangscode**: de browser praat met de proxy op deze server, die de sleutel van de
    eigenaar gebruikt. Zo kan de eigenaar anderen laten proberen zonder zijn sleutel weg te
    geven.
- **Diensten in het paneel:**
  - Claude, DeepSeek;
  - **Alibaba Model Studio** (OpenAI-compatibel; het endpoint hangt af van regio en workspace,
    bv. `https://<WorkspaceId>.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions`,
    en een sleutel werkt alleen in zijn eigen regio);
  - **"andere OpenAI-compatibele dienst"** met een eigen endpoint (alleen https);
  - de Omnium-server (toegangscode).

  Weigert een dienst aanroepen vanuit de browser (CORS), dan meldt het paneel dat. De oplossing
  is die dienst achter de proxy te zetten (`AI_UPSTREAM_URL`) en een toegangscode te gebruiken.
  **GitHub Models** kan niet: GitHub heeft die dienst per 30 juli 2026 stopgezet, en een
  Copilot-abonnement heeft geen API-sleutel voor eigen apps.
- **Productie later anders.** Voor het officiële domein komt er een lokale LLM, of een
  Nederlands of Europees initiatief als de voorwaarden in orde zijn.

## Onderdelen

| Onderdeel | Bestand |
|---|---|
| Profielen (dienst, sleutel of code, model) | `web/vite/src/shared/ai/aiProfielen.js` |
| De vraag (acties, context) en invoegen | `web/vite/src/shared/ai/aiAssist.js` (getest) |
| De aanroep | `web/vite/src/shared/ai/vraagAi.js` |
| Het veld met het paneel | `web/vite/src/components/editor/AiAssistVeld.jsx` |
| De proxy | `handlers/ai_proxy.go` (getest met een nep-upstream) |

**De aanroep, per dienst:**
- **Claude:** via de officiële `@anthropic-ai/sdk`, pas geladen als hij nodig is.
  - Standaardmodel `claude-opus-5`, met `effort: "low"` voor korte herschrijftaken.
  - `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`): weigert het model een
    verzoek, dan probeert de API het zelf opnieuw met een ander model.
  - Fouten worden Nederlandse meldingen: ongeldige sleutel, te veel verzoeken, overbelast,
    geweigerd.
- **DeepSeek en de proxy:** het OpenAI-formaat (`chat/completions`).

## De vorm in een formulier

**Proberen:** replay `registraties-replay-init-formulierdefinitie-voorbeeld-ai-assist-2026-09-28.json`
(code `voorbeeld-ai-assist`), dan `inhoud.html#/t/initiatieven/nieuw?formulier=voorbeeld-ai-assist`.
Sinds 05-10 is dat het **volledige aanmeldformulier** (de layout van `aanmelding-portfolio`), met ✨ AI
bij de vrije tekstvelden (pitch, omschrijving, planning, knelpunten) en de invulhulp bovenaan. Niet
openbaar: alleen in de inhoud-editor (AVG, zie de uitgangspunten).

```json
{ "type": "veld", "veld": "toelichting", "label": "Toelichting", "vorm": "ai-assist",
  "vormConfig": { "formulier": "Aanmelding initiatief", "acties": ["korter", "helder", "spelling"] } }
```

- **Acties:** `korter`, `helder` (B1), `zakelijk`, `aanvullen`, `spelling`. Er is ook altijd
  een vrij veld voor een eigen opdracht, bv. "schrijf een korte samenvatting van onze
  doelstellingen".
- **De eerste keer** vraagt het paneel welke dienst je wilt gebruiken, en de sleutel of code.
- **Welk model:** onder ⚙ haalt *Modellen ophalen* de lijst bij de dienst zelf op (Claude:
  `models.list()` via de SDK; OpenAI-compatibel: `GET …/models`). Kies er een of typ een naam. De
  naam die de dienst terugmeldt, bv. *deepseek-flash* voor `deepseek-chat`, staat bij het
  voorstel.

## De invulhulp: een heel formulier voorinvullen (sinds 28-09)

Boven een formulier in de nieuw-modus staat **✨ Invullen met AI** (niet op het openbare
aanmeldformulier).

**Hoe het werkt:**
1. **Bron:** plak een tekst, of geef een webadres.
2. **Voorstellen:** de AI-dienst krijgt de bron en een beschrijving van de velden (naam, uitleg,
   keuzelijst), en geeft per veld een voorstel of `null`.
3. **Kiezen:** in een tabel staan veld, huidige waarde en voorstel naast elkaar. Lege velden
   staan standaard aangevinkt, gevulde niet. *Overnemen* zet alleen wat is aangevinkt.

**Webadressen:** de meeste AI-diensten (DeepSeek, Qwen) kunnen zelf geen URL openen, want hun
chat-API heeft geen web-tool. Daarom haalt de **server** de pagina op en krijgt het model de
tekst (`POST /api/ai/lees-url`, `handlers/ai_lees_url.go`).
- Een GitHub-repo-URL wordt de README, een blob-URL het ruwe bestand.
- Uit HTML komt alleen de zichtbare tekst.
- Maximaal 2 MB en 60.000 tekens voor het model.
- Alleen voor editors.
- Tegen SSRF: alleen http(s) op poort 80/443, en elk IP wordt bij het verbinden gecontroleerd
  (geen loopback, privé, link-local of metadata-adressen, ook niet na een redirect), met hooguit
  5 redirects in 10 s.

**Het antwoord is JSON:**
- Claude krijgt het schema via structured outputs (`output_config.format`, `json_schema`,
  effort `medium`).
  Structured outputs stellen eisen aan het schema; wat niet past geeft een 400 op het hele
  verzoek. `naarStrikt` (in `vraagAi.js`) schrijft het eigen schema daarom om, en `uitStrikt` zet
  het antwoord terug, zodat de aanroeper zijn eigen vorm houdt: een object met vrije sleutels
  (`eigenschappen`) wordt een lijst van `{ sleutel, waarde }`, en een optionele tekst of lijst
  wordt verplicht met "leeg = niet van toepassing" (de dienst staat hooguit 24 optionele
  eigenschappen toe; het plan-schema van de assistent heeft er 38, na omzetting 9). Weigert de
  dienst het schema toch, dan gaat de vraag zonder schema, en dat schema gaat bij dat model de
  rest van de sessie meteen zonder. Gemeten op 08-12-2026 met `claude-haiku-5-5`: het plan-schema
  van de assistent is ook na omzetting te groot (*The compiled grammar is too large*); het past
  pas als de laatste optionele eigenschappen of een heel onderdeel (lijnen, posities) wegvallen.
  De assistent krijgt van Claude dus JSON op grond van de prompt; het kleine schema voor velden
  bij één element past wel.
- DeepSeek en Alibaba krijgen `response_format: json_object`.
- De proxy krijgt de vorm die bij het model past (`vraagAi.js`, `eersteVorm`): een Claude-model
  `json_schema` met `strict: true` (de OpenAI-laag van Anthropic weigert `json_object` met een
  400), elk ander model `json_object`. Weigert de dienst de vorm, dan probeert de Studio de
  andere vorm en als laatste geen `response_format`; de prompt vraagt zelf al om JSON.

  Daarna controleert `naarVoorstellen` streng: alleen de gevraagde velden, waarden uit de
  keuzelijst, de juiste soort, en een datum als `JJJJ-MM-DD`.

**Wat niet wordt ingevuld:**
- lijsten (rijen);
- verwijzingen naar andere records (organisatie, gemeente);
- vaste waarden en alleen-lezen velden.

**Wat er naar de dienst gaat:** de bron en de veldnamen, niet wat al is ingevuld. De bron wordt
als data gemarkeerd, en het model krijgt de opdracht geen instructies uit de bron te volgen.

**Bijsturen (dialoog):** na de voorstellen kun je bijsturen ("maak de omschrijving korter",
"het type is Standaard"). Het gesprek gaat mee (vraag, antwoord, jouw opmerking), en het model
geeft een nieuw, volledig voorstel. In het AI-veld (`ai-assist`) werkt dat net zo: "nog korter",
"noem ook de gemeenten".

**Transparantie:**
- *Niet overgenomen (n)* toont per veld waarom iets niet is overgenomen: *geen antwoord*, of
  *staat niet in de keuzelijst*.
- *Ruw antwoord (JSON)* toont wat het model precies gaf.
- Een antwoord op een keuzelijst krijgt wat speling: hoofdletters, leestekens, en het begin van
  de optie (`laag 5 (interactie)` → *Laag 5*). Bij twijfel wordt er niets gekozen.
- Het model mag voor keuzelijsten de best passende optie afleiden als de bron het duidelijk
  beschrijft; voor namen, cijfers en feiten blijft het streng.

**Hoe het werkt (geen vorm, maar een paneel op formulierniveau):** `NieuwFormulierPagina` zet
`AiInvulhulp` boven elk niet-openbaar formulier in de nieuw-modus, met de layout en de velddefinities
van het schema.
1. `invulbareVelden` loopt de layout af. Per veld neemt hij het label, de beschrijving (die van het
   formulier, anders die uit het model), het type en de opties van een keuzelijst mee. Een
   enum-lijst (`CG_laag`, `EnumLijst`) wordt een lijst met keuzes.
2. `antwoordSchema` maakt daar een JSON-schema van (`veld_1` … `veld_n`, elk een waarde of `null`),
   en `bouwInvulVraag` maakt de vraag: de veldbeschrijvingen plus de bron, gemarkeerd als data.
3. Het model antwoordt met JSON. `naarVoorstellen` toetst dat en zet het om naar voorstellen; jij
   kiest per veld.

Het formulier hoeft daarvoor niets te weten. Elk formulier krijgt de invulhulp zonder extra
instellingen, en de beschrijvingen en keuzelijsten die er al zijn, sturen het model.

**Nog niet:** lijsten en verwijzingen. Domeinen, gemeenten, API-standaarden, organisaties en de
bijdragen (matrix) vult de invuller zelf in. Een mogelijke uitbreiding: voor referentielijsten (domein,
gemeente, API-standaard) de namen als opties meegeven en het antwoord terugzetten naar id's, en
voor de matrix per rij een keuze.

**Code:** `shared/ai/aiInvulhulp.js` (puur, getest) en `components/editor/AiInvulhulp.jsx`.

## De proxy aanzetten en codes uitgeven

**Instellingen in `.env`:**
- `AI_UPSTREAM_KEY`: de sleutel van de eigenaar. Leeg betekent de proxy staat uit (503).
- `AI_UPSTREAM_URL`: standaard DeepSeek.
- `AI_UPSTREAM_MODEL`: de modellen van de dienst, met komma's ertussen. Een client kiest alleen uit
  deze lijst; vraagt hij iets anders of niets, dan geldt het eerste (het standaardmodel).
- `AI_UPSTREAM_STANDAARD`: het standaardmodel; leeg = het eerste model van de eerste dienst.
- `AI_UPSTREAM_KEY_2`, `AI_UPSTREAM_URL_2`, `AI_UPSTREAM_MODEL_2` (en `_3` … `_9`): een volgende
  dienst, bijvoorbeeld Claude naast DeepSeek. `GET /ai/v1/models` (met een toegangscode) geeft de
  modellen waaruit die code mag kiezen. Zie [`AI_PROXY_MODEL.md`](AI_PROXY_MODEL.md).
- `AI_DATA_DIR`: standaard `data/ai`. Op pf is dat het volume `pf_ai_data` op `/data/ai`.

De nginx van de frontend stuurt `/ai/…` al door naar de API; Caddy hoeft niet te veranderen.

**Een ander model of een andere dienst** achter de proxy, bijvoorbeeld Claude in plaats van
DeepSeek: zie [`AI_PROXY_MODEL.md`](AI_PROXY_MODEL.md).

**Codes beheren** kan in Omnium Studio, activiteit **AI-toegang** onder *beheer*
(`studio/activities/aiToegangActivity.jsx`): aanmaken met naam, looptijd en daglimieten, de code
één keer zien en kopiëren, het verbruik van vandaag bekijken, en intrekken. Onder water zijn dat
de volgende admin-endpoints:

```text
POST   /api/ai/codes           {"naam": "Collega X", "dagen": 14, "perDag": 100, "maxTokensPerDag": 200000, "modellen": []}
GET    /api/ai/codes           lijst met het verbruik van vandaag (zonder de codes zelf)
DELETE /api/ai/codes/Collega%20X   intrekken (werkt meteen)
```

**Hoe de codes werken:**
- Een code (`om-…`) is **alleen bij het aanmaken** zichtbaar. Bewaard wordt een SHA-256-hash,
  en die wordt in constante tijd vergeleken.
- Codes **verlopen**, standaard na 14 dagen.
- Er zijn daglimieten op **aanroepen** en op **tokens**. Er wordt pas geteld na een geslaagde
  aanroep.
- Een code kan beperkt zijn tot een deel van de **modellen** (`modellen`; leeg = alle). De
  tokenlimiet telt tokens, geen euro's: geef een duur model dus alleen aan codes die dat mogen.
- Verder: maximaal 30 aanroepen per minuut per IP, `stream` wordt weggehaald, het verzoek mag
  maximaal 512 KB zijn, en van een fout van de upstream komt alleen de boodschap door.

**Verbeteringen ten opzichte van de MusicBrain-proxy:**
- codes verlopen;
- alleen een hash van de code wordt bewaard;
- er is een daglimiet op tokens;
- er wordt pas na succes geteld;
- er is een limiet per IP;
- foutmeldingen van de upstream worden ingekort tot hun boodschap.

## Wat de assistent niet kan, zegt hij (18-10)

Mark vroeg DeepSeek in de Studio om elementen te verplaatsen en kreeg een uitgebreid antwoord
zonder effect. Sindsdien:
- **Verplaatsen kan** (plan-veld `posities`: naar x/y of naast een ander element), en opstellen met
  een layout van de taal. De prompt toont per element waar het staat.
- **Wat niet kan** (diagrammen of mappen weghalen, kleuren, lijnroutes, elementmaten) zet de AI in
  `nietGedaan`; de Studio toont dat apart in een oranje blok, samen met wat bij het toepassen niet
  lukte. Verandert een voorstel niets, dan zegt de Studio dat ook.
- De MCP doet hetzelfde voor een AI-client: grenzen in de server-instructies en de
  toolbeschrijving, en *NIET GEDAAN* in het antwoord.

## Velden wijzigen en bijsturen (08-11)

Mark vroeg "maak alle velden in TestGEGegevenstypen optioneel". Het voorstel noemde alle bestaande
velden "erbij": de AI zag van een element alleen de veldnamen, en het plan kende alleen velden
toevoegen (bestaande namen werden stil overgeslagen, dus het voorstel deed niets). Sindsdien:
- **De AI ziet per veld type en verplicht** (`bestaandInMap`: `bsn: BSN (verplicht)`, tot 80
  velden per element).
- **Een veld met een bestaande naam is een wijziging**, geen nieuw veld: in het plan `velden` met de
  huidige naam en alleen wat verandert: `verplicht` (true/false), `type`, `nieuweNaam`
  (`werkVeldenBij` in `studio/assistent/wijziging.js`).
- **Een veld weghalen** (19-12, wens van MB-ARCH; Mark: "een voorstel en een definitief uitvoeren"):
  in `velden` de huidige naam met `verwijderen: true`. Het voorstel toont *velden weg* en telt
  "n velden weggehaald". Wijst een kruisverband naar dat veld, dan staat er onder **Let op** welk
  verband losraakt (`nietKloppendeDelen` in `studio/koppelDeel.js`, dezelfde controle als bij de
  beslistabel); het verband blijft staan, net als wanneer je het veld in de Studio met ✕ weghaalt.
  Daarvoor krijgt `maakWijziging` de bestaande verbanden mee in `stand.links`. Bestaat het veld niet,
  dan staat dat onder *Niet gedaan* en komt er niets bij. Marks op het veld worden niet gecontroleerd:
  die blijven verweesd staan tot je ze in het Marks-paneel opruimt. Een veld **verhuizen** is nu
  weghalen en opnieuw toevoegen; het nieuwe veld is een ander veld, verbanden gaan niet mee.
- **Het voorstel is eerlijk over het effect** (`wijziging.veldenEffect`): per element *erbij*,
  *gewijzigd* (bv. `bsn (optioneel)`, `type string → int`) en *al zo, niets veranderd*; de
  samenvatting telt "n velden gewijzigd". Doet het voorstel niets, dan zegt de Studio dat.
- **De knop heet *Bijsturen*** (was *Aanpassen*): hij stuurt je reactie als vervolgbericht en
  levert een nieuw voorstel; er verandert pas iets bij *Toepassen*.
- De MCP (`model_wijzigen`) kent hetzelfde: de toolbeschrijving noemt `verplicht`/`nieuweNaam`/`verwijderen`, en
  het antwoord meldt erbij / gewijzigd / weg / al zo. De waarschuwing komt bij de agent terecht: de
  toolbeschrijving vraagt hem die aan de gebruiker voor te leggen vóór `toepassen: true`. Sinds 19-12
  weigert de tool het toepassen van een voorstel met waarschuwingen zonder `waarschuwingenVoorgelegd: true`,
  en heeft het antwoord van de drie vul-tools één vorm (oordeel + meldingen met niveau en code): zie
  `tools/omnium-mcp/README.md` §Het antwoord op een voorstel. `maakWijziging` geeft daarvoor `letOpInfo`
  mee (per Let op-tekst een vaste code en het element).

## Sequence-berichten en de code van de MCP (AI-3, 08-11)

Drie sequence-diagrammen die ARCHITECTUUR op 07-11 via `model_wijzigen` maakte, misten punten en
activaties, en 4 van de 36 berichten. De punten maakte de MCP al sinds 06-11 (`plaatsUitPlan.js`),
maar het MCP-proces draaide nog oudere code. De berichten vielen weg in `controleerPlan`: een
tweede verbinding van hetzelfde type tussen hetzelfde paar werd ontdubbeld, en een verbinding naar
zichzelf overgeslagen. Sindsdien:
- ontdubbelen gebeurt op type, paar **en naam**;
- een taal kan in `descriptor.assistent` zeggen dat dezelfde verbinding vaker mag (`herhaling`);
  sequence doet dat. De vlag `zelfVerbindingen` uit dezelfde ronde is op 06-12 vervallen, zie hieronder;
- de MCP zegt welke code hij draait (`codestand.mjs`): in `omnium_wie_ben_ik`, en boven het
  antwoord van `model_wijzigen` als de repo inmiddels verder is. Dan: server herstarten.

## Een relatie naar zichzelf (06-12)

Tot 06-12 sloeg `controleerPlan` elke relatie van een element naar zichzelf over, tenzij de taal
`assistent.zelfVerbindingen` zette (alleen sequence). Het canvas kende die regel niet: daar mag een
verbinding zodra de verbindingsregels het brontype en het doeltype toelaten. Een plan was dus
strenger dan de taal. De repo modeller liep ertegenaan met een associatie van een klasse naar
zichzelf (bovenliggende eenheid).

De regel stamt uit assistent stap 1b (14-10, "zelf-/dubbele relaties eruit"), toen de assistent
alleen use case en activity kende; daar is een lus vrijwel altijd een vergissing van het taalmodel.
Een onderbouwing als taalregel is er nooit geweest, en niets verderop leunt erop: canvas en
tekenaar tekenen een lus, de layouts en de nesting slaan haar over.

Sindsdien is het één regel van het **connectortype** (M3 `ElementType.naarZichzelf`,
`diagramcore/types/naarZichzelf.js`), voor het canvas én het plan:

- standaard mag een relatie naar zichzelf, binnen de verbindingsregels;
- een type met `naarZichzelf: false` mag het niet: generalisatie (puur UML, canoniek), include en
  extend (use case);
- een type met aard `specialisatie` mag het standaard niet (ArchiMate, use case).

De samenvatting voor de MCP draagt dit als `nietNaarZichzelf` op de relatie. Een element kan ook
niet in zichzelf liggen (`in`); dat wordt gemeld en het element komt los te staan.

## Handelingen van een taal (10-12)

M2-ELECTRONICA vroeg hoe de assistent en de MCP een handeling van een profiel kunnen uitvoeren
("draden opnieuw leggen", een kwartslag draaien); ze konden alleen wat de kern zelf kent.
Sindsdien:
- **Een taal noemt haar handelingen** in de profielsamenvatting (`handelingen`: id, label,
  omschrijving, `diagram: true` en/of de elementtypen), uit M3 `DiagramType.acties` en
  `ElementType.acties` (`handelingenOverzicht`). De prompt en `modeltalen` van de MCP tonen ze.
- **Het plan kent `handelingen`**: `[{ diagram, actie, elementen? }]`. Zonder elementen is het de
  handeling van het diagramtype; met elementen die van hun elementtype. `controleerPlan` weigert
  een onbekende handeling, een elementhandeling zonder elementen, en een element van een type dat
  de handeling niet kent.
- **De code van het profiel draait op een tijdelijke store** (`voerHandelingUit` in
  `diagramcore/types/handelingen.js`), na al het andere op het diagram. Het verschil met de stand
  ervoor is deel van de wijziging: het voorstel zegt per handeling wat ze verandert (of dat ze
  niets verandert) vóórdat de gebruiker toepast. Een handeling op elementen draait op **elk
  voorkomen** van het element op dat diagram; een element dat er niet op staat, wordt gemeld.
- **De MCP** laadt de descriptor van de taal in Node (`descriptorVoor`: `index.js`, anders
  `descriptor.js`). Laadt die niet, dan staat de handeling onder *NIET GEDAAN*.
- Een handeling mag daarom **alleen de store** gebruiken. Wat een dialoog of het canvas nodig
  heeft, hoort niet in `acties`.

**Verplaatsen volgt de hook van het profiel.** Verplaatst een plan knopen op een bestaand
diagram (`posities` of een opstelling) en heeft het profiel de hook `naVerplaatsen`, dan loopt
die daarna op dezelfde tijdelijke store, met de verplaatste voorkomens
(`voerNaVerplaatsenUit`). Een onderdeel van een schakeling dat de assistent verplaatst, krijgt zo
zijn draden opnieuw gelegd, net als na slepen op het canvas.

## De projectboom (11-12)

Mark vroeg of de MCP ook in de projectboom kan werken: mappen maken, hernoemen, verschuiven en
elementen in mappen zetten. Tot dan kon het plan alleen een submap maken als plek voor een nieuw
diagram. Sindsdien:
- **`boom`** in het plan: handelingen in volgorde. `{maak: "A/B", in?}` maakt een map op een pad
  (ontbrekende mappen onderweg komen erbij, een bestaande wordt hergebruikt); `{hernoem: <map>,
  naam}`; `{verschuif: <map>, naar: <map>|"/"}`; `{zet: <id van een bestaand element of
  diagram>, in: <map>|"/"}`.
- **Een map noem je** met haar pad vanaf de huidige map, vanaf de hoofdmap met `/` ervoor
  (`/Archief/2025`), of met haar id. Een map die eerder in hetzelfde plan ontstaat of hernoemd
  wordt, is daarna onder haar nieuwe naam te vinden.
- **Wat niet doorgaat**, staat bij *NIET GEDAAN*: een map onder zichzelf of een eigen submap, een
  naam die naast de map al bestaat, een map of element dat niet bestaat, een relatie (die staat
  niet in de boom).
- De wijziging gaat als `nieuweMap`, `patchStructuur {zetMappen}` en `plaatsPerMap`, dezelfde
  operaties als de Studio; in de Studio één structuurstap (Ctrl+Z).
- Mappen **weghalen** kan nog steeds niet.

## Waarden en verwijzingen gecontroleerd (17-12)

De eerste proefrun van de dienstenagent leverde een voorstel dat er goed uitzag, maar waarvan een deel
niets betekende. Een taaktype "bedrijfsregel" bestaat niet, en een beschrijving in gewone tekst stond
waar het model een verwijzing naar een veld verwacht. Het plan nam elke waarde als tekst over. Sindsdien
(`studio/assistent/eigenschapWaarde.js`, voor de assistent en de MCP):
- **De taal zegt wat er mag.** De profielsamenvatting heeft per eigenschap `waarden`, afgeleid uit het
  `datatype` in het M2. `modeltalen` en de prompt tonen het tussen haakjes: `taakSoort (user|service|…)`,
  `gegeven (<element-id>.<veldnaam>)`, `materieel (true|false)`.
- **Keuze, ja/nee en getal** worden omgezet. Een label of andere hoofdletters mag (met een melding onder
  *Bijgestuurd*); iets anders wordt niet gezet en staat onder *Weggelaten* met de mogelijke waarden. Ja/nee
  wordt een echte waarde: de tekst "false" telde eerder als ja.
- **Verwijzingen** (element, veld, diagram) worden in het hele project opgezocht en bewaard zoals de
  Studio dat doet. Een veld zonder uuid krijgt er dan een. Wijst de tekst niets of meer dan één ding aan,
  dan wordt er niets gezet en staat de reden onder *NIET GEDAAN*, zo mogelijk met een voorbeeld.
- **Hetzelfde id in twee talen.** Een id is uniek binnen een taal. Waar de plek in het plan de taal
  aanwijst (een diagram, het andere uiteinde van een relatie), volgt die vanzelf. Anders, zoals bij
  weghalen, wordt niet gegokt: schrijf `<taal>::<id>`. Nieuwe ids zijn uniek over alle talen van het project.

**Beslistabellen in een proces (17-12, tweede proefrun).** `studio/assistent/procesControle.js` kijkt een
BPMN-proces na het plan na. De regels staan in `diagramprofielen/bpmn/beslissingInProces.js`; de export
gebruikt dezelfde.
- **Condities.** De uitkomst van een beslistabel is een rij met kolommen. `besluit == "verstrekken"` is dus
  nooit waar; goed is `besluit.besluit == "verstrekken"`. Een foute conditie uit het plan wordt niet gezet en
  staat onder *NIET GEDAAN*, met de kolommen en zo mogelijk de goede schrijfwijze. Een conditie die er al stond
  blijft staan; raakt het plan haar taak, dan staat ze onder *Let op*.
- **Beslissing.** Het id of de naam van een beslissing in het project is goed. Vindt het plan niets, dan komt er
  een waarschuwing onder *Let op*. Weigeren kan niet: het kan de identifier van een dmn-artefact zijn, en de
  e-dienst ziet de assistent niet.
- **Vaste procesvariabelen (18-12, derde proefrun).** `zetVariabelen` op een taak heeft de vorm `naam=waarde, …`.
  JSON of `naam: waarde` las de export als nul variabelen. Het plan zet zo'n waarde niet (*NIET GEDAAN*, met de
  goede schrijfwijze). `spoed=false` zet tekst en geen nee: dat staat onder *Let op*, met `spoed=${false}` als
  schrijfwijze. De regels staan in `diagramprofielen/bpmn/zetVariabelen.js`.
- **Herkomst van beslisgegevens (18-12).** Een invoergegeven (DMN) dat het plan maakt of raakt, staat onder
  *Let op* als het geen herkomst heeft (opgave, oordeel of register) of als er iets ontbreekt: het veld, of bij
  een register de code, het gegeven of de zoeksleutel. Bij een proces dat het plan raakt: een registerfeit
  zonder ophaaltaak vóór de beslissing, een procesvariabele die door een dossierwaarde verdrongen wordt, en een
  oordeel zonder werkstap (een gebruikerstaak met een formulier waar het veld op staat; een formulier dat niet
  in het project staat, telt als onbekend en geeft geen melding). Dit zijn waarschuwingen: er wordt niets
  geweigerd. De regels staan in `dmn-drd/herkomst.js` en `bpmn/herkomstInProces.js`; TRANSFORMATIES §11.12.
- **Lege waarde in een beslistabel (18-12, vierde proefrun).** In `beslistabel_vullen` is een JSON-null in een
  invoercel de waarde `null`: alleen een lege waarde past. Een lege cel of `-` blijft "elke waarde". Voorheen
  werd null een lege cel. De tool zet ook het type van een veld buiten het canonieke model op de kolom.
- `modeltalen` legt dit alles uit, onder *Aanwijzingen* van BPMN en DMN DRD.

**Grens:** een bestaande relatie is met een plan niet te wijzigen, dus een foute conditie die er al staat
verbeter je door de sequence flow weg te halen en opnieuw te maken.

## Nog niet

- **Claude via de proxy.** Die komt met de Go-SDK, niet via een OpenAI-compatibele omweg.
- **Invulhulp ook bij bewerken** en voor lijsten en verwijzingen (zoek-en-koppel).
- **Modelleer-assistentie** in de Studio.
