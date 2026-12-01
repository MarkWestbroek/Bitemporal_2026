package middleware

// instantiebewijs_toegang.go — de centrale accepteert een instantiebewijs (plan "Centrale
// server — openen en branchen vanaf elke instantie", stap 2).
//
// Een verzoek met `Authorization: Bearer omi_…` van een vertrouwde instantie geldt als ingelogd
// als `naam@instantie`, met de rol uit het bewijs, afgetopt op het plafond van de instantie.
// Die gebruiker staat niet in het register van de centrale: rol en status komen uit het bewijs
// (dat kort leeft), niet uit gebruiker_stand.go.
//
// Zo'n gebruiker komt alleen bij de Studio-projecten (InstantiePadToegestaan). Het register, de
// gebruikers, de meldingen en alle andere routes van de centrale zien het verzoek als anoniem,
// ook als de rol ze zou toelaten: een lezer van een andere instantie is geen lezer van het
// register van de centrale.
//
// Configuratie op de centrale (alle drie nodig; ontbreekt er één, dan wordt geen bewijs aanvaard):
//
//	CENTRAAL_INSTANTIES  de vertrouwde instanties met sleutel en plafond (instantiebewijs.go)
//	CENTRAAL_EIGEN_URL   het adres van deze centrale, zoals de instanties het kennen
//	                     (hun CENTRAAL_URL); een bewijs voor een ander adres wordt geweigerd
//	CENTRAAL_ORIGINS     de adressen (origins) van de Studio's van die instanties, gescheiden
//	                     door komma's; de browser mag vandaar rechtstreeks naar de centrale
//
// Wijzigen vraagt een herstart van de API.

