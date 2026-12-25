// @ts-check
/**
 * De T-kaart van SPICE: een verliesvrije lijn met een vaste vertraging (`T1 a+ a- b+ b- Z0=600 TD=33m`).
 * Voor een veergalm of een vaste echo; ngspice rekent dezelfde kaart, dus de netlijst blijft het contract.
 *
 * Naar de schakeling is elke kant een weerstand Z0 met daarachter een spanningsbron (Branin, 1967):
 * de golf die TD eerder aan de andere kant vertrok. Die waarde is per monster een bekend getal, dus
 * de lijn is lineair en vraagt geen werk van Newton. Na elk monster bewaart de kern per kant de golf
 * die vertrekt, w = 2·v − e (v: de spanning op de poort, e: de bron van dit monster); de bron aan de
 * andere kant krijgt w van TD geleden. Een gebroken aantal monsters wordt lineair geïnterpoleerd.
 *
 * In het werkpunt (gelijkstroom) geeft een lijn spanning en stroom ongewijzigd door: zo rekent afleiden.js
 * haar daar, en `tlVul` vult de lijn daarna met de golven die daarbij horen. Zonder werkpunt begint ze leeg.
 */

/**
 * De code voor de lijnen in een kern.
 * @param {{naam: string, z0: number, monsters: number, lees: [number, number][], zet: number[]}[]} TL `tlijnen` uit de
 *   tussenvorm: de vertraging in monsters, per poort het nummer van de uitgang van + en − (−1: aarde) en
 *   het nummer van de bron
 * @param {number} NC het aantal toestanden: in het werkpunt staan daarachter in rust.y per lijn haar spanning en stroom
 * @returns {string[]} regels met tlLees(), tlZet(), tlVul(y), tlToestand(), tlTerug(t) en tlOpnieuw()
 */
export function schrijfTlijnen(TL, NC) {
  if (!TL.length) return [`function tlLees() {}`, `function tlZet() {}`];
  const yv = (/** @type {number} */ j) => (j < 0 ? "0" : `y[${j}]`);
  const v = (/** @type {[number, number]} */ [p, m]) => (m < 0 ? yv(p) : `(${yv(p)} - ${yv(m)})`);
  // Heel deel en rest van de vertraging; de buffer heeft twee plekken meer dan het hele deel.
  const deel = TL.map((l) => { const d = Math.floor(l.monsters); return { d, f: l.monsters - d, len: d + 2 }; });
  return [
    `// Lijnen met een vaste vertraging (tlijn.js): per lijn twee ringen, de golf van poort 1 naar 2 en terug.`,
    ...TL.map((l, c) => `const tlA${c} = new Float64Array(${deel[c].len}), tlB${c} = new Float64Array(${deel[c].len}); let tlP${c} = 0;   // ${l.naam}: ${l.monsters} monsters`),
    `const tlNamen = ${JSON.stringify(TL.map((l) => l.naam))};`,
    `/** Na een monster: de golf die aan elke kant vertrekt gaat de ring in. */`,
    `function tlLees() {`,
    ...TL.map((l, c) => `  tlA${c}[tlP${c}] = 2 * ${v(l.lees[0])} - u[${l.zet[0]}]; tlB${c}[tlP${c}] = 2 * ${v(l.lees[1])} - u[${l.zet[1]}]; if (++tlP${c} === ${deel[c].len}) tlP${c} = 0;`),
    `}`,
    `/** Voor een monster: de bron aan elke kant is de golf die TD eerder aan de andere kant vertrok. */`,
    `function tlZet() {`,
    ...TL.map((l, c) => {
      const { d, f, len } = deel[c];
      // Het laatste monster staat op tlP − 1; voor het volgende monster is de golf van (d − 1) en d monsters daarvoor nodig.
      return `  { const a = (tlP${c} + ${len - d}) % ${len}, b = (tlP${c} + ${len - d - 1}) % ${len}; u[${l.zet[1]}] = ${1 - f} * tlA${c}[a] + ${f} * tlA${c}[b]; u[${l.zet[0]}] = ${1 - f} * tlB${c}[a] + ${f} * tlB${c}[b]; }`;
    }),
    `}`,
    `/** In het werkpunt staat op beide poorten dezelfde spanning v en loopt er een gelijkstroom i door de lijn: de golven zijn v + Z0·i heen en v − Z0·i terug. */`,
    `function tlVul(ry) { ${TL.map((l, c) => `tlA${c}.fill(ry[${NC + 2 * c}] + ${l.z0} * ry[${NC + 2 * c + 1}]); tlB${c}.fill(ry[${NC + 2 * c}] - ${l.z0} * ry[${NC + 2 * c + 1}]);`).join(" ")} }`,
    `function tlOpnieuw() { ${TL.map((_, c) => `tlA${c}.fill(0); tlB${c}.fill(0); tlP${c} = 0;`).join(" ")} }`,
    `/** De inhoud van elke lijn op naam, oudste eerst: over een wissel of een nieuwe kern heen loopt het geluid in de lijn door. */`,
    `function tlToestand() { const t = {}; ${TL.map((_, c) => `{ const a = [], b = []; for (let k = 0; k < ${deel[c].len}; ++k) { const j = (tlP${c} + k) % ${deel[c].len}; a.push(tlA${c}[j]); b.push(tlB${c}[j]); } t[tlNamen[${c}]] = { a, b }; }`).join(" ")} return t; }`,
    // Is de vertraging veranderd, dan blijft het jongste deel staan; wat ouder is dan de vorige lijn lang was, is haar oudste waarde.
    `function tlTerug(t) { if (!t) return; ${TL.map((_, c) => `{ const s = t[tlNamen[${c}]]; if (s && s.a && s.a.length) { const n = s.a.length; for (let k = 0; k < ${deel[c].len}; ++k) { const j = Math.max(0, n - ${deel[c].len} + k); tlA${c}[k] = s.a[j]; tlB${c}[k] = s.b[j]; } tlP${c} = 0; } }`).join(" ")} }`,
  ];
}
