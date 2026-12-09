// xmi11NaarQea.test.js — rondreis EA XMI 1.1 → Omnium (puur-uml) → EA XMI 2.1 met een
// Orthogonal Square-lijn (Mark 07-12, fixtures/OrthSquareTestUML.xml uit EA).
// Run: node --import ./test/register-aliases.mjs --test src/diagramprofielen/ea/xmi11NaarQea.test.js

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import { xmi11NaarQea, guidUitXmiId } from "./xmi11NaarQea.js";
import { qeaNaarPuurUml } from "./qeaNaarPuurUml.js";
import { schrijfXmi } from "./schrijfXmi.js";
import { haakseRoute, zijnHaaks } from "../../diagramcore/canvas/haakseLijn.js";

const tekst = fs.readFileSync(new URL("./fixtures/OrthSquareTestUML.xml", import.meta.url), "latin1");

test("guidUitXmiId", () => {
  assert.equal(guidUitXmiId("EAID_724EBDB7_E200_4a14_BCC6_FA8A51398A4D"), "{724EBDB7-E200-4a14-BCC6-FA8A51398A4D}");
  assert.equal(guidUitXmiId("eaxmiid0"), null);
});

test("XMI 1.1 → qea-rijen → puur-uml: klassen, compositie en het haakse pad", () => {
  const { bron, wortelPakket } = xmi11NaarQea(tekst, { DOMParser });
  assert.equal(bron.t_diagramlinks.length, 1);
  assert.equal(bron.t_diagramlinks[0].Path, "498:-322;410:-322;410:-77;586:-77;586:-372;347:-372;");
  const m = qeaNaarPuurUml(bron, { packageId: wortelPakket });
  assert.deepEqual(m.verslag.overgeslagen, { UMLDiagram: 1 }, "de diagramverwijzing wordt overgeslagen");
  const klassen = Object.values(m.elements).filter((e) => e.elementType === "klasse").map((e) => e.naam).sort();
  assert.deepEqual(klassen, ["Klasse", "Klasse 2", "Klasse 3"]);
  const attrs = Object.values(m.elements).find((e) => e.naam === "Klasse").compartimenten[0].velden.map((v) => `${v.naam}:${v.data.typeLabel}`);
  assert.deepEqual(attrs, ["attr1:int", "attrb2:string"]);
  const d = Object.values(m.diagrams).find((x) => x.naam === "UML - klasse");
  const [cid, lijn] = Object.entries(d.lijnen)[0];
  const c = m.elements[cid];
  assert.deepEqual([c.elementType, c.data.aggregatie], ["associatie", "samengesteld"], "de compositie: een associatie met de ruit als eigenschap");
  assert.equal(m.elements[c.source].naam, "Klasse 3", "bron = het deel, zoals in EA (puur-uml 2.0.0)");
  assert.equal(m.elements[c.target].naam, "Klasse", "doel = het geheel");
  // TREE=OS met knikken → hoekig, dus Orthogonal Square in Omnium.
  assert.equal(lijn.vorm, "hoekig");
  assert.ok(zijnHaaks(lijn.knikken));
  const rect = (id) => { const n = d.nodes.find((x) => x.elementId === id); return { x: n.position.x, y: n.position.y, width: n.size.width, height: n.size.height }; };
  const r = haakseRoute({ bronRect: rect(c.source), doelRect: rect(c.target), knikken: lijn.knikken });
  assert.equal(r.knikken.length, 6, "de zes waypoints van EA");
  assert.equal(r.sourcePosition, "bottom");
  assert.equal(r.targetPosition, "bottom");
});

