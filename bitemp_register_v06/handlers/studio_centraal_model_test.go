package handlers

// Tests voor uitgaven van een modelproject (studio_centraal_model.go; plan Gebruikte projecten
// §16). De zuivere delen draaien altijd; de handlers tegen PostgreSQL (STUDIO_TEST_PG_DSN).

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/gin-gonic/gin"
)

// biebWerkbestand: een modelproject zonder soort met twee onderdeeldefinities en een relatie.
func biebWerkbestand(id string) map[string]any {
	return map[string]any{"formaat": "studio-project", "versie": 4,
		"project": map[string]any{"id": id, "naam": "Bieb " + id},
		"profielen": map[string]any{"schakeling": map[string]any{"elements": map[string]any{
			"d1":        map[string]any{"id": "d1", "naam": "Weerstand", "elementType": "definitie", "data": map[string]any{"versie": "1"}},
			"d2":        map[string]any{"id": "d2", "naam": "Condensator", "elementType": "definitie"},
			"r1::extra": map[string]any{"id": "r1::extra", "naam": "", "elementType": "relatie", "source": "d1", "target": "d2"},
		}}}}
}

func biebIndex(lijn, versie string) map[string]any {
	return map[string]any{"formaat": 1, "lijn": lijn, "versie": versie, "naam": "Bieb",
		"mappen": map[string]any{"m1": map[string]any{"id": "m1", "naam": "Passief", "ouderId": nil}},
		"elementen": []any{
			map[string]any{"profielId": "schakeling", "id": "d1", "naam": "Weerstand", "elementType": "definitie", "mapId": "m1", "velden": map[string]any{"versie": "1"}},
			map[string]any{"profielId": "schakeling", "id": "d2", "naam": "Condensator", "elementType": "definitie", "mapId": nil},
			map[string]any{"profielId": "schakeling", "id": "r1::extra", "naam": "", "elementType": "relatie", "mapId": nil, "source": "d1", "target": "d2"},
		},
		"diagrammen": []any{}}
}

func TestValideerUitgaveIndex(t *testing.T) {
	inhoud, _ := json.Marshal(biebWerkbestand("test-bieb-a"))
	wb, err := leesWerkbestandElementen(inhoud)
	if err != nil {
		t.Fatal(err)
	}
	goed, _ := json.Marshal(biebIndex("test-bieb-a", "1.0.0"))
	if lijn, msg := valideerUitgaveIndex(goed, "1.0.0", wb); msg != "" || lijn != "test-bieb-a" {
		t.Fatalf("goed: lijn=%q msg=%q", lijn, msg)
	}
	fout := func(naam string, pas func(m map[string]any), verwacht string) {
		t.Helper()
		m := biebIndex("test-bieb-a", "1.0.0")
		pas(m)
		b, _ := json.Marshal(m)
		if _, msg := valideerUitgaveIndex(b, "1.0.0", wb); !strings.Contains(msg, verwacht) {
			t.Errorf("%s: melding %q, verwacht iets met %q", naam, msg, verwacht)
		}
	}
	fout("formaat", func(m map[string]any) { m["formaat"] = 2 }, "formaat")
	fout("versie", func(m map[string]any) { m["versie"] = "1.0.1" }, "niet de versie")
	fout("lijn", func(m map[string]any) { m["lijn"] = "kort" }, "lijn")
	fout("mappen", func(m map[string]any) { delete(m, "mappen") }, "mappen")
	fout("diagrammen", func(m map[string]any) { delete(m, "diagrammen") }, "diagrammen")
	fout("niet in werkbestand", func(m map[string]any) {
		m["elementen"] = append(m["elementen"].([]any), map[string]any{"profielId": "schakeling", "id": "weg", "naam": "x", "elementType": "definitie", "mapId": nil})
	}, "niet in het werkbestand")
	fout("ander profiel", func(m map[string]any) {
		m["elementen"] = []any{map[string]any{"profielId": "puurUml05", "id": "d1", "naam": "x", "elementType": "klasse", "mapId": nil}}
	}, "niet in het werkbestand")
	fout("mapId ontbreekt", func(m map[string]any) {
		m["elementen"] = []any{map[string]any{"profielId": "schakeling", "id": "d1", "naam": "x", "elementType": "definitie"}}
	}, "mapId")
	fout("source zonder target", func(m map[string]any) {
		m["elementen"] = []any{map[string]any{"profielId": "schakeling", "id": "d1", "naam": "x", "elementType": "definitie", "mapId": nil, "source": "d2"}}
	}, "source en target")
	fout("profiel met dubbele punt", func(m map[string]any) {
		m["elementen"] = []any{map[string]any{"profielId": "a:b", "id": "d1", "naam": "x", "elementType": "definitie", "mapId": nil}}
	}, "profielId")
}

