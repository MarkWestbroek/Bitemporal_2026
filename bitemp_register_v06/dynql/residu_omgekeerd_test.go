package dynql

// Relatie terug in het residu (13-12-2026): een modeldeel is zichtbaar als een run die erop
// draaide een project heeft uit de leesprojecten van de aanvrager.

import (
	"context"
	"database/sql"
	"os"
	"sort"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/uptrace/bun"
	"github.com/uptrace/bun/dialect/pgdialect"
	"github.com/uptrace/bun/driver/pgdriver"
)

const modeldeelProjectPad = "SimulatieModeldeel.gerelateerde_simulatie_runs.simulatie_run_kenmerken.project"

func modeldeelMeta(t *testing.T) model.TypeMeta {
	t.Helper()
	meta, ok := model.MetaRegistry.GetTypeMeta("SimulatieModeldeel")
	if !ok {
		t.Skip("domein simulatie niet geregistreerd")
	}
	return meta
}

func TestResidu_RelatieTerug(t *testing.T) {
	meta := modeldeelMeta(t)
	sqlDB, _, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	q := bun.NewDB(sqlDB, pgdialect.New()).NewSelect().Model(meta.SliceFactory())
	q, err = pasResiduToe(q, meta, atoom(modeldeelProjectPad, "in", toegang.ZekerWaar, "p1", "p2"), nil)
	if err != nil {
		t.Fatalf("residu: %v", err)
	}
	s := q.String()
	verwachtBevat(t, s,
		`FROM "simulatierundraaideop" AS "r1"`,
		`JOIN "simulatierun" AS "e1" ON "e1"."id" = "r1"."simulatierun_id"`,
		`JOIN "simulatierun_simulatierunkenmerk" AS "r2" ON "r2"."simulatierun_id" = "e1"."id"`,
		`"r1"."simulatiemodeldeel_id" = `,
		`'p1'`, `'p2'`,
	)
	if n := strings.Count(s, "EXISTS"); n != 1 {
		t.Errorf("verwacht één EXISTS, kreeg %d\n%s", n, s)
	}
}

func TestResidu_RelatieTerugFouten(t *testing.T) {
	meta := modeldeelMeta(t)
	b := &filterBouwer{}
	def := filterDefVoor(meta)
	for _, pad := range []string{
		"SimulatieModeldeel.gerelateerde_simulatie_runs",         // eindigt op de relatie terug
		"SimulatieModeldeel.gerelateerde_bestaat_niet.x.project", // geen relatie
	} {
		if _, err := b.residuDoel(def, pad); err == nil {
			t.Errorf("%s: verwacht een fout", pad)
		}
	}
}

// TestResiduPG_RelatieTerug: tegen een echte PostgreSQL (DYNQL_TEST_PG_DSN) geeft het residu
// precies de modeldelen met een actieve run in een toegestaan project.
func TestResiduPG_RelatieTerug(t *testing.T) {
	dsn := os.Getenv("DYNQL_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("DYNQL_TEST_PG_DSN niet gezet; integratietest overgeslagen")
	}
	meta := modeldeelMeta(t)
	ctx := context.Background()
	pg := bun.NewDB(sql.OpenDB(pgdriver.NewConnector(pgdriver.WithDSN(dsn))), pgdialect.New())
	defer pg.Close()
	typen := []string{"SimulatieModeldeel", "SimulatieRun", "SimulatieRunDraaideOp", "SimulatieRunDraaideOp_Data",
		"SimulatieRun_SimulatieRunKenmerk", "SimulatieRun_SimulatieRunKenmerk_Data"}
	for _, tn := range typen {
		tbl := makeMetaRepresentative(model.MetaRegistry[tn])
		_, _ = pg.NewDropTable().Model(tbl).IfExists().Cascade().Exec(ctx)
		if _, err := pg.NewCreateTable().Model(tbl).Exec(ctx); err != nil {
			t.Fatalf("create %s: %v", tn, err)
		}
		defer pg.NewDropTable().Model(tbl).IfExists().Cascade().Exec(ctx) //nolint:errcheck
	}
	exec := func(q string) {
		if _, err := pg.ExecContext(ctx, q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	nu := "now()"
	// Modeldelen 1..4. Run 10 (p1) draait op 1 en 2; run 11 (p3) op 3; run 12 (p1, afgevoerd) op 4.
	exec(`INSERT INTO simulatiemodeldeel (id, opvoer) VALUES (1,` + nu + `),(2,` + nu + `),(3,` + nu + `),(4,` + nu + `)`)
	exec(`INSERT INTO simulatierun (id, opvoer) VALUES (10,` + nu + `),(11,` + nu + `)`)
	exec(`INSERT INTO simulatierun (id, opvoer, afvoer) VALUES (12,` + nu + `,` + nu + `)`)
	exec(`INSERT INTO simulatierun_simulatierunkenmerk (simulatierun_id, rel_id, opvoer) VALUES (10,1,` + nu + `),(11,1,` + nu + `),(12,1,` + nu + `)`)
	exec(`INSERT INTO simulatierun_simulatierunkenmerk_data (simulatierun_id, rel_id, versie, soort, project, scenario, scenarionaam, motor, opvoer) VALUES
	 (10,1,1,'schakeling','p1','s','s','m',` + nu + `),(11,1,1,'schakeling','p3','s','s','m',` + nu + `),(12,1,1,'schakeling','p1','s','s','m',` + nu + `)`)
	exec(`INSERT INTO simulatierundraaideop (simulatierun_id, rel_id, simulatiemodeldeel_id, opvoer) VALUES
	 (10,1,1,` + nu + `),(10,2,2,` + nu + `),(11,1,3,` + nu + `),(12,1,4,` + nu + `)`)

	var rijen []model.SimulatieModeldeel
	q := pg.NewSelect().Model(&rijen)
	q, err := pasResiduToe(q, meta, atoom(modeldeelProjectPad, "in", toegang.ZekerWaar, "p1", "p2"), nil)
	if err != nil {
		t.Fatalf("residu: %v", err)
	}
	if err := q.Scan(ctx); err != nil {
		t.Fatalf("scan: %v\n%s", err, q.String())
	}
	var ids []int
	for _, r := range rijen {
		ids = append(ids, r.ID)
	}
	sort.Ints(ids)
	if len(ids) != 2 || ids[0] != 1 || ids[1] != 2 {
		t.Fatalf("modeldelen = %v, want [1 2] (3 hoort bij p3, 4 alleen bij een afgevoerde run)", ids)
	}
}
