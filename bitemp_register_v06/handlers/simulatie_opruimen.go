package handlers

// simulatie_opruimen.go — de opruimtaak voor simulaties (plan "Simulaties bewaren in het register"
// §6 punt 3, besluiten Mark 12/13-12-2026; stap 2a).
//
// Bewaarbeleid: niet per run, maar per scenario, met de instelling van het project als standaard
// (afspraak OMNIUM-UI 13-12):
//
//	scenario  data.bewaarbeleid ("alles" | "laatste" | "ouderdan") en data.bewaarAantal (n)
//	project   werkbestand.project.simulatie = {bewaarbeleid, bewaarAantal}
//
// Een scenario met een waarde gaat voor (ook "alles"); een leeg veld valt terug op het project;
// niets = alles. Het scenario wordt in het werkbestand gezocht in alle profielen: een element met
// sleutel = SimulatieRunKenmerk.scenario, of met data.uuid = die waarde.
//
// Wat de taak doet:
//   - per (project, scenario) de actieve runs die geen deelrun zijn, nieuwste eerst (materiële
//     aanvang, anders het moment van registreren);
//   - vastgezette runs (SimulatieRunVastgezet.vastgezet) blijven altijd staan en tellen niet mee;
//   - "laatste n": van de andere runs blijven de n nieuwste; "ouderdan n": runs met een aanvang van
//     meer dan n dagen geleden gaan weg;
//   - weg = afvoeren, als registratie van het systeem (de geschiedenis blijft; ongedaan te maken).
//     Deelruns van een afgevoerde run gaan mee;
//   - daarna: bestanden (simulatie_bestand) die geen actieve run of modeldeel meer noemt en die
//     ouder zijn dan de wachttijd (SIMULATIE_OPRUIM_WACHT_UUR, standaard 24), gaan uit de database
//     en uit de bucket. Dat is definitief.
//
// Draaien: elke SIMULATIE_OPRUIMEN (Go-duur, standaard 6h; "uit" = niet automatisch) en op verzoek
// van een beheerder: POST /api/simulatie/opruimen (?droog=true: alleen het rapport). Eén tegelijk
// over alle instanties op dezelfde database (advisory lock).

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/filestore"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

// Bewaarbeleid zoals de Studio het schrijft.
type Bewaarbeleid struct {
	Soort  string `json:"bewaarbeleid"` // alles | laatste | ouderdan
	Aantal int    `json:"bewaarAantal"`
}

// OpruimRapport is de uitkomst van één ronde.
type OpruimRapport struct {
	Droog               bool      `json:"droog"`
	Moment              time.Time `json:"moment"`
	RunsAfgevoerd       []int64   `json:"runsAfgevoerd"`
	BestandenVerwijderd []string  `json:"bestandenVerwijderd"`
	Fouten              []string  `json:"fouten,omitempty"`
}

const opruimLockSleutel int64 = 0x53494d4f50525549 // "SIMOPRUI"

// opruimRun: één actieve run met wat de taak nodig heeft.
type opruimRun struct {
	ID        int64
	Project   string
	Scenario  string
	Moment    time.Time
	Vastgezet bool
	Ouder     sql.NullInt64
}

