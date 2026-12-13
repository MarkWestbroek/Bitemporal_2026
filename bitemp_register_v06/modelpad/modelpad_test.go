package modelpad

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

func TestOntleed(t *testing.T) {
	gevallen := []struct {
		pad      string
		entiteit string
		tussen   []string
		laatste  string
	}{
		{"NatuurlijkPersoon", "NatuurlijkPersoon", nil, ""},
		{"NatuurlijkPersoon.namen", "NatuurlijkPersoon", []string{}, "namen"},
		{"NatuurlijkPersoon.namen.achternaam", "NatuurlijkPersoon", []string{"namen"}, "achternaam"},
		{"NatuurlijkPersoon.woonlocatie.adressen.straatnaam", "NatuurlijkPersoon", []string{"woonlocatie", "adressen"}, "straatnaam"},
		{"", "", nil, ""},
	}
	for _, g := range gevallen {
		e, tussen, l := Ontleed(g.pad)
		if e != g.entiteit || l != g.laatste || strings.Join(tussen, ".") != strings.Join(g.tussen, ".") {
			t.Errorf("Ontleed(%q) = %q %v %q", g.pad, e, tussen, l)
		}
	}
}

func TestTechnisch(t *testing.T) {
	for _, k := range []string{"id", "rel_id", "versie", "opvoer", "afvoer", "natuurlijkpersoon_id", "Gemeente_ID"} {
		if !IsTechnisch(k) {
			t.Errorf("%s hoort technisch te zijn", k)
		}
	}
	for _, k := range []string{"achternaam", "data", "aanvang", "identiteit", "bsn"} {
		if IsTechnisch(k) {
			t.Errorf("%s hoort geen technisch veld te zijn", k)
		}
	}
}

// De Studio-veldenlijst (modelTree.js + veldenlijst.js, relatieDiepte 2) is vastgelegd in
// testdata/toegang/np-loc-velden.json. De Go-index moet precies dezelfde veldpaden geven.
func TestConformStudioVeldenlijst(t *testing.T) {
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon"); !ok {
		t.Skip("np-loc staat niet in deze MetaRegistry")
	}
	data, err := os.ReadFile(filepath.Join("..", "testdata", "toegang", "np-loc-velden.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fixture []struct {
		Veldpad string `json:"veldpad"`
		Type    string `json:"type"`
		Format  string `json:"format"`
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	ix := Bouw(Opties{Domein: "np-loc", RelatieDiepte: 2, MetAfgeleid: true})

	verwacht := map[string]bool{}
	for _, f := range fixture {
		if strings.HasPrefix(f.Veldpad, "NatuurlijkPersoon.") {
			verwacht[f.Veldpad] = true
		}
	}
	gevonden := map[string]bool{}
	for _, v := range ix.Velden() {
		if v.Entiteit == "NatuurlijkPersoon" {
			gevonden[v.Pad] = true
		}
	}
	var teveel, temin, bekend []string
	for p := range gevonden {
		if verwacht[p] {
			continue
		}
		// Bekend verschil: de materiële tijd van een GE/relatie (hub-niveau _Aanvang/_Einde)
		// kent de Studio-veldenlijst nog niet; de API toont haar wel. Zie docs/MODELPADEN.md.
		if materieleTijdVanHub(p) {
			bekend = append(bekend, p)
			continue
		}
		teveel = append(teveel, p)
	}
	sort.Strings(bekend)
	if len(bekend) > 0 {
		t.Logf("materiële tijd van hubs, alleen in de Go-index (bekend verschil): %s", strings.Join(bekend, ", "))
	}
	for p := range verwacht {
		if !gevonden[p] {
			temin = append(temin, p)
		}
	}
	sort.Strings(teveel)
	sort.Strings(temin)
	if len(teveel) > 0 {
		t.Errorf("Go-index kent paden die de Studio niet kent:\n  %s", strings.Join(teveel, "\n  "))
	}
	if len(temin) > 0 {
		t.Errorf("Studio kent paden die de Go-index niet kent:\n  %s", strings.Join(temin, "\n  "))
	}
	// Casing en type van een paar bekende velden.
	for _, g := range []struct{ pad, typ, format string }{
		{"NatuurlijkPersoon.namen.achternaam", "string", ""},
		{"NatuurlijkPersoon.persoonsidentificaties.ingezetene", "boolean", ""},
		{"NatuurlijkPersoon.aanvang.datum", "string", "date"},
	} {
		v, ok := ix.Zoek(strings.ToUpper(g.pad))
		if !ok {
			t.Errorf("%s niet gevonden (hoofdletterongevoelig)", g.pad)
			continue
		}
		if v.Pad != g.pad || v.Type != g.typ || v.Format != g.format {
			t.Errorf("%s: pad %q type %q format %q", g.pad, v.Pad, v.Type, v.Format)
		}
	}
}

func TestPrefixEnVanType(t *testing.T) {
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon_Naam"); !ok {
		t.Skip("np-loc staat niet in deze MetaRegistry")
	}
	for typenaam, want := range map[string]string{
		"NatuurlijkPersoon":           "NatuurlijkPersoon",
		"NatuurlijkPersoon_Naam":      "NatuurlijkPersoon.namen",
		"NatuurlijkPersoon_Naam_Data": "NatuurlijkPersoon.namen",
		"Woonlocatie":                 "NatuurlijkPersoon.woonlocatie",
	} {
		if got := PrefixVanType(typenaam); got != want {
			t.Errorf("PrefixVanType(%s) = %q, verwacht %q", typenaam, got, want)
		}
	}
	gevallen := []struct {
		typenaam, naam, pad string
		rol                 Rol
	}{
		{"NatuurlijkPersoon_Naam", "achternaam", "NatuurlijkPersoon.namen.achternaam", RolVeld}, // _Data-veld via de hub
		{"NatuurlijkPersoon_Naam_Data", "Achternaam", "NatuurlijkPersoon.namen.achternaam", RolVeld},
		{"NatuurlijkPersoon_Naam", "data", "NatuurlijkPersoon.namen", RolGroep},
		{"NatuurlijkPersoon", "namen", "NatuurlijkPersoon.namen", RolGroep},
		{"NatuurlijkPersoon", "weergavenaam", "NatuurlijkPersoon.weergavenaam", RolVeld},
		{"NatuurlijkPersoon", "id", "", RolTechnisch},
		{"NatuurlijkPersoon_Naam", "rel_id", "", RolTechnisch},
		{"NatuurlijkPersoon", "bestaatniet", "", RolOnbekend},
	}
	for _, g := range gevallen {
		pad, rol := VanType(g.typenaam, g.naam)
		if pad != g.pad || rol != g.rol {
			t.Errorf("VanType(%s, %s) = %q %q, verwacht %q %q", g.typenaam, g.naam, pad, rol, g.pad, g.rol)
		}
	}
}

