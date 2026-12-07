// @ts-check
/**
 * xmi11NaarQea — Sparx EA's **XMI 1.1**-export (UML 1.3, "EA Model") → dezelfde rijen als een
 * .qea-repository (`t_package`, `t_object`, `t_attribute`, `t_connector`, `t_diagram`,
 * `t_diagramobjects`, `t_diagramlinks`), zodat de bestaande lezers (`qeaNaarPuurUml`, …) er zonder
 * aanpassing op draaien. Aanleiding: Mark 07-12, rondreis EA ↔ Omnium met een *Orthogonal -
 * Square*-lijn (OrthSquareTestUML.xml); tot nu toe las de Studio EA alleen uit een .qea.
 *
 * Wat EA in XMI 1.1 meegeeft en hoe het hier landt:
 *   - elementen (`UML:Class`, `Interface`, `DataType`, `Enumeration`, `Comment`) met hun
 *     `ea_localid` als Object_ID en de GUID uit `xmi.id` (`EAID_…` → `{…}`);
 *   - attributen met de tagged values `type`, `lowerBound`, `upperBound`, `position`, `ea_guid`;
 *   - associaties (`ea_type`: Association/Aggregation), generalisaties en afhankelijkheden, met de
 *     uiteinden (`ea_end` source/target): rol, multipliciteit, aggregatie, `sourcestyle`/`deststyle`;
 *   - diagrammen: `DiagramElement geometry="Left=…;Top=…;…"` (Top/Bottom positief; in de .qea
 *     negatief) en voor lijnen `geometry="…;Path=x:y$x:y$;"` (in de .qea `x:y;x:y;`) en `style`
 *     (`Mode=3;…;TREE=OS;`).
 * Wat niet meekomt (ClassifierRole/objecten, collaboraties) telt de lezer erna als overgeslagen.
 *
 * Puur op een DOM (browser-DOMParser of `@xmldom/xmldom` in tests).
 */
import { parseXml, lokaal, kinderen } from "../../transformatie/xmlBoom.js";

/** XMI-elementnaam → EA Object_Type. */
const OBJECTTYPE = { Class: "Class", Interface: "Interface", DataType: "DataType", Enumeration: "Enumeration", Comment: "Note" };
/** XMI aggregation → EA …IsAggregate. */
const AGGREGATIE = { none: 0, aggregate: 1, shared: 1, composite: 2 };

/** `EAID_724EBDB7_E200_4a14_…` → `{724EBDB7-E200-4a14-…}`. */
export function guidUitXmiId(id) {
  const m = /^EA(?:ID|PK)_([0-9A-Fa-f]{8})_([0-9A-Fa-f]{4})_([0-9A-Fa-f]{4})_([0-9A-Fa-f]{4})_([0-9A-Fa-f]{12})$/.exec(String(id || ""));
  return m ? `{${m.slice(1).join("-")}}` : null;
}

/** De tagged values direct onder een element (tag → waarde; de eerste wint). */
function tags(el) {
  const uit = {};
  for (const tv of kinderen(el, "ModelElement.taggedValue").flatMap((k) => kinderen(k, "TaggedValue"))) {
    const tag = tv.getAttribute("tag");
    if (tag && !(tag in uit)) uit[tag] = tv.getAttribute("value") ?? "";
  }
  return uit;
}

/** `Left=1;Top=2;` → {Left: "1", Top: "2"}; het `Path` kan `$` bevatten en loopt tot de `;`. */
function geometrie(tekst) {
  const uit = {};
  for (const deel of String(tekst || "").split(";")) {
    const i = deel.indexOf("=");
    if (i > 0) uit[deel.slice(0, i).replace(/^\$/, "")] = deel.slice(i + 1);
  }
  return uit;
}

/** Alle elementen in de boom met deze lokale naam. */
function alle(doc, naam) {
  const uit = [];
  const loop = (el) => {
    for (let k = el.firstChild; k; k = k.nextSibling) {
      if (k.nodeType !== 1) continue;
      if (lokaal(k) === naam) uit.push(k);
      loop(k);
    }
  };
  loop(doc);
  return uit;
}

/**
 * @param {string} tekst - de XMI 1.1 van EA
 * @param {{DOMParser?: any}} [opties]
 * @returns {{bron: Record<string, any[]>, wortelPakket: number|null}}
 */
