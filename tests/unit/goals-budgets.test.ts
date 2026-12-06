import { describe, expect, it } from "vitest";
import { budgetLines, budgetTotals, byUrgency } from "@/modules/budgets/compute";
import { budgetSchema } from "@/modules/budgets/schemas";
import { goalProgress, monthlyPlan, monthsUntil, overcommitted } from "@/modules/goals/progress";
import { contributionSchema, goalSchema } from "@/modules/goals/schemas";

describe("metas de ahorro", () => {
  it("avance con tope visual de 100 %", () => {
    const p = goalProgress("150000", "500000");
    expect(p.pct.toString()).toBe("30");
    expect(p.barPct).toBe(30);
    expect(p.remaining.toFixed(2)).toBe("350000.00");
    expect(p.reached).toBe(false);

    const over = goalProgress("600000", "500000");
    expect(over.pct.toString()).toBe("120");
    expect(over.barPct).toBe(100);
    expect(over.remaining.toFixed(2)).toBe("0.00");
    expect(over.reached).toBe(true);
  });

  it("cuánto apartar por mes para llegar a la fecha", () => {
    expect(monthsUntil("2027-05-31", "2026-12-06")).toBe(6);
    const plan = monthlyPlan(goalProgress("150000", "500000"), "2027-05-31", "2026-12-06");
    expect(plan && "perMonth" in plan && plan.perMonth.toFixed(2)).toBe("58333.33");
    expect(monthlyPlan(goalProgress("0", "100"), "2026-11-30", "2026-12-06")).toEqual({ overdue: true });
    expect(monthlyPlan(goalProgress("0", "100"), null, "2026-12-06")).toBeNull();
    expect(monthlyPlan(goalProgress("100", "100"), "2027-01-01", "2026-12-06")).toBeNull();
  });

  it("advierte si lo apartado supera el saldo de la cuenta", () => {
    expect(overcommitted("120000", "100000")?.toFixed(2)).toBe("20000.00");
    expect(overcommitted("100000", "100000")).toBeNull();
  });

  it("valida el formulario de meta", () => {
    expect(goalSchema.parse({ name: " Viaje ", target: "1.500.000", currency: "CRC", priority: "alta" })).toMatchObject({
      name: "Viaje",
      target: "1500000.00",
      accountId: null,
      targetDate: null,
    });
    const r = goalSchema.safeParse({ name: "", target: "", priority: "media" });
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [String(i.path[0]), i.message]));
    expect(msgs).toMatchObject({ name: "Escribe el nombre", target: "Ingresa el monto objetivo", currency: "Elige la moneda" });
    // Con cuenta, la moneda viene de la cuenta
    expect(goalSchema.safeParse({ name: "X", target: "1", accountId: "3f0e9a52-8c1b-4d7e-9a35-0d6f1b2c4e5a", priority: "baja" }).success).toBe(true);
  });

  it("valida aportes y retiros", () => {
    expect(contributionSchema.parse({ kind: "aporte", amount: "25.000", date: "2026-12-06" })).toMatchObject({ amount: "25000.00", note: null });
    expect(contributionSchema.safeParse({ kind: "retiro", amount: "0", date: "2026-12-06" }).success).toBe(false);
  });
});

describe("presupuestos", () => {
  const rootOf = (id: string | null) => (id === "super" ? "alimentacion" : id);
  const rates = [{ from: "USD", to: "CRC", rate: "500", effectiveDate: "2026-01-01" }];
  const budgets = [
    { id: "b1", categoryId: "alimentacion", amount: "100000", currency: "CRC" },
    { id: "b2", categoryId: "transporte", amount: "50000", currency: "CRC" },
    { id: "b3", categoryId: "ocio", amount: "20000", currency: "CRC" },
  ];
  const expenses = [
    { categoria_id: "alimentacion", monto: "60000", moneda: "CRC", day: "2026-12-02" },
    { categoria_id: "super", monto: "25000", moneda: "CRC", day: "2026-12-03" },
    { categoria_id: "transporte", monto: "100", moneda: "USD", day: "2026-12-04" },
    { categoria_id: "salud", monto: "15000", moneda: "CRC", day: "2026-12-05" },
  ];
  const { lines, unbudgeted } = budgetLines(budgets, expenses, rootOf, rates, "CRC");
  const by = Object.fromEntries(lines.map((l) => [l.categoryId, l]));

  it("incluye subcategorías y convierte otras monedas", () => {
    expect(by.alimentacion.spent.toFixed(2)).toBe("85000.00");
    expect(by.alimentacion.level).toBe("warning");
    // 100 USD × 500
    expect(by.transporte.spent.toFixed(2)).toBe("50000.00");
    expect(by.transporte.level).toBe("exceeded");
    expect(by.ocio.level).toBe("ok");
    expect(by.ocio.available.toFixed(2)).toBe("20000.00");
  });

  it("lista lo gastado sin presupuesto", () => {
    expect(unbudgeted.map((u) => [u.categoryId, u.total.toFixed(2)])).toEqual([["salud", "15000.00"]]);
  });

  it("totales y orden por urgencia", () => {
    const t = budgetTotals(lines, "CRC");
    expect([t.budgeted, t.spent, t.available].map((x) => x.toFixed(2))).toEqual(["170000.00", "135000.00", "35000.00"]);
    expect([...lines].sort(byUrgency).map((l) => l.categoryId)).toEqual(["transporte", "alimentacion", "ocio"]);
  });

  it("valida el formulario", () => {
    expect(budgetSchema.safeParse({ categoryId: "", amount: "" }).success).toBe(false);
    expect(budgetSchema.parse({ categoryId: "3f0e9a52-8c1b-4d7e-9a35-0d6f1b2c4e5a", amount: "150.000" }).amount).toBe("150000.00");
  });
});
