package handlers

// Uitgebrachte versies van een modelproject (plan "Gebruikte projecten" §16, fase 4; besluiten
// Mark 11-12). Een modelproject (een bibliotheek, gegevenstypen) brengt versies uit zodat een
// werkproject dat het gebruikt op één versie kan blijven ("ongestoord doorontwikkelen, en als
// gebruiker ongestoord nog niet mee kunnen gaan").
//
//   - Elke bibliotheek heeft een eigen **versielijn** (StudioUitgaveLijn): een vast id, bij de
//     eerste uitgave het id van het project. Het hoofdproject brengt de hoofdlijn uit; een
//     onderhoudslijn (een patch op een oudere X.Y) mag uit een ander project van wie het
//     hoofdproject mag beheren. De versiegraaf (studio_versiegraaf.go) geldt per lijn.
//   - Uitbrengen mag wie het project mag **beheren** (eigenaar of beheerder), ook op een spiegel.
//   - De Studio stuurt de **index** mee (docs/api/studio-uitgave-index.schema.json, "formaat": 1);
//     de server controleert de vorm en dat elk element-id in het werkbestand staat, en bewaart hem
//     ongewijzigd. De **elementen** haalt de server zelf uit het werkbestand, één rij per element,
//     zodat een afnemer ze op id kan halen zonder het hele werkbestand uit te pakken.
//   - **Leesrecht**: wie het hoofdproject van de lijn mag lezen. Is dat verwijderd, dan de toegang
//     die bij de laatste uitgave is vastgelegd (eigenaar en toegangsrijen). Geen leesrecht → 404
//     met reden "geen_lijn", zodat een privéproject niet uitlekt.
//   - **Spiegel** (CENTRAAL_URL gezet): een lijn die hier niet bestaat, haalt de spiegel bij de
//     centrale met zijn leestoken, en bewaart een opgehaalde versie (onveranderlijk). Wat de
//     centrale aan het leestoken van deze instantie gaf, geeft de spiegel aan al zijn ingelogde
//     gebruikers: per instantie, niet per gebruiker.
//
// Routes (main.go):
//
//	POST /api/studio/projecten/:id/uitbrengen  (studio_centraal.go) {versie, inhoud, totVolgnummer,
//	     notitie?, ouders?, index}; een project zonder soort in de kop is een modelproject.
//	     → 201 {soort: "model", lijn, versie, …}. 400 vorm of index; 403 reden "recht"; 409 met
//	     reden achterstand | versie_niet_hoger | ander_project | branch | spiegel_lijn.
//	GET  /api/studio/centraal/model/:lijn                   {lijn, naam, versies: [...]}
//	GET  /api/studio/centraal/model/:lijn/:versie           de volledige uitgave (inhoud + index;
//	     voor een spiegel en voor de server zelf, bv. een latere rebuild met gegevenstypen)
//	GET  /api/studio/centraal/model/:lijn/:versie/index     de index; ETag, immutable
//	POST /api/studio/centraal/model/:lijn/:versie/elementen {ids: ["<profielId>::<id>", …]}
//	     → {elementen: {"<profielId>::<id>": element}}; hooguit 500 ids; onbekende ontbreken
//	PUT  /api/studio/centraal/model/:lijn/hoofdproject      {projectId} (beheerder): een ander
//	     hoofdproject aanwijzen, bv. als het eerste is verwijderd
//
// 404 heeft altijd een `reden` (geen_lijn, geen_versie), zodat de Studio hem kan onderscheiden van
// een API die de route nog niet kent.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

// modelSoort: de soort van een uitgave van een modelproject (studio/projectGebruik.js: SOORT_MODEL).
const modelSoort = "model"

// MaxElementIdsPerVerzoek: hooguit zoveel ids in één POST …/elementen (afspraak met OMNIUM-UI).
const MaxElementIdsPerVerzoek = 500

// UitgaveIndexFormaat: de formaatversie van de index die deze server kent.
const UitgaveIndexFormaat = 1

// profielInIndexPatroon: een profiel-id in de index (schema: ^[\w-]+$); bevat geen dubbele punt.
var profielInIndexPatroon = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

// ── De index controleren (zuiver) ──

// werkbestandElementen: per profiel de elementen van het werkbestand (id → JSON).
type werkbestandElementen map[string]map[string]json.RawMessage

// leesWerkbestandElementen haalt uit het werkbestand per profiel de map elements. Zuiver.
func leesWerkbestandElementen(inhoud json.RawMessage) (werkbestandElementen, error) {
	var doc struct {
		Profielen map[string]struct {
			Elements map[string]json.RawMessage `json:"elements"`
		} `json:"profielen"`
	}
	if err := json.Unmarshal(inhoud, &doc); err != nil {
		return nil, err
	}
	uit := werkbestandElementen{}
	for p, prof := range doc.Profielen {
		uit[p] = prof.Elements
	}
	return uit, nil
}

