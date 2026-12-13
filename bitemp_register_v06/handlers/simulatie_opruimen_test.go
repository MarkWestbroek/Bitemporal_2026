package handlers

import (
	"database/sql"
	"encoding/json"
	"reflect"
	"sort"
	"testing"
	"time"
)

func TestKiesWeg(t *testing.T) {
	nu := time.Date(2026, 12, 13, 12, 0, 0, 0, time.UTC)
	dag := 24 * time.Hour
	runs := []opruimRun{
		{ID: 1, Moment: nu.Add(-10 * dag)},
		{ID: 2, Moment: nu.Add(-5 * dag), Vastgezet: true},
		{ID: 3, Moment: nu.Add(-3 * dag)},
		{ID: 4, Moment: nu.Add(-1 * dag)},
		{ID: 5, Moment: nu.Add(-20 * dag)},
	}
	gelijk := func(naam string, got, want []int64) {
		t.Helper()
		sort.Slice(got, func(i, j int) bool { return got[i] < got[j] })
		if len(got) == 0 && len(want) == 0 {
			return
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %v, want %v", naam, got, want)
		}
	}
	gelijk("alles", kiesWeg(runs, Bewaarbeleid{Soort: "alles"}, nu), nil)
	gelijk("laatste 2", kiesWeg(runs, Bewaarbeleid{Soort: "laatste", Aantal: 2}, nu), []int64{1, 5}) // 4 en 3 blijven, 2 vastgezet
	gelijk("laatste 0 = niets", kiesWeg(runs, Bewaarbeleid{Soort: "laatste", Aantal: 0}, nu), nil) // vangnet
	gelijk("ouderdan 4", kiesWeg(runs, Bewaarbeleid{Soort: "ouderdan", Aantal: 4}, nu), []int64{1, 5}) // 2 is vastgezet
	gelijk("ouderdan 0 = niets", kiesWeg(runs, Bewaarbeleid{Soort: "ouderdan", Aantal: 0}, nu), nil)
	gelijk("onbekend = niets", kiesWeg(runs, Bewaarbeleid{Soort: "raar", Aantal: 1}, nu), nil)
}

func TestBewaarbeleidVoor(t *testing.T) {
	wb := json.RawMessage(`{
	  "project": {"simulatie": {"bewaarbeleid": "ouderdan", "bewaarAantal": 30}},
	  "profielen": {
	    "simulatie": {"elements": {
	      "sc-1": {"data": {"bewaarbeleid": "laatste", "bewaarAantal": 5}},
	      "sc-2": {"data": {"naam": "zonder beleid"}},
	      "sc-3": {"data": {"bewaarbeleid": "alles"}},
	      "sc-4": {"data": {"bewaarbeleid": "laatste", "bewaarAantal": "3"}},
	      "sc-5": {"data": {"bewaarbeleid": "laatste", "bewaarAantal": ""}},
	      "sc-6": {"data": {"bewaarbeleid": "laatste"}},
	      "sc-7": {"data": {"bewaarbeleid": "ouderdan", "bewaarAantal": "0"}},
	      "sc-8": {"data": {"bewaarbeleid": "onzin", "bewaarAantal": 2}}
	    }},
	    "canoniek-uml": {"elements": {
	      "el-9": {"data": {"uuid": "uuid-9", "bewaarbeleid": "laatste", "bewaarAantal": 1}}
	    }}
	  }}`)
	cases := map[string]Bewaarbeleid{
		"sc-1":   {Soort: "laatste", Aantal: 5},
		"sc-2":   {Soort: "ouderdan", Aantal: 30}, // leeg → project
		"sc-3":   {Soort: "alles"},                // expliciet alles gaat voor het project
		"uuid-9": {Soort: "laatste", Aantal: 1},   // gevonden op data.uuid
		"sc-4":   {Soort: "laatste", Aantal: 3},   // aantal als tekst (inspector)
		"sc-5":   {Soort: "alles"},                // leeg aantal: nooit "laatste 0"
		"sc-6":   {Soort: "alles"},                // aantal ontbreekt
		"sc-7":   {Soort: "alles"},                // 0 dagen
		"sc-8":   {Soort: "alles"},                // onbekende soort
		"onbek":  {Soort: "ouderdan", Aantal: 30},
	}
	for sc, want := range cases {
		if got := bewaarbeleidVoor(wb, sc); got != want {
			t.Errorf("%s: %+v, want %+v", sc, got, want)
		}
	}
	if got := bewaarbeleidVoor(json.RawMessage(`{"profielen":{}}`), "x"); got.Soort != "alles" {
		t.Errorf("zonder beleid: %+v", got)
	}
	if got := bewaarbeleidVoor(nil, "x"); got.Soort != "alles" {
		t.Errorf("zonder werkbestand: %+v", got)
	}
	_ = sql.NullInt64{}
}
