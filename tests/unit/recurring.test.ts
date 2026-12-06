import { describe, expect, it } from "vitest";
import { addDays, firstOnOrAfter, isFinished, monthlyEquivalent, planSync, upcoming } from "@/modules/recurring/schedule";
import { ruleSchema } from "@/modules/recurring/schemas";
import type { RecurringRule } from "@/modules/recurring/types";

const rule = (p: Partial<RecurringRule> = {}): RecurringRule => ({
  id: "r1",
  kind: "gasto",
  accountId: "a",
  categoryId: "c",
  amount: "1000.00",
  description: "Alquiler",
  paymentMethodId: null,
  frequency: "mensual",
  startDate: "2026-01-31",
  endDate: null,
  nextDate: "2026-12-31",
  mode: "confirmar",
  active: true,
  ...p,
});

describe("addDays", () => {
  it("cruza meses y años", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("firstOnOrAfter", () => {
  it("mensual: respeta el día ancla aunque el mes sea más corto", () => {
    expect(firstOnOrAfter("2026-01-31", "mensual", "2026-02-10")).toBe("2026-02-28");
    expect(firstOnOrAfter("2026-01-31", "mensual", "2026-03-01")).toBe("2026-03-31");
  });
  it("no devuelve fechas pasadas, pero sí la de hoy", () => {
    expect(firstOnOrAfter("2026-01-15", "mensual", "2026-12-15")).toBe("2026-12-15");
    expect(firstOnOrAfter("2026-01-15", "mensual", "2026-12-16")).toBe("2027-01-15");
  });
  it("si el inicio es futuro, empieza en el inicio", () => {
    expect(firstOnOrAfter("2027-03-05", "semanal", "2026-12-06")).toBe("2027-03-05");
  });
  it("quincenal: el 15 o el último día", () => {
    expect(firstOnOrAfter("2026-01-03", "quincenal", "2026-12-06")).toBe("2026-12-15");
    expect(firstOnOrAfter("2026-01-03", "quincenal", "2026-12-16")).toBe("2026-12-31");
  });
  it("semanal: mismo día de la semana", () => {
    expect(firstOnOrAfter("2026-11-02", "semanal", "2026-12-06")).toBe("2026-12-07");
  });
});

describe("planSync", () => {
  it("devuelve todas las fechas vencidas y la siguiente", () => {
    const r = rule({ frequency: "quincenal", startDate: "2026-11-15", nextDate: "2026-11-15" });
    expect(planSync(r, "2026-12-06")).toEqual({ dates: ["2026-11-15", "2026-11-30"], next: "2026-12-15" });
  });
  it("sin fechas vencidas deja la próxima igual", () => {
    expect(planSync(rule(), "2026-12-06")).toEqual({ dates: [], next: "2026-12-31" });
  });
  it("no pasa de la fecha de fin", () => {
    const r = rule({ frequency: "semanal", startDate: "2026-11-01", nextDate: "2026-11-01", endDate: "2026-11-10" });
    const plan = planSync(r, "2026-12-06");
    expect(plan.dates).toEqual(["2026-11-01", "2026-11-08"]);
    expect(isFinished({ endDate: r.endDate, nextDate: plan.next })).toBe(true);
  });
});

describe("upcoming", () => {
  it("lista lo de los próximos días en orden y omite pausados y finalizados", () => {
    const rules = [
      rule({ id: "a", description: "Netflix", frequency: "mensual", startDate: "2026-01-10", nextDate: "2026-12-10" }),
      rule({ id: "b", description: "Salario", kind: "ingreso", frequency: "quincenal", startDate: "2026-01-15", nextDate: "2026-12-15" }),
      rule({ id: "c", description: "Gimnasio", frequency: "semanal", startDate: "2026-11-02", nextDate: "2026-12-07" }),
      rule({ id: "d", description: "Pausado", nextDate: "2026-12-08", active: false }),
      rule({ id: "e", description: "Terminado", nextDate: "2026-12-08", endDate: "2026-12-01" }),
    ];
    expect(upcoming(rules, "2026-12-06", 7).map((u) => `${u.date} ${u.rule.description}`)).toEqual([
      "2026-12-07 Gimnasio",
      "2026-12-10 Netflix",
    ]);
    expect(upcoming(rules, "2026-12-06", 14).map((u) => u.date)).toEqual(["2026-12-07", "2026-12-10", "2026-12-14", "2026-12-15"]);
  });
});

describe("monthlyEquivalent", () => {
  it("convierte cada frecuencia a su equivalente mensual", () => {
    expect(monthlyEquivalent(1200, "anual").toFixed(2)).toBe("100.00");
    expect(monthlyEquivalent(500, "quincenal").toFixed(2)).toBe("1000.00");
    expect(monthlyEquivalent(1200, "semanal").toFixed(2)).toBe("5200.00");
    expect(monthlyEquivalent(750, "mensual").toFixed(2)).toBe("750.00");
  });
});

describe("ruleSchema", () => {
  const ok = {
    kind: "gasto",
    description: "Luz",
    amount: "25.000",
    accountId: "11111111-1111-4111-8111-111111111111",
    categoryId: "22222222-2222-4222-8222-222222222222",
    frequency: "mensual",
    startDate: "2026-12-10",
    mode: "confirmar",
  };
  it("acepta una regla válida y normaliza el monto", () => {
    const r = ruleSchema.safeParse(ok);
    expect(r.success && r.data.amount).toBe("25000.00");
  });
  it("muestra todos los errores juntos", () => {
    const r = ruleSchema.safeParse({ ...ok, description: " ", amount: "", endDate: "2026-12-01" });
    const paths = r.success ? [] : r.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`);
    expect(paths).toEqual(
      expect.arrayContaining([
        "description: Escribe una descripción",
        "amount: Ingresa el monto",
        "endDate: La fecha de fin no puede ser antes del inicio",
      ]),
    );
    expect(paths.filter((p) => p.startsWith("amount"))).toHaveLength(1);
  });
});
