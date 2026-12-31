// Imita el subconjunto de PostgREST (/rest/v1) que usa la app, sobre un PostgreSQL local
// con el shim de Supabase y todas las migraciones. Cada petición corre con rol
// `authenticated` y el `sub` del token, así que RLS, triggers y constraints son los reales.
// Solo se usa en pruebas de punta a punta.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
const DB = "app_ahorro_e2e";

// Igual que PostgREST: fechas y marcas de tiempo como texto, NUMERIC como número JSON
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1114, (v) => v);
pg.types.setTypeParser(1184, (v) => v);
pg.types.setTypeParser(1700, (v) => Number(v));

let pool;

/** Crea la base desde cero, aplica migraciones y registra al usuario de prueba. */
export async function setupDatabase(user) {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${DB}`;
  pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
  await pool.query(readFileSync(path.join(ROOT, "tests/db/supabase-shim.sql"), "utf8"));
  const dir = path.join(ROOT, "supabase/migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await pool.query(readFileSync(path.join(dir, f), "utf8"));
  }
  await pool.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    user.id,
    user.email,
    user.user_metadata,
  ]);
}

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s) => {
  if (!IDENT.test(s)) throw Object.assign(new Error(`identificador no válido: ${s}`), { code: "PGRST100" });
  return `"${s}"`;
};

function selectList(raw) {
  if (!raw || raw === "*") return "*";
  return raw
    .split(",")
    .map((part) => {
      const [col, cast] = part.split("::");
      return cast ? `${ident(col)}::${ident(cast)} as ${ident(col)}` : ident(col);
    })
    .join(", ");
}

const RESERVED = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);
const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };

function whereClause(params, values) {
  const parts = [];
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    const dot = raw.indexOf(".");
    const op = raw.slice(0, dot);
    const val = raw.slice(dot + 1);
    if (OPS[op]) {
      values.push(val);
      parts.push(`${ident(key)} ${OPS[op]} $${values.length}`);
    } else if (op === "ilike" || op === "like") {
      values.push(val.replace(/\*/g, "%"));
      parts.push(`${ident(key)} ${op} $${values.length}`);
    } else if (op === "in") {
      values.push(val.replace(/^\(|\)$/g, "").split(",").map((v) => v.replace(/^"|"$/g, "")));
      parts.push(`${ident(key)} = any($${values.length})`);
    } else if (op === "is") {
      const v = { null: "null", true: "true", false: "false" }[val];
      if (!v) throw Object.assign(new Error(`valor no válido para is: ${val}`), { code: "PGRST100" });
      parts.push(`${ident(key)} is ${v}`);
    } else {
      throw Object.assign(new Error(`operador no soportado en el simulador: ${op}`), { code: "PGRST100" });
    }
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

function orderClause(raw) {
  if (!raw) return "";
  return ` order by ${raw
    .split(",")
    .map((p) => {
      const [col, dir = "asc", nulls] = p.split(".");
      return `${ident(col)} ${dir === "desc" ? "desc" : "asc"}${nulls === "nullsfirst" ? " nulls first" : nulls === "nullslast" ? " nulls last" : ""}`;
    })
    .join(", ")}`;
}

const STATUS = { "23505": 409, "23503": 409, "42501": 403, PGRST100: 400 };

/** Atiende /rest/v1/<tabla> y /rest/v1/rpc/<función>. Devuelve false si la ruta no es de PostgREST. */
export async function handleRest(req, res, url, body, claims, send) {
  const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/);
  if (!m) return false;
  const isRpc = Boolean(m[1]);
  if (!claims?.sub) {
    send(res, 401, { code: "42501", message: "permission denied", details: null, hint: null });
    return true;
  }

  const prefer = String(req.headers.prefer ?? "");
  const wantsReturn = prefer.includes("return=representation");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);

    const values = [];
    if (isRpc) {
      // Igual que PostgREST: argumentos con nombre; una función escalar devuelve el valor solo
      const args = Object.entries(body ?? {}).map(([k, v]) => (values.push(v), `${ident(k)} => $${values.length}`));
      const { rows: meta } = await client.query(
        "select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace limit 1",
        [m[2]],
      );
      const result = await client.query(`select * from public.${ident(m[2])}(${args.join(", ")})`, values);
      await client.query("commit");
      if (meta[0]?.proretset) send(res, 200, result.rows);
      else {
        const field = result.fields[0];
        const value = field ? result.rows[0]?.[field.name] : null;
        // 2278 = void
        if (!field || field.dataTypeID === 2278 || value === null || value === undefined) send(res, 204);
        else send(res, 200, value);
      }
      return true;
    }

    const table = `public.${ident(m[2])}`;
    const params = url.searchParams;
    let sql;
    if (req.method === "HEAD") {
      // select("id", { count: "exact", head: true }): solo el total, en Content-Range
      const { rows } = await client.query(`select count(*)::int as n from ${table}${whereClause(params, values)}`, values);
      await client.query("commit");
      send(res, 200, undefined, { "content-range": `*/${rows[0].n}` });
      return true;
    } else if (req.method === "GET") {
      sql = `select ${selectList(params.get("select"))} from ${table}${whereClause(params, values)}${orderClause(params.get("order"))}`;
      if (params.get("limit")) sql += ` limit ${Number(params.get("limit"))}`;
      if (params.get("offset")) sql += ` offset ${Number(params.get("offset"))}`;
    } else if (req.method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      const cols = Object.keys(rows[0]);
      const tuples = rows.map((r) => `(${cols.map((c) => (values.push(r[c] ?? null), `$${values.length}`)).join(", ")})`);
      sql = `insert into ${table} (${cols.map(ident).join(", ")}) values ${tuples.join(", ")}`;
      // upsert(..., { ignoreDuplicates: true }) de supabase-js
      if (prefer.includes("resolution=ignore-duplicates")) {
        const target = params.get("on_conflict");
        sql += target ? ` on conflict (${target.split(",").map(ident).join(", ")}) do nothing` : " on conflict do nothing";
      }
      if (wantsReturn) sql += ` returning ${selectList(params.get("select"))}`;
    } else if (req.method === "PATCH") {
      const sets = Object.entries(body).map(([c, v]) => (values.push(v), `${ident(c)} = $${values.length}`));
      sql = `update ${table} set ${sets.join(", ")}${whereClause(params, values)}`;
      if (wantsReturn) sql += ` returning ${selectList(params.get("select"))}`;
    } else if (req.method === "DELETE") {
      sql = `delete from ${table}${whereClause(params, values)}`;
      if (wantsReturn) sql += ` returning ${selectList(params.get("select"))}`;
    } else {
      throw Object.assign(new Error(`método no soportado: ${req.method}`), { code: "PGRST100" });
    }

    const result = await client.query(sql, values);
    await client.query("commit");
    if (req.method === "GET") send(res, 200, result.rows);
    else if (wantsReturn) send(res, req.method === "POST" ? 201 : 200, result.rows);
    else send(res, req.method === "POST" ? 201 : 204);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    const code = e.code ?? "XX000";
    send(res, STATUS[code] ?? 400, { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null });
  } finally {
    client.release();
  }
  return true;
}
