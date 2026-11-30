package gebruikers

// Gebruikersnaam wijzigen (Mark 29-11): een beheerder zet een verkeerd gekozen gebruikersnaam
// recht, bv. een account dat bij het accepteren van een uitnodiging de naam uit het e-mailadres
// kreeg in plaats van de bedoelde technische naam.
//
// De gebruikersnaam staat in het register als GebruikerIdentiteit (enkelvoudig, niet materieel).
// Hernoemen is een opvoer van een nieuwe identiteit met dezelfde weergavenaam en e-mail; de
// engine sluit de vorige vanzelf af, dus de oude naam blijft in de geschiedenis staan.
//
// Buiten het register is de gebruikersnaam de sleutel in vier plumbing-tabellen; die gaan mee:
//
//	studio_projecten.eigenaar         eigenaar van een project
//	studio_project_toegang.subject    toegang per project
//	studio_werkruimtes.gebruiker      tabs en open mappen per project
//	gebruiker_token.gebruikersnaam    persoonlijke API-tokens (blijven werken)
//
// Wat NIET meegaat: velden die beschrijven wie iets deed (aangemaakt_door, bijgewerkt_door,
// actor op het operatielog, gebruiker_uitnodiging.gebruikersnaam): dat is geschiedenis. En de
// omgevingsvariabelen REGISTRATIE_SCHRIJFFILTER en OMNIUM_NAMENS_ACCOUNTS: die kan de server
// niet zelf aanpassen. Het antwoord waarschuwt als de oude naam daarin voorkomt; tot iemand ze
// bijwerkt verliest het account een beperking (schrijffilter) of een recht (namens).
//
// Een sessie (JWT) met de oude naam werkt daarna niet meer: de rol wordt per verzoek op naam
// uit het register gelezen. Het account logt opnieuw in met de nieuwe naam.

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

// hernoemTabellen: model (voor de tabelnaam) en kolom waarin de gebruikersnaam een sleutel is.
var hernoemTabellen = []struct {
	model any
	tabel string // voor meldingen
	kolom string
}{
	{(*model.StudioProject)(nil), "studio_projecten", "eigenaar"},
	{(*model.StudioProjectToegang)(nil), "studio_project_toegang", "subject"},
	{(*model.StudioWerkruimte)(nil), "studio_werkruimtes", "gebruiker"},
	{(*model.GebruikerToken)(nil), "gebruiker_token", "gebruikersnaam"},
}

type hernoemRequest struct {
	Gebruikersnaam string `json:"gebruikersnaam"`
}

// valideerNieuweNaam: het patroon van de uitnodiging; lege string = goed. Zuiver (testbaar).
func valideerNieuweNaam(oud, nieuw string) string {
	if !gebruikersnaamPatroon.MatchString(nieuw) {
		return "Gebruikersnaam: 3 tot 64 tekens, letters, cijfers, punt, - of _, beginnend met een letter of cijfer."
	}
	if nieuw == oud {
		return "De nieuwe gebruikersnaam is gelijk aan de huidige."
	}
	return ""
}

// waarschuwingenVoorOudeNaam: omgevingsvariabelen die de oude naam noemen (de server past ze
// niet aan). Zuiver op de meegegeven waarden (testbaar).
func waarschuwingenVoorOudeNaam(oud, nieuw, schrijffilter, namensAccounts string) []string {
	var uit []string
	if filter, err := middleware.ParseSchrijffilter(schrijffilter); err == nil {
		if _, ok := filter[oud]; ok {
			uit = append(uit, fmt.Sprintf("REGISTRATIE_SCHRIJFFILTER noemt %s: zet daar %s neer, anders schrijft het account zonder beperking.", oud, nieuw))
		}
	}
	for _, d := range strings.Split(namensAccounts, ",") {
		if strings.TrimSpace(d) == oud {
			uit = append(uit, fmt.Sprintf("OMNIUM_NAMENS_ACCOUNTS noemt %s: zet daar %s neer, anders mag het account niet meer namens een ander schrijven.", oud, nieuw))
			break
		}
	}
	return uit
}

