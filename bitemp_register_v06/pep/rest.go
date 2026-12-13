package pep

// rest.go — de PEP op de verzoekzijde voor de REST-leesroutes (plan 2026-11-07 stap E').
// Vóór de query: route → modelpaden (afbeelder.REST) → per pad een besluit uit het subschema
// → 403 als niets van de route toegestaan is of als een filter of sortering een verboden veld
// raakt → residu per entiteit voor de lijst-query (stap C). Het oordeel hangt aan de
// gin-context, waar FilterLijst/FilterEen het vinden: na een dekkend residu als WHERE is elk
// teruggekomen record op de voorwaardelijke paden toegestaan, en hoeft het snoeien per record
// daar niet meer te beslissen.
//
// REST heeft geen selectieset om te herschrijven; het snoeien per record (fase 1b) blijft de
// vorm waarin geweigerde velden uit het antwoord verdwijnen. Wat vaststaat komt daar uit het
// subschema (gedeeld, nanoseconden), dus de winst zit in 403 vooraf, het residu (telling en
// paginering kloppen) en het wegvallen van de beslissing per record voor voorwaardelijke paden.

import (
	"log"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang/afbeelder"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

const (
	oordeelGinSleutel = "pep.oordeel"
	residuGinSleutel  = "pep.residu_toegepast"
)

// ResiduNaarSQL zet een residu als WHERE op een lijst-query. De implementatie staat in dynql
// (residu.go; die kent de tabellen en kolommen) en wordt daar bij het laden gezet — handlers
// kan dynql niet importeren (dynql importeert handlers).
var ResiduNaarSQL func(query *bun.SelectQuery, meta model.TypeMeta, f toegang.Formule, peil *time.Time) (*bun.SelectQuery, error)

// BeoordeelREST beslist vóór de query voor een leesroute. Een *Weigering betekent 403: een
// filter of sortering op een niet-toegestaan veld (zijkanaal), of niets van de route
// toegestaan. Het oordeel komt in de gin-context (voor PasResiduToe, FilterLijst, FilterEen).
func BeoordeelREST(c *gin.Context, b *toegang.Bundel, meta model.TypeMeta, vol bool) (*Oordeel, error) {
	beeld := afbeelder.REST(meta, vol, c.Request.URL.Query())
	v := verzoekUit(c)
	ss := b.SubschemaVoor(v)
	o := &Oordeel{Beeld: beeld}

	for _, p := range beeld.Paden {
		if p.Gebruik != afbeelder.GebruikFilter {
			continue
		}
		if !ss.BeslisMet(v, p.Pad).Toegestaan || (p.Eigen != p.Pad && !ss.BeslisMet(v, p.Eigen).Toegestaan) {
			return nil, &Weigering{Reden: "filter op " + p.Plek}
		}
	}

	besluiten := make(map[string]toegang.Uitkomst, len(beeld.Paden))
	inhoud, iets := false, false
	for _, p := range beeld.Paden {
		if p.Gebruik != afbeelder.GebruikLezen {
			continue
		}
		inhoud = true
		u := uitkomstVan(ss, p)
		besluiten[p.Pad+"|"+p.Eigen] = u
		switch u {
		case toegang.Voorwaardelijk:
			iets = true
			o.voorwaardelijk = append(o.voorwaardelijk, p.Pad)
			if p.Eigen != p.Pad {
				o.voorwaardelijk = append(o.voorwaardelijk, p.Eigen)
			}
		case toegang.Toegestaan:
			iets = true
		case toegang.Geweigerd:
			if o.geweigerd == nil {
				o.geweigerd = map[string]bool{}
			}
			o.geweigerd[p.Pad] = true
		}
	}
	route := ""
	if len(beeld.Wortels) > 0 {
		route = beeld.Wortels[0].Naam
	}
	if inhoud && !iets {
		return nil, &Weigering{Reden: "niets van " + route + " is toegestaan"}
	}
	if !inhoud && !magTypeVoor(b, v, meta, Prefix(meta)) {
		// Alleen technische kolommen (bv. de platte rij van een entiteit): het bestaan van de
		// records mag alleen blijken als het subject er iets van zou mogen zien.
		return nil, &Weigering{Reden: "niets van " + route + " is toegestaan"}
	}
	o.volledig = len(beeld.Onbekend) == 0
	o.berekenResidu(b, v, beeld, besluiten)
	if !inhoud || meta.Metatype != model.MetatypeEntiteit {
		o.residuVoorBestaan(b, v, meta)
	}
	c.Set(oordeelGinSleutel, o)
	return o, nil
}

func oordeelUitGin(c *gin.Context) *Oordeel {
	if c == nil {
		return nil
	}
	o, _ := c.Get(oordeelGinSleutel)
	uit, _ := o.(*Oordeel)
	return uit
}

// PasResiduToe voegt het residu van de entiteit als WHERE aan een lijst-query toe (ook aan de
// telling) en meldt dat in de gin-context. Zonder oordeel, residu of vertaling blijft de query
// zoals hij was en blijft het vangnet per record beslissen.
func PasResiduToe(c *gin.Context, query *bun.SelectQuery, meta model.TypeMeta, peil *time.Time) *bun.SelectQuery {
	o := oordeelUitGin(c)
	if o == nil || ResiduNaarSQL == nil {
		return query
	}
	f, ok := o.Residu(meta.Typenaam)
	if !ok {
		return query
	}
	met, err := ResiduNaarSQL(query, meta, f, peil)
	if err != nil {
		log.Printf("toegang: residu voor %s niet naar SQL (%v); snoeien per record blijft", meta.Typenaam, err)
		return query
	}
	c.Set(residuGinSleutel, meta.Typenaam)
	return met
}

// residuDekt: na een toegepast, dekkend residu is elk record op de voorwaardelijke paden van
// deze entiteit toegestaan; het snoeien per record hoeft daar niet meer over te beslissen.
func residuDekt(c *gin.Context, meta model.TypeMeta) bool {
	o := oordeelUitGin(c)
	if o == nil || !o.volledig {
		return false
	}
	r, ok := o.residu[meta.Typenaam]
	return ok && r.dekt && c.GetString(residuGinSleutel) == meta.Typenaam
}

// WeigerFout schrijft het antwoord bij een fout uit BeoordeelREST: 403 met de reden.
func WeigerFout(c *gin.Context, err error) {
	reden := ""
	if w, ok := err.(*Weigering); ok {
		reden = w.Reden
	}
	c.JSON(403, gin.H{"error": "geen toegang volgens het actieve toegangsbeleid", "reden": reden})
}
