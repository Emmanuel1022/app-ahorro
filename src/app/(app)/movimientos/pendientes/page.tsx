import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, Inbox, Mail } from "lucide-react";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { dateInZone, formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getProfileSettings, listAccounts } from "@/modules/accounts/queries";
import { listCategories } from "@/modules/categories/queries";
import { categoryLabel } from "@/modules/categories/types";
import { AcceptAsIsButton, DiscardButton } from "@/modules/pending/pending-buttons";
import { listPendingMovements, listRecentlyDiscarded } from "@/modules/pending/queries";
import type { PendingMovementRow } from "@/modules/pending/types";

export const metadata: Metadata = { title: "Movimientos pendientes" };

export default async function PendingMovementsPage() {
  const [settings, pending, discarded, accounts, categories] = await Promise.all([
    getProfileSettings(),
    listPendingMovements(),
    listRecentlyDiscarded(),
    listAccounts(),
    listCategories(),
  ]);
  const tz = settings.timeZone;
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const catById = new Map(categories.map((c) => [c.id, c]));

  const line = (p: PendingMovementRow, kind: "pending" | "discarded") => {
    const acc = p.cuenta_id ? accById.get(p.cuenta_id) : undefined;
    const cat = p.categoria_id ? catById.get(p.categoria_id) : undefined;
    const title = p.descripcion || (p.tipo === "ingreso" ? "Ingreso" : "Gasto");
    const currencyMismatch = Boolean(acc && acc.currency !== p.moneda);
    const ready = Boolean(acc && cat && !currencyMismatch);
    return (
      <li key={p.id} aria-label={title} className={cn("flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center", kind === "discarded" && "opacity-70")}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{title}</span>
            {p.origen === "correo" && (
              <Badge tone="muted">
                <Mail className="mr-1 h-3 w-3" aria-hidden />
                {p.origen_detalle || "Correo del banco"}
              </Badge>
            )}
            {currencyMismatch && <Badge tone="warning">Aviso en {p.moneda}, cuenta en {acc!.currency}</Badge>}
          </div>
          <p className="truncate text-xs text-muted">
            {[
              formatDate(dateInZone(p.fecha, tz)),
              acc ? `${acc.bankName} · ${acc.name}` : "Sin cuenta",
              cat ? categoryLabel(cat, catById) : "Sin categoría",
            ].join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 sm:justify-end">
          <span className="text-base font-semibold sm:mr-2">
            <span aria-hidden className={p.tipo === "ingreso" ? "text-income" : "text-expense"}>
              {p.tipo === "ingreso" ? "+" : "−"}
            </span>
            <Amount value={p.monto} currency={p.moneda} tone={p.tipo === "ingreso" ? "income" : "expense"} />
          </span>
          {kind === "pending" ? (
            <div className="flex flex-wrap items-center justify-end gap-1">
              {ready && <AcceptAsIsButton id={p.id} label={title} />}
              <Link
                href={`/movimientos/pendientes/${p.id}`}
                className={buttonClasses(ready ? "ghost" : "primary", "sm")}
                aria-label={`Revisar ${title}`}
              >
                {ready ? "Editar" : "Revisar y aceptar"}
              </Link>
              <DiscardButton id={p.id} label={title} />
            </div>
          ) : (
            <DiscardButton id={p.id} label={title} restore />
          )}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="Movimientos pendientes"
        description="Movimientos que llegaron por correo del banco. No cuentan en tus saldos ni reportes hasta que los aceptes."
        actions={
          <Link href="/movimientos" className={buttonClasses("secondary")}>
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Movimientos
          </Link>
        }
      />

      {pending.length === 0 ? (
        <EmptyState icon={Inbox} title="No hay movimientos pendientes" description="Cuando llegue un aviso del banco lo verás aquí para aceptarlo o descartarlo." />
      ) : (
        <Card>
          <ul className="divide-y divide-border">{pending.map((p) => line(p, "pending"))}</ul>
        </Card>
      )}

      {discarded.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-medium text-muted">Descartados en los últimos 30 días ({discarded.length})</summary>
          <Card className="mt-3">
            <ul className="divide-y divide-border">{discarded.map((p) => line(p, "discarded"))}</ul>
          </Card>
        </details>
      )}
    </>
  );
}
