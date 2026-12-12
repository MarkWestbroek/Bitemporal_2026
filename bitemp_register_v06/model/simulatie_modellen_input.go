package model

// _Input structs: platte API-input die hub + data combineert.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

type SimulatieRun_SimulatieRunKenmerk_Input struct {
	SIMULATIERUN_ID int               `json:"simulatierun_id"`
	Rel_ID          int               `json:"rel_id"`
	Soort           SimulatieRunSoort `json:"soort" schema:"enum=SimulatieRunSoort" schema_desc:"Welke motor of motoren: BPMN met DMN, een schakeling (SPICE), of een keten over profielen heen."`
	Project         KorteTekst        `json:"project" schema:"datatype:KorteTekst" schema_desc:"Id van het Studio-project waarin het scenario staat. Hierop volgen de rechten: wie het project mag lezen ziet de run, wie mag schrijven mag runs bewaren."`
	Projectversie   *string           `json:"projectversie,omitempty" schema:"datatype:Versie" schema_desc:"De vastgelegde versie van het project, als de run daarop draaide. Leeg bij een run op de werkstand; het subject ligt dan vast in de modeldelen."`
	Scenario        KorteTekst        `json:"scenario" schema:"datatype:KorteTekst" schema_desc:"Uuid van het scenario-element in dat project."`
	Scenarionaam    KorteTekst        `json:"scenarionaam" schema:"datatype:KorteTekst" schema_desc:"Naam van het scenario, om te lezen zonder het project te openen."`
	Motor           KorteTekst        `json:"motor" schema:"datatype:KorteTekst" schema_desc:"Naam en versie van wat rekende, bv. simulatie-kern 0.1 of ngspice 45."`
}

type SimulatieRun_SimulatieRunVerloop_Input struct {
	SIMULATIERUN_ID int               `json:"simulatierun_id"`
	Rel_ID          int               `json:"rel_id"`
	Duur            float64           `json:"duur" schema_desc:"Rekentijd in seconden."`
	Simulatietijd   *float64          `json:"simulatietijd,omitempty" schema_desc:"Opgetelde relatieve tijd van het scenario, in seconden."`
	Einde           SimulatieRunEinde `json:"einde" schema:"enum=SimulatieRunEinde" schema_desc:"Zakelijke uitkomst, uitzondering of vastgelopen (BPMN-ontwerp §2.2), of afgebroken door de gebruiker."`
	Eindtoestand    *string           `json:"eindtoestand,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON: de stand aan het einde (simulatie.stand()); voor SPICE de meetwaarden."`
}

type SimulatieRun_SimulatieRunVastgezet_Input struct {
	SIMULATIERUN_ID int  `json:"simulatierun_id"`
	Rel_ID          int  `json:"rel_id"`
	Vastgezet       bool `json:"vastgezet" schema:"datatype:JaNee"`
}

type SimulatieRun_SimulatieRunVerwachting_Input struct {
	SIMULATIERUN_ID int        `json:"simulatierun_id"`
	Rel_ID          int        `json:"rel_id"`
	Tekst           LangeTekst `json:"tekst" schema:"datatype:LangeTekst" schema_desc:"De verwachting zoals ze in het scenario staat."`
	Gehaald         bool       `json:"gehaald" schema:"datatype:JaNee"`
	Gemeten         *string    `json:"gemeten,omitempty" schema:"datatype:KorteTekst" schema_desc:"De gemeten waarde, bv. 1,02 kHz."`
}

type SimulatieRun_SimulatieRunInvoer_Input struct {
	SIMULATIERUN_ID int                  `json:"simulatierun_id"`
	Rel_ID          int                  `json:"rel_id"`
	Plek            KorteTekst           `json:"plek" schema:"datatype:KorteTekst" schema_desc:"Het element waarop de invoer aangrijpt: net, poort, bericht of levenslijn (id in het model)."`
	Soort           SimulatieInvoerSoort `json:"soort" schema:"enum=SimulatieInvoerSoort"`
	Gegevens        *string              `json:"gegevens,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON met de gegevens per soort: frequentie, niveau, zaadje van de ruis, aantal keer of herhalen."`
	Bestandshash    *string              `json:"bestandshash,omitempty" schema:"datatype:KorteTekst" schema_desc:"sha256 van het invoerbestand, bij audiobestand of midibestand. Het bestand zelf staat bij de run als bestand van soort invoer."`
}

