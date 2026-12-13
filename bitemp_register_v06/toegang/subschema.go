package toegang

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

// Subschema is de cache van beslissingen voor één subjectprofiel, handeling en peildatum
// (plan 2026-11-07 "Toegangsspraak rechtstreeks uitvoeren", stap B). Het beantwoordt per
// registerpad wat zonder verzoekcontext al vaststaat:
//
//   - Toegestaan / Geweigerd — definitief, ongeacht aanvraag of record. Dat is bij verreweg de
//     meeste paden zo; de PEP kan er een verzoek op afrekenen vóór de database (403 of de
//     selectie herschrijven) en hoeft per record niets meer te beslissen.
//   - Voorwaardelijk — minstens één regel die het subject dekt, heeft een voorwaarde over de
//     aanvraag (doel, grondslag, tijdstip, …) of over de betrokkene (een veld van het record).
//     Dan beslist Bundel.Beslis per verzoek met de volledige context, en later (stap C) gaat
//     het residu over de betrokkene als SQL-predicaat mee in de query.
//
// Het profiel bevat alleen de kenmerken die het beleid noemt: twee gebruikers met dezelfde
// rollen delen één subschema, ook al verschilt hun gebruikersnaam — tenzij het beleid die
// noemt. De cache leeft op de Bundel; een nieuwe bundel (nieuwe hash) begint leeg.
//
// Conservatief: een pad is al voorwaardelijk als een dekkende regel de context raadpleegt,
// ook als de uitkomst er achteraf niet van afhing (bv. een onvoorwaardelijk verbod dat toch
// wint). Dat kost dan één Beslis per verzoek (± 0,4 µs), nooit een verkeerd besluit.
type Subschema struct {
	bundel  *Bundel
	profiel string
	basis   Verzoek
	mu      sync.RWMutex
	paden   map[string]PadBesluit
}

// Uitkomst van een beslissing zonder verzoekcontext.
type Uitkomst string

const (
	Toegestaan     Uitkomst = "toegestaan"
	Geweigerd      Uitkomst = "geweigerd"
	Voorwaardelijk Uitkomst = "voorwaardelijk"
)

// PadBesluit is de gecachte uitkomst voor één registerpad.
type PadBesluit struct {
	Uitkomst Uitkomst
	Regel    string   // doorslaggevende regel bij toegestaan/geweigerd; "" = standaard
	Plichten []string // plichten van de toestemming die gold
	// AfhankelijkVan: bij voorwaardelijk de regels waarvan de voorwaarde de aanvraag of de
	// betrokkene raadpleegt. Aanknopingspunt voor het residu (stap C).
	AfhankelijkVan []string
}

// maxSubschemas begrenst het aantal profielen per bundel; daarboven begint de cache opnieuw
// (het profiel kan een gebruikersnaam bevatten als het beleid die noemt).
const maxSubschemas = 4096

// Subschema geeft het (gecachte) subschema voor dit subject, deze handeling en deze
// peildatum. Het moment telt alleen als datum (de geldigheid van het beleid); de tijd van
// een verzoek is aanvraagcontext en maakt een pad voorwaardelijk.
func (b *Bundel) Subschema(s Subject, handeling string, moment time.Time) *Subschema {
	if moment.IsZero() {
		moment = time.Now()
	}
	return b.subschemaMet(b.profiel(s, handeling, moment), Verzoek{Subject: s, Handeling: handeling, Peilmoment: moment})
}

func (b *Bundel) subschemaMet(profiel string, basis Verzoek) *Subschema {
	if ss, ok := b.subschemas.Load(profiel); ok {
		return ss.(*Subschema)
	}
	ss := &Subschema{
		bundel:  b,
		profiel: profiel,
		basis:   basis,
		paden:   map[string]PadBesluit{},
	}
	if b.aantalSub.Load() >= maxSubschemas {
		b.subschemas.Range(func(k, _ any) bool { b.subschemas.Delete(k); return true })
		b.aantalSub.Store(0)
	}
	act, geladen := b.subschemas.LoadOrStore(profiel, ss)
	if !geladen {
		b.aantalSub.Add(1)
	}
	return act.(*Subschema)
}

