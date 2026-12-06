import { describe, expect, it } from "vitest";
import { dbErrorMessage } from "@/lib/db-errors";
import { todayIso } from "@/lib/dates";
import { parseSignedAmount } from "@/lib/money";
import { accountSchema } from "@/modules/accounts/schemas";
import { consolidatedTotal, totalsByCurrency } from "@/modules/accounts/totals";
import { maskAccountNumber } from "@/modules/accounts/types";
import { bankSchema } from "@/modules/banks/schemas";

const acc = (currency: string, balance: string, active = true, includeInTotal = true) => ({
  currency,
  balance,
  active,
  includeInTotal,
});

describe("parseSignedAmount", () => {
  it.each([
    ["0", "0"],
    ["0.00", "0"],
    ["-1500,50", "-1500.5"],
    ["₡ 25 000", "25000"],
    ["-$100", "-100"],
    ["25.000", "25000"],
    ["1.234", "1234"],
  ])("%s → %s", (raw, expected) => {
    expect(parseSignedAmount(raw)?.toString()).toBe(expected);
  });
  it.each(["", "-", "abc", "--5", "1.2345"])("rechaza %j", (raw) => {
    expect(parseSignedAmount(raw)).toBeNull();
  });
});

describe("totales por moneda", () => {
  it("suma por moneda sin mezclar y ordena CRC, USD", () => {
    const t = totalsByCurrency([acc("USD", "10.10"), acc("CRC", "1000.50"), acc("CRC", "-0.50"), acc("USD", "0.20")]);
    expect(t.map((x) => [x.currency, x.total.toFixed(2)])).toEqual([
      ["CRC", "1000.00"],
      ["USD", "10.30"],
    ]);
  });

  it("consolida en la moneda principal solo con tipo de cambio y excluye inactivas o fuera del total", () => {
    const accounts = [acc("CRC", "100000"), acc("USD", "100"), acc("USD", "999", false), acc("USD", "999", true, false)];
    expect(consolidatedTotal(accounts, "CRC", [], "2026-12-06")).toBeNull();
    const c = consolidatedTotal(
      accounts,
      "CRC",
      [{ from: "USD", to: "CRC", rate: "505.25", effectiveDate: "2026-12-01" }],
      "2026-12-06",
    );
    expect(c?.total.toFixed(2)).toBe("150525.00");
    expect(c?.ratesUsed[0].effectiveDate).toBe("2026-12-01");
  });

  it("con una sola moneda no hay total consolidado aparte", () => {
    expect(consolidatedTotal([acc("CRC", "5")], "CRC", [], "2026-12-06")).toBeNull();
  });
});

describe("esquemas de formularios", () => {
  const base = {
    bankId: "3f0e9a52-8c1b-4d7e-9a35-0d6f1b2c4e5a",
    name: "  Ahorro colones ",
    type: "ahorro",
    currency: "CRC",
    initialBalance: "1.250.000,75",
    initialBalanceDate: "2026-12-06",
  };

  it("normaliza la cuenta para la base", () => {
    const r = accountSchema.parse({ ...base, includeInTotal: "on" });
    expect(r).toMatchObject({ name: "Ahorro colones", initialBalance: "1250000.75", includeInTotal: true, accountNumber: null });
    expect(accountSchema.parse(base).includeInTotal).toBe(false);
  });

  it("valida campos obligatorios de la cuenta", () => {
    const r = accountSchema.safeParse({ ...base, bankId: "", name: " ", initialBalance: "abc", currency: "" });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["bankId", "name", "initialBalance", "currency"]));
  });

  it("valida el banco", () => {
    expect(bankSchema.parse({ name: " BAC ", color: "#0f766e", description: "" })).toEqual({
      name: "BAC",
      color: "#0F766E",
      description: null,
    });
    expect(bankSchema.safeParse({ name: "", color: "rojo" }).success).toBe(false);
  });
});

describe("utilidades", () => {
  it("enmascara el número de cuenta", () => {
    expect(maskAccountNumber("CR12 0152 0200 1026 2840 66")).toBe("•••• 4066");
    expect(maskAccountNumber("123")).toBe("123");
    expect(maskAccountNumber(null)).toBeNull();
  });

  it("traduce errores de la base", () => {
    expect(dbErrorMessage({ code: "23505" }, { duplicate: "Duplicado" })).toBe("Duplicado");
    expect(dbErrorMessage({ code: "23514", message: "Desactiva primero las cuentas activas de este banco" })).toBe(
      "Desactiva primero las cuentas activas de este banco",
    );
    expect(dbErrorMessage({ code: "23514", message: 'new row violates check constraint "x"' })).toMatch(/no válido/);
  });

  it("calcula hoy en la zona de Costa Rica", () => {
    // 2026-12-07 03:00 UTC = 2026-12-06 21:00 en Costa Rica (UTC-6)
    expect(todayIso("America/Costa_Rica", new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-06");
  });
});

describe("select sin elegir", () => {
  it("un banco sin elegir muestra un mensaje claro", () => {
    const r = accountSchema.safeParse({ name: "X", type: "ahorro", currency: "CRC", initialBalance: "0", initialBalanceDate: "2026-12-06" });
    expect(r.error?.issues.find((i) => i.path[0] === "bankId")?.message).toBe("Elige un banco");
  });
});
