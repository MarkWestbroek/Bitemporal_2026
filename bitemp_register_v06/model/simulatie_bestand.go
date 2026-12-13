package model

import (
	"time"

	"github.com/uptrace/bun"
)

// SimulatieBestand: een bestand bij een simulatie (netlijst, golfvorm, audio, firmware als WASM,
// momentopname van een modeldeel). Plumbing, zoals melding_bestand: velden met het gegevenstype
// Bestand in het domein simulatie verwijzen ernaar met de UUID. Besluit Mark 12-12-2026: een eigen
// bucket ("simulatie"), zodat simulatiebestanden apart te beheren en op te ruimen zijn; klein
// inline in de database, groot in MinIO. Dezelfde inhoud (sha256) wordt één keer bewaard.
// Zie handlers/simulatie_bestanden.go.
type SimulatieBestand struct {
	bun.BaseModel `bun:"table:simulatie_bestand"`
	ID            string    `json:"id" bun:"id,pk"`                 // UUID
	Hash          string    `json:"hash" bun:"hash,notnull,unique"` // sha256 van de inhoud (hex)
	Naam          string    `json:"naam" bun:"naam,notnull"`
	Mediatype     string    `json:"mediatype" bun:"mediatype,notnull"`
	Grootte       int64     `json:"grootte" bun:"grootte,notnull"`
	ObjectKey     string    `json:"-" bun:"object_key"` // in de bucket simulatie; leeg = inline
	Inhoud        []byte    `json:"-" bun:"inhoud,type:bytea"`
	Aangemaakt    time.Time `json:"aangemaakt" bun:"aangemaakt,notnull,default:current_timestamp"`
	Door          string    `json:"door" bun:"door"`
}
