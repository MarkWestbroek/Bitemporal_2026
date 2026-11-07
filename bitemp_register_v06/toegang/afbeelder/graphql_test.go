package afbeelder_test

import (
	"sort"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/dynql"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang/afbeelder"
	"github.com/graphql-go/graphql"
	"github.com/graphql-go/graphql/language/parser"
)

var schemaCache *graphql.Schema

func schema(t *testing.T) *graphql.Schema {
	t.Helper()
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon"); !ok {
		t.Skip("np-loc staat niet in deze MetaRegistry")
	}
	if schemaCache == nil {
		s, err := dynql.BuildSchema(nil)
		if err != nil {
			t.Fatalf("schema: %v", err)
		}
		schemaCache = s
	}
	return schemaCache
}

func paden(b *afbeelder.Verzoekbeeld, g afbeelder.Gebruik) string {
	p := b.PadenVoor(g)
	sort.Strings(p)
	return strings.Join(p, " ")
}

func TestGraphQLFullMetNesting(t *testing.T) {
	b, err := afbeelder.GraphQL(schema(t), `
	  query Persoon($id: Int!) {
	    p: full_natuurlijk_personen(id: $id, peiltijdstip: "2026-01-01T00:00:00Z") {
	      id
	      weergavenaam
	      namen { rel_id voorletters achternaam }
	      woonlocatie { opvoer aanvang { datum } }
	      __typename
	    }
	  }`, map[string]any{"id": 7}, "")
	if err != nil {
		t.Fatal(err)
	}
	if b.Handeling != "bekijken" {
		t.Errorf("handeling %q", b.Handeling)
	}
	if len(b.Wortels) != 1 || b.Wortels[0].Naam != "full_natuurlijk_personen" || b.Wortels[0].Typenaam != "NatuurlijkPersoon" {
		t.Errorf("wortels %+v", b.Wortels)
	}
	if got := b.Wortels[0].Args["id"]; got != 7 {
		t.Errorf("variabele niet ingevuld: %v", b.Wortels[0].Args)
	}
	if got, want := paden(b, afbeelder.GebruikLezen),
		"NatuurlijkPersoon.namen.achternaam NatuurlijkPersoon.namen.voorletters NatuurlijkPersoon.weergavenaam NatuurlijkPersoon.woonlocatie.aanvang.datum"; got != want {
		t.Errorf("lezen:\n  %s\nverwacht:\n  %s", got, want)
	}
	if got, want := paden(b, afbeelder.GebruikGroep),
		"NatuurlijkPersoon NatuurlijkPersoon.namen NatuurlijkPersoon.woonlocatie NatuurlijkPersoon.woonlocatie.aanvang"; got != want {
		t.Errorf("groepen:\n  %s\nverwacht:\n  %s", got, want)
	}
	if len(b.Onbekend) != 0 {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
}

func TestGraphQLDoorkijkEnFragment(t *testing.T) {
	b, err := afbeelder.GraphQL(schema(t), `
	  fragment Adres on Locatie_Adres { straatnaam postcode }
	  {
	    natuurlijk_personen(limit: 5) {
	      woonlocatie {
	        locatie { adressen { ...Adres } }
	      }
	    }
	  }`, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	var straat *afbeelder.Pad
	for i := range b.Paden {
		if strings.HasSuffix(b.Paden[i].Pad, ".straatnaam") {
			straat = &b.Paden[i]
		}
	}
	if straat == nil {
		t.Fatalf("straatnaam niet gevonden: %+v", b.Paden)
	}
	// Doorkijk: het contextpad loopt door zonder entiteitssegment (Studio-notatie); het
	// eigen pad is dat van Locatie.
	if straat.Pad != "NatuurlijkPersoon.woonlocatie.adressen.straatnaam" || straat.Eigen != "Locatie.adressen.straatnaam" {
		t.Errorf("doorkijk: pad %q eigen %q", straat.Pad, straat.Eigen)
	}
	if got, want := paden(b, afbeelder.GebruikLezen),
		"NatuurlijkPersoon.woonlocatie.adressen.postcode NatuurlijkPersoon.woonlocatie.adressen.straatnaam"; got != want {
		t.Errorf("lezen: %s", got)
	}
	if len(b.Onbekend) != 0 {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
}

func TestGraphQLFilterZijkanaal(t *testing.T) {
	b, err := afbeelder.GraphQL(schema(t), `
	  query ($f: NatuurlijkPersoonFilter) {
	    natuurlijk_personen(filter: $f) { id }
	  }`, map[string]any{"f": map[string]any{
		"or": []any{
			map[string]any{"namen": map[string]any{"achternaam": map[string]any{"eq": "Jansen"}}},
			map[string]any{"persoonsidentificaties": map[string]any{"bsn": map[string]any{"eq": "1"}}},
		},
	}}, "")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := paden(b, afbeelder.GebruikFilter),
		"NatuurlijkPersoon.namen.achternaam NatuurlijkPersoon.persoonsidentificaties.bsn"; got != want {
		t.Errorf("filter: %s", got)
	}
	if got := paden(b, afbeelder.GebruikLezen); got != "" {
		t.Errorf("alleen id gevraagd, toch leespaden: %s", got)
	}
}

func TestGraphQLOnbekendVeldEnMutatie(t *testing.T) {
	b, err := afbeelder.GraphQL(schema(t), `{ natuurlijk_personen { bestaatniet namen { achternaam } } }`, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(b.Onbekend) != 1 || b.Onbekend[0] != "natuurlijk_personen.bestaatniet" {
		t.Errorf("onbekend: %v", b.Onbekend)
	}
	if got := paden(b, afbeelder.GebruikLezen); got != "NatuurlijkPersoon.namen.achternaam" {
		t.Errorf("lezen: %s", got)
	}

	m, err := afbeelder.GraphQL(schema(t), `mutation { registreer(input: {}) { registratie_id } }`, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if m.Handeling != "wijzigen" {
		t.Errorf("mutatie: handeling %q", m.Handeling)
	}

	i, err := afbeelder.GraphQL(schema(t), `{ __schema { types { name } } }`, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(i.Paden) != 0 || len(i.Wortels) != 1 || i.Wortels[0].Typenaam != "" {
		t.Errorf("introspectie: %+v %+v", i.Paden, i.Wortels)
	}
}

func TestGraphQLOperatieKeuze(t *testing.T) {
	doc := `query A { natuurlijk_personen { id } } query B { locaties { id } }`
	if _, err := afbeelder.GraphQL(schema(t), doc, nil, ""); err == nil {
		t.Error("twee operaties zonder naam moet een fout geven")
	}
	b, err := afbeelder.GraphQL(schema(t), doc, nil, "B")
	if err != nil {
		t.Fatal(err)
	}
	if got := paden(b, afbeelder.GebruikGroep); got != "Locatie" {
		t.Errorf("operatie B: %s", got)
	}
}

// Kosten van de afbeelding zelf (plan §3 F: verzoekbeslissing < 20 µs bij ± 50 paden, warm).
func BenchmarkGraphQL(b *testing.B) {
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon"); !ok {
		b.Skip("np-loc staat niet in deze MetaRegistry")
	}
	s, err := dynql.BuildSchema(nil)
	if err != nil {
		b.Fatal(err)
	}
	doc := `{
	  natuurlijk_personen(limit: 20, filter: { namen: { achternaam: { eq: "Jansen" } } }) {
	    id weergavenaam
	    persoonsidentificaties { bsn ingezetene }
	    namen { voorletters roepnaam tussenvoegsel achternaam weergavenaam }
	    partnernamen { achternaam }
	    naamgebruiken { naamgebruik }
	    burgerschappen { landcode nationaliteit aanvang { datum } }
	    geslacht { geslacht }
	    aanspraak { aanspreektitel formeelAanspreken }
	    bereikbaarheden { soort locatie { adressen { straatnaam huisnummer postcode gemeente plaats land } } }
	    woonlocatie { locatie { adressen { straatnaam huisnummer postcode gemeente plaats land } baglocaties { adresaanduiding } } }
	    aanvang { datum } einde { datum }
	  }
	}`
	beeld, err := afbeelder.GraphQL(s, doc, nil, "")
	if err != nil {
		b.Fatal(err)
	}
	b.ReportMetric(float64(len(beeld.Paden)), "paden")
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := afbeelder.GraphQL(s, doc, nil, ""); err != nil {
			b.Fatal(err)
		}
	}
}

// Alleen het parsen van hetzelfde document, ter vergelijking (graphql.Do parset het opnieuw).
func BenchmarkParseAlleen(b *testing.B) {
	doc := `{ natuurlijk_personen(limit: 20) { id weergavenaam namen { voorletters roepnaam tussenvoegsel achternaam weergavenaam }
	  burgerschappen { landcode nationaliteit aanvang { datum } } aanspraak { aanspreektitel formeelAanspreken }
	  bereikbaarheden { soort locatie { adressen { straatnaam huisnummer postcode gemeente plaats land } } }
	  woonlocatie { locatie { adressen { straatnaam huisnummer postcode gemeente plaats land } baglocaties { adresaanduiding } } } } }`
	for i := 0; i < b.N; i++ {
		if _, err := parser.Parse(parser.ParseParams{Source: doc}); err != nil {
			b.Fatal(err)
		}
	}
}
