//go:build integration

package main

// regressie_afvoer_cascade_test.go — B37 (common-ground 29-11-2026): de afvoer van een entiteit
// cascadeert door de hele compositie. Voorheen voerde de engine de entiteit en haar directe
// kinderen af (_Aanvang, GE- en relatiehubs), maar niet de _Data/_Aanvang/_Einde onder die hubs.
// Lezen via de hub klopte, maar wie de kindtabellen rechtstreeks las of tijdreisde zag nog
// actieve rijen.
//
// De test seedt np-loc, telt de actieve rijen onder de hubs van natuurlijk persoon 3 (moet > 0
// zijn, anders bewijst hij niets), voert de persoon af en eist dat er onder geen enkele hub van
// die persoon nog een actieve rij staat, en dat elke afgevoerde kindrij een eigen
// afvoer-wijziging in de afvoerregistratie heeft.
//
// Draait alleen met REGRESSIE_DATABASE_URL (een eigen database; de test leegt hem).

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/uptrace/bun"
)

func TestAfvoerEntiteitCascadeertDoorHubs(t *testing.T) {
	if strings.TrimSpace(os.Getenv("REGRESSIE_DATABASE_URL")) == "" {
		t.Skip("REGRESSIE_DATABASE_URL niet gezet; test overgeslagen")
	}
	o := nieuweRegressieOmgeving(t)
	o.seedViaReplay()
	ctx := context.Background()

	const persoonID = 3
	meta, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon")
	if !ok {
		t.Skip("np-loc-model niet aanwezig")
	}

	// actief telt per kindtabel van een hub de rijen van deze persoon die nog actief zijn.
	type kind struct{ hub, typ, tabel, kolom string }
	var kinderen []kind
	for _, rel := range meta.OnderliggendeGegevenselementen {
		hubMeta, ok := model.MetaRegistry.GetTypeMeta(rel.Doeltype)
		if !ok || hubMeta.GESubtype != model.GESubtypeHub {
			continue
		}
		for _, k := range hubMeta.OnderliggendeGegevenselementen {
			km, ok := model.MetaRegistry.GetTypeMeta(k.Doeltype)
			if !ok || km.EntiteitIDKolom == "" {
				continue
			}
			kinderen = append(kinderen, kind{hubMeta.Typenaam, km.Typenaam, km.Tabelnaam, km.EntiteitIDKolom})
		}
	}
	if len(kinderen) == 0 {
		t.Fatal("NatuurlijkPersoon heeft geen hubs met kinderen; de test bewijst niets")
	}
	actief := func() (int, []string) {
		totaal := 0
		var details []string
		for _, k := range kinderen {
			var n int
			q := fmt.Sprintf(`SELECT count(*) FROM %q WHERE %q = ? AND opvoer IS NOT NULL AND afvoer IS NULL`, k.tabel, k.kolom)
			if err := o.db.NewRaw(q, persoonID).Scan(ctx, &n); err != nil {
				t.Fatalf("%s tellen: %v", k.tabel, err)
			}
			if n > 0 {
				details = append(details, fmt.Sprintf("%s (onder %s): %d", k.tabel, k.hub, n))
			}
			totaal += n
		}
		return totaal, details
	}

	voor, _ := actief()
	if voor == 0 {
		t.Fatal("persoon 3 heeft vóór de afvoer geen actieve hub-kinderen; de test bewijst niets")
	}

	status, antwoord, raw := o.do("POST", "/registratie/", []byte(fmt.Sprintf(
		`{"registratie": {"registratietype": "registratie"}, "wijzigingen": [{"afvoer": {"natuurlijkpersoon": {"id": %d}}}]}`, persoonID)))
	if status != 201 {
		t.Fatalf("afvoer: status %d: %s", status, kort(raw))
	}
	regID, _ := antwoord["registratie_id"].(float64)

	if na, details := actief(); na != 0 {
		t.Fatalf("na de afvoer van de persoon nog %d actieve hub-kinderen: %s", na, strings.Join(details, "; "))
	}

	// De algemene invarianten (package invarianten) gelden na de afvoer ook.
	o.controleerInvarianten(t, "de afvoer van de persoon")

	// Elke afgevoerde kindrij heeft een eigen afvoer-wijziging in deze registratie.
	var kindWijzigingen int
	namen := make([]string, 0, len(kinderen))
	for _, k := range kinderen {
		namen = append(namen, k.typ)
	}
	if err := o.db.NewRaw(`SELECT count(*) FROM wijziging WHERE registratie_id = ? AND wijzigingstype = 'afvoer' AND representatienaam IN (?)`,
		int64(regID), bun.In(namen)).Scan(ctx, &kindWijzigingen); err != nil {
		t.Fatalf("wijzigingen tellen: %v", err)
	}
	if kindWijzigingen != voor {
		t.Fatalf("verwacht %d afvoer-wijzigingen op hub-kinderen, kreeg %d", voor, kindWijzigingen)
	}
}
