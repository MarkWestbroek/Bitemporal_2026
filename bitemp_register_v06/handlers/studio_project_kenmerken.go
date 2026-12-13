package handlers

// studio_project_kenmerken.go — de projectrechten van een gebruiker als lijsten, voor het
// toegangsbeleid (pep/projectkenmerken.go; plan "Simulaties bewaren in het register" §4b).
//
// Dezelfde beslisregel als bij het openen van een project (besluitProjectRecht): beheerder en
// eigenaar beheren, verder lezen of schrijven per gebruiker of voor iedereen ("*"), en onder de
// rol modelleur hooguit lezen. Gearchiveerde projecten (samengevoegde branches) tellen mee: hun
// runs blijven leesbaar voor wie het project mocht lezen.

import (
	"context"
	"sort"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
)

// ProjectKenmerken geeft {leesprojecten, schrijfprojecten, beheerprojecten} voor deze gebruiker.
func ProjectKenmerken(ctx context.Context, gebruiker, rol string) (map[string][]string, error) {
	var projecten []model.StudioProject
	if err := DB.NewSelect().Model(&projecten).Column("id", "eigenaar").Scan(ctx); err != nil {
		return nil, err
	}
	var acl map[string]map[string]ProjectRecht
	if middleware.IsAuthEnabled() && !middleware.IsBeheerder(rol) {
		var err error
		if acl, err = aclVoor(ctx, DB, gebruiker, ""); err != nil {
			return nil, err
		}
	}
	return projectLijsten(projecten, middleware.IsAuthEnabled(), rol, gebruiker, acl), nil
}

// projectLijsten is de zuivere kern van ProjectKenmerken (testbaar zonder database).
func projectLijsten(projecten []model.StudioProject, authAan bool, rol, gebruiker string, acl map[string]map[string]ProjectRecht) map[string][]string {
	var lees, schrijf, beheer []string
	for _, p := range projecten {
		switch besluitProjectRecht(authAan, rol, gebruiker, p.Eigenaar, acl[p.ID]) {
		case RechtBeheren:
			beheer = append(beheer, p.ID)
			schrijf = append(schrijf, p.ID)
			lees = append(lees, p.ID)
		case RechtSchrijven:
			schrijf = append(schrijf, p.ID)
			lees = append(lees, p.ID)
		case RechtLezen:
			lees = append(lees, p.ID)
		}
	}
	sort.Strings(lees)
	sort.Strings(schrijf)
	sort.Strings(beheer)
	return map[string][]string{
		pep.KenmerkLeesprojecten:    lees,
		pep.KenmerkSchrijfprojecten: schrijf,
		pep.KenmerkBeheerprojecten:  beheer,
	}
}
