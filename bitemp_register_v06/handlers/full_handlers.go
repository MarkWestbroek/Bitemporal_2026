package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/afleiding"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

/* GENERAL TODO:
Full entity get and post to include all fields, not just ID.
This will require changes to the model structs and the handlers
	to bind JSON to the full struct instead of just an ID field.
The current implementation is a simplified version for demonstration purposes.
*/

// parsePeiltijdstipUitQuerystring leest optionele querystring parameters voor formele tijd.
// Ondersteunt:
//   - `peiltijdstip` in RFC3339/RFC3339Nano formaat
//   - `t` als integer; die wordt vertaald naar hetzelfde patroon als in registratie:
//     2026-01-01T00:00:00Z + t uren + t microseconden.
//
// Als beide ontbreken, retourneert de functie (nil, nil) en wordt geen tijdsfilter toegepast.
// Als beide aanwezig zijn, krijgt `peiltijdstip` voorrang.
// Bij ongeldig formaat retourneert de functie een error die direct als 400-antwoord
// aan de client kan worden doorgegeven.
func parsePeiltijdstipUitQuerystring(c *gin.Context) (*time.Time, error) {
	peiltijdstipRaw := c.Query("peiltijdstip")
	if peiltijdstipRaw != "" {
		peiltijdstip, err := time.Parse(time.RFC3339Nano, peiltijdstipRaw)
		if err != nil {
			return nil, fmt.Errorf("invalid 'peiltijdstip' parameter, expected RFC3339/RFC3339Nano")
		}
		if debugLogsEnabled() {
			fmt.Printf("HANDLER (full): peiltijdstip (querystring) = %s\n", peiltijdstip.Format(time.RFC3339Nano))
		}

		return &peiltijdstip, nil
	}

	tRaw := c.Query("t")
	if tRaw == "" {
		return nil, nil
	}
	t, err := strconv.Atoi(tRaw)
	if err != nil {
		return nil, fmt.Errorf("invalid 't' parameter, expected integer")
	}

	peiltijdstip := tijdstipUitT(t)
	if debugLogsEnabled() {
		fmt.Printf("HANDLER (full): peiltijdstip (afgeleid uit t=%d) = %s\n", t, peiltijdstip.Format(time.RFC3339Nano))
	}

	return &peiltijdstip, nil
}

// parseGeldigOpUitQuerystring leest het optionele materiële peilmoment `geldigOp`: een datum
// (JJJJ-MM-DD, einde inclusief) of een tijdstip (RFC 3339, einde exclusief). Zie
// model/materieel_tijd.go. nil als de parameter ontbreekt.
func parseGeldigOpUitQuerystring(c *gin.Context) (*model.GeldigOp, error) {
	raw := c.Query("geldigOp")
	if raw == "" {
		return nil, nil
	}
	g, err := model.ParseGeldigOp(raw)
	if err != nil {
		return nil, fmt.Errorf("invalid 'geldigOp' parameter: %v", err)
	}
	return &g, nil
}

func tijdstipUitT(t int) time.Time {
	return time.
		Date(2026, 1, 1, 0, 0, 0, 0, time.UTC).
		Add(time.Duration(t) * time.Hour).
		Add(time.Microsecond * time.Duration(t))
}

// parseRegistratieIntervalUitQuerystring leest optionele interval-params ta/tb.
// - ta/tb zijn integers en worden met dezelfde t->tijdstip truc afgeleid.
// - interval is inclusief: tijdstip >= ta en tijdstip <= tb.
// - als slechts een van beide is gezet, wordt de andere grens open gelaten.
// - als geen van beide gezet is, returnt de functie (nil, nil, nil).
func parseRegistratieIntervalUitQuerystring(c *gin.Context) (*time.Time, *time.Time, error) {
	taRaw := c.Query("ta")
	tbRaw := c.Query("tb")
	if taRaw == "" && tbRaw == "" {
		return nil, nil, nil
	}

	var ta *time.Time
	if taRaw != "" {
		v, err := strconv.Atoi(taRaw)
		if err != nil {
			return nil, nil, fmt.Errorf("invalid 'ta' parameter, expected integer")
		}
		t := tijdstipUitT(v)
		ta = &t
		if debugLogsEnabled() {
			fmt.Printf("HANDLER (full): interval ta (afgeleid uit ta=%d) = %s\n", v, t.Format(time.RFC3339Nano))
		}
	}

	var tb *time.Time
	if tbRaw != "" {
		v, err := strconv.Atoi(tbRaw)
		if err != nil {
			return nil, nil, fmt.Errorf("invalid 'tb' parameter, expected integer")
		}
		t := tijdstipUitT(v)
		tb = &t
		if debugLogsEnabled() {
			fmt.Printf("HANDLER (full): interval tb (afgeleid uit tb=%d) = %s\n", v, t.Format(time.RFC3339Nano))
		}
	}

	if ta != nil && tb != nil && ta.After(*tb) {
		return nil, nil, fmt.Errorf("invalid interval: ta must be <= tb")
	}

	return ta, tb, nil
}

func parseRegistratietypesUitQuerystring(c *gin.Context) ([]model.RegistratietypeEnum, error) {
	rawValues := c.QueryArray("type")
	if len(rawValues) == 0 {
		return nil, nil
	}

	types := make([]model.RegistratietypeEnum, 0)
	seen := make(map[model.RegistratietypeEnum]bool)

	for _, raw := range rawValues {
		for _, part := range strings.Split(raw, ",") {
			value := strings.ToLower(strings.TrimSpace(part))
			if value == "" {
				continue
			}

			var t model.RegistratietypeEnum
			switch value {
			case string(model.RegistratietypeRegistratie):
				t = model.RegistratietypeRegistratie
			case string(model.RegistratietypeCorrectie):
				t = model.RegistratietypeCorrectie
			case string(model.RegistratietypeOngedaanmaking):
				t = model.RegistratietypeOngedaanmaking
			default:
				return nil, fmt.Errorf("invalid 'type' parameter value: %s", value)
			}

			if !seen[t] {
				types = append(types, t)
				seen[t] = true
			}
		}
	}

	if len(types) == 0 {
		return nil, nil
	}

	return types, nil
}

func toonAfvoerInResponse(c *gin.Context) bool {
	return c.Query("toonafvoer") == "1"
}

func removeAfvoerKeys(v any) any {
	switch t := v.(type) {
	case map[string]any:
		delete(t, "afvoer")
		for k, child := range t {
			t[k] = removeAfvoerKeys(child)
		}
		return t
	case []any:
		for i, child := range t {
			t[i] = removeAfvoerKeys(child)
		}
		return t
	default:
		return v
	}
}

// ─── Weergavenaam-verrijking ──────────────────────────────────────────────
//
// Voor relatie-hubs met een SecondaireEntiteitIDKolom en AfgeleideVelden
// (IsWeergaveVeld) wordt de weergavenaam van de doelentiteit opgehaald en
// geïnjecteerd in de response. Hierdoor kan de frontend direct
// "initiatiefdomein.weergavenaam" resolven zonder extra API-calls.

// verrijkingTarget beschrijft één relatie-type dat verrijkt moet worden.
type verrijkingTarget struct {
	jsonRolnaam string
	childMeta   model.TypeMeta
	fkJSONNaam  string         // JSON-naam van de FK-kolom (bijv. "domein_id")
	doelMeta    model.TypeMeta // Metadata van de doelentiteit (bijv. Domein)
}

