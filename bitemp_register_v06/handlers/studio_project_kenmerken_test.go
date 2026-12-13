package handlers

import (
	"reflect"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

func TestProjectLijsten(t *testing.T) {
	projecten := []model.StudioProject{{ID: "p1", Eigenaar: "jan"}, {ID: "p2", Eigenaar: "anna"}, {ID: "p3", Eigenaar: "anna"}, {ID: "p4", Eigenaar: "anna"}}
	acl := map[string]map[string]ProjectRecht{
		"p2": {"jan": RechtSchrijven},
		"p3": {"*": RechtLezen},
	}
	k := projectLijsten(projecten, true, "modelleur", "jan", acl)
	if want := []string{"p1", "p2", "p3"}; !reflect.DeepEqual(k["leesprojecten"], want) {
		t.Errorf("leesprojecten = %v, want %v", k["leesprojecten"], want)
	}
	if want := []string{"p1", "p2"}; !reflect.DeepEqual(k["schrijfprojecten"], want) {
		t.Errorf("schrijfprojecten = %v, want %v", k["schrijfprojecten"], want)
	}
	if want := []string{"p1"}; !reflect.DeepEqual(k["beheerprojecten"], want) {
		t.Errorf("beheerprojecten = %v, want %v", k["beheerprojecten"], want)
	}
	// Onder de rol modelleur hooguit lezen, ook op een eigen project? Nee: eigenaar beheert, maar
	// de rol begrenst tot lezen (besluitProjectRecht).
	k = projectLijsten(projecten, true, "viewer", "jan", acl)
	if len(k["schrijfprojecten"]) != 0 || len(k["leesprojecten"]) != 3 {
		t.Errorf("viewer: %v", k)
	}
	// Beheerder: alles.
	k = projectLijsten(projecten, true, "admin", "beheer", nil)
	if len(k["beheerprojecten"]) != 4 {
		t.Errorf("admin: %v", k)
	}
}
