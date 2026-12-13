package toegang

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func laadTekst(t *testing.T, json string) *Bundel {
	t.Helper()
	b, err := LaadBundel([]byte(json))
	if err != nil {
		t.Fatalf("bundel: %v", err)
	}
	return b
}

func medewerker(kenmerken ...string) Subject {
	k := map[string][]string{"rol": {"medewerker"}}
	for i := 0; i+1 < len(kenmerken); i += 2 {
		k[kenmerken[i]] = append(k[kenmerken[i]], kenmerken[i+1])
	}
	return Subject{Kenmerken: k}
}

func verzoek(s Subject) Verzoek {
	return Verzoek{Subject: s, Handeling: "bekijken", Peilmoment: time.Now()}
}

const wijkPad = "NatuurlijkPersoon.woonlocatie.gebiedsligging.wijkaanduiding.wijk"

const kopBundel = `{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"standaard":"weigeren","conflict":"%s","regels":[%s]}`

func bundelMet(t *testing.T, conflict string, regels ...string) *Bundel {
	t.Helper()
	return laadTekst(t, fmt.Sprintf(kopBundel, conflict, strings.Join(regels, ",")))
}

const (
	regelWest = `{"id":"west","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"medewerker"}]},
	  "gegevens":[{"pad":"NatuurlijkPersoon"}],
	  "voorwaarden":{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}}}`
	regelGeenX = `{"id":"geen-x","effect":"verbieden","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"medewerker"}]},
	  "gegevens":[{"pad":"NatuurlijkPersoon.geslacht"}],
	  "voorwaarden":{"links":{"anker":"betrokkene","pad":"NatuurlijkPersoon.geslacht.geslacht"},"op":"eq","rechts":{"waarde":"X","type":"tekst"}}}`
	regelNoordVerbod = `{"id":"noord","effect":"verbieden","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"medewerker"}]},
	  "gegevens":[{"pad":"NatuurlijkPersoon"}],
	  "voorwaarden":{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"Noord","type":"tekst"}}}`
)

func TestResiduVerbodWintPolariteit(t *testing.T) {
	b := bundelMet(t, "verbod-wint", regelWest, regelGeenX)
	v := verzoek(medewerker())

	got := b.Residu(v, "NatuurlijkPersoon.namen.achternaam").String()
	if want := wijkPad + " eq [West] [waar]"; got != want {
		t.Errorf("achternaam: %s, verwacht %s", got, want)
	}
	got = b.Residu(v, "NatuurlijkPersoon.geslacht.geslacht").String()
	if want := "(NatuurlijkPersoon.geslacht.geslacht eq [X] [onwaar] ∧ " + wijkPad + " eq [West] [waar])"; got != want {
		t.Errorf("geslacht: %s, verwacht %s", got, want)
	}
	if f := b.Residu(verzoek(Subject{Anoniem: true}), "NatuurlijkPersoon.namen.achternaam"); f.Soort != FormuleOnwaar {
		t.Errorf("anoniem: %s, verwacht onwaar", f)
	}
	if f := b.Residu(v, "Locatie.adressen.straatnaam"); f.Soort != FormuleWaar {
		t.Errorf("buiten de reikwijdte: %s, verwacht waar", f)
	}
}

func TestResiduEersteGeldtEnToestemmingWint(t *testing.T) {
	v := verzoek(medewerker())
	eerste := bundelMet(t, "eerste-geldt", regelNoordVerbod, regelWest)
	got := eerste.Residu(v, "NatuurlijkPersoon.namen.achternaam").String()
	// het verbod gaat voor: het moet zeker onwaar zijn; daarna moet de toestemming waar zijn
	if want := "(" + wijkPad + " eq [Noord] [onwaar] ∧ " + wijkPad + " eq [West] [waar])"; got != want {
		t.Errorf("eerste-geldt: %s, verwacht %s", got, want)
	}
	wint := bundelMet(t, "toestemming-wint", regelNoordVerbod, regelWest)
	got = wint.Residu(v, "NatuurlijkPersoon.namen.achternaam").String()
	if want := wijkPad + " eq [West] [waar]"; got != want {
		t.Errorf("toestemming-wint: %s, verwacht %s", got, want)
	}
}

