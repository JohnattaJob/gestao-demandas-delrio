import { test } from "node:test";
import assert from "node:assert/strict";
import { canOpenSettings, currentProfile } from "../lib/settingsAccess.ts";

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


const admin = { id: "a", active: true, role: "admin" };
test("Auditoria fica oculta enquanto a sessão ou o perfil não estiver confirmado", () => {
  assert.equal(currentProfile(admin), null);
  assert.equal(currentProfile(null, "a"), null);
  assert.equal(currentProfile({...admin, active:false}, "a"), null);
  assert.equal(currentProfile(admin, "a"), admin);
});
test("troca de conta descarta administrador anterior mesmo com permissão de Configurações", () => {
  for (const role of ["gestor", "colaborador"]) {
    const user = { id:"b", role, active:true, settings_access:true };
    const frames = [admin, null, user, admin, user].map(p => currentProfile(p, "b")?.role);
    assert.deepEqual(frames, [undefined, undefined, role, undefined, role]);
  }
});
