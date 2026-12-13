package pep

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/modelpad"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/gin-gonic/gin"
)

// IsTechnisch: sleutels die geen beleidspad zijn maar plumbing (identiteit en formele tijd).
// De regel staat in modelpad (één plek voor de padnotatie, docs/MODELPADEN.md).
func IsTechnisch(sleutel string) bool { return modelpad.IsTechnisch(sleutel) }

// Prefix geeft het registerpad waaronder de velden van een type vallen, of "" als dat niet
// eenduidig af te leiden is (dan weigert de PEP, behalve bij standaard toestaan). De afleiding
// staat in modelpad.PrefixVanType: het pad van de ouder + "." + de JSON-rolnaam waaronder het
// type daar hangt — precies de sleutel in een /full-antwoord; de rol "data" telt niet mee.
func Prefix(meta model.TypeMeta) string {
	return modelpad.PrefixVanType(meta.Typenaam)
}

// zonderPrefixOpen: mag een type zonder af te leiden registerpad toch gelezen worden? Ja bij
// standaard toestaan, of als het type buiten de reikwijdte van het beleid valt (dan zegt het
// beleid er niets over). Anders fail-closed.
func zonderPrefixOpen(b *toegang.Bundel, meta model.TypeMeta) bool {
	return b.ZonderPrefixOpen(meta.Typenaam)
}

// naarJSON zet structs (zoals de handlers ze teruggeven) om naar generieke JSON-waarden, zodat
// de snoeier op dezelfde sleutels werkt als de afnemer ziet.
func naarJSON(x any) (any, error) {
	data, err := json.Marshal(x)
	if err != nil {
		return nil, err
	}
	var uit any
	if err := json.Unmarshal(data, &uit); err != nil {
		return nil, err
	}
	return uit, nil
}

// recordFilter beslist voor één record. Wat voor dit subject vaststaat komt uit het
// subschema van de bundel (toegang.Subschema, gedeeld over verzoeken en records); alleen
// voorwaardelijke paden worden met de gegevens van het record beslist, en die per record
// gecachet omdat meervoudige GE's hetzelfde pad vaak herhalen.
type recordFilter struct {
	sub   *toegang.Subschema
	v     toegang.Verzoek
	cache map[string]bool
	// oordeel van de verzoekzijde (stap E/E'), als dat er is: geweigerde contextpaden
	// (doorkijk waarvan het eigen pad weigert) blijven geweigerd.
	oordeel *Oordeel
	// dekt: de lijst-query droeg een dekkend residu als WHERE (stap C/E'), dus elk record
	// voldoet op de voorwaardelijke paden; die tellen dan als toegestaan zonder beslissing.
	dekt bool
}

func nieuwRecordFilter(b *toegang.Bundel, basis toegang.Verzoek, prefix string, record any, o *Oordeel, dekt bool) *recordFilter {
	waarden := map[string][]any{}
	verzamel(record, prefix, waarden)
	v := basis
	v.Betrokkene = func(pad string) (any, bool) {
		w, ok := waarden[pad]
		if !ok {
			return nil, false
		}
		return w, true
	}
	return &recordFilter{sub: b.SubschemaVoor(basis), v: v, cache: map[string]bool{}, oordeel: o, dekt: dekt}
}

func (f *recordFilter) mag(pad string) bool {
	if f.oordeel != nil && f.oordeel.geweigerd[pad] {
		return false
	}
	pb := f.sub.Beslis(pad)
	if pb.Uitkomst != toegang.Voorwaardelijk {
		return pb.Uitkomst == toegang.Toegestaan
	}
	if f.dekt {
		return true
	}
	if m, ok := f.cache[pad]; ok {
		return m
	}
	m := f.sub.BeslisMet(f.v, pad).Toegestaan
	f.cache[pad] = m
	return m
}

// verzamel: veldpad → waarden in dit record (voor voorwaarden over de betrokkene).
func verzamel(x any, pad string, uit map[string][]any) {
	switch t := x.(type) {
	case map[string]any:
		for k, v := range t {
			if IsTechnisch(k) {
				continue
			}
			sub := pad + "." + k
			if k == "data" {
				sub = pad
			}
			verzamel(v, sub, uit)
		}
	case []any:
		if isScalairLijst(t) {
			uit[pad] = append(uit[pad], t...)
			return
		}
		for _, e := range t {
			verzamel(e, pad, uit)
		}
	default:
		uit[pad] = append(uit[pad], x)
	}
}

