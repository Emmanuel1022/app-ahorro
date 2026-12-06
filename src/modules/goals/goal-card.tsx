import Link from "next/link";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { goalProgress, monthlyPlan, PRIORITIES } from "./progress";
import type { GoalRow } from "./types";

/** Barra de avance: nunca pasa de 100 %; al llegar a la meta se pone verde. */
export function ProgressBar({ pct, reached, label }: { pct: number; reached: boolean; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="h-2.5 rounded-full bg-surface-muted">
      <div className={cn("h-2.5 rounded-full", reached ? "bg-income" : "bg-primary")} style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }} />
    </div>
  );
}

export function GoalPlan({ goal, today }: { goal: GoalRow; today: string }) {
  const p = goalProgress(goal.saved, goal.target);
  const plan = goal.status === "activa" || goal.status === "pausada" ? monthlyPlan(p, goal.targetDate, today) : null;
  if (p.reached && goal.status !== "completada" && goal.status !== "cancelada")
    return <p className="text-xs font-medium text-income">¡Llegaste al objetivo! Puedes marcarla como completada.</p>;
  if (!plan) return goal.targetDate ? <p className="text-xs text-muted">Fecha objetivo: {formatDate(goal.targetDate)}</p> : null;
  if ("overdue" in plan) return <p className="text-xs text-warning">La fecha objetivo ({formatDate(goal.targetDate!)}) ya pasó.</p>;
  return (
    <p className="text-xs text-muted">
      Aparta <Amount value={plan.perMonth.toFixed(2)} currency={goal.currency} className="font-medium text-foreground" /> al mes para llegar el{" "}
      {formatDate(goal.targetDate!)}.
    </p>
  );
}

export function GoalCard({ goal, accountText, today }: { goal: GoalRow; accountText?: string; today: string }) {
  const p = goalProgress(goal.saved, goal.target);
  const priority = PRIORITIES.find((x) => x.value === goal.priority)?.label;
  return (
    <li aria-label={goal.name} className="space-y-2.5 px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/metas/${goal.id}`} className="font-medium hover:underline">
          {goal.name}
        </Link>
        {goal.status === "activa" && <Badge tone="muted">Prioridad {priority?.toLowerCase()}</Badge>}
        {goal.status === "pausada" && <Badge tone="warning">Pausada</Badge>}
        {goal.status === "completada" && <Badge tone="income">Completada</Badge>}
        {goal.status === "cancelada" && <Badge tone="muted">Cancelada</Badge>}
        <span className="ml-auto text-sm text-muted tabular">{p.pct.toFixed(1).replace(".", ",")} %</span>
      </div>
      <ProgressBar pct={p.barPct} reached={p.reached} label={`Avance de ${goal.name}`} />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span>
          <Amount value={p.saved.toFixed(2)} currency={goal.currency} className="font-semibold" />
          <span className="text-muted"> de </span>
          <Amount value={p.target.toFixed(2)} currency={goal.currency} />
        </span>
        {accountText && <span className="text-xs text-muted">{accountText}</span>}
      </div>
      <GoalPlan goal={goal} today={today} />
    </li>
  );
}
