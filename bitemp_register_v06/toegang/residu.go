package toegang

// residu.go — het residu van een beslissing (plan 2026-11-07 "Toegangsspraak rechtstreeks
// uitvoeren", stap C). Beslis evalueert een pad voor één record; Residu evalueert hetzelfde
// pad gedeeltelijk: alles wat van subject, aanvraag en peilmoment afhangt wordt uitgerekend,
// wat van de betrokkene (het record) afhangt blijft staan als formule. De PEP geeft die
// formule aan de databaselaag, die er een WHERE van maakt (dynql/residu.go) — dan komen
// alleen records terug die het beleid toestaat, en kloppen telling en paginering.
//
// Drieweg. De PDP rekent met waar / onwaar / onbepaald (een onbekende waarde van de
// betrokkene). Een toestemming geldt alleen bij waar; een verbod geldt bij alles behalve
// onwaar (fail-closed). Een formule heeft daarom geen "niet" op de vergelijkingen: elk
// atoom draagt de polariteit waarin hij moet gelden (Zeker = waar: er is een waarde die
// voldoet; Zeker = onwaar: er is een bekende waarde en geen enkele voldoet). Een onbekende
// of lege waarde maakt geen van beide waar — precies de drieweg van de PDP.
//
// Wat hier als constante uitkomt (en dus geen vangnet per record nodig heeft): een
// Bestaat-vraag (nog geen PIP: altijd onbepaald, zoals in evalueer), een onbekende
// aanvraagsleutel, een onbekende operator, en een voorwaarde over een pad dat niet van de
// betrokkene zelf is. Zodra een PIP aangesloten wordt, moet Bestaat hier onvertaalbaar
// worden. Onvertaalbaar (de PEP houdt het vangnet aan): twee velden van de betrokkene in
// één vergelijking, een tekstoperator (begint met, eindigt op, bevat), xof met een veld van
// de betrokkene.

import (
	"fmt"
	"strings"
	"time"
)

// FormuleSoort is de knoopsoort van een Formule.
type FormuleSoort string

const (
	FormuleWaar          FormuleSoort = "waar"
	FormuleOnwaar        FormuleSoort = "onwaar"
	FormuleEn            FormuleSoort = "en"
	FormuleOf            FormuleSoort = "of"
	FormuleNiet          FormuleSoort = "niet" // alleen uit eerste-geldt ("geen eerdere toestemming gold")
	FormuleAtoom         FormuleSoort = "atoom"
	FormuleOnvertaalbaar FormuleSoort = "onvertaalbaar"
)

// Formule is het residu: een booleaanse formule over atomen (vergelijkingen van een veld van
// de betrokkene met bekende waarden), of een constante, of onvertaalbaar.
type Formule struct {
	Soort FormuleSoort
	Delen []Formule // en, of (≥ 2), niet (1)
	Atoom *Atoom
	Reden string // onvertaalbaar: waarom
}

// Polariteit van een atoom.
const (
	ZekerWaar   = "waar"
	ZekerOnwaar = "onwaar"
)

// Atoom is één vergelijking van een veld van de betrokkene.
type Atoom struct {
	Pad string // absoluut registerpad van het veld van de betrokkene
	// Op: eq, lt, gt, lteq, gteq (Waarden: één), in (Waarden: n, leeg = nooit waar),
	// tussen (Waarden: ondergrens, bovengrens; inclusief), isBekend en isOnbekend (geen Waarden).
	Op      string
	Waarden []any
	// Zeker: ZekerWaar — het record heeft een waarde die de vergelijking waar maakt;
	// ZekerOnwaar — het record heeft een bekende waarde en geen enkele maakt haar waar.
	// Voor isBekend betekent ZekerOnwaar: geen bekende, niet-lege waarde (de PDP geeft daar
	// onwaar, niet onbepaald). isOnbekend komt alleen als ZekerWaar voor: het record heeft
	// het pad, en geen bekende, niet-lege waarde.
	Zeker string
}

// Waar en Onwaar zijn de constante formules.
var (
	Waar   = Formule{Soort: FormuleWaar}
	Onwaar = Formule{Soort: FormuleOnwaar}
)

// Onvertaalbaar maakt een formule die niet naar SQL kan; de reden is voor de logregel.
func Onvertaalbaar(reden string) Formule { return Formule{Soort: FormuleOnvertaalbaar, Reden: reden} }

// Constant geeft de waarde van een constante formule (ok=false voor al het andere).
func (f Formule) Constant() (waarde, ok bool) {
	switch f.Soort {
	case FormuleWaar:
		return true, true
	case FormuleOnwaar:
		return false, true
	}
	return false, false
}

