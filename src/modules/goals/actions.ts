"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import type { GoalStatus } from "./progress";
import { contributionSchema, goalSchema, type GoalInput } from "./schemas";

function revalidate(id?: string) {
  revalidatePath("/metas");
  if (id) revalidatePath(`/metas/${id}`);
  revalidatePath("/inicio");
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Con cuenta asociada, la moneda de la meta es la de la cuenta. */
async function toRow(supabase: Supabase, g: GoalInput) {
  let currency = g.currency;
  if (g.accountId) {
    const { data } = await supabase.from("cuentas").select("moneda").eq("id", g.accountId).limit(1);
    currency = (data?.[0] as { moneda: string } | undefined)?.moneda?.trim() ?? null;
    if (!currency) return null;
  }
  return {
    nombre: g.name,
    monto_objetivo: g.target,
    moneda: currency,
    fecha_objetivo: g.targetDate,
    cuenta_id: g.accountId,
    prioridad: g.priority,
    descripcion: g.description,
    ...(g.status ? { estado: g.status } : {}),
  };
}

export async function createGoal(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = goalSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const supabase = await createClient();
  const row = await toRow(supabase, parsed.data);
  if (!row) return { fieldErrors: { accountId: "Elige una cuenta válida" } };
  const { data, error } = await supabase.from("metas_ahorro").insert(row).select("id");
  if (error) return { error: dbErrorMessage(error) };
  const id = (data?.[0] as { id: string } | undefined)?.id;
  revalidate();
  return { ok: true, message: "Meta creada.", redirectTo: id ? `/metas/${id}` : "/metas" };
}

export async function updateGoal(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = goalSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const supabase = await createClient();
  const row = await toRow(supabase, parsed.data);
  if (!row) return { fieldErrors: { accountId: "Elige una cuenta válida" } };
  const { data, error } = await supabase.from("metas_ahorro").update(row).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "La meta ya no existe." };
  revalidate(id);
  return { ok: true, message: "Cambios guardados.", redirectTo: `/metas/${id}` };
}

const STATUS_MESSAGE: Record<GoalStatus, string> = {
  activa: "Meta reactivada.",
  pausada: "Meta pausada.",
  completada: "¡Meta completada!",
  cancelada: "Meta cancelada.",
};

export async function setGoalStatus(id: string, status: GoalStatus): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("metas_ahorro").update({ estado: status }).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "La meta ya no existe." };
  revalidate(id);
  return { ok: true, message: STATUS_MESSAGE[status] };
}

/** Un aporte o retiro es un apartado: no crea movimientos ni cambia saldos. */
export async function addContribution(goalId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = contributionSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const { kind, amount, date, note } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("aportes_meta").insert({ meta_id: goalId, tipo: kind, monto: amount, fecha: date, nota: note });
  if (error) {
    if (error.code === "23514" && error.message.includes("retiro")) return { fieldErrors: { amount: error.message } };
    return { error: dbErrorMessage(error) };
  }
  revalidate(goalId);
  return { ok: true, message: kind === "aporte" ? "Aporte registrado." : "Retiro registrado." };
}

export async function setContributionVoided(goalId: string, id: string, voided: boolean): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("aportes_meta")
    .update({ estado: voided ? "anulado" : "activo", anulado_en: voided ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El registro ya no existe." };
  revalidate(goalId);
  return { ok: true, message: voided ? "Registro anulado." : "Registro restaurado." };
}
