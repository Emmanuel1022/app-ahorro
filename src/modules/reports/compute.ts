import Decimal from "decimal.js";
import { d, round2 } from "@/lib/money";
import { Converter, type DashMovement } from "@/modules/dashboard/compute";
import type { ExchangeRate } from "@/server/services/fx";
import { lastDayOfMonth, monthsBetween } from "./period";

export type ReportAccount = {
  id: string;
  name: string;
  currency: string;
  balance: string;
  active: boolean;
  includeInTotal: boolean;
  /** Tarjeta de crédito: saldo negativo = deuda. */
  creditCard?: boolean;
  creditLimit?: string | null;
};

export type BalanceLine = { accountId: string; currency: string; balance: Decimal; converted: Decimal | null };

export type CardDebtLine = {
  accountId: string;
  currency: string;
  /** Lo que se debe (positivo; 0 si está al día o con saldo a favor). */
  debt: Decimal;
  limit: Decimal | null;
  available: Decimal | null;
  converted: Decimal | null;
};

export type CategoryLine = {
  categoryId: string | null;
  total: Decimal;
  /** Porcentaje del total del tipo, con 1 decimal. */
  share: number;
  count: number;
  children: { categoryId: string | null; total: Decimal }[];
};

export type AccountLine = {
  accountId: string;
  currency: string;
  opening: Decimal;
  income: Decimal;
  expense: Decimal;
  transfersIn: Decimal;
  transfersOut: Decimal;
  adjustments: Decimal;
  closing: Decimal;
};

export type Report = {
  currency: string;
  income: Decimal;
  expense: Decimal;
  net: Decimal;
  /** Ahorro neto / ingresos, en %; null sin ingresos. */
  savingsRate: number | null;
  monthly: { month: string; income: Decimal; expense: Decimal; net: Decimal; cumulative: Decimal }[];
  expenseByCategory: CategoryLine[];
  incomeByCategory: CategoryLine[];
  byAccount: AccountLine[];
  /** Patrimonio: saldos al cierre del período convertidos a la moneda del reporte. */
  netWorth: Decimal;
  netWorthByAccount: { accountId: string; currency: string; balance: Decimal; converted: Decimal | null }[];
  netWorthHistory: { month: string; balance: Decimal }[];
  /** Saldo de las cuentas que no son tarjetas, sin rebajar lo que se debe en tarjetas. */
  cash: { lines: BalanceLine[]; total: Decimal };
  /** Deuda de cada tarjeta al cierre, con subtotal por moneda y total convertido. */
  cardDebt: { lines: CardDebtLine[]; byCurrency: { currency: string; debt: Decimal }[]; total: Decimal };
  missingRates: string[];
};

const pct = (part: Decimal, whole: Decimal) => (whole.isZero() ? 0 : Number(part.div(whole).times(100).toFixed(1)));

/**
 * Reporte del período [from, to]. `movements` son los movimientos activos desde `from` hasta hoy
 * (los posteriores a `to` sirven para calcular los saldos al cierre). Ingresos y gastos se
 * convierten con el tipo de cambio de la fecha de cada movimiento; los saldos, con el del cierre.
 * Transferencias y ajustes no cuentan como ingresos ni gastos.
 */
