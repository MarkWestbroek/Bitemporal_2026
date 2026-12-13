package dynql

// residu.go — het residu van het toegangsbeleid als WHERE op de lijst-query (plan 2026-11-07
// stap C). De PEP (pep.BeoordeelGraphQL) laat per entiteit een toegang.Formule achter: de
// voorwaarde waaronder een record iets zichtbaars heeft, met alleen nog velden van de
// betrokkene als onbekenden. Hier wordt elk atoom één EXISTS over de keten van tabellen van
// de entiteit naar dat veld — dezelfde vorm als het filter-argument (filter.go), ook door een
// relatie heen (NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk: woonlocatie
// → locatie → gebiedsligging → gemeentedeel → wijkaanduiding + data).
//
// Drieweg in SQL. Een atoom met Zeker = waar wordt EXISTS(record met een waarde die voldoet);
// met Zeker = onwaar wordt EXISTS(record met een bekende waarde) AND NOT EXISTS(record met een
// waarde die voldoet). Zo valt een ontbrekende of NULL-waarde aan geen van beide kanten —
// de drieweg van de PDP (toegang/residu.go). Tekst vergelijkt de PDP hoofdletterongevoelig
// en zonder randspaties; hier dus LOWER(TRIM(kolom)). Ordening (<, >, tussen) alleen op
// getallen, datums en tijdstippen: tekstordening verschilt per collatie van die van de PDP,
// en is dus onvertaalbaar (het vangnet per record blijft dan aan).

import (
	"context"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/uptrace/bun"
)

// De REST-handlers (package handlers) kunnen dynql niet importeren; zij krijgen de vertaling
// via pep.ResiduNaarSQL (stap E').
func init() { pep.ResiduNaarSQL = pasResiduToe }

// residuVraag: een leesresolver vraagt de dbLader (lader.go) het residu van één entiteit als
// WHERE op de query te zetten. Sinds de Lader-naad (main, 18-11-2026) bouwt de resolver de
// query niet meer zelf; de vraag gaat via de context, het antwoord (toegepast of niet) komt in
// dezelfde vraag terug. Een eigen lader (de façade) kent de vraag niet: dan blijft toegepast
// onwaar en beslist het vangnet per record, zoals bij een residu dat niet naar SQL kan.
type residuVraag struct {
	typenaam  string
	formule   toegang.Formule
	toegepast bool
	mislukt   bool
}

type residuVraagSleutel struct{}

// metResiduVraag zet de vraag in de context als het oordeel van de PEP voor dit type een
// residu heeft; anders blijft de context zoals hij was (vraag nil).
func metResiduVraag(ctx context.Context, typenaam string) (context.Context, *residuVraag) {
	f, ok := pep.ResiduVoor(ctx, typenaam)
	if !ok {
		return ctx, nil
	}
	r := &residuVraag{typenaam: typenaam, formule: f}
	return context.WithValue(ctx, residuVraagSleutel{}, r), r
}

// naLaden geeft de context voor het snoeien: met de melding dat het residu als WHERE op elke
// query van de lader stond (pep.MetResiduToegepast), zodat een dekkend residu het beslissen
// per record overbodig maakt.
func (r *residuVraag) naLaden(ctx context.Context) context.Context {
	if r == nil || !r.toegepast || r.mislukt {
		return ctx
	}
	return pep.MetResiduToegepast(ctx, r.typenaam)
}

// metLeesResidu zet het gevraagde residu op een query van de dbLader (alleen voor het type van
// de vraag). Niet te vertalen: de query blijft zoals hij was en de vraag meldt dat.
func metLeesResidu(ctx context.Context, query *bun.SelectQuery, meta model.TypeMeta, moment time.Time) *bun.SelectQuery {
	r, _ := ctx.Value(residuVraagSleutel{}).(*residuVraag)
	if r == nil || r.typenaam != meta.Typenaam {
		return query
	}
	met, err := pasResiduToe(query, meta, r.formule, &moment)
	if err != nil {
		if !r.mislukt {
			log.Printf("toegang: residu voor %s niet naar SQL (%v); snoeien per record blijft", meta.Typenaam, err)
		}
		r.mislukt = true
		return query
	}
	r.toegepast = true
	return met
}

