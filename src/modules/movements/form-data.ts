import "server-only";
import { getProfileSettings, listAccounts } from "@/modules/accounts/queries";
import { listCategories } from "@/modules/categories/queries";
import { buildCategoryTree } from "@/modules/categories/types";
import type { AccountOption } from "./movement-form";
import { listPaymentMethods } from "./queries";

/** Datos que necesita el formulario: cuentas y categorías activas (más las ya usadas por el movimiento). */
export async function loadMovementFormData(keep: { accountId?: string; categoryId?: string | null } = {}) {
  const [accounts, categories, paymentMethods, settings] = await Promise.all([
    listAccounts(),
    listCategories(),
    listPaymentMethods(),
    getProfileSettings(),
  ]);
  const accountOptions: AccountOption[] = accounts
    .filter((a) => (a.active && a.bankActive) || a.id === keep.accountId)
    .map((a) => ({ id: a.id, label: `${a.bankName} · ${a.name}`, currency: a.currency }));
  const usable = categories.filter((c) => c.activa || c.id === keep.categoryId);
  return { accountOptions, categoryTree: buildCategoryTree(usable), paymentMethods, settings, hasAccounts: accounts.length > 0 };
}
