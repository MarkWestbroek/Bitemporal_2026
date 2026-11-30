// instantiesleutel — hulpprogramma voor het instantiebewijs (plan "Centrale server — openen en
// branchen vanaf elke instantie"; middleware/instantiebewijs.go).
//
//	go run ./cmd/instantiesleutel maak
//	    maakt een sleutelpaar. De geheime sleutel hoort bij de instantie (INSTANTIE_SLEUTEL, in
//	    het geheimenbeheer, nooit in de repo); de publieke sleutel geef je aan de beheerder van
//	    de centrale voor CENTRAAL_INSTANTIES.
//
//	INSTANTIE_SLEUTEL=… go run ./cmd/instantiesleutel bewijs -instantie pf -gebruiker anna \
//	    -rol modelleur -centrale https://centrale.voorbeeld.nl
//	    maakt met de hand een bewijs (vijf minuten geldig), om een centrale te beproeven:
//	    curl -H "Authorization: Bearer <bewijs>" https://centrale.voorbeeld.nl/api/studio/projecten
//
// De geheime sleutel komt alleen uit de omgeving, niet van de opdrachtregel (die staat in de
// shell-historie en de proceslijst).
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
)

const sleutelEnv = "INSTANTIE_SLEUTEL"

func main() {
	if len(os.Args) < 2 {
		stop("gebruik: instantiesleutel maak | bewijs -instantie … -gebruiker … -rol … -centrale …")
	}
	switch os.Args[1] {
	case "maak":
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			stop(err.Error())
		}
		fmt.Println("Geheim, voor de instantie zelf (geheimenbeheer):")
		fmt.Printf("  %s=%s\n", sleutelEnv, base64.RawURLEncoding.EncodeToString(priv.Seed()))
		fmt.Println("Publiek, voor de beheerder van de centrale (vul naam en plafond in):")
		fmt.Printf("  %s=\"<instantie>=%s:<lezer|modelleur|ontwerper>\"\n", middleware.InstantiesEnv, base64.RawURLEncoding.EncodeToString(pub))
	case "bewijs":
		fs := flag.NewFlagSet("bewijs", flag.ExitOnError)
		instantie := fs.String("instantie", "", "naam van de instantie, bv. pf")
		gebruiker := fs.String("gebruiker", "", "gebruikersnaam op de instantie")
		rol := fs.String("rol", "lezer", "rol op de instantie")
		centrale := fs.String("centrale", "", "adres van de centrale (haar CENTRAAL_EIGEN_URL)")
		_ = fs.Parse(os.Args[2:])
		zaad, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(os.Getenv(sleutelEnv)))
		if err != nil || len(zaad) != ed25519.SeedSize {
			stop(sleutelEnv + " ontbreekt of is geen sleutel van 'instantiesleutel maak'")
		}
		bewijs, err := middleware.MaakInstantiebewijs(ed25519.NewKeyFromSeed(zaad), *instantie, *gebruiker, *rol, *centrale, time.Now(), 5*time.Minute)
		if err != nil {
			stop(err.Error())
		}
		fmt.Println(bewijs)
	default:
		stop("onbekende opdracht " + os.Args[1])
	}
}

func stop(melding string) {
	fmt.Fprintln(os.Stderr, melding)
	os.Exit(2)
}
