import test from "node:test";
import assert from "node:assert/strict";
import { naarGeheelGetal } from "./geheelGetal.js";

test("naarGeheelGetal: tekst en getal worden een geheel getal", () => {
  assert.equal(naarGeheelGetal("5"), 5);
  assert.equal(naarGeheelGetal(" 12 "), 12);
  assert.equal(naarGeheelGetal("-3"), -3);
  assert.equal(naarGeheelGetal(7), 7);
  assert.equal(naarGeheelGetal(7.9), 7);
});

test("naarGeheelGetal: leeg of onleesbaar wordt undefined", () => {
  for (const x of ["", "  ", "abc", "5a", "1.5", "1e3", null, undefined, NaN, Infinity, {}]) {
    assert.equal(naarGeheelGetal(x), undefined, String(x));
  }
});
