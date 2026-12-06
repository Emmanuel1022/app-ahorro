import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getProfileSettings, listAccounts, listCurrencies } from "@/modules/accounts/queries";
import { GoalForm } from "@/modules/goals/goal-form";

export const metadata: Metadata = { title: "Nueva meta" };

export default async function NewGoalPage() {
  const [accounts, currencies, settings] = await Promise.all([listAccounts(), listCurrencies(), getProfileSettings()]);
  const options = accounts.filter((a) => a.active && a.bankActive).map((a) => ({ id: a.id, label: `${a.bankName} · ${a.name}`, currency: a.currency }));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Nueva meta" description="Un objetivo de ahorro con monto y, si quieres, fecha." />
      <Card>
        <CardContent>
          <GoalForm accounts={options} currencies={currencies} baseCurrency={settings.baseCurrency} />
        </CardContent>
      </Card>
    </div>
  );
}
