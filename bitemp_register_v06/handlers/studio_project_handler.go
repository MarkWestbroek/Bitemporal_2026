package handlers

// Studio-projecten op de server (plan docs/plans/2026-10-07 Projectsync, stap 1).
//
// Eén JSONB-blob per project in `studio_projecten`: de Studio stuurt zijn
// project-werkbestand (formaat "studio-project") als geheel, en haalt het als
// geheel terug. Samenwerken is hier "om de beurt": de versieteller voorkomt dat
// je ongemerkt andermans opslag overschrijft (409 bij een verouderde versie).
// Toegang per project: "alles dicht tenzij" (studio_project_toegang.go): je ziet alleen
// projecten waar je eigenaar van bent, een toegangsrij voor hebt, of alles als beheerder.
// Zonder AUTH_ENABLED is de eigenaar leeg en mag iedereen alles.
//
// Routes (main.go):
//   GET    /api/studio/projecten        lijst zonder inhoud
//   GET    /api/studio/projecten/:id    volledig record
//   POST   /api/studio/projecten        {id?, naam, inhoud}         → 201
//   PUT    /api/studio/projecten/:id    {naam?, inhoud, versie, tot_volgnummer?, clientId?}
//                                       → 200; 409 bij een verouderde versie (reden "versie_verouderd")
//                                       of als een andere client bezig is (reden "project_in_gebruik",
//                                       zie studio_project_in_gebruik.go)
//   DELETE /api/studio/projecten/:id    eigenaar of beheerder
//   POST   /api/studio/projecten/:id/afsplitsen  afgeleid project ("branch"), zie studio_project_afsplitsen.go

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

// studioProjectIDPatroon: UUID's en vergelijkbare door de client gekozen id's.
var studioProjectIDPatroon = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

const (
	studioProjectNaamMax   = 200
	studioProjectInhoudMax = 100 << 20 // 100 MB; de Zandbak MW als werkbestand is al 19,5 MB (EA-import, 10-10)
)

// StudioProjectMeta is de lijstweergave: alles behalve de inhoud.
type StudioProjectMeta struct {
	ID                string    `json:"id" bun:"id"`
	Naam              string    `json:"naam" bun:"naam"`
	Eigenaar          string    `json:"eigenaar" bun:"eigenaar"`
	Versie            int64     `json:"versie" bun:"versie"`
	Aangemaakt        time.Time `json:"aangemaakt" bun:"aangemaakt"`
	Bijgewerkt        time.Time `json:"bijgewerkt" bun:"bijgewerkt"`
	BijgewerktDoor    string    `json:"bijgewerkt_door" bun:"bijgewerkt_door"`
	Grootte           int64     `json:"grootte" bun:"grootte"`                       // bytes van de JSON-inhoud
	TotVolgnummer     int64     `json:"tot_volgnummer" bun:"tot_volgnummer"`         // snapshot geldt t/m dit volgnummer
	LaatsteVolgnummer int64     `json:"laatste_volgnummer" bun:"laatste_volgnummer"` // hoogste volgnummer in het operatielog
	Recht             string    `json:"recht,omitempty" bun:"-"`                     // jouw recht: lezen, schrijven of beheren
	// PUT: aantal stempels dat de server uit de snapshot weglegde (studio_stempel.go).
	StempelsWeggelaten int `json:"stempelsWeggelaten,omitempty" bun:"-"`
	// Herkomst van een afgeleid project (studio_project_afsplitsen.go); nil = gewoon project.
	Herkomst        *ProjectHerkomst `json:"herkomst,omitempty" bun:"-"`
	OuderProjectID  string           `json:"-" bun:"ouder_project_id"`
	BasisVolgnummer int64            `json:"-" bun:"basis_volgnummer"`
	MapID           string           `json:"-" bun:"map_id"`
	Gearchiveerd    bool             `json:"-" bun:"gearchiveerd"`
}

// ProjectHerkomst: waar een afgeleid project ("branch") vandaan komt. afgesplitstOp en
// afgesplitstDoor zijn het aanmaakmoment en de eigenaar van de branch (die veranderen niet).
type ProjectHerkomst struct {
	OuderProject    string    `json:"ouderProject"`
	BasisVolgnummer int64     `json:"basisVolgnummer"`
	MapID           string    `json:"mapId,omitempty"`
	AfgesplitstOp   time.Time `json:"afgesplitstOp"`
	AfgesplitstDoor string    `json:"afgesplitstDoor"`
	Gearchiveerd    bool      `json:"gearchiveerd"`
}

