-- 2026-12-01-wijziging-typenamen-herstellen.sql — eenmalig herstel van wijziging-rijen die de
-- registratie-engine niet meer bij een rij kan vinden (gevonden met `bitemp-go-api invarianten`
-- op common-ground, 01-12-2026). Twee oorzaken, twee delen:
--
-- A. Hernoemde typen. Een type is in het model anders gaan heten (alleen de schrijfwijze), maar
--    de wijziging-rijen hielden de oude naam. De engine zoekt een type op de exacte naam, dus een
--    ongedaanmaking van zo'n oude registratie vond de rijen niet. Deel A hernoemt entiteitnaam en
--    representatienaam volgens de tabel b_hernoem hieronder. PAS DIE TABEL AAN voor een ander
--    register; een regel doet niets als de oude naam niet voorkomt.
--
-- B. Bestand-snapshots (IdeBestand). Tot en met api 0.36.x schreef RegistreerBestandSnapshot
--    (bij elke rebuild en publicatie) per snapshot drie wijzigingen met een naam in kleine
--    letters, zonder entiteit en met tijdstip 0001-01-01, terwijl er vijf rijen ontstaan. Deel B
--    maakt daar de vijf wijzigingen van die de engine zou schrijven: entiteit, twee hubs, twee
--    data-rijen, met het tijdstip van de registratie. De snapshot hoort bij de registratie via
--    idebestand.opvoer = registratie.tijdstip; een registratie waar dat niet precies één
--    idebestand oplevert, wordt overgeslagen en gemeld.
--
-- NIET in dit script: wijzigingen van typen die na een modelwijziging niet meer bestaan of een
-- andere plaats in het model hebben (bv. een entiteit die een item onder een andere entiteit is
-- geworden). Die rijen blijven staan als geschiedenis; `invarianten` noemt ze onder "typen die
-- dit model niet kent" of als GESCHIEDENIS (regel verweesd); geen fout (besluit Mark 01-12).
--
-- Er worden geen registraties en geen gegevensrijen gemaakt, gewijzigd of verwijderd; alleen de
-- tabel wijziging. Eén transactie, standaard ROLLBACK (droog). Herhaalbaar: een tweede keer
-- vindt niets. Draai na de COMMIT opnieuw `bitemp-go-api invarianten`.
--
-- Beproefd 01-12-2026 op een wegwerp-database met de toestand die de oude code achterlaat plus
-- een nagebootste hernoeming: droog verandert niets, na COMMIT zijn de bevindingen van
-- `invarianten` weg, een tweede keer vindt niets. Een snapshot waarvan de rij geen opvoer meer
-- heeft (ongedaan gemaakt) wordt overgeslagen en blijft een bevinding `wijziging-tijd`.

BEGIN;

CREATE TEMP TABLE b_hernoem (oud text PRIMARY KEY, nieuw text NOT NULL) ON COMMIT DROP;
INSERT INTO b_hernoem VALUES
    ('ComponentVersie', 'Componentversie'),
    ('EDienstVersie',   'EDienstversie');

-- Welke wijzigingen dragen een oude naam? De representatienaam is de typenaam zelf of begint
-- met "<Type>_" (left() in plaats van LIKE: een underscore is in LIKE een jokerteken).
CREATE TEMP TABLE b_oud ON COMMIT DROP AS
SELECT w.id, h.oud, h.nieuw,
       (w.entiteitnaam = h.oud) AS in_entiteitnaam,
       (w.representatienaam = h.oud OR left(w.representatienaam, length(h.oud) + 1) = h.oud || '_') AS in_representatienaam
FROM wijziging w JOIN b_hernoem h
  ON w.entiteitnaam = h.oud OR w.representatienaam = h.oud OR left(w.representatienaam, length(h.oud) + 1) = h.oud || '_';

-- Controle vooraf.
SELECT 'A: te hernoemen' AS deel, h.oud, h.nieuw,
       count(*) FILTER (WHERE o.in_entiteitnaam) AS als_entiteitnaam,
       count(*) FILTER (WHERE o.in_representatienaam) AS als_representatienaam
FROM b_hernoem h LEFT JOIN b_oud o ON o.oud = h.oud
GROUP BY h.oud, h.nieuw ORDER BY h.oud;

-- A. Hernoemen.
UPDATE wijziging w SET entiteitnaam = o.nieuw FROM b_oud o WHERE w.id = o.id AND o.in_entiteitnaam;
UPDATE wijziging w SET representatienaam = o.nieuw || substr(w.representatienaam, length(o.oud) + 1)
FROM b_oud o WHERE w.id = o.id AND o.in_representatienaam;

-- B. Bestand-snapshots.
CREATE TEMP TABLE b_snapshot ON COMMIT DROP AS
SELECT g.id AS registratie_id, g.tijdstip,
       (SELECT count(*) FROM idebestand i WHERE i.opvoer = g.tijdstip) AS aantal,
       (SELECT min(i.id) FROM idebestand i WHERE i.opvoer = g.tijdstip) AS idebestand_id
