package model

import (
	"encoding/json"
	"time"

	"github.com/uptrace/bun"
)

// StudioProjectUitgave is een **uitgebrachte versie** van een project: de profielen (soort
// "profielen", het profielen- en transformatieproject), de weergaven (soort "weergaven"), of een
// modelproject dat andere projecten gebruiken (soort "model": een bibliotheek, gegevenstypen).
// Plan "Sidecar-project" §8, stap 5; besluiten Mark 22-11: de centrale is app, andere instanties
// lezen met een leestoken, een release pint de versies exact vast. Soort "model": plan "Gebruikte
// projecten" §16, besluiten Mark 11-12.
//
// Onveranderlijk: eenmaal uitgebracht wordt een rij nooit gewijzigd of verwijderd (ook niet als
// het project verdwijnt), zodat een release of werkproject die hem vastpint hem altijd terugkrijgt.
//
// Lijn: bij profielen en weergaven leeg (één versielijn per soort); bij soort "model" de
// versielijn van één bibliotheek (een vast id, bij de eerste uitgave het id van het project; zie
// StudioUitgaveLijn). Een versienummer is uniek per (soort, lijn).
//
// Ouders (stap 10, besluit Mark 22-11: een graaf van versies, liefst lineair, met forks en
// terugmergen) worden vanaf de eerste versie bewaard: één bij een gewone opvolger, twee bij een
// merge, geen bij de eerste.
//
// Eigenaar en Toegang (alleen soort "model"): de eigenaar en de toegangsrijen van het project op
// het moment van uitbrengen. Een uitgave toetst tegen het bronproject; is dat verwijderd, dan
// tegen deze vastgelegde toegang (besluit Mark 11-12).
//
// Bron: leeg = hier uitgebracht; anders het adres van de centrale waarvan deze instantie (een
// spiegel) de versie heeft opgehaald (handlers/studio_centraal.go).
type StudioProjectUitgave struct {
	bun.BaseModel   `bun:"table:studio_project_uitgaven"`
	Soort           string          `json:"soort" bun:"soort,pk"` // profielen | weergaven | model
	Lijn            string          `json:"lijn,omitempty" bun:"lijn,pk,notnull,default:''"`
	Versie          string          `json:"versie" bun:"versie,pk"` // semver X.Y.Z, uniek per (soort, lijn)
	ProjectID       string          `json:"projectId" bun:"project_id,notnull"`
	ProjectNaam     string          `json:"projectNaam" bun:"project_naam"`
	Ouders          json.RawMessage `json:"ouders" bun:"ouders,type:jsonb,notnull"` // [{"versie":"0.1.0"}], oudste eerst
	TotVolgnummer   int64           `json:"totVolgnummer" bun:"tot_volgnummer,notnull,default:0"`
	Notitie         string          `json:"notitie,omitempty" bun:"notitie"`
	Inhoud          json.RawMessage `json:"inhoud,omitempty" bun:"inhoud,type:jsonb,notnull"` // het werkbestand (studio-project)
	Grootte         int64           `json:"grootte" bun:"grootte,notnull,default:0"`
	Uitgebracht     time.Time       `json:"uitgebracht" bun:"uitgebracht,notnull,default:current_timestamp"`
	UitgebrachtDoor string          `json:"uitgebrachtDoor" bun:"uitgebracht_door"`
	Bron            string          `json:"bron,omitempty" bun:"bron"`
	Eigenaar        string          `json:"-" bun:"eigenaar,notnull,default:''"`
	Toegang         json.RawMessage `json:"-" bun:"toegang,type:jsonb"` // [{"subject","recht"}]
}

// StudioUitgaveLijnDDL brengt een bestaande tabel studio_project_uitgaven (van vóór 11-12-2026,
// sleutel (soort, versie)) naar de vorm hierboven. Idempotent; dbsetup draait het bij de opstart.
// Bestaande rijen (profielen, weergaven) krijgen een lege lijn.
var StudioUitgaveLijnDDL = []string{
	`ALTER TABLE studio_project_uitgaven ADD COLUMN IF NOT EXISTS lijn TEXT NOT NULL DEFAULT ''`,
	`ALTER TABLE studio_project_uitgaven ADD COLUMN IF NOT EXISTS eigenaar TEXT NOT NULL DEFAULT ''`,
	`ALTER TABLE studio_project_uitgaven ADD COLUMN IF NOT EXISTS toegang JSONB`,
	`DO $$
	BEGIN
		IF NOT EXISTS (
			SELECT 1 FROM pg_index i
			JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
			WHERE i.indrelid = 'studio_project_uitgaven'::regclass AND i.indisprimary AND a.attname = 'lijn'
		) THEN
			ALTER TABLE studio_project_uitgaven DROP CONSTRAINT IF EXISTS studio_project_uitgaven_pkey;
			ALTER TABLE studio_project_uitgaven ADD PRIMARY KEY (soort, lijn, versie);
		END IF;
	END $$`,
}

// StudioUitgaveLijn is de versielijn van één modelproject (soort "model"). Het id is vast: bij de
// eerste uitgave het id van het project. Het hoofdproject brengt de hoofdlijn uit; de beheerder
// kan een ander hoofdproject aanwijzen als het eerste verdwijnt (plan Gebruikte projecten §16).
// Bron: leeg = hier uitgebracht; anders de centrale waarvan een spiegel de lijn kent.
type StudioUitgaveLijn struct {
	bun.BaseModel `bun:"table:studio_uitgave_lijnen"`
	Lijn          string    `json:"lijn" bun:"lijn,pk"`
	HoofdProject  string    `json:"hoofdProjectId" bun:"hoofd_project_id,notnull"`
	Naam          string    `json:"naam" bun:"naam"`
	Aangemaakt    time.Time `json:"aangemaakt" bun:"aangemaakt,notnull,default:current_timestamp"`
	Bron          string    `json:"bron,omitempty" bun:"bron"`
}

// StudioUitgaveIndex is de index van één uitgave van een modelproject, zoals de Studio hem
// meestuurt (docs/api/studio-uitgave-index.schema.json, "formaat": 1). Eén JSON per uitgave; de
// leesroute geeft hem ongewijzigd terug. Onveranderlijk.
type StudioUitgaveIndex struct {
	bun.BaseModel `bun:"table:studio_uitgave_index"`
	Lijn          string          `bun:"lijn,pk"`
	Versie        string          `bun:"versie,pk"`
	Index         json.RawMessage `bun:"index_json,type:jsonb,notnull"`
	Grootte       int64           `bun:"grootte,notnull,default:0"`
}

// StudioUitgaveElement is één element van een uitgave van een modelproject, voor het ophalen op
// id zonder het hele werkbestand uit te pakken. De inhoud komt uit het werkbestand
// (inhoud.profielen[profiel].elements[id]), niet uit de index. Onveranderlijk.
type StudioUitgaveElement struct {
	bun.BaseModel `bun:"table:studio_uitgave_elementen"`
	Lijn          string          `bun:"lijn,pk"`
	Versie        string          `bun:"versie,pk"`
	ElementID     string          `bun:"element_id,pk"`
	ProfielID     string          `bun:"profiel_id,pk"`
	Inhoud        json.RawMessage `bun:"inhoud,type:jsonb,notnull"`
}