func projectHerkomst(ouder string, basis int64, mapID string, op time.Time, door string, gearchiveerd bool) *ProjectHerkomst {
	if ouder == "" {
		return nil
	}
	return &ProjectHerkomst{OuderProject: ouder, BasisVolgnummer: basis, MapID: mapID,
		AfgesplitstOp: op, AfgesplitstDoor: door, Gearchiveerd: gearchiveerd}
}

func herkomstVan(p *model.StudioProject) *ProjectHerkomst {
	return projectHerkomst(p.OuderProjectID, p.BasisVolgnummer, p.MapID, p.Aangemaakt, p.Eigenaar, p.Gearchiveerd)
}

// studioProjectInvoer is het verzoek voor POST en PUT.
type studioProjectInvoer struct {
	ID            string          `json:"id"`
	Naam          string          `json:"naam"`
	Inhoud        json.RawMessage `json:"inhoud"`
	Versie        *int64          `json:"versie"`
	TotVolgnummer *int64          `json:"tot_volgnummer"` // PUT: snapshot-grens (onderdeel 6)
	ClientID      string          `json:"clientId"`       // PUT: de eigen tab (of header X-Omnium-Client); zie studio_project_in_gebruik.go
}

// valideerStudioProjectInvoer controleert naam en inhoud; geeft een lege string als
// alles goed is, anders de foutmelding voor de client. Zuivere functie (testbaar).
func valideerStudioProjectInvoer(naam string, inhoud json.RawMessage, naamVerplicht bool) string {
	naam = strings.TrimSpace(naam)
	if naamVerplicht && naam == "" {
		return "Veld 'naam' is verplicht."
	}
	if len(naam) > studioProjectNaamMax {
		return "Veld 'naam' is te lang (max 200 tekens)."
	}
	if len(inhoud) == 0 {
		return "Veld 'inhoud' is verplicht (het studio-project-JSON)."
	}
	if len(inhoud) > studioProjectInhoudMax {
		return "Veld 'inhoud' is te groot (max 100 MB)."
	}
	var kop struct {
		Formaat string `json:"formaat"`
	}
	if err := json.Unmarshal(inhoud, &kop); err != nil || kop.Formaat != "studio-project" {
		return "Veld 'inhoud' moet een object zijn met formaat 'studio-project'."
	}
	return ""
}

// studioActor geeft de gebruikersnaam uit de claims, of "" zonder auth.
func studioActor(c *gin.Context) string {
	if claims := middleware.GetClaims(c); claims != nil {
		return claims.Gebruikersnaam
	}
	return ""
}

func nieuwStudioProjectID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "p-" + hex.EncodeToString([]byte(time.Now().Format(time.RFC3339Nano)))
	}
	return hex.EncodeToString(b)
}

func studioProjectMeta(p *model.StudioProject) StudioProjectMeta {
	return StudioProjectMeta{
		ID: p.ID, Naam: p.Naam, Eigenaar: p.Eigenaar, Versie: p.Versie,
		Aangemaakt: p.Aangemaakt, Bijgewerkt: p.Bijgewerkt, BijgewerktDoor: p.BijgewerktDoor,
		Grootte: int64(len(p.Inhoud)), TotVolgnummer: p.TotVolgnummer,
		Herkomst: herkomstVan(p),
	}
}

// laatsteVolgnummerVan geeft het hoogste toegekende volgnummer van een project: het
// hoogste in het operatielog, of de snapshot-grens als het log (na compactie) leeg is.
// Nieuwe operaties tellen hier vanaf door, dus nummers komen nooit opnieuw voor.
func laatsteVolgnummerVan(ctx context.Context, db bun.IDB, projectID string) int64 {
	var n int64
	_ = db.NewSelect().Model((*model.StudioProjectOp)(nil)).
		ColumnExpr("COALESCE(MAX(volgnummer), 0)").Where("project_id = ?", projectID).Scan(ctx, &n)
	var grens int64
	_ = db.NewSelect().Model((*model.StudioProject)(nil)).
		ColumnExpr("COALESCE(tot_volgnummer, 0)").Where("id = ?", projectID).Scan(ctx, &grens)
	if grens > n {
		return grens
	}
	return n
}

