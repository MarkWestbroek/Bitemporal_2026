package handlers

// studio_stempel.go — stempels op een gedeeld project (besluiten Mark 12-12-2026).
//
// Het projectmetamodel kent het datatype Stempel {door, namens?, via?, tijdstip} als waarde van
// `aangemaakt` en `gewijzigd` op Element, Diagram, Map en Kruisverband (web/vite/src/studio/
// projectMetamodel.js). Op een gedeeld project bepaalt de server door, namens en tijdstip:
//
//   - Operaties: de server kijkt niet in de args. Elke operatie krijgt een kop die de server zelf
//     zet (actor uit het token, namens volgens OMNIUM_NAMENS_ACCOUNTS, tijd = servertijd op
//     milliseconden), plus `via` zoals de client die opgeeft. De Studio leidt de stempel bij het
//     toepassen af uit die kop; elke client komt zo op dezelfde stempel uit.
//   - Snapshot (PUT van het hele werkbestand): dat bestand maakt een client zelf. De server
//     controleert daarom elke stempel erin: hij is geldig als dezelfde (door, namens, tijdstip)
//     al in de vorige stand van het project stond, of gelijk is aan de kop van een operatie die
//     nog in het log staat. Een ongeldige stempel wordt weggelaten (keuze Mark 12-12: weglaten,
//     geen 422); het antwoord meldt hoeveel.
//   - Een nieuw project (POST) of een import: niets te controleren; de stempels blijven staan als
//     lokale geschiedenis waarvoor de uploader instaat (keuze Mark 12-12: bewaren).
//
// De controle kent het model niet: hij zoekt in de JSON naar objecten onder de sleutels
// `aangemaakt` en `gewijzigd` met de vorm van een stempel. Wat hij niet afvangt: een echte
// stempel die naar een ander element wordt verplaatst (dat vraagt modelkennis).

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/uptrace/bun"
)

// viaMax: de langste `via` die een client mag opgeven (tekens).
const viaMax = 80

// stempelSleutels: de eigenschappen van het werkbestand die een Stempel als waarde hebben.
var stempelSleutels = []string{"aangemaakt", "gewijzigd"}

// opTijd is de servertijd voor een operatie: UTC, afgerond op milliseconden, zodat de kop in de
// 201, in SSE, in GET …/ops en als ISO-tekst in de Studio (JS Date) hetzelfde moment is.
func opTijd() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }

// geldigeVia: hooguit viaMax tekens, geldige UTF-8, geen stuurtekens.
func geldigeVia(s string) bool {
	if !utf8.ValidString(s) || utf8.RuneCountInString(s) > viaMax {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

// stempelSleutel identificeert een stempel voor de controle. `via` telt niet mee: dat verklaart
// de client zelf.
type stempelSleutel struct {
	door, namens string
	ms           int64
}

func sleutelVan(door, namens string, t time.Time) stempelSleutel {
	return stempelSleutel{door: door, namens: namens, ms: t.UTC().Truncate(time.Millisecond).UnixMilli()}
}

// isStempelvormig: een object dat zich als stempel voordoet (heeft `door` of `tijdstip`).
func isStempelvormig(m map[string]any) bool {
	_, d := m["door"]
	_, t := m["tijdstip"]
	return d || t
}

// leesStempel haalt de sleutel uit een stempelobject; ok=false = geen geldige vorm.
func leesStempel(m map[string]any) (stempelSleutel, bool) {
	door, ok := m["door"].(string)
	if !ok {
		return stempelSleutel{}, false
	}
	ts, ok := m["tijdstip"].(string)
	if !ok {
		return stempelSleutel{}, false
	}
	t, err := time.Parse(time.RFC3339Nano, ts)
	if err != nil {
		return stempelSleutel{}, false
	}
	namens := ""
	if v, bestaat := m["namens"]; bestaat && v != nil {
		if namens, ok = v.(string); !ok {
			return stempelSleutel{}, false
		}
	}
	return sleutelVan(door, namens, t), true
}

// heeftStempelSleutel: snelle voortoets zonder te parsen.
func heeftStempelSleutel(blob []byte) bool {
	for _, k := range stempelSleutels {
		if bytes.Contains(blob, []byte(`"`+k+`"`)) {
			return true
		}
	}
	return false
}

// decodeerJSON leest JSON met behoud van getallen (json.Number), zodat herschrijven niets aan
// de waarden verandert.
func decodeerJSON(blob []byte) (any, error) {
	dec := json.NewDecoder(bytes.NewReader(blob))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, err
	}
	return v, nil
}

// loopStempels bezoekt elke stempel in v. bezoek geeft false terug om hem weg te laten.
// Geeft het aantal weggelaten stempels terug.
func loopStempels(v any, bezoek func(m map[string]any) bool) int {
	n := 0
	switch x := v.(type) {
	case map[string]any:
		for _, k := range stempelSleutels {
			m, ok := x[k].(map[string]any)
			if !ok || !isStempelvormig(m) {
				continue
			}
			if !bezoek(m) {
				delete(x, k)
				n++
			}
		}
		for _, w := range x {
			n += loopStempels(w, bezoek)
		}
	case []any:
		for _, w := range x {
			n += loopStempels(w, bezoek)
		}
	}
	return n
}

// verzamelStempels geeft alle geldig gevormde stempels in een werkbestand.
func verzamelStempels(blob []byte, in map[stempelSleutel]bool) {
	if len(blob) == 0 || !heeftStempelSleutel(blob) {
		return
	}
	v, err := decodeerJSON(blob)
	if err != nil {
		return
	}
	loopStempels(v, func(m map[string]any) bool {
		if s, ok := leesStempel(m); ok {
			in[s] = true
		}
		return true
	})
}

// zuiverStempels laat elke stempel weg die niet in toegestaan staat (of geen geldige vorm heeft).
// Zonder weglatingen komt de invoer ongewijzigd terug.
func zuiverStempels(blob json.RawMessage, toegestaan map[stempelSleutel]bool) (json.RawMessage, int, error) {
	if !heeftStempelSleutel(blob) {
		return blob, 0, nil
	}
	v, err := decodeerJSON(blob)
	if err != nil {
		return nil, 0, err
	}
	n := loopStempels(v, func(m map[string]any) bool {
		s, ok := leesStempel(m)
		return ok && toegestaan[s]
	})
	if n == 0 {
		return blob, 0, nil
	}
	uit, err := json.Marshal(v)
	if err != nil {
		return nil, 0, err
	}
	return uit, n, nil
}

// toegestaneStempels: de stempels in de vorige stand plus de koppen van alle operaties die nog in
// het log van het project staan. Roep aan vóór het compacteren (in dezelfde transactie).
func toegestaneStempels(ctx context.Context, db bun.IDB, projectID string, vorige json.RawMessage) (map[stempelSleutel]bool, error) {
	uit := map[stempelSleutel]bool{}
	verzamelStempels(vorige, uit)
	var koppen []struct {
		Actor  string    `bun:"actor"`
		Namens string    `bun:"namens"`
		Tijd   time.Time `bun:"tijd"`
	}
	err := db.NewSelect().TableExpr("studio_project_ops").
		ColumnExpr("DISTINCT actor, COALESCE(namens, '') AS namens, tijd").
		Where("project_id = ?", projectID).Scan(ctx, &koppen)
	if err != nil {
		return nil, err
	}
	for _, k := range koppen {
		uit[sleutelVan(k.Actor, strings.TrimSpace(k.Namens), k.Tijd)] = true
	}
	return uit, nil
}
