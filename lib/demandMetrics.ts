import type { Task, Status } from "../types/index";

export function emptyMetrics() {
  return { total: 0, received: 0, inProgress: 0, done: 0, late: 0, cancelled: 0 };
}

export type DemandMetrics = ReturnType<typeof emptyMetrics>;
export type OwnerMetrics = DemandMetrics & { id: string; name: string };

// A data do prazo é inclusiva. Uma demanda encerrada mantém o resultado final.
export function category(status: Status, due: string, today: string) {
  if (status === "Concluída") return "done";
  if (status === "Cancelada") return "cancelled";
  if (due && due < today) return "late";
  return status === "Recebida" ? "received" : "inProgress";
}

function count(row: DemandMetrics, status: Status, due: string, today: string) {
  row.total++;
  row[category(status, due, today)]++;
}

export function summarize(tasks: Pick<Task, "status" | "due">[], today: string) {
  const row = emptyMetrics();
  for (const task of tasks) count(row, task.status, task.due, today);
  return row;
}

// Para a mesma pessoa e demanda, priorizar áreas abertas. Entre as encerradas,
// basta uma concluída para que o resultado não seja inteiramente cancelado.
const priority: Record<Status, number> = {
  "Cancelada": 0, "Concluída": 1, "Recebida": 2, "Aguardando aprovação": 3,
  "Em análise": 4, "Em execução": 5
};

export function byOwner(tasks: Pick<Task, "areaAssignments" | "due">[], today: string,
  includeUnassigned = false) {
  const rows = new Map<string, OwnerMetrics>();
  for (const task of tasks) {
    const statuses = new Map<string, Status>();
    for (const a of task.areaAssignments) {
      if (!a.ownerId && !includeUnassigned) continue;
      const id = a.ownerId || "unassigned";
      if (!rows.has(id)) rows.set(id, {
        id, name: a.ownerId ? a.owner : "Sem responsável", ...emptyMetrics()
      });
      const prev = statuses.get(id);
      if (!prev || priority[a.status] > priority[prev]) statuses.set(id, a.status);
    }
    for (const [id, status] of statuses) count(rows.get(id)!, status, task.due, today);
  }
  return [...rows.values()].sort((a,b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
}

// O chamador seleciona as demandas abertas (Dashboard) ou todo o resultado
// filtrado (Relatórios). Uma mesma demanda soma no máximo uma vez por área.
export function byArea(tasks: Pick<Task, "area" | "areaAssignments">[], names: string[]) {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    const areas = new Set(task.areaAssignments.map(a => a.area).filter(Boolean));
    if (!areas.size && task.area) areas.add(task.area);
    for (const area of areas) counts.set(area, (counts.get(area) ?? 0) + 1);
  }
  return names.map(name => ({ name, total: counts.get(name) ?? 0 }));
}
