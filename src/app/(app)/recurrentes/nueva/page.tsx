import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { Repeat } from "lucide-react";
import { loadMovementFormData } from "@/modules/movements/form-data";
import { RuleForm } from "@/modules/recurring/rule-form";

export const metadata: Metadata = { title: "Nuevo movimiento recurrente" };

export default async function NewRulePage() {
  const { accountOptions, categoryTree, paymentMethods, settings } = await loadMovementFormData();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Nuevo movimiento recurrente" description="Algo que se repite: salario, alquiler, servicios o suscripciones." />
      {accountOptions.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title="Primero crea una cuenta"
          action={
            <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
              Crear cuenta
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <RuleForm accounts={accountOptions} categories={categoryTree} paymentMethods={paymentMethods} today={todayIso(settings.timeZone)} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