// pasResiduToe voegt de formule als WHERE aan de lijst-query toe. Een fout betekent: niet
// naar SQL te vertalen; de aanroeper laat dan het vangnet per record aan.
func pasResiduToe(query *bun.SelectQuery, meta model.TypeMeta, f toegang.Formule, peil *time.Time) (*bun.SelectQuery, error) {
	if f.Soort == toegang.FormuleWaar {
		return query, nil
	}
	if meta.Metatype != model.MetatypeEntiteit {
		return pasResiduToeViaEntiteit(query, meta, f, peil)
	}
	def := filterDefVoor(meta)
	if def == nil {
		return nil, fmt.Errorf("residu: %s heeft geen filterbare velden", meta.Typenaam)
	}
	b := &filterBouwer{peil: peil}
	cond, err := b.residu(def, f)
	if err != nil {
		return nil, err
	}
	return query.Where(cond, b.args...), nil
}

// pasResiduToeViaEntiteit: het residu op een query van een onderdeel (GE-hub, _Data, relatie,
// aanvang/einde). De formule gaat over paden van de hoofdentiteit; een rij van het onderdeel
// blijft als zijn entiteit eraan voldoet (13-12-2026). Zo geven de routes van de onderdelen
// (bv. /simulatie_run_kenmerken, /simulatie_run_draaide_op) niet meer de id's van alle rijen,
// en werkt ook een voorwaarde met een relatie terug, die per record niet te beslissen is.
func pasResiduToeViaEntiteit(query *bun.SelectQuery, meta model.TypeMeta, f toegang.Formule, peil *time.Time) (*bun.SelectQuery, error) {
	ent, ok := model.MetaRegistry.GetBovenliggendeEntiteitMeta(meta.Typenaam)
	if !ok || meta.EntiteitIDKolom == "" {
		return nil, fmt.Errorf("residu: %s heeft geen bovenliggende entiteit", meta.Typenaam)
	}
	def := filterDefVoor(ent)
	if def == nil {
		return nil, fmt.Errorf("residu: %s heeft geen filterbare velden", ent.Typenaam)
	}
	if f.Soort == toegang.FormuleOnwaar {
		return query.Where("FALSE"), nil
	}
	b := &filterBouwer{peil: peil}
	cond, err := b.residu(def, f)
	if err != nil {
		return nil, err
	}
	pk := ent.IDKolom
	if pk == "" {
		pk = "id"
	}
	// Eerst de koppeling (plaatshouders in tekstvolgorde), dan de conditie met haar argumenten.
	args := []any{bun.Ident(ent.Tabelnaam), bun.Ident(def.alias), bun.Ident(def.alias), bun.Ident(pk), bun.Ident(meta.EntiteitIDKolom)}
	args = append(args, b.args...)
	return query.Where("EXISTS (SELECT 1 FROM ? AS ? WHERE ?.? = ?TableAlias.? AND "+cond+")", args...), nil
}

// residu zet een formule om in een SQL-conditie met ?-plaatshouders (b.args).
func (b *filterBouwer) residu(def *filterDef, f toegang.Formule) (string, error) {
	switch f.Soort {
	case toegang.FormuleWaar:
		return "TRUE", nil
	case toegang.FormuleOnwaar:
		return "FALSE", nil
	case toegang.FormuleEn, toegang.FormuleOf:
		sep := " AND "
		if f.Soort == toegang.FormuleOf {
			sep = " OR "
		}
		delen := make([]string, 0, len(f.Delen))
		for _, d := range f.Delen {
			s, err := b.residu(def, d)
			if err != nil {
				return "", err
			}
			delen = append(delen, s)
		}
		return "(" + strings.Join(delen, sep) + ")", nil
	case toegang.FormuleNiet:
		if len(f.Delen) != 1 {
			return "", fmt.Errorf("residu: niet zonder deel")
		}
		s, err := b.residu(def, f.Delen[0])
		if err != nil {
			return "", err
		}
		return "NOT (" + s + ")", nil
	case toegang.FormuleAtoom:
		if f.Atoom == nil {
			return "", fmt.Errorf("residu: leeg atoom")
		}
		return b.atoom(def, *f.Atoom)
	}
	return "", fmt.Errorf("residu: onvertaalbaar: %s", f.Reden)
}

