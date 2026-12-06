// django.mjs — herkenner voor Django en Django REST framework. Werkt op de syntaxsamenvatting van
// lezers/python.mjs en voegt feiten toe: apps, gegevensklassen (ORM-modellen), serializers,
// handlers (viewsets en views), routes, en welke handler welke API-operatie afhandelt.
//
// Wat een klasse IS, volgt uit haar voorouders: de keten van basisklassen wordt gevolgd door de
// eigen code heen tot de eerste klasse van buiten (bv. rest_framework.viewsets.ModelViewSet). Wat
// die externe klasse doet staat niet in de repo; daarvoor is de catalogus (herkenners/mechanismen.mjs).

const laatste = (vol) => String(vol).split(".").pop();
const VELDTYPE = { CharField: "string", TextField: "tekst", SlugField: "string", EmailField: "e-mail", URLField: "url", UUIDField: "uuid", BooleanField: "boolean", IntegerField: "integer", BigIntegerField: "integer", SmallIntegerField: "integer", PositiveIntegerField: "integer", PositiveSmallIntegerField: "integer", AutoField: "integer", BigAutoField: "integer", DecimalField: "decimaal", FloatField: "decimaal", DateField: "datum", DateTimeField: "tijdstip", TimeField: "tijd", DurationField: "duur", JSONField: "json", FileField: "bestand", ImageField: "afbeelding", BinaryField: "binair", DateRangeField: "periode (datum)", DateTimeRangeField: "periode (tijdstip)", ArrayField: "lijst", GenericIPAddressField: "ip-adres" };
const RELATIE = { ForeignKey: "fk", OneToOneField: "o2o", ManyToManyField: "m2m" };
const ACTIES = { list: ["GET", false], create: ["POST", false], retrieve: ["GET", true], update: ["PUT", true], partial_update: ["PATCH", true], destroy: ["DELETE", true] };

