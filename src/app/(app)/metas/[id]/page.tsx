import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, Pencil } from "lucide-react";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, todayIso } from "@/lib/dates";
import { d } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getProfileSettings, listAccounts } from "@/modules/accounts/queries";
import { ContributionForm, ContributionVoidButton, GoalStatusButton } from "@/modules/goals/contribution-form";
import { GoalPlan, ProgressBar } from "@/modules/goals/goal-card";
import { goalProgress, overcommitted, PRIORITIES } from "@/modules/goals/progress";
import { getGoal, listContributions, listGoals } from "@/modules/goals/queries";

export const metadata: Metadata = { title: "Meta de ahorro" };

const STATUS_LABEL = { activa: "Activa", pausada: "Pausada", completada: "Completada", cancelada: "Cancelada" } as const;

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const goal = await getGoal(id);
  if (!goal) notFound();
  const [contributions, settings, accounts, allGoals] = await Promise.all([listContributions(id), getProfileSettings(), listAccounts(), listGoals()]);
  const today = todayIso(settings.timeZone);
  const p = goalProgress(goal.saved, goal.target);
  const account = goal.accountId ? accounts.find((a) => a.id === goal.accountId) : undefined;
  const open = goal.status === "activa" || goal.status === "pausada";

  // ¿Lo apartado para metas de esta cuenta supera su saldo?
  const savedInAccount = allGoals
    .filter((g) => g.accountId && g.accountId === goal.accountId && g.status !== "cancelada")
    .reduce((s, g) => s.plus(g.saved), d(0));
  const excess = account ? overcommitted(savedInAccount, account.balance) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={goal.name}
        description={goal.description ?? undefined}
        actions={
          <Link href={`/metas/${goal.id}/editar`} className={buttonClasses("secondary")}>
            <Pencil className="h-4 w-4" aria-hidden />
            Editar
          </Link>
        }
      />

      <Card>
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={goal.status === "completada" ? "income" : goal.status === "pausada" ? "warning" : "muted"}>{STATUS_LABEL[goal.status]}</Badge>
            <Badge tone="muted">Prioridad {PRIORITIES.find((x) => x.value === goal.priority)?.label.toLowerCase()}</Badge>
            {account && <span className="text-xs text-muted">{`${account.bankName} · ${account.name}`}</span>}
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p>
              <Amount value={p.saved.toFixed(2)} currency={goal.currency} className="text-2xl font-semibold" />
              <span className="text-muted"> de </span>
              <Amount value={p.target.toFixed(2)} currency={goal.currency} className="font-medium" />
            </p>
            <span className="text-sm text-muted tabular">{p.pct.toFixed(1).replace(".", ",")} %</span>
          </div>
          <ProgressBar pct={p.barPct} reached={p.reached} label={`Avance de ${goal.name}`} />
          {!p.reached && (
            <p className="text-sm text-muted">
              Faltan <Amount value={p.remaining.toFixed(2)} currency={goal.currency} className="font-medium text-foreground" />.
            </p>
          )}
          <GoalPlan goal={goal} today={today} />
          {excess && (
            <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning" role="status">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                Lo apartado en metas de esta cuenta supera su saldo por <Amount value={excess.toFixed(2)} currency={goal.currency} />.
              </span>
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {open && p.reached && <GoalStatusButton id={goal.id} status="completada" label="Marcar como completada" variant="primary" />}
            {goal.status === "activa" && <GoalStatusButton id={goal.id} status="pausada" label="Pausar" />}
            {goal.status !== "activa" && <GoalStatusButton id={goal.id} status="activa" label={goal.status === "pausada" ? "Reanudar" : "Reactivar"} />}
            {goal.status !== "cancelada" && <GoalStatusButton id={goal.id} status="cancelada" label="Cancelar meta" variant="ghost" />}
          </div>
        </CardContent>
      </Card>

      {open && (
        <Card>
          <CardHeader>
            <CardTitle>Registrar aporte o retiro</CardTitle>
          </CardHeader>
          <CardContent>
            <ContributionForm goalId={goal.id} currency={goal.currency} today={today} canWithdraw={p.saved.gt(0)} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Historial</CardTitle>
        </CardHeader>
        {contributions.length === 0 ? (
          <CardContent>
            <p className="py-4 text-center text-sm text-muted">Aún no hay aportes.</p>
          </CardContent>
        ) : (
          <ul aria-label="Historial de aportes" className="divide-y divide-border">
            {contributions.map((c) => {
              const voided = c.status === "anulado";
              const label = `${c.kind === "aporte" ? "Aporte" : "Retiro"} del ${formatDate(c.date)}`;
              return (
                <li key={c.id} aria-label={label} className={cn("flex items-center gap-3 px-5 py-3", voided && "opacity-60")}>
                  <div className="min-w-0 flex-1">
                    <p className={cn("font-medium", voided && "line-through")}>
                      {c.kind === "aporte" ? "Aporte" : "Retiro"}
                      {voided && (
                        <Badge tone="warning" className="ml-2">
                          Anulado
                        </Badge>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted">{[formatDate(c.date), c.note].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className={cn("font-semibold", voided && "line-through")}>
                    <span aria-hidden className={c.kind === "aporte" ? "text-income" : "text-expense"}>
                      {c.kind === "aporte" ? "+" : "−"}
                    </span>
                    <Amount value={c.amount} currency={goal.currency} tone={c.kind === "aporte" ? "income" : "expense"} />
                  </span>
                  {open && <ContributionVoidButton goalId={goal.id} id={c.id} voided={voided} label={label} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
