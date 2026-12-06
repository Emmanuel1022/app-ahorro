import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { CategoryForm } from "@/modules/categories/category-form";
import { listCategories } from "@/modules/categories/queries";

export const metadata: Metadata = { title: "Editar categoría" };

export default async function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const all = await listCategories();
  const category = all.find((c) => c.id === id);
  if (!category) notFound();
  const parents = all.filter((c) => !c.padre_id && (c.activa || c.id === category.padre_id));
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Editar categoría" description={category.nombre} />
      <Card>
        <CardContent>
          <CategoryForm
            category={category}
            parents={parents}
            defaultKind={category.tipo}
            hasChildren={all.some((c) => c.padre_id === category.id)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
