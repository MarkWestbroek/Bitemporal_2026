package middleware

// gebruiker_stand.go — rol en status per verzoek uit het register (gebruikersbeheer, besluit B;
// docs/plans/gebruikersbeheer/).
//
// Het JWT zegt alleen *wie* er is ingelogd. Welke rol iemand nu heeft en of het account
// geblokkeerd is, staat in de bitemporele entiteit Gebruiker (domein beheer). Bij elk verzoek
// leest de middleware die stand via een resolver (gezet door package gebruikers, zodat
// middleware niet van dynql afhangt), met een korte cache. Zo werkt een blokkade of een
// verlopen proefrol binnen StandCacheDuur, niet pas als het token verloopt.
//
// Daarnaast zet de middleware de claims in de request-context, zodat de registratie-engine
// (die geen gin.Context kent) kan controleren of iemand het beheerdomein mag wijzigen.

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// DomeinBeheer is het domein van Gebruiker. Lezen en wijzigen vraagt de rol admin.
const DomeinBeheer = "beheer"

// DomeinMeldingen: bugs en wensen (docs/plans/meldingen/). Via de gegenereerde routes alleen
// voor beheerders; een melder werkt via package meldingen (eigen meldingen, als systeemaanroep).
const DomeinMeldingen = "meldingen"

// IsBeheerdomein: domeinen die alleen een beheerder via de generieke routes, /registratie/ en
// GraphQL mag lezen of wijzigen (en die niet in GraphQL staan).
//
// simulatie stond hier van 12-12 tot 13-12-2026 (voorlopig alleen beheerders); sindsdien geldt
// het ingebouwde beleid "Simulatie volgt het project" (pep/standaardbeleid/): rechten op het
// project gelden voor zijn runs en modeldelen, lezen en schrijven.
func IsBeheerdomein(domein string) bool {
	return domein == DomeinBeheer || domein == DomeinMeldingen
}

// DomeinSimulatie: runs en modeldelen van simulaties (plan 2026-12-12 Simulaties bewaren in het
// register). Toegang via het ingebouwde beleid "Simulatie volgt het project".
const DomeinSimulatie = "simulatie"

// MinsteSchrijfRol: de laagste rol waarmee je via de algemene ingangen (/registratie/, PATCH,
// GraphQL-mutaties) iets mag aanbieden; de engine toetst per type de rol van zijn domein
// (SchrijfRolVoorDomein).
const MinsteSchrijfRol = "modelleur"

// SchrijfRolVoorDomein: de rol die nodig is om in dit domein te schrijven. Normaal bouwer
// (editor); in simulatie modelleur (besluit Mark 13-12-2026): wie in de Studio simuleert, bewaart
// zijn runs, en het beleid toetst of hij op het project mag schrijven.
func SchrijfRolVoorDomein(domein string) string {
	if domein == DomeinSimulatie {
		return "modelleur"
	}
	return "editor"
}

// MagSchrijvenInDomein: heeft de aanroeper de rol voor dit domein? Zonder auth, als systeem of
// zonder claims (dan heeft de route al bewaakt): ja.
func MagSchrijvenInDomein(ctx context.Context, domein string) bool {
	if !IsAuthEnabled() {
		return true
	}
	if systeem, _ := ctx.Value(systeemSleutel{}).(bool); systeem {
		return true
	}
	claims := ClaimsUitContext(ctx)
	if claims == nil {
		return true
	}
	return rolToegestaan(claims.Rol, SchrijfRolVoorDomein(domein))
}

// StandCacheDuur is hoe lang een opgezochte stand wordt hergebruikt.
const StandCacheDuur = 30 * time.Second

// GebruikerStand is wat de middleware per verzoek over een gebruiker nodig heeft.
type GebruikerStand struct {
	Rol   string // hoogste geldige rol (zonder domein); leeg = geen rechten
	Email string
}

// GebruikerResolver zoekt de actuele stand op. ok=false: onbekend, geblokkeerd of geen rol.
type GebruikerResolver func(ctx context.Context, gebruikersnaam string) (stand GebruikerStand, ok bool, err error)

var (
	resolverMu sync.RWMutex
	resolver   GebruikerResolver
	standCache = map[string]gecachteStand{}
)

type gecachteStand struct {
	stand GebruikerStand
	ok    bool
	tot   time.Time
}

// ZetGebruikerResolver registreert de opzoekfunctie (main.go → gebruikers.Resolver).
// Zonder resolver gelden de claims uit het token, zoals vóór het gebruikersbeheer.
func ZetGebruikerResolver(r GebruikerResolver) {
	resolverMu.Lock()
	defer resolverMu.Unlock()
	resolver = r
	standCache = map[string]gecachteStand{}
}

// VergeetGebruikerStand wist de cache, bv. na een wachtwoordwijziging of nieuwe rol.
func VergeetGebruikerStand() {
	resolverMu.Lock()
	defer resolverMu.Unlock()
	standCache = map[string]gecachteStand{}
}

// actueleClaims past de claims aan de stand in het register aan. Nil = behandel het verzoek
// als anoniem. Bij een fout bij het opzoeken blijven de claims uit het token gelden (een
// database-storing mag niet iedereen buitensluiten).
func actueleClaims(ctx context.Context, claims *JWTClaims) *JWTClaims {
	resolverMu.RLock()
	r := resolver
	c, gecached := standCache[claims.Gebruikersnaam]
	resolverMu.RUnlock()
	if r == nil {
		return claims
	}
	if !gecached || time.Now().After(c.tot) {
		stand, ok, err := r(ctx, claims.Gebruikersnaam)
		if err != nil {
			fmt.Printf("WARN: stand van gebruiker %q niet op te zoeken: %v\n", claims.Gebruikersnaam, err)
			return claims
		}
		c = gecachteStand{stand: stand, ok: ok, tot: time.Now().Add(StandCacheDuur)}
		resolverMu.Lock()
		standCache[claims.Gebruikersnaam] = c
		resolverMu.Unlock()
	}
	if !c.ok || c.stand.Rol == "" {
		return nil
	}
	kopie := *claims
	kopie.Rol = c.stand.Rol
	kopie.Email = c.stand.Email
	return &kopie
}

type claimsSleutel struct{}
type systeemSleutel struct{}

// MetClaims zet de claims in een context (door JWTAuthMiddleware op het request gezet).
func MetClaims(ctx context.Context, claims *JWTClaims) context.Context {
	return context.WithValue(ctx, claimsSleutel{}, claims)
}

// ClaimsUitContext haalt de claims uit een context (nil als niet ingelogd).
func ClaimsUitContext(ctx context.Context) *JWTClaims {
	claims, _ := ctx.Value(claimsSleutel{}).(*JWTClaims)
	return claims
}

// AlsSysteem markeert een context als interne aanroep (seed, migratie), die het
// beheerdomein mag wijzigen zonder ingelogde admin.
func AlsSysteem(ctx context.Context) context.Context {
	return context.WithValue(ctx, systeemSleutel{}, true)
}

// MagBeheren zegt of de aanroeper in deze context het beheerdomein mag lezen of wijzigen:
// auth uit (dev), een systeemaanroep, of een ingelogde admin.
func MagBeheren(ctx context.Context) bool {
	if !IsAuthEnabled() {
		return true
	}
	if systeem, _ := ctx.Value(systeemSleutel{}).(bool); systeem {
		return true
	}
	claims := ClaimsUitContext(ctx)
	return claims != nil && rolToegestaan(claims.Rol, "admin")
}
