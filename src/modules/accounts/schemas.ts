import { z } from "zod";
import { d, parseAmount, parseSignedAmount, toDbAmount } from "@/lib/money";
import { ACCOUNT_TYPES, CREDIT_CARD } from "./types";

const typeValues = ACCOUNT_TYPES.map((t) => t.value) as [string, ...string[]];

/** Día del mes opcional (1–31): vacío → null. */
const dayOfMonth = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || (/^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 31), "Debe ser un día entre 1 y 31")
  .transform((v) => (v ? Number(v) : null));

export const accountSchema = z
  .object({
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
    // Solo tarjetas de crédito
    creditLimit: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || parseAmount(v) !== null, "Ingresa un límite mayor que 0")
      .transform((v) => (v ? toDbAmount(parseAmount(v)!) : null)),
    statementDay: dayOfMonth,
    dueDay: dayOfMonth,
  })
  // En una tarjeta se escribe lo que se debe: un negativo casi siempre es la deuda
  // escrita con signo menos, que dejaría la tarjeta con saldo a favor.
  .refine((a) => a.type !== CREDIT_CARD || !d(a.initialBalance).isNegative(), {
    path: ["initialBalance"],
    message: "Escribe lo que debes en positivo, sin signo menos",
  })
  .transform((a) => {
    if (a.type !== CREDIT_CARD) return { ...a, creditLimit: null, statementDay: null, dueDay: null };
    // En una tarjeta se escribe lo que se debe (positivo); el saldo de la cuenta es su negativo
    const balance = d(a.initialBalance);
    return { ...a, initialBalance: balance.isZero() ? "0.00" : toDbAmount(balance.neg()) };
  });

export type AccountInput = z.output<typeof accountSchema>;
