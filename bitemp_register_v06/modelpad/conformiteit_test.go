package modelpad_test

// Conformiteitstoets (plan 2026-11-07 stap D): elk veld dat GraphQL en OAS tonen, beeldt af op
// een pad dat de modelpad-index kent — of is technisch, een groep of navigatie. Zo blijven de
// vier notaties (Studio/bundel, GraphQL, OAS, CEL) op hetzelfde element uitkomen.

import (
	"sort"
	"strings"
	"testing"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/dynql"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
	"github.com/graphql-go/graphql"
)

type toets struct {
	ix        *modelpad.Index
	onbekend  []string
	nietInIdx []string
}

func (t *toets) veld(bron, typenaam, naam string) {
	pad, rol := modelpad.VanType(typenaam, naam)
	switch rol {
	case modelpad.RolTechnisch:
		return
	case modelpad.RolOnbekend:
		t.onbekend = append(t.onbekend, bron+" "+typenaam+"."+naam)
		return
	}
	if _, ok := t.ix.Zoek(pad); !ok {
		t.nietInIdx = append(t.nietInIdx, bron+" "+typenaam+"."+naam+" → "+pad+" ("+string(rol)+")")
	}
}

func (t *toets) rapporteer(tt *testing.T) {
	sort.Strings(t.onbekend)
	sort.Strings(t.nietInIdx)
	if len(t.onbekend) > 0 {
		tt.Errorf("%d veld(en) zonder pad (modelpad.VanType kent ze niet):\n  %s", len(t.onbekend), strings.Join(t.onbekend, "\n  "))
	}
	if len(t.nietInIdx) > 0 {
		tt.Errorf("%d pad(en) die de index niet kent:\n  %s", len(t.nietInIdx), strings.Join(t.nietInIdx, "\n  "))
	}
}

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

func TestConformGraphQL(t *testing.T) {
	types := dynql.BuildOutputTypes()
	naarTypenaam := map[string]string{}
	for typenaam, obj := range types {
		naarTypenaam[obj.Name()] = typenaam
	}
	ix := modelpad.Bouw(modelpad.StandaardOpties)
	tc := &toets{ix: ix}
	n := 0
	for typenaam, obj := range types {
		if _, ok := model.MetaRegistry.GetTypeMeta(typenaam); !ok {
			continue
		}
		for naam, def := range obj.Fields() {
			n++
			tc.veld("graphql", typenaam, naam)
			// Een genest objecttype moet zelf ook een registertype zijn (anders is het een
			// bouwsteen als Wijziging/Registratie, en die heeft geen pad).
			if sub := objectVan(def.Type); sub != nil {
				if _, ok := naarTypenaam[sub.Name()]; !ok && sub.Name() != "Wijziging" && sub.Name() != "Registratie" {
					tc.onbekend = append(tc.onbekend, "graphql "+typenaam+"."+naam+" → objecttype "+sub.Name()+" zonder registertype")
				}
			}
		}
	}
	if n == 0 {
		t.Skip("geen GraphQL-types")
	}
	tc.rapporteer(t)
}

func TestConformOAS(t *testing.T) {
	ix := modelpad.Bouw(modelpad.StandaardOpties)
	tc := &toets{ix: ix}
	n := 0
	for _, domein := range handlers.BeschikbareDomeinen() {
		doc := handlers.GenereerOpenAPIDocument(domein)
		comp, _ := doc["components"].(map[string]any)
		schemas, _ := comp["schemas"].(map[string]any)
		for naam, s := range schemas {
			schema, _ := s.(map[string]any)
			typenaam := strings.TrimSuffix(naam, "Full")
			if _, ok := model.MetaRegistry.GetTypeMeta(typenaam); !ok {
				continue
			}
			for _, props := range eigenschappen(schema) {
				for veld := range props {
					n++
					tc.veld("oas:"+domein, typenaam, veld)
				}
			}
		}
	}
	if n == 0 {
		t.Skip("geen OAS-schema's")
	}
	tc.rapporteer(t)
}

// eigenschappen geeft de properties van een schema, ook uit allOf-delen.
func eigenschappen(schema map[string]any) []map[string]any {
	var uit []map[string]any
	if p, ok := schema["properties"].(map[string]any); ok {
		uit = append(uit, p)
	}
	if delen, ok := schema["allOf"].([]map[string]any); ok {
		for _, d := range delen {
			uit = append(uit, eigenschappen(d)...)
		}
	}
	if delen, ok := schema["allOf"].([]any); ok {
		for _, d := range delen {
			if m, ok := d.(map[string]any); ok {
				uit = append(uit, eigenschappen(m)...)
			}
		}
	}
	return uit
}

// Elk veldpad uit de index moet via de CEL-notatie (binnen zijn entiteit, met de rolnamen van
// het model) terugkomen op hetzelfde pad: zo zijn afleidingsregels en beleidspaden uitwisselbaar.
func TestConformCEL(t *testing.T) {
	ix := modelpad.Bouw(modelpad.Opties{RelatieDiepte: 0, MetAfgeleid: true})
	var fout []string
	for _, v := range ix.Velden() {
		if v.Doorkijk {
			continue
		}
		rest := strings.TrimPrefix(v.Pad, v.Entiteit+modelpad.Scheider)
		pad, ok := modelpad.VanCEL(v.Entiteit, rest)
		if !ok || pad != v.Pad {
			fout = append(fout, v.Pad+" → "+pad)
		}
	}
	sort.Strings(fout)
	if len(fout) > 0 {
		t.Errorf("%d veldpad(en) komen via CEL niet op zichzelf uit:\n  %s", len(fout), strings.Join(fout, "\n  "))
	}
}
