import type { Metadata } from "next";
import Link from "next/link";
import { Building2, HandCoins, ListOrdered, Pencil, Plus, WalletCards } from "lucide-react";
import { Amount } from "@/components/privacy";
import { ToggleActiveButton } from "@/components/toggle-active-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, todayIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getProfileSettings, listAccounts, listExchangeRates } from "@/modules/accounts/queries";
import { cardDebt, isCreditCard } from "@/modules/accounts/credit";
import { CreditCardFacts, CreditUsageBar } from "@/modules/accounts/credit-card-details";
import { consolidatedTotal, countsForTotal, totalsByCurrency } from "@/modules/accounts/totals";
import { accountTypeLabel, maskAccountNumber, type AccountWithBalance } from "@/modules/accounts/types";
import { listBanks } from "@/modules/banks/queries";
import { syncRecurring } from "@/modules/recurring/sync";

export const metadata: Metadata = { title: "Cuentas" };

type Search = { banco?: string; inactivas?: string };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await syncRecurring();
  const { banco, inactivas } = await searchParams;
  const showInactive = inactivas === "1";
  const [banks, allAccounts, settings, rates] = await Promise.all([
    listBanks(),
    listAccounts(),
    getProfileSettings(),
    listExchangeRates(),
  ]);
  const bankFilter = banks.find((b) => b.id === banco);
  const scoped = bankFilter ? allAccounts.filter((a) => a.bankId === bankFilter.id) : allAccounts;
  const visible = showInactive ? scoped : scoped.filter((a) => a.active);
  const inactiveCount = scoped.length - scoped.filter((a) => a.active).length;

  const today = todayIso(settings.timeZone);
  const included = scoped.filter(countsForTotal);
  const totals = totalsByCurrency(included);
  // Deuda de tarjetas incluida en cada total (ya restada del saldo)
  const cardDebts = totalsByCurrency(
    included.filter(isCreditCard).map((a) => ({ ...a, balance: cardDebt(a.balance).toFixed(2) })),
  ).filter((t) => t.total.gt(0));
  const consolidated = consolidatedTotal(scoped, settings.baseCurrency, rates, today);

  const href = (p: Search) => {
    const q = new URLSearchParams();
    if (p.banco) q.set("banco", p.banco);
    if (p.inactivas) q.set("inactivas", p.inactivas);
    const s = q.toString();
    return s ? `/cuentas?${s}` : "/cuentas";
  };
  const newHref = bankFilter?.activo ? `/cuentas/nueva?banco=${bankFilter.id}` : "/cuentas/nueva";

  // Agrupa por banco (las cuentas ya vienen ordenadas por banco y nombre)
  const groups = new Map<string, AccountWithBalance[]>();
  for (const a of visible) groups.set(a.bankId, [...(groups.get(a.bankId) ?? []), a]);

  return (
    <>
      <PageHeader
        title="Cuentas"
        description={
          bankFilter ? `Cuentas de ${bankFilter.nombre}.` : "Tus cuentas de ahorro, corrientes, efectivo, inversión y tarjetas de crédito."
        }
        actions={
          allAccounts.length > 0 && (
            <Link href={newHref} className={buttonClasses("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              Agregar cuenta
            </Link>
          )
        }
      />

      {banks.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Primero agrega un banco"
          description="Cada cuenta pertenece a un banco. Crea uno y luego agrega sus cuentas."
          action={
            <Link href="/bancos/nuevo" className={buttonClasses("primary")}>
              Agregar banco
            </Link>
          }
        />
      ) : allAccounts.length === 0 ? (
        <EmptyState
          icon={WalletCards}
          title="Aún no hay cuentas"
          description="Crea una cuenta dentro de un banco, con su moneda y saldo inicial."
          action={
            <Link href={newHref} className={buttonClasses("primary")}>
              <Plus className="h-4 w-4" aria-hidden />
              Agregar cuenta
            </Link>
          }
        />
      ) : (
        <>
          <section aria-label="Saldos totales" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {totals.map((t) => (
              <Card key={t.currency}>
                <CardHeader>
                  <CardTitle>Saldo en {t.currency}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Amount value={t.total.toFixed(2)} currency={t.currency} className="text-2xl font-semibold" />
                  {cardDebts.find((c) => c.currency === t.currency) && (
                    <p className="mt-1 text-xs text-muted">
                      Ya resta{" "}
                      <Amount value={cardDebts.find((c) => c.currency === t.currency)!.total.toFixed(2)} currency={t.currency} /> de
                      deuda en tarjetas
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
            {consolidated && (
              <Card>
                <CardHeader>
                  <CardTitle>Total en {consolidated.currency}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Amount value={consolidated.total.toFixed(2)} currency={consolidated.currency} className="text-2xl font-semibold" />
                  <p className="mt-1 text-xs text-muted">
                    {consolidated.ratesUsed
                      .map((r) => `1 ${r.currency} = ${new Intl.NumberFormat("es-CR", { maximumFractionDigits: 4 }).format(r.rate.toNumber())} ${consolidated.currency}${r.effectiveDate ? ` (${formatDate(r.effectiveDate)})` : ""}`)
                      .join(" · ")}
                  </p>
                </CardContent>
              </Card>
            )}
            {totals.length === 0 && (
              <p className="text-sm text-muted sm:col-span-2">Ninguna cuenta activa suma al total.</p>
            )}
          </section>
          {!consolidated && totals.length > 1 && (
            <p className="-mt-3 mb-6 text-xs text-muted">
              Los totales se muestran por moneda. Con un tipo de cambio registrado verás también el total en {settings.baseCurrency}.
            </p>
          )}

          <nav aria-label="Filtrar por banco" className="mb-4 flex flex-wrap items-center gap-2">
            <FilterChip href={href({ inactivas })} active={!bankFilter}>
              Todos
            </FilterChip>
            {banks.map((b) => (
              <FilterChip key={b.id} href={href({ banco: b.id, inactivas })} active={bankFilter?.id === b.id}>
                {b.nombre}
              </FilterChip>
            ))}
            {inactiveCount > 0 && (
              <Link
                href={href({ banco: bankFilter?.id, inactivas: showInactive ? undefined : "1" })}
               
                className="ml-auto text-sm font-medium text-primary hover:underline"
              >
                {showInactive ? "Ocultar inactivas" : `Mostrar inactivas (${inactiveCount})`}
              </Link>
            )}
          </nav>

          {visible.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
              No hay cuentas activas{bankFilter ? ` en ${bankFilter.nombre}` : ""}.
            </p>
          ) : (
            <div className="space-y-4">
              {[...groups.entries()].map(([bankId, accounts]) => (
                <Card key={bankId}>
                  <div className="flex items-center gap-2 border-b border-border px-5 py-3">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: accounts[0].bankColor ?? "#475569" }} aria-hidden />
                    <h2 className="text-sm font-semibold">{accounts[0].bankName}</h2>
                    {!accounts[0].bankActive && <Badge tone="muted">Banco inactivo</Badge>}
                  </div>
                  <ul className="divide-y divide-border">
                    {accounts.map((a) => (
                      <AccountRow key={a.id} account={a} today={today} />
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
     
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-muted",
      )}
    >
      {children}
    </Link>
  );
}

function AccountRow({ account: a, today }: { account: AccountWithBalance; today: string }) {
  const masked = maskAccountNumber(a.accountNumber);
  const card = isCreditCard(a);
  return (
    <li aria-label={a.name} className={cn("flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center", !a.active && "opacity-70")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate font-medium">{a.name}</h3>
          <Badge>{accountTypeLabel(a.type)}</Badge>
          <Badge tone="muted">{a.currency}</Badge>
          {!a.active && <Badge tone="muted">Inactiva</Badge>}
          {a.active && !a.includeInTotal && <Badge tone="warning">No suma al total</Badge>}
        </div>
        {card ? (
          <div className="mt-1 space-y-1.5">
            {masked && <p className="text-xs text-muted tabular">{masked}</p>}
            <CreditCardFacts card={a} today={today} />
            <div className="max-w-sm">
              <CreditUsageBar card={a} />
            </div>
          </div>
        ) : (
          <p className="mt-0.5 text-xs text-muted">
            {masked && <span className="mr-2 tabular">{masked}</span>}
            Saldo inicial <Amount value={a.initialBalance} currency={a.currency} /> al {formatDate(a.initialBalanceDate)}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Amount
          value={a.balance}
          currency={a.currency}
          tone={a.balance.startsWith("-") ? "expense" : "neutral"}
          className="text-lg font-semibold sm:mr-2"
        />
        <div className="flex items-center">
          {card && a.active && (
            <Link
              href={`/transferencias/nueva?hacia=${a.id}&volver=${encodeURIComponent("/cuentas")}`}
              className={buttonClasses("ghost", "sm")}
              aria-label={`Pagar ${a.name}`}
            >
              <HandCoins className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Pagar</span>
            </Link>
          )}
          <Link href={`/movimientos?cuenta=${a.id}`} className={buttonClasses("ghost", "sm")} aria-label={`Movimientos de ${a.name}`}>
            <ListOrdered className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Movimientos</span>
          </Link>
          <Link href={`/cuentas/${a.id}/editar`} className={buttonClasses("ghost", "sm")} aria-label={`Editar ${a.name}`}>
            <Pencil className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Editar</span>
          </Link>
          <ToggleActiveButton kind="account" id={a.id} active={a.active} label={a.name} />
        </div>
      </div>
    </li>
  );
}
