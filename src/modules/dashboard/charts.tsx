"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePrivacy } from "@/components/privacy";
import { formatMoney } from "@/lib/money";

/** Eje compacto: "₡1,2 M", "₡350 mil". */
function compact(value: number, currency: string, hidden: boolean) {
  if (hidden) return "•••";
  const f = new Intl.NumberFormat("es-CR", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 });
  return f.format(value);
}

const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-foreground">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-muted">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} aria-hidden />
          {r.label}: <span className="tabular font-medium text-foreground">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export type MonthlyPoint = { label: string; income: number; expense: number };

/** Ingresos y gastos de los últimos meses, en barras agrupadas. */
export function IncomeExpenseChart({ data, currency }: { data: MonthlyPoint[]; currency: string }) {
  const { hidden } = usePrivacy();
  return (
    <figure aria-label="Gráfico de ingresos y gastos por mes" className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} width={64} tickFormatter={(v: number) => compact(v, currency, hidden)} />
          <Tooltip
            cursor={{ fill: "var(--surface-muted)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={payload.map((p) => ({
                    label: String(p.name),
                    value: formatMoney(Number(p.value), currency, { hidden }),
                    color: String(p.color),
                  }))}
                />
              ) : null
            }
          />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12 }}
            formatter={(value) => <span style={{ color: "var(--foreground)" }}>{value}</span>}
          />
          <Bar dataKey="income" name="Ingresos" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <Bar dataKey="expense" name="Gastos" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

export type BalancePoint = { label: string; balance: number };

/** Saldo total al cierre de cada mes. */
export function BalanceChart({ data, currency }: { data: BalancePoint[]; currency: string }) {
  const { hidden } = usePrivacy();
  return (
    <figure aria-label="Gráfico de evolución del saldo total" className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} width={64} tickFormatter={(v: number) => compact(v, currency, hidden)} />
          <Tooltip
            cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={[{ label: "Saldo", value: formatMoney(Number(payload[0].value), currency, { hidden }), color: "var(--chart-line)" }]}
                />
              ) : null
            }
          />
          <Line
            type="monotone"
            dataKey="balance"
            name="Saldo"
            stroke="var(--chart-line)"
            strokeWidth={2}
            dot={{ r: 3, fill: "var(--chart-line)", stroke: "var(--surface)", strokeWidth: 2 }}
            activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
