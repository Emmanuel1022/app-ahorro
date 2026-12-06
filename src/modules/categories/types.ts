export type CategoryKind = "gasto" | "ingreso";

export const CATEGORY_KINDS: { value: CategoryKind; label: string; plural: string }[] = [
  { value: "gasto", label: "Gasto", plural: "Gastos" },
  { value: "ingreso", label: "Ingreso", plural: "Ingresos" },
];

export type CategoryRow = {
  id: string;
  padre_id: string | null;
  tipo: CategoryKind;
  nombre: string;
  color: string | null;
  descripcion: string | null;
  activa: boolean;
  predeterminada: boolean;
  clave_sistema: string | null;
};

export type CategoryNode = CategoryRow & { children: CategoryRow[] };

/** Arma el árbol (un nivel) ordenado por nombre. Las subcategorías huérfanas no se pierden: quedan arriba. */
export function buildCategoryTree(rows: CategoryRow[]): CategoryNode[] {
  const byName = (a: CategoryRow, b: CategoryRow) => a.nombre.localeCompare(b.nombre, "es");
  const ids = new Set(rows.map((r) => r.id));
  const roots = rows.filter((r) => !r.padre_id || !ids.has(r.padre_id)).sort(byName);
  return roots.map((r) => ({ ...r, children: rows.filter((c) => c.padre_id === r.id).sort(byName) }));
}

/** "Alimentación › Supermercado" */
export function categoryLabel(cat: CategoryRow | undefined, byId: Map<string, CategoryRow>): string {
  if (!cat) return "";
  const parent = cat.padre_id ? byId.get(cat.padre_id) : undefined;
  return parent ? `${parent.nombre} › ${cat.nombre}` : cat.nombre;
}
