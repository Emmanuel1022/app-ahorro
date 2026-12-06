import "server-only";
import { todayIso, timestampFor } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { timeZoneOf } from "@/lib/supabase/profile";
import { RULE_COLUMNS, toRule, type RuleDbRow } from "./queries";
import { planSync } from "./schedule";
import type { RecurringRule } from "./types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Movimiento que corresponde a una fecha de la regla. */
export async function movementFor(supabase: Supabase, rule: RecurringRule, occurrenceId: string, date: string, tz: string, amount = rule.amount) {
  const { data } = await supabase.from("cuentas").select("moneda").eq("id", rule.accountId).limit(1);
  const currency = (data?.[0] as { moneda: string } | undefined)?.moneda;
  if (!currency) return null;
  return {
    tipo: rule.kind,
    direccion: rule.kind === "ingreso" ? 1 : -1,
    cuenta_id: rule.accountId,
    categoria_id: rule.categoryId,
    monto: amount,
    moneda: currency,
    fecha: timestampFor(date, tz),
    descripcion: rule.description,
    metodo_pago_id: rule.paymentMethodId,
    ocurrencia_id: occurrenceId,
  };
}

/** Registra el movimiento de una ocurrencia y la marca como registrada. Nunca duplica. */
export async function registerOccurrence(supabase: Supabase, rule: RecurringRule, occurrenceId: string, date: string, tz: string, amount?: string) {
  const row = await movementFor(supabase, rule, occurrenceId, date, tz, amount);
  if (!row) return { error: "La cuenta de la regla ya no existe." };
  const { error } = await supabase.from("movimientos").insert(row);
  // 23505: esa ocurrencia ya tiene su movimiento (otra pestaña o un reintento)
  if (error && error.code !== "23505") return { error };
  await supabase.from("ocurrencias_recurrentes").update({ estado: "registrada" }).eq("id", occurrenceId);
  return { error: null };
}

/**
 * Pone al día las reglas activas: crea las ocurrencias vencidas hasta hoy y, en modo
 * automático, registra sus movimientos. Las restricciones únicas de la base de datos
 * (regla + fecha, y ocurrencia por movimiento) impiden duplicados aunque corra dos veces.
 */
export async function syncRecurring(): Promise<void> {
  const supabase = await createClient();
  const tz = await timeZoneOf(supabase);
  const today = todayIso(tz);
  const { data, error } = await supabase
    .from("reglas_recurrentes")
    .select(RULE_COLUMNS)
    .eq("activa", true)
    .lte("proxima_fecha", today);
  if (error || !data?.length) return;

  for (const rule of (data as unknown as RuleDbRow[]).map(toRule)) {
    const { dates, next } = planSync(rule, today);
    if (dates.length) {
      const { error: insErr } = await supabase
        .from("ocurrencias_recurrentes")
        .upsert(
          dates.map((fecha_programada) => ({ regla_id: rule.id, fecha_programada })),
          { onConflict: "regla_id,fecha_programada", ignoreDuplicates: true },
        );
      if (insErr) continue;
      if (rule.mode === "automatico") {
        const { data: occ } = await supabase
          .from("ocurrencias_recurrentes")
          .select("id,fecha_programada")
          .eq("regla_id", rule.id)
          .eq("estado", "pendiente")
          .in("fecha_programada", dates);
        // Si alguno falla (p. ej. la cuenta se cerró), queda pendiente para confirmarlo a mano
        for (const o of (occ ?? []) as { id: string; fecha_programada: string }[]) {
          await registerOccurrence(supabase, rule, o.id, o.fecha_programada, tz);
        }
      }
    }
    await supabase.from("reglas_recurrentes").update({ proxima_fecha: next }).eq("id", rule.id).eq("proxima_fecha", rule.nextDate);
  }
}
