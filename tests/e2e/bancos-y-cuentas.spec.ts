import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Las pruebas comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };

async function login(page: Page, next = "/bancos") {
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

async function createBank(page: Page, name: string) {
  await page.goto("/bancos/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Crear banco" }).click();
  await expect(page).toHaveURL(/\/bancos(\?|$)/);
}

async function createAccount(
  page: Page,
  a: { bank: string; name: string; currency: string; balance: string; type?: string; number?: string; excluded?: boolean },
) {
  await page.goto("/cuentas/nueva");
  await page.getByLabel("Banco", { exact: true }).selectOption({ label: a.bank });
  await page.getByLabel("Nombre de la cuenta").fill(a.name);
  if (a.type) await page.getByLabel("Tipo").selectOption({ label: a.type });
  if (a.number) await page.getByLabel("Número o IBAN (opcional)").fill(a.number);
  await page.getByLabel("Moneda").selectOption(a.currency);
  await page.getByLabel("Saldo inicial", { exact: true }).fill(a.balance);
  if (a.excluded) await page.getByLabel(/Incluir en el saldo total/).uncheck();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL(/\/cuentas(\?|$)/);
}

/** Pulsa un botón con el teclado: el botón flotante "Registrar movimiento" puede taparlo en pantallas bajas. */
async function press(page: Page, name: string) {
  const button = page.getByRole("button", { name });
  await button.focus();
  await button.press("Enter");
}

const card = (page: Page, title: string) => page.getByRole("listitem", { name: title, exact: true });

test("sin bancos, cuentas pide crear un banco primero", async ({ page }) => {
  await login(page, "/cuentas");
  await expect(page.getByText("Primero agrega un banco")).toBeVisible();
  await page.getByRole("link", { name: "Agregar banco" }).click();
  await expect(page).toHaveURL(/\/bancos\/nuevo$/);
});

test("crear banco valida, avisa y no admite nombres repetidos", async ({ page }) => {
  await login(page);
  await expect(page.getByText("Aún no hay bancos")).toBeVisible();
  await page.getByRole("link", { name: "Agregar banco" }).click();

  await page.getByRole("button", { name: "Crear banco" }).click();
  await expect(page.getByText("Ingresa el nombre del banco")).toBeVisible();

  await page.getByLabel("Nombre", { exact: true }).fill("BAC Credomatic");
  await page.getByRole("button", { name: "Color #2563EB" }).click();
  await page.getByLabel("Descripción (opcional)").fill("Banco principal");
  await page.getByRole("button", { name: "Crear banco" }).click();
  await expect(page).toHaveURL(/\/bancos$/);
  await expect(page.getByText("Banco creado.")).toBeVisible();
  await expect(card(page, "BAC Credomatic")).toContainText("Banco principal");
  await expect(card(page, "BAC Credomatic")).toContainText("0 cuentas activas");

  // Mismo nombre con otras mayúsculas: lo rechaza la base y el formulario conserva lo escrito
  await page.goto("/bancos/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill("bac credomatic ");
  await page.getByRole("button", { name: "Crear banco" }).click();
  await expect(page.getByText("Ya tienes un banco con ese nombre.")).toBeVisible();
  await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("bac credomatic ");

  await createBank(page, "Banco Nacional");
  await expect(page.getByRole("heading", { name: "Banco Nacional" })).toBeVisible();
});

test("editar banco", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Editar Banco Nacional" }).click();
  await expect(page).toHaveURL(/\/editar$/);
  await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Banco Nacional");
  await page.getByLabel("Nombre", { exact: true }).fill("Banco Nacional de Costa Rica");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/bancos$/);
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Banco Nacional de Costa Rica" })).toBeVisible();
});

