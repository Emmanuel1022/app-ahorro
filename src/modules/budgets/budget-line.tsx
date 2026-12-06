import { AlertTriangle, CircleAlert } from "lucide-react";
import { Amount } from "@/components/privacy";
import { cn } from "@/lib/utils";
import type { BudgetLine } from "./compute";

/** Estado del presupuesto con icono y texto (nunca solo color). */
export function BudgetLevelLabel({ level }: { level: BudgetLine["level"] }) {
  if (level === "exceeded")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-expense">
        <CircleAlert className="h-3.5 w-3.5" aria-hidden />
        Excedido
      </span>
    );
  if (level === "warning")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
        Cerca del límite
      </span>
    );
  return null;
}

export function BudgetBar({ line, label }: { line: BudgetLine; label: string }) {
  const pct = Math.min(100, line.pct.toNumber());
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="h-2.5 rounded-full bg-surface-muted">
      <div
        className={cn("h-2.5 rounded-full", line.level === "exceeded" ? "bg-expense" : line.level === "warning" ? "bg-warning" : "bg-primary")}
        style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }}
      />
    </div>
  );
}

export function BudgetFigures({ line }: { line: BudgetLine }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
      <span>
        <Amount value={line.spent.toFixed(2)} currency={line.currency} className="font-semibold" />
        <span className="text-muted"> de </span>
        <Amount value={line.budgeted.toFixed(2)} currency={line.currency} />
        <span className="text-muted"> · {line.pct.toFixed(0)} %</span>
      </span>
      {line.available.isNegative() ? (
        <span className="text-xs text-expense">
          Te pasaste por <Amount value={line.available.abs().toFixed(2)} currency={line.currency} />
        </span>
      ) : (
        <span className="text-xs text-muted">
          Disponible <Amount value={line.available.toFixed(2)} currency={line.currency} className="font-medium text-foreground" />
        </span>
      )}
    </div>
  );
}
