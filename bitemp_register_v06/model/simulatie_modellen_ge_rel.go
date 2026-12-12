package model

// Hub + _Data + _Aanvang/_Einde structs voor gegevenselementen en relaties.
// // Gegenereerd door cmd/codegen — niet handmatig bewerken.

import (
	"time"

	"github.com/uptrace/bun"
)

type SimulatieRunSoort string

const (
	SimulatieRunSoortBpmnDmn    SimulatieRunSoort = "bpmn-dmn"
	SimulatieRunSoortSchakeling SimulatieRunSoort = "schakeling"
	SimulatieRunSoortKeten      SimulatieRunSoort = "keten"
)

type SimulatieRunEinde string

const (
	SimulatieRunEindeZakelijkeUitkomst SimulatieRunEinde = "zakelijke-uitkomst"
	SimulatieRunEindeUitzondering      SimulatieRunEinde = "uitzondering"
	SimulatieRunEindeVastgelopen       SimulatieRunEinde = "vastgelopen"
	SimulatieRunEindeAfgebroken        SimulatieRunEinde = "afgebroken"
)

type SimulatieInvoerSoort string

const (
	SimulatieInvoerSoortSinus             SimulatieInvoerSoort = "sinus"
	SimulatieInvoerSoortBlok              SimulatieInvoerSoort = "blok"
	SimulatieInvoerSoortRuisWit           SimulatieInvoerSoort = "ruis-wit"
	SimulatieInvoerSoortRuisRoze          SimulatieInvoerSoort = "ruis-roze"
	SimulatieInvoerSoortConstanteSpanning SimulatieInvoerSoort = "constante-spanning"
	SimulatieInvoerSoortAudiobestand      SimulatieInvoerSoort = "audiobestand"
	SimulatieInvoerSoortMidibestand       SimulatieInvoerSoort = "midibestand"
)

type SimulatieBestandSoort string

const (
	SimulatieBestandSoortInvoer     SimulatieBestandSoort = "invoer"
	SimulatieBestandSoortNetlijst   SimulatieBestandSoort = "netlijst"
	SimulatieBestandSoortGolfvorm   SimulatieBestandSoort = "golfvorm"
	SimulatieBestandSoortAudio      SimulatieBestandSoort = "audio"
	SimulatieBestandSoortLog        SimulatieBestandSoort = "log"
	SimulatieBestandSoortAfbeelding SimulatieBestandSoort = "afbeelding"
	SimulatieBestandSoortOverig     SimulatieBestandSoort = "overig"
)

type SimulatieModeldeelRol string

const (
	SimulatieModeldeelRolScenario           SimulatieModeldeelRol = "scenario"
	SimulatieModeldeelRolCm                 SimulatieModeldeelRol = "cm"
	SimulatieModeldeelRolProces             SimulatieModeldeelRol = "proces"
	SimulatieModeldeelRolBeslissingen       SimulatieModeldeelRol = "beslissingen"
	SimulatieModeldeelRolEdienst            SimulatieModeldeelRol = "edienst"
	SimulatieModeldeelRolSchakeling         SimulatieModeldeelRol = "schakeling"
	SimulatieModeldeelRolOnderdeeldefinitie SimulatieModeldeelRol = "onderdeeldefinitie"
	SimulatieModeldeelRolFirmware           SimulatieModeldeelRol = "firmware"
	SimulatieModeldeelRolInvoer             SimulatieModeldeelRol = "invoer"
)

// SimulatieRun_SimulatieRunKenmerk — Wat er gedraaid is: welk scenario, in welk project, met welke motor. Ligt vast bij het bewaren.
type SimulatieRun_SimulatieRunKenmerk struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunkenmerk,alias:simulatierun_simulatierunkenmerk"`
	SimulatieRun_ID    int                                     `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                     `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                           `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                              `json:"opvoer,omitempty"`
	Afvoer             *time.Time                              `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunKenmerk_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunKenmerk_Data — geversioned inhoud van SimulatieRun_SimulatieRunKenmerk.