// tekstVeld: is veld k aanwezig als string? Met leeg=false moet hij ook niet leeg zijn.
func tekstVeld(m map[string]json.RawMessage, k string, leegMag bool) (string, bool) {
	raw, ok := m[k]
	if !ok {
		return "", false
	}
	var s string
	if json.Unmarshal(raw, &s) != nil {
		return "", false
	}
	if !leegMag && s == "" {
		return "", false
	}
	return s, true
}

// tekstOfNull: is veld k aanwezig als string of null?
func tekstOfNull(m map[string]json.RawMessage, k string) bool {
	raw, ok := m[k]
	if !ok {
		return false
	}
	if strings.TrimSpace(string(raw)) == "null" {
		return true
	}
	var s string
	return json.Unmarshal(raw, &s) == nil
}

// valideerUitgaveIndex toetst de index tegen docs/api/studio-uitgave-index.schema.json (de
// verplichte velden en hun typen) en tegen het werkbestand: elk element staat in
// inhoud.profielen[profielId].elements. Geeft de lijn, of een melding. Zuiver.
func valideerUitgaveIndex(raw json.RawMessage, versie string, wb werkbestandElementen) (string, string) {
	var idx map[string]json.RawMessage
	if err := json.Unmarshal(raw, &idx); err != nil || idx == nil {
		return "", "De index is geen JSON-object."
	}
	var formaat float64
	if f, ok := idx["formaat"]; !ok || json.Unmarshal(f, &formaat) != nil || formaat != UitgaveIndexFormaat {
		return "", fmt.Sprintf("De index heeft niet het formaat %d (veld 'formaat').", UitgaveIndexFormaat)
	}
	lijn, ok := tekstVeld(idx, "lijn", false)
	if !ok || !studioProjectIDPatroon.MatchString(lijn) {
		return "", "De index heeft geen geldige lijn (veld 'lijn': het id van het project bij de eerste uitgave)."
	}
	if v, ok := tekstVeld(idx, "versie", false); !ok || v != versie {
		return "", fmt.Sprintf("De versie in de index (%q) is niet de versie die je uitbrengt (%q).", v, versie)
	}
	if _, ok := tekstVeld(idx, "naam", true); !ok {
		return "", "De index heeft geen naam (veld 'naam')."
	}
	var mappen map[string]map[string]json.RawMessage
	if m, ok := idx["mappen"]; !ok || json.Unmarshal(m, &mappen) != nil || mappen == nil {
		return "", "De index heeft geen mappen (veld 'mappen': een object, mag leeg zijn)."
	}
	for sleutel, m := range mappen {
		if _, ok := tekstVeld(m, "id", true); !ok {
			return "", fmt.Sprintf("Map %q in de index heeft geen id.", sleutel)
		}
		if _, ok := tekstVeld(m, "naam", true); !ok {
			return "", fmt.Sprintf("Map %q in de index heeft geen naam.", sleutel)
		}
	}
	var elementen []map[string]json.RawMessage
	if e, ok := idx["elementen"]; !ok || json.Unmarshal(e, &elementen) != nil || elementen == nil {
		return "", "De index heeft geen elementen (veld 'elementen': een lijst, mag leeg zijn)."
	}
	for i, el := range elementen {
		p, ok := tekstVeld(el, "profielId", false)
		if !ok || !profielInIndexPatroon.MatchString(p) {
			return "", fmt.Sprintf("Element %d in de index heeft geen geldig profielId.", i)
		}
		id, ok := tekstVeld(el, "id", false)
		if !ok {
			return "", fmt.Sprintf("Element %d in de index heeft geen id.", i)
		}
		if _, ok := tekstVeld(el, "naam", true); !ok {
			return "", fmt.Sprintf("Element %s::%s in de index heeft geen naam.", p, id)
		}
		if _, ok := tekstVeld(el, "elementType", false); !ok {
			return "", fmt.Sprintf("Element %s::%s in de index heeft geen elementType.", p, id)
		}
		if !tekstOfNull(el, "mapId") {
			return "", fmt.Sprintf("Element %s::%s in de index heeft geen mapId (een id of null).", p, id)
		}
		_, bron := el["source"]
		_, doel := el["target"]
		if bron != doel {
			return "", fmt.Sprintf("Relatie %s::%s in de index heeft source en target allebei nodig.", p, id)
		}
		if _, ok := wb[p][id]; !ok {
			return "", fmt.Sprintf("Element %s::%s staat in de index maar niet in het werkbestand.", p, id)
		}
	}
	var diagrammen []map[string]json.RawMessage
	if d, ok := idx["diagrammen"]; !ok || json.Unmarshal(d, &diagrammen) != nil || diagrammen == nil {
		return "", "De index heeft geen diagrammen (veld 'diagrammen': een lijst, mag leeg zijn)."
	}
	for i, d := range diagrammen {
		p, ok := tekstVeld(d, "profielId", false)
		if !ok || !profielInIndexPatroon.MatchString(p) {
			return "", fmt.Sprintf("Diagram %d in de index heeft geen geldig profielId.", i)
		}
		if _, ok := tekstVeld(d, "id", false); !ok {
			return "", fmt.Sprintf("Diagram %d in de index heeft geen id.", i)
		}
		if _, ok := tekstVeld(d, "naam", true); !ok || !tekstOfNull(d, "mapId") {
			return "", fmt.Sprintf("Diagram %d in de index mist naam of mapId.", i)
		}
	}
	return lijn, ""
}