func isScalairLijst(l []any) bool {
	for _, e := range l {
		switch e.(type) {
		case map[string]any, []any:
			return false
		}
	}
	return true
}

// snoei geeft het toegestane deel van x terug. zichtbaar: er bleef inhoud over; inhoud: x had
// überhaupt niet-technische velden (een leeg record is niet "verboden", alleen leeg).
func (f *recordFilter) snoei(x any, pad string) (uit any, zichtbaar, inhoud bool) {
	switch t := x.(type) {
	case map[string]any:
		res := map[string]any{}
		technisch := map[string]any{}
		for k, v := range t {
			if IsTechnisch(k) {
				technisch[k] = v
				continue
			}
			sub := pad + "." + k
			if k == "data" {
				sub = pad
			}
			if l, isLijst := v.([]any); isLijst && isScalairLijst(l) {
				inhoud = true
				if f.mag(sub) {
					res[k] = v
					zichtbaar = true
				}
				continue
			}
			switch v.(type) {
			case map[string]any, []any:
				nv, z, i := f.snoei(v, sub)
				inhoud = inhoud || i
				if z {
					res[k] = nv
					zichtbaar = true
				}
				continue
			}
			inhoud = true
			if f.mag(sub) {
				res[k] = v
				zichtbaar = true
			}
		}
		// Een groep met alleen technische velden (bv. een relatie zonder eigen gegevens, zoals
		// SimulatieRunDraaideOp: alleen de id's van run en modeldeel) is zichtbaar als het beleid
		// het pad van de groep toestaat. Anders verdween de koppeling uit /full (13-12-2026).
		if !inhoud && !zichtbaar && len(technisch) > 0 && strings.Contains(pad, ".") && f.mag(pad) {
			zichtbaar = true
		}
		if zichtbaar {
			for k, v := range technisch {
				res[k] = v
			}
		}
		return res, zichtbaar, inhoud
	case []any:
		res := make([]any, 0, len(t))
		for _, e := range t {
			nv, z, i := f.snoei(e, pad)
			inhoud = inhoud || i
			if z {
				res = append(res, nv)
			}
		}
		return res, len(res) > 0, inhoud
	}
	return x, f.mag(pad), true
}

// filterRecord: het gesnoeide record en of het zichtbaar blijft. Een record zonder enige
// inhoud (alleen technische velden) is zichtbaar als het subject van dit type iets mag zien.
func filterRecord(b *toegang.Bundel, basis toegang.Verzoek, prefix string, record any, magType bool, o *Oordeel, dekt bool) (any, bool) {
	f := nieuwRecordFilter(b, basis, prefix, record, o, dekt)
	uit, zichtbaar, inhoud := f.snoei(record, prefix)
	if !inhoud {
		if !magType {
			return nil, false
		}
		// alleen technische velden: laat ze staan
		return record, true
	}
	return uit, zichtbaar
}

// FilterLijst snoeit een lijst records van één type. ok=false: het subject mag van dit type
// zeker niets zien (de aanroeper antwoordt 403).
func FilterLijst(c *gin.Context, b *toegang.Bundel, meta model.TypeMeta, records any) ([]any, bool, error) {
	basis := verzoekUit(c)
	pre := Prefix(meta)
	magType := pre != "" && b.KanIetsZien(basis.Subject, basis.Handeling, pre, basis.Peilmoment)
	if pre == "" && zonderPrefixOpen(b, meta) {
		magType = true
	}
	if !magType {
		return nil, false, nil
	}
	j, err := naarJSON(records)
	if err != nil {
		return nil, true, fmt.Errorf("pep: antwoord omzetten: %w", err)
	}
	lijst, _ := j.([]any)
	uit := make([]any, 0, len(lijst))
	o, dekt := oordeelUitGin(c), residuDekt(c, meta)
	for _, r := range lijst {
		if nv, z := filterRecord(b, basis, pre, r, magType, o, dekt); z {
			uit = append(uit, nv)
		}
	}
	return uit, true, nil
}

