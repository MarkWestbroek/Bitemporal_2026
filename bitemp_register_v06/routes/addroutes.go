package routes

import (
	"net/http"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/gin-gonic/gin"
)

/*
Add functional REST routes to the provided router,
including routes for entities, relations and data elements,
as well as bitemporal registration, correction and undoing routes.
*/
// corsMiddleware voegt CORS-headers toe aan elke response.
// Bij een preflight OPTIONS-request worden de extra Allow-headers
// teruggegeven en wordt de keten afgebroken met 204 No Content.
func corsMiddleware() gin.HandlerFunc {
	allowedOrigins := map[string]struct{}{
		"http://test1.pleio.local:8000": {},
		// Lokale frontend dev-servers (Vite)
		"http://localhost:5173": {},
		"http://localhost:5174": {},
		"http://localhost:5175": {},
		// worktrees draaien hun eigen Vite op 5176–5179
		"http://localhost:5176": {},
		"http://localhost:5177": {},
		"http://localhost:5178": {},
		"http://localhost:5179": {},
		"http://127.0.0.1:5173": {},
		"http://127.0.0.1:5174": {},
		"http://127.0.0.1:5175": {},
		// Lokale API/UI combinaties voor devloop buiten Docker
		"http://localhost:8082": {},
		"http://127.0.0.1:8082": {},
		"http://localhost:8182": {},
		"http://127.0.0.1:8182": {},
	}

	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if _, ok := allowedOrigins[origin]; ok {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Header("Vary", "Origin")
		} else if middleware.CentraalOriginToegestaan(origin) {
			// De Studio van een vertrouwde instantie praat rechtstreeks met deze centrale, met een
			// instantiebewijs in de Authorization-header. Zonder Allow-Credentials: de cookie van
			// een account van deze server gaat vanaf dat adres niet mee.
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Vary", "Origin")
			// De Studio van de instantie moet kunnen lezen dat zij te oud is (versiebewaking).
			c.Header("Access-Control-Expose-Headers", middleware.StudioTeOudHeader)
		}

		if c.Request.Method == http.MethodOptions {
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			// X-Omnium-Client: de Studio stuurt zijn client-id mee bij het opslaan van een project
			// (api 0.20.0, 409 project_in_gebruik). Zonder deze header in de lijst weigerde de
			// browser in dev (Vite :5174 → API :8082, cross-origin) de PUT na de preflight:
			// "Naar server sturen mislukt: Failed to fetch" (gemeld door Mark 13-11). In productie
			// is het één origin, dus geen preflight.
			// X-Omnium-Studio: de Studio van een instantie stuurt haar versie mee naar de centrale
			// (middleware/studio_versiebewaking.go). X-Omnium-Doel: het doel van de aanvraag voor
			// het toegangsbeleid (pep.DoelHeader, besluit Mark 20-11).
			c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Omnium-Client, "+middleware.StudioVersieHeader+", X-Omnium-Doel")
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

func SetupMiddleware(router *gin.Engine) {
	// CORS middleware moet vroeg worden geregistreerd, zodat alle routes
	// (ook routes die buiten AddRoutes worden toegevoegd) CORS-headers krijgen.
	router.Use(corsMiddleware())

	// Request body logger — logt POST/PUT/PATCH bodies als APP_DEBUG_LOGS=1.
	// Moet vóór handler-registratie staan, zodat de body wordt opgevangen
	// voordat ShouldBindJSON het consumeert.
	router.Use(handlers.RequestBodyLogger())

	// JWT auth middleware — extraheert en valideert JWT uit httpOnly cookie.
	// Zet claims in context, maar blokkeert niet (dat doet RequireAuth).
	router.Use(middleware.JWTAuthMiddleware())

	// PEP middleware — stuurt autorisatieverzoeken naar OpenFTV PDP (AuthZEN).
	// Alleen actief als AUTH_ENABLED=true EN AUTHZ_PDP_ENABLED=true.
	router.Use(middleware.AuthzPEPMiddleware())

	// Preflight-handler: vangt OPTIONS /*path op zodat Gin het request
	// doorgeeft aan de middleware hierboven (en niet met 405 afwijst).
	router.OPTIONS("/*path", func(c *gin.Context) {})
}

func AddRoutes(router *gin.Engine) {

	// Autorisatie (BE-review 2026-07-07, actiepunt 3):
	// alle muterende routes vereisen minimaal de rol "editor".
	// RequireRol is een no-op zolang AUTH_ENABLED=false (dev-default),
	// dus dit verandert niets aan een omgeving zonder auth.
	editor := middleware.RequireRol("editor")
	// Lezen van registerdata: open, of achter minimaal "viewer" als LEESTOEGANG=documenten
	// (middleware/leestoegang.go). Per type beslist lezer(meta) in addroutes_helper.go.
	lees := middleware.RequireLezer()
	// Met een actief toegangsbeleid (TOEGANG_BUNDEL) zijn plumbing en bestanden alleen voor
	// ingelogde gebruikers; zonder beleid een no-op (pep.PlumbingLezer).
	plumbing := pep.PlumbingLezer()

	//Add Tests routes to router
	router.GET("/tests", lees, handlers.GetTests)
	router.GET("/tests/:id", lees, handlers.GetTest)
	router.DELETE("/tests/:id", editor, handlers.RemoveTest)
	router.POST("/tests", editor, handlers.AddTest)
	router.PUT("/tests/:id", editor, handlers.UpdateTest)

	//Add Entities routes to router (via metamap)
	addMetaRegistryRoutes(router)

	// Full entity routes (via metamap)
	addMetaRegistryFullRoutes(router)

	// Referentielijst routes (/referentielijsten/...)
	addReferentielijstRoutes(router)

	// Registratie routes (read-only + PATCH voor opmerking/bron-velden).
	// POST /registraties en POST /wijzigingen zijn verwijderd (BE-review §3.5):
	// clients konden er audit-records mee aanmaken of vervalsen. Registraties
	// ontstaan uitsluitend via POST /registratie/ (RegistreerCore).
	router.GET("/registraties", lees, plumbing, handlers.MakeGetEntitiesHandler[model.Registratie]("Registraties"))
	router.GET("/registraties/:id", lees, plumbing, handlers.MakeGetEntityHandler[model.Registratie]("Registratie"))
	// PATCH zet alleen de opmerking van een registratie, zonder toets in de engine: bouwer.
	router.PATCH("/registraties/:id", editor, handlers.PatchRegistratie())
	// /registratie/: de laagste schrijfrol; de engine toetst per type de rol van zijn domein
	// (handlers/registration_beheer.go, controleerSchrijfrol).
	schrijfIngang := middleware.RequireRol(middleware.MinsteSchrijfRol)

	// Wijziging routes (read-only)
	router.GET("/wijzigingen", lees, plumbing, handlers.MakeGetEntitiesHandler[model.Wijziging]("Wijzigingen"))
	router.GET("/wijzigingen/:id", lees, plumbing, handlers.MakeGetEntityHandler[model.Wijziging]("Wijziging"))

	// Get registratie met onderliggende wijzigingen (geen generieke handler gebruikt,
	// omdat dit een specifiek afhandeling vroeg, en bovendien toch plumbing is)
	router.GET("/full/registraties", lees, plumbing, handlers.MakeGetRegistratiesMetWijzigingenHandler())
	router.GET("/full/registraties/:id", lees, plumbing, handlers.MakeGetRegistratieMetWijzigingenByIDHandler())

	/*
		=== BELANGRIJKSTE BITEMPORELE REGISTRATIE ENDPOINT ===

		REGISTRATIE, CORRECTIE EN ONGEDAANMAKING ROUTES

		Dit gaat allemaal via /registratie/ en de payload in de de body.

		Zie voorbeelden in de readme.
	*/
	router.POST("/registratie/", schrijfIngang, handlers.RegistreerMetNieuweAanpak())

	// Bestanden (IdeBestand) — upload, download en preview routes
	router.POST("/api/bestanden/upload", editor, handlers.MaakUploadBestandHandler())
	router.GET("/api/bestanden/:id/download", lees, plumbing, handlers.MaakDownloadBestandHandler())
	router.GET("/api/bestanden/:id/preview", lees, plumbing, handlers.MaakPreviewBestandHandler())

	/* IDEE
	Idee voor een generieke registratie/correctie/ongedaanmaking route,
	waarbij het entiteittype en de te corrigeren gegevenselementen in de URL worden meegegeven.
	De body bevat dan de volledige nieuwe versie van de entiteit,
	inclusief alle gegevenselementen.
	De handler haalt de bestaande versie van de entiteit op,
	vergelijkt deze met de nieuwe versie,
	bepaalt welke gegevenselementen zijn gewijzigd
	en maakt op basis daarvan de juiste Registratie en Wijziging records aan.
	Deze aanpak vereist wel dat we in de handler kunnen bepalen
	welke gegevenselementen bij welk entiteittype horen,
	bijvoorbeeld door middel van een map of door gebruik te maken van reflectie.
	*/
	//router.POST("/registreer/:entity", handlers.RegisterEntity)
	//router.POST("/corrigeer/:entity/:id", handlers.CorrectEntity)
	//router.POST("/maakongedaan/:entity/:id", handlers.UndoEntity)
}
