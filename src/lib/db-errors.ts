/** Error tal como lo devuelve PostgREST / supabase-js. */
export type DbError = { code?: string; message?: string; details?: string | null; hint?: string | null } | null | undefined;

/**
 * Traduce un error de la base de datos a un mensaje en español para el usuario.
 * Los triggers de reglas de negocio ya lanzan mensajes en español: se muestran tal cual.
 */
export function dbErrorMessage(error: DbError, messages: { duplicate?: string } = {}): string {
  if (!error) return "Ocurrió un error inesperado. Intenta de nuevo.";
  const msg = error.message ?? "";
  const lower = msg.toLowerCase();
  switch (error.code) {
    case "23505":
      return messages.duplicate ?? "Ya existe un registro con esos datos.";
    case "23503":
      return "El registro relacionado ya no existe o no te pertenece.";
    case "42501":
      return "No tienes permiso para hacer esto.";
    case "23514":
    case "P0001":
    case "P0002":
      // Mensajes propios de los triggers (en español); los de constraints de Postgres no se muestran.
      return lower.includes("violates") || lower.includes("constraint") ? "Revisa los datos: hay un valor no válido." : msg;
    case "22P02":
    case "23502":
      return "Revisa los datos: hay un valor no válido.";
  }
  if (lower.includes("fetch failed") || lower.includes("network") || lower.includes("econnrefused"))
    return "No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.";
  return "No se pudo completar la operación. Intenta de nuevo.";
}
