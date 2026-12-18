import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  PiggyBank,
  Scale,
  Wallet,
} from "lucide-react";
import { Amount } from "@/components/privacy";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { dateInZone, formatDate, formatMonth, shiftMonth, todayIso } from "@/lib/dates";
import { d } from "@/lib/money";
import { cn } from "@/lib/utils";
import { cardDebt, isCreditCard } from "@/modules/accounts/credit";
import { CreditCardFacts, CreditUsageBar } from "@/modules/accounts/credit-card-details";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import { totalsByCurrency } from "@/modules/accounts/totals";
import { BudgetBar, BudgetFigures, BudgetLevelLabel } from "@/modules/budgets/budget-line";
import { budgetLines, byUrgency } from "@/modules/budgets/compute";
import { listBudgets } from "@/modules/budgets/queries";
import { listCategories } from "@/modules/categories/queries";
import { categoryLabel } from "@/modules/categories/types";
import { BalanceChart, IncomeExpenseChart } from "@/modules/dashboard/charts";
import { computeDashboard, windowStart } from "@/modules/dashboard/compute";
import { listGoalSavings, listMovementsSince, listRecentMovements } from "@/modules/dashboard/queries";
import { KIND_LABEL } from "@/modules/movements/types";
import { listPendingOccurrences, listRules } from "@/modules/recurring/queries";
import { upcoming } from "@/modules/recurring/schedule";
import { syncRecurring } from "@/modules/recurring/sync";
import { findRate } from "@/server/services/fx";
import { formatRate } from "@/modules/transfers/quote";
import { PendingBanner } from "@/modules/pending/pending-banner";
import { countPendingMovements } from "@/modules/pending/queries";

export const metadata: Metadata = { title: "Inicio" };

type Search = { mes?: string; cuenta?: string; contrasena?: string };

const shortMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  const s = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, mm - 1, 1))).replace(".", "");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}${mm === 1 ? ` ${String(y).slice(2)}` : ""}`;
};

const TOP_CATEGORIES = 6;

export default async function HomePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  // Primero se ponen al día los recurrentes, para que saldos y totales ya los incluyan
  await syncRecurring();
  const settings = await getProfileSettings();
  const tz = settings.timeZone;
  const today = todayIso(tz);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : today.slice(0, 7);

  const [accounts, rates, categories] = await Promise.all([listAccounts(), listExchangeRates(), listCategories()]);
  const account = sp.cuenta ? accounts.find((a) => a.id === sp.cuenta) : undefined;

  const passwordNotice = sp.contrasena === "actualizada" && (
    <p className="mb-4 rounded-lg bg-income-soft px-3 py-2 text-sm text-income" role="status">
      Tu contraseña se actualizó correctamente.
    </p>
  );

  if (accounts.length === 0) {
    return (
      <>
        <PageHeader title="Inicio" description="Resumen de tus finanzas." />
        {passwordNotice}
        <section aria-label="Resumen" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {(
            [
              ["Saldo total", Wallet],
              ["Ingresos del mes", ArrowUpRight],
              ["Gastos del mes", ArrowDownRight],
              ["Balance del mes", Scale],
              ["Total ahorrado", PiggyBank],
            ] as const
          ).map(([title, icon]) => (
            <StatCard key={title} title={title} icon={icon}>
              <Amount value="0" currency={settings.baseCurrency} className="text-2xl font-semibold" />
            </StatCard>
          ))}
        </section>
        <EmptyState
          className="mt-6"
          icon={Building2}
          title="Empieza agregando tu primer banco"
          description="Cuando registres bancos, cuentas y movimientos, aquí verás tus saldos, gráficos y últimos movimientos."
          action={
            <Link href="/bancos" className={buttonClasses("primary")}>
              Ir a Bancos
            </Link>
          }
        />
      </>
    );
  }

  const [rawMovements, recent, goals, budgets, rules, pending, pendingFromEmail] = await Promise.all([
    listMovementsSince(windowStart(month), tz, account?.id),
    listRecentMovements(8, account?.id),
    listGoalSavings(),
    account ? Promise.resolve([]) : listBudgets(month),
    account ? Promise.resolve([]) : listRules(),
    account ? Promise.resolve([]) : listPendingOccurrences(),
    account ? Promise.resolve(0) : countPendingMovements(),
  ]);
  const comingUp = upcoming(rules, today, 7).slice(0, 6);

  const catById = new Map(categories.map((c) => [c.id, c]));
  const currency = account?.currency ?? settings.baseCurrency;
  const dash = computeDashboard({
    month,
    today,
    currency,
    // Con una cuenta elegida, se muestra esa cuenta aunque no sume al total
    accounts: (account ? [account] : accounts).map((a) => ({
      id: a.id,
      currency: a.currency,
      balance: a.balance,
      active: account ? true : a.active,
      includeInTotal: account ? true : a.includeInTotal,
    })),
    movements: rawMovements.map((m) => ({ ...m, moneda: m.moneda.trim(), day: dateInZone(m.fecha, tz) })),
    goals: account ? goals.filter((g) => g.accountId === account.id) : goals,
    rates,
    rootOf: (id) => (id ? (catById.get(id)?.padre_id ?? id) : null),
  });

  // Presupuestos del mes que pasan del 80 % (solo en la vista general)
  const { lines: budgetAlerts } = budgetLines(
    budgets,
    rawMovements
      .filter((m) => m.tipo === "gasto")
      .map((m) => ({ categoria_id: m.categoria_id, monto: m.monto, moneda: m.moneda.trim(), day: dateInZone(m.fecha, tz) }))
      .filter((m) => m.day.slice(0, 7) === month),
    (id) => (id ? (catById.get(id)?.padre_id ?? id) : null),
    rates,
    settings.baseCurrency,
  );
  const atRisk = budgetAlerts.filter((l) => l.level !== "ok").sort(byUrgency);

  // Tipos de cambio usados en el saldo total, para mostrarlos junto a él
  const foreign = [...new Set(accounts.filter((a) => !account && a.active && a.includeInTotal && a.currency !== currency).map((a) => a.currency))];
  const ratesUsed = foreign
    .map((c) => ({ c, r: findRate(rates, c, currency, today) }))
    .filter((x) => x.r)
    .map(({ c, r }) => `TC ${c} ${formatRate(r!.rate.toDecimalPlaces(2))}${r!.effectiveDate ? ` al ${formatDate(r!.effectiveDate)}` : ""}`);

  const qs = (p: Partial<Search>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ mes: sp.mes, cuenta: sp.cuenta, ...p })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/inicio?${s}` : "/inicio";
  };

  const totalExpense = dash.expense;
  const top = dash.expensesByCategory.slice(0, TOP_CATEGORIES);
  const rest = dash.expensesByCategory.slice(TOP_CATEGORIES).reduce((s, c) => s.plus(c.total), d(0));
  const bars = [
    ...top.map((c) => ({
      key: c.categoryId ?? "sin",
      name: c.categoryId ? (catById.get(c.categoryId)?.nombre ?? "Categoría") : "Sin categoría",
      color: (c.categoryId && catById.get(c.categoryId)?.color) || "#94A3B8",
      total: c.total,
    })),
    ...(rest.gt(0) ? [{ key: "otras", name: "Otras", color: "#94A3B8", total: rest }] : []),
  ];
  const maxBar = bars[0]?.total;
  const isCurrentMonth = month === today.slice(0, 7);

  // Tarjetas de crédito activas (solo en la vista general)
  const cards = account ? [] : accounts.filter((a) => isCreditCard(a) && a.active);
  const cardDebts = totalsByCurrency(cards.map((a) => ({ ...a, balance: cardDebt(a.balance).toFixed(2) })));

  return (
    <>
      <PageHeader title="Inicio" description={account ? `Resumen de ${account.bankName} · ${account.name}.` : "Resumen de tus finanzas."} />
      {passwordNotice}
      {pendingFromEmail > 0 && <PendingBanner count={pendingFromEmail} />}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={qs({ mes: shiftMonth(month, -1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
        <h2 className="min-w-44 text-center text-base font-semibold" aria-live="polite">
          {formatMonth(month)}
        </h2>
        <Link href={qs({ mes: shiftMonth(month, 1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes siguiente">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
        <form method="get" action="/inicio" role="search" aria-label="Filtrar resumen" className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <input type="hidden" name="mes" value={month} />
          <Select name="cuenta" defaultValue={account?.id ?? ""} aria-label="Cuenta" className="sm:w-64">
            <option value="">Todas las cuentas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.bankName} · {a.name}
              </option>
            ))}
          </Select>
          <button type="submit" className={buttonClasses("secondary")}>
            Ver
          </button>
        </form>
      </div>

      <section aria-label="Resumen" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title={account ? "Saldo de la cuenta" : "Saldo total"} icon={Wallet}>
          <Amount value={dash.totalBalance.toFixed(2)} currency={currency} className="text-2xl font-semibold" />
          {ratesUsed.length > 0 && <p className="mt-1 text-xs text-muted">{ratesUsed.join(" · ")}</p>}
          {!isCurrentMonth && <p className="mt-1 text-xs text-muted">Saldo de hoy</p>}
        </StatCard>
        <StatCard title={isCurrentMonth ? "Ingresos del mes" : `Ingresos de ${shortMonth(month).toLowerCase()}`} icon={ArrowUpRight}>
          <Amount value={dash.income.toFixed(2)} currency={currency} tone="income" className="text-2xl font-semibold" />
        </StatCard>
        <StatCard title={isCurrentMonth ? "Gastos del mes" : `Gastos de ${shortMonth(month).toLowerCase()}`} icon={ArrowDownRight}>
          <Amount value={dash.expense.toFixed(2)} currency={currency} tone="expense" className="text-2xl font-semibold" />
        </StatCard>
        <StatCard title={isCurrentMonth ? "Balance del mes" : `Balance de ${shortMonth(month).toLowerCase()}`} icon={Scale}>
          <Amount
            value={dash.balance.toFixed(2)}
            currency={currency}
            tone={dash.balance.isNegative() ? "expense" : "neutral"}
            className="text-2xl font-semibold"
          />
        </StatCard>
        <StatCard title="Total ahorrado" icon={PiggyBank}>
          <Amount value={dash.saved.toFixed(2)} currency={currency} className="text-2xl font-semibold" />
          <Link href="/metas" className="mt-1 block text-xs text-muted hover:underline">
            Apartado en metas de ahorro
          </Link>
        </StatCard>
      </section>

      {dash.missingRates.length > 0 && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning" role="status">
          Falta el tipo de cambio de {dash.missingRates.join(", ")}: esos montos no se suman.{" "}
          <Link href="/configuracion" className="font-medium underline">
            Registrarlo en Configuración
          </Link>
        </p>
      )}

      {cards.length > 0 && (
        <Card className="mt-6" role="region" aria-label="Tarjetas de crédito">
          <CardHeader>
            <CardTitle>Tarjetas de crédito</CardTitle>
            <span className="text-sm text-muted">
              Debes en total{" "}
              {cardDebts.map((t, i) => (
                <span key={t.currency}>
                  {i > 0 && " + "}
                  <Amount value={t.total.toFixed(2)} currency={t.currency} className="font-semibold text-foreground" />
                </span>
              ))}
            </span>
          </CardHeader>
          <ul className="divide-y divide-border">
            {cards.map((c) => (
              <li key={c.id} aria-label={c.name} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="truncate font-medium">
                    {c.bankName} · {c.name}
                  </p>
                  <CreditCardFacts card={c} today={today} />
                  <div className="max-w-sm">
                    <CreditUsageBar card={c} />
                  </div>
                </div>
                <Link
                  href={`/transferencias/nueva?hacia=${c.id}&volver=${encodeURIComponent("/inicio")}`}
                  className={buttonClasses("secondary", "sm")}
                  aria-label={`Pagar ${c.name}`}
                >
                  <HandCoins className="h-4 w-4" aria-hidden />
                  Pagar
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {budgets.length > 0 && (
        <Card className="mt-6" role="region" aria-label="Alertas de presupuesto">
          <CardHeader>
            <CardTitle>Presupuestos</CardTitle>
            <Link href={`/presupuestos?mes=${month}`} className="text-sm font-medium text-primary hover:underline">
              Ver presupuestos
            </Link>
          </CardHeader>
          {atRisk.length === 0 ? (
            <CardContent>
              <p className="text-sm text-muted">Vas bien: ningún presupuesto pasa del 80 %.</p>
            </CardContent>
          ) : (
            <ul className="divide-y divide-border">
              {atRisk.map((l) => {
                const name = catById.get(l.categoryId)?.nombre ?? "Categoría";
                return (
                  <li key={l.id} aria-label={name} className="space-y-2 px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{name}</span>
                      <BudgetLevelLabel level={l.level} />
                    </div>
                    <BudgetBar line={l} label={`Presupuesto usado de ${name}`} />
                    <BudgetFigures line={l} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {rules.length > 0 && (
        <Card className="mt-6" role="region" aria-label="Próximos recurrentes">
          <CardHeader>
            <CardTitle>Próximos 7 días</CardTitle>
            <Link href="/recurrentes" className="text-sm font-medium text-primary hover:underline">
              Ver recurrentes
            </Link>
          </CardHeader>
          {pending.length > 0 && (
            <p className="mx-5 mb-3 flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning" role="status">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              <Link href="/recurrentes" className="font-medium hover:underline">
                {pending.length === 1 ? "Tienes 1 movimiento por confirmar" : `Tienes ${pending.length} movimientos por confirmar`}
              </Link>
            </p>
          )}
          {comingUp.length === 0 ? (
            <CardContent>
              <p className="text-sm text-muted">Nada programado para los próximos 7 días.</p>
            </CardContent>
          ) : (
            <ul className="divide-y divide-border">
              {comingUp.map(({ rule, date }) => {
                const cur = accounts.find((a) => a.id === rule.accountId)?.currency ?? currency;
                return (
                  <li key={`${rule.id}-${date}`} aria-label={rule.description} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{rule.description}</p>
                      <p className="text-xs text-muted">
                        {formatDate(date)} · {rule.mode === "automatico" ? "Automático" : "Con confirmación"}
                      </p>
                    </div>
                    <Amount
                      value={rule.kind === "ingreso" ? rule.amount : d(rule.amount).neg()}
                      currency={cur}
                      tone={rule.kind === "ingreso" ? "income" : "expense"}
                      className="font-medium"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ingresos y gastos</CardTitle>
            <span className="text-xs text-muted">Últimos 6 meses · {currency}</span>
          </CardHeader>
          <CardContent>
            <IncomeExpenseChart
              currency={currency}
              data={dash.monthly.map((m) => ({ label: shortMonth(m.month), income: m.income.toNumber(), expense: m.expense.toNumber() }))}
            />
            <DataTable
              caption="Ingresos y gastos por mes"
              headers={["Mes", "Ingresos", "Gastos"]}
              rows={dash.monthly.map((m) => [formatMonth(m.month), m.income.toFixed(2), m.expense.toFixed(2)])}
              currency={currency}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Gastos por categoría</CardTitle>
            <span className="text-xs text-muted">{formatMonth(month)}</span>
          </CardHeader>
          <CardContent>
            {bars.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Sin gastos registrados en {formatMonth(month).toLowerCase()}.</p>
            ) : (
              <ul aria-label="Gastos por categoría" className="space-y-3">
                {bars.map((b) => (
                  <li key={b.key} aria-label={b.name}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: b.color }} aria-hidden />
                        <span className="truncate">{b.name}</span>
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2">
                        <Amount value={b.total.toFixed(2)} currency={currency} className="font-medium" />
                        <span className="w-10 text-right text-xs text-muted tabular">
                          {totalExpense.gt(0) ? `${b.total.div(totalExpense).times(100).toFixed(0)} %` : ""}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-muted" aria-hidden>
                      <div
                        className="h-2 rounded-full"
                        style={{ width: `${Math.max(2, b.total.div(maxBar!).times(100).toNumber())}%`, backgroundColor: "var(--chart-bar)" }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{account ? "Evolución del saldo" : "Evolución del saldo total"}</CardTitle>
          <span className="text-xs text-muted">Al cierre de cada mes · {currency}</span>
        </CardHeader>
        <CardContent>
          <BalanceChart currency={currency} data={dash.balanceHistory.map((m) => ({ label: shortMonth(m.month), balance: m.balance.toNumber() }))} />
          <DataTable
            caption="Saldo al cierre de cada mes"
            headers={["Mes", "Saldo"]}
            rows={dash.balanceHistory.map((m) => [formatMonth(m.month), m.balance.toFixed(2)])}
            currency={currency}
          />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Últimos movimientos</CardTitle>
          <Link href={account ? `/movimientos?cuenta=${account.id}` : "/movimientos"} className="text-sm font-medium text-primary hover:underline">
            Ver todos
          </Link>
        </CardHeader>
        {recent.length === 0 ? (
          <CardContent>
            <p className="py-6 text-center text-sm text-muted">Aún no hay movimientos.</p>
          </CardContent>
        ) : (
          <ul aria-label="Últimos movimientos" className="divide-y divide-border">
            {recent.map((m) => {
              const acc = accounts.find((a) => a.id === m.cuenta_id);
              const cat = m.categoria_id ? catById.get(m.categoria_id) : undefined;
              const title = m.descripcion || categoryLabel(cat, catById) || KIND_LABEL[m.tipo];
              const tone = m.tipo === "ingreso" ? "income" : m.tipo === "gasto" ? "expense" : m.tipo === "ajuste" ? "neutral" : "transfer";
              return (
                <li key={m.id} aria-label={title} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{title}</p>
                    <p className="truncate text-xs text-muted">
                      {[formatDate(dateInZone(m.fecha, tz)), acc ? `${acc.bankName} · ${acc.name}` : "", m.tipo !== "gasto" && m.tipo !== "ingreso" ? KIND_LABEL[m.tipo] : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold">
                    <span aria-hidden className={cn(tone === "income" && "text-income", tone === "expense" && "text-expense", tone === "transfer" && "text-transfer")}>
                      {m.direccion === 1 ? "+" : "−"}
                    </span>
                    <Amount value={m.monto} currency={m.moneda.trim()} tone={tone} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

function StatCard({ title, icon: Icon, children }: { title: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <Card aria-label={title} role="group">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted" aria-hidden />
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Los mismos datos del gráfico, en tabla (accesible y útil para revisar cifras exactas). */
function DataTable({ caption, headers, rows, currency }: { caption: string; headers: string[]; rows: string[][]; currency: string }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium text-muted">Ver datos en tabla</summary>
      <table className="mt-2 w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs text-muted">
            {headers.map((h, i) => (
              <th key={h} scope="col" className={cn("py-1 font-medium", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values]) => (
            <tr key={label} className="border-t border-border">
              <th scope="row" className="py-1 font-normal">
                {label}
              </th>
              {values.map((v, i) => (
                <td key={i} className="py-1 text-right">
                  <Amount value={v} currency={currency} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
