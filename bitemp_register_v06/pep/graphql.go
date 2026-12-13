package pep

// graphql.go — de PEP op de verzoekzijde voor GraphQL (plan 2026-11-07 "Toegangsspraak
// rechtstreeks uitvoeren", stap E). Vóór de uitvoering: document → modelpaden (afbeelder) →
// per pad een besluit uit het subschema van de PDP → selectieset herschrijven. De resolvers
// snoeien daarna alleen nog waar het moet (VangnetNodig).

import (
	"context"
	"os"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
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
	// residu per entiteit (rootveld): de voorwaarde waaronder een record iets zichtbaars
	// heeft, voor de lijst-query als WHERE (stap C). dekt: na die WHERE is elk record
	// volledig toegestaan, dus het vangnet kan uit zodra de resolver hem toegepast heeft.
	residu map[string]residuInfo
	// geweigerd: contextpaden waarvan de uitkomst geweigerd is, ook als het contextpad zelf
	// het zou toestaan (doorkijk: het eigen pad weigert). Het snoeien per record kent alleen
	// het contextpad en volgt hier het oordeel (REST; in GraphQL zijn ze al uit het document).
	geweigerd map[string]bool
}

type residuInfo struct {
	formule toegang.Formule
	dekt    bool
}

// residuVoorBestaan: een route met alleen technische kolommen (de platte rij van een entiteit:
// id, opvoer, afvoer) leest geen beleidspaden, dus berekenResidu vindt niets. Het bestaan van
// een record mag dan alleen blijken als het subject er iets van mag zien: het residu van de
// entiteit als geheel (13-12-2026; zonder dit gaf /simulatie_runs de id's van alle runs).
//
// Bij een onderdeel (GE, _Data, relatie) is het het residu van zijn hoofdentiteit: een rij
// blijft als de entiteit zichtbaar is (de SQL-vertaling koppelt via de entiteit-id).
func (o *Oordeel) residuVoorBestaan(b *toegang.Bundel, v toegang.Verzoek, meta model.TypeMeta) {
	wortel := meta
	if meta.Metatype != model.MetatypeEntiteit {
		ent, ok := model.MetaRegistry.GetBovenliggendeEntiteitMeta(meta.Typenaam)
		if !ok {
			return
		}
		wortel = ent
	}
	pre := Prefix(wortel)
	if pre == "" {
		return
	}
	if _, al := o.residu[meta.Typenaam]; al {
		return
	}
	f := b.Residu(v, pre)
	if f.Soort == toegang.FormuleWaar || f.IsOnvertaalbaar() {
		return
	}
	if o.residu == nil {
		o.residu = map[string]residuInfo{}
	}
	o.residu[meta.Typenaam] = residuInfo{formule: f, dekt: true}
}

// Residu geeft de formule die de lijst-query van deze entiteit als WHERE moet toevoegen
// (ok=false: niets toe te voegen). Waar met ok=true komt voor als alle voorwaardelijke paden
// voor dit verzoek toch vaststaan (bv. een voorwaarde over de aanvraag): dan is er geen
// WHERE, maar wel een toepassing te melden (MetResiduToegepast) zodat het vangnet uit kan.
func (o *Oordeel) Residu(typenaam string) (toegang.Formule, bool) {
	r, ok := o.residu[typenaam]
	if !ok {
		return toegang.Waar, false
	}
	return r.formule, true
}

// ResiduVoor is Residu voor de resolver, die alleen de context heeft.
func ResiduVoor(ctx context.Context, typenaam string) (toegang.Formule, bool) {
	o := oordeelUit(ctx)
	if o == nil {
		return toegang.Waar, false
	}
	return o.Residu(typenaam)
}

type residuToegepastSleutel struct{}

// MetResiduToegepast meldt dat de lijst-query van deze entiteit het residu als WHERE heeft
// meegekregen; VangnetNodigCtx houdt daar rekening mee.
func MetResiduToegepast(ctx context.Context, typenaam string) context.Context {
	return context.WithValue(ctx, residuToegepastSleutel{}, typenaam)
}

