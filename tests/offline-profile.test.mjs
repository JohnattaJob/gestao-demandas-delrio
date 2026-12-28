import test from "node:test";
import assert from "node:assert/strict";
import { offlineProfileArgs } from "../lib/offlineProfile.ts";

test("sem login envia somente nome, áreas e situação", () => {
  assert.deepEqual(offlineProfileArgs("  Ana Silva  ", ["a","b"], true), {
    p_name: "Ana Silva", p_areas: ["a","b"], p_active: true
  });
  assert.equal(offlineProfileArgs("Ana Silva", ["a"], false).p_active, false);
});
test("nome inválido não é enviado", () => {
  for (const name of ["   ","a","A".repeat(101),"A<B","A\nB"])
    assert.throws(() => offlineProfileArgs(name, ["a"], true));
});
test("cadastro exige áreas válidas sem repetição", () => {
  for (const areas of [[],[""],["a","a"]])
    assert.throws(() => offlineProfileArgs("Ana Silva", areas, true));
});
