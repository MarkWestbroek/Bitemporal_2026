package pep_test

// Externe testpackage: dynql importeert pep, dus het schema kan alleen hier gebouwd worden.

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/dynql"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/graphql-go/graphql"
	"github.com/graphql-go/graphql/language/ast"
	"github.com/graphql-go/graphql/language/parser"
	"github.com/graphql-go/graphql/language/printer"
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

func bundelUit(t *testing.T, naam string) *toegang.Bundel {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "testdata", "toegang", naam+".bundel.json"))
	if err != nil {
		t.Fatal(err)
	}
	return bundelVan(t, string(data))
}

// bundelMetReikwijdte: een testbundel met een expliciete reikwijdte, zodat ook typen zonder
// regel onder het beleid vallen (standaard weigeren geldt dan voor hen).
func bundelMetReikwijdte(t *testing.T, naam string, typen ...string) *toegang.Bundel {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "testdata", "toegang", naam+".bundel.json"))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatal(err)
	}
	m["reikwijdte"] = typen
	uit, _ := json.Marshal(m)
	return bundelVan(t, string(uit))
}

func bundelVan(t *testing.T, json string) *toegang.Bundel {
	t.Helper()
	b, err := toegang.LaadBundel([]byte(json))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// ctxMet: een verzoek met deze rol en het doel van de testbeleiden (header X-Omnium-Doel).
func ctxMet(rol string) context.Context {
	return ctxMetDoel(rol, "dienstverlening")
}

func ctxMetDoel(rol, doel string) context.Context {
	ctx := context.Background()
	if doel != "" {
		ctx = pep.MetAanvraag(ctx, http.Header{pep.DoelHeader: {doel}})
	}
	if rol == "" {
		return ctx
	}
	return middleware.MetClaims(ctx, &middleware.JWTClaims{Gebruikersnaam: "test", Rol: rol})
}

func parse(t *testing.T, doc string) *ast.Document {
	t.Helper()
	d, err := parser.Parse(parser.ParseParams{Source: doc})
	if err != nil {
		t.Fatal(err)
	}
	return d
}

// compact drukt het (herschreven) document af zonder witruimte, voor vergelijkingen.
func compact(doc *ast.Document) string {
	s, _ := printer.Print(doc).(string)
	return strings.Join(strings.Fields(s), " ")
}

func TestBeoordeelAnoniemSnoeitTotNamen(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	doc := parse(t, `{
	  natuurlijk_personen(limit: 2) {
	    id __typename
	    namen { rel_id achternaam voorletters }
	    geslacht { geslacht }
	    persoonsidentificaties { bsn }
	    woonlocatie { aanvang { datum } }
	  }
	}`)
	o, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	got := compact(doc)
	want := "{ natuurlijk_personen(limit: 2) { id __typename namen { rel_id achternaam voorletters } } }"
	if got != want {
		t.Errorf("herschreven:\n  %s\nverwacht:\n  %s", got, want)
	}
	if len(o.Weggelaten) != 0 {
		t.Errorf("weggelaten: %v", o.Weggelaten)
	}
	gesnoeid := o.Gesnoeid()
	sort.Strings(gesnoeid)
	if got := strings.Join(gesnoeid, " "); got != "natuurlijk_personen.geslacht natuurlijk_personen.geslacht.geslacht natuurlijk_personen.persoonsidentificaties natuurlijk_personen.persoonsidentificaties.bsn natuurlijk_personen.woonlocatie natuurlijk_personen.woonlocatie.aanvang natuurlijk_personen.woonlocatie.aanvang.datum" {
		t.Errorf("gesnoeid: %s", got)
	}
	// Alles beslist zonder voorwaarden: de resolvers hoeven niet meer te snoeien.
	if o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("vangnet hoort overbodig te zijn")
	}
}

func TestBeoordeelWeigertAlsNietsMag(t *testing.T) {
	s := schema(t)
	b := bundelMetReikwijdte(t, "openbaar", "NatuurlijkPersoon", "Locatie")
	for naam, doc := range map[string]string{
		"alleen verboden velden": `{ natuurlijk_personen { geslacht { geslacht } } }`,
		"type zonder regel":      `{ locaties { id } }`,
	} {
		_, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, parse(t, doc), nil, "")
		var w *pep.Weigering
		if !errors.As(err, &w) {
			t.Errorf("%s: verwacht een weigering, kreeg %v", naam, err)
		}
	}
	// Alleen technische velden van een type waar anoniem wél iets van mag zien: blijft.
	doc := parse(t, `{ natuurlijk_personen { id } }`)
	if _, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, nil, ""); err != nil {
		t.Errorf("alleen id: %v", err)
	}
}

