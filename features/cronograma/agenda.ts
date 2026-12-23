import type { Task } from "@/types";

// A página já vem filtrada e ordenada. Não alterar a ordem nem os objetos de detalhe.
export function groupDeliveries(tasks: Task[]) {
  const days = new Map<string, Task[]>();
  for (const task of tasks) {
    const key = task.due || "";
    const rows = days.get(key);
    if (rows) rows.push(task);
    else days.set(key, [task]);
  }
  return Array.from(days.entries());
}

export function deliveryTeams(task: Task) {
  const teams = new Map<string, { owner: string; areas: Set<string> }>();
  for (const link of task.areaAssignments.length ? task.areaAssignments : [task]) {
    const id = link.ownerId || "";
    const team = teams.get(id) ?? { owner: link.owner, areas: new Set<string>() };
    team.areas.add(link.area);
    teams.set(id, team);
  }
  return Array.from(teams, ([id, team]) => ({ id, owner: team.owner, areas: [...team.areas].join(" · ") }));
}

export function deliveryDeadline({ due, status }: Pick<Task, "due" | "status">, today: string) {
  if (!due || status === "Concluída" || status === "Cancelada") return null;
  // Datas ISO sem horário em UTC evitam diferenças de fuso e horário de verão.
  const days = (Date.parse(due) - Date.parse(today)) / 86400000;
  if (!Number.isInteger(days)) return null;
  if (days < 0) return { tone: "late", text: days === -1 ? "1 dia de atraso" : `${-days} dias de atraso` };
  if (days === 0) return { tone: "today", text: "Vence hoje" };
  return { tone: "upcoming", text: days === 1 ? "Amanhã" : `Em ${days} dias` };
}
