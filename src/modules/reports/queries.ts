import "server-only";
import { startOfDayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

const PAGE = 1000; // Supabase devuelve como máximo 1000 filas por consulta

export type ExportMovement = {
  id: string;
  tipo: string;
  direccion: 1 | -1;
  cuenta_id: string;
  categoria_id: string | null;
  monto: string;
  moneda: string;
  fecha: string;
  descripcion: string | null;
  referencia: string | null;
  metodo_pago_id: string | null;
  observaciones: string | null;
};

/** Movimientos activos de un rango de días, con todos sus datos (para exportar). */
export async function listMovementsBetween(from: string, to: string, timeZone: string, accountId?: string): Promise<ExportMovement[]> {
  const supabase = await createClient();
  const next = new Date(`${to}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = startOfDayIso(next.toISOString().slice(0, 10), timeZone);
  const rows: ExportMovement[] = [];
  for (let offset = 0; ; offset += PAGE) {
    let q = supabase
      .from("movimientos")
      .select("id,tipo,direccion,cuenta_id,categoria_id,monto::text,moneda,fecha,descripcion,referencia,metodo_pago_id,observaciones")
      .eq("estado", "activo")
      .gte("fecha", startOfDayIso(from, timeZone))
      .lt("fecha", end);
    if (accountId) q = q.eq("cuenta_id", accountId);
    const { data, error } = await q.order("fecha").order("id").range(offset, offset + PAGE - 1);
    if (error) throw new Error(`No se pudieron cargar los movimientos: ${error.message}`);
    rows.push(...((data ?? []) as unknown as ExportMovement[]));
    if (!data || data.length < PAGE) return rows;
  }
}
