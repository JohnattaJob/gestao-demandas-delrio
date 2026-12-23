import { test } from "node:test";
import assert from "node:assert/strict";
import { createRecoveryGate } from "../lib/passwordRecovery.ts";

const success = async () => ({ error: null });

test("dois envios simultâneos fazem apenas uma chamada", async () => {
  const gate = createRecoveryGate();
  const first = gate.request(success);
  assert.equal(await gate.request(() => assert.fail("envio duplicado")), null);
  assert.equal((await first).status, "sent");
});

test("reenvio liberado somente ao completar 60 segundos", async () => {
  let time = 1000;
  const gate = createRecoveryGate(() => time);
  await gate.request(success);
  assert.equal(gate.remaining(), 60);
  time += 59999;
  assert.equal(gate.remaining(), 1);
  assert.equal(await gate.request(success), null);
  time++;
  assert.equal(gate.remaining(), 0);
  assert.equal((await gate.request(success)).status, "sent");
});

for (const error of [{status:429}, {code:"over_email_send_rate_limit"}, {code:"over_request_rate_limit"}]) {
  test("limite temporário " + (error.code || error.status), async () => {
    const gate = createRecoveryGate(() => 100);
    assert.equal((await gate.request(async () => ({ error }))).status, "limited");
    assert.equal(gate.remaining(), 60);
    assert.equal(await gate.request(success), null);
  });
}

test("falha do servidor ou da rede libera nova tentativa", async () => {
  const gate = createRecoveryGate();
  assert.equal((await gate.request(async () => ({error:{status:500}}))).status, "failed");
  assert.equal((await gate.request(async () => { throw new Error("offline"); })).status, "failed");
  assert.equal(gate.remaining(), 0);
  assert.equal((await gate.request(success)).status, "sent");
});

test("restaura o tempo restante sem renovar o intervalo", async () => {
  let time = 1000;
  const { until } = await createRecoveryGate(() => time).request(success);
  time += 21000;
  const restored = createRecoveryGate(() => time);
  restored.restore(until);
  assert.equal(restored.remaining(), 39);
  assert.equal(await restored.request(success), null);
  time += 40000;
  for (const invalid of [until, NaN, Infinity, time + 60001]) {
    restored.restore(invalid);
    assert.equal(restored.remaining(), 0);
  }
});
