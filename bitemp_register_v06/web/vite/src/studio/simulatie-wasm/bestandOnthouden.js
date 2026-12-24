// @ts-check
/**
 * bestandOnthouden — het laatst gekozen `.wasm`-bestand bewaren in de browser (IndexedDB), zodat je het
 * na herladen niet opnieuw hoeft te kiezen (besluit Mark 18-12: eerst zo, de server later). Alleen in
 * deze browser op deze pc. Lukt het bewaren niet, dan werkt de rest gewoon.
 *
 * Met een eigen `sleutel` bewaart het ook een ander bestand, bv. het geluidsfragment van de invoer
 * (`"fragment"`, zie activities/simulatieFragment.js).
 */
const DB = "omnium-wasm-module", WINKEL = "bestand", SLEUTEL = "laatste";

/** @returns {Promise<IDBDatabase|null>} */
function open() {
  return new Promise((goed) => {
    try {
      const v = globalThis.indexedDB.open(DB, 1);
      v.onupgradeneeded = () => v.result.createObjectStore(WINKEL);
      v.onsuccess = () => goed(v.result);
      v.onerror = () => goed(null);
    } catch {
      goed(null);
    }
  });
}

/** @param {{naam: string, bytes: ArrayBuffer, gewijzigd?: number|null}} bestand */
export async function onthoud(bestand, sleutel = SLEUTEL) {
  const db = await open();
  if (!db) return;
  await new Promise((goed) => {
    const t = db.transaction(WINKEL, "readwrite");
    t.objectStore(WINKEL).put(bestand, sleutel);
    t.oncomplete = t.onerror = t.onabort = () => goed(null);
  });
  db.close();
}

/** @returns {Promise<{naam: string, bytes: ArrayBuffer, gewijzigd?: number|null}|null>} */
export async function onthouden(sleutel = SLEUTEL) {
  const db = await open();
  if (!db) return null;
  const uit = await new Promise((goed) => {
    const v = db.transaction(WINKEL).objectStore(WINKEL).get(sleutel);
    v.onsuccess = () => goed(v.result || null);
    v.onerror = () => goed(null);
  });
  db.close();
  return /** @type {any} */ (uit);
}

export async function vergeet(sleutel = SLEUTEL) {
  const db = await open();
  if (!db) return;
  await new Promise((goed) => {
    const t = db.transaction(WINKEL, "readwrite");
    t.objectStore(WINKEL).delete(sleutel);
    t.oncomplete = t.onerror = t.onabort = () => goed(null);
  });
  db.close();
}