func residuToegepast(ctx context.Context, typenaam string) bool {
	if ctx == nil {
		return false
	}
	t, _ := ctx.Value(residuToegepastSleutel{}).(string)
	return t == typenaam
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
	return o.VangnetNodigCtx(context.Background(), prefix)
}

// VangnetNodigCtx is VangnetNodig met de context van de resolver: een voorwaardelijk pad
// telt niet mee als het residu van zijn entiteit alles dekt én de resolver dat residu als
// WHERE heeft toegepast (MetResiduToegepast) — dan voldoet elk teruggekomen record.
func (o *Oordeel) VangnetNodigCtx(ctx context.Context, prefix string) bool {
	if !o.volledig {
		return true
	}
	for _, p := range o.voorwaardelijk {
		if p != prefix && !strings.HasPrefix(p, prefix+".") {
			continue
		}
		ent := p
		if i := strings.IndexByte(p, '.'); i > 0 {
			ent = p[:i]
		}
		if r, ok := o.residu[ent]; ok && r.dekt && residuToegepast(ctx, ent) {
			continue
		}
		return true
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
// persoon, en een regel op de context kan het daar verder beperken (BACKLOG §44).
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
	ss := b.SubschemaVoor(v)

	// Zijkanaal dicht: filteren op wat je niet mag zien is een vraag over die waarde.
	for _, p := range beeld.Paden {
		if p.Gebruik != afbeelder.GebruikFilter {
			continue
		}
		if !magFilteren(b, ss, v, p.Pad) || (p.Eigen != p.Pad && !magFilteren(b, ss, v, p.Eigen)) {
			return nil, &Weigering{Reden: "filter op " + p.Plek}
		}
	}

	uitkomst := func(p afbeelder.Pad) toegang.Uitkomst { return uitkomstVan(ss, p) }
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
	o.berekenResidu(b, v, beeld, besluiten)
	// Een rootveld dat alleen technische velden vraagt ({ … { id } }): het bestaan van een
	// record mag alleen blijken als het subject er iets van mag zien (zoals op de platte
	// REST-route; 13-12-2026).
	for _, w := range beeld.Wortels {
		if w.Typenaam == "" || heeftLeespad(beeld, w.Typenaam) {
			continue
		}
		if meta, ok := model.MetaRegistry.GetTypeMeta(w.Typenaam); ok && b.Omvat(Prefix(meta)) {
			o.residuVoorBestaan(b, v, meta)
		}
	}
	return o, nil
}

// heeftLeespad: vraagt het verzoek iets onder dit type te lezen (een beleidspad)?
func heeftLeespad(beeld *afbeelder.Verzoekbeeld, typenaam string) bool {
	for _, p := range beeld.Paden {
		if p.Gebruik == afbeelder.GebruikLezen && strings.HasPrefix(p.Pad, typenaam+".") {
			return true
		}
	}
	return false
}

// uitkomstVan combineert de besluiten over het contextpad en het eigen pad van een veld:
// geweigerd als één van beide geweigerd is, toegestaan als beide toegestaan zijn, anders
// voorwaardelijk (beide paden moeten toestaan, besluit Mark 07-11).
func uitkomstVan(ss *toegang.Subschema, p afbeelder.Pad) toegang.Uitkomst {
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

// berekenResidu bepaalt per entiteit (rootveld) het residu voor de lijst-query (stap C): een
// record heeft iets zichtbaars als ten minste één gevraagd eigen veld toegestaan is, dus de
// WHERE is de of-combinatie van de residu's van die velden (toegestaan = waar; geweigerd is
// al uit het document). Alleen eigen paden tellen: velden achter een relatie horen bij het
// record van de andere entiteit, en relaties staan niet in de recordmap van de resolver.
// Het residu dekt alles als elk eigen veld hetzelfde residu heeft: dan is na de WHERE elk
// record volledig toegestaan en kan het vangnet uit. Onvertaalbaar of constant waar zonder
// dekking: geen WHERE, het vangnet blijft.
func (o *Oordeel) berekenResidu(b *toegang.Bundel, v toegang.Verzoek, beeld *afbeelder.Verzoekbeeld, besluiten map[string]toegang.Uitkomst) {
	var ss *toegang.Subschema
	for _, w := range beeld.Wortels {
		if w.Typenaam == "" {
			continue
		}
		if _, al := o.residu[w.Typenaam]; al {
			continue
		}
		var delen []toegang.Formule
		eerste, dekt, voorwaardelijk := "", true, false
		for _, p := range beeld.Paden {
			if p.Gebruik != afbeelder.GebruikLezen || !strings.HasPrefix(p.Pad, w.Typenaam+".") {
				continue
			}
			if p.Eigen != p.Pad {
				// Doorkijk: het veld hoort bij het record van de andere entiteit; een voorwaarde
				// op het eigen pad kan het residu van deze wortel niet dekken, dus dan houdt een
				// voorwaardelijk doorkijkpad het vangnet aan. Is alleen het contextpad
				// voorwaardelijk (het eigen pad staat vast, bv. buiten de reikwijdte), dan telt
				// het als een eigen pad van deze wortel.
				if besluiten[p.Pad+"|"+p.Eigen] != toegang.Voorwaardelijk {
					continue
				}
				if ss == nil {
					ss = b.SubschemaVoor(v)
				}
				if ss.Beslis(p.Eigen).Uitkomst == toegang.Voorwaardelijk {
					dekt = false
					continue
				}
			}
			var f toegang.Formule
			switch besluiten[p.Pad+"|"+p.Eigen] {
			case toegang.Geweigerd:
				continue
			case toegang.Toegestaan:
				f = toegang.Waar
			default:
				f = b.Residu(v, p.Pad)
				voorwaardelijk = true
			}
			if eerste == "" {
				eerste = f.String()
			} else if f.String() != eerste {
				dekt = false
			}
			delen = append(delen, f)
		}
		if len(delen) == 0 || !voorwaardelijk {
			continue
		}
		f := toegang.Of(delen...)
		if f.IsOnvertaalbaar() || (f.Soort == toegang.FormuleWaar && !dekt) {
			continue
		}
		if o.residu == nil {
			o.residu = map[string]residuInfo{}
		}
		o.residu[w.Typenaam] = residuInfo{formule: f, dekt: dekt}
	}
}

// magFilteren: mag het subject op dit pad filteren? Toegestaan als het pad vaststaat als
// toegestaan, of als het voorwaardelijk is onder precies dezelfde voorwaarde als het hele record
// (het residu van het pad = dat van de entiteit, en niet "nooit"). Dat residu staat dan als WHERE
// op de query, dus het filter kiest alleen tussen records die je al helemaal mag zien en zegt niets
// over andere (13-12-2026: filteren op project en scenario van een simulatierun). Een veld met een
// eigen, strengere voorwaarde blijft dicht (zijkanaal).
func magFilteren(b *toegang.Bundel, ss *toegang.Subschema, v toegang.Verzoek, pad string) bool {
	if ss.BeslisMet(v, pad).Toegestaan {
		return true
	}
	if ss.Beslis(pad).Uitkomst != toegang.Voorwaardelijk {
		return false
	}
	wortel := pad
	if i := strings.IndexByte(pad, '.'); i >= 0 {
		wortel = pad[:i]
	}
	fp, fw := b.Residu(v, pad), b.Residu(v, wortel)
	if fw.Soort == toegang.FormuleOnwaar {
		// De aanvrager ziet van dit type niets (bv. nog geen enkel leesproject): de lijst wordt
		// hoe dan ook leeg, dus het filter kan niets verraden. Toestaan geeft een lege lijst in
		// plaats van een 403, zodat een client "nog geen runs" kan tonen (proef M2-ELECTRONICA 13-12).
		return true
	}
	if fw.IsOnvertaalbaar() {
		return false
	}
	return fp.String() == fw.String()
}
