package handlers

import (
	"fmt"
	"net/http"
	"reflect"
	"strconv"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

func responseCollectionKey(meta model.TypeMeta) string {
	if strings.TrimSpace(meta.Meervoud) != "" {
		return meta.Meervoud
	}
	if strings.TrimSpace(meta.Padnaam) != "" {
		return meta.Padnaam
	}
	return meta.Typenaam + "s"
}

// zoekbareKolommen extraheert de bun-kolomnamen van alle string-velden uit het
// model dat door meta.DBFactory wordt gecreëerd. Het resultaat wordt gebruikt
// voor de ?q= ILIKE-zoekopdracht in de lijsthandler.
func zoekbareKolommen(meta model.TypeMeta) []string {
	if meta.DBFactory == nil {
		return nil
	}
	instance := meta.DBFactory()
	t := reflect.TypeOf(instance)
	if t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	var cols []string
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		if f.Type.Kind() != reflect.String {
			continue
		}
		bunTag := f.Tag.Get("bun")
		if bunTag == "" || bunTag == "-" {
			continue
		}
		col := strings.SplitN(bunTag, ",", 2)[0]
		if col == "" {
			continue
		}
		cols = append(cols, col)
	}
	return cols
}

// alleKolommen extraheert alle bun-kolomnamen uit het model dat door meta.DBFactory
// wordt gecreëerd. Het resultaat is een set (map) voor validatie van sort/filter kolommen.
func alleKolommen(meta model.TypeMeta) map[string]bool {
	if meta.DBFactory == nil {
		return nil
	}
	instance := meta.DBFactory()
	t := reflect.TypeOf(instance)
	if t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	cols := make(map[string]bool)
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		bunTag := f.Tag.Get("bun")
		if bunTag == "" || bunTag == "-" {
			continue
		}
		col := strings.SplitN(bunTag, ",", 2)[0]
		if col != "" {
			cols[col] = true
		}
	}
	return cols
}

// isVeiligeKolomnaam controleert of een kolomnaam alleen veilige tekens bevat
// (letters, cijfers, underscore). Defense-in-depth tegen SQL injection.
func isVeiligeKolomnaam(col string) bool {
	if len(col) == 0 {
		return false
	}
	for _, ch := range col {
		if !((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '_') {
			return false
		}
	}
	return true
}

// filterClause beschrijft één WHERE-conditie met bijbehorende argumenten.
// Wordt gebruikt om dezelfde filters op zowel de data- als count-query toe te passen.
type filterClause struct {
	condition string
	args      []interface{}
}

// TODO: full entity get and post to include all fields, not just ID.
// This will require changes to the model structs and the handlers
// to bind JSON to the full struct instead of just an ID field.
// The current implementation is a simplified version for demonstration purposes.

/*
Updated MakeGetEntitiesHandler in core_handlers.go to:
	-Parse query params page (default 1) and size (default 20, capped at 100).
	-Validate parameters (respond 400 on invalid values).
	-Apply Limit(size) and Offset((page-1)*size) to the Bun query.
	-Return JSON with the entities and pagination metadata:
		- page, size, has_more (true if returned count == page size).

Why this approach
-Uses simple offset pagination which is easy to consume and implement with Bun.
-Returning has_more avoids an extra COUNT query and is efficient for common use cases.
*/

// MakeAddEntityHandler is verwijderd (BE-review 2026-07-07, §3.5): de handler
// deed directe INSERTs en werd alleen nog gebruikt voor POST /registraties en
// POST /wijzigingen — routes waarmee clients audit-records konden aanmaken of
// vervalsen. Die routes zijn read-only geworden; registraties ontstaan
// uitsluitend via POST /registratie/ (RegistreerCore).

// MakeGetEntitiesHandler returns a gin.HandlerFunc that retrieves entities of type T with pagination
func MakeGetEntitiesHandler[T any](entity_name string) gin.HandlerFunc {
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

		var entities []T
		err := DB.NewSelect().
			Model(&entities). // laadt alleen de entiteiten, zonder gerelateerde gegevenselementen
			Limit(size).
			Offset(offset).
			Scan(c.Request.Context())
		if err != nil {
			interneFout(c, "kon lijst van "+entity_name+" niet ophalen", err)
			return
		}

		hasMore := len(entities) == size

		c.JSON(http.StatusOK, gin.H{
			entity_name: entities,
			"page":      page,
			"size":      size,
			"has_more":  hasMore,
		})
	}
}

