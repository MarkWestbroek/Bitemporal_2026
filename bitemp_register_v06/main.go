package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
	"github.com/uptrace/bun"
	"github.com/uptrace/bun/dialect/pgdialect"
	"github.com/uptrace/bun/driver/pgdriver"
	"github.com/uptrace/bun/extra/bundebug"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/dbsetup"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/dynql"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/filestore"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/gebruikers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/handlers"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/meldingen"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/middleware"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/notificaties"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/pep"
	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/routes"
)

var commit = "dev"
var buildTime = "17 april 2026 om 22.54"

func main() {
	loadDotEnvIfPresent()

	// `bitemp-go-api startup-rebuild`: door de devloop-entrypoint aangeroepen vóór de API start.
	// Bouwt de code opnieuw uit de actieve schema-versie als die verschilt van wat er gebouwd is
	// (handlers/rebuild_core.go). Exit 43 = nieuwe binary, 0 = niets te doen of mislukt.
	if len(os.Args) > 1 && os.Args[1] == "startup-rebuild" {
		os.Exit(startupRebuild())
	}
	// `bitemp-go-api zelftest`: bouwt de router (alle routes registreren, GraphQL-schema, PEP)
	// zonder database en zonder te luisteren. Door de rebuild aangeroepen op een vers gebouwde
	// binary vóór die de draaiende vervangt: een panic bij het opstarten (bv. twee typen met
	// dezelfde padnaam, Fundament 23-10-2026) mag nooit geactiveerd worden. Exit 0 = goed.
	if len(os.Args) > 1 && os.Args[1] == "zelftest" {
		os.Exit(zelftest())
	}
	// `bitemp-go-api dbproef`: de tabelaanmaak van dit model op de database uitvoeren in een
	// transactie en terugdraaien (dbsetup.Proef). De rebuild draait dit na de zelftest op de
	// nieuwe binary, vóór activeren: wat bij het opstarten zou falen, faalt nu zonder gevolgen.
	if len(os.Args) > 1 && os.Args[1] == "dbproef" {
		os.Exit(dbproef())
	}

	// `bitemp-go-api invarianten`: de bitemporele invarianten controleren op de database van dit
	// register, in één alleen-lezen transactie (invarianten_cmd.go). Exit 0 = geen fouten.
	if len(os.Args) > 1 && os.Args[1] == "invarianten" {
		os.Exit(invariantenCommando())
	}

	fmt.Println("Bitemp Go API Project")
	fmt.Printf("build commit: %s, build time: %s\n", commit, buildTime)
	dropTablesEnabled := isDropTablesEnabled()
	fmt.Printf("admin drop tables enabled: %t\n", dropTablesEnabled)
	if dropTablesEnabled && isProductionEnvironment() {
		fmt.Println("WARNING: ALLOW_DROP_TABLES=true while running in production context")
	}
	fmt.Printf("devtools endpoints (/admin/*) meegecompileerd: %t\n", handlers.DevtoolsEnabled)
	if !handlers.DevtoolsEnabled {
		fmt.Println("  (devloop/rebuild/droptables vereisen een build met -tags devtools)")
	}

	// Registratie-tijdmodus: synthetisch (demo, default) of klok (productie).
	// Zie handlers/registratie_tijd.go en .env.example (REGISTRATIE_TIJD).
	tijdModus := handlers.RegistratieTijdModus()
	fmt.Printf("registratie-tijdmodus: %s\n", tijdModus)
	if tijdModus == handlers.RegistratieTijdSynthetisch && isProductionEnvironment() {
		fmt.Println("WARNING: REGISTRATIE_TIJD=synthetisch in productiecontext — registraties krijgen fictieve demo-tijdstippen; zet REGISTRATIE_TIJD=klok voor echte implementaties")
	}

	// Schrijffilter per account (middleware/schrijffilter.go, REGISTRATIE_SCHRIJFFILTER).
	{
		typen := make([]string, 0, len(model.MetaRegistry))
		for naam := range model.MetaRegistry {
			typen = append(typen, naam)
		}
		if regel := middleware.BeschrijfInstanties(); regel != "" {
			fmt.Println(regel)
		}
		if regel := middleware.BeschrijfVersiebewaking(); regel != "" {
			fmt.Println(regel)
		}
		if regel := middleware.BeschrijfUitgifte(); regel != "" {
			fmt.Println(regel)
		}
		if regel := middleware.BeschrijfSchrijffilter(typen); regel != "" {
			fmt.Println(regel)
		}
	}

	// Verbinding met PostgreSQL. Is de database (nog) niet klaar, dan wachten we (db_wachten.go);
	// lukt dat niet binnen DB_WACHT_TIJD, dan exitcode 44: de devloop-entrypoint stopt de
	// container dan zonder terug te vallen op het baseline-model.
	db, err := verbindMetDatabase("start")
	if err != nil {
		fmt.Println("FATAL: geen database:", err)
		os.Exit(handlers.ExitCodeDatabaseNietBereikbaar)
	}
	fmt.Println("Succesfully connected to the database.")
	defer db.Close()

	// Create the "tasks" table in the database if it doesn't exist
	err = dbsetup.CreateTables(db)
	if err != nil {
		fmt.Println("Failed to create table:", err)
		// Viel de database weg tijdens de tabelaanmaak, dan ligt het niet aan het model.
		if pingErr := dbBereikbaar(db); pingErr != nil {
			fmt.Println("FATAL: database weggevallen tijdens de tabelaanmaak:", pingErr)
			db.Close()
			os.Exit(handlers.ExitCodeDatabaseNietBereikbaar)
		}
		return
	}
	fmt.Println("Table(s) created successfully or they were already present.")

	// Add a query hook for logging only when explicitly enabled.
	if isBunDebugEnabled() {
		db.AddQueryHook(bundebug.NewQueryHook(
			bundebug.WithVerbose(true),
		))
	}

	// Ping the database to test the connection
	err = db.Ping()
	if err != nil {
		fmt.Println("Failed to connect to the database")
		return
	}
	// Connection successful
	fmt.Println("Succesfully connected to the database.")

	handlers.DB = db

	// Seed admin-gebruiker als AUTH_ENABLED en ADMIN_USERNAME/ADMIN_PASSWORD zijn ingesteld
	if middleware.IsAuthEnabled() {
		// BE-review actiepunt 3: met auth aan is een expliciet JWT_SECRET verplicht
		// (en in productie geen dev-default). Anders weigeren we te starten.
		if err := middleware.ValideerAuthConfiguratie(isProductionEnvironment()); err != nil {
			fmt.Println("FATAL:", err)
			return
		}
		// De admin-seed draait ná NewRouter: hij gaat via de registratie-engine en leest het
		// register via dynql, dat pas na BuildSchema klaar is (zie hieronder).
	}

	// Initialiseer MinIO filestore (optioneel — graceful degradation als niet geconfigureerd)
	if err := filestore.Init(); err != nil {
		fmt.Println("WARN: MinIO initialisatie mislukt:", err)
		fmt.Println("Bestandsopslag beperkt tot inline (database).")
	}

	// Create router and register routes
	router := NewRouter()

	// Gebruikersbeheer (docs/plans/gebruikersbeheer/): de gebruiker is een bitemporele entiteit
	// (domein beheer). Eerst de oude platte tabel overzetten, dan de eerste admin, en vanaf nu
	// leest de middleware rol en status per verzoek uit het register.
	if middleware.IsAuthEnabled() {
		sysCtx := context.Background()
		if err := gebruikers.MigreerOudeGebruikers(sysCtx); err != nil {
			fmt.Println("WARN: overzetten van de oude gebruikers mislukt:", err)
		}
		if err := gebruikers.SeedAdmin(sysCtx); err != nil {
			fmt.Println("WARN: Admin-seed mislukt:", err)
		}
		middleware.ZetGebruikerResolver(gebruikers.Resolver)
		// Projectrechten als kenmerken van de aanvrager voor het toegangsbeleid
		// (leesprojecten/schrijfprojecten/beheerprojecten; pep/projectkenmerken.go).
		pep.ZetProjectKenmerkenResolver(handlers.ProjectKenmerken)
		middleware.ZetTokenResolver(gebruikers.TokenResolver)
		// Eenmalig: bestaande gebruikers houden toegang tot bestaande Studio-projecten,
		// vóór "alles dicht tenzij" (handlers/studio_project_toegang.go).
		if alle, err := gebruikers.LaadAlle(sysCtx, time.Now()); err != nil {
			fmt.Println("WARN: gebruikers laden voor de projecttoegang mislukt:", err)
		} else {
			lijst := make([]handlers.GebruikerMetRol, 0, len(alle))
			for _, g := range alle {
				lijst = append(lijst, handlers.GebruikerMetRol{Gebruikersnaam: g.Gebruikersnaam, Rol: g.HoogsteRol()})
			}
			if n, err := handlers.MigreerProjectToegangV1(sysCtx, db, lijst); err != nil {
				fmt.Println("WARN: projecttoegang migreren mislukt:", err)
			} else if n > 0 {
				fmt.Printf("Studio: %d toegangsrijen gezet voor bestaande gebruikers en projecten (eenmalig)\n", n)
			}
		}
	}

	//run the server
	router.Run()

}