// bepaalVerrijkingTargets geeft de relatie-types terug die verrijkt moeten worden.
func bepaalVerrijkingTargets(entityMeta model.TypeMeta) []verrijkingTarget {
	var targets []verrijkingTarget
	for _, rel := range entityMeta.OnderliggendeGegevenselementen {
		childMeta, ok := model.MetaRegistry.GetTypeMeta(rel.Doeltype)
		if !ok || childMeta.SecondaireEntiteitIDKolom == "" {
			continue
		}
		doelTypenaam := model.DoelTypenaamVanRelatie(childMeta)
		doelMeta, doelOK := model.MetaRegistry.GetTypeMeta(doelTypenaam)
		if !doelOK || doelMeta.Metatype != model.MetatypeEntiteit {
			continue
		}
		// De weergavenaam wordt berekend met het weergaveveld van de doelentiteit
		// (berekenWeergavenaamVanEntiteit). Tot 25-09-2026 telde alleen een weergaveveld op
		// de relatie zelf, waardoor bv. Contactpersoon → Persoon geen naam kreeg terwijl
		// Persoon er wel een heeft.
		if !heeftWeergaveVeld(childMeta) && !heeftWeergaveVeld(doelMeta) {
			continue
		}
		fkJSON := jsonNaamVoorBunKolom(childMeta, childMeta.SecondaireEntiteitIDKolom)
		targets = append(targets, verrijkingTarget{
			jsonRolnaam: rel.JSONRolnaam,
			childMeta:   childMeta,
			fkJSONNaam:  fkJSON,
			doelMeta:    doelMeta,
		})
	}
	return targets
}

// heeftWeergaveVeld zegt of een type een afgeleid veld met IsWeergaveVeld heeft.
func heeftWeergaveVeld(meta model.TypeMeta) bool {
	for _, av := range meta.AfgeleideVelden {
		if av.IsWeergaveVeld {
			return true
		}
	}
	return false
}

// verrijkResponseMetWeergavenamen voegt weergavenaam toe aan relatie-items
// in een full-entity response. Werkt op zowel een enkel entity als een slice.
// Retourneert de verrijkte response als []map of map (JSON-compatibel).
func verrijkResponseMetWeergavenamen(c *gin.Context, entities any, entityMeta model.TypeMeta) (any, error) {
	targets := bepaalVerrijkingTargets(entityMeta)
	eigenAfgeleiden := nietWeergaveAfgeleideVelden(entityMeta)
	if len(targets) == 0 && len(eigenAfgeleiden) == 0 && len(entityMeta.AfgeleideRelaties) == 0 {
		return entities, nil
	}

	// Converteer naar generieke JSON-structuur
	b, err := json.Marshal(entities)
	if err != nil {
		return entities, nil // fallback: origineel teruggeven
	}

	// Bepaal of het een slice of een enkel object is
	isSlice := false
	var maps []map[string]any
	if err := json.Unmarshal(b, &maps); err != nil {
		// Probeer als enkel object
		var single map[string]any
		if err2 := json.Unmarshal(b, &single); err2 != nil {
			return entities, nil
		}
		maps = []map[string]any{single}
	} else {
		isSlice = true
	}

	// Het doel wordt gelezen op hetzelfde formele peilmoment als de rest van het antwoord
	// (?t= / ?peiltijdstip=, anders nu; effectiefPeil, net als de afgeleide relaties).
	peil, _ := effectiefPeil(c)

	for _, target := range targets {
		// Verzamel alle FK-IDs uit alle entiteiten
		fkIDs := make(map[int]bool)
		for _, entityMap := range maps {
			relatieItems, ok := entityMap[target.jsonRolnaam].([]any)
			if !ok {
				continue
			}
			for _, item := range relatieItems {
				itemMap, ok := item.(map[string]any)
				if !ok {
					continue
				}
				if fkVal, ok := itemMap[target.fkJSONNaam]; ok {
					if fkID, ok := fkVal.(float64); ok {
						fkIDs[int(fkID)] = true
					}
				}
			}
		}
		if len(fkIDs) == 0 {
			continue
		}

		// Batch-load doelentiteiten
		idList := make([]int, 0, len(fkIDs))
		for id := range fkIDs {
			idList = append(idList, id)
		}

		weergaveMap, err := laadWeergavenamenVoorEntiteiten(c, target.doelMeta, idList, peil)
		if err != nil {
			continue // bij fout: gewoon doorgaan zonder verrijking
		}

		// Injecteer weergavenaam in elke relatie-item
		for _, entityMap := range maps {
			relatieItems, ok := entityMap[target.jsonRolnaam].([]any)
			if !ok {
				continue
			}
			for _, item := range relatieItems {
				itemMap, ok := item.(map[string]any)
				if !ok {
					continue
				}
				if fkVal, ok := itemMap[target.fkJSONNaam]; ok {
					if fkID, ok := fkVal.(float64); ok {
						if naam, ok := weergaveMap[int(fkID)]; ok {
							itemMap["weergavenaam"] = naam
						}
					}
				}
			}
		}
	}

	// Injecteer de entiteit-eigen afgeleide velden (bijv. leeftijd) op top-niveau.
	for _, entityMap := range maps {
		for _, av := range eigenAfgeleiden {
			entityMap[av.Naam] = evalueerAfgeleidVeldWaarde(entityMap, av, entityMeta)
		}
	}

	// Afgeleide relaties (alleen lezen, geen tabel): berekend uit hun afleidingsregel.
	voegAfgeleideRelatiesToe(c, maps, entityMeta)

	if isSlice {
		return maps, nil
	}
	return maps[0], nil
}

// laadWeergavenamenVoorEntiteiten laadt doelentiteiten en berekent hun weergavenaam.
// Retourneert een map van ID → weergavenaam-string.
//
// Formele tijd (sinds 25-11-2026): het doel en zijn gegevenselementen worden gelezen zoals ze
// op peil geregistreerd stonden. Een doel dat op peil is afgevoerd (of nog niet bestond)
// staat niet in de map, zodat het relatie-item geen weergavenaam krijgt. Tot dan las deze
// functie zonder tijdfilter: een relatie naar een afgevoerde Koppeling toonde nog haar naam,
// alsof ze bestond, en bij een gewijzigde naam kon een oude versie de weergavenaam leveren.
func laadWeergavenamenVoorEntiteiten(c *gin.Context, doelMeta model.TypeMeta, ids []int, peil time.Time) (map[int]string, error) {
	if doelMeta.SliceFactory == nil {
		return nil, fmt.Errorf("SliceFactory ontbreekt voor %s", doelMeta.Typenaam)
	}

	targetEntities := doelMeta.SliceFactory()
	query := DB.NewSelect().Model(targetEntities)
	query = applyFormeleTijdFilterVoorModel(query, doelMeta.Typenaam, peil)
	query = addOnderliggendeRelations(query, doelMeta, &peil)
	err := query.Where("?TableAlias.? IN (?)", bun.Ident(doelMeta.IDKolom), bun.In(ids)).Scan(c.Request.Context())
	if err != nil {
		return nil, err
	}

	// Post-load hub-kinderen
	if err := laadHubKinderenNaQuery(c, targetEntities, doelMeta, &peil); err != nil {
		return nil, err
	}

	// Converteer naar maps en bereken weergavenaam per entiteit
	tb, err := json.Marshal(targetEntities)
	if err != nil {
		return nil, err
	}
	var targetMaps []map[string]any
	if err := json.Unmarshal(tb, &targetMaps); err != nil {
		return nil, err
	}

	idKolom := doelMeta.IDKolom
	result := make(map[int]string, len(targetMaps))
	for _, tm := range targetMaps {
		idVal, ok := tm[idKolom].(float64)
		if !ok {
			continue
		}
		naam := berekenWeergavenaamVanEntiteit(tm, doelMeta)
		result[int(idVal)] = naam
	}
	return result, nil
}

