package handlers

// ai_proxy.go — een kleine AI-proxy in de Omnium-API (27-09-2026), naar het voorbeeld van de
// MusicBrain-editor (tools/ai-proxy/server.mjs), met verbeteringen.
//
// Doel: anderen laten proberen met de sleutel van de eigenaar, zonder die sleutel weg te geven.
// Wie zelf een sleutel heeft (DeepSeek, Claude) gebruikt die rechtstreeks in de browser ("bring
// your own key"); de proxy is er voor toegangscodes.
//
//	POST /ai/v1/chat/completions        OpenAI-compatibel; Authorization: Bearer <toegangscode>
//	GET  /ai/v1/models                  de modellen waaruit deze code mag kiezen (OpenAI-vorm) + het standaardmodel
//	POST   /api/ai/codes (admin)        { naam, dagen, perDag, maxTokensPerDag, modellen } → de code (alleen dan zichtbaar)
//	GET    /api/ai/codes (admin)        codes met verbruik vandaag (zonder de code zelf)
//	DELETE /api/ai/codes/:naam (admin)  intrekken
//
// Omgeving (.env):
//
//	AI_UPSTREAM_KEY    sleutel van de eigenaar (leeg = proxy uit, 503)
//	AI_UPSTREAM_URL    standaard https://api.deepseek.com/chat/completions
//	AI_UPSTREAM_MODEL  de modellen van deze dienst, met komma's ertussen; het eerste is het standaardmodel
//	AI_UPSTREAM_KEY_2, AI_UPSTREAM_URL_2, AI_UPSTREAM_MODEL_2 (en _3 … _9): een volgende dienst
//	AI_UPSTREAM_STANDAARD  het standaardmodel (een van de modellen hierboven); leeg = het eerste model van de eerste dienst
//	AI_DATA_DIR        standaard ./data/ai (codes.json en usage.jsonl)
//
// Meer diensten (08-12-2026): een omgevingsvariabele is één tekst, dus de diensten zijn genummerd
// (één sleutel per regel) en de modellen van een dienst staan als kommalijst. De client geeft in
// `model` aan wat hij wil; staat dat model in de lijst (en mag de code het gebruiken), dan gaat de
// aanroep naar de dienst van dat model. Anders geldt het standaardmodel (AI_UPSTREAM_STANDAARD, of
// het eerste model van de eerste dienst). Een client kan dus nooit een model kiezen dat de eigenaar niet heeft opgegeven.
//
// Verbeteringen t.o.v. MusicBrain: codes verlopen; alleen een SHA-256-hash van de code wordt
// bewaard en vergeleken in constante tijd; een daglimiet op tokens naast die op aanroepen;
// tellen NA een geslaagde aanroep; een burst-limiet per IP; foutmeldingen van de upstream worden
// ingekort tot hun boodschap; codes worden alleen opnieuw gelezen als het bestand verandert.

