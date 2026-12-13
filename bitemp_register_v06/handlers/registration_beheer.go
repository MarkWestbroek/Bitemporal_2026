package handlers

// registration_beheer.go — het beheerdomein (Gebruiker en rollen) mag alleen een admin wijzigen
// (docs/plans/gebruikersbeheer/). De gegenereerde routes van dat domein vragen al admin
// (routes/leestoegang.go), maar een registratie kan ook via /registratie/, PATCH, DELETE of een
// GraphQL-mutatie binnenkomen; daarom controleert de engine het zelf.

import (
	"context"
	"net/http"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// controleerBeheerdomein weigert (403) als een wijziging een type uit het beheerdomein raakt
// en de aanroeper geen admin is (en geen interne systeemaanroep).
func controleerBeheerdomein(ctx context.Context, wijzigingen []model.WijzigingRequest) *RegistreerError {
	if middleware.MagBeheren(ctx) {
		return nil
	}
	for _, w := range wijzigingen {
		naam := ""
		if w.Opvoer != nil {
			naam = w.Opvoer.Representatienaam
		} else if w.Afvoer != nil {
			naam = w.Afvoer.Representatienaam
		}
		if meta, ok := model.MetaRegistry.GetTypeMeta(naam); ok && middleware.IsBeheerdomein(meta.Domein) {
			return newRegistreerErr(http.StatusForbidden, "domein %s mag alleen een beheerder wijzigen (meldingen: via /api/meldingen)", meta.Domein)
		}
	}
	return nil
}

// controleerSchrijfrol weigert (403) als de aanroeper niet de rol heeft voor het domein van een
// geraakt type (middleware.SchrijfRolVoorDomein: bouwer, in simulatie modelleur). De algemene
// ingangen laten de laagste schrijfrol door; hier valt de echte beslissing.
func controleerSchrijfrol(ctx context.Context, wijzigingen []model.WijzigingRequest) *RegistreerError {
	for _, w := range wijzigingen {
		naam := ""
		if w.Opvoer != nil {
			naam = w.Opvoer.Representatienaam
		} else if w.Afvoer != nil {
			naam = w.Afvoer.Representatienaam
		}
		if rerr := controleerSchrijfrolVoorType(ctx, naam); rerr != nil {
			return rerr
		}
	}
	return nil
}

func controleerSchrijfrolVoorType(ctx context.Context, typenaam string) *RegistreerError {
	meta, ok := model.MetaRegistry.GetTypeMeta(typenaam)
	if !ok || middleware.MagSchrijvenInDomein(ctx, meta.Domein) {
		return nil
	}
	return newRegistreerErr(http.StatusForbidden, "Onvoldoende rechten. Vereist: %s voor domein %s.",
		middleware.ToekenbareNaam(middleware.SchrijfRolVoorDomein(meta.Domein)), meta.Domein)
}
