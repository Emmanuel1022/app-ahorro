import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };

async function login(page: Page, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Correo electrónico").fill(USER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(USER.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const url = new URL(process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres");
  url.pathname = "/app_ahorro_e2e";
  const c = new Client({ connectionString: url.toString() });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}


const LAST_MONTH = "date_trunc('month', now() at time zone 'America/Costa_Rica') - interval '1 month'";
const THIS_MONTH = "date_trunc('month', now() at time zone 'America/Costa_Rica')";

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query("insert into bancos (usuario_id, nombre) select id, 'Banco Reportes' from auth.users on conflict do nothing");
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'Cuenta Reportes', 'CRC', 100000, '2025-01-01' from bancos where nombre = 'Banco Reportes' on conflict do nothing`,
    );
    const { rows } = await c.query("select count(*)::int as n from movimientos m join cuentas a on a.id = m.cuenta_id where a.nombre = 'Cuenta Reportes'");
    if (rows[0].n > 0) return;
    for (const [tipo, categoria, monto, base, day, desc] of [
      ["ingreso", "Salario", 300000, LAST_MONTH, 1, "Salario reporte"],
      ["gasto", "Alimentación", 50000, LAST_MONTH, 9, "Súper reporte"],
      ["gasto", "Transporte", 25000, LAST_MONTH, 14, "Bus reporte"],
      ["gasto", "Alimentación", 20000, THIS_MONTH, 0, "Súper de este mes"],
    ] as const) {
      await c.query(
        `insert into movimientos (usuario_id, tipo, direccion, cuenta_id, categoria_id, monto, moneda, fecha, descripcion)
         select a.usuario_id, $1::tipo_movimiento, $2, a.id, k.id, $4, 'CRC',
                (${base} + make_interval(days => $5::int) + interval '12 hours') at time zone 'America/Costa_Rica', $6
         from cuentas a, categorias k where a.nombre = 'Cuenta Reportes' and k.nombre = $3 and k.padre_id is null`,
        [tipo, tipo === "ingreso" ? 1 : -1, categoria, monto, day, desc],
      );
    }
  });
});

async function openLastMonth(page: Page) {
  await login(page, "/reportes");
  const filters = page.getByRole("search", { name: "Filtrar reporte" });
  await filters.getByLabel("Período").selectOption({ label: "Mes anterior" });
  await filters.getByLabel("Cuenta").selectOption({ label: "Banco Reportes · Cuenta Reportes · CRC" });
  await filters.getByRole("button", { name: "Ver reporte" }).press("Enter");
  await page.waitForURL(/periodo=mes-anterior/);
}

test("reporte del mes anterior de una cuenta", async ({ page }) => {
  await openLastMonth(page);
  const group = (name: string) => page.getByRole("group", { name, exact: true });
  await expect(group("Ingresos")).toContainText(/₡\s?300\s?000,00/);
  await expect(group("Gastos")).toContainText(/₡\s?75\s?000,00/);
  await expect(group("Ahorro neto")).toContainText(/₡\s?225\s?000,00/);
  await expect(group("Tasa de ahorro")).toContainText("75 %");
  await expect(group("Patrimonio")).toContainText(/₡\s?325\s?000,00/);

  const expenses = page.getByRole("region", { name: "Gastos por categoría" });
  await expect(expenses.getByRole("row", { name: /Alimentación/ })).toContainText("66,7 %");
  await expect(expenses.getByRole("row", { name: /Transporte/ })).toContainText("33,3 %");
  await expect(page.getByRole("region", { name: "Ingresos por categoría" }).getByRole("row", { name: /Salario/ })).toContainText("100 %");

  const account = page.getByRole("region", { name: "Por cuenta", exact: true }).getByRole("row", { name: /Cuenta Reportes/ });
  await expect(account).toContainText(/₡\s?100\s?000,00/); // saldo inicial
  await expect(account).toContainText(/₡\s?325\s?000,00/); // saldo final
  await expect(page.getByRole("region", { name: "Flujo de efectivo" }).getByRole("row")).toHaveCount(2); // encabezado + 1 mes
});

test("período personalizado", async ({ page }) => {
  await login(page, "/reportes");
  const filters = page.getByRole("search", { name: "Filtrar reporte" });
  await filters.getByLabel("Período").selectOption({ label: "Personalizado" });
  const { rows } = await db((c) =>
    c.query(`select to_char(${LAST_MONTH}, 'YYYY-MM-DD') as desde, to_char(now() at time zone 'America/Costa_Rica', 'YYYY-MM-DD') as hasta`),
  );
  await filters.getByLabel("Desde").fill(rows[0].desde);
  await filters.getByLabel("Hasta").fill(rows[0].hasta);
  await filters.getByLabel("Cuenta").selectOption({ label: "Banco Reportes · Cuenta Reportes · CRC" });
  await filters.getByRole("button", { name: "Ver reporte" }).press("Enter");
  await page.waitForURL(/periodo=personalizado/);
  await expect(page.getByRole("group", { name: "Gastos", exact: true })).toContainText(/₡\s?95\s?000,00/);
  await expect(page.getByRole("region", { name: "Flujo de efectivo" }).getByRole("row")).toHaveCount(3);
});

test("saldo sin rebajar tarjetas y deuda de tarjetas", async ({ page }) => {
  await db((c) =>
    c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, tipo, moneda, saldo_inicial, fecha_saldo_inicial, limite_credito)
       select usuario_id, id, 'Tarjeta Reportes', 'tarjeta_credito', 'CRC', -40000, '2025-01-01', 100000 from bancos where nombre = 'Banco Reportes'`,
    ),
  );
  try {
    await login(page, "/reportes");
    const cash = page.getByRole("region", { name: "Saldo sin rebajar tarjetas" });
    await expect(cash.getByRole("row", { name: /Cuenta Reportes/ })).toBeVisible();
    await expect(cash.getByRole("row", { name: /Tarjeta Reportes/ })).toHaveCount(0);
    const card = page.getByRole("region", { name: "Deuda de tarjetas de crédito" }).getByRole("row", { name: /Tarjeta Reportes/ });
    await expect(card).toContainText(/₡\s?40\s?000,00/); // debes
    await expect(card).toContainText(/₡\s?60\s?000,00/); // disponible
    await page.screenshot({ path: "test-results/reportes-tarjetas.png", fullPage: true });
  } finally {
    await db((c) => c.query("delete from cuentas where nombre = 'Tarjeta Reportes'"));
  }
});

