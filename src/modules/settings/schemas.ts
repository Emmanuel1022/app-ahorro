import { z } from "zod";
import { parseRate } from "@/lib/money";

const CURRENCY = /^[A-Z]{3}$/;

export const baseCurrencySchema = z.object({
  baseCurrency: z.string({ error: "Elige la moneda principal" }).regex(CURRENCY, "Elige la moneda principal"),
});

export const exchangeRateSchema = z.object({
  currency: z.string({ error: "Elige la moneda" }).regex(CURRENCY, "Elige la moneda"),
  rate: z
    .string({ error: "Ingresa el tipo de cambio" })
    .trim()
    .min(1, "Ingresa el tipo de cambio")
    .refine((v) => parseRate(v) !== null, "Ingresa un valor mayor que cero, con hasta 6 decimales")
    .transform((v) => parseRate(v)!.toFixed(6)),
  effectiveDate: z.string({ error: "Elige la fecha" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
});
