import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };
const BANK = "Banco Tarjetas";
const SHOTS = process.env.SCREENSHOTS_DIR;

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

const item = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query(`insert into bancos (usuario_id, nombre) select id, '${BANK}' from auth.users on conflict do nothing`);
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'TJ Salario', 'CRC', 800000, '2025-01-01' from bancos where nombre = '${BANK}' on conflict do nothing`,
    );
  });
});

// Borra lo creado aquí para no alterar las cuentas de transferencias de otras pruebas
test.afterAll(async () => {
  await db(async (c) => {
    const ids = `select id from cuentas where banco_id in (select id from bancos where nombre = '${BANK}')`;
    await c.query("set session_replication_role = replica");
    await c.query(`delete from movimientos where cuenta_id in (${ids})`);
    await c.query(`delete from transferencias where cuenta_origen_id in (${ids}) or cuenta_destino_id in (${ids})`);
    await c.query(`delete from cuentas where id in (${ids})`);
    await c.query(`delete from bancos where nombre = '${BANK}'`);
  });
});

test("crear una tarjeta de crédito con su deuda, límite y fechas", async ({ page }) => {
  await login(page, "/cuentas/nueva");
  await page.getByLabel("Banco", { exact: true }).selectOption({ label: BANK });
  await page.getByLabel("Nombre de la cuenta").fill("Visa Oro");
  await page.getByLabel("Tipo").selectOption({ label: "Tarjeta de crédito" });
  await expect(page.getByRole("group", { name: "Datos de la tarjeta" })).toBeVisible();
  await page.getByLabel("Últimos dígitos (opcional)").fill("4066");
  await page.getByLabel("Moneda").selectOption("CRC");
  await page.getByLabel("Lo que debes hoy").fill("350.000");
  await page.getByLabel("Límite de crédito (opcional)").fill("1.000.000");
  await page.getByLabel("Día de corte (opcional)").fill("40");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Debe ser un día entre 1 y 31")).toBeVisible();
  await page.getByLabel("Día de corte (opcional)").fill("18");
  await page.getByLabel("Día de pago (opcional)").fill("3");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/nueva-tarjeta.png`, fullPage: true });
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL("**/cuentas");

  const row = item(page, "Visa Oro");
  await expect(row).toContainText("Tarjeta de crédito");
  await expect(row).toContainText("Debes ₡350 000,00");
  await expect(row).toContainText("Disponible ₡650 000,00 de ₡1 000 000,00 (35 % usado)");
  await expect(row).toContainText("-₡350 000,00");
  await expect(page.getByRole("progressbar", { name: "Límite usado de Visa Oro" })).toHaveAttribute("aria-valuenow", "35");

  // Al editar se ve la deuda en positivo, no el saldo negativo
  await row.getByRole("link", { name: "Editar Visa Oro" }).click();
  await expect(page.getByLabel("Lo que debes hoy")).toHaveValue("350000.00");
  await expect(page.getByLabel("Día de corte (opcional)")).toHaveValue("18");
});

test("una compra con la tarjeta se registra como gasto y sube la deuda", async ({ page }) => {
  await login(page, "/movimientos/nuevo");
  await page.getByLabel(/^Monto/).fill("50000");
  await page.getByLabel("Cuenta", { exact: true }).selectOption({ label: `${BANK} · Visa Oro · CRC` });
  await page.getByLabel("Categoría", { exact: true }).selectOption({ index: 1 }); // cualquier categoría de gasto
  await page.getByLabel(/^Descripción/).fill("Supermercado");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page).toHaveURL(/\/movimientos(\?|$)/);

  await page.goto("/cuentas");
  await expect(item(page, "Visa Oro")).toContainText("Debes ₡400 000,00");
});

test("pagar la tarjeta desde otra cuenta baja la deuda", async ({ page }) => {
  await login(page, "/cuentas");
  await item(page, "Visa Oro").getByRole("link", { name: "Pagar Visa Oro" }).click();
  await page.waitForURL("**/transferencias/nueva**");
  await expect(page.getByLabel("Hacia la cuenta")).toHaveValue(/.+/);
  await expect(page.getByRole("note").filter({ hasText: "Pago de tarjeta" })).toContainText("debes ₡400 000,00");
  await expect(page.getByLabel("Descripción (opcional)")).toHaveValue("Pago de tarjeta");
  await page.getByLabel("Desde la cuenta").selectOption({ label: `${BANK} · TJ Salario · CRC` });
  await page.getByRole("button", { name: "Pagar el total" }).click();
  await expect(page.getByLabel(/Monto enviado/)).toHaveValue("400000.00");
  await page.getByLabel(/Monto enviado/).fill("150000");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/pagar-tarjeta.png`, fullPage: true });
  await page.getByRole("button", { name: /Registrar|Guardar|Transferir/ }).click();
  await page.waitForURL("**/cuentas");

  await expect(item(page, "Visa Oro")).toContainText("Debes ₡250 000,00");
  await expect(item(page, "TJ Salario")).toContainText("₡650 000,00");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cuentas-tarjeta.png`, fullPage: true });
});

test("Inicio muestra las tarjetas y lo que se debe", async ({ page }) => {
  await login(page, "/inicio");
  const cards = page.getByRole("region", { name: "Tarjetas de crédito" });
  await expect(cards).toContainText("Debes en total ₡250 000,00");
  await expect(item(page, "Visa Oro")).toContainText("Disponible ₡750 000,00");
  if (SHOTS) await cards.screenshot({ path: `${SHOTS}/inicio-tarjetas.png` });
});
