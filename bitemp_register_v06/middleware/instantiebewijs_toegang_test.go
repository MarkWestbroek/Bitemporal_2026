package middleware

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestInstantiePadToegestaan(t *testing.T) {
	goed := []string{"/api/studio/projecten", "/api/studio/projecten/abc12345", "/api/studio/projecten/abc12345/ops"}
	fout := []string{"/api/studio/projectenlijst", "/api/studio/centraal", "/api/gebruikers", "/registratie/", "/graphql", "/api/studio", ""}
	for _, p := range goed {
		if !InstantiePadToegestaan(p) {
			t.Errorf("%s: verwacht toegestaan", p)
		}
	}
	for _, p := range fout {
		if InstantiePadToegestaan(p) {
			t.Errorf("%s: verwacht geweigerd", p)
		}
	}
}

// centraleMetInstantie zet de omgeving van een centrale die pf vertrouwt, en geeft een geldig bewijs.
func centraleMetInstantie(t *testing.T, plafond, rol string) string {
	t.Helper()
	pub, priv := testSleutel(t)
	t.Setenv(InstantiesEnv, "pf="+base64.RawURLEncoding.EncodeToString(pub)+":"+plafond)
	t.Setenv(CentraalEigenURLEnv, testCentrale)
	t.Setenv(CentraalOriginsEnv, "https://pf.voorbeeld.test, https://fundament.voorbeeld.test/")
	bewijs, err := MaakInstantiebewijs(priv, "pf", "anna", rol, testCentrale, time.Now(), 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	return bewijs
}

func TestClaimsUitInstantiebewijs(t *testing.T) {
	bewijs := centraleMetInstantie(t, "modelleur", "beheerder")
	nu := time.Now()
	cl := claimsUitInstantiebewijs("Bearer "+bewijs, "/api/studio/projecten/abc12345", nu)
	if cl == nil || cl.Gebruikersnaam != "anna@pf" || cl.Rol != "modelleur" || cl.ViaInstantie != "pf" {
		t.Fatalf("onverwacht: %+v", cl)
	}
	// Buiten de Studio-projecten geldt het bewijs niet, ook niet met een rol die zou volstaan.
	for _, pad := range []string{"/api/gebruikers", "/registratie/", "/api/studio/centraal", "/graphql"} {
		if cl := claimsUitInstantiebewijs("Bearer "+bewijs, pad, nu); cl != nil {
			t.Errorf("%s: verwacht geen claims, kreeg %+v", pad, cl)
		}
	}
	if cl := claimsUitInstantiebewijs("Bearer omt_abc", "/api/studio/projecten", nu); cl != nil {
		t.Error("persoonlijk token is geen instantiebewijs")
	}
	if cl := claimsUitInstantiebewijs("Bearer "+bewijs, "/api/studio/projecten", nu.Add(time.Hour)); cl != nil {
		t.Error("verlopen bewijs: verwacht geen claims")
	}
}

func TestClaimsUitInstantiebewijs_OnvolledigeConfiguratie(t *testing.T) {
	bewijs := centraleMetInstantie(t, "modelleur", "modelleur")
	pad, nu := "/api/studio/projecten", time.Now()

	t.Setenv(CentraalEigenURLEnv, "")
	if cl := claimsUitInstantiebewijs("Bearer "+bewijs, pad, nu); cl != nil {
		t.Error("zonder eigen adres: verwacht geen claims")
	}
	t.Setenv(CentraalEigenURLEnv, testCentrale)
	// Eén fout in de lijst: geen enkele instantie wordt vertrouwd.
	goed := os.Getenv(InstantiesEnv)
	t.Setenv(InstantiesEnv, goed+";kapot=x:lezer")
	if cl := claimsUitInstantiebewijs("Bearer "+bewijs, pad, nu); cl != nil {
		t.Error("ongeldige lijst: verwacht geen claims")
	}
	if regel := BeschrijfInstanties(); !strings.HasPrefix(regel, "FOUT") {
		t.Errorf("opstartregel: %q", regel)
	}
	t.Setenv(InstantiesEnv, "")
	if cl := claimsUitInstantiebewijs("Bearer "+bewijs, pad, nu); cl != nil {
		t.Error("geen instanties: verwacht geen claims")
	}
	if regel := BeschrijfInstanties(); regel != "" {
		t.Errorf("zonder instanties geen opstartregel, kreeg %q", regel)
	}
}

func TestCentraalOriginToegestaan(t *testing.T) {
	centraleMetInstantie(t, "lezer", "lezer")
	for _, o := range []string{"https://pf.voorbeeld.test", "https://PF.voorbeeld.test/", "https://fundament.voorbeeld.test"} {
		if !CentraalOriginToegestaan(o) {
			t.Errorf("%s: verwacht toegestaan", o)
		}
	}
	for _, o := range []string{"", "https://kwaad.voorbeeld.test", "http://pf.voorbeeld.test", "https://pf.voorbeeld.test.kwaad.test"} {
		if CentraalOriginToegestaan(o) {
			t.Errorf("%s: verwacht geweigerd", o)
		}
	}
	// Zonder instanties geen origins, ook als de lijst er nog staat.
	t.Setenv(InstantiesEnv, "")
	if CentraalOriginToegestaan("https://pf.voorbeeld.test") {
		t.Error("zonder instanties: verwacht geweigerd")
	}
}

// De hele middleware: een bewijs geeft claims zonder het register te raadplegen, en alleen op
// de Studio-projecten.
func TestJWTAuthMiddleware_Instantiebewijs(t *testing.T) {
	bewijs := centraleMetInstantie(t, "ontwerper", "modelleur")
	t.Setenv("AUTH_ENABLED", "true")
	// Een resolver die niemand kent: een lokaal account zou hier anoniem worden.
	ZetGebruikerResolver(func(_ context.Context, naam string) (GebruikerStand, bool, error) {
		return GebruikerStand{}, false, nil
	})
	defer ZetGebruikerResolver(nil)

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(JWTAuthMiddleware())
	wie := func(c *gin.Context) {
		cl := GetClaims(c)
		if cl == nil {
			c.String(http.StatusUnauthorized, "anoniem")
			return
		}
		c.String(http.StatusOK, cl.Gebruikersnaam+" "+cl.Rol+" "+cl.ViaInstantie)
	}
	r.GET("/api/studio/projecten", wie)
	r.GET("/api/gebruikers", wie)

	vraag := func(pad string) (int, string) {
		req := httptest.NewRequest(http.MethodGet, pad, nil)
		req.Header.Set("Authorization", "Bearer "+bewijs)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w.Code, w.Body.String()
	}
	if code, body := vraag("/api/studio/projecten"); code != http.StatusOK || body != "anna@pf modelleur pf" {
		t.Errorf("projecten: %d %q", code, body)
	}
	if code, body := vraag("/api/gebruikers"); code != http.StatusUnauthorized {
		t.Errorf("gebruikers: verwacht 401, kreeg %d %q", code, body)
	}

	// Een account van deze server dat anna@pf heet (cookie), gaat niet door voor de anna van pf.
	t.Setenv("JWT_SECRET", "test-secret-12345")
	ZetGebruikerResolver(func(_ context.Context, naam string) (GebruikerStand, bool, error) {
		return GebruikerStand{Rol: "beheerder"}, true, nil
	})
	metCookie := func(naam string) int {
		token, err := GenereerJWT(naam, "beheerder", "")
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodGet, "/api/studio/projecten", nil)
		req.AddCookie(&http.Cookie{Name: CookieNaam, Value: token})
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w.Code
	}
	if code := metCookie("anna@pf"); code != http.StatusUnauthorized {
		t.Errorf("lokaal account anna@pf: verwacht 401, kreeg %d", code)
	}
	if code := metCookie("anna@voorbeeld.nl"); code != http.StatusOK {
		t.Errorf("lokaal account met een e-mailadres als naam: verwacht 200, kreeg %d", code)
	}
}

