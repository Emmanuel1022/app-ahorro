import { z } from "zod";
import { parseAmount, parseAmountOrZero, toDbAmount } from "@/lib/money";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const amount = (empty: string) =>
  z
    .string({ error: empty })
    .trim()
    .min(1, empty)
    .refine((v) => !v || parseAmount(v) !== null, "Ingresa un monto mayor que cero")
    .transform((v) => toDbAmount(parseAmount(v)!));

export const transferSchema = z
  .object({
    fromAccountId: z.string({ error: "Elige la cuenta de origen" }).regex(UUID, "Elige la cuenta de origen"),
    toAccountId: z.string({ error: "Elige la cuenta de destino" }).regex(UUID, "Elige la cuenta de destino"),
    amount: amount("Ingresa el monto"),
    // Solo cuando las cuentas tienen monedas distintas
    receivedAmount: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || parseAmount(v) !== null, "Ingresa un monto mayor que cero")
      .transform((v) => (v ? toDbAmount(parseAmount(v)!) : null)),
    fee: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || parseAmountOrZero(v) !== null, "Ingresa un monto válido")
      .transform((v) => (v ? toDbAmount(parseAmountOrZero(v)!) : "0.00")),
    date: z.string({ error: "Elige la fecha" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
    description: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres")
      .optional()
      .transform((v) => v || null),
    idempotencyKey: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || UUID.test(v), "Valor no válido"),
  })
  .refine((v) => !v.fromAccountId || v.fromAccountId !== v.toAccountId, {
    path: ["toAccountId"],
    message: "Elige una cuenta distinta a la de origen",
    when: () => true,
  });

export type TransferInput = z.output<typeof transferSchema>;
