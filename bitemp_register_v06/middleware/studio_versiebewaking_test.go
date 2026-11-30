package middleware

import (
	"strings"
	"testing"
)

func TestStudioTeOud(t *testing.T) {
	gevallen := []struct {
		studio, minimum string
		teOud           bool
	}{
		{"0.49.0", "", false}, // geen bewaking
		{"", "", false},
		{"0.50.0", "0.50.0", false},
		{"0.50.1", "0.50.0", false},
		{"1.0.0", "0.50.0", false},
		{"0.100.0", "0.50.0", false}, // getallen, geen tekst
		{"v0.50.0", "0.50.0", false},
		{"0.50.0-rc1", "0.50.0", false},
		{"0.49.9", "0.50.0", true},
		{"0.9.0", "0.50.0", true},
		{"", "0.50.0", true}, // een Studio van vóór de bewaking stuurt niets mee
		{"dev", "0.50.0", true},
		{"0.50", "0.50.0", true},
		{"0.50.0.1", "0.50.0", true},
		{"-1.0.0", "0.50.0", true},
		{"0.50.0", "vijftig", true}, // het minimum zelf is geen versie: alles te oud
		{"99.0.0", "vijftig", true},
	}
	for _, g := range gevallen {
		if uit := StudioTeOud(g.studio, g.minimum); uit != g.teOud {
			t.Errorf("StudioTeOud(%q, %q) = %v, verwacht %v", g.studio, g.minimum, uit, g.teOud)
		}
	}
}

func TestBegrensOpStudioVersie(t *testing.T) {
	// Een gebruiker van een andere instantie met een te oude Studio telt als lezer.
	anna := &JWTClaims{Gebruikersnaam: "anna@pf", Rol: "ontwerper", ViaInstantie: "pf"}
	if min := begrensOpStudioVersie(anna, "0.49.0", "0.50.0"); min != "0.50.0" || anna.Rol != "lezer" || anna.StudioTeOud != "0.50.0" {
		t.Fatalf("te oud: %q %+v", min, anna)
	}
	// Nieuw genoeg: niets verandert.
	bob := &JWTClaims{Gebruikersnaam: "bob@pf", Rol: "modelleur", ViaInstantie: "pf"}
	if min := begrensOpStudioVersie(bob, "0.50.0", "0.50.0"); min != "" || bob.Rol != "modelleur" || bob.StudioTeOud != "" {
		t.Fatalf("nieuw genoeg: %q %+v", min, bob)
	}
	// Een eigen account van de centrale valt er niet onder, ook zonder versie.
	mark := &JWTClaims{Gebruikersnaam: "mark", Rol: "beheerder"}
	if min := begrensOpStudioVersie(mark, "", "0.50.0"); min != "" || mark.Rol != "beheerder" {
		t.Fatalf("lokaal: %q %+v", min, mark)
	}
	// Een lezer blijft lezer; zonder minimum gebeurt er niets; nil mag.
	lezer := &JWTClaims{Gebruikersnaam: "eva@pf", Rol: "lezer", ViaInstantie: "pf"}
	if begrensOpStudioVersie(lezer, "", "0.50.0"); lezer.Rol != "lezer" {
		t.Fatalf("lezer: %+v", lezer)
	}
	if min := begrensOpStudioVersie(anna, "", ""); min != "" {
		t.Fatalf("zonder minimum: %q", min)
	}
	if min := begrensOpStudioVersie(nil, "", "0.50.0"); min != "" {
		t.Fatalf("nil: %q", min)
	}
}

func TestBeschrijfVersiebewaking(t *testing.T) {
	t.Setenv(MinStudioEnv, "")
	if r := BeschrijfVersiebewaking(); r != "" {
		t.Fatalf("leeg: %q", r)
	}
	t.Setenv(MinStudioEnv, " 0.50.0 ")
	if r := BeschrijfVersiebewaking(); !strings.Contains(r, "ouder dan 0.50.0") {
		t.Fatalf("gezet: %q", r)
	}
	t.Setenv(MinStudioEnv, "vijftig")
	if r := BeschrijfVersiebewaking(); !strings.HasPrefix(r, "FOUT:") {
		t.Fatalf("ongeldig: %q", r)
	}
}
