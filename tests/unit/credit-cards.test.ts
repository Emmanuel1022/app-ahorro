import { describe, expect, it } from "vitest";
import { cardAvailable, cardDebt, cardUsage, daysBetween, nextMonthlyDate } from "@/modules/accounts/credit";
import { accountSchema } from "@/modules/accounts/schemas";

const base = {
  bankId: "6f1c2c3e-1d2b-4c5a-9e8f-0a1b2c3d4e5f",
  name: "Visa BAC",
  type: "tarjeta_credito",
  currency: "CRC",
  initialBalance: "350000",
  initialBalanceDate: "2026-12-10",
};

describe("tarjetas de crédito: formulario", () => {
  it("guarda la deuda como saldo negativo y los datos de la tarjeta", () => {
    const r = accountSchema.parse({ ...base, creditLimit: "1.000.000", statementDay: "18", dueDay: "3" });
    expect(r).toMatchObject({ initialBalance: "-350000.00", creditLimit: "1000000.00", statementDay: 18, dueDay: 3 });
  });

  it("deuda 0 queda en 0 y los datos opcionales en null", () => {
    const r = accountSchema.parse({ ...base, initialBalance: "0", creditLimit: "", statementDay: "", dueDay: "" });
    expect(r).toMatchObject({ initialBalance: "0.00", creditLimit: null, statementDay: null, dueDay: null });
  });

  it("no acepta la deuda con signo menos", () => {
    const r = accountSchema.safeParse({ ...base, initialBalance: "-5000" });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]).toMatchObject({ path: ["initialBalance"], message: "Escribe lo que debes en positivo, sin signo menos" });
  });

  it("otras cuentas no guardan datos de tarjeta ni cambian el signo", () => {
    const r = accountSchema.parse({ ...base, type: "ahorro", creditLimit: "500000", statementDay: "18" });
    expect(r).toMatchObject({ initialBalance: "350000.00", creditLimit: null, statementDay: null, dueDay: null });
  });

  it("valida límite y días", () => {
    const r = accountSchema.safeParse({ ...base, creditLimit: "0", statementDay: "32", dueDay: "x" });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.path[0]).sort()).toEqual(["creditLimit", "dueDay", "statementDay"]);
  });
});

describe("tarjetas de crédito: cálculos", () => {
  it("deuda, disponible y uso", () => {
    expect(cardDebt("-250000.00").toFixed(2)).toBe("250000.00");
    expect(cardDebt("1500.00").toFixed(2)).toBe("0.00");
    expect(cardAvailable("-250000.00", "1000000.00")!.toFixed(2)).toBe("750000.00");
    expect(cardAvailable("-1200000.00", "1000000.00")!.toFixed(2)).toBe("0.00");
    expect(cardAvailable("-1", null)).toBeNull();
    expect(cardUsage("-250000.00", "1000000.00")).toBe(25);
    expect(cardUsage("-250000.00", null)).toBeNull();
  });

  it("próxima fecha mensual", () => {
    expect(nextMonthlyDate(18, "2026-12-10")).toBe("2026-12-18");
    expect(nextMonthlyDate(10, "2026-12-10")).toBe("2026-12-10");
    expect(nextMonthlyDate(3, "2026-12-10")).toBe("2027-01-03");
    expect(nextMonthlyDate(31, "2027-02-10")).toBe("2027-02-28");
    expect(nextMonthlyDate(30, "2027-01-31")).toBe("2027-02-28");
    expect(daysBetween("2026-12-30", "2027-01-03")).toBe(4);
  });
});
