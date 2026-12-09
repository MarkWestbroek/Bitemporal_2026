// @ts-check
/**
 * voorbeeld — een klein eigen KiCad-schema voor de tests (geen schema van iemand anders): het
 * net uit de vraag waar dit profiel mee begon (Mark, 08-12-2026): één verbinding van IC1
 * pootje 1 naar C2 (+), R4 (kant a), T2 (B) en aarde. Daarnaast een net UIT met twee
 * splitsingen, een niet aangesloten pootje en een onderliggend blad met een bladpen.
 *
 *   GND : IC1:1  C2:1  R4:1  T2:1  (en R1:2 in het blad "filter")
 *   UIT : C2:2   R4:2  T2:3  (en R1:1 via de bladpen IN)
 *   IC1:2 hangt nergens aan; T2:2 is gemerkt als niet aangesloten.
 */

const veld = (naam, waarde, x, y, verborgen = false) => `(property "${naam}" "${waarde}" (at ${x} ${y} 0) (effects (font (size 1.27 1.27))${verborgen ? " (hide yes)" : ""}))`;

const BIBLIOTHEEK = `(lib_symbols
    (symbol "Device:R" (pin_numbers (hide yes)) (pin_names (offset 0))
      (symbol "R_0_1" (rectangle (start -1.016 -2.54) (end 1.016 2.54) (stroke (width 0.254) (type default)) (fill (type none))))
      (symbol "R_1_1"
        (pin passive line (at 0 3.81 270) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
        (pin passive line (at 0 -3.81 90) (length 1.27) (name "~" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
    (symbol "Device:C_Polarized" (pin_numbers (hide yes)) (pin_names (offset 0.254) hide)
      (symbol "C_Polarized_0_1"
        (rectangle (start -2.286 0.508) (end 2.286 1.016) (stroke (width 0) (type default)) (fill (type none)))
        (rectangle (start 2.286 -0.508) (end -2.286 -1.016) (stroke (width 0) (type default)) (fill (type outline)))
        (polyline (pts (xy -1.778 2.286) (xy -0.762 2.286)) (stroke (width 0) (type default)) (fill (type none))))
      (symbol "C_Polarized_1_1"
        (pin passive line (at 0 3.81 270) (length 2.794) (name "+" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
        (pin passive line (at 0 -3.81 90) (length 2.794) (name "-" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
    (symbol "Device:Q_NPN_BCE" (pin_names (offset 0) hide)
      (symbol "Q_NPN_BCE_0_1"
        (circle (center 1.27 0) (radius 2.8194) (stroke (width 0.254) (type default)) (fill (type none)))
        (polyline (pts (xy 0.635 1.905) (xy 0.635 -1.905)) (stroke (width 0.508) (type default)) (fill (type none)))
        (polyline (pts (xy 0.635 0.635) (xy 2.54 2.54)) (stroke (width 0) (type default)) (fill (type none)))
        (polyline (pts (xy 0.635 -0.635) (xy 2.54 -2.54)) (stroke (width 0) (type default)) (fill (type none)))
        (arc (start 0.3 -2.4) (mid 4.09 0) (end 0.3 2.4) (stroke (width 0) (type default)) (fill (type none))))
      (symbol "Q_NPN_BCE_1_1"
        (pin input line (at -5.08 0 0) (length 5.715) (name "B" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
        (pin passive line (at 2.54 5.08 270) (length 2.54) (name "C" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
        (pin passive line (at 2.54 -5.08 90) (length 2.54) (name "E" (effects (font (size 1.27 1.27)))) (number "3" (effects (font (size 1.27 1.27)))))))
    (symbol "Voorbeeld:IC" (pin_names (offset 1.016))
      (symbol "IC_0_1" (rectangle (start -5.08 2.54) (end 5.08 -2.54) (stroke (width 0.254) (type default)) (fill (type background))))
      (symbol "IC_1_1"
        (pin output line (at 7.62 0 180) (length 2.54) (name "UIT" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
        (pin input line (at -7.62 0 0) (length 2.54) (name "~{IN}" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))))
    (symbol "power:GND" (power) (pin_names (offset 0) hide)
      (symbol "GND_0_1" (polyline (pts (xy 0 0) (xy 0 -1.27) (xy 1.27 -1.27) (xy 0 -2.54) (xy -1.27 -1.27) (xy 0 -1.27)) (stroke (width 0) (type default)) (fill (type none))))
      (symbol "GND_1_1" (pin power_in line (at 0 0 270) (length 0) hide (name "GND" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))))
  )`;

