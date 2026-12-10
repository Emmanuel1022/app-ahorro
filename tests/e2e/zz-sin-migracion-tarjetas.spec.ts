// Corre al final (zz): borra las columnas de tarjetas para simular una base sin esa migración.
import { expect, test } from "@playwright/test";
import { Client } from "pg";
test("sin columnas de tarjetas la app no se cae", async ({ page }) => {
  const c = new Client({ connectionString: "postgres://postgres:postgres@localhost:5432/app_ahorro_e2e" });
  await c.connect();
  await c.query("alter table cuentas drop column limite_credito, drop column dia_corte, drop column dia_pago");
  await c.end();
  await page.goto("/login?next=/transferencias");
  await page.getByLabel("Correo electrónico").fill("erick@prueba.cr");
  await page.getByLabel("Contraseña", { exact: true }).fill("Correcta1234");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await page.waitForURL("**/transferencias");
  await expect(page.getByRole("heading", { name: "Transferencias", exact: true })).toBeVisible();
  await expect(page.getByText("Algo salió mal")).toHaveCount(0);
  await page.goto("/cuentas");
  await expect(page.getByRole("heading", { name: "Cuentas", exact: true })).toBeVisible();
  await expect(page.getByText("Algo salió mal")).toHaveCount(0);
});
