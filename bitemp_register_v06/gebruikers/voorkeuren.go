package gebruikers

// voorkeuren.go — Studio-voorkeuren per account (plan "Profielsets — een voorinstelling van talen
// per gebruiker", §5.5).
//
// Een voorkeur is een voorinstelling, geen beperking (besluit Mark 02-12-2026): er hangen geen
// rechten aan. De server bewaart één vrij JSON-object per gebruiker en toetst de inhoud niet op
// bestaande talen; de Studio negeert wat ze niet kent. Wel begrensd: de omvang, en de vorm van de
// ene sleutel die nu bestaat (`profielkeuze`), zodat er geen rommel in komt die de Studio breekt.
//
//	{"profielkeuze": {"sets": ["gegevens"], "aan": ["bpmn"], "uit": ["dmn"]}}
//
// Routes (main.go):
//
//	GET /api/auth/me, /api/auth/status   ingelogd: het veld `voorkeuren` (altijd een object)
//	PUT /api/auth/voorkeuren             ingelogd: {voorkeuren: {…}} vervangt de eigen voorkeuren
//	PUT /api/gebruikers/:id/voorkeuren   beheerder: {voorkeuren: {…}} voor een ander (voorinstellen)
//	GET /api/gebruikers                  beheerder: `voorkeuren` per gebruiker
//	POST /api/gebruikers/uitnodigingen   beheerder: `voorkeuren` gaat mee naar het nieuwe account
//
// Een leeg object wist de voorkeuren (dan geldt in de Studio: alle talen). Een gebruiker van een
// andere instantie (`naam@instantie`, op een centrale) is hier geen account: hij krijgt `{}` en
// kan niets bewaren; zijn voorkeuren komen van zijn eigen instantie.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
)

const (
	// MaxVoorkeurenBytes begrenst het hele object (compact geschreven).
	MaxVoorkeurenBytes = 16 * 1024
	// maxProfielkeuzeItems en maxProfielkeuzeLengte begrenzen de lijsten in `profielkeuze`.
	maxProfielkeuzeItems  = 200
	maxProfielkeuzeLengte = 200
)

var legeVoorkeuren = json.RawMessage(`{}`)

// valideerVoorkeuren controleert en normaliseert (compact) een voorkeuren-object. Leeg, null en
// `{}` geven `{}`. Tweede resultaat: de foutmelding, leeg = goed. Zuiver (testbaar).
func valideerVoorkeuren(raw json.RawMessage) (json.RawMessage, string) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || bytes.Equal(raw, []byte("null")) {
		return legeVoorkeuren, ""
	}
	if len(raw) > 4*MaxVoorkeurenBytes { // ruwe grens vóór het ontleden (witruimte telt hier nog mee)
		return nil, fmt.Sprintf("De voorkeuren zijn te groot (hooguit %d bytes).", MaxVoorkeurenBytes)
	}
	var object map[string]json.RawMessage
	if err := json.Unmarshal(raw, &object); err != nil || object == nil {
		return nil, "voorkeuren moet een JSON-object zijn."
	}
	if keuze, ok := object["profielkeuze"]; ok {
		if bytes.Equal(bytes.TrimSpace(keuze), []byte("null")) {
			delete(object, "profielkeuze") // null = geen keuze, zoals afwezig
		} else if msg := valideerProfielkeuze(keuze); msg != "" {
			return nil, msg
		}
	}
	compact, err := json.Marshal(object)
	if err != nil {
		return nil, "voorkeuren is geen geldige JSON."
	}
	if len(compact) > MaxVoorkeurenBytes {
		return nil, fmt.Sprintf("De voorkeuren zijn te groot (hooguit %d bytes).", MaxVoorkeurenBytes)
	}
	return compact, ""
}

// valideerProfielkeuze: een object waarin sets, aan en uit (voor zover aanwezig) lijsten van
// strings zijn. Andere sleutels mogen; of een naam een bestaande taal of set is, toetst de server
// niet.
func valideerProfielkeuze(raw json.RawMessage) string {
	var keuze map[string]json.RawMessage
	if err := json.Unmarshal(raw, &keuze); err != nil || keuze == nil {
		return "profielkeuze moet een object zijn met sets, aan en uit."
	}
	for _, sleutel := range []string{"sets", "aan", "uit"} {
		lijst, ok := keuze[sleutel]
		if !ok {
			continue
		}
		var namen []string
		if err := json.Unmarshal(lijst, &namen); err != nil || namen == nil {
			return fmt.Sprintf("profielkeuze.%s moet een lijst van teksten zijn.", sleutel)
		}
		if len(namen) > maxProfielkeuzeItems {
			return fmt.Sprintf("profielkeuze.%s heeft te veel items (hooguit %d).", sleutel, maxProfielkeuzeItems)
		}
		for _, n := range namen {
			if n == "" || len(n) > maxProfielkeuzeLengte {
				return fmt.Sprintf("profielkeuze.%s bevat een lege of te lange naam.", sleutel)
			}
		}
	}
	return ""
}

// LeesVoorkeuren geeft de voorkeuren van een gebruiker (hub-id); `{}` als er geen zijn.
func LeesVoorkeuren(ctx context.Context, gebruikerID int) (json.RawMessage, error) {
	var rij model.GebruikerVoorkeuren
	err := handlers.DB.NewSelect().Model(&rij).Where("gebruiker_id = ?", gebruikerID).Limit(1).Scan(ctx)
	if err != nil {
		if isGeenRij(err) {
			return legeVoorkeuren, nil
		}
		return nil, err
	}
	if len(rij.Voorkeuren) == 0 {
		return legeVoorkeuren, nil
	}
	return rij.Voorkeuren, nil
}