// berekenWeergavenaamVanEntiteit berekent de weergavenaam (het afgeleide veld met
// IsWeergaveVeld) uit een entity-map. Sinds 11-10-2026 via de gedeelde CEL-evaluator
// (pakket afleiding/celexpr, gelijk aan de frontend); daarvoor stond hier een eigen
// evaluator die op '+' splitste en geen ?: kende.
func berekenWeergavenaamVanEntiteit(entityMap map[string]any, meta model.TypeMeta) string {
	return afleiding.Weergavenaam(meta, entityMap)
}

// evalueerAfgeleidVeldWaarde evalueert een afgeleid veld: tekst voor een string-veld ("" bij
// null), anders de waarde zelf (bijv. int voor leeftijd).
func evalueerAfgeleidVeldWaarde(entityMap map[string]any, av model.AfgeleidVeld, meta model.TypeMeta) any {
	return afleiding.AfgeleidVeld(meta, entityMap, av)
}

// nietWeergaveAfgeleideVelden geeft de afgeleide velden terug die géén
// weergavenaam zijn (die laatste worden per relatie apart verrijkt).
func nietWeergaveAfgeleideVelden(meta model.TypeMeta) []model.AfgeleidVeld {
	var out []model.AfgeleidVeld
	for _, av := range meta.AfgeleideVelden {
		if !av.IsWeergaveVeld {
			out = append(out, av)
		}
	}
	return out
}

func sanitizeResponseWithoutAfvoer(payload any) (any, error) {
	b, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	var generic any
	if err := json.Unmarshal(b, &generic); err != nil {
		return nil, err
	}

	return removeAfvoerKeys(generic), nil
}

func structNaarMap(v any) (map[string]any, error) {
	b, err := json.Marshal(v)
	if err != nil {
		return nil, err
	}
	result := make(map[string]any)
	if err := json.Unmarshal(b, &result); err != nil {
		return nil, err
	}
	return result, nil
}

func entiteitNaamNaarFullPathSegment(entiteitnaam string) (string, bool) {
	meta, ok := model.MetaRegistry.GetTypeMeta(strings.TrimSpace(entiteitnaam))
	if !ok || meta.Metatype != model.MetatypeEntiteit || meta.Padnaam == "" {
		return "", false
	}

	return meta.Padnaam, true
}

func typeMetaVoorModelNaam(modelNaam string) (model.TypeMeta, bool) {
	for _, meta := range model.MetaRegistry {
		if meta.Typenaam == modelNaam {
			return meta, true
		}

		if meta.Factory != nil {
			factoryType := reflect.TypeOf(meta.Factory())
			if factoryType != nil {
				if factoryType.Kind() == reflect.Ptr {
					factoryType = factoryType.Elem()
				}
				if factoryType.Name() == modelNaam {
					return meta, true
				}
			}
		}

		if meta.DBFactory != nil {
			dbType := reflect.TypeOf(meta.DBFactory())
			if dbType != nil {
				if dbType.Kind() == reflect.Ptr {
					dbType = dbType.Elem()
				}
				if dbType.Name() == modelNaam {
					return meta, true
				}
			}
		}
	}

	return model.TypeMeta{}, false
}

type formeleTijdTarget struct {
	Entiteitnaam        string
	EntiteitIDExpr      string
	Representatienaam   string
	RepresentatieIDExpr string
	VersieExpr          string // optioneel: alleen gezet voor versie-PK types (data/aanvang/einde)
}

func formeleTijdTargetVoorModel(modelNaam string) (formeleTijdTarget, error) {
	meta, ok := typeMetaVoorModelNaam(modelNaam)
	if !ok {
		return formeleTijdTarget{}, fmt.Errorf("geen metamap-entry gevonden voor model %s", modelNaam)
	}

	if meta.Tabelnaam == "" || meta.IDKolom == "" {
		return formeleTijdTarget{}, fmt.Errorf("onvolledige metamap voor %s: tabel of idkolom ontbreekt", meta.Typenaam)
	}

	if meta.Metatype == model.MetatypeEntiteit {
		return formeleTijdTarget{
			Entiteitnaam:        meta.Typenaam,
			EntiteitIDExpr:      fmt.Sprintf("%s.%s::text", meta.Tabelnaam, meta.IDKolom),
			Representatienaam:   "",
			RepresentatieIDExpr: "''",
		}, nil
	}

	bovenliggendeEntiteit, ok := model.MetaRegistry.GetBovenliggendeEntiteitMeta(meta.Typenaam)
	if !ok {
		return formeleTijdTarget{}, fmt.Errorf("geen bovenliggende entiteit gevonden voor type %s", meta.Typenaam)
	}
	if meta.EntiteitIDKolom == "" {
		return formeleTijdTarget{}, fmt.Errorf("entiteit FK ontbreekt in metamap voor type %s", meta.Typenaam)
	}

	// Versie-PK types (data/aanvang/einde): representatieID = rel_id (of ''), versie = versie
	// ENT-level _Aanvang/_Einde hebben géén rel_id; alleen hub-child subtypes wel.
	if meta.IDKolom == "versie" {
		repIDExpr := "''"
		if (meta.GESubtype == model.GESubtypeData || meta.GESubtype == model.GESubtypeAanvang || meta.GESubtype == model.GESubtypeEinde) && isHubChildSubtypeMetRelID(meta) {
			repIDExpr = fmt.Sprintf("%s.rel_id::text", meta.Tabelnaam)
		}
		return formeleTijdTarget{
			Entiteitnaam:        bovenliggendeEntiteit.Typenaam,
			EntiteitIDExpr:      fmt.Sprintf("%s.%s::text", meta.Tabelnaam, meta.EntiteitIDKolom),
			Representatienaam:   meta.Typenaam,
			RepresentatieIDExpr: repIDExpr,
			VersieExpr:          fmt.Sprintf("%s.versie", meta.Tabelnaam),
		}, nil
	}

	return formeleTijdTarget{
		Entiteitnaam:        bovenliggendeEntiteit.Typenaam,
		EntiteitIDExpr:      fmt.Sprintf("%s.%s::text", meta.Tabelnaam, meta.EntiteitIDKolom),
		Representatienaam:   meta.Typenaam,
		RepresentatieIDExpr: fmt.Sprintf("%s.%s::text", meta.Tabelnaam, meta.IDKolom),
	}, nil
}

func applyFormeleTijdFilterVoorModel(query *bun.SelectQuery, modelNaam string, peiltijdstip time.Time) *bun.SelectQuery {
	const activeWijziging = string(model.WijzigingstypeOpvoer)
	target, err := formeleTijdTargetVoorModel(modelNaam)
	if err != nil {
		if debugLogsEnabled() {
			fmt.Printf("HANDLER (full): formele tijdfilter fallback voor model %s: %v\n", modelNaam, err)
		}
		return query.Where("opvoer <= ?", peiltijdstip).
			Where("(afvoer IS NULL OR afvoer > ?)", peiltijdstip)
	}

	// Voeg optionele versie-conditie toe voor versie-PK types
	versieCondition := ""
	if target.VersieExpr != "" {
		versieCondition = fmt.Sprintf("\n\t\t\t  AND v.versie = %s", target.VersieExpr)
	}

	return query.Where(fmt.Sprintf(`
		(
			SELECT v.wijzigingstype
			FROM f_formele_wijziging_op_peil(?) AS v
			WHERE v.entiteitnaam = ?
			  AND v.entiteit_id = %s
			  AND v.representatienaam = ?
			  AND v.representatie_id = %s%s
			ORDER BY v.registratie_tijdstip DESC, v.wijziging_id DESC
			LIMIT 1
		) = ?
	`, target.EntiteitIDExpr, target.RepresentatieIDExpr, versieCondition), peiltijdstip, target.Entiteitnaam, target.Representatienaam, activeWijziging)
}

