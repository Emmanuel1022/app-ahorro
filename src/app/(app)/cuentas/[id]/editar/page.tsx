import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { AccountForm } from "@/modules/accounts/account-form";
import { accountHasMovements, getAccount, getProfileSettings, listCurrencies } from "@/modules/accounts/queries";
import { listBanks } from "@/modules/banks/queries";

export const metadata: Metadata = { title: "Editar cuenta" };

export default async function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getAccount(id);
  if (!account) notFound();
  const [banks, currencies, settings, locked] = await Promise.all([
    listBanks(),
    listCurrencies(),
    getProfileSettings(),
    accountHasMovements(id),
  ]);
  // Bancos activos, más el actual aunque esté inactivo
  const options = banks.filter((b) => b.activo || b.id === account.bankId).map((b) => ({ id: b.id, name: b.nombre }));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Editar cuenta" description={`${account.bankName} · ${account.name}`} />
      <Card>
        <CardContent>
          <AccountForm
            account={account}
            banks={options}
            currencies={currencies}
            defaultDate={todayIso(settings.timeZone)}
            locked={locked}
          />
        </CardContent>
      </Card>
    </div>
  );
}
