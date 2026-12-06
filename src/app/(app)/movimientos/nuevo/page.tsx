import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { WalletCards } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { safeNext } from "@/config/routes";
import { loadMovementFormData } from "@/modules/movements/form-data";
import { MovementForm } from "@/modules/movements/movement-form";
import type { EditableKind } from "@/modules/movements/types";

export const metadata: Metadata = { title: "Registrar movimiento" };

type Search = { tipo?: string; cuenta?: string; volver?: string };

export default async function NewMovementPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tipo, cuenta, volver } = await searchParams;
  const { accountOptions, categoryTree, paymentMethods, settings } = await loadMovementFormData();
  const kind: EditableKind = tipo === "ingreso" || tipo === "ajuste" ? tipo : "gasto";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Registrar movimiento" description="Un ingreso, un gasto o un ajuste de saldo." />
      {accountOptions.length === 0 ? (
        <EmptyState
          icon={WalletCards}
          title="Primero crea una cuenta"
          description="Cada movimiento se registra en una cuenta activa."
          action={
            <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
              Agregar cuenta
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <MovementForm
              accounts={accountOptions}
              categories={categoryTree}
              paymentMethods={paymentMethods}
              defaultKind={kind}
              defaultAccountId={accountOptions.some((a) => a.id === cuenta) ? cuenta : undefined}
              defaultDate={todayIso(settings.timeZone)}
              idempotencyKey={randomUUID()}
              next={volver ? safeNext(volver) : undefined}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