// residuStap is één hub in de keten van de entiteit naar het veld.
type residuStap struct {
	kind        *filterKind
	viaEntiteit *model.TypeMeta // doel-entiteit waaronder deze hub hangt (doorkijk); nil anders
	sub         bool            // sub-hub (aanvang/einde) van de vorige hub: zelfde entiteit_id + rel_id
	// omgekeerd: een relatie terug (`gerelateerde_<padnaam>`, 13-12-2026). kind is dan de
	// relatie-hub van de bron-entiteit naar deze entiteit; bron is die bron-entiteit. Alleen als
	// eerste stap: de relatierij wijst met zijn secundaire kolom naar het record.
	omgekeerd bool
	bron      *model.TypeMeta
}

// omgekeerdPrefix: zo heet een relatie terug in GraphQL en in een registerpad (modelpad.VanType).
const omgekeerdPrefix = "gerelateerde_"

// omgekeerdeRelatie zoekt de relatie van een bron-entiteit (met deze padnaam) naar doel. Precies
// één: bij twee relaties tussen dezelfde entiteiten is "gerelateerde_<bron>" niet eenduidig.
func omgekeerdeRelatie(doel model.TypeMeta, bronPadnaam string) (rel, bron model.TypeMeta, err error) {
	n := 0
	for _, m := range model.MetaRegistry {
		if m.Metatype != model.MetatypeRelatie || m.SecondaireEntiteitIDKolom == "" {
			continue
		}
		if !strings.EqualFold(model.DoelTypenaamVanRelatie(m), doel.Typenaam) {
			continue
		}
		b, ok := model.MetaRegistry.GetBovenliggendeEntiteitMeta(m.Typenaam)
		if !ok {
			continue
		}
		p := b.Padnaam
		if p == "" {
			p = b.Veldnaam
		}
		if !strings.EqualFold(p, bronPadnaam) {
			continue
		}
		rel, bron = m, b
		n++
	}
	switch n {
	case 0:
		return rel, bron, fmt.Errorf("residu: geen relatie van %q naar %s", bronPadnaam, doel.Typenaam)
	case 1:
		return rel, bron, nil
	}
	return rel, bron, fmt.Errorf("residu: meer relaties van %q naar %s; %s%s is niet eenduidig", bronPadnaam, doel.Typenaam, omgekeerdPrefix, bronPadnaam)
}

// residuDoel is het opgeloste pad: de keten en het veld aan het eind.
type residuDoel struct {
	stappen []residuStap
	veld    filterVeld
}

func zoekKind(meta model.TypeMeta, rol string) (model.OnderliggendGegevenselement, bool) {
	for _, child := range meta.OnderliggendeGegevenselementen {
		r := child.JSONRolnaam
		if r == "" {
			r = child.Rolnaam
		}
		if strings.EqualFold(r, rol) || strings.EqualFold(child.Rolnaam, rol) {
			return child, true
		}
	}
	return model.OnderliggendGegevenselement{}, false
}

func zoekVeld(velden map[string]filterVeld, naam string) (filterVeld, bool) {
	if v, ok := velden[naam]; ok {
		return v, true
	}
	for k, v := range velden {
		if strings.EqualFold(k, naam) {
			return v, true
		}
	}
	return filterVeld{}, false
}

