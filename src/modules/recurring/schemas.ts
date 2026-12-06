import { z } from "zod";
import { parseAmount, toDbAmount } from "@/lib/money";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const amount = z
  .string({ error: "Ingresa el monto" })
  .trim()
  .min(1, "Ingresa el monto")
  .refine((v) => !v || parseAmount(v) !== null, "Ingresa un monto mayor que cero")
  .transform((v) => toDbAmount(parseAmount(v)!));

export const ruleSchema = z
  .object({
    kind: z.enum(["gasto", "ingreso"], { error: "Elige si es gasto o ingreso" }),
    description: z
      .string({ error: "Escribe una descripción" })
      .trim()
      .min(1, "Escribe una descripción")
      .max(200, "Máximo 200 caracteres"),
    amount,
    accountId: z.string({ error: "Elige la cuenta" }).regex(UUID, "Elige la cuenta"),
    categoryId: z.string({ error: "Elige la categoría" }).regex(UUID, "Elige la categoría"),
    paymentMethodId: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || UUID.test(v), "Valor no válido"),
    frequency: z.enum(["semanal", "quincenal", "mensual", "anual"], { error: "Elige la frecuencia" }),
    startDate: z.string({ error: "Elige la fecha de inicio" }).regex(DATE, "Elige la fecha de inicio"),
    endDate: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || DATE.test(v), "Fecha no válida"),
    mode: z.enum(["confirmar", "automatico"], { error: "Elige cómo se registra" }),
  })
  .refine((v) => !v.endDate || !v.startDate || v.endDate >= v.startDate, {
    path: ["endDate"],
    message: "La fecha de fin no puede ser antes del inicio",
    when: () => true,
  });

export type RuleInput = z.output<typeof ruleSchema>;

export const confirmSchema = z.object({
  amount,
  date: z.string({ error: "Elige la fecha" }).regex(DATE, "Elige la fecha"),
});
