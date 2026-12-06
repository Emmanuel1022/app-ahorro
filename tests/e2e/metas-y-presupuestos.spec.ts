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

/** Pulsa un botón con el teclado: el botón flotante "Registrar movimiento" puede taparlo. */
async function press(page: Page, name: string | RegExp) {
  const button = page.getByRole("button", { name, exact: typeof name === "string" });
  await button.focus();
  await button.press("Enter");
}

const item = (page: Page, name: string) => page.getByRole("listitem", { name, exact: true });
const budget = (page: Page, name: string) =>
  page.getByRole("list", { name: "Presupuestos del mes" }).getByRole("listitem", { name, exact: true });

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query("insert into bancos (usuario_id, nombre) select id, 'Banco Metas' from auth.users on conflict do nothing");
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'Cuenta Metas', 'CRC', 100000, '2025-01-01' from bancos where nombre = 'Banco Metas' on conflict do nothing`,
    );
    const { rows } = await c.query("select count(*)::int as n from movimientos m join cuentas a on a.id = m.cuenta_id where a.nombre = 'Cuenta Metas'");
    if (rows[0].n > 0) return;
    for (const [categoria, monto] of [
      ["Entretenimiento", 45000],
      ["Educación", 10000],
    ] as const) {
      await c.query(
        `insert into movimientos (usuario_id, tipo, direccion, cuenta_id, categoria_id, monto, moneda, fecha, descripcion)
         select a.usuario_id, 'gasto', -1, a.id, k.id, $2, 'CRC',
                (date_trunc('month', now() at time zone 'America/Costa_Rica') + interval '12 hours') at time zone 'America/Costa_Rica', $1
         from cuentas a, categorias k where a.nombre = 'Cuenta Metas' and k.nombre = $1 and k.padre_id is null`,
        [categoria, monto],
      );
    }
  });
});

test("crear una meta con validación", async ({ page }) => {
  await login(page, "/metas");
  await expect(page.getByRole("heading", { name: "Aún no hay metas" })).toBeVisible();
  await page.getByRole("link", { name: "Nueva meta" }).click();
  await page.getByRole("button", { name: "Crear meta" }).click();
  await expect(page.getByText("Escribe el nombre")).toBeVisible();
  await expect(page.getByText("Ingresa el monto objetivo")).toBeVisible();

  await page.getByLabel("Nombre de la meta").fill("Fondo de emergencia");
  await page.getByLabel("Cuenta asociada (opcional)").selectOption({ label: "Banco Metas · Cuenta Metas · CRC" });
  await expect(page.getByLabel("Monto objetivo (CRC)")).toBeVisible();
  await page.getByLabel("Monto objetivo (CRC)").fill("500.000");
  await page.getByLabel("Prioridad").selectOption("alta");
  await page.getByRole("button", { name: "Crear meta" }).click();
  await expect(page.getByRole("heading", { name: "Fondo de emergencia" })).toBeVisible();
  await expect(page.getByText("Aún no hay aportes.")).toBeVisible();
});

test("aportes y retiros mueven el avance pero no el saldo", async ({ page }) => {
  await login(page, "/metas");
  await page.getByRole("link", { name: "Fondo de emergencia" }).click();
  const form = page.getByRole("form", { name: "Registrar aporte o retiro" });
  // Sin acumulado no se puede retirar
  await expect(form.getByRole("radio", { name: "Retiro" })).toBeDisabled();

  await form.getByLabel("Monto (CRC)").fill("150.000");
  await form.getByLabel("Nota (opcional)").fill("Aguinaldo");
  await form.getByRole("button", { name: "Registrar aporte" }).click();
  await expect(page.getByText("Aporte registrado.")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Avance de Fondo de emergencia" })).toHaveAttribute("aria-valuenow", "30");
  await expect(page.getByText("30,0 %")).toBeVisible();
  await expect(form.getByLabel("Monto (CRC)")).toHaveValue("");

  // Un retiro mayor que lo acumulado se rechaza
  await form.getByRole("radio", { name: "Retiro" }).click();
  await form.getByLabel("Monto (CRC)").fill("200000");
  await form.getByRole("button", { name: "Registrar retiro" }).click();
  await expect(form.getByText("El retiro supera el monto acumulado de la meta")).toBeVisible();

  await form.getByLabel("Monto (CRC)").fill("50000");
  await form.getByRole("button", { name: "Registrar retiro" }).click();
  await expect(page.getByText("Retiro registrado.")).toBeVisible();
  await expect(page.getByText("20,0 %")).toBeVisible();

  // Anular el retiro devuelve el acumulado
  const history = page.getByRole("list", { name: "Historial de aportes" });
  await history.getByRole("button", { name: /^Anular Retiro/ }).press("Enter");
  await expect(page.getByText("Registro anulado.")).toBeVisible();
  await expect(page.getByText("30,0 %")).toBeVisible();
  await expect(history.getByRole("listitem").filter({ hasText: "Anulado" })).toHaveCount(1);

  // La cuenta no cambia: 100 000 − 45 000 − 10 000 de gastos
  await page.goto("/cuentas");
  await expect(item(page, "Cuenta Metas")).toContainText(/₡\s?45\s?000,00/);
});

test("llegar al objetivo, advertencia de cuenta y completar", async ({ page }) => {
  await login(page, "/metas");
  await page.getByRole("link", { name: "Fondo de emergencia" }).click();
  const form = page.getByRole("form", { name: "Registrar aporte o retiro" });
  await form.getByLabel("Monto (CRC)").fill("400000");
  await form.getByRole("button", { name: "Registrar aporte" }).click();
  await expect(page.getByText("¡Llegaste al objetivo! Puedes marcarla como completada.")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Avance de Fondo de emergencia" })).toHaveAttribute("aria-valuenow", "100");
  // 550 000 apartados en una cuenta con 45 000
  await expect(page.getByText(/supera su saldo por ₡\s?505\s?000,00/)).toBeVisible();

  await press(page, "Marcar como completada");
  await expect(page.getByText("¡Meta completada!")).toBeVisible();
  await expect(page.getByRole("form", { name: "Registrar aporte o retiro" })).toHaveCount(0);

  await page.goto("/metas");
  await expect(page.getByRole("list", { name: "Metas completadas" }).getByRole("listitem", { name: "Fondo de emergencia" })).toContainText("Completada");
  await expect(page.getByRole("group", { name: "Total apartado" })).toContainText(/₡\s?550\s?000,00/);

  // Inicio muestra el total ahorrado
  await page.goto("/inicio");
  await expect(page.getByRole("group", { name: "Total ahorrado", exact: true })).toContainText(/₡\s?550\s?000,00/);
});

test("meta en dólares sin cuenta, editar y pausar", async ({ page }) => {
  await login(page, "/metas/nueva");
  await page.getByLabel("Nombre de la meta").fill("Viaje");
  await page.getByLabel("Moneda").selectOption("USD");
  await page.getByLabel("Monto objetivo (USD)").fill("2000");
  await page.getByLabel("Fecha objetivo (opcional)").fill("2099-12-31");
  await page.getByRole("button", { name: "Crear meta" }).click();
  await expect(page.getByRole("heading", { name: "Viaje" })).toBeVisible();
  await expect(page.getByText(/Aparta USD\s?[\d\s]+,\d\d al mes para llegar el 31 dic 2099/)).toBeVisible();

  await page.getByRole("link", { name: "Editar" }).click();
  await page.getByLabel("Monto objetivo (USD)").fill("2500");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText(/de USD\s?2\s?500,00/)).toBeVisible();

  await press(page, "Pausar");
  await expect(page.getByText("Meta pausada.")).toBeVisible();
  await page.goto("/metas");
  await expect(item(page, "Viaje")).toContainText("Pausada");
});

test("presupuestos con alertas al 80 % y al 100 %", async ({ page }) => {
  await login(page, "/presupuestos");
  await expect(page.getByRole("heading", { name: "Aún no hay presupuestos este mes" })).toBeVisible();
  const form = page.getByRole("form", { name: "Agregar presupuesto" });
  await form.getByRole("button", { name: "Agregar" }).click();
  await expect(form.getByText("Elige la categoría")).toBeVisible();

  await form.getByLabel("Categoría").selectOption({ label: "Entretenimiento" });
  await form.getByLabel("Monto (CRC)").fill("50.000");
  await form.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText("Presupuesto agregado.")).toBeVisible();
  const ent = item(page, "Entretenimiento");
  await expect(ent).toContainText("Cerca del límite");
  await expect(ent).toContainText("90 %");
  await expect(ent).toContainText(/Disponible ₡\s?5\s?000,00/);

  await form.getByLabel("Categoría").selectOption({ label: "Educación" });
  await form.getByLabel("Monto (CRC)").fill("8000");
  await form.getByRole("button", { name: "Agregar" }).click();
  const edu = item(page, "Educación");
  await expect(edu).toContainText("Excedido");
  await expect(edu).toContainText(/Te pasaste por ₡\s?2\s?000,00/);
  // Ya presupuestada: no aparece para agregar otra vez
  await expect(form.getByLabel("Categoría").locator("option", { hasText: "Educación" })).toHaveCount(0);

  await expect(page.getByRole("group", { name: "Presupuestado" })).toContainText(/₡\s?58\s?000,00/);
  await expect(page.getByRole("group", { name: "Gastado" })).toContainText(/₡\s?55\s?000,00/);

  // Inicio avisa de los que pasan del 80 %
  await page.goto("/inicio");
  const alerts = page.getByRole("region", { name: "Alertas de presupuesto" });
  await expect(alerts.getByRole("listitem", { name: "Educación" })).toContainText("Excedido");
  await expect(alerts.getByRole("listitem", { name: "Entretenimiento" })).toContainText("Cerca del límite");
});

test("editar, eliminar y copiar presupuestos", async ({ page }) => {
  await login(page, "/presupuestos");
  await press(page, "Editar presupuesto de Entretenimiento");
  await page.getByLabel("Nuevo monto para Entretenimiento").fill("100000");
  await press(page, "Guardar");
  await expect(page.getByText("Presupuesto actualizado.")).toBeVisible();
  await expect(item(page, "Entretenimiento")).toContainText("45 %");
  await expect(item(page, "Entretenimiento")).not.toContainText("Cerca del límite");

  await press(page, "Eliminar presupuesto de Educación");
  await press(page, "Confirmar");
  await expect(page.getByText("Presupuesto eliminado.")).toBeVisible();
  await expect(budget(page, "Educación")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Gastos sin presupuesto" }).getByRole("listitem", { name: "Educación" })).toContainText(/₡\s?10\s?000,00/);

  await page.goto("/inicio");
  await expect(page.getByRole("region", { name: "Alertas de presupuesto" })).toContainText("Vas bien");

  // El mes siguiente arranca vacío y se puede copiar
  await page.goto("/presupuestos");
  await page.getByRole("link", { name: "Mes siguiente" }).click();
  await press(page, "Copiar del mes anterior");
  await expect(page.getByText("Se copió 1 presupuesto.")).toBeVisible();
  await expect(item(page, "Entretenimiento")).toContainText(/₡\s?0,00 de ₡\s?100\s?000,00/);

  // Los meses pasados son solo historial
  await page.goto("/presupuestos");
  await page.getByRole("link", { name: "Mes anterior" }).click();
  await expect(page.getByRole("heading", { name: "Este mes no tuvo presupuestos" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Agregar presupuesto" })).toHaveCount(0);
});

test("metas y presupuestos en móvil sin desbordamiento @movil", async ({ page }) => {
  for (const path of ["/metas", "/presupuestos"]) {
    if (path === "/metas") await login(page, path);
    else await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});
