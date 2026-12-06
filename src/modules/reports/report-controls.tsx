"use client";

import { Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PRESETS, type Preset } from "./period";

export function ReportFilters({
  preset,
  from,
  to,
  today,
  accountId,
  accounts,
}: {
  preset: Preset;
  from: string;
  to: string;
  today: string;
  accountId?: string;
  accounts: { id: string; label: string }[];
}) {
  const [period, setPeriod] = useState<Preset>(preset);
  return (
    <form role="search" aria-label="Filtrar reporte" method="get" className="flex flex-wrap items-end gap-3 print:hidden">
      <label className="space-y-1.5 text-sm font-medium">
        <span className="block">Período</span>
        <Select name="periodo" value={period} onChange={(e) => setPeriod(e.target.value as Preset)} className="w-48">
          {PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
          <option value="personalizado">Personalizado</option>
        </Select>
      </label>
      {period === "personalizado" && (
        <>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Desde</span>
            <Input type="date" name="desde" defaultValue={from} max={today} required className="w-44" />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Hasta</span>
            <Input type="date" name="hasta" defaultValue={to} max={today} required className="w-44" />
          </label>
        </>
      )}
      <label className="space-y-1.5 text-sm font-medium">
        <span className="block">Cuenta</span>
        <Select name="cuenta" defaultValue={accountId ?? ""} className="w-64 max-w-full">
          <option value="">Todas las cuentas</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </Select>
      </label>
      <Button type="submit" variant="secondary">
        Ver reporte
      </Button>
    </form>
  );
}

/** El navegador genera el PDF desde el diálogo de impresión ("Guardar como PDF"). */
export function PrintButton() {
  return (
    <Button type="button" variant="secondary" onClick={() => window.print()}>
      <Printer className="h-4 w-4" aria-hidden />
      PDF / imprimir
    </Button>
  );
}
