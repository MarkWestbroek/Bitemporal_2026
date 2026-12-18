// Orthogonal Square (Mark 06-12): de gevallen uit Marks EA-reeks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { haakseRoute, padNaarPunten, vereenvoudig, trekRecht, zijnHaaks, teBewarenKnikken, verplaatsHoek, klapHoekOm, voegBultToe } from "./haakseLijn.js";

const BOVEN = { x: 100, y: 0, width: 100, height: 60 }; // bron
const ONDER = { x: 300, y: 300, width: 100, height: 60 }; // doel, rechtsonder

const allesHaaks = (r) => zijnHaaks([{ x: r.sourceX, y: r.sourceY }, ...r.knikken, { x: r.targetX, y: r.targetY }], 0.01);

test("haaks uiteinde volgt de knik en schuift mee met het element", () => {
  // Z: van onder BOVEN, op y 150 naar rechts, dan omlaag naar ONDER.
  const knikken = [{ x: 150, y: 150 }, { x: 350, y: 150 }];
  const r = haakseRoute({ bronRect: BOVEN, doelRect: ONDER, knikken });
  assert.deepEqual([r.sourceX, r.sourceY, r.sourcePosition], [150, 60, "bottom"]);
  assert.deepEqual([r.targetX, r.targetY, r.targetPosition], [350, 300, "top"]);
  assert.equal(r.knikken.length, 2);
  // Het doel schuift 30 naar rechts: het laatste stuk blijft verticaal, er komt een hoek bij.
  const r2 = haakseRoute({ bronRect: BOVEN, doelRect: { ...ONDER, x: 330 }, knikken });
  assert.ok(allesHaaks(r2));
  assert.equal(r2.targetX, 350, "knik x 350 ligt nog binnen het doel: het uiteinde schuift langs de rand");
  // Ver naar rechts: de knik (350,150) ligt nu verder links van het doel dan erboven → de lijn
  // komt links binnen, met een hoek erbij.
  const r3 = haakseRoute({ bronRect: BOVEN, doelRect: { ...ONDER, x: 600 }, knikken });
  assert.ok(allesHaaks(r3));
  assert.equal(r3.targetPosition, "left");
  assert.equal(r3.targetX, 600);
});

test("in het verlengde gesleept: de hoeken klappen in tot één recht stuk", () => {
  // Doel recht onder de bron; knikken die bijna (3 px) recht liggen.
  const doel = { x: 100, y: 300, width: 100, height: 60 };
  const r = haakseRoute({ bronRect: BOVEN, doelRect: doel, knikken: [{ x: 150, y: 150 }, { x: 153, y: 150 }] });
  assert.deepEqual(r.knikken, []);
  assert.equal(r.sourceX, r.targetX);
  // Bewaren: één knik midden op de lijn, zodat hij blijft waar hij is.
  assert.deepEqual(teBewarenKnikken(r), [{ x: 150, y: 180 }]);
});

test("een knik in het element valt weg; alle knikken weg = geen route", () => {
  const r = haakseRoute({ bronRect: BOVEN, doelRect: ONDER, knikken: [{ x: 150, y: 30 }, { x: 150, y: 150 }, { x: 350, y: 150 }] });
  assert.equal(r.sourceY, 60);
  assert.equal(r.knikken.length, 2);
  assert.equal(haakseRoute({ bronRect: BOVEN, doelRect: ONDER, knikken: [{ x: 150, y: 30 }] }), null);
});

test("knik schuin naast het element: uiteinde uit de verste zijde, met een hoek", () => {
  // Knik rechtsboven de bron, verder boven dan rechts.
  const r = haakseRoute({ bronRect: BOVEN, doelRect: ONDER, knikken: [{ x: 230, y: -100 }, { x: 350, y: -100 }] });
  assert.equal(r.sourcePosition, "top");
  assert.ok(allesHaaks(r));
});

