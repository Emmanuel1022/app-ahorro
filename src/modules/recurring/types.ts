import type { Frequency } from "@/server/services/recurring-dates";

export type RecurringKind = "ingreso" | "gasto";
export type RecurringMode = "automatico" | "confirmar";

export type RecurringRule = {
  id: string;
  kind: RecurringKind;
  accountId: string;
  categoryId: string;
  amount: string;
  description: string;
  paymentMethodId: string | null;
  frequency: Frequency;
  startDate: string;
  endDate: string | null;
  nextDate: string;
  mode: RecurringMode;
  active: boolean;
};

/** Una fecha vencida que espera que el usuario la registre u omita. */
export type PendingOccurrence = {
  id: string;
  ruleId: string;
  date: string;
};
