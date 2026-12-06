import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ArrowLeftRight } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { dateInZone, todayIso } from "@/lib/dates";
import { safeNext } from "@/config/routes";
import { loadMovementFormData } from "@/modules/movements/form-data";
import { MovementForm } from "@/modules/movements/movement-form";
import { getMovement } from "@/modules/movements/queries";

export const metadata: Metadata = { title: "Editar movimiento" };

export default async function EditMovementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ volver?: string }>;
}) {
  const [{ id }, { volver }] = await Promise.all([params, searchParams]);
  const movement = await getMovement(id);
  if (!movement) notFound();

  if (movement.transferencia_id) {
    return (
      <EmptyState
        icon={ArrowLeftRight}
        title="Este movimiento es parte de una transferencia"
        description="Se edita o anula desde la transferencia, para que las dos cuentas queden cuadradas."
        action={
          <Link href="/transferencias" className={buttonClasses("primary")}>
            Ir a Transferencias
          </Link>
        }
      />
    );
  }

  const { accountOptions, categoryTree, paymentMethods, settings } = await loadMovementFormData({
    accountId: movement.cuenta_id,
    categoryId: movement.categoria_id,
  });

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Editar movimiento" description={movement.estado === "anulado" ? "Este movimiento está anulado." : undefined} />
      <Card>
        <CardContent>
          <MovementForm
            movement={movement}
            movementDate={dateInZone(movement.fecha, settings.timeZone)}
            accounts={accountOptions}
            categories={categoryTree}
            paymentMethods={paymentMethods}
            defaultDate={todayIso(settings.timeZone)}
            idempotencyKey={randomUUID()}
            next={volver ? safeNext(volver) : undefined}
          />
        </CardContent>
      </Card>
    </div>
  );
}
