// Package pep is de PEP (Policy Enforcement Point) op het leespad: het dwingt de beslissingen
// van de PDP (package toegang) af in de antwoorden van de API.
//
// Plan: docs/plans/"2026-10-12 Toegang op beleid — PAP, PDP en PEP (plan).md", fase 1b.
//
// Schakelaar: TOEGANG_BUNDEL=<pad naar een gecompileerde beleidsbundel>. Zonder die variabele
// doet de PEP niets en gedraagt de API zich als voorheen (LEESTOEGANG blijft dan bepalend).
// Met een bundel:
//   - leest de PEP het subject uit de JWT-claims (anoniem zonder geldige cookie);
//   - weigert hij een leesverzoek met 403 als het subject van dat type zeker niets mag zien;
//   - snoeit hij elk record tot de velden die het subject mag bekijken, per veld, met de
//     gegevens van het record zelf als "betrokkene" voor voorwaarden;
//   - laat hij records weg waarvan niets zichtbaar overblijft (detail: 404).
//
// Beleidspaden zijn de veldpaden van de Studio (modelpicker/veldenlijst.js): entiteit +
// jsonRolnaam-keten + JSON-veldnaam. In een /full-antwoord valt het Hub+_Data-niveau `data`
// daarbij weg, en technische sleutels (id, opvoer, afvoer, rel_id, versie, *_id) zijn geen
// beleidspaden: zij gaan mee met de inhoud waar ze bij horen.
package pep

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/gin-gonic/gin"
)

// actief: het beleid dat de PEP toepast — het ingebouwde standaardbeleid (standaardbeleid.go)
// samen met het beleid van deze server (TOEGANG_BUNDEL), elk voor zijn eigen typen
// (toegang.Combineer). instantie: alleen dat van de server; nil = geen eigen beleid.
var (
	actief    atomic.Pointer[toegang.Bundel]
	instantie atomic.Pointer[toegang.Bundel]
)

// Init laadt het ingebouwde standaardbeleid en de bundel uit TOEGANG_BUNDEL (indien gezet).
// Een fout is fataal voor de aanroeper: met een kapotte bundel open draaien zou het beleid
// stilzwijgend negeren.
func Init() error {
	standaard, err := standaardbeleidVoorDezeServer()
	if err != nil {
		return fmt.Errorf("ingebouwd toegangsbeleid: %w", err)
	}
	var eigen *toegang.Bundel
	if pad := strings.TrimSpace(os.Getenv("TOEGANG_BUNDEL")); pad != "" {
		data, err := os.ReadFile(pad)
		if err != nil {
			return fmt.Errorf("TOEGANG_BUNDEL %q: %w", pad, err)
		}
		if eigen, err = toegang.LaadBundel(data); err != nil {
			return fmt.Errorf("TOEGANG_BUNDEL %q: %w", pad, err)
		}
	} else {
		fmt.Println("toegang: geen TOEGANG_BUNDEL — alleen het ingebouwde beleid")
	}
	zet(eigen, standaard)
	for _, b := range append(standaard, eigen) {
		if b == nil {
			continue
		}
		fmt.Printf("toegang: beleid %q actief (%d regels, standaard %s, conflict %s, reikwijdte %s)\n",
			b.Beleid.Naam, len(b.Regels), b.Standaard, b.Conflict, strings.Join(b.Typen(), ", "))
	}
	return nil
}

// zet maakt het actieve beleid: het ingebouwde beleid eerst (een type dat het expliciet noemt,
// valt eronder, ook als de server een beleid voor het hele register heeft), dan dat van de server.
func zet(eigen *toegang.Bundel, standaard []*toegang.Bundel) {
	instantie.Store(eigen)
	delen := append([]*toegang.Bundel{}, standaard...)
	actief.Store(toegang.Combineer(append(delen, eigen)...))
}

// Actief geeft de actieve bundel, of nil als de PEP uit staat.
func Actief() *toegang.Bundel { return actief.Load() }

// ActiefVoor geeft de actieve bundel als dit type onder een beleid valt, anders nil. Handlers
// gebruiken dit in plaats van Actief: een type buiten elke reikwijdte gaat dan precies zoals
// zonder beleid (geen omzetting naar JSON, geen snoeien, selectief laden in GraphQL). Nodig
// sinds er altijd ingebouwd beleid is (13-12-2026).
func ActiefVoor(meta model.TypeMeta) *toegang.Bundel {
	b := actief.Load()
	if b == nil {
		return nil
	}
	sleutel := Prefix(meta)
	if sleutel == "" {
		sleutel = meta.Typenaam
	}
	if !b.Omvat(sleutel) {
		return nil
	}
	return b
}

// Instantiebeleid geeft het beleid van deze server (TOEGANG_BUNDEL), zonder het ingebouwde.
func Instantiebeleid() *toegang.Bundel { return instantie.Load() }

// ZetBundel vervangt het beleid van de server (nil = geen); het ingebouwde beleid blijft. Voor
// tests en, later, publiceren vanuit de Studio zonder herstart.
func ZetBundel(b *toegang.Bundel) {
	standaard, _ := standaardbeleidVoorDezeServer()
	zet(b, standaard)
}

// ZetAlleenBundel vervangt het hele actieve beleid door b, zonder het ingebouwde (tests die
// één beleid op zichzelf toetsen).
func ZetAlleenBundel(b *toegang.Bundel) {
	instantie.Store(b)
	actief.Store(b)
}