// ─── Afgeleide formele tijd op peiltijdstip ────────────────────────────────
//
// §4.4 (BE-review 2026-07-07): voorheen deed deze laag per entiteit én per
// onderliggend GE/hub-kind een aparte query op f_formele_wijziging_op_peil —
// een N+1 die bij een lijst van 100 entiteiten met 10 kinderen 1000+ queries
// per request opleverde. Nu wordt per request één set-based query gedaan voor
// alle entiteit-IDs tegelijk; de "laatste wijziging per representatie" wordt
// in Go bepaald (zelfde ordering als de vroegere per-rij query) en via een
// cache opgezocht tijdens de entity-walk.

type laatsteWijzigingOpPeil struct {
	Wijzigingstype      model.WijzigingstypeEnum `bun:"wijzigingstype"`
	RegistratieTijdstip time.Time                `bun:"registratie_tijdstip"`
}

// formeleWijzigingRij is één rij uit f_formele_wijziging_op_peil.
type formeleWijzigingRij struct {
	WijzigingID         int64                    `bun:"wijziging_id"`
	Wijzigingstype      model.WijzigingstypeEnum `bun:"wijzigingstype"`
	RegistratieTijdstip time.Time                `bun:"registratie_tijdstip"`
	EntiteitID          string                   `bun:"entiteit_id"`
	Representatienaam   string                   `bun:"representatienaam"`
	RepresentatieID     string                   `bun:"representatie_id"`
	Versie              *int64                   `bun:"versie"`
}

// isNieuwerDan spiegelt de ordering van de vroegere per-rij query:
// ORDER BY registratie_tijdstip DESC, wijziging_id DESC LIMIT 1.
func (rij formeleWijzigingRij) isNieuwerDan(ander formeleWijzigingRij) bool {
	if rij.RegistratieTijdstip.After(ander.RegistratieTijdstip) {
		return true
	}
	return rij.RegistratieTijdstip.Equal(ander.RegistratieTijdstip) && rij.WijzigingID > ander.WijzigingID
}

// formeleTijdKey identificeert een representatie binnen de cache.
type formeleTijdKey struct {
	EntiteitID        string
	Representatienaam string
	RepresentatieID   string
	Versie            int64
	HeeftVersie       bool
}

// formeleTijdCache bevat per sleutel de laatste wijziging op peil. Twee kaarten
// omdat de lookup zowel mét als zonder versie moet kunnen — precies zoals de
// vroegere per-rij query wel/niet op versie filterde.
type formeleTijdCache struct {
	metVersie    map[formeleTijdKey]formeleWijzigingRij
	zonderVersie map[formeleTijdKey]formeleWijzigingRij
}

func (cache *formeleTijdCache) bewaar(rij formeleWijzigingRij) {
	zonder := formeleTijdKey{EntiteitID: rij.EntiteitID, Representatienaam: rij.Representatienaam, RepresentatieID: rij.RepresentatieID}
	if huidig, ok := cache.zonderVersie[zonder]; !ok || rij.isNieuwerDan(huidig) {
		cache.zonderVersie[zonder] = rij
	}
	if rij.Versie == nil {
		return
	}
	met := zonder
	met.Versie = *rij.Versie
	met.HeeftVersie = true
	if huidig, ok := cache.metVersie[met]; !ok || rij.isNieuwerDan(huidig) {
		cache.metVersie[met] = rij
	}
}

// laatste zoekt de laatste wijziging voor een representatie; versie==nil
// betekent (net als vroeger) geen versie-filter.
func (cache *formeleTijdCache) laatste(entiteitID, representatienaam, representatieID string, versie *int64) *laatsteWijzigingOpPeil {
	key := formeleTijdKey{EntiteitID: entiteitID, Representatienaam: representatienaam, RepresentatieID: representatieID}
	var rij formeleWijzigingRij
	var ok bool
	if versie != nil {
		key.Versie = *versie
		key.HeeftVersie = true
		rij, ok = cache.metVersie[key]
	} else {
		rij, ok = cache.zonderVersie[key]
	}
	if !ok {
		return nil
	}
	return &laatsteWijzigingOpPeil{Wijzigingstype: rij.Wijzigingstype, RegistratieTijdstip: rij.RegistratieTijdstip}
}

// laadFormeleTijdCache haalt in één query alle wijzigingen-op-peil op voor de
// gegeven entiteit-IDs (van één entiteitstype) en bouwt de lookup-cache.
func laadFormeleTijdCache(ctx context.Context, entiteitnaam string, entiteitIDs []string, peiltijdstip time.Time) (*formeleTijdCache, error) {
	cache := &formeleTijdCache{
		metVersie:    make(map[formeleTijdKey]formeleWijzigingRij),
		zonderVersie: make(map[formeleTijdKey]formeleWijzigingRij),
	}
	if len(entiteitIDs) == 0 {
		return cache, nil
	}

	var rijen []formeleWijzigingRij
	err := DB.NewSelect().
		TableExpr("f_formele_wijziging_op_peil(?) AS v", peiltijdstip).
		ColumnExpr("v.wijziging_id").
		ColumnExpr("v.wijzigingstype").
		ColumnExpr("v.registratie_tijdstip").
		ColumnExpr("v.entiteit_id").
		ColumnExpr("v.representatienaam").
		ColumnExpr("v.representatie_id").
		ColumnExpr("v.versie").
		Where("v.entiteitnaam = ?", entiteitnaam).
		Where("v.entiteit_id IN (?)", bun.In(entiteitIDs)).
		Scan(verzoekContext(ctx), &rijen)
	if err != nil && !isNoRows(err) {
		return nil, err
	}

	for _, rij := range rijen {
		cache.bewaar(rij)
	}
	return cache, nil
}

// zetAfgeleideFormeleTijdUitCache zet opvoer/afvoer op een representatie op
// basis van de cache (vervangt de vroegere per-representatie query).
func zetAfgeleideFormeleTijdUitCache(representatie model.HeeftOpvoerAfvoer, cache *formeleTijdCache,
	entiteitID, representatienaam, representatieID string, versie *int64) {
	representatie.SetOpvoer(nil)
	representatie.SetAfvoer(nil)

	wijziging := cache.laatste(entiteitID, representatienaam, representatieID, versie)
	if wijziging == nil {
		return
	}

	t := wijziging.RegistratieTijdstip
	switch wijziging.Wijzigingstype {
	case model.WijzigingstypeOpvoer:
		representatie.SetOpvoer(&t)
	case model.WijzigingstypeAfvoer:
		representatie.SetAfvoer(&t)
	}
}

// entiteitMetaVoorFullEntity bepaalt op basis van het concrete full-model de bijbehorende
// entiteit-meta uit de MetaRegistry. De functie verwacht een niet-nil pointer naar een full entiteit.
func entiteitMetaVoorFullEntity(entity any) (model.TypeMeta, error) {
	v := reflect.ValueOf(entity)
	if !v.IsValid() || v.Kind() != reflect.Ptr || v.IsNil() {
		return model.TypeMeta{}, fmt.Errorf("full entity moet een niet-nil pointer zijn")
	}

	modelNaam := v.Elem().Type().Name()
	meta, ok := typeMetaVoorModelNaam(modelNaam)
	if !ok {
		return model.TypeMeta{}, fmt.Errorf("geen metamap-entry gevonden voor full entity model %s", modelNaam)
	}
	if meta.Metatype != model.MetatypeEntiteit {
		return model.TypeMeta{}, fmt.Errorf("type %s is geen entiteit", meta.Typenaam)
	}

	return meta, nil
}