const symbool = (lib, ref, waarde, x, y, uuid, pad) =>
  `(symbol (lib_id "${lib}") (at ${x} ${y} 0) (unit 1) (uuid "${uuid}")
    ${veld("Reference", ref, x + 3, y - 1, ref.startsWith("#"))}
    ${veld("Value", waarde, x + 3, y + 1)}
    ${veld("Footprint", "", x, y, true)}
    (instances (project "voorbeeld" (path "${pad}" (reference "${ref}") (unit 1)))))`;

const draad = (x1, y1, x2, y2) => `(wire (pts (xy ${x1} ${y1}) (xy ${x2} ${y2})) (stroke (width 0) (type default)))`;

const WORTEL = "00000000-0000-4000-8000-000000000001";
const BLAD = "00000000-0000-4000-8000-0000000000a1";

/** Het hoofdblad. */
export const VOORBEELD_HOOFD = `(kicad_sch (version 20231120) (generator "omnium-test") (uuid "${WORTEL}") (paper "A4")
  (title_block (title "Voorbeeld: een net met vijf uiteinden"))
  ${BIBLIOTHEEK}
  ${symbool("Voorbeeld:IC", "IC1", "IC", 50, 50, "u-ic1", `/${WORTEL}`)}
  ${symbool("Device:C_Polarized", "C2", "10u", 70, 63.81, "u-c2", `/${WORTEL}`)}
  ${symbool("Device:R", "R4", "10k", 80, 53.81, "u-r4", `/${WORTEL}`)}
  ${symbool("Device:Q_NPN_BCE", "T2", "BC547", 95.08, 40, "u-t2", `/${WORTEL}`)}
  ${symbool("power:GND", "#PWR01", "GND", 65, 50, "u-gnd", `/${WORTEL}`)}
  ${draad(57.62, 50, 80, 50)}
  ${draad(70, 50, 70, 60)}
  ${draad(70, 50, 70, 40)}
  ${draad(70, 40, 90, 40)}
  (junction (at 70 50) (diameter 0) (color 0 0 0 0))
  ${draad(80, 57.62, 80, 67.62)}
  ${draad(70, 67.62, 80, 67.62)}
  ${draad(80, 67.62, 100, 67.62)}
  ${draad(97.62, 45.08, 97.62, 67.62)}
  (junction (at 80 67.62) (diameter 0) (color 0 0 0 0))
  (junction (at 97.62 67.62) (diameter 0) (color 0 0 0 0))
  (label "UIT" (at 100 67.62 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
  (no_connect (at 97.62 34.92))
  (text "Eén verbinding, vijf uiteinden." (at 40 30 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
  (sheet (at 120 40) (size 20 15) (uuid "${BLAD}")
    (property "Sheetname" "filter" (at 120 39.3 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
    (property "Sheetfile" "filter.kicad_sch" (at 120 55.6 0) (effects (font (size 1.27 1.27)) (justify left top)))
    (pin "IN" input (at 120 45 180) (effects (font (size 1.27 1.27)) (justify left)))
    (instances (project "voorbeeld" (path "/${WORTEL}" (page "2")))))
  ${draad(120, 45, 110, 45)}
  (label "UIT" (at 110 45 0) (effects (font (size 1.27 1.27)) (justify left bottom)))
)`;

/** Het onderliggende blad `filter.kicad_sch`: de bladpen IN komt binnen als hiërarchisch label. */
export const VOORBEELD_FILTER = `(kicad_sch (version 20231120) (generator "omnium-test") (uuid "00000000-0000-4000-8000-000000000002") (paper "A4")
  ${BIBLIOTHEEK}
  (hierarchical_label "IN" (shape input) (at 30 30 180) (effects (font (size 1.27 1.27)) (justify right)))
  ${draad(30, 30, 40, 30)}
  ${symbool("Device:R", "R1", "1k", 40, 33.81, "u-r1", `/${WORTEL}/${BLAD}`)}
  ${symbool("power:GND", "#PWR02", "GND", 40, 37.62, "u-gnd2", `/${WORTEL}/${BLAD}`)}
)`;

/** De netlijst die erbij hoort. */
export const VOORBEELD_NETTEN = {
  GND: ["C2:1", "IC1:1", "R1:2", "R4:1", "T2:1"],
  UIT: ["C2:2", "R1:1", "R4:2", "T2:3"],
};
