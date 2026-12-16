// @ts-check
/**
 * toestandsmachine — voert een toestandsdiagram (profiel statemachine) uit: geef gebeurtenis E aan
 * een machine in toestand T, en je krijgt de nieuwe toestand en de acties die volgen.
 *
 * Los van BPMN en zonder eigen klok. De aanroeper bepaalt wanneer er een stap is: een gebruiker die
 * klikt, of een schakeling die per monster haar pinnen aanbiedt (een digitaal onderdeel, bv. de
 * teller 4017; zie de test).
 *
 *   const { machine, meldingen } = leesToestandsmachine(model, "Teller 4017");
 *   let { toestand } = begin(machine, { signalen: { clk: false, rst: false } });
 *   ({ toestand, acties } = stap(machine, toestand, { signalen: { clk: true } }));
 *
 * **Wat er op een transitie staat** (trigger [guard] / effect):
 *  - trigger: de naam van een gebeurtenis (`knop ingedrukt`), of `when(<CEL>)`, de "change event" van
 *    UML: die gaat af op het moment dat de uitdrukking waar wórdt. Een opgaande flank is dus
 *    `when(clk)`, een neergaande `when(!clk)`. Meer triggers scheid je met een komma. Bij `begin`
 *    neemt de machine de stand over zonder iets af te laten gaan: een klok die hoog begint is geen flank.
 *  - guard: CEL over de signalen en de variabelen; `else` geldt als geen andere uitgang geldt.
 *  - effect: toekenningen (`open = true`, rechts CEL), tellen (`n++`, `n--`) en vrije acties,
 *    gescheiden door `;`. Tellen heeft een eigen schrijfwijze omdat `+` in onze CEL teksten
 *    samenvoegt (`1 + 2` is "12", vastgelegd in testdata/cel-pariteit.json).
 * Een activiteit in een toestand: `entry / …`, `do / …`, `exit / …`, of `trigger [guard] / effect`
 * (een interne transitie: wel het effect, geen exit en entry).
 *
 * **Regels van UML die hier gelden:** een binnenste toestand gaat voor zijn samengestelde toestand;
 * een transitie is extern (bron verlaten, doel binnengaan, ook als het dezelfde toestand is); een
 * transitie zonder trigger gaat af als de toestand klaar is: een gewone toestand meteen na
 * binnenkomst, een samengestelde als zijn eind bereikt is. Een stap loopt door tot niets meer vanzelf
 * afgaat. Een junction en een entry- of exit-point kiezen hun uitgang vóór de transitie vertrekt,
 * een keuze pas bij aankomst (na de effecten).
 *
 * **Niet:** regio's (het profiel kent ze niet), een submachine (telt als gewone toestand) en tijd
 * (`after(…)`). De laatste twee geven een melding bij het lezen.
 *
 * M1 (het diagram) wordt uitgevoerd tot M0 (de toestand van één instantie). Een toestand is een gewoon
 * object, dus te bewaren en terug te zetten; `stap` verandert de oude niet.
 *
 * Puur.
 */
import { rekenCel, Onleesbaar } from "./beslistabel.js";
import { parseCelExpressie } from "../shared/celEvaluator.js";

/** Zoveel transities mogen er in één stap vanzelf achter elkaar afgaan. */
const MAX_VANZELF = 100;

const TOESTANDEN = new Set(["toestand", "composiet", "submachine"]);
/** Pseudotoestanden waarvan de uitgang vaststaat voordat de transitie vertrekt. */
const VOORAF = new Set(["junction", "entry", "exit"]);

/**
 * @typedef {{when: string} | {naam: string}} Trigger
 * @typedef {{zet: string, cel: string} | {tel: string, met: number} | {actie: string}} Effect
 * @typedef {{id: string, naar: string|null, triggers: Trigger[], guard: string, effect: Effect[]}} Transitie
 * @typedef {{id: string, naam: string, type: string, ouder: string|null, diep: boolean,
 *   entry: Effect[], exit: Effect[], doen: string[], intern: Transitie[], uit: Transitie[]}} Knoop
 * @typedef {{naam: string, knopen: Record<string, Knoop>, whens: string[]}} Machine
 *
 * @typedef {Object} Toestand
 * @property {string[]} pad - de actieve toestanden, van buiten naar binnen (element-id's)
 * @property {boolean} klaar - het eind van de machine is bereikt
 * @property {Record<string, any>} signalen - de laatst aangeboden signalen
 * @property {Record<string, any>} variabelen - wat de effecten gezet hebben
 * @property {Record<string, boolean>} whens - per `when`-uitdrukking of zij nu waar is
 * @property {Record<string, string[]>} historie - per verlaten samengestelde toestand het pad erbinnen
 *
 * @typedef {{soort: "zet", naam: string, waarde: any} | {soort: "actie" | "doe", tekst: string}} Actie
 * @typedef {{toestand: Toestand, acties: Actie[], overgangen: string[]}} Uitkomst
 *   `overgangen`: de id's van de transities die afgingen, in volgorde (leeg = er gebeurde niets)
 */