// bepaalRepIDVersieVoorFormeleTijd bepaalt de cache-sleutelvelden voor een
// (hub-)kindrepresentatie: versie-PK types gebruiken GetID() als versie en
// rel_id (indien aanwezig) als representatieID; overige types gebruiken GetID()
// als representatieID zonder versie.
func bepaalRepIDVersieVoorFormeleTijd(typenaam string, rep model.FormeleRepresentatie) (string, *int64) {
	kindMeta, ok := model.MetaRegistry.GetTypeMeta(typenaam)
	if ok && kindMeta.IDKolom == "versie" {
		var versie *int64
		if vi, viOK := anyNaarInt(rep.GetID()); viOK {
			v64 := int64(vi)
			versie = &v64
		}
		repID := ""
		if relID, err := haalIntWaardeVoorKolomUitRepresentatie(rep, "rel_id"); err == nil && relID != 0 {
			repID = fmt.Sprint(relID)
		}
		return repID, versie
	}
	return fmt.Sprint(rep.GetID()), nil
}

// vulAfgeleideFormeleTijdVoorFullSlice verwerkt een volledige lijst van full
// entiteiten set-based: één cache-query voor alle entiteit-IDs, daarna een
// pure in-memory walk per entiteit.
func vulAfgeleideFormeleTijdVoorFullSlice(ctx context.Context, entities any, peiltijdstip time.Time) error {
	v := reflect.ValueOf(entities)
	if !v.IsValid() || v.Kind() != reflect.Ptr || v.IsNil() {
		return fmt.Errorf("entities moet een niet-nil pointer naar slice zijn")
	}

	sliceValue := v.Elem()
	if sliceValue.Kind() != reflect.Slice {
		return fmt.Errorf("entities moet een pointer naar slice zijn")
	}
	if sliceValue.Len() == 0 {
		return nil
	}

	// Alle elementen zijn van hetzelfde type; meta afleiden van het eerste.
	meta, err := entiteitMetaVoorFullEntity(sliceValue.Index(0).Addr().Interface())
	if err != nil {
		return err
	}

	entiteitIDs := make([]string, 0, sliceValue.Len())
	for i := 0; i < sliceValue.Len(); i++ {
		hasID, ok := sliceValue.Index(i).Addr().Interface().(model.HasID)
		if !ok {
			return fmt.Errorf("full entity %s implementeert HasID niet", meta.Typenaam)
		}
		entiteitIDs = append(entiteitIDs, fmt.Sprint(hasID.GetID()))
	}

	cache, err := laadFormeleTijdCache(ctx, meta.Typenaam, entiteitIDs, peiltijdstip)
	if err != nil {
		return err
	}

	for i := 0; i < sliceValue.Len(); i++ {
		if err := vulFormeleTijdVoorEntityUitCache(sliceValue.Index(i).Addr().Interface(), meta, cache); err != nil {
			return err
		}
	}

	return nil
}

// vulAfgeleideFormeleTijdVoorFullEntity leidt opvoer/afvoer af voor één full
// entiteit (één cache-query voor dit ene ID, daarna de in-memory walk).
func vulAfgeleideFormeleTijdVoorFullEntity(c *gin.Context, entity any, peiltijdstip time.Time) error {
	meta, err := entiteitMetaVoorFullEntity(entity)
	if err != nil {
		return err
	}

	hasID, ok := entity.(model.HasID)
	if !ok {
		return fmt.Errorf("full entity %s implementeert HasID niet", meta.Typenaam)
	}

	cache, err := laadFormeleTijdCache(c, meta.Typenaam, []string{fmt.Sprint(hasID.GetID())}, peiltijdstip)
	if err != nil {
		return err
	}

	return vulFormeleTijdVoorEntityUitCache(entity, meta, cache)
}

// vulFormeleTijdVoorEntityUitCache is de generieke walk over entiteit →
// GE's/relaties → hub-kinderen, nu zonder queries: alle lookups komen uit de
// vooraf geladen cache.
func vulFormeleTijdVoorEntityUitCache(entity any, meta model.TypeMeta, cache *formeleTijdCache) error {
	hasID, ok := entity.(model.HasID)
	if !ok {
		return fmt.Errorf("full entity %s implementeert HasID niet", meta.Typenaam)
	}

	formeleEntiteit, ok := entity.(model.HeeftOpvoerAfvoer)
	if !ok {
		return fmt.Errorf("full entity %s implementeert HeeftOpvoerAfvoer niet", meta.Typenaam)
	}

	entiteitID := fmt.Sprint(hasID.GetID())
	zetAfgeleideFormeleTijdUitCache(formeleEntiteit, cache, entiteitID, "", "", nil)

	metKinderen, ok := entity.(model.HeeftOnderliggendeGegevenselementen)
	if !ok {
		return nil
	}

	for _, kind := range metKinderen.GeefOnderliggendeGegevenselementen() {
		if kind.Representatie == nil {
			continue
		}

		repID, versie := bepaalRepIDVersieVoorFormeleTijd(kind.Typenaam, kind.Representatie)
		zetAfgeleideFormeleTijdUitCache(kind.Representatie, cache, entiteitID, kind.Typenaam, repID, versie)

		// Afdalen in hub-kinderen (Data/Aanvang/Einde) voor formele-tijdafleiding
		if hubMetKinderen, hubOK := kind.Representatie.(model.HeeftOnderliggendeGegevenselementen); hubOK {
			for _, hubKind := range hubMetKinderen.GeefOnderliggendeGegevenselementen() {
				if hubKind.Representatie == nil {
					continue
				}
				hkRepID, hkVersie := bepaalRepIDVersieVoorFormeleTijd(hubKind.Typenaam, hubKind.Representatie)
				zetAfgeleideFormeleTijdUitCache(hubKind.Representatie, cache, entiteitID, hubKind.Typenaam, hkRepID, hkVersie)
			}
		}
	}

	return nil
}

func maakFullEntiteitLinksVoorRegistratie(reg model.Registratie) []map[string]string {
	seen := make(map[string]bool)
	links := make([]map[string]string, 0)

	for _, wijziging := range reg.Wijzigingen {
		if wijziging.Entiteitnaam == "" || wijziging.EntiteitID == "" {
			continue
		}
		segment, ok := entiteitNaamNaarFullPathSegment(wijziging.Entiteitnaam)
		if !ok {
			continue
		}
		link := fmt.Sprintf("%s/%s", segment, wijziging.EntiteitID)
		if !seen[link] {
			seen[link] = true
			links = append(links, map[string]string{"href": link})
		}
	}

	return links
}

