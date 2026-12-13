package toegang

// samengesteld.go — meer beleid tegelijk, elk voor zijn eigen typen (besluit Mark 13-12-2026).
//
// Een server kan een eigen beleid hebben (TOEGANG_BUNDEL), en het image brengt ingebouwd beleid
// mee (pep/standaardbeleid/, bv. "Simulatie volgt het project"). Combineer maakt daar één
// Bundel van die per registerpad doorverwijst naar het deel waaronder het pad valt:
//
//   - een deel dat het entiteittype expliciet in zijn reikwijdte heeft, gaat vóór een deel met
//     reikwijdte "*" (het hele register). Zo blijft het ingebouwde beleid voor simulatie gelden,
//     ook als een server een beleid voor het hele register heeft;
//   - tussen delen van dezelfde soort beslist de volgorde van de aanroep (eerste wint);
//   - een pad dat onder geen enkel deel valt, valt buiten de reikwijdte: daar beslist de gewone
//     rol- en leestoegang, net als bij één bundel.
//
// De PEP en de handlers gebruiken de samengestelde bundel zoals een gewone: Beslis, Residu,
// KanIetsZien, Omvat, Subschema. Het subjectprofiel van de cache is de vereniging van de
// kenmerken die de delen noemen.

import (
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strings"
)

// Combineer maakt één bundel van de gegeven delen (nil-delen tellen niet). Eén deel → dat deel
// zelf; geen → nil.
func Combineer(delen ...*Bundel) *Bundel {
	var echt []*Bundel
	for _, d := range delen {
		if d == nil {
			continue
		}
		if len(d.delen) > 0 {
			echt = append(echt, d.delen...)
			continue
		}
		echt = append(echt, d)
	}
	switch len(echt) {
	case 0:
		return nil
	case 1:
		return echt[0]
	}
	s := &Bundel{Formaat: BundelFormaat, delen: echt}
	namen := make([]string, 0, len(echt))
	h := sha256.New()
	kenmerken := map[string]bool{}
	for _, d := range echt {
		namen = append(namen, d.Beleid.Naam)
		h.Write([]byte(d.Hash))
		h.Write([]byte{0})
		for _, k := range d.kenmerken {
			kenmerken[k] = true
		}
		for _, t := range d.Typen() {
			s.Reikwijdte = append(s.Reikwijdte, t)
		}
	}
	s.Beleid.Naam = strings.Join(namen, " + ")
	s.Hash = hex.EncodeToString(h.Sum(nil))[:16]
	for k := range kenmerken {
		s.kenmerken = append(s.kenmerken, k)
	}
	sort.Strings(s.kenmerken)
	s.binnen = map[string]bool{}
	for _, d := range echt {
		if d.alles {
			s.alles = true
		}
		for t := range d.binnen {
			s.binnen[t] = true
		}
	}
	return s
}

// Delen geeft de delen van een samengestelde bundel; een gewone bundel geeft zichzelf.
func (b *Bundel) Delen() []*Bundel {
	if len(b.delen) > 0 {
		return b.delen
	}
	return []*Bundel{b}
}

// deelVoor kiest het deel waaronder dit pad valt: eerst een deel dat het type expliciet noemt,
// dan een deel voor het hele register; nil = buiten elke reikwijdte. Alleen voor samengestelde
// bundels; een leeg pad of "*" valt onder het eerste deel (fail-closed, zoals bij één bundel).
func (b *Bundel) deelVoor(pad string) *Bundel {
	if pad == "" || pad == "*" {
		return b.delen[0]
	}
	w := wortelVan(pad)
	for _, d := range b.delen {
		if d.binnen[w] {
			return d
		}
	}
	for _, d := range b.delen {
		if d.alles {
			return d
		}
	}
	return nil
}

// ZonderPrefixOpen: mag een type waarvan geen registerpad af te leiden is toch gelezen worden?
// Ja als het buiten de reikwijdte valt, of als het beleid dat erover gaat standaard toestaat.
func (b *Bundel) ZonderPrefixOpen(typenaam string) bool {
	d := b
	if len(b.delen) > 0 {
		if d = b.deelVoor(typenaam); d == nil {
			return true
		}
	}
	return d.Standaard == "toestaan" || !d.Omvat(typenaam)
}
