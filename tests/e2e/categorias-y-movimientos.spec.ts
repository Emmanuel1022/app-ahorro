import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };
const ACCOUNT = "Banco de Pruebas · Cuenta movimientos";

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

/** Pulsa un botón con el teclado: el botón flotante "Registrar movimiento" puede taparlo. */
async function press(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  await button.focus();
  await button.press("Enter");
}

const item = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });

async function balanceOf(page: Page, account: string) {
  await page.goto("/cuentas");
  return item(page, account);
}

async function register(
  page: Page,
  m: { kind?: "Gasto" | "Ingreso" | "Ajuste"; amount: string; category?: string; description?: string; method?: string; date?: string; subtract?: boolean },
) {
  await page.goto("/movimientos/nuevo");
  if (m.kind) await page.getByRole("radio", { name: m.kind }).click();
  await page.getByLabel(/^Monto/).fill(m.amount);
  await page.getByLabel("Cuenta", { exact: true }).selectOption({ label: `${ACCOUNT} · CRC` });
  if (m.category) await page.getByLabel("Categoría", { exact: true }).selectOption({ label: m.category });
  if (m.subtract) await page.getByLabel("Resta").check();
  if (m.date) await page.getByLabel("Fecha", { exact: true }).fill(m.date);
  if (m.description) await page.getByLabel(/^(Descripción|Motivo del ajuste)/).fill(m.description);
  if (m.method) await page.getByLabel("Método de pago (opcional)").selectOption({ label: m.method });
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page).toHaveURL(/\/movimientos(\?|$)/);
}

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query("insert into bancos (usuario_id, nombre) select id, 'Banco de Pruebas' from auth.users on conflict do nothing");
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'Cuenta movimientos', 'CRC', 100000, '2025-01-01' from bancos where nombre = 'Banco de Pruebas' on conflict do nothing`,
    );
  });
});

test("categorías predeterminadas, subcategorías y validación", async ({ page }) => {
  await login(page, "/categorias");
  await expect(item(page, "Alimentación")).toContainText("Predeterminada");
  await page.getByRole("navigation", { name: "Tipo de categoría" }).getByRole("link", { name: "Ingresos" }).click();
  await expect(item(page, "Salario")).toBeVisible();
  await expect(item(page, "Alimentación")).toHaveCount(0);

  await page.goto("/categorias");
  await page.getByRole("link", { name: "Agregar subcategoría en Alimentación" }).click();
  await expect(page.getByRole("heading", { name: "Nueva subcategoría" })).toBeVisible();
  await page.getByLabel("Nombre").fill("Supermercado");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page).toHaveURL(/\/categorias\?tipo=gasto$/);
  await expect(page.getByText("Subcategoría creada.")).toBeVisible();
  await expect(item(page, "Alimentación").getByRole("listitem", { name: "Supermercado" })).toBeVisible();

  await page.getByRole("link", { name: "Nueva categoría" }).click();
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ingresa el nombre")).toBeVisible();
  await page.getByLabel("Nombre").fill("mascotas");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(item(page, "mascotas")).toBeVisible();

  // Nombre repetido en el mismo nivel
  await page.goto("/categorias/nueva?tipo=gasto");
  await page.getByLabel("Nombre").fill("Mascotas");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ya tienes una categoría con ese nombre en el mismo lugar.")).toBeVisible();

  await page.goto("/categorias");
  await page.getByRole("link", { name: "Editar mascotas" }).click();
  await page.getByLabel("Nombre").fill("Mascotas");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(item(page, "Mascotas")).toBeVisible();

  await press(page, "Desactivar Mascotas");
  await expect(page.getByText("Categoría desactivada.")).toBeVisible();
  await expect(item(page, "Mascotas")).toHaveCount(0);
  await page.getByRole("link", { name: "Mostrar inactivas (1)" }).click();
  await expect(item(page, "Mascotas")).toContainText("Inactiva");
});

test("registrar movimientos valida y actualiza el saldo", async ({ page }) => {
  await login(page, "/movimientos/nuevo");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByText("Ingresa el monto")).toBeVisible();
  await expect(page.getByText("Elige la cuenta")).toBeVisible();
  await expect(page.getByText("Elige la categoría")).toBeVisible();

  // Las categorías inactivas no se ofrecen
  await expect(page.getByLabel("Categoría", { exact: true }).locator("option", { hasText: "Mascotas" })).toHaveCount(0);

  await page.getByRole("radio", { name: "Ajuste" }).click();
  await expect(page.getByLabel("Categoría", { exact: true })).toHaveCount(0);
  await page.getByLabel(/^Monto/).fill("10");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByText("Explica el motivo del ajuste")).toBeVisible();

  await register(page, { amount: "25.000", category: "Supermercado", description: "Compra semanal", method: "SINPE Móvil" });
  await expect(page.getByText("Gasto registrado.")).toBeVisible();
  const compra = item(page, "Compra semanal");
  await expect(compra).toContainText(/−₡\s?25\s?000,00/);
  await expect(compra).toContainText("Alimentación › Supermercado");
  await expect(compra).toContainText("SINPE Móvil");

  await register(page, { kind: "Ingreso", amount: "500000", category: "Salario" });
  await expect(page.getByText("Ingreso registrado.")).toBeVisible();
  await expect(item(page, "Salario")).toContainText(/\+₡\s?500\s?000,00/);

  await register(page, { kind: "Ajuste", amount: "1000", subtract: true, description: "Cuadre con estado de cuenta" });
  await expect(item(page, "Cuadre con estado de cuenta")).toContainText("Ajuste");

  const summary = page.getByRole("region", { name: "Resumen del mes" });
  await expect(summary).toContainText(/₡\s?500\s?000,00/);
  await expect(summary).toContainText(/₡\s?25\s?000,00/);
  await expect(summary).toContainText(/₡\s?475\s?000,00/);

  // 100 000 − 25 000 + 500 000 − 1 000
  await expect(await balanceOf(page, "Cuenta movimientos")).toContainText(/₡\s?574\s?000,00/);
});

test("editar un movimiento recalcula el saldo", async ({ page }) => {
  await login(page, "/movimientos");
  await page.getByRole("link", { name: "Editar Compra semanal" }).click();
  await expect(page.getByLabel(/^Monto/)).toHaveValue("25000.00");
  await page.getByLabel(/^Monto/).fill("30000");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/movimientos(\?|$)/);
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(item(page, "Compra semanal")).toContainText(/₡\s?30\s?000,00/);
  await expect(await balanceOf(page, "Cuenta movimientos")).toContainText(/₡\s?569\s?000,00/);
});

test("filtros y búsqueda", async ({ page }) => {
  await login(page, "/movimientos");
  const filters = page.getByRole("search", { name: "Filtrar movimientos" });
  await filters.getByLabel("Tipo").selectOption({ label: "Gastos" });
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(item(page, "Compra semanal")).toBeVisible();
  await expect(item(page, "Salario")).toHaveCount(0);

  await page.getByRole("link", { name: "Limpiar" }).click();
  await filters.getByLabel("Buscar descripción").fill("semanal");
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(item(page, "Compra semanal")).toBeVisible();
  await expect(item(page, "Cuadre con estado de cuenta")).toHaveCount(0);

  // Filtrar por la categoría principal incluye sus subcategorías
  await page.getByRole("link", { name: "Limpiar" }).click();
  await filters.getByLabel("Categoría").selectOption({ label: "Alimentación" });
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(item(page, "Compra semanal")).toBeVisible();
  await expect(item(page, "Salario")).toHaveCount(0);

  // Desde la cuenta se ven sus movimientos
  await page.goto("/cuentas");
  await page.getByRole("link", { name: "Movimientos de Cuenta movimientos" }).click();
  await expect(item(page, "Salario")).toBeVisible();
});

test("anular y restaurar un movimiento", async ({ page }) => {
  await login(page, "/movimientos");
  await page.getByRole("button", { name: "Anular Compra semanal" }).click();
  await page.getByLabel("Motivo de la anulación").fill("Duplicado");
  await press(page, "Confirmar anulación");
  await expect(page.getByText("Movimiento anulado.")).toBeVisible();
  await expect(item(page, "Compra semanal")).toHaveCount(0);
  await expect(await balanceOf(page, "Cuenta movimientos")).toContainText(/₡\s?599\s?000,00/);

  await page.goto("/movimientos?anulados=1");
  await expect(item(page, "Compra semanal")).toContainText("Anulado");
  await expect(item(page, "Compra semanal")).toContainText("Motivo: Duplicado");
  await press(page, "Restaurar Compra semanal");
  await expect(page.getByText("Movimiento restaurado.")).toBeVisible();
  await expect(await balanceOf(page, "Cuenta movimientos")).toContainText(/₡\s?569\s?000,00/);
});

test("navegación por meses y movimientos con fecha pasada", async ({ page }) => {
  await login(page, "/movimientos");
  await page.getByRole("link", { name: "Mes anterior" }).click();
  await expect(page).toHaveURL(/mes=/);
  await expect(page.getByText("Aún no hay movimientos este mes")).toBeVisible();
  const month = new URL(page.url()).searchParams.get("mes")!;

  await register(page, { amount: "5000", category: "Transporte", description: "Bus del mes pasado", date: `${month}-15` });
  await expect(item(page, "Bus del mes pasado")).toHaveCount(0); // vuelve al mes actual
  await page.goto(`/movimientos?mes=${month}`);
  await expect(item(page, "Bus del mes pasado")).toBeVisible();
  await expect(page.getByRole("region", { name: /15 / })).toBeVisible();
});

test("el botón flotante abre el registro", async ({ page }) => {
  await login(page, "/inicio");
  await page.getByRole("link", { name: "Registrar movimiento" }).click();
  await expect(page.getByRole("heading", { name: "Registrar movimiento" })).toBeVisible();
});

test("movimientos y categorías en móvil sin desbordamiento @movil", async ({ page }) => {
  await login(page, "/movimientos");
  await expect(item(page, "Salario")).toBeVisible();
  for (const path of ["/movimientos", "/movimientos/nuevo", "/categorias"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }

  // Los nombres de categoría se leen completos (antes se cortaban en "A…")
  const name = page.getByRole("listitem", { name: "Servicios públicos", exact: true }).getByText("Servicios públicos", { exact: true });
  await expect(name).toBeVisible();
  const box = await name.boundingBox();
  expect(box!.width).toBeGreaterThan(80);
  const cut = await name.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(cut).toBe(false);
});
