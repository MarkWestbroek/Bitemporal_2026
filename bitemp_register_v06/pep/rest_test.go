package pep_test

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
	"github.com/uptrace/bun/dialect/pgdialect"
)

// Stap A' + E': de REST-leesroutes vóór de query beoordeeld, met residu voor de lijst.

func restMeta(t *testing.T, naam string) model.TypeMeta {
	t.Helper()
	meta, ok := model.MetaRegistry.GetTypeMeta(naam)
	if !ok {
		t.Skipf("%s staat niet in deze MetaRegistry", naam)
	}
	return meta
}

func ginCtx(rol, pad string) *gin.Context {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("GET", pad, nil)
	// Het doel van de testbeleiden ("Doel: dienstverlening" is een binding op elke toestemming).
	c.Request.Header.Set(pep.DoelHeader, "dienstverlening")
	if rol != "" {
		c.Set(middleware.ContextKeyGebruiker, &middleware.JWTClaims{Gebruikersnaam: "test", Rol: rol})
	}
	return c
}

func TestBeoordeelRESTOpenbaarAnoniem(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon")
	o, err := pep.BeoordeelREST(ginCtx("", "/full/"+meta.Padnaam), bundelUit(t, "openbaar"), meta, true)
	if err != nil {
		t.Fatal(err)
	}
	if o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("openbaar heeft geen voorwaarden: alles staat vast, vangnet hoeft niet te beslissen")
	}
	if _, ok := o.Residu("NatuurlijkPersoon"); ok {
		t.Error("zonder voorwaardelijk pad geen residu")
	}
}

func TestBeoordeelRESTNietsToegestaan(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon")
	_, err := pep.BeoordeelREST(ginCtx("", "/full/"+meta.Padnaam), bundelVan(t, bundelWest), meta, true)
	var w *pep.Weigering
	if err == nil {
		t.Fatal("verwacht een weigering: anoniem mag niets van bundelWest")
	}
	if ww, ok := err.(*pep.Weigering); ok {
		w = ww
	}
	if w == nil || !strings.HasPrefix(w.Reden, "niets van /full/") {
		t.Errorf("reden: %v", err)
	}
	// De platte rij van de entiteit heeft alleen technische kolommen: het bestaan van records
	// mag alleen blijken als het subject er iets van zou mogen zien.
	if _, err := pep.BeoordeelREST(ginCtx("", "/"+meta.Padnaam), bundelVan(t, bundelWest), meta, false); err == nil {
		t.Error("platte entiteitsroute: anoniem mag niets zien, dus 403")
	}
	if _, err := pep.BeoordeelREST(ginCtx("admin", "/"+meta.Padnaam), bundelVan(t, bundelWest), meta, false); err != nil {
		t.Errorf("platte entiteitsroute: admin mag iets van NatuurlijkPersoon zien: %v", err)
	}
}

func TestBeoordeelRESTFilterZijkanaal(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon_PersoonsIdentificatie_Data")
	_, err := pep.BeoordeelREST(ginCtx("", "/"+meta.Padnaam+"?filter.bsn=1"), bundelUit(t, "openbaar"), meta, false)
	w, ok := err.(*pep.Weigering)
	if !ok || !strings.HasPrefix(w.Reden, "filter op ") {
		t.Errorf("filteren op bsn is voor anoniem een zijkanaal: %v", err)
	}
	if _, err := pep.BeoordeelREST(ginCtx("", "/"+meta.Padnaam+"?filter.rel_id=1"), bundelUit(t, "openbaar"), meta, false); err == nil {
		// zonder bsn mag anoniem niets van persoonsidentificaties: 403 om die reden, niet om het filter
		t.Error("anoniem mag niets van persoonsidentificaties zien")
	} else if !strings.HasPrefix(err.(*pep.Weigering).Reden, "niets van ") {
		t.Errorf("rel_id is technisch, geen zijkanaal: %v", err)
	}
}

// Een regel op de hele entiteit met een voorwaarde: alle eigen paden hebben hetzelfde residu,
// dus de WHERE dekt alles en het snoeien per record hoeft niet meer te beslissen.
const bundelWijk = `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"reikwijdte":["NatuurlijkPersoon","Locatie"],"regels":[
  {"id":"wijk","effect":"toestaan","handeling":"bekijken","subject":null,
   "gegevens":[{"pad":"NatuurlijkPersoon"}],
   "voorwaarden":{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}}}]}`

