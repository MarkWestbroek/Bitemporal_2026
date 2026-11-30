//go:build integration

package main

// regressie_invarianten_test.go — de bitemporele invarianten (package invarianten) in de
// regressiesuite: na elk scenario van TestRegressieNpLoc, en los tegen een bestaande database.
// Zie docs/REGRESSIETEST.md §Invarianten.

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/invarianten"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/uptrace/bun/driver/pgdriver"
)

// controleerInvarianten laat de test falen als de database na een scenario een invariant
// schendt. In de suite is ook een waarschuwing (doodgeboren rij) een fout: de engine hoort ze
// niet te maken (normalizer-fix 30-11-2026).
func (o *regressieOmgeving) controleerInvarianten(t testing.TB, na string) {
	t.Helper()
	res, err := invarianten.Controleer(context.Background(), o.db)
	if err != nil {
		t.Fatalf("invarianten na %s: %v", na, err)
	}
	if len(res.Gecontroleerd) == 0 {
		t.Fatalf("invarianten na %s: geen enkel type gecontroleerd", na)
	}
	for _, b := range res.Bevindingen {
		t.Errorf("invarianten na %s: %s", na, b)
	}
}

// ── Tijdreizen: het verleden verandert niet ──────────────────────────────────────────────────
//
// Na elk scenario legt de bewaker vast wat GET /full/<pad>?peiltijdstip=<laatste registratie>
// voor elke entiteit teruggeeft. Aan het eind vraagt hij elk moment opnieuw op: het antwoord
// moet letterlijk gelijk zijn, wat er daarna ook geregistreerd, gecorrigeerd of afgevoerd is.
// Enige uitzondering: een latere ongedaanmaking van een registratie van vóór dat moment. Die
// haalt haar wijzigingen met terugwerkende kracht weg (opvoer/afvoer worden leeg), dus dat
// moment is dan bewust anders; zo'n moment wordt overgeslagen en geteld.

type tijdreisMoment struct {
	na       string
	regID    int64
	peil     string
	antwoord map[string]string // pad → canonieke JSON
}

type tijdreisBewaker struct {
	o        *regressieOmgeving
	paden    []string
	momenten []tijdreisMoment
}

func nieuweTijdreisBewaker(o *regressieOmgeving) *tijdreisBewaker {
	b := &tijdreisBewaker{o: o}
	for _, meta := range model.MetaRegistry {
		if meta.Metatype == model.MetatypeEntiteit && meta.Padnaam != "" && meta.Tabelnaam != "" {
			var n int
			if err := o.db.NewRaw(fmt.Sprintf("SELECT count(*) FROM %q", meta.Tabelnaam)).Scan(context.Background(), &n); err != nil || n == 0 {
				continue
			}
			// Alleen entiteiten met een /full-route (niet elk type heeft er een).
			if status, _, _, err := o.doRaw("GET", "/full/"+meta.Padnaam+"?size=1", nil); err == nil && status == 200 {
				b.paden = append(b.paden, meta.Padnaam)
			}
		}
	}
	sort.Strings(b.paden)
	return b
}

// lees haalt alle pagina's van /full/<pad> op het peilmoment en geeft canonieke JSON.
func (b *tijdreisBewaker) lees(t testing.TB, pad, peil string) string {
	t.Helper()
	var alles []any
	for pagina := 1; pagina < 100; pagina++ {
		status, _, raw, err := b.o.doRaw("GET", fmt.Sprintf("/full/%s?peiltijdstip=%s&size=2000&page=%d", pad, url.QueryEscape(peil), pagina), nil)
		if err != nil || status != 200 {
			t.Fatalf("tijdreizen: GET /full/%s op %s: status %d %v: %s", pad, peil, status, err, kort(raw))
		}
		var antwoord any
		if err := json.Unmarshal(raw, &antwoord); err != nil {
			t.Fatalf("tijdreizen: /full/%s: %v", pad, err)
		}
		meer := false
		if m, ok := antwoord.(map[string]any); ok {
			meer, _ = m["has_more"].(bool)
			delete(m, "has_more")
			delete(m, "page")
		}
		alles = append(alles, antwoord)
		if !meer {
			break
		}
	}
	uit, _ := json.Marshal(alles)
	return string(uit)
}

