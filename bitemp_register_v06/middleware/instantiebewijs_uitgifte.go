package middleware

// instantiebewijs_uitgifte.go — een instantie geeft een instantiebewijs af (plan "Centrale
// server — openen en branchen vanaf elke instantie", stap 3).
//
// Dit is de andere kant van instantiebewijs_toegang.go: daar aanvaardt de centrale een bewijs,
// hier maakt een instantie (pf, Fundament) er een voor een eigen gebruiker. Wie een bewijs
// krijgt, beslist de instantie zelf (gebruikers/centraal.go: de permissie "mag naar de centrale").
//
// Configuratie op de instantie (alle drie nodig; anders geeft zij geen bewijs af):
//
//	INSTANTIE_NAAM     de naam waaronder de centrale deze instantie kent, bv. "pf"
//	INSTANTIE_SLEUTEL  de geheime sleutel van `instantiesleutel maak` (geheimenbeheer, nooit
//	                   in de repo); de centrale heeft de publieke helft in CENTRAAL_INSTANTIES
//	CENTRAAL_URL       het adres van de centrale (zonder /api); moet gelijk zijn aan de
//	                   CENTRAAL_EIGEN_URL van de centrale, want het bewijs is eraan gebonden
//
// De centrale zelf (app) zet INSTANTIE_NAAM niet: haar gebruikers zijn daar lokaal.

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"
)

const (
	// InstantieNaamEnv: de naam van deze instantie op de centrale.
	InstantieNaamEnv = "INSTANTIE_NAAM"
	// InstantieSleutelEnv: de geheime sleutel van deze instantie.
	InstantieSleutelEnv = "INSTANTIE_SLEUTEL"
	// CentraleURLEnv: het adres van de centrale (ook gebruikt door handlers/studio_centraal.go).
	CentraleURLEnv = "CENTRAAL_URL"
)

// InstantiebewijsGeldig: zo lang leeft een bewijs dat de instantie afgeeft. Korter dan
// InstantiebewijsMaxGeldig; de Studio vraagt op tijd een nieuw.
const InstantiebewijsGeldig = 5 * time.Minute

// LeesInstantieSleutel leest de geheime sleutel zoals `instantiesleutel maak` hem afdrukt
// (het zaad van 32 bytes, base64url zonder opvulling). De fout noemt de waarde niet.
func LeesInstantieSleutel(waarde string) (ed25519.PrivateKey, error) {
	zaad, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(waarde))
	if err != nil || len(zaad) != ed25519.SeedSize {
		return nil, errors.New(InstantieSleutelEnv + " ontbreekt of is geen sleutel van het hulpprogramma instantiesleutel")
	}
	return ed25519.NewKeyFromSeed(zaad), nil
}

// Uitgifte: waarmee deze instantie een bewijs afgeeft.
type Uitgifte struct {
	Instantie string // naam op de centrale
	Centrale  string // adres van de centrale, genormaliseerd
	sleutel   ed25519.PrivateKey
}

// LeesUitgifte maakt een Uitgifte uit de drie waarden. Geeft (nil, nil) als de naam leeg is:
// deze server is dan geen instantie van een centrale. Een naam zonder de rest, of een ongeldige
// waarde, is een fout: dan wordt geen bewijs afgegeven. Zuiver.
func LeesUitgifte(naam, sleutel, centrale string) (*Uitgifte, error) {
	naam = strings.TrimSpace(naam)
	if naam == "" {
		return nil, nil
	}
	if !instantiePatroon.MatchString(naam) {
		return nil, fmt.Errorf("%s %q is geen geldige naam (kleine letters, cijfers, koppeltekens)", InstantieNaamEnv, naam)
	}
	adres := normaliseerCentrale(centrale)
	if adres == "" {
		return nil, fmt.Errorf("%s is gezet maar %s niet", InstantieNaamEnv, CentraleURLEnv)
	}
	if strings.TrimSpace(sleutel) == "" {
		return nil, fmt.Errorf("%s is gezet maar %s niet", InstantieNaamEnv, InstantieSleutelEnv)
	}
	priv, err := LeesInstantieSleutel(sleutel)
	if err != nil {
		return nil, err
	}
	return &Uitgifte{Instantie: naam, Centrale: adres, sleutel: priv}, nil
}

// HuidigeUitgifte leest de configuratie uit de omgeving (zie LeesUitgifte).
func HuidigeUitgifte() (*Uitgifte, error) {
	return LeesUitgifte(os.Getenv(InstantieNaamEnv), os.Getenv(InstantieSleutelEnv), os.Getenv(CentraleURLEnv))
}

// Bewijs maakt een instantiebewijs voor een gebruiker van deze instantie en geeft terug tot
// wanneer het geldt. De aanroeper heeft al vastgesteld dat de gebruiker naar de centrale mag.
func (u *Uitgifte) Bewijs(gebruikersnaam, rol string, nu time.Time) (string, time.Time, error) {
	bewijs, err := MaakInstantiebewijs(u.sleutel, u.Instantie, gebruikersnaam, rol, u.Centrale, nu, InstantiebewijsGeldig)
	if err != nil {
		return "", time.Time{}, err
	}
	return bewijs, nu.Add(InstantiebewijsGeldig), nil
}

// PubliekeSleutel: de publieke helft, zoals de centrale hem in CENTRAAL_INSTANTIES verwacht.
func (u *Uitgifte) PubliekeSleutel() string {
	return base64.RawURLEncoding.EncodeToString(u.sleutel.Public().(ed25519.PublicKey))
}

// BeschrijfUitgifte is de opstartregel: als welke instantie deze server bewijzen afgeeft, of
// wat er ontbreekt. Leeg als INSTANTIE_NAAM niet gezet is. De publieke sleutel staat erbij,
// zodat de beheerder hem kan vergelijken met wat de centrale kent.
func BeschrijfUitgifte() string {
	u, err := HuidigeUitgifte()
	if err != nil {
		return fmt.Sprintf("FOUT: %v — deze instantie geeft geen instantiebewijs af", err)
	}
	if u == nil {
		return ""
	}
	return fmt.Sprintf("instantie %s van de centrale %s (publieke sleutel %s)", u.Instantie, u.Centrale, u.PubliekeSleutel())
}
