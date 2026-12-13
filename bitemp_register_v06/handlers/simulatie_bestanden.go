package handlers

// simulatie_bestanden.go — bestanden bij simulaties in een eigen bucket (plan "Simulaties bewaren
// in het register" §3, besluit Mark 12-12-2026; stap 2a).
//
//	POST /api/simulatie/bestanden      multipart: bestand, naam? → {id, hash, grootte, naam, mediatype, bestond}
//	GET  /api/simulatie/bestanden/:id  de inhoud
//
// Opslag: tabel simulatie_bestand (model.SimulatieBestand); klein (≤ MaxInlineGrootte) inline,
// groter in MinIO in de bucket SIMULATIE_BUCKET (standaard "simulatie") onder sha256/<hash>.
// Dezelfde inhoud wordt één keer bewaard: een tweede upload geeft het bestaande id terug
// (bestond: true), net als een modeldeel dat aan zijn hash herkend wordt.
//
// Wie mag:
//   - uploaden: wie op minstens één project mag schrijven (de kenmerken schrijfprojecten); een
//     bestand zonder record dat het noemt, ruimt de opruimtaak later op;
//   - lezen: wie het uploadde, of wie een run of modeldeel mag bekijken waarvan een veld met het
//     gegevenstype Bestand naar dit bestand wijst (het ingebouwde beleid, als SQL op die run of
//     dat modeldeel). Een beheerder mag alles; zonder AUTH_ENABLED iedereen.
// Een bestand dat je niet mag zien, geeft 404 (niet 403): het bestaan blijkt niet.

import (
	"bytes"
	"crypto/rand"
	"fmt"
	"io"
	"net/http"
	"os"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/filestore"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/toegang"
	"github.com/gin-gonic/gin"
	"github.com/uptrace/bun"
)

// SimulatieBucket: de MinIO-bucket voor simulatiebestanden (env SIMULATIE_BUCKET).
func SimulatieBucket() string {
	if b := strings.TrimSpace(os.Getenv("SIMULATIE_BUCKET")); b != "" {
		return b
	}
	return "simulatie"
}

// simulatieBestandMax: de grootste upload (env SIMULATIE_BESTAND_MAX_MB, standaard 100 MB).
func simulatieBestandMax() int64 {
	if v := os.Getenv("SIMULATIE_BESTAND_MAX_MB"); v != "" {
		if mb, err := strconv.ParseInt(v, 10, 64); err == nil && mb > 0 {
			return mb << 20
		}
	}
	return 100 << 20
}

