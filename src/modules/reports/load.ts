import "server-only";
import { dateInZone, todayIso } from "@/lib/dates";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import { isCreditCard } from "@/modules/accounts/credit";
import { listCategories } from "@/modules/categories/queries";
import { listMovementsSince } from "@/modules/dashboard/queries";
import { syncRecurring } from "@/modules/recurring/sync";
import { computeReport } from "./compute";
import { parsePeriod } from "./period";

export type ReportSearch = { periodo?: string; desde?: string; hasta?: string; cuenta?: string };

/** Todo lo que necesitan la página de reportes y la exportación, con los mismos filtros. */
export async function loadReport(sp: ReportSearch) {
  await syncRecurring();
  const settings = await getProfileSettings();
  const tz = settings.timeZone;
  const today = todayIso(tz);
  const period = parsePeriod(sp, today);
  const [accounts, rates, categories] = await Promise.all([listAccounts(), listExchangeRates(), listCategories()]);
  const account = sp.cuenta ? accounts.find((a) => a.id === sp.cuenta) : undefined;
  const movements = await listMovementsSince(period.from, tz, account?.id);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const currency = account?.currency ?? settings.baseCurrency;
  const report = computeReport({
    from: period.from,
    to: period.to,
    today,
    currency,
    // Con una cuenta elegida, se muestra esa cuenta aunque no sume al total
    accounts: (account ? [account] : accounts).map((a) => ({
      id: a.id,
      name: `${a.bankName} · ${a.name}`,
      currency: a.currency,
      balance: a.balance,
      active: a.active,
      includeInTotal: account ? true : a.includeInTotal,
      creditCard: isCreditCard(a),
      creditLimit: a.creditLimit,
    })),
    movements: movements.map((m) => ({ ...m, moneda: m.moneda.trim(), day: dateInZone(m.fecha, tz) })),
    rates,
    rootOf: (id) => (id ? (catById.get(id)?.padre_id ?? id) : null),
  });
  return { report, period, account, accounts, categories, catById, settings, today, tz };
}
