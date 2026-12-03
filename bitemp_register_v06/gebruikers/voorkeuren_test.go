package gebruikers

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestValideerVoorkeuren(t *testing.T) {
	for naam, g := range map[string]struct{ in, uit string }{
		"leeg":              {``, `{}`},
		"null":              {`null`, `{}`},
		"leeg object":       {` { } `, `{}`},
		"profielkeuze":      {`{ "profielkeuze": {"sets": ["gegevens"], "aan": [], "uit": ["dmn"]} }`, `{"profielkeuze":{"sets":["gegevens"],"aan":[],"uit":["dmn"]}}`},
		"alleen sets":       {`{"profielkeuze":{"sets":["a"]}}`, `{"profielkeuze":{"sets":["a"]}}`},
		"keuze null":        {`{"profielkeuze":null}`, `{}`},
		"onbekende sleutel": {`{"thema":"donker"}`, `{"thema":"donker"}`},
		"extra in keuze":    {`{"profielkeuze":{"sets":[],"later":1}}`, `{"profielkeuze":{"sets":[],"later":1}}`},
	} {
		uit, msg := valideerVoorkeuren(json.RawMessage(g.in))
		if msg != "" {
			t.Errorf("%s: onverwachte fout %q", naam, msg)
			continue
		}
		// Sleutelvolgorde van een map is in Go gesorteerd; vergelijk als JSON.
		var a, b any
		_ = json.Unmarshal(uit, &a)
		_ = json.Unmarshal([]byte(g.uit), &b)
		ja, _ := json.Marshal(a)
		jb, _ := json.Marshal(b)
		if string(ja) != string(jb) {
			t.Errorf("%s: kreeg %s, verwacht %s", naam, uit, g.uit)
		}
	}
	lang := `"` + strings.Repeat("x", maxProfielkeuzeLengte+1) + `"`
	veel := "[" + strings.TrimSuffix(strings.Repeat(`"a",`, maxProfielkeuzeItems+1), ",") + "]"
	for naam, in := range map[string]string{
		"lijst":             `["a"]`,
		"tekst":             `"a"`,
		"getal":             `3`,
		"kapot":             `{"a":`,
		"keuze geen object": `{"profielkeuze":["a"]}`,
		"sets geen lijst":   `{"profielkeuze":{"sets":"a"}}`,
		"sets null":         `{"profielkeuze":{"sets":null}}`,
		"getal in lijst":    `{"profielkeuze":{"aan":[1]}}`,
		"lege naam":         `{"profielkeuze":{"uit":[""]}}`,
		"te lange naam":     `{"profielkeuze":{"uit":[` + lang + `]}}`,
		"te veel items":     `{"profielkeuze":{"sets":` + veel + `}}`,
		"te groot":          `{"x":"` + strings.Repeat("y", MaxVoorkeurenBytes) + `"}`,
	} {
		if _, msg := valideerVoorkeuren(json.RawMessage(in)); msg == "" {
			t.Errorf("%s: verwacht een fout", naam)
		}
	}
}
