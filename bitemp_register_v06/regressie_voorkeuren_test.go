//go:build integration

package main

// regressie_voorkeuren_test.go — Studio-voorkeuren per account (gebruikers/voorkeuren.go, plan
// "Profielsets — een voorinstelling van talen per gebruiker" §5.5), tegen een echte database:
// de tabel en haar verwijzing naar de hub, de eigen route, de route van de beheerder, het veld
// in /api/auth/me, /api/auth/status en het overzicht, en de voorkeuren die met een uitnodiging
// meegaan naar het nieuwe account.
//
// Draait alleen met REGRESSIE_DATABASE_URL (een eigen database; de test leegt hem).

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/gebruikers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
)

func TestGebruikerVoorkeuren(t *testing.T) {
	if strings.TrimSpace(os.Getenv("REGRESSIE_DATABASE_URL")) == "" {
		t.Skip("REGRESSIE_DATABASE_URL niet gezet; test overgeslagen")
	}
	o := nieuweRegressieOmgeving(t)
	ctx := context.Background()

	id, err := gebruikers.MaakAan(ctx, gebruikers.NieuweGebruiker{Gebruikersnaam: "vera", Rol: "modelleur", Opmerking: "test voorkeuren"})
	if err != nil {
		t.Fatalf("gebruiker aanmaken: %v", err)
	}

	// Een eigen router met een vaste ingelogde gebruiker: de omgeving draait zonder auth, en de
	// eigen route heeft claims nodig.
	alsGebruiker := func(claims *middleware.JWTClaims) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if claims != nil {
				c.Set(middleware.ContextKeyGebruiker, claims)
			}
		})
		r.GET("/api/auth/me", handlers.MeHandler())
		r.GET("/api/auth/status", handlers.AuthStatusHandler())
		r.PUT("/api/auth/voorkeuren", gebruikers.EigenVoorkeurenHandler())
		r.POST("/api/gebruikers/uitnodigingen", gebruikers.UitnodigingMakenHandler())
		r.POST("/api/uitnodiging/:token/accepteer", gebruikers.UitnodigingAccepterenHandler())
		return r
	}
	roep := func(r *gin.Engine, methode, pad, body string) (int, map[string]any) {
		t.Helper()
		req := httptest.NewRequest(methode, pad, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		var uit map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &uit)
		return w.Code, uit
	}
	alsJSON := func(v any) string { b, _ := json.Marshal(v); return string(b) }
	// genormaliseerd: de database geeft jsonb in haar eigen schrijfwijze terug (spaties, volgorde).
	genormaliseerd := func(raw json.RawMessage) string {
		var v any
		_ = json.Unmarshal(raw, &v)
		return alsJSON(v)
	}

	vera := alsGebruiker(&middleware.JWTClaims{Gebruikersnaam: "vera", Rol: "modelleur"})
	const keuze = `{"profielkeuze":{"aan":["bpmn"],"sets":["gegevens"],"uit":[]}}`

	// 1. Zonder voorkeuren: een leeg object, in /me en in /status.
	for _, pad := range []string{"/api/auth/me", "/api/auth/status"} {
		if status, uit := roep(vera, "GET", pad, ""); status != 200 || alsJSON(uit["voorkeuren"]) != `{}` {
			t.Fatalf("%s zonder voorkeuren: %d %v", pad, status, uit)
		}
	}

	// 2. Zelf zetten, en teruglezen.
	if status, uit := roep(vera, "PUT", "/api/auth/voorkeuren", `{"voorkeuren": `+keuze+`}`); status != 200 || alsJSON(uit["voorkeuren"]) != keuze {
		t.Fatalf("eigen voorkeuren zetten: %d %v", status, uit)
	}
	for _, pad := range []string{"/api/auth/me", "/api/auth/status"} {
		if status, uit := roep(vera, "GET", pad, ""); status != 200 || alsJSON(uit["voorkeuren"]) != keuze {
			t.Fatalf("%s na zetten: %d %v", pad, status, uit)
		}
	}

	// 3. Wat niet mag: geen veld, geen object, een verkeerde profielkeuze. De stand blijft.
	for naam, body := range map[string]string{
		"geen veld":      `{}`,
		"geen object":    `{"voorkeuren": ["a"]}`,
		"sets als tekst": `{"voorkeuren": {"profielkeuze": {"sets": "gegevens"}}}`,
		"te groot":       `{"voorkeuren": {"x": "` + strings.Repeat("y", gebruikers.MaxVoorkeurenBytes) + `"}}`,
	} {
		if status, uit := roep(vera, "PUT", "/api/auth/voorkeuren", body); status != 400 {
			t.Fatalf("%s: verwacht 400, kreeg %d %v", naam, status, uit)
		}
	}
	if v, _ := gebruikers.LeesVoorkeuren(ctx, id); !bytes.Contains(v, []byte(`"bpmn"`)) {
		t.Fatalf("na geweigerde verzoeken is de stand veranderd: %s", v)
	}

	// 4. Niet ingelogd, en een gebruiker van een andere instantie: niets bewaren.
	if status, _ := roep(alsGebruiker(nil), "PUT", "/api/auth/voorkeuren", `{"voorkeuren": {}}`); status != 401 {
		t.Fatalf("niet ingelogd: verwacht 401, kreeg %d", status)
	}
	gast := alsGebruiker(&middleware.JWTClaims{Gebruikersnaam: "vera@pf", Rol: "modelleur", ViaInstantie: "pf"})
	if status, uit := roep(gast, "PUT", "/api/auth/voorkeuren", `{"voorkeuren": `+keuze+`}`); status != 409 || uit["reden"] != "geen_account" {
		t.Fatalf("gebruiker van een andere instantie: verwacht 409 geen_account, kreeg %d %v", status, uit)
	}
	if status, uit := roep(gast, "GET", "/api/auth/me", ""); status != 200 || alsJSON(uit["voorkeuren"]) != `{}` {
		t.Fatalf("/me van een andere instantie: %d %v", status, uit)
	}

	// 5. De beheerder stelt voor (via de echte router; de omgeving draait zonder auth) en ziet het
	// in het overzicht.
	const anders = `{"profielkeuze":{"sets":["processen"]}}`
	if status, _, raw := o.do("PUT", fmt.Sprintf("/api/gebruikers/%d/voorkeuren", id), []byte(`{"voorkeuren": `+anders+`}`)); status != 200 {
		t.Fatalf("beheerder zet voorkeuren: %d %s", status, kort(raw))
	}
	if status, _, raw := o.do("PUT", "/api/gebruikers/999999/voorkeuren", []byte(`{"voorkeuren": {}}`)); status != 404 {
		t.Fatalf("onbekende gebruiker: verwacht 404, kreeg %d %s", status, kort(raw))
	}
	_, _, raw := o.do("GET", "/api/gebruikers", nil)
	var lijst []struct {
		ID         int             `json:"id"`
		Voorkeuren json.RawMessage `json:"voorkeuren"`
	}
	if err := json.Unmarshal(raw, &lijst); err != nil {
		t.Fatalf("overzicht: %v: %s", err, kort(raw))
	}
	gevonden := false
	for _, g := range lijst {
		if g.ID == id {
			gevonden = true
			if genormaliseerd(g.Voorkeuren) != anders {
				t.Fatalf("overzicht: voorkeuren %s, verwacht %s", g.Voorkeuren, anders)
			}
		}
	}
	if !gevonden {
		t.Fatalf("overzicht noemt gebruiker %d niet: %s", id, kort(raw))
	}

	// 6. Een leeg object wist: de rij is weg en het overzicht geeft `{}`.
	if status, _ := roep(vera, "PUT", "/api/auth/voorkeuren", `{"voorkeuren": {}}`); status != 200 {
		t.Fatalf("wissen: %d", status)
	}
	var n int
	if err := o.db.NewRaw(`SELECT count(*) FROM gebruiker_voorkeuren`).Scan(ctx, &n); err != nil || n != 0 {
		t.Fatalf("na wissen nog %d rijen (%v)", n, err)
	}

	// 7. De tabel verwijst naar de hub: voorkeuren voor een gebruiker die niet bestaat, kan niet.
	if err := gebruikers.ZetVoorkeuren(ctx, 999999, json.RawMessage(keuze), "test"); err == nil {
		t.Fatal("voorkeuren voor een niet-bestaande gebruiker werden bewaard; de verwijzing naar de hub ontbreekt")
	}

	// 8. Uitnodigen: de voorkeuren gaan mee naar het account dat eruit ontstaat.
	t.Setenv("AUTH_ENABLED", "true")
	t.Setenv("UITNODIGEN_ENABLED", "true")
	t.Setenv("JWT_SECRET", "alleen-voor-deze-test-0123456789abcdef")
	beheerder := alsGebruiker(&middleware.JWTClaims{Gebruikersnaam: "beheer", Rol: "beheerder"})
	status, uit := roep(beheerder, "POST", "/api/gebruikers/uitnodigingen",
		`{"email": "nieuw@example.org", "rol": "modelleur", "voorkeuren": `+keuze+`}`)
	if status != 201 {
		t.Fatalf("uitnodigen: %d %v", status, uit)
	}
	link, _ := uit["link"].(string)
	token := link[strings.Index(link, "#uitnodiging=")+len("#uitnodiging="):]
	if status, uit := roep(beheerder, "POST", "/api/gebruikers/uitnodigingen",
		`{"email": "fout@example.org", "rol": "modelleur", "voorkeuren": {"profielkeuze": 3}}`); status != 400 {
		t.Fatalf("uitnodigen met verkeerde voorkeuren: verwacht 400, kreeg %d %v", status, uit)
	}
	if status, uit := roep(alsGebruiker(nil), "POST", "/api/uitnodiging/"+token+"/accepteer",
		`{"gebruikersnaam": "nieuwkomer", "wachtwoord": "een-lang-wachtwoord"}`); status != 201 {
		t.Fatalf("accepteren: %d %v", status, uit)
	}
	nieuw, err := gebruikers.Zoek(ctx, "nieuwkomer", time.Now())
	if err != nil || nieuw == nil {
		t.Fatalf("nieuw account opzoeken: %v %v", nieuw, err)
	}
	if v, err := gebruikers.LeesVoorkeuren(ctx, nieuw.ID); err != nil || genormaliseerd(v) != keuze {
		t.Fatalf("voorkeuren van het uitgenodigde account: %s (%v), verwacht %s", v, err, keuze)
	}
}
