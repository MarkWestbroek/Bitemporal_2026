// Package toegang is de PDP (Policy Decision Point) van het register: het voert een
// gecompileerde Toegangsspraak-beleidsbundel uit.
//
// Plan: docs/plans/"2026-10-12 Toegang op beleid — PAP, PDP en PEP (plan).md" §5 (B1, B4).
// De Studio (PAP) parseert en resolveert het beleid en compileert het met
// web/vite/src/toegangsspraak/bundel.js tot een bundel (formaat "omnium-toegangsbundel/1").
// Dit package parseert geen Toegangsspraak; het evalueert alleen die data.
//
// Semantiek:
//   - superpolicy: `standaard` (weigeren | toestaan) geldt als geen regel beslist, en
//     `conflict` weegt regels die elkaar tegenspreken: verbod-wint (standaard; XACML
//     deny-overrides, ODRL prohibit), toestemming-wint (permit-overrides, ODRL perm) of
//     eerste-geldt (first-applicable: de volgorde van de regels is de prioriteit);
//   - een regel dekt zijn registerpad en alles eronder ("NatuurlijkPersoon" dekt
//     "NatuurlijkPersoon.namen.achternaam"); pad "*" dekt alles;
//   - reikwijdte (besluit Mark 24-11-2026): het beleid geldt alleen voor de entiteittypen die
//     het noemt — het eerste segment van de gegevenspaden van zijn regels, of de expliciete lijst
//     `reikwijdte` in de bundel. Een pad daarbuiten valt niet onder dit beleid: de PDP staat het
//     toe (zonder regel; BuitenReikwijdte) en de gewone rol- en leestoegang beslist. Zo zet een
//     beleid over persoonsgegevens het beheer- en inrichtingsdomein niet dicht. Pad "*" in een
//     regel (of in `reikwijdte`) = het hele register;
//   - voorwaarden zijn drieweg (waar / onwaar / onbepaald). Onbepaald = de PDP heeft de
//     benodigde gegevens niet (bv. een veld van de betrokkene, of een PIP-vraag "bestaat er …").
//     Fail-closed: een toestemming met een onbepaalde voorwaarde geldt níet, een verbod met een
//     onbepaalde voorwaarde geldt wél.
package toegang

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
)

// BundelFormaat is het formaat dat bundel.js schrijft.
const BundelFormaat = "omnium-toegangsbundel/1"

// Bundel is een gecompileerd beleid.
type Bundel struct {
	Formaat   string     `json:"formaat"`
	Beleid    BeleidMeta `json:"beleid"`
	Standaard string     `json:"standaard"`
	Conflict  string     `json:"conflict"`
	Regels    []Regel    `json:"regels"`
	// Reikwijdte: de entiteittypen waarvoor dit beleid geldt ("*" = het hele register). Leeg of
	// afwezig = afgeleid uit de gegevenspaden van de regels (oudere bundels).
	Reikwijdte []string `json:"reikwijdte,omitempty"`

	// Hash van de geladen bundeltekst (sha256, hex, 16 tekens): identificeert de versie van
	// het beleid in logregels en maakt caches buiten dit package invalideerbaar.
	Hash string `json:"-"`

	// afgeleid bij het laden: de typen binnen de reikwijdte (eerste padsegment); alles = "*".
	binnen map[string]bool
	alles  bool
	// afgeleid bij het laden: handeling → registerpad → regels
	index map[string]map[string][]*Regel
	// kenmerken die het beleid noemt (subjecteisen en aanvrager-termen), genormaliseerd;
	// alleen die bepalen het subjectprofiel van een Subschema.
	kenmerken []string
	// subschema's per profiel (subschema.go); leeft met de bundel, dus een nieuwe bundel is
	// vanzelf een lege cache.
	subschemas sync.Map
	aantalSub  atomic.Int64
	// delen: bij een samengestelde bundel (samengesteld.go) de bundels waarnaar per pad wordt
	// doorverwezen; leeg bij een gewone bundel.
	delen []*Bundel
}

// BeleidMeta draagt naam, geldigheid, grondslag en doel van het beleid.
type BeleidMeta struct {
	Naam        string  `json:"naam"`
	GeldigVanaf *string `json:"geldigVanaf"` // ISO-datum, inclusief
	GeldigTot   *string `json:"geldigTot"`   // ISO-datum, exclusief
	Grondslag   *string `json:"grondslag"`
	Doel        *string `json:"doel"`
}

