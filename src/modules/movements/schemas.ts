import { z } from "zod";
import { parseAmount, toDbAmount } from "@/lib/money";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optionalId = z
  .string()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || UUID.test(v), "Valor no válido");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v || null);

export const movementSchema = z
  .object({
    kind: z.enum(["gasto", "ingreso", "ajuste"], { error: "Elige el tipo de movimiento" }),
    amount: z
      .string({ error: "Ingresa el monto" })
      .trim()
      .min(1, "Ingresa el monto")
      .refine((v) => parseAmount(v) !== null, "Ingresa un monto mayor que cero")
      .transform((v) => toDbAmount(parseAmount(v)!)),
    accountId: z.string({ error: "Elige la cuenta" }).regex(UUID, "Elige la cuenta"),
    categoryId: optionalId,
    // Solo para ajustes: suma (1) o resta (-1) al saldo
    direction: z.enum(["1", "-1"]).optional(),
    date: z.string({ error: "Elige la fecha" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
    description: optionalText(200),
    paymentMethodId: optionalId,
    reference: optionalText(60),
    notes: optionalText(1000),
    idempotencyKey: optionalId,
  })
  // `when` hace que estas reglas corran aunque otros campos tengan errores (se muestran todos juntos)
  .refine((v) => v.kind === "ajuste" || Boolean(v.categoryId), {
    path: ["categoryId"],
    message: "Elige la categoría",
    when: () => true,
  })
  .refine((v) => v.kind !== "ajuste" || Boolean(v.description), {
    path: ["description"],
    message: "Explica el motivo del ajuste",
    when: () => true,
  })
  .refine((v) => v.kind !== "ajuste" || Boolean(v.direction), {
    path: ["direction"],
    message: "Indica si el ajuste suma o resta",
    when: () => true,
  });

export type MovementInput = z.output<typeof movementSchema>;

/** Dirección del movimiento en el saldo: ingresos suman, gastos restan, ajustes según se indique. */
export const directionOf = (m: Pick<MovementInput, "kind" | "direction">): 1 | -1 =>
  m.kind === "ingreso" ? 1 : m.kind === "gasto" ? -1 : m.direction === "-1" ? -1 : 1;
