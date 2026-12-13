package dbsetup

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/MarkWestbroek/Bitemporal_2026/bitemp_register_v06/model"
	"github.com/uptrace/bun"
)

func ensureSchemaVersiesMigrated(ctx context.Context, db bun.IDB) error {
	// Houd bestaande databases bruikbaar door de oude kolomnaam `versie` naar `id` te migreren
	// en de nieuwe metadata-kolommen alleen toe te voegen als ze nog ontbreken.
	_, err := db.ExecContext(ctx, `
DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM information_schema.columns
		WHERE table_schema = 'public'
			AND table_name = 'schema_versies'
			AND column_name = 'versie'
	) AND NOT EXISTS (
		SELECT 1
		FROM information_schema.columns
		WHERE table_schema = 'public'
			AND table_name = 'schema_versies'
			AND column_name = 'id'
	) THEN
		ALTER TABLE schema_versies RENAME COLUMN versie TO id;
	END IF;

	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS bron TEXT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS indiener TEXT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS model_versie TEXT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS model_naam TEXT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS model_beschrijving TEXT;
	-- herkomst bij een rebuild uit een Studio-project (07-11-2026)
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS bron_project_id TEXT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS bron_project_versie BIGINT;
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS bron_tot_volgnummer BIGINT;
	-- de domeinen van het register na de rebuild (07-11-2026; startup-rebuild bouwt precies deze)
	ALTER TABLE schema_versies ADD COLUMN IF NOT EXISTS gebouwde_domeinen JSONB;
END $$;
`)
	if err != nil {
		return err
	}

	_, err = db.ExecContext(ctx, `
		UPDATE schema_versies
		SET model_versie = schema_json->>'versie'
		WHERE COALESCE(model_versie, '') = ''
			AND schema_json ? 'versie'
	`)
	if err != nil {
		return err
	}

	_, err = db.ExecContext(ctx, `
		UPDATE schema_versies
		SET model_naam = schema_json->>'naam'
		WHERE COALESCE(model_naam, '') = ''
			AND schema_json ? 'naam'
	`)
	if err != nil {
		return err
	}

	_, err = db.ExecContext(ctx, `
		UPDATE schema_versies
		SET model_beschrijving = schema_json->>'beschrijving'
		WHERE COALESCE(model_beschrijving, '') = ''
			AND schema_json ? 'beschrijving'
	`)
	return err
}

func ensureRegistratieDomeinenMigrated(ctx context.Context, db bun.IDB) error {
	// Houd bestaande databases bruikbaar wanneer `registratie.domeinen`
	// eerder als scalar tekstkolom is aangemaakt. Voor GIN-arrayfiltering
	// normaliseren we dit naar TEXT[] met behoud van bestaande waarden.
	_, err := db.ExecContext(ctx, `
DO $$
DECLARE
	v_data_type text;
BEGIN
	SELECT data_type
	INTO v_data_type
	FROM information_schema.columns
	WHERE table_schema = 'public'
		AND table_name = 'registratie'
		AND column_name = 'domeinen';

	IF v_data_type IS NULL THEN
		ALTER TABLE registratie ADD COLUMN domeinen TEXT[];
	ELSIF v_data_type <> 'ARRAY' THEN
		ALTER TABLE registratie
		ALTER COLUMN domeinen TYPE TEXT[]
		USING CASE
			WHEN domeinen IS NULL OR btrim(domeinen::text) = '' THEN NULL
			WHEN domeinen::text LIKE '%,%' THEN regexp_split_to_array(domeinen::text, '\\s*,\\s*')
			ELSE ARRAY[domeinen::text]
		END;
	END IF;
END $$;
`)
	return err
}

