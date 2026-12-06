import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getProfileSettings, listAccounts, listCurrencies } from "@/modules/accounts/queries";
import { GoalForm } from "@/modules/goals/goal-form";
import { getGoal } from "@/modules/goals/queries";

export const metadata: Metadata = { title: "Editar meta" };

export default async function EditGoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [goal, accounts, currencies, settings] = await Promise.all([getGoal(id), listAccounts(), listCurrencies(), getProfileSettings()]);
  if (!goal) notFound();
  const options = accounts
    .filter((a) => (a.active && a.bankActive) || a.id === goal.accountId)
    .map((a) => ({ id: a.id, label: `${a.bankName} · ${a.name}`, currency: a.currency }));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Editar meta" />
      <Card>
        <CardContent>
          <GoalForm goal={goal} accounts={options} currencies={currencies} baseCurrency={settings.baseCurrency} />
        </CardContent>
      </Card>
    </div>
  );
}
