import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { loadMovementFormData } from "@/modules/movements/form-data";
import { getRule } from "@/modules/recurring/queries";
import { DeleteRuleButton } from "@/modules/recurring/rule-actions";
import { RuleForm } from "@/modules/recurring/rule-form";

export const metadata: Metadata = { title: "Editar movimiento recurrente" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditRulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const rule = await getRule(id);
  if (!rule) notFound();
  const { accountOptions, categoryTree, paymentMethods, settings } = await loadMovementFormData({ accountId: rule.accountId, categoryId: rule.categoryId });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Editar movimiento recurrente"
        description="Los cambios aplican a las próximas fechas; lo ya registrado no cambia."
        actions={<DeleteRuleButton id={rule.id} name={rule.description} />}
      />
      <Card>
        <CardContent>
          <RuleForm rule={rule} accounts={accountOptions} categories={categoryTree} paymentMethods={paymentMethods} today={todayIso(settings.timeZone)} />
        </CardContent>
      </Card>
    </div>
  );
}
