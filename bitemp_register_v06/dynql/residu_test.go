package dynql

import (
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/uptrace/bun"
	"github.com/uptrace/bun/dialect/pgdialect"
)

// Deze tests gebruiken np-loc (NatuurlijkPersoon), omdat de beleidsvoorbeelden daarop
// staan: een eigen GE (namen), een enum (geslacht), een doorkijk over twee relaties
// (woonlocatie → locatie → gebiedsligging → gemeentedeel → wijkaanduiding) en materiële tijd.

const wijkPad = "NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk"

func npMeta(t *testing.T) model.TypeMeta {
	t.Helper()
	meta, ok := model.MetaRegistry.GetTypeMeta("NatuurlijkPersoon")
	if !ok {
		t.Skip("np-loc (NatuurlijkPersoon) niet geregistreerd")
	}
	return meta
}

func renderResidu(t *testing.T, f toegang.Formule, peil *time.Time) (string, error) {
	t.Helper()
	sqlDB, _, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock: %v", err)
	}
	defer sqlDB.Close()
	testDB := bun.NewDB(sqlDB, pgdialect.New())
	meta := npMeta(t)
	q := testDB.NewSelect().Model(meta.SliceFactory())
	q, err = pasResiduToe(q, meta, f, peil)
	if err != nil {
		return "", err
	}
	return q.String(), nil
}

func atoom(pad, op string, zeker string, waarden ...any) toegang.Formule {
	return toegang.Formule{Soort: toegang.FormuleAtoom, Atoom: &toegang.Atoom{Pad: pad, Op: op, Waarden: waarden, Zeker: zeker}}
}

func mustResidu(t *testing.T, f toegang.Formule, peil *time.Time) string {
	t.Helper()
	sql, err := renderResidu(t, f, peil)
	if err != nil {
		t.Fatalf("onverwachte fout: %v", err)
	}
	return sql
}

func TestResidu_EigenGroepTekst(t *testing.T) {
	sql := mustResidu(t, atoom("NatuurlijkPersoon.namen.achternaam", "eq", toegang.ZekerWaar, "Vries"), nil)
	verwachtBevat(t, sql, `LOWER(TRIM("r1d"."achternaam")) = 'vries'`, `AS "r1d"`, `"r1"."natuurlijkpersoon_id" = `, `"afvoer" IS NULL`)
	if n := strings.Count(sql, "EXISTS"); n != 1 {
		t.Errorf("verwacht één EXISTS, kreeg %d\n%s", n, sql)
	}
}

func TestResidu_ZekerOnwaarIsTweeExists(t *testing.T) {
	sql := mustResidu(t, atoom("NatuurlijkPersoon.namen.achternaam", "eq", toegang.ZekerOnwaar, "Vries"), nil)
	verwachtBevat(t, sql, `"achternaam" IS NOT NULL`, "AND NOT EXISTS", `LOWER(TRIM("r2d"."achternaam")) = 'vries'`)
	if n := strings.Count(sql, "EXISTS"); n != 2 {
		t.Errorf("verwacht twee EXISTS, kreeg %d\n%s", n, sql)
	}
}

func TestResidu_DoorkijkOverTweeRelaties(t *testing.T) {
	peil := time.Date(2026, 11, 8, 12, 0, 0, 0, time.UTC)
	sql := mustResidu(t, atoom(wijkPad, "eq", toegang.ZekerWaar, "Stadsdeel West"), &peil)
	verwachtBevat(t, sql,
		`FROM "woonlocatie" AS "r1"`,
		`JOIN "locatie" AS "e2" ON "e2"."id" = "r1"."locatie_id"`,
		`JOIN "gebiedsligging" AS "r2" ON "r2"."locatie_id" = "e2"."id"`,
		`JOIN "gemeentedeel" AS "e3" ON "e3"."id" = "r2"."gemeentedeel_id"`,
		`JOIN "gemeentedeel_wijkaanduiding" AS "r3" ON "r3"."gemeentedeel_id" = "e3"."id"`,
		`JOIN "gemeentedeel_wijkaanduiding_data" AS "r3d"`,
		`LOWER(TRIM("r3d"."wijk")) = 'stadsdeel west'`,
		`"opvoer" <= '2026-11-08 12:00:00+00:00'`,
	)
	if n := strings.Count(sql, "EXISTS"); n != 1 {
		t.Errorf("verwacht één EXISTS, kreeg %d\n%s", n, sql)
	}
}