type SimulatieRun_SimulatieRunKenmerk_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunkenmerk_data,alias:simulatierun_simulatierunkenmerk_data"`
	SimulatieRun_ID int               `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int               `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64             `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Soort           SimulatieRunSoort `json:"soort" schema:"enum=SimulatieRunSoort" schema_desc:"Welke motor of motoren: BPMN met DMN, een schakeling (SPICE), of een keten over profielen heen."`
	Project         KorteTekst        `json:"project" schema:"datatype:KorteTekst" schema_desc:"Id van het Studio-project waarin het scenario staat. Hierop volgen de rechten: wie het project mag lezen ziet de run, wie mag schrijven mag runs bewaren."`
	Projectversie   *string           `json:"projectversie,omitempty" schema:"datatype:Versie" schema_desc:"De vastgelegde versie van het project, als de run daarop draaide. Leeg bij een run op de werkstand; het subject ligt dan vast in de modeldelen."`
	Scenario        KorteTekst        `json:"scenario" schema:"datatype:KorteTekst" schema_desc:"Uuid van het scenario-element in dat project."`
	Scenarionaam    KorteTekst        `json:"scenarionaam" schema:"datatype:KorteTekst" schema_desc:"Naam van het scenario, om te lezen zonder het project te openen."`
	Motor           KorteTekst        `json:"motor" schema:"datatype:KorteTekst" schema_desc:"Naam en versie van wat rekende, bv. simulatie-kern 0.1 of ngspice 45."`
	Opvoer          *time.Time        `json:"opvoer,omitempty"`
	Afvoer          *time.Time        `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunVerloop — Hoe de run liep en eindigde.
type SimulatieRun_SimulatieRunVerloop struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunverloop,alias:simulatierun_simulatierunverloop"`
	SimulatieRun_ID    int                                     `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                     `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                           `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                              `json:"opvoer,omitempty"`
	Afvoer             *time.Time                              `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunVerloop_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunVerloop_Data — geversioned inhoud van SimulatieRun_SimulatieRunVerloop.
type SimulatieRun_SimulatieRunVerloop_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunverloop_data,alias:simulatierun_simulatierunverloop_data"`
	SimulatieRun_ID int               `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int               `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64             `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Duur            float64           `json:"duur" schema_desc:"Rekentijd in seconden."`
	Simulatietijd   *float64          `json:"simulatietijd,omitempty" schema_desc:"Opgetelde relatieve tijd van het scenario, in seconden."`
	Einde           SimulatieRunEinde `json:"einde" schema:"enum=SimulatieRunEinde" schema_desc:"Zakelijke uitkomst, uitzondering of vastgelopen (BPMN-ontwerp §2.2), of afgebroken door de gebruiker."`
	Eindtoestand    *string           `json:"eindtoestand,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON: de stand aan het einde (simulatie.stand()); voor SPICE de meetwaarden."`
	Opvoer          *time.Time        `json:"opvoer,omitempty"`
	Afvoer          *time.Time        `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunVastgezet — Een vastgezette run blijft bewaard: de opruimtaak slaat hem over. Los van de rest, omdat het later verandert.
type SimulatieRun_SimulatieRunVastgezet struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunvastgezet,alias:simulatierun_simulatierunvastgezet"`
	SimulatieRun_ID    int                                       `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                       `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                             `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                                `json:"opvoer,omitempty"`
	Afvoer             *time.Time                                `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunVastgezet_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunVastgezet_Data — geversioned inhoud van SimulatieRun_SimulatieRunVastgezet.
type SimulatieRun_SimulatieRunVastgezet_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunvastgezet_data,alias:simulatierun_simulatierunvastgezet_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Vastgezet       bool       `json:"vastgezet" schema:"datatype:JaNee"`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunVerwachting — Per verwachting uit het scenario: wat verwacht werd en of het gehaald is.
type SimulatieRun_SimulatieRunVerwachting struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunverwachting,alias:simulatierun_simulatierunverwachting"`
	SimulatieRun_ID    int                                         `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                         `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                               `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                                  `json:"opvoer,omitempty"`
	Afvoer             *time.Time                                  `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunVerwachting_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunVerwachting_Data — geversioned inhoud van SimulatieRun_SimulatieRunVerwachting.
