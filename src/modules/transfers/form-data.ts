import "server-only";
import { cardDebt, isCreditCard } from "@/modules/accounts/credit";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import type { AccountOption } from "@/modules/movements/movement-form";

/** Cuentas activas (más las de la transferencia que se edita), tipos de cambio y ajustes del perfil. */
export async function loadTransferFormData(keep: string[] = []) {
  const [accounts, rates, settings] = await Promise.all([listAccounts(), listExchangeRates(), getProfileSettings()]);
  const accountOptions: AccountOption[] = accounts
    .filter((a) => (a.active && a.bankActive) || keep.includes(a.id))
    .map((a) => ({
      id: a.id,
      label: `${a.bankName} · ${a.name}`,
      currency: a.currency,
      ...(isCreditCard(a) && { cardDebt: cardDebt(a.balance).toFixed(2) }),
    }));
  return { accountOptions, rates, settings };
}
