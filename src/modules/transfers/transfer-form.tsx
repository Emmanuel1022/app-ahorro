"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDate } from "@/lib/dates";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { d, parseAmount, parseRate } from "@/lib/money";
import { Amount } from "@/components/privacy";
import { findRate, type ExchangeRate } from "@/server/services/fx";
import type { AccountOption } from "@/modules/movements/movement-form";
import { createTransfer, updateTransfer } from "./actions";
import { formatRate, impliedUnitRate, otherOf, quoteUnit, receivedFor } from "./quote";
import { transferSchema } from "./schemas";
import type { TransferRow } from "./types";

/** Tipo de cambio de referencia como texto para el campo ("505.25"), o "" si no hay. */
function referenceRate(rates: ExchangeRate[], unit: string, other: string, on: string) {
  const found = findRate(rates, unit, other, on);
  return found ? { text: found.rate.toDecimalPlaces(6).toString(), effectiveDate: found.effectiveDate } : null;
}

export function TransferForm({
  transfer,
  transferDate,
  accounts,
  rates,
  baseCurrency,
  defaultDate,
  defaultFromId,
  defaultToId,
  idempotencyKey,
  next,
}: {
  transfer?: TransferRow;
  /** Fecha "YYYY-MM-DD" de la transferencia en la zona del usuario. */
  transferDate?: string;
  accounts: AccountOption[];
  rates: ExchangeRate[];
  baseCurrency: string;
  defaultDate: string;
  defaultFromId?: string;
  defaultToId?: string;
  idempotencyKey: string;
  next?: string;
}) {
  const action = transfer ? updateTransfer.bind(null, transfer.id) : createTransfer;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(transferSchema, action);
  const locked = Boolean(transfer);

  const [fromId, setFromId] = useState(transfer?.cuenta_origen_id ?? defaultFromId ?? "");
  const [toId, setToId] = useState(transfer?.cuenta_destino_id ?? defaultToId ?? "");
  const [date, setDate] = useState(transferDate ?? defaultDate);
  const [amount, setAmount] = useState(transfer?.monto_enviado ?? "");
  const [received, setReceived] = useState(transfer?.tipo_cambio ? transfer.monto_recibido : "");

  const fromCur = accounts.find((a) => a.id === fromId)?.currency;
  const toCur = accounts.find((a) => a.id === toId)?.currency;
  // Pago de tarjeta de crédito: se muestra lo que se debe
  const toCardDebt = accounts.find((a) => a.id === toId)?.cardDebt;
  const crossCurrency = Boolean(fromCur && toCur && fromCur !== toCur);
  const unit = crossCurrency ? quoteUnit(fromCur!, toCur!, baseCurrency) : "";
  const other = crossCurrency ? otherOf(fromCur!, toCur!, unit) : "";
  const reference = crossCurrency ? referenceRate(rates, unit, other, date) : null;

  const initialRate =
    transfer?.tipo_cambio && fromCur && toCur
      ? impliedUnitRate(transfer.monto_enviado, transfer.monto_recibido, fromCur, quoteUnit(fromCur, toCur, baseCurrency)).toString()
      : "";
  const [rate, setRate] = useState(initialRate);
  // El par de monedas para el que se escribió `rate`; si cambia, se vuelve a sugerir la referencia
  const [ratePair, setRatePair] = useState(crossCurrency ? `${unit}/${other}` : "");
  const pair = crossCurrency ? `${unit}/${other}` : "";
  if (pair !== ratePair) {
    setRatePair(pair);
    const suggested = reference?.text ?? "";
    setRate(suggested);
    setReceived(recompute(amount, suggested) ?? "");
  }

  function recompute(sentText: string, rateText: string): string | null {
    const sent = parseAmount(sentText);
    const r = parseRate(rateText);
    if (!crossCurrency || !sent || !r) return null;
    return receivedFor(sent, r, fromCur!, unit).toFixed(2);
  }

  const onAmount = (v: string) => {
    setAmount(v);
    const next = recompute(v, rate);
    if (next) setReceived(next);
  };
  const onRate = (v: string) => {
    setRate(v);
    const next = recompute(amount, v);
    if (next) setReceived(next);
  };
  const onReceived = (v: string) => {
    setReceived(v);
    const sent = parseAmount(amount);
    const got = parseAmount(v);
    if (crossCurrency && sent && got) setRate(impliedUnitRate(sent, got, fromCur!, unit).toString());
  };

  const accountSelect = (name: "fromAccountId" | "toAccountId", value: string, set: (v: string) => void) => (
    <>
      {locked && <input type="hidden" name={name} value={value} />}
      <Select
        {...fieldProps(name)}
        name={locked ? undefined : name}
        value={value}
        disabled={locked}
        onChange={(e) => set(e.target.value)}
      >
        <option value="" disabled>
          Selecciona…
        </option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label} · {a.currency}
          </option>
        ))}
      </Select>
    </>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="next" value={next ?? ""} />

      <div className="space-y-2">
        <Field id="fromAccountId" label="Desde la cuenta" error={errors.fromAccountId}>
          {accountSelect("fromAccountId", fromId, setFromId)}
        </Field>
        <div className="flex justify-center text-muted" aria-hidden>
          <ArrowDown className="h-4 w-4" />
        </div>
        <Field id="toAccountId" label="Hacia la cuenta" error={errors.toAccountId}>
          {accountSelect("toAccountId", toId, setToId)}
        </Field>
        {!locked && toCardDebt !== undefined && toCur && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-surface-muted px-3 py-2 text-sm" role="note">
            <span>
              Pago de tarjeta: debes <Amount value={toCardDebt} currency={toCur} className="font-semibold" />
            </span>
            {d(toCardDebt).gt(0) && !crossCurrency && fromCur && (
              <button type="button" onClick={() => onAmount(toCardDebt)} className="font-medium text-primary hover:underline">
                Pagar el total
              </button>
            )}
          </p>
        )}
        {locked && <p className="text-xs text-muted">Las cuentas no se cambian. Si te equivocaste de cuenta, anula la transferencia y regístrala de nuevo.</p>}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="amount" label={fromCur ? `Monto enviado (${fromCur})` : "Monto enviado"} error={errors.amount}>
          <Input
            {...fieldProps("amount")}
            value={amount}
            onChange={(e) => onAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            className="tabular text-lg"
          />
        </Field>
        <Field id="date" label="Fecha" error={errors.date}>
          <Input {...fieldProps("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>

      {crossCurrency && (
        <fieldset className="space-y-4 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-medium">Cambio de moneda</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="rate"
              label={`Tipo de cambio (1 ${unit} en ${other})`}
            >
              <Input id="rate" value={rate} onChange={(e) => onRate(e.target.value)} inputMode="decimal" autoComplete="off" placeholder="0,00" className="tabular" />
            </Field>
            <Field id="receivedAmount" label={`Monto recibido (${toCur})`} error={errors.receivedAmount}>
              <Input
                {...fieldProps("receivedAmount")}
                value={received}
                onChange={(e) => onReceived(e.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                className="tabular"
              />
            </Field>
          </div>
          <p className="text-xs text-muted">
            {reference
              ? `Sugerido: el tipo de cambio${reference.effectiveDate ? ` del ${formatDate(reference.effectiveDate)}` : ""}. Puedes cambiarlo o escribir directamente lo que llegó a la otra cuenta.`
              : (
                <>
                  No tienes un tipo de cambio registrado para {unit}. Escríbelo aquí o agrégalo en{" "}
                  <Link href="/configuracion" className="font-medium text-primary hover:underline">
                    Configuración
                  </Link>
                  .
                </>
              )}
            {rate && parseRate(rate) ? ` Se usará 1 ${unit} = ${formatRate(parseRate(rate)!)} ${other}.` : ""}
          </p>
        </fieldset>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="fee" label={fromCur ? `Comisión (${fromCur}, opcional)` : "Comisión (opcional)"} error={errors.fee}>
          <Input
            {...fieldProps("fee")}
            defaultValue={transfer && transfer.comision !== "0.00" ? transfer.comision : ""}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            className="tabular"
          />
        </Field>
        <Field id="description" label="Descripción (opcional)" error={errors.description}>
          <Input
            {...fieldProps("description")}
            defaultValue={transfer?.descripcion ?? (defaultToId && toCardDebt !== undefined ? "Pago de tarjeta" : "")}
            maxLength={200}
            placeholder="Ej.: Ahorro de la quincena"
          />
        </Field>
      </div>
      <p className="-mt-3 text-xs text-muted">La comisión se registra como un gasto de la cuenta de origen, en la categoría Comisiones bancarias.</p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={next || "/transferencias"} className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {transfer ? "Guardar cambios" : "Transferir"}
        </Button>
      </div>
    </form>
  );
}