test("oortje (bron = doel): beide uiteinden haaks, geen schuin laatste stuk", () => {
  // Marks plaatje b: boven eruit, rechtsom, en terug aan de rechterkant.
  const klasse = { x: 50, y: 210, width: 400, height: 1700 };
  const r = haakseRoute({ bronRect: klasse, doelRect: klasse, knikken: [{ x: 255, y: 58 }, { x: 585, y: 58 }, { x: 585, y: 268 }] });
  assert.deepEqual([r.sourceX, r.sourceY, r.sourcePosition], [255, 210, "top"]);
  assert.deepEqual([r.targetX, r.targetY, r.targetPosition], [450, 268, "right"]);
  assert.ok(allesHaaks(r));
});

test("vastgezette handle: het punt blijft, er komt een hoek bij", () => {
  const r = haakseRoute({
    bronRect: BOVEN, doelRect: ONDER, knikken: [{ x: 250, y: 150 }],
    bronVast: { x: 200, y: 30, zijde: "right" },
  });
  assert.deepEqual([r.sourceX, r.sourceY], [200, 30]);
  assert.ok(allesHaaks(r));
});

test("hulpjes: vereenvoudig, trekRecht, verplaatsHoek, klapHoekOm, voegBultToe", () => {
  assert.deepEqual(vereenvoudig([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 20 }, { x: 5, y: 20 }]), [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 5, y: 20 }]);
  assert.deepEqual(trekRecht([{ x: 0, y: 0 }, { x: 3, y: 50 }, { x: 3, y: 100 }]), [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 0, y: 100 }]);
  // Hoek (100,50) naar (120,70): de buur op het verticale stuk volgt in x, die op het horizontale in y.
  assert.deepEqual(verplaatsHoek([{ x: 100, y: 0 }, { x: 100, y: 50 }, { x: 200, y: 50 }], 1, { x: 120, y: 70 }), [{ x: 120, y: 0 }, { x: 120, y: 70 }, { x: 200, y: 70 }]);
  assert.deepEqual(klapHoekOm([{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 100, y: 50 }], 1), [{ x: 100, y: 0 }]);
  const bult = voegBultToe([{ x: 0, y: 0 }, { x: 100, y: 0 }], { x: 50, y: 2 });
  assert.equal(bult.length, 4);
  assert.ok(zijnHaaks([{ x: 0, y: 0 }, ...bult, { x: 100, y: 0 }], 0.01));
});

test("na verslepen: knikken bijgewerkt; samen verschoven = knikken schuiven mee", async () => {
  const { herrouteerNaVerplaatsing } = await import("./haakseLijn.js");
  const edge = { source: "B", target: "D", data: { connectorId: "c", knikken: [{ x: 150, y: 150 }, { x: 350, y: 150 }], presentatie: { vorm: "hoekig" } } };
  const rects = { B: BOVEN, D: { ...ONDER } };
  // D ver naar links, onder B: de knik (350,150) ligt nu boven-rechts schuin → hoek erbij of ingeklapt; in elk geval anders.
  rects.D = { ...ONDER, x: 100 };
  const p = herrouteerNaVerplaatsing({ edges: [edge], verplaatst: new Map([["D", { dx: -200, dy: 0 }]]), rectVoor: (id) => rects[id] });
  assert.ok(p.c, "patch voor de lijn");
  assert.ok(zijnHaaks(p.c.knikken));
  // Beide even ver: knikken schuiven mee.
  const s = herrouteerNaVerplaatsing({ edges: [edge], verplaatst: new Map([["B", { dx: 10, dy: 20 }], ["D", { dx: 10, dy: 20 }]]), rectVoor: (id) => rects[id] });
  assert.deepEqual(s.c.knikken, [{ x: 160, y: 170 }, { x: 360, y: 170 }]);
  // Een knik die in het element valt, verdwijnt ook uit wat bewaard wordt.
  const r2 = { B: BOVEN, D: { x: 300, y: 120, width: 100, height: 60 } };
  const q = herrouteerNaVerplaatsing({ edges: [edge], verplaatst: new Map([["D", { dx: 0, dy: -180 }]]), rectVoor: (id) => r2[id] });
  assert.ok(q.c.knikken.every((k) => !(k.x >= 300 && k.x <= 400 && k.y >= 120 && k.y <= 180)));
  // Vastgezette zijde, of geen hoekige lijn: niets.
  assert.deepEqual(herrouteerNaVerplaatsing({ edges: [{ ...edge, data: { ...edge.data, presentatie: { vorm: "recht" } } }], verplaatst: new Map([["D", { dx: 5, dy: 0 }]]), rectVoor: (id) => rects[id] }), {});
});