// IsOnvertaalbaar: de formule kan niet naar SQL.
func (f Formule) IsOnvertaalbaar() bool { return f.Soort == FormuleOnvertaalbaar }

// En vereenvoudigt: waar valt weg, onwaar wint van alles (ook van onvertaalbaar — de PDP
// geeft bij en-met-onwaar ook onwaar, wat de rest ook is), geneste en's worden plat.
func En(delen ...Formule) Formule {
	var uit []Formule
	reden, onvertaalbaar := "", false
	for _, d := range delen {
		switch d.Soort {
		case FormuleWaar:
			continue
		case FormuleOnwaar:
			return Onwaar
		case FormuleOnvertaalbaar:
			if !onvertaalbaar {
				onvertaalbaar, reden = true, d.Reden
			}
		case FormuleEn:
			uit = append(uit, d.Delen...)
		default:
			uit = append(uit, d)
		}
	}
	uit = ontdubbel(uit)
	if onvertaalbaar {
		return Onvertaalbaar(reden)
	}
	switch len(uit) {
	case 0:
		return Waar
	case 1:
		return uit[0]
	}
	return Formule{Soort: FormuleEn, Delen: uit}
}

// Of vereenvoudigt: onwaar valt weg, waar wint van alles, geneste of's worden plat.
func Of(delen ...Formule) Formule {
	var uit []Formule
	reden, onvertaalbaar := "", false
	for _, d := range delen {
		switch d.Soort {
		case FormuleOnwaar:
			continue
		case FormuleWaar:
			return Waar
		case FormuleOnvertaalbaar:
			if !onvertaalbaar {
				onvertaalbaar, reden = true, d.Reden
			}
		case FormuleOf:
			uit = append(uit, d.Delen...)
		default:
			uit = append(uit, d)
		}
	}
	uit = ontdubbel(uit)
	if onvertaalbaar {
		return Onvertaalbaar(reden)
	}
	switch len(uit) {
	case 0:
		return Onwaar
	case 1:
		return uit[0]
	}
	return Formule{Soort: FormuleOf, Delen: uit}
}

// ontdubbel laat gelijke delen (zelfde canonieke schrijfwijze) één keer staan, zodat het
// residu van twee velden onder dezelfde regel één atoom is.
func ontdubbel(delen []Formule) []Formule {
	if len(delen) < 2 {
		return delen
	}
	gezien := make(map[string]bool, len(delen))
	uit := delen[:0]
	for _, d := range delen {
		s := d.String()
		if gezien[s] {
			continue
		}
		gezien[s] = true
		uit = append(uit, d)
	}
	return uit
}

// Niet ontkent een formule (alleen nodig voor eerste-geldt).
func Niet(f Formule) Formule {
	switch f.Soort {
	case FormuleWaar:
		return Onwaar
	case FormuleOnwaar:
		return Waar
	case FormuleOnvertaalbaar:
		return f
	case FormuleNiet:
		return f.Delen[0]
	}
	return Formule{Soort: FormuleNiet, Delen: []Formule{f}}
}

// String geeft een canonieke schrijfwijze, voor logregels en om residu's te vergelijken.
func (f Formule) String() string {
	switch f.Soort {
	case FormuleWaar:
		return "waar"
	case FormuleOnwaar:
		return "onwaar"
	case FormuleOnvertaalbaar:
		return "onvertaalbaar(" + f.Reden + ")"
	case FormuleNiet:
		return "¬" + f.Delen[0].String()
	case FormuleEn, FormuleOf:
		sep := " ∧ "
		if f.Soort == FormuleOf {
			sep = " ∨ "
		}
		delen := make([]string, len(f.Delen))
		for i, d := range f.Delen {
			delen[i] = d.String()
		}
		return "(" + strings.Join(delen, sep) + ")"
	case FormuleAtoom:
		if f.Atoom == nil {
			return "?"
		}
		a := f.Atoom
		s := a.Pad + " " + a.Op
		if len(a.Waarden) > 0 {
			s += " " + fmt.Sprint(a.Waarden)
		}
		return s + " [" + a.Zeker + "]"
	}
	return "?"
}

func atoom(pad, op string, waarden []any, zeker string) Formule {
	return Formule{Soort: FormuleAtoom, Atoom: &Atoom{Pad: pad, Op: op, Waarden: waarden, Zeker: zeker}}
}

// deel is een gedeeltelijk geëvalueerde voorwaarde: de formule waaronder hij zeker waar is
// en die waaronder hij zeker onwaar is (beide onwaar = onbepaald).
type deel struct{ w, o Formule }

var (
	deelWaar      = deel{Waar, Onwaar}
	deelOnwaar    = deel{Onwaar, Waar}
	deelOnbepaald = deel{Onwaar, Onwaar}
)