import (
	"bufio"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type aiCode struct {
	Naam            string    `json:"naam"`
	Hash            string    `json:"hash"`   // sha256(code), hex
	Prefix          string    `json:"prefix"` // eerste tekens, om te herkennen in lijsten
	PerDag          int       `json:"perDag"`
	MaxTokensPerDag int       `json:"maxTokensPerDag"`
	Modellen        []string  `json:"modellen,omitempty"` // leeg = alle modellen van de server
	Verloopt        time.Time `json:"verloopt"`
	Actief          bool      `json:"actief"`
	Aangemaakt      time.Time `json:"aangemaakt"`
}

type aiVerbruik struct{ Aanroepen, Tokens int }

type aiProxyState struct {
	mu        sync.Mutex
	codes     []aiCode
	codesMod  time.Time
	dag       string
	verbruik  map[string]*aiVerbruik // naam → vandaag
	ipTijden  map[string][]time.Time
	opgestart bool
}

var aiState = &aiProxyState{verbruik: map[string]*aiVerbruik{}, ipTijden: map[string][]time.Time{}}

func aiDataDir() string {
	if d := os.Getenv("AI_DATA_DIR"); d != "" {
		return d
	}
	return filepath.Join("data", "ai")
}
func aiCodesPad() string { return filepath.Join(aiDataDir(), "codes.json") }
func aiUsagePad() string { return filepath.Join(aiDataDir(), "usage.jsonl") }

func hashCode(code string) string {
	h := sha256.Sum256([]byte(strings.TrimSpace(code)))
	return hex.EncodeToString(h[:])
}

// laadCodes leest codes.json opnieuw als het bestand veranderd is (intrekken werkt meteen).
func (s *aiProxyState) laadCodes() {
	st, err := os.Stat(aiCodesPad())
	if err != nil {
		s.codes = nil
		return
	}
	if st.ModTime().Equal(s.codesMod) {
		return
	}
	buf, err := os.ReadFile(aiCodesPad())
	if err != nil {
		return
	}
	var codes []aiCode
	if json.Unmarshal(buf, &codes) == nil {
		s.codes, s.codesMod = codes, st.ModTime()
	}
}

func (s *aiProxyState) bewaarCodes() error {
	if err := os.MkdirAll(aiDataDir(), 0o700); err != nil {
		return err
	}
	buf, _ := json.MarshalIndent(s.codes, "", "  ")
	tmp := aiCodesPad() + ".tmp"
	if err := os.WriteFile(tmp, buf, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, aiCodesPad()); err != nil {
		return err
	}
	if st, err := os.Stat(aiCodesPad()); err == nil {
		s.codesMod = st.ModTime()
	}
	return nil
}

// dagWissel: tellers op nul bij een nieuwe UTC-dag; bij de eerste keer het verbruik van
// vandaag uit usage.jsonl opbouwen (zodat een herstart geen quota teruggeeft).
func (s *aiProxyState) dagWissel(nu time.Time) {
	dag := nu.UTC().Format("2006-01-02")
	if s.dag == dag && s.opgestart {
		return
	}
	s.dag, s.verbruik = dag, map[string]*aiVerbruik{}
	if !s.opgestart {
		s.opgestart = true
		if f, err := os.Open(aiUsagePad()); err == nil {
			sc := bufio.NewScanner(f)
			for sc.Scan() {
				var r struct {
					Dag    string `json:"dag"`
					Naam   string `json:"naam"`
					Tokens int    `json:"tokens"`
				}
				if json.Unmarshal(sc.Bytes(), &r) == nil && r.Dag == dag {
					v := s.telling(r.Naam)
					v.Aanroepen++
					v.Tokens += r.Tokens
				}
			}
			f.Close()
		}
	}
}

func (s *aiProxyState) telling(naam string) *aiVerbruik {
	if s.verbruik[naam] == nil {
		s.verbruik[naam] = &aiVerbruik{}
	}
	return s.verbruik[naam]
}

// vindCode: de actieve, niet verlopen code bij deze sleutel (vergelijking in constante tijd).
func (s *aiProxyState) vindCode(code string, nu time.Time) (*aiCode, string) {
	h := []byte(hashCode(code))
	for i := range s.codes {
		c := &s.codes[i]
		if subtle.ConstantTimeCompare(h, []byte(c.Hash)) != 1 {
			continue
		}
		if !c.Actief {
			return nil, "deze toegangscode is ingetrokken"
		}
		if !c.Verloopt.IsZero() && nu.After(c.Verloopt) {
			return nil, "deze toegangscode is verlopen"
		}
		return c, ""
	}
	return nil, "onbekende toegangscode"
}

func (s *aiProxyState) ipToegestaan(ip string, nu time.Time) bool {
	recent := s.ipTijden[ip][:0]
	for _, t := range s.ipTijden[ip] {
		if nu.Sub(t) < time.Minute {
			recent = append(recent, t)
		}
	}
	if len(recent) >= 30 {
		s.ipTijden[ip] = recent
		return false
	}
	s.ipTijden[ip] = append(recent, nu)
	return true
}

// aiDienst is één dienst achter de proxy: een OpenAI-compatibel adres, de sleutel van de eigenaar
// en de modellen die daar gekozen mogen worden.
type aiDienst struct {
	URL, Sleutel string
	Modellen     []string
}

type aiKeuze struct {
	Dienst aiDienst
	Model  string
}

const aiStandaardURL = "https://api.deepseek.com/chat/completions"

// aiDiensten leest de diensten uit de omgeving: de eerste zonder nummer (of _1), daarna _2 … _9.
// Een dienst zonder sleutel telt niet; een volgende dienst zonder adres of zonder modellen ook
// niet (alleen de eerste heeft een standaardadres). Een model dat een eerdere dienst al noemt,
// hoort bij die eerdere dienst.
func aiDiensten() []aiDienst {
	var uit []aiDienst
	gezien := map[string]bool{}
	for _, nr := range []string{"", "_1", "_2", "_3", "_4", "_5", "_6", "_7", "_8", "_9"} {
		d := aiDienst{Sleutel: strings.TrimSpace(os.Getenv("AI_UPSTREAM_KEY" + nr)), URL: strings.TrimSpace(os.Getenv("AI_UPSTREAM_URL" + nr))}
		if d.Sleutel == "" {
			continue
		}
		for _, m := range strings.Split(os.Getenv("AI_UPSTREAM_MODEL"+nr), ",") {
			if m = strings.TrimSpace(m); m != "" && !gezien[m] {
				gezien[m] = true
				d.Modellen = append(d.Modellen, m)
			}
		}
		eerste := len(uit) == 0
		if d.URL == "" && eerste {
			d.URL = aiStandaardURL
		}
		if d.URL == "" || (len(d.Modellen) == 0 && !eerste) {
			continue
		}
		uit = append(uit, d)
	}
	return uit
}

// aiModellen: de modellen waaruit gekozen mag worden, in volgorde; `toegestaan` (van de code)
// beperkt de lijst als hij niet leeg is. Het eerste is het standaardmodel.
func aiModellen(diensten []aiDienst, toegestaan []string) []aiKeuze {
	var uit []aiKeuze
	for _, d := range diensten {
		for _, m := range d.Modellen {
			mag := len(toegestaan) == 0
			for _, t := range toegestaan {
				mag = mag || t == m
			}
			if mag {
				uit = append(uit, aiKeuze{Dienst: d, Model: m})
			}
		}
	}
	return uit
}

// aiStandaard: het standaardmodel uit de keuzes: AI_UPSTREAM_STANDAARD als dat erbij staat (een
// code die het niet mag gebruiken valt terug), anders de eerste.
func aiStandaard(keuzes []aiKeuze) aiKeuze {
	std := strings.TrimSpace(os.Getenv("AI_UPSTREAM_STANDAARD"))
	for _, k := range keuzes {
		if k.Model == std {
			return k
		}
	}
	return keuzes[0]
}

// kiesModel: het gevraagde model als het in de lijst staat, anders het standaardmodel. Noemt de
// eerste dienst geen modellen (AI_UPSTREAM_MODEL leeg), dan geeft de proxy door wat de client
// vraagt, zoals voorheen. ok is false als de code geen enkel model van deze server mag gebruiken.
func kiesModel(diensten []aiDienst, gevraagd string, toegestaan []string) (aiKeuze, bool) {
	keuzes := aiModellen(diensten, toegestaan)
	for _, k := range keuzes {
		if k.Model == gevraagd {
			return k, true
		}
	}
	if len(keuzes) > 0 {
		return aiStandaard(keuzes), true
	}
	if len(diensten) > 0 && len(diensten[0].Modellen) == 0 && len(toegestaan) == 0 {
		return aiKeuze{Dienst: diensten[0], Model: gevraagd}, true
	}
	return aiKeuze{}, false
}

// aiToegang controleert de burst-limiet en de toegangscode, en (als `metLimiet`) de daglimiet.
// Geeft een kopie van de code terug; bij een weigering is het antwoord al geschreven.
func aiToegang(c *gin.Context, nu time.Time, metLimiet bool) (aiCode, bool) {
	code := strings.TrimSpace(strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer "))
	aiState.mu.Lock()
	defer aiState.mu.Unlock()
	if !aiState.ipToegestaan(c.ClientIP(), nu) {
		aiFout(c, http.StatusTooManyRequests, "te veel aanroepen; wacht even")
		return aiCode{}, false
	}
	aiState.laadCodes()
	aiState.dagWissel(nu)
	gevonden, reden := aiState.vindCode(code, nu)
	if gevonden == nil {
		aiFout(c, http.StatusUnauthorized, reden)
		return aiCode{}, false
	}
	v := aiState.telling(gevonden.Naam)
	if metLimiet && ((gevonden.PerDag > 0 && v.Aanroepen >= gevonden.PerDag) || (gevonden.MaxTokensPerDag > 0 && v.Tokens >= gevonden.MaxTokensPerDag)) {
		aiFout(c, http.StatusTooManyRequests, "de daglimiet van deze toegangscode is bereikt")
		return aiCode{}, false
	}
	return *gevonden, true
}

func aiFout(c *gin.Context, status int, bericht string) {
	// OpenAI-achtige foutvorm, zodat een OpenAI-compatibele client hem leest.
	c.JSON(status, gin.H{"error": gin.H{"message": bericht}})
}

// MaakAIProxyHandler — POST /ai/v1/chat/completions.
func MaakAIProxyHandler() gin.HandlerFunc {
	client := &http.Client{Timeout: 120 * time.Second}
	return func(c *gin.Context) {
		diensten := aiDiensten()
		if len(diensten) == 0 {
			aiFout(c, http.StatusServiceUnavailable, "de AI-proxy is op deze server niet ingesteld")
			return
		}
		nu := time.Now()
		toegang, ok := aiToegang(c, nu, true)
		if !ok {
			return
		}
		naam := toegang.Naam

		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512*1024)
		var body map[string]any
		if err := json.NewDecoder(c.Request.Body).Decode(&body); err != nil {
			aiFout(c, http.StatusBadRequest, "ongeldige JSON")
			return
		}
		delete(body, "stream") // geen streaming via de proxy
		gevraagd, _ := body["model"].(string)
		keuze, ok := kiesModel(diensten, strings.TrimSpace(gevraagd), toegang.Modellen)
		if !ok {
			aiFout(c, http.StatusForbidden, "deze toegangscode mag geen van de modellen van deze server gebruiken")
			return
		}
		if keuze.Model != "" {
			body["model"] = keuze.Model
		}
		buf, _ := json.Marshal(body)
		req, _ := http.NewRequestWithContext(c.Request.Context(), http.MethodPost, keuze.Dienst.URL, bytes.NewReader(buf))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+keuze.Dienst.Sleutel)
		resp, err := client.Do(req)
		if err != nil {
			aiFout(c, http.StatusBadGateway, "de AI-dienst is niet bereikbaar")
			return
		}
		defer resp.Body.Close()
		antwoord, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))

		if resp.StatusCode/100 != 2 {
			// Alleen de boodschap doorgeven, niet de hele upstream-body.
			var f struct {
				Error struct {
					Message string `json:"message"`
				} `json:"error"`
			}
			_ = json.Unmarshal(antwoord, &f)
			msg := f.Error.Message
			if msg == "" {
				msg = fmt.Sprintf("de AI-dienst gaf status %d", resp.StatusCode)
			}
			aiFout(c, resp.StatusCode, msg)
			return
		}

		// Geslaagd: nu pas tellen, met de tokens uit de upstream-usage.
		var u struct {
			Usage struct {
				TotalTokens      int `json:"total_tokens"`
				PromptTokens     int `json:"prompt_tokens"`
				CompletionTokens int `json:"completion_tokens"`
			} `json:"usage"`
		}
		_ = json.Unmarshal(antwoord, &u)
		if u.Usage.TotalTokens == 0 { // niet elke dienst telt zelf op
			u.Usage.TotalTokens = u.Usage.PromptTokens + u.Usage.CompletionTokens
		}
		aiState.mu.Lock()
		v := aiState.telling(naam)
		v.Aanroepen++
		v.Tokens += u.Usage.TotalTokens
		aiState.mu.Unlock()
		if f, err := os.OpenFile(aiUsagePad(), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600); err == nil {
			regel, _ := json.Marshal(map[string]any{"dag": nu.UTC().Format("2006-01-02"), "t": nu.UTC().Format(time.RFC3339), "naam": naam, "model": keuze.Model, "tokens": u.Usage.TotalTokens})
			f.Write(append(regel, '\n'))
			f.Close()
		}
		c.Data(http.StatusOK, "application/json", antwoord)
	}
}

