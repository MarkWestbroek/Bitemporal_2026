-- 2026-11-30-b37-hubkinderen-afvoeren.sql — eenmalige opruiming bij B37 (docs/BACKLOG.md).
--
-- Vóór api 0.34.0 voerde de afvoer van een ENTITEIT haar hubs (GE's en relaties) wel af, maar
-- niet de _Data/_Aanvang/_Einde onder die hubs. Dit script doet alsnog wat de gerepareerde
-- engine had gedaan: elke nog actieve kindrij onder een afgevoerde hub krijgt
--   * afvoer = het tijdstip van de afvoer-wijziging van de hub, en
--   * een eigen afvoer-wijziging in DEZELFDE registratie als de hub (entiteitnaam/-id van de
--     hub-wijziging, representatienaam <Hub>_Data|_Aanvang|_Einde, representatie_id = rel_id,
--     versie = de versie van de kindrij) — precies de rij die voerActieveHubKinderenAf schrijft.
--
-- Generiek: de kandidaten komen uit de afvoer-wijzigingen zelf (niet-ongedaangemaakte
-- afvoer zonder versie op een representatie), alleen waar de hub nu ook echt afgevoerd is. Er
-- worden geen registraties gemaakt of verwijderd; geen andere tabellen geraakt.
--
-- Gebruik: één transactie. Draai het eerst met ROLLBACK onderaan (droog), lees de NOTICE's en de
-- tellingen, en vervang dan ROLLBACK door COMMIT. Het script weigert zelf (EXCEPTION) als de
-- controle achteraf niet klopt. Herhaalbaar: een tweede keer vindt niets meer.
--
-- Beproefd 30-11-2026 op een wegwerp-database: de toestand die de oude code achterlaat (np-loc,
-- natuurlijk persoon 3 afgevoerd, 7 actieve kindrijen) wordt na dit script gelijk aan wat de
-- gerepareerde engine schrijft (zelfde kindrijen afgevoerd, zelfde wijziging-rijen).

BEGIN;

CREATE TEMP TABLE b37_kandidaat (
    registratie_id bigint,
    tijdstip       timestamptz,
    entiteitnaam   text,
    entiteit_id    text,
    hubnaam        text,
    rel_id         text,
    kindnaam       text,
    tabel          text,
    kolom          text,
    versie         bigint
) ON COMMIT DROP;

DO $$
DECLARE
    w        record;
    s        text;
    hubtabel text;
    tbl      text;
    kol      text;
    hubafv   timestamptz;
    v        bigint;
BEGIN
    FOR w IN
        SELECT registratie_id, tijdstip, entiteitnaam, entiteit_id, representatienaam, representatie_id
        FROM wijziging
        WHERE wijzigingstype = 'afvoer'
          AND COALESCE(representatienaam, '') <> ''
          AND versie IS NULL
          AND NOT COALESCE(is_ongedaan_gemaakt, false)
          AND representatie_id ~ '^[0-9]+$'
          AND entiteit_id ~ '^[0-9]+$'
    LOOP
        hubtabel := lower(w.representatienaam);
        kol := lower(w.entiteitnaam) || '_id';
        CONTINUE WHEN to_regclass(quote_ident(hubtabel)) IS NULL;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = current_schema() AND table_name = hubtabel AND column_name = 'rel_id') THEN
            CONTINUE; -- geen hub
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = current_schema() AND table_name = hubtabel AND column_name = kol) THEN
            RAISE NOTICE 'overgeslagen: hub % heeft geen kolom % (registratie %)', hubtabel, kol, w.registratie_id;
            CONTINUE;
        END IF;
        EXECUTE format('SELECT afvoer FROM %I WHERE %I = $1 AND rel_id = $2', hubtabel, kol)
            INTO hubafv USING w.entiteit_id::int, w.representatie_id::int;
        CONTINUE WHEN hubafv IS NULL; -- hub is (weer) actief: niets doen

        FOREACH s IN ARRAY ARRAY['_Data', '_Aanvang', '_Einde'] LOOP
            tbl := lower(w.representatienaam || s);
            CONTINUE WHEN to_regclass(quote_ident(tbl)) IS NULL;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                           WHERE table_schema = current_schema() AND table_name = tbl AND column_name = kol) THEN
                RAISE NOTICE 'overgeslagen: % heeft geen kolom %', tbl, kol;
                CONTINUE;
            END IF;
            FOR v IN EXECUTE format(
                'SELECT versie FROM %I WHERE %I = $1 AND rel_id = $2 AND opvoer IS NOT NULL AND afvoer IS NULL ORDER BY versie',
                tbl, kol) USING w.entiteit_id::int, w.representatie_id::int
            LOOP
                INSERT INTO b37_kandidaat VALUES (w.registratie_id, w.tijdstip, w.entiteitnaam, w.entiteit_id,
                    w.representatienaam, w.representatie_id, w.representatienaam || s, tbl, kol, v);
            END LOOP;
        END LOOP;
    END LOOP;
