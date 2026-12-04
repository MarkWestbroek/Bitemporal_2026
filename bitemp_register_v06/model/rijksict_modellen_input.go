package model

// _Input structs: platte API-input die hub + data combineert.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

type IctProject_Projectgegevens_Input struct {
	ICTPROJECT_ID   int                `json:"ictproject_id"`
	Rel_ID          int                `json:"rel_id"`
	Naam            string             `json:"naam"`
	Ministerie      string             `json:"ministerie"`
	Organisatie     *string            `json:"organisatie,omitempty"`
	Onderwerp       *string            `json:"onderwerp,omitempty"`
	SoortActiviteit IctSoortActiviteit `json:"soort_activiteit" schema:"enum=IctSoortActiviteit"`
	Startdatum      *string            `json:"startdatum,omitempty"`
	Startjaar       *int               `json:"startjaar,omitempty"`
	Doelstelling    *string            `json:"doelstelling,omitempty"`
	AcictAdvies     *bool              `json:"acict_advies,omitempty"`
}

type IctProject_Projectaanpak_Input struct {
	ICTPROJECT_ID  int               `json:"ictproject_id"`
	Rel_ID         int               `json:"rel_id"`
	Maatwerk       IctJaNee          `json:"maatwerk" schema:"enum=IctJaNee"`
	Ontwikkelwijze IctOntwikkelwijze `json:"ontwikkelwijze" schema:"enum=IctOntwikkelwijze"`
	Realisatie     IctRealisatie     `json:"realisatie" schema:"enum=IctRealisatie"`
	OpenSource     *IctJaNee         `json:"open_source,omitempty" schema:"enum=IctJaNee"`
}

type IctProject_Projectstatus_Input struct {
	ICTPROJECT_ID int              `json:"ictproject_id"`
	Rel_ID        int              `json:"rel_id"`
	Status        IctProjectstatus `json:"status" schema:"enum=IctProjectstatus"`
	Peildatum     *string          `json:"peildatum,omitempty"`
}

type IctProject_Projectkosten_Input struct {
	ICTPROJECT_ID         int      `json:"ictproject_id"`
	Rel_ID                int      `json:"rel_id"`
	GeschatteKosten       *float64 `json:"geschatte_kosten,omitempty"`
	WerkelijkeKosten      *float64 `json:"werkelijke_kosten,omitempty"`
	EersteSchatting       *float64 `json:"eerste_schatting,omitempty"`
	KostenontwikkelingPct *float64 `json:"kostenontwikkeling_pct,omitempty"`
	GeschatteEinddatum    *string  `json:"geschatte_einddatum,omitempty"`
	DoorlooptijdMaanden   *int     `json:"doorlooptijd_maanden,omitempty"`
	UitloopMaanden        *int     `json:"uitloop_maanden,omitempty"`
	AandeelExternPct      *float64 `json:"aandeel_extern_pct,omitempty"`
	AantalRapportages     *int     `json:"aantal_rapportages,omitempty"`
}

type IctProject_Rapportage_Input struct {
	ICTPROJECT_ID      int      `json:"ictproject_id"`
	Rel_ID             int      `json:"rel_id"`
	Rapportagedatum    string   `json:"rapportagedatum"`
	SoortActie         *string  `json:"soort_actie,omitempty"`
	GeschatteKosten    *float64 `json:"geschatte_kosten,omitempty"`
	WerkelijkeKosten   *float64 `json:"werkelijke_kosten,omitempty"`
	GeschatteEinddatum *string  `json:"geschatte_einddatum,omitempty"`
	RedenHerijking     *string  `json:"reden_herijking,omitempty"`
}

type IctProject_Ontwikkelpartij_Input struct {
	ICTPROJECT_ID int     `json:"ictproject_id"`
	Rel_ID        int     `json:"rel_id"`
	Partijnaam    string  `json:"partijnaam"`
	Rol           *string `json:"rol,omitempty"`
	InternExtern  *string `json:"intern_extern,omitempty"`
}
