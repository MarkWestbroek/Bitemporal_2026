import test from "node:test";
import assert from "node:assert/strict";

import { parseBeleid, VOORBEELD_BELEID } from "../../toegangsspraak/index.js";
import { archimateElementenUit, koppelArchimate, zoekDoel, PROFIELTYPE_ARCHIMATE } from "./archimateKoppeling.js";
import { PROFIELTYPE_TOEGANGSREGELS } from "./adapter.js";

// NB: dat het archimate-profiel de doeltypen kent (business-object,
// business-rol, goal en het toegevoegde constraint) wordt niet hier maar
// door de typeregistry-validatie bij het laden van de app afgedwongen —
// archimate/index.js importeert JSX en is daarmee niet laadbaar in node:test.

test("archimateElementenUit: begrippen → BO/rol, grondslag → Constraint, doel → Goal", () => {
  const { beleid } = parseBeleid(VOORBEELD_BELEID);
  const gewenst = archimateElementenUit(beleid);
  const per = (type) => gewenst.filter((el) => el.elementType === type);
  assert.deepEqual(per("business-rol").map((el) => el.naam), ["schuldhulpverlener"]);
  assert.deepEqual(per("business-object").map((el) => el.naam), ["Inkomensgegevens"]);
  assert.deepEqual(per("constraint").map((el) => el.naam), ["de Wet gemeentelijke schuldhulpverlening"]);
  assert.deepEqual(per("goal").map((el) => el.naam), ["schuldhulpverlening"]);
});

test("koppelArchimate: additief, hergebruikt bestaande elementen en legt de juiste links", () => {
  const { beleid } = parseBeleid(VOORBEELD_BELEID);
  // Het Goal bestaat al in het ArchiMate-model van de gebruiker (andere id).
  const bestaand = [{ id: "am_998", elementType: "goal", naam: "Schuldhulpverlening" }];
  const { toeTeVoegen, links } = koppelArchimate(beleid, bestaand);

  // Goal wordt hergebruikt (case-ongevoelig), de rest toegevoegd.
  assert.ok(!toeTeVoegen.some((el) => el.elementType === "goal"));
  assert.deepEqual(
    toeTeVoegen.map((el) => el.elementType).sort(),
    ["business-object", "business-rol", "constraint"]
  );

  const linkNaar = (elementId) => links.find((l) => l.kolom.elementId === elementId);
  // Doelbinding: policy realiseert het bestaande Goal.
  const doelLink = linkNaar("am_998");
  assert.deepEqual(doelLink.rij, { profielId: PROFIELTYPE_TOEGANGSREGELS, elementId: "trg:policy" });
  assert.equal(doelLink.soort, "realiseert");
  assert.equal(doelLink.kolom.profielId, PROFIELTYPE_ARCHIMATE);
  // Grondslag: policy komt voort uit de Constraint.
  const wetLink = links.find((l) => l.kolom.elementId.startsWith("arch:trg:wet:"));
  assert.equal(wetLink.soort, "komt voort uit");
  assert.equal(wetLink.rij.elementId, "trg:policy");
  // Begrip: het begrip-element komt voort uit het Business object.
  const boLink = links.find((l) => l.kolom.elementId.startsWith("arch:trg:bo:"));
  assert.equal(boLink.rij.elementId, "trg:def:inkomensgegevens");
  assert.equal(boLink.soort, "komt voort uit");
});

test("koppelArchimate: nogmaals koppelen voegt niets dubbel toe", () => {
  const { beleid } = parseBeleid(VOORBEELD_BELEID);
  const eerste = koppelArchimate(beleid, []);
  // Tweede keer: alles bestaat inmiddels (zelfde ids/namen).
  const tweede = koppelArchimate(beleid, eerste.toeTeVoegen);
  assert.deepEqual(tweede.toeTeVoegen, []);
  // De links wijzen naar dezelfde elementen als de eerste keer.
  assert.deepEqual(tweede.links, eerste.links);
});

