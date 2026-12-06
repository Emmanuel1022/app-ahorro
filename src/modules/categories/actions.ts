"use server";

import { revalidatePath } from "next/cache";
import { dbErrorMessage } from "@/lib/db-errors";
import { formToObject, toFieldErrors, type FormState } from "@/lib/forms/form-state";
import { createClient } from "@/lib/supabase/server";
import { categorySchema, type CategoryInput } from "./schemas";

const DUPLICATE = "Ya tienes una categoría con ese nombre en el mismo lugar.";

function revalidate() {
  revalidatePath("/categorias");
  revalidatePath("/movimientos");
}

const back = (kind: string) => `/categorias?tipo=${kind}`;

function handle(error: { code?: string; message?: string }): FormState {
  if (error.code === "23505") return { fieldErrors: { name: DUPLICATE } };
  return { error: dbErrorMessage(error) };
}

export async function createCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = categorySchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const c: CategoryInput = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("categorias")
    .insert({ nombre: c.name, tipo: c.kind, padre_id: c.parentId, color: c.color });
  if (error) return handle(error);
  revalidate();
  return { ok: true, message: c.parentId ? "Subcategoría creada." : "Categoría creada.", redirectTo: back(c.kind) };
}

export async function updateCategory(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = categorySchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };
  const c = parsed.data;
  if (c.parentId === id) return { fieldErrors: { parentId: "Una categoría no puede estar dentro de sí misma" } };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categorias")
    .update({ nombre: c.name, tipo: c.kind, padre_id: c.parentId, color: c.color })
    .eq("id", id)
    .select("id");
  if (error) return handle(error);
  if (!data?.length) return { error: "La categoría ya no existe." };
  revalidate();
  return { ok: true, message: "Cambios guardados.", redirectTo: back(c.kind) };
}

/** Desactivar oculta la categoría al registrar movimientos; el historial la conserva. */
export async function setCategoryActive(id: string, active: boolean): Promise<FormState> {
  const supabase = await createClient();
  if (active) {
    const { data } = await supabase.from("categorias").select("padre_id").eq("id", id).limit(1);
    const parentId = (data?.[0] as { padre_id: string | null } | undefined)?.padre_id;
    if (parentId) {
      const { data: parent } = await supabase.from("categorias").select("activa").eq("id", parentId).limit(1);
      if ((parent?.[0] as { activa: boolean } | undefined)?.activa === false)
        return { error: "Activa primero la categoría principal." };
    }
  }
  const { data, error } = await supabase.from("categorias").update({ activa: active }).eq("id", id).select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) return { error: "La categoría ya no existe." };
  // Al desactivar una categoría principal se desactivan también sus subcategorías
  if (!active) await supabase.from("categorias").update({ activa: false }).eq("padre_id", id);
  revalidate();
  return { ok: true, message: active ? "Categoría activada." : "Categoría desactivada." };
}
