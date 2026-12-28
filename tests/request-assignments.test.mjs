import test from "node:test";
import assert from "node:assert/strict";
import { formAssignments, uniqueAssignments, changeOwner, changeStatus } from "../lib/requestAssignments.ts";
import { byArea, byOwner, summarize } from "../lib/demandMetrics.ts";

const pairs = formAssignments(["criacao","trade"], {criacao:["Rafael","Bianca"],trade:["Rafael"]});
const rows = pairs.map(pair => ({...pair, owner:pair.ownerId, area:pair.areaId, status:"Em execução"}));

test("área repetida aceita pessoas distintas e a mesma pessoa pode atuar em outra área",()=>{
  assert.deepEqual(pairs.map(p=>[p.areaId,p.ownerId]),[["criacao","Rafael"],["criacao","Bianca"],["trade","Rafael"]]);
  assert.ok(uniqueAssignments(pairs));
  assert.ok(!uniqueAssignments([...pairs,pairs[0]]));
  assert.ok(!uniqueAssignments(formAssignments(["criacao"],{})));
  assert.ok(!uniqueAssignments([]));
});

test("concluir uma participação preserva a outra pessoa e a outra área",()=>{
  const after=changeStatus(rows,rows[0],"Concluída");
  assert.deepEqual(after.map(a=>a.status),["Concluída","Em execução","Em execução"]);
  assert.equal(rows[0].status,"Em execução");
});

test("novo responsável começa em Recebida e desfazer a troca recupera o status original",()=>{
  const before=[{...rows[0],status:"Concluída",completedAt:"2026-12-28"}];
  const next=changeOwner(before,"criacao","Bianca","Bianca");
  assert.equal(next.status,"Recebida");
  assert.equal(next.completedAt,null);
  assert.equal(changeOwner(before,"criacao","Rafael","Rafael").completedAt,"2026-12-28");
});

test("uma demanda e uma área com duas pessoas têm indicadores individuais",()=>{
  const today="2026-12-28";
  const tasks=[{due:"2026-12-27",status:"Em execução",area:"criacao",
    areaAssignments:changeStatus(rows.slice(0,2),rows[0],"Concluída")}];
  assert.equal(summarize(tasks,today).total,1);
  assert.equal(byArea(tasks,["criacao"])[0].total,1);
  assert.deepEqual(byOwner(tasks,today).map(m=>[m.name,m.total,m.done,m.late]),
    [["Bianca",1,0,1],["Rafael",1,1,0]]);
});