// Regel is één toestemming of verbod.
type Regel struct {
	ID          string      `json:"id"`
	Naam        string      `json:"naam"`
	Effect      string      `json:"effect"` // "toestaan" | "verbieden"
	Handeling   string      `json:"handeling"`
	Subject     *SubjectEis `json:"subject"` // nil = iedereen, ook anoniem
	Gegevens    []Gegeven   `json:"gegevens"`
	Voorwaarden *Voorwaarde `json:"voorwaarden"`
	Plichten    []string    `json:"plichten"`

	volgorde int // positie in de bundel, voor eerste-geldt
}

// SubjectEis: alle kenmerken moeten bij het subject aanwezig zijn.
type SubjectEis struct {
	Kenmerken []Kenmerk `json:"kenmerken"`
}

// Kenmerk is een eis als rol = "medewerker".
type Kenmerk struct {
	Kenmerk string `json:"kenmerk"`
	Waarde  string `json:"waarde"`
}

// Gegeven is een gedekt registerpad.
type Gegeven struct {
	Pad string `json:"pad"`
}

// Voorwaarde is een samenstelling (En/Of/Xof), een vergelijking (Links/Op/…) of een
// existentievraag (Bestaat).
type Voorwaarde struct {
	En  []Voorwaarde `json:"en,omitempty"`
	Of  []Voorwaarde `json:"of,omitempty"`
	Xof []Voorwaarde `json:"xof,omitempty"`

	Links   *Term  `json:"links,omitempty"`
	Op      string `json:"op,omitempty"`
	Rechts  *Term  `json:"rechts,omitempty"`
	Rechts2 *Term  `json:"rechts2,omitempty"`
	Lijst   []Term `json:"lijst,omitempty"`

	Bestaat *Bestaat `json:"bestaat,omitempty"`
}

// Term is een literal (Waarde + Type), een veldwaarde (Pad) of een verwijzing via een
// anker: aanvrager (het subject), aanvraag (de context), betrokkene/gegevens (het record).
type Term struct {
	Waarde any    `json:"waarde,omitempty"`
	Type   string `json:"type,omitempty"`
	Pad    string `json:"pad,omitempty"`
	Anker  string `json:"anker,omitempty"`
}

// Bestaat is een PIP-vraag ("als er een toestemming voor de betrokkene is").
type Bestaat struct {
	Omschrijving string `json:"omschrijving"`
	Ontkenning   bool   `json:"ontkenning"`
	Voor         *Term  `json:"voor,omitempty"`
}

// LaadBundel leest en controleert een bundel en bouwt de index.
func LaadBundel(data []byte) (*Bundel, error) {
	var b Bundel
	if err := json.Unmarshal(data, &b); err != nil {
		return nil, fmt.Errorf("beleidsbundel is geen geldige JSON: %w", err)
	}
	som := sha256.Sum256(data)
	b.Hash = hex.EncodeToString(som[:8])
	if b.Formaat != BundelFormaat {
		return nil, fmt.Errorf("onbekend bundelformaat %q (verwacht %q)", b.Formaat, BundelFormaat)
	}
	switch b.Standaard {
	case "":
		b.Standaard = "weigeren"
	case "weigeren", "toestaan":
	default:
		return nil, fmt.Errorf("standaard %q is geen \"weigeren\" of \"toestaan\"", b.Standaard)
	}
	switch b.Conflict {
	case "":
		b.Conflict = "verbod-wint"
	case "verbod-wint", "toestemming-wint", "eerste-geldt":
	default:
		return nil, fmt.Errorf("conflictregel %q is geen \"verbod-wint\", \"toestemming-wint\" of \"eerste-geldt\"", b.Conflict)
	}
	ids := map[string]bool{}
	b.index = map[string]map[string][]*Regel{}
	for i := range b.Regels {
		r := &b.Regels[i]
		r.volgorde = i
		if r.ID == "" {
			return nil, fmt.Errorf("regel %d heeft geen id", i+1)
		}
		if ids[r.ID] {
			return nil, fmt.Errorf("regel-id %q komt dubbel voor", r.ID)
		}
		ids[r.ID] = true
		if r.Effect != "toestaan" && r.Effect != "verbieden" {
			return nil, fmt.Errorf("regel %q: effect %q is geen \"toestaan\" of \"verbieden\"", r.ID, r.Effect)
		}
		if r.Handeling == "" {
			return nil, fmt.Errorf("regel %q heeft geen handeling", r.ID)
		}
		perPad := b.index[r.Handeling]
		if perPad == nil {
			perPad = map[string][]*Regel{}
			b.index[r.Handeling] = perPad
		}
		for _, g := range r.Gegevens {
			if g.Pad == "" {
				continue
			}
			perPad[g.Pad] = append(perPad[g.Pad], r)
		}
	}
	b.kenmerken = kenmerkenIn(&b)
	b.zetReikwijdte()
	return &b, nil
}

// BuitenReikwijdte is de Regel van een Besluit over een pad buiten de reikwijdte van het beleid.
const BuitenReikwijdte = "(buiten reikwijdte)"

