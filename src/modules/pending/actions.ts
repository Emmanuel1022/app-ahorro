"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { timestampFor, todayIso } from "@/lib/dates";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { timeZoneOf } from "@/lib/supabase/profile";
import { movementSchema } from "@/modules/movements/schemas";

function revalidate() {
  revalidatePath("/movimientos");
  revalidatePath("/movimientos/pendientes");
  revalidatePath("/cuentas");
  revalidatePath("/bancos");
  revalidatePath("/inicio");
}

/** Acepta un pendiente con los datos del formulario (ya revisados): crea el movimiento real. */
export async function acceptPendingMovement(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = movementSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const m = parsed.data;
  if (m.kind === "ajuste") return { fieldErrors: { kind: "Un pendiente se acepta como gasto o ingreso" } };

  const supabase = await createClient();
  const { data: current } = await supabase.from("movimientos_pendientes").select("fecha").eq("id", id).limit(1);
  const pendingFecha = (current?.[0] as { fecha: string } | undefined)?.fecha;
  if (!pendingFecha) return { error: "El movimiento pendiente ya no existe." };
  const tz = await timeZoneOf(supabase);
  // Si el día no cambió, se conserva la hora del aviso del banco
  const fecha = todayIso(tz, new Date(pendingFecha)) === m.date ? pendingFecha : timestampFor(m.date, tz);

  const { error } = await supabase.rpc("aceptar_movimiento_pendiente", {
    p_pendiente_id: id,
    p_tipo: m.kind,
    p_cuenta_id: m.accountId,
    p_categoria_id: m.categoryId,
    p_monto: m.amount,
    p_fecha: fecha,
    p_descripcion: m.description,
    p_metodo_pago_id: m.paymentMethodId,
    p_referencia: m.reference,
    p_observaciones: m.notes,
  });
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Movimiento aceptado y registrado.", redirectTo: formData.get("next")?.toString() || "/movimientos/pendientes" };
}

/** Aceptar tal cual, sin abrir el formulario (solo si ya trae cuenta y categoría). */
export async function acceptPendingAsIs(id: string): Promise<FormState> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("movimientos_pendientes")
    .select("tipo,cuenta_id,categoria_id,monto::text,moneda,fecha,descripcion,metodo_pago_id,referencia,observaciones")
    .eq("id", id)
    .limit(1);
  const p = data?.[0] as
    | { tipo: string; cuenta_id: string | null; categoria_id: string | null; monto: string; moneda: string; fecha: string; descripcion: string | null; metodo_pago_id: string | null; referencia: string; observaciones: string | null }
    | undefined;
  if (!p) return { error: "El movimiento pendiente ya no existe." };
  if (!p.cuenta_id || !p.categoria_id) return { error: "Elige la cuenta y la categoría antes de aceptarlo." };
  const { data: acc } = await supabase.from("cuentas").select("moneda").eq("id", p.cuenta_id).limit(1);
  const accountCurrency = (acc?.[0] as { moneda: string } | undefined)?.moneda;
  if (accountCurrency !== p.moneda)
    return { error: `El aviso está en ${p.moneda} y la cuenta en ${accountCurrency ?? "otra moneda"}: revísalo antes de aceptarlo.` };
  const { error } = await supabase.rpc("aceptar_movimiento_pendiente", {
    p_pendiente_id: id,
    p_tipo: p.tipo,
    p_cuenta_id: p.cuenta_id,
    p_categoria_id: p.categoria_id,
    p_monto: p.monto,
    p_fecha: p.fecha,
    p_descripcion: p.descripcion,
    p_metodo_pago_id: p.metodo_pago_id,
    p_referencia: p.referencia.slice(0, 60),
    p_observaciones: p.observaciones,
  });
  if (error) return { error: dbErrorMessage(error) };
  revalidate();
  return { ok: true, message: "Movimiento aceptado y registrado." };
}

/** Descarta un pendiente (o lo devuelve a pendientes). No toca saldos. */
export async function setPendingDiscarded(id: string, discarded: boolean): Promise<FormState> {
  const supabase = await createClient();
  const patch = discarded ? { estado: "descartado", resuelto_en: new Date().toISOString() } : { estado: "pendiente", resuelto_en: null };
  const { data, error } = await supabase
    .from("movimientos_pendientes")
    .update(patch)
    .eq("id", id)
    .eq("estado", discarded ? "pendiente" : "descartado")
    .select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "Este movimiento ya no está disponible." };
  revalidate();
  return { ok: true, message: discarded ? "Movimiento descartado." : "Devuelto a pendientes." };
}
