"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import type { Currency } from "@/modules/accounts/types";
import type { AccountOption } from "@/modules/movements/movement-form";
import { createGoal, updateGoal } from "./actions";
import { GOAL_STATUSES, PRIORITIES } from "./progress";
import { goalSchema } from "./schemas";
import type { GoalRow } from "./types";

export function GoalForm({
  goal,
  accounts,
  currencies,
  baseCurrency,
}: {
  goal?: GoalRow;
  accounts: AccountOption[];
  currencies: Currency[];
  baseCurrency: string;
}) {
  const action = goal ? updateGoal.bind(null, goal.id) : createGoal;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(goalSchema, action);
  const [accountId, setAccountId] = useState(goal?.accountId ?? "");
  const accountCurrency = accounts.find((a) => a.id === accountId)?.currency;
  const [currency, setCurrency] = useState(goal?.currency ?? baseCurrency);
  const shown = accountCurrency ?? currency;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field id="name" label="Nombre de la meta" error={errors.name}>
        <Input {...fieldProps("name")} defaultValue={goal?.name ?? ""} maxLength={100} placeholder="Ej.: Fondo de emergencia" autoFocus={!goal} />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="accountId" label="Cuenta asociada (opcional)" error={errors.accountId}>
          <Select {...fieldProps("accountId")} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Sin cuenta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} · {a.currency}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="currency" label="Moneda" error={errors.currency}>
          {accountCurrency ? (
            <>
              <input type="hidden" name="currency" value={accountCurrency} />
              <Select id="currency" value={accountCurrency} disabled>
                <option value={accountCurrency}>{accountCurrency} (la de la cuenta)</option>
              </Select>
            </>
          ) : (
            <Select {...fieldProps("currency")} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field id="target" label={`Monto objetivo (${shown})`} error={errors.target}>
          <Input {...fieldProps("target")} defaultValue={goal?.target ?? ""} inputMode="decimal" autoComplete="off" placeholder="0,00" className="tabular" />
        </Field>
        <Field id="targetDate" label="Fecha objetivo (opcional)" error={errors.targetDate}>
          <Input {...fieldProps("targetDate")} type="date" defaultValue={goal?.targetDate ?? ""} />
        </Field>
        <Field id="priority" label="Prioridad" error={errors.priority}>
          <Select {...fieldProps("priority")} defaultValue={goal?.priority ?? "media"}>
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        {goal && (
          <Field id="status" label="Estado" error={errors.status}>
            <Select {...fieldProps("status")} defaultValue={goal.status}>
              {GOAL_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <p className="-mt-2 text-xs text-muted">
        La cuenta solo sirve para avisarte si apartas más de lo que tiene. Los aportes no mueven dinero ni cambian saldos.
      </p>

      <Field id="description" label="Descripción (opcional)" error={errors.description}>
        <Textarea {...fieldProps("description")} defaultValue={goal?.description ?? ""} maxLength={500} />
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={goal ? `/metas/${goal.id}` : "/metas"} className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {goal ? "Guardar cambios" : "Crear meta"}
        </Button>
      </div>
    </form>
  );
}
