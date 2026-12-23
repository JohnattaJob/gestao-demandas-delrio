import test from "node:test";
import assert from "node:assert/strict";
import { groupDeliveries, deliveryTeams, deliveryDeadline } from "../features/cronograma/agenda.ts";

test("agenda agrupa a página sem alterar ordem, referências ou itens sem prazo", () => {
  const tasks = ["2026-12-15","2026-12-15","2026-12-21",null,""].map((due,id)=>({due,id}));
  const groups = groupDeliveries(tasks);
  assert.deepEqual(groups.map(([day,rows])=>[day,rows.length]), [["2026-12-15",2],["2026-12-21",1],["",2]]);
  groups.flatMap(([,rows])=>rows).forEach((task,i)=>assert.equal(task,tasks[i]));
  assert.deepEqual(groupDeliveries([]),[]);
});

test("agenda vincula áreas aos responsáveis e preserva o responsável principal sem vínculos", () => {
  const a = {ownerId:"1",owner:"Ana",area:"Criação"};
  assert.deepEqual(deliveryTeams({...a,areaAssignments:[a,{...a,area:"Social Media"},{...a,ownerId:"2",owner:"João"}]}),[
    {id:"1",owner:"Ana",areas:"Criação · Social Media"},
    {id:"2",owner:"João",areas:"Criação"}
  ]);
  assert.deepEqual(deliveryTeams({...a,areaAssignments:[]}), [{id:"1",owner:"Ana",areas:"Criação"}]);
});

test("prazos da agenda usam dias de calendário inclusive na virada do ano", () => {
  const deadline = (due,status="Em execução") => deliveryDeadline({due,status},"2026-12-31");
  assert.equal(deadline("2026-12-29").text,"2 dias de atraso");
  assert.equal(deadline("2026-12-30").text,"1 dia de atraso");
  assert.equal(deadline("2026-12-31").text,"Vence hoje");
  assert.equal(deadline("2027-01-01").text,"Amanhã");
  assert.equal(deadline("2027-01-02").text,"Em 2 dias");
  assert.equal(deadline(null),null);
  for (const status of ["Concluída","Cancelada"]) assert.equal(deadline("2026-12-29",status),null);
});
