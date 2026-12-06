"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { cn } from "@/lib/utils";
import { addContribution, setContributionVoided, setGoalStatus } from "./actions";
import type { GoalStatus } from "./progress";
import { contributionSchema } from "./schemas";

export function ContributionForm({ goalId, currency, today, canWithdraw }: { goalId: string; currency: string; today: string; canWithdraw: boolean }) {
  const { state, pending, errors, onSubmit, fieldProps } = useValidatedForm(contributionSchema, addContribution.bind(null, goalId));
  const [kind, setKind] = useState<"aporte" | "retiro">("aporte");
  const formRef = useRef<HTMLFormElement>(null);

  // Tras guardar, el formulario queda listo para el siguiente registro
  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      setKind("aporte");
    }
  }, [state]);

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-label="Registrar aporte o retiro"
      className="space-y-4"
    >
      <input type="hidden" name="kind" value={kind} />
      <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-2 gap-2">
        {(["aporte", "retiro"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            disabled={k === "retiro" && !canWithdraw}
            onClick={() => setKind(k)}
            className={cn(
              "h-10 rounded-lg border text-sm font-medium transition-colors disabled:opacity-50",
              kind === k
                ? k === "aporte"
                  ? "border-income bg-income-soft text-income"
                  : "border-expense bg-expense-soft text-expense"
                : "border-border bg-surface text-muted hover:bg-surface-muted",
            )}
          >
            {k === "aporte" ? "Aporte" : "Retiro"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="amount" label={`Monto (${currency})`} error={errors.amount}>
          <Input {...fieldProps("amount")} inputMode="decimal" autoComplete="off" placeholder="0,00" className="tabular" />
        </Field>
        <Field id="date" label="Fecha" error={errors.date}>
          <Input {...fieldProps("date")} type="date" defaultValue={today} />
        </Field>
      </div>
      <Field id="note" label="Nota (opcional)" error={errors.note}>
        <Input {...fieldProps("note")} maxLength={200} placeholder="Ej.: Aguinaldo" />
      </Field>
      <Button type="submit" loading={pending} className="w-full sm:w-auto">
        {kind === "aporte" ? "Registrar aporte" : "Registrar retiro"}
      </Button>
    </form>
  );
}

export function GoalStatusButton({ id, status, label, variant = "secondary" }: { id: string; status: GoalStatus; label: string; variant?: "primary" | "secondary" | "ghost" }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await setGoalStatus(id, status);
          if (res.error) toast.error(res.error);
          else if (res.message) toast.success(res.message);
        })
      }
    >
      {label}
    </Button>
  );
}

export function ContributionVoidButton({ goalId, id, voided, label }: { goalId: string; id: string; voided: boolean; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      loading={pending}
      aria-label={`${voided ? "Restaurar" : "Anular"} ${label}`}
      onClick={() =>
        startTransition(async () => {
          const res = await setContributionVoided(goalId, id, !voided);
          if (res.error) toast.error(res.error);
          else if (res.message) toast.success(res.message);
        })
      }
    >
      {voided ? "Restaurar" : "Anular"}
    </Button>
  );
}