func TestBeoordeelFilterZijkanaal(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	doc := parse(t, `query ($f: NatuurlijkPersoonFilter) { natuurlijk_personen(filter: $f) { namen { achternaam } } }`)
	vars := map[string]any{"f": map[string]any{"geslacht": map[string]any{"geslacht": map[string]any{"eq": "V"}}}}
	_, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, vars, "")
	var w *pep.Weigering
	if !errors.As(err, &w) || !strings.Contains(w.Reden, "filter") {
		t.Errorf("filter op geslacht: verwacht weigering, kreeg %v", err)
	}
	// Filter op een toegestaan veld mag.
	vars = map[string]any{"f": map[string]any{"namen": map[string]any{"achternaam": map[string]any{"eq": "Jansen"}}}}
	if _, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, parse(t, `query ($f: NatuurlijkPersoonFilter) { natuurlijk_personen(filter: $f) { namen { achternaam } } }`), vars, ""); err != nil {
		t.Errorf("filter op achternaam: %v", err)
	}
}

// Reikwijdte (besluit Mark 24-11-2026): het beleid "openbaar" noemt alleen NatuurlijkPersoon.
// Locatie valt erbuiten: daar zegt het beleid niets over, dus geen weigering en geen snoei —
// ook niet als doorkijk vanuit een persoon.
func TestBeoordeelBuitenReikwijdte(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	if got := b.Typen(); len(got) != 1 || got[0] != "NatuurlijkPersoon" {
		t.Fatalf("afgeleide reikwijdte: %v", got)
	}
	doc := parse(t, `{ locaties { id weergavenaam } }`)
	if _, err := pep.BeoordeelGraphQL(ctxMetDoel("", ""), b, s, doc, nil, ""); err != nil {
		t.Errorf("locaties buiten de reikwijdte, zonder doel: %v", err)
	}
	if got := compact(doc); got != "{ locaties { id weergavenaam } }" {
		t.Errorf("herschreven: %s", got)
	}
	doc = parse(t, `{ natuurlijk_personen { namen { achternaam } woonlocatie { locatie { adressen { straatnaam } } } } }`)
	if _, err := pep.BeoordeelGraphQL(ctxMet("admin"), b, s, doc, nil, ""); err != nil {
		t.Fatal(err)
	}
	if got := compact(doc); got != "{ natuurlijk_personen { namen { achternaam } woonlocatie { locatie { adressen { straatnaam } } } } }" {
		t.Errorf("doorkijk naar Locatie hoort te blijven: %s", got)
	}
	// Zonder doel blijft de persoon dicht: de binding geldt binnen de reikwijdte.
	_, err := pep.BeoordeelGraphQL(ctxMetDoel("", ""), b, s, parse(t, `{ natuurlijk_personen { namen { achternaam } } }`), nil, "")
	var w *pep.Weigering
	if !errors.As(err, &w) {
		t.Errorf("persoon zonder doel: verwacht een weigering, kreeg %v", err)
	}
}

func TestBeoordeelWeggelatenWortel(t *testing.T) {
	s := schema(t)
	b := bundelMetReikwijdte(t, "openbaar", "NatuurlijkPersoon", "Locatie")
	doc := parse(t, `{ p: natuurlijk_personen { namen { achternaam } } locaties { id } }`)
	o, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(o.Weggelaten) != 1 || o.Weggelaten[0] != "locaties" {
		t.Errorf("weggelaten: %v", o.Weggelaten)
	}
	if got := compact(doc); got != "{ p: natuurlijk_personen { namen { achternaam } } }" {
		t.Errorf("herschreven: %s", got)
	}
}

// Doorkijk: het contextpad (NatuurlijkPersoon.woonlocatie.adressen.straatnaam) is voor een
// beheerder toegestaan, het eigen pad (Locatie.adressen.straatnaam) niet — beide moeten
// toestaan, dus het veld verdwijnt.
func TestBeoordeelDoorkijkBeideMoetenToestaan(t *testing.T) {
	s := schema(t)
	b := bundelMetReikwijdte(t, "openbaar", "NatuurlijkPersoon", "Locatie")
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam } woonlocatie { locatie { adressen { straatnaam } } } } }`)
	o, err := pep.BeoordeelGraphQL(ctxMet("admin"), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if got := compact(doc); got != "{ natuurlijk_personen { namen { achternaam } } }" {
		t.Errorf("herschreven: %s", got)
	}
	if o.VangnetNodig("NatuurlijkPersoon") || o.VangnetNodig("Locatie") {
		t.Error("vangnet hoort overbodig te zijn")
	}
	// Met een regel op Locatie blijft het staan.
	b2 := bundelVan(t, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"regels":[
	  {"id":"np","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},"gegevens":[{"pad":"NatuurlijkPersoon"}]},
	  {"id":"loc","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},"gegevens":[{"pad":"Locatie.adressen"}]}]}`)
	doc = parse(t, `{ natuurlijk_personen { woonlocatie { locatie { adressen { straatnaam } } } } }`)
	if _, err := pep.BeoordeelGraphQL(ctxMet("admin"), b2, s, doc, nil, ""); err != nil {
		t.Fatal(err)
	}
	if got := compact(doc); got != "{ natuurlijk_personen { woonlocatie { locatie { adressen { straatnaam } } } } }" {
		t.Errorf("herschreven: %s", got)
	}
}

