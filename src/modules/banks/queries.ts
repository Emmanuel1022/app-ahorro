import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BankRow } from "./types";

const BANK_COLUMNS = "id,nombre,color,descripcion,activo";

export async function listBanks(): Promise<BankRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("bancos").select(BANK_COLUMNS).order("nombre", { ascending: true });
  if (error) throw new Error(`No se pudieron cargar los bancos: ${error.message}`);
  return (data ?? []) as BankRow[];
}

export async function getBank(id: string): Promise<BankRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("bancos").select(BANK_COLUMNS).eq("id", id).limit(1);
  if (error) {
    if (error.code === "22P02") return null; // id con formato no válido
    throw new Error(`No se pudo cargar el banco: ${error.message}`);
  }
  return ((data ?? [])[0] as BankRow | undefined) ?? null;
}
