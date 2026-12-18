import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ChevronLeft, ChevronRight, ListOrdered, Pencil, Plus } from "lucide-react";
import { Amount } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { dateInZone, formatDate, formatMonth, shiftMonth, todayIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getProfileSettings, listAccounts } from "@/modules/accounts/queries";
import { listCategories } from "@/modules/categories/queries";
import { buildCategoryTree, categoryLabel, type CategoryRow } from "@/modules/categories/types";
import { listMovements, listPaymentMethods, MAX_ROWS } from "@/modules/movements/queries";
import { groupByDay, summarizeByCurrency } from "@/modules/movements/summary";
import { KIND_LABEL, type MovementRow } from "@/modules/movements/types";
import { VoidButton } from "@/modules/movements/void-button";
import { PendingBanner } from "@/modules/pending/pending-banner";
import { countPendingMovements } from "@/modules/pending/queries";
import { syncRecurring } from "@/modules/recurring/sync";

export const metadata: Metadata = { title: "Movimientos" };

type Search = { mes?: string; cuenta?: string; tipo?: string; categoria?: string; q?: string; anulados?: string };

const KIND_FILTERS = [
  { value: "", label: "Todos los tipos" },
  { value: "gasto", label: "Gastos" },
  { value: "ingreso", label: "Ingresos" },
  { value: "ajuste", label: "Ajustes" },
  { value: "transferencia", label: "Transferencias" },
];

