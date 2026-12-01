package gebruikers

// centraal.go — de instantie geeft een instantiebewijs af aan een eigen gebruiker (plan "Centrale
// server — openen en branchen vanaf elke instantie", stap 3).
//
// Met het bewijs praat de Studio in de browser rechtstreeks met de centrale; daar heet de
// gebruiker `naam@instantie` (middleware/instantiebewijs.go). De instantie beslist wie een bewijs
// krijgt: de lokale beheerder geeft een gebruiker de permissie "mag naar de centrale" (tabel
// gebruiker_centraal). Wat die gebruiker op de centrale mag, bepaalt de centrale (plafond per
// instantie, recht per project).
//
// Routes (main.go):
//
//	GET  /api/centraal/toegang          ingelogd: is er een centrale, en mag ik erheen?
//	POST /api/centraal/bewijs           ingelogd met de login-cookie: {bewijs, verloopt, …}
//	PUT  /api/gebruikers/:id/centraal   beheerder: {toegestaan: true|false}
//
// Een bewijs krijg je alleen met de login-cookie, niet met een persoonlijk token: een token dat
// uitlekt, reikt dan niet tot de centrale. Het bewijs zelf komt nooit in het log.

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// MagNaarCentrale: heeft deze gebruiker (hub-id) de permissie?
func MagNaarCentrale(ctx context.Context, gebruikerID int) (bool, error) {
	return handlers.DB.NewSelect().Model((*model.GebruikerCentraal)(nil)).Where("gebruiker_id = ?", gebruikerID).Exists(ctx)
}

// ZetMagNaarCentrale geeft of ontneemt de permissie. Idempotent; bij opnieuw geven blijft de
// eerste rij staan (wie en wanneer).
func ZetMagNaarCentrale(ctx context.Context, gebruikerID int, toegestaan bool, door string) error {
	if !toegestaan {
		_, err := handlers.DB.NewDelete().Model((*model.GebruikerCentraal)(nil)).Where("gebruiker_id = ?", gebruikerID).Exec(ctx)
		return err
	}
	rij := &model.GebruikerCentraal{GebruikerID: int64(gebruikerID), ToegestaanOp: time.Now(), ToegestaanDoor: door}
	_, err := handlers.DB.NewInsert().Model(rij).On("CONFLICT (gebruiker_id) DO NOTHING").Exec(ctx)
	return err
}

// centraleToegestanen: de hub-id's van alle gebruikers met de permissie (voor het overzicht).
func centraleToegestanen(ctx context.Context) (map[int64]bool, error) {
	var ids []int64
	if err := handlers.DB.NewSelect().Model((*model.GebruikerCentraal)(nil)).Column("gebruiker_id").Scan(ctx, &ids); err != nil {
		return nil, err
	}
	uit := make(map[int64]bool, len(ids))
	for _, id := range ids {
		uit[id] = true
	}
	return uit, nil
}

// bewijsWeigering: waarom dit verzoek geen bewijs krijgt, los van de permissie. Leeg = door.
// Zuiver. De volgorde is die van de handler: eerst wie het vraagt, dan of er een centrale is.
func bewijsWeigering(claims *middleware.JWTClaims, uitgifte *middleware.Uitgifte, uitgifteFout error) (status int, code, melding string) {
	switch {
	case claims == nil:
		return http.StatusUnauthorized, "niet_ingelogd", "Niet ingelogd."
	case claims.ViaInstantie != "":
		// Een gebruiker van een andere instantie krijgt hier geen bewijs: geen doorgeefluik.
		return http.StatusForbidden, "alleen_eigen_gebruikers", "Alleen een gebruiker van deze instantie krijgt een bewijs."
	case claims.ViaToken:
		return http.StatusForbidden, "alleen_ingelogd", "Een bewijs voor de centrale krijg je alleen als je bent ingelogd, niet met een persoonlijk token."
	case uitgifteFout != nil:
		return http.StatusServiceUnavailable, "centrale_verkeerd_ingericht", "De koppeling met de centrale is niet goed ingericht. Vraag de beheerder."
	case uitgifte == nil:
		return http.StatusNotFound, "geen_centrale", "Deze instantie is niet aan een centrale gekoppeld."
	}
	return 0, "", ""
}

// CentraalToegangHandler verwerkt GET /api/centraal/toegang: of deze instantie aan een centrale
// hangt en of de gebruiker erheen mag. De Studio toont daarmee "Open van de centrale…" of niet.
func CentraalToegangHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := middleware.GetClaims(c)
		uitgifte, err := middleware.HuidigeUitgifte()
		antwoord := gin.H{"gekoppeld": false, "toegestaan": false}
		if status, code, _ := bewijsWeigering(claims, uitgifte, err); status != 0 {
			if claims == nil {
				c.JSON(status, gin.H{"error": "Niet ingelogd.", "reden": code})
				return
			}
			// Geen centrale, verkeerd ingericht of geen eigen login: voor de Studio is dat "nee".
			antwoord["reden"] = code
			c.JSON(http.StatusOK, antwoord)
			return
		}
		antwoord["gekoppeld"] = true
		antwoord["instantie"] = uitgifte.Instantie
		antwoord["centrale"] = uitgifte.Centrale
		antwoord["naam_op_centrale"] = middleware.CentraalSubject(claims.Gebruikersnaam, uitgifte.Instantie)
		ctx := c.Request.Context()
		s, err := Zoek(ctx, claims.Gebruikersnaam, time.Now())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de gebruiker niet opzoeken."})
			return
		}
		if s != nil {
			mag, err := MagNaarCentrale(ctx, s.ID)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de permissie niet lezen."})
				return
			}
			antwoord["toegestaan"] = mag
		}
		if antwoord["toegestaan"] != true {
			antwoord["reden"] = "geen_permissie"
		}
		c.JSON(http.StatusOK, antwoord)
	}
}

