# Schematics — voorbeeldproject van het profiel Schakeling

Het project **Schematics** op app (`https://app.omnium-ide.nl`, id
`b7c1f0e2-5d34-4a86-9f21-3e6a8c4d7b10`, eigenaar `claude`, iedereen leest, Mark schrijft) bevat de
voorbeeldschakelingen van het profiel Schakeling: achttien diagrammen in zeven rubrieken, met een
map per rubriek en daarin een map per schakeling. Neergezet op 09-12-2026, na studio 0.60.0.

**De server is de bron.** Wijzig het project in de Studio; draai `bouw.mjs` niet meer over het
werkbestand heen als er op app aan gewerkt is.

- `bouw.mjs` — maakt `schematics.studio-project.json` uit de voorbeelden in
  `web/vite/src/diagramprofielen/schakeling/voorbeelden/`. Elke schakeling krijgt een eigen map,
  omdat in elke schakeling een R1 zit.
- `naar-server.mjs` — zet het werkbestand als nieuw project op een server (`nieuw`), of haalt de
  stand van de server op (`van-server`):

  ```
  node docs/schematics/bouw.mjs
  node docs/schematics/naar-server.mjs https://app.omnium-ide.nl OMNIUM_TOKEN_CLAUDE nieuw
  node docs/schematics/naar-server.mjs https://app.omnium-ide.nl OMNIUM_TOKEN_CLAUDE van-server
  ```

Een nieuw voorbeeld toevoegen aan het project op app gaat nog niet met `model_wijzigen` van de
MCP: die kan geen symbooltekening, maten of knikpunten zetten. Bouw het in `voorbeelden/` en
importeer het in de Studio, of zet een kopie van het hele project onder een andere naam neer.

## Wijzigingen op app na het neerzetten

- **13-12-2026 — multivibrator met leds.** Het voorbeeld *Astabiele multivibrator (flipflop)* is op
  app vervangen door de stand uit `voorbeelden/schakelingen.js` van die dag: een led in elke
  collectorleiding (D1 rood, D2 groen), als eerste proef voor de zichtbare simulatie. Alleen de
  elementen en het diagram van dit ene voorbeeld zijn gezet (projectsync, `patchElementen` en
  `patchDiagrammen`); de rest van het project is ongemoeid. De symbolen van dit voorbeeld zijn
  daarmee ook die van de huidige code; de andere voorbeelden hebben nog de tekening van 09-12.
- **13-12-2026 — led met schakelaar en dimmer.** Het voorbeeld *Led met schakelaar en dimmer*
  (`voorbeelden/schakelingen.js`, id `led-dimmer`) is toegevoegd onder *1 Basisschakelingen*, in
  een eigen map zoals de andere voorbeelden: 27 elementen en één diagram (projectsync:
  `patchElementen`, `patchDiagrammen`, `nieuweMap`, `plaatsPerMap`). Bedoeld om in de simulatie
  te bedienen (schakelaar omzetten, potmeter verdraaien). Het project telt nu negentien
  diagrammen.
- **13-12-2026 — leds in vier kleuren.** Het voorbeeld *Leds in vier kleuren* (id `led-kleuren`)
  is op dezelfde manier toegevoegd onder *1 Basisschakelingen*: 46 elementen en één diagram.
  Vier leds (rood, geel, groen, blauw) met elk 330 Ω aan 5 V; het laat het ledmodel per kleur
  zien (Schakeling 1.31.0): de stroom loopt van 9,7 mA (rood) tot 6,2 mA (blauw). Het project
  telt nu twintig diagrammen. De beschrijving van het dimmer-voorbeeld is in de code aangepast
  (9 mA in plaats van 13 mA); op de server staat daar nog de oude tekst.
- **13-12-2026 — knipperlicht met instelbare tijden.** Het voorbeeld *Knipperlicht met instelbare
  tijden* (id `multivibrator-instelbaar`) is toegevoegd onder *2 Transistorschakelingen*, in een
  eigen map: 84 elementen en één diagram (projectsync: `nieuweMap`, `patchElementen`,
  `patchDiagrammen`, `plaatsPerMap`; operaties 76–79, sessie SIMSCH). De multivibrator om in de
  simulatie te bespelen: S1 in de voeding, P1 en P2 (100k met een vaste 4k7) stellen elk een
  halve periode in, 22µ maakt hem langzamer (een ronde van 1,4 s met de potmeters in het
  midden). Het project telt nu 21 diagrammen.
