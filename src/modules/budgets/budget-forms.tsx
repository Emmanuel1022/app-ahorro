"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { copyPreviousMonth, deleteBudget, saveBudget } from "./actions";
import { budgetSchema } from "./schemas";

export function AddBudgetForm({ month, currency, categories }: { month: string; currency: string; categories: { id: string; name: string }[] }) {
  const { state, pending, errors, onSubmit, fieldProps } = useValidatedForm(budgetSchema, saveBudget.bind(null, month));
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} onSubmit={onSubmit} noValidate aria-label="Agregar presupuesto" className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
      <Field id="categoryId" label="Categoría" error={errors.categoryId}>
        <Select {...fieldProps("categoryId")} defaultValue="">
          <option value="" disabled>
            Selecciona…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="amount" label={`Monto (${currency})`} error={errors.amount}>
        <Input {...fieldProps("amount")} inputMode="decimal" autoComplete="off" placeholder="0,00" className="tabular" />
      </Field>
      <Button type="submit" loading={pending}>
        Agregar
      </Button>
    </form>
  );
}

export function BudgetRowActions({ id, month, categoryId, name, amount }: { id: string; month: string; categoryId: string; name: string; amount: string }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const { state, pending: saving, errors, onSubmit } = useValidatedForm(budgetSchema, saveBudget.bind(null, month));
  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (editing)
    return (
      <form onSubmit={onSubmit} noValidate aria-label={`Editar presupuesto de ${name}`} className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
        <input type="hidden" name="categoryId" value={categoryId} />
        <div>
          <Input
            name="amount"
            defaultValue={amount}
            inputMode="decimal"
            aria-label={`Nuevo monto para ${name}`}
            aria-invalid={errors.amount ? true : undefined}
            className="h-8 w-36 tabular"
            autoFocus
          />
          {errors.amount && (
            <p className="mt-1 text-xs text-expense" role="alert">
              {errors.amount}
            </p>
          )}
        </div>
        <Button type="submit" size="sm" loading={saving}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
          Cancelar
        </Button>
      </form>
    );

  if (confirming)
    return (
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="danger"
          size="sm"
          loading={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await deleteBudget(id);
              if (res.error) toast.error(res.error);
              else if (res.message) toast.success(res.message);
            })
          }
        >
          Confirmar
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
          Cancelar
        </Button>
      </div>
    );

  return (
    <div className="flex items-center">
      <Button type="button" variant="ghost" size="sm" aria-label={`Editar presupuesto de ${name}`} onClick={() => setEditing(true)}>
        Editar
      </Button>
      <Button type="button" variant="ghost" size="sm" aria-label={`Eliminar presupuesto de ${name}`} onClick={() => setConfirming(true)}>
        Eliminar
      </Button>
    </div>
  );
}

export function CopyPreviousButton({ month }: { month: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="secondary"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await copyPreviousMonth(month);
          if (res.error) toast.error(res.error);
          else if (res.message) toast.success(res.message);
        })
      }
    >
      Copiar del mes anterior
    </Button>
  );
}
