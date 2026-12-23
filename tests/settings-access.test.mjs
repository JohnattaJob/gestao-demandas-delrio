import { test } from "node:test";
import assert from "node:assert/strict";
import { canOpenSettings } from "../lib/settingsAccess.ts";

for (const role of ["admin","gestor","colaborador"]) {
  for (const settings_access of [undefined, false, true]) {
    test(role + " / permissão " + settings_access, () => {
      const viewer = { id: "a", active: true, role, settings_access };
      assert.equal(canOpenSettings(viewer,"a"), role==="admin" || settings_access===true);
      assert.equal(canOpenSettings({...viewer,active:false},"a"),false);
      assert.equal(canOpenSettings(viewer,"b"),false);
      assert.equal(canOpenSettings(viewer),false);
    });
  }
}
test("sem perfil",()=>assert.equal(canOpenSettings(null,"a"),false));
