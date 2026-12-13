package pep_test

import (
	"context"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
)

// Stap C: het residu per entiteit voor de lijst-query, en wanneer het vangnet uit kan.

const wijkPad = "NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk"

const bundelWest = `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"regels":[
  {"id":"west","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},
   "gegevens":[{"pad":"NatuurlijkPersoon.namen"}],
   "voorwaarden":{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"Stadsdeel West","type":"string"}}},
  {"id":"geslacht","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},"gegevens":[{"pad":"NatuurlijkPersoon.geslacht"}]},
  {"id":"titel","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"admin"}]},
   "gegevens":[{"pad":"NatuurlijkPersoon.aanspraak"}],
   "voorwaarden":{"links":{"anker":"betrokkene","pad":"NatuurlijkPersoon.aanspraak.aanspreektitel"},"op":"isBekend"}}]}`

func TestResiduDektAlleVoorwaardelijkePaden(t *testing.T) {
	s := schema(t)
	b := bundelVan(t, bundelWest)
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam voorletters } } }`)
	ctx := ctxMet("admin")
	o, err := pep.BeoordeelGraphQL(ctx, b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	f, ok := o.Residu("NatuurlijkPersoon")
	if !ok {
		t.Fatal("verwacht een residu voor NatuurlijkPersoon")
	}
	if want := wijkPad + " eq [Stadsdeel West] [waar]"; f.String() != want {
		t.Errorf("residu: %s, verwacht %s", f, want)
	}
	if !o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("zonder toegepast residu blijft het vangnet nodig")
	}
	if o.VangnetNodigCtx(pep.MetResiduToegepast(ctx, "NatuurlijkPersoon"), "NatuurlijkPersoon") {
		t.Error("na toepassing van het dekkende residu is het vangnet niet meer nodig")
	}
	if !o.VangnetNodigCtx(pep.MetResiduToegepast(ctx, "Locatie"), "NatuurlijkPersoon") {
		t.Error("een toepassing voor een andere entiteit telt niet")
	}
	if _, ok := pep.ResiduVoor(context.Background(), "NatuurlijkPersoon"); ok {
		t.Error("zonder oordeel in de context is er geen residu")
	}
	if g, ok := pep.ResiduVoor(o.Context(ctx), "NatuurlijkPersoon"); !ok || g.String() != f.String() {
		t.Error("ResiduVoor hoort het residu uit de context te halen")
	}
}

func TestResiduMetOnvoorwaardelijkVeldGeenWhere(t *testing.T) {
	s := schema(t)
	b := bundelVan(t, bundelWest)
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam } geslacht { geslacht } } }`)
	ctx := ctxMet("admin")
	o, err := pep.BeoordeelGraphQL(ctx, b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	// geslacht is altijd zichtbaar: een record heeft dus altijd iets zichtbaars → geen WHERE,
	// en achternaam moet per record gesnoeid blijven.
	if _, ok := o.Residu("NatuurlijkPersoon"); ok {
		t.Error("met een onvoorwaardelijk veld is er geen residu voor de lijst")
	}
	if !o.VangnetNodigCtx(pep.MetResiduToegepast(ctx, "NatuurlijkPersoon"), "NatuurlijkPersoon") {
		t.Error("vangnet blijft nodig voor het voorwaardelijke veld")
	}
}

func TestResiduVerschillendeResidusDekkenNiet(t *testing.T) {
	s := schema(t)
	b := bundelVan(t, bundelWest)
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam } aanspraak { aanspreektitel } } }`)
	ctx := ctxMet("admin")
	o, err := pep.BeoordeelGraphQL(ctx, b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	f, ok := o.Residu("NatuurlijkPersoon")
	if !ok {
		t.Fatal("verwacht een residu (of van beide voorwaarden)")
	}
	if want := "(" + wijkPad + " eq [Stadsdeel West] [waar] ∨ NatuurlijkPersoon.aanspraak.aanspreektitel isBekend [waar])"; f.String() != want {
		t.Errorf("residu: %s, verwacht %s", f, want)
	}
	// De WHERE laat records zonder iets zichtbaars weg (telling en paginering kloppen), maar
	// welke van de twee velden zichtbaar is, beslist nog het vangnet.
	if !o.VangnetNodigCtx(pep.MetResiduToegepast(ctx, "NatuurlijkPersoon"), "NatuurlijkPersoon") {
		t.Error("verschillende residu's dekken niet: vangnet blijft nodig")
	}
}

func TestResiduNietVoorAnoniemZonderVoorwaarde(t *testing.T) {
	s := schema(t)
	b := bundelUit(t, "openbaar")
	doc := parse(t, `{ natuurlijk_personen { namen { achternaam } } }`)
	o, err := pep.BeoordeelGraphQL(ctxMet(""), b, s, doc, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := o.Residu("NatuurlijkPersoon"); ok {
		t.Error("zonder voorwaardelijk pad geen residu")
	}
}
