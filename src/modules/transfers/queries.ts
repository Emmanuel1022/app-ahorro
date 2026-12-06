import "server-only";
import { monthRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { TransferRow } from "./types";

const COLUMNS =
  "id,cuenta_origen_id,cuenta_destino_id,monto_enviado::text,monto_recibido::text,tipo_cambio::text,comision::text,fecha,descripcion,estado,motivo_anulacion";

export async function listTransfers(f: { month: string; timeZone: string; includeVoided?: boolean }): Promise<TransferRow[]> {
  const supabase = await createClient();
  const { from, to } = monthRange(f.month, f.timeZone);
  let q = supabase.from("transferencias").select(COLUMNS).gte("fecha", from).lt("fecha", to);
  if (!f.includeVoided) q = q.eq("estado", "activo");
  const { data, error } = await q.order("fecha", { ascending: false }).order("creado_en", { ascending: false }).limit(500);
  if (error) throw new Error(`No se pudieron cargar las transferencias: ${error.message}`);
  return (data ?? []) as unknown as TransferRow[];
}

export async function getTransfer(id: string): Promise<TransferRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("transferencias").select(COLUMNS).eq("id", id).limit(1);
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`No se pudo cargar la transferencia: ${error.message}`);
  }
  return ((data ?? [])[0] as unknown as TransferRow | undefined) ?? null;
}
