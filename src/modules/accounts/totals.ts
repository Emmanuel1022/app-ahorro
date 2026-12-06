import type Decimal from "decimal.js";
import { d } from "@/lib/money";
import { consolidate, type Consolidated, type ExchangeRate } from "@/server/services/fx";

type Summable = { currency: string; balance: string; active: boolean; includeInTotal: boolean };

/** Cuentas que cuentan para el saldo total: activas y marcadas para sumarse. */
export const countsForTotal = (a: Summable) => a.active && a.includeInTotal;

/**
 * Suma saldos por moneda, sin mezclar monedas. Orden: CRC, USD y luego alfabético.
 */
export function totalsByCurrency(accounts: Summable[]): { currency: string; total: Decimal }[] {
  const map = new Map<string, Decimal>();
  for (const a of accounts) map.set(a.currency, (map.get(a.currency) ?? d(0)).plus(a.balance));
  const rank = (c: string) => (c === "CRC" ? 0 : c === "USD" ? 1 : 2);
  return [...map.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((x, y) => rank(x.currency) - rank(y.currency) || x.currency.localeCompare(y.currency));
}

/**
 * Saldo total en la moneda principal. Solo hay total consolidado si hay más de una
 * moneda y existe tipo de cambio para todas; si no, se muestran los totales por moneda.
 */
export function consolidatedTotal(
  accounts: Summable[],
  baseCurrency: string,
  rates: ExchangeRate[],
  on: string,
): Consolidated | null {
  const included = accounts.filter(countsForTotal);
  const currencies = new Set(included.map((a) => a.currency));
  if (currencies.size < 2) return null;
  const result = consolidate(
    included.map((a) => ({ amount: a.balance, currency: a.currency })),
    baseCurrency,
    rates,
    on,
  );
  return result.unconverted.length ? null : result;
}
