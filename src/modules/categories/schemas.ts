import { z } from "zod";

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Ingresa el nombre").max(60, "Máximo 60 caracteres"),
  kind: z.enum(["gasto", "ingreso"], { error: "Elige si es de gasto o de ingreso" }),
  parentId: z
    .string()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Categoría principal no válida"),
  color: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.toUpperCase() : null))
    .refine((v) => v === null || /^#[0-9A-F]{6}$/.test(v), "Color no válido"),
});

export type CategoryInput = z.output<typeof categorySchema>;