// MaakAIModellenHandler — GET /ai/v1/models: de modellen waaruit deze toegangscode mag kiezen, in
// de vorm van OpenAI (`data[].id`), met `standaard` voor het model dat geldt als de client niets
// of iets onbekends vraagt. Telt niet mee voor de daglimiet.
func MaakAIModellenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		diensten := aiDiensten()
		if len(diensten) == 0 {
			aiFout(c, http.StatusServiceUnavailable, "de AI-proxy is op deze server niet ingesteld")
			return
		}
		toegang, ok := aiToegang(c, time.Now(), false)
		if !ok {
			return
		}
		keuzes := aiModellen(diensten, toegang.Modellen)
		data := make([]gin.H, 0, len(keuzes))
		standaard := ""
		if len(keuzes) > 0 {
			standaard = aiStandaard(keuzes).Model
		}
		for _, k := range keuzes {
			data = append(data, gin.H{"id": k.Model, "object": "model", "owned_by": aiHost(k.Dienst.URL)})
		}
		c.JSON(http.StatusOK, gin.H{"object": "list", "data": data, "standaard": standaard})
	}
}

// aiHost: alleen de hostnaam van een dienst (bv. api.deepseek.com), om te tonen bij welk model wat hoort.
func aiHost(adres string) string {
	if u, err := url.Parse(adres); err == nil && u.Host != "" {
		return u.Hostname()
	}
	return ""
}

