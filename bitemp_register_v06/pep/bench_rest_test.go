package pep_test

import (
	"fmt"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang/afbeelder"
)

// Metingen voor stap A'/E'/C: wat kost de beoordeling vóór de query, en wat scheelt een dekkend
// residu in het snoeien per record (plan §3 F).

func benchMeta(b *testing.B) model.TypeMeta {
	b.Helper()
	meta, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon")
	if !ok {
		b.Skip("np-loc staat niet in deze MetaRegistry")
	}
	return meta
}

func benchBundel(b *testing.B, json string) *toegang.Bundel {
	b.Helper()
	bundel, err := toegang.LaadBundel([]byte(json))
	if err != nil {
		b.Fatal(err)
	}
	return bundel
}

// records: n volledige personen zoals /full ze geeft (hub + data), met de wijk in het record
// zodat de voorwaarde per record beslisbaar is.
func benchRecords(n int) []any {
	uit := make([]any, 0, n)
	for i := 0; i < n; i++ {
		wijk := "West"
		if i%3 == 0 {
			wijk = "Noord"
		}
		uit = append(uit, map[string]any{
			"id": i, "opvoer": "2026-01-01T00:00:00Z",
			"namen":       []any{map[string]any{"rel_id": 1, "data": []any{map[string]any{"versie": 1, "voorletters": "J.", "achternaam": fmt.Sprintf("Naam%d", i)}}}},
			"geslacht":    []any{map[string]any{"rel_id": 1, "data": []any{map[string]any{"versie": 1, "geslacht": "man"}}}},
			"aanspraak":   []any{map[string]any{"rel_id": 1, "data": []any{map[string]any{"versie": 1, "aanspreektitel": "meneer", "formeelAanspreken": true}}}},
			"woonlocatie": []any{map[string]any{"rel_id": 1, "locatie_id": 1, "gebiedsligging": []any{map[string]any{"wijkaanduiding": []any{map[string]any{"wijk": wijk}}}}}},
		})
	}
	return uit
}

func BenchmarkAfbeelderREST(b *testing.B) {
	meta := benchMeta(b)
	afbeelder.REST(meta, true, nil) // index bouwen buiten de meting
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		afbeelder.REST(meta, true, nil)
	}
}

func BenchmarkBeoordeelREST(b *testing.B) {
	meta := benchMeta(b)
	bundel := benchBundel(b, bundelWijk)
	c := ginCtx("", "/full/"+meta.Padnaam)
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
			b.Fatal(err)
		}
	}
}

// Snoeien per record met een voorwaarde over de betrokkene: per record beslissen (vangnet) …
func BenchmarkFilterLijstVangnet(b *testing.B) {
	meta := benchMeta(b)
	bundel := benchBundel(b, bundelWijk)
	c := ginCtx("", "/full/"+meta.Padnaam)
	if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
		b.Fatal(err)
	}
	records := benchRecords(100)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, _, err := pep.FilterLijst(c, bundel, meta, records); err != nil {
			b.Fatal(err)
		}
	}
}

// … of met een dekkend residu als WHERE: de beslissing per record vervalt.
func BenchmarkFilterLijstDekt(b *testing.B) {
	meta := benchMeta(b)
	bundel := benchBundel(b, bundelWijk)
	c := ginCtx("", "/full/"+meta.Padnaam)
	if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
		b.Fatal(err)
	}
	c.Set("pep.residu_toegepast", meta.Typenaam)
	records := benchRecords(100)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, _, err := pep.FilterLijst(c, bundel, meta, records); err != nil {
			b.Fatal(err)
		}
	}
}

// Zonder voorwaarden (alles staat vast in het subschema): de ondergrens van het snoeien.
func BenchmarkFilterLijstDefinitief(b *testing.B) {
	meta := benchMeta(b)
	bundel := benchBundel(b, `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"regels":[
	  {"id":"alles","effect":"toestaan","handeling":"bekijken","subject":null,"gegevens":[{"pad":"NatuurlijkPersoon"}]},
	  {"id":"geen-geslacht","effect":"verbieden","handeling":"bekijken","subject":null,"gegevens":[{"pad":"NatuurlijkPersoon.geslacht"}]}]}`)
	c := ginCtx("", "/full/"+meta.Padnaam)
	if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
		b.Fatal(err)
	}
	records := benchRecords(100)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, _, err := pep.FilterLijst(c, bundel, meta, records); err != nil {
			b.Fatal(err)
		}
	}
}