test("crear cuentas en colones y dólares con validación", async ({ page }) => {
  await login(page, "/cuentas");
  await expect(page.getByText("Aún no hay cuentas")).toBeVisible();

  await page.goto("/cuentas/nueva");
  await page.getByLabel("Saldo inicial", { exact: true }).fill("abc");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Elige un banco")).toBeVisible();
  await expect(page.getByText("Ingresa el nombre de la cuenta")).toBeVisible();
  await expect(page.getByText("Monto no válido")).toBeVisible();

  await createAccount(page, {
    bank: "BAC Credomatic",
    name: "Ahorro colones",
    currency: "CRC",
    balance: "1.250.000,50",
    number: "CR12 0152 0200 1026 2840 66",
  });
  await expect(page.getByText("Cuenta creada.")).toBeVisible();
  await createAccount(page, { bank: "BAC Credomatic", name: "Cuenta dólares", currency: "USD", balance: "1500", type: "Corriente" });
  await createAccount(page, {
    bank: "Banco Nacional de Costa Rica",
    name: "Fondo de la casa",
    currency: "CRC",
    balance: "25000",
    excluded: true,
  });

  // Nombre repetido dentro del mismo banco
  await page.goto("/cuentas/nueva");
  await page.getByLabel("Banco", { exact: true }).selectOption({ label: "BAC Credomatic" });
  await page.getByLabel("Nombre de la cuenta").fill("ahorro colones");
  await page.getByLabel("Saldo inicial", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Ya tienes una cuenta con ese nombre en este banco.")).toBeVisible();
});

test("lista de cuentas con saldos y totales por moneda", async ({ page }) => {
  await login(page, "/cuentas");
  const ahorro = card(page, "Ahorro colones");
  await expect(ahorro).toContainText(/₡\s?1\s?250\s?000,50/);
  await expect(ahorro).toContainText("•••• 4066");
  await expect(ahorro).not.toContainText("0200 1026");
  await expect(card(page, "Cuenta dólares")).toContainText(/USD\s?1\s?500,00/);
  await expect(card(page, "Cuenta dólares")).toContainText("Corriente");
  await expect(card(page, "Fondo de la casa")).toContainText("No suma al total");

  const totals = page.getByRole("region", { name: "Saldos totales" });
  // El fondo excluido (₡25 000) no se suma
  await expect(totals.getByText("Saldo en CRC")).toBeVisible();
  await expect(totals).toContainText(/₡\s?1\s?250\s?000,50/);
  await expect(totals.getByText("Saldo en USD")).toBeVisible();
  await expect(page.getByText(/Con un tipo de cambio registrado verás también el total en CRC/)).toBeVisible();

  // Con un tipo de cambio aparece el total consolidado en colones
  await db((c) =>
    c.query(
      "insert into tipos_cambio (usuario_id, moneda_origen, moneda_destino, tasa, fecha_vigencia) select id, 'USD', 'CRC', 505.25, '2026-12-01' from auth.users",
    ),
  );
  await page.reload();
  await expect(totals.getByText("Total en CRC")).toBeVisible();
  // 1 250 000,50 + 1 500 × 505,25 = 2 007 875,50
  await expect(totals).toContainText(/₡\s?2\s?007\s?875,50/);
  await expect(totals).toContainText("1 USD = 505,25 CRC");

  // Bancos muestra los saldos por moneda de cada banco
  await page.goto("/bancos");
  await expect(card(page, "BAC Credomatic")).toContainText("2 cuentas activas");
  await expect(card(page, "BAC Credomatic")).toContainText(/₡\s?1\s?250\s?000,50/);
});

test("filtrar cuentas por banco", async ({ page }) => {
  await login(page, "/bancos");
  await card(page, "Banco Nacional de Costa Rica").getByRole("link", { name: "Ver cuentas" }).click();
  await expect(page).toHaveURL(/\/cuentas\?banco=/);
  await expect(card(page, "Fondo de la casa")).toBeVisible();
  await expect(card(page, "Ahorro colones")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Filtrar por banco" }).getByRole("link", { name: "Todos" }).click();
  await expect(card(page, "Ahorro colones")).toBeVisible();
});

test("editar cuenta actualiza el saldo", async ({ page }) => {
  await login(page, "/cuentas");
  await page.getByRole("link", { name: "Editar Cuenta dólares" }).click();
  await expect(page.getByLabel("Moneda")).toHaveValue("USD");
  await page.getByLabel("Saldo inicial", { exact: true }).fill("1750.25");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/cuentas$/);
  await expect(card(page, "Cuenta dólares")).toContainText(/1\s?750,25/);
});

test("con movimientos, la moneda y el saldo inicial quedan fijos", async ({ page }) => {
  await db((c) =>
    c.query(
      `insert into movimientos (usuario_id, tipo, direccion, cuenta_id, monto, moneda, descripcion)
       select usuario_id, 'ajuste', -1, id, 250000, moneda, 'Cuadre' from cuentas where nombre = 'Ahorro colones'`,
    ),
  );
  await login(page, "/cuentas");
  // Saldo actual = inicial − ajuste
  await expect(card(page, "Ahorro colones")).toContainText(/₡\s?1\s?000\s?000,50/);
  await page.getByRole("link", { name: "Editar Ahorro colones" }).click();
  await expect(page.getByText(/ya tiene movimientos/)).toBeVisible();
  await expect(page.getByLabel("Saldo inicial", { exact: true })).toHaveAttribute("readonly", "");
  await expect(page.getByLabel("Moneda")).toBeDisabled();
  await page.getByLabel("Descripción (opcional)").fill("Cuenta de ahorro principal");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/cuentas$/);
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
});

