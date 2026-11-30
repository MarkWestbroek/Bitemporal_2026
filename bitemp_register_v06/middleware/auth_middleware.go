package middleware

import (
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// JWTClaims bevat de JWT-claims voor een ingelogde gebruiker.
type JWTClaims struct {
	jwt.RegisteredClaims
	Gebruikersnaam string `json:"gebruikersnaam"`
	Rol            string `json:"rol"`
	Email          string `json:"email,omitempty"`
	// ViaToken: dit verzoek kwam binnen met een persoonlijk API-token (token.go), niet met de
	// login-cookie. Niet in het JWT; o.a. gebruikt om met een token geen nieuwe tokens te maken.
	ViaToken bool `json:"-"`
	// ViaInstantie: dit verzoek kwam binnen met een instantiebewijs (instantiebewijs_toegang.go);
	// de waarde is de naam van de instantie, en Gebruikersnaam is dan `naam@instantie`. Leeg =
	// een account van deze server. Niet in het JWT.
	ViaInstantie string `json:"-"`
	// StudioTeOud: de Studio van deze gebruiker (van een andere instantie) is ouder dan de centrale
	// toelaat; de waarde is de vereiste versie en de rol is afgetopt op lezer
	// (studio_versiebewaking.go). Leeg = niet te oud.
	StudioTeOud string `json:"-"`
}

const (
	// CookieNaam is de naam van de httpOnly cookie voor het JWT-token.
	CookieNaam = "bitemp_token"
	// ContextKeyGebruiker is de Gin context-key voor de ingelogde gebruiker claims.
	ContextKeyGebruiker = "gebruiker"
)

// defaultDevJWTSecret is de dev-fallback voor het JWT-signeringsgeheim.
// Mag nooit in productie worden gebruikt; zie ValideerAuthConfiguratie.
const defaultDevJWTSecret = "bitemp-dev-secret-change-in-production"

// jwtSecret geeft het JWT-signeringsgeheim, geladen uit de JWT_SECRET env var.
func jwtSecret() []byte {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		secret = defaultDevJWTSecret
	}
	return []byte(secret)
}

// ValideerAuthConfiguratie controleert de auth-configuratie bij startup
// (BE-review 2026-07-07, actiepunt 3). Aanroepen wanneer AUTH_ENABLED=true.
//
// Regels:
//   - JWT_SECRET moet expliciet gezet zijn (geen stille dev-fallback in een
//     omgeving die auth serieus neemt).
//   - In productiecontext mag JWT_SECRET niet gelijk zijn aan de dev-default.
//   - Buiten productie geeft de dev-default alleen een waarschuwing.
func ValideerAuthConfiguratie(productie bool) error {
	secret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if secret == "" {
		return fmt.Errorf("AUTH_ENABLED=true vereist een expliciete JWT_SECRET (zie .env.example); weiger te starten zonder")
	}
	if secret == defaultDevJWTSecret {
		if productie {
			return fmt.Errorf("JWT_SECRET staat op de bekende dev-defaultwaarde; kies een uniek, lang secret voor productie")
		}
		fmt.Println("AUTH WARN: JWT_SECRET staat op de dev-defaultwaarde — prima voor lokaal testen, niet voor productie.")
	}
	if len(secret) < 32 {
		fmt.Printf("AUTH WARN: JWT_SECRET is kort (%d tekens); adviseer minimaal 32 willekeurige tekens.\n", len(secret))
	}
	return nil
}

// JwtExpiryHours geeft de JWT-geldigheidsduur in uren (exported voor handlers).
func JwtExpiryHours() int {
	return jwtExpiryHours()
}

// jwtExpiryHours geeft de JWT-geldigheidsduur in uren.
func jwtExpiryHours() int {
	if v := os.Getenv("JWT_EXPIRY_HOURS"); v != "" {
		if h, err := strconv.Atoi(v); err == nil && h > 0 {
			return h
		}
	}
	return 24 // standaard: 24 uur
}

// GenereerJWT maakt een nieuw JWT-token aan voor de opgegeven gebruiker.
func GenereerJWT(gebruikersnaam, rol, email string) (string, error) {
	now := time.Now()
	claims := JWTClaims{
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   gebruikersnaam,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Duration(jwtExpiryHours()) * time.Hour)),
			Issuer:    "bitemp-register-v06",
		},
		Gebruikersnaam: gebruikersnaam,
		Rol:            rol,
		Email:          email,
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(jwtSecret())
}

// ValideerJWT parseert en valideert een JWT-tokenstring.
func ValideerJWT(tokenString string) (*JWTClaims, error) {
	token, err := jwt.ParseWithClaims(tokenString, &JWTClaims{}, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("onverwachte signing-methode: %v", token.Header["alg"])
		}
		return jwtSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	if claims, ok := token.Claims.(*JWTClaims); ok && token.Valid {
		return claims, nil
	}
	return nil, fmt.Errorf("ongeldige token-claims")
}

// IsAuthEnabled controleert of authenticatie is ingeschakeld via AUTH_ENABLED env var.
func IsAuthEnabled() bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv("AUTH_ENABLED")))
	return v == "1" || v == "true" || v == "yes" || v == "on"
}

