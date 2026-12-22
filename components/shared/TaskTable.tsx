"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, MessageCircle } from "lucide-react";
import type { Task } from "@/types";
import StatusBadge from "@/components/ui/StatusBadge";

const dateInBrazil = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function isOverdue({ due, status }: Pick<Task, "due" | "status">, today: string) {
  return status !== "Concluída" && status !== "Cancelada" &&
    /^\d{4}-\d{2}-\d{2}$/.test(due) && due < today;
}

type TaskTableProps = {
  tasks: Task[];
  onSelect: (task: Task) => void;
  unreadCounts?: Record<string, number>;
};

export default function TaskTable({
  tasks,
  onSelect,
  unreadCounts = {},
}: TaskTableProps) {
  const [today, setToday] = useState("");

  useEffect(() => {
    const refresh = () => setToday(dateInBrazil.format(new Date()));
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  if (!tasks.length) {
    return (
      <div className="emptyTable">
        Nenhuma solicitação cadastrada no Supabase.
      </div>
    );
  }

  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            <th>Solicitação</th>
            <th>Áreas</th>
            <th>Responsáveis</th>
            <th>Prioridade</th>
            <th>Prazo</th>
            <th>Status geral</th>
          </tr>
        </thead>

        <tbody>
          {tasks.map((task) => (
            <tr key={task.id} onClick={() => onSelect(task)}>
              <td>
                <b>#{task.protocol}</b>
                <span>{task.title}</span>

                {(unreadCounts[task.id] || 0) > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      marginTop: 5,
                      padding: "4px 8px",
                      borderRadius: 20,
                      background: "#f2e8ff",
                      color: "#7020c5",
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    <MessageCircle size={11} />
                    {unreadCounts[task.id]} não lida(s)
                  </span>
                )}
              </td>

              <td>
                {task.areaAssignments.map((assignment) => assignment.area).join(" · ") || task.area}
              </td>

              <td>
                {task.areaAssignments.map((assignment) => assignment.owner).join(" · ") || task.owner}
              </td>

              <td>
                <span className={`priority ${task.priority.toLowerCase()}`}>
                  {task.priority}
                </span>
              </td>

              <td>
                {task.due ? task.due.split("-").reverse().join("/") : "—"}
                {isOverdue(task, today) && (
                  <span
                    style={{
                      display: "flex",
                      width: "fit-content",
                      alignItems: "center",
                      gap: 4,
                      marginTop: 4,
                      padding: "3px 7px",
                      borderRadius: 12,
                      background: "#fff0ee",
                      color: "#b42318",
                      fontSize: 11,
                      fontWeight: 700,
                      lineHeight: 1.3,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <AlertTriangle size={12} aria-hidden="true" />
                    Em atraso
                  </span>
                )}
              </td>

              <td>
                <StatusBadge status={task.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
