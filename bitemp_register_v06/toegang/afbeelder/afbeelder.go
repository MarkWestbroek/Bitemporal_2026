// Package afbeelder zet een verzoek om in een verzoekbeeld: welke handeling, welke
// modelpaden (docs/MODELPADEN.md) en welke context het raakt — vóór er iets uit de database
// gelezen wordt. Plan: docs/plans/"2026-11-07 Toegangsspraak rechtstreeks uitvoeren …" stap A.
//
// Het verzoekbeeld is protocolonafhankelijk; per protocol is er een afbeelder (GraphQL hier,
// OAS/REST volgt). De PDP (package toegang) beslist erover met ToegestanePaden, de PEP dwingt
// het af vóór de query (stap E) in plaats van door het antwoord te snoeien.
package afbeelder

// Gebruik zegt waarvoor een pad in het verzoek staat.
type Gebruik string

const (
	GebruikLezen    Gebruik = "lezen"    // het veld komt in het antwoord
	GebruikFilter   Gebruik = "filter"   // het veld stuurt de selectie (filter-argument, zijkanaal)
	GebruikGroep    Gebruik = "groep"    // een GE/relatie/entiteit waar het verzoek in afdaalt
	GebruikOnbekend Gebruik = "onbekend" // niet af te beelden: fail-closed voor de PEP
)

// Pad is één geraakt modelpad.
type Pad struct {
	// Pad in de notatie van de Studio en de beleidsbundel, in de context van het verzoek:
	// doorkijk over een relatie loopt door (NatuurlijkPersoon.woonlocatie.adressen.straatnaam).
	Pad string
	// Eigen is het pad van het veld in zijn eigen entiteit (Locatie.adressen.straatnaam);
	// gelijk aan Pad zolang er geen relatie doorgekeken is.
	Eigen   string
	Gebruik Gebruik
	// Plek in het verzoek, voor meldingen: GraphQL alias-/veldketen, OAS-route + property.
	Plek string
}

// Wortel is één ingang van het verzoek: een GraphQL-rootveld of een REST-route.
type Wortel struct {
	Naam     string         // rootveld of route
	Typenaam string         // entiteit; "" voor iets buiten het register (registraties, introspectie)
	Args     map[string]any // argumenten met variabelen ingevuld (peiltijdstip, limit, filter, …)
}

// Verzoekbeeld is de uitkomst van een afbeelding.
type Verzoekbeeld struct {
	Handeling string // "bekijken" (query) of "wijzigen" (mutatie)
	Wortels   []Wortel
	Paden     []Pad // in documentvolgorde, zonder dubbelen (op Pad + Gebruik)
	// Onbekend: selecties die niet op een pad afbeelden (naam niet in het schema of niet
	// in het model). De PEP behandelt ze fail-closed; de lijst is voor de foutmelding.
	Onbekend []string
	gezien   map[string]bool
	gql      *gqlStaat // GraphQL-specifiek: de AST-knopen achter de paden, voor SnoeiGraphQL
	gesnoeid []string  // door SnoeiGraphQL verwijderde selecties (plek)
}

func (b *Verzoekbeeld) voeg(p Pad) {
	if b.gezien == nil {
		b.gezien = map[string]bool{}
	}
	sleutel := p.Pad + "|" + string(p.Gebruik)
	if b.gezien[sleutel] {
		return
	}
	b.gezien[sleutel] = true
	b.Paden = append(b.Paden, p)
}

// PadenVoor geeft de unieke paden met dit gebruik (bv. alles wat gelezen wordt).
func (b *Verzoekbeeld) PadenVoor(g Gebruik) []string {
	var uit []string
	for _, p := range b.Paden {
		if p.Gebruik == g {
			uit = append(uit, p.Pad)
		}
	}
	return uit
}

// AllePaden geeft alle unieke paden (Pad én Eigen), voor de PDP.
func (b *Verzoekbeeld) AllePaden() []string {
	gezien := map[string]bool{}
	var uit []string
	for _, p := range b.Paden {
		for _, s := range []string{p.Pad, p.Eigen} {
			if s == "" || gezien[s] {
				continue
			}
			gezien[s] = true
			uit = append(uit, s)
		}
	}
	return uit
}
