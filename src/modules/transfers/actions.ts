"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { timestampFor, todayIso } from "@/lib/dates";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { timeZoneOf } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { transferSchema } from "./schemas";

function revalidate() {
  revalidatePath("/transferencias");
  revalidatePath("/movimientos");
  revalidatePath("/cuentas");
  revalidatePath("/bancos");
  revalidatePath("/inicio");
}

const DIFFERENT_CURRENCY = "Las cuentas tienen monedas distintas: indica el monto que llega a la cuenta de destino";

export async function createTransfer(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = transferSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const t = parsed.data;

  const supabase = await createClient();
  const { data: accounts } = await supabase.from("cuentas").select("id,moneda").in("id", [t.fromAccountId, t.toAccountId]);
  const currency = new Map(((accounts ?? []) as { id: string; moneda: string }[]).map((a) => [a.id, a.moneda]));
  if (!currency.has(t.fromAccountId)) return { fieldErrors: { fromAccountId: "Elige una cuenta válida" } };
  if (!currency.has(t.toAccountId)) return { fieldErrors: { toAccountId: "Elige una cuenta válida" } };
  const sameCurrency = currency.get(t.fromAccountId) === currency.get(t.toAccountId);
  if (!sameCurrency && !t.receivedAmount) return { fieldErrors: { receivedAmount: DIFFERENT_CURRENCY } };

  const tz = await timeZoneOf(supabase);
  const { error } = await supabase.rpc("crear_transferencia", {
    p_cuenta_origen_id: t.fromAccountId,
    p_cuenta_destino_id: t.toAccountId,
    p_monto_enviado: t.amount,
    p_fecha: timestampFor(t.date, tz),
    p_descripcion: t.description,
    p_monto_recibido: sameCurrency ? null : t.receivedAmount,
    p_comision: t.fee,
    p_clave_idempotencia: t.idempotencyKey,
  });
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Transferencia registrada.", redirectTo: formData.get("next")?.toString() || "/transferencias" };
}

export async function updateTransfer(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = transferSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const t = parsed.data;

  const supabase = await createClient();
  const { data: rows } = await supabase.from("transferencias").select("fecha,tipo_cambio::text").eq("id", id).limit(1);
  const current = (rows?.[0] as { fecha: string; tipo_cambio: string | null } | undefined) ?? null;
  if (!current) return { error: "La transferencia ya no existe." };
  const sameCurrency = current.tipo_cambio === null;
  if (!sameCurrency && !t.receivedAmount) return { fieldErrors: { receivedAmount: DIFFERENT_CURRENCY } };

  const tz = await timeZoneOf(supabase);
  // Si el día no cambió, se conserva la hora original
  const fecha = todayIso(tz, new Date(current.fecha)) === t.date ? current.fecha : timestampFor(t.date, tz);
  const { error } = await supabase.rpc("actualizar_transferencia", {
    p_transferencia_id: id,
    p_monto_enviado: t.amount,
    p_fecha: fecha,
    p_descripcion: t.description,
    p_monto_recibido: sameCurrency ? null : t.receivedAmount,
    p_comision: t.fee,
  });
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: formData.get("next")?.toString() || "/transferencias" };
}

/** Anula la transferencia y sus movimientos (salida, entrada y comisión). Nunca se borra. */
export async function voidTransfer(id: string, reason?: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("anular_transferencia", {
    p_transferencia_id: id,
    p_motivo: reason?.trim().slice(0, 300) || null,
  });
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Transferencia anulada." };
}
