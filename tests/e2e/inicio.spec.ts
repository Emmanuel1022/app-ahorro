import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

// Comparten la base del simulador y dependen del orden: se ejecutan en serie.
test.describe.configure({ mode: "serial" });

const USER = { email: "erick@prueba.cr", password: "Correcta1234" };
const ACCOUNT = "Banco Inicio · Cuenta Inicio";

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

const card = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

/** Datos conocidos en una cuenta propia, para que los totales no dependan de las otras pruebas. */
test.beforeAll(async () => {
  await db(async (c) => {
    await c.query("insert into bancos (usuario_id, nombre) select id, 'Banco Inicio' from auth.users on conflict do nothing");
    await c.query(
      `insert into cuentas (usuario_id, banco_id, nombre, moneda, saldo_inicial, fecha_saldo_inicial)
       select usuario_id, id, 'Cuenta Inicio', 'CRC', 100000, '2025-01-01' from bancos where nombre = 'Banco Inicio' on conflict do nothing`,
    );
    const { rows } = await c.query(
      "select count(*)::int as n from movimientos m join cuentas a on a.id = m.cuenta_id where a.nombre = 'Cuenta Inicio'",
    );
    if (rows[0].n > 0) return;
    await c.query(
      `insert into categorias (usuario_id, tipo, nombre, padre_id)
       select usuario_id, 'gasto', 'Feria', id from categorias where nombre = 'Alimentación' and padre_id is null on conflict do nothing`,
    );
    // Mitad del mes actual y del anterior, a mediodía en Costa Rica
    const insert = (tipo: string, dir: number, monto: number, categoria: string, desc: string, mesesAtras: number) =>
      c.query(
        `insert into movimientos (usuario_id, tipo, direccion, cuenta_id, categoria_id, monto, moneda, fecha, descripcion)
         select a.usuario_id, $1, $2, a.id, k.id, $3, 'CRC',
                (date_trunc('month', now() at time zone 'America/Costa_Rica') - make_interval(months => $6) + interval '12 hours')
                  at time zone 'America/Costa_Rica', $5
         from cuentas a, categorias k where a.nombre = 'Cuenta Inicio' and k.nombre = $4`,
        [tipo, dir, monto, categoria, desc, mesesAtras],
      );
    await insert("ingreso", 1, 400000, "Salario", "Salario del mes", 0);
    await insert("gasto", -1, 30000, "Alimentación", "Súper del mes", 0);
    await insert("gasto", -1, 20000, "Feria", "Feria del sábado", 0);
    await insert("gasto", -1, 20000, "Transporte", "Bus del mes", 0);
    await insert("gasto", -1, 10000, "Alimentación", "Súper del mes pasado", 1);
  });
});

test("los totales de una cuenta cuadran con sus movimientos", async ({ page }) => {
  await login(page, "/inicio");
  await page.getByRole("search", { name: "Filtrar resumen" }).getByLabel("Cuenta").selectOption({ label: ACCOUNT });
  await page.getByRole("button", { name: "Ver", exact: true }).click();
  await expect(page).toHaveURL(/cuenta=/);

  // 100 000 + 400 000 − 30 000 − 20 000 − 20 000 − 10 000
  await expect(card(page, "Saldo de la cuenta")).toContainText(/₡\s?420\s?000,00/);
  await expect(card(page, "Ingresos del mes")).toContainText(/₡\s?400\s?000,00/);
  await expect(card(page, "Gastos del mes")).toContainText(/₡\s?70\s?000,00/);
  await expect(card(page, "Balance del mes")).toContainText(/₡\s?330\s?000,00/);

  // La subcategoría Feria se suma a Alimentación
  const cats = page.getByRole("list", { name: "Gastos por categoría" });
  await expect(cats.getByRole("listitem", { name: "Alimentación" })).toContainText(/₡\s?50\s?000,00/);
  await expect(cats.getByRole("listitem", { name: "Alimentación" })).toContainText("71 %");
  await expect(cats.getByRole("listitem", { name: "Transporte" })).toContainText("29 %");
  await expect(cats.getByRole("listitem")).toHaveCount(2);

  // Evolución: el cierre del mes pasado = saldo actual − lo de este mes
  await page.getByText("Ver datos en tabla").nth(1).click();
  const evolution = page.getByRole("table", { name: "Saldo al cierre de cada mes" });
  const rows = evolution.getByRole("row");
  await expect(rows.last()).toContainText(/₡\s?420\s?000,00/);
  await expect(rows.nth(-2)).toContainText(/₡\s?90\s?000,00/);

  const recent = page.getByRole("list", { name: "Últimos movimientos" });
  await expect(recent.getByRole("listitem", { name: "Salario del mes" })).toContainText(/\+₡\s?400\s?000,00/);
  await expect(page.getByRole("figure", { name: "Gráfico de ingresos y gastos por mes" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Gráfico de evolución del saldo total" })).toBeVisible();
});

test("el mes anterior muestra sus propios totales", async ({ page }) => {
  await login(page, "/inicio");
  await page.getByRole("search", { name: "Filtrar resumen" }).getByLabel("Cuenta").selectOption({ label: ACCOUNT });
  await page.getByRole("button", { name: "Ver", exact: true }).click();
  await page.getByRole("link", { name: "Mes anterior" }).click();
  await expect(page).toHaveURL(/mes=.*cuenta=|cuenta=.*mes=/);
  const expense = page.getByRole("group", { name: /^Gastos de / });
  await expect(expense).toContainText(/₡\s?10\s?000,00/);
  await expect(page.getByRole("group", { name: /^Ingresos de / })).toContainText(/₡\s?0,00/);
  await expect(page.getByRole("list", { name: "Gastos por categoría" }).getByRole("listitem", { name: "Alimentación" })).toContainText("100 %");
});

test("vista general y modo privacidad", async ({ page }) => {
  await login(page, "/inicio");
  for (const name of ["Saldo total", "Ingresos del mes", "Gastos del mes", "Balance del mes", "Total ahorrado"]) {
    await expect(card(page, name)).toBeVisible();
  }
  // Hay cuentas en dólares con tipo de cambio registrado: se muestra el TC usado
  await expect(card(page, "Saldo total")).toContainText("TC USD");
  await expect(page.getByRole("list", { name: "Últimos movimientos" }).getByRole("listitem").first()).toBeVisible();

  await page.getByRole("button", { name: "Ocultar montos" }).click();
  await expect(card(page, "Saldo total")).toContainText("••••••");
  await expect(card(page, "Gastos del mes")).not.toContainText("₡");
  await page.getByRole("button", { name: "Mostrar montos" }).click();
  await expect(card(page, "Saldo total")).toContainText("₡");
});

test("inicio en móvil sin desbordamiento @movil", async ({ page }) => {
  await login(page, "/inicio");
  await expect(card(page, "Saldo total")).toBeVisible();
  await expect(page.getByRole("figure", { name: "Gráfico de ingresos y gastos por mes" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
