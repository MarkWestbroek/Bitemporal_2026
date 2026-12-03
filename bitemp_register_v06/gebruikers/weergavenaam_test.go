package gebruikers

import (
	"strings"
	"testing"
)

func TestValideerWeergavenaam(t *testing.T) {
	goed := []string{"", "Mark Westbroek", "Zoë d'Arc-Ünal", strings.Repeat("é", MaxWeergavenaamTekens)}
	for _, n := range goed {
		if msg := valideerWeergavenaam(n); msg != "" {
			t.Errorf("%q: onverwacht geweigerd: %s", n, msg)
		}
	}
	fout := map[string]string{
		"te lang":    strings.Repeat("a", MaxWeergavenaamTekens+1),
		"regeleinde": "Mark\nBcc: iemand@example.org",
		"tab":        "Mark\tWestbroek",
		"ongeldig":   "Mark\xff",
		"wagenterug": "Mark\rWestbroek",
	}
	for naam, n := range fout {
		if msg := valideerWeergavenaam(n); msg == "" {
			t.Errorf("%s: %q had geweigerd moeten worden", naam, n)
		}
	}
}