func TestSplitsElementSleutel(t *testing.T) {
	for in, wil := range map[string][2]string{"schakeling::d1": {"schakeling", "d1"}, "p::a::b": {"p", "a::b"}} {
		p, id, ok := splitsElementSleutel(in)
		if !ok || p != wil[0] || id != wil[1] {
			t.Errorf("%q → %q %q %v", in, p, id, ok)
		}
	}
	for _, fout := range []string{"", "d1", "::d1", "p::"} {
		if _, _, ok := splitsElementSleutel(fout); ok {
			t.Errorf("%q hoort ongeldig te zijn", fout)
		}
	}
}

func TestRechtUitVastgelegd(t *testing.T) {
	toegang := json.RawMessage(`[{"subject":"bob","recht":"lezen"},{"subject":"*@pf","recht":"lezen"}]`)
	gevallen := []struct {
		rol, gebruiker string
		wil            ProjectRecht
	}{
		{"modelleur", "anna", RechtBeheren}, // eigenaar
		{"modelleur", "bob", RechtLezen},
		{"modelleur", "carol", RechtGeen},
		{"lezer", "kees@pf", RechtLezen}, // de hele instantie pf
		{"admin", "x", RechtBeheren},
	}
	for _, g := range gevallen {
		if r := rechtUitVastgelegd(g.rol, g.gebruiker, "anna", toegang); r != g.wil {
			t.Errorf("%s/%s: %v, wil %v", g.rol, g.gebruiker, r, g.wil)
		}
	}
}

// uitgaveModelRouter: dezelfde routes en guards als main.go; de claims komen uit testheaders.
func uitgaveModelRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		if naam := c.GetHeader("X-Test-Gebruiker"); naam != "" {
			c.Set(middleware.ContextKeyGebruiker, &middleware.JWTClaims{Gebruikersnaam: naam, Rol: c.GetHeader("X-Test-Rol")})
		}
		c.Next()
	})
	ingelogd := middleware.RequireAuth()
	pLezen, pBeheren := VereisProjectRecht(RechtLezen), VereisProjectRecht(RechtBeheren)
	r.POST("/api/studio/projecten", middleware.RequireRol("modelleur"), MaakStudioProjectAanmakenHandler())
	r.DELETE("/api/studio/projecten/:id", ingelogd, pBeheren, MaakStudioProjectVerwijderenHandler())
	r.PUT("/api/studio/projecten/:id/toegang", ingelogd, pBeheren, MaakStudioProjectToegangOpslaanHandler())
	r.POST("/api/studio/projecten/:id/uitbrengen", ingelogd, pLezen, MaakStudioProjectUitbrengenHandler())
	r.GET("/api/studio/centraal", ingelogd, MaakStudioCentraalLijstHandler())
	r.GET("/api/studio/centraal/:soort/:versie", ingelogd, MaakStudioCentraalOphalenHandler())
	r.GET("/api/studio/centraal/model/:lijn", ingelogd, MaakStudioModelVersiesHandler())
	r.GET("/api/studio/centraal/model/:lijn/:versie", ingelogd, MaakStudioModelUitgaveHandler())
	r.GET("/api/studio/centraal/model/:lijn/:versie/index", ingelogd, MaakStudioModelIndexHandler())
	r.POST("/api/studio/centraal/model/:lijn/:versie/elementen", ingelogd, MaakStudioModelElementenHandler())
	r.PUT("/api/studio/centraal/model/:lijn/hoofdproject", middleware.RequireRol("beheerder"), MaakStudioModelHoofdprojectHandler())
	return r
}