func TestResiduSpiegelLijstEnOperatoren(t *testing.T) {
	regel := func(vw string) string {
		return `{"id":"r","effect":"toestaan","handeling":"bekijken","subject":{"kenmerken":[{"kenmerk":"rol","waarde":"medewerker"}]},
		  "gegevens":[{"pad":"NatuurlijkPersoon"}],"voorwaarden":` + vw + `}`
	}
	pad := "NatuurlijkPersoon.namen.achternaam"
	gevallen := []struct {
		naam, vw string
		subject  Subject
		want     string
	}{
		{"gespiegeld eq", `{"links":{"anker":"aanvrager","pad":"afdeling"},"op":"eq","rechts":{"anker":"betrokkene","pad":"` + wijkPad + `"}}`,
			medewerker("afdeling", "West"), wijkPad + " eq [West] [waar]"},
		{"meerwaardig kenmerk → in", `{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"anker":"aanvrager","pad":"afdeling"}}`,
			medewerker("afdeling", "West", "afdeling", "Oost"), wijkPad + " in [West Oost] [waar]"},
		{"is een van", `{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"isAnyOf","lijst":[{"waarde":"West","type":"tekst"},{"anker":"aanvrager","pad":"afdeling"}]}`,
			medewerker("afdeling", "Oost"), wijkPad + " in [West Oost] [waar]"},
		{"is niet", `{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"neq","rechts":{"waarde":"Noord","type":"tekst"}}`,
			medewerker(), wijkPad + " eq [Noord] [onwaar]"},
		{"gespiegeld lt", `{"links":{"anker":"aanvrager","pad":"jaar"},"op":"lt","rechts":{"anker":"betrokkene","pad":"NatuurlijkPersoon.aanvang.datum"}}`,
			medewerker("jaar", "2000"), "NatuurlijkPersoon.aanvang.datum gt [2000] [waar]"},
		{"tussen", `{"links":{"anker":"betrokkene","pad":"NatuurlijkPersoon.aanvang.datum"},"op":"tussen","rechts":{"waarde":"2000-01-01","type":"datum"},"rechts2":{"waarde":"2010-12-31","type":"datum"}}`,
			medewerker(), "NatuurlijkPersoon.aanvang.datum tussen [2000-01-01 2010-12-31] [waar]"},
		{"is bekend", `{"links":{"anker":"betrokkene","pad":"NatuurlijkPersoon.aanspraak.aanspreektitel"},"op":"isBekend"}`,
			medewerker(), "NatuurlijkPersoon.aanspraak.aanspreektitel isBekend [waar]"},
		{"en van twee", `{"en":[{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}},{"links":{"anker":"aanvrager","pad":"afdeling"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}}]}`,
			medewerker("afdeling", "West"), wijkPad + " eq [West] [waar]"},
		{"en met onwaar", `{"en":[{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}},{"links":{"anker":"aanvrager","pad":"afdeling"},"op":"eq","rechts":{"waarde":"West","type":"tekst"}}]}`,
			medewerker("afdeling", "Oost"), "onwaar"},
		{"bestaat (PIP) blijft onbepaald → onwaar", `{"bestaat":{"omschrijving":"toestemming"}}`, medewerker(), "onwaar"},
		{"onbekende aanvraagsleutel → onwaar", `{"links":{"anker":"aanvraag","pad":"doel"},"op":"eq","rechts":{"waarde":"x","type":"tekst"}}`, medewerker(), "onwaar"},
		{"twee velden van de betrokkene", `{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"eq","rechts":{"anker":"betrokkene","pad":"NatuurlijkPersoon.namen.achternaam"}}`,
			medewerker(), "onvertaalbaar(vergelijking van twee velden van de betrokkene)"},
		{"tekstoperator", `{"links":{"anker":"betrokkene","pad":"` + wijkPad + `"},"op":"begintMet","rechts":{"waarde":"W","type":"tekst"}}`,
			medewerker(), "onvertaalbaar(tekstoperator begintMet)"},
	}
	for _, g := range gevallen {
		b := bundelMet(t, "verbod-wint", regel(g.vw))
		if got := b.Residu(verzoek(g.subject), pad).String(); got != g.want {
			t.Errorf("%s: %s, verwacht %s", g.naam, got, g.want)
		}
	}
}

// ── conformiteit met Beslis ─────────────────────────────────────────────────────

