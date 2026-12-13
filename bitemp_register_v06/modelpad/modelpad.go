// Package modelpad is de ene plek voor de notatie van registerpaden: het adres van een veld
// of groep in het canonieke model, zoals Toegangsspraak, de beleidsbundel, de PEP, CEL
// (afgeleide velden), de Studio-veldenlijst, GraphQL en OAS het allemaal bedoelen.
//
// Notatie (docs/MODELPADEN.md):
//
//		Entiteit(.rol)*.veld        NatuurlijkPersoon.namen.achternaam
//		Entiteit(.rol)*             NatuurlijkPersoon.namen            (een groep: GE of relatie)
//		Entiteit                    NatuurlijkPersoon                  (de entiteit zelf)
//
//	  - het eerste segment is de typenaam van de entiteit (casing van het model);
//	  - elk volgende segment tot het laatste is de JSON-rolnaam waaronder een GE of relatie
//	    onder zijn ouder hangt (`jsonRolnaam`, anders `rolnaam`); het Hub+_Data-niveau `data`
//	    bestaat in een pad niet;
//	  - een relatie mag "doorgekeken" worden: na de rol van de relatie volgen de rollen van de
//	    doel-entiteit, zonder een segment voor die entiteit zelf
//	    (NatuurlijkPersoon.woonlocatie.adressen.straatnaam);
//	  - het laatste segment is de JSON-veldnaam (ook van een afgeleid veld als weergavenaam);
//	  - technische sleutels (id, rel_id, versie, *_id) en de formele tijd (opvoer, afvoer) zijn
//	    geen pad; de materiële tijd wél (NatuurlijkPersoon.aanvang.datum);
//	  - vergelijking is hoofdletterongevoelig per segment; de schrijfwijze van het model wint.
//
// Dit package parseert niets en kent geen protocol: het beantwoordt alleen "welk pad is dit"
// vanuit de MetaRegistry. De afbeelders voor GraphQL en OAS (plan 2026-11-07, stap A) en de
// PEP gebruiken het; de Studio bouwt dezelfde paden in JS (modelpicker/modelTree.js) en de
// conformiteitstoets in modelpad_test.go houdt beide gelijk.
package modelpad

