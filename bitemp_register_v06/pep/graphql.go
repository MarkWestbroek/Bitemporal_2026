package pep

// graphql.go — de PEP op de verzoekzijde voor GraphQL (plan 2026-11-07 "Toegangsspraak
// rechtstreeks uitvoeren", stap E). Vóór de uitvoering: document → modelpaden (afbeelder) →
// per pad een besluit uit het subschema van de PDP → selectieset herschrijven. De resolvers
// snoeien daarna alleen nog waar het moet (VangnetNodig).

import (
	"context"
	"os"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang/afbeelder"
	"github.com/graphql-go/graphql"
	"github.com/graphql-go/graphql/language/ast"
)

// VoorafActief: de verzoekzijde staat aan bij een actieve bundel, tenzij TOEGANG_VOORAF=uit
// (dan alleen snoeien op het antwoord, zoals in fase 1b).
func VoorafActief() bool {
	return !strings.EqualFold(strings.TrimSpace(os.Getenv("TOEGANG_VOORAF")), "uit")
}

// Weigering: het verzoek als geheel mag niet (de handler antwoordt 403).
type Weigering struct{ Reden string }

func (w *Weigering) Error() string {
	return "geen toegang volgens het actieve toegangsbeleid: " + w.Reden
}

// Oordeel is de uitkomst van BeoordeelGraphQL: het document is herschreven, en dit zegt wat
// de resolvers nog moeten doen.
type Oordeel struct {
	Beeld *afbeelder.Verzoekbeeld
	// Weggelaten: rootvelden die verdwenen omdat er niets van zichtbaar mocht zijn; de
	// handler meldt ze als fout in het antwoord (lezen = snoeien, besluit Mark 07-11).
	Weggelaten []string
	// voorwaardelijk: paden (context én eigen) waarover pas per record te beslissen is.
	voorwaardelijk []string
	// volledig: alles in het verzoek was af te beelden; anders blijft het vangnet overal aan.
	volledig bool
}

// Gesnoeid: alle selecties die uit het document verdwenen (plek), voor logregels en tests.
func (o *Oordeel) Gesnoeid() []string {
	if o.Beeld == nil {
		return nil
	}
	return o.Beeld.Gesnoeid()
}

// VangnetNodig: moet het antwoord onder dit prefix nog per record gesnoeid worden? Nee als
// alles afgebeeld is en geen pad onder het prefix voorwaardelijk is — dan heeft het
// herschreven document alleen nog toegestane velden.
func (o *Oordeel) VangnetNodig(prefix string) bool {
	if !o.volledig {
		return true
	}
	for _, p := range o.voorwaardelijk {
		if p == prefix || strings.HasPrefix(p, prefix+".") {
			return true
		}
	}
	return false
}

type oordeelSleutel struct{}

// Context hangt het oordeel aan de request-context, waar de resolvers (FilterMapsCtx,
// FilterMapCtx) het vinden.
func (o *Oordeel) Context(ctx context.Context) context.Context {
	return context.WithValue(ctx, oordeelSleutel{}, o)
}

func oordeelUit(ctx context.Context) *Oordeel {
	if ctx == nil {
		return nil
	}
	o, _ := ctx.Value(oordeelSleutel{}).(*Oordeel)
	return o
}

// BeoordeelGraphQL beeldt het document af, beslist per pad en herschrijft het document ter
// plekke tot het toegestane deel. Een *Weigering als fout betekent 403: een filter op een
// niet-toegestaan veld (zijkanaal), of niets van het gevraagde toegestaan. Andere fouten
// komen uit de afbeelder (bv. operationName onbekend) en zijn een 400.
//
// Bij doorkijk over een relatie heeft een veld twee paden: het contextpad
// (NatuurlijkPersoon.woonlocatie.adressen.straatnaam) en het eigen pad (Locatie.adressen.
// straatnaam). Beide moeten toestaan: een verbod op Locatie.adressen geldt ook via een
// persoon, en een regel op de context kan het daar verder beperken (BACKLOG §41).
func BeoordeelGraphQL(ctx context.Context, b *toegang.Bundel, schema *graphql.Schema, doc *ast.Document, variabelen map[string]any, operationName string) (*Oordeel, error) {
	beeld, err := afbeelder.GraphQLAST(schema, doc, variabelen, operationName)
	if err != nil {
		return nil, err
	}
	o := &Oordeel{Beeld: beeld}
	if beeld.Handeling != "bekijken" {
		return o, nil // schrijfpad: fase 2; het vangnet blijft aan (volledig = false)
	}
	v := verzoekUitContext(ctx)
	ss := b.Subschema(v.Subject, v.Handeling, v.Peilmoment)

	// Zijkanaal dicht: filteren op wat je niet mag zien is een vraag over die waarde.
	for _, p := range beeld.Paden {
		if p.Gebruik != afbeelder.GebruikFilter {
			continue
		}
		if !ss.BeslisMet(v, p.Pad).Toegestaan || (p.Eigen != p.Pad && !ss.BeslisMet(v, p.Eigen).Toegestaan) {
			return nil, &Weigering{Reden: "filter op " + p.Plek}
		}
	}

	uitkomst := func(p afbeelder.Pad) toegang.Uitkomst {
		u := ss.Beslis(p.Pad).Uitkomst
		if p.Eigen == "" || p.Eigen == p.Pad {
			return u
		}
		e := ss.Beslis(p.Eigen).Uitkomst
		switch {
		case u == toegang.Geweigerd || e == toegang.Geweigerd:
			return toegang.Geweigerd
		case u == toegang.Toegestaan && e == toegang.Toegestaan:
			return toegang.Toegestaan
		}
		return toegang.Voorwaardelijk
	}
	besluiten := make(map[string]toegang.Uitkomst, len(beeld.Paden))
	for _, p := range beeld.Paden {
		if p.Gebruik != afbeelder.GebruikLezen {
			continue
		}
		u := uitkomst(p)
		besluiten[p.Pad+"|"+p.Eigen] = u
		if u == toegang.Voorwaardelijk {
			o.voorwaardelijk = append(o.voorwaardelijk, p.Pad)
			if p.Eigen != p.Pad {
				o.voorwaardelijk = append(o.voorwaardelijk, p.Eigen)
			}
		}
	}
	kanIets := func(pad string) bool {
		return b.KanIetsZien(v.Subject, v.Handeling, pad, v.Peilmoment)
	}
	weggelaten, leeg := beeld.SnoeiGraphQL(afbeelder.Snoeier{
		Weiger: func(p afbeelder.Pad) bool {
			u, ok := besluiten[p.Pad+"|"+p.Eigen]
			if !ok {
				u = uitkomst(p)
			}
			return u == toegang.Geweigerd
		},
		KanIets: func(p afbeelder.Pad) bool {
			return kanIets(p.Pad) && (p.Eigen == p.Pad || kanIets(p.Eigen))
		},
	})
	if leeg {
		return nil, &Weigering{Reden: "niets van het gevraagde is toegestaan"}
	}
	o.Weggelaten = weggelaten
	o.volledig = len(beeld.Onbekend) == 0
	return o, nil
}
