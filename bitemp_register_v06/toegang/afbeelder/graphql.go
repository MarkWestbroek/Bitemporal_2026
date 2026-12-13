package afbeelder

import (
	"fmt"
	"strconv"
	"strings"
	"sync"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
	"github.com/graphql-go/graphql"
	"github.com/graphql-go/graphql/language/ast"
	"github.com/graphql-go/graphql/language/parser"
)

// GraphQL beeldt een GraphQL-document af op een verzoekbeeld, aan de hand van het schema
// (voor de objecttypen achter elke selectie) en de MetaRegistry (voor de paden).
//
//   - rootvelden: full_<padnaam>, <padnaam>, full_<padnaam>_list → de entiteit; registratie(s)
//     en introspectie (__schema, __type) zijn geen registerdata en krijgen Typenaam "";
//   - een veld → modelpad.VanType(typenaam, veld): veld (lezen), groep (afdalen),
//     navigatie (een andere entiteit; via een relatie loopt het contextpad door — doorkijk —
//     anders begint het opnieuw bij die entiteit), technisch (niets);
//   - aliassen tellen niet (het veld telt), fragmenten en inline fragments worden gevolgd,
//     variabelen worden in argumenten ingevuld;
//   - het filter-argument is een zijkanaal: elke sleutel erin is een pad met gebruik "filter".
//
// Een document met een mutatie geeft Handeling "wijzigen"; de velden van de mutatie zelf worden
// (nog) niet afgebeeld — het schrijfpad is fase 2 van het plan van 12-10.
func GraphQL(schema *graphql.Schema, document string, variabelen map[string]any, operationName string) (*Verzoekbeeld, error) {
	doc, err := parser.Parse(parser.ParseParams{Source: document})
	if err != nil {
		return nil, err
	}
	return GraphQLAST(schema, doc, variabelen, operationName)
}

// gqlStaat bewaart wat SnoeiGraphQL nodig heeft om het document te herschrijven: de gekozen
// operatie, de fragmenten en per AST-veld de paden die het in zijn context(en) kreeg.
type gqlStaat struct {
	doc        *ast.Document
	operatie   *ast.OperationDefinition
	fragmenten map[string]*ast.FragmentDefinition
	knopen     map[*ast.Field][]Pad
}

// GraphQLAST is GraphQL op een al geparsed document (de handler parset één keer en geeft
// dezelfde AST daarna aan graphql.Execute).
func GraphQLAST(schema *graphql.Schema, doc *ast.Document, variabelen map[string]any, operationName string) (*Verzoekbeeld, error) {
	fragmenten := map[string]*ast.FragmentDefinition{}
	var operaties []*ast.OperationDefinition
	for _, def := range doc.Definitions {
		switch d := def.(type) {
		case *ast.FragmentDefinition:
			if d.Name != nil {
				fragmenten[d.Name.Value] = d
			}
		case *ast.OperationDefinition:
			operaties = append(operaties, d)
		}
	}
	var op *ast.OperationDefinition
	switch {
	case len(operaties) == 0:
		return nil, fmt.Errorf("document bevat geen operatie")
	case operationName != "":
		for _, o := range operaties {
			if o.Name != nil && o.Name.Value == operationName {
				op = o
			}
		}
		if op == nil {
			return nil, fmt.Errorf("operatie %q niet gevonden", operationName)
		}
	case len(operaties) == 1:
		op = operaties[0]
	default:
		return nil, fmt.Errorf("meerdere operaties zonder operationName")
	}

	w := &wandelaar{schema: schema, fragmenten: fragmenten, variabelen: variabelen, beeld: &Verzoekbeeld{
		gql: &gqlStaat{doc: doc, operatie: op, fragmenten: fragmenten, knopen: map[*ast.Field][]Pad{}},
	}}
	var wortel *graphql.Object
	switch op.Operation {
	case ast.OperationTypeMutation:
		w.beeld.Handeling = "wijzigen"
		wortel = schema.MutationType()
	default:
		w.beeld.Handeling = "bekijken"
		wortel = schema.QueryType()
	}
	if wortel == nil || op.SelectionSet == nil {
		return w.beeld, nil
	}
	for _, sel := range w.selecties(op.SelectionSet, wortel) {
		w.wortel(sel, wortel)
	}
	return w.beeld, nil
}

type wandelaar struct {
	schema     *graphql.Schema
	fragmenten map[string]*ast.FragmentDefinition
	variabelen map[string]any
	beeld      *Verzoekbeeld
}

// noteer voegt het pad toe aan het beeld én onthoudt bij welk AST-veld het hoort.
func (w *wandelaar) noteer(f *ast.Field, p Pad) {
	w.beeld.voeg(p)
	w.beeld.gql.knopen[f] = append(w.beeld.gql.knopen[f], p)
}

