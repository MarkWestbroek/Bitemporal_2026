// @ts-check
/**
 * opnameWav — een opname van de live motor als wav-bestand (16 bit, mono).
 *
 * De monsters komen rechtstreeks van de kern (de knoop waar je naar luistert, in volt gedeeld door
 * `GELUID_VOL_VOLT`), dus vóór volume en begrenzer: wat je opneemt hangt niet af van de
 * volumeknop. Zoals bij het luisteren gaat de gelijkspanning eraf (hoogdoorlaat 20 Hz); daarna
 * wordt de piek op −1 dBFS gezet, zodat een zachte schakeling ook goed te horen is. In het bestand
 * staan de naam en een opmerking (bv. de bedieningen) als RIFF-INFO (INAM, ICMT).
 */

/** De piek na normaliseren: −1 dBFS. */
export const OPNAME_PIEK = 10 ** (-1 / 20);

/**
 * Hoogdoorlaat van de eerste orde (20 Hz), zoals de keten van het geluid; in een nieuwe array.
 * @param {Float32Array} x
 * @param {number} fs
 */
export function zonderGelijkspanning(x, fs, fc = 20) {
  const y = new Float32Array(x.length);
  const rc = 1 / (2 * Math.PI * fc), dt = 1 / fs, a = rc / (rc + dt);
  let vx = x[0] || 0, vy = 0;
  for (let i = 0; i < x.length; i++) {
    const w = Number.isFinite(x[i]) ? x[i] : vx;
    vy = a * (vy + w - vx);
    vx = w;
    y[i] = vy;
  }
  return y;
}

/**
 * Een wav-bestand (PCM 16 bit, mono) van de monsters, genormaliseerd op `OPNAME_PIEK`.
 * @param {Float32Array} monsters
 * @param {number} fs
 * @param {{naam?: string, opmerking?: string}} [info]
 * @returns {Uint8Array}
 */
export function maakWav(monsters, fs, { naam = "", opmerking = "" } = {}) {
  const x = zonderGelijkspanning(monsters, fs);
  let piek = 0;
  for (let i = 0; i < x.length; i++) piek = Math.max(piek, Math.abs(x[i]));
  const k = piek > 0 ? (OPNAME_PIEK * 32767) / piek : 0;
  const enc = new TextEncoder();
  // RIFF-INFO: elk veld een even aantal bytes, met een nul aan het eind.
  const veld = (/** @type {string} */ id, /** @type {string} */ tekst) => {
    const b = enc.encode(tekst);
    const len = b.length + 1;
    const vol = new Uint8Array(8 + len + (len % 2));
    vol.set(enc.encode(id), 0);
    new DataView(vol.buffer).setUint32(4, len, true);
    vol.set(b, 8);
    return vol;
  };
  const velden = [naam && veld("INAM", naam), opmerking && veld("ICMT", opmerking), veld("ISFT", "Omnium Studio")].filter(Boolean);
  const infoLen = velden.reduce((s, v) => s + /** @type {Uint8Array} */ (v).length, 4);
  const dataLen = x.length * 2;
  const totaal = 12 + 24 + 8 + infoLen + 8 + dataLen;
  const uit = new Uint8Array(totaal);
  const dv = new DataView(uit.buffer);
  let p = 0;
  const tekst = (/** @type {string} */ s) => { uit.set(enc.encode(s), p); p += 4; };
  const u32 = (/** @type {number} */ w) => { dv.setUint32(p, w, true); p += 4; };
  const u16 = (/** @type {number} */ w) => { dv.setUint16(p, w, true); p += 2; };
  tekst("RIFF"); u32(totaal - 8); tekst("WAVE");
  tekst("fmt "); u32(16); u16(1); u16(1); u32(fs); u32(fs * 2); u16(2); u16(16);
  tekst("LIST"); u32(infoLen); tekst("INFO");
  for (const v of velden) { uit.set(/** @type {Uint8Array} */ (v), p); p += /** @type {Uint8Array} */ (v).length; }
  tekst("data"); u32(dataLen);
  for (let i = 0; i < x.length; i++) { dv.setInt16(p, Math.max(-32768, Math.min(32767, Math.round(x[i] * k))), true); p += 2; }
  return uit;
}

/**
 * De bedieningen tijdens een opname als korte tekst, voor in het bestand.
 * @param {{t: number, naam: string, stand: {pos?: number, dicht?: boolean}}[]} stimuli
 * @param {number} van simulatietijd waarop de opname begon (s)
 */
export function bedieningenTekst(stimuli, van) {
  return stimuli
    .filter((s) => s.t >= van)
    .map((s) => `${(s.t - van).toFixed(2)} s ${s.naam} ${s.stand.pos != null ? `op ${Math.round(s.stand.pos * 100)}%` : s.stand.dicht ? "dicht" : "open"}`)
    .join("; ");
}
