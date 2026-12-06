import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ExchangeRateRow = { id: string; from: string; to: string; rate: string; effectiveDate: string };

/** Tipos de cambio registrados, del más reciente al más antiguo. */
export async function listExchangeRateRows(): Promise<ExchangeRateRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tipos_cambio")
    .select("id,moneda_origen,moneda_destino,tasa::text,fecha_vigencia")
    .order("fecha_vigencia", { ascending: false })
    .order("moneda_origen")
    .limit(200);
  if (error) throw new Error(`No se pudieron cargar los tipos de cambio: ${error.message}`);
  return ((data ?? []) as unknown as { id: string; moneda_origen: string; moneda_destino: string; tasa: string; fecha_vigencia: string }[]).map(
    (r) => ({ id: r.id, from: r.moneda_origen.trim(), to: r.moneda_destino.trim(), rate: r.tasa, effectiveDate: r.fecha_vigencia }),
  );
}