// SubschemaVoor geeft het subschema voor dit verzoek: als Subschema, maar met het doel van de
// aanvraag (Aanvraag["doel"], header X-Omnium-Doel) in het profiel. Een voorwaarde over het doel
// staat dan binnen het profiel vast — ook als er geen doel is opgegeven (onbekend: een
// toestemming die het vraagt telt niet) — en maakt een pad niet voorwaardelijk. Zo blijft een
// beleid met `Doel:` in de kop (een binding op elke toestemming) definitief per subject en doel.
// Andere kenmerken van de aanvraag (tijdstip, grondslag) blijven verzoekcontext.
func (b *Bundel) SubschemaVoor(v Verzoek) *Subschema {
	moment := v.Peilmoment
	if moment.IsZero() {
		moment = time.Now()
	}
	doel, heeftDoel := v.Aanvraag["doel"]
	profiel := b.profiel(v.Subject, v.Handeling, moment) + "|doel="
	basis := Verzoek{Subject: v.Subject, Handeling: v.Handeling, Peilmoment: moment, doelVast: true}
	if heeftDoel {
		profiel += normaliseer(fmt.Sprint(doel))
		basis.Aanvraag = map[string]any{"doel": doel}
	} else {
		profiel += "-"
	}
	return b.subschemaMet(profiel, basis)
}

// profiel: datum | handeling | anoniem | kenmerk=waarden (alleen de kenmerken die het beleid
// noemt, genormaliseerd en gesorteerd, zodat gelijkwaardige subjecten één sleutel delen).
func (b *Bundel) profiel(s Subject, handeling string, moment time.Time) string {
	var sb strings.Builder
	sb.WriteString(moment.Format("2006-01-02"))
	sb.WriteByte('|')
	sb.WriteString(normaliseer(handeling))
	sb.WriteByte('|')
	if s.Anoniem {
		sb.WriteString("anoniem")
		return sb.String()
	}
	for _, k := range b.kenmerken {
		w := kenmerkWaarden(s, k)
		if len(w) == 0 {
			continue
		}
		ws := make([]string, len(w))
		for i, x := range w {
			ws[i] = normaliseer(x)
		}
		sort.Strings(ws)
		sb.WriteByte('|')
		sb.WriteString(k)
		sb.WriteByte('=')
		sb.WriteString(strings.Join(ws, ","))
	}
	return sb.String()
}

// Profiel is de cachesleutel, voor logregels en tests.
func (ss *Subschema) Profiel() string { return ss.profiel }

// Beslis geeft de uitkomst voor dit registerpad, uit de cache of eenmalig berekend.
func (ss *Subschema) Beslis(pad string) PadBesluit {
	ss.mu.RLock()
	pb, ok := ss.paden[pad]
	ss.mu.RUnlock()
	if ok {
		return pb
	}
	v := ss.basis
	v.afhankelijk = new(bool)
	besluit, van := ss.bundel.beslis(v, pad)
	switch {
	case len(van) > 0:
		pb = PadBesluit{Uitkomst: Voorwaardelijk, AfhankelijkVan: van}
	case besluit.Toegestaan:
		pb = PadBesluit{Uitkomst: Toegestaan, Regel: besluit.Regel, Plichten: besluit.Plichten}
	default:
		pb = PadBesluit{Uitkomst: Geweigerd, Regel: besluit.Regel}
	}
	ss.mu.Lock()
	ss.paden[pad] = pb
	ss.mu.Unlock()
	return pb
}

// Verdeel splitst paden in wat vaststaat en wat per verzoek beslist moet worden, in de
// volgorde van de invoer.
func (ss *Subschema) Verdeel(paden []string) (toegestaan, geweigerd, voorwaardelijk []string) {
	for _, p := range paden {
		switch ss.Beslis(p).Uitkomst {
		case Toegestaan:
			toegestaan = append(toegestaan, p)
		case Geweigerd:
			geweigerd = append(geweigerd, p)
		default:
			voorwaardelijk = append(voorwaardelijk, p)
		}
	}
	return
}

// BeslisMet combineert cache en context: een definitieve uitkomst komt uit het subschema,
// een voorwaardelijk pad gaat door Bundel.Beslis met de volledige context van v (aanvraag,
// betrokkene). Bedoeld voor de PEP: één aanroep per pad, meestal een map-lookup.
func (ss *Subschema) BeslisMet(v Verzoek, pad string) Besluit {
	pb := ss.Beslis(pad)
	switch pb.Uitkomst {
	case Toegestaan:
		return Besluit{Toegestaan: true, Regel: pb.Regel, Plichten: pb.Plichten}
	case Geweigerd:
		return Besluit{Regel: pb.Regel}
	}
	return ss.bundel.Beslis(v, pad)
}
