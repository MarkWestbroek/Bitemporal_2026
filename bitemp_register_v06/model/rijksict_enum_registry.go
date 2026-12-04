package model

// Enum-registraties.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

func initRijksictEnumRegistry() {
	EnumWaarden["IctProjectstatus"] = []string{"nog_niet_gestart", "in_uitvoering", "in_herorientatie", "afgerond", "geannuleerd"}
	EnumDomeinen["IctProjectstatus"] = "rijksict"
	EnumConstNamen["IctProjectstatus"] = map[string]string{"nog_niet_gestart": "IctProjectstatusNogNietGestart", "in_uitvoering": "IctProjectstatusInUitvoering", "in_herorientatie": "IctProjectstatusInHerorientatie", "afgerond": "IctProjectstatusAfgerond", "geannuleerd": "IctProjectstatusGeannuleerd"}
	EnumWaarden["IctSoortActiviteit"] = []string{"vernieuwing", "legacy", "onderhoud", "nieuwe_dienstverlening", "innovatie", "doorontwikkeling", "onbekend"}
	EnumDomeinen["IctSoortActiviteit"] = "rijksict"
	EnumConstNamen["IctSoortActiviteit"] = map[string]string{"vernieuwing": "IctSoortActiviteitVernieuwing", "legacy": "IctSoortActiviteitLegacy", "onderhoud": "IctSoortActiviteitOnderhoud", "nieuwe_dienstverlening": "IctSoortActiviteitNieuweDienstverlening", "innovatie": "IctSoortActiviteitInnovatie", "doorontwikkeling": "IctSoortActiviteitDoorontwikkeling", "onbekend": "IctSoortActiviteitOnbekend"}
	EnumWaarden["IctJaNee"] = []string{"ja", "nee", "onbekend"}
	EnumDomeinen["IctJaNee"] = "rijksict"
	EnumConstNamen["IctJaNee"] = map[string]string{"ja": "IctJaNeeJa", "nee": "IctJaNeeNee", "onbekend": "IctJaNeeOnbekend"}
	EnumWaarden["IctOntwikkelwijze"] = []string{"agile", "waterval", "devops", "standaardproduct", "gemengd", "onbekend"}
	EnumDomeinen["IctOntwikkelwijze"] = "rijksict"
	EnumConstNamen["IctOntwikkelwijze"] = map[string]string{"agile": "IctOntwikkelwijzeAgile", "waterval": "IctOntwikkelwijzeWaterval", "devops": "IctOntwikkelwijzeDevops", "standaardproduct": "IctOntwikkelwijzeStandaardproduct", "gemengd": "IctOntwikkelwijzeGemengd", "onbekend": "IctOntwikkelwijzeOnbekend"}
	EnumWaarden["IctRealisatie"] = []string{"overwegend_intern", "gemengd", "overwegend_extern", "onbekend"}
	EnumDomeinen["IctRealisatie"] = "rijksict"
	EnumConstNamen["IctRealisatie"] = map[string]string{"overwegend_intern": "IctRealisatieOverwegendIntern", "gemengd": "IctRealisatieGemengd", "overwegend_extern": "IctRealisatieOverwegendExtern", "onbekend": "IctRealisatieOnbekend"}

	// Enum editor-layout (positie + lock)
	EnumEditorLayouts["IctProjectstatus"] = &EditorLayout{Positie: &V3Positie{X: 900, Y: 0}}
	EnumEditorLayouts["IctSoortActiviteit"] = &EditorLayout{Positie: &V3Positie{X: 900, Y: 110}}
	EnumEditorLayouts["IctJaNee"] = &EditorLayout{Positie: &V3Positie{X: 900, Y: 220}}
	EnumEditorLayouts["IctOntwikkelwijze"] = &EditorLayout{Positie: &V3Positie{X: 900, Y: 330}}
	EnumEditorLayouts["IctRealisatie"] = &EditorLayout{Positie: &V3Positie{X: 900, Y: 440}}
}
