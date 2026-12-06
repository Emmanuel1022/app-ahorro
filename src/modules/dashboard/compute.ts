import type Decimal from "decimal.js";
import { d, round2 } from "@/lib/money";
import { findRate, type ExchangeRate } from "@/server/services/fx";

/** Movimiento activo, con su día ("YYYY-MM-DD") ya calculado en la zona del usuario. */
export type DashMovement = {
  tipo: "ingreso" | "gasto" | "ajuste" | "transferencia_salida" | "transferencia_entrada";
  direccion: 1 | -1;
  cuenta_id: string;
  categoria_id: string | null;
  monto: string;
  moneda: string;
  day: string;
};

export type DashAccount = { id: string; currency: string; balance: string; active: boolean; includeInTotal: boolean };
export type DashGoal = { amount: string; currency: string; accountId: string | null };

/** Suma montos en `currency`, convirtiendo cada uno con el tipo de cambio de su fecha. */
export class Converter {
  total = d(0);
  missing = new Set<string>();
  constructor(
    private currency: string,
    private rates: ExchangeRate[],
  ) {}
  add(amount: string | Decimal, from: string, on: string) {
    // Antes del primer tipo de cambio registrado se usa ese primero (mejor aproximación disponible)
    const r = findRate(this.rates, from, this.currency, on) ?? findRate(this.rates, from, this.currency, "9999-12-31", true);
    if (!r) this.missing.add(from);
    else this.total = this.total.plus(d(amount).times(r.rate));
  }
  get value() {
    return round2(this.total);
  }
}

const lastDay = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

export const monthsBack = (month: string, n: number): string[] => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const idx = y * 12 + (m - 1) - (n - 1 - i);
    return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
  });
};

/** Primer día del período que necesita el dashboard: 12 meses hasta el mes elegido. */
export const windowStart = (month: string) => `${monthsBack(month, 12)[0]}-01`;

export type Dashboard = {
  currency: string;
  totalBalance: Decimal;
  income: Decimal;
  expense: Decimal;
  balance: Decimal;
  saved: Decimal;
  /** Monedas sin tipo de cambio: lo de esas monedas no se suma. */
  missingRates: string[];
  expensesByCategory: { categoryId: string | null; total: Decimal }[];
  monthly: { month: string; income: Decimal; expense: Decimal }[];
  balanceHistory: { month: string; balance: Decimal }[];
};

/**
 * Calcula todo lo que muestra Inicio para `month` ("YYYY-MM").
 * - Ingresos y gastos: solo tipos ingreso y gasto (transferencias y ajustes no cuentan),
 *   convertidos con el tipo de cambio de la fecha de cada movimiento.
 * - Saldo total y ahorrado: con el tipo de cambio de hoy.
 * - Evolución: saldo al cierre de cada mes = saldo actual − movimientos posteriores al cierre,
 *   convertido con el tipo de cambio de ese cierre.
 * `rootOf` agrupa subcategorías en su categoría principal.
 */
export function computeDashboard(input: {
  month: string;
  today: string;
  currency: string;
  accounts: DashAccount[];
  movements: DashMovement[];
  goals: DashGoal[];
  rates: ExchangeRate[];
  rootOf: (categoryId: string | null) => string | null;
}): Dashboard {
  const { month, today, currency, rates } = input;
  const accounts = input.accounts.filter((a) => a.active && a.includeInTotal);
  const ids = new Set(accounts.map((a) => a.id));
  const movements = input.movements.filter((m) => ids.has(m.cuenta_id));
  const missing = new Set<string>();
  const collect = (c: Converter) => (c.missing.forEach((x) => missing.add(x)), c.value);

  const total = new Converter(currency, rates);
  for (const a of accounts) total.add(a.balance, a.currency, today);

  const saved = new Converter(currency, rates);
  for (const g of input.goals) saved.add(g.amount, g.currency, today);

  // Ingresos y gastos por mes (últimos 6) y gastos por categoría del mes elegido
  const months = monthsBack(month, 6);
  const income = new Map(months.map((m) => [m, new Converter(currency, rates)]));
  const expense = new Map(months.map((m) => [m, new Converter(currency, rates)]));
  const byCategory = new Map<string | null, Converter>();
  for (const m of movements) {
    if (m.tipo !== "ingreso" && m.tipo !== "gasto") continue;
    const mm = m.day.slice(0, 7);
    (m.tipo === "ingreso" ? income : expense).get(mm)?.add(m.monto, m.moneda, m.day);
    if (m.tipo === "gasto" && mm === month) {
      const root = input.rootOf(m.categoria_id);
      if (!byCategory.has(root)) byCategory.set(root, new Converter(currency, rates));
      byCategory.get(root)!.add(m.monto, m.moneda, m.day);
    }
  }
  const monthly = months.map((m) => ({ month: m, income: collect(income.get(m)!), expense: collect(expense.get(m)!) }));
  const current = monthly[monthly.length - 1];

  // Saldo al cierre de cada mes (sin pasar del mes actual)
  const currentMonth = today.slice(0, 7);
  const balanceHistory = monthsBack(month, 12)
    .filter((m) => m <= currentMonth)
    .map((m) => {
      const end = m === currentMonth ? today : lastDay(m);
      const perAccount = new Map(accounts.map((a) => [a.id, d(a.balance)]));
      for (const mv of movements) if (mv.day > end) perAccount.set(mv.cuenta_id, perAccount.get(mv.cuenta_id)!.minus(d(mv.monto).times(mv.direccion)));
      const c = new Converter(currency, rates);
      for (const a of accounts) c.add(perAccount.get(a.id)!, a.currency, end);
      return { month: m, balance: collect(c) };
    });

  return {
    currency,
    totalBalance: collect(total),
    income: current.income,
    expense: current.expense,
    balance: current.income.minus(current.expense),
    saved: collect(saved),
    missingRates: [...missing].sort(),
    expensesByCategory: [...byCategory.entries()]
      .map(([categoryId, c]) => ({ categoryId, total: collect(c) }))
      .filter((x) => x.total.gt(0))
      .sort((a, b) => b.total.comparedTo(a.total)),
    monthly,
    balanceHistory,
  };
}