// dbproef: zie main en dbsetup/proef.go. Exit 0 = het model past op de database.
func dbproef() int {
	// Exit 44: de database was niet bereikbaar; dat zegt niets over het model (de rebuild
	// markeert de versie dan niet als mislukt).
	db, err := connectToDatabase()
	if err != nil {
		fmt.Println("DBPROEF MISLUKT: database niet bereikbaar:", err)
		return handlers.ExitCodeDatabaseNietBereikbaar
	}
	defer db.Close()
	if err := dbBereikbaar(db); err != nil {
		fmt.Println("DBPROEF MISLUKT: database niet bereikbaar:", err)
		return handlers.ExitCodeDatabaseNietBereikbaar
	}
	if err := dbsetup.Proef(context.Background(), db); err != nil {
		fmt.Println("DBPROEF MISLUKT:", err)
		if pingErr := dbBereikbaar(db); pingErr != nil {
			fmt.Println("DBPROEF: database weggevallen tijdens de proef:", pingErr)
			return handlers.ExitCodeDatabaseNietBereikbaar
		}
		return 1
	}
	fmt.Println("DBPROEF OK: tabelaanmaak slaagt op deze database (teruggedraaid)")
	return 0
}

// zelftest bouwt de router en vangt een panic op; zie main.
func zelftest() (code int) {
	defer func() {
		if r := recover(); r != nil {
			fmt.Println("ZELFTEST MISLUKT:", r)
			code = 1
		}
	}()
	gin.SetMode(gin.TestMode)
	_ = NewRouter()
	fmt.Println("ZELFTEST OK: router gebouwd")
	return 0
}

// startupRebuild voert de startup-rebuild uit (zie main) en geeft de exitcode voor de entrypoint.
//
// Een database die niet bereikbaar of niet leesbaar is, is iets anders dan "geen actieve
// schema-versie" (Fundament 24-11-2026): dan proberen we opnieuw met oplopende pauzes, en na
// DB_WACHT_TIJD volgt exitcode 44. De ingebakken code (baseline) start dan NIET; de entrypoint
// stopt de container en Kubernetes start hem opnieuw.
func startupRebuild() int {
	fmt.Println("=== Startup-rebuild: actieve schema-versie vergelijken met de gebouwde code ===")
	code := 0
	err := probeerTotDatabaseKlaar("startup-rebuild", func() error {
		c, dbFout := startupRebuildPoging()
		code = c
		return dbFout
	})
	if err != nil {
		fmt.Println("startup-rebuild: database niet bereikbaar; de container stopt (exit 44) zonder terugval op het baseline-model:", err)
		return handlers.ExitCodeDatabaseNietBereikbaar
	}
	return code
}

// startupRebuildPoging is één poging. dbFout != nil: de database was niet bereikbaar of niet
// leesbaar, opnieuw proberen. Anders is code de exitcode voor de entrypoint.
func startupRebuildPoging() (code int, dbFout error) {
	db, err := connectToDatabase()
	if err != nil {
		return 0, err
	}
	defer db.Close()
	if err := dbBereikbaar(db); err != nil {
		return 0, err
	}
	handlers.DB = db
	defer func() { handlers.DB = nil }()
	herbouwd, stappen, err := handlers.VoerStartupRebuildUit()
	for _, stap := range stappen {
		fmt.Println("  -", stap)
	}
	if err != nil {
		if errors.Is(err, handlers.ErrDatabaseNietLeesbaar) {
			return 0, err
		}
		fmt.Println("startup-rebuild MISLUKT; ingebakken code wordt gestart:", err)
		return 0, nil
	}
	if herbouwd {
		fmt.Println("=== Startup-rebuild voltooid: nieuwe binary wordt gestart ===")
		return handlers.ExitCodeStartupHerbouwd, nil
	}
	return 0, nil
}