// MaakStudioProjectenLijstHandler — GET /api/studio/projecten
func MaakStudioProjectenLijstHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		var lijst []StudioProjectMeta
		err := DB.NewSelect().
			TableExpr("studio_projecten").
			ColumnExpr("id, naam, eigenaar, versie, aangemaakt, bijgewerkt, bijgewerkt_door, length(inhoud::text) AS grootte, tot_volgnummer, ouder_project_id, basis_volgnummer, map_id, gearchiveerd").
			ColumnExpr("GREATEST(tot_volgnummer, (SELECT COALESCE(MAX(o.volgnummer), 0) FROM studio_project_ops o WHERE o.project_id = studio_projecten.id)) AS laatste_volgnummer").
			OrderExpr("bijgewerkt DESC").
			Scan(c.Request.Context(), &lijst)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Projecten lezen mislukt: " + err.Error()})
			return
		}
		// Alleen projecten waar je minstens leesrecht op hebt, met je recht erbij.
		zichtbaar := []StudioProjectMeta{}
		authAan := middleware.IsAuthEnabled()
		var acl map[string]map[string]ProjectRecht
		rol, gebruiker := "", ""
		if claims := middleware.GetClaims(c); claims != nil {
			rol, gebruiker = claims.Rol, claims.Gebruikersnaam
		}
		centraal := map[string]bool{}
		if authAan {
			if acl, err = aclVoor(c.Request.Context(), DB, gebruiker, ""); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Toegang lezen mislukt: " + err.Error()})
				return
			}
			if centraal, err = centraleMainIDs(c.Request.Context(), DB); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Centrale versies lezen mislukt: " + err.Error()})
				return
			}
		}
		for _, m := range lijst {
			r := besluitProjectRecht(authAan, rol, gebruiker, m.Eigenaar, acl[m.ID])
			r = aftoppenCentraal(r, rol, centraal[m.ID] && m.OuderProjectID == "") // stap 7
			if r >= RechtLezen {
				m.Recht = r.String()
				m.Herkomst = projectHerkomst(m.OuderProjectID, m.BasisVolgnummer, m.MapID, m.Aangemaakt, m.Eigenaar, m.Gearchiveerd)
				zichtbaar = append(zichtbaar, m)
			}
		}
		c.JSON(http.StatusOK, zichtbaar)
	}
}

func leesStudioProject(ctx context.Context, db bun.IDB, id string) (*model.StudioProject, error) {
	p := new(model.StudioProject)
	err := db.NewSelect().Model(p).Where("id = ?", id).Scan(ctx)
	if err != nil {
		return nil, err
	}
	return p, nil
}

// MaakStudioProjectOphalenHandler — GET /api/studio/projecten/:id
func MaakStudioProjectOphalenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if !studioProjectIDPatroon.MatchString(id) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldig project-id."})
			return
		}
		p, err := leesStudioProject(c.Request.Context(), DB, id)
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Project niet gevonden."})
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project lezen mislukt: " + err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"id": p.ID, "naam": p.Naam, "eigenaar": p.Eigenaar, "versie": p.Versie, "inhoud": p.Inhoud,
			"aangemaakt": p.Aangemaakt, "bijgewerkt": p.Bijgewerkt, "bijgewerkt_door": p.BijgewerktDoor,
			"tot_volgnummer": p.TotVolgnummer, "laatste_volgnummer": laatsteVolgnummerVan(c.Request.Context(), DB, p.ID),
			"recht":    huidigProjectRecht(c).String(),
			"centraal": c.GetBool(centraalAfgetoptSleutel) || isCentraalMainStil(c.Request.Context(), p.ID, p.OuderProjectID), // stap 7
			"herkomst": herkomstVan(p),
		})
	}
}

// MaakStudioProjectAanmakenHandler — POST /api/studio/projecten
func MaakStudioProjectAanmakenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Besluit Mark 30-11: een gebruiker van een andere instantie maakt op de centrale geen
		// nieuwe projecten, alleen branches van een project dat er al staat (afsplitsen).
		if cl := middleware.GetClaims(c); cl != nil && cl.ViaInstantie != "" {
			c.JSON(http.StatusForbidden, gin.H{"reden": "alleen_branches",
				"error": "Op de centrale maak je geen nieuw project; maak een branch van een bestaand project."})
			return
		}
		var in studioProjectInvoer
		if err := c.ShouldBindJSON(&in); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON: " + err.Error()})
			return
		}
		if msg := valideerStudioProjectInvoer(in.Naam, in.Inhoud, true); msg != "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": msg})
			return
		}
		id := strings.TrimSpace(in.ID)
		if id == "" {
			id = nieuwStudioProjectID()
		} else if !studioProjectIDPatroon.MatchString(id) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldig project-id (8–64 tekens, letters/cijfers/-/_)."})
			return
		}
		nu := time.Now()
		actor := studioActor(c)
		p := &model.StudioProject{
			ID: id, Naam: strings.TrimSpace(in.Naam), Eigenaar: actor, Versie: 1,
			Inhoud: in.Inhoud, Aangemaakt: nu, Bijgewerkt: nu, BijgewerktDoor: actor,
		}
		_, err := DB.NewInsert().Model(p).Exec(c.Request.Context())
		if err != nil {
			if strings.Contains(err.Error(), "duplicate key") {
				c.JSON(http.StatusConflict, gin.H{"error": "Er bestaat al een project met dit id op de server. Haal het op of sla op met PUT."})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project aanmaken mislukt: " + err.Error()})
			return
		}
		meta := studioProjectMeta(p)
		meta.Recht = RechtBeheren.String() // de maker is eigenaar
		c.JSON(http.StatusCreated, meta)
	}
}

