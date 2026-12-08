package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func aiTestRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/ai/v1/chat/completions", MaakAIProxyHandler())
	r.GET("/api/ai/codes", MaakAICodesLijstHandler())
	r.POST("/api/ai/codes", MaakAICodeAanmakenHandler())
	r.DELETE("/api/ai/codes/:naam", MaakAICodeIntrekkenHandler())
	return r
}

func aiDoe(r *gin.Engine, method, pad, body, code string) (int, map[string]any) {
	req := httptest.NewRequest(method, pad, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if code != "" {
		req.Header.Set("Authorization", "Bearer "+code)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var uit map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &uit)
	return w.Code, uit
}

func TestAIProxy(t *testing.T) {
	// Nep-upstream: onthoudt de laatste body; faalt als het model "faal" is.
	var laatste map[string]any
	var sleutelOntvangen string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		buf, _ := io.ReadAll(r.Body)
		laatste = nil
		_ = json.Unmarshal(buf, &laatste)
		sleutelOntvangen = r.Header.Get("Authorization")
		if laatste["messages"] == nil {
			w.WriteHeader(400)
			w.Write([]byte(`{"error":{"message":"messages ontbreekt","type":"x","extra":"geheim detail"}}`))
			return
		}
		w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}],"usage":{"total_tokens":40}}`))
	}))
	defer up.Close()

	t.Setenv("AI_UPSTREAM_KEY", "sk-eigenaar")
	t.Setenv("AI_UPSTREAM_URL", up.URL)
	t.Setenv("AI_UPSTREAM_MODEL", "deepseek-chat")
	t.Setenv("AI_DATA_DIR", t.TempDir())
	aiState = &aiProxyState{verbruik: map[string]*aiVerbruik{}, ipTijden: map[string][]time.Time{}}
	r := aiTestRouter()

	// Code aanmaken: alleen nu zichtbaar.
	st, uit := aiDoe(r, "POST", "/api/ai/codes", `{"naam":"Collega","dagen":7,"perDag":2}`, "")
	code, _ := uit["code"].(string)
	if st != 201 || !strings.HasPrefix(code, "om-") {
		t.Fatalf("aanmaken: %d %v", st, uit)
	}
	if st, _ := aiDoe(r, "POST", "/api/ai/codes", `{"naam":"collega"}`, ""); st != 409 {
		t.Fatalf("dubbele naam: %d", st)
	}

	// Zonder of met een foute code: 401.
	if st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{}`, ""); st != 401 {
		t.Fatalf("zonder code: %d", st)
	}
	if st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{}`, "om-fout"); st != 401 {
		t.Fatalf("foute code: %d", st)
	}

	// Goed: doorgestuurd met de sleutel van de eigenaar, model afgedwongen, stream weg.
	st, uit = aiDoe(r, "POST", "/ai/v1/chat/completions", `{"model":"duur-model","stream":true,"messages":[{"role":"user","content":"hoi"}]}`, code)
	if st != 200 || laatste["model"] != "deepseek-chat" || laatste["stream"] != nil || sleutelOntvangen != "Bearer sk-eigenaar" {
		t.Fatalf("doorsturen: %d %v upstream=%v sleutel=%q", st, uit, laatste, sleutelOntvangen)
	}

	// Een mislukte aanroep telt niet mee, en de upstream-fout wordt ingekort tot de boodschap.
	st, uit = aiDoe(r, "POST", "/ai/v1/chat/completions", `{"model":"x"}`, code)
	fout, _ := uit["error"].(map[string]any)
	if st != 400 || fout["message"] != "messages ontbreekt" || fout["extra"] != nil {
		t.Fatalf("upstream-fout: %d %v", st, uit)
	}
	if st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"messages":[]}`, code); st != 200 {
		t.Fatalf("tweede geslaagde aanroep (fout telde niet): %d", st)
	}
	// perDag = 2 bereikt.
	if st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"messages":[]}`, code); st != 429 {
		t.Fatalf("daglimiet: %d", st)
	}
	_, lijst := aiDoe(r, "GET", "/api/ai/codes", "", "")
	eerste := lijst["codes"].([]any)[0].(map[string]any)
	vandaag := eerste["vandaag"].(map[string]any)
	if vandaag["aanroepen"].(float64) != 2 || vandaag["tokens"].(float64) != 80 || eerste["code"] != nil {
		t.Fatalf("lijst: %v", eerste)
	}

	// Intrekken werkt meteen; een verlopen code ook niet.
	if st, _ := aiDoe(r, "DELETE", "/api/ai/codes/Collega", "", ""); st != 200 {
		t.Fatalf("intrekken: %d", st)
	}
	if st, uit := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"messages":[]}`, code); st != 401 || !strings.Contains(uit["error"].(map[string]any)["message"].(string), "ingetrokken") {
		t.Fatalf("na intrekken: %d %v", st, uit)
	}
	_, uit = aiDoe(r, "POST", "/api/ai/codes", `{"naam":"Oud","dagen":1}`, "")
	oud := uit["code"].(string)
	aiState.mu.Lock()
	for i := range aiState.codes {
		if aiState.codes[i].Naam == "Oud" {
			aiState.codes[i].Verloopt = time.Now().Add(-time.Hour)
		}
	}
	_ = aiState.bewaarCodes()
	aiState.mu.Unlock()
	if st, uit := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"messages":[]}`, oud); st != 401 || !strings.Contains(uit["error"].(map[string]any)["message"].(string), "verlopen") {
		t.Fatalf("verlopen: %d %v", st, uit)
	}
}

func TestAIProxyUit(t *testing.T) {
	t.Setenv("AI_UPSTREAM_KEY", "")
	if st, _ := aiDoe(aiTestRouter(), "POST", "/ai/v1/chat/completions", `{}`, "om-x"); st != 503 {
		t.Fatalf("zonder sleutel: %d", st)
	}
}

// Twee diensten: het gevraagde model bepaalt de dienst en de sleutel; onbekend of leeg geeft het
// standaardmodel; een code kan tot een deel van de modellen beperkt zijn.
func TestAIProxyMeerDiensten(t *testing.T) {
	type gezien struct{ model, sleutel string }
	var bij1, bij2 gezien
	nep := func(doel *gezien) *httptest.Server {
		return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var b map[string]any
			buf, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(buf, &b)
			m, _ := b["model"].(string)
			*doel = gezien{m, r.Header.Get("Authorization")}
			w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}],"usage":{"prompt_tokens":3,"completion_tokens":4}}`))
		}))
	}
	up1, up2 := nep(&bij1), nep(&bij2)
	defer up1.Close()
	defer up2.Close()

	t.Setenv("AI_UPSTREAM_KEY", "sk-een")
	t.Setenv("AI_UPSTREAM_URL", up1.URL)
	t.Setenv("AI_UPSTREAM_MODEL", "goedkoop, middel")
	t.Setenv("AI_UPSTREAM_KEY_2", "sk-twee")
	t.Setenv("AI_UPSTREAM_URL_2", up2.URL)
	t.Setenv("AI_UPSTREAM_MODEL_2", "duur,middel") // middel hoort al bij dienst 1
	t.Setenv("AI_UPSTREAM_KEY_3", "sk-drie")       // zonder adres en modellen: telt niet
	t.Setenv("AI_DATA_DIR", t.TempDir())
	aiState = &aiProxyState{verbruik: map[string]*aiVerbruik{}, ipTijden: map[string][]time.Time{}}
	r := aiTestRouter()
	r.GET("/ai/v1/models", MaakAIModellenHandler())

	_, uit := aiDoe(r, "POST", "/api/ai/codes", `{"naam":"Alles"}`, "")
	alles := uit["code"].(string)
	if st, _ := aiDoe(r, "POST", "/api/ai/codes", `{"naam":"Fout","modellen":["bestaatniet"]}`, ""); st != 400 {
		t.Fatalf("onbekend model bij aanmaken: %d", st)
	}
	_, uit = aiDoe(r, "POST", "/api/ai/codes", `{"naam":"Zuinig","modellen":["middel"]}`, "")
	zuinig := uit["code"].(string)

	vraag := func(code, model string) int {
		st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"model":"`+model+`","messages":[]}`, code)
		return st
	}
	if st := vraag(alles, "duur"); st != 200 || bij2 != (gezien{"duur", "Bearer sk-twee"}) {
		t.Fatalf("duur naar dienst 2: %d %v", st, bij2)
	}
	if st := vraag(alles, "middel"); st != 200 || bij1 != (gezien{"middel", "Bearer sk-een"}) {
		t.Fatalf("middel naar dienst 1: %d %v", st, bij1)
	}
	if st := vraag(alles, "onbekend"); st != 200 || bij1.model != "goedkoop" {
		t.Fatalf("onbekend geeft het standaardmodel: %d %v", st, bij1)
	}
	// De beperkte code krijgt het dure model niet, ook niet als hij erom vraagt.
	bij2 = gezien{}
	if st := vraag(zuinig, "duur"); st != 200 || bij1.model != "middel" || bij2.model != "" {
		t.Fatalf("beperkte code: %d dienst1=%v dienst2=%v", st, bij1, bij2)
	}

	// De lijst: alleen met een code, en per code wat hij mag.
	if st, _ := aiDoe(r, "GET", "/ai/v1/models", "", ""); st != 401 {
		t.Fatalf("lijst zonder code: %d", st)
	}
	ids := func(code string) (string, string) {
		_, uit := aiDoe(r, "GET", "/ai/v1/models", "", code)
		var s []string
		for _, m := range uit["data"].([]any) {
			s = append(s, m.(map[string]any)["id"].(string))
		}
		return strings.Join(s, ","), uit["standaard"].(string)
	}
	if lijst, std := ids(alles); lijst != "goedkoop,middel,duur" || std != "goedkoop" {
		t.Fatalf("lijst alles: %s (%s)", lijst, std)
	}
	if lijst, std := ids(zuinig); lijst != "middel" || std != "middel" {
		t.Fatalf("lijst zuinig: %s (%s)", lijst, std)
	}

	// Het standaardmodel uitdrukkelijk gezet: geldt voor wie het mag; de beperkte code valt terug.
	t.Setenv("AI_UPSTREAM_STANDAARD", "duur")
	if _, std := ids(alles); std != "duur" {
		t.Fatalf("standaard gezet: %s", std)
	}
	if _, std := ids(zuinig); std != "middel" {
		t.Fatalf("standaard voor de beperkte code: %s", std)
	}
	t.Setenv("AI_UPSTREAM_STANDAARD", "")

	// Tokens: prompt + completion als de dienst geen totaal geeft; de lijst telt niet als aanroep.
	_, beheer := aiDoe(r, "GET", "/api/ai/codes", "", "")
	eerste := beheer["codes"].([]any)[0].(map[string]any)["vandaag"].(map[string]any)
	if eerste["aanroepen"].(float64) != 3 || eerste["tokens"].(float64) != 21 || len(beheer["modellen"].([]any)) != 3 {
		t.Fatalf("beheer: %v", beheer)
	}
}

// Zonder AI_UPSTREAM_MODEL geeft de proxy het model van de client door, zoals voorheen.
func TestAIProxyZonderModellen(t *testing.T) {
	var model string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var b map[string]any
		buf, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(buf, &b)
		model, _ = b["model"].(string)
		w.Write([]byte(`{"choices":[],"usage":{"total_tokens":1}}`))
	}))
	defer up.Close()
	t.Setenv("AI_UPSTREAM_KEY_1", "sk-een") // _1 is een andere schrijfwijze voor de eerste dienst
	t.Setenv("AI_UPSTREAM_KEY", "")
	t.Setenv("AI_UPSTREAM_URL_1", up.URL)
	t.Setenv("AI_UPSTREAM_MODEL", "")
	t.Setenv("AI_DATA_DIR", t.TempDir())
	aiState = &aiProxyState{verbruik: map[string]*aiVerbruik{}, ipTijden: map[string][]time.Time{}}
	r := aiTestRouter()
	_, uit := aiDoe(r, "POST", "/api/ai/codes", `{"naam":"A"}`, "")
	if st, _ := aiDoe(r, "POST", "/ai/v1/chat/completions", `{"model":"eigen-keuze","messages":[]}`, uit["code"].(string)); st != 200 || model != "eigen-keuze" {
		t.Fatalf("doorgeven: %d %q", st, model)
	}
}
