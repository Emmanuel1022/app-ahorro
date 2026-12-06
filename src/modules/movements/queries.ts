import "server-only";
import { monthRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { MovementRow, PaymentMethod } from "./types";

const COLUMNS =
  "id,tipo,direccion,cuenta_id,categoria_id,monto::text,moneda,fecha,descripcion,referencia,metodo_pago_id,observaciones,transferencia_id,estado,motivo_anulacion";

export type MovementFilter = {
  month: string; // YYYY-MM
  timeZone: string;
  accountId?: string;
  kind?: string;
  categoryIds?: string[];
  search?: string;
  includeVoided?: boolean;
};

export const MAX_ROWS = 500;

export async function listMovements(f: MovementFilter): Promise<MovementRow[]> {
  const supabase = await createClient();
  const { from, to } = monthRange(f.month, f.timeZone);
  let q = supabase.from("movimientos").select(COLUMNS).gte("fecha", from).lt("fecha", to);
  if (f.accountId) q = q.eq("cuenta_id", f.accountId);
  if (f.kind === "transferencia") q = q.in("tipo", ["transferencia_salida", "transferencia_entrada"]);
  else if (f.kind) q = q.eq("tipo", f.kind);
  if (f.categoryIds?.length) q = q.in("categoria_id", f.categoryIds);
  if (f.search) q = q.ilike("descripcion", `%${f.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  if (!f.includeVoided) q = q.eq("estado", "activo");
  const { data, error } = await q.order("fecha", { ascending: false }).order("creado_en", { ascending: false }).limit(MAX_ROWS);
  if (error) {
    if (error.code === "22P02") return [];
    throw new Error(`No se pudieron cargar los movimientos: ${error.message}`);
  }
  return (data ?? []) as unknown as MovementRow[];
}

export async function getMovement(id: string): Promise<MovementRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("movimientos").select(COLUMNS).eq("id", id).limit(1);
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`No se pudo cargar el movimiento: ${error.message}`);
  }
  return ((data ?? [])[0] as unknown as MovementRow | undefined) ?? null;
}

export async function listPaymentMethods(): Promise<PaymentMethod[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("metodos_pago").select("id,nombre").eq("activo", true).order("nombre");
  if (error) throw new Error(`No se pudieron cargar los métodos de pago: ${error.message}`);
  return ((data ?? []) as { id: string; nombre: string }[]).map((m) => ({ id: m.id, name: m.nombre }));
}
