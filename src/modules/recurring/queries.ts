import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PendingOccurrence, RecurringRule } from "./types";

export const RULE_COLUMNS =
  "id,tipo,cuenta_id,categoria_id,monto::text,descripcion,metodo_pago_id,frecuencia,fecha_inicio,fecha_fin,proxima_fecha,modo,activa";

export type RuleDbRow = {
  id: string;
  tipo: RecurringRule["kind"];
  cuenta_id: string;
  categoria_id: string;
  monto: string;
  descripcion: string;
  metodo_pago_id: string | null;
  frecuencia: RecurringRule["frequency"];
  fecha_inicio: string;
  fecha_fin: string | null;
  proxima_fecha: string;
  modo: RecurringRule["mode"];
  activa: boolean;
};

export const toRule = (r: RuleDbRow): RecurringRule => ({
  id: r.id,
  kind: r.tipo,
  accountId: r.cuenta_id,
  categoryId: r.categoria_id,
  amount: r.monto,
  description: r.descripcion,
  paymentMethodId: r.metodo_pago_id,
  frequency: r.frecuencia,
  startDate: r.fecha_inicio,
  endDate: r.fecha_fin,
  nextDate: r.proxima_fecha,
  mode: r.modo,
  active: r.activa,
});

export async function listRules(): Promise<RecurringRule[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reglas_recurrentes").select(RULE_COLUMNS).order("proxima_fecha");
  if (error) throw error;
  return ((data ?? []) as unknown as RuleDbRow[]).map(toRule);
}

export async function getRule(id: string): Promise<RecurringRule | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("reglas_recurrentes").select(RULE_COLUMNS).eq("id", id).limit(1);
  const row = (data?.[0] as unknown as RuleDbRow | undefined) ?? null;
  return row ? toRule(row) : null;
}

export async function listPendingOccurrences(): Promise<PendingOccurrence[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ocurrencias_recurrentes")
    .select("id,regla_id,fecha_programada")
    .eq("estado", "pendiente")
    .order("fecha_programada");
  if (error) throw error;
  return ((data ?? []) as { id: string; regla_id: string; fecha_programada: string }[]).map((o) => ({
    id: o.id,
    ruleId: o.regla_id,
    date: o.fecha_programada,
  }));
}
