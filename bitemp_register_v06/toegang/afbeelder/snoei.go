package afbeelder

import (
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
	"github.com/graphql-go/graphql/language/ast"
)

// Snoeier levert de beslissingen waarmee SnoeiGraphQL een document herschrijft. De afbeelder
// kent het beleid niet; de PEP vult de twee functies in vanuit het subschema van de PDP.
type Snoeier struct {
	// Weiger: dit veld (gebruik lezen) is zeker niet toegestaan en verdwijnt uit het document.
	Weiger func(p Pad) bool
	// KanIets: mag er onder deze groep (gebruik groep) mogelijk iets zichtbaar zijn? Alleen
	// gevraagd voor een groep waarin het verzoek uitsluitend technische velden selecteert
	// (id, rel_id, __typename): zonder inhoud valt er niets te snoeien, maar het bestaan van
	// de records mag alleen blijken als het subject er iets van zou mogen zien.
	KanIets func(p Pad) bool
}

// SnoeiGraphQL herschrijft de operatie van het verzoekbeeld (in de AST, ter plekke) tot het
// deel dat het beleid toestaat — vóór de uitvoering, zodat de resolvers niet per record
// hoeven te snoeien (plan 2026-11-07 stap E). Regels, gelijk aan het snoeien op het antwoord
// (pep/filter.go):
//
//   - een veld met gebruik lezen dat Weiger weigert, verdwijnt;
//   - een groep waarvan alle inhoudelijke velden weggesnoeid zijn, verdwijnt (een record
//     zonder zichtbare inhoud wordt ook weggelaten);
//   - een groep waarin alleen technische velden gevraagd waren, blijft als KanIets dat zegt;
//   - een veld in een fragment telt in elke context waarin het fragment gebruikt wordt:
//     geweigerd in één context is weg (conservatief);
//   - velden buiten het register (registraties, introspectie) blijven staan.
//
// weggelaten zijn de rootvelden die verdwenen (voor een melding in het antwoord); leeg = er
// bleef geen rootveld over, dus het verzoek als geheel is niet toegestaan. Alle verwijderde
// selecties staan in Gesnoeid (plek), voor logregels en tests.
func (b *Verzoekbeeld) SnoeiGraphQL(s Snoeier) (weggelaten []string, leeg bool) {
	g := b.gql
	if g == nil || g.operatie == nil || g.operatie.SelectionSet == nil {
		return nil, false
	}
	sn := &snoeier{s: s, g: g, beeld: b, fragmentInhoud: map[string]int{}}
	sn.set(g.operatie.SelectionSet, true)
	// Leeggesnoeide fragmentdefinities zijn ongeldig GraphQL en worden nergens meer gebruikt.
	if g.doc != nil {
		defs := g.doc.Definitions[:0]
		for _, d := range g.doc.Definitions {
			if f, ok := d.(*ast.FragmentDefinition); ok && f.SelectionSet != nil && len(f.SelectionSet.Selections) == 0 {
				continue
			}
			defs = append(defs, d)
		}
		g.doc.Definitions = defs
	}
	return sn.weggelaten, len(g.operatie.SelectionSet.Selections) == 0
}

// Gesnoeid: de selecties (plek) die SnoeiGraphQL verwijderde.
func (b *Verzoekbeeld) Gesnoeid() []string { return b.gesnoeid }

type snoeier struct {
	s              Snoeier
	g              *gqlStaat
	beeld          *Verzoekbeeld
	weggelaten     []string
	fragmentInhoud map[string]int // fragmentnaam → inhoud na snoeien (elk fragment één keer)
}

// set snoeit een selectieset en geeft het aantal inhoudelijke (niet-technische) selecties
// dat overblijft.
func (sn *snoeier) set(set *ast.SelectionSet, root bool) (inhoud int) {
	if set == nil {
		return 0
	}
	over := make([]ast.Selection, 0, len(set.Selections))
	for _, sel := range set.Selections {
		switch x := sel.(type) {
		case *ast.Field:
			if sn.veld(x, root) {
				over = append(over, x)
				if !technisch(x) {
					inhoud++
				}
			}
		case *ast.FragmentSpread:
			n, def := sn.fragment(x)
			if def == nil {
				over = append(over, x) // onbekend fragment: de validatie meldt het
				continue
			}
			if len(def.SelectionSet.Selections) > 0 {
				over = append(over, x)
				inhoud += n
			}
		case *ast.InlineFragment:
			n := sn.set(x.SelectionSet, root)
			if x.SelectionSet != nil && len(x.SelectionSet.Selections) > 0 {
				over = append(over, x)
				inhoud += n
			}
		default:
			over = append(over, sel)
		}
	}
	set.Selections = over
	return inhoud
}

