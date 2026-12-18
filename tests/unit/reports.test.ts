import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import type { DashMovement } from "@/modules/dashboard/compute";
import { computeReport, type ReportAccount } from "@/modules/reports/compute";
import { monthsBetween, parsePeriod, presetRange } from "@/modules/reports/period";
import type { ExchangeRate } from "@/server/services/fx";

vi.mock("server-only", () => ({}));

describe("períodos", () => {
  const today = "2026-12-06";
  it("presets", () => {
    expect(presetRange("mes", today)).toEqual({ from: "2026-12-01", to: "2026-12-06" });
    expect(presetRange("mes-anterior", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("3-meses", today)).toEqual({ from: "2026-10-01", to: "2026-12-06" });
    expect(presetRange("anio", today)).toEqual({ from: "2026-01-01", to: "2026-12-06" });
    expect(presetRange("anio-anterior", today)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(presetRange("mes-anterior", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("rango personalizado: ordena, no pasa de hoy y máximo 5 años", () => {
    expect(parsePeriod({ periodo: "personalizado", desde: "2026-11-20", hasta: "2026-11-01" }, today)).toEqual({
      from: "2026-11-01",
      to: "2026-11-20",
      preset: "personalizado",
    });
    expect(parsePeriod({ periodo: "personalizado", desde: "2026-11-01", hasta: "2027-03-01" }, today).to).toBe(today);
    expect(parsePeriod({ periodo: "personalizado", desde: "2001-01-01", hasta: "2026-06-30" }, today).from).toBe("2021-06-30");
  });
  it("valores no válidos: este mes", () => {
    expect(parsePeriod({ periodo: "personalizado", desde: "2026-13-01", hasta: "x" }, today)).toEqual({ from: "2026-12-01", to: today, preset: "mes" });
    expect(parsePeriod({}, today).preset).toBe("mes");
  });
  it("meses del período", () => {
    expect(monthsBetween("2026-11-15", "2027-02-01")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});

const rates: ExchangeRate[] = [{ from: "USD", to: "CRC", rate: "500", effectiveDate: "2026-01-01" }] as unknown as ExchangeRate[];
const mv = (p: Partial<DashMovement>): DashMovement => ({
  tipo: "gasto",
  direccion: -1,
  cuenta_id: "crc",
  categoria_id: "comida",
  monto: "1000.00",
  moneda: "CRC",
  day: "2026-11-10",
  ...p,
});
const accounts: ReportAccount[] = [
  { id: "crc", name: "BN · Ahorros", currency: "CRC", balance: "100000.00", active: true, includeInTotal: true },
  { id: "usd", name: "BAC · Dólares", currency: "USD", balance: "200.00", active: true, includeInTotal: true },
  { id: "old", name: "Cerrada", currency: "CRC", balance: "0.00", active: false, includeInTotal: false },
];
const parent: Record<string, string> = { super: "comida" };
const rootOf = (id: string | null) => (id ? (parent[id] ?? id) : null);

describe("computeReport", () => {
  const movements: DashMovement[] = [
    mv({ tipo: "ingreso", direccion: 1, categoria_id: "salario", monto: "50000.00", day: "2026-11-01" }),
    mv({ monto: "10000.00", day: "2026-11-05" }),
    mv({ categoria_id: "super", monto: "5000.00", day: "2026-11-20" }),
    mv({ cuenta_id: "usd", moneda: "USD", categoria_id: "ocio", monto: "10.00", day: "2026-12-02" }),
    mv({ tipo: "transferencia_salida", categoria_id: null, monto: "20000.00", day: "2026-12-03" }),
    mv({ tipo: "transferencia_entrada", direccion: 1, cuenta_id: "usd", moneda: "USD", categoria_id: null, monto: "40.00", day: "2026-12-03" }),
    // Posterior al período: solo sirve para el saldo al cierre
    mv({ monto: "3000.00", day: "2026-12-20" }),
  ];
  const r = computeReport({ from: "2026-11-01", to: "2026-12-06", today: "2026-12-30", currency: "CRC", accounts, movements, rates, rootOf });

  it("totales: transferencias no cuentan y USD se convierte", () => {
    expect(r.income.toFixed(2)).toBe("50000.00");
    expect(r.expense.toFixed(2)).toBe("20000.00"); // 10000 + 5000 + 10 USD × 500
    expect(r.net.toFixed(2)).toBe("30000.00");
    expect(r.savingsRate).toBe(60);
  });
  it("flujo por mes con acumulado", () => {
    expect(r.monthly.map((m) => [m.month, m.net.toFixed(0), m.cumulative.toFixed(0)])).toEqual([
      ["2026-11", "35000", "35000"],
      ["2026-12", "-5000", "30000"],
    ]);
  });
  it("categorías agrupadas en la principal, con subcategorías y %", () => {
    const comida = r.expenseByCategory.find((c) => c.categoryId === "comida")!;
    expect(comida.total.toFixed(2)).toBe("15000.00");
    expect(comida.share).toBe(75);
    expect(comida.count).toBe(2);
    expect(comida.children.map((c) => [c.categoryId, c.total.toFixed(0)])).toEqual([
      ["comida", "10000"],
      ["super", "5000"],
    ]);
    expect(r.expenseByCategory.map((c) => c.categoryId)).toEqual(["comida", "ocio"]);
  });
  it("por cuenta: saldo inicial y final cuadran, en la moneda de la cuenta", () => {
    const crc = r.byAccount.find((l) => l.accountId === "crc")!;
    // Saldo hoy 100000; después del cierre hubo un gasto de 3000 → al cierre 103000
    expect(crc.closing.toFixed(2)).toBe("103000.00");
    // En el período: +50000 −10000 −5000 −20000 = +15000
    expect(crc.opening.toFixed(2)).toBe("88000.00");
    expect(crc.transfersOut.toFixed(2)).toBe("20000.00");
    const usd = r.byAccount.find((l) => l.accountId === "usd")!;
    expect([usd.opening.toFixed(2), usd.closing.toFixed(2), usd.transfersIn.toFixed(2)]).toEqual(["170.00", "200.00", "40.00"]);
    // La cuenta cerrada sin saldo ni movimientos no aparece
    expect(r.byAccount.some((l) => l.accountId === "old")).toBe(false);
  });
  it("patrimonio al cierre, convertido", () => {
    expect(r.netWorth.toFixed(2)).toBe("203000.00"); // 103000 + 200 × 500
    // Noviembre: CRC al 30/11 = 103000 + 20000 (transferencia de dic.) = 123000; USD = 200 − 40 + 10 = 170 → 85000
    expect(r.netWorthHistory.map((h) => [h.month, h.balance.toFixed(2)])).toEqual([
      ["2026-11", "208000.00"],
      ["2026-12", "203000.00"],
    ]);
  });
  it("falta de tipo de cambio: se avisa y no se suma", () => {
    const r2 = computeReport({ from: "2026-11-01", to: "2026-12-06", today: "2026-12-30", currency: "CRC", accounts, movements, rates: [], rootOf });
    expect(r2.missingRates).toEqual(["USD"]);
    expect(r2.expense.toFixed(2)).toBe("15000.00");
    expect(r2.netWorthByAccount.find((l) => l.accountId === "usd")!.converted).toBeNull();
  });
});

describe("saldo sin rebajar tarjetas y deuda de tarjetas", () => {
  const accs: ReportAccount[] = [
    ...accounts,
    { id: "azul", name: "BAC · Azul", currency: "CRC", balance: "-148095.00", active: true, includeInTotal: true, creditCard: true, creditLimit: "500000.00" },
    { id: "negra", name: "BAC · Negra", currency: "CRC", balance: "-282155.00", active: true, includeInTotal: true, creditCard: true, creditLimit: null },
    { id: "negra-usd", name: "BAC · Negra $", currency: "USD", balance: "-100.00", active: true, includeInTotal: false, creditCard: true },
    { id: "favor", name: "BCR · Al día", currency: "CRC", balance: "5000.00", active: true, includeInTotal: true, creditCard: true },
    { id: "vieja", name: "Vieja", currency: "CRC", balance: "0.00", active: false, includeInTotal: true, creditCard: true },
  ];
  const movements = [mv({ cuenta_id: "azul", monto: "2000.00", day: "2026-12-10" })];
  const r = computeReport({ from: "2026-12-01", to: "2026-12-06", today: "2026-12-18", currency: "CRC", accounts: accs, movements, rates, rootOf });

  it("el saldo no incluye las tarjetas", () => {
    expect(r.cash.lines.map((l) => l.accountId)).toEqual(["crc", "usd"]);
    expect(r.cash.total.toFixed(2)).toBe("200000.00"); // 100000 + 200 × 500
  });
  it("deuda por tarjeta (al cierre del período), por moneda y total", () => {
    expect(r.cardDebt.lines.map((l) => [l.accountId, l.debt.toFixed(2)])).toEqual([
      ["negra", "282155.00"],
      ["azul", "146095.00"], // la compra del 10/12 es posterior al cierre
      ["negra-usd", "100.00"],
      ["favor", "0.00"],
    ]);
    expect(r.cardDebt.lines.find((l) => l.accountId === "azul")!.available!.toFixed(2)).toBe("353905.00");
    expect(r.cardDebt.lines.find((l) => l.accountId === "negra")!.available).toBeNull();
    expect(r.cardDebt.byCurrency.map((c) => [c.currency, c.debt.toFixed(2)])).toEqual([
      ["CRC", "428250.00"],
      ["USD", "100.00"],
    ]);
    expect(r.cardDebt.total.toFixed(2)).toBe("478250.00");
  });
});

describe("exportación", () => {
  const ctxBase = async () => {
    const { computeReport: cr } = await import("@/modules/reports/compute");
    const report = cr({ from: "2026-11-01", to: "2026-11-30", today: "2026-11-30", currency: "CRC", accounts, movements: [], rates, rootOf });
    return {
      report,
      period: { from: "2026-11-01", to: "2026-11-30", preset: "mes-anterior" as const },
      movements: [
        {
          id: "1",
          tipo: "gasto",
          direccion: -1 as const,
          cuenta_id: "crc",
          categoria_id: "super",
          monto: "1500.50",
          moneda: "CRC",
          fecha: "2026-11-10T18:00:00Z",
          descripcion: 'Compra "grande", con coma',
          referencia: "=HYPERLINK(1)",
          metodo_pago_id: "m1",
          observaciones: null,
        },
      ],
      accounts: [{ id: "crc", bankName: "BN", name: "Ahorros" }] as never,
      catById: new Map([
        ["comida", { id: "comida", padre_id: null, nombre: "Comida" }],
        ["super", { id: "super", padre_id: "comida", nombre: "Súper" }],
      ]) as never,
      paymentMethods: new Map([["m1", "Tarjeta"]]),
      dayOf: (ts: string) => ts.slice(0, 10),
      scope: "Todas las cuentas",
    };
  };

  it("CSV: BOM, comillas, signo y sin fórmulas", async () => {
    const { buildCsv } = await import("@/modules/reports/export");
    const csv = buildCsv(await ctxBase());
    expect(csv.startsWith("﻿Fecha,Tipo,Cuenta,Categoría,Descripción,Monto,Moneda")).toBe(true);
    expect(csv).toContain('2026-11-10,Gasto,BN · Ahorros,Comida › Súper,"Compra ""grande"", con coma",-1500.50,CRC,Tarjeta,\'=HYPERLINK(1),');
  });

  it("Excel: hojas del reporte y movimientos con montos numéricos", async () => {
    const { buildXlsx } = await import("@/modules/reports/export");
    const buf = await buildXlsx(await ctxBase());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen",
      "Por mes",
      "Gastos por categoría",
      "Ingresos por categoría",
      "Por cuenta",
      "Patrimonio",
      "Saldos y tarjetas",
      "Movimientos",
    ]);
    const movs = wb.getWorksheet("Movimientos")!;
    expect(movs.getCell("F2").value).toBe(-1500.5);
    expect(movs.getCell("D2").value).toBe("Comida › Súper");
  });
});