// MaakSimulatieBestandUploadHandler — POST /api/simulatie/bestanden
func MaakSimulatieBestandUploadHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		gebruiker, mag, err := magSimulatieUploaden(c)
		if err != nil {
			interneFout(c, "rechten voor uploaden bepalen", err)
			return
		}
		if !mag {
			c.JSON(http.StatusForbidden, gin.H{"error": "Uploaden mag wie op minstens één project mag schrijven."})
			return
		}
		max := simulatieBestandMax()
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, max+(1<<20))
		bestand, kop, err := c.Request.FormFile("bestand")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Geen bestand ontvangen (veld 'bestand', max %d MB).", max>>20)})
			return
		}
		defer bestand.Close()
		data, err := io.ReadAll(io.LimitReader(bestand, max+1))
		if err != nil || len(data) == 0 || int64(len(data)) > max {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Het bestand is leeg of groter dan %d MB.", max>>20)})
			return
		}
		hash := filestore.BerekenSHA256(data)
		bestaand := new(model.SimulatieBestand)
		if err := DB.NewSelect().Model(bestaand).Where("hash = ?", hash).Limit(1).Scan(ctx); err == nil {
			c.JSON(http.StatusOK, simulatieBestandUit(bestaand, true))
			return
		}
		naam := strings.TrimSpace(c.PostForm("naam"))
		if naam == "" {
			naam = kop.Filename
		}
		rec := &model.SimulatieBestand{ID: simulatieUUID(), Hash: hash, Naam: schoneBestandsnaam(naam),
			Mediatype: mediatypeVan(kop.Header.Get("Content-Type"), data), Grootte: int64(len(data)), Aangemaakt: time.Now(), Door: gebruiker}
		if int64(len(data)) > MaxInlineGrootte && filestore.Beschikbaar {
			client, err := filestore.Bucket(ctx, SimulatieBucket())
			if err != nil || client == nil {
				interneFout(c, "bucket "+SimulatieBucket(), err)
				return
			}
			rec.ObjectKey = "sha256/" + hash
			if _, err := client.Upload(ctx, rec.ObjectKey, bytes.NewReader(data), int64(len(data)), rec.Mediatype); err != nil {
				interneFout(c, "bestand opslaan", err)
				return
			}
		} else {
			rec.Inhoud = data
		}
		// Twee gelijke uploads tegelijk: de tweede botst op de unieke hash en krijgt het eerste.
		res, err := DB.NewInsert().Model(rec).On("CONFLICT (hash) DO NOTHING").Exec(ctx)
		if err != nil {
			interneFout(c, "bestand vastleggen", err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			if err := DB.NewSelect().Model(bestaand).Where("hash = ?", hash).Limit(1).Scan(ctx); err != nil {
				interneFout(c, "bestand lezen", err)
				return
			}
			c.JSON(http.StatusOK, simulatieBestandUit(bestaand, true))
			return
		}
		c.JSON(http.StatusCreated, simulatieBestandUit(rec, false))
	}
}

// MaakSimulatieBestandDownloadHandler — GET /api/simulatie/bestanden/:id
func MaakSimulatieBestandDownloadHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		rec := new(model.SimulatieBestand)
		if err := DB.NewSelect().Model(rec).Where("id = ?", c.Param("id")).Limit(1).Scan(ctx); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Bestand niet gevonden."})
			return
		}
		mag, err := magSimulatieBestandLezen(c, rec)
		if err != nil {
			interneFout(c, "rechten op het bestand bepalen", err)
			return
		}
		if !mag {
			c.JSON(http.StatusNotFound, gin.H{"error": "Bestand niet gevonden."})
			return
		}
		c.Header("Content-Disposition", fmt.Sprintf("inline; filename=%q", rec.Naam))
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("ETag", `"`+rec.Hash+`"`)
		c.Header("Cache-Control", "private, max-age=31536000, immutable") // de inhoud bij een id verandert niet
		if rec.ObjectKey != "" {
			client, err := filestore.Bucket(ctx, SimulatieBucket())
			if err != nil || client == nil {
				interneFout(c, "bucket "+SimulatieBucket(), err)
				return
			}
			r, _, size, err := client.Download(ctx, rec.ObjectKey)
			if err != nil {
				interneFout(c, "bestand lezen", err)
				return
			}
			defer r.Close()
			c.DataFromReader(http.StatusOK, size, rec.Mediatype, r, nil)
			return
		}
		c.Data(http.StatusOK, rec.Mediatype, rec.Inhoud)
	}
}

