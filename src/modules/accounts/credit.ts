import type Decimal from "decimal.js";
import { d } from "@/lib/money";
import { CREDIT_CARD } from "./types";

/**
 * Tarjetas de crédito. Se guardan como una cuenta cuyo saldo es negativo
 * cuando se le debe: las compras lo bajan y los pagos lo suben.
 */
export const isCreditCard = (a: { type: string }) => a.type === CREDIT_CARD;

/** Lo que se le debe a la tarjeta (0 si está al día o con saldo a favor). */
export function cardDebt(balance: string): Decimal {
  const b = d(balance);
  return b.isNegative() ? b.neg() : d(0);
}

/** Crédito disponible: límite menos deuda (nunca negativo). null si no hay límite. */
export function cardAvailable(balance: string, limit: string | null): Decimal | null {
  if (!limit) return null;
  const avail = d(limit).plus(balance);
  return avail.isNegative() ? d(0) : avail;
}

/** Porcentaje del límite usado (0–100+). null si no hay límite. */
export function cardUsage(balance: string, limit: string | null): number | null {
  if (!limit || d(limit).lte(0)) return null;
  return cardDebt(balance).div(limit).times(100).toNumber();
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * Próxima fecha (hoy incluido) en que cae el día `day` del mes. Si el mes es
 * más corto (p. ej. día 31 en febrero), se usa su último día.
 */
export function nextMonthlyDate(day: number, today: string): string {
  const [y, m, dd] = today.split("-").map(Number);
  const at = (yy: number, mm: number) => {
    const real = Math.min(day, daysInMonth(yy, mm));
    return `${yy}-${String(mm).padStart(2, "0")}-${String(real).padStart(2, "0")}`;
  };
  if (Math.min(day, daysInMonth(y, m)) >= dd) return at(y, m);
  return m === 12 ? at(y + 1, 1) : at(y, m + 1);
}

/** Días que faltan de `from` a `to` (fechas "YYYY-MM-DD"). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