// FilterEen snoeit één record. magType=false → 403; zichtbaar=false → 404.
func FilterEen(c *gin.Context, b *toegang.Bundel, meta model.TypeMeta, record any) (uit any, magType, zichtbaar bool, err error) {
	basis := verzoekUit(c)
	pre := Prefix(meta)
	magType = pre != "" && b.KanIetsZien(basis.Subject, basis.Handeling, pre, basis.Peilmoment)
	if pre == "" && zonderPrefixOpen(b, meta) {
		magType = true
	}
	if !magType {
		return nil, false, false, nil
	}
	j, err := naarJSON(record)
	if err != nil {
		return nil, true, false, fmt.Errorf("pep: antwoord omzetten: %w", err)
	}
	uit, zichtbaar = filterRecord(b, basis, pre, j, magType, oordeelUitGin(c), residuDekt(c, meta))
	return uit, true, zichtbaar, nil
}

// MagKolom: mag het subject deze kolom van dit type bekijken — en er dus ook op filteren,
// zoeken of sorteren? Zonder recordgegevens: toestemmingen met een voorwaarde over de
// betrokkene gelden hier niet (fail-closed).
func MagKolom(c *gin.Context, b *toegang.Bundel, meta model.TypeMeta, kolom string) bool {
	pre := Prefix(meta)
	if pre == "" {
		return zonderPrefixOpen(b, meta)
	}
	v := verzoekUit(c)
	return b.SubschemaVoor(v).BeslisMet(v, pre+"."+kolom).Toegestaan
}

// ToegestaneKolommen beperkt een lijst kolommen tot wat het subject mag bekijken.
func ToegestaneKolommen(c *gin.Context, b *toegang.Bundel, meta model.TypeMeta, kolommen []string) []string {
	uit := make([]string, 0, len(kolommen))
	for _, k := range kolommen {
		if MagKolom(c, b, meta, k) {
			uit = append(uit, k)
		}
	}
	return uit
}

// ── Context-varianten (GraphQL) ──────────────────────────────────────────────

func magTypeVoor(b *toegang.Bundel, basis toegang.Verzoek, meta model.TypeMeta, pre string) bool {
	if pre == "" {
		return zonderPrefixOpen(b, meta)
	}
	return b.KanIetsZien(basis.Subject, basis.Handeling, pre, basis.Peilmoment)
}

// FilterMapsCtx snoeit records die al als JSON-map voorliggen (vóór het flatten van hub+data
// in GraphQL). ok=false: het subject mag van dit type zeker niets zien.
func FilterMapsCtx(ctx context.Context, b *toegang.Bundel, meta model.TypeMeta, records []map[string]any) ([]map[string]any, bool) {
	pre := Prefix(meta)
	if o := oordeelUit(ctx); o != nil && !o.VangnetNodigCtx(ctx, pre) {
		return records, true // verzoekzijde (stap E) heeft al alles beslist en het document herschreven
	}
	basis := verzoekUitContext(ctx)
	magType := magTypeVoor(b, basis, meta, pre)
	if !magType {
		return nil, false
	}
	uit := make([]map[string]any, 0, len(records))
	for _, r := range records {
		if nv, z := filterRecord(b, basis, pre, map[string]any(r), magType, oordeelUit(ctx), false); z {
			if m, ok := nv.(map[string]any); ok {
				uit = append(uit, m)
			}
		}
	}
	return uit, true
}

// FilterMapCtx snoeit één record. magType=false → geen toegang; zichtbaar=false → niet gevonden.
func FilterMapCtx(ctx context.Context, b *toegang.Bundel, meta model.TypeMeta, record map[string]any) (map[string]any, bool, bool) {
	pre := Prefix(meta)
	if o := oordeelUit(ctx); o != nil && !o.VangnetNodigCtx(ctx, pre) {
		return record, true, record != nil
	}
	basis := verzoekUitContext(ctx)
	if !magTypeVoor(b, basis, meta, pre) {
		return nil, false, false
	}
	nv, z := filterRecord(b, basis, pre, record, true, oordeelUit(ctx), false)
	m, _ := nv.(map[string]any)
	return m, true, z && m != nil
}

// MagPadCtx: mag het subject dit registerpad bekijken (voor filterargumenten)?
func MagPadCtx(ctx context.Context, b *toegang.Bundel, pad string) bool {
	v := verzoekUitContext(ctx)
	return magFilteren(b, b.SubschemaVoor(v), v, pad)
}
