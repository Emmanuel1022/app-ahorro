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


/** Crea una regla directamente en la base, con su próxima fecha desplazada `offset` días desde hoy. */
async function seedRule(r: { descripcion: string; tipo: "gasto" | "ingreso"; categoria: string; monto: number; frecuencia: string; modo: string; offset: number }) {
  await db((c) =>
    c.query(
      `insert into reglas_recurrentes (usuario_id, tipo, cuenta_id, categoria_id, monto, descripcion, frecuencia, fecha_inicio, proxima_fecha, modo)
       select a.usuario_id, $2, a.id, k.id, $4, $1, $5::frecuencia_recurrente,
              (now() at time zone 'America/Costa_Rica')::date + $7::int, (now() at time zone 'America/Costa_Rica')::date + $7::int, $6::modo_recurrente
       from cuentas a, categorias k
       where a.nombre = 'Cuenta Recurrentes' and k.nombre = $3 and k.padre_id is null`,
      [r.descripcion, r.tipo, r.categoria, r.monto, r.frecuencia, r.modo, r.offset],
    ),
  );
}

const countMovements = (descripcion: string) =>
  db(async (c) => (await c.query("select count(*)::int as n from movimientos where descripcion = $1", [descripcion])).rows[0].n as number);

test.beforeAll(async () => {
  await db(async (c) => {
    await c.query("insert into bancos (usuario_id, nombre) select id, 'Banco Recurrentes' from auth.users on conflict do nothing");
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'Cuenta Recurrentes', 'CRC', 500000, '2025-01-01' from bancos where nombre = 'Banco Recurrentes' on conflict do nothing`,
    );
  });
});

test("crear un recurrente con confirmación y registrarlo ajustando el monto", async ({ page }) => {
  await login(page, "/recurrentes");
  await page.getByRole("link", { name: "Nuevo recurrente" }).or(page.getByRole("link", { name: "Crear movimiento recurrente" })).first().click();
  await expect(page.getByRole("heading", { name: "Nuevo movimiento recurrente" })).toBeVisible();

  await press(page, "Crear movimiento recurrente");
  await expect(page.getByText("Escribe una descripción")).toBeVisible();
  await expect(page.getByText("Ingresa el monto")).toBeVisible();
  await expect(page.getByText("Elige la categoría")).toBeVisible();

  await page.getByLabel("Descripción").fill("Recibo de luz");
  await page.getByLabel("Cuenta").selectOption({ label: "Banco Recurrentes · Cuenta Recurrentes · CRC" });
  await page.getByLabel("Monto (CRC)").fill("25.000");
  await page.getByLabel("Categoría").selectOption({ label: "Servicios públicos" });
  await page.getByLabel("Fecha de fin (opcional)").fill("2020-01-01");
  await press(page, "Crear movimiento recurrente");
  await expect(page.getByText("La fecha de fin no puede ser antes del inicio")).toBeVisible();
  await page.getByLabel("Fecha de fin (opcional)").fill("");
  await press(page, "Crear movimiento recurrente");

  // Empieza hoy: la fecha de hoy queda por confirmar
  await page.waitForURL("**/recurrentes");
  const pending = page.getByRole("region", { name: "Por confirmar" });
  const form = pending.getByRole("form", { name: /^Registrar Recibo de luz del/ });
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Monto (CRC)")).toHaveValue("25000.00");
  await form.getByLabel("Monto (CRC)").fill("27.500");
  await form.getByRole("button", { name: "Registrar" }).press("Enter");
  await expect(page.getByText("Gasto registrado.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Por confirmar" })).toHaveCount(0);

  const active = page.getByRole("list", { name: "Recurrentes activos" }).getByRole("listitem", { name: "Recibo de luz" });
  await expect(active).toContainText("Con confirmación");
  await expect(active).toContainText("Mensual");
  await expect(page.getByRole("group", { name: "Gastos fijos al mes" })).toContainText(/₡\s?25\s?000,00/);

  await page.goto("/movimientos");
  await expect(page.getByText("Recibo de luz").first()).toBeVisible();
  const { rows } = await db((c) => c.query("select monto::text from movimientos where descripcion = 'Recibo de luz'"));
  expect(rows).toEqual([{ monto: "27500.00" }]);
});

test("los automáticos se registran solos, sin duplicar", async ({ page }) => {
  // Una regla semanal cuya próxima fecha fue hace 20 días: tocan 3 fechas
  await seedRule({ descripcion: "Gimnasio", tipo: "gasto", categoria: "Suscripciones", monto: 15000, frecuencia: "semanal", modo: "automatico", offset: -20 });
  await login(page, "/inicio");
  expect(await countMovements("Gimnasio")).toBe(3);
  await page.reload();
  await page.goto("/recurrentes");
  expect(await countMovements("Gimnasio")).toBe(3);
  const gym = page.getByRole("listitem", { name: "Gimnasio" });
  await expect(gym).toContainText("Automático");
  await expect(gym).toContainText("Próxima:");
  const { rows } = await db((c) =>
    c.query("select (proxima_fecha - (now() at time zone 'America/Costa_Rica')::date)::int as d from reglas_recurrentes where descripcion = 'Gimnasio'"),
  );
  expect(rows[0].d).toBe(1);
});

test("omitir, pausar, reanudar y eliminar", async ({ page }) => {
  await seedRule({ descripcion: "Internet", tipo: "gasto", categoria: "Servicios públicos", monto: 20000, frecuencia: "mensual", modo: "confirmar", offset: -2 });
  await login(page, "/recurrentes");
  await press(page, /^Omitir Internet del/);
  await expect(page.getByText("Fecha omitida.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Por confirmar" })).toHaveCount(0);
  expect(await countMovements("Internet")).toBe(0);

  await press(page, "Pausar Internet");
  await expect(page.getByText("Movimiento recurrente pausado.")).toBeVisible();
  const paused = page.getByRole("list", { name: "Recurrentes pausados o finalizados" }).getByRole("listitem", { name: "Internet" });
  await expect(paused).toContainText("Pausado");
  await press(page, "Reanudar Internet");
  await expect(page.getByText("Movimiento recurrente reanudado.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Recurrentes activos" }).getByRole("listitem", { name: "Internet" })).toBeVisible();

  // Con movimientos registrados no se puede eliminar
  await page.getByRole("link", { name: "Editar Recibo de luz" }).click();
  await press(page, "Eliminar Recibo de luz");
  await press(page, "Confirmar");
  await expect(page.getByText(/Ya registró movimientos/)).toBeVisible();

  // Sin movimientos, sí
  await page.goto("/recurrentes");
  await page.getByRole("link", { name: "Editar Internet" }).click();
  await expect(page.getByLabel("Descripción")).toHaveValue("Internet");
  await press(page, "Eliminar Internet");
  await press(page, "Confirmar");
  await expect(page.getByText("Movimiento recurrente eliminado.")).toBeVisible();
  await page.waitForURL("**/recurrentes");
  await expect(page.getByRole("listitem", { name: "Internet" })).toHaveCount(0);
});

test("editar un recurrente y verlo en los próximos días de Inicio", async ({ page }) => {
  await seedRule({ descripcion: "Salario", tipo: "ingreso", categoria: "Salario", monto: 600000, frecuencia: "mensual", modo: "automatico", offset: 3 });
  await login(page, "/recurrentes");
  await page.getByRole("link", { name: "Editar Salario" }).click();
  await expect(page.getByRole("radio", { name: "Ingreso" })).toHaveAttribute("aria-checked", "true");
  await page.getByLabel("Monto (CRC)").fill("650.000");
  await press(page, "Guardar cambios");
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await page.waitForURL("**/recurrentes");
  await expect(page.getByRole("group", { name: "Ingresos fijos al mes" })).toContainText(/₡\s?650\s?000,00/);

  await page.goto("/inicio");
  const soon = page.getByRole("region", { name: "Próximos recurrentes" });
  await expect(soon.getByRole("listitem", { name: "Salario" })).toContainText(/₡\s?650\s?000,00/);
  await expect(soon.getByRole("listitem", { name: "Gimnasio" })).toBeVisible();
});

test("recurrentes en móvil sin desbordamiento @movil", async ({ page }) => {
  for (const path of ["/recurrentes", "/recurrentes/nueva"]) {
    if (path === "/recurrentes") await login(page, path);
    else await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});