// selecties vlakt fragment spreads en inline fragments uit tot velden.
func (w *wandelaar) selecties(set *ast.SelectionSet, obj *graphql.Object) []*ast.Field {
	if set == nil {
		return nil
	}
	var uit []*ast.Field
	for _, sel := range set.Selections {
		switch s := sel.(type) {
		case *ast.Field:
			uit = append(uit, s)
		case *ast.FragmentSpread:
			if s.Name != nil {
				if f, ok := w.fragmenten[s.Name.Value]; ok {
					uit = append(uit, w.selecties(f.SelectionSet, obj)...)
				}
			}
		case *ast.InlineFragment:
			uit = append(uit, w.selecties(s.SelectionSet, obj)...)
		}
	}
	return uit
}

func veldnaam(f *ast.Field) string {
	if f == nil || f.Name == nil {
		return ""
	}
	return f.Name.Value
}

func plek(ouder string, f *ast.Field) string {
	n := veldnaam(f)
	if f.Alias != nil && f.Alias.Value != "" {
		n = f.Alias.Value + ":" + n
	}
	if ouder == "" {
		return n
	}
	return ouder + "." + n
}

// wortel behandelt één rootveld van de operatie.
func (w *wandelaar) wortel(f *ast.Field, root *graphql.Object) {
	naam := veldnaam(f)
	if strings.HasPrefix(naam, "__") {
		w.beeld.Wortels = append(w.beeld.Wortels, Wortel{Naam: naam})
		return
	}
	def := root.Fields()[naam]
	if def == nil {
		w.beeld.Onbekend = append(w.beeld.Onbekend, plek("", f))
		return
	}
	args := w.argumenten(f)
	obj := objectVan(def.Type)
	typenaam := typenaamVan(obj)
	w.beeld.Wortels = append(w.beeld.Wortels, Wortel{Naam: naam, Typenaam: typenaam, Args: args})
	if obj == nil {
		return
	}
	if typenaam == "" {
		// Bouwstenen buiten het register (Registratie, Wijziging, …): wel afdalen voor
		// geneste registertypen, maar zonder pad voor deze velden zelf.
		w.afdalen(f, obj, "", "", plek("", f))
		return
	}
	pre := modelpad.PrefixVanType(typenaam)
	w.noteer(f, Pad{Pad: pre, Eigen: pre, Gebruik: GebruikGroep, Plek: plek("", f)})
	if filter, ok := args["filter"]; ok {
		w.filter(filter, typenaam, pre, plek("", f)+".filter")
	}
	w.afdalen(f, obj, typenaam, pre, plek("", f))
}

// afdalen loopt de selectieset van een objecttype af. `context` is het contextpad (prefix van
// het type in het verzoek, met doorkijk); "" buiten het register.
func (w *wandelaar) afdalen(f *ast.Field, obj *graphql.Object, typenaam, context, ouderPlek string) {
	for _, sel := range w.selecties(f.SelectionSet, obj) {
		naam := veldnaam(sel)
		hier := plek(ouderPlek, sel)
		if strings.HasPrefix(naam, "__") {
			continue
		}
		def := obj.Fields()[naam]
		if def == nil {
			w.beeld.Onbekend = append(w.beeld.Onbekend, hier)
			continue
		}
		sub := objectVan(def.Type)
		if typenaam == "" {
			// Buiten het register: een genest registertype is een nieuwe wortel in de context.
			if sub != nil {
				if tn := typenaamVan(sub); tn != "" {
					pre := modelpad.PrefixVanType(tn)
					w.noteer(sel, Pad{Pad: pre, Eigen: pre, Gebruik: GebruikGroep, Plek: hier})
					w.afdalen(sel, sub, tn, pre, hier)
				} else {
					w.afdalen(sel, sub, "", "", hier)
				}
			}
			continue
		}
		eigenPad, rol := modelpad.VanType(typenaam, naam)
		switch rol {
		case modelpad.RolTechnisch:
			continue
		case modelpad.RolVeld:
			w.noteer(sel, Pad{Pad: context + "." + laatsteSegment(eigenPad), Eigen: eigenPad, Gebruik: GebruikLezen, Plek: hier})
		case modelpad.RolGroep:
			// "data" valt samen met het hubpad: zelfde context, zelfde type-prefix.
			ctx := context
			if staart := strings.TrimPrefix(eigenPad, modelpad.PrefixVanType(typenaam)); staart != "" {
				ctx = context + staart
			}
			w.noteer(sel, Pad{Pad: ctx, Eigen: eigenPad, Gebruik: GebruikGroep, Plek: hier})
			if sub != nil {
				w.afdalen(sel, sub, typenaamVan(sub), ctx, hier)
			}
		case modelpad.RolNavigatie:
			if sub == nil {
				continue
			}
			doel := typenaamVan(sub)
			if doel == "" {
				doel = eigenPad
			}
			eigen := modelpad.PrefixVanType(doel)
			meta, _ := model.MetaRegistry.GetTypeMeta(typenaam)
			ctx := eigen // omgekeerde of afgeleide relatie: de context begint opnieuw bij die entiteit
			if meta.Metatype == model.MetatypeRelatie {
				ctx = context // doorkijk: het contextpad loopt door, zonder segment voor de entiteit
			}
			w.noteer(sel, Pad{Pad: ctx, Eigen: eigen, Gebruik: GebruikGroep, Plek: hier})
			w.afdalen(sel, sub, doel, ctx, hier)
		default:
			w.beeld.Onbekend = append(w.beeld.Onbekend, hier)
			if sub != nil {
				w.afdalen(sel, sub, typenaamVan(sub), context, hier)
			}
		}
	}
}

