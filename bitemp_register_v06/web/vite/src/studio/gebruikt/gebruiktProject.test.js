import test from "node:test";
import assert from "node:assert/strict";

import { standUitWerkbestand, maakIndex, magGebruiken, regelVoor, beschrijfRegel, elementUit } from "./gebruiktProject.js";
import { useGebruikteProjecten, laadGebruiktProject, synchroniseerGebruikt, zetGebruiktUitBestand, standVanGebruikt } from "./gebruikteProjectenStore.js";
import { maakStructuurStore } from "../sync/structuurKern.js";
import { structuurNet } from "../sync/operaties.js";

const bibliotheek = () => ({
  formaat: "studio-project",
  versie: 4,
  project: { id: "bib", naam: "Bibliotheek" },
  structuur: { mappen: { m1: { id: "m1", naam: "Timers", ouderId: null, volgorde: 1 } }, plaatsing: { "el::schakeling05::def_555": "m1", "schakeling05::d1": "m1" } },
  profielen: {
    schakeling05: {
      diagramTypeId: "schakeling",
      elements: { def_555: { id: "def_555", naam: "NE555", elementType: "onderdeeldefinitie", data: { versie: "1" } } },
      diagrams: { d1: { id: "d1", naam: "Binnenkant", nodes: [] } },
    },
  },
});
const ops = [
  { volgnummer: 8, store: "model:schakeling05", op: "patchElementen", args: [{ zet: { def_741: { id: "def_741", naam: "uA741", elementType: "onderdeeldefinitie", data: {} }, lijn: { id: "lijn", elementType: "draad", source: "def_555", target: "def_741" } }, wis: [] }] },
  { volgnummer: 9, store: "structuur", op: "nieuweMap", args: ["Opamps", null, "m2"] },
  { volgnummer: 10, store: "structuur", op: "plaatsPerMap", args: [{ m2: ["el::schakeling05::def_741"] }] },
  { volgnummer: 11, store: "kruis", op: "patchLinks", args: [{ zet: [], wis: [] }] },
  { volgnummer: 12, store: "model:schakeling05", op: "bestaatNiet", args: [] },
];

test("snapshot plus operaties → een alleen-lezen stand, op losse stores", () => {
  const stand = standUitWerkbestand(bibliotheek(), ops);
  assert.deepEqual(stand.project, { id: "bib", naam: "Bibliotheek" });
  assert.deepEqual(Object.keys(stand.profielen.schakeling05.elements).sort(), ["def_555", "def_741", "lijn"]);
  assert.equal(stand.mappen.m2.naam, "Opamps");
  assert.equal(stand.plaatsing["el::schakeling05::def_741"], "m2");
  assert.equal(stand.laatste, 12);
  assert.equal(elementUit(stand, "schakeling05", "def_555").naam, "NE555");
  assert.equal(elementUit(stand, "schakeling05", "weg"), null);
});

test("de index: elementen zonder relaties, met taal, type en map", () => {
  const index = maakIndex(standUitWerkbestand(bibliotheek(), ops));
  assert.deepEqual(index, [
    { profielId: "schakeling05", id: "def_555", naam: "NE555", elementType: "onderdeeldefinitie", mapId: "m1" },
    { profielId: "schakeling05", id: "def_741", naam: "uA741", elementType: "onderdeeldefinitie", mapId: "m2" },
  ]);
});

test("één richting: niet zichzelf en geen kring, ook niet via een ander project", () => {
  const stand = standUitWerkbestand(bibliotheek());
  assert.equal(magGebruiken("werk", stand), null);
  assert.match(magGebruiken("bib", stand), /zichzelf/);
  const metKring = standUitWerkbestand({ ...bibliotheek(), structuur: { gebruikt: { werk: { id: "werk", naam: "Werk" } } } });
  assert.match(magGebruiken("werk", metKring), /kring/);
  const viaAnder = standUitWerkbestand({ ...bibliotheek(), structuur: { gebruikt: { tussen: { id: "tussen", naam: "Tussen" } } } });
  assert.equal(magGebruiken("werk", viaAnder), null, "onbekend wat 'tussen' gebruikt");
  assert.match(magGebruiken("werk", viaAnder, (id) => (id === "tussen" ? { werk: { id: "werk", naam: "Werk" } } : null)), /kring/);
});

