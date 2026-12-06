import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CategoryRow } from "./types";

const COLUMNS = "id,padre_id,tipo,nombre,color,descripcion,activa,predeterminada,clave_sistema";

export async function listCategories(): Promise<CategoryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categorias").select(COLUMNS).order("nombre");
  if (error) throw new Error(`No se pudieron cargar las categorías: ${error.message}`);
  return (data ?? []) as CategoryRow[];
}

export async function getCategory(id: string): Promise<CategoryRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categorias").select(COLUMNS).eq("id", id).limit(1);
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`No se pudo cargar la categoría: ${error.message}`);
  }
  return ((data ?? [])[0] as CategoryRow | undefined) ?? null;
}
