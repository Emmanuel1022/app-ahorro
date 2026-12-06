import type Decimal from "decimal.js";
import { d, round2, type MoneyInput } from "@/lib/money";

export const PRIORITIES = [
  { value: "alta", label: "Alta" },
  { value: "media", label: "Media" },
  { value: "baja", label: "Baja" },
] as const;
export type Priority = (typeof PRIORITIES)[number]["value"];

export const GOAL_STATUSES = [
  { value: "activa", label: "Activa" },
  { value: "pausada", label: "Pausada" },
  { value: "completada", label: "Completada" },
  { value: "cancelada", label: "Cancelada" },
] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number]["value"];

export type GoalProgress = {
  saved: Decimal;
  target: Decimal;
  remaining: Decimal;
  /** Porcentaje para mostrar la barra: nunca pasa de 100. */
  barPct: number;
  /** Porcentaje real (puede pasar de 100). */
  pct: Decimal;
  reached: boolean;
};

/** Acumulado = aportes − retiros; avance = acumulado / objetivo, con tope visual de 100 %. */
export function goalProgress(saved: MoneyInput, target: MoneyInput): GoalProgress {
  const s = round2(saved);
  const t = round2(target);
  const pct = t.gt(0) ? s.div(t).times(100) : d(0);
  return {
    saved: s,
    target: t,
    remaining: d(0).gt(t.minus(s)) ? d(0) : t.minus(s),
    barPct: Math.min(100, Math.max(0, pct.toNumber())),
    pct: pct.toDecimalPlaces(1),
    reached: s.gte(t),
  };
}

/** Meses calendario desde `today` hasta `targetDate` (contando el mes actual). */
export function monthsUntil(targetDate: string, today: string): number {
  const [ty, tm] = targetDate.split("-").map(Number);
  const [y, m] = today.split("-").map(Number);
  return (ty - y) * 12 + (tm - m) + 1;
}

/**
 * Cuánto apartar por mes para llegar a tiempo. null si no hay fecha, si ya se alcanzó
 * o si la fecha ya pasó (`overdue`).
 */
export function monthlyPlan(p: GoalProgress, targetDate: string | null, today: string): { perMonth: Decimal; months: number } | { overdue: true } | null {
  if (!targetDate || p.reached) return null;
  if (targetDate < today) return { overdue: true };
  const months = Math.max(1, monthsUntil(targetDate, today));
  return { perMonth: round2(p.remaining.div(months)), months };
}

/**
 * Si los apartados de una cuenta superan su saldo, cuánto sobra (para advertir). null si no.
 */
export function overcommitted(savedForAccount: MoneyInput, accountBalance: MoneyInput): Decimal | null {
  const excess = d(savedForAccount).minus(accountBalance);
  return excess.gt(0) ? round2(excess) : null;
}
