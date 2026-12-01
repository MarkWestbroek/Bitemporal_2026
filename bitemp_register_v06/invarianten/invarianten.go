// Package invarianten controleert de bitemporele invarianten van een register (M0), rechtstreeks
// op de database. Het leest alleen (geen enkele INSERT/UPDATE/DELETE) en is generiek over de
// MetaRegistry: elk type met een tabel wordt gecontroleerd, wat het model ook is.
//
// Aanleiding: B37 (30-11-2026). De regressiesuite was groen terwijl de afvoer van een entiteit
// actieve _Data-rijen achterliet: geen scenario keek na een bewerking in de tabellen zelf. Deze
// controles draaien daarom na elk scenario van de regressietest (regressie_np_loc_test.go) en
// kunnen los tegen een kopie van een echt register (regressie_invarianten_test.go,
// INVARIANTEN_DATABASE_URL). Zie docs/REGRESSIETEST.md §Invarianten.
//
// De regels (code tussen haakjes):
//
//	kolom-wijziging   de afgeleide kolommen opvoer/afvoer van elke rij kloppen met de wijzigingen:
//	                  een gevulde kolom heeft precies één niet-ongedaangemaakte wijziging met
//	                  hetzelfde tijdstip, een lege kolom heeft er geen.
//	wijziging-rij     elke niet-ongedaangemaakte wijziging wijst precies één rij aan.
//	wijziging-tijd    het tijdstip van een wijziging is dat van haar registratie.
//	ongedaan          een wijziging is ongedaan gemaakt dan en slechts dan als een ongedaanmaking
//	                  naar haar registratie wijst.
//	volgorde          afvoer ligt niet vóór opvoer; een rij zonder opvoer heeft geen afvoer.
//	compositie        onder een niet-actieve ouder (entiteit of hub) staat geen actieve rij.
//	doodgeboren       een rij met opvoer = afvoer is nooit zichtbaar geweest (waarschuwing).
//	verweesd          een wijziging zonder rij die bij een andere entiteit hoort dan waar haar
//	                  type nu onder valt: geschiedenis van vóór een modelwijziging (een type is
//	                  verplaatst). Geen fout en geen waarschuwing; wel gemeld.
//
// De sleutel wijziging → rij is dezelfde als die van de engine bij een ongedaanmaking
// (handlers.handleRepresentatieOntOpvoer).
package invarianten

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// Bevinding is één geschonden regel voor één type.
type Bevinding struct {
	Regel        string // bv. "compositie"
	Type         string // typenaam (of "wijziging")
	Aantal       int    // aantal rijen dat de regel schendt
	Voorbeeld    string // sleutel van één geschonden rij
	Waarschuwing bool   // true: geen fout maar wel melden
	Verweesd     bool   // true: geschiedenis van vóór een modelwijziging; geen fout, wel melden
	Uitleg       string
}

func (b Bevinding) String() string {
	soort := "FOUT"
	if b.Waarschuwing {
		soort = "LET OP"
	}
	if b.Verweesd {
		soort = "GESCHIEDENIS"
	}
	return fmt.Sprintf("%s %s %s: %d× %s (bv. %s)", soort, b.Regel, b.Type, b.Aantal, b.Uitleg, b.Voorbeeld)
}

// Resultaat van één controle.
type Resultaat struct {
	Bevindingen     []Bevinding
	Gecontroleerd   []string // typen waarvan de tabel bestaat en gecontroleerd is
	Overgeslagen    []string // typen zonder tabel in deze database (niet gebouwd domein)
	OnbekendeTypen  []string // typenamen in wijziging die de MetaRegistry niet kent (wees)
	AantalControles int
}

// Fouten geeft de bevindingen die geen waarschuwing en geen verweesde geschiedenis zijn.
func (r Resultaat) Fouten() []Bevinding {
	var uit []Bevinding
	for _, b := range r.Bevindingen {
		if !b.Waarschuwing && !b.Verweesd {
			uit = append(uit, b)
		}
	}
	return uit
}

// Verweesd geeft de bevindingen over wijzigingen van vóór een modelwijziging.
func (r Resultaat) Verweesd() []Bevinding {
	var uit []Bevinding
	for _, b := range r.Bevindingen {
		if b.Verweesd {
			uit = append(uit, b)
		}
	}
	return uit
}

// DB is wat de controle nodig heeft (bun.DB, bun.Tx en sql.DB voldoen).
type DB interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