func deelOnvertaalbaar(reden string) deel { return deel{Onvertaalbaar(reden), Onvertaalbaar(reden)} }

func vanDrieweg(d drieweg) deel {
	switch d {
	case waar:
		return deelWaar
	case onwaar:
		return deelOnwaar
	}
	return deelOnbepaald
}

// isBetrokkene: de term is een veld van het record.
func isBetrokkene(t *Term) bool {
	if t == nil {
		return false
	}
	switch t.Anker {
	case "betrokkene", "gegevens":
		return true
	case "":
		return t.Pad != ""
	}
	return false
}

func bevatBetrokkene(vw Voorwaarde) bool {
	for _, lijst := range [][]Voorwaarde{vw.En, vw.Of, vw.Xof} {
		for _, d := range lijst {
			if bevatBetrokkene(d) {
				return true
			}
		}
	}
	if isBetrokkene(vw.Links) || isBetrokkene(vw.Rechts) || isBetrokkene(vw.Rechts2) {
		return true
	}
	for i := range vw.Lijst {
		if isBetrokkene(&vw.Lijst[i]) {
			return true
		}
	}
	return false // een term in Bestaat telt niet: die vraag is hoe dan ook onbepaald
}

// partieel evalueert een voorwaarde zover het kan zonder record.
func partieel(vw Voorwaarde, v Verzoek) deel {
	if !bevatBetrokkene(vw) {
		return vanDrieweg(evalueer(vw, v))
	}
	switch {
	case vw.En != nil:
		ws, os := make([]Formule, 0, len(vw.En)), make([]Formule, 0, len(vw.En))
		for _, d := range vw.En {
			p := partieel(d, v)
			ws, os = append(ws, p.w), append(os, p.o)
		}
		return deel{En(ws...), Of(os...)}
	case vw.Of != nil:
		ws, os := make([]Formule, 0, len(vw.Of)), make([]Formule, 0, len(vw.Of))
		for _, d := range vw.Of {
			p := partieel(d, v)
			ws, os = append(ws, p.w), append(os, p.o)
		}
		return deel{Of(ws...), En(os...)}
	case vw.Xof != nil:
		return deelOnvertaalbaar("xof met een veld van de betrokkene")
	case vw.Links != nil:
		return vergelijkPartieel(vw, v)
	}
	return deelOnbepaald
}

var spiegel = map[string]string{"eq": "eq", "neq": "neq", "lt": "gt", "gt": "lt", "lteq": "gteq", "gteq": "lteq"}

