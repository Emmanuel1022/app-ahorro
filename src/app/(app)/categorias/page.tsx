import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { ToggleActiveButton } from "@/components/toggle-active-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import { listCategories } from "@/modules/categories/queries";
import { buildCategoryTree, CATEGORY_KINDS, type CategoryRow } from "@/modules/categories/types";

export const metadata: Metadata = { title: "Categorías" };

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ tipo?: string; inactivas?: string }> }) {
  const { tipo, inactivas } = await searchParams;
  const kind = tipo === "ingreso" ? "ingreso" : "gasto";
  const showInactive = inactivas === "1";
  const all = await listCategories();
  const ofKind = all.filter((c) => c.tipo === kind);
  const visible = showInactive ? ofKind : ofKind.filter((c) => c.activa);
  const tree = buildCategoryTree(visible);
  const inactiveCount = ofKind.filter((c) => !c.activa).length;

  return (
    <>
      <PageHeader
        title="Categorías"
        description="Clasifica tus ingresos y gastos. Puedes agregar subcategorías dentro de cada una."
        actions={
          <Link href={`/categorias/nueva?tipo=${kind}`} className={buttonClasses("primary")}>
            <Plus className="h-4 w-4" aria-hidden />
            Nueva categoría
          </Link>
        }
      />

      <nav aria-label="Tipo de categoría" className="mb-4 flex flex-wrap items-center gap-2">
        {CATEGORY_KINDS.map((k) => (
          <Link
            key={k.value}
            href={`/categorias?tipo=${k.value}`}
            aria-current={k.value === kind ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              k.value === kind ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-muted",
            )}
          >
            {k.plural}
          </Link>
        ))}
        {(inactiveCount > 0 || showInactive) && (
          <Link
            href={`/categorias?tipo=${kind}${showInactive ? "" : "&inactivas=1"}`}
            className="ml-auto text-sm font-medium text-primary hover:underline"
          >
            {showInactive ? "Ocultar inactivas" : `Mostrar inactivas (${inactiveCount})`}
          </Link>
        )}
      </nav>

      <Card>
        <ul className="divide-y divide-border">
          {tree.map((c) => (
            <li key={c.id} aria-label={c.nombre}>
              <CategoryLine category={c} />
              {c.children.length > 0 && (
                <ul className="border-t border-border bg-surface-muted/40">
                  {c.children.map((s) => (
                    <li key={s.id} aria-label={s.nombre}>
                      <CategoryLine category={s} sub />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          {tree.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">No hay categorías activas de este tipo.</li>}
        </ul>
      </Card>
    </>
  );
}

function CategoryLine({ category: c, sub = false }: { category: CategoryRow; sub?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2 px-4 py-3 sm:px-5", sub && "pl-9 sm:pl-11", !c.activa && "opacity-70")}>
      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c.color ?? "#94A3B8" }} aria-hidden />
      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-2">
        {/* El nombre nunca se corta: si no cabe, pasa a la línea siguiente */}
        <span className={cn("block break-words", sub ? "text-sm" : "font-medium")}>{c.nombre}</span>
        {(c.predeterminada || !c.activa) && (
          <span className="mt-1 flex flex-wrap gap-1 sm:mt-0">
            {c.predeterminada && <Badge tone="muted">Predeterminada</Badge>}
            {!c.activa && <Badge tone="muted">Inactiva</Badge>}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {!sub && c.activa && (
          <Link
            href={`/categorias/nueva?padre=${c.id}`}
            className={buttonClasses("ghost", "sm")}
            aria-label={`Agregar subcategoría en ${c.nombre}`}
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Subcategoría</span>
          </Link>
        )}
        <Link href={`/categorias/${c.id}/editar`} className={buttonClasses("ghost", "sm")} aria-label={`Editar ${c.nombre}`}>
          <Pencil className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Editar</span>
        </Link>
        <ToggleActiveButton kind="category" id={c.id} active={c.activa} label={c.nombre} compact />
      </div>
    </div>
  );
}