// elementRijen: één rij per element van het werkbestand. Zuiver.
func elementRijen(lijn, versie string, wb werkbestandElementen) []model.StudioUitgaveElement {
	var rijen []model.StudioUitgaveElement
	for p, els := range wb {
		for id, el := range els {
			rijen = append(rijen, model.StudioUitgaveElement{Lijn: lijn, Versie: versie, ProfielID: p, ElementID: id, Inhoud: el})
		}
	}
	return rijen
}

// splitsElementSleutel: "<profielId>::<id>" → profiel, id. Een profiel-id bevat geen dubbele
// punt; een element-id mag zelf "::" bevatten, dus splitsen op de eerste. Zuiver.
func splitsElementSleutel(s string) (string, string, bool) {
	i := strings.Index(s, "::")
	if i <= 0 || i+2 >= len(s) {
		return "", "", false
	}
	return s[:i], s[i+2:], true
}

// ── Toegang ──

type toegangsRij struct {
	Subject string `json:"subject"`
	Recht   string `json:"recht"`
}

// toegangVanProject: de eigenaar en de toegangsrijen van een project, om bij een uitgave vast te leggen.
func toegangVanProject(ctx context.Context, db bun.IDB, projectID string) (string, json.RawMessage, error) {
	var eigenaar string
	if err := db.NewSelect().Model((*model.StudioProject)(nil)).ColumnExpr("COALESCE(eigenaar, '')").
		Where("id = ?", projectID).Scan(ctx, &eigenaar); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", nil, err
	}
	var rijen []model.StudioProjectToegang
	if err := db.NewSelect().Model(&rijen).Where("project_id = ?", projectID).Order("subject").Scan(ctx); err != nil {
		return "", nil, err
	}
	lijst := make([]toegangsRij, 0, len(rijen))
	for _, r := range rijen {
		lijst = append(lijst, toegangsRij{Subject: r.Subject, Recht: r.Recht})
	}
	b, _ := json.Marshal(lijst)
	return eigenaar, b, nil
}

// rechtUitVastgelegd: het recht van een gebruiker volgens een vastgelegde toegang (eigenaar +
// rijen), met dezelfde beslisregel als een levend project. Zuiver.
func rechtUitVastgelegd(rol, gebruiker, eigenaar string, toegang json.RawMessage) ProjectRecht {
	var rijen []toegangsRij
	_ = json.Unmarshal(toegang, &rijen)
	acl := map[string]ProjectRecht{}
	for _, r := range rijen {
		if r.Subject != gebruiker && r.Subject != iedereenSubjectVoor(gebruiker) {
			continue
		}
		if recht, ok := ParseProjectRecht(r.Recht); ok && recht > acl[r.Subject] {
			acl[r.Subject] = recht
		}
	}
	return besluitProjectRecht(true, rol, gebruiker, eigenaar, acl)
}

// rechtOpLijn: het recht van de aanroeper op een lijn die hier is uitgebracht. Het hoofdproject
// telt; is het weg, dan de toegang die bij de laatste uitgave is vastgelegd.
func rechtOpLijn(c *gin.Context, ctx context.Context, lijn *model.StudioUitgaveLijn) (ProjectRecht, error) {
	if !middleware.IsAuthEnabled() {
		return RechtBeheren, nil
	}
	var eigenaar []string
	if err := DB.NewSelect().Model((*model.StudioProject)(nil)).ColumnExpr("COALESCE(eigenaar, '')").
		Where("id = ?", lijn.HoofdProject).Scan(ctx, &eigenaar); err != nil {
		return RechtGeen, err
	}
	if len(eigenaar) == 1 {
		return projectRechtVan(c, lijn.HoofdProject, eigenaar[0])
	}
	claims := middleware.GetClaims(c)
	if claims == nil {
		return RechtGeen, nil
	}
	laatste := new(model.StudioProjectUitgave)
	err := DB.NewSelect().Model(laatste).Column("eigenaar", "toegang").
		Where("soort = ? AND lijn = ?", modelSoort, lijn.Lijn).Order("uitgebracht DESC").Limit(1).Scan(ctx)
	if errors.Is(err, sql.ErrNoRows) {
		if middleware.IsBeheerder(claims.Rol) {
			return RechtBeheren, nil
		}
		return RechtGeen, nil
	}
	if err != nil {
		return RechtGeen, err
	}
	return rechtUitVastgelegd(claims.Rol, claims.Gebruikersnaam, laatste.Eigenaar, laatste.Toegang), nil
}

