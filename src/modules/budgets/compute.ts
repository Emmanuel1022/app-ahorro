import type Decimal from "decimal.js";
import { d } from "@/lib/money";
import { Converter } from "@/modules/dashboard/compute";
import { budgetStatus, type BudgetStatus } from "@/server/services/budget";
import type { ExchangeRate } from "@/server/services/fx";

export type Budget = { id: string; categoryId: string; amount: string; currency: string };
export type Expense = { categoria_id: string | null; monto: string; moneda: string; day: string };

export type BudgetLine = Budget & BudgetStatus & { missingRates: string[] };

/**
 * Gasto real de cada presupuesto: incluye las subcategorías y convierte cada gasto a la moneda
 * del presupuesto con el tipo de cambio de su fecha. También devuelve lo gastado en categorías
 * sin presupuesto (en `currency`).
 */
export function budgetLines(
  budgets: Budget[],
  expenses: Expense[],
  rootOf: (categoryId: string | null) => string | null,
  rates: ExchangeRate[],
  currency: string,
): { lines: BudgetLine[]; unbudgeted: { categoryId: string | null; total: Decimal }[] } {
  const byRoot = new Map<string | null, Expense[]>();
  for (const e of expenses) {
    const root = rootOf(e.categoria_id);
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root)!.push(e);
  }
  const lines = budgets.map((b) => {
    const c = new Converter(b.currency, rates);
    for (const e of byRoot.get(b.categoryId) ?? []) c.add(e.monto, e.moneda, e.day);
    return { ...b, ...budgetStatus(b.amount, c.value), missingRates: [...c.missing] };
  });
  const budgeted = new Set(budgets.map((b) => b.categoryId));
  const unbudgeted = [...byRoot.entries()]
    .filter(([root]) => !root || !budgeted.has(root))
    .map(([categoryId, items]) => {
      const c = new Converter(currency, rates);
      for (const e of items) c.add(e.monto, e.moneda, e.day);
      return { categoryId, total: c.value };
    })
    .filter((x) => x.total.gt(0))
    .sort((a, b) => b.total.comparedTo(a.total));
  return { lines, unbudgeted };
}

/** Totales de los presupuestos que están en `currency`. */
export function budgetTotals(lines: BudgetLine[], currency: string) {
  const same = lines.filter((l) => l.currency === currency);
  const budgeted = same.reduce((s, l) => s.plus(l.budgeted), d(0));
  const spent = same.reduce((s, l) => s.plus(l.spent), d(0));
  return { budgeted, spent, available: budgeted.minus(spent) };
}

/** Orden para mostrar: primero los excedidos, luego los cercanos al límite, luego por % usado. */
export const byUrgency = (a: BudgetLine, b: BudgetLine) => {
  const rank = { exceeded: 0, warning: 1, ok: 2 } as const;
  return rank[a.level] - rank[b.level] || b.pct.comparedTo(a.pct);
};
