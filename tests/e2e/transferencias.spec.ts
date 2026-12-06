import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };
const BANK = "Banco Transferencias";
const opt = (account: string, currency: string) => ({ label: `${BANK} · ${account} · ${currency}` });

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

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query(`insert into bancos (usuario_id, nombre) select id, '${BANK}' from auth.users on conflict do nothing`);
    for (const [name, currency, balance] of [
      ["TR Colones", "CRC", 200000],
      ["TR Ahorro", "CRC", 0],
      ["TR Dólares", "USD", 1000],
    ] as const) {
      await c.query(
        `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
         select usuario_id, id, $1, $2, $3, '2025-01-01' from bancos where nombre = '${BANK}' on conflict do nothing`,
        [name, currency, balance],
      );
    }
  });
});

test("configuración: moneda principal y tipos de cambio", async ({ page }) => {
  await login(page, "/configuracion");
  await expect(page.getByLabel("Moneda principal")).toHaveValue("CRC");

  const form = page.getByRole("form", { name: "Registrar tipo de cambio" });
  await form.getByLabel("Moneda", { exact: true }).selectOption("USD");
  await expect(form.getByLabel("Valor de 1 USD en CRC")).toBeVisible();
  await form.getByLabel("Valor de 1 USD en CRC").fill("abc");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form.getByText("Ingresa un valor mayor que cero, con hasta 6 decimales")).toBeVisible();

  await form.getByLabel("Valor de 1 USD en CRC").fill("512,40");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Tipo de cambio guardado.")).toBeVisible();
  const rates = page.getByRole("list", { name: "Tipos de cambio registrados" });
  await expect(rates.getByRole("listitem").filter({ hasText: "1 USD = 512,40 CRC" })).toContainText("Vigente");

  // Guardar otra vez la misma fecha reemplaza el valor en vez de duplicarlo
  await form.getByLabel("Valor de 1 USD en CRC").fill("513");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(rates.getByRole("listitem").filter({ hasText: "1 USD = 513,00 CRC" })).toBeVisible();
  await expect(rates.getByRole("listitem").filter({ hasText: "512,40" })).toHaveCount(0);

  // Un tipo de cambio viejo se puede eliminar
  await form.getByLabel("Valor de 1 USD en CRC").fill("500");
  await form.getByLabel("Vigente desde").fill("2026-01-01");
  await form.getByRole("button", { name: "Guardar" }).click();
  const old = rates.getByRole("listitem").filter({ hasText: "1 USD = 500,00 CRC" });
  await expect(old).not.toContainText("Vigente");
  await old.getByRole("button", { name: /^Eliminar/ }).press("Enter");
  await old.getByRole("button", { name: "Confirmar" }).press("Enter");
  await expect(page.getByText("Tipo de cambio eliminado.")).toBeVisible();
  await expect(old).toHaveCount(0);

  // Deja el tipo de cambio que usan las siguientes pruebas
  await form.getByLabel("Valor de 1 USD en CRC").fill("510");
  await form.getByLabel("Vigente desde").fill(todayCR());
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(rates.getByRole("listitem").filter({ hasText: "1 USD = 510,00 CRC" })).toContainText("Vigente");
});

test("validaciones del formulario de transferencia", async ({ page }) => {
  await login(page, "/transferencias/nueva");
  await page.getByRole("button", { name: "Transferir" }).click();
  await expect(page.getByText("Elige la cuenta de origen")).toBeVisible();
  await expect(page.getByText("Elige la cuenta de destino")).toBeVisible();
  await expect(page.getByText("Ingresa el monto")).toBeVisible();

  await page.getByLabel("Desde la cuenta").selectOption(opt("TR Colones", "CRC"));
  await page.getByLabel("Hacia la cuenta").selectOption(opt("TR Colones", "CRC"));
  await page.getByRole("button", { name: "Transferir" }).click();
  await expect(page.getByText("Elige una cuenta distinta a la de origen")).toBeVisible();
});

test("transferencia en la misma moneda mueve el saldo de las dos cuentas", async ({ page }) => {
  await login(page, "/transferencias/nueva");
  await page.getByLabel("Desde la cuenta").selectOption(opt("TR Colones", "CRC"));
  await page.getByLabel("Hacia la cuenta").selectOption(opt("TR Ahorro", "CRC"));
  await expect(page.getByRole("group", { name: "Cambio de moneda" })).toHaveCount(0);
  await page.getByLabel("Monto enviado (CRC)").fill("50.000");
  await page.getByLabel("Descripción (opcional)").fill("Ahorro de la quincena");
  await page.getByRole("button", { name: "Transferir" }).click();
  await expect(page).toHaveURL(/\/transferencias(\?|$)/);
  await expect(page.getByText("Transferencia registrada.")).toBeVisible();

  const line = item(page, "Ahorro de la quincena");
  await expect(line).toContainText(`${BANK} · TR Colones → ${BANK} · TR Ahorro`);
  await expect(line).toContainText(/₡\s?50\s?000,00/);

  await expect(await balanceOf(page, "TR Colones")).toContainText(/₡\s?150\s?000,00/);
  await expect(item(page, "TR Ahorro")).toContainText(/₡\s?50\s?000,00/);

  // En Movimientos aparecen las dos piezas, enlazadas a la transferencia
  await page.goto("/movimientos?tipo=transferencia");
  await expect(page.getByRole("listitem").filter({ hasText: "Transferencia enviada" })).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ hasText: "Transferencia recibida" })).toHaveCount(1);
  // No cuentan como ingreso ni gasto
  await expect(page.getByRole("region", { name: "Resumen del mes" })).toHaveCount(0);
  await page.getByRole("link", { name: "Ver transferencia Ahorro de la quincena" }).first().click();
  await expect(page.getByRole("heading", { name: "Editar transferencia" })).toBeVisible();
});

