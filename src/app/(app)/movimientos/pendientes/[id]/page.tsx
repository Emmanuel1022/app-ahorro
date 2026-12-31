import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Amount } from "@/components/privacy";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { dateInZone, formatDate, todayIso } from "@/lib/dates";
import { loadMovementFormData } from "@/modules/movements/form-data";
import { MovementForm } from "@/modules/movements/movement-form";
import { getPendingMovement } from "@/modules/pending/queries";

export const metadata: Metadata = { title: "Revisar movimiento pendiente" };

export default async function ReviewPendingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getPendingMovement(id);
  if (!p) notFound();

  const { accountOptions, categoryTree, paymentMethods, settings } = await loadMovementFormData({
    accountId: p.cuenta_id ?? undefined,
    categoryId: p.categoria_id,
  });
  const tz = settings.timeZone;

  if (p.estado !== "pendiente")
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          title="Movimiento ya revisado"
          description={p.estado === "aceptado" ? "Este movimiento ya fue aceptado y está en Movimientos." : "Este movimiento fue descartado."}
        />
        <Link href="/movimientos/pendientes" className={buttonClasses("secondary")}>
          Volver a pendientes
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Revisar movimiento pendiente"
        description="Corrige lo que haga falta y acéptalo para registrarlo en tus movimientos."
      />
      <Card className="mb-4">
        <CardContent className="space-y-1 text-sm">
          <p className="font-medium">Según el aviso{p.origen_detalle ? ` (${p.origen_detalle})` : ""}:</p>
          <p className="text-muted">
            {formatDate(dateInZone(p.fecha, tz))} · {p.descripcion || "Sin descripción"} ·{" "}
            <Amount value={p.monto} currency={p.moneda} tone={p.tipo === "ingreso" ? "income" : "expense"} />
          </p>
          <p className="text-xs text-muted">El monto se registra en la moneda de la cuenta que elijas: si el aviso está en otra moneda, conviértelo antes de aceptar.</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <MovementForm
            pendingId={p.id}
            prefill={{
              tipo: p.tipo,
              cuenta_id: p.cuenta_id ?? undefined,
              categoria_id: p.categoria_id,
              monto: p.monto,
              descripcion: p.descripcion,
              metodo_pago_id: p.metodo_pago_id,
              referencia: p.referencia.slice(0, 60),
              observaciones: p.observaciones,
            }}
            movementDate={dateInZone(p.fecha, tz)}
            accounts={accountOptions}
            categories={categoryTree}
            paymentMethods={paymentMethods}
            defaultDate={todayIso(tz)}
            idempotencyKey={randomUUID()}
            next="/movimientos/pendientes"
          />
        </CardContent>
      </Card>
    </div>
  );
}