import (
	"reflect"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// Scheider tussen padsegmenten.
const Scheider = "."

// IsTechnisch: sleutels die geen pad zijn maar plumbing — identiteit (id, rel_id, *_id),
// versie en de formele tijd (opvoer, afvoer). Gelijk aan isTechnischVeldnaam in
// web/vite/src/modelpicker/modelTree.js, plus de formele tijdvelden die de Studio niet toont.
func IsTechnisch(sleutel string) bool {
	s := strings.ToLower(sleutel)
	switch s {
	case "id", "rel_id", "versie", "opvoer", "afvoer":
		return true
	}
	return strings.HasSuffix(s, "_id")
}

// Ontleed splitst een pad in entiteit, rollen en veld. Een pad met één segment is de
// entiteit zelf (veld == ""); een groep heeft rollen maar geen veld — dat onderscheid kent
// de tekst niet, dus Ontleed geeft het laatste segment altijd als `laatste` terug en de
// aanroeper beslist met Index.Soort wat het is.
func Ontleed(pad string) (entiteit string, tussen []string, laatste string) {
	segmenten := strings.Split(strings.TrimSpace(pad), Scheider)
	if len(segmenten) == 0 || segmenten[0] == "" {
		return "", nil, ""
	}
	entiteit = segmenten[0]
	if len(segmenten) == 1 {
		return entiteit, nil, ""
	}
	return entiteit, segmenten[1 : len(segmenten)-1], segmenten[len(segmenten)-1]
}

// Normaliseer geeft de vergelijkingssleutel van een pad (hoofdletterongevoelig).
func Normaliseer(pad string) string { return strings.ToLower(strings.TrimSpace(pad)) }

// Soort van een pad in de index.
type Soort string

const (
	SoortEntiteit Soort = "entiteit" // "NatuurlijkPersoon"
	SoortGroep    Soort = "groep"    // "NatuurlijkPersoon.namen": GE of relatie, ook doorgekeken
	SoortVeld     Soort = "veld"     // "NatuurlijkPersoon.namen.achternaam"
)

// Veldpad is één adres in het model.
type Veldpad struct {
	Pad      string // canonieke schrijfwijze
	Soort    Soort
	Entiteit string // typenaam van de entiteit (eerste segment)
	Typenaam string // type dat het veld of de groep bezit (bij een veld van een hub: de hub, niet de _Data)
	Veld     string // JSON-veldnaam (alleen bij SoortVeld)
	Afgeleid bool   // afgeleid veld (CEL)
	Doorkijk bool   // via een relatie uit een andere entiteit bereikt
	Type     string // OAS-type van het veld (string, integer, …); leeg bij groepen
	Format   string // OAS-format (date, date-time, …)
}

// Opties voor het opbouwen van de index.
type Opties struct {
	// Domein beperkt de entiteiten tot één modeldomein ("" = alle).
	Domein string
	// RelatieDiepte is het aantal relatie-hops dat doorgekeken wordt (de Studio gebruikt 2 voor
	// Toegangsspraak: toegangActivity.jsx RELATIE_DIEPTE).
	RelatieDiepte int
	// MetAfgeleid neemt afgeleide velden (weergavenaam) mee.
	MetAfgeleid bool
}

// StandaardOpties zijn de opties van de beleidsbundel: alle domeinen, twee hops, met afgeleide velden.
var StandaardOpties = Opties{RelatieDiepte: 2, MetAfgeleid: true}

// Index is de verzameling paden van het model, opzoekbaar per genormaliseerd pad.
type Index struct {
	paden map[string]Veldpad
	lijst []Veldpad
	hops  map[string]int // groep-pad → aantal relatie-hops erin (doorkijkdiepte)
}

// Bouw maakt de index uit de MetaRegistry met dezelfde regels als de Studio
// (modelTree.js bouwModelTree + veldenlijst.js verzamelVelden).
func Bouw(o Opties) *Index {
	ix := &Index{paden: map[string]Veldpad{}, hops: map[string]int{}}
	namen := make([]string, 0, len(model.MetaRegistry))
	for naam := range model.MetaRegistry {
		namen = append(namen, naam)
	}
	sort.Strings(namen)
	for _, naam := range namen {
		meta := model.MetaRegistry[naam]
		if meta.Metatype != model.MetatypeEntiteit {
			continue
		}
		if o.Domein != "" && !strings.EqualFold(meta.Domein, o.Domein) {
			continue
		}
		ix.voeg(Veldpad{Pad: meta.Typenaam, Soort: SoortEntiteit, Entiteit: meta.Typenaam, Typenaam: meta.Typenaam})
		for _, v := range veldenVan(meta, o.MetAfgeleid) {
			v.Pad = meta.Typenaam + Scheider + v.Veld
			v.Entiteit = meta.Typenaam
			ix.voeg(v)
		}
		ix.kinderen(meta, meta.Typenaam, meta.Typenaam, o, map[string]bool{meta.Typenaam: true}, false)
	}
	return ix
}

// kinderen hangt de GE's en relaties van `meta` onder prefix (entiteit + rollen), met doorkijk.
func (ix *Index) kinderen(meta model.TypeMeta, entiteit, prefix string, o Opties, bezocht map[string]bool, doorkijk bool) {
	for _, child := range meta.OnderliggendeGegevenselementen {
		kind, ok := model.MetaRegistry.GetTypeMeta(child.Doeltype)
		if !ok {
			continue
		}
		rol := child.JSONRolnaam
		if rol == "" {
			rol = child.Rolnaam
		}
		if rol == "" {
			rol = child.Doeltype
		}
		groep := prefix + Scheider + rol
		ix.voeg(Veldpad{Pad: groep, Soort: SoortGroep, Entiteit: entiteit, Typenaam: kind.Typenaam, Doorkijk: doorkijk})
		for _, v := range veldenVan(kind, o.MetAfgeleid) {
			v.Pad = groep + Scheider + v.Veld
			v.Entiteit = entiteit
			v.Doorkijk = doorkijk
			ix.voeg(v)
		}
		// Materiële tijd van een GE of relatie: de hub heeft dan _Aanvang/_Einde als eigen
		// onderliggende (rol aanvang/einde), net als een materiële entiteit. De Studio-veldenlijst
		// daalt (nog) niet in hubs af en kent deze paden niet (BACKLOG); de API toont ze wel.
		for _, sub := range kind.OnderliggendeGegevenselementen {
			sm, ok := model.MetaRegistry.GetTypeMeta(sub.Doeltype)
			if !ok || (sm.GESubtype != model.GESubtypeAanvang && sm.GESubtype != model.GESubtypeEinde) {
				continue
			}
			r := sub.JSONRolnaam
			if r == "" {
				r = sub.Rolnaam
			}
			tijd := groep + Scheider + r
			ix.voeg(Veldpad{Pad: tijd, Soort: SoortGroep, Entiteit: entiteit, Typenaam: sm.Typenaam, Doorkijk: doorkijk})
			for _, v := range veldenVan(sm, false) {
				v.Pad = tijd + Scheider + v.Veld
				v.Entiteit = entiteit
				v.Doorkijk = doorkijk
				ix.voeg(v)
			}
		}
		// Doorkijk: na een relatie de GE's/relaties van de doel-entiteit, zonder haar eigen velden.
		if kind.Metatype != model.MetatypeRelatie || ix.resterend(prefix, o) <= 0 {
			continue
		}
		doelNaam := model.DoelTypenaamVanRelatie(kind)
		doel, ok := model.MetaRegistry.GetTypeMeta(doelNaam)
		if !ok || doel.Metatype != model.MetatypeEntiteit || bezocht[doel.Typenaam] {
			continue
		}
		sub := map[string]bool{}
		for k := range bezocht {
			sub[k] = true
		}
		sub[doel.Typenaam] = true
		ix.hops[Normaliseer(groep)] = ix.hopsVan(prefix) + 1
		ix.kinderen(doel, entiteit, groep, o, sub, true)
	}
}

var (
	veldenMu    sync.Mutex
	veldenCache = map[string][]Veldpad{} // typenaam + "|afgeleid" → velden (reflectie is duur)
)

// veldenVan: de JSON-velden van het type (via Factory, zoals de schema-API), zonder
// technische sleutels, formele en materiële tijd en collectie-velden; plus afgeleide velden.
// Het resultaat wordt per type gecachet; aanroepers krijgen waarden (geen gedeelde slice om in
// te schrijven) via range-kopieën.
func veldenVan(meta model.TypeMeta, metAfgeleid bool) []Veldpad {
	sleutel := meta.Typenaam
	if metAfgeleid {
		sleutel += "|afgeleid"
	}
	veldenMu.Lock()
	if v, ok := veldenCache[sleutel]; ok {
		veldenMu.Unlock()
		return v
	}
	veldenMu.Unlock()
	uit := reflecteerVelden(meta, metAfgeleid)
	veldenMu.Lock()
	veldenCache[sleutel] = uit
	veldenMu.Unlock()
	return uit
}

func reflecteerVelden(meta model.TypeMeta, metAfgeleid bool) []Veldpad {
	var uit []Veldpad
	if meta.Factory != nil {
		if rep := meta.Factory(); rep != nil {
			t := reflect.TypeOf(rep)
			for t.Kind() == reflect.Ptr {
				t = t.Elem()
			}
			if t.Kind() == reflect.Struct {
				for i := 0; i < t.NumField(); i++ {
					f := t.Field(i)
					if f.PkgPath != "" {
						continue
					}
					naam, skip := jsonNaam(f)
					if skip || naam == "" {
						continue
					}
					switch strings.ToLower(naam) {
					case "aanvang", "einde":
						// Materiële tijd leeft als GE (_Aanvang/_Einde), niet als veld. Alleen die
						// lijst overslaan: een gewoon veld met deze naam (bv. de enum `einde` van
						// SimulatieRunVerloop, 13-12-2026) is wel een veld.
						if isMaterieleTijdVeld(f.Type) {
							continue
						}
					}
					if IsTechnisch(naam) {
						continue
					}
					typ, format, collectie := oasType(f.Type)
					if collectie {
						continue
					}
					uit = append(uit, Veldpad{Soort: SoortVeld, Typenaam: meta.Typenaam, Veld: naam, Type: typ, Format: format})
				}
			}
		}
	}
	if metAfgeleid {
		for _, av := range meta.AfgeleideVelden {
			uit = append(uit, Veldpad{Soort: SoortVeld, Typenaam: meta.Typenaam, Veld: av.Naam, Afgeleid: true, Type: oasTypeVanGo(av.GoType)})
		}
	}
	return uit
}

func jsonNaam(f reflect.StructField) (naam string, skip bool) {
	tag := f.Tag.Get("json")
	if tag == "-" {
		return "", true
	}
	if tag != "" {
		naam = strings.TrimSpace(strings.Split(tag, ",")[0])
	}
	if naam == "" {
		if f.Anonymous {
			return "", true
		}
		naam = strings.ToLower(f.Name)
	}
	return naam, false
}

var (
	timeType = reflect.TypeOf(time.Time{})
	dateType = reflect.TypeOf(model.Date{})
)

// oasType spiegelt schemaTypeVoorReflectType (handlers/viz_schema_handler.go) voor zover het
// voor paden telt: `collectie` = een lijst van iets anders dan tijdstippen/datums — in de Studio
// format "array", en die velden vallen af (veldenlijst.js).
func oasType(t reflect.Type) (typ, format string, collectie bool) {
	for t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	lijst := false
	for t.Kind() == reflect.Slice || t.Kind() == reflect.Array {
		lijst = true
		t = t.Elem()
		for t.Kind() == reflect.Ptr {
			t = t.Elem()
		}
	}
	switch {
	case t == timeType:
		if lijst {
			return "string", "array:date-time", false
		}
		return "string", "date-time", false
	case t == dateType:
		if lijst {
			return "string", "array:date", false
		}
		return "string", "date", false
	}
	if lijst {
		return "", "array", true
	}
	switch t.Kind() {
	case reflect.Bool:
		return "boolean", "", false
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return "integer", "", false
	case reflect.Float32, reflect.Float64:
		return "number", "", false
	case reflect.Struct:
		if _, ok := model.MetaRegistry.GetTypeMeta(t.Name()); ok {
			return "", "object", true
		}
	}
	return "string", "", false
}

func oasTypeVanGo(goType string) string {
	switch goType {
	case "int", "int64", "int32":
		return "integer"
	case "float64", "float32":
		return "number"
	case "bool":
		return "boolean"
	}
	return "string"
}

func (ix *Index) voeg(v Veldpad) {
	sleutel := Normaliseer(v.Pad)
	if _, bestaat := ix.paden[sleutel]; bestaat {
		return
	}
	ix.paden[sleutel] = v
	ix.lijst = append(ix.lijst, v)
}

// Zoek geeft het pad in de canonieke schrijfwijze, hoofdletterongevoelig gezocht.
func (ix *Index) Zoek(pad string) (Veldpad, bool) {
	v, ok := ix.paden[Normaliseer(pad)]
	return v, ok
}

// Velden geeft alle veldpaden (SoortVeld) in opbouwvolgorde.
func (ix *Index) Velden() []Veldpad {
	var uit []Veldpad
	for _, v := range ix.lijst {
		if v.Soort == SoortVeld {
			uit = append(uit, v)
		}
	}
	return uit
}

// Alle geeft alle paden (entiteiten, groepen en velden) in opbouwvolgorde.
func (ix *Index) Alle() []Veldpad { return append([]Veldpad(nil), ix.lijst...) }

// ── doorkijkdiepte ──────────────────────────────────────────────────────────────

// hops telt per groep-pad hoeveel relatie-hops erin zitten, voor de dieptegrens bij doorkijk.
func (ix *Index) hopsVan(prefix string) int { return ix.hops[Normaliseer(prefix)] }

func (ix *Index) resterend(prefix string, o Opties) int {
	return o.RelatieDiepte - ix.hopsVan(prefix)
}

// ── per type: prefix en afbeelding van een veldnaam ───────────────────────────

var (
	prefixMu sync.Mutex
	prefixen = map[string]string{} // typenaam → pad waaronder de velden van dat type vallen
)

// PrefixVanType geeft het registerpad waaronder de velden van een type vallen, of "" als
// dat niet eenduidig af te leiden is: het pad van de ouder + "." + de JSON-rolnaam waaronder
// het type daar hangt — precies de sleutel in een /full-antwoord. De rol "data" (Hub+_Data)
// telt niet mee. Doorkijk speelt hier niet: een type heeft één eigen plek.
//   - NatuurlijkPersoon            → "NatuurlijkPersoon"
//   - NatuurlijkPersoon_Naam       → "NatuurlijkPersoon.namen"
//   - NatuurlijkPersoon_Naam_Data  → "NatuurlijkPersoon.namen"
func PrefixVanType(typenaam string) string {
	prefixMu.Lock()
	defer prefixMu.Unlock()
	if p, ok := prefixen[typenaam]; ok {
		return p
	}
	p := prefix(typenaam, 0)
	prefixen[typenaam] = p
	return p
}

type ouderRol struct{ ouder, rol string }

var (
	oudersOnce sync.Once
	ouders     map[string][]ouderRol // doeltype → waar het onder hangt
)

func ouderIndex() map[string][]ouderRol {
	oudersOnce.Do(func() {
		ouders = map[string][]ouderRol{}
		for naam, meta := range model.MetaRegistry {
			for _, o := range meta.OnderliggendeGegevenselementen {
				rol := o.JSONRolnaam
				if rol == "" {
					rol = o.Rolnaam
				}
				ouders[o.Doeltype] = append(ouders[o.Doeltype], ouderRol{ouder: naam, rol: rol})
			}
		}
	})
	return ouders
}

func prefix(typenaam string, diepte int) string {
	meta, ok := model.MetaRegistry.GetTypeMeta(typenaam)
	if !ok || diepte > 8 {
		return ""
	}
	if meta.Metatype == model.MetatypeEntiteit {
		return meta.Typenaam
	}
	kandidaten := map[string]bool{}
	for _, or := range ouderIndex()[typenaam] {
		basis := prefix(or.ouder, diepte+1)
		if basis == "" || or.rol == "" {
			continue
		}
		if strings.EqualFold(or.rol, "data") {
			kandidaten[basis] = true
		} else {
			kandidaten[basis+Scheider+or.rol] = true
		}
	}
	if len(kandidaten) == 0 && meta.BovenliggendTypenaam != "" {
		if basis := prefix(meta.BovenliggendTypenaam, diepte+1); basis != "" {
			kandidaten[basis] = true
		}
	}
	if len(kandidaten) != 1 {
		return "" // onbekend of dubbelzinnig: fail-closed
	}
	for k := range kandidaten {
		return k
	}
	return ""
}

// Rol van een naam binnen een type, zoals GraphQL en OAS hem tonen.
type Rol string

const (
	RolVeld      Rol = "veld"      // een (afgeleid) veld: pad = prefix.veld
	RolGroep     Rol = "groep"     // een GE/relatie onder dit type, of "data": pad = de groep
	RolNavigatie Rol = "navigatie" // een sprong naar een andere entiteit (doorkijk, omgekeerde relatie): pad = haar prefix
	RolTechnisch Rol = "technisch" // id, versie, opvoer, …: geen pad
	RolOnbekend  Rol = ""
)

// VanType beeldt een veldnaam zoals GraphQL of OAS hem op een type toont af op een pad.
// Dit is de gemeenschappelijke kern van de afbeelders (plan 2026-11-07 stap A): het type is
// de GraphQL-objectnaam of de OAS-schemanaam (= typenaam), de naam is het veld daarin.
//   - een JSON-veld van het type of van zijn _Data           → RolVeld, prefix.naam
//   - "data" of de JSON-rolnaam van een onderliggende         → RolGroep, prefix(.rol)
//   - de doel-entiteit van een relatie (doorkijk naar haar)   → RolNavigatie, haar typenaam
//   - "gerelateerde_<padnaam>" (omgekeerde relatie)           → RolNavigatie, de bron-entiteit
//   - technische sleutel                                      → RolTechnisch, ""
func VanType(typenaam, naam string) (pad string, rol Rol) {
	meta, ok := model.MetaRegistry.GetTypeMeta(typenaam)
	if !ok {
		return "", RolOnbekend
	}
	if IsTechnisch(naam) {
		return "", RolTechnisch
	}
	pre := PrefixVanType(typenaam)
	if pre == "" {
		return "", RolOnbekend
	}
	if strings.EqualFold(naam, "data") && meta.DataTypenaam != "" {
		return pre, RolGroep
	}
	for _, child := range meta.OnderliggendeGegevenselementen {
		r := child.JSONRolnaam
		if r == "" {
			r = child.Rolnaam
		}
		if strings.EqualFold(r, naam) {
			if strings.EqualFold(r, "data") {
				return pre, RolGroep
			}
			return pre + Scheider + r, RolGroep
		}
	}
	// Velden van het type en (bij een hub) van zijn _Data. GraphQL maakt van een naam met een
	// koppelteken een identifier (nl-titel → nl_titel); vergelijk daarom als tweede ronde ook
	// in die vorm (zelden nodig, en identifier() alloceert).
	lijsten := [][]Veldpad{veldenVan(meta, true)}
	var dm model.TypeMeta
	if meta.DataTypenaam != "" {
		if d, ok := model.MetaRegistry.GetTypeMeta(meta.DataTypenaam); ok {
			dm = d
			lijsten = append(lijsten, veldenVan(d, true))
		}
	}
	for _, l := range lijsten {
		for _, v := range l {
			if strings.EqualFold(v.Veld, naam) {
				return pre + Scheider + v.Veld, RolVeld
			}
		}
	}
	if id := identifier(naam); id != naam {
		for _, l := range lijsten {
			for _, v := range l {
				if strings.EqualFold(identifier(v.Veld), id) {
					return pre + Scheider + v.Veld, RolVeld
				}
			}
		}
	} else {
		for _, l := range lijsten {
			for _, v := range l {
				if strings.ContainsAny(v.Veld, "-. ") && strings.EqualFold(identifier(v.Veld), naam) {
					return pre + Scheider + v.Veld, RolVeld
				}
			}
		}
	}
	// Een veld dat zelf een registertype is (bun rel:belongs-to, bv. C_sub.parent_c → C) is
	// navigatie naar die entiteit.
	for _, m := range []model.TypeMeta{meta, dm} {
		if doel := structVeldType(m, naam); doel != "" {
			return doel, RolNavigatie
		}
	}
	// Afgeleide relaties: alleen-lezen navigatie naar de doel-entiteit (GraphQL: <rol> en <rol>_doelen).
	for _, ar := range meta.AfgeleideRelaties {
		if strings.EqualFold(ar.JSONRolnaam, naam) || strings.EqualFold(ar.JSONRolnaam+"_doelen", naam) {
			return ar.DoelEntiteit, RolNavigatie
		}
	}
	// Doorkijk vanuit een relatie naar haar doel-entiteit (GraphQL forward relation).
	if meta.Metatype == model.MetatypeRelatie {
		if doel, ok := model.MetaRegistry.GetTypeMeta(model.DoelTypenaamVanRelatie(meta)); ok {
			if strings.EqualFold(naam, doel.Veldnaam) || strings.EqualFold(naam, doel.Typenaam) || strings.EqualFold(naam, strings.ToLower(doel.Typenaam)) {
				return doel.Typenaam, RolNavigatie
			}
		}
	}
	// Omgekeerde relatie (GraphQL: gerelateerde_<padnaam van de bron-entiteit>).
	if meta.Metatype == model.MetatypeEntiteit && strings.HasPrefix(strings.ToLower(naam), "gerelateerde_") {
		rest := naam[len("gerelateerde_"):]
		for _, m := range model.MetaRegistry {
			if m.Metatype != model.MetatypeEntiteit {
				continue
			}
			p := m.Padnaam
			if p == "" {
				p = m.Veldnaam
			}
			if strings.EqualFold(p, rest) {
				return m.Typenaam, RolNavigatie
			}
		}
	}
	return "", RolOnbekend
}

// VanCEL beeldt een pad uit een afleidingsregel (CEL) binnen een type af op het registerpad.
// CEL-segmenten mogen de rolnaam, de JSON-rolnaam, de klassenaam of het laatste deel van de
// typenaam zijn (model.PadSegmentMatcht); het laatste segment is de veldnaam. Het resultaat
// staat in de canonieke schrijfwijze. ok=false als een segment niet oplost.
func VanCEL(typenaam, celPad string) (pad string, ok bool) {
	meta, gevonden := model.MetaRegistry.GetTypeMeta(typenaam)
	if !gevonden {
		return "", false
	}
	pre := PrefixVanType(typenaam)
	if pre == "" {
		return "", false
	}
	segmenten := strings.Split(strings.TrimSpace(celPad), Scheider)
	huidig := meta
	uit := pre
	for i, seg := range segmenten {
		if seg == "" {
			return "", false
		}
		if i == len(segmenten)-1 {
			if p, rol := VanType(huidig.Typenaam, seg); rol == RolVeld || rol == RolGroep {
				return p, true
			}
			// Een laatste segment dat een GE aanwijst op klassenaam ("Naam") is ook een groep.
			for _, child := range huidig.OnderliggendeGegevenselementen {
				if model.PadSegmentMatcht(child, seg) {
					r := child.JSONRolnaam
					if r == "" {
						r = child.Rolnaam
					}
					return uit + Scheider + r, true
				}
			}
			return "", false
		}
		volgende := model.TypeMeta{}
		gevonden := false
		for _, child := range huidig.OnderliggendeGegevenselementen {
			if !model.PadSegmentMatcht(child, seg) {
				continue
			}
			cm, ok := model.MetaRegistry.GetTypeMeta(child.Doeltype)
			if !ok {
				return "", false
			}
			r := child.JSONRolnaam
			if r == "" {
				r = child.Rolnaam
			}
			if !strings.EqualFold(r, "data") {
				uit += Scheider + r
			}
			volgende, gevonden = cm, true
			break
		}
		if !gevonden {
			return "", false
		}
		huidig = volgende
	}
	return "", false
}

// identifier spiegelt gqlSafeNaam (dynql): alles buiten [_a-zA-Z0-9] wordt een underscore.
func identifier(naam string) string {
	var b strings.Builder
	for i, r := range naam {
		switch {
		case r == '_' || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z'):
			b.WriteRune(r)
		case r >= '0' && r <= '9':
			if i == 0 {
				b.WriteRune('_')
			}
			b.WriteRune(r)
		default:
			b.WriteRune('_')
		}
	}
	return b.String()
}

// structVeldType geeft de typenaam als het JSON-veld `naam` van het type een (pointer naar een)
// registertype is, anders "".
func structVeldType(meta model.TypeMeta, naam string) string {
	if meta.Factory == nil {
		return ""
	}
	rep := meta.Factory()
	if rep == nil {
		return ""
	}
	t := reflect.TypeOf(rep)
	for t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	if t.Kind() != reflect.Struct {
		return ""
	}
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		jn, skip := jsonNaam(f)
		if skip || !strings.EqualFold(jn, naam) {
			continue
		}
		ft := f.Type
		for ft.Kind() == reflect.Ptr || ft.Kind() == reflect.Slice {
			ft = ft.Elem()
		}
		if ft.Kind() == reflect.Struct {
			if m, ok := model.MetaRegistry.GetTypeMeta(ft.Name()); ok {
				return m.Typenaam
			}
		}
	}
	return ""
}

// isMaterieleTijdVeld: het veld Aanvang/Einde van een entiteit is een lijst (of struct) van de
// GE _Aanvang/_Einde; een scalair veld met dezelfde naam is gewone inhoud.
func isMaterieleTijdVeld(t reflect.Type) bool {
	for t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	switch t.Kind() {
	case reflect.Slice, reflect.Array:
		return true
	case reflect.Struct:
		return t.String() != "time.Time"
	}
	return false
}
