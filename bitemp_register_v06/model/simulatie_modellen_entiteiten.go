package model

// Entiteitstructs en materiële plumbing (Aanvang/Einde per entiteit).
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import (
	"time"

	"github.com/uptrace/bun"
)

// SimulatieRun — Eén keer rekenen aan één scenario. Een run is een log van een berekening en dus in principe altijd goed: corrigeren als hij verkeerd is weggeschreven, ongedaan maken als de registratie niet had mogen gebeuren. Materieel: de aanvang is het moment waarop het rekenen begon; beëindigen (afvoeren) is er voor een deelrun die over moet, de overkoepelende run blijft dan geldig.
type SimulatieRun struct {
	bun.BaseModel              `bun:"table:simulatierun,alias:simulatierun"`
	ID                         int                                    `json:"id" bun:"id,pk"`
	Opvoer                     *time.Time                             `json:"opvoer,omitempty"`
	Afvoer                     *time.Time                             `json:"afvoer,omitempty"`
	SimulatieRunKenmerken      []SimulatieRun_SimulatieRunKenmerk     `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_kenmerken,omitempty"`
	SimulatieRunVerlopen       []SimulatieRun_SimulatieRunVerloop     `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_verlopen,omitempty"`
	SimulatieRunVastgezet      []SimulatieRun_SimulatieRunVastgezet   `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_vastgezet,omitempty"`
	SimulatieRunVerwachtingen  []SimulatieRun_SimulatieRunVerwachting `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_verwachtingen,omitempty"`
	SimulatieRunInvoeren       []SimulatieRun_SimulatieRunInvoer      `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_invoeren,omitempty"`
	SimulatieRunStappen        []SimulatieRun_SimulatieRunStap        `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_stappen,omitempty"`
	SimulatieRunBestanden      []SimulatieRun_SimulatieRunBestand     `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_bestanden,omitempty"`
	SimulatieRunDelenVan       []SimulatieRunDeelVan                  `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_delen_van,omitempty"`
	SimulatieRunUitgevoerdDoor []SimulatieRunUitgevoerdDoor           `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_uitgevoerd_door,omitempty"`
	SimulatieRunDraaideOp      []SimulatieRunDraaideOp                `bun:"rel:has-many,join:id=simulatierun_id" json:"simulatie_run_draaide_op,omitempty"`
	Aanvang                    []SimulatieRun_Aanvang                 `bun:"rel:has-many,join:id=simulatierun_id" json:"aanvang,omitempty"`
	Einde                      []SimulatieRun_Einde                   `bun:"rel:has-many,join:id=simulatierun_id" json:"einde,omitempty"`
}

// SimulatieRun_Aanvang — aanvangdatum van entiteit SimulatieRun.
type SimulatieRun_Aanvang struct {
	bun.BaseModel   `bun:"table:simulatierun_aanvang,alias:simulatierun_aanvang"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum           *time.Time `json:"datum,omitempty" bun:"datum,type:timestamptz"`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRun_Einde — eindedatum van entiteit SimulatieRun.
type SimulatieRun_Einde struct {
	bun.BaseModel   `bun:"table:simulatierun_einde,alias:simulatierun_einde"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum           *time.Time `json:"datum,omitempty" bun:"datum,type:timestamptz"`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieModeldeel — Eén stand van iets waar een run op draaide: een model of schema uit het project, onderdeeldefinities uit een gebruikt project, een extern component (bv. firmware als WASM) of een invoerbestand. De hash is de identiteit: dezelfde stand wordt één keer vastgelegd en gedeeld door alle runs die erop draaiden. Je mag een modeldeel zien als je één van zijn runs mag zien.
type SimulatieModeldeel struct {
	bun.BaseModel             `bun:"table:simulatiemodeldeel,alias:simulatiemodeldeel"`
	ID                        int                                          `json:"id" bun:"id,pk"`
	Opvoer                    *time.Time                                   `json:"opvoer,omitempty"`
	Afvoer                    *time.Time                                   `json:"afvoer,omitempty"`
	SimulatieModeldeelStanden []SimulatieModeldeel_SimulatieModeldeelStand `bun:"rel:has-many,join:id=simulatiemodeldeel_id" json:"simulatie_modeldeel_standen,omitempty"`
}