// ── Uitbrengen ──

// brengModelUitInTx is het modeldeel van POST …/uitbrengen; het project p is vergrendeld, branch
// en achterstand zijn gecontroleerd, het recht beheren ook. Schrijft het antwoord.
func brengModelUitInTx(c *gin.Context, tx bun.Tx, p *model.StudioProject, in uitbrengenInvoer, inhoud json.RawMessage) {
	ctx := c.Request.Context()
	wb, err := leesWerkbestandElementen(inhoud)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Werkbestand lezen mislukt: " + err.Error()})
		return
	}
	lijnID, msg := valideerUitgaveIndex(in.Index, in.Versie, wb)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"reden": "index", "error": msg})
		return
	}

	lijn := new(model.StudioUitgaveLijn)
	err = tx.NewSelect().Model(lijn).Where("lijn = ?", lijnID).For("UPDATE").Scan(ctx)
	nieuweLijn := errors.Is(err, sql.ErrNoRows)
	if err != nil && !nieuweLijn {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Versielijn lezen mislukt: " + err.Error()})
		return
	}
	if nieuweLijn {
		if lijnID != p.ID {
			c.JSON(http.StatusBadRequest, gin.H{"reden": "index", "error": fmt.Sprintf("Lijn %q bestaat hier niet. Bij de eerste uitgave is de lijn het id van het project (%s).", lijnID, p.ID)})
			return
		}
		lijn = &model.StudioUitgaveLijn{Lijn: lijnID, HoofdProject: p.ID, Naam: p.Naam, Aangemaakt: time.Now()}
	} else if lijn.Bron != "" {
		c.JSON(http.StatusConflict, gin.H{"reden": "spiegel_lijn", "centrale": lijn.Bron,
			"error": "Deze versielijn komt van de centrale; daar brengt de eigenaar een nieuwe versie uit."})
		return
	}

	var eerder []model.StudioProjectUitgave
	if err := tx.NewSelect().Model(&eerder).Column("versie").Where("soort = ? AND lijn = ?", modelSoort, lijnID).Scan(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Uitgebrachte versies lezen mislukt: " + err.Error()})
		return
	}
	versies := make([]string, 0, len(eerder))
	bestaat := map[string]bool{}
	for _, u := range eerder {
		versies = append(versies, u.Versie)
		bestaat[u.Versie] = true
	}
	soortLijn, standaardOuder, reden, melding := beoordeelNieuweVersie(in.Versie, versies)
	if reden != "" {
		c.JSON(http.StatusConflict, gin.H{"reden": reden, "hoogste": hoogsteVersie(versies), "error": melding})
		return
	}
	if lijn.HoofdProject != p.ID {
		// Alleen een onderhoudslijn mag uit een ander project, en alleen van wie ook het
		// hoofdproject mag beheren: anders kan iedereen met een eigen project een versie op
		// andermans bibliotheek zetten.
		if soortLijn == LijnHoofd {
			c.JSON(http.StatusConflict, gin.H{"reden": "ander_project", "projectId": lijn.HoofdProject,
				"error": "De hoofdlijn van deze bibliotheek wordt uitgebracht vanuit haar hoofdproject. Vanuit dit project kan alleen een patch op een oudere lijn (onderhoud)."})
			return
		}
		recht, err := rechtOpLijn(c, ctx, lijn)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Toegang lezen mislukt: " + err.Error()})
			return
		}
		if recht < RechtBeheren {
			c.JSON(http.StatusForbidden, gin.H{"reden": "recht", "error": "Een onderhoudsversie uitbrengen vraagt ook het recht beheren op het hoofdproject van de bibliotheek."})
			return
		}
	}
	oudersJSON, msg := bepaalOuders(in, standaardOuder, bestaat)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	eigenaar, toegang, err := toegangVanProject(ctx, tx, lijn.HoofdProject)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Toegang lezen mislukt: " + err.Error()})
		return
	}

	if nieuweLijn {
		if _, err := tx.NewInsert().Model(lijn).Exec(ctx); err != nil {
			if strings.Contains(err.Error(), "duplicate key") {
				c.JSON(http.StatusConflict, gin.H{"reden": "versie_niet_hoger", "error": "Er werd tegelijk een eerste versie van deze lijn uitgebracht; haal de versies opnieuw op."})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Versielijn aanmaken mislukt: " + err.Error()})
			return
		}
	}
	u := &model.StudioProjectUitgave{
		Soort: modelSoort, Lijn: lijnID, Versie: in.Versie, ProjectID: p.ID, ProjectNaam: p.Naam, Ouders: oudersJSON,
		TotVolgnummer: in.TotVolgnummer, Notitie: strings.TrimSpace(in.Notitie), Inhoud: inhoud,
		Grootte: int64(len(inhoud)), Uitgebracht: time.Now(), UitgebrachtDoor: studioActor(c),
		Eigenaar: eigenaar, Toegang: toegang,
	}
	if _, err := tx.NewInsert().Model(u).Exec(ctx); err != nil {
		if strings.Contains(err.Error(), "duplicate key") {
			c.JSON(http.StatusConflict, gin.H{"reden": "versie_niet_hoger", "error": "Deze versie is al uitgebracht."})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Uitbrengen mislukt: " + err.Error()})
		return
	}
	if err := bewaarIndexEnElementen(ctx, tx, lijnID, in.Versie, in.Index, wb); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Index en elementen bewaren mislukt: " + err.Error()})
		return
	}
	if err := zetVersieInProjectkop(ctx, tx, p.ID, in.Versie); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Projectkop bijwerken mislukt: " + err.Error()})
		return
	}
	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Commit mislukt: " + err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"soort": modelSoort, "lijn": lijnID, "versie": u.Versie, "projectId": u.ProjectID,
		"projectNaam": u.ProjectNaam, "ouders": u.Ouders, "notitie": u.Notitie, "uitgebracht": u.Uitgebracht,
		"uitgebrachtDoor": u.UitgebrachtDoor, "lijnSoort": soortLijn})
}

