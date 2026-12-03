package model

import (
	"encoding/json"
	"time"

	"github.com/uptrace/bun"
)

// GebruikerVoorkeuren: de Studio-voorkeuren van een account (plan "Profielsets — een
// voorinstelling van talen per gebruiker", §5.5). Eén vrij JSON-object per gebruiker; nu met één
// sleutel, `profielkeuze` (welke talen de Studio aanbiedt). De server kent de betekenis niet: hij
// bewaart, begrenst de omvang en geeft terug (gebruikers/voorkeuren.go).
//
// Plumbing, zoals gebruiker_inlog en gebruiker_centraal: de sleutel is de id van de hub
// `gebruiker`, dus de voorkeuren blijven bij de persoon als de gebruikersnaam wijzigt. Bewust
// geen registergegeven: een voorkeur is geen feit met een geschiedenis, en geen recht.
type GebruikerVoorkeuren struct {
	bun.BaseModel `bun:"table:gebruiker_voorkeuren,alias:gv"`

	GebruikerID   int64           `bun:"gebruiker_id,pk" json:"gebruiker_id"`
	Voorkeuren    json.RawMessage `bun:"voorkeuren,type:jsonb,notnull" json:"voorkeuren"`
	GewijzigdOp   time.Time       `bun:"gewijzigd_op,notnull,default:current_timestamp" json:"gewijzigd_op"`
	GewijzigdDoor string          `bun:"gewijzigd_door,notnull" json:"gewijzigd_door"`
}
