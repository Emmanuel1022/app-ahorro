import { z } from "zod";

const HEX = /^#[0-9A-Fa-f]{6}$/;

export const bankSchema = z.object({
  name: z.string().trim().min(1, "Ingresa el nombre del banco").max(100, "Máximo 100 caracteres"),
  color: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.toUpperCase() : null))
    .refine((v) => v === null || HEX.test(v), "Color no válido"),
  description: z
    .string()
    .trim()
    .max(500, "Máximo 500 caracteres")
    .optional()
    .transform((v) => v || null),
});

export type BankInput = z.output<typeof bankSchema>;
