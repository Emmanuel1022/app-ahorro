import type { Metadata } from "next";
import { BarChart3, Download, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { Amount } from "@/components/privacy";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, formatMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { BalanceChart, IncomeExpenseChart } from "@/modules/dashboard/charts";
import type { CategoryLine } from "@/modules/reports/compute";
import { loadReport, type ReportSearch } from "@/modules/reports/load";
import { PRESETS } from "@/modules/reports/period";
import { PrintButton, ReportFilters } from "@/modules/reports/report-controls";

export const metadata: Metadata = { title: "Reportes" };

const shortMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  const s = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, mm - 1, 1))).replace(".", "");
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}${mm === 1 ? ` ${String(y).slice(2)}` : ""}`;
};

const th = "px-3 py-2 text-xs font-medium text-muted";
const td = "px-3 py-2 text-right tabular";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<ReportSearch> }) {
  const sp = await searchParams;
  const { report, period, account, accounts, catById, today } = await loadReport(sp);
  const cur = report.currency;
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const accName = (id: string) => {
    const a = accById.get(id);
    return a ? `${a.bankName} · ${a.name}` : "Cuenta";
  };
  const catName = (id: string | null) => (id ? (catById.get(id)?.nombre ?? "Categoría") : "Sin categoría");

  const query = new URLSearchParams();
  query.set("periodo", period.preset);
  if (period.preset === "personalizado") {
    query.set("desde", period.from);
    query.set("hasta", period.to);
  }
  if (account) query.set("cuenta", account.id);
  const exportHref = (formato: string) => `/reportes/exportar?${query.toString()}&formato=${formato}`;

  const periodLabel = PRESETS.find((p) => p.value === period.preset)?.label ?? "Personalizado";
  const scope = account ? `${account.bankName} · ${account.name}` : "Todas las cuentas";

  if (accounts.length === 0)
    return (
      <>
        <PageHeader title="Reportes" description="Analiza tus finanzas por período, categoría y cuenta." />
        <EmptyState
          icon={BarChart3}
          title="Los reportes aparecerán cuando tengas cuentas y movimientos"
          action={
            <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
              Crear cuenta
            </Link>
          }
        />
      </>
    );

  const categoryTable = (title: string, lines: CategoryLine[], tone: "income" | "expense") => (
    <Card role="region" aria-label={title} className="break-inside-avoid">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {lines.length === 0 ? (
        <CardContent>
          <p className="text-sm text-muted">Sin movimientos en este período.</p>
        </CardContent>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className={th}>
                  Categoría
                </th>
                <th scope="col" className={cn(th, "text-right")}>
                  Total
                </th>
                <th scope="col" className={cn(th, "text-right")}>
                  %
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const showChildren = l.children.length > 1 || (l.children[0] && l.children[0].categoryId !== l.categoryId);
                return [
                  <tr key={l.categoryId ?? "none"} className="border-b border-border last:border-0">
                    <th scope="row" className="px-3 py-2 text-left font-medium">
                      <span className="block">{catName(l.categoryId)}</span>
                      <span className="mt-1 block h-1.5 w-full max-w-48 rounded-full bg-surface-muted" aria-hidden>
                        <span className={cn("block h-1.5 rounded-full", tone === "income" ? "bg-chart-income" : "bg-chart-expense")} style={{ width: `${Math.min(100, l.share)}%` }} />
                      </span>
                    </th>
                    <td className={td}>
                      <Amount value={l.total} currency={cur} />
                    </td>
                    <td className={cn(td, "text-muted")}>{l.share.toLocaleString("es-CR")} %</td>
                  </tr>,
                  ...(showChildren
                    ? l.children.map((c) => (
                        <tr key={`${l.categoryId}-${c.categoryId}`} className="text-muted">
                          <th scope="row" className="py-1 pl-7 pr-3 text-left font-normal">
                            {c.categoryId === l.categoryId ? "General" : catName(c.categoryId)}
                          </th>
                          <td className={cn(td, "py-1")}>
                            <Amount value={c.total} currency={cur} />
                          </td>
                          <td />
                        </tr>
                      ))
                    : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader
        title="Reportes"
        description={`${periodLabel}: ${formatDate(period.from)} al ${formatDate(period.to)} · ${scope} · ${cur}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <a href={exportHref("xlsx")} download className={buttonClasses("secondary")}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden />
              Excel
            </a>
            <a href={exportHref("csv")} download className={buttonClasses("secondary")}>
              <Download className="h-4 w-4" aria-hidden />
              CSV
            </a>
            <PrintButton />
          </div>
        }
      />

      <ReportFilters
        preset={period.preset}
        from={period.from}
        to={period.to}
        today={today}
        accountId={account?.id}
        accounts={accounts.map((a) => ({ id: a.id, label: `${a.bankName} · ${a.name} · ${a.currency}` }))}
      />

      {report.missingRates.length > 0 && (
        <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning" role="status">
          Falta el tipo de cambio de {report.missingRates.join(", ")}: esos montos no se suman. Agrégalo en{" "}
          <Link href="/configuracion" className="font-medium underline">
            Configuración
          </Link>
          .
        </p>
      )}

      <section aria-label="Resumen del período" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Ingresos", value: report.income, tone: "income" as const },
          { label: "Gastos", value: report.expense, tone: "expense" as const },
          { label: "Ahorro neto", value: report.net, tone: "neutral" as const },
        ].map((c) => (
          <Card key={c.label} role="group" aria-label={c.label}>
            <CardContent className="pt-5">
              <p className="text-sm text-muted">{c.label}</p>
              <Amount value={c.value} currency={cur} tone={c.tone} className="mt-1 block text-xl font-semibold" />
            </CardContent>
          </Card>
        ))}
        <Card role="group" aria-label="Tasa de ahorro">
          <CardContent className="pt-5">
            <p className="text-sm text-muted">Tasa de ahorro</p>
            <p className="tabular mt-1 text-xl font-semibold">{report.savingsRate === null ? "—" : `${report.savingsRate.toLocaleString("es-CR")} %`}</p>
            <p className="text-xs text-muted">Del total de ingresos</p>
          </CardContent>
        </Card>
        <Card role="group" aria-label="Patrimonio">
          <CardContent className="pt-5">
            <p className="text-sm text-muted">Patrimonio</p>
            <Amount value={report.netWorth} currency={cur} className="mt-1 block text-xl font-semibold" />
            <p className="text-xs text-muted">Al {formatDate(period.to)}</p>
          </CardContent>
        </Card>
      </section>

      {(report.cash.lines.length > 0 || report.cardDebt.lines.length > 0) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {report.cash.lines.length > 0 && (
            <Card role="region" aria-label="Saldo sin rebajar tarjetas" className="break-inside-avoid">
              <CardHeader>
                <CardTitle>Saldo sin rebajar tarjetas</CardTitle>
                <span className="text-xs text-muted">Al {formatDate(period.to)} · {cur}</span>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Saldo de cada cuenta sin rebajar la deuda de tarjetas</caption>
                  <thead>
                    <tr className="border-y border-border text-left">
                      <th scope="col" className={th}>
                        Cuenta
                      </th>
                      <th scope="col" className={cn(th, "text-right")}>
                        Saldo
                      </th>
                      <th scope="col" className={cn(th, "text-right")}>
                        En {cur}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.cash.lines.map((l) => (
                      <tr key={l.accountId} className="border-b border-border">
                        <th scope="row" className="px-3 py-2 text-left font-normal">
                          {accName(l.accountId)}
                        </th>
                        <td className={td}>
                          <Amount value={l.balance} currency={l.currency} />
                        </td>
                        <td className={td}>{l.converted ? <Amount value={l.converted} currency={cur} /> : <span className="text-muted">Sin tipo de cambio</span>}</td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row" className="px-3 py-2 text-left font-semibold">
                        Total
                      </th>
                      <td />
                      <td className={cn(td, "font-semibold")}>
                        <Amount value={report.cash.total} currency={cur} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="px-5 py-3 text-xs text-muted">Lo que tienes en tus cuentas, sin restar lo que debes en tarjetas de crédito.</p>
            </Card>
          )}

          {report.cardDebt.lines.length > 0 && (
            <Card role="region" aria-label="Deuda de tarjetas de crédito" className="break-inside-avoid">
              <CardHeader>
                <CardTitle>Deuda de tarjetas de crédito</CardTitle>
                <span className="text-xs text-muted">Al {formatDate(period.to)} · {cur}</span>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Lo que se debe en cada tarjeta de crédito</caption>
                  <thead>
                    <tr className="border-y border-border text-left">
                      <th scope="col" className={th}>
                        Tarjeta
                      </th>
                      <th scope="col" className={cn(th, "text-right")}>
                        Debes
                      </th>
                      <th scope="col" className={cn(th, "text-right")}>
                        Disponible
                      </th>
                      <th scope="col" className={cn(th, "text-right")}>
                        En {cur}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.cardDebt.lines.map((l) => (
                      <tr key={l.accountId} className="border-b border-border">
                        <th scope="row" className="px-3 py-2 text-left font-normal">
                          {accName(l.accountId)}
                        </th>
                        <td className={td}>
                          <Amount value={l.debt} currency={l.currency} />
                        </td>
                        <td className={cn(td, "text-muted")}>{l.available ? <Amount value={l.available} currency={l.currency} /> : "—"}</td>
                        <td className={td}>{l.converted ? <Amount value={l.converted} currency={cur} /> : <span className="text-muted">Sin tipo de cambio</span>}</td>
                      </tr>
                    ))}
                    {report.cardDebt.byCurrency.length > 1 &&
                      report.cardDebt.byCurrency.map((c) => (
                        <tr key={c.currency} className="border-b border-border text-muted">
                          <th scope="row" className="px-3 py-2 text-left font-normal">
                            Subtotal en {c.currency}
                          </th>
                          <td className={td}>
                            <Amount value={c.debt} currency={c.currency} />
                          </td>
                          <td />
                          <td />
                        </tr>
                      ))}
                    <tr>
                      <th scope="row" className="px-3 py-2 text-left font-semibold">
                        Total
                      </th>
                      <td />
                      <td />
                      <td className={cn(td, "font-semibold")}>
                        <Amount value={report.cardDebt.total} currency={cur} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="px-5 py-3 text-xs text-muted">Disponible = límite menos lo que debes (si la tarjeta tiene límite).</p>
            </Card>
          )}
        </div>
      )}

      <Card className="mt-6 break-inside-avoid" role="region" aria-label="Flujo de efectivo">
        <CardHeader>
          <CardTitle>Flujo de efectivo</CardTitle>
          <span className="text-xs text-muted">Ingresos y gastos por mes · {cur}</span>
        </CardHeader>
        <CardContent>
          <IncomeExpenseChart
            currency={cur}
            data={report.monthly.map((m) => ({ label: shortMonth(m.month), income: m.income.toNumber(), expense: m.expense.toNumber() }))}
          />
        </CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Flujo de efectivo por mes</caption>
            <thead>
              <tr className="border-y border-border text-left">
                <th scope="col" className={th}>
                  Mes
                </th>
                {["Ingresos", "Gastos", "Neto", "Acumulado"].map((h) => (
                  <th key={h} scope="col" className={cn(th, "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.monthly.map((m) => (
                <tr key={m.month} className="border-b border-border last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {formatMonth(m.month)}
                  </th>
                  <td className={td}>
                    <Amount value={m.income} currency={cur} />
                  </td>
                  <td className={td}>
                    <Amount value={m.expense} currency={cur} />
                  </td>
                  <td className={td}>
                    <Amount value={m.net} currency={cur} />
                  </td>
                  <td className={td}>
                    <Amount value={m.cumulative} currency={cur} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {categoryTable("Gastos por categoría", report.expenseByCategory, "expense")}
        {categoryTable("Ingresos por categoría", report.incomeByCategory, "income")}
      </div>

      <Card className="mt-6 break-inside-avoid" role="region" aria-label="Por cuenta">
        <CardHeader>
          <CardTitle>Por cuenta</CardTitle>
          <span className="text-xs text-muted">En la moneda de cada cuenta</span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Movimiento de cada cuenta en el período</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className={th}>
                  Cuenta
                </th>
                {["Saldo inicial", "Ingresos", "Gastos", "Transferencias", "Ajustes", "Saldo final"].map((h) => (
                  <th key={h} scope="col" className={cn(th, "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.byAccount.map((l) => (
                <tr key={l.accountId} className="border-b border-border last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {accName(l.accountId)}
                  </th>
                  <td className={td}>
                    <Amount value={l.opening} currency={l.currency} />
                  </td>
                  <td className={td}>
                    <Amount value={l.income} currency={l.currency} />
                  </td>
                  <td className={td}>
                    <Amount value={l.expense} currency={l.currency} />
                  </td>
                  <td className={td}>
                    <Amount value={l.transfersIn.minus(l.transfersOut)} currency={l.currency} />
                  </td>
                  <td className={td}>
                    <Amount value={l.adjustments} currency={l.currency} />
                  </td>
                  <td className={cn(td, "font-medium")}>
                    <Amount value={l.closing} currency={l.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-xs text-muted">Transferencias: recibidas menos enviadas.</p>
      </Card>

      <Card className="mt-6 break-inside-avoid" role="region" aria-label="Patrimonio por cuenta">
        <CardHeader>
          <CardTitle>Patrimonio</CardTitle>
          <span className="text-xs text-muted">Saldo al cierre de cada mes · {cur}</span>
        </CardHeader>
        {report.netWorthHistory.length > 1 && (
          <CardContent>
            <BalanceChart currency={cur} data={report.netWorthHistory.map((h) => ({ label: shortMonth(h.month), balance: h.balance.toNumber() }))} />
          </CardContent>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Patrimonio por cuenta al {formatDate(period.to)}</caption>
            <thead>
              <tr className="border-y border-border text-left">
                <th scope="col" className={th}>
                  Cuenta
                </th>
                <th scope="col" className={cn(th, "text-right")}>
                  Saldo
                </th>
                <th scope="col" className={cn(th, "text-right")}>
                  En {cur}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.netWorthByAccount.map((l) => (
                <tr key={l.accountId} className="border-b border-border">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {accName(l.accountId)}
                  </th>
                  <td className={td}>
                    <Amount value={l.balance} currency={l.currency} />
                  </td>
                  <td className={td}>{l.converted ? <Amount value={l.converted} currency={cur} /> : <span className="text-muted">Sin tipo de cambio</span>}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-3 py-2 text-left font-semibold">
                  Total
                </th>
                <td />
                <td className={cn(td, "font-semibold")}>
                  <Amount value={report.netWorth} currency={cur} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-xs text-muted">Incluye las cuentas marcadas para sumar al total, con el tipo de cambio del cierre.</p>
      </Card>
    </>
  );
}