type controleur struct {
	ctx      context.Context
	db       DB
	res      *Resultaat
	tabellen map[string]map[string]bool // tabel → kolommen
}

// Controleer loopt alle regels na voor alle typen in de MetaRegistry.
func Controleer(ctx context.Context, db DB) (Resultaat, error) {
	c := &controleur{ctx: ctx, db: db, res: &Resultaat{}}
	if err := c.laadTabellen(); err != nil {
		return Resultaat{}, err
	}
	if !c.heeftTabel("wijziging") || !c.heeftTabel("registratie") {
		return Resultaat{}, fmt.Errorf("invarianten: tabellen wijziging/registratie ontbreken; is dit een register?")
	}

	namen := make([]string, 0, len(model.MetaRegistry))
	for naam := range model.MetaRegistry {
		namen = append(namen, naam)
	}
	sort.Strings(namen)

	for _, naam := range namen {
		meta := model.MetaRegistry[naam]
		if meta.Tabelnaam == "" || meta.IDKolom == "" {
			continue
		}
		if !c.heeftKolommen(meta.Tabelnaam, "opvoer", "afvoer", meta.IDKolom) {
			c.res.Overgeslagen = append(c.res.Overgeslagen, naam)
			continue
		}
		c.res.Gecontroleerd = append(c.res.Gecontroleerd, naam)
		if err := c.controleerType(meta); err != nil {
			return *c.res, fmt.Errorf("invarianten %s: %w", naam, err)
		}
	}
	if err := c.controleerWijzigingen(namen); err != nil {
		return *c.res, err
	}
	sort.SliceStable(c.res.Bevindingen, func(i, j int) bool {
		a, b := c.res.Bevindingen[i], c.res.Bevindingen[j]
		if a.Verweesd != b.Verweesd {
			return !a.Verweesd
		}
		if a.Waarschuwing != b.Waarschuwing {
			return !a.Waarschuwing
		}
		if a.Regel != b.Regel {
			return a.Regel < b.Regel
		}
		return a.Type < b.Type
	})
	return *c.res, nil
}

func (c *controleur) laadTabellen() error {
	rows, err := c.db.QueryContext(c.ctx,
		`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`)
	if err != nil {
		return fmt.Errorf("invarianten: kolommen lezen: %w", err)
	}
	defer rows.Close()
	c.tabellen = map[string]map[string]bool{}
	for rows.Next() {
		var t, k string
		if err := rows.Scan(&t, &k); err != nil {
			return err
		}
		if c.tabellen[t] == nil {
			c.tabellen[t] = map[string]bool{}
		}
		c.tabellen[t][k] = true
	}
	return rows.Err()
}

func (c *controleur) heeftTabel(t string) bool { return c.tabellen[t] != nil }

func (c *controleur) heeftKolommen(t string, kolommen ...string) bool {
	if c.tabellen[t] == nil {
		return false
	}
	for _, k := range kolommen {
		if !c.tabellen[t][k] {
			return false
		}
	}
	return true
}

func q(naam string) string { return `"` + strings.ReplaceAll(naam, `"`, `""`) + `"` }

func lit(s string) string { return `'` + strings.ReplaceAll(s, `'`, `''`) + `'` }

// sleutel beschrijft hoe een rij (alias r) aan haar wijzigingen (alias w) hangt en hoe je haar
// noemt in een melding.
type sleutel struct {
	join  string // voorwaarde r ↔ w
	tekst string // SQL-expressie: leesbare sleutel van r
}

// hubOuder geeft het hub-type waar een versie-type (_Data/_Aanvang/_Einde) onder hangt.
func hubOuder(meta model.TypeMeta) (model.TypeMeta, bool) {
	if meta.BovenliggendTypenaam == "" {
		return model.TypeMeta{}, false
	}
	ouder, ok := model.MetaRegistry.GetTypeMeta(meta.BovenliggendTypenaam)
	if !ok || ouder.GESubtype != model.GESubtypeHub {
		return model.TypeMeta{}, false
	}
	return ouder, true
}