// veld beslist of een veld blijft; het snoeit eerst zijn eigen selectieset.
func (sn *snoeier) veld(f *ast.Field, root bool) bool {
	infos := sn.g.knopen[f]
	groep := false
	for _, p := range infos {
		switch p.Gebruik {
		case GebruikLezen:
			if sn.s.Weiger != nil && sn.s.Weiger(p) {
				sn.weg(f, infos, root)
				return false
			}
		case GebruikGroep:
			groep = true
		}
	}
	if f.SelectionSet == nil {
		return true
	}
	voor := telInhoud(f.SelectionSet, sn.g.fragmenten, map[string]bool{})
	na := sn.set(f.SelectionSet, false)
	if !groep {
		// Buiten het register (registratie { … }) of onbekend: alleen doorgeven wat eronder
		// gebeurde; een leeggesnoeide set zou ongeldig GraphQL zijn.
		if len(f.SelectionSet.Selections) == 0 {
			sn.weg(f, infos, root)
			return false
		}
		return true
	}
	if na == 0 {
		if voor > 0 {
			// Alle inhoud weggesnoeid: niets zichtbaar, dus ook de groep niet.
			sn.weg(f, infos, root)
			return false
		}
		for _, p := range infos {
			if p.Gebruik == GebruikGroep && sn.s.KanIets != nil && !sn.s.KanIets(p) {
				sn.weg(f, infos, root)
				return false
			}
		}
	}
	if len(f.SelectionSet.Selections) == 0 {
		sn.weg(f, infos, root)
		return false
	}
	return true
}

func (sn *snoeier) weg(f *ast.Field, infos []Pad, root bool) {
	naam := plek("", f)
	if len(infos) > 0 && infos[0].Plek != "" {
		naam = infos[0].Plek
	}
	sn.beeld.gesnoeid = append(sn.beeld.gesnoeid, naam)
	if root {
		sn.weggelaten = append(sn.weggelaten, plek("", f))
	}
}

// fragment snoeit een fragmentdefinitie één keer en geeft de overgebleven inhoud.
func (sn *snoeier) fragment(x *ast.FragmentSpread) (int, *ast.FragmentDefinition) {
	if x.Name == nil {
		return 0, nil
	}
	def, ok := sn.g.fragmenten[x.Name.Value]
	if !ok || def.SelectionSet == nil {
		return 0, nil
	}
	if n, klaar := sn.fragmentInhoud[x.Name.Value]; klaar {
		return n, def
	}
	sn.fragmentInhoud[x.Name.Value] = 0 // tegen cycli (de validatie verbiedt ze toch)
	n := sn.set(def.SelectionSet, false)
	sn.fragmentInhoud[x.Name.Value] = n
	return n, def
}

// telInhoud telt de inhoudelijke velden in een selectieset, door fragmenten heen.
func telInhoud(set *ast.SelectionSet, fragmenten map[string]*ast.FragmentDefinition, bezocht map[string]bool) int {
	if set == nil {
		return 0
	}
	n := 0
	for _, sel := range set.Selections {
		switch x := sel.(type) {
		case *ast.Field:
			if !technisch(x) {
				n++
			}
		case *ast.FragmentSpread:
			if x.Name != nil && !bezocht[x.Name.Value] {
				bezocht[x.Name.Value] = true
				if def, ok := fragmenten[x.Name.Value]; ok {
					n += telInhoud(def.SelectionSet, fragmenten, bezocht)
				}
			}
		case *ast.InlineFragment:
			n += telInhoud(x.SelectionSet, fragmenten, bezocht)
		}
	}
	return n
}

// technisch: identiteit, formele tijd en introspectie (__typename) — geen beleidspad.
func technisch(f *ast.Field) bool {
	naam := veldnaam(f)
	return strings.HasPrefix(naam, "__") || modelpad.IsTechnisch(naam)
}