// MaakSimulatieModeldeelOpHashHandler — GET /api/simulatie/modeldelen/hash/:hash → {id}
//
// Een modeldeel wordt aan zijn hash herkend en gedeeld tussen runs (plan §2.2). Wie een run
// bewaart, moet een bestaand modeldeel kunnen hergebruiken, ook als hij het nog niet mag zien (het
// leesbeleid laat een modeldeel pas zien als een van zijn runs zichtbaar is). Daarom geeft deze
// route alleen het id, aan wie op minstens één project mag schrijven; wie de hash kent, heeft de
// inhoud al (besluit Mark 13-12: dat lek is geaccepteerd). 404 = nog geen modeldeel met die hash.
func MaakSimulatieModeldeelOpHashHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		_, mag, err := magSimulatieUploaden(c)
		if err != nil {
			interneFout(c, "rechten bepalen", err)
			return
		}
		if !mag {
			c.JSON(http.StatusForbidden, gin.H{"error": "Alleen voor wie op minstens één project mag schrijven."})
			return
		}
		stand, ok1 := model.MetaRegistry.GetTypeMeta("SimulatieModeldeel_SimulatieModeldeelStand_Data")
		ent, ok2 := model.MetaRegistry.GetTypeMeta("SimulatieModeldeel")
		if !ok1 || !ok2 {
			c.JSON(http.StatusNotFound, gin.H{"error": "Domein simulatie niet gebouwd."})
			return
		}
		var ids []int64
		err = DB.NewSelect().TableExpr("? AS d", bun.Ident(stand.Tabelnaam)).
			Join("JOIN ? AS e ON e.id = d.?", bun.Ident(ent.Tabelnaam), bun.Ident(stand.EntiteitIDKolom)).
			ColumnExpr("DISTINCT d.?", bun.Ident(stand.EntiteitIDKolom)).
			Where("d.hash = ?", strings.TrimSpace(c.Param("hash"))).Where("d.afvoer IS NULL").Where("e.afvoer IS NULL").
			Limit(1).Scan(c.Request.Context(), &ids)
		if err != nil {
			interneFout(c, "modeldeel zoeken", err)
			return
		}
		if len(ids) == 0 {
			c.JSON(http.StatusNotFound, gin.H{"error": "Geen modeldeel met deze hash."})
			return
		}
		c.JSON(http.StatusOK, gin.H{"id": ids[0]})
	}
}

func simulatieBestandUit(r *model.SimulatieBestand, bestond bool) gin.H {
	return gin.H{"id": r.ID, "hash": r.Hash, "grootte": r.Grootte, "naam": r.Naam, "mediatype": r.Mediatype, "bestond": bestond}
}

// magSimulatieUploaden: wie op minstens één project mag schrijven (zonder auth: iedereen).
func magSimulatieUploaden(c *gin.Context) (gebruiker string, mag bool, err error) {
	if !middleware.IsAuthEnabled() {
		return "", true, nil
	}
	claims := middleware.GetClaims(c)
	if claims == nil {
		return "", false, nil
	}
	if middleware.IsBeheerder(claims.Rol) {
		return claims.Gebruikersnaam, true, nil
	}
	k, err := ProjectKenmerken(c.Request.Context(), claims.Gebruikersnaam, claims.Rol)
	if err != nil {
		return claims.Gebruikersnaam, false, err
	}
	return claims.Gebruikersnaam, len(k[pep.KenmerkSchrijfprojecten]) > 0, nil
}

// magSimulatieBestandLezen: uploader, beheerder, of een zichtbare run/modeldeel die het noemt.
func magSimulatieBestandLezen(c *gin.Context, rec *model.SimulatieBestand) (bool, error) {
	if !middleware.IsAuthEnabled() {
		return true, nil
	}
	claims := middleware.GetClaims(c)
	if claims == nil {
		return false, nil
	}
	if middleware.IsBeheerder(claims.Rol) || (rec.Door != "" && rec.Door == claims.Gebruikersnaam) {
		return true, nil
	}
	ctx := c.Request.Context()
	subject := pep.SubjectUitContext(ctx)
	for _, v := range bestandVelden() {
		var ids []string
		if err := DB.NewSelect().TableExpr("?", bun.Ident(v.tabel)).ColumnExpr("DISTINCT ?::text", bun.Ident(v.entIDKolom)).
			Where("? = ?", bun.Ident(v.kolom), rec.ID).Where("afvoer IS NULL").Scan(ctx, &ids); err != nil {
			return false, err
		}
		bundel := pep.ActiefVoor(v.entiteit)
		for _, id := range ids {
			if bundel == nil {
				return true, nil
			}
			f := bundel.Residu(toegang.Verzoek{Subject: subject, Handeling: "bekijken", Peilmoment: time.Now()}, pep.Prefix(v.entiteit))
			ok, err := voldoetAanResidu(ctx, DB, v.entiteit, id, f, nil)
			if err != nil {
				return false, err
			}
			if ok {
				return true, nil
			}
		}
	}
	return false, nil
}