// entiteitenVan geeft de entiteiten waar een type nu onder valt: de entiteiten die het (of zijn
// hub) als onderliggend gegevenselement noemen. Leeg als dat niet te bepalen is.
func entiteitenVan(meta model.TypeMeta) []string {
	doel := meta.Typenaam
	if hub, ok := hubOuder(meta); ok {
		doel = hub.Typenaam
	}
	var uit []string
	for naam, e := range model.MetaRegistry {
		if e.Metatype != model.MetatypeEntiteit {
			continue
		}
		for _, rel := range e.OnderliggendeGegevenselementen {
			if rel.Doeltype == doel || rel.Doeltype == meta.Typenaam {
				uit = append(uit, naam)
				break
			}
		}
	}
	sort.Strings(uit)
	return uit
}

func (c *controleur) sleutelVoor(meta model.TypeMeta) sleutel {
	var delen, tekst []string
	isEntiteit := meta.Metatype == model.MetatypeEntiteit
	if isEntiteit {
		delen = append(delen, "w.entiteitnaam = "+lit(meta.Typenaam), "COALESCE(w.representatienaam, '') = ''")
	} else {
		delen = append(delen, "w.representatienaam = "+lit(meta.Typenaam))
	}
	if meta.HeeftPFK && meta.EntiteitIDKolom != "" && c.tabellen[meta.Tabelnaam][meta.EntiteitIDKolom] {
		delen = append(delen, fmt.Sprintf("r.%s::text = w.entiteit_id", q(meta.EntiteitIDKolom)))
		tekst = append(tekst, fmt.Sprintf("%s || r.%s::text", lit(meta.EntiteitIDKolom+"="), q(meta.EntiteitIDKolom)))
	}
	if meta.IDKolom == "versie" {
		// Versie-type: w.versie is de versie; onder een hub is w.representatie_id de rel_id.
		delen = append(delen, "r.versie = w.versie")
		if _, ok := hubOuder(meta); ok && c.tabellen[meta.Tabelnaam]["rel_id"] {
			delen = append(delen, "r.rel_id::text = w.representatie_id")
			tekst = append(tekst, "'rel_id=' || r.rel_id::text")
		}
		tekst = append(tekst, "'versie=' || r.versie::text")
	} else {
		bron := "w.representatie_id"
		if isEntiteit {
			bron = "w.entiteit_id"
		}
		delen = append(delen, fmt.Sprintf("r.%s::text = %s", q(meta.IDKolom), bron))
		tekst = append(tekst, fmt.Sprintf("%s || r.%s::text", lit(meta.IDKolom+"="), q(meta.IDKolom)))
	}
	return sleutel{join: strings.Join(delen, " AND "), tekst: strings.Join(tekst, " || ' ' || ")}
}

