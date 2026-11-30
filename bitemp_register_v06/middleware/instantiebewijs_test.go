package middleware

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const testCentrale = "https://centrale.voorbeeld.test"

func testSleutel(t *testing.T) (ed25519.PublicKey, ed25519.PrivateKey) {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return pub, priv
}

func testVertrouwd(pub ed25519.PublicKey, plafond string) map[string]VertrouwdeInstantie {
	return map[string]VertrouwdeInstantie{"pf": {Instantie: "pf", Sleutel: pub, Plafond: plafond}}
}

func TestInstantiebewijs_Rondreis(t *testing.T) {
	pub, priv := testSleutel(t)
	nu := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	bewijs, err := MaakInstantiebewijs(priv, "pf", "anna", "modelleur", testCentrale+"/", nu, 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(bewijs, InstantiebewijsVoorvoegsel) {
		t.Fatalf("voorvoegsel ontbreekt: %s", bewijs[:8])
	}
	wie, err := LeesInstantiebewijs(bewijs, testVertrouwd(pub, "ontwerper"), "HTTPS://centrale.voorbeeld.test", nu.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if wie.Subject != "anna@pf" || wie.Instantie != "pf" || wie.Gebruikersnaam != "anna" || wie.Rol != "modelleur" {
		t.Fatalf("onverwacht: %+v", wie)
	}
}

func TestInstantiebewijs_RolAfgetoptOpPlafond(t *testing.T) {
	pub, priv := testSleutel(t)
	nu := time.Now()
	// Een lokale beheerder (ook onder de oude naam admin) is op de centrale hooguit het plafond.
	for _, rol := range []string{"beheerder", "admin", "bouwer"} {
		bewijs, err := MaakInstantiebewijs(priv, "pf", "anna", rol, testCentrale, nu, time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		wie, err := LeesInstantiebewijs(bewijs, testVertrouwd(pub, "lezer"), testCentrale, nu)
		if err != nil {
			t.Fatal(err)
		}
		if wie.Rol != "lezer" {
			t.Errorf("rol %s: verwacht lezer, kreeg %s", rol, wie.Rol)
		}
	}
}

func TestInstantiebewijs_Geweigerd(t *testing.T) {
	pub, priv := testSleutel(t)
	_, anderePriv := testSleutel(t)
	nu := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	goed, err := MaakInstantiebewijs(priv, "pf", "anna", "modelleur", testCentrale, nu, 5*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	vervalst, _ := MaakInstantiebewijs(anderePriv, "pf", "anna", "modelleur", testCentrale, nu, 5*time.Minute)
	andereOrg, _ := MaakInstantiebewijs(priv, "fundament", "anna", "modelleur", testCentrale, nu, 5*time.Minute)

	// Zelf ondertekend, buiten MaakInstantiebewijs om: te lang geldig, of een naam met een '@'.
	zelf := func(claims instantieClaims) string {
		s, err := jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims).SignedString(priv)
		if err != nil {
			t.Fatal(err)
		}
		return InstantiebewijsVoorvoegsel + s
	}
	basis := func(sub string, geldig time.Duration) instantieClaims {
		return instantieClaims{Rol: "modelleur", RegisteredClaims: jwt.RegisteredClaims{
			Issuer: "pf", Subject: sub, Audience: jwt.ClaimStrings{testCentrale},
			IssuedAt: jwt.NewNumericDate(nu), ExpiresAt: jwt.NewNumericDate(nu.Add(geldig)),
		}}
	}
	zonderEinde := basis("anna", time.Minute)
	zonderEinde.ExpiresAt = nil
	onbekendeRol := basis("anna", time.Minute)
	onbekendeRol.Rol = "keizer"
	// Een HS256-token met de publieke sleutel als geheim (algoritmeverwarring).
	hs, err := jwt.NewWithClaims(jwt.SigningMethodHS256, basis("anna", time.Minute)).SignedString([]byte(pub))
	if err != nil {
		t.Fatal(err)
	}

	gevallen := []struct {
		naam     string
		bewijs   string
		centrale string
		op       time.Time
	}{
		{"andere sleutel", vervalst, testCentrale, nu},
		{"onbekende instantie", andereOrg, testCentrale, nu},
		{"andere centrale", goed, "https://elders.voorbeeld.test", nu},
		{"verlopen", goed, testCentrale, nu.Add(6 * time.Minute)},
		{"nog niet uitgegeven", goed, testCentrale, nu.Add(-5 * time.Minute)},
		{"te lang geldig", zelf(basis("anna", time.Hour)), testCentrale, nu},
		{"zonder einde", zelf(zonderEinde), testCentrale, nu},
		{"naam met apenstaartje", zelf(basis("anna@app", time.Minute)), testCentrale, nu},
		{"onbekende rol", zelf(onbekendeRol), testCentrale, nu},
		{"HS256", InstantiebewijsVoorvoegsel + hs, testCentrale, nu},
		{"zonder voorvoegsel", strings.TrimPrefix(goed, InstantiebewijsVoorvoegsel), testCentrale, nu},
		{"gerommeld", goed[:len(goed)-3] + "abc", testCentrale, nu},
		{"centrale onbekend", goed, "", nu},
	}
	for _, g := range gevallen {
		if wie, err := LeesInstantiebewijs(g.bewijs, testVertrouwd(pub, "ontwerper"), g.centrale, g.op); err == nil {
			t.Errorf("%s: verwacht een weigering, kreeg %+v", g.naam, wie)
		}
	}
	// Zonder vertrouwde instanties is elk bewijs ongeldig.
	if _, err := LeesInstantiebewijs(goed, nil, testCentrale, nu); err == nil {
		t.Error("lege lijst: verwacht een weigering")
	}
}

func TestMaakInstantiebewijs_Invoer(t *testing.T) {
	_, priv := testSleutel(t)
	nu := time.Now()
	fout := []struct {
		naam                     string
		org, gebruiker, rol, url string
		geldig                   time.Duration
	}{
		{"instantie met hoofdletter", "PF", "anna", "lezer", testCentrale, time.Minute},
		{"naam met apenstaartje", "pf", "anna@pf", "lezer", testCentrale, time.Minute},
		{"onbekende rol", "pf", "anna", "keizer", testCentrale, time.Minute},
		{"geen centrale", "pf", "anna", "lezer", " ", time.Minute},
		{"te lang", "pf", "anna", "lezer", testCentrale, time.Hour},
		{"geen duur", "pf", "anna", "lezer", testCentrale, 0},
	}
	for _, f := range fout {
		if _, err := MaakInstantiebewijs(priv, f.org, f.gebruiker, f.rol, f.url, nu, f.geldig); err == nil {
			t.Errorf("%s: verwacht een fout", f.naam)
		}
	}
	if _, err := MaakInstantiebewijs(nil, "pf", "anna", "lezer", testCentrale, nu, time.Minute); err == nil {
		t.Error("zonder sleutel: verwacht een fout")
	}
}

func TestParseVertrouwdeInstanties(t *testing.T) {
	pub, _ := testSleutel(t)
	sleutel := base64.RawURLEncoding.EncodeToString(pub)
	uit, err := ParseVertrouwdeInstanties(" pf=" + sleutel + ":modelleur ; fundament=" + sleutel + ":viewer ;")
	if err != nil {
		t.Fatal(err)
	}
	if len(uit) != 2 || uit["pf"].Plafond != "modelleur" || uit["fundament"].Plafond != "lezer" || !uit["pf"].Sleutel.Equal(pub) {
		t.Fatalf("onverwacht: %+v", uit)
	}
	if leeg, err := ParseVertrouwdeInstanties(""); err != nil || len(leeg) != 0 {
		t.Fatalf("leeg: %v %v", leeg, err)
	}
	fout := map[string]string{
		"geen is-teken":       "pf",
		"hoofdletters":        "PF=" + sleutel + ":lezer",
		"dubbel":              "pf=" + sleutel + ":lezer;pf=" + sleutel + ":lezer",
		"geen plafond":        "pf=" + sleutel,
		"plafond beheerder":   "pf=" + sleutel + ":beheerder",
		"plafond bouwer":      "pf=" + sleutel + ":bouwer",
		"plafond onbekend":    "pf=" + sleutel + ":keizer",
		"korte sleutel":       "pf=abcd:lezer",
		"sleutel met opvul":   "pf=" + sleutel + "=:lezer",
		"één fout bederft al": "pf=" + sleutel + ":lezer;fundament=x:lezer",
	}
	for naam, waarde := range fout {
		if uit, err := ParseVertrouwdeInstanties(waarde); err == nil {
			t.Errorf("%s: verwacht een fout, kreeg %+v", naam, uit)
		}
	}
}

func TestCentraalSubject(t *testing.T) {
	if s := CentraalSubject("anna", "pf"); s != "anna@pf" {
		t.Fatal(s)
	}
	if naam, org, ok := SplitsCentraalSubject("anna.k@pf-lab"); !ok || naam != "anna.k" || org != "pf-lab" {
		t.Fatalf("%s %s %v", naam, org, ok)
	}
	for _, s := range []string{"anna", "anna@", "@pf", "anna@PF", "a@pf", "anna@pf@app", "*"} {
		if _, _, ok := SplitsCentraalSubject(s); ok {
			t.Errorf("%q: verwacht geen centraal subject", s)
		}
	}
}

func TestIsCentraalSubject(t *testing.T) {
	for _, s := range []string{"anna@pf", "anna.k@pf-lab"} {
		if !IsCentraalSubject(s) {
			t.Errorf("%q: verwacht een centraal subject", s)
		}
	}
	// Een e-mailadres als gebruikersnaam (domein met een punt) is een gewoon lokaal account.
	for _, s := range []string{"anna", "anna@voorbeeld.nl", "westbroek.mark", "*@pf", ""} {
		if IsCentraalSubject(s) {
			t.Errorf("%q: verwacht geen centraal subject", s)
		}
	}
}

func TestAftoppenRol(t *testing.T) {
	gevallen := [][3]string{
		{"beheerder", "modelleur", "modelleur"},
		{"lezer", "ontwerper", "lezer"},
		{"editor", "ontwerper", "ontwerper"},
		{"viewer", "ontwerper", "lezer"},
		{"keizer", "ontwerper", ""},
		{"lezer", "", ""},
	}
	for _, g := range gevallen {
		if uit := AftoppenRol(g[0], g[1]); uit != g[2] {
			t.Errorf("AftoppenRol(%s, %s) = %q, verwacht %q", g[0], g[1], uit, g[2])
		}
	}
}
