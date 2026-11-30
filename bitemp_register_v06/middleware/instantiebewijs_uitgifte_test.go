package middleware

import (
	"encoding/base64"
	"strings"
	"testing"
	"time"
)

func TestUitgifte_BewijsWordtDoorDeCentraleAanvaard(t *testing.T) {
	pub, priv := testSleutel(t)
	zaad := base64.RawURLEncoding.EncodeToString(priv.Seed())
	u, err := LeesUitgifte(" pf ", zaad, testCentrale+"/")
	if err != nil || u == nil {
		t.Fatalf("%v %v", u, err)
	}
	if u.PubliekeSleutel() != base64.RawURLEncoding.EncodeToString(pub) {
		t.Fatal("publieke sleutel wijkt af")
	}
	nu := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	bewijs, verloopt, err := u.Bewijs("anna", "beheerder", nu)
	if err != nil {
		t.Fatal(err)
	}
	if !verloopt.Equal(nu.Add(InstantiebewijsGeldig)) || InstantiebewijsGeldig > InstantiebewijsMaxGeldig {
		t.Fatalf("verloopt %v", verloopt)
	}
	wie, err := LeesInstantiebewijs(bewijs, testVertrouwd(pub, "modelleur"), testCentrale, nu.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if wie.Subject != "anna@pf" || wie.Rol != "modelleur" {
		t.Fatalf("onverwacht: %+v", wie)
	}
	// Een naam die op de centrale niet kan bestaan, krijgt geen bewijs.
	for _, naam := range []string{"anna@voorbeeld.nl", "ab", ""} {
		if _, _, err := u.Bewijs(naam, "lezer", nu); err == nil {
			t.Errorf("%q: verwacht een fout", naam)
		}
	}
}

func TestLeesUitgifte_Configuratie(t *testing.T) {
	_, priv := testSleutel(t)
	zaad := base64.RawURLEncoding.EncodeToString(priv.Seed())
	// Geen naam: geen instantie, ook als de rest gezet is (CENTRAAL_URL dient ook het leestoken).
	if u, err := LeesUitgifte("", zaad, testCentrale); u != nil || err != nil {
		t.Fatalf("zonder naam: %v %v", u, err)
	}
	fout := map[string][3]string{
		"naam met hoofdletter": {"PF", zaad, testCentrale},
		"geen centrale":        {"pf", zaad, " "},
		"geen sleutel":         {"pf", "", testCentrale},
		"sleutel te kort":      {"pf", "abcd", testCentrale},
		"volledige sleutel":    {"pf", base64.RawURLEncoding.EncodeToString(priv), testCentrale},
		"sleutel met opvul":    {"pf", base64.URLEncoding.EncodeToString(priv.Seed()), testCentrale},
	}
	for naam, f := range fout {
		u, err := LeesUitgifte(f[0], f[1], f[2])
		if err == nil || u != nil {
			t.Errorf("%s: verwacht een fout, kreeg %+v", naam, u)
			continue
		}
		// De fout mag de sleutel niet noemen.
		if f[1] != "" && strings.Contains(err.Error(), f[1]) {
			t.Errorf("%s: de fout noemt de sleutel", naam)
		}
	}
}

func TestBeschrijfUitgifte(t *testing.T) {
	pub, priv := testSleutel(t)
	zaad := base64.RawURLEncoding.EncodeToString(priv.Seed())
	t.Setenv(InstantieNaamEnv, "")
	t.Setenv(InstantieSleutelEnv, zaad)
	t.Setenv(CentraleURLEnv, testCentrale)
	if regel := BeschrijfUitgifte(); regel != "" {
		t.Fatalf("zonder naam: %q", regel)
	}
	t.Setenv(InstantieNaamEnv, "pf")
	regel := BeschrijfUitgifte()
	if !strings.Contains(regel, "instantie pf") || !strings.Contains(regel, base64.RawURLEncoding.EncodeToString(pub)) || strings.Contains(regel, zaad) {
		t.Fatalf("onverwacht: %q", regel)
	}
	t.Setenv(InstantieSleutelEnv, "")
	if regel := BeschrijfUitgifte(); !strings.HasPrefix(regel, "FOUT:") {
		t.Fatalf("zonder sleutel: %q", regel)
	}
}
