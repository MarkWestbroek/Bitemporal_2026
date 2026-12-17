import test from "node:test";
import assert from "node:assert/strict";
import { beginThema } from "./useUIStore.js";

const opslag = (begin = {}) => {
  const m = new Map(Object.entries(begin));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test("een nieuw account begint licht, en blijft licht als de Studio daarna haar eigen stand bewaart", () => {
  const o = opslag();
  assert.equal(beginThema(o), "light");
  o.setItem("studio-shell", "{}");
  assert.equal(beginThema(o), "light");
});

test("een gemaakte keuze gaat voor", () => {
  assert.equal(beginThema(opslag({ "ide-theme": "dark" })), "dark");
  assert.equal(beginThema(opslag({ "ide-theme": "light", "studio-shell": "{}" })), "light");
});

test("wie de Studio al gebruikte zonder te kiezen, houdt donker", () => {
  const o = opslag({ "studio-shell": "{}" });
  assert.equal(beginThema(o), "dark");
  assert.equal(o.getItem("ide-theme"), "dark");
});

test("zonder opslag (geblokkeerd): licht", () => {
  assert.equal(beginThema(undefined), "light");
});