import (
	"fmt"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

// CentraalEigenURLEnv: het adres van deze centrale.
const CentraalEigenURLEnv = "CENTRAAL_EIGEN_URL"

// CentraalOriginsEnv: de origins van de Studio's van de vertrouwde instanties.
const CentraalOriginsEnv = "CENTRAAL_ORIGINS"

// instantiePadVoorvoegsel: het enige deel van de API waar een instantiebewijs geldt.
const instantiePadVoorvoegsel = "/api/studio/projecten"

var (
	instantiesMu    sync.Mutex
	instantiesBron  string
	instantiesCache map[string]VertrouwdeInstantie
	instantiesFout  error
	instantiesGezet bool
)

// huidigeInstanties leest CENTRAAL_INSTANTIES, met een cache op de ruwe waarde.
func huidigeInstanties() (map[string]VertrouwdeInstantie, error) {
	ruw := os.Getenv(InstantiesEnv)
	instantiesMu.Lock()
	defer instantiesMu.Unlock()
	if !instantiesGezet || ruw != instantiesBron {
		instantiesCache, instantiesFout = ParseVertrouwdeInstanties(ruw)
		instantiesBron, instantiesGezet = ruw, true
	}
	return instantiesCache, instantiesFout
}

// BearerInstantiebewijs haalt een instantiebewijs uit de Authorization-header ("" als er geen is).
func BearerInstantiebewijs(header string) string {
	const pre = "Bearer "
	if len(header) <= len(pre) || !strings.EqualFold(header[:len(pre)], pre) {
		return ""
	}
	t := strings.TrimSpace(header[len(pre):])
	if !strings.HasPrefix(t, InstantiebewijsVoorvoegsel) {
		return ""
	}
	return t
}

// InstantiePadToegestaan: geldt een instantiebewijs op dit pad? Alleen de Studio-projecten en
// wat daaronder hangt. Zuiver.
func InstantiePadToegestaan(pad string) bool {
	return pad == instantiePadVoorvoegsel || strings.HasPrefix(pad, instantiePadVoorvoegsel+"/")
}

// claimsUitInstantiebewijs: claims voor een geldig bewijs op een toegestaan pad, of nil. De reden
// van een weigering gaat naar het log (zonder het bewijs zelf).
func claimsUitInstantiebewijs(header, pad string, nu time.Time) *JWTClaims {
	bewijs := BearerInstantiebewijs(header)
	if bewijs == "" {
		return nil
	}
	if !InstantiePadToegestaan(pad) {
		return nil
	}
	instanties, err := huidigeInstanties()
	if err != nil || len(instanties) == 0 {
		return nil
	}
	wie, err := LeesInstantiebewijs(bewijs, instanties, os.Getenv(CentraalEigenURLEnv), nu)
	if err != nil {
		meldWeigering(pad, err, nu)
		return nil
	}
	return &JWTClaims{Gebruikersnaam: wie.Subject, Rol: wie.Rol, ViaInstantie: wie.Instantie}
}

var (
	weigeringMu     sync.Mutex
	weigeringLaatst time.Time
	weigeringStil   int
)

// weigeringInterval: hooguit één logregel per interval. Iedereen kan zonder sleutel een
// ongeldig bewijs sturen; dat mag het log niet volschrijven.
const weigeringInterval = 10 * time.Second

// meldWeigering logt waarom een bewijs is geweigerd (zonder het bewijs zelf). Het pad en de fout
// komen van de aanroeper en staan tussen aanhalingstekens (%q), zodat een regeleinde erin geen
// eigen logregel wordt.
func meldWeigering(pad string, err error, nu time.Time) {
	weigeringMu.Lock()
	defer weigeringMu.Unlock()
	if !weigeringLaatst.IsZero() && nu.Sub(weigeringLaatst) < weigeringInterval {
		weigeringStil++
		return
	}
	extra := ""
	if weigeringStil > 0 {
		extra = fmt.Sprintf(" (en %d eerdere weigeringen niet gelogd)", weigeringStil)
	}
	weigeringLaatst, weigeringStil = nu, 0
	fmt.Printf("WARN: instantiebewijs geweigerd op %q: %q%s\n", pad, err.Error(), extra)
}

// CentraalOriginToegestaan: is dit de origin van de Studio van een vertrouwde instantie? Alleen
// als er ook instanties zijn; de vergelijking is exact (schema, host en poort).
func CentraalOriginToegestaan(origin string) bool {
	origin = strings.TrimRight(strings.TrimSpace(origin), "/")
	if origin == "" {
		return false
	}
	if instanties, err := huidigeInstanties(); err != nil || len(instanties) == 0 {
		return false
	}
	for _, o := range strings.Split(os.Getenv(CentraalOriginsEnv), ",") {
		if strings.EqualFold(strings.TrimRight(strings.TrimSpace(o), "/"), origin) {
			return true
		}
	}
	return false
}

// BeschrijfInstanties is de opstartregel: welke instanties deze centrale vertrouwt, of wat er
// ontbreekt. Leeg als CENTRAAL_INSTANTIES niet gezet is.
func BeschrijfInstanties() string {
	if strings.TrimSpace(os.Getenv(InstantiesEnv)) == "" {
		return ""
	}
	instanties, err := huidigeInstanties()
	if err != nil {
		return fmt.Sprintf("FOUT: %v — geen enkele instantie wordt vertrouwd", err)
	}
	if normaliseerCentrale(os.Getenv(CentraalEigenURLEnv)) == "" {
		return fmt.Sprintf("FOUT: %s is gezet maar %s niet — geen enkel instantiebewijs wordt aanvaard", InstantiesEnv, CentraalEigenURLEnv)
	}
	var delen []string
	for naam, i := range instanties {
		delen = append(delen, fmt.Sprintf("%s (hooguit %s)", naam, i.Plafond))
	}
	sort.Strings(delen)
	return fmt.Sprintf("centrale voor de instanties: %s; eigen adres %s", strings.Join(delen, ", "), normaliseerCentrale(os.Getenv(CentraalEigenURLEnv)))
}

// InstantieOverzicht: een vertrouwde instantie zonder haar sleutel, voor het beheerscherm.
type InstantieOverzicht struct {
	Naam    string `json:"naam"`
	Plafond string `json:"plafond"`
}

// OverzichtInstanties geeft de vertrouwde instanties op naam (zonder sleutels), het eigen adres
// en de laagste Studio-versie die mag schrijven. Een fout betekent: CENTRAAL_INSTANTIES is
// ongeldig en geen enkele instantie wordt vertrouwd.
func OverzichtInstanties() (instanties []InstantieOverzicht, eigenURL, minStudio string, err error) {
	alle, err := huidigeInstanties()
	eigenURL = normaliseerCentrale(os.Getenv(CentraalEigenURLEnv))
	minStudio = MinStudio()
	if err != nil {
		return nil, eigenURL, minStudio, err
	}
	instanties = make([]InstantieOverzicht, 0, len(alle))
	for naam, i := range alle {
		instanties = append(instanties, InstantieOverzicht{Naam: naam, Plafond: i.Plafond})
	}
	sort.Slice(instanties, func(a, b int) bool { return instanties[a].Naam < instanties[b].Naam })
	return instanties, eigenURL, minStudio, nil
}
