/** Períodos del reporte. Fechas de calendario "YYYY-MM-DD" en la zona del usuario. */
export type Preset = "mes" | "mes-anterior" | "3-meses" | "6-meses" | "anio" | "anio-anterior" | "personalizado";

export const PRESETS: { value: Exclude<Preset, "personalizado">; label: string }[] = [
  { value: "mes", label: "Este mes" },
  { value: "mes-anterior", label: "Mes anterior" },
  { value: "3-meses", label: "Últimos 3 meses" },
  { value: "6-meses", label: "Últimos 6 meses" },
  { value: "anio", label: "Este año" },
  { value: "anio-anterior", label: "Año anterior" },
];

export type Period = { from: string; to: string; preset: Preset };

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const pad = (n: number) => String(n).padStart(2, "0");

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}

export function shiftMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** Meses "YYYY-MM" desde `from` hasta `to`, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonths(m, 1)) out.push(m);
  return out;
}

export function presetRange(preset: Exclude<Preset, "personalizado">, today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  switch (preset) {
    case "mes":
      return { from: `${month}-01`, to: today };
    case "mes-anterior": {
      const prev = shiftMonths(month, -1);
      return { from: `${prev}-01`, to: lastDayOfMonth(prev) };
    }
    case "3-meses":
      return { from: `${shiftMonths(month, -2)}-01`, to: today };
    case "6-meses":
      return { from: `${shiftMonths(month, -5)}-01`, to: today };
    case "anio":
      return { from: `${year}-01-01`, to: today };
    case "anio-anterior":
      return { from: `${Number(year) - 1}-01-01`, to: `${Number(year) - 1}-12-31` };
  }
}

/**
 * Lee el período de la URL. Sin datos válidos: este mes. Un rango personalizado no pasa de hoy
 * y no puede durar más de 5 años (para que el reporte siga siendo rápido).
 */
export function parsePeriod(sp: { periodo?: string; desde?: string; hasta?: string }, today: string): Period {
  const preset = PRESETS.find((p) => p.value === sp.periodo)?.value;
  if (preset) return { ...presetRange(preset, today), preset };
  if (sp.periodo === "personalizado" && DATE.test(sp.desde ?? "") && DATE.test(sp.hasta ?? "")) {
    let from = sp.desde!;
    let to = sp.hasta! > today ? today : sp.hasta!;
    if (from > to) [from, to] = [to, from];
    const minFrom = `${Number(to.slice(0, 4)) - 5}${to.slice(4)}`;
    if (from < minFrom) from = minFrom;
    return { from, to, preset: "personalizado" };
  }
  return { ...presetRange("mes", today), preset: "mes" };
}