// tel voert een query uit die (aantal, voorbeeld) teruggeeft en legt een bevinding vast als
// aantal > 0.
func (c *controleur) tel(regel, typ, uitleg string, waarschuwing bool, query string) error {
	c.res.AantalControles++
	rows, err := c.db.QueryContext(c.ctx, query)
	if err != nil {
		return fmt.Errorf("%s: %w\n%s", regel, err, query)
	}
	defer rows.Close()
	var n int
	var vb sql.NullString
	if rows.Next() {
		if err := rows.Scan(&n, &vb); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if n > 0 {
		c.res.Bevindingen = append(c.res.Bevindingen, Bevinding{Regel: regel, Type: typ, Aantal: n,
			Voorbeeld: vb.String, Waarschuwing: waarschuwing, Uitleg: uitleg})
	}
	return nil
}

func (c *controleur) controleerType(meta model.TypeMeta) error {
	t := q(meta.Tabelnaam)
	s := c.sleutelVoor(meta)

	// kolom-wijziging: per kolom (opvoer, afvoer) het aantal niet-ongedaangemaakte wijzigingen
	// en of het tijdstip klopt.
	for _, kolom := range []string{"opvoer", "afvoer"} {
		basis := fmt.Sprintf(`
			SELECT %s AS sleutel, r.%s AS kolom,
			       (SELECT count(*) FROM wijziging w WHERE %s AND w.wijzigingstype = %s
			          AND NOT COALESCE(w.is_ongedaan_gemaakt, false)) AS n,
			       (SELECT count(*) FROM wijziging w WHERE %s AND w.wijzigingstype = %s
			          AND NOT COALESCE(w.is_ongedaan_gemaakt, false) AND w.tijdstip = r.%s) AS n_tijd
			FROM %s r`, s.tekst, kolom, s.join, lit(kolom), s.join, lit(kolom), kolom, t)
		if err := c.tel("kolom-wijziging", meta.Typenaam,
			kolom+" is gevuld zonder precies één geldende "+kolom+"-wijziging met dat tijdstip", false,
			`SELECT count(*), min(sleutel) FROM (`+basis+`) x WHERE kolom IS NOT NULL AND (n <> 1 OR n_tijd <> 1)`); err != nil {
			return err
		}
		if err := c.tel("kolom-wijziging", meta.Typenaam,
			kolom+" is leeg terwijl er een geldende "+kolom+"-wijziging is", false,
			`SELECT count(*), min(sleutel) FROM (`+basis+`) x WHERE kolom IS NULL AND n <> 0`); err != nil {
			return err
		}
	}

	// volgorde
	if err := c.tel("volgorde", meta.Typenaam, "afvoer ligt vóór opvoer, of afvoer zonder opvoer", false,
		fmt.Sprintf(`SELECT count(*), min(%s) FROM %s r WHERE r.afvoer IS NOT NULL AND (r.opvoer IS NULL OR r.afvoer < r.opvoer)`, s.tekst, t)); err != nil {
		return err
	}

	// doodgeboren (waarschuwing)
	if err := c.tel("doodgeboren", meta.Typenaam, "rij met opvoer = afvoer (nooit zichtbaar geweest)", true,
		fmt.Sprintf(`SELECT count(*), min(%s) FROM %s r WHERE r.opvoer IS NOT NULL AND r.afvoer = r.opvoer`, s.tekst, t)); err != nil {
		return err
	}

	// compositie: actieve rij onder een niet-actieve ouder.
	actief := "r.opvoer IS NOT NULL AND r.afvoer IS NULL"
	if hub, ok := hubOuder(meta); ok && meta.IDKolom == "versie" {
		if c.heeftKolommen(hub.Tabelnaam, "opvoer", "afvoer", "rel_id") && c.tabellen[meta.Tabelnaam]["rel_id"] &&
			hub.EntiteitIDKolom != "" && c.tabellen[meta.Tabelnaam][hub.EntiteitIDKolom] && c.tabellen[hub.Tabelnaam][hub.EntiteitIDKolom] {
			e := q(hub.EntiteitIDKolom)
			if err := c.tel("compositie", meta.Typenaam, "actieve rij onder een niet-actieve of ontbrekende hub "+hub.Typenaam, false,
				fmt.Sprintf(`SELECT count(*), min(%s) FROM %s r WHERE %s AND NOT EXISTS (
					SELECT 1 FROM %s h WHERE h.%s = r.%s AND h.rel_id = r.rel_id AND h.opvoer IS NOT NULL AND h.afvoer IS NULL)`,
					s.tekst, t, actief, q(hub.Tabelnaam), e, e)); err != nil {
				return err
			}
		}
	}
	// Directe kinderen van een entiteit: de typen in haar OnderliggendeGegevenselementen.
	if meta.Metatype == model.MetatypeEntiteit {
		for _, rel := range meta.OnderliggendeGegevenselementen {
			kind, ok := model.MetaRegistry.GetTypeMeta(rel.Doeltype)
			if !ok || kind.EntiteitIDKolom == "" || !c.heeftKolommen(kind.Tabelnaam, "opvoer", "afvoer", kind.EntiteitIDKolom) {
				continue
			}
			ks := c.sleutelVoor(kind)
			if err := c.tel("compositie", kind.Typenaam, "actieve rij onder een niet-actieve of ontbrekende entiteit "+meta.Typenaam, false,
				fmt.Sprintf(`SELECT count(*), min(%s) FROM %s r WHERE %s AND NOT EXISTS (
					SELECT 1 FROM %s e WHERE e.%s = r.%s AND e.opvoer IS NOT NULL AND e.afvoer IS NULL)`,
					ks.tekst, q(kind.Tabelnaam), actief, t, q(meta.IDKolom), q(kind.EntiteitIDKolom))); err != nil {
				return err
			}
		}
	}
	return nil
}

// controleerWijzigingen: de regels die over de wijziging-tabel zelf gaan.
func (c *controleur) controleerWijzigingen(namen []string) error {
	// wijziging-rij: per gecontroleerd type moet elke geldende wijziging precies één rij hebben.
	gecontroleerd := map[string]bool{}
	for _, n := range c.res.Gecontroleerd {
		gecontroleerd[n] = true
	}
	for _, naam := range namen {
		if !gecontroleerd[naam] {
			continue
		}
		meta := model.MetaRegistry[naam]
		s := c.sleutelVoor(meta)
		typeFilter := "w.representatienaam = " + lit(naam)
		if meta.Metatype == model.MetatypeEntiteit {
			typeFilter = "w.entiteitnaam = " + lit(naam) + " AND COALESCE(w.representatienaam, '') = ''"
		}
		// Verweesd: geen rij, en de wijziging noemt een andere entiteit dan waar dit type nu
		// onder valt. Dat is geschiedenis van vóór een modelwijziging (het type is verplaatst),
		// geen fout van de engine. Een wijziging zonder entiteitnaam blijft een fout.
		verweesd := "false"
		if meta.Metatype != model.MetatypeEntiteit {
			if es := entiteitenVan(meta); len(es) > 0 {
				lits := make([]string, len(es))
				for i, e := range es {
					lits[i] = lit(e)
				}
				verweesd = "(n = 0 AND entiteitnaam <> '' AND entiteitnaam NOT IN (" + strings.Join(lits, ", ") + "))"
			}
		}
		basis := fmt.Sprintf(`SELECT w.id, COALESCE(w.entiteitnaam, '') AS entiteitnaam,
				(SELECT count(*) FROM %s r WHERE %s) AS n FROM wijziging w
				WHERE %s AND NOT COALESCE(w.is_ongedaan_gemaakt, false)`, q(meta.Tabelnaam), s.join, typeFilter)
		if err := c.tel("wijziging-rij", naam, "geldende wijziging wijst niet precies één rij aan", false,
			`SELECT count(*), min('wijziging ' || id::text) FROM (`+basis+`) x WHERE n <> 1 AND NOT `+verweesd); err != nil {
			return err
		}
		if verweesd != "false" {
			voor := len(c.res.Bevindingen)
			if err := c.tel("verweesd", naam, "wijziging van vóór een modelwijziging: geen rij, en een andere entiteit dan waar dit type nu onder valt", false,
				`SELECT count(*), min('wijziging ' || id::text) FROM (`+basis+`) x WHERE `+verweesd); err != nil {
				return err
			}
			if len(c.res.Bevindingen) > voor {
				c.res.Bevindingen[len(c.res.Bevindingen)-1].Verweesd = true
			}
		}
	}

	// Typenamen in wijziging die het model niet kent (wees-tabellen, verwijderde domeinen).
	rows, err := c.db.QueryContext(c.ctx, `SELECT DISTINCT CASE WHEN COALESCE(representatienaam, '') = '' THEN entiteitnaam ELSE representatienaam END FROM wijziging`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var n sql.NullString
		if err := rows.Scan(&n); err != nil {
			rows.Close()
			return err
		}
		if _, ok := model.MetaRegistry.GetTypeMeta(n.String); !ok {
			c.res.OnbekendeTypen = append(c.res.OnbekendeTypen, n.String)
		}
	}
	rows.Close()
	sort.Strings(c.res.OnbekendeTypen)

	if err := c.tel("wijziging-tijd", "wijziging", "tijdstip van de wijziging is niet dat van haar registratie (of de registratie ontbreekt)", false,
		`SELECT count(*), min('wijziging ' || w.id::text) FROM wijziging w LEFT JOIN registratie g ON g.id = w.registratie_id
		 WHERE g.id IS NULL OR g.tijdstip IS DISTINCT FROM w.tijdstip`); err != nil {
		return err
	}
	if err := c.tel("ongedaan", "wijziging", "wijziging is ongedaan gemaakt zonder ongedaanmaking van haar registratie", false,
		`SELECT count(*), min('wijziging ' || w.id::text) FROM wijziging w WHERE COALESCE(w.is_ongedaan_gemaakt, false)
		 AND NOT EXISTS (SELECT 1 FROM registratie o WHERE o.maakt_ongedaan_registratie_id = w.registratie_id)`); err != nil {
		return err
	}
	if err := c.tel("ongedaan", "wijziging", "registratie is ongedaan gemaakt maar een wijziging ervan geldt nog", false,
		`SELECT count(*), min('wijziging ' || w.id::text) FROM wijziging w WHERE NOT COALESCE(w.is_ongedaan_gemaakt, false)
		 AND EXISTS (SELECT 1 FROM registratie o WHERE o.maakt_ongedaan_registratie_id = w.registratie_id
		             AND NOT COALESCE(o.is_ongedaan_gemaakt, false))`); err != nil {
		return err
	}
	return nil
}
