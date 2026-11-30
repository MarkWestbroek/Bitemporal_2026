package model

// Entiteitstructs en materiële plumbing (Aanvang/Einde per entiteit).
// Gegenereerd door cmd/codegen — niet handmatig bewerken.

import (
	"time"

	"github.com/uptrace/bun"
)

type ApiStandaard struct {
	bun.BaseModel     `bun:"table:apistandaard,alias:apistandaard"`
	ID                int                 `json:"id" bun:"id,pk"`
	Opvoer            *time.Time          `json:"opvoer,omitempty"`
	Afvoer            *time.Time          `json:"afvoer,omitempty"`
	ApiStandaardNamen []ApiStandaard_Naam `bun:"rel:has-many,join:id=apistandaard_id" json:"api_standaard_namen,omitempty"`
}

// Domein — Referentielijst-item voor domeinen.
type Domein struct {
	bun.BaseModel  `bun:"table:domein,alias:domein"`
	ID             int                     `json:"id" bun:"id,pk"`
	Opvoer         *time.Time              `json:"opvoer,omitempty"`
	Afvoer         *time.Time              `json:"afvoer,omitempty"`
	Domeingegevens []Domein_DomeinGegevens `bun:"rel:has-many,join:id=domein_id" json:"domeingegevens,omitempty"`
}

// Gemeente — Referentielijst-item voor gemeenten.
type Gemeente struct {
	bun.BaseModel    `bun:"table:gemeente,alias:gemeente"`
	ID               int                         `json:"id" bun:"id,pk"`
	Opvoer           *time.Time                  `json:"opvoer,omitempty"`
	Afvoer           *time.Time                  `json:"afvoer,omitempty"`
	Gemeentegegevens []Gemeente_GemeenteGegevens `bun:"rel:has-many,join:id=gemeente_id" json:"gemeentegegevens,omitempty"`
}

// Initiatief — Portfolio-initiatief met planning, productinformatie en bijdragen.
type Initiatief struct {
	bun.BaseModel            `bun:"table:initiatief,alias:initiatief"`
	ID                       int                               `json:"id" bun:"id,pk"`
	Opvoer                   *time.Time                        `json:"opvoer,omitempty"`
	Afvoer                   *time.Time                        `json:"afvoer,omitempty"`
	Planningen               []Initiatief_Planning             `bun:"rel:has-many,join:id=initiatief_id" json:"planningen,omitempty"`
	Producten                []Initiatief_Product              `bun:"rel:has-many,join:id=initiatief_id" json:"producten,omitempty"`
	Bijdragen                []Initiatief_Bijdrage             `bun:"rel:has-many,join:id=initiatief_id" json:"bijdragen,omitempty"`
	AndereDomeinen           []Initiatief_AnderDomein          `bun:"rel:has-many,join:id=initiatief_id" json:"andere_domeinen,omitempty"`
	AndersDanGemeenten       []Initiatief_AndersDanGemeente    `bun:"rel:has-many,join:id=initiatief_id" json:"anders_dan_gemeenten,omitempty"`
	AndereApiStandaarden     []Initiatief_AndereAPIStandaard   `bun:"rel:has-many,join:id=initiatief_id" json:"andere_api_standaarden,omitempty"`
	Initiatiefinfos          []Initiatief_Initiatiefinfo       `bun:"rel:has-many,join:id=initiatief_id" json:"initiatiefinfos,omitempty"`
	BetrokkenOrganisatie     []Initiatief_BetrokkenOrganisatie `bun:"rel:has-many,join:id=initiatief_id" json:"betrokken_organisatie,omitempty"`
	Beoordelingen            []Initiatief_Beoordeling          `bun:"rel:has-many,join:id=initiatief_id" json:"beoordelingen,omitempty"`
	Etalages                 []Initiatief_Etalage              `bun:"rel:has-many,join:id=initiatief_id" json:"etalages,omitempty"`
	Aanmeldstatussen         []Initiatief_Aanmeldstatus        `bun:"rel:has-many,join:id=initiatief_id" json:"aanmeldstatussen,omitempty"`
	InitiatiefGemeenten      []InitiatiefGemeente              `bun:"rel:has-many,join:id=initiatief_id" json:"initiatief_gemeenten,omitempty"`
	InitiatiefDomeinen       []InitiatiefDomein                `bun:"rel:has-many,join:id=initiatief_id" json:"initiatief_domeinen,omitempty"`
	InitiatiefApiStandaarden []InitiatiefAPIStandaard          `bun:"rel:has-many,join:id=initiatief_id" json:"initiatief_api_standaarden,omitempty"`
	InitiatiefOrganisaties   []InitiatiefOrganisatie           `bun:"rel:has-many,join:id=initiatief_id" json:"initiatief_organisaties,omitempty"`
	Aanvang                  []Initiatief_Aanvang              `bun:"rel:has-many,join:id=initiatief_id" json:"aanvang,omitempty"`
	Einde                    []Initiatief_Einde                `bun:"rel:has-many,join:id=initiatief_id" json:"einde,omitempty"`
}

// Initiatief_Aanvang — aanvangdatum van entiteit Initiatief.
type Initiatief_Aanvang struct {
	bun.BaseModel `bun:"table:initiatief_aanvang,alias:initiatief_aanvang"`
	Initiatief_ID int        `json:"initiatief_id" bun:"initiatief_id,pk"`
	Versie        int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum         *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer        *time.Time `json:"opvoer,omitempty"`
	Afvoer        *time.Time `json:"afvoer,omitempty"`
}

// Initiatief_Einde — eindedatum van entiteit Initiatief.
type Initiatief_Einde struct {
	bun.BaseModel `bun:"table:initiatief_einde,alias:initiatief_einde"`
	Initiatief_ID int        `json:"initiatief_id" bun:"initiatief_id,pk"`
	Versie        int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum         *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer        *time.Time `json:"opvoer,omitempty"`
	Afvoer        *time.Time `json:"afvoer,omitempty"`
}

