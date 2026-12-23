import { Activity, AlertTriangle, CheckCircle2, ClipboardList, Clock3, X } from "lucide-react";
import type { DemandMetrics } from "@/lib/demandMetrics";
import Stat from "@/components/shared/Stat";

export default function DemandSummary({ metrics }: { metrics: DemandMetrics }) {
  return (
    <div className="stats demandSummary">
      <style>{`
        .stats.demandSummary{grid-template-columns:repeat(6,minmax(0,1fr))}
        .demandSummary .statCard{min-width:0;padding:14px;gap:10px}
        .demandSummary .statIcon.gray{background:#f1f1f3;color:#646674}
        @media(max-width:1450px){.stats.demandSummary{grid-template-columns:repeat(3,minmax(0,1fr))}}
        @media(max-width:760px){.stats.demandSummary{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:440px){.demandSummary .statCard{padding:9px;gap:6px}.demandSummary .statIcon{display:none}}
      `}</style>
      <Stat icon={<ClipboardList />} label="Total de demandas" value={metrics.total} tone="blue" />
      <Stat icon={<Clock3 />} label="Recebidas" value={metrics.received} tone="blue" />
      <Stat icon={<Activity />} label="Em andamento" value={metrics.inProgress} tone="violet" />
      <Stat icon={<CheckCircle2 />} label="Concluídas" value={metrics.done} tone="green" />
      <Stat icon={<AlertTriangle />} label="Atrasadas" value={metrics.late} tone="red" />
      <Stat icon={<X />} label="Canceladas" value={metrics.cancelled} tone="gray" />
    </div>
  );
}
