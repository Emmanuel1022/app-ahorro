"use client";

import Link from "next/link";
import { ColorPicker } from "@/components/color-picker";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { createBank, updateBank } from "./actions";
import { bankSchema } from "./schemas";
import type { BankRow } from "./types";

export function BankForm({ bank }: { bank?: BankRow }) {
  const action = bank ? updateBank.bind(null, bank.id) : createBank;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(bankSchema, action);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field id="name" label="Nombre" error={errors.name}>
        <Input {...fieldProps("name")} defaultValue={bank?.nombre} placeholder="Ej.: BAC Credomatic" maxLength={100} autoFocus />
      </Field>

      <ColorPicker name="color" defaultValue={bank?.color} error={errors.color} />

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