// bestandVeld: een kolom met het gegevenstype Bestand in het domein simulatie.
type bestandVeld struct {
	tabel, kolom, entIDKolom string
	entiteit                 model.TypeMeta
}

var (
	bestandVeldenOnce  sync.Once
	bestandVeldenLijst []bestandVeld
)

// bestandVelden zoekt (één keer) in het register de velden van het domein simulatie met het
// gegevenstype Bestand: de _Data-tabellen van run en modeldeel.
func bestandVelden() []bestandVeld {
	bestandVeldenOnce.Do(func() {
		tabellen := DB.Dialect().Tables()
		for _, m := range model.MetaRegistry {
			// De databasevorm (DBFactory): de invoervorm van een hub bevat de datavelden plat,
			// maar de kolom staat alleen in de _Data-tabel.
			if m.Domein != middleware.DomeinSimulatie || m.DBFactory == nil || m.EntiteitIDKolom == "" {
				continue
			}
			ent, ok := model.MetaRegistry.GetBovenliggendeEntiteitMeta(m.Typenaam)
			if !ok {
				continue
			}
			rep := m.DBFactory()
			for _, veld := range bestandJSONVelden(rep) {
				bestandVeldenLijst = append(bestandVeldenLijst, bestandVeld{
					tabel: m.Tabelnaam, kolom: sqlKolomVoorJSONVeld(tabellen, rep, veld), entIDKolom: m.EntiteitIDKolom, entiteit: ent,
				})
			}
		}
	})
	return bestandVeldenLijst
}

// bestandJSONVelden: JSON-namen van de velden met datatype Bestand (schema-tag).
func bestandJSONVelden(rep any) []string {
	var uit []string
	for _, f := range structVelden(rep) {
		if model.ParseSchemaTag(f.Tag.Get("schema")).Datatype == "Bestand" {
			uit = append(uit, jsonNaamVan(f))
		}
	}
	return uit
}

func simulatieUUID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

func schoneBestandsnaam(n string) string {
	n = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`/\"<>|:*?`, r) {
			return '_'
		}
		return r
	}, strings.TrimSpace(n))
	if n == "" {
		n = "bestand"
	}
	if len(n) > 200 {
		n = n[:200]
	}
	return n
}

// mediatypeVan: het opgegeven type als het er netjes uitziet, anders herkend aan de inhoud.
func mediatypeVan(opgegeven string, data []byte) string {
	mt := strings.TrimSpace(opgegeven)
	if i := strings.Index(mt, ";"); i > 0 {
		mt = mt[:i]
	}
	if mt == "" || mt == "application/octet-stream" || strings.ContainsAny(mt, " \"<>") || !strings.Contains(mt, "/") {
		mt = http.DetectContentType(data)
		if i := strings.Index(mt, ";"); i > 0 {
			mt = mt[:i]
		}
	}
	return mt
}

// structVelden: de geëxporteerde velden van de struct achter rep (pointers gevolgd).
func structVelden(rep any) []reflect.StructField {
	t := reflect.TypeOf(rep)
	for t != nil && t.Kind() == reflect.Ptr {
		t = t.Elem()
	}
	if t == nil || t.Kind() != reflect.Struct {
		return nil
	}
	uit := make([]reflect.StructField, 0, t.NumField())
	for i := 0; i < t.NumField(); i++ {
		if f := t.Field(i); f.PkgPath == "" {
			uit = append(uit, f)
		}
	}
	return uit
}