test("de regel in het werkproject: laatste stand heet concept", () => {
  const regel = regelVoor(standUitWerkbestand(bibliotheek()));
  assert.deepEqual(regel, { id: "bib", naam: "Bibliotheek", concept: true, bron: "server" });
  assert.equal(beschrijfRegel(regel), "Bibliotheek (laatste stand)");
  assert.equal(beschrijfRegel({ id: "bib", naam: "Bibliotheek", versie: "1.2.0" }), "Bibliotheek 1.2.0");
});

test("structuur.gebruikt reist als patchStructuur en speelt na", () => {
  const voor = { mappen: {}, plaatsing: {}, bundels: {}, gebruikt: {} };
  const na = { ...voor, gebruikt: { bib: { id: "bib", naam: "Bibliotheek", concept: true } } };
  const [op] = structuurNet(voor, na);
  assert.deepEqual(op.args[0].zetGebruikt, na.gebruikt);
  const store = maakStructuurStore();
  store.getState().patchStructuur(op.args[0]);
  assert.deepEqual(store.getState().gebruikt, na.gebruikt);
  store.getState().patchStructuur(structuurNet(na, voor)[0].args[0]);
  assert.deepEqual(store.getState().gebruikt, {});
  assert.deepEqual(structuurNet(na, na), []);
});

test("laden van de server (snapshot, dan operaties in pagina's) en bijhouden bij de regels", async () => {
  useGebruikteProjecten.getState().leeg();
  const gevraagd = [];
  const api = {
    haalProject: async (id) => { gevraagd.push(`project ${id}`); if (id === "stuk") throw new Error("geen toegang"); return { id, naam: "Bibliotheek", tot_volgnummer: 7, inhoud: JSON.stringify(bibliotheek()) }; },
    haalOps: async (id, vanaf) => { gevraagd.push(`ops ${id} ${vanaf}`); return vanaf === 7 ? { ops: ops.slice(0, 2), laatste: 9, meer: true } : { ops: ops.slice(2), laatste: 12, meer: false }; },
  };
  const stand = await laadGebruiktProject("bib", api);
  assert.deepEqual(gevraagd, ["project bib", "ops bib 7", "ops bib 9"]);
  assert.equal(stand.mappen.m2.naam, "Opamps");
  assert.equal(useGebruikteProjecten.getState().projecten.bib.status, "geladen");
  assert.equal(useGebruikteProjecten.getState().projecten.bib.index.length, 2);
  assert.equal(standVanGebruikt("bib"), stand);

  // Bijhouden: al geladen blijft, een fout blijft per project staan, een bestand dat hier niet is ontbreekt.
  gevraagd.length = 0;
  await synchroniseerGebruikt({ bib: { id: "bib", naam: "Bibliotheek" }, stuk: { id: "stuk", naam: "Stuk" }, lokaal: { id: "lokaal", naam: "Lokaal", bron: "bestand" } }, api);
  const p = useGebruikteProjecten.getState().projecten;
  assert.deepEqual(gevraagd, ["project stuk"]);
  assert.deepEqual([p.bib.status, p.stuk.status, p.stuk.fout, p.lokaal.status], ["geladen", "fout", "geen toegang", "ontbreekt"]);
  assert.equal(standVanGebruikt("stuk"), null);
  // Uit een bestand: daarna geladen.
  zetGebruiktUitBestand({ ...bibliotheek(), project: { id: "lokaal", naam: "Lokaal" } });
  assert.equal(useGebruikteProjecten.getState().projecten.lokaal.status, "geladen");
  // Niet meer gebruikt: weg.
  await synchroniseerGebruikt({ bib: { id: "bib", naam: "Bibliotheek" } }, api);
  assert.deepEqual(Object.keys(useGebruikteProjecten.getState().projecten), ["bib"]);
  useGebruikteProjecten.getState().leeg();
});
