import "server-only";
import ExcelJS from "exceljs";
import type { AccountWithBalance } from "@/modules/accounts/types";
import type { CategoryRow } from "@/modules/categories/types";
import { categoryLabel } from "@/modules/categories/types";
import type { Report } from "./compute";
import type { Period } from "./period";
import type { ExportMovement } from "./queries";

export const KIND_LABEL: Record<string, string> = {
  ingreso: "Ingreso",
  gasto: "Gasto",
  transferencia_salida: "Transferencia enviada",
  transferencia_entrada: "Transferencia recibida",
  ajuste: "Ajuste",
};

type Ctx = {
  report: Report;
  period: Period;
  movements: ExportMovement[];
  accounts: AccountWithBalance[];
  catById: Map<string, CategoryRow>;
  paymentMethods: Map<string, string>;
  /** Día "YYYY-MM-DD" de un movimiento en la zona del usuario. */
  dayOf: (timestamp: string) => string;
  scope: string;
};

function movementRows(ctx: Ctx) {
  const accById = new Map(ctx.accounts.map((a) => [a.id, a]));
  return ctx.movements.map((m) => {
    const a = accById.get(m.cuenta_id);
    return {
      fecha: ctx.dayOf(m.fecha),
      tipo: KIND_LABEL[m.tipo] ?? m.tipo,
      cuenta: a ? `${a.bankName} · ${a.name}` : "",
      categoria: categoryLabel(m.categoria_id ? ctx.catById.get(m.categoria_id) : undefined, ctx.catById),
      descripcion: m.descripcion ?? "",
      monto: Number(m.monto) * m.direccion,
      moneda: m.moneda.trim(),
      metodo: m.metodo_pago_id ? (ctx.paymentMethods.get(m.metodo_pago_id) ?? "") : "",
      referencia: m.referencia ?? "",
      observaciones: m.observaciones ?? "",
    };
  });
}

const CSV_HEADER = ["Fecha", "Tipo", "Cuenta", "Categoría", "Descripción", "Monto", "Moneda", "Método de pago", "Referencia", "Observaciones"];

const csvCell = (v: string | number) => {
  const s = String(v);
  // Evita que una hoja de cálculo interprete el texto como fórmula
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV de los movimientos del período (UTF-8 con BOM para que Excel lea las tildes). */
export function buildCsv(ctx: Ctx): string {
  const lines = [CSV_HEADER.join(",")];
  for (const r of movementRows(ctx)) {
    lines.push(
      [r.fecha, r.tipo, r.cuenta, r.categoria, r.descripcion, r.monto.toFixed(2), r.moneda, r.metodo, r.referencia, r.observaciones]
        .map(csvCell)
        .join(","),
    );
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

const MONEY = "#,##0.00";

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number; money?: boolean; pct?: boolean }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: MONEY } : c.pct ? { numFmt: "0.0" } : {} }));
  ws.getRow(1).font = { bold: true };
  return ws;
}