// RuimSimulatiesOp voert één ronde uit. Draait er elders al een, dan gebeurt er niets (nil, nil).
func RuimSimulatiesOp(ctx context.Context, droog bool) (*OpruimRapport, error) {
	conn, err := DB.Conn(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	var gekregen bool
	if err := conn.QueryRowContext(ctx, "SELECT pg_try_advisory_lock(?)", opruimLockSleutel).Scan(&gekregen); err != nil {
		return nil, err
	}
	if !gekregen {
		return nil, nil
	}
	defer conn.ExecContext(context.Background(), "SELECT pg_advisory_unlock(?)", opruimLockSleutel) //nolint:errcheck

	r := &OpruimRapport{Droog: droog, Moment: time.Now().UTC(), RunsAfgevoerd: []int64{}, BestandenVerwijderd: []string{}}
	weg, err := runsOmAfTeVoeren(ctx, r.Moment)
	if err != nil {
		return nil, err
	}
	runMeta, ok := model.MetaRegistry.GetTypeMeta("SimulatieRun")
	if !ok {
		return r, nil // domein simulatie niet gebouwd
	}
	sysCtx := middleware.AlsSysteem(ctx)
	for _, id := range weg {
		if !droog {
			_, rerr := VoerEntiteitAfCore(sysCtx, runMeta, strconv.FormatInt(id, 10),
				AuditMeta{RequestPath: "/intern/simulatie-opruimen", RequestMethod: "POST"})
			if rerr != nil {
				r.Fouten = append(r.Fouten, fmt.Sprintf("run %d afvoeren: %s", id, rerr.Msg))
				continue
			}
		}
		r.RunsAfgevoerd = append(r.RunsAfgevoerd, id)
	}
	bestanden, err := wezenBestanden(ctx, r.Moment.Add(-opruimWachttijd()))
	if err != nil {
		return nil, err
	}
	for _, b := range bestanden {
		if !droog {
			if err := verwijderSimulatieBestand(ctx, b); err != nil {
				r.Fouten = append(r.Fouten, fmt.Sprintf("bestand %s: %v", b.ID, err))
				continue
			}
		}
		r.BestandenVerwijderd = append(r.BestandenVerwijderd, b.ID)
	}
	return r, nil
}

// runsOmAfTeVoeren bepaalt welke runs weg moeten volgens het bewaarbeleid.
func runsOmAfTeVoeren(ctx context.Context, nu time.Time) ([]int64, error) {
	runs, err := laadOpruimRuns(ctx)
	if err != nil || len(runs) == 0 {
		return nil, err
	}
	// Groepen van runs die geen deelrun zijn.
	groepen := map[[2]string][]opruimRun{}
	kinderen := map[int64][]int64{}
	for _, r := range runs {
		if r.Ouder.Valid {
			kinderen[r.Ouder.Int64] = append(kinderen[r.Ouder.Int64], r.ID)
			continue
		}
		k := [2]string{r.Project, r.Scenario}
		groepen[k] = append(groepen[k], r)
	}
	werkbestanden := map[string]json.RawMessage{}
	var weg []int64
	for k, lijst := range groepen {
		wb, ok := werkbestanden[k[0]]
		if !ok {
			wb = laadWerkbestandVoorOpruimen(ctx, k[0])
			werkbestanden[k[0]] = wb
		}
		beleid := bewaarbeleidVoor(wb, k[1])
		for _, r := range kiesWeg(lijst, beleid, nu) {
			weg = append(weg, r)
		}
	}
	// Deelruns gaan mee (ook deelruns van deelruns).
	for i := 0; i < len(weg); i++ {
		weg = append(weg, kinderen[weg[i]]...)
	}
	sort.Slice(weg, func(i, j int) bool { return weg[i] < weg[j] })
	return weg, nil
}

// kiesWeg past het beleid toe op de runs van één scenario (zuiver, testbaar).
func kiesWeg(runs []opruimRun, b Bewaarbeleid, nu time.Time) []int64 {
	var kandidaten []opruimRun
	for _, r := range runs {
		if !r.Vastgezet {
			kandidaten = append(kandidaten, r)
		}
	}
	sort.Slice(kandidaten, func(i, j int) bool {
		if !kandidaten[i].Moment.Equal(kandidaten[j].Moment) {
			return kandidaten[i].Moment.After(kandidaten[j].Moment)
		}
		return kandidaten[i].ID > kandidaten[j].ID
	})
	var uit []int64
	switch b.Soort {
	case "laatste":
		if b.Aantal < 1 { // vangnet: "laatste 0" zou alles afvoeren
			return nil
		}
		for i, r := range kandidaten {
			if i >= b.Aantal {
				uit = append(uit, r.ID)
			}
		}
	case "ouderdan":
		if b.Aantal <= 0 {
			return nil
		}
		grens := nu.Add(-time.Duration(b.Aantal) * 24 * time.Hour)
		for _, r := range kandidaten {
			if r.Moment.Before(grens) {
				uit = append(uit, r.ID)
			}
		}
	}
	return uit
}

// bewaarbeleidVoor: scenario vóór project, anders alles (zuiver, testbaar).
func bewaarbeleidVoor(werkbestand json.RawMessage, scenario string) Bewaarbeleid {
	var doc struct {
		Project struct {
			Simulatie map[string]json.RawMessage `json:"simulatie"`
		} `json:"project"`
		Profielen map[string]struct {
			Elements map[string]struct {
				Data map[string]json.RawMessage `json:"data"`
			} `json:"elements"`
		} `json:"profielen"`
	}
	if len(werkbestand) == 0 || json.Unmarshal(werkbestand, &doc) != nil {
		return Bewaarbeleid{Soort: "alles"}
	}
	if scenario != "" {
		for _, prof := range doc.Profielen {
			for sleutel, el := range prof.Elements {
				uuid := ""
				_ = json.Unmarshal(el.Data["uuid"], &uuid)
				if sleutel != scenario && uuid != scenario {
					continue
				}
				var soort string
				_ = json.Unmarshal(el.Data["bewaarbeleid"], &soort)
				if soort = strings.TrimSpace(soort); soort != "" {
					return maakBewaarbeleid(soort, el.Data["bewaarAantal"])
				}
			}
		}
	}
	if p := doc.Project.Simulatie; p != nil {
		var soort string
		_ = json.Unmarshal(p["bewaarbeleid"], &soort)
		if soort = strings.TrimSpace(soort); soort != "" {
			return maakBewaarbeleid(soort, p["bewaarAantal"])
		}
	}
	return Bewaarbeleid{Soort: "alles"}
}

// maakBewaarbeleid leest het aantal als getal óf als tekst: de inspector van de Studio bewaart
// een integer-eigenschap van een scenario als tekst ("5"). Alles wat geen geldig beleid oplevert
// (onbekende soort, aantal ontbreekt, onleesbaar of kleiner dan 1) wordt "alles": bij twijfel
// blijft alles staan, nooit "laatste 0" (dat zou elke run afvoeren).
func maakBewaarbeleid(soort string, aantal json.RawMessage) Bewaarbeleid {
	if soort != "laatste" && soort != "ouderdan" {
		return Bewaarbeleid{Soort: "alles"}
	}
	n := 0
	if err := json.Unmarshal(aantal, &n); err != nil {
		var tekst string
		if json.Unmarshal(aantal, &tekst) == nil {
			if v, err := strconv.Atoi(strings.TrimSpace(tekst)); err == nil {
				n = v
			}
		}
	}
	if n < 1 {
		return Bewaarbeleid{Soort: "alles"}
	}
	return Bewaarbeleid{Soort: soort, Aantal: n}
}

func laadWerkbestandVoorOpruimen(ctx context.Context, projectID string) json.RawMessage {
	p, err := leesStudioProject(ctx, DB, projectID)
	if err != nil {
		return nil
	}
	return p.Inhoud
}

// laadOpruimRuns: de actieve runs met project, scenario, moment, vastgezet en ouder. De tabel- en
// kolomnamen komen uit het register.
func laadOpruimRuns(ctx context.Context) ([]opruimRun, error) {
	tab := func(typenaam string) (model.TypeMeta, bool) { return model.MetaRegistry.GetTypeMeta(typenaam) }
	run, ok1 := tab("SimulatieRun")
	ken, ok2 := tab("SimulatieRun_SimulatieRunKenmerk_Data")
	aan, ok3 := tab("SimulatieRun_Aanvang")
	vast, ok4 := tab("SimulatieRun_SimulatieRunVastgezet_Data")
	deel, ok5 := tab("SimulatieRunDeelVan")
	if !(ok1 && ok2 && ok3 && ok4 && ok5) {
		return nil, nil
	}
	q := `SELECT r.id, k.project, k.scenario,
	  COALESCE((SELECT max(a.datum) FROM ? AS a WHERE a.simulatierun_id = r.id AND a.afvoer IS NULL), r.opvoer) AS moment,
	  EXISTS (SELECT 1 FROM ? AS v WHERE v.simulatierun_id = r.id AND v.afvoer IS NULL AND v.vastgezet) AS vastgezet,
	  (SELECT d.? FROM ? AS d WHERE d.? = r.id AND d.afvoer IS NULL LIMIT 1) AS ouder
	FROM ? AS r JOIN ? AS k ON k.simulatierun_id = r.id AND k.afvoer IS NULL
	WHERE r.afvoer IS NULL`
	rows, err := DB.QueryContext(ctx, q,
		bun.Ident(aan.Tabelnaam), bun.Ident(vast.Tabelnaam),
		bun.Ident(deel.SecondaireEntiteitIDKolom), bun.Ident(deel.Tabelnaam), bun.Ident(deel.EntiteitIDKolom),
		bun.Ident(run.Tabelnaam), bun.Ident(ken.Tabelnaam))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var uit []opruimRun
	gezien := map[int64]bool{}
	for rows.Next() {
		var r opruimRun
		if err := rows.Scan(&r.ID, &r.Project, &r.Scenario, &r.Moment, &r.Vastgezet, &r.Ouder); err != nil {
			return nil, err
		}
		if gezien[r.ID] { // meer kenmerk-versies: de eerste telt
			continue
		}
		gezien[r.ID] = true
		uit = append(uit, r)
	}
	return uit, rows.Err()
}

// wezenBestanden: bestanden ouder dan grens die geen actief record (met actieve entiteit) noemt.
func wezenBestanden(ctx context.Context, grens time.Time) ([]model.SimulatieBestand, error) {
	var bestanden []model.SimulatieBestand
	if err := DB.NewSelect().Model(&bestanden).Column("id", "hash", "object_key").
		Where("aangemaakt < ?", grens).Scan(ctx); err != nil {
		return nil, err
	}
	if len(bestanden) == 0 {
		return nil, nil
	}
	genoemd := map[string]bool{}
	for _, v := range bestandVelden() {
		pk := v.entiteit.IDKolom
		if pk == "" {
			pk = "id"
		}
		var ids []string
		if err := DB.NewSelect().TableExpr("? AS t", bun.Ident(v.tabel)).
			Join("JOIN ? AS e ON e.? = t.?", bun.Ident(v.entiteit.Tabelnaam), bun.Ident(pk), bun.Ident(v.entIDKolom)).
			ColumnExpr("DISTINCT t.?::text", bun.Ident(v.kolom)).
			Where("t.afvoer IS NULL").Where("e.afvoer IS NULL").Where("t.? IS NOT NULL", bun.Ident(v.kolom)).
			Scan(ctx, &ids); err != nil {
			return nil, err
		}
		for _, id := range ids {
			genoemd[id] = true
		}
	}
	var uit []model.SimulatieBestand
	for _, b := range bestanden {
		if !genoemd[b.ID] {
			uit = append(uit, b)
		}
	}
	return uit, nil
}

func verwijderSimulatieBestand(ctx context.Context, b model.SimulatieBestand) error {
	if b.ObjectKey != "" && filestore.Beschikbaar {
		client, err := filestore.Bucket(ctx, SimulatieBucket())
		if err != nil {
			return err
		}
		if client != nil {
			if err := client.Verwijder(ctx, b.ObjectKey); err != nil {
				return err
			}
		}
	}
	_, err := DB.NewDelete().Model((*model.SimulatieBestand)(nil)).Where("id = ?", b.ID).Exec(ctx)
	return err
}

func opruimWachttijd() time.Duration {
	if v := os.Getenv("SIMULATIE_OPRUIM_WACHT_UUR"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			return time.Duration(n) * time.Hour
		}
	}
	return 24 * time.Hour
}

