// @ts-check
/**
 * toestandsmachineNaarJs — zet een toestandsdiagram om naar JavaScript zonder allocatie, voor een
 * digitaal onderdeel in de live schakelingsimulatie. `toestandsmachine.js` ontleedt bij elke stap
 * CEL en maakt kopieën; dat kan niet in een audiolus. Hier gebeurt dat werk één keer, vooraf.
 *
 *   const chip = vertaalNaarJs(machine, { lees: ["clk", "cken", "rst"], uit: ["q0", …, "co"] });
 *   // chip = { lees, uit, lengte, js, meldingen }
 *
 * `js` is de tekst van een uitdrukking die een object oplevert met twee functies (de vorm is
 * afgesproken met CC-SPICE, 16-12):
 *  - `begin(s, inp, uit)`: de stand bij het aanzetten. De when(…) krijgen hun beginwaarde, dus een
 *    klok die hoog begint is geen flank.
 *  - `stap(s, inp, uit)`: één monster verder.
 * `s` is een Float64Array van `lengte` plekken met de hele toestand van de chip; `inp` en `uit`
 * bevatten 0 en 1, in de volgorde van `lees` en `uit`. `uit` wordt altijd helemaal gevuld.
 *
 * **De betekenis is die van `toestandsmachine.js`**; de test legt beide naast elkaar. Doordat de
 * binnenste toestand bepaalt welke toestanden eromheen actief zijn, is per toestand vooraf bekend wat
 * een transitie verlaat en binnengaat. Alleen guards, variabelen en historie blijven over voor `stap`.
 *
 * **Strenger dan de uitvoerder.** Wat in een audiolus een fout zou geven, weigert de vertaler vooraf
 * (`NietTeVertalen`):
 *  - een trigger die geen `when(…)` is: een schakeling heeft alleen signalen;
 *  - een keuze of begin zonder uitgang die altijd geldt (`else` of geen guard);
 *  - transities zonder trigger die in een kring kunnen lopen;
 *  - andere waarden dan getal en waar/onwaar, en een variabele die van soort wisselt;
 *  - `+` met iets anders dan twee getallen (de uitvoerder plakt dan tekst), en `+` in een diagram dat
 *    breuken rekent: de CEL rondt een som met breuken af via tekst, en dat is allocatie.
 * Vrije acties en `do` doen in een schakeling niets; die geven een melding.
 *
 * **Eén verschil:** een variabele die gelezen wordt voordat zij gezet is, is hier 0 of onwaar; de
 * uitvoerder geeft dan een fout.
 *
 * `js` wordt code in de kern. Er staat daarom geen letter uit het model in: alle namen worden
 * volgnummers en elke uitdrukking wordt opgebouwd uit de ontlede CEL.
 *
 * Puur.
 */
import { parseCelExpressie } from "../shared/celEvaluator.js";

export class NietTeVertalen extends Error {}

/** Zoveel rondes mogen de effecten in één monster elkaars when(…) laten afgaan; de rest volgt in het volgende. */
const MAX_RONDES = 100;
const TOESTANDEN = new Set(["toestand", "composiet", "submachine"]);
const VOORAF = new Set(["junction", "entry", "exit"]);

/** @typedef {import("./toestandsmachine.js").Machine} Machine */
/** @typedef {import("./toestandsmachine.js").Knoop} Knoop */
/** @typedef {import("./toestandsmachine.js").Transitie} Transitie */

/**
 * @param {Machine} machine
 * @param {{lees: string[], uit: string[]}} pinnen - namen van de signalen en variabelen in het diagram
 * @returns {{lees: string[], uit: string[], lengte: number, js: string, meldingen: string[]}}
 */