test("exportar a Excel y CSV", async ({ page }) => {
  await openLastMonth(page);

  const [xlsx] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Excel" }).click()]);
  expect(xlsx.suggestedFilename()).toMatch(/^app-ahorro-\d{4}-\d{2}-01-a-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await xlsx.path())!);
  const summary = wb.getWorksheet("Resumen")!;
  expect(summary.getCell("B5").value).toBe(300000);
  expect(summary.getCell("B6").value).toBe(75000);
  const movs = wb.getWorksheet("Movimientos")!;
  expect(movs.rowCount).toBe(4); // encabezado + 3 del mes anterior

  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "CSV" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/-movimientos\.csv$/);
  const fs = await import("node:fs/promises");
  const text = await fs.readFile((await csv.path())!, "utf8");
  expect(text).toContain("Fecha,Tipo,Cuenta,Categoría,Descripción,Monto");
  expect(text).toContain("Gasto,Banco Reportes · Cuenta Reportes,Alimentación,Súper reporte,-50000.00,CRC");
  expect(text).not.toContain("Súper de este mes");

  // Sin sesión no se exporta
  const res = await page.context().request.fetch("/reportes/exportar?formato=xlsx", { headers: { cookie: "" }, maxRedirects: 0 });
  expect([302, 303, 307, 401]).toContain(res.status());
});

test("reportes en móvil sin desbordamiento @movil", async ({ page }) => {
  await login(page, "/reportes?periodo=anio");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