func (b *tijdreisBewaker) legVast(t testing.TB, na string) {
	t.Helper()
	var regID int64
	var tijdstip time.Time
	if err := b.o.db.NewRaw("SELECT id, tijdstip FROM registratie ORDER BY id DESC LIMIT 1").Scan(context.Background(), &regID, &tijdstip); err != nil {
		t.Fatalf("tijdreizen: laatste registratie: %v", err)
	}
	if len(b.momenten) > 0 && b.momenten[len(b.momenten)-1].regID == regID {
		return // niets geregistreerd sinds het vorige moment
	}
	m := tijdreisMoment{na: na, regID: regID, peil: tijdstip.UTC().Format(time.RFC3339Nano), antwoord: map[string]string{}}
	for _, pad := range b.paden {
		m.antwoord[pad] = b.lees(t, pad, m.peil)
	}
	b.momenten = append(b.momenten, m)
}

// controleer vraagt elk vastgelegd moment opnieuw op en vergelijkt.
func (b *tijdreisBewaker) controleer(t testing.TB) {
	t.Helper()
	gecontroleerd, overgeslagen := 0, 0
	for _, m := range b.momenten {
		var vroegste sql.NullInt64
		if err := b.o.db.NewRaw("SELECT min(maakt_ongedaan_registratie_id) FROM registratie WHERE id > ? AND maakt_ongedaan_registratie_id IS NOT NULL", m.regID).
			Scan(context.Background(), &vroegste); err != nil {
			t.Fatalf("tijdreizen: ongedaanmakingen: %v", err)
		}
		if vroegste.Valid && vroegste.Int64 <= m.regID {
			overgeslagen++
			continue
		}
		gecontroleerd++
		for _, pad := range b.paden {
			nu := b.lees(t, pad, m.peil)
			if nu != m.antwoord[pad] {
				t.Errorf("tijdreizen: /full/%s op het moment na %s (registratie %d, %s) geeft nu iets anders dan toen\n  toen: %s\n  nu:   %s",
					pad, m.na, m.regID, m.peil, verschilKort(m.antwoord[pad], nu), verschilKort(nu, m.antwoord[pad]))
			}
		}
	}
	if gecontroleerd == 0 {
		t.Errorf("tijdreizen: geen enkel moment gecontroleerd (%d overgeslagen)", overgeslagen)
	}
	t.Logf("tijdreizen: %d momenten × %d entiteiten opnieuw opgevraagd en gelijk bevonden; %d overgeslagen wegens een latere ongedaanmaking", gecontroleerd, len(b.paden), overgeslagen)
}

// verschilKort geeft een stukje van a rond de eerste plek waar het van b afwijkt.
func verschilKort(a, b string) string {
	i := 0
	for i < len(a) && i < len(b) && a[i] == b[i] {
		i++
	}
	van := i - 120
	if van < 0 {
		van = 0
	}
	tot := i + 200
	if tot > len(a) {
		tot = len(a)
	}
	return "…" + a[van:tot] + "…"
}

// TestInvariantenBestaandeDatabase controleert een bestaande database (bv. een kopie van een
// echt register) zonder er iets in te wijzigen. De binary moet het model van dat register
// bevatten: typen zonder tabel worden overgeslagen en gemeld.
func TestInvariantenBestaandeDatabase(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("INVARIANTEN_DATABASE_URL"))
	if dsn == "" {
		t.Skip("INVARIANTEN_DATABASE_URL niet gezet; test overgeslagen")
	}
	db := sql.OpenDB(pgdriver.NewConnector(pgdriver.WithDSN(dsn)))
	defer db.Close()
	res, err := invarianten.Controleer(context.Background(), db)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%d typen gecontroleerd, %d zonder tabel overgeslagen, %d controles", len(res.Gecontroleerd), len(res.Overgeslagen), res.AantalControles)
	if len(res.OnbekendeTypen) > 0 {
		t.Logf("typen in wijziging die het model niet kent (niet gecontroleerd): %s", strings.Join(res.OnbekendeTypen, ", "))
	}
	for _, b := range res.Bevindingen {
		if b.Waarschuwing {
			t.Log(b)
		} else {
			t.Error(b)
		}
	}
}