func loadDotEnvIfPresent() {
	err := godotenv.Load()
	if err != nil {
		fmt.Println("No .env file loaded (using existing environment variables)")
	}
}

func isDropTablesEnabled() bool {
	return os.Getenv("ALLOW_DROP_TABLES") == "true"
}

func isBunDebugEnabled() bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv("BUNDEBUG")))
	return v == "1" || v == "true" || v == "yes" || v == "on"
}

func isProductionEnvironment() bool {
	if os.Getenv("APP_ENV") == "production" {
		return true
	}

	return os.Getenv("GIN_MODE") == gin.ReleaseMode
}

// NewRouter creates and returns a Gin engine with all routes registered.
func NewRouter() *gin.Engine {
	router := gin.Default()

	// Registreer middleware (o.a. CORS, JWT) vóór alle endpoint-definities.
	routes.SetupMiddleware(router)

	// === Authenticatie routes (publiek, geen auth vereist) ===
	auth := router.Group("/api/auth")
	{
		auth.POST("/login", gebruikers.LoginHandler())
		// Eigen wachtwoord wijzigen (met het huidige ter controle).
		auth.PUT("/wachtwoord", middleware.RequireAuth(), gebruikers.EigenWachtwoordHandler())
		// Persoonlijke API-tokens (gebruikers/token.go): voor de MCP-server of scripts.
		auth.GET("/tokens", middleware.RequireAuth(), gebruikers.TokensLijstHandler())
		auth.POST("/tokens", middleware.RequireAuth(), gebruikers.TokenMakenHandler())
		auth.DELETE("/tokens/:id", middleware.RequireAuth(), gebruikers.TokenIntrekkenHandler())
		auth.POST("/logout", handlers.LogoutHandler())
		// Studio-voorkeuren per account (gebruikers/voorkeuren.go): in /me en /status, en zelf zetten.
		handlers.EigenVoorkeuren = gebruikers.VoorkeurenVoorClaims
		handlers.EigenGebruikerID = func(ctx context.Context, naam string) int {
			if s, err := gebruikers.Zoek(ctx, naam, time.Now()); err == nil && s != nil {
				return s.ID
			}
			return 0
		}
		auth.PUT("/voorkeuren", middleware.RequireAuth(), gebruikers.EigenVoorkeurenHandler())
		// Weergavenaam van het eigen account (gebruikers/weergavenaam.go): in /me en /status, en zelf wijzigen.
		handlers.EigenWeergavenaam = gebruikers.WeergavenaamVoorClaims
		auth.PUT("/weergavenaam", middleware.RequireAuth(), gebruikers.EigenWeergavenaamHandler())
		auth.GET("/me", handlers.MeHandler())
		auth.GET("/status", handlers.AuthStatusHandler())
	}

	//Homepage
	router.GET("/", handlers.HomePage)
	router.GET("/index.html", handlers.HomePage)
	router.GET("/docs", handlers.DocsIndex)
	router.GET("/docs/*filepath", handlers.DocsPage)
	router.GET("/api/viz/schema", handlers.MaakVizSchemaHandler())
	router.GET("/api/viz/schema/datatypes", handlers.MaakVizSchemaDatatypesHandler())
	// Validatie-API (handlers/validatie_api_handler.go): normaliseren + controleren volgens een datatype.
	router.POST("/api/valideer", handlers.MaakValideerHandler())
	router.GET("/api/valideer/functies", handlers.MaakValideerFunctiesHandler())
	// max-id en secondaire-ids lezen registerdata: achter de leesguard (LEESTOEGANG, zie
	// middleware/leestoegang.go). Schema en reflijst-opties zijn metadata/naslag en blijven open.
	router.GET("/api/viz/entiteit/:typenaam/max-id", middleware.RequireLezer(), pep.PlumbingLezer(), handlers.MaakVizEntiteitMaxIDHandler())
	router.GET("/api/viz/relatie/:typenaam/secondaire-ids", middleware.RequireLezer(), pep.PlumbingLezer(), handlers.MaakVizRelatieSecondaireIDsHandler())
	router.GET("/api/viz/reflijst/:typenaam/opties", handlers.MaakVizReflijstOptiesHandler())
	// WEB_DIR (optioneel): serveer de frontend uit een andere map, bv. de gebouwde frontend van een
	// andere checkout. Handig voor een test-instantie in een worktree waar de frontend niet gebouwd is.
	webDir := strings.TrimSpace(os.Getenv("WEB_DIR"))
	if webDir == "" {
		webDir = "./web"
	}
	router.Static("/viz", webDir)

	// Leespoort (plan 2026-09-22 §7.7 stap 3): LEESTOEGANG=documenten sluit anoniem lezen van
	// registerdata af; alleen publieke opgeslagen documenten, configuratie en naslag blijven open.
	if middleware.LeesToegangAlleenDocumenten() {
		if middleware.IsAuthEnabled() {
			fmt.Println("leestoegang: documenten — anoniem alleen publieke QueryDefinities, configuratie en referentielijsten; overige registerdata vereist minimaal rol lezer")
		} else {
			fmt.Println("WARN: LEESTOEGANG=documenten heeft geen effect zolang AUTH_ENABLED=false")
		}
	} else {
		fmt.Println("leestoegang: open — alle GET-routes en GraphQL-queries zijn anoniem leesbaar (zet LEESTOEGANG=documenten om de poort te sluiten)")
	}

	// Toegangsbeleid (plan 2026-10-12, fase 1b): met TOEGANG_BUNDEL snoeit de PEP de
	// leesantwoorden per veld volgens een gecompileerd Toegangsspraak-beleid. Een kapotte
	// bundel stopt de start: stilzwijgend zonder beleid draaien is erger dan niet draaien.
	if err := pep.Init(); err != nil {
		fmt.Println("FATAL:", err)
		os.Exit(1)
	}

	// Autorisatie (BE-review 2026-07-07, actiepunt 3): muterende routes vereisen
	// minimaal "editor", beheer-routes "admin". Beide zijn no-ops zolang
	// AUTH_ENABLED=false, dus dev-omgevingen zonder auth merken hier niets van.
	editor := middleware.RequireRol("editor")
	admin := middleware.RequireRol("admin")

	// Gebruikersbeheer (package gebruikers): overzicht met de stand "nu" en wachtwoorden zetten.
	// Aanmaken, rollen en blokkeren gaan via de gegenereerde routes van domein beheer
	// (/gebruikers, /full/gebruikers), die ook admin vragen (routes/leestoegang.go).
	router.GET("/api/gebruikers", admin, gebruikers.LijstHandler())
	router.PUT("/api/gebruikers/:id/wachtwoord", admin, gebruikers.ZetWachtwoordHandler())
	// Gebruikersnaam wijzigen (29-11): nieuwe identiteit in het register; eigenaarschap, projecttoegang,
	// werkruimte en tokens gaan mee (gebruikers/hernoemen.go).
	router.PUT("/api/gebruikers/:id/gebruikersnaam", admin, gebruikers.HernoemHandler())
	// Weergavenaam wijzigen (04-12): nieuwe identiteit met dezelfde gebruikersnaam en e-mail
	// (gebruikers/weergavenaam.go). De gebruiker zelf: PUT /api/auth/weergavenaam.
	router.PUT("/api/gebruikers/:id/weergavenaam", admin, gebruikers.ZetWeergavenaamHandler())
	// Naar de centrale (gebruikers/centraal.go; plan 2026-11-30 Centrale server, stap 3): de
	// beheerder geeft de permissie, de gebruiker haalt er een kort geldig instantiebewijs mee.
	router.PUT("/api/gebruikers/:id/centraal", admin, gebruikers.ZetCentraalHandler())
	// Studio-voorkeuren voorinstellen voor een ander (gebruikers/voorkeuren.go).
	router.PUT("/api/gebruikers/:id/voorkeuren", admin, gebruikers.ZetVoorkeurenHandler())
	router.GET("/api/centraal/toegang", middleware.RequireAuth(), gebruikers.CentraalToegangHandler())
	router.POST("/api/centraal/bewijs", middleware.RequireAuth(), gebruikers.CentraalBewijsHandler())
	// Op de centrale: welke instanties zij vertrouwt (zonder sleutels), voor het beheer in de Studio.
	router.GET("/api/centraal/instanties", middleware.RequireAuth(), gebruikers.CentraalInstantiesHandler())
	// Uitnodigen (gebruikers/uitnodiging.go; plan 2026-10-12 §2/§5): beheer door de beheerder,
	// bekijken en accepteren openbaar met de token (rate limit, UITNODIGEN_ENABLED).
	router.GET("/api/gebruikers/uitnodigingen", admin, gebruikers.UitnodigingenLijstHandler())
	router.POST("/api/gebruikers/uitnodigingen", admin, gebruikers.UitnodigingMakenHandler())
	router.DELETE("/api/gebruikers/uitnodigingen/:id", admin, gebruikers.UitnodigingIntrekkenHandler())
	router.GET("/api/uitnodiging/:token", gebruikers.UitnodigingBekijkenHandler())
	// Meldingen (package meldingen; plan docs/plans/meldingen/): melden, eigen meldingen, reageren,
	// bijlagen; de beheerder behandelt. Alles achter inloggen.
	router.POST("/api/meldingen", middleware.RequireAuth(), meldingen.MeldenHandler())
	router.GET("/api/meldingen", middleware.RequireAuth(), meldingen.LijstHandler())
	router.GET("/api/meldingen/bestanden/:bestand", middleware.RequireAuth(), meldingen.BestandHandler())
	router.GET("/api/meldingen/:id", middleware.RequireAuth(), meldingen.EenHandler())
	router.POST("/api/meldingen/:id/reacties", middleware.RequireAuth(), meldingen.ReactieHandler())
	router.POST("/api/meldingen/:id/bijlagen", middleware.RequireAuth(), meldingen.BijlageHandler())
	router.PUT("/api/meldingen/:id/behandeling", middleware.RequireAuth(), meldingen.BehandelingHandler())
	router.POST("/api/uitnodiging/:token/accepteer", gebruikers.UitnodigingAccepterenHandler())

	// AI-proxy (handlers/ai_proxy.go): toegangscodes voor proberen met de sleutel van de eigenaar.
	// Uit zolang AI_UPSTREAM_KEY leeg is. Codes beheren: alleen admin.
	router.POST("/ai/v1/chat/completions", handlers.MaakAIProxyHandler())
	router.GET("/ai/v1/models", handlers.MaakAIModellenHandler())
	router.GET("/api/ai/codes", admin, handlers.MaakAICodesLijstHandler())
	router.POST("/api/ai/codes", admin, handlers.MaakAICodeAanmakenHandler())
	router.DELETE("/api/ai/codes/:naam", admin, handlers.MaakAICodeIntrekkenHandler())
	// AI-invulhulp: een webpagina als tekst ophalen (SSRF-veilig; handlers/ai_lees_url.go). Alleen editors.
	router.POST("/api/ai/lees-url", editor, handlers.MaakAILeesURLHandler())
	// Bestanden bij simulaties, eigen bucket (handlers/simulatie_bestanden.go; plan Simulaties
	// bewaren in het register §3). Uploaden: modelleur en schrijfrecht op een project; lezen: via
	// een zichtbare run of modeldeel (ingebouwd beleid).
	router.POST("/api/simulatie/bestanden", middleware.RequireRol(middleware.MinsteSchrijfRol), handlers.MaakSimulatieBestandUploadHandler())
	router.GET("/api/simulatie/bestanden/:id", handlers.MaakSimulatieBestandDownloadHandler())
	// Een bestaand modeldeel op zijn hash vinden, ook als je het nog niet mag zien (hergebruik).
	router.GET("/api/simulatie/modeldelen/hash/:hash", middleware.RequireRol(middleware.MinsteSchrijfRol), handlers.MaakSimulatieModeldeelOpHashHandler())
	// Opruimtaak (handlers/simulatie_opruimen.go): periodiek (SIMULATIE_OPRUIMEN) en op verzoek
	// van een beheerder; ?droog=true geeft alleen het rapport.
	router.POST("/api/simulatie/opruimen", middleware.RequireRol("admin"), handlers.MaakSimulatieOpruimenHandler())
	handlers.StartSimulatieOpruimen(context.Background())

	// Openbare indiening van een formulier (aanmeldformulier stap C, handlers/aanmelding_handler.go):
	// anoniem, maar alleen voor de FormulierDefinities (id of code) in OPENBARE_FORMULIEREN, alleen
	// opvoeren op plaatshouder-id's, vaste waarden afgedwongen, bron "aanmeldformulier".
	router.POST("/aanmelding/:formulierId", handlers.MaakAanmeldingHandler())
	if of := handlers.OpenbareFormulieren(); len(of) > 0 {
		fmt.Println("openbare formulieren (POST /aanmelding/:id):", of)
	} else {
		fmt.Println("openbare formulieren: geen (zet OPENBARE_FORMULIEREN=<FD-id of code,…> om een formulier anoniem indienbaar te maken)")
	}

	// Render-API voor modeldiagrammen (handlers/render_svg.go, docs/RENDER_API.md): Imprint
	// stuurt een V3-model en krijgt SVG terug. Tekenen gebeurt in de sidecar render-svc.
	router.POST("/api/render/svg", handlers.MaakRenderSvgHandler())
	// Model-link: naam + versie + asOf, uit schema_versies. Open, net als /api/schema/*.
	router.GET("/api/models/:naam/diagram.svg", handlers.MaakModelDiagramSvgHandler())
	router.GET("/api/models/:naam/views.json", handlers.MaakModelViewsHandler())
	// Entiteiten in afhankelijkheidsvolgorde (generiek; o.a. artefacten van een e-dienstversie voor
	// de uitrol op Fundament). Zie handlers/volgorde_handler.go.
	router.GET("/api/volgorde/:padnaam", handlers.MaakVolgordeHandler())

	// Schema model endpoints (v3-formaat, zie ontwerpkeuzen.md §7)
	router.GET("/api/schema/model", handlers.MaakGetSchemaModelHandler())
	router.GET("/api/schema/model/code", handlers.MaakGetSchemaModelCodeHandler())
	router.GET("/api/schema/model/:id", handlers.MaakGetSchemaModelVersieHandler())
	router.POST("/api/schema/model", editor, handlers.MaakPostSchemaModelHandler())
	router.PUT("/api/schema/model/:id/activeer", admin, handlers.MaakActiveerSchemaVersieHandler())
	router.GET("/api/schema/versies", handlers.MaakLijstSchemaVersiesHandler())

	// Schema-domeinen endpoints
	router.GET("/api/schema/domeinen", handlers.MaakGetSchemaDomeinenHandler())
	router.POST("/api/schema/domeinen", editor, handlers.MaakPostSchemaDomeinHandler())

	// Studio-projecten op de server (handlers/studio_project_handler.go; plan 2026-10-07
	// Projectsync, stap 1). Toegang per project, "alles dicht tenzij" (plan 2026-10-12
	// Gebruikers uitnodigen §5, handlers/studio_project_toegang.go): de lijst toont alleen
	// je eigen projecten en die met een toegangsrij; op de :id-routes vraagt
	// VereisProjectRecht lezen, schrijven of beheren. Schrijven vraagt daarbij minstens de
	// rol modelleur, EA-import de rol bouwer (= editor).
	ingelogd := middleware.RequireAuth()
	modelleur := middleware.RequireRol("modelleur")
	pLezen := handlers.VereisProjectRecht(handlers.RechtLezen)
	pSchrijven := handlers.VereisProjectRecht(handlers.RechtSchrijven)
	pBeheren := handlers.VereisProjectRecht(handlers.RechtBeheren)
	router.GET("/api/studio/projecten", ingelogd, handlers.MaakStudioProjectenLijstHandler())
	router.GET("/api/studio/projecten/:id", ingelogd, pLezen, handlers.MaakStudioProjectOphalenHandler())
	router.POST("/api/studio/projecten", modelleur, handlers.MaakStudioProjectAanmakenHandler())
	router.PUT("/api/studio/projecten/:id", modelleur, pSchrijven, handlers.MaakStudioProjectOpslaanHandler())
	router.DELETE("/api/studio/projecten/:id", ingelogd, pBeheren, handlers.MaakStudioProjectVerwijderenHandler())
	router.GET("/api/studio/projecten/:id/toegang", ingelogd, pBeheren, handlers.MaakStudioProjectToegangOphalenHandler())
	router.PUT("/api/studio/projecten/:id/toegang", ingelogd, pBeheren, handlers.MaakStudioProjectToegangOpslaanHandler())
	// Operatielog (stap 2, onderdeel 3): batches aannemen en nalezen; SSE volgt in onderdeel 5.
	router.POST("/api/studio/projecten/:id/ops", modelleur, pSchrijven, handlers.MaakStudioProjectOpsToevoegenHandler())
	router.GET("/api/studio/projecten/:id/ops", ingelogd, pLezen, handlers.MaakStudioProjectOpsLijstHandler())
	// Afgeleide projecten / branches (werkplaats-plan §4B, stap 1; handlers/studio_project_afsplitsen.go):
	// afsplitsen vraagt lezen op de ouder en de rol modelleur; de basis lezen vraagt lezen op de branch.
	router.POST("/api/studio/projecten/:id/afsplitsen", modelleur, pLezen, handlers.MaakStudioProjectAfsplitsenHandler())
	router.GET("/api/studio/projecten/:id/basis", ingelogd, pLezen, handlers.MaakStudioProjectBasisHandler())
	// Verschil branch ↔ ouder via de render-sidecar (studio_project_vergelijk.go); leesrecht op
	// de ouder controleert de handler zelf.
	router.GET("/api/studio/projecten/:id/vergelijk", ingelogd, pLezen, handlers.MaakStudioProjectVergelijkHandler())
	// Branch terugmergen, stap 1 (studio_project_samenvoegen.go): schrijven op de branch (hier) en
	// op de ouder (in de handler), plus de rol modelleur.
	router.POST("/api/studio/projecten/:id/samenvoegen", modelleur, pSchrijven, handlers.MaakStudioProjectSamenvoegenHandler())
	// De centrale plek (plan Sidecar-project §8, stap 5): een versie van het profielen- of
	// weergaveproject uitbrengen (beheerder; de handler toetst de rol), en de uitgebrachte versies
	// lezen (ingelogd; een andere instantie met haar leestoken). Met CENTRAAL_URL is deze instantie
	// een spiegel. Sinds 11-12-2026 ook een modelproject (een bibliotheek): uitbrengen door wie het
	// project mag beheren, lezen via het bronproject, elk met een eigen versielijn (plan Gebruikte
	// projecten §16; handlers/studio_centraal_model.go).
	router.POST("/api/studio/projecten/:id/uitbrengen", ingelogd, pLezen, handlers.MaakStudioProjectUitbrengenHandler())
	router.GET("/api/studio/centraal", ingelogd, handlers.MaakStudioCentraalLijstHandler())
	router.GET("/api/studio/centraal/:soort/:versie", ingelogd, handlers.MaakStudioCentraalOphalenHandler())
	router.GET("/api/studio/centraal/model/:lijn", ingelogd, handlers.MaakStudioModelVersiesHandler())
	router.GET("/api/studio/centraal/model/:lijn/:versie", ingelogd, handlers.MaakStudioModelUitgaveHandler())
	router.GET("/api/studio/centraal/model/:lijn/:versie/index", ingelogd, handlers.MaakStudioModelIndexHandler())
	router.POST("/api/studio/centraal/model/:lijn/:versie/elementen", ingelogd, handlers.MaakStudioModelElementenHandler())
	router.PUT("/api/studio/centraal/model/:lijn/hoofdproject", middleware.RequireRol("beheerder"), handlers.MaakStudioModelHoofdprojectHandler())
	// Klantaanpassingen (stap 8): de delta van een klant op een uitgebrachte versie. Vastleggen
	// door de beheerder (ook op een spiegel: daar woont de klant); lezen voor wie is ingelogd.
	router.POST("/api/studio/klantaanpassingen", middleware.RequireRol("beheerder"), handlers.MaakStudioKlantAanpassingVastleggenHandler())
	router.GET("/api/studio/klantaanpassingen", ingelogd, handlers.MaakStudioKlantAanpassingenLijstHandler())
	router.GET("/api/studio/klantaanpassingen/:klant/:soort/:versie", ingelogd, handlers.MaakStudioKlantAanpassingOphalenHandler())
	// Actuele stand van één profiel, nagespeeld door de render-sidecar (studio_project_model.go).
	router.GET("/api/studio/projecten/:id/model/:profiel", ingelogd, pLezen, handlers.MaakStudioProjectModelHandler())
	// SSE-kanaal (stap 2, onderdeel 5): live operaties van anderen; de hub hangt aan het log.
	handlers.KoppelStudioSSE()
	router.GET("/api/studio/projecten/:id/events", ingelogd, pLezen, handlers.MaakStudioProjectEventsHandler())
	// Gedeelde plaatjes (handlers/studio_beeld_handler.go): een diagram als PNG op een
	// onraadbaar adres voor Confluence en wiki's. Delen en de lijst vragen lezen op het project;
	// intrekken mag wie deelde of wie schrijven mag (gecontroleerd in de handler). Het adres
	// zelf is openbaar: het token is de toegang.
	router.POST("/api/studio/projecten/:id/beelden", ingelogd, pLezen, handlers.MaakStudioBeeldDelenHandler())
	router.GET("/api/studio/projecten/:id/beelden", ingelogd, pLezen, handlers.MaakStudioBeeldenLijstHandler())
	router.DELETE("/api/studio/projecten/:id/beelden/:token", ingelogd, pLezen, handlers.MaakStudioBeeldIntrekkenHandler())
	router.GET("/api/beeld/:bestand", handlers.MaakBeeldOpenbaarHandler())
	// Projectdiagram als SVG (handlers/render_project.go, docs/RENDER_API.md; privacy-besluit Mark
	// 05-11-2026): ingelogd met leesrecht op het project, ook met een persoonlijk API-token. De
	// openbare variant is een gedeelde link van soort "svg" op /api/beeld/<token>.svg hierboven.
	router.GET("/api/studio/projecten/:id/diagram.svg", ingelogd, pLezen, handlers.MaakStudioProjectDiagramSvgHandler())
	router.GET("/api/studio/projecten/:id/views.json", ingelogd, pLezen, handlers.MaakStudioProjectViewsHandler())
	// V3-model van een project (de terugreis van de Studio in de sidecar; rebuild_uit_project.go).
	router.GET("/api/studio/projecten/:id/v3", ingelogd, pLezen, handlers.MaakStudioProjectV3Handler())
	// Werkruimte (tabs, open mappen) per gebruiker per project: van jou, laatste schrijver wint.
	router.GET("/api/studio/projecten/:id/werkruimte", ingelogd, pLezen, handlers.MaakStudioWerkruimteOphalenHandler())
	router.PUT("/api/studio/projecten/:id/werkruimte", ingelogd, pLezen, handlers.MaakStudioWerkruimteOpslaanHandler())
	// EA-import via de server (handlers/studio_ea_import_handler.go): de Studio bedient de
	// node-sidecar die een .qea uit een git-checkout in het operatielog zet. Uit zolang
	// STUDIO_EA_IMPORT_MAPPEN leeg is.
	router.GET("/api/studio/ea-import/repos", editor, handlers.MaakStudioEaImportReposHandler())
	router.GET("/api/studio/ea-import/repos/:repo/bestanden", editor, handlers.MaakStudioEaImportBestandenHandler())
	router.GET("/api/studio/ea-import/repos/:repo/pakketten", editor, handlers.MaakStudioEaImportPakkettenHandler())
	router.POST("/api/studio/projecten/:id/ea-import", editor, pSchrijven, handlers.MaakStudioEaImportStartHandler())
	router.GET("/api/studio/projecten/:id/ea-import", ingelogd, pLezen, handlers.MaakStudioEaImportTaakHandler())
	router.GET("/api/studio/projecten/:id/ea-import/:taak", ingelogd, pLezen, handlers.MaakStudioEaImportTaakHandler())
	// Instellingen van de instantie voor de Studio (admin via env, bv. STUDIO_SYNC_POLL_MS).
	router.GET("/api/studio/instellingen", handlers.MaakStudioInstellingenHandler())

	// Version endpoint (ook de liveness-probe: antwoordt zolang het proces leeft)
	router.GET("/version", func(c *gin.Context) {
		c.JSON(200, gin.H{"commit": commit, "build_time": buildTime})
	})

	// Health (readiness): 200 als de database binnen 2 s antwoordt, anders 503. Een database-hik
	// haalt de pod zo uit de service zonder hem te herstarten (Fundament/Kubernetes, 22-10-2026).
	router.GET("/health", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if handlers.DB == nil || handlers.DB.PingContext(ctx) != nil {
			c.JSON(503, gin.H{"status": "fout", "database": "onbereikbaar"})
			return
		}
		c.JSON(200, gin.H{"status": "ok", "database": "ok"})
	})

	// OpenAPI 3.1 specificaties (conform NL API Strategie ADR 2.1.0)
	// /core/publish-openapi: publiceer op /openapi.json en /openapi.yaml
	router.GET("/openapi.json", handlers.MaakOpenAPIHandler("json"))
	router.GET("/openapi.yaml", handlers.MaakOpenAPIHandler("yaml"))
	router.GET("/openapi", handlers.MaakOpenAPIDomeinenLijstHandler())
	router.GET("/openapi/:domein", handlers.MaakOpenAPIDomeinHandler(""))

	// Interactieve API-documentatie (Swagger UI en ReDoc)
	router.GET("/swagger", handlers.MaakSwaggerUIHandler())
	router.GET("/redoc", handlers.MaakReDocHandler())

	// GraphQL endpoint (dynamisch vanuit MetaRegistry)
	gqlSchema, err := dynql.BuildSchema(handlers.DB)
	if err != nil {
		fmt.Println("WARN: GraphQL schema bouwen mislukt:", err)
	} else {
		// GraphQL kan zowel queries als mutaties uitvoeren en is op routeniveau
		// niet te splitsen; de handler kijkt daarom naar het document zelf.
		// Queries zijn openbaar, net als de GET-routes van REST (de publicatiepagina
		// haalt detail-templates via GraphQL op). Een document met een mutatie vereist
		// rol "editor", net als de muterende REST-routes (no-op als AUTH_ENABLED=false).
		// Tot 22-09-2026 stond het hele endpoint achter RequireAuth: dat sloot anoniem
		// lezen af en liet een "viewer" wél muteren. Zie docs/AUTH_DEVELOPER_GUIDE.md §3.4.
		// Mutaties: de laagste schrijfrol; de engine toetst per type de rol van zijn domein.
		magMuteren := func(c *gin.Context) bool { return middleware.ControleerRol(c, middleware.MinsteSchrijfRol) }
		// Opgeslagen documenten (documentId, zie dynql/opgeslagen_documenten.go): een
		// publiek document mag anoniem, een intern document vereist een ingelogde gebruiker
		// (minimaal "viewer"; no-op als AUTH_ENABLED=false).
		magIntern := func(c *gin.Context) bool { return middleware.ControleerRol(c, "viewer") }
		// Een ad-hoc query (geen documentId, geen introspectie) leest registerdata en valt
		// onder de leespoort: open, of minimaal "viewer" als LEESTOEGANG=documenten.
		router.GET("/graphql/playground", dynql.PlaygroundHandler("/graphql/query"))
		router.POST("/graphql/query", dynql.GraphQLHandler(gqlSchema, magMuteren, magIntern, middleware.MagLezen))
		router.GET("/graphql/query", dynql.GraphQLHandler(gqlSchema, magMuteren, magIntern, middleware.MagLezen))
		// Een document valideren zonder uit te voeren (voor de frontend, vóór het opslaan
		// van een QueryDefinitie). Alleen-lezen en zonder data, dus openbaar zoals queries.
		router.POST("/graphql/valideer", dynql.ValideerDocumentHandler(gqlSchema))
		fmt.Println("GraphQL endpoint geregistreerd op /graphql/query (+ /graphql/valideer)")

		// Notificaties (NORA/FDS, CloudEvents NL GOV): gebeurtenissen na elke registratie,
		// abonnementen = NotificatieDefinities in het configuratiedomein. Zie notificaties/.
		notif := notificaties.Nieuw(handlers.DB, notificaties.ConfigUitEnv(), gqlSchema)
		handlers.NaRegistratie = notif.NaRegistratie
		notif.Routes(router, admin)
		if notif.Cfg.Source == "" {
			fmt.Println("WARN: NOTIFICATIE_SOURCE niet gezet — CloudEvents source is 'urn:nld:onbekend:omnium'")
		}
		if notif.Cfg.SMTP.Host == "" {
			fmt.Println("notificaties: SMTP niet geconfigureerd — e-mailabonnees komen als 'opgegeven' in het bezorglog")
		}
		if defs, err := notificaties.LaadDefinities(context.Background(), time.Now()); err != nil {
			fmt.Println("WARN: NotificatieDefinities laden mislukt:", err)
		} else {
			fmt.Printf("notificaties aan (catalogus /notificaties/gebeurtenistypes); %d NotificatieDefinitie(s)\n", len(defs))
			for _, d := range defs {
				fmt.Println("  ", d.Beschrijf())
			}
		}

		// Uitvoeren op naam: er wordt niets opgebouwd (de documenten zijn data en worden
		// per aanroep opgezocht), maar bij het opstarten worden het contract en de actuele
		// documenten wél gecontroleerd, zodat een model dat onder een document vandaan is
		// veranderd hier in het log staat.
		if ok, reden := dynql.OpgeslagenDocumentenBeschikbaar(); !ok {
			fmt.Println("WARN: GraphQL uitvoeren op naam (documentId) staat uit:", reden)
		} else if regels, err := dynql.ValideerOpgeslagenDocumenten(context.Background(), gqlSchema, time.Now()); err != nil {
			fmt.Println("WARN: opgeslagen documenten valideren mislukt:", err)
		} else {
			fmt.Printf("GraphQL uitvoeren op naam (documentId) aan; %d actuele QueryDefinitie(s)\n", len(regels))
			for _, r := range regels {
				fmt.Println("  ", r)
			}
		}

		// Zoektabellen (dynql/zoektabel.go): een add-on op het register. De registratiecode
		// kent ze niet; ze hangen aan de haak vóór de commit (bijhouden) en na de commit
		// (een nieuwe of gewijzigde ZoekDefinitie direct oppakken).
		handlers.VoorCommit = dynql.ZoektabellenBijhouden
		naRegistratie := handlers.NaRegistratie
		handlers.NaRegistratie = func(ctx context.Context, registratieID int64, reg model.Registratie) {
			if naRegistratie != nil {
				naRegistratie(ctx, registratieID, reg)
			}
			dynql.NaRegistratieZoekdefinities(reg)
		}
		dynql.StartZoektabellen(context.Background())
	}

	// admin/devloop routes — drie beveiligingsringen (BE-review 2026-07-07, §3.3):
	//  1. Alleen meegecompileerd met `go build -tags devtools` (devloop-builds);
	//     productie-builds (Dockerfile, Dockerfile.api) hebben deze routes niet.
	//  2. Rol "admin" vereist zodra AUTH_ENABLED=true.
	//  3. Eigen flag- en wachtwoordchecks in de handlers (constant-time;
	//     wachtwoord bij voorkeur via header X-Beheer-Wachtwoord — de
	//     :password-padvariant blijft werken maar lekt via access-logs).
	if handlers.DevtoolsEnabled {
		router.DELETE("/admin/db/droptables", admin, handlers.DropTables)
		router.DELETE("/admin/db/droptables/:password", admin, handlers.DropTables)
		router.POST("/admin/db/createtables", admin, handlers.CreateTables)

		// Devloop rebuild routes (alleen actief als DEVLOOP=true)
		router.POST("/admin/rebuild", admin, handlers.MaakRebuildHandler())
		router.POST("/admin/rebuild/:password", admin, handlers.MaakRebuildHandler())
		router.GET("/admin/rebuild/status", admin, handlers.MaakRebuildStatusHandler())
		// Tabellen van domeinen die niet meer in het register zitten (07-11-2026; wees_tabellen.go).
		router.GET("/admin/wees-tabellen", admin, handlers.MaakWeesTabellenHandler())
		router.POST("/admin/wees-tabellen/opruimen", admin, handlers.MaakWeesTabellenOpruimenHandler())
		router.POST("/admin/diff", admin, handlers.MaakDiffHandler())
		router.POST("/admin/diff/:password", admin, handlers.MaakDiffHandler())
		// Regressie-UI (regressie_np_loc_test.go afspelen vanuit de browser); zie docs/REGRESSIETEST.md.
		handlers.RegistreerRegressieRoutes(router, admin)
	}

	//Add all functional routes
	routes.AddRoutes(router)

	return router
}

