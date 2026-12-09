// @ts-check
/**
 * xmlStroom — kleine stromende XML-lezer (SAX-stijl) voor grote bestanden.
 *
 * Een Bizzdesign-modelpakket (.xma/.xmam) is al gauw honderden MB; `DOMParser` wil het hele
 * bestand als één tekst en bouwt er een volledige boom van. Deze lezer krijgt het bestand in
 * stukken (`voer`) en meldt alleen begin, eind en tekst. De ontvanger kan een hele deelboom
 * overslaan door bij `open` de waarde `false` terug te geven: die wordt dan wel doorgelopen,
 * maar niet ontleed (geen attributen, geen tekst).
 *
 * Bewust beperkt tot wat welgevormde, door een programma geschreven XML nodig heeft: elementen,
 * attributen, tekst, CDATA, commentaar en verwerkingsinstructies. Geen DTD's, geen eigen
 * entiteiten; namen blijven zoals ze in het bestand staan (met voorvoegsel, bv. `UML:UML_Class`).
 */

const ENTITEIT = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** `&lt;`, `&#233;`, `&#xE9;` → teken. Onbekende entiteiten blijven staan. */
export function ontsnapXml(tekst) {
  if (tekst.indexOf("&") < 0) return tekst;
  return tekst.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (heel, naam) => {
    if (naam[0] === "#") {
      const code = naam[1] === "x" || naam[1] === "X" ? parseInt(naam.slice(2), 16) : parseInt(naam.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : heel;
    }
    return ENTITEIT[naam] ?? heel;
  });
}

const ATTRIBUUT = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Attributen uit de tekst van een begin-tag (zonder de naam). */
function leesAttributen(tekst) {
  /** @type {Record<string, string>} */
  const uit = {};
  if (!tekst) return uit;
  ATTRIBUUT.lastIndex = 0;
  let m;
  while ((m = ATTRIBUUT.exec(tekst))) uit[m[1]] = ontsnapXml(m[2] ?? m[3] ?? "");
  return uit;
}

/**
 * @typedef {Object} XmlOntvanger
 * @property {(naam: string, attributen: Record<string,string>) => (boolean|void)} [open]
 *   `false` teruggeven slaat het element met alles erin over (ook `sluit` blijft dan uit).
 * @property {(naam: string) => void} [sluit]
 * @property {(tekst: string) => void} [tekst]
 */

/**
 * @param {XmlOntvanger} ontvanger
 * @returns {{voer: (stuk: string) => void, klaar: () => void}}
 */
export function maakXmlStroom(ontvanger) {
  let buffer = "";
  /** Diepte binnen een overgeslagen deelboom (0 = niet aan het overslaan). */
  let overslaan = 0;

  /** Eind van een tag vanaf `van` (de `>` buiten aanhalingstekens), of -1 als hij nog niet compleet is. */
  const tagEinde = (van) => {
    if (buffer.indexOf(">", van) < 0) return -1;
    let aanhaling = null;
    for (let j = van; j < buffer.length; j += 1) {
      const c = buffer.charCodeAt(j);
      if (aanhaling !== null) {
        if (c === aanhaling) aanhaling = null;
      } else if (c === 34 || c === 39) aanhaling = c;
      else if (c === 62) return j;
    }
    return -1;
  };

  const verwerk = (laatste) => {
    let pos = 0;
    for (;;) {
      const lt = buffer.indexOf("<", pos);
      if (lt < 0) {
        // Alleen tekst over; die kan in het volgende stuk doorlopen.
        if (laatste) pos = buffer.length;
        break;
      }
      if (lt > pos && !overslaan && ontvanger.tekst) ontvanger.tekst(ontsnapXml(buffer.slice(pos, lt)));
      // Welk soort constructie?
      if (buffer.startsWith("<!--", lt)) {
        const eind = buffer.indexOf("-->", lt + 4);
        if (eind < 0) { pos = lt; break; }
        pos = eind + 3;
        continue;
      }
      if (buffer.startsWith("<![CDATA[", lt)) {
        const eind = buffer.indexOf("]]>", lt + 9);
        if (eind < 0) { pos = lt; break; }
        if (!overslaan && ontvanger.tekst) ontvanger.tekst(buffer.slice(lt + 9, eind));
        pos = eind + 3;
        continue;
      }
      if (buffer.startsWith("<?", lt)) {
        const eind = buffer.indexOf("?>", lt + 2);
        if (eind < 0) { pos = lt; break; }
        pos = eind + 2;
        continue;
      }
      if (buffer.length - lt < 9 && !laatste && (buffer.startsWith("<!", lt) || buffer.length - lt < 2)) {
        // Te weinig om het soort te zien (bv. "<![CDA" op de stukgrens).
        pos = lt;
        break;
      }
      const eind = tagEinde(lt + 1);
      if (eind < 0) { pos = lt; break; }
      if (buffer.charCodeAt(lt + 1) === 47) {
        // Eind-tag. Binnen een overgeslagen deelboom alleen terugtellen; bij 0 was het de eind-tag
        // van het overgeslagen element zelf, en die wordt niet gemeld.
        if (overslaan) overslaan -= 1;
        else if (ontvanger.sluit) ontvanger.sluit(buffer.slice(lt + 2, eind).trim());
      } else if (buffer.charCodeAt(lt + 1) === 33) {
        // <!DOCTYPE …> en dergelijke: negeren.
      } else {
        const zelfsluitend = buffer.charCodeAt(eind - 1) === 47;
        if (overslaan) {
          if (!zelfsluitend) overslaan += 1;
        } else {
          const inhoud = buffer.slice(lt + 1, zelfsluitend ? eind - 1 : eind);
          const spatie = inhoud.search(/\s/);
          const naam = spatie < 0 ? inhoud : inhoud.slice(0, spatie);
          const wil = ontvanger.open ? ontvanger.open(naam, spatie < 0 ? {} : leesAttributen(inhoud.slice(spatie + 1))) : true;
          if (wil === false) {
            if (!zelfsluitend) overslaan = 1;
          } else if (zelfsluitend && ontvanger.sluit) {
            ontvanger.sluit(naam);
          }
        }
      }
      pos = eind + 1;
    }
    buffer = buffer.slice(pos);
  };
  return {
    voer(stuk) {
      buffer = buffer ? buffer + stuk : stuk;
      verwerk(false);
    },
    klaar() {
      verwerk(true);
      buffer = "";
    },
  };
}
