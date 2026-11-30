package model

// _Input structs: platte API-input die hub + data combineert.
// Gegenereerd door cmd/codegen — niet handmatig bewerken.

type ApiStandaard_Naam_Input struct {
	APISTANDAARD_ID int    `json:"apistandaard_id"`
	Rel_ID          int    `json:"rel_id"`
	Naam            string `json:"naam"`
}

type Domein_DomeinGegevens_Input struct {
	DOMEIN_ID    int    `json:"domein_id"`
	Rel_ID       int    `json:"rel_id"`
	Naam         string `json:"naam"`
	Omschrijving string `json:"omschrijving"`
}

type Gemeente_GemeenteGegevens_Input struct {
	GEMEENTE_ID int    `json:"gemeente_id"`
	Rel_ID      int    `json:"rel_id"`
	Naam        string `json:"naam"`
	Code        string `json:"code"`
}

type Initiatief_Planning_Input struct {
	INITIATIEF_ID       int     `json:"initiatief_id"`
	Rel_ID              int     `json:"rel_id"`
	Planningsinfo       string  `json:"planningsinfo"`
	Startdatum          Date    `json:"startdatum"`
	ReadyForUse         *Date   `json:"ready_for_use,omitempty"`
	WaarTegenaanGelopen string  `json:"waar_tegenaan_gelopen"`
	Fase                Fase    `json:"fase"`
	Obstakels           *string `json:"obstakels,omitempty"`
	VerwachtReadyDatum  *Date   `json:"verwacht_ready_datum,omitempty"`
	// Aanvang en Einde zijn onderliggende GE's die via de normalizer worden uitgesplitst.
}

type Initiatief_Product_Input struct {
	INITIATIEF_ID        int         `json:"initiatief_id"`
	Rel_ID               int         `json:"rel_id"`
	Naam                 string      `json:"naam"`
	Omschrijving         *string     `json:"omschrijving,omitempty"`
	Type                 Producttype `json:"type"`
	CGLaag               CGLaag      `json:"CG_laag" schema:"enum=CGLaag,datatype:EnumLijst"`
	Pitch                *string     `json:"pitch,omitempty"`
	VervangtOuderProduct *bool       `json:"vervangt_ouder_product,omitempty"`
	Website              *string     `json:"website,omitempty"`
	GitRepo              *string     `json:"git_repo,omitempty"`
	// Aanvang en Einde zijn onderliggende GE's die via de normalizer worden uitgesplitst.
}

type Initiatief_Bijdrage_Input struct {
	INITIATIEF_ID int          `json:"initiatief_id"`
	Rel_ID        int          `json:"rel_id"`
	TypeBijdrage  Bijdragetype `json:"type_bijdrage"`
	Schaal        Schaal       `json:"schaal"`
	Toelichting   string       `json:"toelichting"`
	Score         *int         `json:"score,omitempty"`
	// Aanvang en Einde zijn onderliggende GE's die via de normalizer worden uitgesplitst.
}

type Initiatief_AnderDomein_Input struct {
	INITIATIEF_ID int     `json:"initiatief_id"`
	Rel_ID        int     `json:"rel_id"`
	Domein        *string `json:"domein,omitempty"`
}

type Initiatief_AndersDanGemeente_Input struct {
	INITIATIEF_ID     int     `json:"initiatief_id"`
	Rel_ID            int     `json:"rel_id"`
	AndersDanGemeente *string `json:"andersDanGemeente,omitempty"`
}

type Initiatief_AndereAPIStandaard_Input struct {
	INITIATIEF_ID int     `json:"initiatief_id"`
	Rel_ID        int     `json:"rel_id"`
	ApiStandaard  *string `json:"api_standaard,omitempty"`
}

type Initiatief_Initiatiefinfo_Input struct {
	INITIATIEF_ID    int    `json:"initiatief_id"`
	Rel_ID           int    `json:"rel_id"`
	Informatie       string `json:"informatie"`
	PbiID            int    `json:"PbiID"`
	Aanmeldingsdatum *Date  `json:"aanmeldingsdatum,omitempty"`
}

type Initiatief_BetrokkenOrganisatie_Input struct {
	INITIATIEF_ID int             `json:"initiatief_id"`
	Rel_ID        int             `json:"rel_id"`
	Type          Organisatietype `json:"type"`
}

type Initiatief_Beoordeling_Input struct {
	INITIATIEF_ID            int             `json:"initiatief_id"`
	Rel_ID                   int             `json:"rel_id"`
	FaseCgPortfolio          CGPortfolioFase `json:"fase_cg_portfolio"`
	DatumZilver              *Date           `json:"datum_zilver,omitempty"`
	DatumGoud                *Date           `json:"datum_goud,omitempty"`
	CheckZilver              *bool           `json:"check_zilver,omitempty"`
	RedenatieZilver          *string         `json:"redenatie_zilver,omitempty"`
	RedenatieGoud            *string         `json:"redenatie_goud,omitempty"`
	GoudNietGehaald          *bool           `json:"goud_niet_gehaald,omitempty"`
	RedenatieGoudNietGehaald *string         `json:"redenatie_goud_niet_gehaald,omitempty"`
	// Aanvang en Einde zijn onderliggende GE's die via de normalizer worden uitgesplitst.
}