// aiStandaardNaam: voor het beheer, het standaardmodel van de server (leeg als er geen modellen zijn).
func aiStandaardNaam() string {
	if k := aiModellen(aiDiensten(), nil); len(k) > 0 {
		return aiStandaard(k).Model
	}
	return ""
}

// aiAlleModellen: voor het beheer, per model de dienst erbij.
func aiAlleModellen() []gin.H {
	uit := []gin.H{}
	for _, k := range aiModellen(aiDiensten(), nil) {
		uit = append(uit, gin.H{"id": k.Model, "dienst": aiHost(k.Dienst.URL)})
	}
	return uit
}

// MaakAICodeAanmakenHandler — POST /api/ai/codes (admin).
func MaakAICodeAanmakenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		var in struct {
			Naam            string   `json:"naam"`
			Dagen           int      `json:"dagen"`
			PerDag          int      `json:"perDag"`
			MaxTokensPerDag int      `json:"maxTokensPerDag"`
			Modellen        []string `json:"modellen"`
		}
		if err := c.ShouldBindJSON(&in); err != nil || strings.TrimSpace(in.Naam) == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "naam is verplicht"})
			return
		}
		if in.Dagen <= 0 {
			in.Dagen = 14
		}
		if in.PerDag <= 0 {
			in.PerDag = 100
		}
		// Een code mag beperkt worden tot een deel van de modellen (bv. niet het dure); leeg = alle.
		bekend := map[string]bool{}
		for _, k := range aiModellen(aiDiensten(), nil) {
			bekend[k.Model] = true
		}
		var modellen []string
		for _, m := range in.Modellen {
			if m = strings.TrimSpace(m); m == "" {
				continue
			}
			if !bekend[m] {
				c.JSON(http.StatusBadRequest, gin.H{"error": "onbekend model: " + m})
				return
			}
			modellen = append(modellen, m)
		}
		ruw := make([]byte, 12)
		if _, err := rand.Read(ruw); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "kon geen code maken"})
			return
		}
		code := "om-" + base64.RawURLEncoding.EncodeToString(ruw)
		nu := time.Now().UTC()
		nieuw := aiCode{Naam: strings.TrimSpace(in.Naam), Hash: hashCode(code), Prefix: code[:6], PerDag: in.PerDag,
			MaxTokensPerDag: in.MaxTokensPerDag, Modellen: modellen, Verloopt: nu.AddDate(0, 0, in.Dagen), Actief: true, Aangemaakt: nu}
		aiState.mu.Lock()
		defer aiState.mu.Unlock()
		aiState.laadCodes()
		for _, b := range aiState.codes {
			if strings.EqualFold(b.Naam, nieuw.Naam) && b.Actief {
				c.JSON(http.StatusConflict, gin.H{"error": "er is al een actieve code met deze naam"})
				return
			}
		}
		aiState.codes = append(aiState.codes, nieuw)
		if err := aiState.bewaarCodes(); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "opslaan mislukt: " + err.Error()})
			return
		}
		// De code zelf is alleen nu zichtbaar; bewaard wordt alleen de hash.
		c.JSON(http.StatusCreated, gin.H{"naam": nieuw.Naam, "code": code, "verloopt": nieuw.Verloopt, "perDag": nieuw.PerDag, "maxTokensPerDag": nieuw.MaxTokensPerDag, "modellen": nieuw.Modellen})
	}
}