- **13-12-2026 — spanningsgestuurd filter met de SSI2140.** Het voorbeeld *Spanningsgestuurd
  filter met de SSI2140* (id `vcf-ssi2140`) is met `voorbeeld-naar-server.mjs` toegevoegd onder
  *3 Opampschakelingen*, in een eigen map: 206 elementen en één diagram (sessie SIMSCH, op
  verzoek van Mark). Vier polen met resonantie zoals stem 1 van de VCF8-kern van MusicBrain;
  P1 afsnijfrequentie, P2 resonantie. De SSI2140 heeft een onderdeeldefinitie met het
  gedragsmodel uit de datasheet. Het project telt nu 22 diagrammen en 1105 elementen.
- **13-12-2026 — basdrum (CR-78) en tom.** De voorbeelden *Basdrum (CR-78)* (`cr78-basdrum`) en
  *Tom (naar de CR-78-basdrum)* (`cr78-tom`) zijn met `voorbeeld-naar-server.mjs` toegevoegd onder
  *2 Transistorschakelingen*, elk in een eigen map met 135 elementen en één diagram (sessie
  SIMSCH, op verzoek van Mark). Eén transistor met een overbrugde T; S1 is een drukknop die hem
  laat slaan, VR58 zet het naklinken. Het project telt nu 24 diagrammen en 1375 elementen.
- **13-12-2026 — fuzz met twee transistors.** Het voorbeeld *Fuzz met twee transistors* (`fuzz`)
  is met `voorbeeld-naar-server.mjs` toegevoegd onder *2 Transistorschakelingen*, in een eigen map
  met 92 elementen en één diagram (sessie SIMSCH, op verzoek van Mark). Naar de Fuzz Face
  (silicium, NPN); P1 fuzz, P2 volume. Het project telt nu 25 diagrammen en 1467 elementen.
- **13-12-2026 — filter van de MS-20.** Het voorbeeld *Filter van de MS-20* (`ms20-filter`) is
  met `voorbeeld-naar-server.mjs` toegevoegd onder *3 Opampschakelingen*, in een eigen map met
  192 elementen en één diagram (sessie SIMSCH, op verzoek van Mark). De tweede versie met OTA's;
  P1 afsnijfrequentie, P2 resonantie. Het project telt nu 26 diagrammen en 1659 elementen.
- **13-12-2026 — laagdoorlaatfilter 12 dB (Sallen-Key).** Het voorbeeld *Laagdoorlaatfilter 12 dB
  (Sallen-Key)* (`sallen-key`) is met `voorbeeld-naar-server.mjs` toegevoegd onder
  *3 Opampschakelingen*, in een eigen map (sessie SIMSCH, op verzoek van Mark). P1 en P2 samen de
  afsnijfrequentie (een dubbele potmeter is gevraagd aan M2-ELECTRONICA), P3 de resonantie.
  Later die dag bijgewerkt naar één dubbele potmeter (P1, Schakeling 1.35.0) en P2 voor de
  resonantie: 21 elementen gezet, 7 gewist (met een eenmalig script naar het voorbeeld van
  `voorbeeld-naar-server.mjs`, dat alleen toevoegt).
- **13-12-2026 — oscillator, VCA en phaser.** De voorbeelden *Oscillator met driehoek en blok*
  (`oscillator`), *VCA met een omhullende* (`vca`) en *Phaser met OTA's* (`phaser`) zijn met
  `voorbeeld-naar-server.mjs` toegevoegd onder *3 Opampschakelingen*, elk in een eigen map (sessie
  SIMSCH, op verzoek van Mark). Het project telt nu 30 diagrammen en ruim 2270 elementen.
- **13-12-2026 — sequencer en phaser met JFET's.** *Sequencer met vier stappen* (`sequencer`, onder
  *6 Digitale schakelingen*) en *Phaser met JFET's* (`phaser-jfet`, onder *2 Transistorschakelingen*)
  toegevoegd met `voorbeeld-naar-server.mjs`. Met het eenmalige bijwerkscript zijn de oscillator
  (R5 en C2 weg: 11 gewist) en de phaser (R55 en C52 weg uit de LFO: 6 gezet, 11 gewist)
  bijgewerkt. Het project telt nu 32 diagrammen en 2824 elementen (sessie SIMSCH, op verzoek van
  Mark).
