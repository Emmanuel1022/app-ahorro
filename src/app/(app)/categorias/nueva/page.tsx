import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { CategoryForm } from "@/modules/categories/category-form";
import { listCategories } from "@/modules/categories/queries";

export const metadata: Metadata = { title: "Nueva categoría" };

export default async function NewCategoryPage({ searchParams }: { searchParams: Promise<{ tipo?: string; padre?: string }> }) {
  const { tipo, padre } = await searchParams;
  const all = await listCategories();
  const parents = all.filter((c) => !c.padre_id && c.activa);
  const parent = parents.find((p) => p.id === padre);
  const kind = parent?.tipo ?? (tipo === "ingreso" ? "ingreso" : "gasto");
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title={parent ? "Nueva subcategoría" : "Nueva categoría"}
        description={parent ? `Dentro de ${parent.nombre}.` : "Para clasificar tus ingresos o gastos."}
      />
      <Card>
        <CardContent>
          <CategoryForm parents={parents} defaultKind={kind} defaultParentId={parent?.id} defaultColor={parent?.color} />
        </CardContent>
      </Card>
    </div>
  );
}