// MaakAICodesLijstHandler — GET /api/ai/codes (admin).
func MaakAICodesLijstHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		aiState.mu.Lock()
		defer aiState.mu.Unlock()
		aiState.laadCodes()
		aiState.dagWissel(time.Now())
		uit := make([]gin.H, 0, len(aiState.codes))
		for _, k := range aiState.codes {
			v := aiState.telling(k.Naam)
			uit = append(uit, gin.H{"naam": k.Naam, "prefix": k.Prefix, "actief": k.Actief, "verloopt": k.Verloopt, "perDag": k.PerDag,
				"maxTokensPerDag": k.MaxTokensPerDag, "modellen": k.Modellen, "vandaag": gin.H{"aanroepen": v.Aanroepen, "tokens": v.Tokens}})
		}
		c.JSON(http.StatusOK, gin.H{"codes": uit, "proxyIngesteld": len(aiDiensten()) > 0, "modellen": aiAlleModellen(), "standaard": aiStandaardNaam()})
	}
}

// MaakAICodeIntrekkenHandler — DELETE /api/ai/codes/:naam (admin).
func MaakAICodeIntrekkenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		naam := c.Param("naam")
		aiState.mu.Lock()
		defer aiState.mu.Unlock()
		aiState.laadCodes()
		n := 0
		for i := range aiState.codes {
			if strings.EqualFold(aiState.codes[i].Naam, naam) && aiState.codes[i].Actief {
				aiState.codes[i].Actief = false
				n++
			}
		}
		if n == 0 {
			c.JSON(http.StatusNotFound, gin.H{"error": "geen actieve code met deze naam"})
			return
		}
		if err := aiState.bewaarCodes(); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"ingetrokken": n})
	}
}