// ZetVoorkeuren vervangt de voorkeuren van een gebruiker. `voorkeuren` is al gevalideerd
// (valideerVoorkeuren); een leeg object haalt de rij weg.
func ZetVoorkeuren(ctx context.Context, gebruikerID int, voorkeuren json.RawMessage, door string) error {
	if len(voorkeuren) == 0 || bytes.Equal(voorkeuren, legeVoorkeuren) {
		_, err := handlers.DB.NewDelete().Model((*model.GebruikerVoorkeuren)(nil)).Where("gebruiker_id = ?", gebruikerID).Exec(ctx)
		return err
	}
	rij := &model.GebruikerVoorkeuren{GebruikerID: int64(gebruikerID), Voorkeuren: voorkeuren, GewijzigdOp: time.Now(), GewijzigdDoor: door}
	_, err := handlers.DB.NewInsert().Model(rij).
		On("CONFLICT (gebruiker_id) DO UPDATE").
		Set("voorkeuren = EXCLUDED.voorkeuren").
		Set("gewijzigd_op = EXCLUDED.gewijzigd_op").
		Set("gewijzigd_door = EXCLUDED.gewijzigd_door").
		Exec(ctx)
	return err
}

// alleVoorkeuren: de voorkeuren per hub-id (voor het overzicht van de beheerder).
func alleVoorkeuren(ctx context.Context) (map[int64]json.RawMessage, error) {
	var rijen []model.GebruikerVoorkeuren
	if err := handlers.DB.NewSelect().Model(&rijen).Scan(ctx); err != nil {
		return nil, err
	}
	uit := make(map[int64]json.RawMessage, len(rijen))
	for _, r := range rijen {
		uit[r.GebruikerID] = r.Voorkeuren
	}
	return uit, nil
}

// VoorkeurenVoorClaims geeft de voorkeuren van wie er is ingelogd, voor /api/auth/me en
// /api/auth/status (handlers.EigenVoorkeuren). Altijd een object: `{}` bij een gebruiker van een
// andere instantie, een onbekende gebruiker of een leesfout (die in het log komt). Een voorkeur
// mag het inloggen nooit breken.
func VoorkeurenVoorClaims(ctx context.Context, claims *middleware.JWTClaims) json.RawMessage {
	if claims == nil || claims.ViaInstantie != "" || handlers.DB == nil {
		return legeVoorkeuren
	}
	s, err := Zoek(ctx, claims.Gebruikersnaam, time.Now())
	if err != nil || s == nil {
		return legeVoorkeuren
	}
	v, err := LeesVoorkeuren(ctx, s.ID)
	if err != nil {
		fmt.Printf("WARN: voorkeuren van %q lezen mislukt: %v\n", claims.Gebruikersnaam, err)
		return legeVoorkeuren
	}
	return v
}

type voorkeurenRequest struct {
	Voorkeuren json.RawMessage `json:"voorkeuren"`
}

// leesVoorkeurenRequest leest {voorkeuren: {…}} en valideert. false = al beantwoord. Het veld is
// verplicht (ook als het leeg is), zodat een verkeerd gevormde body niet stil alles wist.
func leesVoorkeurenRequest(c *gin.Context) (json.RawMessage, bool) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8*MaxVoorkeurenBytes)
	var req voorkeurenRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige JSON of te groot; geef {\"voorkeuren\": {…}}."})
		return nil, false
	}
	if req.Voorkeuren == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Geef voorkeuren: een object (leeg object = wissen)."})
		return nil, false
	}
	v, msg := valideerVoorkeuren(req.Voorkeuren)
	if msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return nil, false
	}
	return v, true
}

// EigenVoorkeurenHandler verwerkt PUT /api/auth/voorkeuren: de ingelogde gebruiker vervangt zijn
// eigen voorkeuren. Elke rol mag dit; het is een voorinstelling, geen recht.
func EigenVoorkeurenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims := middleware.GetClaims(c)
		if claims == nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Niet ingelogd."})
			return
		}
		if claims.ViaInstantie != "" {
			c.JSON(http.StatusConflict, gin.H{"error": "Je bent hier via een andere instantie; je voorkeuren staan op je eigen instantie.", "reden": "geen_account"})
			return
		}
		v, ok := leesVoorkeurenRequest(c)
		if !ok {
			return
		}
		ctx := c.Request.Context()
		s, err := Zoek(ctx, claims.Gebruikersnaam, time.Now())
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Kon de gebruiker niet opzoeken."})
			return
		}
		if s == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Gebruiker niet gevonden."})
			return
		}
		if err := ZetVoorkeuren(ctx, s.ID, v, claims.Gebruikersnaam); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Voorkeuren bewaren mislukt."})
			return
		}
		c.JSON(http.StatusOK, gin.H{"voorkeuren": v})
	}
}

// ZetVoorkeurenHandler verwerkt PUT /api/gebruikers/:id/voorkeuren (beheerder): voorinstellen
// voor een ander. De gebruiker kan het daarna zelf wijzigen.
func ZetVoorkeurenHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Ongeldige gebruiker-id."})
			return
		}
		v, ok := leesVoorkeurenRequest(c)
		if !ok {
			return
		}
		if !bestaatGebruiker(c, id) {
			return
		}
		door := ""
		if claims := middleware.GetClaims(c); claims != nil {
			door = claims.Gebruikersnaam
		}
		if err := ZetVoorkeuren(c.Request.Context(), id, v, door); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Voorkeuren bewaren mislukt."})
			return
		}
		c.JSON(http.StatusOK, gin.H{"gebruiker_id": id, "voorkeuren": v})
	}
}
