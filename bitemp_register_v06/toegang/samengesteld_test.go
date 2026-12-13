package toegang

import (
	"testing"
	"time"
)

func laadTest(t *testing.T, tekst string) *Bundel {
	t.Helper()
	b, err := LaadBundel([]byte(tekst))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// TestCombineer: het ingebouwde deel (expliciete reikwijdte) gaat vóór een beleid voor het hele
// register; een type buiten elk deel valt buiten de reikwijdte.
func TestCombineer(t *testing.T) {
	sim := laadTest(t, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"sim"},"standaard":"weigeren",
	  "reikwijdte":["Run"],
	  "regels":[{"id":"zien","effect":"toestaan","handeling":"bekijken","gegevens":[{"pad":"Run"}],
	    "voorwaarden":{"links":{"anker":"","pad":"Run.kenmerk.project"},"op":"isAnyOf","lijst":[{"anker":"aanvrager","pad":"leesprojecten"}]}}]}`)
	alles := laadTest(t, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"server"},"standaard":"toestaan",
	  "reikwijdte":["*"],"regels":[{"id":"geen-run","effect":"verbieden","handeling":"bekijken","gegevens":[{"pad":"Persoon.bsn"}]}]}`)
	smal := laadTest(t, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"smal"},"standaard":"weigeren",
	  "reikwijdte":["Persoon"],"regels":[]}`)

	jan := Subject{Kenmerken: map[string][]string{"leesprojecten": {"p1"}}}
	v := Verzoek{Subject: jan, Handeling: "bekijken", Peilmoment: time.Now()}

	b := Combineer(sim, alles)
	if b == nil || len(b.Delen()) != 2 {
		t.Fatalf("Combineer: %+v", b)
	}
	// Run valt onder sim: residu op het project, geen Waar van het server-beleid.
	if f := b.Residu(v, "Run"); f.Soort == FormuleWaar {
		t.Errorf("Run hoort onder het simulatiebeleid te vallen, residu = %v", f)
	}
	// Persoon.bsn valt onder het server-beleid (verbod), Persoon.naam is toegestaan.
	if b.Beslis(v, "Persoon.bsn").Toegestaan || !b.Beslis(v, "Persoon.naam").Toegestaan {
		t.Errorf("server-beleid niet toegepast op Persoon")
	}
	if !b.Omvat("Persoon") || !b.Omvat("Run") {
		t.Errorf("Omvat: Persoon en Run vallen onder een deel")
	}

	// Zonder deel voor het hele register: een ander type valt buiten de reikwijdte.
	c := Combineer(sim, smal)
	if c.Omvat("Melding") {
		t.Errorf("Melding hoort buiten de reikwijdte te vallen")
	}
	if bs := c.Beslis(v, "Melding.titel"); !bs.Toegestaan || bs.Regel != BuitenReikwijdte {
		t.Errorf("buiten reikwijdte: %+v", bs)
	}
	if !c.KanIetsZien(jan, "bekijken", "Melding", time.Now()) || c.Residu(v, "Melding").Soort != FormuleWaar {
		t.Errorf("buiten reikwijdte hoort alles open te zijn")
	}
	if c.KanIetsZien(jan, "bekijken", "Persoon", time.Now()) {
		t.Errorf("Persoon valt onder 'smal' (standaard weigeren, geen regels)")
	}
	if c.ZonderPrefixOpen("Persoon") || !c.ZonderPrefixOpen("Melding") {
		t.Errorf("ZonderPrefixOpen per deel")
	}

	// Eén of geen deel.
	if Combineer(sim, nil) != sim || Combineer(nil, nil) != nil {
		t.Errorf("Combineer met één/geen deel")
	}
}