test("transferencia entre colones y dólares con tipo de cambio y comisión", async ({ page }) => {
  await login(page, "/transferencias/nueva");
  await page.getByLabel("Desde la cuenta").selectOption(opt("TR Colones", "CRC"));
  await page.getByLabel("Hacia la cuenta").selectOption(opt("TR Dólares", "USD"));
  const fx = page.getByRole("group", { name: "Cambio de moneda" });
  // Sugiere el tipo de cambio registrado en Configuración
  await expect(fx.getByLabel("Tipo de cambio (1 USD en CRC)")).toHaveValue("510");
  await page.getByLabel("Monto enviado (CRC)").fill("51000");
  await expect(fx.getByLabel("Monto recibido (USD)")).toHaveValue("100.00");

  // El banco aplicó otro tipo de cambio: se escribe lo que llegó y el tipo se recalcula
  await fx.getByLabel("Monto recibido (USD)").fill("99.50");
  await expect(fx.getByLabel("Tipo de cambio (1 USD en CRC)")).toHaveValue("512.562814");
  await page.getByLabel("Comisión (CRC, opcional)").fill("500");
  await page.getByLabel("Descripción (opcional)").fill("Compra de dólares");
  await page.getByRole("button", { name: "Transferir" }).click();
  await expect(page).toHaveURL(/\/transferencias(\?|$)/);

  const line = item(page, "Compra de dólares");
  await expect(line).toContainText("1 USD = 512,562814 CRC");
  await expect(line).toContainText(/USD\s?99,50/);
  await expect(line).toContainText(/Comisión: ₡\s?500,00/);

  // 150 000 − 51 000 − 500 = 98 500; 1 000 + 99,50 = 1 099,50
  await expect(await balanceOf(page, "TR Colones")).toContainText(/₡\s?98\s?500,00/);
  await expect(item(page, "TR Dólares")).toContainText(/USD\s?1\s?099,50/);

  // La comisión es un gasto en Comisiones bancarias
  await page.goto("/movimientos?tipo=gasto");
  await expect(item(page, "Comisión de transferencia")).toContainText("Comisiones bancarias");
});

test("editar una transferencia recalcula los saldos", async ({ page }) => {
  await login(page, "/transferencias");
  await page.getByRole("link", { name: "Editar Ahorro de la quincena" }).click();
  await expect(page.getByLabel("Desde la cuenta")).toBeDisabled();
  await page.getByLabel("Monto enviado (CRC)").fill("60000");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(item(page, "Ahorro de la quincena")).toContainText(/₡\s?60\s?000,00/);

  await expect(await balanceOf(page, "TR Colones")).toContainText(/₡\s?88\s?500,00/);
  await expect(item(page, "TR Ahorro")).toContainText(/₡\s?60\s?000,00/);

  // Quitar la comisión de la compra de dólares la devuelve a la cuenta
  await page.goto("/transferencias");
  await page.getByRole("link", { name: "Editar Compra de dólares" }).click();
  await expect(page.getByLabel("Monto recibido (USD)")).toHaveValue("99.50");
  await page.getByLabel("Comisión (CRC, opcional)").fill("0");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(await balanceOf(page, "TR Colones")).toContainText(/₡\s?89\s?000,00/);
});

test("anular una transferencia devuelve el dinero a la cuenta de origen", async ({ page }) => {
  await login(page, "/transferencias");
  await press(page, "Anular Ahorro de la quincena");
  await page.getByLabel("Motivo de la anulación").fill("Se registró dos veces");
  await press(page, "Confirmar anulación");
  await expect(page.getByText("Transferencia anulada.")).toBeVisible();
  await expect(item(page, "Ahorro de la quincena")).toHaveCount(0);

  await page.getByRole("link", { name: "Ver anuladas" }).click();
  const voided = item(page, "Ahorro de la quincena");
  await expect(voided).toContainText("Anulada");
  await expect(voided).toContainText("Motivo: Se registró dos veces");
  await expect(voided.getByRole("link", { name: /^Editar/ })).toHaveCount(0);

  await expect(await balanceOf(page, "TR Colones")).toContainText(/₡\s?149\s?000,00/);
  await expect(item(page, "TR Ahorro")).toContainText(/₡\s?0,00/);

  // Los movimientos de la transferencia no se editan sueltos: llevan a la transferencia
  const id = await db(async (c) => {
    const { rows } = await c.query("select id from movimientos where descripcion = 'Compra de dólares' limit 1");
    return rows[0].id as string;
  });
  await page.goto(`/movimientos/${id}/editar`);
  await expect(page.getByRole("heading", { name: "Editar transferencia" })).toBeVisible();
});

test("transferencias en móvil sin desbordamiento @movil", async ({ page }) => {
  await login(page, "/transferencias");
  await expect(item(page, "Compra de dólares")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.goto("/transferencias/nueva");
  await expect(page.getByLabel("Desde la cuenta")).toBeVisible();
  await page.goto("/configuracion");
  await expect(page.getByRole("list", { name: "Tipos de cambio registrados" })).toBeVisible();
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow2).toBeLessThanOrEqual(0);
});

function todayCR(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
