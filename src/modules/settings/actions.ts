"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { baseCurrencySchema, exchangeRateSchema } from "./schemas";

function revalidate() {
  revalidatePath("/configuracion");
  revalidatePath("/cuentas");
  revalidatePath("/transferencias");
  revalidatePath("/inicio");
}

export async function saveBaseCurrency(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = baseCurrencySchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Tu sesión expiró. Inicia sesión de nuevo." };
  const { data, error } = await supabase
    .from("perfiles")
    .update({ moneda_principal: parsed.data.baseCurrency })
    .eq("id", auth.user.id)
    .select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "No se encontró tu perfil." };
  revalidate();
  return { ok: true, message: "Moneda principal guardada." };
}

/**
 * Guarda "1 `currency` = `rate` en la moneda principal" vigente desde la fecha.
 * Si ya hay uno para esa moneda y fecha, se reemplaza.
 */
export async function saveExchangeRate(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = exchangeRateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const { currency, rate, effectiveDate } = parsed.data;

  const supabase = await createClient();
  const { data: profile } = await supabase.from("perfiles").select("moneda_principal").limit(1);
  const base = ((profile?.[0] as { moneda_principal: string } | undefined)?.moneda_principal ?? "CRC").trim();
  if (currency === base) return { fieldErrors: { currency: "Elige una moneda distinta a la principal" } };

  const row = { moneda_origen: currency, moneda_destino: base, tasa: rate, fecha_vigencia: effectiveDate };
  const { error } = await supabase.from("tipos_cambio").insert(row);
  if (error?.code === "23505") {
    const { error: updateError } = await supabase
      .from("tipos_cambio")
      .update({ tasa: rate })
      .eq("moneda_origen", currency)
      .eq("moneda_destino", base)
      .eq("fecha_vigencia", effectiveDate);
    if (updateError) return { error: dbErrorMessage(updateError) };
  } else if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Tipo de cambio guardado." };
}

export async function deleteExchangeRate(id: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tipos_cambio").delete().eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "Ese tipo de cambio ya no existe." };
  revalidate();
  return { ok: true, message: "Tipo de cambio eliminado." };
}
