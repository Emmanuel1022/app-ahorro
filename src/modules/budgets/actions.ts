"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { shiftMonth } from "@/lib/dates";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { budgetSchema } from "./schemas";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function revalidate() {
  revalidatePath("/presupuestos");
  revalidatePath("/inicio");
}

/** Crea el presupuesto de la categoría en el mes, o cambia su monto si ya existe. */
export async function saveBudget(month: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!MONTH.test(month)) return { error: "Mes no válido." };
  const parsed = budgetSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const { categoryId, amount } = parsed.data;

  const supabase = await createClient();
  const mes = `${month}-01`;
  const { data: existing } = await supabase.from("presupuestos").select("id").eq("categoria_id", categoryId).eq("mes", mes).limit(1);
  const id = (existing?.[0] as { id: string } | undefined)?.id;
  if (id) {
    const { error } = await supabase.from("presupuestos").update({ monto: amount }).eq("id", id);
    if (error) return { error: dbErrorMessage(error) };
  } else {
    const { data: profile } = await supabase.from("perfiles").select("moneda_principal").limit(1);
    const moneda = ((profile?.[0] as { moneda_principal: string } | undefined)?.moneda_principal ?? "CRC").trim();
    const { error } = await supabase.from("presupuestos").insert({ categoria_id: categoryId, mes, monto: amount, moneda });
    if (error) return { error: dbErrorMessage(error) };
  }
  revalidate();
  return { ok: true, message: id ? "Presupuesto actualizado." : "Presupuesto agregado." };
}

export async function deleteBudget(id: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("presupuestos").delete().eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "Ese presupuesto ya no existe." };
  revalidate();
  return { ok: true, message: "Presupuesto eliminado." };
}

/** Copia los presupuestos del mes anterior a `month` (solo las categorías que aún no tienen). */
export async function copyPreviousMonth(month: string): Promise<FormState> {
  if (!MONTH.test(month)) return { error: "Mes no válido." };
  const supabase = await createClient();
  const [{ data: prev, error }, { data: current }] = await Promise.all([
    supabase.from("presupuestos").select("categoria_id,monto::text,moneda").eq("mes", `${shiftMonth(month, -1)}-01`),
    supabase.from("presupuestos").select("categoria_id").eq("mes", `${month}-01`),
  ]);
  if (error) return { error: dbErrorMessage(error) };
  const taken = new Set(((current ?? []) as { categoria_id: string }[]).map((r) => r.categoria_id));
  const rows = ((prev ?? []) as unknown as { categoria_id: string; monto: string; moneda: string }[])
    .filter((r) => !taken.has(r.categoria_id))
    .map((r) => ({ categoria_id: r.categoria_id, mes: `${month}-01`, monto: r.monto, moneda: r.moneda.trim() }));
  if (!rows.length) return { error: "El mes anterior no tiene presupuestos para copiar." };
  const { error: insertError } = await supabase.from("presupuestos").insert(rows);
  if (insertError) return { error: dbErrorMessage(insertError) };
  revalidate();
  return { ok: true, message: rows.length === 1 ? "Se copió 1 presupuesto." : `Se copiaron ${rows.length} presupuestos.` };
}
