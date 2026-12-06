import { z } from "zod";
import { parseAmount, toDbAmount } from "@/lib/money";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const budgetSchema = z.object({
  categoryId: z.string({ error: "Elige la categoría" }).regex(UUID, "Elige la categoría"),
  amount: z
    .string({ error: "Ingresa el monto" })
    .trim()
    .min(1, "Ingresa el monto")
    .refine((v) => !v || parseAmount(v) !== null, "Ingresa un monto mayor que cero")
    .transform((v) => toDbAmount(parseAmount(v)!)),
});
