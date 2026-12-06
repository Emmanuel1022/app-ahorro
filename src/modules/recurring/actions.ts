"use server";

import { revalidatePath } from "next/cache";
import { todayIso } from "@/lib/dates";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { timeZoneOf } from "@/lib/supabase/profile";
import { RULE_COLUMNS, toRule, type RuleDbRow } from "./queries";
import { firstOnOrAfter } from "./schedule";
import { confirmSchema, ruleSchema, type RuleInput } from "./schemas";
import { registerOccurrence } from "./sync";

function revalidate() {
  revalidatePath("/recurrentes");
  revalidatePath("/movimientos");
  revalidatePath("/cuentas");
  revalidatePath("/inicio");
}

const toRow = (r: RuleInput, today: string) => ({
  tipo: r.kind,
  descripcion: r.description,
  monto: r.amount,
  cuenta_id: r.accountId,
  categoria_id: r.categoryId,
  metodo_pago_id: r.paymentMethodId,
  frecuencia: r.frequency,
  fecha_inicio: r.startDate,
  fecha_fin: r.endDate,
  modo: r.mode,
  // Las fechas anteriores a hoy no se registran: no duplica lo que ya se anotó a mano
  proxima_fecha: firstOnOrAfter(r.startDate, r.frequency, today),
});

export async function createRule(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ruleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const supabase = await createClient();
  const today = todayIso(await timeZoneOf(supabase));
  const { error } = await supabase.from("reglas_recurrentes").insert(toRow(parsed.data, today));
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Movimiento recurrente creado.", redirectTo: "/recurrentes" };
}

export async function updateRule(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ruleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const supabase = await createClient();
  const today = todayIso(await timeZoneOf(supabase));
  const { data, error } = await supabase.from("reglas_recurrentes").update(toRow(parsed.data, today)).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El movimiento recurrente ya no existe." };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: "/recurrentes" };
}

/** Pausar o reanudar. Al reanudar, sigue desde hoy: las fechas de la pausa no se registran. */
export async function setRuleActive(id: string, active: boolean): Promise<FormState> {
  const supabase = await createClient();
  const today = todayIso(await timeZoneOf(supabase));
  const { data: current } = await supabase.from("reglas_recurrentes").select(RULE_COLUMNS).eq("id", id).limit(1);
  const row = current?.[0] as unknown as RuleDbRow | undefined;
  if (!row) return { error: "El movimiento recurrente ya no existe." };
  const rule = toRule(row);
  const patch = active ? { activa: true, proxima_fecha: firstOnOrAfter(rule.startDate, rule.frequency, today) } : { activa: false };
  const { error } = await supabase.from("reglas_recurrentes").update(patch).eq("id", id);
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: active ? "Movimiento recurrente reanudado." : "Movimiento recurrente pausado." };
}

export async function deleteRule(id: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reglas_recurrentes").delete().eq("id", id).select("id");
  if (error?.code === "23503")
    return { error: "Ya registró movimientos, así que no se puede eliminar. Puedes pausarlo o ponerle fecha de fin." };
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El movimiento recurrente ya no existe." };
  revalidate();
  return { ok: true, message: "Movimiento recurrente eliminado.", redirectTo: "/recurrentes" };
}

async function loadOccurrence(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase.from("ocurrencias_recurrentes").select("id,regla_id,fecha_programada,estado").eq("id", id).limit(1);
  return data?.[0] as { id: string; regla_id: string; fecha_programada: string; estado: string } | undefined;
}

/** Registra una fecha pendiente; el monto y la fecha se pueden ajustar (p. ej. un recibo variable). */
export async function confirmOccurrence(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = confirmSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const supabase = await createClient();
  const occ = await loadOccurrence(supabase, id);
  if (!occ || occ.estado !== "pendiente") return { error: "Esa fecha ya no está pendiente." };
  const { data } = await supabase.from("reglas_recurrentes").select(RULE_COLUMNS).eq("id", occ.regla_id).limit(1);
  const row = data?.[0] as unknown as RuleDbRow | undefined;
  if (!row) return { error: "El movimiento recurrente ya no existe." };
  const tz = await timeZoneOf(supabase);
  const { error } = await registerOccurrence(supabase, toRule(row), id, parsed.data.date, tz, parsed.data.amount);
  if (error) return { error: typeof error === "string" ? error : dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: row.tipo === "ingreso" ? "Ingreso registrado." : "Gasto registrado." };
}

export async function skipOccurrence(id: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ocurrencias_recurrentes")
    .update({ estado: "omitida" })
    .eq("id", id)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "Esa fecha ya no está pendiente." };
  revalidate();
  return { ok: true, message: "Fecha omitida." };
}
