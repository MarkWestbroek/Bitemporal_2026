# ArchiMate 4-profiel (`archimate4`)

ArchiMate 4 als M2-profiel, **naast** het 3.2-profiel (`archimate05`). Besluit, verschillen met
3.2 en de fasen staan in `docs/plans/2026-12-03 ArchiMate 4 als M2 — profiel naast 3.2 (plan).md`.

- `elementen.js` — de tabel: 42 concepten, 24 specialisaties (`SPECIALISATIE_VAN`), domeinen.
- `descriptor.js` — de descriptor; multipliciteit op de relaties (`geldigeMultipliciteit`).
- `index.js` — registratie; de vorm van een specialisatie (doos met stereotype).
- `van32.js` — een 3.2-model omzetten naar 4 (transformatie *ArchiMate 3.2-model → ArchiMate 4*).
- `exchangeImport.js` — een uitwisselbestand van 3.x in één stap als 4-model (er is nog geen
  uitwisselformaat voor ArchiMate 4; geen export).
- Gedeeld met 3.2: `../archimate/typen.js` (basistype, relaties), iconen en vormen.

- `relatietabel.js` — de relatietabel van de specificatie (bijlage B.5) als gegevens (`cel`,
  `magRelatie`); de descriptor past haar toe met de hook `magVerbinden` (`magVolgensTabel`).

Elk elementtype-id van 3.2 bestaat ook hier. Een relatie mag alleen waar de tabel haar toestaat,
direct of afgeleid; een specialisatie volgt haar concept.
