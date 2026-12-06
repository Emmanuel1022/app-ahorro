"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/forms/form-state";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { confirmOccurrence, deleteRule, setRuleActive, skipOccurrence } from "./actions";
import { confirmSchema } from "./schemas";

function report(res: FormState) {
  if (res.error) toast.error(res.error);
  else if (res.message) toast.success(res.message);
}

/** Una fecha pendiente: registrar (con monto y fecha ajustables) u omitir. */
export function PendingOccurrenceForm({
  id,
  label,
  amount,
  currency,
  date,
}: {
  id: string;
  /** Ej.: "Recibo de luz del 15 dic 2026" */
  label: string;
  amount: string;
  currency: string;
  date: string;
}) {
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(confirmSchema, confirmOccurrence.bind(null, id));
  const [skipping, startSkip] = useTransition();
  return (
    <form onSubmit={onSubmit} noValidate aria-label={`Registrar ${label}`} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field id={`amount-${id}`} label={`Monto (${currency})`} error={errors.amount} className="sm:w-40">
        <Input {...fieldProps("amount")} id={`amount-${id}`} aria-describedby={errors.amount ? `amount-${id}-error` : undefined} defaultValue={amount} inputMode="decimal" autoComplete="off" className="tabular" />
      </Field>
      <Field id={`date-${id}`} label="Fecha" error={errors.date} className="sm:w-44">
        <Input {...fieldProps("date")} id={`date-${id}`} aria-describedby={errors.date ? `date-${id}-error` : undefined} type="date" defaultValue={date} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>
          Registrar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          loading={skipping}
          aria-label={`Omitir ${label}`}
          onClick={() => startSkip(async () => report(await skipOccurrence(id)))}
        >
          Omitir
        </Button>
      </div>
    </form>
  );
}

export function RuleActiveButton({ id, active, name }: { id: string; active: boolean; name: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      loading={pending}
      aria-label={`${active ? "Pausar" : "Reanudar"} ${name}`}
      onClick={() => startTransition(async () => report(await setRuleActive(id, !active)))}
    >
      {active ? "Pausar" : "Reanudar"}
    </Button>
  );
}

export function DeleteRuleButton({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (!confirming)
    return (
      <Button type="button" variant="ghost" size="sm" aria-label={`Eliminar ${name}`} onClick={() => setConfirming(true)}>
        Eliminar
      </Button>
    );
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-sm text-muted">¿Eliminar?</span>
      <Button
        type="button"
        variant="primary"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await deleteRule(id);
            report(res);
            if (res.ok) router.push(res.redirectTo ?? "/recurrentes");
            else setConfirming(false);
          })
        }
      >
        Confirmar
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Cancelar
      </Button>
    </span>
  );
}
