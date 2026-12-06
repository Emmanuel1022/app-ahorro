import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { BankForm } from "@/modules/banks/bank-form";

export const metadata: Metadata = { title: "Nuevo banco" };

export default function NewBankPage() {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Nuevo banco" description="La entidad donde tienes una o más cuentas." />
      <Card>
        <CardContent>
          <BankForm />
        </CardContent>
      </Card>
    </div>
  );
}