// MakeGetEntityHandler returns a gin.HandlerFunc that retrieves a single entity by id
func MakeGetEntityHandler[T model.HasID](entity_name string) gin.HandlerFunc {
	return func(c *gin.Context) {
		entityID := c.Param("id")
		if entityID == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "ID must be present"})
			return
		}

		var entity T
		err := DB.NewSelect().Model(&entity).Where("id = ?", entityID).Scan(c.Request.Context())
		// §4.2: bun geeft sql.ErrNoRows bij een onbekend ID → 404 (geen 500).
		if scanFoutNaar404OfInterneFout(c, err, entity_name) {
			return
		}

		if isZeroID(entity.GetID()) {
			c.JSON(http.StatusNotFound, gin.H{"message": entity_name + " not found"})
			return
		}

		c.JSON(http.StatusOK, entity)
	}
}

// MakeGetEntitiesByMetaHandler returns a gin.HandlerFunc that retrieves entities defined by TypeMeta.DBFactory with pagination.
func MakeGetEntitiesByMetaHandler(meta model.TypeMeta) gin.HandlerFunc {
	return func(c *gin.Context) {
		const (
			defaultPage = 1
			defaultSize = 20
			maxSize     = 2000
		)

		if meta.DBFactory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "DBFactory ontbreekt voor type " + meta.Typenaam})
			return
		}
		if meta.DBSliceFactory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "DBSliceFactory ontbreekt voor type " + meta.Typenaam})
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
		entities := meta.DBSliceFactory()

		query := DB.NewSelect().
			Model(entities).
			Limit(size).
			Offset(offset)

		// Bouw een lijst van filtervoorwaarden op die zowel op de data-query als
		// de count-query worden toegepast, voor consistentie.
		var filters []filterClause

		// Optionele zoekterm: als ?q= is opgegeven, doorzoek alle string-kolommen
		// met ILIKE (case-insensitive). Handig voor combobox/autocomplete in de frontend.
		bundel := pep.ActiefVoor(meta) // toegangsbeleid; nil = PEP uit of type buiten elk beleid
		if bundel != nil {
			// Verzoekzijde (stap E'): 403 vóór de query als niets van deze route toegestaan is
			// of als filter/sort een verboden kolom raakt; het oordeel blijft in de context.
			if _, err := pep.BeoordeelREST(c, bundel, meta, false); err != nil {
				pep.WeigerFout(c, err)
				return
			}
			// Het residu als WHERE, ook op de telling hieronder (13-12-2026): anders gaf de platte
			// lijst records waarvan alleen de technische velden zichtbaar waren — het bestaan en
			// het id van runs uit andermans project.
			query = pep.PasResiduToe(c, query, meta, nil)
		}
		if q := strings.TrimSpace(c.Query("q")); q != "" {
			cols := zoekbareKolommen(meta)
			if bundel != nil {
				// Zoeken alleen in kolommen die het subject mag bekijken (anders een zijkanaal).
				cols = pep.ToegestaneKolommen(c, bundel, meta, cols)
			}
			if len(cols) > 0 {
				var orParts []string
				var orArgs []interface{}
				pattern := "%" + q + "%"
				for _, col := range cols {
					orParts = append(orParts, fmt.Sprintf("%s ILIKE ?", col))
					orArgs = append(orArgs, pattern)
				}
				filters = append(filters, filterClause{
					condition: "(" + strings.Join(orParts, " OR ") + ")",
					args:      orArgs,
				})
			}
		}

		// Veldspecifiek filteren: ?filter.naam=jan&filter.status=actief
		// Elke filter wordt als AND-conditie toegevoegd (ILIKE, case-insensitive).
		allCols := alleKolommen(meta)
		for key, values := range c.Request.URL.Query() {
			if !strings.HasPrefix(key, "filter.") || len(values) == 0 {
				continue
			}
			col := strings.TrimPrefix(key, "filter.")
			if !allCols[col] || !isVeiligeKolomnaam(col) {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("onbekende filterkolom: %s", col)})
				return
			}
			if bundel != nil && !pep.MagKolom(c, bundel, meta, col) {
				pep.Weiger(c)
				return
			}
			val := strings.TrimSpace(values[0])
			if val == "" {
				continue
			}
			filters = append(filters, filterClause{
				condition: fmt.Sprintf("%s ILIKE ?", col),
				args:      []interface{}{"%" + val + "%"},
			})
		}

		// Pas alle filters toe op de data-query
		for _, f := range filters {
			query = query.Where(f.condition, f.args...)
		}

		// Sortering: ?sort=kolom&order=asc|desc
		if sortCol := c.Query("sort"); sortCol != "" {
			if !allCols[sortCol] || !isVeiligeKolomnaam(sortCol) {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("onbekende sorteerkolom: %s", sortCol)})
				return
			}
			if bundel != nil && !pep.MagKolom(c, bundel, meta, sortCol) {
				pep.Weiger(c)
				return
			}
			order := "ASC"
			if strings.EqualFold(c.Query("order"), "desc") {
				order = "DESC"
			}
			query = query.OrderExpr(fmt.Sprintf("%s %s", sortCol, order))
		}
		// Altijd de id als laatste sleutel (18-11-2026): zonder ORDER BY is de volgorde van
		// LIMIT/OFFSET niet bepaald en kan een record op twee pagina's staan of ontbreken.
		if meta.Metatype == model.MetatypeEntiteit && meta.IDKolom != "" {
			query = query.OrderExpr("?TableAlias.? ASC", bun.Ident(meta.IDKolom))
		}

		err := query.Scan(c.Request.Context())
		if err != nil {
			interneFout(c, "kon lijst van "+meta.Typenaam+" niet ophalen", err)
			return
		}

		// Count-query met dezelfde filters voor consistente paginering
		countQuery := DB.NewSelect().Model(meta.DBFactory())
		for _, f := range filters {
			countQuery = countQuery.Where(f.condition, f.args...)
		}
		if bundel != nil {
			countQuery = pep.PasResiduToe(c, countQuery, meta, nil)
		}
		total, err := countQuery.Count(c.Request.Context())
		if err != nil {
			interneFout(c, "kon aantal "+meta.Typenaam+" niet bepalen", err)
			return
		}
		hasMore := offset+size < total

		var antwoord any = entities
		if bundel != nil {
			gefilterd, magType, err := pep.FilterLijst(c, bundel, meta, entities)
			if err != nil {
				interneFout(c, "kon antwoord niet filteren op toegangsbeleid", err)
				return
			}
			if !magType {
				pep.Weiger(c)
				return
			}
			// total_count/has_more tellen vóór het filteren (bekende beperking, fase 1b).
			antwoord = gefilterd
		}

		c.JSON(http.StatusOK, gin.H{
			responseCollectionKey(meta): antwoord,
			"page":                      page,
			"size":                      size,
			"has_more":                  hasMore,
			"total_count":               total,
		})
	}
}

