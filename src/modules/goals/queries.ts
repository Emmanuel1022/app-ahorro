import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ContributionRow, GoalRow } from "./types";

type ViewRow = {
  meta_id: string;
  nombre: string;
  monto_objetivo: string;
  moneda: string;
  fecha_objetivo: string | null;
  cuenta_id: string | null;
  prioridad: GoalRow["priority"];
  estado: GoalRow["status"];
  acumulado: string;
};

const VIEW_COLUMNS = "meta_id,nombre,monto_objetivo::text,moneda,fecha_objetivo,cuenta_id,prioridad,estado,acumulado::text";

const toGoal = (r: ViewRow, description: string | null = null): GoalRow => ({
  id: r.meta_id,
  name: r.nombre,
  target: r.monto_objetivo,
  currency: r.moneda.trim(),
  targetDate: r.fecha_objetivo,
  accountId: r.cuenta_id,
  priority: r.prioridad,
  status: r.estado,
  saved: r.acumulado,
  description,
});

export async function listGoals(): Promise<GoalRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("v_progreso_metas").select(VIEW_COLUMNS).order("nombre");
  if (error) throw new Error(`No se pudieron cargar las metas: ${error.message}`);
  return ((data ?? []) as unknown as ViewRow[]).map((r) => toGoal(r));
}

export async function getGoal(id: string): Promise<GoalRow | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: extra }] = await Promise.all([
    supabase.from("v_progreso_metas").select(VIEW_COLUMNS).eq("meta_id", id).limit(1),
    supabase.from("metas_ahorro").select("descripcion").eq("id", id).limit(1),
  ]);
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`No se pudo cargar la meta: ${error.message}`);
  }
  const row = (data ?? [])[0] as unknown as ViewRow | undefined;
  return row ? toGoal(row, (extra?.[0] as { descripcion: string | null } | undefined)?.descripcion ?? null) : null;
}

export async function listContributions(goalId: string): Promise<ContributionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("aportes_meta")
    .select("id,tipo,monto::text,fecha,nota,estado")
    .eq("meta_id", goalId)
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false });
  if (error) throw new Error(`No se pudieron cargar los aportes: ${error.message}`);
  return ((data ?? []) as unknown as { id: string; tipo: "aporte" | "retiro"; monto: string; fecha: string; nota: string | null; estado: "activo" | "anulado" }[]).map(
    (r) => ({ id: r.id, kind: r.tipo, amount: r.monto, date: r.fecha, note: r.nota, status: r.estado }),
  );
}
