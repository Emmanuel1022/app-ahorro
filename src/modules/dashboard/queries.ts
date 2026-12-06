import "server-only";
import { startOfDayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { MovementRow } from "@/modules/movements/types";

const PAGE = 1000; // Supabase devuelve como máximo 1000 filas por consulta

export type WindowMovement = Omit<MovementRow, "referencia" | "metodo_pago_id" | "observaciones" | "motivo_anulacion" | "transferencia_id" | "descripcion" | "estado" | "id">;

/** Movimientos activos desde `fromDate` ("YYYY-MM-DD", inclusive) en adelante, página por página. */
export async function listMovementsSince(fromDate: string, timeZone: string, accountId?: string): Promise<WindowMovement[]> {
  const supabase = await createClient();
  const rows: WindowMovement[] = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = supabase
      .from("movimientos")
      .select("tipo,direccion,cuenta_id,categoria_id,monto::text,moneda,fecha")
      .eq("estado", "activo")
      .gte("fecha", startOfDayIso(fromDate, timeZone));
    if (accountId) q = q.eq("cuenta_id", accountId);
    const { data, error } = await q.order("fecha").order("id").range(offset, offset + PAGE - 1);
    if (error) throw new Error(`No se pudieron cargar los movimientos: ${error.message}`);
    rows.push(...((data ?? []) as unknown as WindowMovement[]));
    if (!data || data.length < PAGE) return rows;
  }
}

const RECENT_COLUMNS =
  "id,tipo,direccion,cuenta_id,categoria_id,monto::text,moneda,fecha,descripcion,referencia,metodo_pago_id,observaciones,transferencia_id,estado,motivo_anulacion";

export async function listRecentMovements(limit: number, accountId?: string): Promise<MovementRow[]> {
  const supabase = await createClient();
  let q = supabase.from("movimientos").select(RECENT_COLUMNS).eq("estado", "activo");
  if (accountId) q = q.eq("cuenta_id", accountId);
  const { data, error } = await q.order("fecha", { ascending: false }).order("creado_en", { ascending: false }).limit(limit);
  if (error) throw new Error(`No se pudieron cargar los movimientos: ${error.message}`);
  return (data ?? []) as unknown as MovementRow[];
}

/** Acumulado de las metas vigentes (no canceladas). */
export async function listGoalSavings(): Promise<{ amount: string; currency: string; accountId: string | null }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("v_progreso_metas").select("acumulado::text,moneda,cuenta_id,estado").neq("estado", "cancelada");
  if (error) return [];
  return ((data ?? []) as unknown as { acumulado: string; moneda: string; cuenta_id: string | null }[]).map((g) => ({
    amount: g.acumulado,
    currency: g.moneda.trim(),
    accountId: g.cuenta_id,
  }));
}
