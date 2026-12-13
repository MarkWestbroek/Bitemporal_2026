package toegang

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

var peil = time.Date(2026, 10, 12, 0, 0, 0, 0, time.UTC)

// metDoel: het subschema voor een aanvraag met het doel van de testbeleiden ("Doel:
// dienstverlening" in de kop is een binding op elke toestemming, besluit Mark 20-11).
func metDoel(b *Bundel, s Subject, handeling string, moment time.Time) *Subschema {
	return b.SubschemaVoor(Verzoek{Subject: s, Handeling: handeling, Peilmoment: moment, Aanvraag: map[string]any{"doel": "dienstverlening"}})
}

// Het doel van de aanvraag staat in het profiel: met en zonder doel definitief, niet
// voorwaardelijk — anders zou een Doel: in de kop elk pad per record laten beslissen.
func TestSubschemaPerDoel(t *testing.T) {
	b := laadTestBundel(t, "openbaar")
	pad := "NatuurlijkPersoon.namen.achternaam"
	anoniem := Subject{Anoniem: true}
	met := metDoel(b, anoniem, "bekijken", peil)
	if got := met.Beslis(pad); got.Uitkomst != Toegestaan || got.Regel != "namen-openbaar" {
		t.Errorf("met doel: %+v", got)
	}
	if metDoel(b, anoniem, "bekijken", peil) != met {
		t.Error("zelfde doel hoort hetzelfde subschema te geven")
	}
	if b.SubschemaVoor(Verzoek{Subject: anoniem, Handeling: "bekijken", Peilmoment: peil, Aanvraag: map[string]any{"doel": " DienstVerlening"}}) != met {
		t.Error("het doel hoort genormaliseerd in het profiel te staan")
	}
	zonder := b.SubschemaVoor(Verzoek{Subject: anoniem, Handeling: "bekijken", Peilmoment: peil})
	if got := zonder.Beslis(pad); got.Uitkomst != Geweigerd {
		t.Errorf("zonder doel: %+v (verwacht definitief geweigerd)", got)
	}
	ander := b.SubschemaVoor(Verzoek{Subject: anoniem, Handeling: "bekijken", Peilmoment: peil, Aanvraag: map[string]any{"doel": "handhaving"}})
	if got := ander.Beslis(pad); got.Uitkomst != Geweigerd {
		t.Errorf("ander doel: %+v (verwacht definitief geweigerd)", got)
	}
	// Zonder het doel in het profiel (Subschema) blijft een voorwaarde over het doel verzoekcontext.
	if got := b.Subschema(anoniem, "bekijken", peil).Beslis(pad); got.Uitkomst != Voorwaardelijk {
		t.Errorf("Subschema zonder doel in het profiel: %+v (verwacht voorwaardelijk)", got)
	}
}

func TestSubschemaDefinitiefEnGedeeld(t *testing.T) {
	b := laadTestBundel(t, "openbaar")
	if b.Hash == "" || len(b.Hash) != 16 {
		t.Errorf("hash %q", b.Hash)
	}
	anoniem := metDoel(b, Subject{Anoniem: true}, "bekijken", peil)
	toe, gew, vw := anoniem.Verdeel([]string{
		"NatuurlijkPersoon.namen.achternaam", "NatuurlijkPersoon.geslacht.geslacht", "NatuurlijkPersoon.namen.roepnaam",
	})
	if !reflect.DeepEqual(toe, []string{"NatuurlijkPersoon.namen.achternaam", "NatuurlijkPersoon.namen.roepnaam"}) ||
		!reflect.DeepEqual(gew, []string{"NatuurlijkPersoon.geslacht.geslacht"}) || vw != nil {
		t.Errorf("anoniem: toe %v gew %v vw %v", toe, gew, vw)
	}
	if pb := anoniem.Beslis("NatuurlijkPersoon.namen.achternaam"); pb.Regel != "namen-openbaar" {
		t.Errorf("regel %q", pb.Regel)
	}
	// Tweede keer: hetzelfde subschema (pointer), ook met een kenmerk dat het beleid niet noemt.
	if metDoel(b, Subject{Anoniem: true}, "bekijken", peil) != anoniem {
		t.Error("anoniem subschema niet hergebruikt")
	}
	m1 := metDoel(b, Subject{Kenmerken: map[string][]string{"rol": {"Medewerker"}, "gebruikersnaam": {"jan"}}}, "bekijken", peil)
	m2 := metDoel(b, Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "gebruikersnaam": {"piet"}}}, "bekijken", peil)
	if m1 != m2 {
		t.Errorf("gebruikersnaam staat niet in het beleid en hoort het profiel niet te splitsen:\n  %s\n  %s", m1.Profiel(), m2.Profiel())
	}
	if m1 == anoniem {
		t.Error("medewerker en anoniem delen een subschema")
	}
	// Een andere dag of handeling is een ander profiel.
	if metDoel(b, Subject{Anoniem: true}, "bekijken", peil.AddDate(0, 0, 1)) == anoniem ||
		metDoel(b, Subject{Anoniem: true}, "opvoeren", peil) == anoniem {
		t.Error("datum/handeling horen in de sleutel")
	}
	if got := m1.Beslis("NatuurlijkPersoon.persoonsidentificaties.bsn"); got.Uitkomst != Geweigerd || got.Regel != "bsn-niet-voor-medewerkers" {
		t.Errorf("medewerker bsn: %+v", got)
	}
}

