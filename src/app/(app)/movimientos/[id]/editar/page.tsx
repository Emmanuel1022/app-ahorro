import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Card, CardContent } from "@/components/ui/card";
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

  // Las piezas de una transferencia se editan desde la transferencia, para que las dos cuentas cuadren
  if (movement.transferencia_id) {
    const q = volver ? `?volver=${encodeURIComponent(safeNext(volver))}` : "";
    redirect(`/transferencias/${movement.transferencia_id}/editar${q}`);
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
