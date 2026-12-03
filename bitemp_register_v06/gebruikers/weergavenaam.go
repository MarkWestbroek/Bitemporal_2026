package gebruikers

// Weergavenaam wijzigen (Mark 04-12): de naam waarmee een account voor mensen te lezen is, bv. als
// uitnodiger in de uitnodigingsmail ("Mark Westbroek" in plaats van "mark"). Tot nu toe werd hij
// alleen gezet bij het aanmaken van een account of via een uitnodiging.
//
// De weergavenaam staat in het register op GebruikerIdentiteit (enkelvoudig, niet materieel),
// naast gebruikersnaam en e-mail. Wijzigen is een opvoer van een nieuwe identiteit met dezelfde
// gebruikersnaam en e-mail; de engine sluit de vorige vanzelf af, dus de oude naam blijft in de
// geschiedenis staan. Anders dan de gebruikersnaam is de weergavenaam nergens een sleutel: er
// gaat geen plumbing mee en de sessie blijft geldig.
//
//	PUT /api/gebruikers/:id/weergavenaam   beheerder, voor elk account
//	PUT /api/auth/weergavenaam             de ingelogde gebruiker, voor het eigen account
//
// Beide met {"weergavenaam": "…"}; het veld is verplicht, een lege tekst haalt de weergavenaam
// weg. Antwoord: {"weergavenaam": "…", "gewijzigd": true|false} (false = stond er al zo; er is
// dan niets geregistreerd).

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// MaxWeergavenaamTekens: dezelfde grens als bij de uitnodiging.
const MaxWeergavenaamTekens = 200

type weergavenaamRequest struct {
	Weergavenaam *string `json:"weergavenaam"`
}

// valideerWeergavenaam: lege string = goed. Zuiver (testbaar). De naam komt in mails en lijsten
// te staan, dus één regel: geen regeleinden of andere stuurtekens.
func valideerWeergavenaam(naam string) string {
	if !utf8.ValidString(naam) {
		return "De weergavenaam bevat ongeldige tekens."
	}
	if utf8.RuneCountInString(naam) > MaxWeergavenaamTekens {
		return fmt.Sprintf("De weergavenaam is te lang (max %d tekens).", MaxWeergavenaamTekens)
	}
	for _, r := range naam {
		if unicode.IsControl(r) {
			return "De weergavenaam mag geen regeleinden of stuurtekens bevatten."
		}
	}
	return ""
}

// leesWeergavenaamRequest: het veld is verplicht (een leeg verzoek haalt niet per ongeluk de naam
// weg); schrijft zelf het 400-antwoord.
func leesWeergavenaamRequest(c *gin.Context) (string, bool) {
	var req weergavenaamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON."})
		return "", false
	}
	if req.Weergavenaam == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Het veld weergavenaam ontbreekt (een lege tekst haalt de weergavenaam weg)."})
		return "", false
	}
	naam := strings.TrimSpace(*req.Weergavenaam)
	if msg := valideerWeergavenaam(naam); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return "", false
	}
	return naam, true
}

// ZetWeergavenaam registreert een nieuwe identiteit met deze weergavenaam (leeg = geen). Geeft
// false terug als de naam er al zo stond; dan is er niets geregistreerd.
func ZetWeergavenaam(ctx context.Context, huidig *Stand, naam, door, pad string) (bool, error) {
	naam = strings.TrimSpace(naam)
	if msg := valideerWeergavenaam(naam); msg != "" {
		return false, fmt.Errorf("%s", msg)
	}
	if naam == huidig.Weergavenaam {
		return false, nil
	}
	identiteit := map[string]any{"gebruiker_id": huidig.ID, "gebruikersnaam": huidig.Gebruikersnaam}
	if naam != "" {
		identiteit["weergavenaam"] = naam
	}
	if huidig.Email != "" {
		identiteit["email"] = huidig.Email
	}
	b := bron
	opmerking := fmt.Sprintf("Weergavenaam van %s gewijzigd", huidig.Gebruikersnaam)
	if door != "" {
		opmerking += " door " + door
	}
	raw, err := json.Marshal(map[string]any{
		"registratie": model.Registratie{Registratietype: model.RegistratietypeRegistratie, Bron: &b, Opmerking: &opmerking},
		"wijzigingen": []map[string]any{{"opvoer": map[string]any{"gebruikeridentiteit": identiteit}}},
	})
	if err != nil {
		return false, err
	}
	if _, rerr := handlers.RegistreerJSONCore(middleware.AlsSysteem(ctx), raw, model.RegistratietypeRegistratie,
		handlers.AuditMeta{RawBody: raw, RequestPath: pad, RequestMethod: "PUT"}); rerr != nil {
		return false, fmt.Errorf("weergavenaam registreren: %s", rerr.Msg)
	}
	middleware.VergeetGebruikerStand()
	return true, nil
}

// WeergavenaamVoorClaims geeft de weergavenaam van wie er is ingelogd, voor /api/auth/me en
// /api/auth/status (handlers.EigenWeergavenaam). Leeg bij een gebruiker van een andere instantie
// (geen account hier) of als er geen is.
func WeergavenaamVoorClaims(ctx context.Context, claims *middleware.JWTClaims) string {
	if claims == nil || claims.ViaInstantie != "" || handlers.DB == nil {
		return ""
	}
	s, err := Zoek(ctx, claims.Gebruikersnaam, time.Now())
	if err != nil || s == nil {
		return ""
	}
	return s.Weergavenaam
}

// ZetWeergavenaamHandler — PUT /api/gebruikers/:id/weergavenaam (beheerder).
func ZetWeergavenaamHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige gebruiker-id."})
			return
		}
		naam, ok := leesWeergavenaamRequest(c)
		if !ok {
			return
		}
		ctx := c.Request.Context()
		alle, err := LaadAlle(ctx, time.Now())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Gebruikers lezen mislukt: " + err.Error()})
			return
		}
		var huidig *Stand
		for i := range alle {
			if alle[i].ID == id {
				huidig = &alle[i]
			}
		}
		if huidig == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Gebruiker niet gevonden."})
			return
		}
		door := ""
		if claims := middleware.GetClaims(c); claims != nil {
			door = claims.Gebruikersnaam
		}
		gewijzigd, err := ZetWeergavenaam(ctx, huidig, naam, door, "/api/gebruikers/:id/weergavenaam")
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"weergavenaam": naam, "gewijzigd": gewijzigd})
	}
}

// EigenWeergavenaamHandler — PUT /api/auth/weergavenaam: de ingelogde gebruiker wijzigt de
// weergavenaam van het eigen account. Een gebruiker van een andere instantie heeft hier geen
// account: 409 met reden `geen_account`.
func EigenWeergavenaamHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := middleware.GetClaims(c)
		if claims == nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Niet ingelogd."})
			return
		}
		if claims.ViaInstantie != "" {
			c.JSON(http.StatusConflict, gin.H{"error": "Je bent hier via een andere instantie; je weergavenaam staat op je eigen instantie.", "reden": "geen_account"})
			return
		}
		naam, ok := leesWeergavenaamRequest(c)
		if !ok {
			return
		}
		ctx := c.Request.Context()
		s, err := Zoek(ctx, claims.Gebruikersnaam, time.Now())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de gebruiker niet opzoeken."})
			return
		}
		if s == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Gebruiker niet gevonden."})
			return
		}
		gewijzigd, err := ZetWeergavenaam(ctx, s, naam, claims.Gebruikersnaam, "/api/auth/weergavenaam")
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"weergavenaam": naam, "gewijzigd": gewijzigd})
	}
}