// ── lezen ───────────────────────────────────────────────────────────────────

/** Splitst op een teken buiten aanhalingstekens en haakjes. */
function splits(tekst, teken) {
  const delen = [""];
  let quote = "";
  let diepte = 0;
  for (const c of tekst) {
    if (quote) { if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if ("([{".includes(c)) diepte++;
    else if (")]}".includes(c)) diepte--;
    else if (c === teken && diepte === 0) { delen.push(""); continue; }
    delen[delen.length - 1] += c;
  }
  return delen.map((d) => d.trim()).filter(Boolean);
}

/** @returns {Trigger[]} */
const leesTriggers = (tekst) => splits(String(tekst || ""), ",").map((t) => {
  const m = /^when\s*\(([\s\S]*)\)$/i.exec(t);
  return m ? { when: m[1].trim() } : { naam: t };
});

/** @returns {Effect[]} */
const leesEffect = (tekst) => splits(String(tekst || ""), ";").map((t) => {
  const tel = /^([A-Za-z_]\w*)\s*(\+\+|--)$/.exec(t);
  if (tel) return { tel: tel[1], met: tel[2] === "++" ? 1 : -1 };
  const m = /^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/.exec(t);
  return m ? { zet: m[1], cel: m[2] } : { actie: t };
});

const leesGuard = (tekst) => String(tekst || "").trim().replace(/^\[([\s\S]*)\]$/, "$1").trim();

/** "trigger [guard] / effect" van een interne transitie, uit één regel tekst. */
function leesIntern(id, regel) {
  const [kop, ...rest] = splits(regel, "/");
  const m = /^(.*?)\s*(?:\[([\s\S]*)\])?$/.exec(kop || "");
  return { id, naar: null, triggers: leesTriggers(m?.[1]), guard: leesGuard(m?.[2]), effect: leesEffect(rest.join("/")) };
}

/**
 * Leest één toestandsdiagram. Gooit als het diagram er niet is of geen begin heeft; wat wel te lezen
 * maar niet uit te voeren is, staat in `meldingen`.
 * @param {any} modelBestand - {model: {elements, diagrams}} of het model zelf
 * @param {string} [diagram] - id of naam; mag weg als er één diagram is
 * @returns {{machine: Machine, meldingen: string[]}}
 */
export function leesToestandsmachine(modelBestand, diagram) {
  const model = modelBestand?.model || modelBestand;
  const elementen = model?.elements || {};
  const diagrammen = Object.values(model?.diagrams || {});
  const d = diagram ? diagrammen.find((x) => x.id === diagram) || diagrammen.find((x) => x.naam === diagram) : diagrammen.length === 1 ? diagrammen[0] : null;
  if (!d) throw new Error(diagram ? `Er is geen toestandsdiagram "${diagram}"` : "Kies een toestandsdiagram: het model heeft er niet precies één");

  /** @type {Record<string, Knoop>} */
  const knopen = {};
  const meldingen = [];
  const noem = (k) => `"${k.naam || k.type}"`;

  for (const { elementId } of d.nodes || []) {
    const el = elementen[elementId];
    if (!el || el.elementType === "notitie") continue;
    /** @type {Knoop} */
    const k = { id: el.id, naam: el.naam || "", type: el.elementType, ouder: null, diep: Boolean(el.data?.diep), entry: [], exit: [], doen: [], intern: [], uit: [] };
    knopen[el.id] = k;
    if (k.type === "submachine") meldingen.push(`Submachine ${noem(k)} wordt niet uitgevoerd; zij telt als gewone toestand.`);
    const regels = (el.compartimenten || []).flatMap((c) => c.velden || []).map((v) => String(v.naam || "").trim()).filter(Boolean);
    regels.forEach((regel, i) => {
      const m = /^(entry|exit|do)\s*\/\s*([\s\S]*)$/i.exec(regel);
      const soort = m?.[1].toLowerCase();
      if (m && soort === "do") k.doen.push(m[2].trim());
      else if (m) k[soort === "entry" ? "entry" : "exit"].push(...leesEffect(m[2]));
      else if (regel.includes("/")) k.intern.push(leesIntern(`${el.id}#${i}`, regel));
      else meldingen.push(`De activiteit "${regel}" van ${noem(k)} heeft geen entry, do, exit of trigger en doet niets.`);
    });
  }

  for (const c of Object.values(elementen)) {
    const [bron, doel] = [knopen[c.source], knopen[c.target]];
    if (!bron || !doel) continue;
    if (c.elementType === "bevat") doel.ouder ??= bron.id;
    else if (c.elementType === "transitie") {
      bron.uit.push({ id: c.id, naar: doel.id, triggers: leesTriggers(c.data?.trigger), guard: leesGuard(c.data?.guard), effect: leesEffect(c.data?.effect) });
    }
  }
  // Een entry- of exit-point zit op de rand: het hoort bij wat zijn gastheer omvat.
  for (const k of Object.values(knopen)) {
    if (k.type === "entry" || k.type === "exit") k.ouder = knopen[elementen[k.id].data?.randVan]?.ouder ?? null;
  }
  for (const k of Object.values(knopen)) {
    const gezien = new Set([k.id]);
    for (let o = k.ouder; o; o = knopen[o].ouder) {
      if (gezien.has(o)) throw new Error(`De samengestelde toestand ${noem(knopen[o])} bevat zichzelf`);
      gezien.add(o);
    }
  }
  if (!Object.values(knopen).some((k) => k.type === "begin" && !k.ouder)) throw new Error(`Het toestandsdiagram "${d.naam}" heeft geen begin`);

  const whens = new Set();
  const toetsCel = (cel, waar) => {
    if (!cel) { meldingen.push(`${waar}: er staat een toekenning of when(…) zonder uitdrukking.`); return; }
    try { parseCelExpressie(cel); } catch (e) { meldingen.push(`${waar}: "${cel}" is geen geldige CEL (${e.message}).`); }
  };
  const toetsEffect = (effect, waar) => {
    for (const e of effect) {
      if (!("zet" in e)) continue;
      toetsCel(e.cel, waar);
      // Een som met een getal en zonder letterlijke tekst: bijna zeker bedoeld als optellen.
      if (/\+\s*\d|\d\s*\+/.test(e.cel) && !/["']/.test(e.cel)) meldingen.push(`${waar}: "${e.cel}" telt niet op maar plakt tekst aan elkaar; tellen doe je met ${e.zet}++.`);
    }
  };
  for (const k of Object.values(knopen)) {
    toetsEffect([...k.entry, ...k.exit], `Activiteit van ${noem(k)}`);
    for (const t of [...k.intern, ...k.uit]) {
      const waar = t.naar ? `Transitie ${noem(k)} → ${noem(knopen[t.naar])}` : `Interne transitie van ${noem(k)}`;
      if (t.guard && t.guard !== "else") toetsCel(t.guard, waar);
      toetsEffect(t.effect, waar);
      for (const tr of t.triggers) {
        if ("when" in tr) { whens.add(tr.when); toetsCel(tr.when, waar); }
        else if (/^after\s*\(/i.test(tr.naam)) meldingen.push(`${waar}: "${tr.naam}" gaat niet vanzelf af, want de uitvoerder kent geen tijd.`);
      }
    }
  }
  return { machine: { naam: d.naam || "", knopen, whens: [...whens] }, meldingen };
}

// ── uitvoeren ───────────────────────────────────────────────────────────────

/** Wat een uitdrukking kan zien: de signalen en de variabelen (een variabele gaat voor). */
const context = (t) => ({ ...t.signalen, ...t.variabelen });
const waar = (cel, t) => rekenCel(cel, context(t)) === true;

/** De samengestelde toestanden waar een knoop in zit, van buiten naar binnen. */
function omvattend(m, id) {
  const uit = [];
  for (let o = m.knopen[id].ouder; o; o = m.knopen[o].ouder) uit.unshift(o);
  return uit;
}

/** Eén lopende stap: een eigen kopie van de toestand, met wat er onderweg gebeurt. */
function loop(m, oud) {
  /** @type {Toestand} */
  const t = { ...oud, pad: [...oud.pad], signalen: { ...oud.signalen }, variabelen: { ...oud.variabelen }, whens: { ...oud.whens }, historie: { ...oud.historie } };
  /** @type {Actie[]} */
  const acties = [];
  /** @type {string[]} */
  const overgangen = [];

  const doe = (effect) => {
    for (const e of effect) {
      if ("zet" in e) {
        const waarde = rekenCel(e.cel, context(t));
        t.variabelen[e.zet] = waarde;
        acties.push({ soort: "zet", naam: e.zet, waarde });
      } else if ("tel" in e) {
        const was = t.variabelen[e.tel];
        if (typeof was !== "number") throw new Onleesbaar(`"${e.tel}" is geen getal, dus er valt niet mee te tellen`);
        t.variabelen[e.tel] = was + e.met;
        acties.push({ soort: "zet", naam: e.tel, waarde: was + e.met });
      } else acties.push({ soort: "actie", tekst: e.actie });
    }
  };
  /** Verlaat de toestanden vanaf diepte n, van binnen naar buiten. */
  const verlaat = (n) => {
    while (t.pad.length > n) {
      const diepte = t.pad.length - 1;
      const id = t.pad[diepte];
      if (m.knopen[id].type === "composiet") t.historie[id] = verlatenPad.slice(diepte + 1);
      doe(m.knopen[id].exit);
      t.pad.pop();
    }
  };
  /** Het pad waar de lopende transitie vertrok (voor de historie). */
  let verlatenPad = t.pad;
  const betreed = (ids) => {
    for (const id of ids) {
      t.pad.push(id);
      doe(m.knopen[id].entry);
      for (const tekst of m.knopen[id].doen) acties.push({ soort: "doe", tekst });
    }
  };

  /** De eerste geldige uitgang van een knoop; `else` alleen als geen andere geldt. */
  const uitgang = (k, kan) => k.uit.find((x) => x.guard !== "else" && kan(x)) || k.uit.find((x) => x.guard === "else" && kan(x));

  /** De keten van transities tot een knoop die niet vooraf gekozen wordt, of null als er geen weg is. */
  const keten = (tr, bezocht = new Set()) => {
    if (tr.guard && tr.guard !== "else" && !waar(tr.guard, t)) return null;
    const doel = tr.naar && m.knopen[tr.naar];
    if (!doel || !VOORAF.has(doel.type)) return [tr];
    if (bezocht.has(doel.id)) return null;
    const verder = new Set([...bezocht, doel.id]);
    const volgende = uitgang(doel, (x) => keten(x, verder) !== null);
    return volgende ? [tr, ...keten(volgende, verder)] : null;
  };

  /** Voert een keten uit; `bron` is de plek in het pad van de toestand waar hij vertrekt (of −1). */
  const neem = (ketting, bron = -1) => {
    for (const tr of ketting) {
      verlatenPad = [...t.pad];
      overgangen.push(tr.id);
      if (!tr.naar) { doe(tr.effect); return; }
      const doel = m.knopen[tr.naar];
      const om = omvattend(m, doel.id);
      let gelijk = 0;
      while (gelijk < om.length && t.pad[gelijk] === om[gelijk]) gelijk++;
      // Extern: de bron zelf gaat er altijd uit, ook als het doel erbinnen ligt.
      if (bron >= 0) gelijk = Math.min(gelijk, bron);
      bron = -1;
      verlaat(gelijk);
      doe(tr.effect);
      betreed(om.slice(gelijk));
      kom(doel);
    }
  };

  const vertrek = (k, wat) => {
    const tr = uitgang(k, (x) => keten(x) !== null);
    if (!tr) throw new Onleesbaar(`${wat}: geen enkele uitgang geldt`);
    neem(keten(tr));
  };
  const beginIn = (ouder) => Object.values(m.knopen).find((k) => k.type === "begin" && k.ouder === ouder);

  /** Aankomst bij een knoop, met het pad al op de toestand die hem omvat. */
  const kom = (k) => {
    if (TOESTANDEN.has(k.type)) {
      betreed([k.id]);
      if (k.type === "composiet") { const b = beginIn(k.id); if (b) vertrek(b, `Begin in "${k.naam}"`); else afgerond = false; }
      else afgerond = true;
    } else if (k.type === "eind") {
      afgerond = true;
      if (!k.ouder) t.klaar = true;
    } else if (k.type === "keuze") vertrek(k, `Keuze "${k.naam}"`);
    else if (k.type === "begin") vertrek(k, "Begin");
    else if (k.type === "historie") {
      const pad = k.ouder ? t.historie[k.ouder] : null;
      if (pad?.length) {
        if (k.diep) {
          betreed(pad);
          // Een samengestelde toestand als binnenste was al klaar (of heeft geen begin): niet opnieuw.
          afgerond = m.knopen[pad[pad.length - 1]].type !== "composiet";
        } else kom(m.knopen[pad[0]]);
      } else if (k.uit.length) vertrek(k, "Historie");
      else { const b = beginIn(k.ouder); if (b) vertrek(b, "Begin"); else afgerond = false; }
    }
  };
  /** Is de binnenste toestand klaar, zodat een transitie zonder trigger kan afgaan? */
  let afgerond = false;

  /** Transities zonder trigger, tot er geen meer geldt. */
  const vanzelf = () => {
    for (let n = 0; afgerond && !t.klaar; n++) {
      if (n === MAX_VANZELF) throw new Onleesbaar(`Meer dan ${MAX_VANZELF} transities zonder trigger achter elkaar: het diagram loopt rond`);
      afgerond = false;
      const k = m.knopen[t.pad[t.pad.length - 1]];
      if (!k) return;
      const tr = uitgang(k, (x) => !x.triggers.length && keten(x) !== null);
      if (tr) neem(keten(tr), t.pad.length - 1);
    }
  };

  /** Biedt één gebeurtenis aan; van binnen naar buiten, de eerste die past. */
  const biedAan = (past) => {
    if (t.klaar) return;
    for (let i = t.pad.length - 1; i >= 0; i--) {
      const k = m.knopen[t.pad[i]];
      const kan = (x) => x.triggers.some(past) && keten(x) !== null;
      const tr = k.intern.find(kan) || uitgang(k, kan);
      if (!tr) continue;
      afgerond = false;
      neem(keten(tr), i);
      vanzelf();
      return;
    }
  };

  return { t, start: () => { vertrek(/** @type {Knoop} */ (beginIn(null)), "Begin"); vanzelf(); }, biedAan, uitkomst: () => ({ toestand: t, acties, overgangen }) };
}

/**
 * Een nieuwe instantie: de machine vertrekt vanuit het begin.
 * @param {Machine} machine
 * @param {{signalen?: Record<string, any>, variabelen?: Record<string, any>}} [bij] - signalen: de
 *   stand bij het aanzetten; elk signaal dat in het diagram voorkomt hoort erin
 * @returns {Uitkomst}
 */
export function begin(machine, { signalen = {}, variabelen = {} } = {}) {
  const l = loop(machine, { pad: [], klaar: false, signalen, variabelen, whens: {}, historie: {} });
  l.start();
  for (const w of machine.whens) l.t.whens[w] = waar(w, l.t);
  return l.uitkomst();
}

/**
 * Eén stap: eerst de veranderde signalen (elke `when` die waar wordt, is een gebeurtenis; meer
 * tegelijk gaan één voor één), daarna de gebeurtenis op naam.
 * @param {Machine} machine
 * @param {Toestand} toestand
 * @param {{gebeurtenis?: string, signalen?: Record<string, any>}} invoer - signalen: alleen wat
 *   verandert hoeft erin
 * @returns {Uitkomst} zonder verandering dezelfde toestand terug
 */
export function stap(machine, toestand, { gebeurtenis, signalen = {} }) {
  const anders = Object.keys(signalen).some((k) => signalen[k] !== toestand.signalen[k]);
  if (toestand.klaar || (!anders && !gebeurtenis)) return { toestand, acties: [], overgangen: [] };
  const l = loop(machine, toestand);
  Object.assign(l.t.signalen, signalen);

  // Een effect kan een variabele zetten waar een `when` van afhangt; die gaat dan ook af.
  const bijwerken = () => {
    for (let n = 0; ; n++) {
      if (n === MAX_VANZELF) throw new Onleesbaar("De effecten laten elkaars when(…) steeds opnieuw afgaan: het diagram loopt rond");
      const nieuw = machine.whens.filter((w) => {
        const was = l.t.whens[w];
        l.t.whens[w] = waar(w, l.t);
        return l.t.whens[w] && !was;
      });
      if (!nieuw.length) return;
      for (const w of nieuw) l.biedAan((tr) => tr.when === w);
    }
  };
  bijwerken();
  if (gebeurtenis) {
    l.biedAan((tr) => tr.naam === gebeurtenis);
    bijwerken();
  }
  return l.uitkomst();
}

/** De namen van de actieve toestanden, van buiten naar binnen: `["Telt", "Q3"]`. */
export const actieveNamen = (machine, toestand) => toestand.pad.map((id) => machine.knopen[id].naam);
