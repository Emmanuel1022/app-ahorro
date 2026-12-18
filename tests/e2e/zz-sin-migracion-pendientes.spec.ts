// Corre al final (zz): borra la tabla de pendientes para simular una base sin esa migración.
import { expect, test } from "@playwright/test";
import { Client } from "pg";
test("sin la tabla de pendientes la app no se cae", async ({ page }) => {
  const c = new Client({ connectionString: "postgres://postgres:postgres@localhost:5432/app_ahorro_e2e" });
  await c.connect();
  await c.query("drop table movimientos_pendientes");
  await c.end();
  await page.goto("/login?next=/movimientos");
  await page.getByLabel("Correo electrónico").fill("erick@prueba.cr");
  await page.getByLabel("Contraseña", { exact: true }).fill("Correcta1234");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await page.waitForURL("**/movimientos");
  for (const path of ["/movimientos", "/movimientos/pendientes", "/inicio"]) {
    await page.goto(path);
    await expect(page.getByText("Algo salió mal")).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: /movimientos? pendientes?/ })).toHaveCount(0);
});