// bewaarIndexEnElementen schrijft de index en de element-rijen van een uitgave (ook op een
// spiegel, na het ophalen bij de centrale). In blokken: een bibliotheek kan duizenden elementen hebben.
func bewaarIndexEnElementen(ctx context.Context, db bun.IDB, lijn, versie string, index json.RawMessage, wb werkbestandElementen) error {
	ix := &model.StudioUitgaveIndex{Lijn: lijn, Versie: versie, Index: index, Grootte: int64(len(index))}
	if _, err := db.NewInsert().Model(ix).On("CONFLICT (lijn, versie) DO NOTHING").Exec(ctx); err != nil {
		return err
	}
	rijen := elementRijen(lijn, versie, wb)
	const blok = 1000
	for i := 0; i < len(rijen); i += blok {
		j := i + blok
		if j > len(rijen) {
			j = len(rijen)
		}
		deel := rijen[i:j]
		if _, err := db.NewInsert().Model(&deel).On("CONFLICT (lijn, versie, element_id, profiel_id) DO NOTHING").Exec(ctx); err != nil {
			return err
		}
	}
	return nil
}

// ── Lezen ──

// lijnVoorLezen zoekt een lijn die hier is uitgebracht of als spiegel al bekend is, en toetst
// het leesrecht. ok=false: het antwoord is al geschreven. lijn=nil met ok=true: de lijn is hier
// onbekend (een spiegel kan hem bij de centrale zoeken).
func lijnVoorLezen(c *gin.Context, lijnID string) (*model.StudioUitgaveLijn, bool) {
	ctx := c.Request.Context()
	if !studioProjectIDPatroon.MatchString(lijnID) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige lijn."})
		return nil, false
	}
	lijn := new(model.StudioUitgaveLijn)
	err := DB.NewSelect().Model(lijn).Where("lijn = ?", lijnID).Scan(ctx)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, true
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Versielijn lezen mislukt: " + err.Error()})
		return nil, false
	}
	if lijn.Bron != "" {
		// Een kopie van de centrale: die heeft het leestoken van deze instantie al getoetst.
		return lijn, true
	}
	recht, err := rechtOpLijn(c, ctx, lijn)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Toegang lezen mislukt: " + err.Error()})
		return nil, false
	}
	if recht < RechtLezen {
		geenLijn(c)
		return nil, false
	}
	return lijn, true
}

func geenLijn(c *gin.Context) {
	c.JSON(http.StatusNotFound, gin.H{"reden": "geen_lijn", "error": "Van dit project is (voor jou) geen versie uitgebracht."})
}