// evalFormule rekent een residu uit voor een record, met de drieweg van de atomen zoals
// dynql/residu.go die in SQL zet: zeker waar = een niet-lege waarde voldoet; zeker onwaar =
// er is een bekende (niet-lege) waarde en geen enkele voldoet.
func evalFormule(f Formule, rec map[string][]any) bool {
	switch f.Soort {
	case FormuleWaar:
		return true
	case FormuleOnwaar:
		return false
	case FormuleNiet:
		return !evalFormule(f.Delen[0], rec)
	case FormuleEn:
		for _, d := range f.Delen {
			if !evalFormule(d, rec) {
				return false
			}
		}
		return true
	case FormuleOf:
		for _, d := range f.Delen {
			if evalFormule(d, rec) {
				return true
			}
		}
		return false
	case FormuleAtoom:
		return evalAtoom(f.Atoom, rec)
	}
	panic("onvertaalbaar in evalFormule")
}

func evalAtoom(a *Atoom, rec map[string][]any) bool {
	vals, ok := rec[a.Pad]
	nietLeeg := func(v any) bool { return v != nil && tekst(v) != "" }
	voldoet := func(v any) bool {
		if v == nil {
			return false
		}
		switch a.Op {
		case "eq":
			return cmp(v, a.Waarden[0]) == 0
		case "in":
			for _, w := range a.Waarden {
				if cmp(v, w) == 0 {
					return true
				}
			}
			return false
		case "tussen":
			return cmp(v, a.Waarden[0]) >= 0 && cmp(v, a.Waarden[1]) <= 0
		case "isBekend":
			return nietLeeg(v)
		}
		return test(a.Op, v, a.Waarden[0])
	}
	iets := func(p func(any) bool) bool {
		for _, v := range vals {
			if p(v) {
				return true
			}
		}
		return false
	}
	switch a.Op {
	case "isBekend":
		if a.Zeker == ZekerWaar {
			return iets(voldoet)
		}
		return !iets(voldoet)
	case "isOnbekend":
		return ok && !iets(nietLeeg)
	}
	if a.Zeker == ZekerWaar {
		return iets(voldoet)
	}
	return iets(nietLeeg) && !iets(voldoet)
}

func TestResiduConformBeslis(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "testdata", "toegang", "np-loc-demo.bundel.json"))
	if err != nil {
		t.Fatal(err)
	}
	demo, err := LaadBundel(data)
	if err != nil {
		t.Fatal(err)
	}
	bundels := map[string]*Bundel{
		"demo":             demo,
		"verbod-wint":      bundelMet(t, "verbod-wint", regelWest, regelGeenX, regelNoordVerbod),
		"toestemming-wint": bundelMet(t, "toestemming-wint", regelWest, regelGeenX, regelNoordVerbod),
		"eerste-geldt":     bundelMet(t, "eerste-geldt", regelNoordVerbod, regelGeenX, regelWest),
	}
	subjecten := []Subject{
		medewerker("afdeling", "West"),
		medewerker("afdeling", "West", "dienst", "avond"),
		medewerker("kanaal", "telefoon"),
		medewerker("afdeling", "Oost"),
		{Anoniem: true},
	}
	paden := []string{
		"NatuurlijkPersoon.namen.achternaam",
		"NatuurlijkPersoon.geslacht.geslacht",
		"NatuurlijkPersoon.aanspraak.aanspreektitel",
	}
	// Records: elke combinatie van wijk, geslacht en aanspreektitel; nil in de lijst = het pad
	// ontbreekt in het record.
	wijken := []any{"Stadsdeel West", "West", "Noord", "", nil}
	geslachten := []any{"X", "M", nil}
	titels := []any{"meneer", "", nil}
	var records []map[string][]any
	for _, w := range wijken {
		for _, g := range geslachten {
			for _, a := range titels {
				rec := map[string][]any{}
				if w != nil {
					rec[wijkPad] = []any{w}
				}
				if g != nil {
					rec["NatuurlijkPersoon.geslacht.geslacht"] = []any{g}
				}
				if a != nil {
					rec["NatuurlijkPersoon.aanspraak.aanspreektitel"] = []any{a}
				}
				records = append(records, rec)
			}
		}
	}
	gelijk, lekvrij := 0, 0
	for naam, b := range bundels {
		for _, s := range subjecten {
			for _, pad := range paden {
				v := verzoek(s)
				f := b.Residu(v, pad)
				if f.IsOnvertaalbaar() {
					t.Errorf("%s %s: onvertaalbaar: %s", naam, pad, f)
					continue
				}
				for _, rec := range records {
					vr := v
					vr.Betrokkene = func(p string) (any, bool) {
						w, ok := rec[p]
						if !ok {
							return nil, false
						}
						return w, true
					}
					pdp := b.Beslis(vr, pad).Toegestaan
					sql := evalFormule(f, rec)
					if sql && !pdp {
						t.Errorf("%s %v %s rec=%v: residu laat toe (%s) maar Beslis weigert", naam, s.Kenmerken, pad, rec, f)
						continue
					}
					lekvrij++
					// Gelijk als elk veld waar de formule over gaat in het record staat met een
					// niet-lege waarde (anders mag SQL strenger zijn: onbekend ≠ leeg).
					compleet := true
					for _, p := range atoomPaden(f) {
						if vals, ok := rec[p]; !ok || len(vals) == 0 || vals[0] == nil || tekst(vals[0]) == "" {
							compleet = false
						}
					}
					if compleet {
						if sql != pdp {
							t.Errorf("%s %v %s rec=%v: residu %v, Beslis %v (%s)", naam, s.Kenmerken, pad, rec, sql, pdp, f)
						}
						gelijk++
					}
				}
			}
		}
	}
	if gelijk == 0 || lekvrij == 0 {
		t.Fatalf("test dekt niets: gelijk=%d lekvrij=%d", gelijk, lekvrij)
	}
	t.Logf("%d beslissingen lekvrij, waarvan %d met complete gegevens gelijk aan Beslis", lekvrij, gelijk)
}