func TestOverzichtInstanties(t *testing.T) {
	pub, _ := testSleutel(t)
	sleutel := base64.RawURLEncoding.EncodeToString(pub)
	t.Setenv(InstantiesEnv, "pf="+sleutel+":ontwerper;fundament="+sleutel+":lezer")
	t.Setenv(CentraalEigenURLEnv, "https://Centrale.voorbeeld.test/")
	t.Setenv(MinStudioEnv, "0.50.0")
	lijst, eigen, min, err := OverzichtInstanties()
	if err != nil {
		t.Fatal(err)
	}
	if len(lijst) != 2 || lijst[0] != (InstantieOverzicht{"fundament", "lezer"}) || lijst[1] != (InstantieOverzicht{"pf", "ontwerper"}) {
		t.Fatalf("onverwacht: %+v", lijst)
	}
	if eigen != "https://centrale.voorbeeld.test" || min != "0.50.0" {
		t.Fatalf("%q %q", eigen, min)
	}
	// Een ongeldige lijst: een fout en geen instanties (fail-closed), ook hier.
	t.Setenv(InstantiesEnv, "pf=kapot:ontwerper")
	if lijst, _, _, err := OverzichtInstanties(); err == nil || len(lijst) != 0 {
		t.Fatalf("ongeldig: %+v %v", lijst, err)
	}
	// Geen centrale: leeg, geen fout.
	t.Setenv(InstantiesEnv, "")
	if lijst, _, _, err := OverzichtInstanties(); err != nil || len(lijst) != 0 {
		t.Fatalf("leeg: %+v %v", lijst, err)
	}
}
