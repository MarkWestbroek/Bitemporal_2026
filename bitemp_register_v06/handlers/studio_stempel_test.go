package handlers

// Tests voor de stempels op een gedeeld project (studio_stempel.go).
// De DB-test draait alleen met STUDIO_TEST_PG_DSN (zie studio_project_handler_test.go).

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestGeldigeVia(t *testing.T) {
	for _, s := range []string{"", "Claude Code (MCP)", "assistent · DeepSeek Flash", strings.Repeat("é", 80)} {
		if !geldigeVia(s) {
			t.Errorf("verwacht geldig: %q", s)
		}
	}
	for _, s := range []string{strings.Repeat("a", 81), "regel\nbreuk", "tab\there", string([]byte{0xff})} {
		if geldigeVia(s) {
			t.Errorf("verwacht ongeldig: %q", s)
		}
	}
}

func TestOpTijdOpMilliseconden(t *testing.T) {
	tt := opTijd()
	if tt.Nanosecond()%int(time.Millisecond) != 0 || tt.Location() != time.UTC {
		t.Fatalf("opTijd niet op ms in UTC: %v", tt)
	}
	// Rondreis via ISO zoals JS hem schrijft (Date.toISOString)
	iso := tt.Format("2006-01-02T15:04:05.000Z")
	terug, err := time.Parse(time.RFC3339Nano, iso)
	if err != nil || !terug.Equal(tt) {
		t.Fatalf("ISO-rondreis: %v %v", terug, err)
	}
}

func TestZuiverStempels(t *testing.T) {
	jan := sleutelVan("jan", "", time.Date(2026, 12, 12, 10, 0, 0, 123_000_000, time.UTC))
	svc := sleutelVan("omnium-schrijver", "piet", time.Date(2026, 12, 12, 11, 0, 0, 0, time.UTC))
	toegestaan := map[stempelSleutel]bool{jan: true, svc: true}

	blob := json.RawMessage(`{
	  "formaat": "studio-project", "getal": 12345678901234567890,
	  "elementen": [
	    {"id": "a", "aangemaakt": {"door": "jan", "tijdstip": "2026-12-12T10:00:00.123Z", "via": "Claude Code (MCP)"},
	                "gewijzigd": {"door": "jan", "tijdstip": "2026-12-12T10:00:00.999Z"}},
	    {"id": "b", "aangemaakt": {"door": "omnium-schrijver", "namens": "piet", "tijdstip": "2026-12-12T12:00:00+01:00"},
	                "gewijzigd": {"door": "omnium-schrijver", "tijdstip": "2026-12-12T11:00:00Z"}},
	    {"id": "c", "gewijzigd": {"door": "jan", "tijdstip": "geen tijd"}},
	    {"id": "d", "gewijzigd": "gisteren", "aangemaakt": {"iets": "anders"}}
	  ]}`)
	uit, n, err := zuiverStempels(blob, toegestaan)
	if err != nil {
		t.Fatal(err)
	}
	// a.gewijzigd: verkeerd tijdstip; b.gewijzigd: namens ontbreekt; c: geen geldige tijd.
	if n != 3 {
		t.Fatalf("weggelaten = %d, verwacht 3: %s", n, uit)
	}
	var v struct {
		Getal     json.Number      `json:"getal"`
		Elementen []map[string]any `json:"elementen"`
	}
	if err := json.Unmarshal(uit, &v); err != nil {
		t.Fatal(err)
	}
	if v.Getal.String() != "12345678901234567890" {
		t.Errorf("getal veranderd: %s", v.Getal)
	}
	heeft := func(i int, k string) bool { _, ok := v.Elementen[i][k]; return ok }
	if !heeft(0, "aangemaakt") || heeft(0, "gewijzigd") {
		t.Errorf("element a: %v", v.Elementen[0])
	}
	if !heeft(1, "aangemaakt") || heeft(1, "gewijzigd") {
		t.Errorf("element b: %v", v.Elementen[1])
	}
	if heeft(2, "gewijzigd") {
		t.Errorf("element c: %v", v.Elementen[2])
	}
	// Geen stempelvorm: blijft staan.
	if !heeft(3, "gewijzigd") || !heeft(3, "aangemaakt") {
		t.Errorf("element d: %v", v.Elementen[3])
	}

	// Niets weg te laten → dezelfde bytes terug.
	schoon := json.RawMessage(`{"elementen":[{"id":"a","aangemaakt":{"door":"jan","tijdstip":"2026-12-12T10:00:00.123Z"}}]}`)
	uit, n, _ = zuiverStempels(schoon, toegestaan)
	if n != 0 || string(uit) != string(schoon) {
		t.Errorf("schone blob veranderd: %d %s", n, uit)
	}
}