func TestSubschemaVoorwaardelijk(t *testing.T) {
	b := laadTestBundel(t, "np-loc-demo")
	west := Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "afdeling": {"West"}}}
	ss := metDoel(b, west, "bekijken", peil)
	pb := ss.Beslis("NatuurlijkPersoon.namen.achternaam")
	if pb.Uitkomst != Voorwaardelijk || !reflect.DeepEqual(pb.AfhankelijkVan, []string{"inzage-eigen-stadsdeel"}) {
		t.Errorf("West zonder record: %+v", pb)
	}
	// Met context beslist BeslisMet alsnog per record.
	in := Verzoek{Subject: west, Handeling: "bekijken", Peilmoment: peil, Aanvraag: map[string]any{"doel": "dienstverlening"},
		Betrokkene: func(pad string) (any, bool) {
			return "Stadsdeel West", pad == "NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk"
		}}
	if got := ss.BeslisMet(in, "NatuurlijkPersoon.namen.achternaam"); !got.Toegestaan || got.Regel != "inzage-eigen-stadsdeel" {
		t.Errorf("West met record in West: %+v", got)
	}
	elders := in
	elders.Betrokkene = func(string) (any, bool) { return "Stadsdeel Oost", true }
	if got := ss.BeslisMet(elders, "NatuurlijkPersoon.namen.achternaam"); got.Toegestaan {
		t.Errorf("West met record elders: %+v", got)
	}

	// De avonddienst-regel kijkt naar een kenmerk van de aanvrager (geen context): definitief.
	avond := Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "dienst": {"avond"}}}
	if got := metDoel(b, avond, "bekijken", peil).Beslis("NatuurlijkPersoon.persoonsidentificaties.bsn"); got.Uitkomst != Toegestaan || got.Regel != "avonddienst-gemeentebreed" {
		t.Errorf("avonddienst: %+v", got)
	}
	dag := Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "dienst": {"dag"}}}
	if got := metDoel(b, dag, "bekijken", peil).Beslis("NatuurlijkPersoon.persoonsidentificaties.bsn"); got.Uitkomst != Geweigerd {
		t.Errorf("dagdienst: %+v", got)
	}
	// Telefoon: verbod op geslacht is definitief; aanspreektitel hangt van de betrokkene af.
	tel := metDoel(b, Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "kanaal": {"telefoon"}}}, "bekijken", peil)
	if got := tel.Beslis("NatuurlijkPersoon.geslacht.geslacht"); got.Uitkomst != Geweigerd || got.Regel != "geen-geslacht-aan-de-telefoon" {
		t.Errorf("telefoon geslacht: %+v", got)
	}
	if got := tel.Beslis("NatuurlijkPersoon.aanspraak.aanspreektitel"); got.Uitkomst != Voorwaardelijk {
		t.Errorf("telefoon aanspreektitel: %+v", got)
	}
	// Vóór de geldigheid: definitief geweigerd, geen voorwaarden.
	if got := metDoel(b, west, "bekijken", time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)).Beslis("NatuurlijkPersoon.namen.achternaam"); got.Uitkomst != Geweigerd {
		t.Errorf("vóór geldigheid: %+v", got)
	}
}

// Invariant over alle vectoren: wat het subschema definitief noemt, is wat Beslis met de
// volledige context ook zegt; wat het voorwaardelijk noemt, komt via BeslisMet op hetzelfde uit.
func TestSubschemaConformBeslis(t *testing.T) {
	data, err := os.ReadFile(filepath.Join(testMap, "vectoren.json"))
	if err != nil {
		t.Fatal(err)
	}
	var bestand struct {
		Vectoren []vector `json:"vectoren"`
	}
	if err := json.Unmarshal(data, &bestand); err != nil {
		t.Fatal(err)
	}
	bundels := map[string]*Bundel{}
	for _, vec := range bestand.Vectoren {
		b := bundels[vec.Bundel]
		if b == nil {
			b = laadTestBundel(t, vec.Bundel)
			bundels[vec.Bundel] = b
		}
		v := vec.verzoek(t)
		vol := b.Beslis(v, vec.Pad)
		ss := b.Subschema(v.Subject, v.Handeling, v.Peilmoment)
		pb := ss.Beslis(vec.Pad)
		if pb.Uitkomst != Voorwaardelijk && (pb.Uitkomst == Toegestaan) != vol.Toegestaan {
			t.Errorf("%s: subschema %s, Beslis toegestaan=%v", vec.Naam, pb.Uitkomst, vol.Toegestaan)
		}
		if met := ss.BeslisMet(v, vec.Pad); met.Toegestaan != vol.Toegestaan || met.Regel != vol.Regel {
			t.Errorf("%s: BeslisMet %+v, Beslis %+v", vec.Naam, met, vol)
		}
	}
}

// Kosten van een gecachte beslissing (plan §3 B: één map-lookup per pad).
func BenchmarkSubschemaBeslis(b *testing.B) {
	bundel := laadTestBundel(b, "np-loc-demo")
	s := Subject{Kenmerken: map[string][]string{"rol": {"medewerker"}, "kanaal": {"telefoon"}, "dienst": {"avond"}}}
	paden := make([]string, 40)
	for i := range paden {
		paden[i] = fmt.Sprintf("NatuurlijkPersoon.ge%d.veld%d", i%5, i)
	}
	ss := bundel.Subschema(s, "bekijken", peil)
	for _, p := range paden {
		ss.Beslis(p)
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		ss.Beslis(paden[i%len(paden)])
	}
}

// Idem inclusief het opzoeken van het subschema voor een subject (per verzoek één keer).
func BenchmarkSubschemaOpzoeken(b *testing.B) {
	bundel := laadTestBundel(b, "np-loc-demo")
	s := Subject{Kenmerken: map[string][]string{"rol": {"viewer", "medewerker"}, "gebruikersnaam": {"jan"}, "dienst": {"avond"}}}
	bundel.Subschema(s, "bekijken", peil)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		bundel.Subschema(s, "bekijken", peil)
	}
}
