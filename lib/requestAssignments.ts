import type { AreaAssignment } from "../types/index";

type Pair = Pick<AreaAssignment, "areaId" | "ownerId">;

export function assignmentKey(row: Pair) {
  return row.areaId + ":" + row.ownerId;
}

export function uniqueAssignments(rows: Pair[]) {
  return rows.length > 0 && rows.every(row => row.areaId && row.ownerId)
    && new Set(rows.map(assignmentKey)).size === rows.length;
}

export function formAssignments(areas: string[], owners: Record<string, string[]>) {
  return areas.flatMap(areaId =>
    (owners[areaId]?.length ? owners[areaId] : [""]).map(ownerId => ({ areaId, ownerId }))
  );
}

export function changeOwner(original: AreaAssignment[], areaId: string, ownerId: string, owner: string): Pick<AreaAssignment,"ownerId"|"owner"|"status"|"completedAt"> {
  const previous = original.find(a => a.areaId === areaId && a.ownerId === ownerId);
  return { ownerId, owner, status: previous?.status ?? "Recebida", completedAt: previous?.completedAt ?? null };
}

export function changeStatus(rows: AreaAssignment[], target: Pair, status: AreaAssignment["status"]) {
  return rows.map(row => assignmentKey(row) === assignmentKey(target) ? { ...row, status } : row);
}
