# AI-proxy: een ander model kiezen (DeepSeek, Claude, …)

Hoe je instelt welke modellen de Omnium-proxy (`/ai/v1/chat/completions`, `handlers/ai_proxy.go`)
aanbiedt, van één of meer diensten. Het gaat om de route **toegangscode**. Gebruikers met een eigen sleutel kiezen zelf
in het AI-paneel. Achtergrond: [`AI_ASSISTENT.md`](AI_ASSISTENT.md).

## Waar

In `/srv/omnium-pf/.env` op de VPS (lokaal: `bitemp_register_v06/.env`):

| Variabele | Betekenis |
|---|---|
| `AI_UPSTREAM_URL` | Het OpenAI-compatibele endpoint (`…/chat/completions`). Leeg = DeepSeek. |
| `AI_UPSTREAM_KEY` | De sleutel van de eigenaar. Leeg = de proxy staat uit (503). |
| `AI_UPSTREAM_MODEL` | De modellen van deze dienst, met komma's ertussen. Het eerste is het standaardmodel. |
| `AI_UPSTREAM_STANDAARD` | Het standaardmodel, een van de opgegeven modellen. Leeg = het eerste model van de eerste dienst. |
| `AI_UPSTREAM_KEY_2`, `AI_UPSTREAM_URL_2`, `AI_UPSTREAM_MODEL_2` | Een tweede dienst; zo ook `_3` tot en met `_9`. De compose-bestanden geven `_2` en `_3` door. |

Een omgevingsvariabele is één tekst; een lijst kan dus alleen als tekst met een scheidingsteken.
Daarom zijn de **diensten genummerd** (één sleutel per regel, zodat je er één kunt vervangen zonder de
andere te raken) en staan de **modellen** van een dienst als kommalijst. `_1` mag ook voor de eerste
dienst. Een volgende dienst telt alleen mee met sleutel, adres én modellen.

## Kiezen en aanbieden

- De client geeft in `model` aan wat hij wil. Staat dat model in een van de lijsten, dan gaat de
  aanroep naar de dienst van dat model, met de sleutel van die dienst.
- Vraagt de client niets of iets wat niet in de lijsten staat, dan geldt het **standaardmodel**:
  `AI_UPSTREAM_STANDAARD`, of anders het eerste model van de eerste dienst. Mag een code dat model
  niet gebruiken, dan krijgt hij het eerste model dat hij wel mag. Een client kan dus nooit een model kiezen dat jij niet hebt
  opgegeven. Oudere clients die een vaste modelnaam meesturen, blijven daardoor werken.
- `GET /ai/v1/models` (met een toegangscode, in de vorm van OpenAI) geeft de modellen waaruit die
  code mag kiezen, met `standaard` erbij. De Studio gebruikt dit bij *Modellen ophalen* in het
  AI-paneel (dienst *Omnium-server*); het modelveld leeg laten betekent het standaardmodel.
- Een **toegangscode** kan beperkt zijn tot een deel van de modellen (activiteit *AI-toegang*, of
  `"modellen": […]` bij `POST /api/ai/codes`). Leeg = alle. De daglimiet telt tokens, geen euro's:
  geef een duur model alleen aan codes die dat mogen.
- Staat hetzelfde model bij twee diensten, dan hoort het bij de eerste.
- Het verbruik (`usage.jsonl`) noemt per aanroep het model.

Zet **geen commentaar achter een waarde** (`AI_UPSTREAM_MODEL=deepseek-chat # …`). Docker
neemt dat mogelijk mee als deel van de waarde.

## Instellingen per dienst

**DeepSeek** (sinds 28-09-2026 op pf):
```
AI_UPSTREAM_URL=            (leeg = https://api.deepseek.com/chat/completions)
AI_UPSTREAM_KEY=sk-…
AI_UPSTREAM_MODEL=deepseek-chat
```

**Claude ernaast**, via het OpenAI-compatibele endpoint van Anthropic, als tweede dienst:
```
AI_UPSTREAM_KEY_2=sk-ant-…  (console.anthropic.com)
AI_UPSTREAM_URL_2=https://api.anthropic.com/v1/chat/completions
AI_UPSTREAM_MODEL_2=claude-sonnet-5-5,claude-haiku-5-5
```
Zet het adres van de eerste dienst en het standaardmodel er uitdrukkelijk bij; dan staat in de `.env`
wat er gebeurt en hangt het niet van de volgorde af:
```
AI_UPSTREAM_URL=https://api.deepseek.com/chat/completions
AI_UPSTREAM_STANDAARD=deepseek-chat
```