// Organisatie — Organisatie die betrokken is bij initiatieven in het portfolio.
type Organisatie struct {
	bun.BaseModel              `bun:"table:organisatie,alias:organisatie"`
	ID                         int                                      `json:"id" bun:"id,pk"`
	Opvoer                     *time.Time                               `json:"opvoer,omitempty"`
	Afvoer                     *time.Time                               `json:"afvoer,omitempty"`
	Organisatiecontactgegevens []Organisatie_Organisatiecontactgegevens `bun:"rel:has-many,join:id=organisatie_id" json:"organisatiecontactgegevens,omitempty"`
	Organisatienamen           []Organisatie_Organisatienaam            `bun:"rel:has-many,join:id=organisatie_id" json:"organisatienamen,omitempty"`
	Contactpersonen            []Contactpersoon                         `bun:"rel:has-many,join:id=organisatie_id" json:"contactpersonen,omitempty"`
	Aanvang                    []Organisatie_Aanvang                    `bun:"rel:has-many,join:id=organisatie_id" json:"aanvang,omitempty"`
	Einde                      []Organisatie_Einde                      `bun:"rel:has-many,join:id=organisatie_id" json:"einde,omitempty"`
}

// Organisatie_Aanvang — aanvangdatum van entiteit Organisatie.
type Organisatie_Aanvang struct {
	bun.BaseModel  `bun:"table:organisatie_aanvang,alias:organisatie_aanvang"`
	Organisatie_ID int        `json:"organisatie_id" bun:"organisatie_id,pk"`
	Versie         int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum          *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer         *time.Time `json:"opvoer,omitempty"`
	Afvoer         *time.Time `json:"afvoer,omitempty"`
}

// Organisatie_Einde — eindedatum van entiteit Organisatie.
type Organisatie_Einde struct {
	bun.BaseModel  `bun:"table:organisatie_einde,alias:organisatie_einde"`
	Organisatie_ID int        `json:"organisatie_id" bun:"organisatie_id,pk"`
	Versie         int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum          *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer         *time.Time `json:"opvoer,omitempty"`
	Afvoer         *time.Time `json:"afvoer,omitempty"`
}

// Persoon — Persoon die betrokken is bij initiatieven in het portfolio.
type Persoon struct {
	bun.BaseModel           `bun:"table:persoon,alias:persoon"`
	ID                      int                               `json:"id" bun:"id,pk"`
	Opvoer                  *time.Time                        `json:"opvoer,omitempty"`
	Afvoer                  *time.Time                        `json:"afvoer,omitempty"`
	Persoonscontactgegevens []Persoon_Persoonscontactgegevens `bun:"rel:has-many,join:id=persoon_id" json:"persoonscontactgegevens,omitempty"`
	Persoonnamen            []Persoon_Persoonnaam             `bun:"rel:has-many,join:id=persoon_id" json:"persoonnamen,omitempty"`
	Aanvang                 []Persoon_Aanvang                 `bun:"rel:has-many,join:id=persoon_id" json:"aanvang,omitempty"`
	Einde                   []Persoon_Einde                   `bun:"rel:has-many,join:id=persoon_id" json:"einde,omitempty"`
}

// Persoon_Aanvang — aanvangdatum van entiteit Persoon.
type Persoon_Aanvang struct {
	bun.BaseModel `bun:"table:persoon_aanvang,alias:persoon_aanvang"`
	Persoon_ID    int        `json:"persoon_id" bun:"persoon_id,pk"`
	Versie        int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum         *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer        *time.Time `json:"opvoer,omitempty"`
	Afvoer        *time.Time `json:"afvoer,omitempty"`
}

// Persoon_Einde — eindedatum van entiteit Persoon.
type Persoon_Einde struct {
	bun.BaseModel `bun:"table:persoon_einde,alias:persoon_einde"`
	Persoon_ID    int        `json:"persoon_id" bun:"persoon_id,pk"`
	Versie        int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Datum         *Date      `json:"datum,omitempty" bun:"datum,type:date"`
	Opvoer        *time.Time `json:"opvoer,omitempty"`
	Afvoer        *time.Time `json:"afvoer,omitempty"`
}

// Mijlpaal — Een moment op een tijdlijn, bv. de tijdlijn van Common Ground op commonground.nl (iframe vanaf pf). Een mijlpaal hoort bij een tijdlijn (code), heeft een datum die onvolledig mag zijn (2027, 2027-06), een titel, een tekst en een status (gerealiseerd, gepland, verwacht). Niet materieel: de datum van het moment is een gegeven, geen geldigheid. De formele historie legt vast hoe de tijdlijn er op elk moment uitzag.
type Mijlpaal struct {
	bun.BaseModel    `bun:"table:mijlpaal,alias:mijlpaal"`
	ID               int                       `json:"id" bun:"id,pk"`
	Opvoer           *time.Time                `json:"opvoer,omitempty"`
	Afvoer           *time.Time                `json:"afvoer,omitempty"`
	Mijlpaalinhouden []Mijlpaal_Mijlpaalinhoud `bun:"rel:has-many,join:id=mijlpaal_id" json:"mijlpaalinhouden,omitempty"`
	Mijlpaalmomenten []Mijlpaal_Mijlpaalmoment `bun:"rel:has-many,join:id=mijlpaal_id" json:"mijlpaalmomenten,omitempty"`
	Mijlpaalplaatsen []Mijlpaal_Mijlpaalplaats `bun:"rel:has-many,join:id=mijlpaal_id" json:"mijlpaalplaatsen,omitempty"`
}
