"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { accountSchema, type AccountInput } from "./schemas";

const DUPLICATE = "Ya tienes una cuenta con ese nombre en este banco.";

const toRow = (a: AccountInput) => ({
  banco_id: a.bankId,
  nombre: a.name,
  numero_cuenta: a.accountNumber,
  tipo: a.type,
  moneda: a.currency,
  saldo_inicial: a.initialBalance,
  fecha_saldo_inicial: a.initialBalanceDate,
  descripcion: a.description,
  incluir_en_total: a.includeInTotal,
  limite_credito: a.creditLimit,
  dia_corte: a.statementDay,
  dia_pago: a.dueDay,
});

function revalidate() {
  revalidatePath("/cuentas");
  revalidatePath("/bancos");
  revalidatePath("/inicio");
}

export async function createAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = accountSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.from("cuentas").insert(toRow(parsed.data));
  if (error) {
    if (error.code === "23505") return { fieldErrors: { name: DUPLICATE } };
    if (error.code === "23503") return { fieldErrors: { bankId: "Elige un banco válido" } };
    return { error: dbErrorMessage(error) };
  }
  revalidate();
  return { ok: true, message: "Cuenta creada.", redirectTo: "/cuentas" };
}

export async function updateAccount(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = accountSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("cuentas").update(toRow(parsed.data)).eq("id", id).select("id");
  if (error) {
    if (error.code === "23505") return { fieldErrors: { name: DUPLICATE } };
    if (error.code === "23503") return { fieldErrors: { bankId: "Elige un banco válido" } };
    return { error: dbErrorMessage(error) };
  }
  if (!data?.length) return { error: "La cuenta ya no existe." };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: "/cuentas" };
}

export async function setAccountActive(id: string, active: boolean): Promise<FormState> {
  const supabase = await createClient();
  if (active) {
    const { data: acc } = await supabase.from("cuentas").select("banco_id").eq("id", id).limit(1);
    const bankId = (acc?.[0] as { banco_id: string } | undefined)?.banco_id;
    if (bankId) {
      const { data: bank } = await supabase.from("bancos").select("activo").eq("id", bankId).limit(1);
      if ((bank?.[0] as { activo: boolean } | undefined)?.activo === false)
        return { error: "Activa primero el banco de esta cuenta." };
    }
  }
  const { data, error } = await supabase.from("cuentas").update({ activa: active }).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "La cuenta ya no existe." };
  revalidate();
  return { ok: true, message: active ? "Cuenta activada." : "Cuenta desactivada." };
}