// MakeGetRegistratiesMetWijzigingenHandler returns registraties with child wijzigingen.
// Bij peiltijdstip-filter geldt voor beide: tijdstip <= peiltijdstip.
func MakeGetRegistratiesMetWijzigingenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		const (
			defaultPage = 1
			defaultSize = 20
			maxSize     = 2000
		)

		page := defaultPage
		size := defaultSize

		if p := c.Query("page"); p != "" {
			v, err := strconv.Atoi(p)
			if err != nil || v <= 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid 'page' parameter"})
				return
			}
			page = v
		}

		if s := c.Query("size"); s != "" {
			v, err := strconv.Atoi(s)
			if err != nil || v <= 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid 'size' parameter"})
				return
			}
			if v > maxSize {
				size = maxSize
			} else {
				size = v
			}
		}

		offset := (page - 1) * size

		ta, tb, err := parseRegistratieIntervalUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		typeFilter, err := parseRegistratietypesUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		peiltijdstip, err := parsePeiltijdstipUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		registraties := make([]model.Registratie, 0)
		query := DB.NewSelect().Model(&registraties)

		// Domein-filter: ?domein=np-loc filtert op registraties die dat domein bevatten
		if domeinFilter := c.Query("domein"); domeinFilter != "" {
			query = query.Where("domeinen @> ARRAY[?]::text[]", domeinFilter)
		}

		if len(typeFilter) > 0 {
			query = query.Where("registratietype IN (?)", bun.In(typeFilter))
		}
		if ta != nil || tb != nil {
			if ta != nil {
				query = query.Where("tijdstip >= ?", *ta)
			}
			if tb != nil {
				query = query.Where("tijdstip <= ?", *tb)
			}
			query = query.Relation("Wijzigingen", func(relQuery *bun.SelectQuery) *bun.SelectQuery {
				if ta != nil {
					relQuery = relQuery.Where("tijdstip >= ?", *ta)
				}
				if tb != nil {
					relQuery = relQuery.Where("tijdstip <= ?", *tb)
				}
				return relQuery
			})
		} else if peiltijdstip != nil {
			query = query.Where("tijdstip <= ?", *peiltijdstip)
			query = query.Relation("Wijzigingen", func(relQuery *bun.SelectQuery) *bun.SelectQuery {
				return relQuery.Where("tijdstip <= ?", *peiltijdstip)
			})
		} else {
			query = query.Relation("Wijzigingen")
		}

		err = query.
			Limit(size).
			Offset(offset).
			Scan(c.Request.Context())
		if err != nil {
			interneFout(c, "kon lijst van registraties niet ophalen", err)
			return
		}

		hasMore := len(registraties) == size
		registratieResponses := make([]any, 0, len(registraties))
		for _, reg := range registraties {
			regMap, err := structNaarMap(reg)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to map registratie response: %v", err)})
				return
			}
			regMap["full_entiteit_links"] = maakFullEntiteitLinksVoorRegistratie(reg)
			registratieResponses = append(registratieResponses, regMap)
		}

		c.JSON(http.StatusOK, gin.H{
			"Registraties": registratieResponses,
			"page":         page,
			"size":         size,
			"has_more":     hasMore,
		})
	}
}

// MakeGetRegistratieMetWijzigingenByIDHandler returns one registratie by id with child wijzigingen.
func MakeGetRegistratieMetWijzigingenByIDHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		idParam := c.Param("id")
		if idParam == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "ID must be present"})
			return
		}

		if _, err := strconv.Atoi(idParam); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid 'id' parameter"})
			return
		}

		var reg model.Registratie
		err := DB.NewSelect().
			Model(&reg).
			Where("id = ?", idParam).
			Relation("Wijzigingen").
			Scan(c.Request.Context())
		if err != nil {
			if isNoRows(err) {
				c.JSON(http.StatusNotFound, gin.H{"message": "Registratie not found"})
				return
			}
			interneFout(c, "kon registratie niet ophalen", err)
			return
		}

		regMap, err := structNaarMap(reg)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to map registratie response: %v", err)})
			return
		}
		regMap["full_entiteit_links"] = maakFullEntiteitLinksVoorRegistratie(reg)

		c.JSON(http.StatusOK, regMap)
	}
}

// addOnderliggendeRelations voegt Relation()-calls toe aan een Bun query voor alle
// directe kinderen van een type, inclusief geneste relaties voor hubs.
//
// v06: Hub-types (GESubtypeHub) hebben eigen onderliggende (Data, Aanvang, Einde).
// Deze worden als geneste Relation() calls toegevoegd zodat Bun ze in één query
// meeneemt. Bij peiltijdstip-filtering wordt ook op het geneste niveau gefilterd.
func addOnderliggendeRelations(query *bun.SelectQuery, meta model.TypeMeta, peiltijdstip *time.Time) *bun.SelectQuery {
	// Bij subtypes wordt de ouder-entiteit niet hier genest geladen maar apart, in
	// laadOuderVoorSubtypes (via laadHubKinderenNaQuery). Genest via de belongs-to werkte niet:
	// de onderliggende GE's van de ouder kwamen niet mee, en met een peiltijdstip gaf het
	// "missing FROM-clause entry" (overerving over domeinen heen, 26-10-2026).

	for _, rel := range meta.OnderliggendeGegevenselementen {
		capturedRel := rel
		childMeta, childOK := model.MetaRegistry.GetTypeMeta(capturedRel.Doeltype)

		// Controleer of het kind een hub is met eigen onderliggende (Data/Aanvang/Einde)
		isHub := childOK && childMeta.GESubtype == model.GESubtypeHub && len(childMeta.OnderliggendeGegevenselementen) > 0

		if isHub {
			query = query.Relation(capturedRel.Rolnaam, func(q *bun.SelectQuery) *bun.SelectQuery {
				if peiltijdstip != nil {
					q = applyFormeleTijdFilterVoorModel(q, capturedRel.Doeltype, *peiltijdstip)
				}
				// Workaround Bun v1.1.14:
				// Geneste has-many onder hubs (hub -> data/aanvang/einde) veroorzaakt
				// "reflect: call of reflect.Value.Field on zero Value" tijdens selectMany.
				// Hub-kinderen worden apart geladen via laadHubKinderenNaQuery() na de Scan.
				return q
			})
		} else {
			if peiltijdstip != nil {
				capturedDoeltype := capturedRel.Doeltype
				query = query.Relation(capturedRel.Rolnaam, func(relQuery *bun.SelectQuery) *bun.SelectQuery {
					return applyFormeleTijdFilterVoorModel(relQuery, capturedDoeltype, *peiltijdstip)
				})
			} else {
				query = query.Relation(capturedRel.Rolnaam)
			}
		}
	}
	return query
}

// laadHubKinderenNaQuery laadt Data/Aanvang/Einde records voor hub-types die in de
// hoofd-query niet genest werden geladen (Bun v1.1.14 workaround: geneste has-many
// relaties met callbacks veroorzaken een panic). Per child-type wordt één batch-query
// gedaan, ongeacht het aantal entiteiten.
func laadHubKinderenNaQuery(ctx context.Context, entitiesOrEntity any, entityMeta model.TypeMeta, peiltijdstip *time.Time) error {
	val := reflect.ValueOf(entitiesOrEntity)
	if val.Kind() == reflect.Ptr {
		val = val.Elem()
	}

	var entityValues []reflect.Value
	if val.Kind() == reflect.Slice {
		for i := 0; i < val.Len(); i++ {
			entityValues = append(entityValues, val.Index(i))
		}
	} else if val.Kind() == reflect.Struct {
		entityValues = []reflect.Value{val}
	}

	if len(entityValues) == 0 {
		return nil
	}

	// Verzamel alle unieke entiteit-IDs (eenmalig)
	entIDs := make([]int, 0, len(entityValues))
	seen := make(map[int]bool)
	for _, ev := range entityValues {
		intf := ev.Addr().Interface()
		id, err := haalIntWaardeVoorKolomUitRepresentatie(intf, entityMeta.IDKolom)
		if err != nil || id == 0 || seen[id] {
			continue
		}
		seen[id] = true
		entIDs = append(entIDs, id)
	}
	if len(entIDs) == 0 {
		return nil
	}

	// Per hub-type, per child-type: één batch-query
	for _, rel := range entityMeta.OnderliggendeGegevenselementen {
		hubMeta, ok := model.MetaRegistry.GetTypeMeta(rel.Doeltype)
		if !ok || hubMeta.GESubtype != model.GESubtypeHub || len(hubMeta.OnderliggendeGegevenselementen) == 0 {
			continue
		}

		for _, childRel := range hubMeta.OnderliggendeGegevenselementen {
			childMeta, gcOK := model.MetaRegistry.GetTypeMeta(childRel.Doeltype)
			if !gcOK || childMeta.SliceFactory == nil {
				continue
			}

			childSlice := childMeta.SliceFactory()
			query := DB.NewSelect().
				Model(childSlice).
				Where(childMeta.EntiteitIDKolom+" IN (?)", bun.In(entIDs))

			if peiltijdstip != nil {
				query = applyFormeleTijdFilterVoorModel(query, childRel.Doeltype, *peiltijdstip)
			}

			if err := query.Scan(verzoekContext(ctx)); err != nil {
				return fmt.Errorf("laadHubKinderen %s: %v", childRel.Doeltype, err)
			}

			// Bouw lookup-map: (entID, relID) → indices in de opgehaalde slice
			childSliceVal := reflect.ValueOf(childSlice).Elem()
			type lk struct{ e, r int }
			childMap := make(map[lk][]int)
			for k := 0; k < childSliceVal.Len(); k++ {
				cPtr := childSliceVal.Index(k).Addr().Interface()
				eID, _ := haalIntWaardeVoorKolomUitRepresentatie(cPtr, childMeta.EntiteitIDKolom)
				rID, _ := haalIntWaardeVoorKolomUitRepresentatie(cPtr, "rel_id")
				childMap[lk{eID, rID}] = append(childMap[lk{eID, rID}], k)
			}

			// Verdeel de opgehaalde records over de juiste hub-structs
			for _, entityVal := range entityValues {
				ev := entityVal
				if ev.Kind() == reflect.Ptr {
					ev = ev.Elem()
				}
				hubsField := ev.FieldByName(rel.Rolnaam)
				if !hubsField.IsValid() || hubsField.Kind() != reflect.Slice {
					continue
				}
				for j := 0; j < hubsField.Len(); j++ {
					hub := hubsField.Index(j)
					hPtr := hub.Addr().Interface()
					eID, _ := haalIntWaardeVoorKolomUitRepresentatie(hPtr, hubMeta.EntiteitIDKolom)
					rID, _ := haalIntWaardeVoorKolomUitRepresentatie(hPtr, "rel_id")

					indices := childMap[lk{eID, rID}]
					cField := hub.FieldByName(childRel.Rolnaam)
					if !cField.IsValid() || !cField.CanSet() {
						continue
					}
					newSlice := reflect.MakeSlice(cField.Type(), len(indices), len(indices))
					for idx, srcIdx := range indices {
						newSlice.Index(idx).Set(childSliceVal.Index(srcIdx))
					}
					cField.Set(newSlice)
				}
			}
		}
	}

	// Bij subtypes: de ouder-entiteit volledig laden en aan elk subtype-record hangen.
	if entityMeta.ParentTypenaam != "" {
		if err := laadOuderVoorSubtypes(ctx, entityValues, entityMeta, peiltijdstip); err != nil {
			return err
		}
	}

	return nil
}

