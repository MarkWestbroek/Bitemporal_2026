package afbeelder

// rest.go — de afbeelder voor de REST-leesroutes (plan 2026-11-07 stap A'). Een REST-verzoek
// heeft geen selectieset: /full/<padnaam> geeft de hele subboom van de entiteit, de platte
// route /<padnaam> de rijen van één type. De paden volgen dus uit de route en het model, niet
// uit het verzoek; alleen filter.<kolom> en sort komen uit de querystring (gebruik filter:
// filteren of sorteren op wat je niet mag zien is een zijkanaal).

import (
	"net/url"
	"reflect"
	"strings"
	"sync"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
)

var (
	indexMu sync.Mutex
	index   *modelpad.Index
)

// modelIndex geeft de padindex, één keer gebouwd (reflectie over de MetaRegistry is duur; de
// registry verandert niet binnen een proces). Kent de index de entiteit niet — tests
// registreren types na het bouwen — dan wordt hij opnieuw gebouwd.
func modelIndex(entiteit string) *modelpad.Index {
	indexMu.Lock()
	defer indexMu.Unlock()
	if index == nil {
		index = modelpad.Bouw(modelpad.StandaardOpties)
	}
	if _, ok := index.Zoek(entiteit); !ok {
		index = modelpad.Bouw(modelpad.StandaardOpties)
	}
	return index
}

// REST beeldt een leesroute af op modelpaden.
//
//   - vol (GET /full/<padnaam>[/:id]): alle eigen paden van de entiteit — velden, GE's en
//     relaties met hun velden en materiële tijd — zonder doorkijk, plus per relatie de
//     weergavenaam van de doel-entiteit die de API in elk relatie-item zet (contextpad
//     Entiteit.rol.weergavenaam, eigen pad Doel.weergavenaam).
//   - plat (GET /<padnaam>[/:id]): de JSON-kolommen van de rij van dit type (ook een hub,
//     _Data, _Aanvang of _Einde), afgebeeld met modelpad.VanType.
//
// Wortel.Typenaam is de entiteit waaronder het type valt (voor het residu op de lijst-query).
// Onbekend: kolommen die niet op een pad afbeelden (fail-closed voor de PEP).
func REST(meta model.TypeMeta, vol bool, query url.Values) *Verzoekbeeld {
	b := &Verzoekbeeld{Handeling: "bekijken"}
	route := "/" + meta.Padnaam
	if vol {
		route = "/full/" + meta.Padnaam
	}
	pre := modelpad.PrefixVanType(meta.Typenaam)
	if pre == "" {
		b.Wortels = []Wortel{{Naam: route}}
		b.Onbekend = append(b.Onbekend, route)
		return b
	}
	ent, _, _ := modelpad.Ontleed(pre)
	b.Wortels = []Wortel{{Naam: route, Typenaam: ent}}

	// De paden van de route zelf hangen alleen van het type af: één keer bepalen, daarna
	// kopiëren (de index doorlopen kost ~30 µs en 100 kB per aanroep).
	sleutel := meta.Typenaam
	if vol {
		sleutel += "|vol"
	}
	if basis, ok := restBasis.Load(sleutel); ok {
		for _, p := range basis.([]Pad) {
			b.voeg(p)
		}
	} else {
		restPaden(b, meta, vol, pre, route)
		restBasis.Store(sleutel, append([]Pad(nil), b.Paden...))
	}

	// Zijkanaal: filteren of sorteren op een kolom raakt die kolom.
	kolommen := []string{}
	for sleutel := range query {
		if strings.HasPrefix(sleutel, "filter.") {
			kolommen = append(kolommen, strings.TrimPrefix(sleutel, "filter."))
		}
	}
	if s := strings.TrimSpace(query.Get("sort")); s != "" {
		kolommen = append(kolommen, s)
	}
	for _, naam := range kolommen {
		pad, rol := modelpad.VanType(meta.Typenaam, naam)
		switch rol {
		case modelpad.RolVeld:
			b.voeg(Pad{Pad: pad, Eigen: pad, Gebruik: GebruikFilter, Plek: route + "?" + naam})
		case modelpad.RolTechnisch:
		default:
			b.Onbekend = append(b.Onbekend, route+"?"+naam)
		}
	}
	return b
}