FROM registratie g
WHERE EXISTS (SELECT 1 FROM wijziging w WHERE w.registratie_id = g.id
              AND w.representatienaam IN ('idebestand', 'idebestand_meta_data', 'idebestand_inhoud_data')
              AND COALESCE(w.entiteitnaam, '') = '');

SELECT 'B: snapshots' AS deel, count(*) AS registraties,
       count(*) FILTER (WHERE aantal = 1) AS te_herstellen,
       count(*) FILTER (WHERE aantal <> 1) AS overgeslagen FROM b_snapshot;
SELECT 'B: overgeslagen (geen of meer dan een idebestand met dit opvoer-tijdstip)' AS deel, registratie_id, tijdstip, aantal
FROM b_snapshot WHERE aantal <> 1 ORDER BY registratie_id;

DELETE FROM b_snapshot WHERE aantal <> 1;

-- De drie bestaande rijen krijgen hun juiste naam, sleutel en tijdstip…
UPDATE wijziging w SET entiteitnaam = 'IdeBestand', entiteit_id = s.idebestand_id::text,
       representatienaam = '', representatie_id = '', versie = NULL, tijdstip = s.tijdstip
FROM b_snapshot s WHERE w.registratie_id = s.registratie_id AND w.representatienaam = 'idebestand' AND COALESCE(w.entiteitnaam, '') = '';
UPDATE wijziging w SET entiteitnaam = 'IdeBestand', entiteit_id = s.idebestand_id::text,
       representatienaam = 'IdeBestand_Meta_Data', representatie_id = '1', versie = 1, tijdstip = s.tijdstip
FROM b_snapshot s WHERE w.registratie_id = s.registratie_id AND w.representatienaam = 'idebestand_meta_data' AND COALESCE(w.entiteitnaam, '') = '';
UPDATE wijziging w SET entiteitnaam = 'IdeBestand', entiteit_id = s.idebestand_id::text,
       representatienaam = 'IdeBestand_Inhoud_Data', representatie_id = '1', versie = 1, tijdstip = s.tijdstip
FROM b_snapshot s WHERE w.registratie_id = s.registratie_id AND w.representatienaam = 'idebestand_inhoud_data' AND COALESCE(w.entiteitnaam, '') = '';

-- …en de twee hubs krijgen de wijziging die ontbrak.
INSERT INTO wijziging (wijzigingstype, registratie_id, entiteitnaam, entiteit_id, representatienaam,
                       representatie_id, versie, tijdstip, is_ongedaan_gemaakt)
SELECT 'opvoer', s.registratie_id, 'IdeBestand', s.idebestand_id::text, hub.naam, '1', NULL, s.tijdstip, false
FROM b_snapshot s CROSS JOIN (VALUES ('IdeBestand_Meta'), ('IdeBestand_Inhoud')) AS hub(naam)
WHERE NOT EXISTS (SELECT 1 FROM wijziging w WHERE w.registratie_id = s.registratie_id
                  AND w.entiteitnaam = 'IdeBestand' AND w.representatienaam = hub.naam)
ORDER BY s.registratie_id, hub.naam DESC;

-- Controle achteraf.
DO $$
DECLARE oud int; fout int; nul int;
BEGIN
    SELECT count(*) INTO oud FROM wijziging w JOIN b_hernoem h
      ON w.entiteitnaam = h.oud OR w.representatienaam = h.oud OR left(w.representatienaam, length(h.oud) + 1) = h.oud || '_';
    SELECT count(*) INTO fout FROM b_snapshot s
    WHERE (SELECT count(*) FROM wijziging w WHERE w.registratie_id = s.registratie_id AND w.entiteitnaam = 'IdeBestand'
           AND w.entiteit_id = s.idebestand_id::text AND w.tijdstip = s.tijdstip AND w.wijzigingstype = 'opvoer') <> 5;
    SELECT count(*) INTO nul FROM wijziging w JOIN b_snapshot s ON s.registratie_id = w.registratie_id
    WHERE COALESCE(w.entiteitnaam, '') = '' OR w.tijdstip < '1900-01-01';
    IF oud > 0 OR fout > 0 OR nul > 0 THEN
        RAISE EXCEPTION 'herstel: controle achteraf faalt (oude namen %, snapshots zonder vijf wijzigingen %, rijen zonder entiteit of tijdstip %); transactie wordt afgebroken', oud, fout, nul;
    END IF;
    RAISE NOTICE 'herstel: controle achteraf in orde (% snapshots hersteld, % wijzigingen hernoemd)',
        (SELECT count(*) FROM b_snapshot), (SELECT count(*) FROM b_oud);
END $$;

ROLLBACK; -- droog; vervang door COMMIT om echt door te voeren