func geenVersie(c *gin.Context, versie string) {
	c.JSON(http.StatusNotFound, gin.H{"reden": "geen_versie", "error": fmt.Sprintf("Versie %s is niet uitgebracht.", versie)})
}

type modelVersieRij struct {
	Versie          string          `json:"versie"`
	Ouders          json.RawMessage `json:"ouders"`
	Notitie         string          `json:"notitie,omitempty"`
	Uitgebracht     time.Time       `json:"uitgebracht"`
	UitgebrachtDoor string          `json:"uitgebrachtDoor,omitempty"`
	ProjectID       string          `json:"projectId,omitempty"`
	Hier            bool            `json:"hier"`
}

type modelVersiesAntwoord struct {
	Lijn         string           `json:"lijn"`
	Naam         string           `json:"naam"`
	HoofdProject string           `json:"hoofdProjectId,omitempty"`
	Centrale     string           `json:"centrale,omitempty"`
	Fout         string           `json:"fout,omitempty"`
	Versies      []modelVersieRij `json:"versies"`
}

// MaakStudioModelVersiesHandler — GET /api/studio/centraal/model/:lijn
func MaakStudioModelVersiesHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		lijnID := c.Param("lijn")
		lijn, ok := lijnVoorLezen(c, lijnID)
		if !ok {
			return
		}
		antw := modelVersiesAntwoord{Lijn: lijnID, Versies: []modelVersieRij{}}
		gezien := map[string]bool{}
		if lijn != nil {
			antw.Naam, antw.HoofdProject = lijn.Naam, lijn.HoofdProject
			var hier []model.StudioProjectUitgave
			if err := DB.NewSelect().Model(&hier).ExcludeColumn("inhoud", "toegang").
				Where("soort = ? AND lijn = ?", modelSoort, lijnID).Scan(ctx); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Uitgebrachte versies lezen mislukt: " + err.Error()})
				return
			}
			for _, u := range hier {
				antw.Versies = append(antw.Versies, modelVersieRij{u.Versie, u.Ouders, u.Notitie, u.Uitgebracht, u.UitgebrachtDoor, u.ProjectID, true})
				gezien[u.Versie] = true
			}
		}
		// Een spiegel vult aan met wat de centrale van deze lijn kent (als het geen eigen lijn is).
		if centraleURL() != "" && (lijn == nil || lijn.Bron != "") {
			antw.Centrale = centraleURL()
			var daar modelVersiesAntwoord
			if err := haalBijCentrale(ctx, "/api/studio/centraal/model/"+lijnID, &daar); err != nil {
				if lijn == nil {
					if strings.Contains(err.Error(), "antwoordt 404") {
						geenLijn(c)
						return
					}
					c.JSON(http.StatusBadGateway, gin.H{"error": "De centrale is niet bereikbaar: " + err.Error()})
					return
				}
				antw.Fout = "De centrale is niet bereikbaar: " + err.Error()
			} else {
				if antw.Naam == "" {
					antw.Naam = daar.Naam
				}
				for _, v := range daar.Versies {
					if !gezien[v.Versie] {
						v.Hier = false
						v.ProjectID = ""
						antw.Versies = append(antw.Versies, v)
					}
				}
			}
		} else if lijn == nil {
			geenLijn(c)
			return
		}
		sorteerModelVersies(antw.Versies)
		etag := fmt.Sprintf(`"%s@%d"`, lijnID, len(antw.Versies))
		if n := len(antw.Versies); n > 0 {
			etag = fmt.Sprintf(`"%s@%s#%d"`, lijnID, antw.Versies[n-1].Versie, n)
		}
		c.Header("ETag", etag)
		c.Header("Cache-Control", "private, no-cache")
		if c.GetHeader("If-None-Match") == etag {
			c.Status(http.StatusNotModified)
			return
		}
		c.JSON(http.StatusOK, antw)
	}
}

// sorteerModelVersies: oudste eerst, op versienummer.
func sorteerModelVersies(v []modelVersieRij) {
	for i := 1; i < len(v); i++ {
		for j := i; j > 0 && vergelijkSemver(v[j-1].Versie, v[j].Versie) > 0; j-- {
			v[j-1], v[j] = v[j], v[j-1]
		}
	}
}

// volledigeModelUitgave is wat GET …/model/:lijn/:versie geeft: de uitgave met inhoud, de index
// en de naam van de lijn. Een spiegel bewaart hiermee een kopie.
type volledigeModelUitgave struct {
	model.StudioProjectUitgave
	LijnNaam string          `json:"lijnNaam"`
	Index    json.RawMessage `json:"index"`
}

