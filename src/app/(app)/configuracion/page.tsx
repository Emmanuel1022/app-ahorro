import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate, todayIso } from "@/lib/dates";
import { getProfileSettings, listCurrencies } from "@/modules/accounts/queries";
import { listExchangeRateRows } from "@/modules/settings/queries";
import { BaseCurrencyForm, DeleteRateButton, ExchangeRateForm } from "@/modules/settings/settings-forms";
import { formatRate } from "@/modules/transfers/quote";

export const metadata: Metadata = { title: "Configuración" };

export default async function SettingsPage() {
  const [settings, currencies, rates] = await Promise.all([getProfileSettings(), listCurrencies(), listExchangeRateRows()]);
  const today = todayIso(settings.timeZone);
  // El vigente de cada par es el más reciente con fecha de hoy o anterior
  const current = new Set<string>();
  const seen = new Set<string>();
  for (const r of rates) {
    const pair = [r.from, r.to].sort().join("/");
    if (r.effectiveDate <= today && !seen.has(pair)) {
      seen.add(pair);
      current.add(r.id);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Configuración" description="Moneda principal y tipos de cambio." />

      <Card>
        <CardHeader>
          <CardTitle>Moneda principal</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted">Es la moneda en la que se suma el saldo total de todas tus cuentas.</p>
          <BaseCurrencyForm currencies={currencies} value={settings.baseCurrency} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tipos de cambio</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm text-muted">
            Se usan para el saldo total en {settings.baseCurrency} y como sugerencia en las transferencias entre monedas. Cada
            uno vale desde su fecha hasta que registres otro más nuevo.
          </p>
          <ExchangeRateForm currencies={currencies} baseCurrency={settings.baseCurrency} today={today} />
          {rates.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted">Aún no has registrado tipos de cambio.</p>
          ) : (
            <ul aria-label="Tipos de cambio registrados" className="divide-y divide-border rounded-lg border border-border">
              {rates.map((r) => {
                const label = `1 ${r.from} = ${formatRate(r.rate)} ${r.to}`;
                return (
                  <li key={r.id} aria-label={`${label}, desde ${formatDate(r.effectiveDate)}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                    <span className="font-medium tabular">{label}</span>
                    <span className="text-sm text-muted">desde {formatDate(r.effectiveDate)}</span>
                    {current.has(r.id) && <Badge tone="income">Vigente</Badge>}
                    {r.effectiveDate > today && <Badge tone="muted">Futuro</Badge>}
                    <span className="ml-auto">
                      <DeleteRateButton id={r.id} label={`${label} del ${formatDate(r.effectiveDate)}`} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