Welk Claude-model (controleer de actuele namen bij Anthropic; de proxy geeft de naam ongewijzigd door):
- `claude-sonnet-5-5`: aanbevolen voor codes die je aan anderen geeft; goed en duidelijk goedkoper.
- `claude-opus-5-5`: sterker, maar per token een stuk duurder. Via de proxy betaalt de eigenaar
  alles; beperk het tot de codes die het mogen.
- `claude-haiku-5-5`: het goedkoopst.

Gebruik voor de Claude-sleutel in een `.env` **niet** de naam `ANTHROPIC_API_KEY`: Claude Code leest
die naam ook en rekent dan via die sleutel af.

**Alibaba (Qwen)** of een andere OpenAI-compatibele dienst: zet de URL van die dienst, de
sleutel en de modelnaam. Een Alibaba-sleutel werkt alleen in zijn eigen regio.

## Beperkingen van Claude via het compatibele endpoint

- **JSON alleen via `json_schema`.** Dat endpoint accepteert alleen `response_format:
  json_schema` met `strict: true`; `json_object` geeft een 400 (*Input should be 'json_schema'*,
  gezien op app 08-12-2026). De Studio stuurt daarom bij een Claude-model het schema mee en
  probeert bij een weigering de andere vorm (zie [AI_ASSISTENT.md](AI_ASSISTENT.md)). Voor het
  schema gelden de beperkingen van structured outputs.
- **Geen `effort` en geen fallback bij een weigering.** Die zitten alleen
  in de eigen Messages API.
- **Beter:** met een **eigen Claude-sleutel** in het paneel gaat alles via de officiële SDK, met
  al die functies.
- **De nette proxy-versie** spreekt met de Go-SDK de eigen Messages API. Die staat bij *Nog niet*
  in `AI_ASSISTENT.md`.

## Een sleutel op de VPS zetten (app)

Dit werkt vanaf de api-versie met meer diensten; de `docker-compose.vps.yml` op de VPS moet de
`_2`-regels doorgeven (anders komen ze niet in de container).

1. Vanuit PowerShell op de eigen PC, in `bitemp_register_v06` (alleen als de compose is gewijzigd):
   ```powershell
   scp deploy/vps/docker-compose.vps.yml vps1:/srv/omnium/
   ```
2. Inloggen en de `.env` bewerken; plak het blok uit `.env.example` met de sleutel van de VPS:
   ```bash
   ssh vps1
   cd /srv/omnium
   cp .env .env.bak-$(date +%F)
   nano .env          # opslaan: Ctrl+O, Enter; sluiten: Ctrl+X
   ```
3. De api opnieuw aanmaken (een `docker restart` leest de `.env` niet opnieuw):
   ```bash
   docker compose -f docker-compose.vps.yml --env-file .env up -d --no-deps --force-recreate api
   ```
4. Controleren, met een toegangscode uit *AI-toegang*:
   ```bash
   curl -H "Authorization: Bearer om-…" https://app.omnium-ide.nl/ai/v1/models
   ```

## Toepassen op pf

Hetzelfde, met `/srv/omnium-pf/.env`; de compose komt daar uit de git-checkout.

Na het wijzigen van `.env` moet de api-container opnieuw worden aangemaakt. Een `docker restart`
leest de env-file niet opnieuw.

```bash
BASE=/srv/omnium-pf; COMPOSE=$BASE/src/bitemp_register_v06/deploy/vps/docker-compose.pf.yml
docker compose -p omnium-pf -f "$COMPOSE" --env-file "$BASE/.env" up -d --no-deps --force-recreate api
```

Of de hele deploy: `bash /srv/omnium-pf/src/bitemp_register_v06/deploy/vps/pf.sh deploy`.

**Controleren:**
- Zonder code: `curl -X POST https://pf.common-ground-lab.nl/ai/v1/chat/completions -d '{}'` geeft
  **401** (*onbekende toegangscode*) als de proxy aanstaat, en **503** als er geen sleutel is.
- Met een code: `curl -H "Authorization: Bearer om-…" https://pf.common-ground-lab.nl/ai/v1/models`
  toont de modellen en het standaardmodel.
- Daarna maak je in Omnium Studio onder **AI-toegang** een code aan en probeer je hem in het
  AI-paneel (dienst *Omnium-server*). Het antwoord toont de modelnaam die de dienst terugmeldt.
- De admin-endpoints (`/api/ai/codes`) werken met een login-cookie die alleen over https werkt.
  Test ze dus via het domein, niet via `localhost:8084`.

**Sleutels veilig overzetten:** geef een sleutel via stdin door (`… | ssh vps1 '…'`), niet als
argument op de opdrachtregel of in een log. Maak eerst een backup van `.env`
(`.env.bak-<datum>`).
