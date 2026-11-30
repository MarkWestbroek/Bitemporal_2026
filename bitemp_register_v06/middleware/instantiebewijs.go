package middleware

// instantiebewijs.go — een instantie staat in voor haar gebruikers op de centrale server
// (plan "Centrale server — openen en branchen vanaf elke instantie", 30-11-2026, stap 1).
//
// Er zijn meerdere Omnium-instanties (app, pf, Fundament). De centrale (app) bewaart de
// gedeelde modellen. Een gebruiker van een andere instantie krijgt op de centrale geen tweede
// account: zijn eigen instantie geeft een kort geldig, ondertekend bewijs af ("dit is anna van
// pf, rol modelleur"), en de centrale vertrouwt dat omdat zij de publieke sleutel van pf kent.
//
// Op de centrale heet die gebruiker `anna@pf`. Een '@' mag niet in een gewone gebruikersnaam,
// dus zo'n naam botst nooit met een lokaal account.
//
// Het bewijs is een JWT met een Ed25519-handtekening (EdDSA), met het voorvoegsel `omi_` zodat
// de middleware het van een persoonlijk token (`omt_`) onderscheidt:
//
//	iss  de naam van de instantie, bv. "pf"
//	sub  de gebruikersnaam op die instantie, bv. "anna"
//	aud  het adres van de centrale; een bewijs voor de ene server werkt niet op een andere
//	rol  de rol op de eigen instantie
//	iat, exp  hooguit InstantiebewijsMaxGeldig uit elkaar
//
// De centrale kent de instanties uit de omgevingsvariabele CENTRAAL_INSTANTIES:
//
//	CENTRAAL_INSTANTIES="pf=<publieke sleutel>:modelleur;fundament=<publieke sleutel>:lezer"
//
// De sleutel is base64url zonder opvulling (32 bytes). De rol achter de dubbele punt is het
// plafond van die instantie: een lokale beheerder kan iedereen elke naam en rol geven, dus de
// centrale topt de rol af. Het plafond is hooguit ontwerper; bouwer en beheerder bestaan op de
// centrale alleen als eigen account. Een fout in de waarde maakt de hele lijst ongeldig: dan
// vertrouwt de centrale geen enkele instantie (fail-closed).
//
// Dit bestand bevat alleen zuivere functies. De routes en de middleware die ze gebruiken komen
// in stap 2 en 3 van het plan; tot dan verandert er niets aan het gedrag van de server.

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// InstantiebewijsVoorvoegsel herkent een instantiebewijs in de Authorization-header.
const InstantiebewijsVoorvoegsel = "omi_"

// InstantiesEnv is de omgevingsvariabele op de centrale met de vertrouwde instanties.
const InstantiesEnv = "CENTRAAL_INSTANTIES"

// InstantiebewijsMaxGeldig: langer geldig weigert de centrale. Het bewijs is niet in te
// trekken, dus het moet kort leven; de Studio vraagt op tijd een nieuw.
const InstantiebewijsMaxGeldig = 10 * time.Minute

// instantiebewijsSpeling vangt een klokverschil tussen de instantie en de centrale op.
const instantiebewijsSpeling = 30 * time.Second

// hoogstePlafond: de hoogste rol die een instantie op de centrale kan krijgen.
const hoogstePlafond = "ontwerper"