// residuDoel lost een registerpad op naar tabellen en kolom, door relaties heen.
func (b *filterBouwer) residuDoel(def *filterDef, pad string) (*residuDoel, error) {
	ent, tussen, laatste := modelpad.Ontleed(pad)
	if !strings.EqualFold(ent, def.meta.Typenaam) {
		return nil, fmt.Errorf("residu: pad %s hoort niet bij %s", pad, def.meta.Typenaam)
	}
	if laatste == "" {
		return nil, fmt.Errorf("residu: pad %s is geen veld", pad)
	}
	if len(tussen) == 0 {
		v, ok := zoekVeld(def.eigen, laatste)
		if !ok {
			return nil, fmt.Errorf("residu: veld %s onbekend of niet filterbaar", pad)
		}
		return &residuDoel{veld: v}, nil
	}
	cur := def.meta
	var stappen []residuStap
	for i, rol := range tussen {
		if strings.HasPrefix(strings.ToLower(rol), omgekeerdPrefix) {
			// Relatie terug: alleen vanaf de entiteit zelf, en niet als laatste stap.
			if i != 0 {
				return nil, fmt.Errorf("residu: %s alleen direct onder de entiteit (pad %s)", rol, pad)
			}
			if i == len(tussen)-1 {
				return nil, fmt.Errorf("residu: pad %s eindigt op een relatie terug", pad)
			}
			rel, bron, err := omgekeerdeRelatie(cur, rol[len(omgekeerdPrefix):])
			if err != nil {
				return nil, err
			}
			relKind := &filterKind{hubMeta: rel}
			stappen = append(stappen, residuStap{kind: relKind, omgekeerd: true, bron: &bron})
			cur = bron
			continue
		}
		child, ok := zoekKind(cur, rol)
		if !ok {
			return nil, fmt.Errorf("residu: %s heeft geen onderdeel %q (pad %s)", cur.Typenaam, rol, pad)
		}
		kind := filterKindVoor(child.Doeltype)
		if kind == nil {
			return nil, fmt.Errorf("residu: %s heeft geen filterbare kolommen (pad %s)", child.Doeltype, pad)
		}
		stap := residuStap{kind: kind}
		if i > 0 && !stappen[len(stappen)-1].omgekeerd {
			if cur.Metatype == model.MetatypeEntiteit {
				via := cur
				stap.viaEntiteit = &via
			} else {
				stap.sub = true
			}
		}
		stappen = append(stappen, stap)
		if i == len(tussen)-1 {
			break
		}
		if _, ok := zoekKind(kind.hubMeta, tussen[i+1]); ok {
			cur = kind.hubMeta // aanvang/einde van deze hub
			continue
		}
		if kind.hubMeta.Metatype == model.MetatypeRelatie {
			if kind.hubMeta.SecondaireEntiteitIDKolom == "" {
				return nil, fmt.Errorf("residu: relatie %s zonder verwijskolom (pad %s)", kind.hubMeta.Typenaam, pad)
			}
			doel, ok := model.MetaRegistry.GetTypeMeta(model.DoelTypenaamVanRelatie(kind.hubMeta))
			if !ok || doel.Metatype != model.MetatypeEntiteit {
				return nil, fmt.Errorf("residu: doel van relatie %s onbekend (pad %s)", kind.hubMeta.Typenaam, pad)
			}
			cur = doel
			continue
		}
		return nil, fmt.Errorf("residu: %s heeft geen onderdeel %q (pad %s)", kind.hubMeta.Typenaam, tussen[i+1], pad)
	}
	v, ok := zoekVeld(stappen[len(stappen)-1].kind.velden, laatste)
	if !ok {
		return nil, fmt.Errorf("residu: veld %s onbekend of niet filterbaar", pad)
	}
	return &residuDoel{stappen: stappen, veld: v}, nil
}