// TestInvariantenSlaanAan bewijst dat elke regel afgaat: op een geseede database is er geen
// enkele bevinding; daarna wordt de database per regel met opzet beschadigd (in een transactie
// die wordt teruggedraaid) en moet precies die regel een bevinding geven.
func TestInvariantenSlaanAan(t *testing.T) {
	if strings.TrimSpace(os.Getenv("REGRESSIE_DATABASE_URL")) == "" {
		t.Skip("REGRESSIE_DATABASE_URL niet gezet; test overgeslagen")
	}
	o := nieuweRegressieOmgeving(t)
	o.seedViaReplay()
	ctx := context.Background()

	schoon, err := invarianten.Controleer(ctx, o.db)
	if err != nil {
		t.Fatal(err)
	}
	if len(schoon.Bevindingen) != 0 {
		t.Fatalf("de geseede database hoort schoon te zijn: %v", schoon.Bevindingen)
	}
	if len(schoon.Gecontroleerd) < 10 || schoon.AantalControles < 50 {
		t.Fatalf("te weinig gecontroleerd om iets te bewijzen: %d typen, %d controles", len(schoon.Gecontroleerd), schoon.AantalControles)
	}

	// Eén actieve naam van persoon 3 (hub + data) als doelwit.
	const hub = `natuurlijkpersoon_naam`
	const data = `natuurlijkpersoon_naam_data`
	const wie = `natuurlijkpersoon_id = 3`
	gevallen := []struct {
		regel, typ, sql string
	}{
		{"compositie", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + hub + ` SET afvoer = now() WHERE ` + wie},
		{"compositie", "NatuurlijkPersoon_Naam", `UPDATE natuurlijkpersoon SET afvoer = now() WHERE id = 3`},
		{"kolom-wijziging", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + data + ` SET afvoer = opvoer + interval '1 hour' WHERE ` + wie},
		{"kolom-wijziging", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + data + ` SET opvoer = NULL WHERE ` + wie},
		{"kolom-wijziging", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + data + ` SET opvoer = opvoer + interval '1 second' WHERE ` + wie},
		{"kolom-wijziging", "NatuurlijkPersoon", `UPDATE natuurlijkpersoon SET afvoer = now() WHERE id = 3`},
		{"wijziging-rij", "NatuurlijkPersoon_Naam_Data", `DELETE FROM ` + data + ` WHERE ` + wie},
		{"wijziging-tijd", "wijziging", `UPDATE wijziging SET tijdstip = tijdstip + interval '1 second' WHERE id = (SELECT min(id) FROM wijziging)`},
		{"ongedaan", "wijziging", `UPDATE wijziging SET is_ongedaan_gemaakt = true WHERE id = (SELECT min(id) FROM wijziging)`},
		{"volgorde", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + data + ` SET afvoer = opvoer - interval '1 hour' WHERE ` + wie},
		{"doodgeboren", "NatuurlijkPersoon_Naam_Data", `UPDATE ` + data + ` SET afvoer = opvoer WHERE ` + wie},
	}
	for _, g := range gevallen {
		t.Run(g.regel+" "+g.typ, func(t *testing.T) {
			tx, err := o.db.BeginTx(ctx, nil)
			if err != nil {
				t.Fatal(err)
			}
			defer tx.Rollback()
			res, err := tx.ExecContext(ctx, g.sql)
			if err != nil {
				t.Fatalf("beschadigen: %v", err)
			}
			if n, _ := res.RowsAffected(); n == 0 {
				t.Fatalf("de beschadiging raakte geen rij: %s", g.sql)
			}
			uit, err := invarianten.Controleer(ctx, tx)
			if err != nil {
				t.Fatal(err)
			}
			for _, b := range uit.Bevindingen {
				if b.Regel == g.regel && b.Type == g.typ {
					return
				}
			}
			t.Errorf("regel %s ging niet af voor %s na: %s\nbevindingen: %v", g.regel, g.typ, g.sql, uit.Bevindingen)
		})
	}

	// Na alle teruggedraaide beschadigingen is de database weer schoon.
	na, err := invarianten.Controleer(ctx, o.db)
	if err != nil || len(na.Bevindingen) != 0 {
		t.Fatalf("database niet schoon na de proef: %v %v", err, na.Bevindingen)
	}
}