export function herkenDjango(repo, feiten, py) {
  if (!py) return null;
  const isDjango = feiten.knopen.has("afhankelijkheid:pypi/django") || repo.bestanden.some((p) => /(^|\/)manage\.py$/.test(p));
  if (!isDjango) return null;
  const { syntax, moduleVan, bestandVan, losOp, zoek, isTest } = py;
  const bron = (bestand, regel) => ({ bestand, regel });

  // ── instellingen: alle toekenningen in settings-modules, in volgorde ──────
  const settingsBestanden = Object.keys(syntax).filter((b) => /(^|\/)(conf|settings)\/[^/]+\.py$|(^|\/)settings\.py$/.test(b) && !isTest(b));
  const basis = settingsBestanden.find((b) => /(base|settings)\.py$/.test(b)) || settingsBestanden[0];
  const instellingen = new Map();
  for (const t of basis ? syntax[basis].toekenningen : []) {
    const oud = instellingen.get(t.naam);
    // Aanvullen kan op twee manieren: `X += [...]` en `X = X + [...]`. De beginwaarde komt vaak uit
    // een bibliotheek (open-api-framework); die staat niet in de repo, dus alleen het eigen deel telt.
    const plus = t.waarde?.plus && t.waarde.plus[0]?.ref === t.naam && Array.isArray(t.waarde.plus[1]) ? t.waarde.plus[1] : null;
    const nieuw = plus || t.waarde;
    instellingen.set(t.naam, { waarde: (t.aanvulling || plus) && Array.isArray(nieuw) ? [...(Array.isArray(oud?.waarde) ? oud.waarde : []), ...nieuw] : nieuw, regel: t.regel, bestand: basis });
  }
  const instelling = (n) => instellingen.get(n)?.waarde;
  const lijstVan = (n) => (Array.isArray(instelling(n)) ? instelling(n).filter((x) => typeof x === "string") : []);

  // ── apps ──────────────────────────────────────────────────────────────────
  const eigenApps = lijstVan("INSTALLED_APPS").filter((a) => py.isEigen(a)).map((a) => a.replace(/\.apps\.\w+$/, ""));
  for (const b of Object.keys(syntax).filter((x) => /\/apps\.py$/.test(x) && !isTest(x))) {
    const m = moduleVan(b).replace(/\.apps$/, "");
    if (!eigenApps.includes(m)) eigenApps.push(m);
  }
  eigenApps.sort((a, b) => b.length - a.length); // langste eerst: een module hoort bij de diepste app
  const appVan = (module) => eigenApps.find((a) => module === a || module.startsWith(`${a}.`)) || null;
  // Een klasse buiten de geregistreerde apps: het pakket tot aan het bekende onderdeel (models, api, …).
  const pakketVan = (module) => appVan(module) || module.split(".").slice(0, Math.max(1, module.split(".").findIndex((d) => /^(models|api|admin|views|serializers|viewsets|management)$/.test(d)))).join(".") || module;
  for (const a of eigenApps) {
    const mods = feiten.soort("module").filter((m) => appVan(m.sleutel) === a && !m.test && !m.migratie);
    feiten.knoop("app", a, { naam: laatste(a), modules: mods.length, regels: mods.reduce((n, m) => n + m.regels, 0), geinstalleerd: lijstVan("INSTALLED_APPS").some((x) => x.startsWith(a)) }, bron(bestandVan(a) || basis));
  }
  const externeApps = lijstVan("INSTALLED_APPS").filter((a) => !py.isEigen(a));

  // ── klassen met hun voorouders ────────────────────────────────────────────
  const klassen = [];
  for (const [bestand, s] of Object.entries(syntax)) {
    const mod = moduleVan(bestand);
    if (!py.isEigen(mod) || isTest(bestand) || /\/migrations\//.test(bestand)) continue;
    for (const k of s.klassen) klassen.push({ ...k, bestand, module: mod, vol: `${mod}.${k.naam}` });
  }
  const perVol = new Map(klassen.map((k) => [k.vol, k]));
  const vind = (bestand, ref) => {
    const r = losOp(bestand, ref);
    if (!r?.eigen) return { extern: r?.vol || ref };
    const z = zoek(r.module, r.naam);
    return z ? { klasse: perVol.get(`${z.module}.${z.naam}`) } : { extern: r.vol };
  };
  /** Alle voorouders: eigen klassen (in volgorde van afleiding) en de externe waar de keten eindigt. */
  const voorouders = (k, gezien = new Set()) => {
    const eigen = [], extern = [];
    for (const b of k.basis) {
      const v = vind(k.bestand, b);
      if (v.klasse && !gezien.has(v.klasse.vol)) {
        gezien.add(v.klasse.vol);
        const dieper = voorouders(v.klasse, gezien);
        eigen.push(v.klasse, ...dieper.eigen);
        extern.push(...dieper.extern);
      } else if (v.extern) extern.push(v.extern);
    }
    return { eigen, extern: [...new Set(extern)] };
  };
  const attr = (k, naam) => {
    for (const x of [k, ...voorouders(k).eigen]) { const a = x.attributen.find((y) => y.naam === naam); if (a) return { ...a, bestand: x.bestand }; }
    return null;
  };
  const soortVan = (k) => {
    const { extern } = voorouders(k);
    const is = (re) => extern.some((e) => re.test(e));
    if (is(/Choices$|(^|\.)Enum$/)) return "keuzelijst";
    if (is(/Manager$|QuerySet$/)) return "manager";
    if (is(/\.adapters\.\w+$/)) return "adapter";
    if (is(/^django\.db\.models\.Model$|\.models\.\w+$/) && !is(/^rest_framework|serializers/)) return "model";
    if (is(/serializers\.\w+$|Serializer$/)) return "serializer";
    if (is(/^rest_framework\.(viewsets|generics|views)\.|ViewSet$|View$/)) return "handler";
    if (is(/FilterSet$/)) return "filter";
    if (is(/admin\.\w*Admin\w*$|Admin$/)) return "admin";
    if (is(/BaseCommand$/)) return "opdracht";
    if (is(/AppConfig$/)) return "appconfig";
    if (is(/Middleware\w*$/) || lijstVan("MIDDLEWARE").includes(k.vol)) return "middleware";
    if (is(/permissions\.\w+$|Permission$/)) return "permissie";
    if (is(/authentication\.\w+$|Authentication$/)) return "authenticatie";
    return null;
  };
  for (const k of klassen) k.soort = soortVan(k);
  const refs = (waarde) => (Array.isArray(waarde) ? waarde : waarde ? [waarde] : []).map((w) => w?.ref || w?.call).filter(Boolean);

  // ── gegevensklassen (ORM-modellen) ────────────────────────────────────────
  const modelId = (k) => `gegevensklasse:${laatste(pakketVan(k.module))}.${k.naam}`;
  const modellen = klassen.filter((k) => k.soort === "model");
  for (const k of modellen) {
    const meta = k.binnen.find((b) => b.naam === "Meta");
    const metaWaarde = (n) => meta?.attributen.find((a) => a.naam === n)?.waarde;
    const velden = [];
    for (const a of k.attributen) {
      const w = a.waarde;
      if (!w?.call) continue;
      const type = laatste(losOp(k.bestand, w.call)?.vol || w.call);
      if (!/Field$|^ForeignKey$/.test(type)) continue;
      const kw = w.kwargs || {};
      const rel = RELATIE[type];
      let doel = null;
      if (rel) {
        const d = w.args[0] ?? kw.to;
        if (d === "self") doel = modelId(k);
        else if (typeof d === "string") doel = `gegevensklasse:${d.includes(".") ? d : `${laatste(pakketVan(k.module))}.${d}`}`;
        else if (d?.ref) { const v = vind(k.bestand, d.ref); doel = v.klasse ? modelId(v.klasse) : `extern:${v.extern}`; }
      }
      velden.push({
        naam: a.naam, veldklasse: type, type: rel ? null : VELDTYPE[type] || type, regel: a.regel,
        verplicht: !(kw.null === true || kw.blank === true || "default" in kw), leeg: kw.null === true, uniek: kw.unique === true || type === "OneToOneField", index: kw.db_index === true,
        max: kw.max_length ?? null, keuzes: kw.choices ? (kw.choices.ref || kw.choices.src || "keuzelijst") : null, uitleg: typeof kw.help_text === "string" ? kw.help_text : "",
        relatie: rel ? { soort: rel, doel, terug: kw.related_name || "", bijVerwijderen: laatste(kw.on_delete?.ref || ""), via: kw.through?.ref || (typeof kw.through === "string" ? kw.through : "") } : null,
      });
    }
    const v = voorouders(k);
    feiten.knoop("gegevensklasse", modelId(k).replace(/^gegevensklasse:/, ""), {
      naam: k.naam, app: pakketVan(k.module), module: k.module, abstract: metaWaarde("abstract") === true, velden,
      meta: { naam: metaWaarde("verbose_name") || "", meervoud: metaWaarde("verbose_name_plural") || "", tabel: metaWaarde("db_table") || "", volgorde: metaWaarde("ordering") || null, indexen: metaWaarde("indexes") || [], constraints: metaWaarde("constraints") || [], uniekSamen: metaWaarde("unique_together") || null },
      erftVan: v.eigen.filter((e) => e.soort === "model").map(modelId), externeBasis: v.extern, methoden: k.methoden.map((m) => m.naam), doc: k.doc,
    }, bron(k.bestand, k.regel));
  }
  for (const k of modellen) {
    const id = modelId(k);
    for (const e of feiten.knopen.get(id).erftVan) feiten.verband("erftVan", id, e, {}, bron(k.bestand, k.regel));
    for (const veld of feiten.knopen.get(id).velden.filter((x) => x.relatie?.doel)) feiten.verband("verwijstNaar", id, veld.relatie.doel, { naam: veld.naam, soort: veld.relatie.soort }, bron(k.bestand, veld.regel));
  }

  // ── serializers ───────────────────────────────────────────────────────────
  const serId = (k) => `serializer:${k.vol}`;
  for (const k of klassen.filter((x) => x.soort === "serializer")) {
    const meta = k.binnen.find((b) => b.naam === "Meta") || voorouders(k).eigen.map((e) => e.binnen.find((b) => b.naam === "Meta")).find(Boolean);
    const m = meta?.attributen.find((a) => a.naam === "model")?.waarde;
    const model = m?.ref ? vind(k.bestand, m.ref).klasse : null;
    const velden = meta?.attributen.find((a) => a.naam === "fields")?.waarde;
    const id = feiten.knoop("serializer", k.vol, {
      naam: k.naam, app: appVan(k.module), module: k.module, model: model ? modelId(model) : null,
      velden: Array.isArray(velden) ? velden.filter((x) => typeof x === "string") : velden === "__all__" ? ["(alle)"] : [],
      eigenVelden: k.attributen.filter((a) => a.waarde?.call).map((a) => ({ naam: a.naam, type: laatste(a.waarde.call), alleenLezen: a.waarde.kwargs?.read_only === true })),
      validatie: k.methoden.filter((x) => /^validate(_|$)/.test(x.naam)).map((x) => x.naam),
      methoden: k.methoden.map((x) => ({ naam: x.naam, regel: x.regel, decorators: x.decorators, aanroepen: x.aanroepen, gooit: x.gooit })), externeBasis: voorouders(k).extern,
    }, bron(k.bestand, k.regel));
    if (model) feiten.verband("serialiseert", id, modelId(model), {}, bron(k.bestand, k.regel));
  }

  // ── handlers (viewsets en views) ──────────────────────────────────────────
  const handlers = klassen.filter((x) => x.soort === "handler");
  for (const k of handlers) {
    const v = voorouders(k);
    const eigenschap = (n) => { const a = attr(k, n); return a ? refs(a.waarde).map((r) => losOp(a.bestand, r)?.vol || r) : []; };
    const qs = attr(k, "queryset")?.waarde;
    const qsRef = qs?.call ? qs.call.split(".")[0] : qs?.src ? /^(\w+)\./.exec(qs.src)?.[1] : null;
    const model = qsRef ? vind(k.bestand, qsRef).klasse : null;
    const ser = attr(k, "serializer_class")?.waarde?.ref;
    const serKlasse = ser ? vind(k.bestand, ser).klasse : null;
    const id = feiten.knoop("handler", k.vol, {
      naam: k.naam, app: appVan(k.module), module: k.module, viewset: v.extern.some((e) => /ViewSet/.test(e)) || /ViewSet$/.test(k.naam),
      externeBasis: v.extern, eigenBasis: v.eigen.map((e) => e.vol),
      model: model?.soort === "model" ? modelId(model) : null, serializer: serKlasse ? serId(serKlasse) : null,
      filter: eigenschap("filterset_class")[0] || null, toegang: eigenschap("permission_classes"), authenticatie: eigenschap("authentication_classes"),
      zoekveld: typeof attr(k, "lookup_field")?.waarde === "string" ? attr(k, "lookup_field").waarde : "pk",
      overig: k.attributen.filter((a) => !["queryset", "serializer_class", "filterset_class", "permission_classes", "authentication_classes", "lookup_field"].includes(a.naam)).map((a) => ({ naam: a.naam, waarde: a.waarde?.ref ? losOp(k.bestand, a.waarde.ref)?.vol || a.waarde.ref : a.waarde })),
      methoden: k.methoden.map((x) => ({ naam: x.naam, regel: x.regel, eind: x.eind, decorators: x.decorators.map((d) => losOp(k.bestand, d.split("(")[0])?.vol || d), aanroepen: x.aanroepen.map(([n, r]) => [losOp(k.bestand, n)?.vol || n, r]), gooit: x.gooit, actie: x.decorators.some((d) => /^action\(/.test(d)) })),
      decorators: k.decorators.map((d) => d.split("(")[0]),
    }, bron(k.bestand, k.regel));
    if (model?.soort === "model") feiten.verband("werktOp", id, modelId(model), {}, bron(k.bestand, k.regel));
    if (serKlasse) feiten.verband("gebruiktSerializer", id, serId(serKlasse), {}, bron(k.bestand, k.regel));
  }

  // ── routes: de URL-boom vanaf ROOT_URLCONF ────────────────────────────────
  const tekst = (w) => (typeof w === "string" ? w : w?.fstring != null ? w.fstring.replace(/\{settings\.(\w+)\}/g, (_, n) => (typeof instelling(n) === "string" ? instelling(n) : `{${n}}`)) : null);
  const routes = [];
  /** Een lijst patronen verwerken; `registraties` zijn de routers van het bestand waarin ze staan. */
  const verwerk = (patronen, bestand, voor, registraties, module, diepte) => {
    for (const p of patronen) {
      if (!p?.call || !/^(path|re_path|url)$/.test(laatste(p.call))) continue;
      const stuk = tekst(p.args[0]);
      if (stuk == null) continue;
      const doel = p.args[1];
      const pad = `${voor}${stuk}`.replace(/\/{2,}/g, "/");
      if (doel?.call && laatste(doel.call) === "include") {
        let inc = doel.args[0];
        if (Array.isArray(inc) && inc.length && !inc[0]?.call) inc = inc[0]; // include((module, namespace))
        if (typeof inc === "string") { if (py.isEigen(inc)) loop(inc, pad, diepte + 1); else routes.push({ pad, extern: inc, bestand, regel: p.regel }); }
        else if (Array.isArray(inc)) verwerk(inc, bestand, pad, registraties, module, diepte + 1); // include([path(...), …])
        else if (inc?.ref && /\.urls$/.test(inc.ref)) {
          for (const r of registraties.get(inc.ref.replace(/\.urls$/, "")) || []) routes.push({ pad: `${pad}${r.pad}`.replace(/\/{2,}/g, "/"), handler: r.handler, ref: r.ref, router: true, bestand, regel: r.regel, urlconf: module });
        } else if (inc?.ref) routes.push({ pad, extern: losOp(bestand, inc.ref)?.vol || inc.ref, bestand, regel: p.regel });
      } else if (doel?.call && /\.as_view$/.test(doel.call)) {
        const v = vind(bestand, doel.call.replace(/\.as_view$/, ""));
        routes.push({ pad, handler: v.klasse || null, extern: v.klasse ? null : v.extern, naam: p.kwargs?.name || "", bestand, regel: p.regel, urlconf: module });
      } else if (doel?.ref) routes.push({ pad, extern: losOp(bestand, doel.ref)?.vol || doel.ref, naam: p.kwargs?.name || "", bestand, regel: p.regel, urlconf: module });
    }
  };
  const loop = (module, voor, diepte = 0) => {
    const bestand = bestandVan(module);
    if (!bestand || diepte > 8) return;
    const s = syntax[bestand];
    // routers: `router = X.DefaultRouter()` + `router.register("prefix", ViewSet)`. Geneste routes staan
    // als derde argument: `[routers.Nested("versions", ViewSet)]` (vng_api_common).
    const registraties = new Map();
    const registreer = (router, voorvoegsel, c) => {
      const pad = tekst(c.args[0]);
      if (pad == null) return;
      const h = c.args[1]?.ref ? vind(bestand, c.args[1].ref).klasse : null;
      const vol = `${voorvoegsel}${pad.replace(/^\^|\$$/g, "")}`;
      (registraties.get(router) || registraties.set(router, []).get(router)).push({ pad: vol, handler: h, ref: c.args[1]?.ref, regel: c.regel });
      for (const genest of Array.isArray(c.args[2]) ? c.args[2] : []) if (genest?.call && /Nested$/.test(genest.call)) registreer(router, `${vol}/{id}/`, genest);
    };
    for (const c of s.aanroepen.filter((x) => /\.register$/.test(x.call || ""))) registreer(c.call.replace(/\.register$/, ""), "", c);
    verwerk(s.toekenningen.filter((t) => t.naam === "urlpatterns").flatMap((t) => (Array.isArray(t.waarde) ? t.waarde : [])), bestand, voor, registraties, module, diepte);
  };
  const wortelUrls = typeof instelling("ROOT_URLCONF") === "string" ? instelling("ROOT_URLCONF") : py.wortelPakketten.map((p) => `${p}.urls`).find((m) => bestandVan(m));
  if (wortelUrls) loop(wortelUrls, "/");
  else feiten.meld("django", "Geen ROOT_URLCONF en geen urls.py in het hoofdpakket gevonden; de routes zijn niet gelezen.");
  for (const r of routes) {
    const id = feiten.knoop("route", r.pad + (r.handler ? "" : `#${r.extern || r.naam || ""}`), { pad: r.pad, handler: r.handler ? `handler:${r.handler.vol}` : null, extern: r.handler ? null : r.extern || null, router: Boolean(r.router), urlconf: r.urlconf || "" }, bron(r.bestand, r.regel));
    if (r.handler && feiten.knopen.has(`handler:${r.handler.vol}`)) feiten.verband("bedient", id, `handler:${r.handler.vol}`, {}, bron(r.bestand, r.regel));
  }

  // ── API-operaties aan handlers koppelen ───────────────────────────────────
  // Een OAS-pad is relatief aan de server-URL; de router-route is absoluut. Per API zoeken we het
  // voorvoegsel waaronder de meeste paden op een route passen.
  const metRouter = routes.filter((r) => r.router && r.handler);
  for (const api of feiten.soort("api")) {
    const ops = feiten.soort("operatie").filter((o) => o.api === api.sleutel);
    const voorvoegsels = [...new Set(metRouter.map((r) => r.pad.slice(0, r.pad.length - r.pad.split("/").filter(Boolean).pop().length - (r.pad.endsWith("/") ? 1 : 0))))];
    const eerste = (pad) => pad.split("/").filter(Boolean)[0];
    const score = (v) => ops.filter((o) => metRouter.some((r) => r.pad.startsWith(v) && eerste(r.pad.slice(v.length)) === eerste(o.pad))).length;
    const beste = voorvoegsels.map((v) => [v, score(v)]).sort((a, b) => b[1] - a[1])[0];
    if (!beste || !beste[1]) { feiten.meld("django", `Geen routes gevonden die bij de paden van ${api.naam} passen.`); continue; }
    feiten.knoop("api", api.sleutel, { basispad: beste[0] });
    for (const o of ops) {
      // De langste route die op het pad past (een geneste route gaat voor haar ouder).
      const vorm = (pad) => pad.split("/").filter(Boolean).map((d) => (/^[{<]/.test(d) ? "{}" : d)).join("/");
      const kandidaten = metRouter.filter((x) => x.pad.startsWith(beste[0]) && `${vorm(o.pad)}/`.startsWith(`${vorm(x.pad.slice(beste[0].length))}/`));
      const r = kandidaten.sort((a, b) => b.pad.length - a.pad.length)[0];
      if (!r) continue;
      const delen = o.pad.split("/").filter(Boolean).slice(vorm(r.pad.slice(beste[0].length)).split("/").length - 1);
      const metId = delen.length > 1 && /^\{.*\}$/.test(delen[1]);
      const extra = delen.slice(metId ? 2 : 1).filter((d) => !/^\{/.test(d))[0];
      const h = feiten.knopen.get(`handler:${r.handler.vol}`);
      const actie = extra ? h?.methoden.find((m) => m.actie && (m.naam === extra || m.naam.replace(/_/g, "-") === extra))?.naam || extra : Object.entries(ACTIES).find(([, [m, id]]) => m === o.methode && id === metId)?.[0] || "";
      feiten.verband("afgehandeldDoor", o.id, `handler:${r.handler.vol}`, { actie }, bron(r.bestand, r.regel));
    }
  }
  const zonder = feiten.soort("operatie").filter((o) => !feiten.vanuit(o.id, "afgehandeldDoor").length);
  if (zonder.length) feiten.meld("django", `${zonder.length} API-operatie(s) zonder handler in de code: ${zonder.slice(0, 5).map((o) => `${o.methode} ${o.pad}`).join(", ")}${zonder.length > 5 ? ", …" : ""}`);

  // ── overige klassen die de herkenner benoemt ──────────────────────────────
  for (const k of klassen.filter((x) => x.soort && !["model", "serializer", "handler"].includes(x.soort))) {
    feiten.knoop("bouwsteen", k.vol, { naam: k.naam, aard: k.soort, app: appVan(k.module), module: k.module, externeBasis: voorouders(k).extern, attributen: k.attributen.map((a) => a.naam), waarden: k.soort === "keuzelijst" ? k.attributen.map((a) => ({ naam: a.naam, waarde: Array.isArray(a.waarde) ? a.waarde[0] : a.waarde })) : undefined, methoden: k.methoden.map((x) => ({ naam: x.naam, regel: x.regel, aanroepen: x.aanroepen, gooit: x.gooit })) }, bron(k.bestand, k.regel));
  }
  // functies met een decorator die iets registreert (taken, signalen)
  for (const [bestand, s] of Object.entries(syntax)) {
    if (!py.isEigen(moduleVan(bestand)) || isTest(bestand)) continue;
    for (const f of s.functies) {
      const d = f.decorators.map((x) => losOp(bestand, x.split("(")[0])?.vol || x);
      const aard = d.some((x) => /shared_task$|\.task$/.test(x)) ? "taak" : d.some((x) => /receiver$/.test(x)) ? "signaal" : null;
      if (aard) feiten.knoop("bouwsteen", `${moduleVan(bestand)}.${f.naam}`, { naam: f.naam, aard, app: appVan(moduleVan(bestand)), module: moduleVan(bestand), decorators: d }, bron(bestand, f.regel));
    }
  }
  return { instellingen, instelling, lijstVan, eigenApps, externeApps, appVan, klassen, voorouders, basisInstellingen: basis };
}
