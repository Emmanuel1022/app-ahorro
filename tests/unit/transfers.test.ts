import { describe, expect, it } from "vitest";
import { timestampFor } from "@/lib/dates";
import { parseAmountOrZero, parseRate } from "@/lib/money";
import { exchangeRateSchema } from "@/modules/settings/schemas";
import { formatRate, impliedUnitRate, otherOf, quoteUnit, receivedFor } from "@/modules/transfers/quote";
import { transferSchema } from "@/modules/transfers/schemas";

const A = "3f0e9a52-8c1b-4d7e-9a35-0d6f1b2c4e5a";
const B = "5b9805ac-74c3-488e-978b-cd623b1a3125";

describe("tipo de cambio", () => {
  it("interpreta coma o punto como decimal, hasta 6 decimales", () => {
    expect(parseRate("505,25")?.toString()).toBe("505.25");
    expect(parseRate("505.25")?.toString()).toBe("505.25");
    expect(parseRate("0,001980")?.toString()).toBe("0.00198");
    expect(parseRate("₡ 510")?.toString()).toBe("510");
    expect(parseRate("0")).toBeNull();
    expect(parseRate("1.234.5")).toBeNull();
    expect(parseRate("1,0000001")).toBeNull();
  });

  it("la comisión acepta cero", () => {
    expect(parseAmountOrZero("0")?.toString()).toBe("0");
    expect(parseAmountOrZero("0,00")?.toString()).toBe("0");
    expect(parseAmountOrZero("1.500")?.toString()).toBe("1500");
    expect(parseAmountOrZero("-1")).toBeNull();
  });

  it("se expresa en la moneda que no es la principal", () => {
    expect(quoteUnit("CRC", "USD", "CRC")).toBe("USD");
    expect(quoteUnit("USD", "CRC", "CRC")).toBe("USD");
    expect(quoteUnit("USD", "EUR", "CRC")).toBe("USD");
    expect(otherOf("CRC", "USD", "USD")).toBe("CRC");
  });

  it("calcula el monto recibido en ambos sentidos", () => {
    // 100 USD a 505,25 → ₡50 525
    expect(receivedFor("100", "505.25", "USD", "USD").toFixed(2)).toBe("50525.00");
    // ₡100 000 a 507,61 por dólar → $197,00
    expect(receivedFor("100000", "507.61", "CRC", "USD").toFixed(2)).toBe("197.00");
  });

  it("deduce el tipo de cambio de lo enviado y lo recibido", () => {
    expect(impliedUnitRate("100000", "197.00", "CRC", "USD").toString()).toBe("507.614213");
    expect(impliedUnitRate("100", "50525", "USD", "USD").toString()).toBe("505.25");
    expect(formatRate("507.614213")).toBe("507,614213");
    expect(formatRate("505.25")).toBe("505,25");
  });
});

describe("formulario de transferencias", () => {
  const base = { fromAccountId: A, toAccountId: B, amount: "25.000", date: "2026-12-06" };

  it("normaliza montos y deja la comisión en cero por defecto", () => {
    const r = transferSchema.parse({ ...base, receivedAmount: "", fee: "", description: "  Ahorro " });
    expect(r).toMatchObject({ amount: "25000.00", receivedAmount: null, fee: "0.00", description: "Ahorro" });
  });

  it("acepta monto recibido y comisión", () => {
    const r = transferSchema.parse({ ...base, receivedAmount: "49,25", fee: "250" });
    expect(r).toMatchObject({ receivedAmount: "49.25", fee: "250.00" });
  });

  it("exige cuentas distintas y monto", () => {
    const r = transferSchema.safeParse({ fromAccountId: A, toAccountId: A, amount: "", date: "2026-12-06" });
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [String(i.path[0]), i.message]));
    expect(msgs).toMatchObject({ amount: "Ingresa el monto", toAccountId: "Elige una cuenta distinta a la de origen" });
  });

  it("exige elegir ambas cuentas", () => {
    const r = transferSchema.safeParse({ amount: "10", date: "2026-12-06" });
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [String(i.path[0]), i.message]));
    expect(msgs).toMatchObject({ fromAccountId: "Elige la cuenta de origen", toAccountId: "Elige la cuenta de destino" });
  });
});

describe("configuración", () => {
  it("valida el tipo de cambio", () => {
    expect(exchangeRateSchema.parse({ currency: "USD", rate: "505,25", effectiveDate: "2026-12-06" }).rate).toBe("505.250000");
    const r = exchangeRateSchema.safeParse({ currency: "USD", rate: "abc", effectiveDate: "2026-12-06" });
    expect(r.error!.issues[0].message).toBe("Ingresa un valor mayor que cero, con hasta 6 decimales");
  });
});

describe("fecha de registro", () => {
  const now = new Date("2026-12-06T20:00:00Z"); // 14:00 en Costa Rica
  it("hoy conserva la hora actual", () => {
    expect(timestampFor("2026-12-06", "America/Costa_Rica", now)).toBe(now.toISOString());
  });
  it("otro día usa el mediodía local", () => {
    expect(timestampFor("2026-12-01", "America/Costa_Rica", now)).toBe("2026-12-01T12:00:00-06:00");
  });
});
