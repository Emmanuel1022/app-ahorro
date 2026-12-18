export type PendingState = "pendiente" | "aceptado" | "descartado";

export type PendingMovementRow = {
  id: string;
  origen: "correo" | "manual";
  origen_detalle: string | null;
  tipo: "gasto" | "ingreso";
  monto: string;
  moneda: string;
  fecha: string;
  descripcion: string | null;
  cuenta_id: string | null;
  categoria_id: string | null;
  metodo_pago_id: string | null;
  referencia: string;
  observaciones: string | null;
  estado: PendingState;
  movimiento_id: string | null;
  resuelto_en: string | null;
};

/** Error de PostgREST cuando la tabla aún no existe (falta correr la migración). */
export const isMissingTable = (code?: string) => code === "42P01" || code === "PGRST205";
