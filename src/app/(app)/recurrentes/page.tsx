import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, todayIso } from "@/lib/dates";
import { d } from "@/lib/money";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import { listCategories } from "@/modules/categories/queries";
import { categoryLabel } from "@/modules/categories/types";
import { listPendingOccurrences, listRules } from "@/modules/recurring/queries";
import { PendingOccurrenceForm, RuleActiveButton } from "@/modules/recurring/rule-actions";
import { frequencyLabel, isFinished, monthlyEquivalent } from "@/modules/recurring/schedule";
import { syncRecurring } from "@/modules/recurring/sync";
import type { RecurringRule } from "@/modules/recurring/types";
import { findRate } from "@/server/services/fx";

export const metadata: Metadata = { title: "Movimientos recurrentes" };

export default async function RecurringPage() {
  await syncRecurring();
  const [rules, pending, accounts, categories, settings, rates] = await Promise.all([
    listRules(),
    listPendingOccurrences(),
    listAccounts(),
    listCategories(),
    getProfileSettings(),
    listExchangeRates(),
  ]);
  const today = todayIso(settings.timeZone);
  const base = settings.baseCurrency;
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  const currencyOf = (r: RecurringRule) => accById.get(r.accountId)?.currency ?? base;

  const running = rules.filter((r) => r.active && !isFinished(r));
  const stopped = rules.filter((r) => !r.active || isFinished(r));

  // Ingresos y gastos fijos al mes, en la moneda principal
  let income = d(0);
  let expense = d(0);
  const missing = new Set<string>();
  for (const r of running) {
    const cur = currencyOf(r);
    const rate = findRate(rates, cur, base, today);
    if (!rate) {
      missing.add(cur);
      continue;
    }
    const monthly = monthlyEquivalent(r.amount, r.frequency).times(rate.rate);
    if (r.kind === "ingreso") income = income.plus(monthly);
    else expense = expense.plus(monthly);
  }

  const newLink = (
    <Link href="/recurrentes/nueva" className={buttonClasses("primary")}>
      <Plus className="h-4 w-4" aria-hidden />
      Nuevo recurrente
    </Link>
  );

  const ruleItem = (r: RecurringRule) => {
    const acc = accById.get(r.accountId);
    const paused = !r.active;
    const finished = isFinished(r);
    return (
      <li key={r.id} aria-label={r.description} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{r.description}</span>
            <Badge tone="muted">{r.mode === "automatico" ? "Automático" : "Con confirmación"}</Badge>
            {paused && <Badge tone="warning">Pausado</Badge>}
            {!paused && finished && <Badge tone="muted">Finalizado</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {frequencyLabel(r.frequency)} · {acc ? `${acc.bankName} · ${acc.name}` : "Cuenta"} · {categoryLabel(catById.get(r.categoryId), catById)}
          </p>
          {!paused && !finished && <p className="mt-0.5 text-xs text-muted">Próxima: {formatDate(r.nextDate)}</p>}
          {r.endDate && <p className="mt-0.5 text-xs text-muted">Hasta el {formatDate(r.endDate)}</p>}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <Amount
            value={r.kind === "ingreso" ? r.amount : d(r.amount).neg()}
            currency={currencyOf(r)}
            tone={r.kind === "ingreso" ? "income" : "expense"}
            className="mr-2 font-medium"
          />
          <Link href={`/recurrentes/${r.id}/editar`} aria-label={`Editar ${r.description}`} className={buttonClasses("ghost", "sm")}>
            Editar
          </Link>
          {!finished && <RuleActiveButton id={r.id} active={r.active} name={r.description} />}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="Movimientos recurrentes"
        description="Salario, alquiler, servicios y suscripciones que se repiten."
        actions={accounts.length > 0 && rules.length > 0 ? newLink : undefined}
      />

      {pending.length > 0 && (
        <Card role="region" aria-label="Por confirmar" className="mb-6 border-warning">
          <CardHeader>
            <CardTitle>Por confirmar</CardTitle>
          </CardHeader>
          <p className="px-5 pt-1 pb-2 text-sm text-muted">Revisa el monto y regístralo, u omítelo si este periodo no aplica.</p>
          <ul aria-label="Fechas por confirmar" className="divide-y divide-border">
            {pending.map((o) => {
              const r = ruleById.get(o.ruleId);
              if (!r) return null;
              const label = `${r.description} del ${formatDate(o.date)}`;
              return (
                <li key={o.id} aria-label={label} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{r.description}</span>
                    <span className="text-sm text-muted">
                      {r.kind === "ingreso" ? "Ingreso" : "Gasto"} del {formatDate(o.date)}
                    </span>
                  </div>
                  <PendingOccurrenceForm id={o.id} label={label} amount={r.amount} currency={currencyOf(r)} date={o.date} />
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {rules.length === 0 ? (
        accounts.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title="Primero crea una cuenta"
            description="Los movimientos recurrentes se registran en una de tus cuentas."
            action={
              <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
                Crear cuenta
              </Link>
            }
          />
        ) : (
          <EmptyState
            icon={Repeat}
            title="Aún no hay movimientos recurrentes"
            description="Configura tu salario, alquiler, servicios o suscripciones una vez y se anotan solos o te avisan cuando toca."
            action={
              <Link href="/recurrentes/nueva" className={buttonClasses("primary")}>
                Crear movimiento recurrente
              </Link>
            }
          />
        )
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card role="group" aria-label="Ingresos fijos al mes">
              <CardContent className="pt-5">
                <p className="text-sm text-muted">Ingresos fijos al mes</p>
                <Amount value={income} currency={base} tone="income" className="mt-1 block text-2xl font-semibold" />
              </CardContent>
            </Card>
            <Card role="group" aria-label="Gastos fijos al mes">
              <CardContent className="pt-5">
                <p className="text-sm text-muted">Gastos fijos al mes</p>
                <Amount value={expense} currency={base} tone="expense" className="mt-1 block text-2xl font-semibold" />
              </CardContent>
            </Card>
          </div>
          <p className="-mt-3 text-xs text-muted">
            Equivalente mensual de los recurrentes activos (una quincena cuenta 2 veces, una semana 52 / 12).
            {missing.size > 0 && ` Sin tipo de cambio para ${[...missing].join(", ")}: no se suma.`}
          </p>

          {running.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-muted">Activos</h2>
              <Card>
                <ul aria-label="Recurrentes activos" className="divide-y divide-border">
                  {running.map(ruleItem)}
                </ul>
              </Card>
            </section>
          )}
          {stopped.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-medium text-muted">Pausados o finalizados</h2>
              <Card>
                <ul aria-label="Recurrentes pausados o finalizados" className="divide-y divide-border">
                  {stopped.map(ruleItem)}
                </ul>
              </Card>
            </section>
          )}
        </div>
      )}
    </>
  );
}