type SimulatieRun_SimulatieRunVerwachting_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunverwachting_data,alias:simulatierun_simulatierunverwachting_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Tekst           LangeTekst `json:"tekst" schema:"datatype:LangeTekst" schema_desc:"De verwachting zoals ze in het scenario staat."`
	Gehaald         bool       `json:"gehaald" schema:"datatype:JaNee"`
	Gemeten         *string    `json:"gemeten,omitempty" schema:"datatype:KorteTekst" schema_desc:"De gemeten waarde, bv. 1,02 kHz."`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunInvoer — De invoer die de run in ging: een preconditie uit het scenario (op de ingang staat ruis, dit audiobestand speelt af).
type SimulatieRun_SimulatieRunInvoer struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatieruninvoer,alias:simulatierun_simulatieruninvoer"`
	SimulatieRun_ID    int                                    `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                    `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                          `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                             `json:"opvoer,omitempty"`
	Afvoer             *time.Time                             `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunInvoer_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunInvoer_Data — geversioned inhoud van SimulatieRun_SimulatieRunInvoer.
type SimulatieRun_SimulatieRunInvoer_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatieruninvoer_data,alias:simulatierun_simulatieruninvoer_data"`
	SimulatieRun_ID int                  `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int                  `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64                `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Plek            KorteTekst           `json:"plek" schema:"datatype:KorteTekst" schema_desc:"Het element waarop de invoer aangrijpt: net, poort, bericht of levenslijn (id in het model)."`
	Soort           SimulatieInvoerSoort `json:"soort" schema:"enum=SimulatieInvoerSoort"`
	Gegevens        *string              `json:"gegevens,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON met de gegevens per soort: frequentie, niveau, zaadje van de ruis, aantal keer of herhalen."`
	Bestandshash    *string              `json:"bestandshash,omitempty" schema:"datatype:KorteTekst" schema_desc:"sha256 van het invoerbestand, bij audiobestand of midibestand. Het bestand zelf staat bij de run als bestand van soort invoer."`
	Opvoer          *time.Time           `json:"opvoer,omitempty"`
	Afvoer          *time.Time           `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunStap — Een regel uit het log van de run. Alleen voor een kort log; een lang log gaat als bestand van soort log.
type SimulatieRun_SimulatieRunStap struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunstap,alias:simulatierun_simulatierunstap"`
	SimulatieRun_ID    int                                  `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                  `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                        `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                           `json:"opvoer,omitempty"`
	Afvoer             *time.Time                           `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunStap_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunStap_Data — geversioned inhoud van SimulatieRun_SimulatieRunStap.
type SimulatieRun_SimulatieRunStap_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunstap_data,alias:simulatierun_simulatierunstap_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Volgnummer      int        `json:"volgnummer" schema:"datatype:Geheel"`
	Tijd            float64    `json:"tijd" schema_desc:"Seconden vanaf de start van het scenario (relatief)."`
	Plek            *string    `json:"plek,omitempty" schema:"datatype:KorteTekst" schema_desc:"Id van het element in het model: BPMN-taak, onderdeel, bericht in het sequentiediagram."`
	Mutaties        *string    `json:"mutaties,omitempty" schema:"datatype:LangeTekst" schema_desc:"JSON: de mutaties van deze stap (BPMN-ontwerp §3.1)."`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRun_SimulatieRunBestand — Wat een run oplevert of in ging en niet in een tabel past: netlijst, golfvorm, audio, log, afbeelding, invoerbestand.
type SimulatieRun_SimulatieRunBestand struct {
	bun.BaseModel      `bun:"table:simulatierun_simulatierunbestand,alias:simulatierun_simulatierunbestand"`
	SimulatieRun_ID    int                                     `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                                     `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                           `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Opvoer             *time.Time                              `json:"opvoer,omitempty"`
	Afvoer             *time.Time                              `json:"afvoer,omitempty"`
	Data               []SimulatieRun_SimulatieRunBestand_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRun_SimulatieRunBestand_Data — geversioned inhoud van SimulatieRun_SimulatieRunBestand.
type SimulatieRun_SimulatieRunBestand_Data struct {
	bun.BaseModel   `bun:"table:simulatierun_simulatierunbestand_data,alias:simulatierun_simulatierunbestand_data"`
	SimulatieRun_ID int                   `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int                   `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64                 `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Soort           SimulatieBestandSoort `json:"soort" schema:"enum=SimulatieBestandSoort"`
	Naam            KorteTekst            `json:"naam" schema:"datatype:KorteTekst" schema_desc:"Bestandsnaam."`
	Hash            KorteTekst            `json:"hash" schema:"datatype:KorteTekst" schema_desc:"sha256 van de inhoud."`
	Grootte         int                   `json:"grootte" schema:"datatype:Geheel" schema_desc:"Grootte in bytes."`
	Inhoud          Bestand               `json:"inhoud" schema:"datatype:Bestand" schema_desc:"Het bestand in de filestore (klein inline, groot in de bucket)."`
	Opvoer          *time.Time            `json:"opvoer,omitempty"`
	Afvoer          *time.Time            `json:"afvoer,omitempty"`
}

