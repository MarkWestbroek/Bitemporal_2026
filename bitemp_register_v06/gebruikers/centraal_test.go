package gebruikers

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
)

func TestBewijsWeigering(t *testing.T) {
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	uitgifte, err := middleware.LeesUitgifte("pf", base64.RawURLEncoding.EncodeToString(priv.Seed()), "https://centrale.voorbeeld.test")
	if err != nil || uitgifte == nil {
		t.Fatal(err)
	}
	anna := &middleware.JWTClaims{Gebruikersnaam: "anna", Rol: "modelleur"}
	gevallen := []struct {
		naam     string
		claims   *middleware.JWTClaims
		uitgifte *middleware.Uitgifte
		fout     error
		status   int
		code     string
	}{
		{"ingelogd, gekoppeld", anna, uitgifte, nil, 0, ""},
		{"anoniem", nil, uitgifte, nil, http.StatusUnauthorized, "niet_ingelogd"},
		{"van een andere instantie", &middleware.JWTClaims{Gebruikersnaam: "bob@fundament", ViaInstantie: "fundament"}, uitgifte, nil, http.StatusForbidden, "alleen_eigen_gebruikers"},
		{"met een persoonlijk token", &middleware.JWTClaims{Gebruikersnaam: "anna", ViaToken: true}, uitgifte, nil, http.StatusForbidden, "alleen_ingelogd"},
		{"geen centrale", anna, nil, nil, http.StatusNotFound, "geen_centrale"},
		{"verkeerd ingericht", anna, nil, errors.New("sleutel ontbreekt"), http.StatusServiceUnavailable, "centrale_verkeerd_ingericht"},
		// Wie het vraagt gaat voor: een anonieme leert niet of er een centrale is.
		{"anoniem zonder centrale", nil, nil, nil, http.StatusUnauthorized, "niet_ingelogd"},
	}
	for _, g := range gevallen {
		status, code, melding := bewijsWeigering(g.claims, g.uitgifte, g.fout)
		if status != g.status || code != g.code {
			t.Errorf("%s: %d %q, verwacht %d %q", g.naam, status, code, g.status, g.code)
		}
		if (status == 0) != (melding == "") {
			t.Errorf("%s: melding %q past niet bij status %d", g.naam, melding, status)
		}
	}
}