/** Libro de Excel con el reporte completo y los movimientos del período. */
export async function buildXlsx(ctx: Ctx): Promise<Buffer> {
  const { report, period } = ctx;
  const cur = report.currency;
  const wb = new ExcelJS.Workbook();
  wb.creator = "App Ahorro";
  const num = (v: { toNumber(): number }) => v.toNumber();
  const catName = (id: string | null) => (id ? (ctx.catById.get(id)?.nombre ?? "Categoría") : "Sin categoría");
  const accById = new Map(ctx.accounts.map((a) => [a.id, a]));
  const accName = (id: string) => {
    const a = accById.get(id);
    return a ? `${a.bankName} · ${a.name}` : "Cuenta";
  };

  const resumen = sheet(wb, "Resumen", [
    { header: "Concepto", key: "k", width: 34 },
    { header: "Valor", key: "v", width: 20 },
  ]);
  resumen.addRows([
    { k: "Período", v: `${period.from} a ${period.to}` },
    { k: "Alcance", v: ctx.scope },
    { k: "Moneda", v: cur },
    { k: "Ingresos", v: num(report.income) },
    { k: "Gastos", v: num(report.expense) },
    { k: "Ahorro neto", v: num(report.net) },
    { k: "Tasa de ahorro (%)", v: report.savingsRate ?? "" },
    { k: `Patrimonio al ${period.to}`, v: num(report.netWorth) },
    { k: "Saldo sin rebajar tarjetas", v: num(report.cash.total) },
    { k: "Deuda de tarjetas", v: num(report.cardDebt.total) },
  ]);
  for (const r of [5, 6, 7, 9, 10, 11]) resumen.getCell(`B${r}`).numFmt = MONEY;
  if (report.missingRates.length) resumen.addRow({ k: "Sin tipo de cambio (no se suman)", v: report.missingRates.join(", ") });

  const mensual = sheet(wb, "Por mes", [
    { header: "Mes", key: "m", width: 12 },
    { header: `Ingresos (${cur})`, key: "i", width: 18, money: true },
    { header: `Gastos (${cur})`, key: "g", width: 18, money: true },
    { header: `Neto (${cur})`, key: "n", width: 18, money: true },
    { header: `Acumulado (${cur})`, key: "a", width: 18, money: true },
  ]);
  mensual.addRows(report.monthly.map((m) => ({ m: m.month, i: num(m.income), g: num(m.expense), n: num(m.net), a: num(m.cumulative) })));

  for (const [name, lines] of [
    ["Gastos por categoría", report.expenseByCategory],
    ["Ingresos por categoría", report.incomeByCategory],
  ] as const) {
    const ws = sheet(wb, name, [
      { header: "Categoría", key: "c", width: 30 },
      { header: "Subcategoría", key: "s", width: 30 },
      { header: `Total (${cur})`, key: "t", width: 18, money: true },
      { header: "% del total", key: "p", width: 12, pct: true },
      { header: "Movimientos", key: "n", width: 12 },
    ]);
    for (const l of lines) {
      ws.addRow({ c: catName(l.categoryId), s: "", t: num(l.total), p: l.share, n: l.count }).font = { bold: true };
      if (l.children.length > 1 || (l.children[0] && l.children[0].categoryId !== l.categoryId))
        for (const ch of l.children)
          ws.addRow({ c: "", s: ch.categoryId === l.categoryId ? `${catName(ch.categoryId)} (general)` : catName(ch.categoryId), t: num(ch.total) });
    }
  }

  const cuentas = sheet(wb, "Por cuenta", [
    { header: "Cuenta", key: "c", width: 34 },
    { header: "Moneda", key: "m", width: 9 },
    { header: "Saldo inicial", key: "o", width: 16, money: true },
    { header: "Ingresos", key: "i", width: 16, money: true },
    { header: "Gastos", key: "g", width: 16, money: true },
    { header: "Transf. recibidas", key: "ti", width: 16, money: true },
    { header: "Transf. enviadas", key: "to", width: 16, money: true },
    { header: "Ajustes", key: "a", width: 14, money: true },
    { header: "Saldo final", key: "f", width: 16, money: true },
  ]);
  cuentas.addRows(
    report.byAccount.map((l) => ({
      c: accName(l.accountId),
      m: l.currency,
      o: num(l.opening),
      i: num(l.income),
      g: num(l.expense),
      ti: num(l.transfersIn),
      to: num(l.transfersOut),
      a: num(l.adjustments),
      f: num(l.closing),
    })),
  );

  const patrimonio = sheet(wb, "Patrimonio", [
    { header: "Cuenta", key: "c", width: 34 },
    { header: "Moneda", key: "m", width: 9 },
    { header: "Saldo", key: "s", width: 18, money: true },
    { header: `Equivalente (${cur})`, key: "e", width: 18, money: true },
  ]);
  patrimonio.addRows(
    report.netWorthByAccount.map((l) => ({ c: accName(l.accountId), m: l.currency, s: num(l.balance), e: l.converted ? num(l.converted) : "Sin tipo de cambio" })),
  );
  patrimonio.addRow({ c: "Total", e: num(report.netWorth) }).font = { bold: true };
  patrimonio.addRow({});
  patrimonio.addRow({ c: "Mes", s: `Patrimonio (${cur})` }).font = { bold: true };
  for (const h of report.netWorthHistory) patrimonio.addRow({ c: h.month, s: num(h.balance) });

  const saldos = sheet(wb, "Saldos y tarjetas", [
    { header: "Cuenta", key: "c", width: 34 },
    { header: "Moneda", key: "m", width: 9 },
    { header: "Monto", key: "s", width: 18, money: true },
    { header: `Equivalente (${cur})`, key: "e", width: 18, money: true },
  ]);
  saldos.addRow({ c: `Saldo sin rebajar tarjetas al ${period.to}` }).font = { bold: true };
  saldos.addRows(report.cash.lines.map((l) => ({ c: accName(l.accountId), m: l.currency, s: num(l.balance), e: l.converted ? num(l.converted) : "Sin tipo de cambio" })));
  saldos.addRow({ c: "Total", e: num(report.cash.total) }).font = { bold: true };
  saldos.addRow({});
  saldos.addRow({ c: `Deuda de tarjetas al ${period.to}` }).font = { bold: true };
  saldos.addRows(report.cardDebt.lines.map((l) => ({ c: accName(l.accountId), m: l.currency, s: num(l.debt), e: l.converted ? num(l.converted) : "Sin tipo de cambio" })));
  for (const c of report.cardDebt.byCurrency) saldos.addRow({ c: `Subtotal en ${c.currency}`, m: c.currency, s: num(c.debt) });
  saldos.addRow({ c: "Total", e: num(report.cardDebt.total) }).font = { bold: true };

  const movs = sheet(wb, "Movimientos", [
    { header: "Fecha", key: "fecha", width: 12 },
    { header: "Tipo", key: "tipo", width: 22 },
    { header: "Cuenta", key: "cuenta", width: 30 },
    { header: "Categoría", key: "categoria", width: 28 },
    { header: "Descripción", key: "descripcion", width: 34 },
    { header: "Monto", key: "monto", width: 16, money: true },
    { header: "Moneda", key: "moneda", width: 9 },
    { header: "Método de pago", key: "metodo", width: 18 },
    { header: "Referencia", key: "referencia", width: 18 },
    { header: "Observaciones", key: "observaciones", width: 34 },
  ]);
  movs.addRows(
    movementRows(ctx).map((r) => {
      const [y, m, day] = r.fecha.split("-").map(Number);
      return { ...r, fecha: new Date(Date.UTC(y, m - 1, day)) };
    }),
  );
  movs.getColumn("fecha").numFmt = "dd/mm/yyyy";

  return Buffer.from(await wb.xlsx.writeBuffer());
}
