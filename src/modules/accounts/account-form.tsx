"use client";

import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { createAccount, updateAccount } from "./actions";
import { accountSchema } from "./schemas";
import { ACCOUNT_TYPES, type AccountWithBalance, type Currency } from "./types";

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
          <Select {...fieldProps("type")} defaultValue={account?.type ?? "ahorro"}>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="accountNumber" label="Número o IBAN (opcional)" error={errors.accountNumber}>
          <Input
            {...fieldProps("accountNumber")}
            defaultValue={account?.accountNumber ?? ""}
            placeholder="CR00 0000 0000 0000 0000 00"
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
        <Field id="initialBalance" label="Saldo inicial" error={errors.initialBalance}>
          <Input
            {...fieldProps("initialBalance")}
            defaultValue={account?.initialBalance ?? "0"}
            inputMode="decimal"
            autoComplete="off"
            readOnly={locked}
            className="tabular"
          />
        </Field>

        <Field id="initialBalanceDate" label="Fecha del saldo inicial" error={errors.initialBalanceDate}>
          <Input
            {...fieldProps("initialBalanceDate")}
            type="date"
            defaultValue={account?.initialBalanceDate ?? defaultDate}
            readOnly={locked}
          />
        </Field>
      </div>

      {locked && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" role="note">
          Esta cuenta ya tiene movimientos: la moneda y el saldo inicial no se pueden cambiar. Para corregir el saldo,
          registra un movimiento de ajuste.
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