// filter loopt het filter-argument af: sleutels zijn velden (gebruik filter) of GE-rollen
// (afdalen); and/or/not zijn combinatoren.
func (w *wandelaar) filter(waarde any, typenaam, context, plek string) {
	switch v := waarde.(type) {
	case []any:
		for i, x := range v {
			w.filter(x, typenaam, context, fmt.Sprintf("%s[%d]", plek, i))
		}
	case map[string]any:
		for sleutel, x := range v {
			switch sleutel {
			case "and", "or", "not":
				w.filter(x, typenaam, context, plek+"."+sleutel)
				continue
			}
			eigenPad, rol := modelpad.VanType(typenaam, sleutel)
			switch rol {
			case modelpad.RolVeld:
				w.beeld.voeg(Pad{Pad: context + "." + laatsteSegment(eigenPad), Eigen: eigenPad, Gebruik: GebruikFilter, Plek: plek + "." + sleutel})
			case modelpad.RolGroep:
				ctx := context + strings.TrimPrefix(eigenPad, modelpad.PrefixVanType(typenaam))
				w.beeld.voeg(Pad{Pad: ctx, Eigen: eigenPad, Gebruik: GebruikGroep, Plek: plek + "." + sleutel})
				if kind := kindType(typenaam, sleutel); kind != "" {
					w.filter(x, kind, ctx, plek+"."+sleutel)
				}
			case modelpad.RolTechnisch:
				// id-filters sturen de selectie maar zijn geen beleidspad
			default:
				w.beeld.Onbekend = append(w.beeld.Onbekend, plek+"."+sleutel)
			}
		}
	}
}

// kindType geeft de typenaam van de onderliggende met deze JSON-rolnaam.
func kindType(typenaam, rol string) string {
	meta, ok := model.MetaRegistry.GetTypeMeta(typenaam)
	if !ok {
		return ""
	}
	for _, c := range meta.OnderliggendeGegevenselementen {
		r := c.JSONRolnaam
		if r == "" {
			r = c.Rolnaam
		}
		if strings.EqualFold(r, rol) {
			return c.Doeltype
		}
	}
	return ""
}

func laatsteSegment(pad string) string {
	if i := strings.LastIndex(pad, modelpad.Scheider); i >= 0 {
		return pad[i+1:]
	}
	return pad
}

// argumenten vult de argumenten van een veld in, met variabelen.
func (w *wandelaar) argumenten(f *ast.Field) map[string]any {
	if len(f.Arguments) == 0 {
		return nil
	}
	uit := map[string]any{}
	for _, a := range f.Arguments {
		if a.Name == nil {
			continue
		}
		uit[a.Name.Value] = w.waarde(a.Value)
	}
	return uit
}

func (w *wandelaar) waarde(v ast.Value) any {
	switch x := v.(type) {
	case *ast.Variable:
		if x.Name != nil {
			return w.variabelen[x.Name.Value]
		}
	case *ast.IntValue:
		if n, err := strconv.ParseInt(x.Value, 10, 64); err == nil {
			return n
		}
		return x.Value
	case *ast.FloatValue:
		if n, err := strconv.ParseFloat(x.Value, 64); err == nil {
			return n
		}
		return x.Value
	case *ast.StringValue:
		return x.Value
	case *ast.BooleanValue:
		return x.Value
	case *ast.EnumValue:
		return x.Value
	case *ast.ListValue:
		lijst := make([]any, 0, len(x.Values))
		for _, e := range x.Values {
			lijst = append(lijst, w.waarde(e))
		}
		return lijst
	case *ast.ObjectValue:
		obj := map[string]any{}
		for _, veld := range x.Fields {
			if veld.Name != nil {
				obj[veld.Name.Value] = w.waarde(veld.Value)
			}
		}
		return obj
	}
	return nil
}

// objectVan pelt List/NonNull af tot het objecttype.
func objectVan(t graphql.Type) *graphql.Object {
	for {
		switch x := t.(type) {
		case *graphql.List:
			t = x.OfType
		case *graphql.NonNull:
			t = x.OfType
		case *graphql.Object:
			return x
		default:
			return nil
		}
	}
}

// typenaamVan geeft de typenaam van de MetaRegistry achter een GraphQL-objecttype, of "".
// De objectnaam is de typenaam met alles buiten [A-Za-z0-9_] als underscore (dynql).
func typenaamVan(obj *graphql.Object) string {
	if obj == nil {
		return ""
	}
	objectNamenOnce.Do(func() {
		objectNamen = map[string]string{}
		for typenaam := range model.MetaRegistry {
			objectNamen[objectNaam(typenaam)] = typenaam
		}
	})
	return objectNamen[obj.Name()]
}

var (
	objectNamenOnce sync.Once
	objectNamen     map[string]string // GraphQL-objectnaam → typenaam
)

func objectNaam(typenaam string) string {
	return strings.Map(func(r rune) rune {
		if (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' {
			return r
		}
		return '_'
	}, typenaam)
}
