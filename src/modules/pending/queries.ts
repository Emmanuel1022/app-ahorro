import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, type PendingMovementRow } from "./types";

const COLUMNS =
  "id,origen,origen_detalle,tipo,monto::text,moneda,fecha,descripcion,cuenta_id,categoria_id,metodo_pago_id,referencia,observaciones,estado,movimiento_id,resuelto_en";

/** Pendientes por revisar, del más reciente al más antiguo. Vacío si la migración aún no se corrió. */
export async function listPendingMovements(): Promise<PendingMovementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("movimientos_pendientes")
    .select(COLUMNS)
    .eq("estado", "pendiente")
    .order("fecha", { ascending: false })
    .limit(200);
  if (error) {
    if (isMissingTable(error.code)) return [];
    throw new Error(`No se pudieron cargar los movimientos pendientes: ${error.message}`);
  }
  return (data ?? []) as unknown as PendingMovementRow[];
}

/** Descartados en los últimos 30 días, para poder recuperarlos. */
export async function listRecentlyDiscarded(): Promise<PendingMovementRow[]> {
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("movimientos_pendientes")
    .select(COLUMNS)
    .eq("estado", "descartado")
    .gte("resuelto_en", since)
    .order("resuelto_en", { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingTable(error.code)) return [];
    throw new Error(`No se pudieron cargar los movimientos descartados: ${error.message}`);
  }
  return (data ?? []) as unknown as PendingMovementRow[];
}

export async function getPendingMovement(id: string): Promise<PendingMovementRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("movimientos_pendientes").select(COLUMNS).eq("id", id).limit(1);
  if (error) {
    if (error.code === "22P02" || isMissingTable(error.code)) return null;
    throw new Error(`No se pudo cargar el movimiento pendiente: ${error.message}`);
  }
  return ((data ?? [])[0] as unknown as PendingMovementRow | undefined) ?? null;
}

/** Cuántos pendientes hay por revisar (0 si la migración aún no se corrió). */
export async function countPendingMovements(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("movimientos_pendientes")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  if (error) return 0;
  return count ?? 0;
}