type Initiatief_Etalage_Input struct {
	INITIATIEF_ID int     `json:"initiatief_id"`
	Rel_ID        int     `json:"rel_id"`
	Level1        *string `json:"level1,omitempty"`
	Level2        *string `json:"level2,omitempty"`
}

type Initiatief_Aanmeldstatus_Input struct {
	INITIATIEF_ID int           `json:"initiatief_id"`
	Rel_ID        int           `json:"rel_id"`
	Status        Aanmeldstatus `json:"status"`
	Toelichting   *string       `json:"toelichting,omitempty"`
}

type InitiatiefGemeente_Input struct {
	INITIATIEF_ID int         `json:"initiatief_id"`
	Rel_ID        int         `json:"rel_id"`
	GEMEENTE_ID   int         `json:"gemeente_id"`
	Rol           Gemeenterol `json:"rol"`
}

type InitiatiefDomein_Input struct {
	INITIATIEF_ID int `json:"initiatief_id"`
	Rel_ID        int `json:"rel_id"`
	DOMEIN_ID     int `json:"domein_id"`
}

type InitiatiefAPIStandaard_Input struct {
	INITIATIEF_ID   int `json:"initiatief_id"`
	Rel_ID          int `json:"rel_id"`
	APISTANDAARD_ID int `json:"apistandaard_id"`
}

type InitiatiefOrganisatie_Input struct {
	INITIATIEF_ID  int             `json:"initiatief_id"`
	Rel_ID         int             `json:"rel_id"`
	ORGANISATIE_ID int             `json:"organisatie_id"`
	Rol            *Organisatierol `json:"rol,omitempty"`
}

type Organisatie_Organisatiecontactgegevens_Input struct {
	ORGANISATIE_ID int     `json:"organisatie_id"`
	Rel_ID         int     `json:"rel_id"`
	Url            *string `json:"url,omitempty"`
	Email          *string `json:"email,omitempty"`
	Telefoonnummer *string `json:"telefoonnummer,omitempty"`
}

type Organisatie_Organisatienaam_Input struct {
	ORGANISATIE_ID int    `json:"organisatie_id"`
	Rel_ID         int    `json:"rel_id"`
	Naam           string `json:"naam"`
}

type Contactpersoon_Input struct {
	ORGANISATIE_ID int    `json:"organisatie_id"`
	Rel_ID         int    `json:"rel_id"`
	PERSOON_ID     int    `json:"persoon_id"`
	Rol            string `json:"rol"`
}

type Persoon_Persoonscontactgegevens_Input struct {
	PERSOON_ID     int     `json:"persoon_id"`
	Rel_ID         int     `json:"rel_id"`
	Email          *string `json:"email,omitempty"`
	Telefoonnummer *string `json:"telefoonnummer,omitempty"`
}

type Persoon_Persoonnaam_Input struct {
	PERSOON_ID int    `json:"persoon_id"`
	Rel_ID     int    `json:"rel_id"`
	Naam       string `json:"naam"`
}

type Mijlpaal_Mijlpaalinhoud_Input struct {
	MIJLPAAL_ID int    `json:"mijlpaal_id"`
	Rel_ID      int    `json:"rel_id"`
	Titel       string `json:"titel" schema:"datatype:KorteTekst"`
	Tekst       string `json:"tekst" schema:"datatype:LangeTekst"`
}

type Mijlpaal_Mijlpaalmoment_Input struct {
	MIJLPAAL_ID   int            `json:"mijlpaal_id"`
	Rel_ID        int            `json:"rel_id"`
	Mijlpaaldatum string         `json:"mijlpaaldatum" schema:"datatype:DatumIncompleet"`
	Label         *string        `json:"label,omitempty" schema:"datatype:KorteTekst"`
	Raillabel     *string        `json:"raillabel,omitempty" schema:"datatype:KorteTekst"`
	Status        Mijlpaalstatus `json:"status" schema:"enum=Mijlpaalstatus"`
}

type Mijlpaal_Mijlpaalplaats_Input struct {
	MIJLPAAL_ID int    `json:"mijlpaal_id"`
	Rel_ID      int    `json:"rel_id"`
	Tijdlijn    string `json:"tijdlijn" schema:"datatype:KorteTekst"`
	Volgorde    *int   `json:"volgorde,omitempty"`
	Openbaar    bool   `json:"openbaar"`
}