// restBasis: per type (en vol/plat) de paden van de route, zonder querystring.
var restBasis sync.Map

// restPaden vult het beeld met de paden van de route (zie REST).
func restPaden(b *Verzoekbeeld, meta model.TypeMeta, vol bool, pre, route string) {
	if vol {
		for _, v := range modelIndex(meta.Typenaam).Alle() {
			if v.Entiteit != meta.Typenaam || v.Doorkijk {
				continue
			}
			switch v.Soort {
			case modelpad.SoortGroep:
				b.voeg(Pad{Pad: v.Pad, Eigen: v.Pad, Gebruik: GebruikGroep, Plek: v.Pad})
			case modelpad.SoortVeld:
				b.voeg(Pad{Pad: v.Pad, Eigen: v.Pad, Gebruik: GebruikLezen, Plek: v.Pad})
			}
		}
		for _, child := range meta.OnderliggendeGegevenselementen {
			kind, ok := model.MetaRegistry.GetTypeMeta(child.Doeltype)
			if !ok || kind.Metatype != model.MetatypeRelatie {
				continue
			}
			doel, ok := model.MetaRegistry.GetTypeMeta(model.DoelTypenaamVanRelatie(kind))
			if !ok {
				continue
			}
			rol := child.JSONRolnaam
			if rol == "" {
				rol = child.Rolnaam
			}
			pad := pre + modelpad.Scheider + rol + modelpad.Scheider + "weergavenaam"
			b.voeg(Pad{Pad: pad, Eigen: doel.Typenaam + modelpad.Scheider + "weergavenaam", Gebruik: GebruikLezen, Plek: pad})
		}
	} else {
		for _, naam := range jsonKolommen(meta) {
			pad, rol := modelpad.VanType(meta.Typenaam, naam)
			switch rol {
			case modelpad.RolVeld:
				b.voeg(Pad{Pad: pad, Eigen: pad, Gebruik: GebruikLezen, Plek: route + "." + naam})
			case modelpad.RolTechnisch, modelpad.RolGroep, modelpad.RolNavigatie:
				// identiteit en formele tijd gaan mee met de inhoud; collecties staan niet in een platte rij
			default:
				b.Onbekend = append(b.Onbekend, route+"."+naam)
			}
		}
	}
}

var (
	tijdType  = reflect.TypeOf(time.Time{})
	datumType = reflect.TypeOf(model.Date{})
)

// jsonKolommen geeft de JSON-namen van de scalaire velden van de rij van dit type, in
// structvolgorde: wat een platte route per record teruggeeft (collecties en geneste
// representaties niet).
func jsonKolommen(meta model.TypeMeta) []string {
	fabriek := meta.DBFactory
	if fabriek == nil {
		fabriek = meta.Factory
	}
	if fabriek == nil {
		return nil
	}
	t := reflect.TypeOf(fabriek())
	for t != nil && t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	if t == nil || t.Kind() != reflect.Struct {
		return nil
	}
	var uit []string
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		if f.PkgPath != "" || f.Anonymous {
			continue
		}
		naam := strings.TrimSpace(strings.Split(f.Tag.Get("json"), ",")[0])
		if naam == "-" {
			continue
		}
		if naam == "" {
			naam = strings.ToLower(f.Name)
		}
		ft := f.Type
		for ft.Kind() == reflect.Ptr {
			ft = ft.Elem()
		}
		switch ft.Kind() {
		case reflect.Slice, reflect.Array, reflect.Map:
			continue
		case reflect.Struct:
			if ft != tijdType && ft != datumType {
				continue
			}
		}
		uit = append(uit, naam)
	}
	return uit
}