func connectToDatabase() (*bun.DB, error) {
	// Get DSN from environment variable or use default
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		// Default DSN for local development
		dsn = "postgres://postgres:1234@localhost:5432/bitemp_go_db_v06?sslmode=disable"
	}

	if isAutoCreateDatabaseEnabled() {
		err := ensureDatabaseExists(dsn)
		if err != nil {
			return nil, err
		}
	}

	sqldb := sql.OpenDB(pgdriver.NewConnector(pgdriver.WithDSN(dsn)))
	configureerPool(sqldb) // zie db_pool.go
	// WithDiscardUnknownColumns: een kolom die wel in de tabel staat maar niet (meer) in de
	// Go-struct (een veld dat uit het model verdween; een additieve rebuild laat de kolom met zijn
	// historie staan) breekt anders elke `RETURNING *` en `SELECT *` met "does not have column".
	// Gevonden op cg-test 07-11-2026 (Artefact_ArtefactInhoud_Data.formaat). Zie
	// dbsetup.ensureVervallenKolommenNullable voor de schrijfkant.
	db := bun.NewDB(sqldb, pgdialect.New(), bun.WithDiscardUnknownColumns())
	return db, nil
}

func isAutoCreateDatabaseEnabled() bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv("AUTO_CREATE_DATABASE")))
	return v == "1" || v == "true" || v == "yes" || v == "on"
}

