// structuur.mjs — map "1 Overzicht" en "3 Structuur" in ArchiMate, uit de feiten van de algemene
// lezers (nog zonder codeanalyse): de component met zijn API's, de diensten waarop hij draait en
// de externe pakketten die hij direct gebruikt.
//
// Afbeelding (vast):
//   de repo                         → applicatiecomponent
//   OpenAPI-document                → applicatie-interface (compositie vanuit de component)
//   eigen dienst in de compose      → node, in een grouping per image; de grouping realiseert de component
//   dienst van een ander (db, …)    → systeemsoftware
//   omgevingsvariabele die naar een andere dienst wijst → bediening. Gebruiken alle eigen diensten
//                                     hetzelfde, dan één lijn naar de grouping; anders per dienst.
//                                     De naam zegt waarvoor (database, cache, broker); de variabelen
//                                     staan in de beschrijving.
//   depends_on tussen eigen diensten → trigger (eerst die, dan deze)
//   direct runtime-pakket           → systeemsoftware in een grouping per ecosysteem
import { bronTekst } from "../lib/feiten.mjs";

const TAAL = "archimate05";
const herkomst = (k, extra = "") => [extra, `Bron: ${bronTekst(k.bron)} (vast, uitgelezen).`].filter(Boolean).join("\n\n");
const B = 180, H = 70, TUSSEN = 24, RAND = 28, KOP = 46;

/** Waarvoor een dienst gebruikt wordt, afgeleid uit de naam van de omgevingsvariabele. */
const DOEL = [[/^(DB|DATABASE|POSTGRES|PG|MYSQL)/i, "database"], [/BROKER/i, "broker"], [/RESULT/i, "resultaten"], [/CACHE/i, "cache"], [/SESSION/i, "sessies"], [/OTEL|OTLP/i, "telemetrie"]];
const waarvoor = (variabelen) => [...new Set(variabelen.map((v) => DOEL.find(([re]) => re.test(v))?.[1] || v))].join(", ");

/** Volgorde waarin diensten starten (depends_on), zodat een rij van links naar rechts leest. */
function startVolgorde(diensten, wachtOp) {
  const klaar = [], rest = new Set(diensten.map((d) => d.id));
  while (rest.size) {
    const vrij = [...rest].filter((id) => !wachtOp.some((v) => v.van === id && rest.has(v.naar)));
    for (const id of vrij.length ? vrij : [...rest]) { klaar.push(id); rest.delete(id); }
  }
  return klaar.map((id) => diensten.find((d) => d.id === id));
}

