"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { cn } from "@/lib/utils";
import { createBank, updateBank } from "./actions";
import { BANK_COLORS, bankSchema } from "./schemas";
import type { BankRow } from "./types";

export function BankForm({ bank }: { bank?: BankRow }) {
  const action = bank ? updateBank.bind(null, bank.id) : createBank;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(bankSchema, action);
  const [color, setColor] = useState(bank?.color ?? BANK_COLORS[0]);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field id="name" label="Nombre" error={errors.name}>
        <Input {...fieldProps("name")} defaultValue={bank?.nombre} placeholder="Ej.: BAC Credomatic" maxLength={100} autoFocus />
      </Field>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Color</legend>
        <input type="hidden" name="color" value={color} />
        <div className="flex flex-wrap items-center gap-2">
          {BANK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              aria-pressed={color.toUpperCase() === c}
              className={cn(
                "h-8 w-8 rounded-full border-2 transition-transform",
                color.toUpperCase() === c ? "scale-110 border-foreground" : "border-transparent",
              )}
              style={{ backgroundColor: c }}
            />
          ))}
          <label className="flex h-8 items-center gap-2 rounded-lg border border-border px-2 text-xs text-muted">
            Otro
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value.toUpperCase())}
              className="h-5 w-6 cursor-pointer bg-transparent"
              aria-label="Elegir otro color"
            />
          </label>
        </div>
        {errors.color && (
          <p className="text-xs text-expense" role="alert">
            {errors.color}
          </p>
        )}
      </fieldset>

      <Field id="description" label="Descripción (opcional)" error={errors.description}>
        <Textarea {...fieldProps("description")} defaultValue={bank?.descripcion ?? ""} maxLength={500} />
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href="/bancos" className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {bank ? "Guardar cambios" : "Crear banco"}
        </Button>
      </div>
    </form>
  );
}
