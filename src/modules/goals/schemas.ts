import { z } from "zod";
import { parseAmount, toDbAmount } from "@/lib/money";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const amount = (empty: string) =>
  z
    .string({ error: empty })
    .trim()
    .min(1, empty)
    .refine((v) => !v || parseAmount(v) !== null, "Ingresa un monto mayor que cero")
    .transform((v) => toDbAmount(parseAmount(v)!));

export const goalSchema = z
  .object({
    name: z.string({ error: "Escribe el nombre" }).trim().min(1, "Escribe el nombre").max(100, "Máximo 100 caracteres"),
    target: amount("Ingresa el monto objetivo"),
    accountId: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || UUID.test(v), "Elige una cuenta válida"),
    currency: z
      .string()
      .optional()
      .transform((v) => v || null),
    targetDate: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || DATE.test(v), "Fecha no válida"),
    priority: z.enum(["alta", "media", "baja"], { error: "Elige la prioridad" }),
    status: z.enum(["activa", "pausada", "completada", "cancelada"]).optional(),
    description: z
      .string()
      .trim()
      .max(500, "Máximo 500 caracteres")
      .optional()
      .transform((v) => v || null),
  })
  .refine((v) => Boolean(v.accountId) || Boolean(v.currency && /^[A-Z]{3}$/.test(v.currency)), {
    path: ["currency"],
    message: "Elige la moneda",
    when: () => true,
  });

export type GoalInput = z.output<typeof goalSchema>;

export const contributionSchema = z.object({
  kind: z.enum(["aporte", "retiro"], { error: "Elige si es aporte o retiro" }),
  amount: amount("Ingresa el monto"),
  date: z.string({ error: "Elige la fecha" }).regex(DATE, "Fecha no válida"),
  note: z
    .string()
    .trim()
    .max(200, "Máximo 200 caracteres")
    .optional()
    .transform((v) => v || null),
});
