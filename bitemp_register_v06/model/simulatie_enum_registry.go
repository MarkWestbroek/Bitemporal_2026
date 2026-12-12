package model

// Enum-registraties.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

func initSimulatieEnumRegistry() {
	EnumWaarden["SimulatieRunSoort"] = []string{"bpmn-dmn", "schakeling", "keten"}
	EnumDomeinen["SimulatieRunSoort"] = "simulatie"
	EnumConstNamen["SimulatieRunSoort"] = map[string]string{"bpmn-dmn": "SimulatieRunSoortBpmnDmn", "schakeling": "SimulatieRunSoortSchakeling", "keten": "SimulatieRunSoortKeten"}
	EnumWaarden["SimulatieRunEinde"] = []string{"zakelijke-uitkomst", "uitzondering", "vastgelopen", "afgebroken"}
	EnumDomeinen["SimulatieRunEinde"] = "simulatie"
	EnumConstNamen["SimulatieRunEinde"] = map[string]string{"zakelijke-uitkomst": "SimulatieRunEindeZakelijkeUitkomst", "uitzondering": "SimulatieRunEindeUitzondering", "vastgelopen": "SimulatieRunEindeVastgelopen", "afgebroken": "SimulatieRunEindeAfgebroken"}
	EnumWaarden["SimulatieInvoerSoort"] = []string{"sinus", "blok", "ruis-wit", "ruis-roze", "constante-spanning", "audiobestand", "midibestand"}
	EnumDomeinen["SimulatieInvoerSoort"] = "simulatie"
	EnumConstNamen["SimulatieInvoerSoort"] = map[string]string{"sinus": "SimulatieInvoerSoortSinus", "blok": "SimulatieInvoerSoortBlok", "ruis-wit": "SimulatieInvoerSoortRuisWit", "ruis-roze": "SimulatieInvoerSoortRuisRoze", "constante-spanning": "SimulatieInvoerSoortConstanteSpanning", "audiobestand": "SimulatieInvoerSoortAudiobestand", "midibestand": "SimulatieInvoerSoortMidibestand"}
	EnumWaarden["SimulatieBestandSoort"] = []string{"invoer", "netlijst", "golfvorm", "audio", "log", "afbeelding", "overig"}
	EnumDomeinen["SimulatieBestandSoort"] = "simulatie"
	EnumConstNamen["SimulatieBestandSoort"] = map[string]string{"invoer": "SimulatieBestandSoortInvoer", "netlijst": "SimulatieBestandSoortNetlijst", "golfvorm": "SimulatieBestandSoortGolfvorm", "audio": "SimulatieBestandSoortAudio", "log": "SimulatieBestandSoortLog", "afbeelding": "SimulatieBestandSoortAfbeelding", "overig": "SimulatieBestandSoortOverig"}
	EnumWaarden["SimulatieModeldeelRol"] = []string{"scenario", "cm", "proces", "beslissingen", "edienst", "schakeling", "onderdeeldefinitie", "firmware", "invoer"}
	EnumDomeinen["SimulatieModeldeelRol"] = "simulatie"
	EnumConstNamen["SimulatieModeldeelRol"] = map[string]string{"scenario": "SimulatieModeldeelRolScenario", "cm": "SimulatieModeldeelRolCm", "proces": "SimulatieModeldeelRolProces", "beslissingen": "SimulatieModeldeelRolBeslissingen", "edienst": "SimulatieModeldeelRolEdienst", "schakeling": "SimulatieModeldeelRolSchakeling", "onderdeeldefinitie": "SimulatieModeldeelRolOnderdeeldefinitie", "firmware": "SimulatieModeldeelRolFirmware", "invoer": "SimulatieModeldeelRolInvoer"}

	// Enum editor-layout (positie + lock)
	EnumEditorLayouts["SimulatieRunSoort"] = &EditorLayout{Positie: &V3Positie{X: -420, Y: 250}}
	EnumEditorLayouts["SimulatieRunEinde"] = &EditorLayout{Positie: &V3Positie{X: -420, Y: 430}}
	EnumEditorLayouts["SimulatieInvoerSoort"] = &EditorLayout{Positie: &V3Positie{X: -420, Y: 640}}
	EnumEditorLayouts["SimulatieBestandSoort"] = &EditorLayout{Positie: &V3Positie{X: -420, Y: 900}}
	EnumEditorLayouts["SimulatieModeldeelRol"] = &EditorLayout{Positie: &V3Positie{X: 1300, Y: 420}}
}
