import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Ban } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { safeNext } from "@/config/routes";
import { dateInZone, todayIso } from "@/lib/dates";
import { loadTransferFormData } from "@/modules/transfers/form-data";
import { getTransfer } from "@/modules/transfers/queries";
import { TransferForm } from "@/modules/transfers/transfer-form";

export const metadata: Metadata = { title: "Editar transferencia" };

export default async function EditTransferPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ volver?: string }>;
}) {
  const [{ id }, { volver }] = await Promise.all([params, searchParams]);
  const transfer = await getTransfer(id);
  if (!transfer) notFound();

  if (transfer.estado === "anulado") {
    return (
      <EmptyState
        icon={Ban}
        title="Esta transferencia está anulada"
        description={
          transfer.motivo_anulacion
            ? `Motivo: ${transfer.motivo_anulacion}. Si fue un error, regístrala de nuevo.`
            : "Ya no cuenta en los saldos. Si fue un error, regístrala de nuevo."
        }
        action={
          <Link href="/transferencias/nueva" className={buttonClasses("primary")}>
            Nueva transferencia
          </Link>
        }
      />
    );
  }

  const { accountOptions, rates, settings } = await loadTransferFormData([transfer.cuenta_origen_id, transfer.cuenta_destino_id]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Editar transferencia" />
      <Card>
        <CardContent>
          <TransferForm
            transfer={transfer}
            transferDate={dateInZone(transfer.fecha, settings.timeZone)}
            accounts={accountOptions}
            rates={rates}
            baseCurrency={settings.baseCurrency}
            defaultDate={todayIso(settings.timeZone)}
            idempotencyKey={randomUUID()}
            next={volver ? safeNext(volver) : undefined}
          />
        </CardContent>
      </Card>
    </div>
  );
}