// MaakStudioProjectOpslaanHandler — PUT /api/studio/projecten/:id
//
// Optimistische vergrendeling: `versie` in het verzoek moet gelijk zijn aan de
// versie op de server. Anders 409 met de huidige meta, zodat de Studio kan
// kiezen tussen overschrijven (opnieuw PUT met die versie) of afbreken.
func MaakStudioProjectOpslaanHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if !studioProjectIDPatroon.MatchString(id) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldig project-id."})
			return
		}
		var in studioProjectInvoer
		if err := c.ShouldBindJSON(&in); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON: " + err.Error()})
			return
		}
		if msg := valideerStudioProjectInvoer(in.Naam, in.Inhoud, false); msg != "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": msg})
			return
		}
		if in.Versie == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Veld 'versie' is verplicht (de versie die je hebt opgehaald)."})
			return
		}
		ctx := c.Request.Context()
		tx, err := DB.BeginTx(ctx, nil)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Transactie starten mislukt: " + err.Error()})
			return
		}
		defer tx.Rollback() //nolint:errcheck

		huidig := new(model.StudioProject)
		err = tx.NewSelect().Model(huidig).Where("id = ?", id).For("UPDATE").Scan(ctx)
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Project niet gevonden op de server; maak het eerst aan (POST)."})
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project lezen mislukt: " + err.Error()})
			return
		}
		// Defensief (besluit Mark 06-11): niet vervangen zolang een andere client bezig is.
		eigen := strings.TrimSpace(in.ClientID)
		if eigen == "" {
			eigen = strings.TrimSpace(c.GetHeader("X-Omnium-Client"))
		}
		anderen, err := projectInGebruik(ctx, tx, id, eigen)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Controle op andere gebruikers mislukt: " + err.Error()})
			return
		}
		// Uitzondering (Mark 06-11): een snapshot van een tab die zelf live verbonden is en alle
		// operaties al heeft, is gelijk aan wat de anderen hebben; die mag wel (compactie, SVG-link).
		if len(anderen) > 0 && isBijgewerkteSnapshot(ctx, tx, id, eigen, in.TotVolgnummer) {
			anderen = nil
		}
		if len(anderen) > 0 {
			// `server` staat erbij zodat een oudere Studio (die alleen de versieconflict-409
			// kent) niet struikelt; `reden` onderscheidt dit geval.
			c.JSON(http.StatusConflict, gin.H{
				"error": "Er werkt nog iemand anders in dit project. Het project wordt niet in zijn geheel vervangen " +
					"zolang anderen het open hebben of er net in werkten; er is niets gewijzigd. " +
					"Wijzig via de Studio (operaties) of probeer het later opnieuw.",
				"reden":   "project_in_gebruik",
				"anderen": anderen,
				"server":  studioProjectMeta(huidig),
			})
			return
		}
		if huidig.Versie != *in.Versie {
			c.JSON(http.StatusConflict, gin.H{
				"error":  "Het project is intussen op de server gewijzigd.",
				"reden":  "versie_verouderd",
				"server": studioProjectMeta(huidig),
			})
			return
		}
		actor := studioActor(c)
		// Stempels (studio_stempel.go): alleen wat al in de vorige stand stond of bij een
		// operatie in het log hoort, blijft staan. Vóór het compacteren hieronder.
		toegestaan, err := toegestaneStempels(ctx, tx, id, huidig.Inhoud)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Stempels controleren mislukt: " + err.Error()})
			return
		}
		inhoud, weggelaten, err := zuiverStempels(in.Inhoud, toegestaan)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Inhoud is geen geldige JSON: " + err.Error()})
			return
		}
		if weggelaten > 0 {
			log.Printf("studio: project %s: %d onbekende stempel(s) uit de snapshot van %q weggelaten", id, weggelaten, actor)
		}
		huidig.Versie++
		huidig.Inhoud = inhoud
		huidig.Bijgewerkt = time.Now()
		huidig.BijgewerktDoor = actor
		if naam := strings.TrimSpace(in.Naam); naam != "" {
			huidig.Naam = naam
		}
		// Snapshot-grens (stap 2, onderdeel 6): nooit terug, en nooit voorbij het log.
		// Alles t/m de grens zit in de blob en gaat uit het operatielog (compactie);
		// een client die met een ouder volgnummer binnenkomt krijgt "snapshot nodig".
		if in.TotVolgnummer != nil && *in.TotVolgnummer > huidig.TotVolgnummer {
			grens := *in.TotVolgnummer
			if max := laatsteVolgnummerVan(ctx, tx, id); grens > max {
				grens = max
			}
			huidig.TotVolgnummer = grens
			if _, err := tx.NewDelete().Model((*model.StudioProjectOp)(nil)).
				Where("project_id = ? AND volgnummer <= ?", id, grens).Exec(ctx); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Operatielog opruimen mislukt: " + err.Error()})
				return
			}
		}
		_, err = tx.NewUpdate().Model(huidig).
			Column("naam", "versie", "inhoud", "bijgewerkt", "bijgewerkt_door", "tot_volgnummer").
			WherePK().Exec(ctx)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project opslaan mislukt: " + err.Error()})
			return
		}
		if err := tx.Commit(); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Commit mislukt: " + err.Error()})
			return
		}
		meta := studioProjectMeta(huidig)
		meta.LaatsteVolgnummer = laatsteVolgnummerVan(ctx, DB, huidig.ID)
		meta.StempelsWeggelaten = weggelaten
		c.JSON(http.StatusOK, meta)
	}
}