func TestResidu_EnumInEnSubHub(t *testing.T) {
	sql := mustResidu(t, atoom("NatuurlijkPersoon.geslacht.geslacht", "in", toegang.ZekerWaar, "x", "MAN", "onbekend"), nil)
	verwachtBevat(t, sql, `"r1d"."geslacht" IN ('X', 'man')`)
	if strings.Contains(sql, "LOWER") {
		t.Errorf("enum hoort op eigen schrijfwijze vergeleken te worden\n%s", sql)
	}

	// Materiële tijd van een relatie: sub-hub aanvang onder woonlocatie, sleutel entiteit + rel_id.
	sql = mustResidu(t, atoom("NatuurlijkPersoon.woonlocatie.aanvang.datum", "gteq", toegang.ZekerWaar, "2000-01-01"), nil)
	verwachtBevat(t, sql, `JOIN "woonlocatie_aanvang" AS "r2" ON "r2"."natuurlijkpersoon_id" = "r1"."natuurlijkpersoon_id" AND "r2"."rel_id" = "r1"."rel_id"`,
		`"r2"."datum" >= '2000-01-01'`)

	// Materiële tijd van de entiteit zelf: één stap.
	sql = mustResidu(t, atoom("NatuurlijkPersoon.aanvang.datum", "tussen", toegang.ZekerWaar, "2000-01-01", "2010-12-31"), nil)
	verwachtBevat(t, sql, `("r1"."datum" >= '2000-01-01' AND "r1"."datum" <= '2010-12-31')`)
}

func TestResidu_IsBekend(t *testing.T) {
	sql := mustResidu(t, atoom("NatuurlijkPersoon.aanspraak.aanspreektitel", "isBekend", toegang.ZekerWaar), nil)
	verwachtBevat(t, sql, `("r1d"."aanspreektitel" IS NOT NULL AND TRIM("r1d"."aanspreektitel") <> '')`)
	sql = mustResidu(t, atoom("NatuurlijkPersoon.aanspraak.aanspreektitel", "isBekend", toegang.ZekerOnwaar), nil)
	if !strings.HasPrefix(strings.TrimSpace(sql[strings.Index(sql, "WHERE"):]), "WHERE") || !strings.Contains(sql, "NOT EXISTS") {
		t.Errorf("zeker onwaar isBekend hoort NOT EXISTS te zijn\n%s", sql)
	}
}

func TestResidu_SamenstellingEnConstanten(t *testing.T) {
	f := toegang.Of(
		toegang.En(atoom("NatuurlijkPersoon.namen.achternaam", "eq", toegang.ZekerWaar, "Vries"), atoom(wijkPad, "eq", toegang.ZekerOnwaar, "Noord")),
		toegang.Niet(atoom("NatuurlijkPersoon.geslacht.geslacht", "eq", toegang.ZekerWaar, "X")),
	)
	sql := mustResidu(t, f, nil)
	verwachtBevat(t, sql, " AND ", " OR ", "NOT (EXISTS")
	if sql := mustResidu(t, toegang.Onwaar, nil); !strings.Contains(sql, "FALSE") {
		t.Errorf("onwaar hoort WHERE FALSE te geven\n%s", sql)
	}
	if sql := mustResidu(t, toegang.Waar, nil); strings.Contains(sql, "WHERE") {
		t.Errorf("waar hoort geen WHERE te geven\n%s", sql)
	}
}

func TestResidu_Onvertaalbaar(t *testing.T) {
	gevallen := map[string]toegang.Formule{
		"ordening op tekst":     atoom("NatuurlijkPersoon.namen.achternaam", "lt", toegang.ZekerWaar, "M"),
		"geen getal":            atoom("NatuurlijkPersoon.burgerschappen.landreferentie", "eq", toegang.ZekerWaar, "nl"),
		"geen datum":            atoom("NatuurlijkPersoon.aanvang.datum", "eq", toegang.ZekerWaar, "gisteren"),
		"onbekend pad":          atoom("NatuurlijkPersoon.hobbys.naam", "eq", toegang.ZekerWaar, "x"),
		"afgeleid veld":         atoom("NatuurlijkPersoon.namen.weergavenaam", "eq", toegang.ZekerWaar, "x"),
		"andere entiteit":       atoom("Locatie.adressen.straatnaam", "eq", toegang.ZekerWaar, "x"),
		"onvertaalbare formule": toegang.Onvertaalbaar("test"),
	}
	for naam, f := range gevallen {
		if _, err := renderResidu(t, f, nil); err == nil {
			t.Errorf("%s: verwacht een fout", naam)
		}
	}
}