export async function bouwStructuur(project, feiten, { mapOverzicht, mapStructuur }) {
  const repo = feiten.knopen.get("repo:repo");
  const elementen = [], connectoren = [], gegevens = [], posities = [], maten = { o: [], p: [] };
  const el = (sleutel, type, naam, diagram, beschrijving, extra = {}) => {
    elementen.push({ sleutel, type, naam, diagram, ...extra });
    gegevens.push({ naam, type, data: { beschrijving } });
  };
  const s = (id) => id.replace(/[^A-Za-z0-9]/g, "_");
  const rij = (diagram, sleutels, y, midden) => {
    const breed = sleutels.length * B + (sleutels.length - 1) * TUSSEN;
    sleutels.forEach((k, i) => posities.push({ diagram, element: k, x: Math.round(midden - breed / 2 + i * (B + TUSSEN)), y }));
  };

  // ── 1 Overzicht ───────────────────────────────────────────────────────────
  const dO = "dOverzicht";
  const naamO = `${repo.naam} — component, API's en diensten`;
  const apis = feiten.soort("api");
  const diensten = feiten.soort("dienst").filter((d) => d.hoofd);
  const eigen = startVolgorde(diensten.filter((d) => d.eigen), feiten.verbanden.filter((v) => v.soort === "wachtOp"));
  const ander = diensten.filter((d) => !d.eigen);
  const breedte = Math.max(eigen.length, apis.length, ander.length, 1) * (B + TUSSEN) + 2 * RAND;
  const midden = 40 + breedte / 2;

  el("comp", "app-component", repo.naam, dO, [`${repo.url || repo.naam} op commit ${repo.commit || "?"} (${repo.datum || "?"}).`, `Hoofdtaal ${repo.hoofdtaal || "onbekend"}; licentie ${repo.licentie || "onbekend"}.`].join(" "));
  for (const api of apis) {
    const ops = feiten.vanuit(api.id, "biedt").length;
    el(s(api.id), "app-interface", api.naam, dO, herkomst(api, `OpenAPI ${api.oasVersie}, versie ${api.versie || "?"}; ${ops} operaties.${api.beveiliging.length ? ` Beveiliging: ${api.beveiliging.join(", ")}.` : ""}`));
    connectoren.push({ type: "compositie", bron: "comp", doel: s(api.id) });
  }
  rij(dO, apis.map((a) => s(a.id)), 40, midden);
  rij(dO, ["comp"], 190, midden);

  const dienstTekst = (d) => herkomst(d, [
    `Dienst "${d.naam}" in ${d.compose}; rol: ${d.rol}.`, d.image ? `Image: ${d.image}.` : "",
    d.poorten.length ? `Poorten: ${d.poorten.join(", ")}.` : "", d.opdracht ? `Opdracht: ${d.opdracht}` : "",
  ].filter(Boolean).join(" "));
  const yEigen = 340;
  let hoogEigen = KOP + H + RAND;
  if (eigen.length) {
    const image = eigen[0].image || "eigen image";
    const naamGrp = `Processen uit ${image}`;
    el("grpEigen", "grouping", naamGrp, dO, `De diensten in ${eigen[0].compose} die de image van deze repo draaien. Ze delen de code; de opdracht bepaalt de rol.`);
    connectoren.push({ type: "realisatie", bron: "grpEigen", doel: "comp" });
    for (const d of eigen) el(s(d.id), "node", d.naam, dO, dienstTekst(d), { in: "grpEigen" });
    // De startvolgorde als kolommen: wie op niets wacht links, wie wacht een kolom rechts van het
    // laatste waarop hij wacht. Wat op hetzelfde wacht (een splitsing) staat onder elkaar, niet
    // achter elkaar: op één rij zou de tweede lijn door het eerste blok lopen.
    const wacht = feiten.verbanden.filter((v) => v.soort === "wachtOp" && eigen.some((d) => d.id === v.van) && eigen.some((d) => d.id === v.naar));
    const kolomVan = new Map(), bezig = new Set();
    const kolom = (id) => {
      if (kolomVan.has(id)) return kolomVan.get(id);
      if (bezig.has(id)) return -1;
      bezig.add(id);
      const k = Math.max(-1, ...wacht.filter((v) => v.van === id).map((v) => kolom(v.naar))) + 1;
      bezig.delete(id);
      kolomVan.set(id, k);
      return k;
    };
    const kolommen = [...Map.groupBy(eigen, (d) => kolom(d.id)).entries()].sort((a, b) => a[0] - b[0]).map(([, lijst]) => lijst);
    const PIJL = 90, ONDER = 50; // ruimte voor de pijl tussen kolommen en voor de naam onder een blok
    const rijen = Math.max(...kolommen.map((k) => k.length));
    const binnen = kolommen.length * B + (kolommen.length - 1) * PIJL;
    hoogEigen = KOP + rijen * H + (rijen - 1) * ONDER + RAND;
    const x0 = Math.round(midden - binnen / 2 - RAND);
    posities.push({ diagram: dO, element: "grpEigen", x: x0, y: yEigen });
    maten.o.push({ naam: naamGrp, type: "grouping", x: x0, y: yEigen, w: binnen + 2 * RAND, h: hoogEigen });
    kolommen.forEach((lijst, i) => {
      const vrij = (rijen - lijst.length) * (H + ONDER) / 2;
      lijst.forEach((d, j) => posities.push({ diagram: dO, element: s(d.id), x: x0 + RAND + i * (B + PIJL), y: Math.round(yEigen + KOP + vrij + j * (H + ONDER)) }));
    });
  }
  for (const d of ander) el(s(d.id), "systeemsoftware", `${d.naam}${d.product ? ` (${d.product})` : ""}`, dO, dienstTekst(d));
  rij(dO, ander.map((d) => s(d.id)), yEigen + hoogEigen + 110, midden);

  // Wie gebruikt wat: per (gebruiker, gebruikte dienst) de variabelen.
  const gebruik = new Map();
  const ids = new Set(diensten.map((d) => d.id));
  for (const v of feiten.verbanden.filter((x) => x.soort === "gebruikt" && ids.has(x.van) && ids.has(x.naar))) {
    const k = `${v.van}→${v.naar}`;
    (gebruik.get(k) || gebruik.set(k, { van: v.van, naar: v.naar, variabelen: [] }).get(k)).variabelen.push(v.naam);
  }
  const profiel = (d) => [...gebruik.values()].filter((g) => g.van === d.id).map((g) => `${g.naar}:${g.variabelen.join(",")}`).sort().join("|");
  const gelijk = eigen.length > 1 && eigen.every((d) => profiel(d) === profiel(eigen[0]));
  const bediening = (bron, doel, g, wie) => {
    const naam = waarvoor(g.variabelen);
    connectoren.push({ type: "bediening", bron, doel, naam });
    gegevens.push({ naam, type: "bediening", data: { beschrijving: `${wie} bereikt ${g.naar.replace(/^dienst:/, "")} via ${g.variabelen.join(", ")}.\n\nBron: ${eigen[0]?.compose || ""} (vast, uitgelezen).` } });
  };
  for (const g of gebruik.values()) {
    const vanEigen = eigen.some((d) => d.id === g.van);
    if (gelijk && vanEigen) { if (g.van === eigen[0].id) bediening(s(g.naar), "grpEigen", g, "Elk van deze processen"); }
    else bediening(s(g.naar), s(g.van), g, g.van.replace(/^dienst:/, ""));
  }
  for (const v of feiten.verbanden.filter((x) => x.soort === "wachtOp" && ids.has(x.van) && ids.has(x.naar))) {
    if (eigen.some((d) => d.id === v.van) && eigen.some((d) => d.id === v.naar)) connectoren.push({ type: "trigger", bron: s(v.naar), doel: s(v.van) });
  }

  // ── 3 Structuur: externe pakketten, in een raster ─────────────────────────
  const dP = "dPakketten";
  const naamP = `${repo.naam} — externe pakketten`;
  const KOLOMMEN = 6;
  const direct = feiten.soort("afhankelijkheid").filter((a) => a.direct && a.bereik === "runtime");
  let boven = 40;
  for (const [eco, lijst] of Map.groupBy(direct, (a) => a.ecosysteem)) {
    const rijen = Math.ceil(lijst.length / KOLOMMEN), kolommen = Math.min(KOLOMMEN, lijst.length);
    const naamGrp = `Directe runtime-pakketten (${eco})`;
    const hoog = KOP + RAND + rijen * H + (rijen - 1) * TUSSEN;
    el(`grp_${eco}`, "grouping", naamGrp, dP, `De pakketten die ${repo.naam} zelf vraagt om te draaien (${eco}). Wat die pakketten op hun beurt meebrengen staat in het rapport, niet hier.`);
    posities.push({ diagram: dP, element: `grp_${eco}`, x: 40, y: boven });
    maten.p.push({ naam: naamGrp, type: "grouping", x: 40, y: boven, w: 2 * RAND + kolommen * B + (kolommen - 1) * TUSSEN, h: hoog });
    lijst.forEach((a, i) => {
      el(s(a.id), "systeemsoftware", a.naam, dP, herkomst(a, [
        a.eis ? `Eis: ${a.eis}.` : "", a.versie ? `Vastgezet op ${a.versie}.` : "", a.extras.length ? `Extra's: ${a.extras.join(", ")}.` : "", a.toelichting ? `Toelichting in het manifest: ${a.toelichting}.` : "",
      ].filter(Boolean).join(" ")), { in: `grp_${eco}` });
      posities.push({ diagram: dP, element: s(a.id), x: 40 + RAND + (i % KOLOMMEN) * (B + TUSSEN), y: boven + KOP + Math.floor(i / KOLOMMEN) * (H + TUSSEN) });
    });
    boven += hoog + 40;
  }

  const plan = {
    uitleg: `Overzicht en structuur van ${repo.naam}, uitgelezen uit de repo.`,
    diagrammen: [
      { sleutel: dO, taal: TAAL, naam: naamO, map: mapOverzicht },
      ...(direct.length ? [{ sleutel: dP, taal: TAAL, naam: naamP, map: mapStructuur }] : []),
    ],
    elementen, connectoren, posities,
  };
  const tekst = await project.plan("", plan);
  await project.zetGegevens(TAAL, gegevens);
  await project.zetMaten(TAAL, naamO, maten.o);
  await project.zetMaten(TAAL, naamP, maten.p);
  return { tekst, elementen: elementen.length, connectoren: connectoren.length };
}