// zorgVoorModelVersie: de lijn mag gelezen worden (lijnVoorLezen); staat de versie hier niet en
// is dit een spiegel, dan haalt hij haar bij de centrale en bewaart haar. ok=false: het
// antwoord is al geschreven.
func zorgVoorModelVersie(c *gin.Context, lijnID, versie string) bool {
	ctx := c.Request.Context()
	if _, ok := parseSemver(versie); !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige versie (X.Y.Z)."})
		return false
	}
	lijn, ok := lijnVoorLezen(c, lijnID)
	if !ok {
		return false
	}
	if lijn != nil {
		bestaat, err := DB.NewSelect().Model((*model.StudioUitgaveIndex)(nil)).Where("lijn = ? AND versie = ?", lijnID, versie).Exists(ctx)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Versie lezen mislukt: " + err.Error()})
			return false
		}
		if bestaat {
			return true
		}
		if lijn.Bron == "" {
			geenVersie(c, versie)
			return false
		}
	}
	if centraleURL() == "" {
		if lijn == nil {
			geenLijn(c)
		} else {
			geenVersie(c, versie)
		}
		return false
	}
	// Spiegel: de volledige uitgave bij de centrale halen, controleren en bewaren.
	var daar volledigeModelUitgave
	if err := haalBijCentrale(ctx, "/api/studio/centraal/model/"+lijnID+"/"+versie, &daar); err != nil {
		if strings.Contains(err.Error(), "antwoordt 404") {
			geenVersie(c, versie)
			return false
		}
		c.JSON(http.StatusBadGateway, gin.H{"error": "Ophalen bij de centrale mislukt: " + err.Error()})
		return false
	}
	if daar.Soort != modelSoort || daar.Lijn != lijnID || daar.Versie != versie {
		c.JSON(http.StatusBadGateway, gin.H{"error": "De centrale gaf een andere versie terug dan gevraagd."})
		return false
	}
	if msg := valideerStudioProjectInvoer("x", daar.Inhoud, false); msg != "" {
		c.JSON(http.StatusBadGateway, gin.H{"error": "De centrale gaf geen geldig werkbestand: " + msg})
		return false
	}
	wb, err := leesWerkbestandElementen(daar.Inhoud)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "De centrale gaf geen leesbaar werkbestand: " + err.Error()})
		return false
	}
	if _, msg := valideerUitgaveIndex(daar.Index, versie, wb); msg != "" {
		c.JSON(http.StatusBadGateway, gin.H{"error": "De centrale gaf een ongeldige index: " + msg})
		return false
	}
	tx, err := DB.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Transactie starten mislukt: " + err.Error()})
		return false
	}
	defer tx.Rollback() //nolint:errcheck
	naam := daar.LijnNaam
	if naam == "" {
		naam = daar.ProjectNaam
	}
	kopieLijn := &model.StudioUitgaveLijn{Lijn: lijnID, HoofdProject: daar.ProjectID, Naam: naam, Aangemaakt: time.Now(), Bron: centraleURL()}
	if _, err := tx.NewInsert().Model(kopieLijn).On("CONFLICT (lijn) DO NOTHING").Exec(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Versielijn bewaren mislukt: " + err.Error()})
		return false
	}
	u := daar.StudioProjectUitgave
	if len(u.Ouders) == 0 {
		u.Ouders = json.RawMessage("[]")
	}
	u.Bron, u.Grootte, u.Eigenaar, u.Toegang = centraleURL(), int64(len(u.Inhoud)), "", nil
	if _, err := tx.NewInsert().Model(&u).On("CONFLICT (soort, lijn, versie) DO NOTHING").Exec(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Bewaren van de opgehaalde versie mislukt: " + err.Error()})
		return false
	}
	if err := bewaarIndexEnElementen(ctx, tx, lijnID, versie, daar.Index, wb); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Index en elementen bewaren mislukt: " + err.Error()})
		return false
	}
	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Commit mislukt: " + err.Error()})
		return false
	}
	return true
}

// MaakStudioModelUitgaveHandler — GET /api/studio/centraal/model/:lijn/:versie (volledig)
func MaakStudioModelUitgaveHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		lijnID, versie := c.Param("lijn"), c.Param("versie")
		if !zorgVoorModelVersie(c, lijnID, versie) {
			return
		}
		ctx := c.Request.Context()
		var antw volledigeModelUitgave
		if err := DB.NewSelect().Model(&antw.StudioProjectUitgave).ExcludeColumn("toegang").
			Where("soort = ? AND lijn = ? AND versie = ?", modelSoort, lijnID, versie).Scan(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Versie lezen mislukt: " + err.Error()})
			return
		}
		ix := new(model.StudioUitgaveIndex)
		if err := DB.NewSelect().Model(ix).Where("lijn = ? AND versie = ?", lijnID, versie).Scan(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Index lezen mislukt: " + err.Error()})
			return
		}
		antw.Index = ix.Index
		_ = DB.NewSelect().Model((*model.StudioUitgaveLijn)(nil)).Column("naam").Where("lijn = ?", lijnID).Scan(ctx, &antw.LijnNaam)
		c.Header("Cache-Control", "private, max-age=31536000, immutable")
		c.JSON(http.StatusOK, antw)
	}
}

