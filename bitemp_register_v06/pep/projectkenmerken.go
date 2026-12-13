package pep

// projectkenmerken.go — de projectrechten van de aanvrager als kenmerken (plan "Simulaties
// bewaren in het register" §4b, besluit Mark 12-12-2026: rechten op het project gelden voor zijn
// scenario's en runs).
//
// Kenmerken (namen zoals in Toegangsspraak, één samengesteld woord):
//
//	leesprojecten     projecten waarop de aanvrager minstens lezen mag
//	schrijfprojecten  minstens schrijven
//	beheerprojecten   beheren
//
// Een regel als "als het project van de betrokkene een van de leesprojecten van de aanvrager is"
// wordt zo een vergelijking met een lijst (residu: `project IN (…)`), geen opzoeking per record.
// De lijsten komen uit de projectrechten van de Studio (handlers/studio_project_toegang.go, via
// ZetProjectKenmerkenResolver; package pep kent handlers niet) en worden per gebruiker kort
// gecachet, zoals de stand van een gebruiker (middleware/gebruiker_stand.go).

import (
	"context"
	"log"
	"sync"
	"time"
)

// Namen van de kenmerken.
const (
	KenmerkLeesprojecten    = "leesprojecten"
	KenmerkSchrijfprojecten = "schrijfprojecten"
	KenmerkBeheerprojecten  = "beheerprojecten"
)

// ProjectKenmerkenResolver geeft de kenmerken hierboven voor een gebruiker met deze rol.
type ProjectKenmerkenResolver func(ctx context.Context, gebruiker, rol string) (map[string][]string, error)

// ProjectKenmerkenCacheDuur: zo lang wordt een opgezochte lijst hergebruikt. Een nieuw recht op
// een project werkt dus binnen deze tijd.
const ProjectKenmerkenCacheDuur = 30 * time.Second

var (
	pkMu       sync.RWMutex
	pkResolver ProjectKenmerkenResolver
	pkCache    = map[string]gecachteKenmerken{}
)

type gecachteKenmerken struct {
	k   map[string][]string
	tot time.Time
}

// ZetProjectKenmerkenResolver registreert de opzoekfunctie (main.go). Zonder resolver heeft de
// aanvrager geen projectkenmerken, en geeft een regel die ze vraagt dus niets.
func ZetProjectKenmerkenResolver(r ProjectKenmerkenResolver) {
	pkMu.Lock()
	defer pkMu.Unlock()
	pkResolver = r
	pkCache = map[string]gecachteKenmerken{}
}

// VergeetProjectKenmerken wist de cache, bv. na een wijziging van projectrechten.
func VergeetProjectKenmerken() {
	pkMu.Lock()
	defer pkMu.Unlock()
	pkCache = map[string]gecachteKenmerken{}
}

// projectKenmerken zoekt de kenmerken op (gecachet). Een fout bij het opzoeken geeft geen
// kenmerken (fail-closed: de regels die ze vragen gelden dan niet) en een logregel.
func projectKenmerken(ctx context.Context, gebruiker, rol string) map[string][]string {
	if gebruiker == "" {
		return nil
	}
	sleutel := gebruiker + "\x00" + rol
	pkMu.RLock()
	r := pkResolver
	c, ok := pkCache[sleutel]
	pkMu.RUnlock()
	if r == nil {
		return nil
	}
	if ok && time.Now().Before(c.tot) {
		return c.k
	}
	k, err := r(ctx, gebruiker, rol)
	if err != nil {
		log.Printf("toegang: projectrechten van %q opzoeken mislukt: %v", gebruiker, err)
		return nil
	}
	pkMu.Lock()
	pkCache[sleutel] = gecachteKenmerken{k: k, tot: time.Now().Add(ProjectKenmerkenCacheDuur)}
	pkMu.Unlock()
	return k
}