export default async function MovementsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await syncRecurring();
  const sp = await searchParams;
  const settings = await getProfileSettings();
  const tz = settings.timeZone;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : todayIso(tz).slice(0, 7);
  const search = sp.q?.trim().slice(0, 100) || undefined;

  const [accounts, categories, paymentMethods, pendingCount] = await Promise.all([
    listAccounts(),
    listCategories(),
    listPaymentMethods(),
    countPendingMovements(),
  ]);
  const catById = new Map(categories.map((c) => [c.id, c]));
  // Filtrar por una categoría principal incluye sus subcategorías
  const categoryIds = sp.categoria
    ? [sp.categoria, ...categories.filter((c) => c.padre_id === sp.categoria).map((c) => c.id)]
    : undefined;

  const rows = await listMovements({
    month,
    timeZone: tz,
    accountId: sp.cuenta || undefined,
    kind: sp.tipo || undefined,
    categoryIds,
    search,
    includeVoided: sp.anulados === "1",
  });
  const summary = summarizeByCurrency(rows);
  const days = groupByDay(rows, (r) => dateInZone(r.fecha, tz));
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const pmById = new Map(paymentMethods.map((m) => [m.id, m.name]));
  const filtered = Boolean(sp.cuenta || sp.tipo || sp.categoria || search || sp.anulados);

  const qs = (p: Partial<Search>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...p })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/movimientos?${s}` : "/movimientos";
  };
  const back = qs({});

  return (
    <>
      <PageHeader
        title="Movimientos"
        description="Ingresos, gastos y ajustes de todas tus cuentas."
        actions={
          <Link href={`/movimientos/nuevo?volver=${encodeURIComponent(back)}`} className={buttonClasses("primary")}>
            <Plus className="h-4 w-4" aria-hidden />
            Nuevo movimiento
          </Link>
        }
      />

      {pendingCount > 0 && <PendingBanner count={pendingCount} />}

      <div className="mb-4 flex items-center gap-2">
        <Link href={qs({ mes: shiftMonth(month, -1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
        <h2 className="min-w-44 text-center text-base font-semibold" aria-live="polite">
          {formatMonth(month)}
        </h2>
        <Link href={qs({ mes: shiftMonth(month, 1) })} className={buttonClasses("secondary", "icon")} aria-label="Mes siguiente">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      <form method="get" action="/movimientos" role="search" aria-label="Filtrar movimientos" className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <input type="hidden" name="mes" value={month} />
        <Input name="q" defaultValue={search} placeholder="Buscar descripción" aria-label="Buscar descripción" className="lg:col-span-2" />
        <Select name="cuenta" defaultValue={sp.cuenta ?? ""} aria-label="Cuenta">
          <option value="">Todas las cuentas</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.bankName} · {a.name}
            </option>
          ))}
        </Select>
        <Select name="tipo" defaultValue={sp.tipo ?? ""} aria-label="Tipo">
          {KIND_FILTERS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
        <Select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {(["gasto", "ingreso"] as const).map((t) => (
            <optgroup key={t} label={t === "gasto" ? "Gastos" : "Ingresos"}>
              {buildCategoryTree(categories.filter((c) => c.tipo === t)).flatMap((c) => [
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>,
                ...c.children.map((s) => (
                  <option key={s.id} value={s.id}>
                    {`— ${s.nombre}`}
                  </option>
                )),
              ])}
            </optgroup>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses("secondary", "md", "flex-1")}>
            Filtrar
          </button>
          {filtered && (
            <Link href={`/movimientos?mes=${month}`} className="text-sm font-medium text-primary hover:underline">
              Limpiar
            </Link>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted sm:col-span-2 lg:col-span-6">
          <input type="checkbox" name="anulados" value="1" defaultChecked={sp.anulados === "1"} className="h-4 w-4" />
          Incluir movimientos anulados
        </label>
      </form>

      {summary.length > 0 && (
        <section aria-label="Resumen del mes" className="mb-6 grid gap-4 sm:grid-cols-3">
          {summary.map((s) => (
            <Card key={s.currency} className="sm:col-span-3">
              <CardHeader>
                <CardTitle>Resumen en {s.currency}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-4">
                <SummaryItem label="Ingresos" value={s.income.toFixed(2)} currency={s.currency} tone="income" />
                <SummaryItem label="Gastos" value={s.expense.toFixed(2)} currency={s.currency} tone="expense" />
                <SummaryItem label="Balance" value={s.balance.toFixed(2)} currency={s.currency} tone={s.balance.isNegative() ? "expense" : "neutral"} />
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title={filtered ? "Ningún movimiento coincide" : "Aún no hay movimientos este mes"}
          description={filtered ? "Prueba con otros filtros o con otro mes." : "Registra tus ingresos y gastos para ver aquí tu historial."}
          action={
            accounts.length === 0 ? (
              <Link href="/cuentas/nueva" className={buttonClasses("primary")}>
                Primero agrega una cuenta
              </Link>
            ) : (
              <Link href={`/movimientos/nuevo?volver=${encodeURIComponent(back)}`} className={buttonClasses("primary")}>
                Registrar movimiento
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
                  {items.map((m) => (
                    <MovementLine
                      key={m.id}
                      m={m}
                      color={colorOf(m.categoria_id ? catById.get(m.categoria_id) : undefined, catById)}
                      categoryText={categoryLabel(m.categoria_id ? catById.get(m.categoria_id) : undefined, catById)}
                      accountText={(() => {
                        const a = accById.get(m.cuenta_id);
                        return a ? `${a.bankName} · ${a.name}` : "";
                      })()}
                      method={m.metodo_pago_id ? pmById.get(m.metodo_pago_id) : undefined}
                      back={back}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
          {rows.length >= MAX_ROWS && (
            <p className="text-center text-xs text-muted">Se muestran los primeros {MAX_ROWS} movimientos. Usa los filtros para ver el resto.</p>
          )}
        </div>
      )}
    </>
  );
}

function SummaryItem({ label, value, currency, tone }: { label: string; value: string; currency: string; tone: "income" | "expense" | "neutral" }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <Amount value={value} currency={currency} tone={tone} className="text-lg font-semibold sm:text-xl" />
    </div>
  );
}

/** Color de la categoría, o el de su categoría principal si la subcategoría no tiene uno. */
function colorOf(cat: CategoryRow | undefined, byId: Map<string, CategoryRow>): string {
  return cat?.color ?? (cat?.padre_id ? byId.get(cat.padre_id)?.color : null) ?? "#94A3B8";
}

function MovementLine({
  m,
  color,
  categoryText,
  accountText,
  method,
  back,
}: {
  m: MovementRow;
  color: string;
  categoryText: string;
  accountText: string;
  method?: string;
  back: string;
}) {
  const voided = m.estado === "anulado";
  const title = m.descripcion || categoryText || KIND_LABEL[m.tipo];
  const tone = m.tipo === "ingreso" ? "income" : m.tipo === "gasto" ? "expense" : m.tipo === "ajuste" ? "neutral" : "transfer";
  const sign = m.direccion === 1 ? "+" : "−";
  const isTransfer = Boolean(m.transferencia_id);

  return (
    <li aria-label={title} className={cn("flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center", voided && "opacity-60")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("truncate font-medium", voided && "line-through")}>{title}</span>
            {m.tipo !== "gasto" && m.tipo !== "ingreso" && <Badge tone="muted">{KIND_LABEL[m.tipo]}</Badge>}
            {voided && <Badge tone="warning">Anulado</Badge>}
          </div>
          <p className="truncate text-xs text-muted">
            {[m.descripcion ? categoryText : "", accountText, method, m.referencia].filter(Boolean).join(" · ")}
            {voided && m.motivo_anulacion ? ` · Motivo: ${m.motivo_anulacion}` : ""}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-1 pl-5 sm:justify-end sm:pl-0">
        <span className={cn("text-base font-semibold sm:mr-2", voided && "line-through")}>
          <span aria-hidden className={tone === "income" ? "text-income" : tone === "expense" ? "text-expense" : tone === "transfer" ? "text-transfer" : ""}>
            {sign}
          </span>
          <Amount value={m.monto} currency={m.moneda} tone={tone} />
        </span>
        {isTransfer ? (
          <Link
            href={`/transferencias/${m.transferencia_id}/editar?volver=${encodeURIComponent(back)}`}
            className={buttonClasses("ghost", "sm")}
            aria-label={`Ver transferencia ${title}`}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Ver transferencia</span>
          </Link>
        ) : (
          <div className="flex flex-wrap items-center justify-end">
            <Link
              href={`/movimientos/${m.id}/editar?volver=${encodeURIComponent(back)}`}
              className={buttonClasses("ghost", "sm")}
              aria-label={`Editar ${title}`}
            >
              <Pencil className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Editar</span>
            </Link>
            <VoidButton id={m.id} voided={voided} label={title} />
          </div>
        )}
      </div>
    </li>
  );
}