// MaakStudioProjectVerwijderenHandler — DELETE /api/studio/projecten/:id
// Alleen de eigenaar of een beheerder (VereisProjectRecht(RechtBeheren) in main.go); zonder
// auth mag iedereen. De toegangsrijen gaan mee.
func MaakStudioProjectVerwijderenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if !studioProjectIDPatroon.MatchString(id) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldig project-id."})
			return
		}
		ctx := c.Request.Context()
		p, err := leesStudioProject(ctx, DB, id)
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Project niet gevonden."})
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project lezen mislukt: " + err.Error()})
			return
		}
		if recht, err := projectRechtVan(c, id, p.Eigenaar); err != nil || recht < RechtBeheren {
			c.JSON(http.StatusForbidden, gin.H{"error": "Alleen de eigenaar of een beheerder kan dit project verwijderen."})
			return
		}
		// MinIO-sleutels van de gedeelde plaatjes vóór de transactie lezen: een fout hier mag het
		// verwijderen niet afbreken (dan blijft hooguit een los object in MinIO achter).
		var beeldKeys []string
		_ = DB.NewSelect().Model((*model.StudioGedeeldBeeld)(nil)).Column("object_key").
			Where("project_id = ? AND object_key IS NOT NULL AND object_key <> ''", id).Scan(ctx, &beeldKeys)
		tx, err := DB.BeginTx(ctx, nil)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Transactie starten mislukt: " + err.Error()})
			return
		}
		defer tx.Rollback() //nolint:errcheck
		if _, err := tx.NewDelete().Model((*model.StudioProjectOp)(nil)).Where("project_id = ?", id).Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Operatielog verwijderen mislukt: " + err.Error()})
			return
		}
		// Gedeelde plaatjes van het project gaan mee: hun adressen geven daarna 404. De MinIO-
		// objecten ruimen we na de commit op (zie VerwijderBeeldObjecten).
		if _, err := tx.NewDelete().Model((*model.StudioGedeeldBeeld)(nil)).Where("project_id = ?", id).Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Gedeelde plaatjes verwijderen mislukt: " + err.Error()})
			return
		}
		if _, err := tx.NewDelete().Model((*model.StudioProjectToegang)(nil)).Where("project_id = ?", id).Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Toegang verwijderen mislukt: " + err.Error()})
			return
		}
		// De basis van een afgeleid project gaat mee; afgeleide projecten van dit project
		// houden hun eigen basis en herkomst (de ouder-id wijst dan naar niets meer).
		if _, err := tx.NewDelete().Model((*model.StudioProjectBasis)(nil)).Where("project_id = ?", id).Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Basis verwijderen mislukt: " + err.Error()})
			return
		}
		if _, err := tx.NewDelete().Model(p).WherePK().Exec(ctx); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Project verwijderen mislukt: " + err.Error()})
			return
		}
		if err := tx.Commit(); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Commit mislukt: " + err.Error()})
			return
		}
		VerwijderBeeldObjecten(ctx, beeldKeys)
		c.Status(http.StatusNoContent)
	}
}
