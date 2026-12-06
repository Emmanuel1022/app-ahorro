"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { todayIso, utcOffset } from "@/lib/dates";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { directionOf, movementSchema, type MovementInput } from "./schemas";

type Supabase = Awaited<ReturnType<typeof createClient>>;

function revalidate() {
  revalidatePath("/movimientos");
  revalidatePath("/cuentas");
  revalidatePath("/bancos");
  revalidatePath("/inicio");
}

async function timeZoneOf(supabase: Supabase): Promise<string> {
  const { data } = await supabase.from("perfiles").select("zona_horaria").limit(1);
  return (data?.[0] as { zona_horaria: string } | undefined)?.zona_horaria ?? "America/Costa_Rica";
}

/**
 * Marca de tiempo del movimiento: hoy → la hora actual; otro día → mediodía de ese día
 * en la zona del usuario (así el día no cambia al verlo desde otra zona horaria).
 */
function timestampFor(date: string, timeZone: string): string {
  if (date === todayIso(timeZone)) return new Date().toISOString();
  return `${date}T12:00:00${utcOffset(timeZone, new Date(`${date}T18:00:00Z`))}`;
}

async function toRow(supabase: Supabase, m: MovementInput, fecha: string) {
  const { data: acc } = await supabase.from("cuentas").select("moneda").eq("id", m.accountId).limit(1);
  const currency = (acc?.[0] as { moneda: string } | undefined)?.moneda;
  if (!currency) return null;
  return {
    tipo: m.kind,
    direccion: directionOf(m),
    cuenta_id: m.accountId,
    categoria_id: m.kind === "ajuste" ? null : m.categoryId,
    monto: m.amount,
    moneda: currency, // la moneda es siempre la de la cuenta
    fecha,
    descripcion: m.description,
    metodo_pago_id: m.kind === "ajuste" ? null : m.paymentMethodId,
    referencia: m.reference,
    observaciones: m.notes,
  };
}

export async function createMovement(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = movementSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const tz = await timeZoneOf(supabase);
  const row = await toRow(supabase, parsed.data, timestampFor(parsed.data.date, tz));
  if (!row) return { fieldErrors: { accountId: "Elige una cuenta válida" } };
  const { error } = await supabase.from("movimientos").insert({ ...row, clave_idempotencia: parsed.data.idempotencyKey });
  // La misma clave de idempotencia = el mismo envío repetido (doble clic, reintento): ya quedó guardado
  const duplicateSubmit = error?.code === "23505" && parsed.data.idempotencyKey;
  if (error && !duplicateSubmit) return { error: dbErrorMessage(error) };
  revalidate();
  const label = parsed.data.kind === "ingreso" ? "Ingreso" : parsed.data.kind === "gasto" ? "Gasto" : "Ajuste";
  return { ok: true, message: `${label} registrado.`, redirectTo: formData.get("next")?.toString() || "/movimientos" };
}

export async function updateMovement(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = movementSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  const supabase = await createClient();
  const { data: current } = await supabase.from("movimientos").select("fecha").eq("id", id).limit(1);
  const currentFecha = (current?.[0] as { fecha: string } | undefined)?.fecha;
  if (!currentFecha) return { error: "El movimiento ya no existe." };
  const tz = await timeZoneOf(supabase);
  // Si el día no cambió, se conserva la hora original
  const fecha = todayIso(tz, new Date(currentFecha)) === parsed.data.date ? currentFecha : timestampFor(parsed.data.date, tz);
  const row = await toRow(supabase, parsed.data, fecha);
  if (!row) return { fieldErrors: { accountId: "Elige una cuenta válida" } };

  const { data, error } = await supabase.from("movimientos").update(row).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El movimiento ya no existe." };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: formData.get("next")?.toString() || "/movimientos" };
}

/** Anula o restaura un movimiento. Nunca se borra: el saldo deja de contarlo y queda en el historial. */
export async function setMovementVoided(id: string, voided: boolean, reason?: string): Promise<FormState> {
  const supabase = await createClient();
  const patch = voided
    ? { estado: "anulado", motivo_anulacion: reason?.trim().slice(0, 300) || null }
    : { estado: "activo" };
  const { data, error } = await supabase.from("movimientos").update(patch).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "El movimiento ya no existe." };
  revalidate();
  return { ok: true, message: voided ? "Movimiento anulado." : "Movimiento restaurado." };
}