// MakeGetEntityByMetaHandler returns a gin.HandlerFunc that retrieves a single entity by meta.IDKolom.
func MakeGetEntityByMetaHandler(meta model.TypeMeta) gin.HandlerFunc {
	return func(c *gin.Context) {
		if meta.DBFactory == nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "DBFactory ontbreekt voor type " + meta.Typenaam})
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

		entity := meta.DBFactory()
		query := DB.NewSelect().Model(entity).Where(meta.IDKolom+" = ?", entityID)
		bundel := pep.ActiefVoor(meta)
		if bundel != nil {
			// Verzoekzijde (stap E'): 403 vóór de query als niets van deze route mag; het residu
			// van voorwaardelijke regels als WHERE, zodat een record dat niet voldoet 404 geeft.
			if _, err := pep.BeoordeelREST(c, bundel, meta, false); err != nil {
				pep.WeigerFout(c, err)
				return
			}
			query = pep.PasResiduToe(c, query, meta, nil)
		}
		err := query.Scan(c.Request.Context())
		// §4.2: bun geeft sql.ErrNoRows bij een onbekend ID → 404 (geen 500).
		if scanFoutNaar404OfInterneFout(c, err, meta.Typenaam) {
			return
		}

		if isZeroID(entity.GetID()) {
			c.JSON(http.StatusNotFound, gin.H{"message": meta.Typenaam + " not found"})
			return
		}

		if bundel != nil {
			uit, magType, zichtbaar, err := pep.FilterEen(c, bundel, meta, entity)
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
			c.JSON(http.StatusOK, uit)
			return
		}

		c.JSON(http.StatusOK, entity)
	}
}

// MakeAddEntityByMetaHandler is verwijderd (BE-review 2026-07-07, §3.5): de
// handler deed een directe INSERT zonder Registratie/Wijziging/opvoer, waardoor
// records buiten de bitemporele boekhouding ontstonden. POST /{padnaam} loopt
// nu via MakeAddEntityViaEngineHandler (opvoer_handlers.go).
