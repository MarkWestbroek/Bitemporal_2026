package model

import (
	"time"

	"github.com/uptrace/bun"
)

// GebruikerCentraal: deze gebruiker mag naar de centrale (plan "Centrale server — openen en
// branchen vanaf elke instantie", stap 3). Bestaat de rij, dan geeft de instantie voor deze
// gebruiker een instantiebewijs af; zonder rij niet. De lokale beheerder zet en wist de rij
// (gebruikers/centraal.go).
//
// Plumbing, zoals gebruiker_inlog: de sleutel is de id van de hub `gebruiker`, dus de
// permissie blijft bij de persoon als de gebruikersnaam wijzigt.
type GebruikerCentraal struct {
	bun.BaseModel `bun:"table:gebruiker_centraal,alias:gc"`

	GebruikerID    int64     `bun:"gebruiker_id,pk" json:"gebruiker_id"`
	ToegestaanOp   time.Time `bun:"toegestaan_op,notnull,default:current_timestamp" json:"toegestaan_op"`
	ToegestaanDoor string    `bun:"toegestaan_door,notnull" json:"toegestaan_door"`
}
