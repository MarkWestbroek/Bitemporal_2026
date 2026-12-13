package pep

// standaardbeleid.go — toegangsbeleid dat in elke image zit (besluit Mark 13-12-2026).
//
// Beleid dat bij een systeemdomein hoort, gaat mee met dat domein: zoals `simulatie` in het
// standaardpakket van de rebuild zit, zit "Simulatie volgt het project" hier. Elke bundel in
// standaardbeleid/ (*.bundel.json, omnium-toegangsbundel/1) geldt alleen binnen zijn eigen
// reikwijdte; een eigen beleid van de server (TOEGANG_BUNDEL) geldt ernaast
// (toegang.Combineer). De bron van elke bundel (.toegangsspraak) staat ernaast; compileren:
// zie standaardbeleid/README.md.

import (
	"embed"
	"fmt"
	"io/fs"
	"sort"
	"strings"
	"sync"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
)

//go:embed standaardbeleid
var standaardbeleidFS embed.FS

var (
	standaardOnce  sync.Once
	standaardLijst []*toegang.Bundel
	standaardFout  error
)

// standaardbeleidVoorDezeServer: het ingebouwde beleid, behalve zonder AUTH_ENABLED. Zonder
// inloggen (lokale ontwikkeling) mag iedereen alles, net als bij de projectrechten
// (besluitProjectRecht); het ingebouwde beleid zou dan elke aanvraag als anoniem weigeren.
func standaardbeleidVoorDezeServer() ([]*toegang.Bundel, error) {
	if !middleware.IsAuthEnabled() {
		return nil, nil
	}
	return laadStandaardbeleid()
}

// laadStandaardbeleid leest de ingebouwde bundels (één keer), gesorteerd op bestandsnaam.
func laadStandaardbeleid() ([]*toegang.Bundel, error) {
	standaardOnce.Do(func() {
		namen, err := fs.Glob(standaardbeleidFS, "standaardbeleid/*.bundel.json")
		if err != nil {
			standaardFout = err
			return
		}
		sort.Strings(namen)
		for _, n := range namen {
			data, err := standaardbeleidFS.ReadFile(n)
			if err != nil {
				standaardFout = err
				return
			}
			b, err := toegang.LaadBundel(data)
			if err != nil {
				standaardFout = fmt.Errorf("%s: %w", strings.TrimPrefix(n, "standaardbeleid/"), err)
				return
			}
			standaardLijst = append(standaardLijst, b)
		}
	})
	return standaardLijst, standaardFout
}