func ensureRegistratieBronMigrated(ctx context.Context, db bun.IDB) error {
	// Voegt bron en bron_kenmerk toe als ze nog niet bestaan.
	// Hiermee kunnen registraties worden teruggevoerd naar het bron-systeem
	// (bijv. Operaton process-instance-id).
	_, err := db.ExecContext(ctx, `
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public'
		  AND table_name   = 'registratie'
		  AND column_name  = 'bron'
	) THEN
		ALTER TABLE registratie ADD COLUMN bron TEXT;
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public'
		  AND table_name   = 'registratie'
		  AND column_name  = 'bron_kenmerk'
	) THEN
		ALTER TABLE registratie ADD COLUMN bron_kenmerk TEXT;
	END IF;
END $$;
`)
	return err
}

func CreateTables(db bun.IDB) error {
	ctx := context.Background()

	// tasks en tests tabellen zijn er puur voor de demo,
	//  die kunnen we later weer verwijderen,
	// maar ze zijn handig om snel wat data in de DB te kunnen zetten en te testen
	// Create the "tasks" table in the database if it doesn't exist
	_, err := db.NewCreateTable().Model((*model.Task)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}
	// Create the "tests" table in the database if it doesn't exist
	_, err = db.NewCreateTable().Model((*model.Test)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	/*
		Maak de tabellen voor de model representaties aan,
		 dus de entiteiten, relaties en gegevenselementen, typisch voor dit register.
		Deze worden gespecificeerd in:
		- model/metamodel.go (map)
		- model/modellen_ge_rel.go en model/modellen_entiteiten.go (structs)
	*/
	// De oude platte tabel `gebruiker` moet uit de weg vóór de hub van Gebruiker (domein beheer)
	// wordt aangemaakt; zie gebruiker_tabellen.go.
	if err = hernoemOudeGebruikerTabel(ctx, db); err != nil {
		return err
	}

	err = createModelTables(ctx, db)
	if err != nil {
		return err
	}

	// Referentielijst-instanties worden nu via registratie of replay-bestanden aangemaakt.
	// De tabel wordt al aangemaakt door createModelTables via de MetaRegistry-entry "Referentielijst".

	// Inloggegevens van een Gebruiker (hash, laatste login; plumbing naast de bitemporele entiteit)
	if err = maakGebruikerInlogTabel(ctx, db); err != nil {
		return err
	}

	// Bezorglog van notificaties (plumbing, zie notificaties/)
	_, err = db.NewCreateTable().Model((*model.NotificatieBezorging)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	//Bitemporal core tables
	// Wijziging table
	_, err = db.NewCreateTable().Model((*model.Wijziging)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	// Registratie table
	_, err = db.NewCreateTable().Model((*model.Registratie)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	err = ensureRegistratieDomeinenMigrated(ctx, db)
	if err != nil {
		return err
	}

	err = ensureRegistratieBronMigrated(ctx, db)
	if err != nil {
		return err
	}

	// GIN index op domeinen-kolom voor efficiënt filteren op domein
	_, err = db.NewRaw(`CREATE INDEX IF NOT EXISTS idx_registratie_domeinen ON registratie USING GIN(domeinen)`).Exec(ctx)
	if err != nil {
		return err
	}

	// Schema versioning tabel (zie ontwerpkeuzen.md §7)
	_, err = db.NewCreateTable().Model((*model.SchemaVersie)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	err = ensureSchemaVersiesMigrated(ctx, db)
	if err != nil {
		return err
	}

	// Schema-domeinen tabel (groepering van types per modeldomein)
	_, err = db.NewCreateTable().Model((*model.SchemaDomein)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}

	// Studio-projecten: één JSONB-blob per project (plan 2026-10-07 Projectsync, stap 1)
	_, err = db.NewCreateTable().Model((*model.StudioProject)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}
	// Stap 2 (onderdeel 3/6): operatielog per project en de snapshot-grens op het project.
	_, err = db.ExecContext(ctx, `ALTER TABLE studio_projecten ADD COLUMN IF NOT EXISTS tot_volgnummer BIGINT NOT NULL DEFAULT 0`)
	if err != nil {
		return err
	}
	_, err = db.NewCreateTable().Model((*model.StudioProjectOp)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}
	// Afgeleide projecten (werkplaats-plan §4B, stap 1): herkomst op het project en de
	// onveranderlijke basis apart (handlers/studio_project_afsplitsen.go).
	for _, ddl := range model.StudioProjectHerkomstDDL {
		if _, err = db.ExecContext(ctx, ddl); err != nil {
			return err
		}
	}
	if _, err = db.NewCreateTable().Model((*model.StudioProjectBasis)(nil)).IfNotExists().Exec(ctx); err != nil {
		return err
	}
	// Uitgebrachte versies van de centrale projecten (profielen, weergaven): onveranderlijk,
	// met hun ouders (handlers/studio_centraal.go; plan Sidecar-project §8 en §10).
	if _, err = db.NewCreateTable().Model((*model.StudioProjectUitgave)(nil)).IfNotExists().Exec(ctx); err != nil {
		return err
	}
	// Sinds 11-12-2026 ook modelprojecten (soort "model"), elk met een eigen versielijn: kolom
	// lijn in de sleutel, plus de vastgelegde toegang; daarnaast de lijnen, de index en de
	// elementen per uitgave (handlers/studio_centraal_model.go; plan Gebruikte projecten §16).
	for _, ddl := range model.StudioUitgaveLijnDDL {
		if _, err = db.ExecContext(ctx, ddl); err != nil {
			return fmt.Errorf("studio_project_uitgaven bijwerken: %w", err)
		}
	}
	for _, m := range []any{(*model.StudioUitgaveLijn)(nil), (*model.StudioUitgaveIndex)(nil), (*model.StudioUitgaveElement)(nil)} {
		if _, err = db.NewCreateTable().Model(m).IfNotExists().Exec(ctx); err != nil {
			return err
		}
	}
	// Klantaanpassingen: de delta van een klant op een uitgebrachte versie, onveranderlijk
	// (handlers/studio_klantaanpassing.go; plan Sidecar-project §10, stap 8).
	if _, err = db.NewCreateTable().Model((*model.StudioKlantAanpassing)(nil)).IfNotExists().Exec(ctx); err != nil {
		return err
	}
	// Werkruimte per gebruiker per project (tabs, open mappen): van jou, laatste schrijver wint.
	_, err = db.NewCreateTable().Model((*model.StudioWerkruimte)(nil)).IfNotExists().Exec(ctx)
	if err != nil {
		return err
	}
	// Toegang per project ("alles dicht tenzij"), migratiemarkeringen en uitnodigingen
	// (plan 2026-10-12 Gebruikers uitnodigen, §5).
	// Bijlagen van meldingen (plumbing; package meldingen).
	for _, m := range []any{(*model.StudioProjectToegang)(nil), (*model.StudioMigratie)(nil), (*model.GebruikerUitnodiging)(nil), (*model.MeldingBestand)(nil), (*model.GebruikerToken)(nil), (*model.SimulatieBestand)(nil)} {
		if _, err = db.NewCreateTable().Model(m).IfNotExists().Exec(ctx); err != nil {
			return err
		}
	}
	// Gebruikersnaam door de beheerder vastgelegd bij het uitnodigen (29-11-2026).
	if _, err = db.ExecContext(ctx, `ALTER TABLE gebruiker_uitnodiging ADD COLUMN IF NOT EXISTS vaste_gebruikersnaam VARCHAR`); err != nil {
		return err
	}
	// Studio-voorkeuren die met de uitnodiging meegaan naar het nieuwe account (02-12-2026).
	if _, err = db.ExecContext(ctx, `ALTER TABLE gebruiker_uitnodiging ADD COLUMN IF NOT EXISTS voorkeuren JSONB`); err != nil {
		return err
	}

	// Gedeelde plaatjes (diagram als PNG op een onraadbaar adres, handlers/studio_beeld_handler.go):
	// één actueel adres per diagram, afgedwongen met een gedeeltelijke unieke index.
	if _, err = db.NewCreateTable().Model((*model.StudioGedeeldBeeld)(nil)).IfNotExists().Exec(ctx); err != nil {
		return err
	}
	// Tabellen van vóór de MinIO-opslag (alleen lokaal/test): object_key erbij, inhoud mag leeg.
	if _, err = db.ExecContext(ctx, `ALTER TABLE studio_gedeeld_beeld ADD COLUMN IF NOT EXISTS object_key VARCHAR`); err != nil {
		return err
	}
	if _, err = db.ExecContext(ctx, `ALTER TABLE studio_gedeeld_beeld ALTER COLUMN inhoud DROP NOT NULL`); err != nil {
		return err
	}
	if _, err = db.ExecContext(ctx, `CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_gedeeld_beeld_actueel
		ON studio_gedeeld_beeld (project_id, profiel_id, diagram_id) WHERE soort = 'actueel' AND ingetrokken_op IS NULL`); err != nil {
		return err
	}
	// Soort "svg" (05-11-2026): de link waarop de server het diagram zelf tekent; één per diagram.
	if _, err = db.ExecContext(ctx, `CREATE UNIQUE INDEX IF NOT EXISTS idx_studio_gedeeld_beeld_svg
		ON studio_gedeeld_beeld (project_id, profiel_id, diagram_id) WHERE soort = 'svg' AND ingetrokken_op IS NULL`); err != nil {
		return err
	}
	if _, err = db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_studio_gedeeld_beeld_project ON studio_gedeeld_beeld (project_id)`); err != nil {
		return err
	}

	// Seed: "register" als standaard domein
	_, err = db.NewInsert().
		Model(&model.SchemaDomein{
			Naam:         "register",
			Beschrijving: "Standaard registerdomein",
		}).
		On("CONFLICT (naam) DO NOTHING").
		Exec(ctx)
	if err != nil {
		return err
	}

	// Indexen voor formele tijdreisquery's
	err = createFormeleTijdIndexes(ctx, db)
	if err != nil {
		return err
	}

	// Partial unique indexes die de enkelvoudig-invariant in de database borgen
	// (BE-review 2026-07-07, §4.1). Niet-fataal: bestaande data met dubbelingen
	// mag de startup niet blokkeren.
	createEnkelvoudigInvariantIndexes(ctx, db)

	// Indexen die uit het model volgen: doelkant van relaties en unieke velden (indexen.go).
	// Niet-fataal, om dezelfde reden.
	createModelIndexes(ctx, db)

	// Views voor formele tijdreisquery's
	err = createFormeleTijdViews(ctx, db)
	if err != nil {
		return err
	}
	return nil
}

// syncReferentielijstRegister is verwijderd: Referentielijst heeft geen Systeemnaam-veld meer.
// Referentielijst-instanties worden nu aangemaakt via de registratie-flow of replay-bestanden.

// createEnkelvoudigInvariantIndexes borgt per enkelvoudig GE/REL-type de
// invariant "maximaal één actief record per scope" in de database
// (BE-review 2026-07-07, §4.1).
//
// De applicatie bewaakt dit al in sluitActieveEnkelvoudigeVoorgangersAf, maar
// dat is een read-then-write: twee gelijktijdige registraties op dezelfde
// entiteit konden allebei "geen actieve voorganger" zien en beide inserten.
//
// Implementatie: een EXCLUDE-constraint (btree, gelijkheid) met WHERE-clausule,
// DEFERRABLE INITIALLY DEFERRED. Waarom géén partial unique index: die wordt
// per statement gecontroleerd en breekt ongedaanmaking — daar wordt eerst de
// oude versie her-geactiveerd (ont-afvoer) en pas daarna de nieuwe verwijderd
// (ont-opvoer), zodat er binnen de transactie tijdelijk twee actieve records
// zijn. Een uitgestelde constraint checkt pas bij COMMIT: de tussenstand mag,
// de eindtoestand niet. (Gevonden door regressie_np_loc_test.go, scenario 09.)
//
// Scope per type (spiegel van de engine-logica):
//   - hub-kinderen (_Data/_Aanvang/_Einde onder een hub/relatie): (entiteit_id, rel_id)
//   - overige enkelvoudige GE's/RELs en entiteit-level plumbing: (entiteit_id)
//
// Fouten zijn niet-fataal (waarschuwing): een bestaande database met historische
// dubbelingen mag de startup niet blokkeren; de warning maakt de schending zichtbaar.
func createEnkelvoudigInvariantIndexes(ctx context.Context, db bun.IDB) {
	typeNames := make([]string, 0, len(model.MetaRegistry))
	for typeName := range model.MetaRegistry {
		typeNames = append(typeNames, typeName)
	}
	sort.Strings(typeNames)

	for _, typeName := range typeNames {
		meta := model.MetaRegistry[typeName]
		if meta.Metatype == model.MetatypeEntiteit {
			continue
		}
		if meta.Momentvoorkomen != model.Enkelvoudig {
			continue
		}
		if meta.Tabelnaam == "" || meta.EntiteitIDKolom == "" {
			continue
		}

		naam := fmt.Sprintf("ux_%s_enkelvoudig_actief", meta.Tabelnaam)

		// Materieel én enkelvoudig (27-10-2026, handlers/registration_opvolging.go): enkelvoudig
		// betekent dan "één geldig voorkomen per materieel moment"; meerdere formeel actieve hubs
		// naast elkaar zijn normaal (opvolging met materieel einde). Een eerder aangemaakte
		// constraint op "één formeel actieve hub" moet daarom weg. De materiële overlap bewaakt
		// de engine (422); de kindtabellen (_Data/_Aanvang/_Einde) houden hun constraint.
		if meta.IsMaterieelEnkelvoudigeHub() {
			stmt := fmt.Sprintf(`ALTER TABLE %q DROP CONSTRAINT IF EXISTS %q; DROP INDEX IF EXISTS %q;`, meta.Tabelnaam, naam, naam)
			if err := veiligeStap(ctx, db, func() error { _, err := db.ExecContext(ctx, stmt); return err }); err != nil {
				fmt.Printf("WARN: enkelvoudig-invariant constraint %s niet verwijderd (%s): %v\n", naam, meta.Tabelnaam, err)
			}
			continue
		}

		elementen := fmt.Sprintf("%q WITH =", meta.EntiteitIDKolom)
		if meta.HeeftHubChildRelIDScope() {
			elementen += `, "rel_id" WITH =`
		}

		// Oudere runs maakten onder deze naam een (niet-uitstelbare) unique index aan;
		// die moet weg voordat de constraint (met eigen gelijknamige index) kan bestaan.
		stmt := fmt.Sprintf(`
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = %[1]s) THEN
		DROP INDEX IF EXISTS %[2]q;
		ALTER TABLE %[3]q ADD CONSTRAINT %[2]q
			EXCLUDE USING btree (%[4]s)
			WHERE (opvoer IS NOT NULL AND afvoer IS NULL)
			DEFERRABLE INITIALLY DEFERRED;
	END IF;
END $$;`, quoteLiteral(naam), naam, meta.Tabelnaam, elementen)
		if err := veiligeStap(ctx, db, func() error { _, err := db.ExecContext(ctx, stmt); return err }); err != nil {
			fmt.Printf("WARN: enkelvoudig-invariant constraint %s niet aangemaakt (%s): %v\n", naam, meta.Tabelnaam, err)
		}
	}
}

// quoteLiteral maakt een veilige SQL-stringliteral ('...') van een identifier.
func quoteLiteral(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}
