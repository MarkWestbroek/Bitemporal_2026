package handlers

// registration_schrijfbeleid.go — het toegangsbeleid op het schrijfpad (plan "Simulaties bewaren
// in het register" §4b c, besluiten Mark 12/13-12-2026).
//
// De PEP op het leespad snoeit antwoorden; hier toetst de registratie-engine elke registratie die
// een type onder een beleid raakt (pep.ActiefVoor), vóór de commit en binnen de transactie:
//
//   - per geraakte hoofdentiteit (wijziging.entiteitnaam + entiteit_id van deze registratie, en
//     bij een ongedaanmaking die van de ongedaan gemaakte registratie);
//   - met de handeling van de registratie: registreren, corrigeren, ongedaan maken, of afvoeren
//     als de registratie iets van die entiteit afvoert;
//   - de stand vóór de registratie (het formele moment net ervoor) moet de handeling toestaan als
//     de entiteit toen al bestond: je mag alleen raken wat je mag raken;
//   - de stand erna moet het ook toestaan bij registreren en corrigeren: een run verhuizen naar
//     een project waar je niet mag schrijven, of een modeldeel registreren zonder run in een
//     project van jou, lukt dus niet.
//
// De toets gebruikt het residu van het beleid als SQL op de hoofdentiteit (pep.ResiduNaarSQL, de
// vertaling van het leespad), dus ook voorwaarden door relaties heen, ook terug
// (SimulatieModeldeel.gerelateerde_simulatie_runs…). Een weigering is 403 en draait alles terug.
// Een beheerder en een interne systeemaanroep worden niet getoetst; zonder AUTH_ENABLED is er
// geen ingebouwd beleid (pep/standaardbeleid.go).

import (
	"context"
	"fmt"
	"net/http"
	"sort"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/uptrace/bun"
)

// Handelingen zoals in Toegangsspraak (§4c).
const (
	handelingRegistreren   = "registreren"
	handelingCorrigeren    = "corrigeren"
	handelingOngedaanMaken = "ongedaan maken"
	handelingAfvoeren      = "afvoeren"
)

// geraakteEntiteit: één hoofdentiteit die deze registratie raakt.
type geraakteEntiteit struct {
	naam, id string
	afvoer   bool // de registratie voert iets van deze entiteit af
}

// controleerOngedaanmakingBeleid: bij een ongedaanmaking de stand die ongedaan gemaakt wordt,
// vóór het terugdraaien (registration_core.go). Elke hoofdentiteit van de ongedaan te maken
// registratie die nu bestaat, moet "ongedaan maken" toestaan.
func controleerOngedaanmakingBeleid(ctx context.Context, tx bun.Tx, reg model.Registratie) *RegistreerError {
	if middleware.MagBeheren(ctx) || reg.MaaktOngedaanRegistratieID == nil {
		return nil
	}
	// De rol per domein (controleerSchrijfrol) ook voor de typen van de ongedaan te maken
	// registratie: die staan niet in de wijzigingen van deze aanvraag.
	var namen []string
	if err := tx.NewSelect().Model((*model.Wijziging)(nil)).Column("representatienaam").Distinct().
		Where("registratie_id = ?", *reg.MaaktOngedaanRegistratieID).Scan(ctx, &namen); err != nil {
		return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
	}
	for _, n := range namen {
		if rerr := controleerSchrijfrolVoorType(ctx, n); rerr != nil {
			return rerr
		}
	}
	if pep.Actief() == nil {
		return nil
	}
	geraakt, err := geraakteEntiteitenVan(ctx, tx, []int64{*reg.MaaktOngedaanRegistratieID})
	if err != nil {
		return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: geraakte entiteiten bepalen: %v", err)
	}
	subject := pep.SubjectUitContext(ctx)
	for _, g := range geraakt {
		meta, ok := model.MetaRegistry.GetTypeMeta(g.naam)
		if !ok || meta.Metatype != model.MetatypeEntiteit {
			continue
		}
		bundel := pep.ActiefVoor(meta)
		if bundel == nil {
			continue
		}
		bestaat, err := entiteitBestaat(ctx, tx, meta, g.id, nil)
		if err != nil {
			return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
		}
		if !bestaat {
			continue
		}
		v := toegang.Verzoek{Subject: subject, Handeling: handelingOngedaanMaken, Peilmoment: time.Now()}
		mag, err := voldoetAanResidu(ctx, tx, meta, g.id, bundel.Residu(v, pep.Prefix(meta)), nil)
		if err != nil {
			return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
		}
		if !mag {
			return weigerSchrijven(handelingOngedaanMaken, meta, g.id)
		}
	}
	return nil
}