// open bouwt "EXISTS (SELECT 1 FROM … WHERE … AND actief" over de keten, zonder sluithaak,
// en geeft de alias waarop het veld staat. De aanroeper voegt " AND <conditie>)" toe; de
// conditie moet ná deze aanroep gebouwd worden (de ?-argumenten staan in tekstvolgorde).
func (b *filterBouwer) open(def *filterDef, d *residuDoel) (sql string, veldAlias string) {
	var w strings.Builder
	w.WriteString("EXISTS (SELECT 1 FROM ")
	var eerste, vorige, vorigeEnt string
	var vorigeHub, vorigeEntMeta model.TypeMeta
	laatste := len(d.stappen) - 1
	for i, s := range d.stappen {
		hub := s.kind.hubMeta
		b.aantal++
		h := fmt.Sprintf("r%d", b.aantal)
		switch {
		case i == 0 && s.omgekeerd:
			// Relatie terug: de relatierij wijst met zijn secundaire kolom naar het record (zie de
			// WHERE onderaan); de bron-entiteit moet actief zijn.
			w.WriteString(b.arg(bun.Ident(hub.Tabelnaam)) + " AS " + b.arg(bun.Ident(h)))
			eerste = h
			e := fmt.Sprintf("e%d", b.aantal)
			fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s",
				b.arg(bun.Ident(s.bron.Tabelnaam)), b.arg(bun.Ident(e)),
				b.kol(e, s.bron.IDKolom), b.kol(h, hub.EntiteitIDKolom),
				b.actief(e))
			vorigeEnt, vorigeEntMeta = e, *s.bron
		case i == 0:
			w.WriteString(b.arg(bun.Ident(hub.Tabelnaam)) + " AS " + b.arg(bun.Ident(h)))
			eerste = h
		case d.stappen[i-1].omgekeerd:
			// Na een relatie terug: een onderdeel van de bron-entiteit (al gejoind).
			fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s",
				b.arg(bun.Ident(hub.Tabelnaam)), b.arg(bun.Ident(h)),
				b.kol(h, hub.EntiteitIDKolom), b.kol(vorigeEnt, vorigeEntMeta.IDKolom),
				b.actief(h))
		case s.sub:
			fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s = %s AND %s",
				b.arg(bun.Ident(hub.Tabelnaam)), b.arg(bun.Ident(h)),
				b.kol(h, hub.EntiteitIDKolom), b.kol(vorige, vorigeHub.EntiteitIDKolom),
				b.kol(h, "rel_id"), b.kol(vorige, "rel_id"),
				b.actief(h))
		default: // doorkijk: eerst de doel-entiteit, dan haar hub
			ent := *s.viaEntiteit
			e := fmt.Sprintf("e%d", b.aantal)
			fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s",
				b.arg(bun.Ident(ent.Tabelnaam)), b.arg(bun.Ident(e)),
				b.kol(e, ent.IDKolom), b.kol(vorige, vorigeHub.SecondaireEntiteitIDKolom),
				b.actief(e))
			fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s",
				b.arg(bun.Ident(hub.Tabelnaam)), b.arg(bun.Ident(h)),
				b.kol(h, hub.EntiteitIDKolom), b.kol(e, ent.IDKolom),
				b.actief(h))
		}
		if i == laatste {
			veldAlias = h
			if d.veld.opData && s.kind.dataMeta != nil {
				da := h + "d"
				fmt.Fprintf(&w, " JOIN %s AS %s ON %s = %s AND %s = %s AND %s",
					b.arg(bun.Ident(s.kind.dataMeta.Tabelnaam)), b.arg(bun.Ident(da)),
					b.kol(da, hub.EntiteitIDKolom), b.kol(h, hub.EntiteitIDKolom),
					b.kol(da, hub.IDKolom), b.kol(h, hub.IDKolom),
					b.actief(da))
				veldAlias = da
			}
		}
		vorige, vorigeHub = h, hub
	}
	koppel := d.stappen[0].kind.hubMeta.EntiteitIDKolom
	if d.stappen[0].omgekeerd {
		koppel = d.stappen[0].kind.hubMeta.SecondaireEntiteitIDKolom
	}
	fmt.Fprintf(&w, " WHERE %s = %s AND %s",
		b.kol(eerste, koppel), b.kol(def.alias, def.meta.IDKolom),
		b.actief(eerste))
	return w.String(), veldAlias
}

