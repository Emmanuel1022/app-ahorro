export type TransferRow = {
  id: string;
  cuenta_origen_id: string;
  cuenta_destino_id: string;
  monto_enviado: string;
  monto_recibido: string;
  tipo_cambio: string | null;
  comision: string;
  fecha: string;
  descripcion: string | null;
  estado: "activo" | "anulado";
  motivo_anulacion: string | null;
};