export function xmi11NaarQea(tekst, { DOMParser } = {}) {
  const doc = parseXml(tekst, { DOMParser, code: "XMI-ONGELDIG" });
  if (lokaal(doc.documentElement) !== "XMI" || doc.documentElement.getAttribute("xmi.version") !== "1.1") {
    throw Object.assign(new Error("Geen XMI 1.1 van Enterprise Architect (verwacht <XMI xmi.version=\"1.1\">)."), { code: "XMI-VERSIE" });
  }
  let volgnr = 1_000_000; // eigen nummers voor wat geen ea_localid heeft
  const nieuw = () => (volgnr += 1);

  // ── Pakketten ──
  const pakketId = new Map(); // EAPK_… → Package_ID
  const t_package = [];
  const t_object = [];
  for (const p of alle(doc, "Package")) {
    const xid = p.getAttribute("xmi.id");
    if (!xid) continue;
    pakketId.set(xid, nieuw());
  }
  for (const p of alle(doc, "Package")) {
    const xid = p.getAttribute("xmi.id");
    if (!xid) continue;
    const t = tags(p);
    t_package.push({
      Package_ID: pakketId.get(xid),
      Parent_ID: pakketId.get(t.parent) ?? 0,
      Name: p.getAttribute("name") || "",
      ea_guid: guidUitXmiId(xid),
      Notes: t.documentation || "",
    });
  }
  const wortel = t_package.find((p) => !p.Parent_ID) || null;

  // ── Elementen en attributen ──
  const objectId = new Map(); // xmi.id → Object_ID
  const t_attribute = [];
  for (const [naam, type] of Object.entries(OBJECTTYPE)) {
    for (const el of alle(doc, naam)) {
      const xid = el.getAttribute("xmi.id");
      const t = tags(el);
      if (!xid || el.getAttribute("isRoot") === "true") continue; // EARootClass
      // EA's primitieve typen (`<UML:DataType name="int" xmi.id="eaxmiid0"/>`, onderaan het bestand)
      // zijn geen modelelementen; in een .qea bestaan ze ook niet. Ingelezen werden ze een los
      // datatype "int" in EA na de rondreis (Mark 07-12).
      if (!guidUitXmiId(xid)) continue;
      const id = Number(t.ea_localid) || nieuw();
      objectId.set(xid, id);
      // EA's eigen type (`ea_stype`) gaat voor: een diagramverwijzing is in XMI ook een UML:Class
      // (ea_stype UMLDiagram), en die slaat de lezer erna over.
      const eaType = t.ea_stype || type;
      const notitie = eaType === "Note" || eaType === "Text";
      t_object.push({
        Object_ID: id,
        Object_Type: eaType,
        Name: notitie ? "" : el.getAttribute("name") || "",
        ea_guid: guidUitXmiId(xid),
        Package_ID: pakketId.get(t.package || el.getAttribute("namespace")) ?? wortel?.Package_ID ?? 0,
        Note: notitie ? el.getAttribute("name") || t.documentation || "" : t.documentation || "",
        Abstract: el.getAttribute("isAbstract") === "true" ? "1" : "0",
        Alias: t.alias || "",
        Stereotype: t.stereotype || "",
        Backcolor: -1,
      });
      let pos = 0;
      for (const a of alle(el, "Attribute")) {
        const at = tags(a);
        const init = alle(a, "Expression")[0]?.getAttribute("body") || "";
        t_attribute.push({
          ID: Number(at.ea_localid) || nieuw(),
          Object_ID: id,
          Pos: Number(at.position ?? pos),
          Name: a.getAttribute("name") || "",
          Type: at.type || "",
          LowerBound: at.lowerBound ?? "",
          UpperBound: at.upperBound ?? "",
          Scope: (a.getAttribute("visibility") || "").replace(/^./, (c) => c.toUpperCase()),
          ea_guid: at.ea_guid || null,
          Notes: at.description || "",
          Derived: at.derived === "1" ? "1" : "0",
          IsOrdered: at.ordered === "1" ? 1 : 0,
          AllowDuplicates: at.duplicates === "1" ? 1 : 0,
          Const: a.getAttribute("changeable") === "frozen" ? 1 : 0,
          Default: init,
        });
        pos += 1;
      }
    }
  }

  // ── Verbindingen ──
  const connectorId = new Map(); // xmi.id → Connector_ID
  const t_connector = [];
  for (const as of alle(doc, "Association")) {
    const xid = as.getAttribute("xmi.id");
    const t = tags(as);
    const eindjes = alle(as, "AssociationEnd");
    const bron = eindjes.find((e) => tags(e).ea_end === "source") || eindjes[0];
    const doel = eindjes.find((e) => tags(e).ea_end === "target") || eindjes[1];
    if (!xid || !bron || !doel) continue;
    const id = Number(t.ea_localid) || nieuw();
    connectorId.set(xid, id);
    const bt = tags(bron), dt = tags(doel);
    t_connector.push({
      Connector_ID: id,
      Connector_Type: t.ea_type || "Association",
      SubType: t.subtype || "",
      Name: as.getAttribute("name") || "",
      Direction: t.direction || "",
      Start_Object_ID: objectId.get(bron.getAttribute("type")) ?? Number(t.ea_sourceID),
      End_Object_ID: objectId.get(doel.getAttribute("type")) ?? Number(t.ea_targetID),
      ea_guid: guidUitXmiId(xid),
      Notes: t.documentation || "",
      Stereotype: t.stereotype || "",
      SourceCard: bron.getAttribute("multiplicity") || "",
      DestCard: doel.getAttribute("multiplicity") || "",
      SourceRole: bron.getAttribute("name") || "",
      DestRole: doel.getAttribute("name") || "",
      SourceIsAggregate: AGGREGATIE[bron.getAttribute("aggregation") || "none"] ?? 0,
      DestIsAggregate: AGGREGATIE[doel.getAttribute("aggregation") || "none"] ?? 0,
      SourceIsOrdered: bron.getAttribute("isOrdered") === "true" ? 1 : 0,
      DestIsOrdered: doel.getAttribute("isOrdered") === "true" ? 1 : 0,
      SourceChangeable: bron.getAttribute("changeable") || "",
      DestChangeable: doel.getAttribute("changeable") || "",
      SourceStyle: bt.sourcestyle || "",
      DestStyle: dt.deststyle || "",
    });
  }
  const eenvoudig = (naam, type, bronAttr, doelAttr) => {
    for (const el of alle(doc, naam)) {
      const xid = el.getAttribute("xmi.id");
      const t = tags(el);
      const b = objectId.get(el.getAttribute(bronAttr)), d = objectId.get(el.getAttribute(doelAttr));
      if (!xid || b == null || d == null) continue;
      const id = Number(t.ea_localid) || nieuw();
      connectorId.set(xid, id);
      t_connector.push({ Connector_ID: id, Connector_Type: t.ea_type || type, Name: el.getAttribute("name") || "", Direction: t.direction || "", Start_Object_ID: b, End_Object_ID: d, ea_guid: guidUitXmiId(xid), Notes: t.documentation || "", Stereotype: t.stereotype || "" });
    }
  };
  eenvoudig("Generalization", "Generalization", "subtype", "supertype");
  eenvoudig("Dependency", "Dependency", "client", "supplier");

  // ── Diagrammen ──
  const t_diagram = [];
  const t_diagramobjects = [];
  const t_diagramlinks = [];
  let instantie = 0;
  for (const dg of alle(doc, "Diagram")) {
    const xid = dg.getAttribute("xmi.id");
    const t = tags(dg);
    const id = Number(t.ea_localid) || nieuw();
    t_diagram.push({
      Diagram_ID: id,
      Package_ID: pakketId.get(dg.getAttribute("owner") || t.package) ?? wortel?.Package_ID ?? 0,
      Name: dg.getAttribute("name") || "",
      Diagram_Type: t.type || "",
      ea_guid: guidUitXmiId(xid),
      PDATA: t.EAStyle || "",
      StyleEx: t.styleex || "",
    });
    for (const de of alle(dg, "DiagramElement")) {
      const subject = de.getAttribute("subject");
      const g = geometrie(de.getAttribute("geometry"));
      if (objectId.has(subject)) {
        t_diagramobjects.push({
          Diagram_ID: id,
          Object_ID: objectId.get(subject),
          RectLeft: Number(g.Left) || 0,
          RectTop: -(Number(g.Top) || 0),
          RectRight: Number(g.Right) || 0,
          RectBottom: -(Number(g.Bottom) || 0),
          Sequence: Number(de.getAttribute("seqno")) || 0,
          Instance_ID: (instantie += 1),
          ObjectStyle: de.getAttribute("style") || "",
        });
      } else if (connectorId.has(subject)) {
        const stijl = de.getAttribute("style") || "";
        t_diagramlinks.push({
          DiagramID: id,
          ConnectorID: connectorId.get(subject),
          Geometry: de.getAttribute("geometry") || "",
          Style: stijl,
          Path: (g.Path || "").split("$").filter(Boolean).map((p) => `${p};`).join(""),
          Hidden: /(^|;)Hidden=1(;|$)/.test(stijl) ? 1 : 0,
          Instance_ID: (instantie += 1),
        });
      }
    }
  }

  return {
    bron: { t_package, t_object, t_attribute, t_operation: [], t_connector, t_diagram, t_diagramobjects, t_diagramlinks, t_xref: [] },
    wortelPakket: wortel?.Package_ID ?? null,
  };
}
