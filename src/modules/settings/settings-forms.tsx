"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import type { Currency } from "@/modules/accounts/types";
import { deleteExchangeRate, saveBaseCurrency, saveExchangeRate } from "./actions";
import { baseCurrencySchema, exchangeRateSchema } from "./schemas";

export function BaseCurrencyForm({ currencies, value }: { currencies: Currency[]; value: string }) {
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(baseCurrencySchema, saveBaseCurrency);
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field id="baseCurrency" label="Moneda principal" error={errors.baseCurrency} className="flex-1">
        <Select {...fieldProps("baseCurrency")} defaultValue={value}>
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" loading={pending}>
        Guardar
      </Button>
    </form>
  );
}

export function ExchangeRateForm({ currencies, baseCurrency, today }: { currencies: Currency[]; baseCurrency: string; today: string }) {
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(exchangeRateSchema, saveExchangeRate);
  const foreign = currencies.filter((c) => c.code !== baseCurrency);
  const [currency, setCurrency] = useState(foreign[0]?.code ?? "");

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Registrar tipo de cambio" className="grid gap-4 sm:grid-cols-[8rem_1fr_11rem_auto] sm:items-end">
      <Field id="currency" label="Moneda" error={errors.currency}>
        <Select {...fieldProps("currency")} value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {foreign.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="rate" label={`Valor de 1 ${currency} en ${baseCurrency}`} error={errors.rate}>
        <Input {...fieldProps("rate")} inputMode="decimal" autoComplete="off" placeholder="Ej.: 505,25" className="tabular" />
      </Field>
      <Field id="effectiveDate" label="Vigente desde" error={errors.effectiveDate}>
        <Input {...fieldProps("effectiveDate")} type="date" defaultValue={today} />
      </Field>
      <Button type="submit" loading={pending}>
        Guardar
      </Button>
    </form>
  );
}

export function DeleteRateButton({ id, label }: { id: string; label: string }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  if (!confirming)
    return (
      <Button type="button" variant="ghost" size="sm" aria-label={`Eliminar ${label}`} onClick={() => setConfirming(true)}>
        Eliminar
      </Button>
    );

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="danger"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await deleteExchangeRate(id);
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
}