// vergelijkPartieel is vergelijk (pdp.go) met de betrokkene als onbekende. De regels daar
// bepalen de vorm hier: bij meerdere waarden geldt "één voldoet", behalve bij "is niet"
// (alle moeten verschillen, en alleen de eerste rechterwaarde telt).
func vergelijkPartieel(vw Voorwaarde, v Verzoek) deel {
	op := vw.Op
	switch op {
	case "isBekend", "isOnbekend":
		if !isBetrokkene(vw.Links) {
			return vanDrieweg(evalueer(vw, v))
		}
		pad := vw.Links.Pad
		if pad == "" {
			if op == "isBekend" {
				return deelOnwaar // onbekend voor de PDP → ok=false → onwaar
			}
			return deelOnbepaald
		}
		if op == "isBekend" {
			return deel{atoom(pad, "isBekend", nil, ZekerWaar), atoom(pad, "isBekend", nil, ZekerOnwaar)}
		}
		return deel{atoom(pad, "isOnbekend", nil, ZekerWaar), atoom(pad, "isBekend", nil, ZekerWaar)}
	}

	var veld, bron *Term // veld van de betrokkene; bron van de bekende waarde(n)
	gespiegeld := false
	switch {
	case isBetrokkene(vw.Links):
		if isBetrokkene(vw.Rechts) || isBetrokkene(vw.Rechts2) {
			return deelOnvertaalbaar("vergelijking van twee velden van de betrokkene")
		}
		for i := range vw.Lijst {
			if isBetrokkene(&vw.Lijst[i]) {
				return deelOnvertaalbaar("veld van de betrokkene in de lijst van " + op)
			}
		}
		veld, bron = vw.Links, vw.Rechts
	case isBetrokkene(vw.Rechts) && spiegel[op] != "":
		if op == "neq" {
			// De PDP vergelijkt alleen met de eerste waarde van de betrokkene; "één voldoet"
			// klopt dan niet voor een meervoudig veld.
			return deelOnvertaalbaar("is niet met het veld van de betrokkene rechts")
		}
		veld, bron, op, gespiegeld = vw.Rechts, vw.Links, spiegel[op], true
	default:
		return deelOnvertaalbaar("veld van de betrokkene aan de rechterkant van " + op)
	}
	pad := veld.Pad
	if pad == "" {
		return deelOnbepaald
	}

	switch op {
	case "isAnyOf":
		var vals []any
		for i := range vw.Lijst {
			w, ok := waarden(&vw.Lijst[i], v)
			if !ok {
				return deelOnbepaald
			}
			vals = append(vals, w...)
		}
		if len(vals) == 0 {
			return deelOnwaar
		}
		return deel{atoom(pad, "in", vals, ZekerWaar), atoom(pad, "in", vals, ZekerOnwaar)}
	case "tussen":
		lo, ok1 := waarden(vw.Rechts, v)
		hi, ok2 := waarden(vw.Rechts2, v)
		if !ok1 || !ok2 || len(lo) == 0 || len(hi) == 0 {
			return deelOnbepaald
		}
		grenzen := []any{lo[0], hi[0]}
		return deel{atoom(pad, "tussen", grenzen, ZekerWaar), atoom(pad, "tussen", grenzen, ZekerOnwaar)}
	case "eq", "neq", "lt", "gt", "lteq", "gteq":
		vals, ok := waarden(bron, v)
		if !ok || len(vals) == 0 {
			return deelOnbepaald
		}
		switch op {
		case "neq":
			if !gespiegeld {
				vals = vals[:1]
			}
			ws, os := make([]Formule, 0, len(vals)), make([]Formule, 0, len(vals))
			for _, x := range vals {
				ws = append(ws, atoom(pad, "eq", []any{x}, ZekerOnwaar))
				os = append(os, atoom(pad, "eq", []any{x}, ZekerWaar))
			}
			return deel{En(ws...), Of(os...)}
		case "eq":
			if len(vals) == 1 {
				return deel{atoom(pad, "eq", vals, ZekerWaar), atoom(pad, "eq", vals, ZekerOnwaar)}
			}
			return deel{atoom(pad, "in", vals, ZekerWaar), atoom(pad, "in", vals, ZekerOnwaar)}
		}
		ws, os := make([]Formule, 0, len(vals)), make([]Formule, 0, len(vals))
		for _, x := range vals {
			ws = append(ws, atoom(pad, op, []any{x}, ZekerWaar))
			os = append(os, atoom(pad, op, []any{x}, ZekerOnwaar))
		}
		return deel{Of(ws...), En(os...)}
	}
	if operatoren[op] {
		return deelOnvertaalbaar("tekstoperator " + op)
	}
	return deelOnbepaald // onbekende operator: de PDP geeft onbepaald
}

// Residu geeft de formule waaronder het subject deze handeling op dit pad mag uitvoeren,
// gegeven de waarden van het record. Waar = toegestaan voor elk record, Onwaar = voor geen
// enkel, Onvertaalbaar = beslis per record (vangnet). Met een record ingevuld volgens de
// drieweg van de atomen geeft de formule dezelfde uitkomst als Beslis.
func (b *Bundel) Residu(v Verzoek, pad string) Formule {
	if len(b.delen) > 0 {
		d := b.deelVoor(pad)
		if d == nil {
			return Waar
		}
		return d.Residu(v, pad)
	}
	if !b.Omvat(pad) {
		return Waar // buiten de reikwijdte: dit beleid filtert niets
	}
	moment := v.Peilmoment
	if moment.IsZero() {
		moment = time.Now()
	}
	if !b.isGeldigOp(moment.Format("2006-01-02")) {
		return Onwaar
	}
	std := Onwaar
	if b.Standaard == "toestaan" {
		std = Waar
	}
	var toe, geenVerbod []Formule
	pass := Waar // eerste-geldt: geen eerdere regel gold
	var eerste []Formule
	for _, r := range b.regelsVoor(v.Handeling, pad) {
		if !subjectVoldoet(r.Subject, v.Subject) {
			continue
		}
		d := deelWaar
		if r.Voorwaarden != nil {
			d = partieel(*r.Voorwaarden, v)
		}
		if b.Conflict == "eerste-geldt" {
			if r.Effect == "verbieden" {
				pass = En(pass, d.o) // het verbod geldt niet alleen als het zeker onwaar is
			} else {
				eerste = append(eerste, En(pass, d.w))
				pass = En(pass, Niet(d.w)) // onwaar of onbepaald: overgeslagen
			}
			continue
		}
		if r.Effect == "verbieden" {
			geenVerbod = append(geenVerbod, d.o)
		} else {
			toe = append(toe, d.w)
		}
	}
	if b.Conflict == "eerste-geldt" {
		return Of(append(eerste, En(pass, std))...)
	}
	if b.Conflict == "toestemming-wint" {
		return Of(Of(toe...), En(En(geenVerbod...), std))
	}
	return En(En(geenVerbod...), Of(append(toe, std)...)) // verbod-wint
}
