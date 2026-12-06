import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { todayIso } from "@/lib/dates";
import { AccountForm } from "@/modules/accounts/account-form";
import { getProfileSettings, listCurrencies } from "@/modules/accounts/queries";
import { listBanks } from "@/modules/banks/queries";

export const metadata: Metadata = { title: "Nueva cuenta" };

export default async function NewAccountPage({ searchParams }: { searchParams: Promise<{ banco?: string }> }) {
  const { banco } = await searchParams;
  const [banks, currencies, settings] = await Promise.all([listBanks(), listCurrencies(), getProfileSettings()]);
  const activeBanks = banks.filter((b) => b.activo).map((b) => ({ id: b.id, name: b.nombre }));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Nueva cuenta" description="Una cuenta dentro de un banco, con su moneda y saldo inicial." />
      {activeBanks.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Primero agrega un banco"
          description="Cada cuenta pertenece a un banco. Crea uno y luego vuelve aquí."
          action={
            <Link href="/bancos/nuevo" className={buttonClasses("primary")}>
              Agregar banco
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <AccountForm
              banks={activeBanks}
              currencies={currencies}
              defaultBankId={activeBanks.some((b) => b.id === banco) ? banco : activeBanks.length === 1 ? activeBanks[0].id : undefined}
              defaultDate={todayIso(settings.timeZone)}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
