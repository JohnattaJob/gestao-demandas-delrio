import test from "node:test";
import assert from "node:assert/strict";
import { byArea, byOwner, summarize, category, emptyMetrics } from "../lib/demandMetrics.ts";

const today = "2026-12-23", past = "2026-12-22";
const assignment = (ownerId, status) => ({ ownerId, owner: ownerId, status });
function totals(row) {
  const counts = [row.received, row.inProgress, row.done, row.late, row.cancelled];
  assert.equal(counts.reduce((a,b)=>a+b,0),row.total);
  return [row.total,...counts];
}

test("11 demandas e 4 compartilhadas fecham por pessoa e no geral", () => {
  const tasks = [
    ...[23,24].map(id=>({id,status:"Concluída",due:past})),
    ...[25,26].map(id=>({id,status:"Em execução",due:today})),
    ...[27,28,32].map(id=>({id,status:"Recebida",due:today})),
    ...[31,33,34,35].map(id=>({id,status:"Em execução",due:past}))
  ].map(t=>({...t,areaAssignments:[assignment("A",t.status),
    ...(t.id>=32 ? [assignment("B",t.status)] : [])]}));
  const [a,b]=byOwner(tasks,today);
  assert.deepEqual(totals(a),[11,3,2,2,4,0]);
  assert.deepEqual(totals(b),[4,1,0,0,3,0]);
  assert.deepEqual(totals(summarize(tasks,today)),totals(a));
});

test("prazo inclusivo e atraso exclusivo em todas as etapas abertas",()=>{
  for(const status of ["Recebida","Em análise","Aguardando aprovação","Em execução"]) {
    assert.equal(category(status,past,today),"late");
    for(const due of [today,"2026-12-24",""]) {
      assert.equal(category(status,due,today),status==="Recebida"?"received":"inProgress");
    }
  }
});

test("encerradas nunca estão atrasadas",()=>{
  assert.deepEqual(totals(summarize(["Cancelada","Concluída"].map(status=>({status,due:past})),today)),[2,0,0,1,0,1]);
});

test("duas áreas da mesma pessoa contam uma vez, independentemente da ordem",()=>{
  for(const [statuses,expected] of [
    [["Concluída","Recebida"],"received"],
    [["Recebida","Em análise"],"inProgress"],
    [["Cancelada","Concluída"],"done"],
    [["Cancelada","Cancelada"],"cancelled"]
  ]) {
    for(const order of [statuses,[...statuses].reverse()]) {
      const [row]=byOwner([{due:today,areaAssignments:order.map(s=>assignment("A",s))}],today);
      assert.equal(row.total,1);
      assert.equal(row[expected],1);
    }
  }
});

test("sem responsável fica no relatório e não cria um colaborador",()=>{
  const tasks=[{due:past,areaAssignments:[assignment(null,"Recebida")]}];
  assert.deepEqual(byOwner(tasks,today),[]);
  assert.deepEqual(totals(byOwner(tasks,today,true)[0]),[1,0,0,0,1,0]);
  assert.deepEqual(summarize([],today),emptyMetrics());
});

test("uma demanda compartilhada soma uma vez no geral e uma em cada área", () => {
  const names = ["Criação", "Trade Marketing", "Eventos"];
  const task = {area: names[0], status: "Recebida", due: today,
    areaAssignments: [{area:names[0]}, {area:names[1]}, {area:names[1]}]};
  assert.equal(summarize([task], today).total, 1);
  assert.deepEqual(byArea([task], names).map(row=>row.total), [1,1,0]);
});

test("sem vínculos de área, usa a área principal e preserva a ordem do painel", () => {
  const rows = byArea([{area:"Trade Marketing", areaAssignments:[]}], ["Criação","Trade Marketing"]);
  assert.deepEqual(rows, [{name:"Criação",total:0},{name:"Trade Marketing",total:1}]);
});