// laadOuderVoorSubtypes laadt voor subtype-records (erft, TPT: zelfde id als de ouder) de
// ouder-entiteit in /full-vorm — met haar GE's, relaties en hub-kinderen, op hetzelfde formele
// peilmoment — in één batch, en zet die in het veld Parent<Ouder> van elk record. Werkt recursief
// via laadHubKinderenNaQuery als de ouder zelf weer een subtype is. Sinds 26-10-2026; daarvóór
// kwam de ouder kaal mee (alleen haar id).
func laadOuderVoorSubtypes(ctx context.Context, kinderen []reflect.Value, meta model.TypeMeta, peiltijdstip *time.Time) error {
	ouderMeta, ok := model.MetaRegistry.GetTypeMeta(meta.ParentTypenaam)
	if !ok || ouderMeta.SliceFactory == nil || ouderMeta.IDKolom == "" {
		return nil
	}
	ids := make([]int, 0, len(kinderen))
	gezien := map[int]bool{}
	for _, kv := range kinderen {
		ev := kv
		if ev.Kind() == reflect.Ptr {
			ev = ev.Elem()
		}
		id, err := haalIntWaardeVoorKolomUitRepresentatie(ev.Addr().Interface(), meta.IDKolom)
		if err == nil && id != 0 && !gezien[id] {
			gezien[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	ouders := ouderMeta.SliceFactory()
	query := DB.NewSelect().Model(ouders)
	if peiltijdstip != nil {
		query = applyFormeleTijdFilterVoorModel(query, ouderMeta.Typenaam, *peiltijdstip)
	}
	query = addOnderliggendeRelations(query, ouderMeta, peiltijdstip)
	if err := query.Where("?TableAlias."+ouderMeta.IDKolom+" IN (?)", bun.In(ids)).Scan(verzoekContext(ctx)); err != nil && !isNoRows(err) {
		return fmt.Errorf("ouder %s van %s laden: %v", ouderMeta.Typenaam, meta.Typenaam, err)
	}
	if err := laadHubKinderenNaQuery(ctx, ouders, ouderMeta, peiltijdstip); err != nil {
		return err
	}
	ouderSlice := reflect.ValueOf(ouders).Elem()
	perID := make(map[int]reflect.Value, ouderSlice.Len())
	for k := 0; k < ouderSlice.Len(); k++ {
		id, err := haalIntWaardeVoorKolomUitRepresentatie(ouderSlice.Index(k).Addr().Interface(), ouderMeta.IDKolom)
		if err == nil {
			perID[id] = ouderSlice.Index(k).Addr()
		}
	}
	veldnaam := "Parent" + meta.ParentTypenaam
	for _, kv := range kinderen {
		ev := kv
		if ev.Kind() == reflect.Ptr {
			ev = ev.Elem()
		}
		veld := ev.FieldByName(veldnaam)
		if !veld.IsValid() || !veld.CanSet() {
			continue
		}
		id, err := haalIntWaardeVoorKolomUitRepresentatie(ev.Addr().Interface(), meta.IDKolom)
		if err != nil {
			continue
		}
		if ouder, ok := perID[id]; ok && ouder.Type().AssignableTo(veld.Type()) {
			veld.Set(ouder)
		}
	}
	return nil
}

// MakeGetFullEntitiesByMetaHandler returns a gin.HandlerFunc that retrieves full entities defined by TypeMeta.Factory.
func MakeGetFullEntitiesByMetaHandler(meta model.TypeMeta) gin.HandlerFunc {
	return func(c *gin.Context) {
		const (
			defaultPage = 1
			defaultSize = 20
			maxSize     = 2000
		)

		if meta.Factory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Factory ontbreekt voor type " + meta.Typenaam})
			return
		}
		if meta.SliceFactory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "SliceFactory ontbreekt voor type " + meta.Typenaam})
			return
		}

		page := defaultPage
		size := defaultSize

		if p := c.Query("page"); p != "" {
			v, err := strconv.Atoi(p)
			if err != nil || v <= 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid 'page' parameter"})
				return
			}
			page = v
		}

		if s := c.Query("size"); s != "" {
			v, err := strconv.Atoi(s)
			if err != nil || v <= 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid 'size' parameter"})
				return
			}
			if v > maxSize {
				size = maxSize
			} else {
				size = v
			}
		}

		offset := (page - 1) * size
		entities := meta.SliceFactory()
		query := DB.NewSelect().Model(entities)

		peiltijdstip, err := parsePeiltijdstipUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		geldigOp, err := parseGeldigOpUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if peiltijdstip != nil {
			query = applyFormeleTijdFilterVoorModel(query, meta.Typenaam, *peiltijdstip)
		}

		// Toegangsbeleid op de verzoekzijde (stap E'): 403 vóór de query als niets van deze
		// route toegestaan is; het residu van voorwaardelijke regels gaat als WHERE mee in de
		// data- én de telquery (stap C), zodat total_count en has_more kloppen.
		bundel := pep.ActiefVoor(meta)
		if bundel != nil {
			if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
				pep.WeigerFout(c, err)
				return
			}
			query = pep.PasResiduToe(c, query, meta, peiltijdstip)
		}

		query = addOnderliggendeRelations(query, meta, peiltijdstip)

		// Vaste volgorde op id (18-11-2026): zonder ORDER BY is paginering niet stabiel.
		if meta.IDKolom != "" {
			query = query.OrderExpr("?TableAlias.? ASC", bun.Ident(meta.IDKolom))
		}

		err = query.
			Limit(size).
			Offset(offset).
			Scan(c.Request.Context())
		if err != nil {
			interneFout(c, "kon lijst van "+meta.Typenaam+" niet ophalen", err)
			return
		}

		// Post-load hub-kinderen (Data/Aanvang/Einde) die niet genest geladen konden worden (Bun v1.1.14 workaround)
		if err := laadHubKinderenNaQuery(c, entities, meta, peiltijdstip); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to load hub children: %v", err)})
			return
		}

		if peiltijdstip != nil {
			if err := vulAfgeleideFormeleTijdVoorFullSlice(c, entities, *peiltijdstip); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to derive formele tijdstippen: %v", err)})
				return
			}
		}

		// Materieel tijdreizen (geldigOp): snoei tot wat op dat moment geldt. Entiteiten die dan
		// niet bestaan vallen weg uit de pagina (total_count telt vóór het snoeien).
		if geldigOp != nil {
			model.FilterSliceMaterieelGeldigOp(entities, meta, *geldigOp, peiltijdstip)
		}

		// Met een peiltijdstip telt total_count (en dus has_more) wat er op dat moment bestond,
		// niet alles wat er ooit geregistreerd is: anders verandert het antwoord op een vast
		// peilmoment met elke latere registratie (gevonden met de tijdreiscontrole van de
		// regressiesuite, 30-11-2026).
		telQuery := DB.NewSelect().Model(meta.Factory())
		if peiltijdstip != nil {
			telQuery = applyFormeleTijdFilterVoorModel(telQuery, meta.Typenaam, *peiltijdstip)
		}
		// Toegangsbeleid: hetzelfde residu als op de lijst, zodat de telling klopt.
		if bundel != nil {
			telQuery = pep.PasResiduToe(c, telQuery, meta, peiltijdstip)
		}
		total, err := telQuery.Count(c.Request.Context())
		if err != nil {
			interneFout(c, "kon aantal "+meta.Typenaam+" niet bepalen", err)
			return
		}
		hasMore := offset+size < total

		responseEntities := entities
		if peiltijdstip != nil && !toonAfvoerInResponse(c) {
			responseEntities, err = sanitizeResponseWithoutAfvoer(entities)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to sanitize response: %v", err)})
				return
			}
		}

		// Verrijk relatie-items met weergavenamen van doelentiteiten
		responseEntities, _ = verrijkResponseMetWeergavenamen(c, responseEntities, meta)

		// Toegangsbeleid: per record snoeien tot wat het subject mag bekijken. Na een dekkend
		// residu als WHERE beslist dit niet meer per record over de voorwaardelijke paden.
		if bundel != nil {
			gefilterd, magType, err := pep.FilterLijst(c, bundel, meta, responseEntities)
			if err != nil {
				interneFout(c, "kon antwoord niet filteren op toegangsbeleid", err)
				return
			}
			if !magType {
				pep.Weiger(c)
				return
			}
			// total_count/has_more tellen vóór het snoeien; met een residu als WHERE kloppen ze.
			responseEntities = gefilterd
		}

		c.JSON(http.StatusOK, gin.H{
			responseCollectionKey(meta): responseEntities,
			"page":                      page,
			"size":                      size,
			"has_more":                  hasMore,
			"total_count":               total,
		})
	}
}

