import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { asUser, balance, connect, createUser, expectError, setupAccounts } from "./helpers";

let admin: Client;
let user: string;
let ids: Awaited<ReturnType<typeof setupAccounts>>;

beforeAll(async () => {
  admin = await connect();
  user = await createUser(admin);
  ids = await asUser(admin, user, setupAccounts);
});
afterAll(() => admin.end());

describe("tarjetas de crédito", () => {
  it("las compras suben la deuda, los pagos la bajan y el total ya la resta", async () => {
    await asUser(admin, user, async (db) => {
      const card = await db.one<{ id: string }>(
        `insert into cuentas (banco_id, nombre, tipo, moneda, saldo_inicial, limite_credito, dia_corte, dia_pago)
         values ($1, 'Visa', 'tarjeta_credito', 'CRC', -50000, 500000, 18, 3) returning id`,
        [ids.bankId],
      );
      expect(await balance(db, card.id)).toBe("-50000.00");

      // Compra con la tarjeta: gasto en la tarjeta
      await db.q(
        "insert into movimientos (tipo, direccion, cuenta_id, categoria_id, monto, moneda, descripcion) values ('gasto', -1, $1, $2, 20000, 'CRC', 'Súper')",
        [card.id, ids.food],
      );
      expect(await balance(db, card.id)).toBe("-70000.00");

      // Pago desde la cuenta de ahorro: transferencia hacia la tarjeta
      await db.q("select crear_transferencia($1, $2, 30000, now(), 'Pago de tarjeta')", [ids.crc, card.id]);
      expect(await balance(db, card.id)).toBe("-40000.00");
      expect(await balance(db, ids.crc)).toBe("70000.00");

      // El pago no es gasto: solo la compra cuenta como gasto del mes
      const s = await db.q<{ gastos: string }>("select gastos from v_resumen_mensual where moneda = 'CRC'");
      expect(s).toEqual([{ gastos: "20000.00" }]);

      const row = await db.one("select limite_credito, dia_corte, dia_pago from cuentas where id = $1", [card.id]);
      expect(row).toEqual({ limite_credito: "500000.00", dia_corte: 18, dia_pago: 3 });
    });
  });

  it("valida límite y días", async () => {
    await expectError(
      asUser(admin, user, (db) =>
        db.q("insert into cuentas (banco_id, nombre, tipo, moneda, dia_corte) values ($1, 'Mala', 'tarjeta_credito', 'CRC', 32)", [ids.bankId]),
      ),
      /dia_corte/,
    );
    await expectError(
      asUser(admin, user, (db) =>
        db.q("insert into cuentas (banco_id, nombre, tipo, moneda, limite_credito) values ($1, 'Mala', 'tarjeta_credito', 'CRC', 0)", [ids.bankId]),
      ),
      /limite_credito/,
    );
  });
});
