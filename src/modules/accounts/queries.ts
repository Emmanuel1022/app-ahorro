import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ExchangeRate } from "@/server/services/fx";
import type { AccountType, AccountWithBalance, Currency } from "./types";

// Los montos NUMERIC se piden como texto (::text) para no perder precisión en JSON.
const BASE_ACCOUNT_COLUMNS =
  "id,banco_id,nombre,numero_cuenta,tipo,moneda,saldo_inicial::text,fecha_saldo_inicial,descripcion,activa,incluir_en_total";
const ACCOUNT_COLUMNS = `${BASE_ACCOUNT_COLUMNS},limite_credito::text,dia_corte,dia_pago`;

/** La base aún no tiene las columnas de tarjetas (falta aplicar su migración). */
const isMissingColumn = (e: { code?: string; message?: string }) =>
  e.code === "42703" || e.code === "PGRST204" || /column .* does not exist/i.test(e.message ?? "");
const BALANCE_COLUMNS = "cuenta_id,saldo_actual::text,ultimo_movimiento_en";

type AccountRow = {
  id: string;
  banco_id: string;
  nombre: string;
  numero_cuenta: string | null;
  tipo: AccountType;
  moneda: string;
  saldo_inicial: string;
  fecha_saldo_inicial: string;
  descripcion: string | null;
  activa: boolean;
  incluir_en_total: boolean;
  limite_credito: string | null;
  dia_corte: number | null;
  dia_pago: number | null;
};
type BalanceRow = { cuenta_id: string; saldo_actual: string; ultimo_movimiento_en: string | null };
type BankLite = { id: string; nombre: string; color: string | null; activo: boolean };

/** Todas las cuentas del usuario con su saldo actual calculado, ordenadas por banco y nombre. */
export async function listAccounts(filter: { bankId?: string; accountId?: string } = {}): Promise<AccountWithBalance[]> {
  const supabase = await createClient();
  const accountsQuery = (columns: string) => {
    let q = supabase.from("cuentas").select(columns).order("nombre", { ascending: true });
    if (filter.bankId) q = q.eq("banco_id", filter.bankId);
    if (filter.accountId) q = q.eq("id", filter.accountId);
    return q;
  };
  let balancesQuery = supabase.from("v_saldos_cuentas").select(BALANCE_COLUMNS);
  if (filter.bankId) balancesQuery = balancesQuery.eq("banco_id", filter.bankId);
  if (filter.accountId) balancesQuery = balancesQuery.eq("cuenta_id", filter.accountId);
  const [first, balances, banks] = await Promise.all([
    accountsQuery(ACCOUNT_COLUMNS),
    balancesQuery,
    supabase.from("bancos").select("id,nombre,color,activo"),
  ]);
  // Sin la migración de tarjetas, se cargan las cuentas sin sus datos en vez de romper la página
  let accounts = first;
  if (first.error && isMissingColumn(first.error)) {
    console.error("Falta aplicar la migración de tarjetas de crédito:", first.error.message);
    accounts = await accountsQuery(BASE_ACCOUNT_COLUMNS);
  }
  for (const r of [accounts, balances, banks]) {
    if (r.error) {
      if (r.error.code === "22P02") return [];
      throw new Error(`No se pudieron cargar las cuentas: ${r.error.message}`);
    }
  }

  const balanceById = new Map((balances.data as BalanceRow[]).map((b) => [b.cuenta_id, b]));
  const bankById = new Map((banks.data as BankLite[]).map((b) => [b.id, b]));
  return (accounts.data as unknown as AccountRow[])
    .map((a): AccountWithBalance => {
      const bank = bankById.get(a.banco_id);
      const bal = balanceById.get(a.id);
      return {
        id: a.id,
        bankId: a.banco_id,
        bankName: bank?.nombre ?? "",
        bankColor: bank?.color ?? null,
        bankActive: bank?.activo ?? true,
        name: a.nombre,
        accountNumber: a.numero_cuenta,
        type: a.tipo,
        currency: a.moneda,
        initialBalance: a.saldo_inicial,
        initialBalanceDate: a.fecha_saldo_inicial,
        description: a.descripcion,
        active: a.activa,
        includeInTotal: a.incluir_en_total,
        balance: bal?.saldo_actual ?? a.saldo_inicial,
        creditLimit: a.limite_credito ?? null,
        statementDay: a.dia_corte ?? null,
        dueDay: a.dia_pago ?? null,
        lastMovementAt: bal?.ultimo_movimiento_en ?? null,
      };
    })
    .sort((x, y) => x.bankName.localeCompare(y.bankName, "es") || x.name.localeCompare(y.name, "es"));
}

export async function getAccount(id: string): Promise<AccountWithBalance | null> {
  return (await listAccounts({ accountId: id }))[0] ?? null;
}

/** La base no deja cambiar moneda ni saldo inicial de una cuenta que ya tiene movimientos. */
export async function accountHasMovements(id: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("movimientos").select("id").eq("cuenta_id", id).limit(1);
  if (error) throw new Error(`No se pudieron revisar los movimientos: ${error.message}`);
  return (data ?? []).length > 0;
}

export async function listCurrencies(): Promise<Currency[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("monedas").select("codigo,nombre,simbolo").order("codigo");
  if (error) throw new Error(`No se pudieron cargar las monedas: ${error.message}`);
  const rows = (data ?? []) as { codigo: string; nombre: string; simbolo: string }[];
  // CRC y USD primero: son las monedas de uso diario en Costa Rica
  const rank = (c: string) => (c === "CRC" ? 0 : c === "USD" ? 1 : 2);
  return rows
    .map((r) => ({ code: r.codigo.trim(), name: r.nombre, symbol: r.simbolo }))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code));
}

/** Moneda principal y zona horaria del perfil, con valores por defecto si aún no existe. */
export async function getProfileSettings(): Promise<{ baseCurrency: string; timeZone: string }> {
  const supabase = await createClient();
  const { data } = await supabase.from("perfiles").select("moneda_principal,zona_horaria").limit(1);
  const row = (data ?? [])[0] as { moneda_principal: string; zona_horaria: string } | undefined;
  return { baseCurrency: row?.moneda_principal?.trim() ?? "CRC", timeZone: row?.zona_horaria ?? "America/Costa_Rica" };
}

export async function listExchangeRates(): Promise<ExchangeRate[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tipos_cambio")
    .select("moneda_origen,moneda_destino,tasa::text,fecha_vigencia")
    .order("fecha_vigencia", { ascending: false });
  if (error) return [];
  return ((data ?? []) as unknown as { moneda_origen: string; moneda_destino: string; tasa: string; fecha_vigencia: string }[]).map(
    (r) => ({ from: r.moneda_origen.trim(), to: r.moneda_destino.trim(), rate: r.tasa, effectiveDate: r.fecha_vigencia }),
  );
}