// zetReikwijdte bepaalt welke entiteittypen onder het beleid vallen: de expliciete lijst, of
// anders de eerste segmenten van alle gegevenspaden (toestemmingen én verboden).
func (b *Bundel) zetReikwijdte() {
	b.binnen = map[string]bool{}
	voeg := func(pad string) {
		pad = strings.TrimSpace(pad)
		if pad == "" {
			return
		}
		if pad == "*" {
			b.alles = true
			return
		}
		b.binnen[wortelVan(pad)] = true
	}
	if len(b.Reikwijdte) > 0 {
		for _, t := range b.Reikwijdte {
			voeg(t)
		}
		return
	}
	for i := range b.Regels {
		for _, g := range b.Regels[i].Gegevens {
			voeg(g.Pad)
		}
	}
}

// wortelVan geeft het entiteittype van een registerpad: het eerste segment.
func wortelVan(pad string) string {
	if i := strings.IndexByte(pad, '.'); i >= 0 {
		return pad[:i]
	}
	return pad
}

// Omvat zegt of dit registerpad (of entiteitprefix) onder het beleid valt. Een leeg pad
// (niet af te leiden) valt eronder: daar blijft de PEP fail-closed.
func (b *Bundel) Omvat(pad string) bool {
	if b.alles || pad == "" || pad == "*" {
		return true
	}
	return b.binnen[wortelVan(pad)]
}

// Typen geeft de entiteittypen binnen de reikwijdte, gesorteerd; ["*"] = het hele register.
func (b *Bundel) Typen() []string {
	if b.alles {
		return []string{"*"}
	}
	uit := make([]string, 0, len(b.binnen))
	for t := range b.binnen {
		uit = append(uit, t)
	}
	sort.Strings(uit)
	return uit
}

// kenmerkenIn verzamelt de kenmerken die het beleid noemt: in subjecteisen en in termen met
// anker "aanvrager". Gesorteerd en genormaliseerd.
func kenmerkenIn(b *Bundel) []string {
	gezien := map[string]bool{}
	term := func(t *Term) {
		if t != nil && t.Anker == "aanvrager" && t.Pad != "" {
			gezien[normaliseer(t.Pad)] = true
		}
	}
	var loop func(vw *Voorwaarde)
	loop = func(vw *Voorwaarde) {
		if vw == nil {
			return
		}
		for i := range vw.En {
			loop(&vw.En[i])
		}
		for i := range vw.Of {
			loop(&vw.Of[i])
		}
		for i := range vw.Xof {
			loop(&vw.Xof[i])
		}
		term(vw.Links)
		term(vw.Rechts)
		term(vw.Rechts2)
		for i := range vw.Lijst {
			term(&vw.Lijst[i])
		}
		if vw.Bestaat != nil {
			term(vw.Bestaat.Voor)
		}
	}
	for i := range b.Regels {
		r := &b.Regels[i]
		if r.Subject != nil {
			for _, k := range r.Subject.Kenmerken {
				gezien[normaliseer(k.Kenmerk)] = true
			}
		}
		loop(r.Voorwaarden)
	}
	uit := make([]string, 0, len(gezien))
	for k := range gezien {
		uit = append(uit, k)
	}
	sort.Strings(uit)
	return uit
}

// regelsVoor geeft de regels voor deze handeling die pad dekken: de regels op het pad zelf,
// op elk voorvoegsel ervan (per segment) en op "*".
func (b *Bundel) regelsVoor(handeling, pad string) []*Regel {
	perPad := b.index[handeling]
	if perPad == nil {
		return nil
	}
	var uit []*Regel
	uit = append(uit, perPad["*"]...)
	for i := 0; i <= len(pad); i++ {
		if i == len(pad) || pad[i] == '.' {
			uit = append(uit, perPad[pad[:i]]...)
		}
	}
	// In de volgorde van het beleid (nodig voor eerste-geldt; voor de andere regels neutraal).
	sort.SliceStable(uit, func(i, j int) bool { return uit[i].volgorde < uit[j].volgorde })
	return uit
}

// isGeldigOp: valt de datum (JJJJ-MM-DD) binnen de geldigheid van het beleid?
func (b *Bundel) isGeldigOp(datum string) bool {
	if b.Beleid.GeldigVanaf != nil && *b.Beleid.GeldigVanaf != "" && datum < *b.Beleid.GeldigVanaf {
		return false
	}
	if b.Beleid.GeldigTot != nil && *b.Beleid.GeldigTot != "" && datum >= *b.Beleid.GeldigTot {
		return false
	}
	return true
}

func normaliseer(s string) string { return strings.ToLower(strings.TrimSpace(s)) }