var (
	instantiePatroon = regexp.MustCompile(`^[a-z][a-z0-9-]{1,31}$`)
	// instantieNaamPatroon: een gebruikersnaam zoals de uitnodiging hem toestaat
	// (gebruikers/uitnodiging.go); dus zonder '@'.
	instantieNaamPatroon = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$`)
)

// VertrouwdeInstantie: een instantie die de centrale kent.
type VertrouwdeInstantie struct {
	Instantie string
	Sleutel   ed25519.PublicKey
	Plafond   string // hoogste rol voor gebruikers van deze instantie
}

// InstantieIdentiteit: wie er volgens een geldig bewijs aanklopt.
type InstantieIdentiteit struct {
	Instantie      string
	Gebruikersnaam string // op de eigen instantie
	Subject        string // op de centrale: naam@instantie
	Rol            string // al afgetopt op het plafond van de instantie
}

type instantieClaims struct {
	jwt.RegisteredClaims
	Rol string `json:"rol"`
}

// CentraalSubject: de naam van een gebruiker van een andere instantie op de centrale.
func CentraalSubject(gebruikersnaam, instantie string) string {
	return gebruikersnaam + "@" + instantie
}

// SplitsCentraalSubject: "anna@pf" → ("anna", "pf", true). Een gewone gebruikersnaam geeft false.
func SplitsCentraalSubject(subject string) (gebruikersnaam, instantie string, ok bool) {
	naam, org, gevonden := strings.Cut(subject, "@")
	if !gevonden || !instantieNaamPatroon.MatchString(naam) || !instantiePatroon.MatchString(org) {
		return "", "", false
	}
	return naam, org, true
}

// IsCentraalSubject: heeft deze naam de vorm naam@instantie? Een e-mailadres als gebruikersnaam
// valt er niet onder zolang het domein een punt heeft (een instantienaam heeft geen punt).
func IsCentraalSubject(naam string) bool {
	_, _, ok := SplitsCentraalSubject(naam)
	return ok
}

// AftoppenRol: de laagste van rol en plafond (onbekende rol = geen rol).
func AftoppenRol(rol, plafond string) string {
	if RolNiveau(rol) == 0 || RolNiveau(plafond) == 0 {
		return ""
	}
	if RolNiveau(rol) > RolNiveau(plafond) {
		return ToekenbareNaam(plafond)
	}
	return ToekenbareNaam(rol)
}

// normaliseerCentrale: adressen vergelijken zonder schuine streep aan het eind en zonder
// verschil in hoofdletters.
func normaliseerCentrale(url string) string {
	return strings.ToLower(strings.TrimRight(strings.TrimSpace(url), "/"))
}

// ParseVertrouwdeInstanties leest de waarde van CENTRAAL_INSTANTIES: naam → instantie.
// Een lege waarde geeft een lege lijst. Elke fout maakt de hele lijst ongeldig.
func ParseVertrouwdeInstanties(waarde string) (map[string]VertrouwdeInstantie, error) {
	uit := map[string]VertrouwdeInstantie{}
	for _, deel := range strings.Split(waarde, ";") {
		deel = strings.TrimSpace(deel)
		if deel == "" {
			continue
		}
		org, rest, ok := strings.Cut(deel, "=")
		org = strings.TrimSpace(org)
		if !ok || !instantiePatroon.MatchString(org) {
			return nil, fmt.Errorf("%s: %q is geen 'instantie=sleutel:plafond' (instantie: kleine letters, cijfers, -)", InstantiesEnv, deel)
		}
		if _, dubbel := uit[org]; dubbel {
			return nil, fmt.Errorf("%s: instantie %q staat er twee keer in", InstantiesEnv, org)
		}
		sleutelTekst, plafond, ok := strings.Cut(rest, ":")
		plafond = strings.TrimSpace(plafond)
		if !ok || plafond == "" {
			return nil, fmt.Errorf("%s: instantie %q heeft geen plafond (':lezer', ':modelleur' of ':ontwerper')", InstantiesEnv, org)
		}
		if n := RolNiveau(plafond); n == 0 || n > RolNiveau(hoogstePlafond) {
			return nil, fmt.Errorf("%s: plafond %q van instantie %q is geen lezer, modelleur of ontwerper", InstantiesEnv, plafond, org)
		}
		sleutel, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(sleutelTekst))
		if err != nil || len(sleutel) != ed25519.PublicKeySize {
			return nil, fmt.Errorf("%s: de sleutel van instantie %q is geen Ed25519-sleutel (32 bytes, base64url zonder opvulling)", InstantiesEnv, org)
		}
		uit[org] = VertrouwdeInstantie{Instantie: org, Sleutel: ed25519.PublicKey(sleutel), Plafond: ToekenbareNaam(plafond)}
	}
	return uit, nil
}

// MaakInstantiebewijs ondertekent een bewijs voor één gebruiker (aan de kant van de instantie).
func MaakInstantiebewijs(sleutel ed25519.PrivateKey, instantie, gebruikersnaam, rol, centrale string, nu time.Time, geldig time.Duration) (string, error) {
	switch {
	case len(sleutel) != ed25519.PrivateKeySize:
		return "", errors.New("instantiebewijs: geen geldige Ed25519-sleutel")
	case !instantiePatroon.MatchString(instantie):
		return "", fmt.Errorf("instantiebewijs: ongeldige instantie %q", instantie)
	case !instantieNaamPatroon.MatchString(gebruikersnaam):
		return "", fmt.Errorf("instantiebewijs: ongeldige gebruikersnaam %q", gebruikersnaam)
	case RolNiveau(rol) == 0:
		return "", fmt.Errorf("instantiebewijs: onbekende rol %q", rol)
	case normaliseerCentrale(centrale) == "":
		return "", errors.New("instantiebewijs: geen adres van de centrale")
	case geldig <= 0 || geldig > InstantiebewijsMaxGeldig:
		return "", fmt.Errorf("instantiebewijs: geldigheid moet tussen 0 en %s liggen", InstantiebewijsMaxGeldig)
	}
	claims := instantieClaims{
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    instantie,
			Subject:   gebruikersnaam,
			Audience:  jwt.ClaimStrings{normaliseerCentrale(centrale)},
			IssuedAt:  jwt.NewNumericDate(nu),
			ExpiresAt: jwt.NewNumericDate(nu.Add(geldig)),
		},
		Rol: ToekenbareNaam(rol),
	}
	ondertekend, err := jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims).SignedString(sleutel)
	if err != nil {
		return "", fmt.Errorf("instantiebewijs ondertekenen: %w", err)
	}
	return InstantiebewijsVoorvoegsel + ondertekend, nil
}

// LeesInstantiebewijs controleert een bewijs (aan de kant van de centrale): handtekening van een
// vertrouwde instantie, bedoeld voor deze centrale, niet verlopen en niet te lang geldig. De
// rol in het antwoord is afgetopt op het plafond van de instantie.
func LeesInstantiebewijs(bewijs string, vertrouwd map[string]VertrouwdeInstantie, centrale string, nu time.Time) (*InstantieIdentiteit, error) {
	if !strings.HasPrefix(bewijs, InstantiebewijsVoorvoegsel) {
		return nil, errors.New("geen instantiebewijs")
	}
	doel := normaliseerCentrale(centrale)
	if doel == "" {
		return nil, errors.New("deze server kent haar eigen adres niet")
	}
	var instantie VertrouwdeInstantie
	claims := &instantieClaims{}
	_, err := jwt.NewParser(
		jwt.WithValidMethods([]string{jwt.SigningMethodEdDSA.Alg()}),
		jwt.WithAudience(doel),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(instantiebewijsSpeling),
		jwt.WithTimeFunc(func() time.Time { return nu }),
	).ParseWithClaims(strings.TrimPrefix(bewijs, InstantiebewijsVoorvoegsel), claims, func(t *jwt.Token) (any, error) {
		v, ok := vertrouwd[claims.Issuer]
		if !ok {
			return nil, fmt.Errorf("onbekende instantie %q", claims.Issuer)
		}
		instantie = v
		return v.Sleutel, nil
	})
	if err != nil {
		return nil, fmt.Errorf("instantiebewijs ongeldig: %w", err)
	}
	if claims.IssuedAt == nil || claims.ExpiresAt.Sub(claims.IssuedAt.Time) > InstantiebewijsMaxGeldig {
		return nil, fmt.Errorf("instantiebewijs ongeldig: langer geldig dan %s", InstantiebewijsMaxGeldig)
	}
	if !instantieNaamPatroon.MatchString(claims.Subject) {
		return nil, errors.New("instantiebewijs ongeldig: geen geldige gebruikersnaam")
	}
	rol := AftoppenRol(claims.Rol, instantie.Plafond)
	if rol == "" {
		return nil, fmt.Errorf("instantiebewijs ongeldig: onbekende rol %q", claims.Rol)
	}
	return &InstantieIdentiteit{
		Instantie:      instantie.Instantie,
		Gebruikersnaam: claims.Subject,
		Subject:        CentraalSubject(claims.Subject, instantie.Instantie),
		Rol:            rol,
	}, nil
}
