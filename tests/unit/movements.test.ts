import { describe, expect, it } from "vitest";
import { monthRange, shiftMonth, utcOffset, dateInZone } from "@/lib/dates";
import { categorySchema } from "@/modules/categories/schemas";
import { buildCategoryTree, categoryLabel, type CategoryRow } from "@/modules/categories/types";
import { directionOf, movementSchema } from "@/modules/movements/schemas";
import { groupByDay, summarizeByCurrency } from "@/modules/movements/summary";

const ACC = "3f0e9a52-8c1b-4d7e-9a35-0d6f1b2c4e5a";
const CAT = "5b9805ac-74c3-488e-978b-cd623b1a3125";

describe("formulario de movimientos", () => {
  const base = { kind: "gasto", amount: "25.000,50", accountId: ACC, categoryId: CAT, date: "2026-12-06" };

  it("normaliza un gasto", () => {
    const r = movementSchema.parse({ ...base, description: "  Súper ", paymentMethodId: "" });
    expect(r).toMatchObject({ amount: "25000.50", description: "Súper", paymentMethodId: null, reference: null });
    expect(directionOf(r)).toBe(-1);
  });

  it("exige monto positivo, cuenta y categoría", () => {
    const r = movementSchema.safeParse({ kind: "ingreso", amount: "0", date: "2026-12-06" });
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [String(i.path[0]), i.message]));
    expect(msgs).toMatchObject({
      amount: "Ingresa un monto mayor que cero",
      accountId: "Elige la cuenta",
      categoryId: "Elige la categoría",
    });
  });

  it("un ajuste no lleva categoría pero exige motivo y dirección", () => {
    const r = movementSchema.safeParse({ ...base, kind: "ajuste", categoryId: "" });
    const paths = r.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["description", "direction"]));
    expect(paths).not.toContain("categoryId");
    const ok = movementSchema.parse({ ...base, kind: "ajuste", categoryId: "", description: "Cuadre", direction: "-1" });
    expect(directionOf(ok)).toBe(-1);
    expect(directionOf({ kind: "ingreso" })).toBe(1);
  });
});

describe("resumen del mes", () => {
  const row = (tipo: string, monto: string, moneda = "CRC", estado = "activo") => ({ tipo, monto, moneda, estado }) as never;

  it("suma ingresos y gastos por moneda, sin anulados, ajustes ni transferencias", () => {
    const s = summarizeByCurrency([
      row("ingreso", "500000"),
      row("gasto", "25000.50"),
      row("gasto", "999", "CRC", "anulado"),
      row("ajuste", "1000"),
      row("transferencia_salida", "50000"),
      row("gasto", "10.25", "USD"),
    ]);
    expect(s.map((x) => [x.currency, x.income.toFixed(2), x.expense.toFixed(2), x.balance.toFixed(2)])).toEqual([
      ["CRC", "500000.00", "25000.50", "474999.50"],
      ["USD", "0.00", "10.25", "-10.25"],
    ]);
  });

  it("agrupa por día respetando el orden", () => {
    const g = groupByDay(["2026-12-06", "2026-12-06", "2026-12-01"], (x) => x);
    expect(g.map((x) => [x.day, x.items.length])).toEqual([
      ["2026-12-06", 2],
      ["2026-12-01", 1],
    ]);
  });
});

describe("fechas", () => {
  it("rango del mes en hora de Costa Rica", () => {
    expect(utcOffset("America/Costa_Rica")).toBe("-06:00");
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("un movimiento de las 11 p. m. en Costa Rica cuenta en ese día", () => {
    expect(dateInZone("2026-12-01T05:00:00Z")).toBe("2026-11-30");
  });
});

describe("categorías", () => {
  const cat = (id: string, nombre: string, padre_id: string | null = null): CategoryRow => ({
    id,
    nombre,
    padre_id,
    tipo: "gasto",
    color: null,
    descripcion: null,
    activa: true,
    predeterminada: false,
    clave_sistema: null,
  });

  it("arma el árbol y la etiqueta con su categoría principal", () => {
    const rows = [cat("b", "Vivienda"), cat("s", "Supermercado", "a"), cat("a", "Alimentación"), cat("x", "Huérfana", "zz")];
    const tree = buildCategoryTree(rows);
    expect(tree.map((c) => [c.nombre, c.children.map((s) => s.nombre)])).toEqual([
      ["Alimentación", ["Supermercado"]],
      ["Huérfana", []],
      ["Vivienda", []],
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(categoryLabel(byId.get("s"), byId)).toBe("Alimentación › Supermercado");
  });

  it("valida el formulario", () => {
    expect(categorySchema.parse({ name: " Mascotas ", kind: "gasto", parentId: "", color: "#ff0000" })).toEqual({
      name: "Mascotas",
      kind: "gasto",
      parentId: null,
      color: "#FF0000",
    });
    expect(categorySchema.safeParse({ name: "", kind: "otro" }).success).toBe(false);
  });
});
