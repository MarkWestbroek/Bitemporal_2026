/**
 * Het toestandsmodel: de tweede rekenmotor naast ngspice (ADR-0019), voor live rekenen.
 * Netlijst in, tussenvorm (JSON) uit, en daaruit een kern in JavaScript. Zie README.md.
 */
export { leidAf, koppeling, volgorde, losOp, MAX_SCHAKELAARS } from "./afleiden.js";
export { leesNetlijst, NietAfleidbaar, getal, VT } from "./netlijst.js";
export { CHIPS, keurChip } from "./digitaal.js";
export { mmbSoftware, afgerond } from "./software.js";
export { leesUitdrukking, leidAfNaar, vereenvoudig } from "./uitdrukking.js";
export { schrijfJs, schrijfKern, schrijfModule, maakKern } from "./schrijfJs.js";