// MakeGetFullEntityByMetaHandler returns a gin.HandlerFunc that retrieves one full entity by meta.IDKolom.
func MakeGetFullEntityByMetaHandler(meta model.TypeMeta) gin.HandlerFunc {
	return func(c *gin.Context) {
		if meta.Factory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Factory ontbreekt voor type " + meta.Typenaam})
			return
		}
		if meta.IDKolom == "" {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "IDKolom ontbreekt voor type " + meta.Typenaam})
			return
		}

		entityID := c.Param("id")
		if entityID == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "ID must be present"})
			return
		}

		entity := meta.Factory()
		hasID, ok := entity.(model.HasID)
		if !ok {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Factory levert geen HasID voor type " + meta.Typenaam})
			return
		}

		query := DB.NewSelect().Model(entity)

		peiltijdstip, err := parsePeiltijdstipUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		geldigOp, err := parseGeldigOpUitQuerystring(c)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if peiltijdstip != nil {
			query = applyFormeleTijdFilterVoorModel(query, meta.Typenaam, *peiltijdstip)
		}

		// Toegangsbeleid op de verzoekzijde (stap E'): 403 vóór de query als niets van deze
		// route mag; het residu van voorwaardelijke regels als WHERE (stap C), zodat een record
		// dat er niet aan voldoet 404 geeft en een record dat terugkomt eraan voldoet.
		bundel := pep.ActiefVoor(meta)
		if bundel != nil {
			if _, err := pep.BeoordeelREST(c, bundel, meta, true); err != nil {
				pep.WeigerFout(c, err)
				return
			}
			query = pep.PasResiduToe(c, query, meta, peiltijdstip)
		}

		query = addOnderliggendeRelations(query, meta, peiltijdstip)

		err = query.
			Where(meta.IDKolom+" = ?", entityID).
			Scan(c.Request.Context())
		// §4.2: bun geeft sql.ErrNoRows bij een onbekend ID → 404 (geen 500).
		if scanFoutNaar404OfInterneFout(c, err, meta.Typenaam) {
			return
		}

		// Post-load hub-kinderen (Data/Aanvang/Einde) die niet genest geladen konden worden (Bun v1.1.14 workaround)
		if err := laadHubKinderenNaQuery(c, entity, meta, peiltijdstip); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to load hub children: %v", err)})
			return
		}

		if peiltijdstip != nil {
			if err := vulAfgeleideFormeleTijdVoorFullEntity(c, entity, *peiltijdstip); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to derive formele tijdstippen: %v", err)})
				return
			}
		}

		if isZeroID(hasID.GetID()) {
			c.JSON(http.StatusNotFound, gin.H{"message": meta.Typenaam + " not found"})
			return
		}

		// Materieel tijdreizen (geldigOp): snoei tot wat op dat moment geldt; bestaat de
		// entiteit zelf dan niet (eigen aanvang/einde), dan 404.
		if geldigOp != nil && !model.SnoeiMaterieelGeldigOp(entity, meta, *geldigOp, peiltijdstip) {
			c.JSON(http.StatusNotFound, gin.H{"message": meta.Typenaam + " bestaat niet op " + geldigOp.String()})
			return
		}

		var responseEntity any = entity
		if peiltijdstip != nil && !toonAfvoerInResponse(c) {
			responseEntity, err = sanitizeResponseWithoutAfvoer(entity)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to sanitize response: %v", err)})
				return
			}
		}

		// Verrijk relatie-items met weergavenamen van doelentiteiten
		responseEntity, _ = verrijkResponseMetWeergavenamen(c, responseEntity, meta)

		// Toegangsbeleid: per record snoeien (na een dekkend residu zonder beslissing per veld).
		if bundel != nil {
			uit, magType, zichtbaar, err := pep.FilterEen(c, bundel, meta, responseEntity)
			if err != nil {
				interneFout(c, "kon antwoord niet filteren op toegangsbeleid", err)
				return
			}
			if !magType {
				pep.Weiger(c)
				return
			}
			if !zichtbaar {
				c.JSON(http.StatusNotFound, gin.H{"message": meta.Typenaam + " not found"})
				return
			}
			responseEntity = uit
		}

		c.JSON(http.StatusOK, responseEntity)
	}
}

// MakeAddFullEntityByMetaHandler is verwijderd (BE-review 2026-07-07, §3.5):
// de handler deed directe INSERTs buiten de bitemporele boekhouding om.
// POST /full/{padnaam} loopt nu via MakeAddEntityViaEngineHandler
// (opvoer_handlers.go), die delegeert naar RegistreerJSONCore.
