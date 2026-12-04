package model

// Hub + _Data + _Aanvang/_Einde structs voor gegevenselementen en relaties.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import (
	"time"

	"github.com/uptrace/bun"
)

type IctProjectstatus string

const (
	IctProjectstatusNogNietGestart  IctProjectstatus = "nog_niet_gestart"
	IctProjectstatusInUitvoering    IctProjectstatus = "in_uitvoering"
	IctProjectstatusInHerorientatie IctProjectstatus = "in_herorientatie"
	IctProjectstatusAfgerond        IctProjectstatus = "afgerond"
	IctProjectstatusGeannuleerd     IctProjectstatus = "geannuleerd"
)

type IctSoortActiviteit string

const (
	IctSoortActiviteitVernieuwing           IctSoortActiviteit = "vernieuwing"
	IctSoortActiviteitLegacy                IctSoortActiviteit = "legacy"
	IctSoortActiviteitOnderhoud             IctSoortActiviteit = "onderhoud"
	IctSoortActiviteitNieuweDienstverlening IctSoortActiviteit = "nieuwe_dienstverlening"
	IctSoortActiviteitInnovatie             IctSoortActiviteit = "innovatie"
	IctSoortActiviteitDoorontwikkeling      IctSoortActiviteit = "doorontwikkeling"
	IctSoortActiviteitOnbekend              IctSoortActiviteit = "onbekend"
)

type IctJaNee string

const (
	IctJaNeeJa       IctJaNee = "ja"
	IctJaNeeNee      IctJaNee = "nee"
	IctJaNeeOnbekend IctJaNee = "onbekend"
)

type IctOntwikkelwijze string

const (
	IctOntwikkelwijzeAgile            IctOntwikkelwijze = "agile"
	IctOntwikkelwijzeWaterval         IctOntwikkelwijze = "waterval"
	IctOntwikkelwijzeDevops           IctOntwikkelwijze = "devops"
	IctOntwikkelwijzeStandaardproduct IctOntwikkelwijze = "standaardproduct"
	IctOntwikkelwijzeGemengd          IctOntwikkelwijze = "gemengd"
	IctOntwikkelwijzeOnbekend         IctOntwikkelwijze = "onbekend"
)

type IctRealisatie string

const (
	IctRealisatieOverwegendIntern IctRealisatie = "overwegend_intern"
	IctRealisatieGemengd          IctRealisatie = "gemengd"
	IctRealisatieOverwegendExtern IctRealisatie = "overwegend_extern"
	IctRealisatieOnbekend         IctRealisatie = "onbekend"
)

// IctProject_Projectgegevens — Wat het project is: naam, ministerie en organisatie, onderwerp, soort activiteit, start en doelstelling. Startjaar is afgeleid uit de startdatum (om op te groeperen).
type IctProject_Projectgegevens struct {
	bun.BaseModel    `bun:"table:ictproject_projectgegevens,alias:ictproject_projectgegevens"`
	IctProject_ID    int                               `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                               `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                       `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                        `json:"opvoer,omitempty"`
	Afvoer           *time.Time                        `json:"afvoer,omitempty"`
	Data             []IctProject_Projectgegevens_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Projectgegevens_Data — geversioned inhoud van IctProject_Projectgegevens.
type IctProject_Projectgegevens_Data struct {
	bun.BaseModel   `bun:"table:ictproject_projectgegevens_data,alias:ictproject_projectgegevens_data"`
	IctProject_ID   int                `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID          int                `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64              `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Naam            string             `json:"naam"`
	Ministerie      string             `json:"ministerie"`
	Organisatie     *string            `json:"organisatie,omitempty"`
	Onderwerp       *string            `json:"onderwerp,omitempty"`
	SoortActiviteit IctSoortActiviteit `json:"soort_activiteit" schema:"enum=IctSoortActiviteit"`
	Startdatum      *string            `json:"startdatum,omitempty"`
	Startjaar       *int               `json:"startjaar,omitempty"`
	Doelstelling    *string            `json:"doelstelling,omitempty"`
	AcictAdvies     *bool              `json:"acict_advies,omitempty"`
	Opvoer          *time.Time         `json:"opvoer,omitempty"`
	Afvoer          *time.Time         `json:"afvoer,omitempty"`
}