END $$;

-- Controle vooraf: wat wordt afgevoerd (per entiteit, hub en kindtype).
SELECT entiteitnaam, entiteit_id, hubnaam, rel_id, kindnaam, versie, registratie_id, tijdstip
FROM b37_kandidaat ORDER BY entiteitnaam, entiteit_id, hubnaam, rel_id, kindnaam, versie;
SELECT count(*) AS te_doen FROM b37_kandidaat;

-- Uitvoeren.
DO $$
DECLARE k record; n int;
BEGIN
    FOR k IN SELECT * FROM b37_kandidaat LOOP
        EXECUTE format('UPDATE %I SET afvoer = $1 WHERE %I = $2 AND rel_id = $3 AND versie = $4 AND afvoer IS NULL',
                       k.tabel, k.kolom) USING k.tijdstip, k.entiteit_id::int, k.rel_id::int, k.versie;
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n <> 1 THEN
            RAISE EXCEPTION 'B37: % versie % (rel %, % %) gaf % rijen, verwacht 1', k.tabel, k.versie, k.rel_id, k.entiteitnaam, k.entiteit_id, n;
        END IF;
    END LOOP;
END $$;

INSERT INTO wijziging (wijzigingstype, registratie_id, entiteitnaam, entiteit_id, representatienaam,
                       representatie_id, versie, tijdstip, is_ongedaan_gemaakt)
SELECT 'afvoer', registratie_id, entiteitnaam, entiteit_id, kindnaam, rel_id, versie, tijdstip, false
FROM b37_kandidaat
ORDER BY registratie_id, entiteitnaam, entiteit_id, hubnaam, rel_id, kindnaam, versie;

-- Controle achteraf: geen kandidaat meer actief, en per kandidaat precies één afvoer-wijziging.
DO $$
DECLARE k record; actief int; wijz int; fout int := 0;
BEGIN
    FOR k IN SELECT * FROM b37_kandidaat LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE %I = $1 AND rel_id = $2 AND versie = $3 AND afvoer IS NULL',
                       k.tabel, k.kolom) INTO actief USING k.entiteit_id::int, k.rel_id::int, k.versie;
        SELECT count(*) INTO wijz FROM wijziging
        WHERE registratie_id = k.registratie_id AND wijzigingstype = 'afvoer' AND representatienaam = k.kindnaam
          AND representatie_id = k.rel_id AND versie = k.versie AND entiteit_id = k.entiteit_id;
        IF actief <> 0 OR wijz <> 1 THEN
            fout := fout + 1;
            RAISE NOTICE 'B37 controle: % versie % (rel %): actief %, wijzigingen %', k.tabel, k.versie, k.rel_id, actief, wijz;
        END IF;
    END LOOP;
    IF fout > 0 THEN
        RAISE EXCEPTION 'B37: controle achteraf faalt voor % rijen; transactie wordt afgebroken', fout;
    END IF;
    RAISE NOTICE 'B37: controle achteraf in orde (% kindrijen afgevoerd)', (SELECT count(*) FROM b37_kandidaat);
END $$;

ROLLBACK; -- droog; vervang door COMMIT om echt door te voeren
