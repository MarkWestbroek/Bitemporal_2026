// @ts-check
/**
 * zip — een eenvoudig zip-bestand maken (zonder compressie), om alle bladen van een schema in één
 * download te geven. Geen bibliotheek nodig: alleen de lokale kop per bestand, de centrale
 * inhoudsopgave en een CRC-32. Bestandsnamen in UTF-8.
 */

/** @type {Uint32Array|null} */
let tabel = null;
function crc32(bytes) {
  if (!tabel) {
    tabel = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabel[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = tabel[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {{naam: string, tekst: string}[]} bestanden
 * @param {Date} [moment] - de tijd in de zip (vast in tests)
 * @returns {Uint8Array}
 */
export function maakZip(bestanden, moment = new Date()) {
  const enc = new TextEncoder();
  const tijd = ((moment.getHours() & 31) << 11) | ((moment.getMinutes() & 63) << 5) | ((moment.getSeconds() / 2) & 31);
  const datum = (((moment.getFullYear() - 1980) & 127) << 9) | (((moment.getMonth() + 1) & 15) << 5) | (moment.getDate() & 31);
  /** @type {Uint8Array[]} */
  const delen = [];
  /** @type {Uint8Array[]} */
  const centraal = [];
  let positie = 0;
  for (const b of bestanden) {
    const naam = enc.encode(b.naam);
    const inhoud = enc.encode(b.tekst);
    const crc = crc32(inhoud);
    const kop = new DataView(new ArrayBuffer(30));
    kop.setUint32(0, 0x04034b50, true);
    kop.setUint16(4, 20, true);
    kop.setUint16(6, 0x0800, true); // UTF-8-namen
    kop.setUint16(8, 0, true); // opgeslagen, niet gecomprimeerd
    kop.setUint16(10, tijd, true);
    kop.setUint16(12, datum, true);
    kop.setUint32(14, crc, true);
    kop.setUint32(18, inhoud.length, true);
    kop.setUint32(22, inhoud.length, true);
    kop.setUint16(26, naam.length, true);
    kop.setUint16(28, 0, true);
    delen.push(new Uint8Array(kop.buffer), naam, inhoud);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, tijd, true);
    c.setUint16(14, datum, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, inhoud.length, true);
    c.setUint32(24, inhoud.length, true);
    c.setUint16(28, naam.length, true);
    c.setUint32(42, positie, true);
    centraal.push(new Uint8Array(c.buffer), naam);
    positie += 30 + naam.length + inhoud.length;
  }
  const grootteCentraal = centraal.reduce((n, d) => n + d.length, 0);
  const eind = new DataView(new ArrayBuffer(22));
  eind.setUint32(0, 0x06054b50, true);
  eind.setUint16(8, bestanden.length, true);
  eind.setUint16(10, bestanden.length, true);
  eind.setUint32(12, grootteCentraal, true);
  eind.setUint32(16, positie, true);
  const alles = [...delen, ...centraal, new Uint8Array(eind.buffer)];
  const uit = new Uint8Array(alles.reduce((n, d) => n + d.length, 0));
  let o = 0;
  for (const d of alles) (uit.set(d, o), (o += d.length));
  return uit;
}
