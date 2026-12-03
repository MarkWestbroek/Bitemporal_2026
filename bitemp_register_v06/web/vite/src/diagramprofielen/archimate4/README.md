# ArchiMate 4-profiel (`archimate4`)

ArchiMate 4 als M2-profiel, **naast** het 3.2-profiel (`archimate05`). Besluit, verschillen met
3.2 en de fasen staan in `docs/plans/2026-12-03 ArchiMate 4 als M2 — profiel naast 3.2 (plan).md`.

- `elementen.js` — de tabel: 42 concepten, 24 specialisaties (`SPECIALISATIE_VAN`), domeinen.
- `descriptor.js` — de descriptor; multipliciteit op de relaties (`geldigeMultipliciteit`).
- `index.js` — registratie; de vorm van een specialisatie (doos met stereotype).
- Gedeeld met 3.2: `../archimate/typen.js` (basistype, relaties), iconen en vormen.

Elk elementtype-id van 3.2 bestaat ook hier. De relatietabel (bijlage B.5 van de specificatie) is
nog niet overgenomen: elke relatie mag tussen alle elementen.
