"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { cn } from "@/lib/utils";
import type { CategoryNode } from "@/modules/categories/types";
import type { AccountOption } from "@/modules/movements/movement-form";
import type { PaymentMethod } from "@/modules/movements/types";
import { createRule, updateRule } from "./actions";
import { FREQUENCIES } from "./schedule";
import { ruleSchema } from "./schemas";
import type { RecurringKind, RecurringRule } from "./types";

const KINDS: { value: RecurringKind; label: string; tone: string }[] = [
  { value: "gasto", label: "Gasto", tone: "border-expense bg-expense-soft text-expense" },
  { value: "ingreso", label: "Ingreso", tone: "border-income bg-income-soft text-income" },
];

export function RuleForm({
  rule,
  accounts,
  categories,
  paymentMethods,
  today,
}: {
  rule?: RecurringRule;
  accounts: AccountOption[];
  categories: CategoryNode[];
  paymentMethods: PaymentMethod[];
  today: string;
}) {
  const action = rule ? updateRule.bind(null, rule.id) : createRule;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(ruleSchema, action);
  const [kind, setKind] = useState<RecurringKind>(rule?.kind ?? "gasto");
  const [accountId, setAccountId] = useState(rule?.accountId ?? (accounts.length === 1 ? accounts[0].id : ""));
  const [frequency, setFrequency] = useState(rule?.frequency ?? "mensual");
  const currency = accounts.find((a) => a.id === accountId)?.currency;
  const roots = categories.filter((c) => c.tipo === kind);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <input type="hidden" name="kind" value={kind} />
      <div role="radiogroup" aria-label="Tipo de movimiento" className="grid grid-cols-2 gap-2">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            role="radio"
            aria-checked={kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn(
              "h-10 rounded-lg border text-sm font-medium transition-colors",
              kind === k.value ? k.tone : "border-border bg-surface text-muted hover:bg-surface-muted",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      <Field id="description" label="Descripción" error={errors.description}>
        <Input
          {...fieldProps("description")}
          defaultValue={rule?.description}
          maxLength={200}
          placeholder={kind === "ingreso" ? "Ej.: Salario" : "Ej.: Alquiler, Netflix, recibo de luz"}
          autoFocus={!rule}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="amount" label={currency ? `Monto (${currency})` : "Monto"} error={errors.amount}>
          <Input {...fieldProps("amount")} defaultValue={rule?.amount} inputMode="decimal" autoComplete="off" placeholder="0,00" className="tabular" />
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
        <Field id="categoryId" label="Categoría" error={errors.categoryId}>
          <Select key={kind} {...fieldProps("categoryId")} defaultValue={rule?.kind === kind ? rule.categoryId : ""}>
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
        <Field id="paymentMethodId" label="Método de pago (opcional)" error={errors.paymentMethodId}>
          <Select {...fieldProps("paymentMethodId")} defaultValue={rule?.paymentMethodId ?? ""}>
            <option value="">Sin especificar</option>
            {paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="frequency" label="Frecuencia" error={errors.frequency}>
          <Select {...fieldProps("frequency")} value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted">{FREQUENCIES.find((f) => f.value === frequency)?.hint}</p>
        </Field>
        <Field id="startDate" label="Fecha de inicio" error={errors.startDate}>
          <Input {...fieldProps("startDate")} type="date" defaultValue={rule?.startDate ?? today} />
          <p className="text-xs text-muted">Marca el día de cada mes o año. Las fechas anteriores a hoy no se registran.</p>
        </Field>
        <Field id="endDate" label="Fecha de fin (opcional)" error={errors.endDate}>
          <Input {...fieldProps("endDate")} type="date" defaultValue={rule?.endDate ?? ""} />
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">¿Cómo se registra?</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="mode" value="confirmar" defaultChecked={(rule?.mode ?? "confirmar") === "confirmar"} className="mt-1" />
          <span>
            Pedirme confirmación
            <span className="block text-xs text-muted">Aparece en pendientes y puedes ajustar el monto antes de registrarlo.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="mode" value="automatico" defaultChecked={rule?.mode === "automatico"} className="mt-1" />
          <span>
            Registrar automáticamente
            <span className="block text-xs text-muted">Se anota solo en la fecha, con el monto de arriba.</span>
          </span>
        </label>
        {errors.mode && (
          <p className="text-xs text-expense" role="alert">
            {errors.mode}
          </p>
        )}
      </fieldset>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href="/recurrentes" className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {rule ? "Guardar cambios" : "Crear movimiento recurrente"}
        </Button>
      </div>
    </form>
  );
}