test("terug naar EA: hetzelfde pad, met de offsets van de uiteinden", () => {
  const { bron, wortelPakket } = xmi11NaarQea(tekst, { DOMParser });
  const m = qeaNaarPuurUml(bron, { packageId: wortelPakket });
  const { xml } = schrijfXmi({ elements: m.elements, diagrams: m.diagrams }, { naam: "OrthSquareTestUML" });
  const regel = xml.split("\n").find((l) => l.includes("EAID_724EBDB7_E200_4a14_BCC6_FA8A51398A4D") && l.includes("Path="));
  // Precies EA's pad en offsets: de export draait de compositie terug naar EA's richting (deel =
  // bron, geheel = doel; naarEaRichting), dus ook dezelfde uiteinden als in EA (Mark 07-12).
  assert.match(regel, /Path=498:-322\$410:-322\$410:-77\$586:-77\$586:-372\$347:-372\$;/);
  assert.match(regel, /SX=2;SY=0;EX=24;EY=0;EDGE=3;/);
  assert.match(xml, /<connector xmi:idref="EAID_724EBDB7_E200_4a14_BCC6_FA8A51398A4D">\n\t\t\t\t<source xmi:idref="EAID_EC803387_C3D1_4112_B222_6B8DD7B622BE">/, "bron = Klasse 3 (deel), zoals in EA");
  assert.match(regel, /style="Mode=3;TREE=OS;/);
  // Attributen niet als {bag}: uniek expliciet, en in EA's eigen blok duplicates="0" (Mark 07-12).
  assert.match(xml, /name="attr1" visibility="private" isDerived="false" isOrdered="false" isUnique="true"/);
  assert.match(xml, /<properties type="int" derived="0" collection="false" duplicates="0" changeability="changeable"\/>/);
  // Geen los datatype "int" uit EA's primitieve typen.
  assert.doesNotMatch(xml, /uml:DataType[^>]*name="int"/);
  // Rondreis mét GUIDs (Mark 07-12): het diagram houdt zijn GUID letterlijk (ook "434f"), en het
  // geïmporteerde pakket "UML" is zelf de wortel — geen omhullend pakket met een nieuwe GUID.
  assert.match(xml, /<diagram xmi:id="EAID_28CCC54E_6C5E_434f_B457_644494B1E338">/);
  assert.match(xml, /<uml:Model [^>]*>\n\t\t<packagedElement xmi:type="uml:Package" xmi:id="EAPK_3A12757E_AE7E_41d8_B86D_C263EBE2EE7B" name="UML"/);
  assert.doesNotMatch(xml, /name="OrthSquareTestUML"/);
  // De klassen op dezelfde EA-plek.
  assert.match(xml, /geometry="Left=451;Top=222;Right=541;Bottom=292;" subject="EAID_EC803387_C3D1_4112_B222_6B8DD7B622BE"/);
});

test("diagraminstellingen van EA: letterlijk heen en terug; HideQuals volgt 'zichtbaarheid tonen'", async () => {
  const { zetStijl } = await import("./schrijfXmi.js");
  const { bron, wortelPakket } = xmi11NaarQea(tekst, { DOMParser });
  const m = qeaNaarPuurUml(bron, { packageId: wortelPakket });
  const d = Object.values(m.diagrams).find((x) => x.naam === "UML - klasse");
  assert.match(d.eaStijl.pdata, /^ShowPrivate=1;ShowProtected=1;ShowPublic=1;/);
  assert.match(d.eaStijl.styleEx, /HideQuals=1;/);
  assert.equal(d.verbergZichtbaarheid, true, "EA toonde geen + - #, dus Omnium ook niet");
  const xml = schrijfXmi({ elements: m.elements, diagrams: m.diagrams }, { naam: "x" }).xml;
  const blok = xml.slice(xml.indexOf('<diagram xmi:id="EAID_28CCC54E'));
  // style1 = EAStyle ongewijzigd, style2 = StyleEx ongewijzigd (HideQuals=1 blijft).
  assert.ok(blok.includes(`<style1 value="${d.eaStijl.pdata}"/>`));
  assert.ok(blok.includes(`<style2 value="${d.eaStijl.styleEx.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}"/>`) || /<style2 value="SaveTag=43EF4F68;[^"]*HideQuals=1;/.test(blok));
  // Zichtbaarheid aan in Omnium → HideQuals=0, de rest van StyleEx blijft.
  const aan = { ...m.diagrams, [d.id]: { ...d, verbergZichtbaarheid: false } };
  const xml2 = schrijfXmi({ elements: m.elements, diagrams: aan }, { naam: "x" }).xml;
  assert.match(xml2.slice(xml2.indexOf('<diagram xmi:id="EAID_28CCC54E')), /<style2 value="SaveTag=43EF4F68;[^"]*HideQuals=0;[^"]*Theme=:119;"/);
  assert.equal(zetStijl("A=1;B=2;", { B: "0", C: "5" }), "A=1;B=0;C=5;");
  assert.equal(zetStijl("", { HideQuals: "0" }), "HideQuals=0;");
});

test("Orthogonal - Rounded (TREE=OR): hoekig met ronde hoeken, heen en terug", () => {
  const { bron, wortelPakket } = xmi11NaarQea(tekst.replaceAll("TREE=OS", "TREE=OR"), { DOMParser });
  const m = qeaNaarPuurUml(bron, { packageId: wortelPakket });
  const lijnen = Object.values(m.diagrams).flatMap((d) => Object.values(d.lijnen || {}));
  const rond = lijnen.filter((l) => l.hoeken === "rond");
  assert.ok(rond.length > 0, "TREE=OR → hoeken rond");
  assert.ok(rond.every((l) => l.vorm === "hoekig"));
  const { xml } = schrijfXmi({ elements: m.elements, diagrams: m.diagrams }, { naam: "OrthSquareTestUML" });
  assert.match(xml, /style="Mode=3;TREE=OR;/);
  assert.doesNotMatch(xml, /TREE=OS/);
});