// SubjectUit leidt het subject af uit de JWT-claims. Voorlopig (besluit Mark 12-10) alleen
// gebruiker of anoniem; kenmerken: rol (met hiërarchie) en gebruikersnaam.
func SubjectUit(c *gin.Context) toegang.Subject {
	return subjectUitClaims(c.Request.Context(), middleware.GetClaims(c))
}

// SubjectUitContext: idem uit een request-context (de JWT-middleware zet de claims daar ook
// in; GraphQL krijgt alleen de context).
func SubjectUitContext(ctx context.Context) toegang.Subject {
	return subjectUitClaims(ctx, middleware.ClaimsUitContext(ctx))
}

func subjectUitClaims(ctx context.Context, claims *middleware.JWTClaims) toegang.Subject {
	if claims == nil {
		return toegang.Subject{Anoniem: true}
	}
	// Een hogere rol heeft de lagere rollen ook (rangorde en aliassen: middleware/rollen.go),
	// zodat beleid op "viewer" ook voor een admin of bouwer geldt.
	rollen := middleware.RollenTotEnMet(strings.ToLower(claims.Rol))
	k := map[string][]string{"rol": rollen}
	if claims.Gebruikersnaam != "" {
		k["gebruikersnaam"] = []string{claims.Gebruikersnaam}
	}
	for naam, w := range projectKenmerken(ctx, claims.Gebruikersnaam, claims.Rol) {
		k[naam] = w
	}
	return toegang.Subject{Kenmerken: k}
}

// verzoekUit bouwt de basis van een leesverzoek. Het peilmoment voor de geldigheid van het
// beleid is "nu"; het formele peiltijdstip van de query (?peiltijdstip=) gaat over de data,
// niet over welk beleid nu geldt.
func verzoekUit(c *gin.Context) toegang.Verzoek {
	return toegang.Verzoek{Subject: SubjectUit(c), Handeling: "bekijken", Peilmoment: time.Now(), Aanvraag: AanvraagUitHeaders(c.Request.Header)}
}

func verzoekUitContext(ctx context.Context) toegang.Verzoek {
	a, _ := ctx.Value(aanvraagSleutel{}).(map[string]any)
	return toegang.Verzoek{Subject: SubjectUitContext(ctx), Handeling: "bekijken", Peilmoment: time.Now(), Aanvraag: a}
}

// DoelHeader draagt het doel van de aanvraag (besluit Mark 20-11-2026): de waarde voor
// "het doel van de aanvraag" in een voorwaarde en voor de binding van `Doel:` in de kop van een
// beleid (bundel.js, metDoelbinding). Dezelfde spelling als in het beleid ("schuldhulpverlening");
// de PDP vergelijkt tekst zonder hoofdletters en randspaties. Niet-ASCII mag procent-gecodeerd
// (RFC 3986), zoals in een URL. Zonder header is het doel onbekend: een toestemming die het
// vraagt telt dan niet, een verbod dat het noemt geldt wel (drieweg, toegang/residu.go).
const DoelHeader = "X-Omnium-Doel"

type aanvraagSleutel struct{}

// AanvraagUitHeaders leest de kenmerken van de aanvraag uit de headers (nu alleen het doel);
// nil als er geen zijn.
func AanvraagUitHeaders(h http.Header) map[string]any {
	doel := strings.TrimSpace(h.Get(DoelHeader))
	if doel == "" {
		return nil
	}
	if strings.Contains(doel, "%") {
		if ontcijferd, err := url.PathUnescape(doel); err == nil {
			doel = strings.TrimSpace(ontcijferd)
		}
	}
	return map[string]any{"doel": doel}
}

// MetAanvraag zet de kenmerken van de aanvraag uit de headers in de context, voor de paden die
// alleen een context krijgen (GraphQL: dynql/handler.go).
func MetAanvraag(ctx context.Context, h http.Header) context.Context {
	a := AanvraagUitHeaders(h)
	if a == nil {
		return ctx
	}
	return context.WithValue(ctx, aanvraagSleutel{}, a)
}

// Weiger schrijft het 403-antwoord van de PEP.
func Weiger(c *gin.Context) {
	c.JSON(403, gin.H{"error": "geen toegang volgens het actieve toegangsbeleid"})
}

// PlumbingLezer bewaakt leesroutes die (nog) niet per veld met beleid te adresseren zijn:
// registraties, wijzigingen, bestanden en id-opvragingen. Zonder actieve bundel doet hij
// niets; met een bundel moet het subject ingelogd zijn (tussenstap fase 1b, besluit Mark:
// ook een open probeer-register zet de plumbing niet open). Later vervangen door beleid op
// de plumbing zelf (registratie per zichtbare wijziging).
func PlumbingLezer() gin.HandlerFunc {
	return func(c *gin.Context) {
		// Alleen een eigen beleid van de server sluit de plumbing: het ingebouwde beleid gaat
		// over zijn eigen typen (bv. simulatie), niet over registraties en bestanden in het algemeen.
		if Instantiebeleid() == nil || !SubjectUit(c).Anoniem {
			c.Next()
			return
		}
		c.AbortWithStatusJSON(401, gin.H{"error": "inloggen vereist: deze gegevens vallen onder het actieve toegangsbeleid"})
	}
}
