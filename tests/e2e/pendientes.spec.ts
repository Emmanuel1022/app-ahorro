import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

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

let userId: string;
let accountId: string;
let categoryId: string;

/** Así los crea la revisión de correos: con el rol del servidor, indicando el usuario. */
const propose = (ref: string, descripcion: string, monto: number, ready: boolean) =>
  db((c) =>
    c.query(
      `insert into movimientos_pendientes (usuario_id, origen_detalle, tipo, monto, moneda, fecha, descripcion, cuenta_id, categoria_id, referencia)
       values ($1, 'BAC · Compra con tarjeta', 'gasto', $2, 'CRC', now(), $3, $4, $5, $6)`,
      [userId, monto, descripcion, ready ? accountId : null, ready ? categoryId : null, ref],
    ),
  );

const movementCount = (descripcion: string) =>
  db(async (c) => (await c.query("select count(*)::int as n from movimientos where descripcion = $1", [descripcion])).rows[0].n as number);

test.beforeAll(async () => {
  await db(async (c) => {
    userId = (await c.query("select id from auth.users where email = $1", [USER.email])).rows[0].id;
    const bank = await c.query("insert into bancos (usuario_id, nombre) values ($1, 'Banco Pendientes') returning id", [userId]);
    accountId = (
      await c.query(
        "insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial) values ($1, $2, 'Cuenta correos', 'CRC', 50000) returning id",
        [userId, bank.rows[0].id],
      )
    ).rows[0].id;
    categoryId = (await c.query("select id from categorias where usuario_id = $1 and nombre = 'Alimentación' and padre_id is null", [userId])).rows[0].id;
  });
  await propose("gmail:e2e-1", "Automercado", 12500, true);
  await propose("gmail:e2e-2", "Gasolinera", 20000, false);
});

test("los pendientes se ven en Movimientos y no cuentan en el saldo", async ({ page }) => {
  await login(page, "/movimientos");
  const banner = page.getByRole("link", { name: /Tienes 2 movimientos pendientes/ });
  await expect(banner).toBeVisible();
  await page.goto("/cuentas");
  await expect(page.getByRole("listitem", { name: "Cuenta correos", exact: true })).toContainText(/₡50\s000,00Movimientos/);
  await page.goto("/movimientos");
  await banner.click();
  await page.waitForURL("**/movimientos/pendientes");
  await expect(page.getByRole("listitem", { name: "Automercado" })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Gasolinera" })).toBeVisible();
});

test("aceptar tal cual registra el movimiento una sola vez", async ({ page }) => {
  await login(page, "/movimientos/pendientes");
  await page.getByRole("button", { name: "Aceptar Automercado" }).click();
  await expect(page.getByText("Movimiento aceptado y registrado.")).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Automercado" })).toHaveCount(0);
  expect(await movementCount("Automercado")).toBe(1);
});

test("revisar, corregir y aceptar", async ({ page }) => {
  await login(page, "/movimientos/pendientes");
  // Sin cuenta ni categoría no hay botón de aceptar directo
  await expect(page.getByRole("button", { name: "Aceptar Gasolinera" })).toHaveCount(0);
  await page.getByRole("link", { name: "Revisar Gasolinera" }).click();
  await expect(page.getByRole("heading", { name: "Revisar movimiento pendiente" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Ajuste" })).toHaveCount(0);
  await expect(page.getByLabel(/^Monto/)).toHaveValue("20000.00");
  await page.getByLabel("Cuenta").selectOption({ label: "Banco Pendientes · Cuenta correos · CRC" });
  await page.getByLabel("Categoría").selectOption(categoryId);
  await page.getByLabel(/^Monto/).fill("19500");
  await page.getByRole("button", { name: "Aceptar y registrar" }).click();
  await page.waitForURL("**/movimientos/pendientes");
  await expect(page.getByText("No hay movimientos pendientes")).toBeVisible();
  const m = await db(async (c) => (await c.query("select monto::text, referencia from movimientos where descripcion = 'Gasolinera'")).rows);
  expect(m).toEqual([{ monto: "19500.00", referencia: "gmail:e2e-2" }]);
  await page.goto("/cuentas");
  await expect(page.getByRole("listitem", { name: "Cuenta correos", exact: true })).toContainText(/₡18\s000,00Movimientos/);
});

test("descartar y devolver a pendientes", async ({ page }) => {
  await propose("gmail:e2e-3", "Promo dudosa", 999, true);
  await login(page, "/movimientos/pendientes");
  await page.getByRole("button", { name: "Descartar Promo dudosa" }).click();
  await expect(page.getByText("Movimiento descartado.")).toBeVisible();
  await expect(page.getByText("No hay movimientos pendientes")).toBeVisible();
  expect(await movementCount("Promo dudosa")).toBe(0);
  await page.getByText(/Descartados en los últimos 30 días/).click();
  await page.getByRole("button", { name: "Devolver a pendientes Promo dudosa" }).click();
  await expect(page.getByText("Devuelto a pendientes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Descartar Promo dudosa" })).toBeVisible();
});
