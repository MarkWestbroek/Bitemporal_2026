// documentatie.mjs — welke documentatie er is: bestanden met hun koppen en omvang. Deze lezer
// begrijpt de tekst niet; dat is werk voor een AI-stap, die deze knopen als invoer krijgt.
const KOP_RST = /^([=\-~^"'`#*+])\1{2,}\s*$/;

export function koppen(tekst, rst) {
  const regels = tekst.split("\n");
  const uit = [];
  if (!rst) {
    let inCode = false;
    regels.forEach((r, i) => {
      if (/^(```|~~~)/.test(r)) inCode = !inCode;
      const m = !inCode && /^(#{1,6})\s+(.+?)\s*#*$/.exec(r);
      if (m) uit.push({ niveau: m[1].length, tekst: m[2], regel: i + 1 });
    });
    return uit;
  }
  const tekens = []; // rst: het niveau volgt uit de volgorde waarin onderstrepingen voorkomen
  for (let i = 1; i < regels.length; i++) {
    const titel = regels[i - 1].trim();
    if (!KOP_RST.test(regels[i]) || !titel || KOP_RST.test(titel) || regels[i].trim().length < titel.length) continue;
    const teken = regels[i][0] + (i >= 2 && KOP_RST.test(regels[i - 2]) ? "^" : "");
    if (!tekens.includes(teken)) tekens.push(teken);
    uit.push({ niveau: tekens.indexOf(teken) + 1, tekst: titel, regel: i });
  }
  return uit;
}

export function leesDocumentatie(repo, feiten) {
  const docs = repo.bestanden.filter((p) => /\.(md|rst)$/i.test(p) && !/(^|\/)(node_modules|vendor|\.github\/ISSUE_TEMPLATE)\//.test(p) && !/(^|\/)(CHANGELOG|CODE_OF_CONDUCT|LICENSE|SECURITY|CONTRIBUTING)/i.test(p));
  for (const bestand of docs) {
    const tekst = repo.lees(bestand);
    if (tekst == null) continue;
    const k = koppen(tekst, /\.rst$/i.test(bestand));
    feiten.knoop("document", bestand, {
      titel: k[0]?.tekst || bestand, koppen: k, woorden: tekst.split(/\s+/).filter(Boolean).length,
      aard: /^README/i.test(bestand) ? "readme" : /manual|handleiding|gebruik/i.test(bestand) ? "handleiding" : /install|deploy|config/i.test(bestand) ? "installatie" : /develop|contribut/i.test(bestand) ? "ontwikkeling" : /architect|introduc|design/i.test(bestand) ? "architectuur" : "overig",
    }, { bestand, regel: 1 });
  }
  const dia = repo.bestanden.filter((p) => /\.(drawio|drawio\.xml|puml|plantuml|mmd|archimate|bpmn|dmn|qea|eap)$/i.test(p));
  for (const bestand of dia) feiten.knoop("diagrambron", bestand, {}, { bestand });
  if (!docs.some((p) => !/^README/i.test(p))) feiten.meld("documentatie", "Buiten de README is er geen documentatie in de repo.");
}
