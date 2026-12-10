import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { WalletCards } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { safeNext } from "@/config/routes";
import { todayIso } from "@/lib/dates";
import { loadTransferFormData } from "@/modules/transfers/form-data";
import { TransferForm } from "@/modules/transfers/transfer-form";

export const metadata: Metadata = { title: "Nueva transferencia" };

export default async function NewTransferPage({ searchParams }: { searchParams: Promise<{ desde?: string; hacia?: string; volver?: string }> }) {
  const { desde, hacia, volver } = await searchParams;
  const { accountOptions, rates, settings } = await loadTransferFormData();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Nueva transferencia" description="Mueve dinero entre tus cuentas, del mismo banco o de otro, en la misma moneda o en otra." />
      {accountOptions.length < 2 ? (
        <EmptyState
          icon={WalletCards}
          title="Necesitas al menos dos cuentas activas"
          description="Una transferencia saca dinero de una cuenta y lo pone en otra."
          action={
            <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
              Agregar cuenta
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <TransferForm
              accounts={accountOptions}
              rates={rates}
              baseCurrency={settings.baseCurrency}
              defaultDate={todayIso(settings.timeZone)}
              defaultFromId={accountOptions.some((a) => a.id === desde) ? desde : undefined}
              defaultToId={accountOptions.some((a) => a.id === hacia) ? hacia : undefined}
              idempotencyKey={randomUUID()}
              next={volver ? safeNext(volver) : undefined}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