// StartSimulatieOpruimen draait de taak periodiek (main.go). SIMULATIE_OPRUIMEN: een Go-duur
// (standaard 6h) of "uit".
func StartSimulatieOpruimen(ctx context.Context) {
	v := strings.TrimSpace(os.Getenv("SIMULATIE_OPRUIMEN"))
	if strings.EqualFold(v, "uit") {
		fmt.Println("simulatie: opruimtaak uit (SIMULATIE_OPRUIMEN=uit)")
		return
	}
	interval := 6 * time.Hour
	if v != "" {
		d, err := time.ParseDuration(v)
		if err != nil || d < time.Minute {
			fmt.Printf("WARN: SIMULATIE_OPRUIMEN=%q is geen geldige duur (min 1m); standaard 6h\n", v)
		} else {
			interval = d
		}
	}
	fmt.Printf("simulatie: opruimtaak elke %s\n", interval)
	go func() {
		t := time.NewTicker(interval)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				r, err := RuimSimulatiesOp(ctx, false)
				if err != nil {
					log.Printf("simulatie: opruimen mislukt: %v", err)
					continue
				}
				if r != nil && (len(r.RunsAfgevoerd) > 0 || len(r.BestandenVerwijderd) > 0 || len(r.Fouten) > 0) {
					log.Printf("simulatie: opgeruimd — %d run(s) afgevoerd, %d bestand(en) verwijderd, %d fout(en)",
						len(r.RunsAfgevoerd), len(r.BestandenVerwijderd), len(r.Fouten))
				}
			}
		}
	}()
}

// MaakSimulatieOpruimenHandler — POST /api/simulatie/opruimen[?droog=true] (beheerder).
func MaakSimulatieOpruimenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		droog := strings.EqualFold(c.Query("droog"), "true")
		r, err := RuimSimulatiesOp(c.Request.Context(), droog)
		if err != nil {
			interneFout(c, "simulaties opruimen", err)
			return
		}
		if r == nil {
			c.JSON(http.StatusConflict, gin.H{"error": "De opruimtaak draait al.", "reden": "bezig"})
			return
		}
		c.JSON(http.StatusOK, r)
	}
}
