// mechanismen.mjs — past de catalogus (catalogus/*.json) toe op de feiten: welk mechanisme
// (validatie, autorisatie, caching, audit, …) is aanwezig, aan welk kenmerk is dat te zien, en op
// welke handlers, serializers of klassen werkt het. Vast: een regel past of past niet.
//
// Wat de catalogus niet kent (een externe basisklasse van een handler of serializer die bij geen
// regel past) wordt gemeld; dat is invoer voor AI-stap F (voorstel voor een nieuwe regel).
import fs from "node:fs";

const BEKEND_NEUTRAAL = /^(rest_framework\.(viewsets|generics|views|serializers)\.|django\.(views|db\.models)\.|django\.contrib\.auth\.)/;

export function herkenMechanismen(feiten, django, catalogusPad = new URL("../catalogus/django.json", import.meta.url)) {
  if (!django) return;
  const { mechanismen } = JSON.parse(fs.readFileSync(catalogusPad, "utf8"));
  const dragers = [...feiten.soort("handler"), ...feiten.soort("serializer"), ...feiten.soort("gegevensklasse"), ...feiten.soort("bouwsteen")];
  const verklaard = new Set();

  for (const m of mechanismen) {
    const kenmerken = [], werktOp = new Map();
    const raak = (soort, tekst, bron, drager) => {
      if (!kenmerken.some((k) => k.soort === soort && k.tekst === tekst)) kenmerken.push({ soort, tekst, bron: bron || null });
      if (drager) (werktOp.get(drager.id) || werktOp.set(drager.id, []).get(drager.id)).push(tekst);
    };
    for (const k of m.kenmerken) {
      const re = new RegExp(k.patroon);
      switch (k.soort) {
        case "basisklasse":
          for (const d of dragers) for (const b of d.externeBasis || []) if (re.test(b)) { raak(k.soort, b, d.bron, d); verklaard.add(b); }
          break;
        case "toegang": case "authenticatie":
          for (const h of feiten.soort("handler")) for (const x of h[k.soort] || []) if (re.test(x)) raak(k.soort, x, h.bron, h);
          break;
        case "filter":
          for (const h of feiten.soort("handler")) if (h.filter && re.test(h.filter)) raak(k.soort, h.filter, h.bron, h);
          break;
        case "handler-attribuut":
          for (const h of feiten.soort("handler")) for (const a of h.overig || []) if (re.test(a.naam)) raak(k.soort, a.naam, h.bron, h);
          break;
        case "klassedecorator":
          for (const h of feiten.soort("handler")) for (const d of h.decorators || []) if (re.test(d)) raak(k.soort, d, h.bron, h);
          break;
        case "decorator":
          for (const d of dragers) for (const x of d.methoden || []) for (const dec of x.decorators || []) if (re.test(dec)) raak(k.soort, `${dec} op ${d.naam}.${x.naam}`, { bestand: d.bron.bestand, regel: x.regel }, d);
          break;
        case "aanroep":
          for (const d of dragers) for (const x of d.methoden || []) { const a = (x.aanroepen || []).find(([n]) => re.test(n)); if (a) raak(k.soort, `${a[0]} in ${d.naam}.${x.naam}`, { bestand: d.bron.bestand, regel: a[1] }, d); }
          break;
        case "gooit":
          for (const d of dragers) for (const x of d.methoden || []) for (const g of x.gooit || []) if (re.test(g)) raak(k.soort, `${g} in ${d.naam}.${x.naam}`, { bestand: d.bron.bestand, regel: x.regel }, d);
          break;
        case "validatiemethode":
          for (const s of feiten.soort("serializer")) for (const v of s.validatie || []) if (re.test(v)) raak(k.soort, `${s.naam}.${v}`, s.bron, s);
          break;
        case "bouwsteen":
          for (const b of feiten.soort("bouwsteen")) if (re.test(b.aard)) raak(k.soort, `${b.aard} ${b.naam}`, b.bron, b);
          break;
        case "instelling":
          for (const [naam, i] of django.instellingen) if (re.test(naam)) raak(k.soort, naam, { bestand: i.bestand, regel: i.regel });
          for (const [naam, i] of django.instellingen) if (i.waarde?.dict) for (const [sleutel] of i.waarde.dict) if (typeof sleutel === "string" && re.test(sleutel)) raak(k.soort, `${naam}["${sleutel}"]`, { bestand: i.bestand, regel: i.regel });
          break;
        case "middleware":
          for (const x of django.lijstVan("MIDDLEWARE")) if (re.test(x)) raak(k.soort, x, { bestand: django.basisInstellingen, regel: django.instellingen.get("MIDDLEWARE")?.regel });
          break;
        case "app":
          for (const x of django.externeApps) if (re.test(x)) raak(k.soort, x, { bestand: django.basisInstellingen, regel: django.instellingen.get("INSTALLED_APPS")?.regel });
          break;
        case "pakket":
          for (const a of feiten.soort("afhankelijkheid")) if (a.direct && a.bereik === "runtime" && re.test(a.naam)) raak(k.soort, a.naam, a.bron);
          break;
        case "module":
          for (const mod of feiten.soort("module")) if (!mod.test && !mod.migratie && re.test(mod.sleutel)) raak(k.soort, mod.sleutel, mod.bron);
          break;
        default:
          feiten.meld("mechanismen", `Onbekende soort kenmerk in de catalogus: ${k.soort} (${m.id}).`);
      }
    }
    if (!kenmerken.length) continue;
    const id = feiten.knoop("mechanisme", m.id, { naam: m.naam, groep: m.groep, omschrijving: m.omschrijving, kenmerken }, kenmerken[0].bron);
    for (const [doel, waardoor] of werktOp) feiten.verband("werktOp", id, doel, { waardoor: [...new Set(waardoor)] });
  }

  // Externe basisklassen van handlers en serializers die geen regel verklaart.
  const onbekend = new Map();
  for (const d of [...feiten.soort("handler"), ...feiten.soort("serializer")]) {
    for (const b of d.externeBasis || []) if (!verklaard.has(b) && !BEKEND_NEUTRAAL.test(b)) (onbekend.get(b) || onbekend.set(b, []).get(b)).push(d.naam);
  }
  for (const [b, wie] of onbekend) feiten.knoop("onbekendeBouwsteen", b, { gebruiktDoor: wie });
  if (onbekend.size) feiten.meld("mechanismen", `Externe basisklassen die de catalogus niet kent: ${[...onbekend.keys()].join(", ")}.`);
}
