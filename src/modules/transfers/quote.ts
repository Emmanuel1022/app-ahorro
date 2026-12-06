import type Decimal from "decimal.js";
import { d, round2, type MoneyInput } from "@/lib/money";

/**
 * Moneda en la que se expresa el tipo de cambio, como se acostumbra en Costa Rica:
 * "1 USD = ₡505". Es la moneda que no es la principal; si ninguna lo es, la de origen.
 */
export function quoteUnit(from: string, to: string, baseCurrency: string): string {
  if (from === baseCurrency) return to;
  return from;
}

/** Moneda que no es `unit` dentro del par. */
export const otherOf = (from: string, to: string, unit: string) => (unit === from ? to : from);

/** Monto que llega a la cuenta destino, dado lo enviado y el precio de 1 `unit`. */
export function receivedFor(sent: MoneyInput, unitRate: MoneyInput, from: string, unit: string): Decimal {
  return from === unit ? round2(d(sent).times(unitRate)) : round2(d(sent).div(unitRate));
}

/** Precio de 1 `unit` que resulta de lo enviado y lo recibido (hasta 6 decimales). */
export function impliedUnitRate(sent: MoneyInput, received: MoneyInput, from: string, unit: string): Decimal {
  const rate = from === unit ? d(received).div(sent) : d(sent).div(received);
  return rate.toDecimalPlaces(6);
}

/** "505.25" → "505,25" (es-CR, entre 2 y 6 decimales). */
export function formatRate(rate: MoneyInput): string {
  return new Intl.NumberFormat("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(d(rate).toNumber());
}
