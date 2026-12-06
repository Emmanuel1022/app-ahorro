"use client";

import Link from "next/link";
import { useState } from "react";
import { ColorPicker } from "@/components/color-picker";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useValidatedForm } from "@/lib/forms/use-validated-form";
import { createCategory, updateCategory } from "./actions";
import { categorySchema } from "./schemas";
import { CATEGORY_KINDS, type CategoryKind, type CategoryRow } from "./types";

export function CategoryForm({
  category,
  parents,
  defaultKind,
  defaultParentId,
  hasChildren = false,
  defaultColor,
}: {
  category?: CategoryRow;
  /** Categorías principales activas que pueden contener subcategorías. */
  parents: CategoryRow[];
  defaultKind: CategoryKind;
  defaultParentId?: string;
  /** Una categoría con subcategorías no puede volverse subcategoría. */
  hasChildren?: boolean;
  /** Color sugerido (por ejemplo, el de la categoría principal). */
  defaultColor?: string | null;
}) {
  const action = category ? updateCategory.bind(null, category.id) : createCategory;
  const { pending, errors, onSubmit, fieldProps } = useValidatedForm(categorySchema, action);
  const [kind, setKind] = useState<CategoryKind>(category?.tipo ?? defaultKind);
  const options = parents.filter((p) => p.tipo === kind && p.id !== category?.id);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field id="name" label="Nombre" error={errors.name}>
        <Input {...fieldProps("name")} defaultValue={category?.nombre} placeholder="Ej.: Supermercado" maxLength={60} autoFocus />
      </Field>

      <Field id="kind" label="Tipo" error={errors.kind}>
        <Select {...fieldProps("kind")} value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
          {CATEGORY_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field id="parentId" label="Dentro de (opcional)" error={errors.parentId}>
        <Select
          key={kind}
          {...fieldProps("parentId")}
          defaultValue={category?.padre_id ?? defaultParentId ?? ""}
          disabled={hasChildren}
        >
          <option value="">Ninguna: es una categoría principal</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </Select>
      </Field>
      {hasChildren && <p className="-mt-3 text-xs text-muted">Tiene subcategorías, así que sigue siendo principal.</p>}

      <ColorPicker name="color" defaultValue={category?.color ?? defaultColor} error={errors.color} />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={`/categorias?tipo=${kind}`} className={buttonClasses("secondary")}>
          Cancelar
        </Link>
        <Button type="submit" loading={pending}>
          {category ? "Guardar cambios" : "Crear categoría"}
        </Button>
      </div>
    </form>
  );
}
