import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { asUser, balance, connect, createUser, expectError, setupAccounts } from "./helpers";

let admin: Client;
let user: string;
let other: string;
let ids: Awaited<ReturnType<typeof setupAccounts>>;

beforeAll(async () => {
  admin = await connect();
  user = await createUser(admin);
  other = await createUser(admin);
  ids = await asUser(admin, user, setupAccounts);
});
afterAll(() => admin.end());

const insertPending = (userId: string, ref: string, extra: Partial<{ cuenta: string; categoria: string; descripcion: string }> = {}) =>
  // Así los crea la revisión de correos: con el rol del servidor, indicando el usuario
  admin.query<{ id: string }>(
    `insert into movimientos_pendientes (usuario_id, origen_detalle, tipo, monto, moneda, fecha, descripcion, cuenta_id, categoria_id, referencia)
     values ($1, 'BAC · Compra con tarjeta', 'gasto', 12500, 'CRC', now(), $2, $3, $4, $5)
     on conflict (usuario_id, referencia) do nothing returning id`,
    [userId, extra.descripcion ?? "Súper", extra.cuenta ?? null, extra.categoria ?? null, ref],
  );

describe("movimientos pendientes", () => {
  it("no cuentan en el saldo hasta aceptarlos, y aceptar crea un solo movimiento", async () => {
    const { rows } = await insertPending(user, "gmail:abc1", { cuenta: ids.crc, categoria: ids.food });
    const id = rows[0].id;

    await asUser(admin, user, async (db) => {
      expect(await balance(db, ids.crc)).toBe("100000.00");
      const args = [id, "gasto", ids.crc2, ids.food, 12500, new Date().toISOString(), "Súper editado"];
      const sql = "select aceptar_movimiento_pendiente($1, $2, $3, $4, $5, $6, $7) as mov";
      const first = await db.one<{ mov: string }>(sql, args);
      // Un segundo clic no duplica: devuelve el mismo movimiento
      const again = await db.one<{ mov: string }>(sql, args);
      expect(again.mov).toBe(first.mov);

      expect(await balance(db, ids.crc)).toBe("100000.00");
      expect(await balance(db, ids.crc2)).toBe("-12500.00");
      const p = await db.one<{ estado: string; movimiento_id: string; cuenta_id: string }>(
        "select estado, movimiento_id, cuenta_id from movimientos_pendientes where id = $1",
        [id],
      );
      expect(p).toEqual({ estado: "aceptado", movimiento_id: first.mov, cuenta_id: ids.crc2 });
    });
  });

  it("la moneda del movimiento es la de la cuenta elegida", async () => {
    const { rows } = await insertPending(user, "gmail:usd1");
    await asUser(admin, user, async (db) => {
      const r = await db.one<{ mov: string }>("select aceptar_movimiento_pendiente($1, 'gasto', $2, $3, 10, now()) as mov", [
        rows[0].id,
        ids.usd,
        ids.food,
      ]);
      const m = await db.one<{ moneda: string }>("select moneda from movimientos where id = $1", [r.mov]);
      expect(m.moneda).toBe("USD");
    });
  });

  it("un mismo correo no se propone dos veces", async () => {
    await insertPending(user, "gmail:dup");
    const second = await insertPending(user, "gmail:dup");
    expect(second.rows).toHaveLength(0);
  });

  it("un descartado no se puede aceptar", async () => {
    const { rows } = await insertPending(user, "gmail:desc");
    await asUser(admin, user, async (db) => {
      await db.q("update movimientos_pendientes set estado = 'descartado', resuelto_en = now() where id = $1", [rows[0].id]);
      await expectError(
        db.q("select aceptar_movimiento_pendiente($1, 'gasto', $2, $3, 1, now())", [rows[0].id, ids.crc, ids.food]),
        /descartado/,
      );
    });
  });

  it("no acepta descripciones con números de tarjeta o cuenta", async () => {
    await expectError(insertPending(user, "gmail:num", { descripcion: "Compra tarjeta 4111111111111111" }), /check/);
  });

  it("cada usuario solo ve y acepta sus pendientes", async () => {
    const { rows } = await insertPending(user, "gmail:privado");
    await asUser(admin, other, async (db) => {
      expect(await db.q("select id from movimientos_pendientes")).toHaveLength(0);
      await expectError(
        db.q("select aceptar_movimiento_pendiente($1, 'gasto', $2, $3, 1, now())", [rows[0].id, ids.crc, ids.food]),
        /ya no existe/,
      );
    });
  });
});
