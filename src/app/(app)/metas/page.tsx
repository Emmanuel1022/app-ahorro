import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Target } from "lucide-react";
import { Amount } from "@/components/privacy";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { d } from "@/lib/money";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import { GoalCard } from "@/modules/goals/goal-card";
import { listGoals } from "@/modules/goals/queries";
import type { GoalRow } from "@/modules/goals/types";
import { findRate } from "@/server/services/fx";

export const metadata: Metadata = { title: "Metas de ahorro" };

const PRIORITY_RANK = { alta: 0, media: 1, baja: 2 } as const;

export default async function GoalsPage() {
  const [goals, accounts, settings, rates] = await Promise.all([listGoals(), listAccounts(), getProfileSettings(), listExchangeRates()]);
  const today = todayIso(settings.timeZone);
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const inProgress = goals
    .filter((g) => g.status === "activa" || g.status === "pausada")
    .sort((a, b) => Number(a.status === "pausada") - Number(b.status === "pausada") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.name.localeCompare(b.name, "es"));
  const done = goals.filter((g) => g.status === "completada");
  const cancelled = goals.filter((g) => g.status === "cancelada");

  // Total apartado (metas no canceladas) en la moneda principal
  let total = d(0);
  const missing = new Set<string>();
  for (const g of [...inProgress, ...done]) {
    const r = findRate(rates, g.currency, settings.baseCurrency, today);
    if (r) total = total.plus(d(g.saved).times(r.rate));
    else missing.add(g.currency);
  }

  const accountText = (g: GoalRow) => {
    const a = g.accountId ? accById.get(g.accountId) : undefined;
    return a ? `${a.bankName} · ${a.name}` : undefined;
  };
  const list = (items: GoalRow[], label: string) => (
    <Card>
      <ul aria-label={label} className="divide-y divide-border">
        {items.map((g) => (
          <GoalCard key={g.id} goal={g} accountText={accountText(g)} today={today} />
        ))}
      </ul>
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Metas de ahorro"
        description="Aparta dinero para tus objetivos. Los aportes no mueven dinero ni cambian tus saldos."
        actions={
          <Link href="/metas/nueva" className={buttonClasses("primary")}>
            <Plus className="h-4 w-4" aria-hidden />
            Nueva meta
          </Link>
        }
      />

      {goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Aún no hay metas"
          description="Define una meta con monto objetivo y fecha, y registra aportes para ver tu avance."
          action={
            <Link href="/metas/nueva" className={buttonClasses("primary")}>
              Crear meta
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <Card aria-label="Total apartado" role="group">
            <CardHeader>
              <CardTitle>Total apartado</CardTitle>
            </CardHeader>
            <CardContent>
              <Amount value={total.toFixed(2)} currency={settings.baseCurrency} className="text-2xl font-semibold" />
              <p className="mt-1 text-xs text-muted">
                {inProgress.length} {inProgress.length === 1 ? "meta en curso" : "metas en curso"}
                {missing.size > 0 ? ` · Sin tipo de cambio para ${[...missing].join(", ")}: no se suma` : ""}
              </p>
            </CardContent>
          </Card>

          {inProgress.length > 0 && (
            <section aria-labelledby="en-curso" className="space-y-2">
              <h2 id="en-curso" className="text-sm font-semibold text-muted">
                En curso
              </h2>
              {list(inProgress, "Metas en curso")}
            </section>
          )}
          {done.length > 0 && (
            <section aria-labelledby="completadas" className="space-y-2">
              <h2 id="completadas" className="text-sm font-semibold text-muted">
                Completadas
              </h2>
              {list(done, "Metas completadas")}
            </section>
          )}
          {cancelled.length > 0 && (
            <details className="space-y-2">
              <summary className="cursor-pointer text-sm font-semibold text-muted">Canceladas ({cancelled.length})</summary>
              <div className="mt-2">{list(cancelled, "Metas canceladas")}</div>
            </details>
          )}
        </div>
      )}
    </>
  );
}
