import "server-only";
import { dateInZone, monthRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { Budget, Expense } from "./compute";

const PAGE = 1000;

export async function listBudgets(month: string): Promise<Budget[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("presupuestos").select("id,categoria_id,monto::text,moneda").eq("mes", `${month}-01`);
  if (error) throw new Error(`No se pudieron cargar los presupuestos: ${error.message}`);
  return ((data ?? []) as unknown as { id: string; categoria_id: string; monto: string; moneda: string }[]).map((r) => ({
    id: r.id,
    categoryId: r.categoria_id,
    amount: r.monto,
    currency: r.moneda.trim(),
  }));
}

/** Gastos activos del mes, página por página. */
export async function listExpenses(month: string, timeZone: string): Promise<Expense[]> {
  const supabase = await createClient();
  const { from, to } = monthRange(month, timeZone);
  const rows: Expense[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from("movimientos")
      .select("categoria_id,monto::text,moneda,fecha")
      .eq("estado", "activo")
      .eq("tipo", "gasto")
      .gte("fecha", from)
      .lt("fecha", to)
      .order("fecha")
      .order("id")
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(`No se pudieron cargar los gastos: ${error.message}`);
    const page = (data ?? []) as unknown as { categoria_id: string | null; monto: string; moneda: string; fecha: string }[];
    rows.push(...page.map((r) => ({ categoria_id: r.categoria_id, monto: r.monto, moneda: r.moneda.trim(), day: dateInZone(r.fecha, timeZone) })));
    if (page.length < PAGE) return rows;
  }
}