// atoom vertaalt één atoom naar SQL volgens de drieweg (zie de kop van dit bestand).
func (b *filterBouwer) atoom(def *filterDef, a toegang.Atoom) (string, error) {
	d, err := b.residuDoel(def, a.Pad)
	if err != nil {
		return "", err
	}
	cond, err := b.residuConditie(d.veld, a)
	if err != nil {
		return "", err
	}
	bekend := func(alias string) string {
		if d.veld.soort == soortTekst {
			return "(" + b.kol(alias, d.veld.kolom) + " IS NOT NULL AND TRIM(" + b.kol(alias, d.veld.kolom) + ") <> '')"
		}
		return b.kol(alias, d.veld.kolom) + " IS NOT NULL"
	}
	// Veld op de entiteit zelf: geen keten, het record is de rij.
	if len(d.stappen) == 0 {
		al := def.alias
		switch a.Op {
		case "isBekend":
			if a.Zeker == toegang.ZekerOnwaar {
				return "NOT " + bekend(al), nil
			}
			return bekend(al), nil
		case "isOnbekend":
			return "NOT " + bekend(al), nil
		}
		if a.Zeker == toegang.ZekerOnwaar {
			return "(" + b.kol(al, d.veld.kolom) + " IS NOT NULL AND NOT (" + cond(al) + "))", nil
		}
		return cond(al), nil
	}
	switch a.Op {
	case "isBekend":
		o, al := b.open(def, d)
		s := o + " AND " + bekend(al) + ")"
		if a.Zeker == toegang.ZekerOnwaar {
			return "NOT " + s, nil
		}
		return s, nil
	case "isOnbekend":
		o1, _ := b.open(def, d)
		o2, al := b.open(def, d)
		return "(" + o1 + ") AND NOT " + o2 + " AND " + bekend(al) + ")", nil
	}
	if a.Zeker == toegang.ZekerOnwaar {
		o1, al1 := b.open(def, d)
		s1 := o1 + " AND " + b.kol(al1, d.veld.kolom) + " IS NOT NULL)"
		o2, al2 := b.open(def, d)
		return "(" + s1 + " AND NOT " + o2 + " AND " + cond(al2) + "))", nil
	}
	o, al := b.open(def, d)
	return o + " AND " + cond(al) + ")", nil
}

// residuConditie geeft de veldconditie als functie van de alias (de ?-argumenten worden pas
// bij aanroep toegevoegd, in tekstvolgorde). Fout = onvertaalbaar voor dit kolomtype.
func (b *filterBouwer) residuConditie(veld filterVeld, a toegang.Atoom) (func(alias string) string, error) {
	tekst := veld.soort == soortTekst
	kol := func(alias string) string {
		k := b.kol(alias, veld.kolom)
		if tekst && len(veld.enumWaarden) == 0 {
			return "LOWER(TRIM(" + k + "))"
		}
		return k
	}
	waarde := func(x any) (any, error) { return residuWaarde(veld, x) }
	switch a.Op {
	case "isBekend", "isOnbekend":
		return func(string) string { return "TRUE" }, nil
	case "eq":
		if len(a.Waarden) != 1 {
			return nil, fmt.Errorf("residu: eq verwacht één waarde")
		}
		w, err := waarde(a.Waarden[0])
		if err != nil {
			return nil, err
		}
		if w == nil {
			return func(string) string { return "FALSE" }, nil // enum: geen passende waarde
		}
		return func(al string) string { return kol(al) + " = " + b.arg(w) }, nil
	case "in":
		lijst := make([]any, 0, len(a.Waarden))
		for _, x := range a.Waarden {
			w, err := waarde(x)
			if err != nil {
				return nil, err
			}
			if w != nil {
				lijst = append(lijst, w)
			}
		}
		if len(lijst) == 0 {
			return func(string) string { return "FALSE" }, nil
		}
		return func(al string) string { return kol(al) + " IN (" + b.arg(bun.In(lijst)) + ")" }, nil
	case "lt", "gt", "lteq", "gteq":
		if tekst || veld.soort == soortWaarheid {
			return nil, fmt.Errorf("residu: ordening (%s) op een %s-kolom is onvertaalbaar", a.Op, soortNaam(veld.soort))
		}
		if len(a.Waarden) != 1 {
			return nil, fmt.Errorf("residu: %s verwacht één waarde", a.Op)
		}
		w, err := waarde(a.Waarden[0])
		if err != nil {
			return nil, err
		}
		teken := map[string]string{"lt": "<", "gt": ">", "lteq": "<=", "gteq": ">="}[a.Op]
		return func(al string) string { return kol(al) + " " + teken + " " + b.arg(w) }, nil
	case "tussen":
		if tekst || veld.soort == soortWaarheid {
			return nil, fmt.Errorf("residu: tussen op een %s-kolom is onvertaalbaar", soortNaam(veld.soort))
		}
		if len(a.Waarden) != 2 {
			return nil, fmt.Errorf("residu: tussen verwacht twee grenzen")
		}
		lo, err := waarde(a.Waarden[0])
		if err != nil {
			return nil, err
		}
		hi, err := waarde(a.Waarden[1])
		if err != nil {
			return nil, err
		}
		return func(al string) string {
			return "(" + kol(al) + " >= " + b.arg(lo) + " AND " + kol(al) + " <= " + b.arg(hi) + ")"
		}, nil
	}
	return nil, fmt.Errorf("residu: operator %q onvertaalbaar", a.Op)
}