// ── Het doel is een ArchiMate Goal (besluit Mark 23-11) ──

const U1 = "3f2b8c1e-7a4d-5e6f-9a0b-1c2d3e4f5a6b";
const U2 = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";
const goal = (id, naam, uuid) => ({ id, elementType: "goal", naam, data: uuid ? { uuid } : {} });

test("zoekDoel: op naam gevonden, met de uuid van het Goal", () => {
  const { beleid } = parseBeleid(VOORBEELD_BELEID);
  const r = zoekDoel(beleid, [goal("am_1", " Schuldhulpverlening ", U1), { id: "am_2", elementType: "driver", naam: "schuldhulpverlening" }]);
  assert.equal(r.status, "gevonden");
  assert.deepEqual(r.goal, { id: "am_1", uuid: U1, naam: " Schuldhulpverlening " });
  assert.equal(r.melding, undefined);
});

test("zoekDoel: geen doel, onbekend doel, Goal zonder uuid, meer dan één Goal", () => {
  assert.deepEqual(zoekDoel({ doel: null }, [goal("am_1", "x", U1)]), { status: "geen" });
  const onbekend = zoekDoel({ doel: "schuldhulpverlening" }, [goal("am_1", "armoedebestrijding", U1)]);
  assert.equal(onbekend.status, "onbekend");
  assert.match(onbekend.melding, /staat niet als Goal in het ArchiMate-model/);
  const zonder = zoekDoel({ doel: "schuldhulpverlening" }, [goal("am_1", "schuldhulpverlening")]);
  assert.equal(zonder.status, "gevonden");
  assert.match(zonder.melding, /heeft nog geen uuid/);
  const dubbel = zoekDoel({ doel: "schuldhulpverlening" }, [goal("am_1", "schuldhulpverlening", U1), goal("am_2", "Schuldhulpverlening", U2)]);
  assert.equal(dubbel.status, "meerdere");
  assert.equal(dubbel.kandidaten.length, 2);
});

test("zoekDoel: een uuid in het beleid zoekt op uuid, niet op naam", () => {
  const goals = [goal("am_1", "schuldhulpverlening", U1), goal("am_2", U2.toUpperCase(), null)];
  assert.equal(zoekDoel({ doel: U1.toUpperCase() }, goals).goal.id, "am_1");
  const mis = zoekDoel({ doel: U2 }, goals);
  assert.equal(mis.status, "onbekend");
  assert.match(mis.melding, /geen Goal met die uuid/);
});

test("koppelArchimate: bij meer dan één Goal of een onbekende uuid geen Goal en geen link, wel een melding", () => {
  const { beleid } = parseBeleid(VOORBEELD_BELEID);
  const dubbel = koppelArchimate(beleid, [goal("am_1", "schuldhulpverlening", U1), goal("am_2", "Schuldhulpverlening", U2)]);
  assert.ok(!dubbel.toeTeVoegen.some((el) => el.elementType === "goal"));
  assert.ok(!dubbel.links.some((l) => l.soort === "realiseert"));
  assert.equal(dubbel.meldingen.length, 1);

  const opUuid = koppelArchimate({ ...beleid, doel: U2 }, [goal("am_1", "schuldhulpverlening", U1)]);
  assert.ok(!opUuid.toeTeVoegen.some((el) => el.elementType === "goal"));
  assert.equal(opUuid.meldingen.length, 1);

  // Een uuid die wel bestaat: het Goal wordt hergebruikt.
  const raak = koppelArchimate({ ...beleid, doel: U1 }, [goal("am_1", "schuldhulpverlening", U1)]);
  assert.equal(raak.links.find((l) => l.soort === "realiseert").kolom.elementId, "am_1");
  assert.deepEqual(raak.meldingen, []);

  // Een onbekende naam: het Goal komt erbij, zoals voorheen.
  const nieuw = koppelArchimate(beleid, []);
  assert.ok(nieuw.toeTeVoegen.some((el) => el.elementType === "goal"));
  assert.deepEqual(nieuw.meldingen, []);
});
