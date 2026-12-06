import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { BankForm } from "@/modules/banks/bank-form";
import { getBank } from "@/modules/banks/queries";

export const metadata: Metadata = { title: "Editar banco" };

export default async function EditBankPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bank = await getBank(id);
  if (!bank) notFound();
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Editar banco" description={bank.nombre} />
      <Card>
        <CardContent>
          <BankForm bank={bank} />
        </CardContent>
      </Card>
    </div>
  );
}
