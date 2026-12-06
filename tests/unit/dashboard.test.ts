import { describe, expect, it } from "vitest";
import { computeDashboard, monthsBack, windowStart, type DashMovement } from "@/modules/dashboard/compute";

const rates = [
  { from: "USD", to: "CRC", rate: "500", effectiveDate: "2026-01-01" },
  { from: "USD", to: "CRC", rate: "510", effectiveDate: "2026-12-01" },
];
const accounts = [
  { id: "crc", currency: "CRC", balance: "300000", active: true, includeInTotal: true },
  { id: "usd", currency: "USD", balance: "1000", active: true, includeInTotal: true },
  { id: "fuera", currency: "CRC", balance: "999999", active: true, includeInTotal: false },
];
const mv = (p: Partial<DashMovement> & Pick<DashMovement, "tipo" | "monto" | "day">): DashMovement => ({
  direccion: p.tipo === "ingreso" || p.tipo === "transferencia_entrada" ? 1 : -1,
  cuenta_id: "crc",
  categoria_id: null,
  moneda: "CRC",
  ...p,
});
const movements: DashMovement[] = [
  mv({ tipo: "ingreso", monto: "500000", day: "2026-12-01", categoria_id: "salario" }),
  mv({ tipo: "gasto", monto: "25000", day: "2026-12-02", categoria_id: "super" }),
  mv({ tipo: "gasto", monto: "15000", day: "2026-12-03", categoria_id: "restaurantes" }),
  mv({ tipo: "gasto", monto: "10", day: "2026-12-04", cuenta_id: "usd", moneda: "USD", categoria_id: "super" }),
  mv({ tipo: "gasto", monto: "8000", day: "2026-11-20", categoria_id: "super" }),
  mv({ tipo: "ingreso", monto: "100", day: "2026-11-15", cuenta_id: "usd", moneda: "USD", categoria_id: "salario" }),
  // No son ingreso ni gasto
  mv({ tipo: "transferencia_salida", monto: "51000", day: "2026-12-05" }),
  mv({ tipo: "transferencia_entrada", monto: "100", day: "2026-12-05", cuenta_id: "usd", moneda: "USD" }),
  mv({ tipo: "ajuste", monto: "1000", day: "2026-12-05", direccion: 1 }),
  // Cuenta que no suma al total
  mv({ tipo: "gasto", monto: "777", day: "2026-12-05", cuenta_id: "fuera", categoria_id: "super" }),
];
// Alimentación agrupa Súper y Restaurantes
const rootOf = (id: string | null) => (id === "super" || id === "restaurantes" ? "alimentacion" : id);

const base = { month: "2026-12", today: "2026-12-06", currency: "CRC", accounts, movements, goals: [], rates, rootOf };

describe("dashboard", () => {
  const r = computeDashboard(base);

  it("saldo total en CRC con el tipo de cambio de hoy, sin cuentas excluidas", () => {
    // 300 000 + 1 000 × 510
    expect(r.totalBalance.toFixed(2)).toBe("810000.00");
    expect(r.missingRates).toEqual([]);
  });

  it("ingresos y gastos del mes con el tipo de cambio de cada fecha; sin transferencias ni ajustes", () => {
    expect(r.income.toFixed(2)).toBe("500000.00");
    // 25 000 + 15 000 + 10 × 510
    expect(r.expense.toFixed(2)).toBe("45100.00");
    expect(r.balance.toFixed(2)).toBe("454900.00");
  });

  it("gastos por categoría principal, de mayor a menor", () => {
    expect(r.expensesByCategory.map((c) => [c.categoryId, c.total.toFixed(2)])).toEqual([["alimentacion", "45100.00"]]);
  });

  it("últimos 6 meses de ingresos y gastos", () => {
    expect(r.monthly.map((m) => m.month)).toEqual(monthsBack("2026-12", 6));
    const nov = r.monthly.find((m) => m.month === "2026-11")!;
    // 100 USD a 500 (el TC vigente en noviembre)
    expect(nov.income.toFixed(2)).toBe("50000.00");
    expect(nov.expense.toFixed(2)).toBe("8000.00");
  });

  it("evolución del saldo: cierre de noviembre = saldo actual − movimientos de diciembre", () => {
    const nov = r.balanceHistory.find((m) => m.month === "2026-11")!;
    // CRC: 300 000 − (500 000 − 25 000 − 15 000 − 51 000 + 1 000) = −110 000
    // USD: 1 000 − (−10 + 100) = 910 → × 500 = 455 000
    expect(nov.balance.toFixed(2)).toBe("345000.00");
    const dec = r.balanceHistory[r.balanceHistory.length - 1];
    expect(dec).toMatchObject({ month: "2026-12" });
    expect(dec.balance.toFixed(2)).toBe("810000.00");
    expect(r.balanceHistory).toHaveLength(12);
  });

  it("no muestra meses futuros en la evolución", () => {
    const past = computeDashboard({ ...base, today: "2026-10-15" });
    expect(past.balanceHistory.at(-1)!.month).toBe("2026-10");
  });

  it("antes del primer tipo de cambio usa el más antiguo registrado", () => {
    const tarde = computeDashboard({ ...base, rates: [{ from: "USD", to: "CRC", rate: "510", effectiveDate: "2026-12-01" }] });
    expect(tarde.missingRates).toEqual([]);
    // Ingreso de 100 USD en noviembre, convertido a 510
    expect(tarde.monthly.find((m) => m.month === "2026-11")!.income.toFixed(2)).toBe("51000.00");
  });

  it("aparta las monedas sin tipo de cambio en vez de sumarlas", () => {
    const sinTc = computeDashboard({ ...base, rates: [] });
    expect(sinTc.totalBalance.toFixed(2)).toBe("300000.00");
    expect(sinTc.missingRates).toEqual(["USD"]);
  });

  it("filtrado por una cuenta en dólares, todo en dólares", () => {
    const usd = computeDashboard({ ...base, currency: "USD", accounts: [accounts[1]] });
    expect(usd.totalBalance.toFixed(2)).toBe("1000.00");
    expect(usd.expense.toFixed(2)).toBe("10.00");
    expect(usd.income.toFixed(2)).toBe("0.00");
  });

  it("total ahorrado en metas, convertido", () => {
    const g = computeDashboard({ ...base, goals: [{ amount: "50000", currency: "CRC", accountId: null }, { amount: "100", currency: "USD", accountId: null }] });
    expect(g.saved.toFixed(2)).toBe("101000.00");
  });

  it("ventana de 12 meses", () => {
    expect(windowStart("2026-12")).toBe("2026-01-01");
    expect(windowStart("2026-03")).toBe("2025-04-01");
  });
});