test("zonderZichtbaarheid: alleen het teken weg, de rest blijft", async () => {
  const { zonderZichtbaarheid } = await import("../model/afgeleid.js");
  const el = { id: "k", compartimenten: [{ compartmentType: "attributen", velden: [{ naam: "a", data: { zichtbaarheid: "Private", typeLabel: "int" } }, { naam: "b", data: {} }] }] };
  const uit = zonderZichtbaarheid(el);
  assert.deepEqual(uit.compartimenten[0].velden[0].data, { typeLabel: "int" });
  assert.equal(el.compartimenten[0].velden[0].data.zichtbaarheid, "Private", "het model zelf blijft");
  const zonder = { id: "x", compartimenten: [] };
  assert.equal(zonderZichtbaarheid(zonder), zonder);
});

test("Orthogonal Rounded: een boogje in elke hoek, begin en eind blijven, straal past zich aan", async () => {
  const { afgerondPad, heeftRondeHoeken, HOEK_STRAAL } = await import("./haakseLijn.js");
  assert.equal(heeftRondeHoeken({ vorm: "hoekig", hoeken: "rond" }), true);
  assert.equal(heeftRondeHoeken({ vorm: "recht", hoeken: "rond" }), false, "alleen bij hoekig");
  assert.equal(heeftRondeHoeken({ vorm: "hoekig" }), false);
  // Eén hoek, ruime stukken: de boog begint en eindigt op de straal van de hoek.
  assert.equal(afgerondPad([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]), `M 0 0 L ${100 - HOEK_STRAAL} 0 Q 100 0 100 ${HOEK_STRAAL} L 100 100`);
  // Twee hoeken 8 px uit elkaar: straal 4, de bogen raken elkaar en overlappen niet.
  assert.equal(afgerondPad([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 8 }, { x: 200, y: 8 }]), "M 0 0 L 96 0 Q 100 0 100 4 L 100 4 Q 100 8 104 8 L 200 8");
  // Een stuk van niets: geen boog (en geen deling door nul).
  assert.equal(afgerondPad([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 40 }]).includes("NaN"), false);
  // Zonder hoeken: een rechte lijn.
  assert.equal(afgerondPad([{ x: 0, y: 0 }, { x: 10, y: 0 }]), "M 0 0 L 10 0");
});

test("padNaarPunten: een afgerond bochtje telt als zijn hoek, niet als een afgesneden hoek (Mark 19-12)", async () => {
  const { getSmoothStepPath } = await import("@xyflow/system");
  // Rack (breed) boven PolyGroep: de lijn zakt, springt 23 px opzij en zakt verder.
  const [pad] = getSmoothStepPath({ sourceX: 1320, sourceY: 262, sourcePosition: "bottom", targetX: 1343, targetY: 437, targetPosition: "top", borderRadius: 10 });
  const pts = padNaarPunten(pad);
  assert.ok(pts && pts.length === 4, pad);
  assert.ok(zijnHaaks(pts), "alle stukken horizontaal of verticaal: " + JSON.stringify(pts));
  assert.deepEqual([pts[0], pts[3]], [{ x: 1320, y: 262 }, { x: 1343, y: 437 }]);
  assert.equal(pts[1].x, 1320);
  assert.equal(pts[2].x, 1343);
  assert.equal(pts[1].y, pts[2].y);
  // De route die het slepen ervan maakt blijft haaks (voorheen: schuine knikken bewaard).
  const bron = { x: 50, y: 50, width: 1283, height: 212 }, doel = { x: 1001, y: 437, width: 356, height: 138 };
  const route = haakseRoute({ bronRect: bron, doelRect: doel, knikken: pts.slice(1, -1).map((q) => ({ x: q.x - 100, y: q.y })) });
  assert.ok(zijnHaaks([{ x: route.sourceX, y: route.sourceY }, ...route.knikken, { x: route.targetX, y: route.targetY }]));
  assert.equal(padNaarPunten("M 0 0 C 1 1, 2 2, 3 3"), null);
  assert.equal(padNaarPunten("M 0 0 L 10 0"), null);
});
