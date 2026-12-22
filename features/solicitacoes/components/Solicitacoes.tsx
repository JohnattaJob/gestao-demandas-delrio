"use client";

import {
  Search,
  Plus,
  CalendarDays,
  X,
} from "lucide-react";

import TaskTable from "@/components/shared/TaskTable";
import Pagination from "@/components/shared/Pagination";
import type { Status, Task } from "@/types";

type RequestUser = [string, string];

type RequestPeriod = "all" | "month" | "30" | "90" | "year" | "custom";

type RequestPagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
};

type SolicitacoesProps = {
  search: string;
  onSearchChange: (value: string) => void;
  requestUserFilter: string;
  onRequestUserFilterChange: (value: string) => void;
  requestStatusFilter: Status | "Todos";
  onRequestStatusFilterChange: (value: Status | "Todos") => void;
  requestStartDate: string;
  onRequestStartDateChange: (value: string) => void;
  requestEndDate: string;
  onRequestEndDateChange: (value: string) => void;
  requestPeriod: RequestPeriod;
  onRequestPeriodChange: (value: RequestPeriod) => void;
  requestOnlyOpen: boolean;
  onRequestOnlyOpenChange: (value: boolean) => void;
  requestUsers: RequestUser[];
  hasUnassigned: boolean;
  filtered: Task[];
  unreadCounts: Record<string, number>;
  onClearFilters: () => void;
  onNewRequest: () => void;
  onSelectTask: (task: Task) => void;
  pagination: RequestPagination;
};

const statuses: Status[] = [
  "Recebida",
  "Em análise",
  "Aguardando aprovação",
  "Em execução",
  "Concluída",
  "Cancelada",
];

const periodOptions: { value: RequestPeriod; label: string }[] = [
  { value: "all", label: "Todo o período" },
  { value: "month", label: "Este mês" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "year", label: "Este ano" },
  { value: "custom", label: "Personalizado" },
];

function formatDate(value: string) {
  if (!value) return "";

  const [year, month, day] = value.split("-");

  if (!year || !month || !day) return value;

  return `${day}/${month}/${year}`;
}