func ensureDatabaseExists(appDSN string) error {
	databaseName, err := extractDatabaseNameFromDSN(appDSN)
	if err != nil {
		return err
	}

	adminDSN := strings.TrimSpace(os.Getenv("DATABASE_ADMIN_URL"))
	if adminDSN == "" {
		adminDSN, err = replaceDSNDatabase(appDSN, "postgres")
		if err != nil {
			return err
		}
	}

	adminDB := sql.OpenDB(pgdriver.NewConnector(pgdriver.WithDSN(adminDSN)))
	defer adminDB.Close()

	ctx := context.Background()
	var exists bool
	err = adminDB.QueryRowContext(
		ctx,
		"SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)",
		databaseName,
	).Scan(&exists)
	if err != nil {
		return fmt.Errorf("failed checking database %q existence: %w", databaseName, err)
	}

	if exists {
		fmt.Printf("Database %q already exists.\n", databaseName)
		return nil
	}

	_, err = adminDB.ExecContext(ctx, fmt.Sprintf("CREATE DATABASE %s", quoteIdentifier(databaseName)))
	if err != nil {
		return fmt.Errorf(
			"failed creating database %q: %w (set DATABASE_ADMIN_URL with a user that has CREATEDB privilege)",
			databaseName,
			err,
		)
	}

	fmt.Printf("Database %q created successfully.\n", databaseName)
	return nil
}

func extractDatabaseNameFromDSN(dsn string) (string, error) {
	parsed, err := url.Parse(dsn)
	if err != nil {
		return "", fmt.Errorf("invalid DATABASE_URL: %w", err)
	}

	databaseName := strings.TrimPrefix(parsed.Path, "/")
	if strings.TrimSpace(databaseName) == "" {
		return "", errors.New("DATABASE_URL must include a database name in the path")
	}

	return databaseName, nil
}

func replaceDSNDatabase(dsn string, databaseName string) (string, error) {
	parsed, err := url.Parse(dsn)
	if err != nil {
		return "", fmt.Errorf("invalid DATABASE_URL: %w", err)
	}

	parsed.Path = "/" + strings.TrimPrefix(databaseName, "/")
	return parsed.String(), nil
}

func quoteIdentifier(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}
