//go:build integration

package main

// regressie_meldingstatus_test.go — de status "klaar" (klaar om op te pakken, HELP-5) van een
// melding, tegen een echte database: GET /api/meldingen noemt de statussen die de server kent,
// PUT /api/meldingen/:id/behandeling aanvaardt elk daarvan (dus ook de registratie-engine, die
// tegen dezelfde enum toetst) en weigert een onbekende.
//
// Draait alleen met REGRESSIE_DATABASE_URL (een eigen database; de test leegt hem).

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
)

func TestMeldingStatusKlaar(t *testing.T) {
	if strings.TrimSpace(os.Getenv("REGRESSIE_DATABASE_URL")) == "" {
		t.Skip("REGRESSIE_DATABASE_URL niet gezet; test overgeslagen")
	}
	o := nieuweRegressieOmgeving(t)

	status, antwoord, raw := o.do("POST", "/api/meldingen", []byte(`{"soort": "wens", "titel": "Status klaar om op te pakken"}`))
	if status != 201 && status != 200 {
		t.Fatalf("melden: %d %s", status, kort(raw))
	}
	id := int(antwoord["id"].(float64))

	// De lijst noemt de statussen, met klaar tussen nieuw en in_behandeling.
	_, _, raw = o.do("GET", "/api/meldingen", nil)
	var lijst struct {
		Statussen []string `json:"statussen"`
	}
	if err := json.Unmarshal(raw, &lijst); err != nil {
		t.Fatalf("lijst: %v: %s", err, kort(raw))
	}
	if got := strings.Join(lijst.Statussen, ","); got != "nieuw,klaar,in_behandeling,opgelost,afgewezen,dubbel" {
		t.Fatalf("statussen: %s", got)
	}

	// Elke status uit de lijst wordt aanvaard en is daarna de status van de melding.
	pad := fmt.Sprintf("/api/meldingen/%d", id)
	for _, s := range lijst.Statussen {
		if status, _, raw := o.do("PUT", pad+"/behandeling", []byte(`{"status": "`+s+`"}`)); status != 204 {
			t.Fatalf("status %s zetten: %d %s", s, status, kort(raw))
		}
		if _, m, raw := o.do("GET", pad, nil); m["status"] != s {
			t.Fatalf("na status %s zetten is de status %v: %s", s, m["status"], kort(raw))
		}
	}

	// Een onbekende status: 400, en de status blijft.
	if status, _, raw := o.do("PUT", pad+"/behandeling", []byte(`{"status": "onzin"}`)); status != 400 {
		t.Fatalf("onbekende status: verwacht 400, kreeg %d %s", status, kort(raw))
	}
	if _, m, _ := o.do("GET", pad, nil); m["status"] != "dubbel" {
		t.Fatalf("na een geweigerde status is de status %v", m["status"])
	}
	o.controleerInvarianten(t, "de statuswissels van de melding")
}