// MaakStudioModelIndexHandler — GET /api/studio/centraal/model/:lijn/:versie/index
func MaakStudioModelIndexHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		lijnID, versie := c.Param("lijn"), c.Param("versie")
		if !zorgVoorModelVersie(c, lijnID, versie) {
			return
		}
		// De uitgave is onveranderlijk: na de toegangscontrole mag de browser hem bewaren.
		etag := fmt.Sprintf(`"%s@%s"`, lijnID, versie)
		c.Header("ETag", etag)
		c.Header("Cache-Control", "private, max-age=31536000, immutable")
		if c.GetHeader("If-None-Match") == etag {
			c.Status(http.StatusNotModified)
			return
		}
		ix := new(model.StudioUitgaveIndex)
		if err := DB.NewSelect().Model(ix).Where("lijn = ? AND versie = ?", lijnID, versie).Scan(c.Request.Context()); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Index lezen mislukt: " + err.Error()})
			return
		}
		c.Data(http.StatusOK, "application/json; charset=utf-8", ix.Index)
	}
}

// MaakStudioModelElementenHandler — POST /api/studio/centraal/model/:lijn/:versie/elementen
func MaakStudioModelElementenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		lijnID, versie := c.Param("lijn"), c.Param("versie")
		var in struct {
			IDs []string `json:"ids"`
		}
		if err := c.ShouldBindJSON(&in); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON: " + err.Error()})
			return
		}
		if len(in.IDs) > MaxElementIdsPerVerzoek {
			c.JSON(http.StatusBadRequest, gin.H{"reden": "te_veel_ids", "max": MaxElementIdsPerVerzoek,
				"error": fmt.Sprintf("Hooguit %d ids per verzoek (nu %d).", MaxElementIdsPerVerzoek, len(in.IDs))})
			return
		}
		if !zorgVoorModelVersie(c, lijnID, versie) {
			return
		}
		gevraagd := map[string]bool{}
		elementIDs := []string{}
		for _, s := range in.IDs {
			p, id, ok := splitsElementSleutel(s)
			if !ok {
				continue
			}
			if !gevraagd[p+"::"+id] {
				gevraagd[p+"::"+id] = true
				elementIDs = append(elementIDs, id)
			}
		}
		uit := map[string]json.RawMessage{}
		if len(elementIDs) > 0 {
			var rijen []model.StudioUitgaveElement
			if err := DB.NewSelect().Model(&rijen).Where("lijn = ? AND versie = ? AND element_id IN (?)", lijnID, versie, bun.In(elementIDs)).
				Scan(c.Request.Context()); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Elementen lezen mislukt: " + err.Error()})
				return
			}
			for _, r := range rijen {
				if k := r.ProfielID + "::" + r.ElementID; gevraagd[k] {
					uit[k] = r.Inhoud
				}
			}
		}
		c.JSON(http.StatusOK, gin.H{"elementen": uit})
	}
}

// MaakStudioModelHoofdprojectHandler — PUT /api/studio/centraal/model/:lijn/hoofdproject (beheerder)
func MaakStudioModelHoofdprojectHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		lijnID := c.Param("lijn")
		var in struct {
			ProjectID string `json:"projectId"`
		}
		if err := c.ShouldBindJSON(&in); err != nil || !studioProjectIDPatroon.MatchString(in.ProjectID) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Geef een geldig projectId."})
			return
		}
		lijn := new(model.StudioUitgaveLijn)
		if err := DB.NewSelect().Model(lijn).Where("lijn = ? AND COALESCE(bron, '') = ''", lijnID).Scan(ctx); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				geenLijn(c)
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Versielijn lezen mislukt: " + err.Error()})
			return
		}
		bestaat, err := DB.NewSelect().Model((*model.StudioProject)(nil)).Where("id = ? AND COALESCE(ouder_project_id, '') = ''", in.ProjectID).Exists(ctx)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project lezen mislukt: " + err.Error()})
			return
		}
		if !bestaat {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Dat project bestaat niet hier, of het is een branch."})
			return
		}
		if _, err := DB.NewUpdate().Model((*model.StudioUitgaveLijn)(nil)).Set("hoofd_project_id = ?", in.ProjectID).
			Where("lijn = ?", lijnID).Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Hoofdproject zetten mislukt: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"lijn": lijnID, "hoofdProjectId": in.ProjectID, "vorige": lijn.HoofdProject})
	}
}
