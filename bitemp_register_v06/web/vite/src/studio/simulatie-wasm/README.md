# simulatie-wasm — een WASM-module van MusicBrain laten klinken

De gastheer van Omnium voor een module die de interface van MusicBrain volgt (`tools/mmb-wasm/mmb_abi.h` in die
repo). Stap 1 van het voorstel `docs/plans/2026-12-18 Paneel op een WASM-module — een tweede realisatie (voorstel).md`:
één module, één invoer, één uitgang, nog los van het paneel.

| Bestand | Wat |
|---|---|
| `mmbModule.js` | het bestand controleren (`laadModule`), de module lezen (`MmbModule`, `beschrijf`), een toon of ruis als invoer (`MmbBron`), afspelen op de klok van de geluidskaart (`MmbSpeler`), en meten hoe snel ze rekent |
| `wasmGeluid.js` | de AudioWorklet en `maakWasmGeluid`: module → volume → begrenzer → uitgang, met twintig keer per seconde de laatste monsters van invoer en uitgang terug (de scoop) |
| `bestandOnthouden.js` | het laatst gekozen bestand in de browser (IndexedDB) |

Het scherm is `studio/activities/simulatieModule.jsx`: in de activiteit Simulatie de keuze **Module**.

## Goed om te weten

- **De klassen gaan als tekst naar de worklet**, zoals de menger van de live motor. Ze mogen dus nergens naar iets
  buiten zichzelf verwijzen.
- **De module beschrijft zichzelf**, maar zegt niet welk **bereik** een control heeft. Het MS-20-filter heeft
  `cutoff` in Hz (begin 2000), `q` van 0 tot 1 en `type` als nummer. De schuif in het proefscherm is geraden
  (`bereikVan`); in een paneel hoort het bereik bij de control (laagste en hoogste waarde, verloop).
- **Veiligheid:** alleen een bestand dat de gebruiker kiest, hooguit 8 MB, en een module die functies van buiten
  vraagt wordt geweigerd. De modules van MusicBrain vragen er geen.
- **Omrekenen** naar de klok van de geluidskaart gaat lineair tussen twee monsters. Voor een proef is dat genoeg;
  een module die op 48 kHz rekent en op 44,1 kHz wordt afgespeeld kan er vouwtonen van krijgen.
- **Het klavier** is dat van de simulatie van een schakeling (`KlavierBalk`, `maakStapel`). Heeft de module een
  ingang voor toonhoogte (`voct`) of een gate, dan zet het klavier daar een vaste waarde op (`zetVast`): 1 V per
  octaaf met 0 V op de middelste C, en de gate 1 of 0. Anders kan het de toon van de invoer bepalen.
- **De invoer** kent dezelfde vormen als die van een schakeling: zaagtand, blok, sinus, ruis, en sinds 24-12-2026
  een getokkelde **snaar** en een **fragment** (een geluidsbestand dat je zelf kiest, in een lus; de browser
  onthoudt het). Die twee komen uit `Testklank` (`diagramprofielen/schakeling/simulatie/testklank.js`), die de
  worklet als tekst meekrijgt; `MmbBron` krijgt er een mee. Het klavier kan ook de snaar bespelen: elke toets
  slaat hem opnieuw aan. Beide schermen delen één fragment (`activities/simulatieFragment.js`).

- **Compressie** (`module-compressie`): het geluid komt op een vast niveau uit de luidspreker, om de aard van
  het geluid te beoordelen en niet het volume. Alleen voor het oor; de scoop en het niveau lezen de module zelf.
  Dezelfde `Gelijkmaker` als bij een schakeling (`diagramprofielen/schakeling/simulatie/gelijkmaker.js`).
- **Eigen schaal** in de scoop: de invoer en de uitgang elk op hun eigen zwaai, met het bereik eronder.
- **De scoop** is die van een schakeling (`simulatie-weergaven/Scoop.jsx`). De speler houdt de laatste monsters
  van de invoer en de uitgang vast, op de klok van de module (`zetScoop`, `scoopBeeld`); het scherm meet de toon
  en zet het beeld stil, met dezelfde hulpen als de schakeling (`toonVan`, `vensterVan`).
- **Grondruis:** onder elke invoer ligt een miljoenste aan ruis (−120 dB). Een rekenmodel dat op volkomen stilte
  begint, blijft stil; zonder die ruis komt een filter met de resonantie open nooit aan het oscilleren.

## Testen

De modules staan niet in deze repo. Zonder ze draaien de tests met een nagemaakte module in JavaScript en met
verkeerde bestanden. Met `MMB_WASM_DIR` naar de map met modules (bij MusicBrain `editor/public/wasm`) draaien ook
de test en de browsertest (`tests/e2e/117-studio-wasm-module.spec.js`) met het echte MS-20-filter.