// CentraalBewijsHandler verwerkt POST /api/centraal/bewijs: een vers instantiebewijs voor de
// ingelogde gebruiker, als die naar de centrale mag. De rol in het bewijs is de rol van nu.
func CentraalBewijsHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		claims := middleware.GetClaims(c)
		uitgifte, err := middleware.HuidigeUitgifte()
		if status, code, melding := bewijsWeigering(claims, uitgifte, err); status != 0 {
			c.JSON(status, gin.H{"error": melding, "reden": code})
			return
		}
		ctx := c.Request.Context()
		nu := time.Now()
		s, err := Zoek(ctx, claims.Gebruikersnaam, nu)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de gebruiker niet opzoeken."})
			return
		}
		if s == nil || !s.MagInloggen() {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Niet ingelogd.", "reden": "niet_ingelogd"})
			return
		}
		mag, err := MagNaarCentrale(ctx, s.ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de permissie niet lezen."})
			return
		}
		if !mag {
			c.JSON(http.StatusForbidden, gin.H{"error": "Je mag niet naar de centrale. Vraag de beheerder van deze instantie.", "reden": "geen_permissie"})
			return
		}
		bewijs, verloopt, err := uitgifte.Bewijs(s.Gebruikersnaam, s.HoogsteRol(), nu)
		if err != nil {
			// Bv. een gebruikersnaam die op de centrale niet kan bestaan (een e-mailadres, of korter dan drie tekens).
			fmt.Printf("WARN: instantiebewijs voor %q niet gemaakt: %v\n", s.Gebruikersnaam, err)
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "Met deze gebruikersnaam kun je niet naar de centrale (drie tot 64 letters, cijfers, punt, streepje; geen @).", "reden": "naam_niet_geschikt"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"bewijs":           bewijs,
			"verloopt":         verloopt.UTC().Format(time.RFC3339),
			"geldig_seconden":  int(middleware.InstantiebewijsGeldig / time.Second),
			"centrale":         uitgifte.Centrale,
			"instantie":        uitgifte.Instantie,
			"naam_op_centrale": middleware.CentraalSubject(s.Gebruikersnaam, uitgifte.Instantie),
		})
	}
}

type centraalRequest struct {
	Toegestaan *bool `json:"toegestaan"`
}

// ZetCentraalHandler verwerkt PUT /api/gebruikers/:id/centraal (beheerder): geeft of ontneemt
// de permissie "mag naar de centrale". Ontnemen werkt bij het volgende bewijs; een bewijs dat
// al is afgegeven, blijft geldig tot het verloopt (hooguit vijf minuten).
func ZetCentraalHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige gebruiker-id."})
			return
		}
		var req centraalRequest
		if err := c.ShouldBindJSON(&req); err != nil || req.Toegestaan == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Geef toegestaan: true of false."})
			return
		}
		if !bestaatGebruiker(c, id) {
			return
		}
		door := ""
		if claims := middleware.GetClaims(c); claims != nil {
			door = claims.Gebruikersnaam
		}
		if err := ZetMagNaarCentrale(c.Request.Context(), id, *req.Toegestaan, door); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"gebruiker_id": id, "mag_centraal": *req.Toegestaan})
	}
}

// CentraalInstantiesHandler verwerkt GET /api/centraal/instanties (ingelogd, op de centrale): de
// instanties die deze centrale vertrouwt, met hun plafond. Zonder sleutels. De Studio gebruikt het
// in Gebruikers (het blok Instanties) en in het toegangspaneel van een project (`naam@instantie`,
// `*@instantie`). Is deze server geen centrale, dan is de lijst leeg.
func CentraalInstantiesHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := middleware.GetClaims(c)
		if claims == nil || claims.ViaInstantie != "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Niet ingelogd.", "reden": "niet_ingelogd"})
			return
		}
		instanties, eigenURL, minStudio, err := middleware.OverzichtInstanties()
		antwoord := gin.H{"instanties": instanties, "eigen_url": eigenURL, "min_studio": minStudio}
		if err != nil {
			// De reden staat in het log van de server (opstartregel); hier alleen dat het mis is.
			antwoord["instanties"] = []middleware.InstantieOverzicht{}
			antwoord["fout"] = "De lijst van instanties op deze centrale is ongeldig; geen enkele instantie wordt vertrouwd. Vraag de beheerder van de server."
		} else if len(instanties) > 0 && eigenURL == "" {
			antwoord["fout"] = "Het eigen adres van deze centrale ontbreekt; geen enkel bewijs wordt aanvaard. Vraag de beheerder van de server."
		}
		c.JSON(http.StatusOK, antwoord)
	}
}