func TestStudioModelUitgave_UitbrengenLezenEnToegang(t *testing.T) {
	db := studioTestDB(t)
	oud := DB
	DB = db
	defer func() { DB = oud }()
	t.Setenv("AUTH_ENABLED", "true")
	t.Setenv("CENTRAAL_URL", "")
	r := uitgaveModelRouter()
	ctx := t.Context()

	const anna, bob = "test-bieb-anna", "test-bieb-bob"
	for gebruiker, id := range map[string]string{"anna": anna, "bob": bob} {
		if code, b := alsGebruiker(r, gebruiker, "modelleur", "POST", "/api/studio/projecten", map[string]any{"id": id, "naam": id, "inhoud": biebWerkbestand(id)}); code != 201 {
			t.Fatalf("aanmaken %s: %d %s", id, code, b)
		}
	}
	breng := func(gebruiker, project, lijn, versie string) (int, []byte) {
		return alsGebruiker(r, gebruiker, "modelleur", "POST", "/api/studio/projecten/"+project+"/uitbrengen",
			map[string]any{"versie": versie, "inhoud": biebWerkbestand(project), "totVolgnummer": 0, "index": biebIndex(lijn, versie)})
	}

	// Zonder index: geweigerd. Met: 201 op de lijn van het project.
	if code, b := alsGebruiker(r, "anna", "modelleur", "POST", "/api/studio/projecten/"+anna+"/uitbrengen",
		map[string]any{"versie": "1.0.0", "inhoud": biebWerkbestand(anna), "totVolgnummer": 0}); code != 400 {
		t.Fatalf("zonder index: %d %s", code, b)
	}
	if code, b := breng("anna", anna, "test-bieb-andere", "1.0.0"); code != 400 || !strings.Contains(string(b), "bestaat hier niet") {
		t.Fatalf("eerste uitgave op een vreemde lijn: %d %s", code, b)
	}
	code, b := breng("anna", anna, anna, "1.0.0")
	if code != 201 || !strings.Contains(string(b), `"lijn":"`+anna+`"`) {
		t.Fatalf("uitbrengen 1.0.0: %d %s", code, b)
	}
	if code, b := breng("anna", anna, anna, "1.0.0"); code != 409 {
		t.Fatalf("zelfde versie: %d %s", code, b)
	}

	// Een uitgebracht modelproject is geen centraal project: anna houdt haar recht.
	if centraal, err := isCentraalMain(ctx, db, anna, ""); err != nil || centraal {
		t.Fatalf("isCentraalMain: %v %v", centraal, err)
	}
	// De lijst van de centrale noemt het niet.
	if code, b := alsGebruiker(r, "bob", "modelleur", "GET", "/api/studio/centraal", nil); code != 200 || strings.Contains(string(b), anna) {
		t.Fatalf("centrale lijst: %d %s", code, b)
	}

	// Bob mag het project niet lezen: 404 met reden, ook voor de index.
	for _, pad := range []string{"/api/studio/centraal/model/" + anna, "/api/studio/centraal/model/" + anna + "/1.0.0/index"} {
		if code, b := alsGebruiker(r, "bob", "modelleur", "GET", pad, nil); code != 404 || !strings.Contains(string(b), "geen_lijn") {
			t.Fatalf("bob zonder recht %s: %d %s", pad, code, b)
		}
	}
	// Anna geeft bob leesrecht.
	if code, b := alsGebruiker(r, "anna", "modelleur", "PUT", "/api/studio/projecten/"+anna+"/toegang",
		map[string]any{"toegang": []map[string]string{{"subject": "bob", "recht": "lezen"}}}); code != 200 && code != 204 {
		t.Fatalf("toegang: %d %s", code, b)
	}
	code, b = alsGebruiker(r, "bob", "modelleur", "GET", "/api/studio/centraal/model/"+anna, nil)
	var versies modelVersiesAntwoord
	_ = json.Unmarshal(b, &versies)
	if code != 200 || len(versies.Versies) != 1 || versies.Versies[0].Versie != "1.0.0" || versies.HoofdProject != anna {
		t.Fatalf("versies: %d %s", code, b)
	}

	// Index: ETag en 304.
	req, _ := http.NewRequest("GET", "/api/studio/centraal/model/"+anna+"/1.0.0/index", nil)
	req.Header.Set("X-Test-Gebruiker", "bob")
	req.Header.Set("X-Test-Rol", "modelleur")
	rec := studioDoeReq(r, req)
	if rec.Code != 200 || rec.Header().Get("ETag") != `"`+anna+`@1.0.0"` || !strings.Contains(rec.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("index: %d %v %s", rec.Code, rec.Header(), rec.Body.String())
	}
	var idx map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &idx)
	if idx["formaat"] != float64(1) || len(idx["elementen"].([]any)) != 3 {
		t.Fatalf("index-inhoud: %s", rec.Body.String())
	}
	req.Header.Set("If-None-Match", `"`+anna+`@1.0.0"`)
	if rec := studioDoeReq(r, req); rec.Code != 304 {
		t.Fatalf("If-None-Match: %d", rec.Code)
	}

	// Elementen op id: alleen de gevraagde en bestaande; de inhoud komt uit het werkbestand.
	code, b = alsGebruiker(r, "bob", "modelleur", "POST", "/api/studio/centraal/model/"+anna+"/1.0.0/elementen",
		map[string]any{"ids": []string{"schakeling::d1", "schakeling::r1::extra", "puurUml05::d1", "schakeling::bestaatniet", "zonderscheiding"}})
	var el struct {
		Elementen map[string]map[string]any `json:"elementen"`
	}
	_ = json.Unmarshal(b, &el)
	if code != 200 || len(el.Elementen) != 2 || el.Elementen["schakeling::d1"]["data"] == nil || el.Elementen["schakeling::r1::extra"]["source"] != "d1" {
		t.Fatalf("elementen: %d %s", code, b)
	}
	teVeel := make([]string, MaxElementIdsPerVerzoek+1)
	for i := range teVeel {
		teVeel[i] = fmt.Sprintf("schakeling::e%d", i)
	}
	if code, b := alsGebruiker(r, "bob", "modelleur", "POST", "/api/studio/centraal/model/"+anna+"/1.0.0/elementen", map[string]any{"ids": teVeel}); code != 400 || !strings.Contains(string(b), `"max":500`) {
		t.Fatalf("te veel ids: %d %s", code, b)
	}
	if code, b := alsGebruiker(r, "bob", "modelleur", "GET", "/api/studio/centraal/model/"+anna+"/9.9.9/index", nil); code != 404 || !strings.Contains(string(b), "geen_versie") {
		t.Fatalf("onbekende versie: %d %s", code, b)
	}

	// Bob mag lezen maar niet uitbrengen; ook niet vanuit zijn eigen project op anna's lijn.
	if code, b := breng("bob", anna, anna, "1.1.0"); code != 403 {
		t.Fatalf("bob brengt anna's project uit: %d %s", code, b)
	}
	if code, b := breng("bob", bob, anna, "2.0.0"); code != 409 || !strings.Contains(string(b), "ander_project") {
		t.Fatalf("hoofdlijn uit een ander project: %d %s", code, b)
	}

	// Anna brengt 1.1.0 uit (nu met bob in de toegang) en verwijdert het project. Bob leest dan
	// via de vastgelegde toegang; carol nog steeds niet; de beheerder wel.
	if code, b := breng("anna", anna, anna, "1.1.0"); code != 201 || !strings.Contains(string(b), `"ouders":[{"versie":"1.0.0"}]`) {
		t.Fatalf("uitbrengen 1.1.0: %d %s", code, b)
	}
	// 1.0.1 is nu onderhoud op lijn 1.0; vanuit bob's project mag dat niet zonder recht op het hoofdproject.
	if code, b := breng("bob", bob, anna, "1.0.1"); code != 403 {
		t.Fatalf("onderhoud zonder recht op het hoofdproject: %d %s", code, b)
	}
	// Anna mag het wel, vanuit haar eigen project: ouder is 1.0.0.
	if code, b := breng("anna", anna, anna, "1.0.1"); code != 201 || !strings.Contains(string(b), `"lijnSoort":"onderhoud"`) {
		t.Fatalf("onderhoud door anna: %d %s", code, b)
	}
	if code, b := alsGebruiker(r, "anna", "modelleur", "DELETE", "/api/studio/projecten/"+anna, nil); code != 200 && code != 204 {
		t.Fatalf("verwijderen: %d %s", code, b)
	}
	if code, b := alsGebruiker(r, "bob", "modelleur", "GET", "/api/studio/centraal/model/"+anna+"/1.1.0/index", nil); code != 200 {
		t.Fatalf("bob na verwijderen: %d %s", code, b)
	}
	if code, b := alsGebruiker(r, "carol", "modelleur", "GET", "/api/studio/centraal/model/"+anna, nil); code != 404 {
		t.Fatalf("carol na verwijderen: %d %s", code, b)
	}
	if code, b := alsGebruiker(r, "mark", "admin", "GET", "/api/studio/centraal/model/"+anna+"/1.1.0", nil); code != 200 || !bytes.Contains(b, []byte(`"index"`)) || !bytes.Contains(b, []byte(`"inhoud"`)) {
		t.Fatalf("volledige uitgave voor de beheerder: %d %.200s", code, b)
	}

	// De beheerder wijst bob's project aan als hoofdproject; bob brengt dan 2.0.0 uit op de lijn.
	if code, b := alsGebruiker(r, "mark", "admin", "PUT", "/api/studio/centraal/model/"+anna+"/hoofdproject", map[string]any{"projectId": bob}); code != 200 {
		t.Fatalf("hoofdproject: %d %s", code, b)
	}
	if code, b := breng("bob", bob, anna, "2.0.0"); code != 201 {
		t.Fatalf("bob brengt uit na het aanwijzen: %d %s", code, b)
	}
}
