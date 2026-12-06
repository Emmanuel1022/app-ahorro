import { NextResponse, type NextRequest } from "next/server";
import { dateInZone } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { buildCsv, buildXlsx } from "@/modules/reports/export";
import { loadReport } from "@/modules/reports/load";
import { listMovementsBetween } from "@/modules/reports/queries";

/** GET /reportes/exportar?formato=csv|xlsx&periodo=…&desde=…&hasta=…&cuenta=… */
export async function GET(req: NextRequest) {
  const sp = Object.fromEntries(req.nextUrl.searchParams) as Record<string, string>;
  const format = sp.formato === "xlsx" ? "xlsx" : sp.formato === "csv" ? "csv" : null;
  if (!format) return NextResponse.json({ error: "Formato no válido" }, { status: 400 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });

  const { report, period, account, accounts, catById, tz } = await loadReport(sp);
  const [movements, { data: methods }] = await Promise.all([
    listMovementsBetween(period.from, period.to, tz, account?.id),
    supabase.from("metodos_pago").select("id,nombre"),
  ]);
  const ctx = {
    report,
    period,
    movements,
    accounts,
    catById,
    paymentMethods: new Map(((methods ?? []) as { id: string; nombre: string }[]).map((m) => [m.id, m.nombre])),
    dayOf: (ts: string) => dateInZone(ts, tz),
    scope: account ? `${account.bankName} · ${account.name}` : "Todas las cuentas",
  };
  const name = `app-ahorro-${period.from}-a-${period.to}`;
  const headers = { "Cache-Control": "no-store" };
  if (format === "csv")
    return new NextResponse(buildCsv(ctx), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-movimientos.csv"` },
    });
  const body = await buildXlsx(ctx);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.xlsx"`,
    },
  });
}
