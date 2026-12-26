// @ts-check
/**
 * De brontekst van de softwarelaag voor de AudioWorklet (zie `werkletTekst` in simulatieSoftware.js).
 * Los bestand: `?raw` kent alleen de bundel (Vite), niet de unittests in Node.
 */
// @ts-ignore de bundel levert de brontekst
import laag from "../../diagramprofielen/schakeling/simulatie/toestandsmodel/software.js?raw";
// @ts-ignore de bundel levert de brontekst
import bron from "../../diagramprofielen/schakeling/softwareBron.js?raw";
import { werkletTekst } from "./simulatieSoftware.js";

export const SOFTWARE_TEKST = werkletTekst(laag, bron);
