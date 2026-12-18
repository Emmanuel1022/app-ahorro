"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { d } from "@/lib/money";
import { createAccount, updateAccount } from "./actions";
import { accountSchema } from "./schemas";
import { ACCOUNT_TYPES, CREDIT_CARD, type AccountWithBalance, type Currency } from "./types";

/** En una tarjeta el campo muestra la deuda (positiva); en la base el saldo es negativo. */
const shownBalance = (stored: string, card: boolean) => (card && !d(stored).isZero() ? d(stored).neg().toFixed(2) : stored);

export function AccountForm({
  account,
  banks,
  currencies,
  defaultBankId,
  defaultDate,
  locked = false,
}: {
  account?: AccountWithBalance;
  banks: { id: string; name: string }[];
  currencies: Currency[];
  defaultBankId?: string;
  defaultDate: string;
  /** La cuenta ya tiene movimientos: moneda y saldo inicial no se pueden cambiar. */
  locked?: boolean;
}) {
  const action = account ? updateAccount.bind(null, account.id) : createAccount;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(accountSchema, action);
  const currency = account?.currency ?? currencies[0]?.code ?? "CRC";
  const [type, setType] = useState<string>(account?.type ?? "ahorro");
  const card = type === CREDIT_CARD;
  const storedBalance = account?.initialBalance ?? "0";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="bankId" label="Banco" error={errors.bankId}>
          <Select {...fieldProps("bankId")} defaultValue={account?.bankId ?? defaultBankId ?? ""}>
            <option value="" disabled>
              Selecciona…
            </option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="name" label="Nombre de la cuenta" error={errors.name}>
          <Input {...fieldProps("name")} defaultValue={account?.name} placeholder="Ej.: Ahorro colones" maxLength={100} />
        </Field>

        <Field id="type" label="Tipo" error={errors.type}>
          <Select {...fieldProps("type")} value={type} onChange={(e) => setType(e.target.value)}>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="accountNumber" label={card ? "Últimos dígitos (opcional)" : "Número o IBAN (opcional)"} error={errors.accountNumber}>
          <Input
            {...fieldProps("accountNumber")}
            defaultValue={account?.accountNumber ?? ""}
            placeholder={card ? "Ej.: 4066" : "CR00 0000 0000 0000 0000 00"}
            maxLength={40}
            autoComplete="off"
          />
        </Field>

        <Field id="currency" label="Moneda" error={errors.currency}>
          {locked ? (
            <>
              <input type="hidden" name="currency" value={currency} />
              <Select id="currency" value={currency} disabled onChange={() => {}}>
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <Select {...fieldProps("currency")} defaultValue={currency}>
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          id="initialBalance"
          label={card ? "Lo que debes hoy" : "Saldo inicial"}
          hint={card && !locked ? <span className="text-xs text-muted">En positivo, sin signo menos</span> : undefined}
          error={errors.initialBalance}
        >
          {locked ? (
            <Input
              {...fieldProps("initialBalance")}
              key={`locked-${card}`}
              value={shownBalance(storedBalance, card)}
              readOnly
              className="tabular"
            />
          ) : (
            <Input
              {...fieldProps("initialBalance")}
              defaultValue={shownBalance(storedBalance, account?.type === CREDIT_CARD)}
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
            />
          )}
        </Field>

        <Field id="initialBalanceDate" label={card ? "Fecha de esa deuda" : "Fecha del saldo inicial"} error={errors.initialBalanceDate}>
          <Input
            {...fieldProps("initialBalanceDate")}
            type="date"
            defaultValue={account?.initialBalanceDate ?? defaultDate}
            readOnly={locked}
          />
        </Field>
      </div>

      {card && (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-medium">Datos de la tarjeta</legend>
          <p className="text-xs text-muted">
            Las compras con la tarjeta se registran como gastos en esta cuenta y suben la deuda. Los pagos se hacen con una
            transferencia desde tu cuenta bancaria hacia la tarjeta y la bajan.
          </p>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field id="creditLimit" label="Límite de crédito (opcional)" error={errors.creditLimit}>
              <Input
                {...fieldProps("creditLimit")}
                defaultValue={account?.creditLimit ?? ""}
                inputMode="decimal"
                autoComplete="off"
                className="tabular"
              />
            </Field>
            <Field id="statementDay" label="Día de corte (opcional)" error={errors.statementDay}>
              <Input
                {...fieldProps("statementDay")}
                defaultValue={account?.statementDay ?? ""}
                inputMode="numeric"
                placeholder="1 a 31"
                autoComplete="off"
              />
            </Field>
            <Field id="dueDay" label="Día de pago (opcional)" error={errors.dueDay}>
              <Input
                {...fieldProps("dueDay")}
                defaultValue={account?.dueDay ?? ""}
                inputMode="numeric"
                placeholder="1 a 31"
                autoComplete="off"
              />
            </Field>
          </div>
        </fieldset>
      )}

      {locked && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" role="note">
          Esta cuenta ya tiene movimientos: la moneda y {card ? "la deuda inicial" : "el saldo inicial"} no se pueden
          cambiar. Para corregir el saldo, registra un movimiento de ajuste.
        </p>
      )}

      <Field id="description" label="Descripción (opcional)" error={errors.description}>
        <Textarea {...fieldProps("description")} defaultValue={account?.description ?? ""} maxLength={500} />
      </Field>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="includeInTotal"
          defaultChecked={account?.includeInTotal ?? true}
          className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
        />
        <span>
          Incluir en el saldo total
          <span className="block text-xs text-muted">Desmárcalo para cuentas que no quieres sumar, como fondos de terceros.</span>
        </span>
      </label>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href="/cuentas" className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {account ? "Guardar cambios" : "Crear cuenta"}
        </Button>
      </div>
    </form>
  );
}