test("desactivar y activar cuentas y bancos", async ({ page }) => {
  await login(page, "/bancos");
  // La base no deja desactivar un banco con cuentas activas
  await press(page, "Desactivar Banco Nacional de Costa Rica");
  await expect(page.getByText("Desactiva primero las cuentas activas de este banco")).toBeVisible();

  await page.goto("/cuentas");
  await press(page, "Desactivar Fondo de la casa");
  await expect(page.getByText("Cuenta desactivada.")).toBeVisible();
  await expect(card(page, "Fondo de la casa")).toHaveCount(0);
  await page.getByRole("link", { name: "Mostrar inactivas (1)" }).click();
  await expect(card(page, "Fondo de la casa")).toContainText("Inactiva");

  await page.goto("/bancos");
  await press(page, "Desactivar Banco Nacional de Costa Rica");
  await expect(page.getByText("Banco desactivado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bancos inactivos" })).toBeVisible();

  // Una cuenta no se activa mientras su banco esté inactivo
  await page.goto("/cuentas?inactivas=1");
  await press(page, "Activar Fondo de la casa");
  await expect(page.getByText("Activa primero el banco de esta cuenta.")).toBeVisible();

  // Los bancos inactivos no se ofrecen para cuentas nuevas
  await page.goto("/cuentas/nueva");
  await expect(page.getByLabel("Banco", { exact: true }).locator("option", { hasText: "Banco Nacional" })).toHaveCount(0);

  await page.goto("/bancos");
  await press(page, "Activar Banco Nacional de Costa Rica");
  await expect(page.getByText("Banco activado.")).toBeVisible();
  await page.goto("/cuentas?inactivas=1");
  await press(page, "Activar Fondo de la casa");
  await expect(page.getByText("Cuenta activada.")).toBeVisible();
});

test("modo privacidad oculta los saldos de las cuentas", async ({ page }) => {
  await login(page, "/cuentas");
  await page.getByRole("button", { name: "Ocultar montos" }).click();
  await expect(card(page, "Ahorro colones").locator("[data-amount]").last()).toHaveText("••••••");
  await page.getByRole("button", { name: "Mostrar montos" }).click();
});

test("cuentas y bancos en móvil sin desbordamiento @movil", async ({ page }) => {
  await login(page, "/cuentas");
  await expect(card(page, "Ahorro colones")).toBeVisible();
  for (const path of ["/cuentas", "/bancos", "/cuentas/nueva"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
