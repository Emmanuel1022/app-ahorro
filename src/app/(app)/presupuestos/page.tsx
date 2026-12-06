import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, PiggyBank } from "lucide-react";
import { Amount } from "@/components/privacy";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatMonth, shiftMonth, todayIso } from "@/lib/dates";
import { getProfileSettings, listExchangeRates } from "@/modules/accounts/queries";
import { AddBudgetForm, BudgetRowActions, CopyPreviousButton } from "@/modules/budgets/budget-forms";
import { BudgetBar, BudgetFigures, BudgetLevelLabel } from "@/modules/budgets/budget-line";
import { budgetLines, budgetTotals, byUrgency } from "@/modules/budgets/compute";
import { listBudgets, listExpenses } from "@/modules/budgets/queries";
import { listCategories } from "@/modules/categories/queries";
import { syncRecurring } from "@/modules/recurring/sync";

export const metadata: Metadata = { title: "Presupuestos" };

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await syncRecurring();
  const sp = await searchParams;
  const settings = await getProfileSettings();
  const today = todayIso(settings.timeZone);
  const currentMonth = today.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : currentMonth;
  const isPast = month < currentMonth;

  const [budgets, prevBudgets, expenses, categories, rates] = await Promise.all([
    listBudgets(month),
    listBudgets(shiftMonth(month, -1)),
    listExpenses(month, settings.timeZone),
    listCategories(),
    listExchangeRates(),
  ]);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const nameOf = (id: string | null) => (id ? (catById.get(id)?.nombre ?? "Categoría") : "Sin categoría");
  const { lines, unbudgeted } = budgetLines(budgets, expenses, (id) => (id ? (catById.get(id)?.padre_id ?? id) : null), rates, settings.baseCurrency);
  lines.sort(byUrgency);
  const totals = budgetTotals(lines, settings.baseCurrency);
  const taken = new Set(budgets.map((b) => b.categoryId));
  const available = categories
    .filter((c) => c.tipo === "gasto" && !c.padre_id && c.activa && !taken.has(c.id))
    .map((c) => ({ id: c.id, name: c.nombre }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const canCopy = !isPast && prevBudgets.some((b) => !taken.has(b.categoryId));

  return (
    <>
      <PageHeader title="Presupuestos" description={`Cuánto planeas gastar por categoría cada mes, en ${settings.baseCurrency}.`} />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/presupuestos?mes=${shiftMonth(month, -1)}`} className={buttonClasses("secondary", "icon")} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
        <h2 className="min-w-44 text-center text-base font-semibold" aria-live="polite">
          {formatMonth(month)}
        </h2>
        <Link href={`/presupuestos?mes=${shiftMonth(month, 1)}`} className={buttonClasses("secondary", "icon")} aria-label="Mes siguiente">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
        {canCopy && (
          <span className="sm:ml-auto">
            <CopyPreviousButton month={month} />
          </span>
        )}
      </div>

      {lines.length > 0 && (
        <section aria-label="Totales del mes" className="mb-6 grid gap-4 sm:grid-cols-3">
          <TotalCard label="Presupuestado" value={totals.budgeted.toFixed(2)} currency={settings.baseCurrency} />
          <TotalCard label="Gastado" value={totals.spent.toFixed(2)} currency={settings.baseCurrency} tone="expense" />
          <TotalCard
            label="Disponible"
            value={totals.available.toFixed(2)}
            currency={settings.baseCurrency}
            tone={totals.available.isNegative() ? "expense" : "income"}
          />
        </section>
      )}

      {!isPast && available.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Agregar presupuesto</CardTitle>
          </CardHeader>
          <CardContent>
            <AddBudgetForm month={month} currency={settings.baseCurrency} categories={available} />
          </CardContent>
        </Card>
      )}

      {lines.length === 0 ? (
        <EmptyState
          icon={PiggyBank}
          title={isPast ? "Este mes no tuvo presupuestos" : "Aún no hay presupuestos este mes"}
          description={
            isPast ? "Los meses pasados quedan como historial." : "Agrega un monto para las categorías de gasto que quieras controlar. Te avisamos al 80 % y al 100 %."
          }
        />
      ) : (
        <Card>
          <ul aria-label="Presupuestos del mes" className="divide-y divide-border">
            {lines.map((l) => {
              const name = nameOf(l.categoryId);
              const color = catById.get(l.categoryId)?.color ?? "#94A3B8";
              return (
                <li key={l.id} aria-label={name} className="space-y-2.5 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
                    <span className="font-medium">{name}</span>
                    <BudgetLevelLabel level={l.level} />
                    {!isPast && (
                      <span className="ml-auto">
                        <BudgetRowActions id={l.id} month={month} categoryId={l.categoryId} name={name} amount={l.amount} />
                      </span>
                    )}
                  </div>
                  <BudgetBar line={l} label={`Presupuesto usado de ${name}`} />
                  <BudgetFigures line={l} />
                  {l.missingRates.length > 0 && (
                    <p className="text-xs text-warning">Hay gastos en {l.missingRates.join(", ")} sin tipo de cambio: no se cuentan.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {unbudgeted.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Gastos sin presupuesto</CardTitle>
          </CardHeader>
          <ul aria-label="Gastos sin presupuesto" className="divide-y divide-border">
            {unbudgeted.map((u) => (
              <li key={u.categoryId ?? "sin"} aria-label={nameOf(u.categoryId)} className="flex items-center justify-between px-5 py-2.5 text-sm">
                <span>{nameOf(u.categoryId)}</span>
                <Amount value={u.total.toFixed(2)} currency={settings.baseCurrency} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function TotalCard({ label, value, currency, tone = "neutral" }: { label: string; value: string; currency: string; tone?: "neutral" | "income" | "expense" }) {
  return (
    <Card role="group" aria-label={label}>
      <CardHeader>
        <CardTitle>{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <Amount value={value} currency={currency} tone={tone} className="text-xl font-semibold" />
      </CardContent>
    </Card>
  );
}