// SimulatieRunDeelVan — De overkoepelende run waar deze run een deelrun van is. Een deel dat over moet voer je af en draai je opnieuw als nieuwe deelrun onder dezelfde ouder.
type SimulatieRunDeelVan struct {
	bun.BaseModel       `bun:"table:simulatierundeelvan,alias:simulatierundeelvan"`
	SimulatieRun_ID     int                        `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID              int                        `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun  *SimulatieRun              `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	DoelSimulatierun_ID int                        `json:"doel_simulatierun_id"`
	Opvoer              *time.Time                 `json:"opvoer,omitempty"`
	Afvoer              *time.Time                 `json:"afvoer,omitempty"`
	Data                []SimulatieRunDeelVan_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRunDeelVan_Data — geversioned inhoud van SimulatieRunDeelVan.
type SimulatieRunDeelVan_Data struct {
	bun.BaseModel   `bun:"table:simulatierundeelvan_data,alias:simulatierundeelvan_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRunUitgevoerdDoor — Wie de run deed. Informatie; geeft geen rechten (die volgen het project).
type SimulatieRunUitgevoerdDoor struct {
	bun.BaseModel      `bun:"table:simulatierunuitgevoerddoor,alias:simulatierunuitgevoerddoor"`
	SimulatieRun_ID    int                               `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID             int                               `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun *SimulatieRun                     `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Gebruiker_ID       int                               `json:"gebruiker_id"`
	Opvoer             *time.Time                        `json:"opvoer,omitempty"`
	Afvoer             *time.Time                        `json:"afvoer,omitempty"`
	Data               []SimulatieRunUitgevoerdDoor_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRunUitgevoerdDoor_Data — geversioned inhoud van SimulatieRunUitgevoerdDoor.
type SimulatieRunUitgevoerdDoor_Data struct {
	bun.BaseModel   `bun:"table:simulatierunuitgevoerddoor_data,alias:simulatierunuitgevoerddoor_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Gebruikersnaam  KorteTekst `json:"gebruikersnaam" schema:"datatype:KorteTekst" schema_desc:"Gebruikersnaam van wie de run deed, zodat een lezer van de run de naam ziet zonder de Gebruiker in het beheerdomein te hoeven lezen."`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieRunDraaideOp — Het subject van de run: de standen van model, schema, bibliotheek, firmware en invoer waarop gerekend is. Twee runs vergelijken is hun modeldelen vergelijken.
type SimulatieRunDraaideOp struct {
	bun.BaseModel         `bun:"table:simulatierundraaideop,alias:simulatierundraaideop"`
	SimulatieRun_ID       int                          `json:"simulatierun_id" bun:"simulatierun_id,pk" schema_desc:"ID van de SimulatieRun-entiteit"`
	Rel_ID                int                          `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieRun    *SimulatieRun                `json:"-" bun:"rel:belongs-to,join:simulatierun_id=id,on_delete:cascade"`
	Simulatiemodeldeel_ID int                          `json:"simulatiemodeldeel_id"`
	Opvoer                *time.Time                   `json:"opvoer,omitempty"`
	Afvoer                *time.Time                   `json:"afvoer,omitempty"`
	Data                  []SimulatieRunDraaideOp_Data `bun:"rel:has-many,join:simulatierun_id=simulatierun_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieRunDraaideOp_Data — geversioned inhoud van SimulatieRunDraaideOp.
type SimulatieRunDraaideOp_Data struct {
	bun.BaseModel   `bun:"table:simulatierundraaideop_data,alias:simulatierundraaideop_data"`
	SimulatieRun_ID int        `json:"simulatierun_id" bun:"simulatierun_id,pk"`
	Rel_ID          int        `json:"rel_id" bun:"rel_id,pk"`
	Versie          int64      `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Opvoer          *time.Time `json:"opvoer,omitempty"`
	Afvoer          *time.Time `json:"afvoer,omitempty"`
}

// SimulatieModeldeel_SimulatieModeldeelStand — Wat het is en welke stand.
type SimulatieModeldeel_SimulatieModeldeelStand struct {
	bun.BaseModel            `bun:"table:simulatiemodeldeel_simulatiemodeldeelstand,alias:simulatiemodeldeel_simulatiemodeldeelstand"`
	SimulatieModeldeel_ID    int                                               `json:"simulatiemodeldeel_id" bun:"simulatiemodeldeel_id,pk" schema_desc:"ID van de SimulatieModeldeel-entiteit"`
	Rel_ID                   int                                               `json:"rel_id" bun:"rel_id,pk,autoincrement"`
	ParentSimulatieModeldeel *SimulatieModeldeel                               `json:"-" bun:"rel:belongs-to,join:simulatiemodeldeel_id=id,on_delete:cascade"`
	Opvoer                   *time.Time                                        `json:"opvoer,omitempty"`
	Afvoer                   *time.Time                                        `json:"afvoer,omitempty"`
	Data                     []SimulatieModeldeel_SimulatieModeldeelStand_Data `bun:"rel:has-many,join:simulatiemodeldeel_id=simulatiemodeldeel_id,join:rel_id=rel_id" json:"data,omitempty"`
}

// SimulatieModeldeel_SimulatieModeldeelStand_Data — geversioned inhoud van SimulatieModeldeel_SimulatieModeldeelStand.
type SimulatieModeldeel_SimulatieModeldeelStand_Data struct {
	bun.BaseModel         `bun:"table:simulatiemodeldeel_simulatiemodeldeelstand_data,alias:simulatiemodeldeel_simulatiemodeldeelstand_data"`
	SimulatieModeldeel_ID int                   `json:"simulatiemodeldeel_id" bun:"simulatiemodeldeel_id,pk"`
	Rel_ID                int                   `json:"rel_id" bun:"rel_id,pk"`
	Versie                int64                 `json:"versie,omitempty" bun:"versie,pk,autoincrement"`
	Rol                   SimulatieModeldeelRol `json:"rol" schema:"enum=SimulatieModeldeelRol"`
	Naam                  KorteTekst            `json:"naam" schema:"datatype:KorteTekst"`
	Hash                  KorteTekst            `json:"hash" schema:"datatype:KorteTekst,uniek=entiteit" schema_desc:"sha256 over de inhoud (een model: over de JCS-vorm; een bestand: over het bestand zelf). Een ander bestand onder hetzelfde versienummer geeft een andere hash en dus een ander modeldeel."`
	Onderwerp             KorteTekst            `json:"onderwerp" schema:"datatype:KorteTekst" schema_desc:"De stabiele sleutel van het ding waarvan dit een stand is: de uuid van het diagram of element in het project; voor een extern component de repo met het pad; voor een invoerbestand de naam. Alle standen van hetzelfde ding hebben hetzelfde onderwerp; daarop vergelijk je twee runs."`
	Herkomst              *string               `json:"herkomst,omitempty" schema:"datatype:KorteTekst" schema_desc:"Leesbare toelichting bij het onderwerp: de projectnaam, voor code de commit waaruit het gebouwd is."`
	Versienummer          *string               `json:"versienummer,omitempty" schema:"datatype:KorteTekst" schema_desc:"Voor een model: de projectversie, leeg bij de werkstand. Voor een extern component verplicht: het versienummer, of de commit als het component geen eigen nummer heeft. Daarom vrije tekst en niet het gegevenstype Versie."`
	Inhoud                *string               `json:"inhoud,omitempty" schema:"datatype:Bestand" schema_desc:"Momentopname van deze stand (het model als JSON, het WASM-bestand, het invoerbestand), zodat de run te herleiden en opnieuw te draaien is."`
	Opvoer                *time.Time            `json:"opvoer,omitempty"`
	Afvoer                *time.Time            `json:"afvoer,omitempty"`
}
