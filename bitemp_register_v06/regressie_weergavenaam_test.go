//go:build integration

package main

// regressie_weergavenaam_test.go — weergavenaam van een account wijzigen
// (gebruikers/weergavenaam.go), tegen een echte database: de route van de beheerder, de eigen
// route, het veld in /api/auth/me en /api/auth/status, en wat er in het register gebeurt: een
// nieuwe identiteit met dezelfde gebruikersnaam en e-mail, de vorige afgesloten, en niets
// geregistreerd als de naam er al zo stond.
//
// Draait alleen met REGRESSIE_DATABASE_URL (een eigen database; de test leegt hem).

import (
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

func TestGebruikerWeergavenaam(t *testing.T) {
	if strings.TrimSpace(os.Getenv("REGRESSIE_DATABASE_URL")) == "" {
		t.Skip("REGRESSIE_DATABASE_URL niet gezet; test overgeslagen")
	}
	o := nieuweRegressieOmgeving(t)
	ctx := context.Background()

	id, err := gebruikers.MaakAan(ctx, gebruikers.NieuweGebruiker{Gebruikersnaam: "wim", Email: "wim@example.org", Rol: "modelleur", Opmerking: "test weergavenaam"})
	if err != nil {
		t.Fatalf("gebruiker aanmaken: %v", err)
	}

	alsGebruiker := func(claims *middleware.JWTClaims) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if claims != nil {
				c.Set(middleware.ContextKeyGebruiker, claims)
			}
		})
		r.GET("/api/auth/me", handlers.MeHandler())
		r.GET("/api/auth/status", handlers.AuthStatusHandler())
		r.PUT("/api/auth/weergavenaam", gebruikers.EigenWeergavenaamHandler())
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
	stand := func() *gebruikers.Stand {
		t.Helper()
		s, err := gebruikers.Zoek(ctx, "wim", time.Now())
		if err != nil || s == nil {
			t.Fatalf("wim opzoeken: %v %v", s, err)
		}
		return s
	}
	registraties := func() int {
		t.Helper()
		var n int
		if err := o.db.NewRaw(`SELECT count(*) FROM registratie`).Scan(ctx, &n); err != nil {
			t.Fatalf("registraties tellen: %v", err)
		}
		return n
	}
	wim := alsGebruiker(&middleware.JWTClaims{Gebruikersnaam: "wim", Rol: "modelleur"})
	beheerPad := fmt.Sprintf("/api/gebruikers/%d/weergavenaam", id)

	// 1. Zonder weergavenaam: leeg in /me en /status.
	for _, pad := range []string{"/api/auth/me", "/api/auth/status"} {
		if status, uit := roep(wim, "GET", pad, ""); status != 200 || uit["weergavenaam"] != "" {
			t.Fatalf("%s zonder weergavenaam: %d %v", pad, status, uit)
		}
	}

	// 2. De beheerder zet hem (via de echte router; de omgeving draait zonder auth). Gebruikersnaam
	// en e-mail blijven; spaties eromheen vallen weg.
	if status, uit, raw := o.do("PUT", beheerPad, []byte(`{"weergavenaam": "  Wim de Vries "}`)); status != 200 || uit["weergavenaam"] != "Wim de Vries" || uit["gewijzigd"] != true {
		t.Fatalf("beheerder zet weergavenaam: %d %s", status, kort(raw))
	}
	if s := stand(); s.ID != id || s.Weergavenaam != "Wim de Vries" || s.Email != "wim@example.org" || s.HoogsteRol() != "modelleur" {
		t.Fatalf("stand na zetten: %+v", s)
	}
	for _, pad := range []string{"/api/auth/me", "/api/auth/status"} {
		if status, uit := roep(wim, "GET", pad, ""); status != 200 || uit["weergavenaam"] != "Wim de Vries" {
			t.Fatalf("%s na zetten: %d %v", pad, status, uit)
		}
	}

	// 3. Nog een keer dezelfde naam: geen nieuwe registratie.
	voor := registraties()
	if status, uit, raw := o.do("PUT", beheerPad, []byte(`{"weergavenaam": "Wim de Vries"}`)); status != 200 || uit["gewijzigd"] != false {
		t.Fatalf("dezelfde naam: %d %s", status, kort(raw))
	}
	if na := registraties(); na != voor {
		t.Fatalf("dezelfde naam gaf %d nieuwe registraties", na-voor)
	}

	// 4. De gebruiker wijzigt hem zelf: één registratie erbij.
	if status, uit := roep(wim, "PUT", "/api/auth/weergavenaam", `{"weergavenaam": "Wim"}`); status != 200 || uit["weergavenaam"] != "Wim" || uit["gewijzigd"] != true {
		t.Fatalf("zelf wijzigen: %d %v", status, uit)
	}
	if na := registraties(); na != voor+1 {
		t.Fatalf("zelf wijzigen: verwacht 1 nieuwe registratie, kreeg %d", na-voor)
	}
	if s := stand(); s.Weergavenaam != "Wim" || s.Email != "wim@example.org" {
		t.Fatalf("stand na zelf wijzigen: %+v", s)
	}

	// 5. Wat niet mag: geen veld, te lang, een regeleinde. De stand blijft.
	for naam, body := range map[string]string{
		"geen veld":  `{}`,
		"te lang":    `{"weergavenaam": "` + strings.Repeat("a", gebruikers.MaxWeergavenaamTekens+1) + `"}`,
		"regeleinde": `{"weergavenaam": "Wim\nBcc: x@example.org"}`,
		"geen tekst": `{"weergavenaam": 7}`,
	} {
		if status, uit := roep(wim, "PUT", "/api/auth/weergavenaam", body); status != 400 {
			t.Fatalf("%s (zelf): verwacht 400, kreeg %d %v", naam, status, uit)
		}
		if status, _, raw := o.do("PUT", beheerPad, []byte(body)); status != 400 {
			t.Fatalf("%s (beheerder): verwacht 400, kreeg %d %s", naam, status, kort(raw))
		}
	}
	if s := stand(); s.Weergavenaam != "Wim" {
		t.Fatalf("na geweigerde verzoeken is de stand veranderd: %+v", s)
	}

	// 6. Niet ingelogd, een gebruiker van een andere instantie, een onbekend account.
	if status, _ := roep(alsGebruiker(nil), "PUT", "/api/auth/weergavenaam", `{"weergavenaam": "X"}`); status != 401 {
		t.Fatalf("niet ingelogd: verwacht 401, kreeg %d", status)
	}
	gast := alsGebruiker(&middleware.JWTClaims{Gebruikersnaam: "wim@pf", Rol: "modelleur", ViaInstantie: "pf"})
	if status, uit := roep(gast, "PUT", "/api/auth/weergavenaam", `{"weergavenaam": "X"}`); status != 409 || uit["reden"] != "geen_account" {
		t.Fatalf("gebruiker van een andere instantie: verwacht 409 geen_account, kreeg %d %v", status, uit)
	}
	if status, _, raw := o.do("PUT", "/api/gebruikers/999999/weergavenaam", []byte(`{"weergavenaam": "X"}`)); status != 404 {
		t.Fatalf("onbekend account: verwacht 404, kreeg %d %s", status, kort(raw))
	}

	// 7. Leeg haalt de weergavenaam weg; de rest van de identiteit blijft.
	if status, uit := roep(wim, "PUT", "/api/auth/weergavenaam", `{"weergavenaam": ""}`); status != 200 || uit["weergavenaam"] != "" || uit["gewijzigd"] != true {
		t.Fatalf("leegmaken: %d %v", status, uit)
	}
	if s := stand(); s.Weergavenaam != "" || s.Gebruikersnaam != "wim" || s.Email != "wim@example.org" {
		t.Fatalf("stand na leegmaken: %+v", s)
	}

	// 8. Het register klopt nog: precies één actieve identiteit, en de invarianten gelden.
	var actief int
	if err := o.db.NewRaw(`SELECT count(*) FROM gebruiker_gebruikeridentiteit_data WHERE gebruiker_id = ? AND opvoer IS NOT NULL AND afvoer IS NULL`, id).Scan(ctx, &actief); err != nil {
		t.Fatalf("identiteiten tellen: %v", err)
	}
	if actief != 1 {
		t.Fatalf("verwacht 1 actieve identiteit, kreeg %d", actief)
	}
	o.controleerInvarianten(t, "het wijzigen van de weergavenaam")
}