export default function Solicitacoes({
  search,
  onSearchChange,
  requestUserFilter,
  onRequestUserFilterChange,
  requestStatusFilter,
  onRequestStatusFilterChange,
  requestStartDate,
  onRequestStartDateChange,
  requestEndDate,
  onRequestEndDateChange,
  requestPeriod,
  onRequestPeriodChange,
  requestOnlyOpen,
  onRequestOnlyOpenChange,
  requestUsers,
  hasUnassigned,
  filtered,
  unreadCounts,
  onClearFilters,
  onNewRequest,
  onSelectTask,
  pagination,
}: SolicitacoesProps) {
  const periodLabel =
    periodOptions.find((option) => option.value === requestPeriod)?.label ??
    "Todo o período";

  const dateSummary =
    requestPeriod === "all"
      ? "Todas as datas de abertura"
      : requestPeriod === "custom"
        ? `${requestStartDate ? formatDate(requestStartDate) : "Início"} até ${requestEndDate ? formatDate(requestEndDate) : "Fim"}`
        : periodLabel;

  return (
    <>
      <div className="pageHeading">
        <div>
          <p className="eyebrow">GESTÃO OPERACIONAL</p>
          <h1>Demandas</h1>
          <p className="sub">
            Cadastre, distribua e acompanhe as demandas.
          </p>
        </div>

        <button className="primary" onClick={onNewRequest}>
          <Plus size={17} /> Nova demanda
        </button>
      </div>

      <style>{`
  .requestFilterCard {
    padding: 22px 24px;
    margin-bottom: 18px;
    border: 1px solid #e7e8ef;
    background: linear-gradient(135deg,#fff 0%,#fcfbff 100%);
    box-shadow: 0 5px 18px rgba(31,24,55,.035);
  }

  .requestFilterTop {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 20px;
  }

  .requestFilterTitle {
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .requestFilterIcon {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    background: #f2eaff;
    color: #7a1bd8;
    flex: none;
  }

  .requestFilterTitle h3 {
    margin: 0 0 4px;
    font-size: 15px;
    font-weight: 700;
    color: #20202b;
  }

  .requestFilterTitle p {
    margin: 0;
    font-size: 12px;
    color: #858397;
  }

  .requestFilterClear {
    border: 0;
    background: transparent;
    color: #7624c7;
    font-size: 12px;
    font-weight: 700;
    padding: 9px 10px;
    border-radius: 8px;
    cursor: pointer;
    white-space: nowrap;
  }

  .requestFilterClear:hover {
    background: #f5edff;
  }

  .requestFilterGrid {
    display: grid;
    grid-template-columns: minmax(210px,.85fr) minmax(0,1.6fr);
    gap: 22px;
    align-items: start;
  }

  .requestFilterField label,
  .requestFilterSectionLabel {
    display: block;
    margin: 0 0 9px;
    color: #565568;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .035em;
    text-transform: uppercase;
  }

  .requestFilterControl {
    width: 100%;
    height: 43px;
    border: 1px solid #e1e2ea;
    border-radius: 10px;
    background: #fff;
    padding: 0 12px;
    color: #292837;
    font-size: 13px;
    font-weight: 500;
    font-family: inherit;
    outline: none;
    transition: border-color .15s,box-shadow .15s;
    box-sizing: border-box;
  }

  .requestFilterControl:focus {
    border-color: #9b5cdb;
    box-shadow: 0 0 0 3px rgba(122,27,216,.10);
  }

  .requestPeriodOptions {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .requestPeriodButton {
    border: 1px solid #e5e2eb;
    background: #fff;
    color: #686579;
    border-radius: 9px;
    padding: 10px 12px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all .15s;
  }

  .requestPeriodButton:hover {
    border-color: #c7a5e8;
    color: #7022bd;
  }

  .requestPeriodButton.active {
    border-color: #7a1bd8;
    background: #f5edff;
    color: #7020c5;
    box-shadow: inset 0 0 0 1px rgba(122,27,216,.06);
  }

  .requestCustomDates {
    display: grid;
    grid-template-columns: repeat(2,minmax(150px,1fr));
    gap: 12px;
    margin-top: 16px;
    padding: 14px;
    background: #faf8fd;
    border: 1px solid #eee8f5;
    border-radius: 12px;
  }

  .requestCustomDates .requestFilterControl {
    height: 43px;
  }

  .requestSecondaryFilters {
    display: grid;
    grid-template-columns: repeat(3,minmax(0,1fr));
    gap: 14px;
    margin-top: 20px;
    padding-top: 18px;
    border-top: 1px solid #f0edf4;
  }

  .requestFilterSearch {
    position: relative;
  }

  .requestFilterSearch > svg {
    position: absolute;
    left: 13px;
    top: 50%;
    transform: translateY(-50%);
    color: #89869a;
    pointer-events: none;
  }

  .requestFilterSearch .requestFilterControl {
    padding-left: 40px;
  }

  .requestFilterBottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid #f0edf4;
    flex-wrap: wrap;
  }

  .requestFilterSummary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    gap: 12px;
    color: #777487;
    font-size: 12px;
  }

  .requestFilterSummary > span:first-child {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .requestFilterSummary > span:first-child svg {
    color: #777487;
  }

  .requestFilterSummary strong {
    color: #4b3a60;
    font-weight: 700;
  }

  .requestResultCount {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 11px;
    border: 1px solid #eee5f8;
    border-radius: 20px;
    background: #f7f1ff;
    color: #6f5685;
    white-space: nowrap;
  }

  .requestResultCount strong {
    color: #7020bd;
    font-size: 13px;
  }

  .requestOnlyOpenRow {
    display: flex;
    align-items: center;
    margin-top: 16px;
  }

  .requestOnlyOpen {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 10px 13px;
    border: 1px solid #eee5f8;
    border-radius: 10px;
    background: #faf7ff;
    cursor: pointer;
    color: #5e4a70;
    font-size: 12px;
    font-weight: 600;
    transition: border-color .15s,background .15s;
  }

  .requestOnlyOpen:hover {
    border-color: #d9c2ef;
    background: #f6efff;
  }

  .requestOnlyOpen input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: #7a1bd8;
    cursor: pointer;
  }

  @media(max-width:760px) {
    .requestFilterCard {
      padding: 18px;
    }

    .requestFilterGrid {
      grid-template-columns: 1fr;
      gap: 17px;
    }

    .requestFilterTop {
      margin-bottom: 17px;
    }

    .requestPeriodOptions {
      display: grid;
      grid-template-columns: repeat(2,minmax(0,1fr));
    }

    .requestPeriodButton {
      width: 100%;
      white-space: normal;
    }

    .requestSecondaryFilters {
      grid-template-columns: 1fr;
      gap: 14px;
    }

    .requestCustomDates {
      grid-template-columns: 1fr 1fr;
    }

    .requestFilterSummary {
      align-items: flex-start;
    }
  }

  @media(max-width:440px) {
    .requestCustomDates {
      grid-template-columns: 1fr;
    }

    .requestPeriodButton {
      flex: 1 1 calc(50% - 7px);
    }

    .requestFilterTop {
      align-items: flex-start;
    }

    .requestFilterClear {
      padding-right: 0;
    }

    .requestFilterSummary {
      flex-direction: column;
    }
  }
`}</style>

      <section className="panel requestFilterCard">
        <div className="requestFilterTop">
          <div className="requestFilterTitle">
            <span className="requestFilterIcon">
              <CalendarDays size={19} />
            </span>

            <div>
              <h3>Filtros das demandas</h3>
              <p>
                Defina o período de abertura e refine os resultados.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="requestFilterClear"
            onClick={onClearFilters}
          >
            <X size={14} />
            Limpar filtros
          </button>
        </div>

        <div className="requestFilterGrid">
  <div className="requestFilterField">
    <label htmlFor="request-date-mode">
      Considerar data
    </label>

    <select
      id="request-date-mode"
      className="requestFilterControl"
      value="created"
      aria-label="Considerar data de abertura"
      onChange={() => {}}
    >
      <option value="created">Data de abertura</option>
    </select>
  </div>

  <div>
    <span className="requestFilterSectionLabel">
      Período de análise
    </span>

    <div className="requestPeriodOptions">
      {periodOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`requestPeriodButton ${requestPeriod === option.value ? "active" : ""}`}
          aria-pressed={requestPeriod === option.value}
          onClick={() => onRequestPeriodChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  </div>
</div>

{requestPeriod === "custom" && (
  <div className="requestCustomDates">
    <div className="requestFilterField">
      <label htmlFor="request-start-date">
        Data inicial
      </label>

      <input
        id="request-start-date"
        type="date"
        className="requestFilterControl"
        value={requestStartDate}
        max={requestEndDate || undefined}
        onChange={(event) =>
          onRequestStartDateChange(event.target.value)
        }
      />
    </div>

    <div className="requestFilterField">
      <label htmlFor="request-end-date">
        Data final
      </label>

      <input
        id="request-end-date"
        type="date"
        className="requestFilterControl"
        value={requestEndDate}
        min={requestStartDate || undefined}
        onChange={(event) =>
          onRequestEndDateChange(event.target.value)
        }
      />
    </div>
  </div>
)}
<div className="requestSecondaryFilters">
          <div className="requestFilterField">
            <label htmlFor="request-search">
              Buscar demandas
            </label>

            <div className="requestFilterSearch">
              <Search size={16} />

              <input
                id="request-search"
                className="requestFilterControl"
                placeholder="Título, área, responsável ou status..."
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </div>
          </div>

          <div className="requestFilterField">
            <label htmlFor="request-user-filter">
              Responsável
            </label>

            <select
              id="request-user-filter"
              className="requestFilterControl"
              value={requestUserFilter}
              onChange={(event) =>
                onRequestUserFilterChange(event.target.value)
              }
            >
              <option value="Todos">Todos os usuários</option>

              {requestUsers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}

              {hasUnassigned && (
                <option value="Sem responsável">
                  Sem responsável
                </option>
              )}
            </select>
          </div>

          <div className="requestFilterField">
            <label htmlFor="request-status-filter">
              Status
            </label>

            <select
              id="request-status-filter"
              className="requestFilterControl"
              value={requestStatusFilter}
              onChange={(event) =>
                onRequestStatusFilterChange(
                  event.target.value as Status | "Todos"
                )
              }
            >
              <option value="Todos">Todos os status</option>

              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="requestOnlyOpenRow">
          <label
            htmlFor="request-only-open"
            className="requestOnlyOpen"
          >
            <input
              id="request-only-open"
              type="checkbox"
              checked={requestOnlyOpen}
              onChange={(event) =>
                onRequestOnlyOpenChange(event.target.checked)
              }
            />
            Somente demandas em aberto
          </label>
        </div>

        <div className="requestFilterBottom">
          <div className="requestFilterSummary">
            <span>
              <CalendarDays size={14} />
              Critério: <strong>{dateSummary}</strong>
            </span>

            <span className="requestResultCount">
              <strong>{filtered.length}</strong>
              {filtered.length === 1 ? "demanda" : "demandas"} no resultado
            </span>
          </div>
        </div>
      </section>

      <div className="panel">
        <TaskTable
          tasks={filtered.slice(
            (pagination.page - 1) * pagination.pageSize,
            pagination.page * pagination.pageSize
          )}
          onSelect={onSelectTask}
          unreadCounts={unreadCounts}
        />

        <Pagination {...pagination} />
      </div>
    </>
  );
}