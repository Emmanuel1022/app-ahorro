import Decimal from "decimal.js";
import { dueDatesBetween, firstDueDate, nextDueDate, type Frequency } from "@/server/services/recurring-dates";
import type { RecurringRule } from "./types";

export const FREQUENCIES: { value: Frequency; label: string; hint: string }[] = [
  { value: "semanal", label: "Semanal", hint: "Cada 7 días" },
  { value: "quincenal", label: "Quincenal", hint: "El 15 y el último día de cada mes" },
  { value: "mensual", label: "Mensual", hint: "El mismo día cada mes" },
  { value: "anual", label: "Anual", hint: "La misma fecha cada año" },
];

export const frequencyLabel = (f: Frequency) => FREQUENCIES.find((x) => x.value === f)?.label ?? f;

/** Suma días a una fecha "YYYY-MM-DD". */
export function addDays(date: string, n: number): string {
  const [y, m, day] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

/**
 * Primera fecha de la regla en o después de `from`. Las fechas anteriores no se registran:
 * así una regla nueva (o reanudada) no duplica lo que ya se anotó a mano.
 */
export function firstOnOrAfter(start: string, frequency: Frequency, from: string): string {
  let cur = firstDueDate(start, frequency);
  while (cur < from) cur = nextDueDate(cur, frequency, start);
  return cur;
}

/** La regla ya pasó su fecha de fin. */
export const isFinished = (r: Pick<RecurringRule, "endDate" | "nextDate">) => Boolean(r.endDate && r.nextDate > r.endDate);

/** Fechas vencidas hasta hoy (incluido) y la próxima fecha que queda en la regla. */
export function planSync(rule: Pick<RecurringRule, "nextDate" | "frequency" | "startDate" | "endDate">, today: string) {
  const dates = dueDatesBetween(rule.nextDate, today, rule.frequency, rule.startDate, rule.endDate);
  const next = dates.length ? nextDueDate(dates[dates.length - 1], rule.frequency, rule.startDate) : rule.nextDate;
  return { dates, next };
}

export type Upcoming = { rule: RecurringRule; date: string };

/** Lo que viene en los próximos `days` días (después de hoy), ordenado por fecha. */
export function upcoming(rules: RecurringRule[], today: string, days: number): Upcoming[] {
  const until = addDays(today, days);
  const out: Upcoming[] = [];
  for (const rule of rules) {
    if (!rule.active || isFinished(rule)) continue;
    for (const date of dueDatesBetween(rule.nextDate, until, rule.frequency, rule.startDate, rule.endDate, 60)) {
      if (date > today) out.push({ rule, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.rule.description.localeCompare(b.rule.description, "es"));
}

const PER_MONTH: Record<Frequency, Decimal.Value> = { semanal: new Decimal(52).div(12), quincenal: 2, mensual: 1, anual: new Decimal(1).div(12) };

/** Equivalente mensual de un monto según su frecuencia (semanal = 52 / 12 veces al mes). */
export const monthlyEquivalent = (amount: Decimal.Value, frequency: Frequency) => new Decimal(amount).times(PER_MONTH[frequency]);