// controleerSchrijfbeleid toetst de registratie tegen het actieve beleid (zie de kop). Een
// ongedaanmaking is al vóór het terugdraaien getoetst (controleerOngedaanmakingBeleid).
func controleerSchrijfbeleid(ctx context.Context, tx bun.Tx, reg model.Registratie) *RegistreerError {
	if pep.Actief() == nil || middleware.MagBeheren(ctx) || reg.Registratietype == model.RegistratietypeOngedaanmaking {
		return nil
	}
	geraakt, err := geraakteEntiteiten(ctx, tx, reg)
	if err != nil {
		return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: geraakte entiteiten bepalen: %v", err)
	}
	subject := pep.SubjectUitContext(ctx)
	voor := reg.Tijdstip.Add(-time.Microsecond)
	for _, g := range geraakt {
		meta, ok := model.MetaRegistry.GetTypeMeta(g.naam)
		if !ok || meta.Metatype != model.MetatypeEntiteit {
			continue
		}
		bundel := pep.ActiefVoor(meta)
		if bundel == nil {
			continue
		}
		h := handelingVoor(reg, g)
		v := toegang.Verzoek{Subject: subject, Handeling: h, Peilmoment: time.Now()}
		f := bundel.Residu(v, pep.Prefix(meta))

		// Vóór: alleen als de entiteit toen bestond.
		bestond, err := entiteitBestaat(ctx, tx, meta, g.id, &voor)
		if err != nil {
			return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
		}
		if bestond {
			mag, err := voldoetAanResidu(ctx, tx, meta, g.id, f, &voor)
			if err != nil {
				return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
			}
			if !mag {
				return weigerSchrijven(h, meta, g.id)
			}
		}
		// Erna: bij registreren en corrigeren, als de entiteit er nog is.
		if h != handelingRegistreren && h != handelingCorrigeren {
			continue
		}
		bestaat, err := entiteitBestaat(ctx, tx, meta, g.id, nil)
		if err != nil {
			return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
		}
		if !bestaat {
			continue
		}
		mag, err := voldoetAanResidu(ctx, tx, meta, g.id, f, nil)
		if err != nil {
			return newRegistreerErr(http.StatusInternalServerError, "toegangsbeleid: %v", err)
		}
		if !mag {
			return weigerSchrijven(h, meta, g.id)
		}
	}
	return nil
}

func weigerSchrijven(h string, meta model.TypeMeta, id string) *RegistreerError {
	return newRegistreerErr(http.StatusForbidden, "geen toegang volgens het toegangsbeleid: %s van %s %s", h, meta.Typenaam, id)
}

// handelingVoor: de handeling van deze registratie voor deze entiteit.
func handelingVoor(reg model.Registratie, g geraakteEntiteit) string {
	switch reg.Registratietype {
	case model.RegistratietypeCorrectie:
		return handelingCorrigeren
	case model.RegistratietypeOngedaanmaking:
		return handelingOngedaanMaken
	}
	if g.afvoer {
		return handelingAfvoeren
	}
	return handelingRegistreren
}

// geraakteEntiteiten leest de hoofdentiteiten uit de wijzigingen van deze registratie (al
// geschreven, binnen de transactie) en, bij een ongedaanmaking, uit die van de ongedaan gemaakte.
func geraakteEntiteiten(ctx context.Context, tx bun.Tx, reg model.Registratie) ([]geraakteEntiteit, error) {
	return geraakteEntiteitenVan(ctx, tx, []int64{reg.ID})
}

// geraakteEntiteitenVan: de hoofdentiteiten uit de wijzigingen van deze registraties.
func geraakteEntiteitenVan(ctx context.Context, tx bun.Tx, ids []int64) ([]geraakteEntiteit, error) {
	var wijzigingen []model.Wijziging
	if err := tx.NewSelect().Model(&wijzigingen).
		Column("wijzigingstype", "entiteitnaam", "entiteit_id").
		Where("registratie_id IN (?)", bun.In(ids)).Scan(ctx); err != nil {
		return nil, err
	}
	per := map[string]*geraakteEntiteit{}
	for _, w := range wijzigingen {
		if w.Entiteitnaam == "" || w.EntiteitID == "" {
			continue
		}
		k := w.Entiteitnaam + "\x00" + w.EntiteitID
		g := per[k]
		if g == nil {
			g = &geraakteEntiteit{naam: w.Entiteitnaam, id: w.EntiteitID}
			per[k] = g
		}
		if w.Wijzigingstype == model.WijzigingstypeAfvoer {
			g.afvoer = true
		}
	}
	uit := make([]geraakteEntiteit, 0, len(per))
	for _, g := range per {
		uit = append(uit, *g)
	}
	sort.Slice(uit, func(i, j int) bool { return uit[i].naam+uit[i].id < uit[j].naam+uit[j].id })
	return uit, nil
}

// entiteitBestaat: is de entiteit actief op het formele moment peil (nil = nu)?
func entiteitBestaat(ctx context.Context, tx bun.IDB, meta model.TypeMeta, id string, peil *time.Time) (bool, error) {
	q := entiteitQuery(tx, meta, id, peil)
	n, err := q.Count(ctx)
	if err != nil {
		return false, fmt.Errorf("%s %s lezen: %w", meta.Typenaam, id, err)
	}
	return n > 0, nil
}

// voldoetAanResidu: voldoet de entiteit op peil aan de formule?
func voldoetAanResidu(ctx context.Context, tx bun.IDB, meta model.TypeMeta, id string, f toegang.Formule, peil *time.Time) (bool, error) {
	if w, ok := f.Constant(); ok {
		return w, nil
	}
	if pep.ResiduNaarSQL == nil {
		return false, nil // geen vertaling: fail-closed
	}
	q, err := pep.ResiduNaarSQL(entiteitQuery(tx, meta, id, peil), meta, f, peil)
	if err != nil {
		// Niet naar SQL te vertalen: fail-closed (het leespad heeft hier een vangnet per record;
		// het schrijfpad weigert liever).
		return false, nil
	}
	n, err := q.Count(ctx)
	if err != nil {
		return false, fmt.Errorf("beleid op %s %s: %w", meta.Typenaam, id, err)
	}
	return n > 0, nil
}

func entiteitQuery(tx bun.IDB, meta model.TypeMeta, id string, peil *time.Time) *bun.SelectQuery {
	pk := meta.IDKolom
	if pk == "" {
		pk = "id"
	}
	q := tx.NewSelect().Model(meta.SliceFactory()).Where("?TableAlias.? = ?", bun.Ident(pk), id)
	if peil == nil {
		return q.Where("?TableAlias.afvoer IS NULL")
	}
	return q.Where("?TableAlias.opvoer <= ?", *peil).Where("(?TableAlias.afvoer IS NULL OR ?TableAlias.afvoer > ?)", *peil)
}