export function vertaalNaarJs(machine, { lees, uit }) {
  const { knopen, whens } = machine;
  const alle = Object.values(knopen);
  const noem = (k) => `"${k.naam || k.type}"`;
  /** @type {Set<string>} */
  const meldingen = new Set();
  const weiger = (tekst) => { throw new NietTeVertalen(tekst); };

  // ── de plekken in s: [binnenste toestand, when…, variabele…, historie…] ──
  // Een toestand is haar volgnummer vanaf 1; 0 is geen toestand (klaar, of nog geen historie).
  const nummer = new Map(alle.filter((k) => TOESTANDEN.has(k.type)).map((k, i) => [k.id, i + 1]));
  const effecten = alle.flatMap((k) => [...k.entry, ...k.exit, ...[...k.intern, ...k.uit].flatMap((t) => t.effect)]);
  const namen = [...new Set(effecten.flatMap((e) => ("zet" in e ? [e.zet] : "tel" in e ? [e.tel] : [])))];
  const plek = new Map(namen.map((n, i) => [n, 1 + whens.length + i]));
  const metHistorie = [...new Set(alle.filter((k) => k.type === "historie").map((k) => k.ouder ?? weiger("Een historie hoort in een samengestelde toestand")))];
  const historiePlek = new Map(metHistorie.map((id, i) => [id, 1 + whens.length + namen.length + i]));
  const lengte = 1 + whens.length + namen.length + metHistorie.length;

  for (const p of lees) if (plek.has(p)) weiger(`"${p}" is een ingang, maar het diagram zet haar ook`);
  for (const p of uit) if (!plek.has(p)) weiger(`Geen enkel effect in het diagram zet de uitgang "${p}"`);

  // ── CEL naar JS, met per uitdrukking de soort: "getal" of "logisch" (in s als 0 en 1) ──
  /** @type {Map<string, "getal"|"logisch">} */
  const soorten = new Map(effecten.flatMap((e) => ("tel" in e ? [[e.tel, "getal"]] : [])));
  const ontleed = (cel) => { try { return parseCelExpressie(cel); } catch (e) { return weiger(`"${cel}" is geen geldige CEL (${e.message})`); } };
  /** Staat er ergens in de ontlede CEL een getal met een breuk? */
  const heeftBreuk = (n) => !!n && typeof n === "object" && ((n.type === "number" && !Number.isInteger(n.value)) || Object.values(n).some(heeftBreuk));
  const VERGELIJK = { gt: ">", gte: ">=", lt: "<", lte: "<=" };
  /** @returns {{js: string, soort: "getal"|"logisch"|null}} soort null: hangt af van een variabele waarvan de soort nog niet bekend is */
  const naarJs = (n, cel) => {
    const logisch = (x) => { const r = naarJs(x, cel); return r.soort === "getal" ? `(${r.js} !== 0)` : r.js; };
    switch (n.type) {
      case "number": return Number.isFinite(n.value) ? { js: String(n.value), soort: "getal" } : weiger(`"${cel}" bevat een onleesbaar getal`);
      case "bool": return { js: String(n.value), soort: "logisch" };
      case "ident": {
        const i = lees.indexOf(n.name);
        if (i >= 0) return { js: `(inp[${i}] !== 0)`, soort: "logisch" };
        if (!plek.has(n.name)) return weiger(`"${cel}": "${n.name}" is geen ingang en geen variabele van het diagram`);
        const soort = soorten.get(n.name) ?? null;
        return { js: soort === "getal" ? `s[${plek.get(n.name)}]` : `(s[${plek.get(n.name)}] !== 0)`, soort };
      }
      case "not": return { js: `!${logisch(n.expr)}`, soort: "logisch" };
      case "and": return { js: `(${logisch(n.left)} && ${logisch(n.right)})`, soort: "logisch" };
      case "or": return { js: `(${logisch(n.left)} || ${logisch(n.right)})`, soort: "logisch" };
      case "eq": case "neq": case "gt": case "gte": case "lt": case "lte": {
        const [a, b] = [naarJs(n.left, cel), naarJs(n.right, cel)];
        if (a.soort && b.soort && a.soort !== b.soort) weiger(`"${cel}" vergelijkt een getal met waar/onwaar`);
        return { js: `(${a.js} ${n.type === "eq" ? "===" : n.type === "neq" ? "!==" : VERGELIJK[n.type]} ${b.js})`, soort: "logisch" };
      }
      case "ternary": {
        const [a, b] = [naarJs(n.then, cel), naarJs(n.else, cel)];
        if (a.soort && b.soort && a.soort !== b.soort) weiger(`"${cel}" geeft de ene keer een getal en de andere keer waar/onwaar`);
        return { js: `(${logisch(n.cond)} ? ${a.js} : ${b.js})`, soort: a.soort ?? b.soort };
      }
      case "add": {
        const [a, b] = [naarJs(n.left, cel), naarJs(n.right, cel)];
        if (a.soort === "logisch" || b.soort === "logisch") weiger(`"${cel}": optellen kan alleen met getallen, niet met waar/onwaar`);
        if (heeftBreuk(n) || toekenningen.some((t) => heeftBreuk(t.boom))) weiger(`"${cel}": optellen kan in een schakeling alleen met hele getallen`);
        return { js: `(${a.js} + ${b.js})`, soort: "getal" };
      }
      default: return weiger(`"${cel}" gebruikt iets anders dan getallen en waar/onwaar`);
    }
  };
  // De soort van een variabele volgt uit wat haar gezet wordt, eventueel via een andere variabele.
  const toekenningen = effecten.flatMap((e) => ("zet" in e ? [{ naam: e.zet, cel: e.cel, boom: ontleed(e.cel) }] : []));
  for (let nieuw = true; nieuw; ) {
    nieuw = false;
    for (const t of toekenningen) {
      const { soort } = naarJs(t.boom, t.cel);
      if (soort && !soorten.has(t.naam)) { soorten.set(t.naam, soort); nieuw = true; }
    }
  }
  for (const n of namen) if (!soorten.has(n)) weiger(`Van "${n}" is niet te zien of het een getal of waar/onwaar is`);
  for (const t of toekenningen) if (naarJs(t.boom, t.cel).soort !== soorten.get(t.naam)) weiger(`"${t.naam}" is de ene keer een getal en de andere keer waar/onwaar`);
  for (const p of uit) if (soorten.get(p) !== "logisch") weiger(`De uitgang "${p}" moet waar of onwaar zijn`);
  const voorwaarde = (cel) => {
    const r = naarJs(ontleed(cel), cel);
    return r.soort === "logisch" ? r.js : weiger(`"${cel}" is geen voorwaarde maar een getal`);
  };

  const effectJs = (effect) => effect.flatMap((e) => {
    if ("zet" in e) { const r = naarJs(ontleed(e.cel), e.cel); return [`s[${plek.get(e.zet)}] = ${r.soort === "logisch" ? `${r.js} ? 1 : 0` : r.js};`]; }
    if ("tel" in e) return [`s[${plek.get(e.tel)}] += ${e.met};`];
    meldingen.add(`De actie "${e.actie}" doet niets in een schakeling.`);
    return [];
  });
  const entryJs = (id) => {
    for (const d of knopen[id].doen) meldingen.add(`De activiteit "do / ${d}" van ${noem(knopen[id])} doet niets in een schakeling.`);
    return effectJs(knopen[id].entry);
  };

  // ── transities ──
  const omvattend = (id) => { const r = []; for (let o = knopen[id].ouder; o; o = knopen[o].ouder) r.unshift(o); return r; };
  const beginIn = (ouder) => alle.find((k) => k.type === "begin" && k.ouder === ouder);
  /** `else` geldt pas als geen andere uitgang geldt. */
  const opVolgorde = (lijst) => [...lijst.filter((t) => t.guard !== "else"), ...lijst.filter((t) => t.guard === "else")];
  /**
   * Alle ketens vanaf een transitie door junctions en entry- en exit-points heen, in de volgorde waarin
   * de uitvoerder ze probeert. De eerste waarvan alle guards gelden wint.
   * @returns {{ketting: Transitie[], als: string[]}[]}
   */
  const ketens = (t, bezocht = []) => {
    const als = t.guard && t.guard !== "else" ? [voorwaarde(t.guard)] : [];
    const doel = t.naar ? knopen[t.naar] : null;
    if (!doel || !VOORAF.has(doel.type)) return [{ ketting: [t], als }];
    if (bezocht.includes(doel.id)) return [];
    return opVolgorde(doel.uit).flatMap((v) => ketens(v, [...bezocht, doel.id])).map((k) => ({ ketting: [t, ...k.ketting], als: [...als, ...k.als] }));
  };

  /** Per functie welke functies zij aanroept, om een kring te vinden. @type {Map<string, Set<string>>} */
  const roeptAan = new Map();
  const functies = [];
  const roep = (vanuit, naam) => { roeptAan.get(vanuit)?.add(naam); return `${naam}(s, inp);`; };

  /** Voert een keten uit vanaf een bekend pad; `bron` is de plek van de vertrekkende toestand (of −1). */
  const neem = (vanuit, ketting, pad, bron) => {
    const r = [];
    for (const t of ketting) {
      if (!t.naar) return [...r, ...effectJs(t.effect)];
      const om = omvattend(t.naar);
      let gelijk = 0;
      while (gelijk < om.length && pad[gelijk] === om[gelijk]) gelijk++;
      if (bron >= 0) gelijk = Math.min(gelijk, bron);
      bron = -1;
      for (let i = pad.length - 1; i >= gelijk; i--) {
        if (historiePlek.has(pad[i])) r.push(`s[${historiePlek.get(pad[i])}] = ${i === pad.length - 1 ? 0 : nummer.get(pad[pad.length - 1])};`);
        r.push(...effectJs(knopen[pad[i]].exit));
      }
      r.push(...effectJs(t.effect), ...om.slice(gelijk).flatMap(entryJs));
      pad = om;
    }
    return [...r, roep(vanuit, `kom${volg.get(ketting[ketting.length - 1].naar)}`)];
  };

  /** De eerste keten die geldt, als if-reeks die met `return` eindigt. `altijd`: er moet er één gelden. */
  const kies = (vanuit, gekozen, altijd = "") => {
    const r = [];
    for (const { ketting, als, pad, bron } of gekozen) {
      const lijf = neem(vanuit, ketting, pad, bron);
      if (!als.length) return [...r, ...lijf, "return;"];
      r.push(`if (${als.join(" && ")}) { ${[...lijf, "return;"].join(" ")} }`);
    }
    if (altijd) weiger(`${altijd} heeft geen uitgang die altijd geldt; geef er een zonder guard of met else`);
    return r;
  };
  const vertrek = (vanuit, k, wat) => kies(vanuit, opVolgorde(k.uit).flatMap((t) => ketens(t)).map((x) => ({ ...x, pad: omvattend(k.id), bron: -1 })), wat);
  /** Transities zonder trigger vanuit een toestand die klaar is. */
  const vanzelf = (vanuit, id) => {
    const pad = [...omvattend(id), id];
    return kies(vanuit, opVolgorde(knopen[id].uit.filter((t) => !t.triggers.length)).flatMap((t) => ketens(t)).map((x) => ({ ...x, pad, bron: pad.length - 1 })));
  };
  const naarBegin = (vanuit, ouder) => {
    const b = beginIn(ouder);
    return b ? vertrek(vanuit, b, `Het begin${ouder ? ` in ${noem(knopen[ouder])}` : ""}`) : [`s[0] = ${nummer.get(ouder)};`];
  };

  // Per knoop een functie: aankomen, met de toestanden eromheen al betreden.
  const volg = new Map(alle.map((k, i) => [k.id, i]));
  const functie = (naam, maak) => { roeptAan.set(naam, new Set()); functies.push(`function ${naam}(s, inp) { ${maak(naam).join(" ")} }`); };
  for (const k of alle) {
    if (VOORAF.has(k.type)) continue;
    functie(`kom${volg.get(k.id)}`, (ik) => {
      if (k.type === "composiet") return [...entryJs(k.id), ...naarBegin(ik, k.id)];
      if (TOESTANDEN.has(k.type)) return [...entryJs(k.id), `s[0] = ${nummer.get(k.id)};`, ...vanzelf(ik, k.id)];
      if (k.type === "eind") return k.ouder ? [`s[0] = ${nummer.get(k.ouder)};`, ...vanzelf(ik, k.ouder)] : ["s[0] = 0;"];
      if (k.type === "historie") {
        const c = /** @type {string} */ (k.ouder);
        const gevallen = alle.filter((x) => nummer.has(x.id) && omvattend(x.id).includes(c)).map((x) => {
          const binnen = [...omvattend(x.id), x.id];
          const onder = binnen.slice(binnen.indexOf(c) + 1);
          return `case ${nummer.get(x.id)}: ${roep(ik, k.diep ? `herstel${volg.get(c)}_${volg.get(x.id)}` : `kom${volg.get(onder[0])}`)} return;`;
        });
        return [`switch (s[${historiePlek.get(c)}]) { ${gevallen.join(" ")} }`, ...(k.uit.length ? vertrek(ik, k, `De historie in ${noem(knopen[c])}`) : naarBegin(ik, c))];
      }
      return vertrek(ik, k, k.type === "keuze" ? `De keuze ${noem(k)}` : "Het begin");
    });
  }
  for (const c of new Set(alle.filter((k) => k.type === "historie" && k.diep).map((k) => /** @type {string} */ (k.ouder)))) {
    for (const x of alle) {
      if (!nummer.has(x.id) || !omvattend(x.id).includes(c)) continue;
      const binnen = [...omvattend(x.id), x.id];
      functie(`herstel${volg.get(c)}_${volg.get(x.id)}`, (ik) => [
        ...binnen.slice(binnen.indexOf(c) + 1).flatMap(entryJs), `s[0] = ${nummer.get(x.id)};`,
        ...(x.type === "composiet" ? [] : vanzelf(ik, x.id)),
      ]);
    }
  }
  functie("start", (ik) => naarBegin(ik, null));

  // Per when een functie: wat doet de binnenste toestand ermee, en anders een toestand eromheen.
  for (const k of alle) for (const t of [...k.intern, ...k.uit]) for (const tr of t.triggers) {
    if (!("when" in tr)) weiger(`De trigger "${tr.naam}" van ${noem(k)} is een gebeurtenis op naam; een schakeling heeft alleen signalen, dus when(…)`);
  }
  whens.forEach((w, i) => functie(`bied${i}`, (ik) => {
    const past = (t) => t.triggers.some((tr) => "when" in tr && tr.when === w);
    const gevallen = [...nummer].flatMap(([id, nr]) => {
      const pad = [...omvattend(id), id];
      const kandidaten = pad.map((x, bron) => [...knopen[x].intern.filter(past), ...opVolgorde(knopen[x].uit.filter(past))].flatMap((t) => ketens(t)).map((c) => ({ ...c, pad, bron }))).reverse().flat();
      return kandidaten.length ? [`case ${nr}: ${[...kies(ik, kandidaten), "return;"].join(" ")}`] : [];
    });
    return [`switch (s[0]) { ${gevallen.join(" ")} }`];
  }));

  const kring = (naam, pad = []) => {
    if (pad.includes(naam)) weiger("Transities zonder trigger (of via een keuze) kunnen in een kring lopen");
    for (const n of roeptAan.get(naam) || []) kring(n, [...pad, naam]);
  };
  for (const naam of roeptAan.keys()) kring(naam);

  // ── begin en stap ──
  const when = whens.map(voorwaarde);
  const afhankelijk = whens.some((w) => namen.some((n) => new RegExp(`\\b${n}\\b`).test(w)));
  const uitJs = uit.map((p, i) => `uit[${i}] = s[${plek.get(p)}];`);
  const ronde = [
    ...when.map((js, i) => `const w${i} = ${js} ? 1 : 0, r${i} = w${i} && !s[${1 + i}]; s[${1 + i}] = w${i};`),
    ...(afhankelijk ? [`if (!(${when.map((_, i) => `r${i}`).join(" || ")})) break;`] : []),
    ...when.map((_, i) => `if (r${i}) bied${i}(s, inp);`),
  ];
  const js = [
    "(() => {",
    ...functies.map((f) => `  ${f}`),
    "  return {",
    `    begin(s, inp, uit) { s.fill(0); start(s, inp); ${[...when.map((w, i) => `s[${1 + i}] = ${w} ? 1 : 0;`), ...uitJs].join(" ")} },`,
    `    stap(s, inp, uit) { if (s[0] !== 0) { ${afhankelijk ? `for (let n = 0; n < ${MAX_RONDES}; ++n) { ${ronde.join(" ")} }` : ronde.join(" ")} } ${uitJs.join(" ")} },`,
    "  };",
    "})()",
  ].join("\n");
  return { lees: [...lees], uit: [...uit], lengte, js, meldingen: [...meldingen] };
}