func atoomPaden(f Formule) []string {
	var uit []string
	var loop func(Formule)
	loop = func(f Formule) {
		if f.Atoom != nil {
			uit = append(uit, f.Atoom.Pad)
		}
		for _, d := range f.Delen {
			loop(d)
		}
	}
	loop(f)
	return uit
}

func BenchmarkResidu(b *testing.B) {
	bundel, err := LaadBundel([]byte(fmt.Sprintf(kopBundel, "verbod-wint", strings.Join([]string{regelWest, regelGeenX, regelNoordVerbod}, ","))))
	if err != nil {
		b.Fatal(err)
	}
	v := verzoek(medewerker("afdeling", "West"))
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		bundel.Residu(v, "NatuurlijkPersoon.geslacht.geslacht")
	}
}

// Reikwijdte: afgeleid uit de gegevenspaden, of expliciet in de bundel; "*" = alles.
func TestReikwijdte(t *testing.T) {
	b := bundelMet(t, "verbod-wint", regelWest, regelGeenX)
	if got := b.Typen(); len(got) != 1 || got[0] != "NatuurlijkPersoon" {
		t.Fatalf("afgeleid: %v", got)
	}
	v := verzoek(medewerker())
	if !b.Omvat("NatuurlijkPersoon.namen") || b.Omvat("Locatie") || b.Omvat("Gebruiker.naam") {
		t.Error("Omvat klopt niet met de afgeleide reikwijdte")
	}
	if besluit := b.Beslis(v, "Gebruiker.naam"); !besluit.Toegestaan || besluit.Regel != BuitenReikwijdte {
		t.Errorf("buiten de reikwijdte: %+v", besluit)
	}
	if !b.KanIetsZien(Subject{Anoniem: true}, "bekijken", "Locatie", time.Now()) {
		t.Error("KanIetsZien buiten de reikwijdte hoort waar te zijn")
	}
	expliciet, err := LaadBundel([]byte(`{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"reikwijdte":["NatuurlijkPersoon","Locatie"],"regels":[` + regelWest + `]}`))
	if err != nil {
		t.Fatal(err)
	}
	if besluit := expliciet.Beslis(v, "Locatie.adressen"); besluit.Toegestaan {
		t.Errorf("Locatie binnen de expliciete reikwijdte, zonder regel: hoort geweigerd, kreeg %+v", besluit)
	}
	alles, err := LaadBundel([]byte(`{"formaat":"omnium-toegangsbundel/1","beleid":{"naam":"t"},"reikwijdte":["*"],"regels":[` + regelWest + `]}`))
	if err != nil {
		t.Fatal(err)
	}
	if !alles.Omvat("Gebruiker") || alles.Beslis(v, "Gebruiker.naam").Toegestaan {
		t.Error("reikwijdte * hoort het hele register te omvatten")
	}
}