func soortNaam(s filterSoort) string {
	switch s {
	case soortTekst:
		return "tekst"
	case soortGeheel:
		return "geheel"
	case soortDecimaal:
		return "decimaal"
	case soortWaarheid:
		return "waarheid"
	case soortDatum:
		return "datum"
	case soortTijdstip:
		return "tijdstip"
	}
	return "onbekend"
}

// residuWaarde zet een beleidswaarde om naar het kolomtype, zoals de PDP vergelijkt: tekst
// hoofdletterongevoelig en zonder randspaties (een enum op zijn eigen schrijfwijze, nil als
// geen enum-waarde past), getallen numeriek, datums en tijdstippen als zodanig. Past de
// waarde niet bij het type, dan is de vergelijking onvertaalbaar.
func residuWaarde(veld filterVeld, x any) (any, error) {
	switch veld.soort {
	case soortTekst:
		s := strings.ToLower(strings.TrimSpace(tekstVan(x)))
		if len(veld.enumWaarden) == 0 {
			return s, nil
		}
		for _, e := range veld.enumWaarden {
			if strings.ToLower(strings.TrimSpace(e)) == s {
				return e, nil
			}
		}
		return nil, nil
	case soortGeheel, soortDecimaal:
		switch n := x.(type) {
		case float64:
			return n, nil
		case float32:
			return float64(n), nil
		case int:
			return float64(n), nil
		case int64:
			return float64(n), nil
		case string:
			f, err := strconv.ParseFloat(strings.TrimSpace(n), 64)
			if err != nil {
				return nil, fmt.Errorf("residu: %q is geen getal voor kolom %s", n, veld.kolom)
			}
			return f, nil
		}
		return nil, fmt.Errorf("residu: %v is geen getal voor kolom %s", x, veld.kolom)
	case soortWaarheid:
		switch v := x.(type) {
		case bool:
			return v, nil
		case string:
			switch strings.ToLower(strings.TrimSpace(v)) {
			case "true", "waar", "ja":
				return true, nil
			case "false", "onwaar", "nee":
				return false, nil
			}
		}
		return nil, fmt.Errorf("residu: %v is geen waarheidswaarde voor kolom %s", x, veld.kolom)
	case soortDatum:
		s := strings.TrimSpace(tekstVan(x))
		if t, ok := x.(time.Time); ok {
			s = t.Format("2006-01-02")
		}
		if _, err := time.Parse("2006-01-02", s); err != nil {
			return nil, fmt.Errorf("residu: %q is geen datum voor kolom %s", s, veld.kolom)
		}
		return s, nil
	case soortTijdstip:
		if t, ok := x.(time.Time); ok {
			return t, nil
		}
		s := strings.TrimSpace(tekstVan(x))
		t, err := time.Parse(time.RFC3339, s)
		if err != nil {
			return nil, fmt.Errorf("residu: %q is geen tijdstip voor kolom %s", s, veld.kolom)
		}
		return t, nil
	}
	return nil, fmt.Errorf("residu: kolomtype van %s onbekend", veld.kolom)
}

func tekstVan(x any) string {
	switch s := x.(type) {
	case nil:
		return ""
	case string:
		return s
	case fmt.Stringer:
		return s.String()
	}
	return fmt.Sprint(x)
}
