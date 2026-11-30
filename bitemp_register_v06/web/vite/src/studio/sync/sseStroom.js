// @ts-check
/**
 * sseStroom — een live kanaal (server-sent events) gelezen met `fetch` als stroom.
 *
 * `EventSource` kan geen `Authorization`-header meesturen. Voor een project op de centrale gaat
 * het instantiebewijs in die header (studio/sync/centrale.js), dus lezen we het kanaal daar zelf.
 * `FetchEventBron` gedraagt zich voor de verzender als een EventSource: `onopen`, `onerror`,
 * `addEventListener(type, fn)` en `close()`. Valt de verbinding weg, dan verbindt hij opnieuw; elk
 * nieuw verzoek vraagt het adres en de headers opnieuw (een vers bewijs, het laatste volgnummer).
 */

/**
 * Ontleder voor de tekst van een event-stroom. Voer stukken tekst in zoals ze binnenkomen; per
 * volledig event wordt `opEvent({type, data, id})` aangeroepen. Zuiver (geen netwerk).
 * @param {(e: {type: string, data: string, id: string}) => void} opEvent
 */
export function maakSseOntleder(opEvent) {
  let rest = "";
  let type = "";
  /** @type {string[]} */
  let data = [];
  let id = "";
  const regel = (/** @type {string} */ r) => {
    if (r === "") {
      // Lege regel sluit het event af; zonder data is er niets te melden (bv. alleen commentaar).
      if (data.length) opEvent({ type: type || "message", data: data.join("\n"), id });
      type = "";
      data = [];
      return;
    }
    if (r.startsWith(":")) return; // commentaar (hartslag)
    const i = r.indexOf(":");
    const veld = i < 0 ? r : r.slice(0, i);
    let waarde = i < 0 ? "" : r.slice(i + 1);
    if (waarde.startsWith(" ")) waarde = waarde.slice(1);
    if (veld === "event") type = waarde;
    else if (veld === "data") data.push(waarde);
    else if (veld === "id") id = waarde;
  };
  return {
    /** @param {string} stuk */
    voer(stuk) {
      rest += stuk;
      // Regeleinden: \n, \r\n of \r. Een losse \r aan het eind kan het begin van \r\n zijn: wacht.
      for (;;) {
        const m = /\r\n|\n|\r(?!$)/.exec(rest);
        if (!m) break;
        regel(rest.slice(0, m.index));
        rest = rest.slice(m.index + m[0].length);
      }
    },
  };
}

const WACHT_START_MS = 2000;
const WACHT_MAX_MS = 30000;

export class FetchEventBron {
  /**
   * @param {(info: {vers: boolean}) => Promise<{url: string, headers?: Record<string, string>}>} verzoek
   *   adres en headers voor de volgende verbinding; `vers` = de vorige poging gaf 401
   * @param {{fetch?: typeof fetch, wacht?: (ms: number) => Promise<void>}} [opties]
   */
  constructor(verzoek, opties = {}) {
    this.verzoek = verzoek;
    this.fetch = opties.fetch || ((url, o) => fetch(url, o));
    this.wacht = opties.wacht || ((ms) => new Promise((r) => setTimeout(r, ms)));
    /** @type {(() => void) | null} */
    this.onopen = null;
    /** @type {((e?: any) => void) | null} */
    this.onerror = null;
    /** @type {Map<string, Array<(e: {data: string, lastEventId: string}) => void>>} */
    this.luisteraars = new Map();
    this.gesloten = false;
    this.afbreker = typeof AbortController !== "undefined" ? new AbortController() : null;
    /** de lus loopt los van de constructor; `klaar` is er voor tests */
    this.klaar = this.loop();
  }

  /** @param {string} type @param {(e: {data: string, lastEventId: string}) => void} fn */
  addEventListener(type, fn) {
    const lijst = this.luisteraars.get(type) || [];
    lijst.push(fn);
    this.luisteraars.set(type, lijst);
  }

  close() {
    this.gesloten = true;
    try {
      this.afbreker?.abort();
    } catch {
      /* al afgebroken */
    }
  }

  async loop() {
    let wachtMs = WACHT_START_MS;
    let vers = false;
    while (!this.gesloten) {
      try {
        const { url, headers = {} } = await this.verzoek({ vers });
        vers = false;
        if (this.gesloten) return;
        const resp = await this.fetch(url, {
          headers: { Accept: "text/event-stream", ...headers },
          credentials: "omit",
          cache: "no-store",
          signal: this.afbreker?.signal,
        });
        if (resp.status === 401) vers = true;
        if (!resp.ok || !resp.body) throw new Error(`kanaal geweigerd (${resp.status})`);
        wachtMs = WACHT_START_MS;
        this.onopen?.();
        const ontleder = maakSseOntleder((e) => {
          if (this.gesloten) return;
          for (const fn of this.luisteraars.get(e.type) || []) fn({ data: e.data, lastEventId: e.id });
        });
        const lezer = resp.body.getReader();
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await lezer.read();
          if (done) break;
          ontleder.voer(decoder.decode(value, { stream: true }));
        }
        // De server sloot de stroom (herstart, proxy): opnieuw verbinden.
      } catch {
        /* netwerkfout, weigering of afgebroken: hieronder afgehandeld */
      }
      if (this.gesloten) return;
      this.onerror?.();
      await this.wacht(wachtMs);
      wachtMs = Math.min(wachtMs * 2, WACHT_MAX_MS);
    }
  }
}
