"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { bankSchema } from "./schemas";

const DUPLICATE = "Ya tienes un banco con ese nombre.";

function revalidate() {
  revalidatePath("/bancos");
  revalidatePath("/cuentas");
}

export async function createBank(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = bankSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { name, color, description } = parsed.data;
  const { error } = await supabase.from("bancos").insert({ nombre: name, color, descripcion: description });
  if (error) {
    if (error.code === "23505") return { fieldErrors: { name: DUPLICATE } };
    return { error: dbErrorMessage(error) };
  }
  revalidate();
  return { ok: true, message: "Banco creado.", redirectTo: "/bancos" };
}

export async function updateBank(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = bankSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { name, color, description } = parsed.data;
  const { data, error } = await supabase
    .from("bancos")
    .update({ nombre: name, color, descripcion: description })
    .eq("id", id)
    .select("id");
  if (error) {
    if (error.code === "23505") return { fieldErrors: { name: DUPLICATE } };
    return { error: dbErrorMessage(error) };
  }
  if (!data?.length) return { error: "El banco ya no existe." };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: "/bancos" };
}

/** Activa o desactiva un banco. La base impide desactivarlo si tiene cuentas activas. */
export async function setBankActive(id: string, active: boolean): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("bancos").update({ activo: active }).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El banco ya no existe." };
  revalidate();
  return { ok: true, message: active ? "Banco activado." : "Banco desactivado." };
}
