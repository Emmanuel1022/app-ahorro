import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Pencil, Plus, WalletCards } from "lucide-react";
import { Amount } from "@/components/privacy";
import { ToggleActiveButton } from "@/components/toggle-active-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listAccounts } from "@/modules/accounts/queries";
import { totalsByCurrency } from "@/modules/accounts/totals";
import type { AccountWithBalance } from "@/modules/accounts/types";
import { listBanks } from "@/modules/banks/queries";
import type { BankRow } from "@/modules/banks/types";
import { syncRecurring } from "@/modules/recurring/sync";

export const metadata: Metadata = { title: "Bancos" };

export default async function BanksPage() {
  await syncRecurring();
  const [banks, accounts] = await Promise.all([listBanks(), listAccounts()]);
  const active = banks.filter((b) => b.activo);
  const inactive = banks.filter((b) => !b.activo);

  return (
    <>
      <PageHeader
        title="Bancos"
        description="Las entidades donde tienes tus cuentas."
        actions={
          banks.length > 0 && (
            <Link href="/bancos/nuevo" className={buttonClasses("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              Agregar banco
            </Link>
          )
        }
      />

      {banks.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Aún no hay bancos"
          description="Agrega tu primer banco para empezar a registrar cuentas."
          action={
            <Link href="/bancos/nuevo" className={buttonClasses("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              Agregar banco
            </Link>
          }
        />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {active.map((b) => (
              <BankCard key={b.id} bank={b} accounts={accounts.filter((a) => a.bankId === b.id)} />
            ))}
          </ul>
          {active.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
              Todos tus bancos están desactivados.
            </p>
          )}
          {inactive.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-sm font-medium text-muted">Bancos inactivos</h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {inactive.map((b) => (
                  <BankCard key={b.id} bank={b} accounts={accounts.filter((a) => a.bankId === b.id)} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

function BankCard({ bank, accounts }: { bank: BankRow; accounts: AccountWithBalance[] }) {
  const activeAccounts = accounts.filter((a) => a.active);
  const totals = totalsByCurrency(activeAccounts);
  const color = bank.color ?? "#475569";

  return (
    <li aria-label={bank.nombre}>
      <Card className={bank.activo ? "flex h-full flex-col" : "flex h-full flex-col opacity-70"}>
        <div className="flex items-start gap-3 p-5 pb-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: color }}
            aria-hidden
          >
            {bank.nombre.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold">{bank.nombre}</h2>
              {!bank.activo && <Badge tone="muted">Inactivo</Badge>}
            </div>
            <p className="text-xs text-muted">
              {activeAccounts.length === 1 ? "1 cuenta activa" : `${activeAccounts.length} cuentas activas`}
            </p>
            {bank.descripcion && <p className="mt-1 line-clamp-2 text-sm text-muted">{bank.descripcion}</p>}
          </div>
        </div>

        <div className="flex-1 px-5 pb-4">
          {totals.length === 0 ? (
            <p className="text-sm text-muted">Sin cuentas activas</p>
          ) : (
            <dl className="space-y-1">
              {totals.map((t) => (
                <div key={t.currency} className="flex items-baseline justify-between gap-2">
                  <dt className="text-xs text-muted">{t.currency}</dt>
                  <dd>
                    <Amount value={t.total.toFixed(2)} currency={t.currency} className="font-semibold" />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-2">
          <Link href={`/cuentas?banco=${bank.id}`} className={buttonClasses("ghost", "sm")}>
            <WalletCards className="h-4 w-4" aria-hidden />
            Ver cuentas
          </Link>
          <Link href={`/bancos/${bank.id}/editar`} className={buttonClasses("ghost", "sm")} aria-label={`Editar ${bank.nombre}`}>
            <Pencil className="h-4 w-4" aria-hidden />
            Editar
          </Link>
          <span className="ml-auto">
            <ToggleActiveButton kind="bank" id={bank.id} active={bank.activo} label={bank.nombre} />
          </span>
        </div>
      </Card>
    </li>
  );
}