func TestVanCEL(t *testing.T) {
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon"); !ok {
		t.Skip("np-loc staat niet in deze MetaRegistry")
	}
	gevallen := []struct{ typenaam, cel, pad string }{
		{"NatuurlijkPersoon", "Naam.roepnaam", "NatuurlijkPersoon.namen.roepnaam"},      // klassenaam
		{"NatuurlijkPersoon", "Namen.achternaam", "NatuurlijkPersoon.namen.achternaam"}, // rolnaam
		{"NatuurlijkPersoon", "namen.achternaam", "NatuurlijkPersoon.namen.achternaam"}, // json-rolnaam
		{"NatuurlijkPersoon", "Naam", "NatuurlijkPersoon.namen"},                        // groep
		{"NatuurlijkPersoon_Naam", "achternaam", "NatuurlijkPersoon.namen.achternaam"},  // binnen de hub
	}
	for _, g := range gevallen {
		pad, ok := VanCEL(g.typenaam, g.cel)
		if !ok || pad != g.pad {
			t.Errorf("VanCEL(%s, %s) = %q %v, verwacht %q", g.typenaam, g.cel, pad, ok, g.pad)
		}
	}
	if _, ok := VanCEL("NatuurlijkPersoon", "Naam.bestaatniet"); ok {
		t.Error("onbekend veld hoort niet op te lossen")
	}
}

// materieleTijdVanHub: pad eindigt op aanvang.datum / einde.datum onder minstens één rol
// (Entiteit.rol.aanvang.datum); het entiteitsniveau (Entiteit.aanvang.datum) kent de Studio wel.
func materieleTijdVanHub(pad string) bool {
	seg := strings.Split(pad, ".")
	if len(seg) < 4 || seg[len(seg)-1] != "datum" {
		return false
	}
	t := seg[len(seg)-2]
	return t == "aanvang" || t == "einde"
}