// Een voorwaarde over de betrokkene blijft per record: het veld blijft in het document en
// het vangnet blijft nodig onder dat prefix (tot stap C het residu naar SQL brengt).
func TestBeoordeelVoorwaardelijkHoudtVangnet(t *testing.T) {
	s := schema(t)
	b := bundelVan(t, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"regels":[
	  {"id":"west","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},
	   "gegevens":[{"pad":"NatuurlijkPersoon.namen"}],
	   "voorwaarden":{"links":{"anker":"betrokkene","pad":"NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk"},"op":"eq","rechts":{"waarde":"Stadsdeel West","type":"string"}}},
	  {"id":"geslacht","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},"gegevens":[{"pad":"NatuurlijkPersoon.geslacht"}]}]}`)
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam } geslacht { geslacht } persoonsidentificaties { bsn } } }`)
	o, err := pep.BeoordeelGraphQL(ctxMet("admin"), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if got := compact(doc); got != "{ natuurlijk_personen { namen { achternaam } geslacht { geslacht } } }" {
		t.Errorf("herschreven: %s", got)
	}
	if !o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("achternaam is voorwaardelijk: vangnet nodig")
	}
	if o.VangnetNodig("Locatie") {
		t.Error("onder Locatie is niets voorwaardelijk")
	}
}

func TestBeoordeelFragmentEnOnbekend(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	doc := parse(t, `fragment N on NatuurlijkPersoon_Naam { achternaam } fragment G on NatuurlijkPersoon_Geslacht { geslacht }
	  { natuurlijk_personen { namen { ...N } geslacht { ...G } } }`)
	o, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if got := compact(doc); got != "fragment N on NatuurlijkPersoon_Naam { achternaam } { natuurlijk_personen { namen { ...N } } }" {
		t.Errorf("herschreven: %s", got)
	}
	// Mutaties en introspectie worden niet beoordeeld door de handler; wel moet een beeld met
	// handeling "wijzigen" het vangnet aan laten.
	m, err := pep.BeoordeelGraphQL(ctxMet("admin"), b, s, parse(t, `mutation { registreer(input: {}) { registratie_id } }`), nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if !m.VangnetNodig("NatuurlijkPersoon") {
		t.Error("mutatie: vangnet hoort aan te blijven")
	}
	_ = o
}

// Kosten van de hele verzoekzijde (plan §3 F): afbeelden + beslissen + herschrijven van een
// brede query, warm. Het document wordt per iteratie opnieuw geparsed (8 µs daarvan).
func BenchmarkBeoordeelGraphQL(b *testing.B) {
	if _, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon"); !ok {
		b.Skip("np-loc staat niet in deze MetaRegistry")
	}
	s, err := dynql.BuildSchema(nil)
	if err != nil {
		b.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join("..", "testdata", "toegang", "openbaar.bundel.json"))
	if err != nil {
		b.Fatal(err)
	}
	bundel, err := toegang.LaadBundel(data)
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
	ctx := middleware.MetClaims(context.Background(), &middleware.JWTClaims{Gebruikersnaam: "test", Rol: "admin"})
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		d, err := parser.Parse(parser.ParseParams{Source: doc})
		if err != nil {
			b.Fatal(err)
		}
		if _, err := pep.BeoordeelGraphQL(ctx, bundel, s, d, nil, ""); err != nil {
			b.Fatal(err)
		}
	}
}

// Zonder doel (header X-Omnium-Doel) geldt geen toestemming met een doelbinding: 403 vooraf.
func TestBeoordeelZonderDoelWeigert(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	doc := parse(t, `{ natuurlijk_personen(limit: 2) { namen { achternaam } } }`)
	_, err := pep.BeoordeelGraphQL(ctxMetDoel("", ""), b, s, doc, nil, "")
	var w *pep.Weigering
	if !errors.As(err, &w) {
		t.Fatalf("verwacht een weigering zonder doel, kreeg %v", err)
	}
}