type SimulatieRun_SimulatieRunStap_Input struct {
	SIMULATIERUN_ID int     `json:"simulatierun_id"`
	Rel_ID          int     `json:"rel_id"`
	Volgnummer      int     `json:"volgnummer" schema:"datatype:Geheel"`
	Tijd            float64 `json:"tijd" schema_desc:"Seconden vanaf de start van het scenario (relatief)."`
	Plek            *string `json:"plek,omitempty" schema:"datatype:KorteTekst" schema_desc:"Id van het element in het model: BPMN-taak, onderdeel, bericht in het sequentiediagram."`
	Mutaties        *string `json:"mutaties,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON: de mutaties van deze stap (BPMN-ontwerp §3.1)."`
}

type SimulatieRun_SimulatieRunBestand_Input struct {
	SIMULATIERUN_ID int                   `json:"simulatierun_id"`
	Rel_ID          int                   `json:"rel_id"`
	Soort           SimulatieBestandSoort `json:"soort" schema:"enum=SimulatieBestandSoort"`
	Naam            KorteTekst            `json:"naam" schema:"datatype:KorteTekst" schema_desc:"Bestandsnaam."`
	Hash            KorteTekst            `json:"hash" schema:"datatype:KorteTekst" schema_desc:"sha256 van de inhoud."`
	Grootte         int                   `json:"grootte" schema:"datatype:Geheel" schema_desc:"Grootte in bytes."`
	Inhoud          Bestand               `json:"inhoud" schema:"datatype:Bestand" schema_desc:"Het bestand in de filestore (klein inline, groot in de bucket)."`
}

type SimulatieRunDeelVan_Input struct {
	SIMULATIERUN_ID      int `json:"simulatierun_id"`
	Rel_ID               int `json:"rel_id"`
	DOEL_SIMULATIERUN_ID int `json:"doel_simulatierun_id"`
}

type SimulatieRunUitgevoerdDoor_Input struct {
	SIMULATIERUN_ID int        `json:"simulatierun_id"`
	Rel_ID          int        `json:"rel_id"`
	GEBRUIKER_ID    int        `json:"gebruiker_id"`
	Gebruikersnaam  KorteTekst `json:"gebruikersnaam" schema:"datatype:KorteTekst" schema_desc:"Gebruikersnaam van wie de run deed, zodat een lezer van de run de naam ziet zonder de Gebruiker in het beheerdomein te hoeven lezen."`
}

type SimulatieRunDraaideOp_Input struct {
	SIMULATIERUN_ID       int `json:"simulatierun_id"`
	Rel_ID                int `json:"rel_id"`
	SIMULATIEMODELDEEL_ID int `json:"simulatiemodeldeel_id"`
}

type SimulatieModeldeel_SimulatieModeldeelStand_Input struct {
	SIMULATIEMODELDEEL_ID int                   `json:"simulatiemodeldeel_id"`
	Rel_ID                int                   `json:"rel_id"`
	Rol                   SimulatieModeldeelRol `json:"rol" schema:"enum=SimulatieModeldeelRol"`
	Naam                  KorteTekst            `json:"naam" schema:"datatype:KorteTekst"`
	Hash                  KorteTekst            `json:"hash" schema:"datatype:KorteTekst,uniek=entiteit" schema_desc:"sha256 over de inhoud (een model: over de JCS-vorm; een bestand: over het bestand zelf). Een ander bestand onder hetzelfde versienummer geeft een andere hash en dus een ander modeldeel."`
	Onderwerp             KorteTekst            `json:"onderwerp" schema:"datatype:KorteTekst" schema_desc:"De stabiele sleutel van het ding waarvan dit een stand is: de uuid van het diagram of element in het project; voor een extern component de repo met het pad; voor een invoerbestand de naam. Alle standen van hetzelfde ding hebben hetzelfde onderwerp; daarop vergelijk je twee runs."`
	Herkomst              *string               `json:"herkomst,omitempty" schema:"datatype:KorteTekst" schema_desc:"Leesbare toelichting bij het onderwerp: de projectnaam, voor code de commit waaruit het gebouwd is."`
	Versienummer          *string               `json:"versienummer,omitempty" schema:"datatype:KorteTekst" schema_desc:"Voor een model: de projectversie, leeg bij de werkstand. Voor een extern component verplicht: het versienummer, of de commit als het component geen eigen nummer heeft. Daarom vrije tekst en niet het gegevenstype Versie."`
	Inhoud                *string               `json:"inhoud,omitempty" schema:"datatype:Bestand" schema_desc:"Momentopname van deze stand (het model als JSON, het WASM-bestand, het invoerbestand), zodat de run te herleiden en opnieuw te draaien is."`
}
