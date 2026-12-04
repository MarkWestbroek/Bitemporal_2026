package model

// Entiteitstructs en materiële plumbing (Aanvang/Einde per entiteit).
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import (
	"time"

	"github.com/uptrace/bun"
)

// IctProject — Een grote ICT-activiteit van de Rijksoverheid, zoals gerapporteerd op het Rijks ICT-dashboard (open data, CC0). Voorbeelddomein voor dashboards: alle gegevens komen uit die bron of zijn er bij het laden uit afgeleid (zie docs/demo-rijksict/README.md).
type IctProject struct {
	bun.BaseModel        `bun:"table:ictproject,alias:ictproject"`
	ID                   int                          `json:"id" bun:"id,pk"`
	Opvoer               *time.Time                   `json:"opvoer,omitempty"`
	Afvoer               *time.Time                   `json:"afvoer,omitempty"`
	IctProjectgegevens   []IctProject_Projectgegevens `bun:"rel:has-many,join:id=ictproject_id" json:"ict_projectgegevens,omitempty"`
	IctProjectaanpakken  []IctProject_Projectaanpak   `bun:"rel:has-many,join:id=ictproject_id" json:"ict_projectaanpakken,omitempty"`
	IctProjectstatussen  []IctProject_Projectstatus   `bun:"rel:has-many,join:id=ictproject_id" json:"ict_projectstatussen,omitempty"`
	IctProjectkosten     []IctProject_Projectkosten   `bun:"rel:has-many,join:id=ictproject_id" json:"ict_projectkosten,omitempty"`
	IctRapportages       []IctProject_Rapportage      `bun:"rel:has-many,join:id=ictproject_id" json:"ict_rapportages,omitempty"`
	IctOntwikkelpartijen []IctProject_Ontwikkelpartij `bun:"rel:has-many,join:id=ictproject_id" json:"ict_ontwikkelpartijen,omitempty"`
}
