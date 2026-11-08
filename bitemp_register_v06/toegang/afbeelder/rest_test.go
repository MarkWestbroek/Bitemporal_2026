package afbeelder

import (
	"net/url"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

func metaOfSkip(t *testing.T, naam string) model.TypeMeta {
	t.Helper()
	meta, ok := model.MetaRegistry.GetTypeMeta(naam)
	if !ok {
		t.Skipf("%s staat niet in deze MetaRegistry", naam)
	}
	return meta
}

func zoekPad(b *Verzoekbeeld, pad string, gebruik Gebruik) (Pad, bool) {
	for _, p := range b.Paden {
		if p.Pad == pad && p.Gebruik == gebruik {
			return p, true
		}
	}
	return Pad{}, false
}

func TestRESTVolleEntiteit(t *testing.T) {
	meta := metaOfSkip(t, "NatuurlijkPersoon")
	b := REST(meta, true, nil)
	if b.Handeling != "bekijken" || len(b.Wortels) != 1 || b.Wortels[0].Typenaam != "NatuurlijkPersoon" || b.Wortels[0].Naam != "/full/"+meta.Padnaam {
		t.Fatalf("wortel: %+v", b.Wortels)
	}
	if len(b.Onbekend) != 0 {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
	for _, pad := range []string{"NatuurlijkPersoon.namen.achternaam", "NatuurlijkPersoon.geslacht.geslacht", "NatuurlijkPersoon.woonlocatie.aanvang.datum", "NatuurlijkPersoon.aanvang.datum", "NatuurlijkPersoon.weergavenaam"} {
		p, ok := zoekPad(b, pad, GebruikLezen)
		if !ok || p.Eigen != pad {
			t.Errorf("verwacht eigen leespad %s, kreeg %+v (ok=%v)", pad, p, ok)
		}
	}
	for _, pad := range []string{"NatuurlijkPersoon.namen", "NatuurlijkPersoon.woonlocatie"} {
		if _, ok := zoekPad(b, pad, GebruikGroep); !ok {
			t.Errorf("verwacht groep %s", pad)
		}
	}
	// Geen doorkijk in de subboom, wel de weergavenaam die de API in relatie-items zet.
	if _, ok := zoekPad(b, "NatuurlijkPersoon.woonlocatie.adressen.straatnaam", GebruikLezen); ok {
		t.Error("doorkijkvelden horen niet in een /full-antwoord")
	}
	p, ok := zoekPad(b, "NatuurlijkPersoon.woonlocatie.weergavenaam", GebruikLezen)
	if !ok || p.Eigen != "Locatie.weergavenaam" {
		t.Errorf("weergavenaam van de doel-entiteit: %+v (ok=%v)", p, ok)
	}
	for _, p := range b.Paden {
		if p.Gebruik == GebruikFilter {
			t.Errorf("zonder querystring geen filterpaden: %+v", p)
		}
	}
}

func TestRESTPlatteRouteEnZijkanaal(t *testing.T) {
	meta := metaOfSkip(t, "NatuurlijkPersoon_Naam_Data")
	q := url.Values{}
	q.Set("filter.achternaam", "x")
	q.Set("filter.rel_id", "1")
	q.Set("filter.onzin", "y")
	q.Set("sort", "voorletters")
	b := REST(meta, false, q)
	if len(b.Wortels) != 1 || b.Wortels[0].Typenaam != "NatuurlijkPersoon" || b.Wortels[0].Naam != "/"+meta.Padnaam {
		t.Fatalf("wortel: %+v", b.Wortels)
	}
	if _, ok := zoekPad(b, "NatuurlijkPersoon.namen.achternaam", GebruikLezen); !ok {
		t.Error("achternaam hoort een leespad van de platte rij te zijn")
	}
	for _, p := range b.Paden {
		if p.Gebruik == GebruikLezen && (p.Pad == "NatuurlijkPersoon.namen.rel_id" || p.Pad == "NatuurlijkPersoon.namen.versie") {
			t.Errorf("technische kolom als pad: %+v", p)
		}
	}
	if _, ok := zoekPad(b, "NatuurlijkPersoon.namen.achternaam", GebruikFilter); !ok {
		t.Error("filter.achternaam hoort een filterpad te zijn")
	}
	if _, ok := zoekPad(b, "NatuurlijkPersoon.namen.voorletters", GebruikFilter); !ok {
		t.Error("sort hoort een filterpad te zijn")
	}
	if len(b.Onbekend) != 1 || b.Onbekend[0] != "/"+meta.Padnaam+"?onzin" {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
}

func TestRESTEntiteitPlatAlleenTechnisch(t *testing.T) {
	meta := metaOfSkip(t, "NatuurlijkPersoon")
	b := REST(meta, false, nil)
	for _, p := range b.Paden {
		if p.Gebruik == GebruikLezen {
			t.Errorf("de platte rij van een entiteit heeft alleen technische kolommen, kreeg %+v", p)
		}
	}
	if len(b.Onbekend) != 0 {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
}
