package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
)

// Inloggen, de admin-seed en wachtwoorden staan sinds het gebruikersbeheer (oktober 2026) in
// package gebruikers: de gebruiker is nu een bitemporele entiteit (docs/plans/gebruikersbeheer/).

// EigenVoorkeuren geeft de Studio-voorkeuren van wie er is ingelogd, altijd als JSON-object
// (gebruikers.VoorkeurenVoorClaims; main.go zet hem, want package gebruikers hangt van dit
// package af en niet andersom). Nil = geen voorkeuren bekend.
var EigenVoorkeuren func(ctx context.Context, claims *middleware.JWTClaims) json.RawMessage

// voorkeurenVan: de voorkeuren voor /me en /status; `{}` als er niets is.
func voorkeurenVan(c *gin.Context, claims *middleware.JWTClaims) json.RawMessage {
	if EigenVoorkeuren != nil {
		if v := EigenVoorkeuren(c.Request.Context(), claims); len(v) > 0 {
			return v
		}
	}
	return json.RawMessage(`{}`)
}

// EigenWeergavenaam geeft de weergavenaam van wie er is ingelogd (gebruikers.WeergavenaamVoorClaims;
// main.go zet hem, om dezelfde reden als EigenVoorkeuren). Leeg = geen weergavenaam.
var EigenWeergavenaam func(ctx context.Context, claims *middleware.JWTClaims) string

// weergavenaamVan: de weergavenaam voor /me en /status; leeg als er geen is.
func weergavenaamVan(c *gin.Context, claims *middleware.JWTClaims) string {
	if EigenWeergavenaam == nil {
		return ""
	}
	return EigenWeergavenaam(c.Request.Context(), claims)
}

// LogoutHandler verwerkt POST /api/auth/logout.
// Verwijdert de JWT-cookie.
func LogoutHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		isSecure := os.Getenv("GIN_MODE") == "release"
		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie(middleware.CookieNaam, "", -1, "/", "", isSecure, true)
		c.JSON(http.StatusOK, gin.H{"bericht": "Uitgelogd."})
	}
}

// MeHandler verwerkt GET /api/auth/me.
// Retourneert de huidige gebruiker op basis van het JWT in de cookie.
func MeHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := middleware.GetClaims(c)
		if claims == nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Niet ingelogd."})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"gebruikersnaam": claims.Gebruikersnaam,
			"rol":            claims.Rol,
			"email":          claims.Email,
			"voorkeuren":     voorkeurenVan(c, claims),   // Studio-voorkeuren (gebruikers/voorkeuren.go)
			"weergavenaam":   weergavenaamVan(c, claims), // leeg = geen (gebruikers/weergavenaam.go)
			"gebruiker_id":   gebruikerIDVan(c, claims),  // id van de Gebruiker; null = onbekend
		})
	}
}

// EigenGebruikerID geeft het id van de Gebruiker (domein beheer) van wie er is ingelogd; 0 =
// onbekend. Gezet door main.go (package gebruikers; handlers kent dat package niet). Voor een
// relatie naar Gebruiker vanuit de Studio, bv. SimulatieRunUitgevoerdDoor (13-12-2026).
var EigenGebruikerID func(ctx context.Context, gebruikersnaam string) int

func gebruikerIDVan(c *gin.Context, claims *middleware.JWTClaims) any {
	if EigenGebruikerID == nil || claims == nil || claims.Gebruikersnaam == "" {
		return nil
	}
	if id := EigenGebruikerID(c.Request.Context(), claims.Gebruikersnaam); id > 0 {
		return id
	}
	return nil
}

// AuthStatusHandler verwerkt GET /api/auth/status.
// Retourneert of authenticatie is ingeschakeld en of de gebruiker is ingelogd.
func AuthStatusHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		enabled := middleware.IsAuthEnabled()
		claims := middleware.GetClaims(c)
		result := gin.H{
			"auth_enabled": enabled,
			"ingelogd":     claims != nil,
		}
		if claims != nil {
			result["gebruikersnaam"] = claims.Gebruikersnaam
			result["rol"] = claims.Rol
			result["voorkeuren"] = voorkeurenVan(c, claims)
			result["weergavenaam"] = weergavenaamVan(c, claims)
			result["gebruiker_id"] = gebruikerIDVan(c, claims)
		}
		c.JSON(http.StatusOK, result)
	}
}
