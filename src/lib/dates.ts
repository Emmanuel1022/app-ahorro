export const DEFAULT_TIME_ZONE = "America/Costa_Rica";

/** Fecha de hoy "YYYY-MM-DD" en la zona horaria indicada (por defecto Costa Rica). */
export function todayIso(timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "2026-12-06" → "6 dic 2026". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Desfase de la zona horaria en una fecha, como "-06:00". */
export function utcOffset(timeZone: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = part?.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1] : "+00:00";
}

/** Inicio del día `date` ("YYYY-MM-DD") en la zona horaria, como marca ISO con desfase. */
export function startOfDayIso(date: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return `${date}T00:00:00${utcOffset(timeZone, new Date(`${date}T12:00:00Z`))}`;
}

/** Mes "YYYY-MM" → rango [desde, hasta) en la zona horaria. */
export function monthRange(month: string, timeZone: string = DEFAULT_TIME_ZONE): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: startOfDayIso(`${month}-01`, timeZone), to: startOfDayIso(`${next}-01`, timeZone) };
}

/** Fecha "YYYY-MM-DD" de una marca de tiempo, vista en la zona horaria. */
export function dateInZone(timestamp: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return todayIso(timeZone, new Date(timestamp));
}

/** "2026-12" → "Diciembre de 2026" */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const s = new Intl.DateTimeFormat("es-CR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Suma `delta` meses a "YYYY-MM". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/**
 * Marca de tiempo para un registro con fecha `date`: hoy → la hora actual; otro día → mediodía
 * de ese día en la zona del usuario (así el día no cambia al verlo desde otra zona horaria).
 */
export function timestampFor(date: string, timeZone: string = DEFAULT_TIME_ZONE, now: Date = new Date()): string {
  if (date === todayIso(timeZone, now)) return now.toISOString();
  return `${date}T12:00:00${utcOffset(timeZone, new Date(`${date}T18:00:00Z`))}`;
}