export function computeReport(input: {
  from: string;
  to: string;
  today: string;
  currency: string;
  accounts: ReportAccount[];
  movements: DashMovement[];
  rates: ExchangeRate[];
  rootOf: (categoryId: string | null) => string | null;
}): Report {
  const { from, to, currency, rates, accounts } = input;
  const ids = new Set(accounts.map((a) => a.id));
  const movements = input.movements.filter((m) => ids.has(m.cuenta_id));
  const inPeriod = movements.filter((m) => m.day >= from && m.day <= to);
  const missing = new Set<string>();
  const collect = (c: Converter) => (c.missing.forEach((x) => missing.add(x)), c.value);

  // Por mes
  const months = monthsBetween(from, to);
  const inc = new Map(months.map((m) => [m, new Converter(currency, rates)]));
  const exp = new Map(months.map((m) => [m, new Converter(currency, rates)]));
  // Por categoría: principal → subcategoría → convertidor
  const cats = { ingreso: new Map<string | null, Map<string | null, Converter>>(), gasto: new Map<string | null, Map<string | null, Converter>>() };
  const counts = new Map<string, number>();
  for (const m of inPeriod) {
    if (m.tipo !== "ingreso" && m.tipo !== "gasto") continue;
    (m.tipo === "ingreso" ? inc : exp).get(m.day.slice(0, 7))?.add(m.monto, m.moneda, m.day);
    const root = input.rootOf(m.categoria_id);
    const byRoot = cats[m.tipo];
    if (!byRoot.has(root)) byRoot.set(root, new Map());
    const subs = byRoot.get(root)!;
    if (!subs.has(m.categoria_id)) subs.set(m.categoria_id, new Converter(currency, rates));
    subs.get(m.categoria_id)!.add(m.monto, m.moneda, m.day);
    const key = `${m.tipo}:${root}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let cumulative = d(0);
  const monthly = months.map((month) => {
    const income = collect(inc.get(month)!);
    const expense = collect(exp.get(month)!);
    const net = income.minus(expense);
    cumulative = cumulative.plus(net);
    return { month, income, expense, net, cumulative };
  });
  const income = monthly.reduce((s, m) => s.plus(m.income), d(0));
  const expense = monthly.reduce((s, m) => s.plus(m.expense), d(0));
  const net = income.minus(expense);

  const categoryLines = (kind: "ingreso" | "gasto", whole: Decimal): CategoryLine[] =>
    [...cats[kind].entries()]
      .map(([categoryId, subs]) => {
        const children = [...subs.entries()]
          .map(([id, c]) => ({ categoryId: id, total: collect(c) }))
          .sort((a, b) => b.total.comparedTo(a.total));
        const total = children.reduce((s, c) => s.plus(c.total), d(0));
        return { categoryId, total, share: pct(total, whole), count: counts.get(`${kind}:${categoryId}`) ?? 0, children };
      })
      .sort((a, b) => b.total.comparedTo(a.total));

  // Saldo de una cuenta al cierre de `day` = saldo actual − movimientos posteriores
  const balanceAt = (a: ReportAccount, day: string) =>
    movements.filter((m) => m.cuenta_id === a.id && m.day > day).reduce((s, m) => s.minus(d(m.monto).times(m.direccion)), d(a.balance));

  const byAccount: AccountLine[] = accounts
    .map((a) => {
      const own = inPeriod.filter((m) => m.cuenta_id === a.id);
      const sumOf = (pred: (m: DashMovement) => boolean) => own.filter(pred).reduce((s, m) => s.plus(m.monto), d(0));
      const closing = round2(balanceAt(a, to));
      const delta = own.reduce((s, m) => s.plus(d(m.monto).times(m.direccion)), d(0));
      return {
        accountId: a.id,
        currency: a.currency,
        opening: round2(closing.minus(delta)),
        income: sumOf((m) => m.tipo === "ingreso"),
        expense: sumOf((m) => m.tipo === "gasto"),
        transfersIn: sumOf((m) => m.tipo === "transferencia_entrada"),
        transfersOut: sumOf((m) => m.tipo === "transferencia_salida"),
        adjustments: own.filter((m) => m.tipo === "ajuste").reduce((s, m) => s.plus(d(m.monto).times(m.direccion)), d(0)),
        closing,
      };
    })
    // Cuentas cerradas sin saldo ni movimientos en el período no aportan nada al reporte
    .filter((l) => {
      const a = accounts.find((x) => x.id === l.accountId)!;
      return a.active || !l.closing.isZero() || !l.opening.isZero() || inPeriod.some((m) => m.cuenta_id === a.id);
    });

  // Patrimonio: cuentas que suman al total
  const counted = accounts.filter((a) => a.includeInTotal);
  const worth = new Converter(currency, rates);
  const netWorthByAccount = counted.map((a) => {
    const balance = round2(balanceAt(a, to));
    const one = new Converter(currency, rates);
    one.add(balance, a.currency, to);
    worth.add(balance, a.currency, to);
    return { accountId: a.id, currency: a.currency, balance, converted: one.missing.size ? null : one.value };
  });
  const netWorthHistory = months.slice(-24).map((month) => {
    const end = month === to.slice(0, 7) ? to : lastDayOfMonth(month);
    const c = new Converter(currency, rates);
    for (const a of counted) c.add(balanceAt(a, end), a.currency, end);
    return { month, balance: collect(c) };
  });

  const convertOne = (value: Decimal, cur: string) => {
    const one = new Converter(currency, rates);
    one.add(value, cur, to);
    return one.missing.size ? null : one.value;
  };

  // Saldo sin rebajar tarjetas: cuentas que suman al total y no son tarjetas
  const cashTotal = new Converter(currency, rates);
  const cashLines: BalanceLine[] = counted
    .filter((a) => !a.creditCard)
    .map((a) => {
      const balance = round2(balanceAt(a, to));
      cashTotal.add(balance, a.currency, to);
      return { accountId: a.id, currency: a.currency, balance, converted: convertOne(balance, a.currency) };
    })
    .sort((a, b) => (b.converted ?? b.balance).comparedTo(a.converted ?? a.balance));

  // Deuda de tarjetas: todas las tarjetas activas o con deuda, sumen o no al total
  const debtTotal = new Converter(currency, rates);
  const debtByCurrency = new Map<string, Decimal>();
  const cardLines: CardDebtLine[] = accounts
    .filter((a) => a.creditCard)
    .map((a) => {
      const balance = round2(balanceAt(a, to));
      const debt = balance.isNegative() ? balance.neg() : d(0);
      const limit = a.creditLimit ? d(a.creditLimit) : null;
      const available = limit ? Decimal.max(limit.minus(debt), 0) : null;
      return { account: a, line: { accountId: a.id, currency: a.currency, debt, limit, available, converted: convertOne(debt, a.currency) } };
    })
    .filter(({ account, line }) => account.active || !line.debt.isZero())
    .map(({ line }) => {
      debtTotal.add(line.debt, line.currency, to);
      debtByCurrency.set(line.currency, (debtByCurrency.get(line.currency) ?? d(0)).plus(line.debt));
      return line;
    })
    .sort((a, b) => (b.converted ?? b.debt).comparedTo(a.converted ?? a.debt));

  return {
    currency,
    income,
    expense,
    net,
    savingsRate: income.isZero() ? null : pct(net, income),
    monthly,
    expenseByCategory: categoryLines("gasto", expense),
    incomeByCategory: categoryLines("ingreso", income),
    byAccount,
    netWorth: collect(worth),
    netWorthByAccount,
    netWorthHistory,
    cash: { lines: cashLines, total: collect(cashTotal) },
    cardDebt: {
      lines: cardLines,
      byCurrency: [...debtByCurrency.entries()].map(([c, debt]) => ({ currency: c, debt })).sort((a, b) => a.currency.localeCompare(b.currency)),
      total: collect(debtTotal),
    },
    missingRates: [...missing].sort(),
  };
}