// IctProject_Projectaanpak — Hoe het gemaakt wordt: maatwerk of niet, de ontwikkelwijze (teruggebracht tot vaste waarden), wie het werk overwegend doet (afgeleid uit het aandeel extern personeel in de werkelijke kosten) en of het resultaat open source is (niet in de bron; leeg tot iemand het invult).
type IctProject_Projectaanpak struct {
	bun.BaseModel    `bun:"table:ictproject_projectaanpak,alias:ictproject_projectaanpak"`
	IctProject_ID    int                             `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                             `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                     `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                      `json:"opvoer,omitempty"`
	Afvoer           *time.Time                      `json:"afvoer,omitempty"`
	Data             []IctProject_Projectaanpak_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Projectaanpak_Data — geversioned inhoud van IctProject_Projectaanpak.
type IctProject_Projectaanpak_Data struct {
	bun.BaseModel  `bun:"table:ictproject_projectaanpak_data,alias:ictproject_projectaanpak_data"`
	IctProject_ID  int               `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID         int               `json:"rel_id" bun:"rel_id,pk"`
	Versie         int64             `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Maatwerk       IctJaNee          `json:"maatwerk" schema:"enum=IctJaNee"`
	Ontwikkelwijze IctOntwikkelwijze `json:"ontwikkelwijze" schema:"enum=IctOntwikkelwijze"`
	Realisatie     IctRealisatie     `json:"realisatie" schema:"enum=IctRealisatie"`
	OpenSource     *IctJaNee         `json:"open_source,omitempty" schema:"enum=IctJaNee"`
	Opvoer         *time.Time        `json:"opvoer,omitempty"`
	Afvoer         *time.Time        `json:"afvoer,omitempty"`
}

// IctProject_Projectstatus — De status op de laatste peildatum.
type IctProject_Projectstatus struct {
	bun.BaseModel    `bun:"table:ictproject_projectstatus,alias:ictproject_projectstatus"`
	IctProject_ID    int                             `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                             `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                     `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                      `json:"opvoer,omitempty"`
	Afvoer           *time.Time                      `json:"afvoer,omitempty"`
	Data             []IctProject_Projectstatus_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Projectstatus_Data — geversioned inhoud van IctProject_Projectstatus.
type IctProject_Projectstatus_Data struct {
	bun.BaseModel `bun:"table:ictproject_projectstatus_data,alias:ictproject_projectstatus_data"`
	IctProject_ID int              `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID        int              `json:"rel_id" bun:"rel_id,pk"`
	Versie        int64            `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Status        IctProjectstatus `json:"status" schema:"enum=IctProjectstatus"`
	Peildatum     *string          `json:"peildatum,omitempty"`
	Opvoer        *time.Time       `json:"opvoer,omitempty"`
	Afvoer        *time.Time       `json:"afvoer,omitempty"`
}

// IctProject_Projectkosten — De stand van de laatste rapportage, in miljoenen euro, met wat daaruit is afgeleid: de eerste schatting, de ontwikkeling van de schatting in procenten, de doorlooptijd en de uitloop in maanden, en het aandeel extern personeel in de werkelijke personeelskosten.
type IctProject_Projectkosten struct {
	bun.BaseModel    `bun:"table:ictproject_projectkosten,alias:ictproject_projectkosten"`
	IctProject_ID    int                             `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                             `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                     `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                      `json:"opvoer,omitempty"`
	Afvoer           *time.Time                      `json:"afvoer,omitempty"`
	Data             []IctProject_Projectkosten_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Projectkosten_Data — geversioned inhoud van IctProject_Projectkosten.
type IctProject_Projectkosten_Data struct {
	bun.BaseModel         `bun:"table:ictproject_projectkosten_data,alias:ictproject_projectkosten_data"`
	IctProject_ID         int        `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID                int        `json:"rel_id" bun:"rel_id,pk"`
	Versie                int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	GeschatteKosten       *float64   `json:"geschatte_kosten,omitempty"`
	WerkelijkeKosten      *float64   `json:"werkelijke_kosten,omitempty"`
	EersteSchatting       *float64   `json:"eerste_schatting,omitempty"`
	KostenontwikkelingPct *float64   `json:"kostenontwikkeling_pct,omitempty"`
	GeschatteEinddatum    *string    `json:"geschatte_einddatum,omitempty"`
	DoorlooptijdMaanden   *int       `json:"doorlooptijd_maanden,omitempty"`
	UitloopMaanden        *int       `json:"uitloop_maanden,omitempty"`
	AandeelExternPct      *float64   `json:"aandeel_extern_pct,omitempty"`
	AantalRapportages     *int       `json:"aantal_rapportages,omitempty"`
	Opvoer                *time.Time `json:"opvoer,omitempty"`
	Afvoer                *time.Time `json:"afvoer,omitempty"`
}

// IctProject_Rapportage — Eén rapportage of herijking: de geschatte en werkelijke kosten (miljoenen euro) en de geschatte einddatum op die datum. Meervoudig: het verloop van de schattingen.
type IctProject_Rapportage struct {
	bun.BaseModel    `bun:"table:ictproject_rapportage,alias:ictproject_rapportage"`
	IctProject_ID    int                          `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                          `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                  `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                   `json:"opvoer,omitempty"`
	Afvoer           *time.Time                   `json:"afvoer,omitempty"`
	Data             []IctProject_Rapportage_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Rapportage_Data — geversioned inhoud van IctProject_Rapportage.
type IctProject_Rapportage_Data struct {
	bun.BaseModel      `bun:"table:ictproject_rapportage_data,alias:ictproject_rapportage_data"`
	IctProject_ID      int        `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID             int        `json:"rel_id" bun:"rel_id,pk"`
	Versie             int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Rapportagedatum    string     `json:"rapportagedatum"`
	SoortActie         *string    `json:"soort_actie,omitempty"`
	GeschatteKosten    *float64   `json:"geschatte_kosten,omitempty"`
	WerkelijkeKosten   *float64   `json:"werkelijke_kosten,omitempty"`
	GeschatteEinddatum *string    `json:"geschatte_einddatum,omitempty"`
	RedenHerijking     *string    `json:"reden_herijking,omitempty"`
	Opvoer             *time.Time `json:"opvoer,omitempty"`
	Afvoer             *time.Time `json:"afvoer,omitempty"`
}

// IctProject_Ontwikkelpartij — Een partij die aan het project werkt, met haar rol en of ze intern of extern is (voor zover de bron dat zegt).
type IctProject_Ontwikkelpartij struct {
	bun.BaseModel    `bun:"table:ictproject_ontwikkelpartij,alias:ictproject_ontwikkelpartij"`
	IctProject_ID    int                               `json:"ictproject_id" bun:"ictproject_id,pk" schema_desc:"ID van de IctProject-entiteit"`
	Rel_ID           int                               `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentIctProject *IctProject                       `json:"-" bun:"rel:belongs-to,join:ictproject_id=id,on_delete:cascade"`
	Opvoer           *time.Time                        `json:"opvoer,omitempty"`
	Afvoer           *time.Time                        `json:"afvoer,omitempty"`
	Data             []IctProject_Ontwikkelpartij_Data `bun:"rel:has-many,join:ictproject_id=ictproject_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// IctProject_Ontwikkelpartij_Data — geversioned inhoud van IctProject_Ontwikkelpartij.
type IctProject_Ontwikkelpartij_Data struct {
	bun.BaseModel `bun:"table:ictproject_ontwikkelpartij_data,alias:ictproject_ontwikkelpartij_data"`
	IctProject_ID int        `json:"ictproject_id" bun:"ictproject_id,pk"`
	Rel_ID        int        `json:"rel_id" bun:"rel_id,pk"`
	Versie        int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Partijnaam    string     `json:"partijnaam"`
	Rol           *string    `json:"rol,omitempty"`
	InternExtern  *string    `json:"intern_extern,omitempty"`
	Opvoer        *time.Time `json:"opvoer,omitempty"`
	Afvoer        *time.Time `json:"afvoer,omitempty"`
}
