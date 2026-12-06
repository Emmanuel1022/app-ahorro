import { z } from "zod";
import { parseSignedAmount, toDbAmount } from "@/lib/money";
import { ACCOUNT_TYPES } from "./types";

const typeValues = ACCOUNT_TYPES.map((t) => t.value) as [string, ...string[]];

export const accountSchema = z.object({
  // Un <select> sin opción elegida no se envía: llega undefined
  bankId: z.string({ error: "Elige un banco" }).uuid("Elige un banco"),
  name: z.string().trim().min(1, "Ingresa el nombre de la cuenta").max(100, "Máximo 100 caracteres"),
  accountNumber: z
    .string()
    .trim()
    .max(40, "Máximo 40 caracteres")
    .optional()
    .transform((v) => v || null),
  type: z.enum(typeValues, { message: "Elige el tipo de cuenta" }),
  currency: z.string({ error: "Elige la moneda" }).regex(/^[A-Z]{3}$/, "Elige la moneda"),
  initialBalance: z
    .string()
    .trim()
    .min(1, "Ingresa el saldo inicial (puede ser 0)")
    .refine((v) => parseSignedAmount(v) !== null, "Monto no válido")
    .transform((v) => toDbAmount(parseSignedAmount(v)!)),
  initialBalanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
  description: z
    .string()
    .trim()
    .max(500, "Máximo 500 caracteres")
    .optional()
    .transform((v) => v || null),
  // Casilla: llega "on" si está marcada y no llega si no lo está
  includeInTotal: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export type AccountInput = z.output<typeof accountSchema>;