func TestStudioStempels_OpsEnSnapshot(t *testing.T) {
	db := studioTestDB(t)
	oud := DB
	DB = db
	defer func() { DB = oud }()

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/api/studio/projecten", MaakStudioProjectAanmakenHandler())
	r.GET("/api/studio/projecten/:id", MaakStudioProjectOphalenHandler())
	r.PUT("/api/studio/projecten/:id", MaakStudioProjectOpslaanHandler())
	r.POST("/api/studio/projecten/:id/ops", MaakStudioProjectOpsToevoegenHandler())
	r.GET("/api/studio/projecten/:id/ops", MaakStudioProjectOpsLijstHandler())

	const id = "test-stempel-0001"
	// Nieuw project met een lokale stempel: blijft staan (keuze ii: bewaren).
	lokaal := map[string]any{"door": "lokaal", "tijdstip": "2026-12-01T09:00:00.000Z"}
	rec := studioDoe(r, http.MethodPost, "/api/studio/projecten", map[string]any{"id": id, "naam": "Stempel",
		"inhoud": map[string]any{"formaat": "studio-project", "elementen": []any{map[string]any{"id": "oud", "aangemaakt": lokaal}}}})
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST project: %d %s", rec.Code, rec.Body.String())
	}

	// Ongeldige via → 400
	rec = studioDoe(r, http.MethodPost, "/api/studio/projecten/"+id+"/ops", map[string]any{"clientId": "a", "via": "x\ny",
		"ops": []any{map[string]any{"lokaalNr": 1, "store": "model:uml", "op": "addElement", "args": []any{}}}})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("via met regelbreuk: %d", rec.Code)
	}
	// Een op met via: de 201 geeft de kop terug.
	rec = studioDoe(r, http.MethodPost, "/api/studio/projecten/"+id+"/ops", map[string]any{"clientId": "a", "via": "Claude Code (MCP)",
		"ops": []any{map[string]any{"lokaalNr": 1, "store": "model:uml", "op": "addElement", "args": []any{map[string]any{"id": "nieuw"}}}}})
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST ops: %d %s", rec.Code, rec.Body.String())
	}
	var kop struct {
		Tot   int64     `json:"tot"`
		Tijd  time.Time `json:"tijd"`
		Actor string    `json:"actor"`
		Via   string    `json:"via"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &kop)
	if kop.Via != "Claude Code (MCP)" || kop.Tijd.IsZero() || kop.Tijd.Nanosecond()%int(time.Millisecond) != 0 {
		t.Fatalf("kop in 201: %s", rec.Body.String())
	}
	// GET …/ops geeft dezelfde tijd en via.
	rec = studioDoe(r, http.MethodGet, "/api/studio/projecten/"+id+"/ops?vanaf=0", nil)
	var lijst struct {
		Ops []StudioOpUit `json:"ops"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &lijst)
	if len(lijst.Ops) != 1 || lijst.Ops[0].Via != "Claude Code (MCP)" || !lijst.Ops[0].Tijd.Equal(kop.Tijd) {
		t.Fatalf("GET ops: %s (kop %v)", rec.Body.String(), kop.Tijd)
	}

	// Snapshot: de stempel uit de op, de lokale stempel en een verzonnen stempel.
	echt := map[string]any{"door": kop.Actor, "tijdstip": kop.Tijd.Format("2006-01-02T15:04:05.000Z"), "via": "Claude Code (MCP)"}
	nep := map[string]any{"door": "jan", "tijdstip": "2026-12-12T10:00:00.000Z"}
	snapshot := map[string]any{"formaat": "studio-project", "elementen": []any{
		map[string]any{"id": "oud", "aangemaakt": lokaal, "gewijzigd": nep},
		map[string]any{"id": "nieuw", "aangemaakt": echt},
	}}
	rec = studioDoe(r, http.MethodPut, "/api/studio/projecten/"+id, map[string]any{"clientId": "a", "versie": 1, "inhoud": snapshot, "tot_volgnummer": kop.Tot})
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT snapshot: %d %s", rec.Code, rec.Body.String())
	}
	var meta StudioProjectMeta
	_ = json.Unmarshal(rec.Body.Bytes(), &meta)
	if meta.StempelsWeggelaten != 1 || meta.TotVolgnummer != kop.Tot {
		t.Fatalf("PUT: %s", rec.Body.String())
	}
	leesElementen := func() []map[string]any {
		rec := studioDoe(r, http.MethodGet, "/api/studio/projecten/"+id, nil)
		var p struct {
			Inhoud struct {
				Elementen []map[string]any `json:"elementen"`
			} `json:"inhoud"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &p)
		return p.Inhoud.Elementen
	}
	el := leesElementen()
	if len(el) != 2 || el[0]["aangemaakt"] == nil || el[0]["gewijzigd"] != nil || el[1]["aangemaakt"] == nil {
		t.Fatalf("na PUT: %v", el)
	}

	// Na het compacteren staat de op niet meer in het log; zijn stempel staat in de vorige
	// stand en blijft dus bij een volgende snapshot geldig.
	rec = studioDoe(r, http.MethodPut, "/api/studio/projecten/"+id, map[string]any{"clientId": "a", "versie": 2, "inhoud": snapshot})
	_ = json.Unmarshal(rec.Body.Bytes(), &meta)
	if rec.Code != http.StatusOK || meta.StempelsWeggelaten != 1 {
		t.Fatalf("tweede PUT: %d %s", rec.Code, rec.Body.String())
	}
	if el = leesElementen(); el[1]["aangemaakt"] == nil || el[0]["aangemaakt"] == nil {
		t.Fatalf("na tweede PUT: %v", el)
	}
}
