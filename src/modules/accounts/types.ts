export const ACCOUNT_TYPES = [
  { value: "ahorro", label: "Ahorro" },
  { value: "corriente", label: "Corriente" },
  { value: "efectivo", label: "Efectivo" },
  { value: "inversion", label: "Inversión" },
  { value: "tarjeta_credito", label: "Tarjeta de crédito" },
  { value: "otra", label: "Otra" },
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number]["value"];

export const CREDIT_CARD = "tarjeta_credito";

export const accountTypeLabel = (t: string) => ACCOUNT_TYPES.find((x) => x.value === t)?.label ?? t;

/** Cuenta con su saldo calculado (`cuentas` + `v_saldos_cuentas`). Montos como string exacto. */
export type AccountWithBalance = {
  id: string;
  bankId: string;
  bankName: string;
  bankColor: string | null;
  bankActive: boolean;
  name: string;
  accountNumber: string | null;
  type: AccountType;
  currency: string;
  initialBalance: string;
  initialBalanceDate: string;
  description: string | null;
  active: boolean;
  includeInTotal: boolean;
  balance: string;
  /** Solo tarjetas de crédito (null si no se indicó). */
  creditLimit: string | null;
  statementDay: number | null;
  dueDay: number | null;
  lastMovementAt: string | null;
};

export type Currency = { code: string; name: string; symbol: string };

/** "CR12 0152 0200 1026 2840 66" → "•••• 4066". */
export function maskAccountNumber(n: string | null): string | null {
  if (!n) return null;
  const digits = n.replace(/\s+/g, "");
  return digits.length <= 4 ? digits : `•••• ${digits.slice(-4)}`;
}