- **13-12-2026 — phaser met JFET's zonder tikken.** Met het eenmalige bijwerkscript bijgewerkt
  (C61 1µ op VG erbij, R62 47k → 220k): 6 gezet, 0 gewist. Het project telt nu 2829 elementen
  (sessie SIMSCH, op verzoek van Mark).
- **16-12-2026 — chips hersteld, rubriek Synthesizer, envelop en stem.** Bij acht voorbeelden (SSI2140,
  CR-78-basdrum en -tom, MS-20, VCA, beide phasers, sequencer) wees een chip of diode nog naar de
  id van zijn definitie van vóór het omzetten, zodat hij niet meerekende; `bouw.mjs` zette die verwijzing
  niet om. Hersteld: 23 verwijzingen, verder niets. Nieuwe rubriek *8 Synthesizer*, met uit
  *3 Opampschakelingen* de SSI2140, de MS-20, de oscillator, de VCA en de phaser met OTA's. Daarin met
  `voorbeeld-naar-server.mjs` toegevoegd: *Envelop (ADSR)* (`envelop`, 200 elementen) en *Stem: VCO,
  filter, VCA en envelop* (`stem`, 775 elementen). Het project telt nu 35 diagrammen en 3804 elementen
  (sessie SIMSCH, op verzoek van Mark).
- **16-12-2026 — deler met een 4013.** *Deler met een 4013* (`deler-4013`, onder *6 Digitale
  schakelingen*) toegevoegd met `voorbeeld-naar-server.mjs`: de klok van de sequencer en een 4013
  die door 2 en door 4 deelt, met twee leds. De 4013 heeft een eigen definitie die naar zijn
  toestandsdiagram in de basisbibliotheek wijst (`gedrag-4013`); daarvoor gebruikt Schematics nu de
  **basisbibliotheek als gebruikt project** (laatste stand). Het project telt nu 3932 elementen
  (sessie M2-ELECTRONICA, op verzoek van Mark).
- **17-12-2026 — functie op de knoppen van de envelop en de stem.** Veertien onderdelen kregen hun *functie* (attack,
  decay, sustain, release; bij de stem ook schaal, stemming, cutoff, resonantie, LFO-snelheid en S1 = LFO naar
  filter). Verder is er niets veranderd; het project telt nog steeds 3932 elementen (sessie SIMSCH, op verzoek van Mark).
- **23-12-2026 — de triodetrap rekent.** De *Triodetrap (ECC83)* en de voorversterker in de *Buizenversterker*
  kregen elk een onderdeeldefinitie *ECC83* met het buismodel van Koren (Schakeling 1.39.0), en V1 wijst ernaar.
  Het voedingsnet van de losse trap heet nu +250V (was B+), zodat de simulatie er een bron op zet; in het
  blokschema blijft het B+. Tekeningen en diagrammen zijn niet veranderd. Het project telt nu 3934 elementen
  (sessie M2-ELECTRONICA, op verzoek van Mark).
- **23-12-2026 — de hele buizenversterker rekent.** De *Eindtrap met EL34*, de *Buizenvoeding* en de eindtrap en de
  voeding in de *Buizenversterker* kregen de modellen van Schakeling 1.41.0: EL34, GZ34, uitgangstrafo, nettrafo,
  luidspreker en lichtnet. In beide voedingen vervangt het symbool NET (lichtnet) de aansluitingen L en N, en is de
  weerstand 1k (was 4k7). Het voedingsnet van de losse eindtrap heet nu +300V (was B+). De schema's waren vooraf gelijk
  aan de oorspronkelijke voorbeelden; hun oudere symboolmaten zijn gebleven. Het project telt nu 3944 elementen
  (sessie M2-ELECTRONICA, op verzoek van Mark).
- **24-12-2026 — de buizenversterker heeft knoppen.** De *Buizenversterker* op app is vervangen door
  die van Schakeling 1.42.0 (studio 0.71.0): Drive, een toonregeling (hoog, midden, bas), Volume en de
  luidspreker op het blokschema. 135 elementen erbij, 30 bijgewerkt, 15 weg; één diagram erbij
  (Toonregeling) en vier vervangen. De rest van het project is ongewijzigd (operaties 165–167). Teruggelezen en
  live doorgerekend: B+ 301 V en 2,8 V op de luidspreker bij 50 mV top, knoppen halverwege
  (sessie M2-ELECTRONICA, op verzoek van Mark).
