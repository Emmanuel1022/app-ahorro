"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { cn } from "@/lib/utils";
import type { CategoryNode } from "@/modules/categories/types";
import { acceptPendingMovement } from "@/modules/pending/actions";
import { createMovement, updateMovement } from "./actions";
import { movementSchema } from "./schemas";
import { EDITABLE_KINDS, type EditableKind, type MovementRow, type PaymentMethod } from "./types";

export type AccountOption = {
  id: string;
  label: string;
  currency: string;
  /** Solo tarjetas de crédito: lo que se debe, como "125000.00". */
  cardDebt?: string;
};

const kindTone: Record<EditableKind, string> = {
  gasto: "border-expense bg-expense-soft text-expense",
  ingreso: "border-income bg-income-soft text-income",
  ajuste: "border-transfer bg-transfer-soft text-transfer",
};

export function MovementForm({
  movement,
  movementDate,
  accounts,
  categories,
  paymentMethods,
  defaultKind = "gasto",
  defaultAccountId,
  defaultDate,
  idempotencyKey,
  next,
  pendingId,
  prefill,
}: {
  movement?: MovementRow;
  /** Fecha "YYYY-MM-DD" del movimiento en la zona del usuario. */
  movementDate?: string;
  accounts: AccountOption[];
  categories: CategoryNode[];
  paymentMethods: PaymentMethod[];
  defaultKind?: EditableKind;
  defaultAccountId?: string;
  defaultDate: string;
  idempotencyKey: string;
  next?: string;
  /** Al aceptar un movimiento pendiente: se registra con sus datos (editables). */
  pendingId?: string;
  /** Valores iniciales para un movimiento nuevo (p. ej. los de un pendiente). */
  prefill?: Partial<Pick<MovementRow, "tipo" | "cuenta_id" | "categoria_id" | "monto" | "descripcion" | "metodo_pago_id" | "referencia" | "observaciones">>;
}) {
  const action = movement
    ? updateMovement.bind(null, movement.id)
    : pendingId
      ? acceptPendingMovement.bind(null, pendingId)
      : createMovement;
  const source = movement ?? prefill;
  const kinds = pendingId ? EDITABLE_KINDS.filter((k) => k.value !== "ajuste") : EDITABLE_KINDS;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(movementSchema, action);
  const [kind, setKind] = useState<EditableKind>((source?.tipo as EditableKind) ?? defaultKind);
  const [accountId, setAccountId] = useState(source?.cuenta_id ?? defaultAccountId ?? (accounts.length === 1 ? accounts[0].id : ""));
  const currency = accounts.find((a) => a.id === accountId)?.currency;
  const roots = categories.filter((c) => c.tipo === kind);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="next" value={next ?? ""} />
      <input type="hidden" name="kind" value={kind} />

      <div role="radiogroup" aria-label="Tipo de movimiento" className={cn("grid gap-2", kinds.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {kinds.map((k) => (
          <button
            key={k.value}
            type="button"
            role="radio"
            aria-checked={kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn(
              "h-10 rounded-lg border text-sm font-medium transition-colors",
              kind === k.value ? kindTone[k.value] : "border-border bg-surface text-muted hover:bg-surface-muted",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="amount" label={currency ? `Monto (${currency})` : "Monto"} error={errors.amount}>
          <Input
            {...fieldProps("amount")}
            defaultValue={source?.monto}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            className="tabular text-lg"
            autoFocus={!source}
          />
        </Field>
        <Field id="accountId" label="Cuenta" error={errors.accountId}>
          <Select {...fieldProps("accountId")} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="" disabled>
              Selecciona…
            </option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} · {a.currency}
              </option>
            ))}
          </Select>
        </Field>

        {kind === "ajuste" ? (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Efecto en el saldo</legend>
            <div className="flex gap-4 pt-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="direction" value="1" defaultChecked={movement ? movement.direccion === 1 : true} />
                Suma
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="direction" value="-1" defaultChecked={movement?.direccion === -1} />
                Resta
              </label>
            </div>
            {errors.direction && (
              <p className="text-xs text-expense" role="alert">
                {errors.direction}
              </p>
            )}
          </fieldset>
        ) : (
          <Field id="categoryId" label="Categoría" error={errors.categoryId}>
            <Select key={kind} {...fieldProps("categoryId")} defaultValue={source?.tipo === kind ? (source.categoria_id ?? "") : ""}>
              <option value="" disabled>
                Selecciona…
              </option>
              {roots.map((c) =>
                c.children.length ? (
                  <optgroup key={c.id} label={c.nombre}>
                    <option value={c.id}>{c.nombre} (general)</option>
                    {c.children.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ),
              )}
            </Select>
          </Field>
        )}

        <Field id="date" label="Fecha" error={errors.date}>
          <Input {...fieldProps("date")} type="date" defaultValue={movementDate ?? defaultDate} />
        </Field>
      </div>

      <Field id="description" label={kind === "ajuste" ? "Motivo del ajuste" : "Descripción (opcional)"} error={errors.description}>
        <Input
          {...fieldProps("description")}
          defaultValue={source?.descripcion ?? ""}
          maxLength={200}
          placeholder={kind === "ajuste" ? "Ej.: Cuadre con el estado de cuenta" : "Ej.: Supermercado del sábado"}
        />
      </Field>

      {kind !== "ajuste" && (
        <Field id="paymentMethodId" label="Método de pago (opcional)" error={errors.paymentMethodId}>
          <Select {...fieldProps("paymentMethodId")} defaultValue={source?.metodo_pago_id ?? ""}>
            <option value="">Sin especificar</option>
            {paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <details className="group rounded-lg border border-border px-4 py-3" open={Boolean(movement?.referencia || source?.observaciones)}>
        <summary className="cursor-pointer text-sm font-medium text-muted">Más detalles</summary>
        <div className="mt-4 space-y-4">
          <Field id="reference" label="Referencia o comprobante (opcional)" error={errors.reference}>
            <Input {...fieldProps("reference")} defaultValue={source?.referencia ?? ""} maxLength={60} placeholder="Ej.: SINPE 12345678" />
          </Field>
          <Field id="notes" label="Observaciones (opcional)" error={errors.notes}>
            <Textarea {...fieldProps("notes")} defaultValue={source?.observaciones ?? ""} maxLength={1000} />
          </Field>
        </div>
      </details>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={next || "/movimientos"} className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {movement ? "Guardar cambios" : pendingId ? "Aceptar y registrar" : "Registrar"}
        </Button>
      </div>
    </form>
  );
}
