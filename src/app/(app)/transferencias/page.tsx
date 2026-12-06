import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { dateInZone, formatDate, formatMonth, shiftMonth, todayIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getProfileSettings, listAccounts } from "@/modules/accounts/queries";
import { groupByDay } from "@/modules/movements/summary";
import { VoidButton } from "@/modules/movements/void-button";
import { listTransfers } from "@/modules/transfers/queries";
import { formatRate, otherOf, quoteUnit, impliedUnitRate } from "@/modules/transfers/quote";
import type { TransferRow } from "@/modules/transfers/types";

export const metadata: Metadata = { title: "Transferencias" };

type Search = { mes?: string; anuladas?: string };

export default async function TransfersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const settings = await getProfileSettings();
  const tz = settings.timeZone;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : todayIso(tz).slice(0, 7);
  const includeVoided = sp.anuladas === "1";

  const [accounts, rows] = await Promise.all([listAccounts(), listTransfers({ month, timeZone: tz, includeVoided })]);
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const days = groupByDay(rows, (r) => dateInZone(r.fecha, tz));

  const qs = (p: Partial<Search>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...p })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/transferencias?${s}` : "/transferencias";
  };
  const back = qs({});
  const activeAccounts = accounts.filter((a) => a.active && a.bankActive).length;

  return (
    <>
      <PageHeader
        title="Transferencias"
        description="Dinero que mueves entre tus cuentas. No cuenta como ingreso ni como gasto."
        actions={
          <Link href={`/transferencias/nueva?volver=${encodeURIComponent(back)}`} className={buttonClasses("primary")}>
            <Plus className="h-4 w-4" aria-hidden />
            Nueva transferencia
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={qs({ mes: shiftMonth(month, -1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
        <h2 className="min-w-44 text-center text-base font-semibold" aria-live="polite">
          {formatMonth(month)}
        </h2>
        <Link href={qs({ mes: shiftMonth(month, 1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes siguiente">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
        <Link href={qs({ anuladas: includeVoided ? undefined : "1" })} className="ml-auto text-sm font-medium text-primary hover:underline">
          {includeVoided ? "Ocultar anuladas" : "Ver anuladas"}
        </Link>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={ArrowLeftRight}
          title="No hay transferencias este mes"
          description="Cuando pases dinero de una cuenta a otra, regístralo aquí para que los dos saldos cuadren."
          action={
            activeAccounts < 2 ? (
              <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
                Agrega otra cuenta
              </Link>
            ) : (
              <Link href={`/transferencias/nueva?volver=${encodeURIComponent(back)}`} className={buttonClasses("primary")}>
                Registrar transferencia
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {days.map(({ day, items }) => (
            <section key={day} aria-label={formatDate(day)}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{formatDate(day)}</h3>
              <Card>
                <ul className="divide-y divide-border">
                  {items.map((t) => {
                    const from = accById.get(t.cuenta_origen_id);
                    const to = accById.get(t.cuenta_destino_id);
                    return (
                      <TransferLine
                        key={t.id}
                        t={t}
                        fromText={from ? `${from.bankName} · ${from.name}` : "Cuenta"}
                        toText={to ? `${to.bankName} · ${to.name}` : "Cuenta"}
                        fromCur={from?.currency ?? ""}
                        toCur={to?.currency ?? ""}
                        baseCurrency={settings.baseCurrency}
                        back={back}
                      />
                    );
                  })}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function TransferLine({
  t,
  fromText,
  toText,
  fromCur,
  toCur,
  baseCurrency,
  back,
}: {
  t: TransferRow;
  fromText: string;
  toText: string;
  fromCur: string;
  toCur: string;
  baseCurrency: string;
  back: string;
}) {
  const voided = t.estado === "anulado";
  const title = t.descripcion || `${fromText} → ${toText}`;
  const cross = Boolean(t.tipo_cambio) && fromCur !== toCur;
  const unit = cross ? quoteUnit(fromCur, toCur, baseCurrency) : "";
  const details = [
    t.descripcion ? `${fromText} → ${toText}` : "",
    cross ? `1 ${unit} = ${formatRate(impliedUnitRate(t.monto_enviado, t.monto_recibido, fromCur, unit))} ${otherOf(fromCur, toCur, unit)}` : "",
    voided && t.motivo_anulacion ? `Motivo: ${t.motivo_anulacion}` : "",
  ].filter(Boolean);

  return (
    <li aria-label={title} className={cn("flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center", voided && "opacity-60")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <ArrowLeftRight className="mt-1 h-4 w-4 shrink-0 text-transfer" aria-hidden />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("truncate font-medium", voided && "line-through")}>{title}</span>
            {voided && <Badge tone="warning">Anulada</Badge>}
          </div>
          {details.length > 0 && <p className="truncate text-xs text-muted">{details.join(" · ")}</p>}
          {t.comision !== "0.00" && (
            <p className="text-xs text-muted">
              Comisión: <Amount value={t.comision} currency={fromCur} />
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-1 pl-7 sm:justify-end sm:pl-0">
        <span className={cn("flex items-center gap-1.5 text-base font-semibold sm:mr-2", voided && "line-through")}>
          <Amount value={t.monto_enviado} currency={fromCur} tone="transfer" />
          {cross && (
            <>
              <ArrowRight className="h-4 w-4 text-muted" aria-label="se convierten en" />
              <Amount value={t.monto_recibido} currency={toCur} tone="transfer" />
            </>
          )}
        </span>
        {!voided && (
          <div className="flex flex-wrap items-center justify-end">
            <Link
              href={`/transferencias/${t.id}/editar?volver=${encodeURIComponent(back)}`}
              className={buttonClasses("ghost", "sm")}
              aria-label={`Editar ${title}`}
            >
              <Pencil className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Editar</span>
            </Link>
            <VoidButton id={t.id} voided={voided} label={title} kind="transfer" />
          </div>
        )}
      </div>
    </li>
  );
}