func TestBeoordeelRESTResiduDektEnVangnetVolgt(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon")
	b := bundelVan(t, bundelWijk)
	c := ginCtx("", "/full/"+meta.Padnaam)
	o, err := pep.BeoordeelREST(c, b, meta, true)
	if err != nil {
		t.Fatal(err)
	}
	f, ok := o.Residu("NatuurlijkPersoon")
	if !ok || f.String() != wijkPad+" eq [West] [waar]" {
		t.Fatalf("residu: %s (ok=%v)", f, ok)
	}
	if !o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("zonder toegepast residu beslist het vangnet")
	}
	// Het relatie-item draagt de weergavenaam van de doel-entiteit (Locatie.weergavenaam):
	// die is via het eigen pad geweigerd en moet ook met een dekkend residu verdwijnen.
	record := []any{map[string]any{"id": 1,
		"namen":       []any{map[string]any{"rel_id": 1, "data": []any{map[string]any{"achternaam": "Vries"}}}},
		"woonlocatie": []any{map[string]any{"rel_id": 1, "locatie_id": 9002, "weergavenaam": "Domplein 29"}}}}

	// Zonder residu: de wijk is onbekend in het record → voorwaarde onbepaald → achternaam weg.
	uit, magType, err := pep.FilterLijst(c, b, meta, record)
	if err != nil || !magType {
		t.Fatalf("FilterLijst: %v %v", err, magType)
	}
	if len(uit) != 0 {
		t.Errorf("zonder residu hoort het record weg te vallen (wijk onbekend), kreeg %v", uit)
	}

	// Met residu als WHERE (gesimuleerd: de SQL-vertaling is een no-op) weet de PEP dat elk
	// teruggekomen record voldoet: achternaam blijft.
	vorige := pep.ResiduNaarSQL
	pep.ResiduNaarSQL = func(q *bun.SelectQuery, _ model.TypeMeta, _ toegang.Formule, _ *time.Time) (*bun.SelectQuery, error) {
		return q, nil
	}
	defer func() { pep.ResiduNaarSQL = vorige }()
	sqlDB, _, _ := sqlmock.New()
	defer sqlDB.Close()
	db := bun.NewDB(sqlDB, pgdialect.New())
	pep.PasResiduToe(c, db.NewSelect().Model(meta.SliceFactory()), meta, nil)
	uit, _, err = pep.FilterLijst(c, b, meta, record)
	if err != nil {
		t.Fatal(err)
	}
	if len(uit) != 1 {
		t.Fatalf("met dekkend residu blijft het record: %v", uit)
	}
	m := uit[0].(map[string]any)
	if _, ok := m["namen"]; !ok {
		t.Errorf("namen horen te blijven: %v", m)
	}
	if _, ok := m["woonlocatie"]; ok {
		t.Errorf("de weergavenaam van de locatie is via Locatie.weergavenaam geweigerd; zonder inhoud valt het relatie-item weg: %v", m)
	}
}

func TestBeoordeelRESTVerschillendeResidusDekkenNiet(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon")
	c := ginCtx("admin", "/full/"+meta.Padnaam)
	o, err := pep.BeoordeelREST(c, bundelVan(t, bundelWest), meta, true)
	if err != nil {
		t.Fatal(err)
	}
	// namen voorwaardelijk (wijk), geslacht onvoorwaardelijk, aanspraak voorwaardelijk (isBekend):
	// een record heeft altijd iets zichtbaars (geslacht) → geen WHERE; het vangnet beslist per veld.
	if _, ok := o.Residu("NatuurlijkPersoon"); ok {
		t.Error("met een onvoorwaardelijk veld is er geen residu voor de lijst")
	}
	if !o.VangnetNodig("NatuurlijkPersoon") {
		t.Error("vangnet blijft nodig")
	}
}

// Doel: in de kop is een binding (besluit Mark 20-11): zonder of met een ander doel in de header
// X-Omnium-Doel geldt geen toestemming van "openbaar", dus 403; met het doel (ook procent-
// gecodeerd of in andere hoofdletters) staat alles vast en is er geen vangnet per record nodig.
func TestBeoordeelRESTDoelUitHeader(t *testing.T) {
	meta := restMeta(t, "NatuurlijkPersoon")
	b := bundelUit(t, "openbaar")
	for naam, doel := range map[string]string{"zonder": "", "ander doel": "handhaving"} {
		c := ginCtx("", "/full/"+meta.Padnaam)
		c.Request.Header.Set(pep.DoelHeader, doel)
		var w *pep.Weigering
		if _, err := pep.BeoordeelREST(c, b, meta, true); !errors.As(err, &w) {
			t.Errorf("%s: verwacht 403, kreeg %v", naam, err)
		}
	}
	for _, doel := range []string{"Dienstverlening", "dienst%76erlening"} {
		c := ginCtx("", "/full/"+meta.Padnaam)
		c.Request.Header.Set(pep.DoelHeader, doel)
		o, err := pep.BeoordeelREST(c, b, meta, true)
		if err != nil {
			t.Fatalf("doel %q: %v", doel, err)
		}
		if o.VangnetNodig("NatuurlijkPersoon") {
			t.Errorf("doel %q: het doel staat in het profiel; geen beslissing per record nodig", doel)
		}
	}
}