// HernoemHandler — PUT /api/gebruikers/:id/gebruikersnaam (beheerder) met {"gebruikersnaam": "…"}.
func HernoemHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige gebruiker-id."})
			return
		}
		var req hernoemRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON."})
			return
		}
		nieuw := strings.TrimSpace(req.Gebruikersnaam)
		ctx := c.Request.Context()
		nu := time.Now()
		alle, err := LaadAlle(ctx, nu)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Gebruikers lezen mislukt: " + err.Error()})
			return
		}
		var huidig *Stand
		for i := range alle {
			if alle[i].ID == id {
				huidig = &alle[i]
			}
		}
		if huidig == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Gebruiker niet gevonden."})
			return
		}
		oud := huidig.Gebruikersnaam
		if msg := valideerNieuweNaam(oud, nieuw); msg != "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": msg})
			return
		}
		for _, g := range alle {
			if g.Gebruikersnaam == nieuw {
				c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("De gebruikersnaam %s is al in gebruik.", nieuw)})
				return
			}
		}
		// Geen oude rijen op de nieuwe naam (bv. van een beëindigd account): die zouden anders
		// stilzwijgend rechten aan het hernoemde account geven.
		for _, t := range hernoemTabellen {
			n, err := handlers.DB.NewSelect().Model(t.model).Where("? = ?", bun.Ident(t.kolom), nieuw).Count(ctx)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("%s lezen mislukt: %v", t.tabel, err)})
				return
			}
			if n > 0 {
				c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("De naam %s komt nog voor in %s (%d rijen, van een eerder account); ruim die eerst op of kies een andere naam.", nieuw, t.tabel, n)})
				return
			}
		}

		// Eerst de plumbing in een transactie (nog niet vastgelegd), dan de registratie; mislukt
		// die, dan rollen we de plumbing terug. Andersom zou een mislukte update een account
		// zonder projecten achterlaten.
		tx, err := handlers.DB.BeginTx(ctx, &sql.TxOptions{})
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		defer func() { _ = tx.Rollback() }()
		bijgewerkt := map[string]int64{}
		for _, t := range hernoemTabellen {
			res, err := tx.NewUpdate().Model(t.model).Set("? = ?", bun.Ident(t.kolom), nieuw).Where("? = ?", bun.Ident(t.kolom), oud).Exec(ctx)
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("%s bijwerken mislukt: %v", t.tabel, err)})
				return
			}
			if n, _ := res.RowsAffected(); n > 0 {
				bijgewerkt[t.tabel] = n
			}
		}
		door := ""
		if claims := middleware.GetClaims(c); claims != nil {
			door = claims.Gebruikersnaam
		}
		if err := registreerNieuweNaam(ctx, huidig, nieuw, door); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		if err := tx.Commit(); err != nil {
			// Zeldzaam: het register heeft de nieuwe naam, de plumbing niet. Met de oude naam
			// nogmaals hernoemen kan niet meer; meld het zodat een beheerder het ziet.
			c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("Gebruikersnaam is in het register %s, maar eigenaarschap en projecttoegang meenemen mislukte: %v. Zet ze handmatig van %s naar %s.", nieuw, err, oud, nieuw)})
			return
		}
		middleware.VergeetGebruikerStand()
		c.JSON(http.StatusOK, gin.H{
			"oud": oud, "nieuw": nieuw, "bijgewerkt": bijgewerkt,
			"waarschuwingen": waarschuwingenVoorOudeNaam(oud, nieuw, os.Getenv(middleware.SchrijffilterEnv), os.Getenv("OMNIUM_NAMENS_ACCOUNTS")),
		})
	}
}

// registreerNieuweNaam: opvoer van een nieuwe GebruikerIdentiteit (de engine sluit de vorige af).
func registreerNieuweNaam(ctx context.Context, huidig *Stand, nieuw, door string) error {
	identiteit := map[string]any{"gebruiker_id": huidig.ID, "gebruikersnaam": nieuw}
	if huidig.Weergavenaam != "" {
		identiteit["weergavenaam"] = huidig.Weergavenaam
	}
	if huidig.Email != "" {
		identiteit["email"] = huidig.Email
	}
	b := bron
	opmerking := fmt.Sprintf("Gebruikersnaam %s → %s", huidig.Gebruikersnaam, nieuw)
	if door != "" {
		opmerking += " door " + door
	}
	raw, err := json.Marshal(map[string]any{
		"registratie": model.Registratie{Registratietype: model.RegistratietypeRegistratie, Bron: &b, Opmerking: &opmerking},
		"wijzigingen": []map[string]any{{"opvoer": map[string]any{"gebruikeridentiteit": identiteit}}},
	})
	if err != nil {
		return err
	}
	if _, rerr := handlers.RegistreerJSONCore(middleware.AlsSysteem(ctx), raw, model.RegistratietypeRegistratie,
		handlers.AuditMeta{RawBody: raw, RequestPath: "/api/gebruikers/:id/gebruikersnaam", RequestMethod: "PUT"}); rerr != nil {
		return fmt.Errorf("gebruikersnaam registreren: %s", rerr.Msg)
	}
	return nil
}