// JWTAuthMiddleware extraheert en valideert het JWT uit de httpOnly cookie.
// Bij een geldig token worden de claims in de Gin context geplaatst.
// Bij een ongeldig of ontbrekend token gaat het request gewoon door (zonder claims).
// Gebruik RequireAuth() om afgedwongen authenticatie toe te passen.
func JWTAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !IsAuthEnabled() {
			c.Next()
			return
		}

		// Eerst de login-cookie (browser), anders een persoonlijk API-token (token.go).
		var claims *JWTClaims
		if tokenString, err := c.Cookie(CookieNaam); err == nil && tokenString != "" {
			if cl, err := ValideerJWT(tokenString); err == nil {
				claims = cl
			}
		}
		if claims == nil {
			claims = claimsUitToken(c.Request.Context(), BearerToken(c.GetHeader("Authorization")))
		}
		// De vorm naam@instantie is van gebruikers van een andere instantie. Een account van deze
		// server met zo'n naam (aanmaken weigert hem, maar een rechtstreekse registratie niet) zou
		// voor die gebruiker doorgaan: eigenaar van zijn branches, zijn toegangsrijen. Weiger hem.
		if claims != nil && IsCentraalSubject(claims.Gebruikersnaam) {
			claims = nil
		}
		if claims == nil {
			// Een gebruiker van een andere instantie, op de centrale (instantiebewijs_toegang.go).
			claims = claimsUitInstantiebewijs(c.GetHeader("Authorization"), c.Request.URL.Path, time.Now())
			// Versiebewaking (studio_versiebewaking.go): een te oude Studio is alleen-lezen.
			if min := begrensOpStudioVersie(claims, c.GetHeader(StudioVersieHeader), MinStudio()); min != "" {
				c.Header(StudioTeOudHeader, min)
			}
		}
		if claims == nil {
			c.Next()
			return
		}

		// Rol en status komen uit het register, niet uit het token (gebruiker_stand.go). Een
		// gebruiker van een andere instantie staat daar niet in: zijn rol komt uit het bewijs.
		if claims.ViaInstantie == "" {
			claims = actueleClaims(c.Request.Context(), claims)
		}
		if claims == nil {
			c.Next()
			return
		}

		c.Set(ContextKeyGebruiker, claims)
		c.Request = c.Request.WithContext(MetClaims(c.Request.Context(), claims))
		c.Next()
	}
}

// RequireAuth is een Gin middleware die een geldig JWT vereist.
// Retourneert 401 als de gebruiker niet is ingelogd.
func RequireAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !IsAuthEnabled() {
			c.Next()
			return
		}

		_, exists := c.Get(ContextKeyGebruiker)
		if !exists {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Authenticatie vereist. Log in via POST /api/auth/login.",
			})
			return
		}
		c.Next()
	}
}

// RequireRol is een Gin middleware die een specifieke rol (of hoger) vereist.
// Rangorde en aliassen (lezer=viewer < modelleur < ontwerper < bouwer=editor <
// beheerder=admin): middleware/rollen.go.
func RequireRol(minimaalRol string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !ControleerRol(c, minimaalRol) {
			return
		}
		c.Next()
	}
}

// ControleerRol doet dezelfde controle als RequireRol, maar binnen een handler: voor
// endpoints waar pas ná het lezen van het verzoek duidelijk is of er geschreven wordt
// (GraphQL: query of mutatie). Geeft true als het verzoek door mag; anders is het
// verzoek al afgebroken met 401 of 403 en moet de handler stoppen.
// No-op (true) als AUTH_ENABLED=false.
func ControleerRol(c *gin.Context, minimaalRol string) bool {
	if !IsAuthEnabled() {
		return true
	}

	val, exists := c.Get(ContextKeyGebruiker)
	if !exists {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
			"error": "Authenticatie vereist.",
		})
		return false
	}

	claims := val.(*JWTClaims)
	if !rolToegestaan(claims.Rol, minimaalRol) {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
			"error": fmt.Sprintf("Onvoldoende rechten. Vereist: %s, huidig: %s.", ToekenbareNaam(minimaalRol), ToekenbareNaam(claims.Rol)),
		})
		return false
	}
	// Schrijffilter per account (schrijffilter.go): zo'n account mag boven de rol lezer alleen
	// POST /registratie/; welke typen het daar mag raken, controleert de registratie-engine.
	if RolNiveau(minimaalRol) > RolNiveau("lezer") {
		if _, beperkt := SchrijffilterVoor(claims.Gebruikersnaam); beperkt &&
			!(c.Request.Method == http.MethodPost && c.FullPath() == SchrijffilterRoute) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error": fmt.Sprintf("Account %s heeft een schrijffilter en mag alleen registreren via POST %s.", claims.Gebruikersnaam, SchrijffilterRoute),
				"reden": "schrijffilter",
			})
			return false
		}
	}
	return true
}

// rolToegestaan controleert of de huidige rol voldoende is voor de vereiste rol.
// Een onbekende vereiste rol (bijv. een typo in RequireRol("editer")) is een
// deny: zonder deze check zou niveaus[vereist]=0 elke onbekende rol openzetten.
func rolToegestaan(huidig, vereist string) bool {
	vereistNiveau := RolNiveau(vereist) // rangorde: middleware/rollen.go
	if vereistNiveau == 0 {
		return false
	}
	return RolNiveau(huidig) >= vereistNiveau
}

// GetClaims haalt de JWT-claims uit de Gin context (of nil als niet ingelogd).
func GetClaims(c *gin.Context) *JWTClaims {
	val, exists := c.Get(ContextKeyGebruiker)
	if !exists {
		return nil
	}
	claims, ok := val.(*JWTClaims)
	if !ok {
		return nil
	}
	return claims
}
