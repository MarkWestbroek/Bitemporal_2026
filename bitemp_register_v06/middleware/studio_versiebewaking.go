package middleware

// studio_versiebewaking.go — een te oude Studio krijgt een centraal project alleen-lezen (plan
// "Centrale server — openen en branchen vanaf elke instantie", stap 5).
//
// Instanties lopen niet gelijk: Fundament draait soms releases achter op app. Een oudere Studio
// kent nieuwe bewerkingen of profielversies niet en kan een project op de centrale beschadigen.
// Daarom stuurt de Studio haar versie mee (header X-Omnium-Studio) en vergelijkt de centrale die
// met de laagste versie die mag schrijven:
//
//	CENTRAAL_MIN_STUDIO=0.50.0
//
// Is de Studio ouder, of stuurt zij geen (leesbare) versie mee, dan telt de gebruiker van die
// instantie voor dit verzoek als lezer. Alle schrijfregels van de projecten volgen daaruit: geen
// operaties, geen snapshot, geen branch, geen toegang wijzigen; lezen blijft werken. Het antwoord
// draagt de header X-Omnium-Studio-Te-Oud met de vereiste versie, zodat de Studio het kan melden.
//
// Leeg = geen bewaking. Een waarde die geen versie is, telt als "alles te oud" (fail-closed); de
// opstartregel meldt FOUT. De bewaking geldt alleen voor gebruikers van een andere instantie: de
// Studio van de centrale zelf wordt met haar API uitgerold.
//
// Dit is een vangnet tegen ongelukken, geen beveiliging: wie de header vervalst, kan nog steeds
// alleen wat zijn rol en zijn recht op het project toelaten.

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

const (
	// MinStudioEnv: de laagste Studio-versie die op de centrale mag schrijven.
	MinStudioEnv = "CENTRAAL_MIN_STUDIO"
	// StudioVersieHeader: hierin stuurt de Studio haar versie mee.
	StudioVersieHeader = "X-Omnium-Studio"
	// StudioTeOudHeader: het antwoord van de centrale aan een te oude Studio (de vereiste versie).
	StudioTeOudHeader = "X-Omnium-Studio-Te-Oud"
	// rolBijTeOudeStudio: waarop de rol dan wordt afgetopt.
	rolBijTeOudeStudio = "lezer"
)

// parseStudioVersie leest "0.50.0" of "v0.50.0" (een toevoeging als "-rc1" of "+build" telt niet
// mee). Zuiver.
func parseStudioVersie(s string) ([3]int, bool) {
	s = strings.TrimPrefix(strings.TrimSpace(s), "v")
	if i := strings.IndexAny(s, "-+"); i >= 0 {
		s = s[:i]
	}
	delen := strings.Split(s, ".")
	var uit [3]int
	if len(delen) != 3 {
		return uit, false
	}
	for i, d := range delen {
		n, err := strconv.Atoi(d)
		if err != nil || n < 0 || len(d) > 6 {
			return [3]int{}, false
		}
		uit[i] = n
	}
	return uit, true
}

// StudioTeOud: mag een Studio met deze versie niet schrijven, gegeven het minimum? Zonder minimum
// nooit; met een minimum ook als de versie ontbreekt of onleesbaar is, of als het minimum zelf
// geen versie is. Zuiver.
func StudioTeOud(studioVersie, minimum string) bool {
	if strings.TrimSpace(minimum) == "" {
		return false
	}
	min, ok := parseStudioVersie(minimum)
	if !ok {
		return true
	}
	v, ok := parseStudioVersie(studioVersie)
	if !ok {
		return true
	}
	for i := 0; i < 3; i++ {
		if v[i] != min[i] {
			return v[i] < min[i]
		}
	}
	return false
}

// MinStudio: de ingestelde laagste Studio-versie ("" = geen bewaking).
func MinStudio() string { return strings.TrimSpace(os.Getenv(MinStudioEnv)) }

// begrensOpStudioVersie topt de claims van een gebruiker van een andere instantie af als zijn
// Studio te oud is, en zegt welke versie vereist is ("" = niet te oud). Lokale claims blijven
// zoals ze zijn. Zuiver op zijn argumenten.
func begrensOpStudioVersie(claims *JWTClaims, studioVersie, minimum string) string {
	if claims == nil || claims.ViaInstantie == "" || !StudioTeOud(studioVersie, minimum) {
		return ""
	}
	claims.Rol = AftoppenRol(claims.Rol, rolBijTeOudeStudio)
	claims.StudioTeOud = minimum
	return minimum
}

// BeschrijfVersiebewaking is de opstartregel; leeg zonder CENTRAAL_MIN_STUDIO.
func BeschrijfVersiebewaking() string {
	min := MinStudio()
	if min == "" {
		return ""
	}
	if _, ok := parseStudioVersie(min); !ok {
		return fmt.Sprintf("FOUT: %s=%q is geen versie (bv. 0.50.0) — elke Studio van een andere instantie is alleen-lezen", MinStudioEnv, min)
	}
	return fmt.Sprintf("centrale: een Studio van een andere instantie ouder dan %s is alleen-lezen", min)
}
