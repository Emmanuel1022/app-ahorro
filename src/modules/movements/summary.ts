import type Decimal from "decimal.js";
import { d } from "@/lib/money";
import type { MovementRow } from "./types";

export type CurrencySummary = { currency: string; income: Decimal; expense: Decimal; balance: Decimal };

/**
 * Ingresos, gastos y balance por moneda (nunca se mezclan monedas). Solo cuenta movimientos
 * activos de ingreso o gasto: transferencias y ajustes no son ingresos ni gastos.
 */
export function summarizeByCurrency(rows: Pick<MovementRow, "tipo" | "estado" | "monto" | "moneda">[]): CurrencySummary[] {
  const map = new Map<string, CurrencySummary>();
  for (const r of rows) {
    if (r.estado !== "activo" || (r.tipo !== "ingreso" && r.tipo !== "gasto")) continue;
    const s = map.get(r.moneda) ?? { currency: r.moneda, income: d(0), expense: d(0), balance: d(0) };
    if (r.tipo === "ingreso") s.income = s.income.plus(r.monto);
    else s.expense = s.expense.plus(r.monto);
    s.balance = s.income.minus(s.expense);
    map.set(r.moneda, s);
  }
  const rank = (c: string) => (c === "CRC" ? 0 : c === "USD" ? 1 : 2);
  return [...map.values()].sort((a, b) => rank(a.currency) - rank(b.currency) || a.currency.localeCompare(b.currency));
}

/** Agrupa movimientos por día (ya vienen ordenados por fecha descendente). */
export function groupByDay<T>(rows: T[], dayOf: (r: T) => string): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const r of rows) {
    const day = dayOf(r);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(r);
    else groups.push({ day, items: [r] });
  }
  return groups;
}
