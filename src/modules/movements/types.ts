export type MovementKind = "ingreso" | "gasto" | "ajuste" | "transferencia_salida" | "transferencia_entrada";

/** Tipos que se registran desde el formulario de movimientos. */
export const EDITABLE_KINDS = [
  { value: "gasto", label: "Gasto" },
  { value: "ingreso", label: "Ingreso" },
  { value: "ajuste", label: "Ajuste" },
] as const;

export type EditableKind = (typeof EDITABLE_KINDS)[number]["value"];

export const KIND_LABEL: Record<MovementKind, string> = {
  ingreso: "Ingreso",
  gasto: "Gasto",
  ajuste: "Ajuste",
  transferencia_salida: "Transferencia enviada",
  transferencia_entrada: "Transferencia recibida",
};

export type MovementRow = {
  id: string;
  tipo: MovementKind;
  direccion: 1 | -1;
  cuenta_id: string;
  categoria_id: string | null;
  monto: string;
  moneda: string;
  fecha: string;
  descripcion: string | null;
  referencia: string | null;
  metodo_pago_id: string | null;
  observaciones: string | null;
  transferencia_id: string | null;
  estado: "activo" | "anulado";
  motivo_anulacion: string | null;
};

export type PaymentMethod = { id: string; name: string };
